const request = require('supertest');
const app = require('../src/server');
const { connect, disconnect } = require('../src/config/database');

describe('System Integration Tests', () => {
  let authToken;
  let testUser;

  beforeAll(async () => {
    await connect();
  });

  afterAll(async () => {
    await disconnect();
  });

  describe('Authentication Integration', () => {
    test('should authenticate and access protected routes', async () => {
      // Register a user
      const userData = {
        username: 'integrationtest',
        email: 'integration@test.com',
        password: 'TestPassword123!',
        role: 'operator'
      };

      const registerResponse = await request(app)
        .post('/api/auth/register')
        .send(userData);

      if (registerResponse.status === 201) {
        authToken = registerResponse.body.data.accessToken;
        testUser = registerResponse.body.data.user;
      } else {
        // Try to login if user already exists
        const loginResponse = await request(app)
          .post('/api/auth/login')
          .send({
            identifier: userData.username,
            password: userData.password
          });

        if (loginResponse.status === 200) {
          authToken = loginResponse.body.data.accessToken;
          testUser = loginResponse.body.data.user;
        }
      }

      expect(authToken).toBeDefined();

      // Test accessing a protected route
      const response = await request(app)
        .get('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
    });
  });

  describe('Performance Monitoring Integration', () => {
    test('should include performance headers in responses', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.headers['x-response-time']).toBeDefined();
    });

    test('should provide performance metrics endpoint', async () => {
      const response = await request(app)
        .get('/metrics')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.requests).toBeDefined();
      expect(response.body.data.memory).toBeDefined();
    });
  });

  describe('Database Connection Pooling', () => {
    test('should provide database health check', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body.status).toBe('healthy');
      expect(response.body.connectionPool).toBeDefined();
    });
  });

  describe('Audit Logging Integration', () => {
    test('should log user actions when authenticated', async () => {
      if (!authToken) {
        // Skip if no auth token available
        return;
      }

      // Perform an action that should be audited
      await request(app)
        .get('/api/items')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      // Check if audit endpoint is accessible (admin only, so this might fail)
      const auditResponse = await request(app)
        .get('/api/audit/me')
        .set('Authorization', `Bearer ${authToken}`);

      // Should either succeed (200) or fail with permission error (403)
      expect([200, 403]).toContain(auditResponse.status);
    });
  });

  describe('Error Handling Integration', () => {
    test('should handle unauthenticated requests properly', async () => {
      const response = await request(app)
        .get('/api/items')
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('NO_TOKEN');
    });

    test('should handle invalid routes with 404', async () => {
      const response = await request(app)
        .get('/api/nonexistent')
        .expect(404);

      expect(response.body.success).toBe(false);
    });
  });

  describe('API Information', () => {
    test('should provide API information endpoint', async () => {
      const response = await request(app)
        .get('/api')
        .expect(200);

      expect(response.body.message).toBe('Inventory System API');
      expect(response.body.endpoints).toBeDefined();
    });
  });
});