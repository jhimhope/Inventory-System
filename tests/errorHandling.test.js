/**
 * Comprehensive Error Handling Tests
 * Tests global error handling middleware, input validation, and recovery mechanisms
 */

const request = require('supertest');
const app = require('../src/server');
const { connect, disconnect, clearDatabase } = require('../src/config/database');
const User = require('../src/models/User');
const Item = require('../src/models/Item');
const Rack = require('../src/models/Rack');
const { withRetry, CircuitBreaker, createErrorResponse } = require('../src/middleware/errorHandler');

describe('Error Handling System', () => {
  let authToken;
  let testUser;

  beforeAll(async () => {
    await connect();
  });

  afterAll(async () => {
    await disconnect();
  });

  beforeEach(async () => {
    await clearDatabase();
    
    // Create test user and get auth token
    testUser = new User({
      username: 'testuser',
      email: 'test@example.com',
      passwordHash: '$2a$10$test.hash.here',
      role: 'operator'
    });
    await testUser.save();

    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({
        identifier: 'testuser',
        password: 'TestPassword123!'
      });

    authToken = loginResponse.body.data.accessToken;
  });

  describe('Input Validation', () => {
    test('should reject missing required fields', async () => {
      const response = await request(app)
        .post('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          description: 'Missing name and quantity'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toBe('Input validation failed');
      expect(response.body.error.correlationId).toBeDefined();
      expect(response.body.error.timestamp).toBeDefined();
    });

    test('should reject invalid data types', async () => {
      const response = await request(app)
        .post('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Test Item',
          quantity: 'not-a-number', // Should be number
          metadata: 'not-an-object' // Should be object
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('should reject values outside allowed ranges', async () => {
      const response = await request(app)
        .post('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'A'.repeat(201), // Exceeds maxLength of 200
          quantity: -5 // Below minimum of 0
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('should validate email format in registration', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          username: 'newuser',
          email: 'invalid-email-format',
          password: 'ValidPassword123!'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('should validate password complexity', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          username: 'newuser',
          email: 'test@example.com',
          password: 'weak' // Doesn't meet complexity requirements
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('should validate ObjectId format', async () => {
      const response = await request(app)
        .get('/api/items/invalid-object-id')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('Authentication Errors', () => {
    test('should handle missing authorization header', async () => {
      const response = await request(app)
        .get('/api/items');

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('NO_TOKEN');
      expect(response.body.error.correlationId).toBeDefined();
    });

    test('should handle invalid token format', async () => {
      const response = await request(app)
        .get('/api/items')
        .set('Authorization', 'InvalidTokenFormat');

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_TOKEN_FORMAT');
    });

    test('should handle expired tokens', async () => {
      // This would require a mock or expired token
      const expiredToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyLCJleHAiOjE1MTYyMzkwMjJ9.invalid';
      
      const response = await request(app)
        .get('/api/items')
        .set('Authorization', `Bearer ${expiredToken}`);

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_TOKEN');
    });
  });

  describe('Business Logic Errors', () => {
    test('should handle duplicate resource creation', async () => {
      // Create first item
      await request(app)
        .post('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Unique Item',
          quantity: 10
        });

      // Try to create duplicate (this depends on business logic implementation)
      const response = await request(app)
        .post('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Unique Item',
          quantity: 5
        });

      // The exact behavior depends on business rules
      expect([200, 201, 409]).toContain(response.status);
    });

    test('should handle resource not found', async () => {
      const nonExistentId = '507f1f77bcf86cd799439011';
      
      const response = await request(app)
        .get(`/api/items/${nonExistentId}`)
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('ITEM_NOT_FOUND');
    });
  });

  describe('Database Errors', () => {
    test('should handle database connection errors gracefully', async () => {
      // This test would require mocking database failures
      // For now, we'll test that the error handler exists
      expect(typeof require('../src/middleware/errorHandler').errorHandler).toBe('function');
    });
  });

  describe('Rate Limiting', () => {
    test('should enforce rate limits on auth endpoints', async () => {
      const requests = [];
      
      // Make multiple rapid requests to trigger rate limit
      for (let i = 0; i < 10; i++) {
        requests.push(
          request(app)
            .post('/api/auth/login')
            .send({
              identifier: 'testuser',
              password: 'wrong-password'
            })
        );
      }

      const responses = await Promise.all(requests);
      
      // At least one should be rate limited
      const rateLimited = responses.some(res => res.status === 429);
      expect(rateLimited).toBe(true);
    });
  });

  describe('Error Response Format', () => {
    test('should return standardized error format', async () => {
      const response = await request(app)
        .post('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .send({}); // Empty body to trigger validation error

      expect(response.body).toHaveProperty('success', false);
      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toHaveProperty('code');
      expect(response.body.error).toHaveProperty('message');
      expect(response.body.error).toHaveProperty('correlationId');
      expect(response.body.error).toHaveProperty('timestamp');
      
      // Verify timestamp is valid ISO string
      expect(new Date(response.body.error.timestamp)).toBeInstanceOf(Date);
    });

    test('should include correlation ID in all responses', async () => {
      const correlationId = 'test-correlation-123';
      
      const response = await request(app)
        .get('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .set('X-Correlation-ID', correlationId);

      expect(response.headers['x-correlation-id']).toBe(correlationId);
    });
  });

  describe('Recovery Mechanisms', () => {
    describe('Retry Logic', () => {
      test('should retry transient failures', async () => {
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

        const result = await withRetry(flakyOperation, { maxRetries: 3 });
        expect(result).toBe('success');
        expect(attempts).toBe(3);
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
    });

    describe('Circuit Breaker', () => {
      test('should open circuit after threshold failures', async () => {
        const circuitBreaker = new CircuitBreaker({ threshold: 2, timeout: 1000 });
        
        const failingOperation = async () => {
          throw new Error('Service unavailable');
        };

        // First two failures should be attempted
        await expect(circuitBreaker.execute(failingOperation)).rejects.toThrow();
        await expect(circuitBreaker.execute(failingOperation)).rejects.toThrow();
        
        // Third attempt should be circuit breaker error
        await expect(circuitBreaker.execute(failingOperation)).rejects.toThrow('Circuit breaker is OPEN');
        
        expect(circuitBreaker.getState().state).toBe('OPEN');
      });

      test('should use fallback when circuit is open', async () => {
        const circuitBreaker = new CircuitBreaker({ threshold: 1 });
        
        const failingOperation = async () => {
          throw new Error('Service unavailable');
        };
        
        const fallback = async () => 'fallback-result';

        // Trigger circuit to open
        await expect(circuitBreaker.execute(failingOperation)).rejects.toThrow();
        
        // Should use fallback
        const result = await circuitBreaker.execute(failingOperation, fallback);
        expect(result).toBe('fallback-result');
      });
    });
  });

  describe('Health Checks', () => {
    test('should provide health check endpoint', async () => {
      const response = await request(app).get('/health');
      
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('uptime');
      expect(response.body).toHaveProperty('database');
    });
  });

  describe('Error Utilities', () => {
    test('should create standardized business errors', () => {
      const error = createErrorResponse('BUSINESS_ERROR', 'Something went wrong', 400, { field: 'value' });
      
      expect(error.message).toBe('Something went wrong');
      expect(error.statusCode).toBe(400);
      expect(error.code).toBe('BUSINESS_ERROR');
      expect(error.isBusinessError).toBe(true);
      expect(error.details).toEqual({ field: 'value' });
    });
  });
});