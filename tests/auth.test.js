const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const request = require('supertest');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { DatabaseConnection } = require('../src/config/database');
const User = require('../src/models/User');
const authService = require('../src/services/authService');
const authRoutes = require('../src/routes/auth');

// Create test app without rate limiting
const createTestApp = () => {
  const app = express();
  
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  
  // Use auth routes without rate limiting
  app.use('/api/auth', authRoutes);
  
  return app;
};

describe('Authentication Module', () => {
  let mongoServer;
  let dbConnection;
  let app;

  beforeAll(async () => {
    // Disable rate limiting for tests
    process.env.NODE_ENV = 'test';
    
    // Start in-memory MongoDB instance
    mongoServer = await MongoMemoryServer.create();
    const mongoUri = mongoServer.getUri();
    
    // Create database connection
    dbConnection = new DatabaseConnection();
    await dbConnection.connect(mongoUri);
    
    // Create test app
    app = createTestApp();
  }, 30000);

  afterAll(async () => {
    // Clean up
    await dbConnection.disconnect();
    await mongoServer.stop();
  }, 30000);

  beforeEach(async () => {
    // Clear all collections before each test
    const collections = mongoose.connection.collections;
    for (const key in collections) {
      await collections[key].deleteMany({});
    }
  });

  describe('AuthService', () => {
    describe('User Registration', () => {
      test('should register a new user successfully', async () => {
        const userData = {
          username: 'testuser',
          email: 'test@example.com',
          password: 'Password123!',
          role: 'operator'
        };

        const result = await authService.registerUser(userData);

        expect(result.success).toBe(true);
        expect(result.user.username).toBe('testuser');
        expect(result.user.email).toBe('test@example.com');
        expect(result.user.role).toBe('operator');
        expect(result.tokens.accessToken).toBeDefined();
        expect(result.tokens.refreshToken).toBeDefined();
      });

      test('should reject duplicate username', async () => {
        const userData = {
          username: 'duplicate',
          email: 'test1@example.com',
          password: 'Password123!'
        };

        await authService.registerUser(userData);
        
        const duplicateResult = await authService.registerUser({
          ...userData,
          email: 'test2@example.com'
        });

        expect(duplicateResult.success).toBe(false);
        expect(duplicateResult.error).toContain('already exists');
      });

      test('should reject invalid email format', async () => {
        const userData = {
          username: 'testuser',
          email: 'invalid-email',
          password: 'Password123!'
        };

        const result = await authService.registerUser(userData);
        expect(result.success).toBe(false);
      });
    });

    describe('User Authentication', () => {
      let testUser;

      beforeEach(async () => {
        // Create test user
        const userData = {
          username: 'testuser',
          email: 'test@example.com',
          password: 'Password123!',
          role: 'operator'
        };
        
        const result = await authService.registerUser(userData);
        testUser = result.user;
      });

      test('should authenticate with valid credentials', async () => {
        const result = await authService.authenticateUser('testuser', 'Password123!');

        expect(result.success).toBe(true);
        expect(result.user.username).toBe('testuser');
        expect(result.tokens.accessToken).toBeDefined();
      });

      test('should authenticate with email instead of username', async () => {
        const result = await authService.authenticateUser('test@example.com', 'Password123!');

        expect(result.success).toBe(true);
        expect(result.user.email).toBe('test@example.com');
      });

      test('should reject invalid password', async () => {
        const result = await authService.authenticateUser('testuser', 'wrongpassword');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Invalid credentials');
      });

      test('should reject non-existent user', async () => {
        const result = await authService.authenticateUser('nonexistent', 'Password123!');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Invalid credentials');
      });

      test('should reject empty credentials', async () => {
        const result1 = await authService.authenticateUser('', 'Password123!');
        const result2 = await authService.authenticateUser('testuser', '');

        expect(result1.success).toBe(false);
        expect(result2.success).toBe(false);
        expect(result1.error).toContain('required');
        expect(result2.error).toContain('required');
      });
    });

    describe('Token Management', () => {
      let testUser;
      let tokens;

      beforeEach(async () => {
        const userData = {
          username: 'testuser',
          email: 'test@example.com',
          password: 'Password123!'
        };
        
        const result = await authService.registerUser(userData);
        testUser = result.user;
        tokens = result.tokens;
      });

      test('should validate valid token', async () => {
        const result = await authService.validateSession(tokens.accessToken);

        expect(result.success).toBe(true);
        expect(result.user.id.toString()).toBe(testUser.id.toString());
      });

      test('should reject invalid token', async () => {
        const result = await authService.validateSession('invalid-token');

        expect(result.success).toBe(false);
        expect(result.error).toContain('Invalid token');
      });

      test('should refresh access token', async () => {
        // Add small delay to ensure different timestamp
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        const result = await authService.refreshAccessToken(tokens.refreshToken);

        expect(result.success).toBe(true);
        expect(result.tokens.accessToken).toBeDefined();
        expect(result.tokens.accessToken).not.toEqual(tokens.accessToken);
      });

      test('should logout user', async () => {
        const result = await authService.logoutUser(tokens.accessToken);

        expect(result.success).toBe(true);
        expect(result.userId).toBeDefined();
      });
    });
  });

  describe('Authentication Routes', () => {
    describe('POST /api/auth/register', () => {
      test('should register new user', async () => {
        const userData = {
          username: 'testuser',
          email: 'test@example.com',
          password: 'Password123!'
        };

        const response = await request(app)
          .post('/api/auth/register')
          .send(userData)
          .expect(201);

        expect(response.body.success).toBe(true);
        expect(response.body.data.user.username).toBe('testuser');
        expect(response.body.data.accessToken).toBeDefined();
      });

      test('should reject missing fields', async () => {
        const response = await request(app)
          .post('/api/auth/register')
          .send({ username: 'testuser' })
          .expect(400);

        expect(response.body.success).toBe(false);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
      });
    });

    describe('POST /api/auth/login', () => {
      beforeEach(async () => {
        // Create test user
        const response = await request(app)
          .post('/api/auth/register')
          .send({
            username: 'testuser',
            email: 'test@example.com',
            password: 'Password123!'
          });
        
        if (response.status !== 201) {
          throw new Error(`Registration failed: ${JSON.stringify(response.body)}`);
        }
      });

      test('should login with valid credentials', async () => {
        const response = await request(app)
          .post('/api/auth/login')
          .send({
            identifier: 'testuser',
            password: 'Password123!'
          })
          .expect(200);

        expect(response.body.success).toBe(true);
        expect(response.body.data.user.username).toBe('testuser');
        expect(response.body.data.accessToken).toBeDefined();
      });

      test('should reject invalid credentials', async () => {
        const response = await request(app)
          .post('/api/auth/login')
          .send({
            identifier: 'testuser',
            password: 'wrongpassword'
          })
          .expect(401);

        expect(response.body.success).toBe(false);
        expect(response.body.error.code).toBe('AUTHENTICATION_FAILED');
      });
    });

    describe('GET /api/auth/validate', () => {
      let accessToken;

      beforeEach(async () => {
        const registerResponse = await request(app)
          .post('/api/auth/register')
          .send({
            username: 'testuser1',
            email: 'test1@example.com',
            password: 'Password123!'
          });
        
        if (registerResponse.status !== 201 || !registerResponse.body.data) {
          throw new Error(`Registration failed: ${JSON.stringify(registerResponse.body)}`);
        }
        
        accessToken = registerResponse.body.data.accessToken;
      });

      test('should validate valid token', async () => {
        const response = await request(app)
          .get('/api/auth/validate')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);

        expect(response.body.success).toBe(true);
        expect(response.body.data.user.username).toBe('testuser1');
      });

      test('should reject missing token', async () => {
        const response = await request(app)
          .get('/api/auth/validate')
          .expect(401);

        expect(response.body.success).toBe(false);
        expect(response.body.error.code).toBe('NO_TOKEN');
      });

      test('should reject invalid token', async () => {
        const response = await request(app)
          .get('/api/auth/validate')
          .set('Authorization', 'Bearer invalid-token')
          .expect(401);

        expect(response.body.success).toBe(false);
        expect(response.body.error.code).toBe('INVALID_TOKEN');
      });
    });

    describe('POST /api/auth/logout', () => {
      let accessToken;

      beforeEach(async () => {
        const registerResponse = await request(app)
          .post('/api/auth/register')
          .send({
            username: 'testuser2',
            email: 'test2@example.com',
            password: 'Password123!'
          });
        
        if (registerResponse.status !== 201 || !registerResponse.body.data) {
          throw new Error(`Registration failed: ${JSON.stringify(registerResponse.body)}`);
        }
        
        accessToken = registerResponse.body.data.accessToken;
      });

      test('should logout successfully', async () => {
        const response = await request(app)
          .post('/api/auth/logout')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);

        expect(response.body.success).toBe(true);
        expect(response.body.message).toContain('Logout successful');
      });

      test('should require authentication', async () => {
        const response = await request(app)
          .post('/api/auth/logout')
          .expect(401);

        expect(response.body.success).toBe(false);
        expect(response.body.error.code).toBe('NO_TOKEN');
      });
    });
  });
});