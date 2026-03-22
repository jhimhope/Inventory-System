const auditService = require('../src/services/auditService');
const AuditLog = require('../src/models/AuditLog');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

// Create a simple User model for testing
const userSchema = new mongoose.Schema({
  username: String,
  email: String
});
const User = mongoose.model('User', userSchema);

describe('AuditService', () => {
  let mongoServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    const mongoUri = mongoServer.getUri();
    await mongoose.connect(mongoUri);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await AuditLog.deleteMany({});
  });

  describe('logAction', () => {
    it('should log a successful action with all metadata', async () => {
      const mockRequest = {
        correlationId: 'test-correlation-id',
        ip: '127.0.0.1',
        get: jest.fn((header) => {
          const headers = {
            'User-Agent': 'test-agent',
            'Content-Type': 'application/json'
          };
          return headers[header];
        }),
        originalUrl: '/api/items',
        method: 'POST'
      };

      const actionData = {
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId: new mongoose.Types.ObjectId(),
        changes: { name: 'Test Item', quantity: 10 },
        request: mockRequest,
        success: true,
        duration: 150
      };

      const result = await auditService.logAction(actionData);

      expect(result).toBeTruthy();
      expect(result.action).toBe('create');
      expect(result.entityType).toBe('item');
      expect(result.success).toBe(true);
      expect(result.duration).toBe(150);
      expect(result.ipAddress).toBe('127.0.0.1');
      expect(result.userAgent).toBe('test-agent');
      expect(result.metadata.correlationId).toBe('test-correlation-id');
      expect(result.metadata.endpoint).toBe('/api/items');
      expect(result.metadata.method).toBe('POST');
    });

    it('should generate correlation ID if not present in request', async () => {
      const mockRequest = {
        ip: '127.0.0.1',
        get: jest.fn(() => null),
        originalUrl: '/api/items',
        method: 'POST'
      };

      const actionData = {
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId: new mongoose.Types.ObjectId(),
        request: mockRequest
      };

      const result = await auditService.logAction(actionData);

      expect(result.metadata.correlationId).toBeDefined();
      expect(typeof result.metadata.correlationId).toBe('string');
      expect(result.metadata.correlationId.length).toBeGreaterThan(0);
    });

    it('should log failed actions with error messages', async () => {
      const actionData = {
        action: 'delete',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId: new mongoose.Types.ObjectId(),
        success: false,
        errorMessage: 'Item not found',
        duration: 50
      };

      const result = await auditService.logAction(actionData);

      expect(result.success).toBe(false);
      expect(result.errorMessage).toBe('Item not found');
      expect(result.duration).toBe(50);
    });

    it('should handle missing request object gracefully', async () => {
      const actionData = {
        action: 'update',
        entityType: 'rack',
        entityId: new mongoose.Types.ObjectId(),
        userId: new mongoose.Types.ObjectId(),
        changes: { capacity: 200 }
      };

      const result = await auditService.logAction(actionData);

      expect(result).toBeTruthy();
      expect(result.ipAddress).toBeNull();
      expect(result.userAgent).toBeNull();
      expect(result.metadata.correlationId).toBeDefined();
    });

    it('should not throw error if audit logging fails', async () => {
      // Mock AuditLog.logAction to throw an error
      const originalLogAction = AuditLog.logAction;
      AuditLog.logAction = jest.fn().mockRejectedValue(new Error('Database error'));

      const actionData = {
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId: new mongoose.Types.ObjectId()
      };

      const result = await auditService.logAction(actionData);

      expect(result).toBeNull();
      
      // Restore original method
      AuditLog.logAction = originalLogAction;
    });
  });

  describe('logAuthEvent', () => {
    it('should log successful login event', async () => {
      const mockRequest = {
        ip: '192.168.1.100',
        get: jest.fn(() => 'Mozilla/5.0'),
        originalUrl: '/api/auth/login',
        method: 'POST',
        body: { username: 'testuser' }
      };

      const userId = new mongoose.Types.ObjectId();
      const result = await auditService.logAuthEvent('login', userId, mockRequest, true, null, 200);

      expect(result.action).toBe('login');
      expect(result.entityType).toBe('session');
      expect(result.userId.toString()).toBe(userId.toString());
      expect(result.success).toBe(true);
      expect(result.duration).toBe(200);
      expect(result.metadata.authEvent).toBe(true);
      expect(result.metadata.username).toBe('testuser');
    });

    it('should log failed login attempt', async () => {
      const mockRequest = {
        ip: '192.168.1.100',
        get: jest.fn(() => 'Mozilla/5.0'),
        originalUrl: '/api/auth/login',
        method: 'POST',
        body: { username: 'baduser' }
      };

      // For failed login, we need to provide a dummy userId since the schema requires it
      const dummyUserId = new mongoose.Types.ObjectId();
      const result = await auditService.logAuthEvent('login', dummyUserId, mockRequest, false, 'Invalid credentials', 100);

      expect(result.action).toBe('login');
      expect(result.success).toBe(false);
      expect(result.errorMessage).toBe('Invalid credentials');
      expect(result.metadata.username).toBe('baduser');
    });

    it('should log logout event', async () => {
      const mockRequest = {
        ip: '192.168.1.100',
        get: jest.fn(() => 'Mozilla/5.0'),
        originalUrl: '/api/auth/logout',
        method: 'POST'
      };

      const userId = new mongoose.Types.ObjectId();
      const result = await auditService.logAuthEvent('logout', userId, mockRequest, true, null, 50);

      expect(result.action).toBe('logout');
      expect(result.entityType).toBe('session');
      expect(result.success).toBe(true);
      expect(result.duration).toBe(50);
    });
  });

  describe('logDataProcessing', () => {
    it('should log successful import operation', async () => {
      const mockRequest = {
        ip: '10.0.0.1',
        get: jest.fn(() => 'curl/7.68.0'),
        originalUrl: '/api/data/import',
        method: 'POST'
      };

      const processingResult = {
        success: true,
        processed: 150,
        failed: 5,
        errors: ['Row 10: Invalid quantity', 'Row 25: Missing name'],
        filename: 'inventory.csv',
        format: 'csv'
      };

      const userId = new mongoose.Types.ObjectId();
      const result = await auditService.logDataProcessing('import', userId, mockRequest, processingResult, 5000);

      expect(result.action).toBe('import');
      expect(result.entityType).toBe('file');
      expect(result.success).toBe(true);
      expect(result.duration).toBe(5000);
      expect(result.changes.filename).toBe('inventory.csv');
      expect(result.changes.format).toBe('csv');
      expect(result.changes.processed).toBe(150);
      expect(result.changes.failed).toBe(5);
      expect(result.metadata.dataProcessing).toBe(true);
      expect(result.metadata.totalRecords).toBe(155);
      expect(result.metadata.successRate).toBe('96.77%');
    });

    it('should log export operation', async () => {
      const processingResult = {
        success: true,
        processed: 200,
        failed: 0,
        errors: [],
        filename: 'export.json',
        format: 'json'
      };

      const userId = new mongoose.Types.ObjectId();
      const result = await auditService.logDataProcessing('export', userId, null, processingResult, 2000);

      expect(result.action).toBe('export');
      expect(result.success).toBe(true);
      expect(result.changes.processed).toBe(200);
      expect(result.changes.failed).toBe(0);
      expect(result.metadata.successRate).toBe('100.00%');
    });

    it('should handle failed processing operation', async () => {
      const processingResult = {
        success: false,
        processed: 0,
        failed: 100,
        errors: ['File format not supported', 'Corrupted data'],
        filename: 'bad_file.txt',
        format: 'txt'
      };

      const userId = new mongoose.Types.ObjectId();
      const result = await auditService.logDataProcessing('import', userId, null, processingResult, 1000);

      expect(result.success).toBe(false);
      expect(result.errorMessage).toBe('File format not supported; Corrupted data');
      expect(result.metadata.successRate).toBe('0%');
    });
  });

  describe('logError', () => {
    it('should log system error with context', async () => {
      const error = new Error('Database connection failed');
      error.stack = 'Error: Database connection failed\n    at test.js:1:1';

      const mockRequest = {
        ip: '127.0.0.1',
        get: jest.fn(() => 'test-agent'),
        originalUrl: '/api/items/123',
        method: 'GET'
      };

      const userId = new mongoose.Types.ObjectId();
      const context = {
        operation: 'findById',
        itemId: '123'
      };

      const result = await auditService.logError(error, mockRequest, userId, context);

      expect(result.action).toBe('error');
      expect(result.entityType).toBe('system');
      expect(result.success).toBe(false);
      expect(result.errorMessage).toBe('Database connection failed');
      expect(result.metadata.errorType).toBe('Error');
      expect(result.metadata.stack).toContain('Database connection failed');
      expect(result.metadata.context.operation).toBe('findById');
      expect(result.metadata.systemError).toBe(true);
    });

    it('should handle error logging without user ID', async () => {
      const error = new Error('Validation failed');
      const result = await auditService.logError(error, null, null, {});

      expect(result.action).toBe('error');
      expect(result.userId).toBeNull();
      expect(result.errorMessage).toBe('Validation failed');
    });
  });

  describe('getUserActivity', () => {
    beforeEach(async () => {
      const userId = new mongoose.Types.ObjectId();
      
      // Create test audit logs
      await AuditLog.logAction({
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: true
      });

      await AuditLog.logAction({
        action: 'update',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: true
      });

      await AuditLog.logAction({
        action: 'delete',
        entityType: 'rack',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: false,
        errorMessage: 'Cannot delete rack with items'
      });
    });

    it('should retrieve user activity history', async () => {
      const userId = (await AuditLog.findOne()).userId;
      const activity = await auditService.getUserActivity(userId, 10);

      expect(Array.isArray(activity)).toBe(true);
      expect(activity.length).toBe(3);
      expect(activity[0].userId.toString()).toBe(userId.toString());
      
      // Should be sorted by timestamp descending (most recent first)
      expect(activity[0].timestamp >= activity[1].timestamp).toBe(true);
      expect(activity[1].timestamp >= activity[2].timestamp).toBe(true);
    });

    it('should limit results correctly', async () => {
      const userId = (await AuditLog.findOne()).userId;
      const activity = await auditService.getUserActivity(userId, 2);

      expect(activity.length).toBe(2);
    });

    it('should handle non-existent user gracefully', async () => {
      const nonExistentUserId = new mongoose.Types.ObjectId();
      const activity = await auditService.getUserActivity(nonExistentUserId, 10);

      expect(Array.isArray(activity)).toBe(true);
      expect(activity.length).toBe(0);
    });
  });

  describe('getEntityHistory', () => {
    beforeEach(async () => {
      const entityId = new mongoose.Types.ObjectId();
      const userId = new mongoose.Types.ObjectId();
      
      // Create test audit logs for the same entity
      await AuditLog.logAction({
        action: 'create',
        entityType: 'item',
        entityId,
        userId,
        success: true
      });

      await AuditLog.logAction({
        action: 'update',
        entityType: 'item',
        entityId,
        userId,
        success: true,
        changes: { quantity: 20 }
      });

      await AuditLog.logAction({
        action: 'update',
        entityType: 'item',
        entityId,
        userId,
        success: true,
        changes: { name: 'Updated Item' }
      });
    });

    it('should retrieve entity history', async () => {
      const entityId = (await AuditLog.findOne()).entityId;
      const history = await auditService.getEntityHistory('item', entityId, 10);

      expect(Array.isArray(history)).toBe(true);
      expect(history.length).toBe(3);
      expect(history[0].entityId.toString()).toBe(entityId.toString());
      expect(history[0].entityType).toBe('item');
    });

    it('should handle non-existent entity gracefully', async () => {
      const nonExistentEntityId = new mongoose.Types.ObjectId();
      const history = await auditService.getEntityHistory('item', nonExistentEntityId, 10);

      expect(Array.isArray(history)).toBe(true);
      expect(history.length).toBe(0);
    });
  });

  describe('getFailedActions', () => {
    beforeEach(async () => {
      const userId = new mongoose.Types.ObjectId();
      
      // Create recent failed action
      await AuditLog.logAction({
        action: 'delete',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: false,
        errorMessage: 'Item not found'
      });

      // Create old failed action (should not be included in 24h window)
      const oldLog = new AuditLog({
        action: 'update',
        entityType: 'rack',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: false,
        errorMessage: 'Old error',
        timestamp: new Date(Date.now() - 48 * 60 * 60 * 1000) // 48 hours ago
      });
      await oldLog.save();

      // Create successful action (should not be included)
      await AuditLog.logAction({
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: true
      });
    });

    it('should retrieve failed actions within time range', async () => {
      const failedActions = await auditService.getFailedActions(24);

      expect(Array.isArray(failedActions)).toBe(true);
      expect(failedActions.length).toBe(1);
      expect(failedActions[0].success).toBe(false);
      expect(failedActions[0].errorMessage).toBe('Item not found');
    });

    it('should respect time range parameter', async () => {
      const failedActions = await auditService.getFailedActions(1); // 1 hour

      expect(Array.isArray(failedActions)).toBe(true);
      expect(failedActions.length).toBe(1);
    });
  });

  describe('getActivitySummary', () => {
    beforeEach(async () => {
      const userId = new mongoose.Types.ObjectId();
      
      // Create various actions for summary
      await AuditLog.logAction({
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: true,
        duration: 100
      });

      await AuditLog.logAction({
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: true,
        duration: 150
      });

      await AuditLog.logAction({
        action: 'update',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: false,
        duration: 200
      });

      await AuditLog.logAction({
        action: 'delete',
        entityType: 'rack',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: true,
        duration: 75
      });
    });

    it('should generate activity summary', async () => {
      const summary = await auditService.getActivitySummary(24);

      expect(Array.isArray(summary)).toBe(true);
      expect(summary.length).toBeGreaterThan(0);
      
      // Find the create/item/true entry
      const createItemSuccess = summary.find(s => 
        s._id.action === 'create' && 
        s._id.entityType === 'item' && 
        s._id.success === true
      );
      
      expect(createItemSuccess).toBeDefined();
      expect(createItemSuccess.count).toBe(2);
      expect(createItemSuccess.avgDuration).toBe(125); // (100 + 150) / 2
    });
  });

  describe('cleanupOldLogs', () => {
    beforeEach(async () => {
      const userId = new mongoose.Types.ObjectId();
      
      // Create recent log (should not be deleted)
      await AuditLog.logAction({
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: true
      });

      // Create old log (should be deleted)
      const oldLog = new AuditLog({
        action: 'update',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: true,
        timestamp: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000) // 400 days ago
      });
      await oldLog.save();
    });

    it('should clean up old logs based on retention policy', async () => {
      const initialCount = await AuditLog.countDocuments();
      expect(initialCount).toBe(2);

      const result = await auditService.cleanupOldLogs(365); // 365 days retention

      expect(result.success).toBe(true);
      expect(result.deletedCount).toBe(1);
      expect(result.cutoffDate).toBeDefined();

      const remainingCount = await AuditLog.countDocuments();
      expect(remainingCount).toBe(1);
    });

    it('should handle cleanup errors gracefully', async () => {
      // Mock deleteMany to throw an error
      const originalDeleteMany = AuditLog.deleteMany;
      AuditLog.deleteMany = jest.fn().mockRejectedValue(new Error('Database error'));

      const result = await auditService.cleanupOldLogs(365);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error');

      // Restore original method
      AuditLog.deleteMany = originalDeleteMany;
    });
  });

  describe('_extractRequestMetadata', () => {
    it('should extract complete metadata from request', async () => {
      const mockRequest = {
        ip: '192.168.1.1',
        connection: { remoteAddress: '10.0.0.1' },
        get: jest.fn((header) => {
          const headers = {
            'User-Agent': 'Mozilla/5.0',
            'Content-Type': 'application/json',
            'Content-Length': '1024',
            'Referer': 'https://example.com',
            'Origin': 'https://app.example.com'
          };
          return headers[header];
        }),
        originalUrl: '/api/items/123',
        url: '/items/123',
        method: 'PUT'
      };

      // Access private method through a test action
      const result = await auditService.logAction({
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId: new mongoose.Types.ObjectId(),
        request: mockRequest
      });

      expect(result.ipAddress).toBe('192.168.1.1');
      expect(result.userAgent).toBe('Mozilla/5.0');
      expect(result.metadata.endpoint).toBe('/api/items/123');
      expect(result.metadata.method).toBe('PUT');
      expect(result.metadata.additionalData).toBeDefined();
      expect(result.metadata.additionalData.contentType).toBe('application/json');
      expect(result.metadata.additionalData.contentLength).toBe('1024');
      expect(result.metadata.additionalData.referer).toBe('https://example.com');
      expect(result.metadata.additionalData.origin).toBe('https://app.example.com');
    });

    it('should handle missing request gracefully', async () => {
      const result = await auditService.logAction({
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId: new mongoose.Types.ObjectId(),
        request: null
      });

      expect(result.ipAddress).toBeNull();
      expect(result.userAgent).toBeNull();
      expect(result.metadata.endpoint).toBeNull();
      expect(result.metadata.method).toBeNull();
      expect(result.metadata.additionalData).toBeDefined();
    });
  });
});