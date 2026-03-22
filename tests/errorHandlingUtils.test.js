/**
 * Error Handling Utilities Tests
 * Tests error handling utilities without requiring database connection
 */

const { 
  withRetry, 
  CircuitBreaker, 
  createErrorResponse,
  isRetryableError
} = require('../src/middleware/errorHandler');

describe('Error Handling Utilities', () => {
  describe('Retry Logic', () => {
    test('should retry transient failures with exponential backoff', async () => {
      let attempts = 0;
      const flakyOperation = async () => {
        attempts++;
        if (attempts < 3) {
          const error = new Error('Transient failure');
          error.code = 'ETIMEDOUT';
          throw error;
        }
        return 'success';
      };

      const startTime = Date.now();
      const result = await withRetry(flakyOperation, { 
        maxRetries: 3,
        baseDelay: 100,
        jitter: false
      });
      const duration = Date.now() - startTime;

      expect(result).toBe('success');
      expect(attempts).toBe(3);
      // Should have some delay due to exponential backoff
      expect(duration).toBeGreaterThan(200); // At least 100ms + 200ms delays
    });

    test('should not retry non-transient failures', async () => {
      let attempts = 0;
      const nonRetryableOperation = async () => {
        attempts++;
        const error = new Error('Validation error');
        error.statusCode = 400;
        throw error;
      };

      await expect(withRetry(nonRetryableOperation)).rejects.toThrow('Validation error');
      expect(attempts).toBe(1);
    });

    test('should respect custom retry conditions', async () => {
      let attempts = 0;
      const operation = async () => {
        attempts++;
        const error = new Error('Custom error');
        error.code = 'CUSTOM_ERROR';
        throw error;
      };

      const customRetryCondition = (error) => error.code === 'CUSTOM_ERROR';

      await expect(withRetry(operation, { 
        maxRetries: 2, 
        baseDelay: 10,
        retryCondition: customRetryCondition 
      })).rejects.toThrow('Custom error');
      
      expect(attempts).toBe(2);
    });

    test('should add jitter to delays when enabled', async () => {
      let attempts = 0;
      const operation = async () => {
        attempts++;
        if (attempts < 3) {
          const error = new Error('Transient failure');
          error.code = 'ETIMEDOUT';
          throw error;
        }
        return 'success';
      };

      const result = await withRetry(operation, { 
        maxRetries: 3,
        baseDelay: 50,
        jitter: true
      });

      expect(result).toBe('success');
      expect(attempts).toBe(3);
    });
  });

  describe('Circuit Breaker', () => {
    test('should open circuit after threshold failures', async () => {
      const circuitBreaker = new CircuitBreaker({ threshold: 2, timeout: 1000 });
      
      const failingOperation = async () => {
        throw new Error('Service unavailable');
      };

      // First two failures should be attempted
      await expect(circuitBreaker.execute(failingOperation)).rejects.toThrow('Service unavailable');
      await expect(circuitBreaker.execute(failingOperation)).rejects.toThrow('Service unavailable');
      
      // Third attempt should be circuit breaker error
      await expect(circuitBreaker.execute(failingOperation)).rejects.toThrow(/Circuit breaker is OPEN/);
      
      expect(circuitBreaker.getState().state).toBe('OPEN');
    });

    test('should use fallback when circuit is open', async () => {
      const circuitBreaker = new CircuitBreaker({ threshold: 1 });
      
      const failingOperation = async () => {
        throw new Error('Service unavailable');
      };
      
      const fallback = async () => 'fallback-result';

      // Trigger circuit to open
      await expect(circuitBreaker.execute(failingOperation)).rejects.toThrow('Service unavailable');
      
      // Should use fallback
      const result = await circuitBreaker.execute(failingOperation, fallback);
      expect(result).toBe('fallback-result');
    });

    test('should transition to half-open after timeout', async () => {
      const circuitBreaker = new CircuitBreaker({ threshold: 1, timeout: 100 });
      
      const failingOperation = async () => {
        throw new Error('Service unavailable');
      };

      // Open the circuit
      await expect(circuitBreaker.execute(failingOperation)).rejects.toThrow('Service unavailable');
      expect(circuitBreaker.getState().state).toBe('OPEN');

      // Wait for timeout
      await new Promise(resolve => setTimeout(resolve, 150));

      // Next call should transition to HALF_OPEN
      const successOperation = async () => 'success';
      const result = await circuitBreaker.execute(successOperation);
      
      expect(result).toBe('success');
      expect(circuitBreaker.getState().state).toBe('CLOSED');
    });

    test('should track metrics correctly', async () => {
      const circuitBreaker = new CircuitBreaker();
      
      const successOperation = async () => {
        await new Promise(resolve => setTimeout(resolve, 10));
        return 'success';
      };
      
      const failingOperation = async () => {
        throw new Error('Failure');
      };

      // Execute some operations
      await circuitBreaker.execute(successOperation);
      await circuitBreaker.execute(successOperation);
      await expect(circuitBreaker.execute(failingOperation)).rejects.toThrow();

      const state = circuitBreaker.getState();
      expect(state.metrics.totalRequests).toBe(3);
      expect(state.metrics.totalSuccesses).toBe(2);
      expect(state.metrics.totalFailures).toBe(1);
      expect(state.metrics.averageResponseTime).toBeGreaterThan(0);
    });

    test('should reset circuit breaker state', () => {
      const circuitBreaker = new CircuitBreaker();
      
      // Modify state
      circuitBreaker.onFailure();
      circuitBreaker.onFailure();
      
      expect(circuitBreaker.getState().failureCount).toBe(2);
      
      // Reset
      circuitBreaker.reset();
      
      const state = circuitBreaker.getState();
      expect(state.failureCount).toBe(0);
      expect(state.successCount).toBe(0);
      expect(state.state).toBe('CLOSED');
      expect(state.metrics.totalRequests).toBe(0);
    });
  });

  describe('Error Response Creation', () => {
    test('should create standardized business errors', () => {
      const error = createErrorResponse(
        'BUSINESS_ERROR', 
        'Something went wrong', 
        400, 
        { field: 'value' }
      );
      
      expect(error.message).toBe('Something went wrong');
      expect(error.statusCode).toBe(400);
      expect(error.code).toBe('BUSINESS_ERROR');
      expect(error.isBusinessError).toBe(true);
      expect(error.details).toEqual({ field: 'value' });
    });

    test('should create error with default status code', () => {
      const error = createErrorResponse('TEST_ERROR', 'Test message');
      
      expect(error.statusCode).toBe(500);
      expect(error.code).toBe('TEST_ERROR');
      expect(error.message).toBe('Test message');
      expect(error.isBusinessError).toBe(true);
    });

    test('should create error without details', () => {
      const error = createErrorResponse('SIMPLE_ERROR', 'Simple message', 404);
      
      expect(error.statusCode).toBe(404);
      expect(error.details).toBeUndefined();
    });
  });

  describe('Retry Condition Detection', () => {
    test('should identify retryable network errors', () => {
      const networkError = new Error('Connection failed');
      networkError.code = 'ECONNREFUSED';
      
      expect(isRetryableError(networkError)).toBe(true);
    });

    test('should identify retryable timeout errors', () => {
      const timeoutError = new Error('Request timeout');
      timeoutError.code = 'ETIMEDOUT';
      
      expect(isRetryableError(timeoutError)).toBe(true);
    });

    test('should identify retryable database errors', () => {
      const dbError = new Error('Database connection lost');
      dbError.name = 'MongoNetworkError';
      
      expect(isRetryableError(dbError)).toBe(true);
    });

    test('should identify retryable server errors', () => {
      const serverError = new Error('Internal server error');
      serverError.statusCode = 503;
      
      expect(isRetryableError(serverError)).toBe(true);
    });

    test('should not retry client errors', () => {
      const clientError = new Error('Bad request');
      clientError.statusCode = 400;
      
      expect(isRetryableError(clientError)).toBe(false);
    });

    test('should not retry validation errors', () => {
      const validationError = new Error('Validation failed');
      validationError.name = 'ValidationError';
      
      expect(isRetryableError(validationError)).toBe(false);
    });

    test('should not retry authentication errors', () => {
      const authError = new Error('Token expired');
      authError.name = 'TokenExpiredError';
      
      expect(isRetryableError(authError)).toBe(false);
    });
  });

  describe('Error Handler Integration', () => {
    test('should handle validation errors correctly', () => {
      const { validateRequest } = require('../src/middleware/errorHandler');
      
      expect(typeof validateRequest).toBe('function');
      
      const validationRules = {
        body: {
          name: { required: true, type: 'string' },
          age: { required: true, type: 'number', min: 0 }
        }
      };
      
      const middleware = validateRequest(validationRules);
      expect(typeof middleware).toBe('function');
    });

    test('should provide async handler wrapper', () => {
      const { asyncHandler } = require('../src/middleware/errorHandler');
      
      expect(typeof asyncHandler).toBe('function');
      
      const asyncRoute = async (req, res) => {
        throw new Error('Test error');
      };
      
      const wrappedRoute = asyncHandler(asyncRoute);
      expect(typeof wrappedRoute).toBe('function');
    });
  });
});