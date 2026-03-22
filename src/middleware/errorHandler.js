const auditService = require('../services/auditService');
const crypto = require('crypto');

/**
 * Comprehensive error handling middleware with correlation IDs and structured logging
 */

/**
 * Correlation ID middleware - adds unique ID to each request for tracking
 */
const correlationId = (req, res, next) => {
  req.correlationId = req.get('X-Correlation-ID') || crypto.randomUUID();
  res.set('X-Correlation-ID', req.correlationId);
  next();
};

/**
 * Request timing middleware - tracks request duration and performance metrics
 */
const requestTiming = (req, res, next) => {
  req.startTime = Date.now();
  req.startHrTime = process.hrtime();
  
  // Track memory usage at request start
  req.startMemory = process.memoryUsage();
  
  // Override res.end to capture response time and performance metrics
  const originalEnd = res.end;
  res.end = function(...args) {
    req.duration = Date.now() - req.startTime;
    req.hrDuration = process.hrtime(req.startHrTime);
    req.endMemory = process.memoryUsage();
    
    // Calculate precise timing in nanoseconds
    req.preciseTime = req.hrDuration[0] * 1000 + req.hrDuration[1] * 1e-6;
    
    // Calculate memory delta
    req.memoryDelta = {
      rss: req.endMemory.rss - req.startMemory.rss,
      heapTotal: req.endMemory.heapTotal - req.startMemory.heapTotal,
      heapUsed: req.endMemory.heapUsed - req.startMemory.heapUsed,
      external: req.endMemory.external - req.startMemory.external
    };
    
    // Log performance metrics for slow requests
    if (req.duration > 3000) { // Log requests slower than 3 seconds
      console.warn(`Slow request detected: ${req.method} ${req.originalUrl} took ${req.duration}ms`);
      console.warn(`Memory delta: RSS ${Math.round(req.memoryDelta.rss / 1024 / 1024 * 100) / 100}MB, Heap ${Math.round(req.memoryDelta.heapUsed / 1024 / 1024 * 100) / 100}MB`);
    }
    
    // Add performance headers
    res.set('X-Response-Time', `${req.duration}ms`);
    res.set('X-Precise-Time', `${req.preciseTime.toFixed(3)}ms`);
    
    // Add performance warning header for slow requests
    if (req.duration > 3000) {
      res.set('X-Performance-Warning', 'slow-response');
    }
    
    originalEnd.apply(this, args);
  };
  
  next();
};

/**
 * Input validation error handler
 * Standardizes validation error responses
 */
const handleValidationError = (error, req) => {
  const errors = [];
  
  if (error.name === 'ValidationError') {
    // Mongoose validation errors
    Object.keys(error.errors).forEach(key => {
      errors.push({
        field: key,
        message: error.errors[key].message,
        value: error.errors[key].value
      });
    });
  } else if (error.name === 'CastError') {
    // Mongoose cast errors (invalid ObjectId, etc.)
    errors.push({
      field: error.path,
      message: `Invalid ${error.kind}: ${error.value}`,
      value: error.value
    });
  } else if (error.code === 11000) {
    // MongoDB duplicate key error
    const field = Object.keys(error.keyPattern)[0];
    errors.push({
      field: field,
      message: `${field} already exists`,
      value: error.keyValue[field]
    });
  }

  return {
    statusCode: 400,
    code: 'VALIDATION_ERROR',
    message: 'Input validation failed',
    errors: errors.length > 0 ? errors : [{ message: error.message }]
  };
};

/**
 * Authentication/Authorization error handler
 */
const handleAuthError = (error, req) => {
  if (error.name === 'JsonWebTokenError') {
    return {
      statusCode: 401,
      code: 'INVALID_TOKEN',
      message: 'Invalid authentication token'
    };
  }
  
  if (error.name === 'TokenExpiredError') {
    return {
      statusCode: 401,
      code: 'TOKEN_EXPIRED',
      message: 'Authentication token has expired'
    };
  }

  if (error.message?.includes('unauthorized') || error.message?.includes('forbidden')) {
    return {
      statusCode: 403,
      code: 'ACCESS_DENIED',
      message: 'Insufficient permissions'
    };
  }

  return {
    statusCode: 401,
    code: 'AUTH_ERROR',
    message: 'Authentication failed'
  };
};

/**
 * Database error handler
 */
const handleDatabaseError = (error, req) => {
  if (error.name === 'MongoNetworkError' || error.name === 'MongoTimeoutError') {
    return {
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database service temporarily unavailable'
    };
  }

  if (error.name === 'MongoServerError') {
    return {
      statusCode: 500,
      code: 'DATABASE_ERROR',
      message: 'Database operation failed'
    };
  }

  return {
    statusCode: 500,
    code: 'DATABASE_ERROR',
    message: 'Database error occurred'
  };
};

/**
 * File processing error handler
 */
const handleFileError = (error, req) => {
  if (error.code === 'ENOENT') {
    return {
      statusCode: 404,
      code: 'FILE_NOT_FOUND',
      message: 'Requested file not found'
    };
  }

  if (error.code === 'EACCES') {
    return {
      statusCode: 403,
      code: 'FILE_ACCESS_DENIED',
      message: 'File access denied'
    };
  }

  if (error.message?.includes('file size') || error.code === 'LIMIT_FILE_SIZE') {
    return {
      statusCode: 413,
      code: 'FILE_TOO_LARGE',
      message: 'File size exceeds maximum allowed limit'
    };
  }

  if (error.message?.includes('file type') || error.code === 'INVALID_FILE_TYPE') {
    return {
      statusCode: 400,
      code: 'INVALID_FILE_TYPE',
      message: 'Invalid file type or format'
    };
  }

  return {
    statusCode: 500,
    code: 'FILE_PROCESSING_ERROR',
    message: 'File processing failed'
  };
};

/**
 * Rate limiting error handler
 */
const handleRateLimitError = (error, req) => {
  return {
    statusCode: 429,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many requests, please try again later',
    retryAfter: error.retryAfter || 900 // 15 minutes default
  };
};

/**
 * Network and timeout error handler
 */
const handleNetworkError = (error, req) => {
  if (error.code === 'ECONNREFUSED') {
    return {
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'External service is unavailable'
    };
  }

  if (error.code === 'ETIMEDOUT' || error.name === 'TimeoutError') {
    return {
      statusCode: 408,
      code: 'REQUEST_TIMEOUT',
      message: 'Request timed out'
    };
  }

  if (error.code === 'ENOTFOUND') {
    return {
      statusCode: 503,
      code: 'DNS_ERROR',
      message: 'Service endpoint not found'
    };
  }

  return null;
};

/**
 * Enhanced business logic error handler
 */
const handleBusinessError = (error, req) => {
  // Custom business logic errors
  if (error.name === 'BusinessLogicError' || error.isBusinessError) {
    return {
      statusCode: error.statusCode || 400,
      code: error.code || 'BUSINESS_LOGIC_ERROR',
      message: error.message,
      details: error.details || null
    };
  }

  // Inventory-specific business errors
  if (error.message?.includes('insufficient stock')) {
    return {
      statusCode: 409,
      code: 'INSUFFICIENT_STOCK',
      message: error.message
    };
  }

  if (error.message?.includes('rack capacity exceeded')) {
    return {
      statusCode: 409,
      code: 'RACK_CAPACITY_EXCEEDED',
      message: error.message
    };
  }

  if (error.message?.includes('duplicate')) {
    return {
      statusCode: 409,
      code: 'DUPLICATE_RESOURCE',
      message: error.message
    };
  }

  return null; // Not a business error
};

/**
 * Main error handling middleware
 */
const errorHandler = async (error, req, res, next) => {
  // Skip if response already sent
  if (res.headersSent) {
    return next(error);
  }

  try {
    // Log error to audit service
    await auditService.logError(error, req, req.user?.id, {
      originalUrl: req.originalUrl,
      method: req.method,
      body: req.body,
      params: req.params,
      query: req.query
    });

    // Determine error type and create appropriate response
    let errorResponse = 
      handleBusinessError(error, req) ||
      handleValidationError(error, req) ||
      handleAuthError(error, req) ||
      handleDatabaseError(error, req) ||
      handleFileError(error, req) ||
      handleNetworkError(error, req) ||
      handleRateLimitError(error, req);

    // Default error response for unhandled errors
    if (!errorResponse) {
      errorResponse = {
        statusCode: error.statusCode || 500,
        code: error.code || 'INTERNAL_ERROR',
        message: process.env.NODE_ENV === 'production' 
          ? 'An internal error occurred' 
          : error.message
      };
    }

    // Add correlation ID and timestamp
    const response = {
      success: false,
      error: {
        ...errorResponse,
        correlationId: req.correlationId,
        timestamp: new Date().toISOString()
      }
    };

    // Add stack trace in development
    if (process.env.NODE_ENV === 'development') {
      response.error.stack = error.stack;
    }

    // Add retry information for retryable errors
    if (errorResponse.retryAfter) {
      res.set('Retry-After', errorResponse.retryAfter);
    }

    res.status(errorResponse.statusCode).json(response);

  } catch (auditError) {
    // Fallback if audit logging fails
    console.error('Error handler failed:', auditError.message);
    
    res.status(500).json({
      success: false,
      error: {
        code: 'CRITICAL_ERROR',
        message: 'A critical error occurred',
        correlationId: req.correlationId || 'unknown',
        timestamp: new Date().toISOString()
      }
    });
  }
};

/**
 * Async error wrapper for route handlers
 * Catches async errors and passes them to error middleware
 */
const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

/**
 * 404 Not Found handler
 */
const notFoundHandler = (req, res, next) => {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  error.code = 'NOT_FOUND';
  next(error);
};

/**
 * Enhanced request validation middleware
 * Validates request parameters, body, and query strings
 */
const validateRequest = (validationRules = {}) => {
  return (req, res, next) => {
    try {
      const errors = [];

      // Validate body if rules provided
      if (validationRules.body) {
        const bodyErrors = validateObject(req.body, validationRules.body, 'body');
        errors.push(...bodyErrors);
      }

      // Validate params if rules provided
      if (validationRules.params) {
        const paramErrors = validateObject(req.params, validationRules.params, 'params');
        errors.push(...paramErrors);
      }

      // Validate query if rules provided
      if (validationRules.query) {
        const queryErrors = validateObject(req.query, validationRules.query, 'query');
        errors.push(...queryErrors);
      }

      if (errors.length > 0) {
        const validationError = new Error('Validation failed');
        validationError.name = 'ValidationError';
        validationError.errors = errors.reduce((acc, error) => {
          acc[error.field] = { message: error.message, value: error.value };
          return acc;
        }, {});
        return next(validationError);
      }

      next();
    } catch (err) {
      next(err);
    }
  };
};

/**
 * Validate object against rules
 */
const validateObject = (obj, rules, source) => {
  const errors = [];

  for (const [field, rule] of Object.entries(rules)) {
    const value = obj[field];
    const fieldPath = `${source}.${field}`;

    // Check required fields
    if (rule.required && (value === undefined || value === null || value === '')) {
      errors.push({
        field: fieldPath,
        message: `${field} is required`,
        value: value
      });
      continue;
    }

    // Skip validation if field is not required and not present
    if (!rule.required && (value === undefined || value === null)) {
      continue;
    }

    // Type validation
    if (rule.type && !validateType(value, rule.type)) {
      errors.push({
        field: fieldPath,
        message: `${field} must be of type ${rule.type}`,
        value: value
      });
      continue;
    }

    // String validations
    if (rule.type === 'string' && typeof value === 'string') {
      if (rule.minLength && value.length < rule.minLength) {
        errors.push({
          field: fieldPath,
          message: `${field} must be at least ${rule.minLength} characters long`,
          value: value
        });
      }
      if (rule.maxLength && value.length > rule.maxLength) {
        errors.push({
          field: fieldPath,
          message: `${field} must be no more than ${rule.maxLength} characters long`,
          value: value
        });
      }
      if (rule.pattern && !rule.pattern.test(value)) {
        errors.push({
          field: fieldPath,
          message: `${field} format is invalid`,
          value: value
        });
      }
      if (rule.enum && !rule.enum.includes(value)) {
        errors.push({
          field: fieldPath,
          message: `${field} must be one of: ${rule.enum.join(', ')}`,
          value: value
        });
      }
    }

    // Number validations
    if (rule.type === 'number' && typeof value === 'number') {
      if (rule.min !== undefined && value < rule.min) {
        errors.push({
          field: fieldPath,
          message: `${field} must be at least ${rule.min}`,
          value: value
        });
      }
      if (rule.max !== undefined && value > rule.max) {
        errors.push({
          field: fieldPath,
          message: `${field} must be no more than ${rule.max}`,
          value: value
        });
      }
      if (rule.integer && !Number.isInteger(value)) {
        errors.push({
          field: fieldPath,
          message: `${field} must be an integer`,
          value: value
        });
      }
    }

    // Array validations
    if (rule.type === 'array' && Array.isArray(value)) {
      if (rule.minItems && value.length < rule.minItems) {
        errors.push({
          field: fieldPath,
          message: `${field} must contain at least ${rule.minItems} items`,
          value: value
        });
      }
      if (rule.maxItems && value.length > rule.maxItems) {
        errors.push({
          field: fieldPath,
          message: `${field} must contain no more than ${rule.maxItems} items`,
          value: value
        });
      }
    }

    // Custom validation function
    if (rule.validate && typeof rule.validate === 'function') {
      const customResult = rule.validate(value);
      if (customResult !== true) {
        errors.push({
          field: fieldPath,
          message: customResult || `${field} is invalid`,
          value: value
        });
      }
    }
  }

  return errors;
};

/**
 * Type validation helper
 */
const validateType = (value, type) => {
  switch (type) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && !isNaN(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value);
    case 'object':
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    case 'email':
      return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    case 'objectId':
      return typeof value === 'string' && /^[0-9a-fA-F]{24}$/.test(value);
    case 'uuid':
      return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
    default:
      return true;
  }
};

/**
 * Enhanced recovery mechanism for database operations
 * Implements retry logic with exponential backoff and jitter for transient failures
 */
const withRetry = async (operation, options = {}) => {
  const {
    maxRetries = 3,
    baseDelay = 1000,
    maxDelay = 10000,
    backoffFactor = 2,
    jitter = true,
    retryCondition = (error) => isRetryableError(error)
  } = options;

  let lastError;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      
      // Check if error is retryable
      if (!retryCondition(error)) {
        throw error;
      }

      // Don't retry on last attempt
      if (attempt === maxRetries) {
        break;
      }

      // Calculate delay with exponential backoff
      let delay = Math.min(baseDelay * Math.pow(backoffFactor, attempt - 1), maxDelay);
      
      // Add jitter to prevent thundering herd
      if (jitter) {
        delay = delay * (0.5 + Math.random() * 0.5);
      }

      console.warn(`Operation failed (attempt ${attempt}/${maxRetries}), retrying in ${Math.round(delay)}ms:`, error.message);
      
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw lastError;
};

/**
 * Determine if an error is retryable
 */
const isRetryableError = (error) => {
  // Don't retry client errors (4xx)
  if (error.statusCode >= 400 && error.statusCode < 500) {
    return false;
  }

  // Don't retry validation errors
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return false;
  }

  // Don't retry authentication errors
  if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
    return false;
  }

  // Retry network and database errors
  const retryableCodes = [
    'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'ECONNRESET',
    'MongoNetworkError', 'MongoTimeoutError', 'MongoServerSelectionError'
  ];

  const retryableNames = [
    'MongoNetworkError', 'MongoTimeoutError', 'MongoServerSelectionError',
    'TimeoutError', 'NetworkError'
  ];

  return retryableCodes.includes(error.code) || 
         retryableNames.includes(error.name) ||
         (error.statusCode >= 500 && error.statusCode < 600);
};

/**
 * Enhanced circuit breaker pattern for external service calls
 * Includes metrics tracking and configurable failure detection
 */
class CircuitBreaker {
  constructor(options = {}) {
    this.threshold = options.threshold || 5;
    this.timeout = options.timeout || 60000;
    this.monitoringPeriod = options.monitoringPeriod || 10000;
    this.expectedFailureRate = options.expectedFailureRate || 0.5;
    
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;
    this.state = 'CLOSED'; // CLOSED, OPEN, HALF_OPEN
    this.nextAttempt = 0;
    
    // Metrics
    this.metrics = {
      totalRequests: 0,
      totalFailures: 0,
      totalSuccesses: 0,
      averageResponseTime: 0,
      lastResetTime: Date.now()
    };
  }

  async execute(operation, fallback = null) {
    this.metrics.totalRequests++;
    
    if (this.state === 'OPEN') {
      if (Date.now() < this.nextAttempt) {
        if (fallback) {
          return await fallback();
        }
        throw new Error(`Circuit breaker is OPEN. Next attempt in ${Math.round((this.nextAttempt - Date.now()) / 1000)}s`);
      } else {
        this.state = 'HALF_OPEN';
      }
    }

    const startTime = Date.now();
    
    try {
      const result = await operation();
      this.onSuccess(Date.now() - startTime);
      return result;
    } catch (error) {
      this.onFailure();
      
      // If we have a fallback and circuit is open, try fallback
      if (this.state === 'OPEN' && fallback) {
        try {
          return await fallback();
        } catch (fallbackError) {
          // If fallback also fails, throw original error
          throw error;
        }
      }
      
      throw error;
    }
  }

  onSuccess(responseTime) {
    this.failureCount = 0;
    this.successCount++;
    this.metrics.totalSuccesses++;
    
    // Update average response time
    this.metrics.averageResponseTime = 
      (this.metrics.averageResponseTime + responseTime) / 2;
    
    if (this.state === 'HALF_OPEN') {
      this.state = 'CLOSED';
    }
  }

  onFailure() {
    this.failureCount++;
    this.successCount = 0;
    this.lastFailureTime = Date.now();
    this.metrics.totalFailures++;
    
    if (this.shouldOpenCircuit()) {
      this.state = 'OPEN';
      this.nextAttempt = Date.now() + this.timeout;
    }
  }

  shouldOpenCircuit() {
    // Open circuit if failure threshold is exceeded
    if (this.failureCount >= this.threshold) {
      return true;
    }

    // Open circuit if failure rate is too high over monitoring period
    const totalRequests = this.metrics.totalSuccesses + this.metrics.totalFailures;
    if (totalRequests >= this.threshold) {
      const failureRate = this.metrics.totalFailures / totalRequests;
      return failureRate >= this.expectedFailureRate;
    }

    return false;
  }

  getState() {
    return {
      state: this.state,
      failureCount: this.failureCount,
      successCount: this.successCount,
      nextAttempt: this.nextAttempt,
      metrics: { ...this.metrics }
    };
  }

  reset() {
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;
    this.state = 'CLOSED';
    this.nextAttempt = 0;
    this.metrics = {
      totalRequests: 0,
      totalFailures: 0,
      totalSuccesses: 0,
      averageResponseTime: 0,
      lastResetTime: Date.now()
    };
  }
}

/**
 * Timeout wrapper for operations
 */
const withTimeout = (operation, timeoutMs = 30000) => {
  return Promise.race([
    operation(),
    new Promise((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Operation timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    })
  ]);
};

/**
 * Health check utility for services
 */
const createHealthCheck = (services = {}) => {
  return async () => {
    const results = {};
    const startTime = Date.now();

    for (const [serviceName, healthCheckFn] of Object.entries(services)) {
      try {
        const serviceStartTime = Date.now();
        await withTimeout(healthCheckFn(), 5000); // 5 second timeout for health checks
        results[serviceName] = {
          status: 'healthy',
          responseTime: Date.now() - serviceStartTime
        };
      } catch (error) {
        results[serviceName] = {
          status: 'unhealthy',
          error: error.message,
          responseTime: Date.now() - serviceStartTime
        };
      }
    }

    const overallHealthy = Object.values(results).every(result => result.status === 'healthy');
    
    return {
      status: overallHealthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      totalResponseTime: Date.now() - startTime,
      services: results
    };
  };
};

/**
 * Create a standardized error response
 */
const createErrorResponse = (code, message, statusCode = 500, details = null) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  error.isBusinessError = true;
  if (details) {
    error.details = details;
  }
  return error;
};

module.exports = {
  correlationId,
  requestTiming,
  errorHandler,
  asyncHandler,
  notFoundHandler,
  validateRequest,
  withRetry,
  withTimeout,
  CircuitBreaker,
  createHealthCheck,
  createErrorResponse,
  isRetryableError
};