const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const auditService = require('../services/auditService');
const { asyncHandler } = require('../middleware/errorHandler');

const router = express.Router();

/**
 * @route GET /audit/logs
 * @desc Get recent audit logs (simplified for frontend)
 * @access Private
 */
router.get('/logs', 
  authenticate, 
  asyncHandler(async (req, res) => {
    const { limit = 10 } = req.query;

    try {
      // Get recent activity for current user or all if admin
      let activity;
      if (req.user.role === 'admin') {
        // Admin can see all activity
        const AuditLog = require('../models/AuditLog');
        activity = await AuditLog.find()
          .populate('userId', 'username')
          .sort({ timestamp: -1 })
          .limit(parseInt(limit));
      } else {
        // Regular users see their own activity
        activity = await auditService.getUserActivity(req.user.id, parseInt(limit));
      }

      res.json({
        success: true,
        data: {
          logs: activity.map(log => ({
            action: log.action,
            entityType: log.entityType,
            timestamp: log.timestamp,
            userId: log.userId
          })),
          count: activity.length
        },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.json({
        success: true,
        data: { logs: [], count: 0 },
        timestamp: new Date().toISOString()
      });
    }
  })
);

/**
 * @route GET /api/audit/user/:userId
 * @desc Get user activity history
 * @access Private (Admin or own user)
 */
router.get('/user/:userId', 
  authenticate, 
  asyncHandler(async (req, res) => {
    const { userId } = req.params;
    const { limit = 50 } = req.query;

    // Users can only view their own activity unless they're admin
    if (req.user.id !== userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ACCESS_DENIED',
          message: 'You can only view your own activity',
          timestamp: new Date().toISOString()
        }
      });
    }

    const activity = await auditService.getUserActivity(userId, parseInt(limit));

    res.json({
      success: true,
      data: {
        userId,
        activity: activity.map(log => log.formatForDisplay()),
        count: activity.length
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * @route GET /api/audit/entity/:entityType/:entityId
 * @desc Get entity history
 * @access Private (Admin only)
 */
router.get('/entity/:entityType/:entityId', 
  authenticate, 
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const { entityType, entityId } = req.params;
    const { limit = 50 } = req.query;

    const history = await auditService.getEntityHistory(entityType, entityId, parseInt(limit));

    res.json({
      success: true,
      data: {
        entityType,
        entityId,
        history: history.map(log => log.formatForDisplay()),
        count: history.length
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * @route GET /api/audit/failed
 * @desc Get failed actions within time range
 * @access Private (Admin only)
 */
router.get('/failed', 
  authenticate, 
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const { hours = 24 } = req.query;

    const failedActions = await auditService.getFailedActions(parseInt(hours));

    res.json({
      success: true,
      data: {
        timeRangeHours: parseInt(hours),
        failedActions: failedActions.map(log => log.formatForDisplay()),
        count: failedActions.length
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * @route GET /api/audit/summary
 * @desc Get activity summary for monitoring
 * @access Private (Admin only)
 */
router.get('/summary', 
  authenticate, 
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const { hours = 24 } = req.query;

    const summary = await auditService.getActivitySummary(parseInt(hours));

    res.json({
      success: true,
      data: {
        timeRangeHours: parseInt(hours),
        summary,
        totalOperations: summary.reduce((total, item) => total + item.count, 0)
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * @route POST /api/audit/cleanup
 * @desc Clean up old audit logs
 * @access Private (Admin only)
 */
router.post('/cleanup', 
  authenticate, 
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const { retentionDays = 365 } = req.body;

    const result = await auditService.cleanupOldLogs(parseInt(retentionDays));

    res.json({
      success: true,
      data: result,
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * @route GET /api/audit/me
 * @desc Get current user's recent activity
 * @access Private
 */
router.get('/me', 
  authenticate, 
  asyncHandler(async (req, res) => {
    const { limit = 20 } = req.query;

    const activity = await auditService.getUserActivity(req.user.id, parseInt(limit));

    res.json({
      success: true,
      data: {
        activity: activity.map(log => log.formatForDisplay()),
        count: activity.length
      },
      timestamp: new Date().toISOString()
    });
  })
);

module.exports = router;