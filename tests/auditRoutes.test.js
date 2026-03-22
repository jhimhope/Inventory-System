const request = require('supertest');
const express = require('express');
const auditRoutes = require('../src/routes/audit');
const auditService = require('../src/services/auditService');
const auditCleanup = require('../src/utils/auditCleanup');
const { authenticate, authorize } = require('../src/middleware/auth');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

// Mock dependencies
jest.mock('../src/services/auditService');
jest.mock('../src/utils/auditCleanup');

// Mock auth middleware with proper implementations
jest.mock('../src/middleware/auth', () => ({
  authenticate: jest.fn((req, res, next) => {
    req.user = { id: 'test-user-id', role: 'admin' };
    next();
  }),
  authorize: jest.fn(() => (req, res, next) => next())
}));

describe('Audit Routes', () => {
  let app;
  let mongoServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    const mongoUri = mongoServer.getUri();
    await mongoose.connect(mongoUri);

    app = express();
    app.use(express.json());
    app.use('/api/audit', auditRoutes);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Mock authentication middleware
    authenticate.mockImplementation((req, res, next) => {
      req.user = { id: 'user123', username: 'testuser', role: 'operator' };
      next();
    });

    // Mock authorization middleware
    authorize.mockImplementation((roles) => (req, res, next) => {
      next();
    });
  });

  describe('GET /api/audit/user/:userId', () => {
    it('should get user activity successfully', async () => {
      const mockActivity = [
        {
          _id: 'log1',
          action: 'create',
          entityType: 'item',
          timestamp: new Date(),
          success: true,
          userId: { username: 'testuser', email: 'test@example.com' }
        },
        {
          _id: 'log2',
          action: 'update',
          entityType: 'item',
          timestamp: new Date(),
          success: true,
          userId: { username: 'testuser', email: 'test@example.com' }
        }
      ];

      auditService.getUserActivity.mockResolvedValue(mockActivity);

      const response = await request(app)
        .get('/api/audit/user/user123')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.activity).toEqual(mockActivity);
      expect(response.body.data.userId).toBe('user123');
      expect(auditService.getUserActivity).toHaveBeenCalledWith('user123', 50);
    });

    it('should handle custom limit parameter', async () => {
      auditService.getUserActivity.mockResolvedValue([]);

      await request(app)
        .get('/api/audit/user/user123?limit=100')
        .expect(200);

      expect(auditService.getUserActivity).toHaveBeenCalledWith('user123', 100);
    });

    it('should handle service errors', async () => {
      auditService.getUserActivity.mockRejectedValue(new Error('Database error'));

      const response = await request(app)
        .get('/api/audit/user/user123')
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('AUDIT_FETCH_ERROR');
    });

    it('should validate userId parameter', async () => {
      const response = await request(app)
        .get('/api/audit/user/')
        .expect(404);
    });
  });

  describe('GET /api/audit/entity/:entityType/:entityId', () => {
    it('should get entity history successfully', async () => {
      const mockHistory = [
        {
          _id: 'log1',
          action: 'create',
          entityType: 'item',
          entityId: 'item123',
          timestamp: new Date(),
          success: true
        },
        {
          _id: 'log2',
          action: 'update',
          entityType: 'item',
          entityId: 'item123',
          timestamp: new Date(),
          success: true
        }
      ];

      auditService.getEntityHistory.mockResolvedValue(mockHistory);

      const response = await request(app)
        .get('/api/audit/entity/item/item123')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.history).toEqual(mockHistory);
      expect(response.body.data.entityType).toBe('item');
      expect(response.body.data.entityId).toBe('item123');
      expect(auditService.getEntityHistory).toHaveBeenCalledWith('item', 'item123', 50);
    });

    it('should handle custom limit parameter', async () => {
      auditService.getEntityHistory.mockResolvedValue([]);

      await request(app)
        .get('/api/audit/entity/rack/rack456?limit=25')
        .expect(200);

      expect(auditService.getEntityHistory).toHaveBeenCalledWith('rack', 'rack456', 25);
    });

    it('should handle service errors', async () => {
      auditService.getEntityHistory.mockRejectedValue(new Error('Database error'));

      const response = await request(app)
        .get('/api/audit/entity/item/item123')
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('AUDIT_FETCH_ERROR');
    });
  });

  describe('GET /api/audit/failed', () => {
    it('should get failed actions successfully', async () => {
      const mockFailedActions = [
        {
          _id: 'log1',
          action: 'delete',
          entityType: 'item',
          timestamp: new Date(),
          success: false,
          errorMessage: 'Item not found'
        },
        {
          _id: 'log2',
          action: 'update',
          entityType: 'rack',
          timestamp: new Date(),
          success: false,
          errorMessage: 'Insufficient capacity'
        }
      ];

      auditService.getFailedActions.mockResolvedValue(mockFailedActions);

      const response = await request(app)
        .get('/api/audit/failed')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.failedActions).toEqual(mockFailedActions);
      expect(auditService.getFailedActions).toHaveBeenCalledWith(24);
    });

    it('should handle custom time range parameter', async () => {
      auditService.getFailedActions.mockResolvedValue([]);

      await request(app)
        .get('/api/audit/failed?hours=48')
        .expect(200);

      expect(auditService.getFailedActions).toHaveBeenCalledWith(48);
    });

    it('should require admin role', async () => {
      // Mock authorization to reject non-admin users
      authorize.mockImplementation((roles) => (req, res, next) => {
        if (!roles.includes(req.user.role)) {
          return res.status(403).json({ error: 'Insufficient permissions' });
        }
        next();
      });

      const response = await request(app)
        .get('/api/audit/failed')
        .expect(403);

      expect(response.body.error).toBe('Insufficient permissions');
    });
  });

  describe('GET /api/audit/summary', () => {
    it('should get activity summary successfully', async () => {
      const mockSummary = [
        {
          _id: { action: 'create', entityType: 'item', success: true },
          count: 15,
          avgDuration: 125.5
        },
        {
          _id: { action: 'update', entityType: 'item', success: true },
          count: 8,
          avgDuration: 89.2
        },
        {
          _id: { action: 'delete', entityType: 'item', success: false },
          count: 2,
          avgDuration: 45.0
        }
      ];

      auditService.getActivitySummary.mockResolvedValue(mockSummary);

      const response = await request(app)
        .get('/api/audit/summary')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.summary).toEqual(mockSummary);
      expect(auditService.getActivitySummary).toHaveBeenCalledWith(24);
    });

    it('should handle custom time range parameter', async () => {
      auditService.getActivitySummary.mockResolvedValue([]);

      await request(app)
        .get('/api/audit/summary?hours=72')
        .expect(200);

      expect(auditService.getActivitySummary).toHaveBeenCalledWith(72);
    });

    it('should require admin role', async () => {
      authorize.mockImplementation((roles) => (req, res, next) => {
        if (!roles.includes(req.user.role)) {
          return res.status(403).json({ error: 'Insufficient permissions' });
        }
        next();
      });

      const response = await request(app)
        .get('/api/audit/summary')
        .expect(403);

      expect(response.body.error).toBe('Insufficient permissions');
    });
  });

  describe('POST /api/audit/cleanup', () => {
    it('should run manual cleanup successfully', async () => {
      const mockCleanupResult = {
        success: true,
        deletedCount: 150,
        cutoffDate: new Date()
      };

      auditService.cleanupOldLogs.mockResolvedValue(mockCleanupResult);

      const response = await request(app)
        .post('/api/audit/cleanup')
        .send({ retentionDays: 180 })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.result).toEqual(mockCleanupResult);
      expect(auditService.cleanupOldLogs).toHaveBeenCalledWith(180);
    });

    it('should use default retention days if not provided', async () => {
      const mockCleanupResult = {
        success: true,
        deletedCount: 75,
        cutoffDate: new Date()
      };

      auditService.cleanupOldLogs.mockResolvedValue(mockCleanupResult);

      await request(app)
        .post('/api/audit/cleanup')
        .send({})
        .expect(200);

      expect(auditService.cleanupOldLogs).toHaveBeenCalledWith(365);
    });

    it('should handle cleanup failure', async () => {
      const mockCleanupResult = {
        success: false,
        error: 'Database connection failed'
      };

      auditService.cleanupOldLogs.mockResolvedValue(mockCleanupResult);

      const response = await request(app)
        .post('/api/audit/cleanup')
        .send({ retentionDays: 90 })
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toBe('Cleanup operation failed');
    });

    it('should require admin role', async () => {
      authorize.mockImplementation((roles) => (req, res, next) => {
        if (!roles.includes(req.user.role)) {
          return res.status(403).json({ error: 'Insufficient permissions' });
        }
        next();
      });

      const response = await request(app)
        .post('/api/audit/cleanup')
        .send({ retentionDays: 180 })
        .expect(403);

      expect(response.body.error).toBe('Insufficient permissions');
    });
  });

  describe('GET /api/audit/cleanup/status', () => {
    it('should get cleanup status successfully', async () => {
      const mockStatus = {
        isRunning: true,
        retentionDays: 365,
        cleanupIntervalHours: 24,
        nextCleanup: '2024-01-16T10:00:00.000Z'
      };

      auditCleanup.getStatus.mockReturnValue(mockStatus);

      const response = await request(app)
        .get('/api/audit/cleanup/status')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toEqual(mockStatus);
      expect(auditCleanup.getStatus).toHaveBeenCalled();
    });

    it('should handle status retrieval errors', async () => {
      auditCleanup.getStatus.mockImplementation(() => {
        throw new Error('Status unavailable');
      });

      const response = await request(app)
        .get('/api/audit/cleanup/status')
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('STATUS_FETCH_ERROR');
    });

    it('should require admin role', async () => {
      authorize.mockImplementation((roles) => (req, res, next) => {
        if (!roles.includes(req.user.role)) {
          return res.status(403).json({ error: 'Insufficient permissions' });
        }
        next();
      });

      const response = await request(app)
        .get('/api/audit/cleanup/status')
        .expect(403);

      expect(response.body.error).toBe('Insufficient permissions');
    });
  });

  describe('GET /api/audit/my-activity', () => {
    it('should get current user activity successfully', async () => {
      const mockActivity = [
        {
          _id: 'log1',
          action: 'create',
          entityType: 'item',
          timestamp: new Date(),
          success: true
        },
        {
          _id: 'log2',
          action: 'update',
          entityType: 'rack',
          timestamp: new Date(),
          success: true
        }
      ];

      auditService.getUserActivity.mockResolvedValue(mockActivity);

      const response = await request(app)
        .get('/api/audit/my-activity')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.activity).toEqual(mockActivity);
      expect(auditService.getUserActivity).toHaveBeenCalledWith('user123', 20);
    });

    it('should handle custom limit parameter', async () => {
      auditService.getUserActivity.mockResolvedValue([]);

      await request(app)
        .get('/api/audit/my-activity?limit=50')
        .expect(200);

      expect(auditService.getUserActivity).toHaveBeenCalledWith('user123', 50);
    });

    it('should handle service errors', async () => {
      auditService.getUserActivity.mockRejectedValue(new Error('Database error'));

      const response = await request(app)
        .get('/api/audit/my-activity')
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('AUDIT_FETCH_ERROR');
    });

    it('should require authentication', async () => {
      authenticate.mockImplementation((req, res, next) => {
        res.status(401).json({ error: 'Authentication required' });
      });

      const response = await request(app)
        .get('/api/audit/my-activity')
        .expect(401);

      expect(response.body.error).toBe('Authentication required');
    });
  });

  describe('Error Handling', () => {
    it('should handle malformed JSON in request body', async () => {
      const response = await request(app)
        .post('/api/audit/cleanup')
        .set('Content-Type', 'application/json')
        .send('{"invalid": json}')
        .expect(400);
    });

    it('should handle missing required parameters gracefully', async () => {
      auditService.getUserActivity.mockResolvedValue([]);

      const response = await request(app)
        .get('/api/audit/user/')
        .expect(404);
    });

    it('should handle invalid parameter types', async () => {
      auditService.getUserActivity.mockResolvedValue([]);

      await request(app)
        .get('/api/audit/user/user123?limit=invalid')
        .expect(200);

      // Should use NaN which gets converted to default
      expect(auditService.getUserActivity).toHaveBeenCalledWith('user123', NaN);
    });
  });

  describe('Response Format', () => {
    it('should return consistent response format for successful requests', async () => {
      auditService.getUserActivity.mockResolvedValue([]);

      const response = await request(app)
        .get('/api/audit/user/user123')
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('message');
      expect(response.body).toHaveProperty('data');
      expect(response.body).toHaveProperty('timestamp');
      expect(new Date(response.body.timestamp)).toBeInstanceOf(Date);
    });

    it('should return consistent error format for failed requests', async () => {
      auditService.getUserActivity.mockRejectedValue(new Error('Test error'));

      const response = await request(app)
        .get('/api/audit/user/user123')
        .expect(500);

      expect(response.body).toHaveProperty('success', false);
      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toHaveProperty('code');
      expect(response.body.error).toHaveProperty('message');
      expect(response.body.error).toHaveProperty('timestamp');
    });
  });

  describe('Authorization Levels', () => {
    it('should allow operators to access their own activity', async () => {
      authenticate.mockImplementation((req, res, next) => {
        req.user = { id: 'user123', username: 'operator', role: 'operator' };
        next();
      });

      auditService.getUserActivity.mockResolvedValue([]);

      await request(app)
        .get('/api/audit/my-activity')
        .expect(200);
    });

    it('should restrict admin-only endpoints to admin users', async () => {
      authenticate.mockImplementation((req, res, next) => {
        req.user = { id: 'user123', username: 'operator', role: 'operator' };
        next();
      });

      authorize.mockImplementation((roles) => (req, res, next) => {
        if (!roles.includes(req.user.role)) {
          return res.status(403).json({ 
            success: false,
            error: { 
              code: 'INSUFFICIENT_PERMISSIONS',
              message: 'Admin access required'
            }
          });
        }
        next();
      });

      const response = await request(app)
        .get('/api/audit/failed')
        .expect(403);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INSUFFICIENT_PERMISSIONS');
    });
  });
});