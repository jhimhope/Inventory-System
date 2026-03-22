const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  action: {
    type: String,
    required: [true, 'Action is required'],
    enum: {
      values: ['create', 'update', 'delete', 'login', 'logout', 'assign', 'unassign', 'import', 'export', 'error', 'cleanup', 'performance'],
      message: 'Action must be one of: create, update, delete, login, logout, assign, unassign, import, export, error, cleanup, performance'
    }
  },
  entityType: {
    type: String,
    required: [true, 'Entity type is required'],
    enum: {
      values: ['item', 'rack', 'user', 'session', 'file', 'system'],
      message: 'Entity type must be one of: item, rack, user, session, file, system'
    }
  },
  entityId: {
    type: mongoose.Schema.Types.ObjectId,
    required: function() {
      // EntityId is required for all actions except login/logout/error/cleanup/performance and file operations
      return !['login', 'logout', 'error', 'cleanup', 'import', 'export', 'performance'].includes(this.action);
    }
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: function() {
      // UserId is not required for system operations like cleanup and some error logs
      return !['cleanup', 'error'].includes(this.action) || this.entityType !== 'system';
    }
  },
  timestamp: {
    type: Date,
    default: Date.now,
    required: true
  },
  changes: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  ipAddress: {
    type: String,
    validate: {
      validator: function(v) {
        if (!v) return true; // Allow null/undefined
        // More lenient IP address validation
        const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
        const ipv6Regex = /^(?:[0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}$/;
        const ipv4MappedRegex = /^::ffff:(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
        return ipv4Regex.test(v) || ipv6Regex.test(v) || ipv4MappedRegex.test(v) || 
               v === '::1' || v === 'localhost' || v === '127.0.0.1' || v.includes('127.0.0.1');
      },
      message: 'Invalid IP address format'
    }
  },
  userAgent: {
    type: String,
    maxlength: [500, 'User agent cannot exceed 500 characters']
  },
  success: {
    type: Boolean,
    default: true
  },
  errorMessage: {
    type: String,
    maxlength: [1000, 'Error message cannot exceed 1000 characters']
  },
  duration: {
    type: Number, // Duration in milliseconds
    min: [0, 'Duration cannot be negative']
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  }
}, {
  timestamps: false, // We use our own timestamp field
  toJSON: {
    transform: function(doc, ret) {
      delete ret.__v;
      return ret;
    }
  }
});

// Indexes for performance
auditLogSchema.index({ timestamp: -1 }); // Most recent first
auditLogSchema.index({ userId: 1, timestamp: -1 });
auditLogSchema.index({ action: 1, timestamp: -1 });
auditLogSchema.index({ entityType: 1, entityId: 1, timestamp: -1 });
auditLogSchema.index({ ipAddress: 1, timestamp: -1 });
auditLogSchema.index({ success: 1, timestamp: -1 });

// TTL index for automatic cleanup (optional - remove logs older than 1 year)
auditLogSchema.index({ timestamp: 1 }, { expireAfterSeconds: 365 * 24 * 60 * 60 });

// Static method to log an action
auditLogSchema.statics.logAction = async function(actionData) {
  const {
    action,
    entityType,
    entityId,
    userId,
    changes = {},
    ipAddress,
    userAgent,
    success = true,
    errorMessage,
    duration,
    metadata = {}
  } = actionData;

  const logEntry = new this({
    action,
    entityType,
    entityId,
    userId,
    changes,
    ipAddress,
    userAgent,
    success,
    errorMessage,
    duration,
    metadata,
    timestamp: new Date()
  });

  return logEntry.save();
};

// Static method to get user activity
auditLogSchema.statics.getUserActivity = function(userId, limit = 50) {
  return this.find({ userId })
    .sort({ timestamp: -1 })
    .limit(limit)
    .populate('userId', 'username email');
};

// Static method to get entity history
auditLogSchema.statics.getEntityHistory = function(entityType, entityId, limit = 50) {
  return this.find({ entityType, entityId })
    .sort({ timestamp: -1 })
    .limit(limit)
    .populate('userId', 'username email');
};

// Static method to get failed actions
auditLogSchema.statics.getFailedActions = function(timeRange = 24) {
  const since = new Date(Date.now() - (timeRange * 60 * 60 * 1000));
  return this.find({
    success: false,
    timestamp: { $gte: since }
  })
    .sort({ timestamp: -1 })
    .populate('userId', 'username email');
};

// Static method to get actions by IP
auditLogSchema.statics.getActionsByIP = function(ipAddress, limit = 100) {
  return this.find({ ipAddress })
    .sort({ timestamp: -1 })
    .limit(limit)
    .populate('userId', 'username email');
};

// Static method to get login attempts
auditLogSchema.statics.getLoginAttempts = function(timeRange = 24) {
  const since = new Date(Date.now() - (timeRange * 60 * 60 * 1000));
  return this.find({
    action: 'login',
    timestamp: { $gte: since }
  })
    .sort({ timestamp: -1 })
    .populate('userId', 'username email');
};

// Static method to get activity summary
auditLogSchema.statics.getActivitySummary = function(timeRange = 24) {
  const since = new Date(Date.now() - (timeRange * 60 * 60 * 1000));
  
  return this.aggregate([
    {
      $match: {
        timestamp: { $gte: since }
      }
    },
    {
      $group: {
        _id: {
          action: '$action',
          entityType: '$entityType',
          success: '$success'
        },
        count: { $sum: 1 },
        avgDuration: { $avg: '$duration' }
      }
    },
    {
      $sort: { count: -1 }
    }
  ]);
};

// Instance method to format for display
auditLogSchema.methods.formatForDisplay = function() {
  return {
    id: this._id,
    action: this.action,
    entityType: this.entityType,
    entityId: this.entityId,
    timestamp: this.timestamp,
    success: this.success,
    user: this.userId ? {
      id: this.userId._id || this.userId,
      username: this.userId.username,
      email: this.userId.email
    } : null,
    ipAddress: this.ipAddress,
    duration: this.duration,
    errorMessage: this.errorMessage
  };
};

module.exports = mongoose.model('AuditLog', auditLogSchema);