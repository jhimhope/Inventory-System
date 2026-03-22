const auditService = require('../services/auditService');

/**
 * Audit log cleanup utility
 * Provides scheduled cleanup functionality for audit logs
 */
class AuditCleanup {
  constructor() {
    this.isRunning = false;
    this.intervalId = null;
    this.retentionDays = parseInt(process.env.AUDIT_RETENTION_DAYS) || 365;
    this.cleanupIntervalHours = parseInt(process.env.AUDIT_CLEANUP_INTERVAL_HOURS) || 24;
  }

  /**
   * Start scheduled cleanup
   * @param {number} intervalHours - Cleanup interval in hours (default: 24)
   * @param {number} retentionDays - Log retention period in days (default: 365)
   */
  start(intervalHours = this.cleanupIntervalHours, retentionDays = this.retentionDays) {
    if (this.isRunning) {
      console.log('Audit cleanup is already running');
      return;
    }

    this.retentionDays = retentionDays;
    this.cleanupIntervalHours = intervalHours;
    
    console.log(`Starting audit log cleanup scheduler:`);
    console.log(`- Retention period: ${retentionDays} days`);
    console.log(`- Cleanup interval: ${intervalHours} hours`);

    // Run initial cleanup
    this.runCleanup();

    // Schedule recurring cleanup
    this.intervalId = setInterval(() => {
      this.runCleanup();
    }, intervalHours * 60 * 60 * 1000);

    this.isRunning = true;
  }

  /**
   * Stop scheduled cleanup
   */
  stop() {
    if (!this.isRunning) {
      console.log('Audit cleanup is not running');
      return;
    }

    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }

    this.isRunning = false;
    console.log('Audit log cleanup scheduler stopped');
  }

  /**
   * Run cleanup operation
   * @private
   */
  async runCleanup() {
    try {
      console.log(`Running audit log cleanup (retention: ${this.retentionDays} days)...`);
      
      const result = await auditService.cleanupOldLogs(this.retentionDays);
      
      if (result.success) {
        console.log(`Audit cleanup completed: ${result.deletedCount} records removed`);
        
        // Log cleanup operation
        await auditService.logAction({
          action: 'cleanup',
          entityType: 'system',
          entityId: null,
          userId: null,
          success: true,
          metadata: {
            systemOperation: true,
            deletedCount: result.deletedCount,
            retentionDays: this.retentionDays,
            cutoffDate: result.cutoffDate
          }
        });
      } else {
        console.error(`Audit cleanup failed: ${result.error}`);
        
        // Log cleanup failure
        await auditService.logAction({
          action: 'cleanup',
          entityType: 'system',
          entityId: null,
          userId: null,
          success: false,
          errorMessage: result.error,
          metadata: {
            systemOperation: true,
            retentionDays: this.retentionDays
          }
        });
      }
    } catch (error) {
      console.error('Audit cleanup error:', error.message);
      
      // Log cleanup error
      try {
        await auditService.logAction({
          action: 'cleanup',
          entityType: 'system',
          entityId: null,
          userId: null,
          success: false,
          errorMessage: error.message,
          metadata: {
            systemOperation: true,
            retentionDays: this.retentionDays,
            errorType: error.constructor.name
          }
        });
      } catch (logError) {
        console.error('Failed to log cleanup error:', logError.message);
      }
    }
  }

  /**
   * Run manual cleanup
   * @param {number} retentionDays - Override retention period
   * @returns {Promise<Object>} Cleanup result
   */
  async runManualCleanup(retentionDays = this.retentionDays) {
    console.log(`Running manual audit log cleanup (retention: ${retentionDays} days)...`);
    
    try {
      const result = await auditService.cleanupOldLogs(retentionDays);
      
      if (result.success) {
        console.log(`Manual cleanup completed: ${result.deletedCount} records removed`);
      } else {
        console.error(`Manual cleanup failed: ${result.error}`);
      }
      
      return result;
    } catch (error) {
      console.error('Manual cleanup error:', error.message);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get cleanup status
   * @returns {Object} Status information
   */
  getStatus() {
    return {
      isRunning: this.isRunning,
      retentionDays: this.retentionDays,
      cleanupIntervalHours: this.cleanupIntervalHours,
      nextCleanup: this.intervalId ? 
        new Date(Date.now() + (this.cleanupIntervalHours * 60 * 60 * 1000)).toISOString() : 
        null
    };
  }
}

// Export singleton instance
module.exports = new AuditCleanup();