const auditService = require('../services/auditService');

/**
 * Performance monitoring middleware for comprehensive system metrics
 */

// Performance metrics storage
const performanceMetrics = {
  requests: {
    total: 0,
    successful: 0,
    failed: 0,
    averageResponseTime: 0,
    slowRequests: 0,
    byEndpoint: new Map(),
    byMethod: new Map()
  },
  system: {
    startTime: Date.now(),
    lastReset: Date.now(),
    peakMemoryUsage: 0,
    totalMemoryAllocated: 0
  },
  database: {
    queries: 0,
    slowQueries: 0,
    averageQueryTime: 0,
    connectionPoolStats: {}
  }
};

/**
 * Performance monitoring middleware
 * Tracks detailed metrics for each request
 */
const performanceMonitor = (req, res, next) => {
  const startTime = Date.now();
  const startHrTime = process.hrtime();
  const startMemory = process.memoryUsage();
  
  // Track request start
  performanceMetrics.requests.total++;
  
  // Track by method
  const method = req.method;
  const methodStats = performanceMetrics.requests.byMethod.get(method) || { count: 0, totalTime: 0 };
  methodStats.count++;
  performanceMetrics.requests.byMethod.set(method, methodStats);
  
  // Track by endpoint
  const endpoint = `${req.method} ${req.route?.path || req.path}`;
  const endpointStats = performanceMetrics.requests.byEndpoint.get(endpoint) || { 
    count: 0, 
    totalTime: 0, 
    errors: 0,
    slowRequests: 0
  };
  endpointStats.count++;
  
  // Override res.end to capture metrics
  const originalEnd = res.end;
  res.end = function(...args) {
    const endTime = Date.now();
    const duration = endTime - startTime;
    const hrDuration = process.hrtime(startHrTime);
    const preciseTime = hrDuration[0] * 1000 + hrDuration[1] * 1e-6;
    const endMemory = process.memoryUsage();
    
    // Update request metrics
    if (res.statusCode >= 200 && res.statusCode < 400) {
      performanceMetrics.requests.successful++;
    } else {
      performanceMetrics.requests.failed++;
      endpointStats.errors++;
    }
    
    // Update average response time
    const totalRequests = performanceMetrics.requests.successful + performanceMetrics.requests.failed;
    performanceMetrics.requests.averageResponseTime = 
      (performanceMetrics.requests.averageResponseTime * (totalRequests - 1) + duration) / totalRequests;
    
    // Track slow requests (>3 seconds)
    if (duration > 3000) {
      performanceMetrics.requests.slowRequests++;
      endpointStats.slowRequests++;
      
      // Log slow request details
      console.warn(`SLOW REQUEST: ${endpoint} took ${duration}ms`, {
        correlationId: req.correlationId,
        userId: req.user?.id,
        userAgent: req.get('User-Agent'),
        ip: req.ip,
        memoryUsage: {
          start: Math.round(startMemory.heapUsed / 1024 / 1024),
          end: Math.round(endMemory.heapUsed / 1024 / 1024),
          delta: Math.round((endMemory.heapUsed - startMemory.heapUsed) / 1024 / 1024)
        }
      });
    }
    
    // Update endpoint metrics
    endpointStats.totalTime += duration;
    performanceMetrics.requests.byEndpoint.set(endpoint, endpointStats);
    
    // Update method metrics
    methodStats.totalTime += duration;
    performanceMetrics.requests.byMethod.set(method, methodStats);
    
    // Track memory usage
    const currentMemory = endMemory.heapUsed;
    if (currentMemory > performanceMetrics.system.peakMemoryUsage) {
      performanceMetrics.system.peakMemoryUsage = currentMemory;
    }
    performanceMetrics.system.totalMemoryAllocated += (endMemory.heapUsed - startMemory.heapUsed);
    
    // Add performance headers (only if response hasn't been sent)
    if (!res.headersSent) {
      res.set('X-Response-Time', `${duration}ms`);
      res.set('X-Precise-Time', `${preciseTime.toFixed(3)}ms`);
      res.set('X-Memory-Delta', `${Math.round((endMemory.heapUsed - startMemory.heapUsed) / 1024)}KB`);
      
      // Performance warnings
      if (duration > 3000) {
        res.set('X-Performance-Warning', 'slow-response');
      }
      if ((endMemory.heapUsed - startMemory.heapUsed) > 10 * 1024 * 1024) { // 10MB
        res.set('X-Memory-Warning', 'high-memory-usage');
      }
    }
    
    // Log performance data for audit
    if (req.user) {
      auditService.logPerformance({
        userId: req.user.id,
        endpoint: endpoint,
        method: req.method,
        duration: duration,
        statusCode: res.statusCode,
        memoryDelta: endMemory.heapUsed - startMemory.heapUsed,
        correlationId: req.correlationId,
        timestamp: new Date()
      });
    }
    
    originalEnd.apply(this, args);
  };
  
  next();
};

/**
 * Get current performance metrics
 * @returns {Object} Performance metrics summary
 */
const getPerformanceMetrics = () => {
  const uptime = Date.now() - performanceMetrics.system.startTime;
  const currentMemory = process.memoryUsage();
  
  // Calculate endpoint statistics
  const endpointStats = Array.from(performanceMetrics.requests.byEndpoint.entries())
    .map(([endpoint, stats]) => ({
      endpoint,
      requests: stats.count,
      averageTime: Math.round(stats.totalTime / stats.count),
      errorRate: (stats.errors / stats.count * 100).toFixed(2),
      slowRequestRate: (stats.slowRequests / stats.count * 100).toFixed(2)
    }))
    .sort((a, b) => b.requests - a.requests);
  
  // Calculate method statistics
  const methodStats = Array.from(performanceMetrics.requests.byMethod.entries())
    .map(([method, stats]) => ({
      method,
      requests: stats.count,
      averageTime: Math.round(stats.totalTime / stats.count)
    }));
  
  return {
    uptime: {
      milliseconds: uptime,
      seconds: Math.round(uptime / 1000),
      minutes: Math.round(uptime / 1000 / 60),
      hours: Math.round(uptime / 1000 / 60 / 60)
    },
    requests: {
      total: performanceMetrics.requests.total,
      successful: performanceMetrics.requests.successful,
      failed: performanceMetrics.requests.failed,
      successRate: (performanceMetrics.requests.successful / performanceMetrics.requests.total * 100).toFixed(2),
      averageResponseTime: Math.round(performanceMetrics.requests.averageResponseTime),
      slowRequests: performanceMetrics.requests.slowRequests,
      slowRequestRate: (performanceMetrics.requests.slowRequests / performanceMetrics.requests.total * 100).toFixed(2),
      requestsPerSecond: (performanceMetrics.requests.total / (uptime / 1000)).toFixed(2)
    },
    memory: {
      current: {
        rss: Math.round(currentMemory.rss / 1024 / 1024),
        heapTotal: Math.round(currentMemory.heapTotal / 1024 / 1024),
        heapUsed: Math.round(currentMemory.heapUsed / 1024 / 1024),
        external: Math.round(currentMemory.external / 1024 / 1024)
      },
      peak: Math.round(performanceMetrics.system.peakMemoryUsage / 1024 / 1024),
      totalAllocated: Math.round(performanceMetrics.system.totalMemoryAllocated / 1024 / 1024)
    },
    endpoints: endpointStats.slice(0, 10), // Top 10 endpoints
    methods: methodStats,
    system: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      pid: process.pid,
      cpuUsage: process.cpuUsage()
    }
  };
};

/**
 * Reset performance metrics
 */
const resetPerformanceMetrics = () => {
  performanceMetrics.requests = {
    total: 0,
    successful: 0,
    failed: 0,
    averageResponseTime: 0,
    slowRequests: 0,
    byEndpoint: new Map(),
    byMethod: new Map()
  };
  
  performanceMetrics.system.lastReset = Date.now();
  performanceMetrics.system.peakMemoryUsage = process.memoryUsage().heapUsed;
  performanceMetrics.system.totalMemoryAllocated = 0;
  
  console.log('Performance metrics reset');
};

/**
 * Performance alert system
 * Monitors for performance issues and logs alerts
 */
const performanceAlerts = {
  lastCheck: Date.now(),
  thresholds: {
    averageResponseTime: 2000, // 2 seconds
    errorRate: 5, // 5%
    slowRequestRate: 10, // 10%
    memoryUsage: 80 // 80% of heap
  },
  
  check() {
    const now = Date.now();
    const timeSinceLastCheck = now - this.lastCheck;
    
    // Only check every 30 seconds
    if (timeSinceLastCheck < 30000) {
      return;
    }
    
    this.lastCheck = now;
    const metrics = getPerformanceMetrics();
    const alerts = [];
    
    // Check average response time
    if (metrics.requests.averageResponseTime > this.thresholds.averageResponseTime) {
      alerts.push({
        type: 'HIGH_RESPONSE_TIME',
        message: `Average response time is ${metrics.requests.averageResponseTime}ms (threshold: ${this.thresholds.averageResponseTime}ms)`,
        severity: 'warning'
      });
    }
    
    // Check error rate
    const errorRate = parseFloat(metrics.requests.successRate);
    if (errorRate < (100 - this.thresholds.errorRate)) {
      alerts.push({
        type: 'HIGH_ERROR_RATE',
        message: `Error rate is ${(100 - errorRate).toFixed(2)}% (threshold: ${this.thresholds.errorRate}%)`,
        severity: 'critical'
      });
    }
    
    // Check slow request rate
    const slowRequestRate = parseFloat(metrics.requests.slowRequestRate);
    if (slowRequestRate > this.thresholds.slowRequestRate) {
      alerts.push({
        type: 'HIGH_SLOW_REQUEST_RATE',
        message: `Slow request rate is ${slowRequestRate}% (threshold: ${this.thresholds.slowRequestRate}%)`,
        severity: 'warning'
      });
    }
    
    // Check memory usage
    const memoryUsagePercent = (metrics.memory.current.heapUsed / metrics.memory.current.heapTotal) * 100;
    if (memoryUsagePercent > this.thresholds.memoryUsage) {
      alerts.push({
        type: 'HIGH_MEMORY_USAGE',
        message: `Memory usage is ${memoryUsagePercent.toFixed(2)}% (threshold: ${this.thresholds.memoryUsage}%)`,
        severity: 'critical'
      });
    }
    
    // Log alerts
    alerts.forEach(alert => {
      console.warn(`PERFORMANCE ALERT [${alert.severity.toUpperCase()}]: ${alert.message}`);
      
      // Log to audit service
      auditService.logSystemAlert({
        type: alert.type,
        message: alert.message,
        severity: alert.severity,
        metrics: metrics,
        timestamp: new Date()
      });
    });
    
    return alerts;
  }
};

/**
 * Start performance monitoring
 * Sets up periodic checks and alerts
 */
const startPerformanceMonitoring = () => {
  console.log('Performance monitoring started');
  
  // Check for performance alerts every 30 seconds
  setInterval(() => {
    performanceAlerts.check();
  }, 30000);
  
  // Log performance summary every 5 minutes
  setInterval(() => {
    const metrics = getPerformanceMetrics();
    console.log('Performance Summary:', {
      uptime: `${metrics.uptime.minutes}m`,
      requests: metrics.requests.total,
      avgResponseTime: `${metrics.requests.averageResponseTime}ms`,
      successRate: `${metrics.requests.successRate}%`,
      memoryUsage: `${metrics.memory.current.heapUsed}MB`,
      rps: metrics.requests.requestsPerSecond
    });
  }, 5 * 60 * 1000);
};

module.exports = {
  performanceMonitor,
  getPerformanceMetrics,
  resetPerformanceMetrics,
  startPerformanceMonitoring,
  performanceAlerts
};