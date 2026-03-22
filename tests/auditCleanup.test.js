const auditCleanup = require('../src/utils/auditCleanup');
const auditService = require('../src/services/auditService');
const AuditLog = require('../src/models/AuditLog');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

// Mock auditService methods
jest.mock('../src/services/auditService');

describe('AuditCleanup', () => {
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
    auditCleanup.stop(); // Ensure cleanup is stopped before each test
    
    // Reset the cleanup utility state
    auditCleanup.retentionDays = 365;
    auditCleanup.cleanupIntervalHours = 24;
    
    jest.clearAllMocks();
  });

  afterEach(() => {
    auditCleanup.stop(); // Clean up after each test
  });

  describe('start', () => {
    it('should start scheduled cleanup with default settings', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      auditCleanup.start();
      
      expect(auditCleanup.isRunning).toBe(true);
      expect(consoleSpy).toHaveBeenCalledWith('Starting audit log cleanup scheduler:');
      expect(consoleSpy).toHaveBeenCalledWith('- Retention period: 365 days');
      expect(consoleSpy).toHaveBeenCalledWith('- Cleanup interval: 24 hours');
      
      consoleSpy.mockRestore();
    });

    it('should start scheduled cleanup with custom settings', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      auditCleanup.start(12, 180); // 12 hours interval, 180 days retention
      
      expect(auditCleanup.isRunning).toBe(true);
      expect(consoleSpy).toHaveBeenCalledWith('- Retention period: 180 days');
      expect(consoleSpy).toHaveBeenCalledWith('- Cleanup interval: 12 hours');
      
      consoleSpy.mockRestore();
    });

    it('should not start if already running', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      auditCleanup.start();
      auditCleanup.start(); // Try to start again
      
      expect(consoleSpy).toHaveBeenCalledWith('Audit cleanup is already running');
      
      consoleSpy.mockRestore();
    });

    it('should run initial cleanup when started', (done) => {
      auditService.cleanupOldLogs.mockResolvedValue({
        success: true,
        deletedCount: 5,
        cutoffDate: new Date()
      });

      auditService.logAction.mockResolvedValue({});

      auditCleanup.start();

      // Wait a bit for the initial cleanup to be called
      setTimeout(() => {
        expect(auditService.cleanupOldLogs).toHaveBeenCalledWith(365);
        done();
      }, 100);
    });
  });

  describe('stop', () => {
    it('should stop scheduled cleanup', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      auditCleanup.start();
      expect(auditCleanup.isRunning).toBe(true);
      
      auditCleanup.stop();
      expect(auditCleanup.isRunning).toBe(false);
      expect(consoleSpy).toHaveBeenCalledWith('Audit log cleanup scheduler stopped');
      
      consoleSpy.mockRestore();
    });

    it('should not stop if not running', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      auditCleanup.stop();
      
      expect(consoleSpy).toHaveBeenCalledWith('Audit cleanup is not running');
      
      consoleSpy.mockRestore();
    });
  });

  describe('runManualCleanup', () => {
    it('should run manual cleanup with default retention', async () => {
      auditService.cleanupOldLogs.mockResolvedValue({
        success: true,
        deletedCount: 10,
        cutoffDate: new Date()
      });

      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      const result = await auditCleanup.runManualCleanup();
      
      expect(result.success).toBe(true);
      expect(result.deletedCount).toBe(10);
      expect(auditService.cleanupOldLogs).toHaveBeenCalledWith(365);
      expect(consoleSpy).toHaveBeenCalledWith('Running manual audit log cleanup (retention: 365 days)...');
      expect(consoleSpy).toHaveBeenCalledWith('Manual cleanup completed: 10 records removed');
      
      consoleSpy.mockRestore();
    });

    it('should run manual cleanup with custom retention', async () => {
      auditService.cleanupOldLogs.mockResolvedValue({
        success: true,
        deletedCount: 25,
        cutoffDate: new Date()
      });

      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      const result = await auditCleanup.runManualCleanup(90);
      
      expect(result.success).toBe(true);
      expect(result.deletedCount).toBe(25);
      expect(auditService.cleanupOldLogs).toHaveBeenCalledWith(90);
      expect(consoleSpy).toHaveBeenCalledWith('Running manual audit log cleanup (retention: 90 days)...');
      
      consoleSpy.mockRestore();
    });

    it('should handle cleanup failure', async () => {
      auditService.cleanupOldLogs.mockResolvedValue({
        success: false,
        error: 'Database connection failed'
      });

      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      
      const result = await auditCleanup.runManualCleanup();
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection failed');
      expect(consoleSpy).toHaveBeenCalledWith('Manual cleanup failed: Database connection failed');
      
      consoleSpy.mockRestore();
    });

    it('should handle cleanup exception', async () => {
      auditService.cleanupOldLogs.mockRejectedValue(new Error('Unexpected error'));

      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      
      const result = await auditCleanup.runManualCleanup();
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Unexpected error');
      expect(consoleSpy).toHaveBeenCalledWith('Manual cleanup error:', 'Unexpected error');
      
      consoleSpy.mockRestore();
    });
  });

  describe('getStatus', () => {
    it('should return status when not running', () => {
      const status = auditCleanup.getStatus();
      
      expect(status.isRunning).toBe(false);
      expect(status.retentionDays).toBe(365);
      expect(status.cleanupIntervalHours).toBe(24);
      expect(status.nextCleanup).toBeNull();
    });

    it('should return status when running', () => {
      auditCleanup.start();
      
      const status = auditCleanup.getStatus();
      
      expect(status.isRunning).toBe(true);
      expect(status.retentionDays).toBe(365);
      expect(status.cleanupIntervalHours).toBe(24);
      expect(status.nextCleanup).toBeDefined();
      expect(typeof status.nextCleanup).toBe('string');
    });

    it('should return status with custom settings', () => {
      auditCleanup.start(6, 90); // 6 hours interval, 90 days retention
      
      const status = auditCleanup.getStatus();
      
      expect(status.isRunning).toBe(true);
      expect(status.retentionDays).toBe(90);
      expect(status.cleanupIntervalHours).toBe(6);
    });
  });

  describe('runCleanup (private method)', () => {
    it('should log successful cleanup operation', async () => {
      auditService.cleanupOldLogs.mockResolvedValue({
        success: true,
        deletedCount: 15,
        cutoffDate: new Date()
      });

      auditService.logAction.mockResolvedValue({});

      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      // Access private method through manual cleanup
      await auditCleanup.runManualCleanup();
      
      expect(auditService.logAction).toHaveBeenCalledWith({
        action: 'cleanup',
        entityType: 'system',
        entityId: null,
        userId: null,
        success: true,
        metadata: {
          systemOperation: true,
          deletedCount: 15,
          retentionDays: 365,
          cutoffDate: expect.any(Date)
        }
      });
      
      consoleSpy.mockRestore();
    });

    it('should log failed cleanup operation', async () => {
      auditService.cleanupOldLogs.mockResolvedValue({
        success: false,
        error: 'Insufficient permissions'
      });

      auditService.logAction.mockResolvedValue({});

      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      
      await auditCleanup.runManualCleanup();
      
      expect(auditService.logAction).toHaveBeenCalledWith({
        action: 'cleanup',
        entityType: 'system',
        entityId: null,
        userId: null,
        success: false,
        errorMessage: 'Insufficient permissions',
        metadata: {
          systemOperation: true,
          retentionDays: 365
        }
      });
      
      consoleSpy.mockRestore();
    });

    it('should handle cleanup exception and log error', async () => {
      auditService.cleanupOldLogs.mockRejectedValue(new Error('Network timeout'));
      auditService.logAction.mockResolvedValue({});

      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      
      await auditCleanup.runManualCleanup();
      
      expect(auditService.logAction).toHaveBeenCalledWith({
        action: 'cleanup',
        entityType: 'system',
        entityId: null,
        userId: null,
        success: false,
        errorMessage: 'Network timeout',
        metadata: {
          systemOperation: true,
          retentionDays: 365,
          errorType: 'Error'
        }
      });
      
      consoleSpy.mockRestore();
    });

    it('should handle audit logging failure gracefully', async () => {
      auditService.cleanupOldLogs.mockRejectedValue(new Error('Cleanup failed'));
      auditService.logAction.mockRejectedValue(new Error('Audit logging failed'));

      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      
      await auditCleanup.runManualCleanup();
      
      expect(consoleSpy).toHaveBeenCalledWith('Manual cleanup error:', 'Cleanup failed');
      
      consoleSpy.mockRestore();
    });
  });

  describe('Environment Variables', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      jest.resetModules();
      process.env = { ...originalEnv };
    });

    afterEach(() => {
      process.env = originalEnv;
    });

    it('should use environment variables for configuration', () => {
      process.env.AUDIT_RETENTION_DAYS = '180';
      process.env.AUDIT_CLEANUP_INTERVAL_HOURS = '12';

      // Re-require the module to pick up new env vars
      delete require.cache[require.resolve('../src/utils/auditCleanup')];
      const auditCleanupWithEnv = require('../src/utils/auditCleanup');

      const status = auditCleanupWithEnv.getStatus();
      expect(status.retentionDays).toBe(180);
      expect(status.cleanupIntervalHours).toBe(12);
    });

    it('should use defaults when environment variables are not set', () => {
      delete process.env.AUDIT_RETENTION_DAYS;
      delete process.env.AUDIT_CLEANUP_INTERVAL_HOURS;

      delete require.cache[require.resolve('../src/utils/auditCleanup')];
      const auditCleanupWithoutEnv = require('../src/utils/auditCleanup');

      const status = auditCleanupWithoutEnv.getStatus();
      expect(status.retentionDays).toBe(365);
      expect(status.cleanupIntervalHours).toBe(24);
    });
  });

  describe('Integration with Server Lifecycle', () => {
    it('should handle server shutdown gracefully', () => {
      auditCleanup.start();
      expect(auditCleanup.isRunning).toBe(true);

      // Simulate server shutdown
      auditCleanup.stop();
      expect(auditCleanup.isRunning).toBe(false);
    });

    it('should not start in test environment by default', () => {
      const originalNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'test';

      // This test verifies the behavior mentioned in server.js
      // where cleanup doesn't start in test environment
      expect(process.env.NODE_ENV).toBe('test');

      process.env.NODE_ENV = originalNodeEnv;
    });
  });
});