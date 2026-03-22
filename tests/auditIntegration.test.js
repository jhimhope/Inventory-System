const auditService = require('../src/services/auditService');
const auditCleanup = require('../src/utils/auditCleanup');
const AuditLog = require('../src/models/AuditLog');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

// Create a simple User model for testing
const userSchema = new mongoose.Schema({
  username: String,
  email: String
});
const User = mongoose.model('User', userSchema);

describe('Audit Logging Integration', () => {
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
    auditCleanup.stop();
  });

  afterEach(() => {
    auditCleanup.stop();
  });

  describe('End-to-End Audit Logging', () => {
    it('should log complete user workflow with correlation tracking', async () => {
      const userId = new mongoose.Types.ObjectId();
      const itemId = new mongoose.Types.ObjectId();
      const correlationId = 'test-workflow-123';

      const mockRequest = {
        correlationId,
        ip: '192.168.1.100',
        get: jest.fn(() => 'Test-Agent/1.0'),
        originalUrl: '/api/items',
        method: 'POST'
      };

      // 1. Log user login
      const loginResult = await auditService.logAuthEvent('login', userId, mockRequest, true, null, 150);
      expect(loginResult.action).toBe('login');
      expect(loginResult.metadata.correlationId).toBe(correlationId);

      // 2. Log item creation
      const createResult = await auditService.logAction({
        action: 'create',
        entityType: 'item',
        entityId: itemId,
        userId,
        request: mockRequest,
        success: true,
        duration: 200,
        changes: { name: 'Test Item', quantity: 10 }
      });
      expect(createResult.action).toBe('create');
      expect(createResult.metadata.correlationId).toBe(correlationId);

      // 3. Log data export
      const exportResult = await auditService.logDataProcessing('export', userId, mockRequest, {
        success: true,
        processed: 1,
        failed: 0,
        errors: [],
        filename: 'export.csv',
        format: 'csv'
      }, 500);
      expect(exportResult.action).toBe('export');
      expect(exportResult.metadata.correlationId).toBe(correlationId);

      // 4. Verify all logs are stored with same correlation ID
      const allLogs = await AuditLog.find({ 'metadata.correlationId': correlationId });
      expect(allLogs.length).toBe(3);
      
      // Verify chronological order
      expect(allLogs[0].action).toBe('login');
      expect(allLogs[1].action).toBe('create');
      expect(allLogs[2].action).toBe('export');
    });

    it('should handle error logging and recovery', async () => {
      const userId = new mongoose.Types.ObjectId();
      const error = new Error('Database connection timeout');
      
      const mockRequest = {
        ip: '10.0.0.1',
        get: jest.fn(() => 'API-Client/2.0'),
        originalUrl: '/api/items/123',
        method: 'GET'
      };

      // Log system error
      const errorResult = await auditService.logError(error, mockRequest, userId, {
        operation: 'findById',
        itemId: '123',
        retryAttempt: 1
      });

      expect(errorResult.action).toBe('error');
      expect(errorResult.entityType).toBe('system');
      expect(errorResult.success).toBe(false);
      expect(errorResult.errorMessage).toBe('Database connection timeout');
      expect(errorResult.metadata.context.operation).toBe('findById');
      expect(errorResult.metadata.systemError).toBe(true);

      // Verify error is retrievable
      const failedActions = await auditService.getFailedActions(1);
      expect(failedActions.length).toBe(1);
      expect(failedActions[0].action).toBe('error');
    });

    it('should support audit log cleanup lifecycle', async () => {
      const userId = new mongoose.Types.ObjectId();

      // Create some test logs
      await auditService.logAction({
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: true
      });

      // Create an old log that should be cleaned up
      const oldLog = new AuditLog({
        action: 'update',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId,
        success: true,
        timestamp: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000) // 400 days ago
      });
      await oldLog.save();

      const initialCount = await AuditLog.countDocuments();
      expect(initialCount).toBe(2);

      // Run cleanup
      const cleanupResult = await auditService.cleanupOldLogs(365);
      expect(cleanupResult.success).toBe(true);
      expect(cleanupResult.deletedCount).toBe(1);

      const finalCount = await AuditLog.countDocuments();
      expect(finalCount).toBe(1);
    });

    it('should provide comprehensive activity reporting', async () => {
      const userId = new mongoose.Types.ObjectId();
      const itemId = new mongoose.Types.ObjectId();

      // Create various activities
      await auditService.logAction({
        action: 'create',
        entityType: 'item',
        entityId: itemId,
        userId,
        success: true,
        duration: 100
      });

      await auditService.logAction({
        action: 'update',
        entityType: 'item',
        entityId: itemId,
        userId,
        success: true,
        duration: 150
      });

      await auditService.logAction({
        action: 'delete',
        entityType: 'item',
        entityId: itemId,
        userId,
        success: false,
        errorMessage: 'Item has dependencies',
        duration: 50
      });

      // Test user activity retrieval
      const userActivity = await auditService.getUserActivity(userId, 10);
      expect(userActivity.length).toBe(3);
      expect(userActivity[0].action).toBe('delete'); // Most recent first

      // Test entity history
      const entityHistory = await auditService.getEntityHistory('item', itemId, 10);
      expect(entityHistory.length).toBe(3);

      // Test activity summary
      const summary = await auditService.getActivitySummary(24);
      expect(summary.length).toBeGreaterThan(0);
      
      const createSummary = summary.find(s => 
        s._id.action === 'create' && 
        s._id.entityType === 'item' && 
        s._id.success === true
      );
      expect(createSummary).toBeDefined();
      expect(createSummary.count).toBe(1);
      expect(createSummary.avgDuration).toBe(100);
    });

    it('should handle concurrent operations safely', async () => {
      const userId = new mongoose.Types.ObjectId();
      const promises = [];

      // Create multiple concurrent audit log operations
      for (let i = 0; i < 10; i++) {
        promises.push(
          auditService.logAction({
            action: 'create',
            entityType: 'item',
            entityId: new mongoose.Types.ObjectId(),
            userId,
            success: true,
            duration: Math.floor(Math.random() * 200) + 50,
            changes: { name: `Item ${i}`, quantity: i + 1 }
          })
        );
      }

      // Wait for all operations to complete
      const results = await Promise.all(promises);
      
      // Verify all operations succeeded
      results.forEach(result => {
        expect(result).toBeTruthy();
        expect(result.action).toBe('create');
        expect(result.success).toBe(true);
      });

      // Verify all logs were stored
      const allLogs = await AuditLog.find({ userId });
      expect(allLogs.length).toBe(10);

      // Verify no data corruption
      allLogs.forEach(log => {
        expect(log.action).toBe('create');
        expect(log.entityType).toBe('item');
        expect(log.userId.toString()).toBe(userId.toString());
      });
    });
  });

  describe('Audit Cleanup Integration', () => {
    it('should integrate cleanup scheduler with audit service', async () => {
      // Mock the cleanup service method
      const originalCleanupOldLogs = auditService.cleanupOldLogs;
      const mockCleanup = jest.fn().mockResolvedValue({
        success: true,
        deletedCount: 5,
        cutoffDate: new Date()
      });
      auditService.cleanupOldLogs = mockCleanup;

      // Start cleanup scheduler
      auditCleanup.start(0.01, 30); // Very short interval for testing, 30 days retention

      // Wait for cleanup to run
      await new Promise(resolve => setTimeout(resolve, 100));

      expect(mockCleanup).toHaveBeenCalledWith(30);

      // Restore original method
      auditService.cleanupOldLogs = originalCleanupOldLogs;
    });

    it('should provide accurate status information', () => {
      // Reset cleanup state first
      auditCleanup.retentionDays = 365;
      auditCleanup.cleanupIntervalHours = 24;
      
      // Test initial status
      let status = auditCleanup.getStatus();
      expect(status.isRunning).toBe(false);
      expect(status.retentionDays).toBe(365);
      expect(status.cleanupIntervalHours).toBe(24);
      expect(status.nextCleanup).toBeNull();

      // Start cleanup and test running status
      auditCleanup.start(12, 180);
      status = auditCleanup.getStatus();
      expect(status.isRunning).toBe(true);
      expect(status.retentionDays).toBe(180);
      expect(status.cleanupIntervalHours).toBe(12);
      expect(status.nextCleanup).toBeDefined();
    });
  });

  describe('Performance and Reliability', () => {
    it('should handle audit logging failures gracefully', async () => {
      // Mock AuditLog.logAction to fail
      const originalLogAction = AuditLog.logAction;
      AuditLog.logAction = jest.fn().mockRejectedValue(new Error('Database unavailable'));

      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

      // Attempt to log action
      const result = await auditService.logAction({
        action: 'create',
        entityType: 'item',
        entityId: new mongoose.Types.ObjectId(),
        userId: new mongoose.Types.ObjectId()
      });

      // Should return null but not throw
      expect(result).toBeNull();
      expect(consoleSpy).toHaveBeenCalledWith(
        'Audit logging failed:',
        expect.objectContaining({
          error: 'Database unavailable'
        })
      );

      // Restore mocks
      AuditLog.logAction = originalLogAction;
      consoleSpy.mockRestore();
    });

    it('should maintain performance under load', async () => {
      const userId = new mongoose.Types.ObjectId();
      const startTime = Date.now();
      const operations = 50;

      // Create many audit log entries
      const promises = Array.from({ length: operations }, (_, i) =>
        auditService.logAction({
          action: 'create',
          entityType: 'item',
          entityId: new mongoose.Types.ObjectId(),
          userId,
          success: true,
          changes: { name: `Load Test Item ${i}` }
        })
      );

      await Promise.all(promises);
      const duration = Date.now() - startTime;

      // Should complete within reasonable time (adjust threshold as needed)
      expect(duration).toBeLessThan(5000); // 5 seconds for 50 operations

      // Verify all entries were created
      const count = await AuditLog.countDocuments({ userId });
      expect(count).toBe(operations);
    });
  });
});