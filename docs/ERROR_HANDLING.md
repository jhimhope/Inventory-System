# Comprehensive Error Handling System

## Overview

The Inventory System implements a comprehensive error handling system that provides:

- **Global Error Handling Middleware**: Standardized error processing and response formatting
- **Input Validation**: Comprehensive validation across all endpoints with custom rules
- **Recovery Mechanisms**: Retry logic with exponential backoff and circuit breaker patterns
- **Structured Logging**: Correlation IDs and detailed error tracking
- **Health Monitoring**: Multi-service health checks with degradation detection

## Architecture

### Error Handling Flow

```
Request → Validation → Business Logic → Database → Response
    ↓         ↓             ↓            ↓         ↓
Validation  Input      Business     Database   Global
Middleware  Rules      Errors       Errors    Error Handler
    ↓         ↓             ↓            ↓         ↓
Standard Error Response Format with Correlation ID
```

### Components

1. **Global Error Handler** (`src/middleware/errorHandler.js`)
2. **Validation System** (`src/utils/validation.js`)
3. **Recovery Mechanisms** (Retry Logic, Circuit Breaker)
4. **Health Monitoring** (Service health checks)

## Error Types and Handling

### 1. Input Validation Errors (400)

**Triggers:**
- Missing required fields
- Invalid data types
- Values outside allowed ranges
- Pattern mismatches (email, ObjectId, etc.)
- Custom validation failures

**Response Format:**
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Input validation failed",
    "errors": [
      {
        "field": "body.name",
        "message": "name is required",
        "value": null
      }
    ],
    "correlationId": "uuid-v4",
    "timestamp": "2024-01-15T10:30:00Z"
  }
}
```

### 2. Authentication Errors (401)

**Types:**
- `NO_TOKEN`: Missing authorization header
- `INVALID_TOKEN_FORMAT`: Malformed token
- `INVALID_TOKEN`: Invalid or expired JWT
- `TOKEN_EXPIRED`: Expired authentication token

**Response Format:**
```json
{
  "success": false,
  "error": {
    "code": "INVALID_TOKEN",
    "message": "Invalid authentication token",
    "correlationId": "uuid-v4",
    "timestamp": "2024-01-15T10:30:00Z"
  }
}
```

### 3. Authorization Errors (403)

**Types:**
- `ACCESS_DENIED`: Insufficient permissions
- `INSUFFICIENT_PERMISSIONS`: Role-based access denied

### 4. Business Logic Errors (400/409)

**Types:**
- `DUPLICATE_RESOURCE`: Attempting to create duplicate entities
- `INSUFFICIENT_STOCK`: Inventory quantity issues
- `RACK_CAPACITY_EXCEEDED`: Storage capacity violations
- `BUSINESS_LOGIC_ERROR`: Custom business rule violations

### 5. Database Errors (500/503)

**Types:**
- `DATABASE_UNAVAILABLE`: Connection failures
- `DATABASE_ERROR`: Query execution failures
- `MONGO_NETWORK_ERROR`: Network connectivity issues

### 6. File Processing Errors (400/413/500)

**Types:**
- `FILE_NOT_FOUND`: Missing files
- `FILE_TOO_LARGE`: Size limit exceeded
- `INVALID_FILE_TYPE`: Unsupported formats
- `FILE_PROCESSING_ERROR`: Processing failures

### 7. Network Errors (408/503)

**Types:**
- `REQUEST_TIMEOUT`: Operation timeouts
- `SERVICE_UNAVAILABLE`: External service failures
- `DNS_ERROR`: Service endpoint resolution failures

### 8. Rate Limiting Errors (429)

**Response includes:**
- `Retry-After` header
- Retry time information

## Input Validation System

### Validation Rules

The system supports comprehensive validation rules:

```javascript
{
  field: {
    required: boolean,           // Field is mandatory
    type: string,               // Data type validation
    minLength: number,          // Minimum string length
    maxLength: number,          // Maximum string length
    min: number,                // Minimum numeric value
    max: number,                // Maximum numeric value
    integer: boolean,           // Must be integer
    pattern: RegExp,            // Pattern matching
    enum: Array,                // Allowed values
    validate: Function          // Custom validation
  }
}
```

### Supported Types

- `string`: Basic string validation
- `number`: Numeric validation with range checks
- `boolean`: Boolean validation
- `array`: Array validation with item constraints
- `object`: Object validation
- `email`: Email format validation
- `objectId`: MongoDB ObjectId format
- `uuid`: UUID format validation

### Custom Validation

```javascript
{
  password: {
    required: true,
    type: 'string',
    validate: (value) => {
      if (!/[A-Z]/.test(value)) return 'Must contain uppercase';
      if (!/[0-9]/.test(value)) return 'Must contain number';
      return true; // Valid
    }
  }
}
```

### Usage in Routes

```javascript
const { validateRequest } = require('../middleware/errorHandler');
const { itemSchemas } = require('../utils/validation');

router.post('/items',
  authenticate,
  validateRequest(itemSchemas.create),
  asyncHandler(async (req, res) => {
    // Route logic here
  })
);
```

## Recovery Mechanisms

### Retry Logic

Implements exponential backoff with jitter for transient failures:

```javascript
const { withRetry } = require('../middleware/errorHandler');

const result = await withRetry(async () => {
  // Operation that might fail
}, {
  maxRetries: 3,
  baseDelay: 1000,
  maxDelay: 10000,
  backoffFactor: 2,
  jitter: true,
  retryCondition: (error) => isRetryableError(error)
});
```

**Retryable Errors:**
- Network errors (ECONNREFUSED, ETIMEDOUT, etc.)
- Database connection errors
- Server errors (5xx status codes)

**Non-Retryable Errors:**
- Client errors (4xx status codes)
- Validation errors
- Authentication errors

### Circuit Breaker

Prevents cascading failures with configurable thresholds:

```javascript
const { CircuitBreaker } = require('../middleware/errorHandler');

const circuitBreaker = new CircuitBreaker({
  threshold: 5,              // Failure threshold
  timeout: 60000,           // Reset timeout (ms)
  monitoringPeriod: 10000,  // Monitoring window
  expectedFailureRate: 0.5   // Failure rate threshold
});

const result = await circuitBreaker.execute(
  async () => {
    // Potentially failing operation
  },
  async () => {
    // Fallback operation
    return 'fallback-result';
  }
);
```

**States:**
- `CLOSED`: Normal operation
- `OPEN`: Circuit tripped, using fallback
- `HALF_OPEN`: Testing if service recovered

## Health Monitoring

### Health Check Endpoint

`GET /health` provides comprehensive service monitoring:

```json
{
  "status": "healthy",
  "timestamp": "2024-01-15T10:30:00Z",
  "totalResponseTime": 45,
  "uptime": 3600,
  "version": "1.0.0",
  "environment": "production",
  "services": {
    "database": {
      "status": "healthy",
      "responseTime": 12
    },
    "memory": {
      "status": "healthy",
      "responseTime": 2
    },
    "disk": {
      "status": "healthy",
      "responseTime": 1
    }
  }
}
```

### Custom Health Checks

```javascript
const { createHealthCheck } = require('../middleware/errorHandler');

const healthCheck = createHealthCheck({
  database: async () => {
    // Database connectivity check
    const result = await db.ping();
    if (!result.ok) throw new Error('Database unreachable');
    return result;
  },
  
  externalService: async () => {
    // External service check
    const response = await fetch('https://api.example.com/health');
    if (!response.ok) throw new Error('Service unavailable');
    return { status: 'ok' };
  }
});
```

## Correlation IDs

Every request gets a unique correlation ID for tracking:

- **Auto-generated**: UUID v4 if not provided
- **Header**: `X-Correlation-ID`
- **Logging**: Included in all log entries
- **Responses**: Returned in error responses

## Error Logging

All errors are logged with structured data:

```javascript
{
  level: 'error',
  message: 'Validation failed',
  correlationId: 'uuid-v4',
  userId: 'user-id',
  method: 'POST',
  url: '/api/items',
  statusCode: 400,
  error: {
    name: 'ValidationError',
    message: 'Input validation failed',
    stack: '...'
  },
  timestamp: '2024-01-15T10:30:00Z'
}
```

## Best Practices

### 1. Use Async Handler Wrapper

Always wrap async route handlers:

```javascript
const { asyncHandler } = require('../middleware/errorHandler');

router.post('/items', asyncHandler(async (req, res) => {
  // Async operations here
  // Errors automatically caught and handled
}));
```

### 2. Create Standardized Business Errors

```javascript
const { createErrorResponse } = require('../middleware/errorHandler');

const error = createErrorResponse(
  'INSUFFICIENT_STOCK',
  'Not enough items in inventory',
  409,
  { available: 5, requested: 10 }
);

throw error;
```

### 3. Implement Proper Validation

Define comprehensive validation schemas:

```javascript
const itemCreateSchema = {
  body: {
    name: {
      required: true,
      type: 'string',
      minLength: 1,
      maxLength: 200
    },
    quantity: {
      required: true,
      type: 'number',
      integer: true,
      min: 0
    }
  }
};
```

### 4. Use Circuit Breakers for External Services

```javascript
const externalServiceBreaker = new CircuitBreaker({
  threshold: 3,
  timeout: 30000
});

const data = await externalServiceBreaker.execute(
  () => externalService.getData(),
  () => getCachedData() // Fallback
);
```

### 5. Implement Proper Health Checks

Monitor all critical dependencies:

```javascript
const healthCheck = createHealthCheck({
  database: () => db.ping(),
  redis: () => redis.ping(),
  externalAPI: () => api.healthCheck(),
  fileSystem: () => fs.access('/tmp', fs.constants.W_OK)
});
```

## Configuration

### Environment Variables

```bash
# Error handling configuration
NODE_ENV=production                    # Environment mode
LOG_LEVEL=info                        # Logging level
CORRELATION_ID_HEADER=X-Correlation-ID # Correlation header name

# Retry configuration
DEFAULT_MAX_RETRIES=3                 # Default retry attempts
DEFAULT_RETRY_DELAY=1000              # Base retry delay (ms)
DEFAULT_MAX_RETRY_DELAY=10000         # Maximum retry delay (ms)

# Circuit breaker configuration
CIRCUIT_BREAKER_THRESHOLD=5           # Failure threshold
CIRCUIT_BREAKER_TIMEOUT=60000         # Reset timeout (ms)

# Rate limiting
RATE_LIMIT_WINDOW=900000              # Rate limit window (ms)
RATE_LIMIT_MAX_REQUESTS=100           # Max requests per window
AUTH_RATE_LIMIT_MAX=5                 # Auth endpoint limit
```

## Testing

The error handling system includes comprehensive tests:

- **Unit Tests**: Individual component testing
- **Integration Tests**: End-to-end error flow testing
- **Validation Tests**: Input validation rule testing
- **Recovery Tests**: Retry and circuit breaker testing

Run tests:
```bash
npm test tests/errorHandlingUtils.test.js
npm test tests/validation.test.js
```

## Monitoring and Alerting

### Metrics to Monitor

1. **Error Rates**: Track error frequency by type
2. **Response Times**: Monitor request duration
3. **Circuit Breaker States**: Track service health
4. **Retry Attempts**: Monitor retry frequency
5. **Health Check Results**: Service availability

### Alerting Thresholds

- Error rate > 5% over 5 minutes
- Average response time > 3 seconds
- Circuit breaker open for > 1 minute
- Health check failures > 3 consecutive
- Memory usage > 80%

## Troubleshooting

### Common Issues

1. **High Error Rates**
   - Check validation schemas
   - Review business logic
   - Monitor external dependencies

2. **Slow Response Times**
   - Check database queries
   - Review retry configurations
   - Monitor circuit breaker states

3. **Circuit Breaker Tripping**
   - Check external service health
   - Review failure thresholds
   - Implement better fallbacks

4. **Memory Leaks**
   - Monitor health check results
   - Review async operation cleanup
   - Check for unclosed connections

### Debug Mode

Enable detailed error information in development:

```bash
NODE_ENV=development
```

This includes:
- Full error stack traces
- Detailed validation messages
- Extended logging information
- Circuit breaker state details