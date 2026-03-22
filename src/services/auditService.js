const AuditLog = require('../models/AuditLog');
const crypto = require('crypto');

/**
 * Centralized audit logging service
 * Provides comprehensive operation logging with correlation IDs and structured error logging
 */
class AuditService {
  
  /**
   * Log an action with comprehensive details
   * @param {Object} actionData - Action details
   * @param {string} actionData.action - Action type (create, update, delete, login, logout, etc.)
   * @param {string} actionData.entityType - Entity type (item, rack, user, session, file)
   * @param {string} actionData.entityId - Entity ID (optional for login/logout)
   * @param {string} actionData.userId - User performing the action
   * @param {Object} actionData.changes - Changes made (optional)
   * @param {Object} actionData.request - Express request object for extracting metadata
   * @param {boolean} actionData.success - Whether the action was successful (default: true)
   * @param {string} actionData.errorMessage - Error message if action failed
   * @param {number} actionData.duration - Action duration in milliseconds
   * @param {Object} actionData.metadata - Additional metadata
   * @returns {Promise<Object>} Audit log entry
   */
  async logAction(actionData) {
    try {
      const {
        action,
        entityType,
        entityId,
        userId,
        changes = {},
        request,
        success = true,
        errorMessage,
        duration,
        metadata = {}
      } = actionData;

      // Extract request metadata
      const requestMetadata = this._extractRequestMetadata(request);
      
      // Generate correlation ID if not present
      const correlationId = request?.correlationId || crypto.randomUUID();

      const logEntry = {
        action,
        entityType,
        entityId,
        userId,
        changes,
        success,
        errorMessage,
        duration,
        ipAddress: requestMetadata.ipAddress,
        userAgent: requestMetadata.userAgent,
        metadata: {
          ...metadata,
          correlationId,
          endpoint: requestMetadata.endpoint,
          method: requestMetadata.method,
          ...requestMetadata.additionalData
        }
      };

      const auditLog = await AuditLog.logAction(logEntry);
      
      // Log to console for immediate visibility (structured logging)
      this._logToConsole(logEntry, auditLog._id);
      
      return auditLog;
    } catch (error) {
      // Critical: audit logging failure should not break the main operation
      console.error('Audit logging failed:', {
        error: error.message,
        stack: error.stack,
        actionData: this._safeStringify(actionData)
      });
      return null;
    }
  }

  /**
   * Log user authentication events
   * @param {string} action - 'login' or 'logout'
   * @param {string} userId - User ID (null for failed login)
   * @param {Object} request - Express request object
   * @param {boolean} success - Whether authentication was successful
   * @param {string} errorMessage - Error message for failed attempts
   * @param {number} duration - Authentication duration in milliseconds
   * @returns {Promise<Object>} Audit log entry
   */
  async logAuthEvent(action, userId, request, success = true, errorMessage = null, duration = null) {
    return this.logAction({
      action,
      entityType: 'session',
      entityId: null,
      userId,
      request,
      success,
      errorMessage,
      duration,
      metadata: {
        authEvent: true,
        username: request?.body?.username || 'unknown'
      }
    });
  }

  /**
   * Log data processing events (import/export)
   * @param {string} action - 'import' or 'export'
   * @param {string} userId - User performing the action
   * @param {Object} request - Express request object
   * @param {Object} processingResult - Result of the processing operation
   * @param {number} duration - Processing duration in milliseconds
   * @returns {Promise<Object>} Audit log entry
   */
  async logDataProcessing(action, userId, request, processingResult, duration) {
    const { success, processed, failed, errors, filename, format } = processingResult;
    
    return this.logAction({
      action,
      entityType: 'file',
      entityId: null,
      userId,
      request,
      success,
      errorMessage: errors?.length > 0 ? errors.join('; ') : null,
      duration,
      changes: {
        filename,
        format,
        processed: processed || 0,
        failed: failed || 0
      },
      metadata: {
        dataProcessing: true,
        totalRecords: (processed || 0) + (failed || 0),
        successRate: processed ? (processed / ((processed || 0) + (failed || 0)) * 100).toFixed(2) + '%' : '0%'
      }
    });
  }

  /**
   * Log system errors with correlation tracking
   * @param {Error} error - Error object
   * @param {Object} request - Express request object
   * @param {string} userId - User ID (if available)
   * @param {Object} context - Additional context about the error
   * @returns {Promise<Object>} Audit log entry
   */
  async logError(error, request, userId = null, context = {}) {
    return this.logAction({
      action: 'error',
      entityType: 'system',
      entityId: null,
      userId,
      request,
      success: false,
      errorMessage: error.message,
      metadata: {
        errorType: error.constructor.name,
        stack: error.stack,
        context,
        systemError: true
      }
    });
  }

  /**
   * Get user activity history
   * @param {string} userId - User ID
   * @param {number} limit - Maximum number of records (default: 50)
   * @param {Object} filters - Additional filters
   * @returns {Promise<Array>} User activity records
   */
  async getUserActivity(userId, limit = 50, filters = {}) {
    try {
      return await AuditLog.getUserActivity(userId, limit);
    } catch (error) {
      console.error('Failed to retrieve user activity:', error.message);
      return [];
    }
  }

  /**
   * Get entity history
   * @param {string} entityType - Entity type
   * @param {string} entityId - Entity ID
   * @param {number} limit - Maximum number of records (default: 50)
   * @returns {Promise<Array>} Entity history records
   */
  async getEntityHistory(entityType, entityId, limit = 50) {
    try {
      return await AuditLog.getEntityHistory(entityType, entityId, limit);
    } catch (error) {
      console.error('Failed to retrieve entity history:', error.message);
      return [];
    }
  }

  /**
   * Get failed actions within time range
   * @param {number} timeRangeHours - Time range in hours (default: 24)
   * @returns {Promise<Array>} Failed action records
   */
  async getFailedActions(timeRangeHours = 24) {
    try {
      return await AuditLog.getFailedActions(timeRangeHours);
    } catch (error) {
      console.error('Failed to retrieve failed actions:', error.message);
      return [];
    }
  }

  /**
   * Get activity summary for monitoring
   * @param {number} timeRangeHours - Time range in hours (default: 24)
   * @returns {Promise<Array>} Activity summary
   */
  async getActivitySummary(timeRangeHours = 24) {
    try {
      return await AuditLog.getActivitySummary(timeRangeHours);
    } catch (error) {
      console.error('Failed to retrieve activity summary:', error.message);
      return [];
    }
  }

  /**
   * Clean up old audit logs based on retention policy
   * @param {number} retentionDays - Number of days to retain logs (default: 365)
   * @returns {Promise<Object>} Cleanup result
   */
  async cleanupOldLogs(retentionDays = 365) {
    try {
      const cutoffDate = new Date(Date.now() - (retentionDays * 24 * 60 * 60 * 1000));
      
      const result = await AuditLog.deleteMany({
        timestamp: { $lt: cutoffDate }
      });

      console.log(`Audit log cleanup completed: ${result.deletedCount} records removed`);
      
      return {
        success: true,
        deletedCount: result.deletedCount,
        cutoffDate
      };
    } catch (error) {
      console.error('Audit log cleanup failed:', error.message);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Log performance metrics for monitoring
   * @param {Object} performanceData - Performance metrics
   * @returns {Promise<Object>} Audit log entry
   */
  async logPerformance(performanceData) {
    try {
      const {
        userId,
        endpoint,
        method,
        duration,
        statusCode,
        memoryDelta,
        correlationId,
        timestamp
      } = performanceData;

      return this.logAction({
        action: 'performance',
        entityType: 'system',
        entityId: null,
        userId,
        request: null, // Performance data already extracted
        success: statusCode < 400,
        duration,
        metadata: {
          performanceLog: true,
          correlationId,
          endpoint,
          method,
          statusCode,
          memoryDelta: Math.round(memoryDelta / 1024), // KB
          timestamp
        }
      });
    } catch (error) {
      console.error('Performance logging failed:', error.message);
      return null;
    }
  }

  /**
   * Log system alerts for monitoring
   * @param {Object} alertData - Alert information
   * @returns {Promise<Object>} Audit log entry
   */
  async logSystemAlert(alertData) {
    try {
      const {
        type,
        message,
        severity,
        metrics,
        timestamp
      } = alertData;

      return this.logAction({
        action: 'alert',
        entityType: 'system',
        entityId: null,
        userId: null,
        request: null,
        success: false, // Alerts indicate issues
        errorMessage: message,
        metadata: {
          systemAlert: true,
          alertType: type,
          severity,
          metrics: {
            averageResponseTime: metrics.requests?.averageResponseTime,
            errorRate: 100 - parseFloat(metrics.requests?.successRate || 0),
            memoryUsage: metrics.memory?.current?.heapUsed,
            slowRequestRate: parseFloat(metrics.requests?.slowRequestRate || 0)
          },
          timestamp
        }
      });
    } catch (error) {
      console.error('System alert logging failed:', error.message);
      return null;
    }
  }

  /**
   * Get performance metrics from audit logs
   * @param {number} timeRangeHours - Time range in hours (default: 24)
   * @returns {Promise<Object>} Performance metrics summary
   */
  async getPerformanceMetrics(timeRangeHours = 24) {
    try {
      const cutoffDate = new Date(Date.now() - (timeRangeHours * 60 * 60 * 1000));
      
      const performanceLogs = await AuditLog.find({
        action: 'performance',
        timestamp: { $gte: cutoffDate }
      }).sort({ timestamp: -1 });

      if (performanceLogs.length === 0) {
        return {
          totalRequests: 0,
          averageResponseTime: 0,
          slowRequests: 0,
          errorRate: 0,
          topEndpoints: []
        };
      }

      // Calculate metrics
      const totalRequests = performanceLogs.length;
      const totalDuration = performanceLogs.reduce((sum, log) => sum + (log.duration || 0), 0);
      const averageResponseTime = Math.round(totalDuration / totalRequests);
      const slowRequests = performanceLogs.filter(log => (log.duration || 0) > 3000).length;
      const errorRequests = performanceLogs.filter(log => !log.success).length;
      const errorRate = (errorRequests / totalRequests * 100).toFixed(2);

      // Top endpoints by request count
      const endpointCounts = {};
      performanceLogs.forEach(log => {
        const endpoint = log.metadata?.endpoint || 'unknown';
        endpointCounts[endpoint] = (endpointCounts[endpoint] || 0) + 1;
      });

      const topEndpoints = Object.entries(endpointCounts)
        .sort(([,a], [,b]) => b - a)
        .slice(0, 10)
        .map(([endpoint, count]) => ({ endpoint, count }));

      return {
        timeRangeHours,
        totalRequests,
        averageResponseTime,
        slowRequests,
        slowRequestRate: (slowRequests / totalRequests * 100).toFixed(2),
        errorRate,
        topEndpoints
      };
    } catch (error) {
      console.error('Failed to retrieve performance metrics:', error.message);
      return {
        totalRequests: 0,
        averageResponseTime: 0,
        slowRequests: 0,
        errorRate: 0,
        topEndpoints: []
      };
    }
  }

  /**
   * Extract metadata from Express request object
   * @private
   * @param {Object} request - Express request object
   * @returns {Object} Extracted metadata
   */
  _extractRequestMetadata(request) {
    if (!request) {
      return {
        ipAddress: null,
        userAgent: null,
        endpoint: null,
        method: null,
        additionalData: {}
      };
    }

    return {
      ipAddress: request.ip || request.connection?.remoteAddress || null,
      userAgent: request.get('User-Agent') || null,
      endpoint: request.originalUrl || request.url || null,
      method: request.method || null,
      additionalData: {
        contentType: request.get('Content-Type'),
        contentLength: request.get('Content-Length'),
        referer: request.get('Referer'),
        origin: request.get('Origin')
      }
    };
  }

  /**
   * Log structured information to console
   * @private
   * @param {Object} logEntry - Log entry data
   * @param {string} auditId - Audit log ID
   */
  _logToConsole(logEntry, auditId) {
    const logLevel = logEntry.success ? 'INFO' : 'ERROR';
    const timestamp = new Date().toISOString();
    
    const structuredLog = {
      timestamp,
      level: logLevel,
      auditId,
      correlationId: logEntry.metadata?.correlationId,
      action: logEntry.action,
      entityType: logEntry.entityType,
      entityId: logEntry.entityId,
      userId: logEntry.userId,
      success: logEntry.success,
      duration: logEntry.duration,
      endpoint: logEntry.metadata?.endpoint,
      method: logEntry.metadata?.method,
      ipAddress: logEntry.ipAddress,
      errorMessage: logEntry.errorMessage
    };

    if (logEntry.success) {
      console.log('AUDIT:', JSON.stringify(structuredLog));
    } else {
      console.error('AUDIT_ERROR:', JSON.stringify(structuredLog));
    }
  }

  /**
   * Safely stringify objects, handling circular references
   * @private
   * @param {Object} obj - Object to stringify
   * @returns {string} - Safe JSON string
   */
  _safeStringify(obj) {
    const seen = new WeakSet();
    return JSON.stringify(obj, (key, value) => {
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) {
          return '[Circular]';
        }
        seen.add(value);
      }
      // Skip request objects and other complex objects
      if (key === 'request' || key === 'req' || key === 'res' || key === 'socket') {
        return '[Object]';
      }
      return value;
    }, 2);
  }
}

module.exports = new AuditService();