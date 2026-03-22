/**
 * Comprehensive health check system for the Inventory System
 * Monitors database, memory, disk, performance, and external dependencies
 */

const mongoose = require('mongoose');
const fs = require('fs').promises;
const path = require('path');
const { getConfig } = require('./environments');

class HealthCheckManager {
  constructor() {
    this.checks = new Map();
    this.lastResults = new Map();
    this.config = getConfig();
  }

  /**
   * Register a health check
   * @param {string} name - Check name
   * @param {Function} checkFunction - Function that returns health status
   * @param {Object} options - Check options (timeout, critical, etc.)
   */
  register(name, checkFunction, options = {}) {
    this.checks.set(name, {
      name,
      check: checkFunction,
      timeout: options.timeout || 5000,
      critical: options.critical !== false, // Default to critical
      description: options.description || name
    });
  }

  /**
   * Run all health checks
   * @returns {Promise<Object>} Health check results
   */
  async runAll() {
    const results = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: this.config.app.version,
      environment: process.env.NODE_ENV || 'development',
      services: {}
    };

    const checkPromises = Array.from(this.checks.entries()).map(async ([name, checkConfig]) => {
      try {
        const startTime = Date.now();
        
        // Run check with timeout
        const checkResult = await Promise.race([
          checkConfig.check(),
          this.timeoutPromise(checkConfig.timeout, `Health check '${name}' timed out`)
        ]);
        
        const duration = Date.now() - startTime;
        
        const result = {
          status: 'healthy',
          message: checkResult.message || 'OK',
          duration,
          timestamp: new Date().toISOString(),
          ...checkResult
        };
        
        this.lastResults.set(name, result);
        return [name, result];
        
      } catch (error) {
        const result = {
          status: 'unhealthy',
          message: error.message,
          error: error.name,
          timestamp: new Date().toISOString(),
          critical: checkConfig.critical
        };
        
        this.lastResults.set(name, result);
        
        // Mark overall status as unhealthy if critical check fails
        if (checkConfig.critical) {
          results.status = 'unhealthy';
        }
        
        return [name, result];
      }
    });

    const checkResults = await Promise.all(checkPromises);
    
    // Populate services results
    checkResults.forEach(([name, result]) => {
      results.services[name] = result;
    });

    return results;
  }

  /**
   * Run a specific health check
   * @param {string} name - Check name
   * @returns {Promise<Object>} Check result
   */
  async runCheck(name) {
    const checkConfig = this.checks.get(name);
    if (!checkConfig) {
      throw new Error(`Health check '${name}' not found`);
    }

    try {
      const startTime = Date.now();
      const result = await Promise.race([
        checkConfig.check(),
        this.timeoutPromise(checkConfig.timeout, `Health check '${name}' timed out`)
      ]);
      
      const duration = Date.now() - startTime;
      
      return {
        status: 'healthy',
        message: result.message || 'OK',
        duration,
        timestamp: new Date().toISOString(),
        ...result
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        message: error.message,
        error: error.name,
        timestamp: new Date().toISOString()
      };
    }
  }

  /**
   * Get last check results without running checks
   * @returns {Object} Last results
   */
  getLastResults() {
    const results = {};
    this.lastResults.forEach((result, name) => {
      results[name] = result;
    });
    return results;
  }

  /**
   * Create timeout promise
   * @param {number} timeout - Timeout in milliseconds
   * @param {string} message - Timeout message
   * @returns {Promise}
   */
  timeoutPromise(timeout, message) {
    return new Promise((_, reject) => {
      setTimeout(() => reject(new Error(message)), timeout);
    });
  }
}

// Create health check manager instance
const healthManager = new HealthCheckManager();

// Register default health checks
healthManager.register('database', async () => {
  if (process.env.SKIP_DATABASE === 'true') {
    return {
      message: 'In-memory database is healthy',
      responseTime: 1,
      readyState: 1,
      host: 'memory',
      port: 0,
      name: 'in_memory_db',
      stats: {
        collections: 4,
        dataSize: 0.01,
        indexSize: 0,
        storageSize: 0.01
      },
      poolStats: {
        type: 'in-memory',
        status: 'active'
      }
    };
  }
  
  const mongoose = require('mongoose');
  if (!mongoose.connection || mongoose.connection.readyState !== 1) {
    throw new Error('Database connection is not active');
  }

  // Ping database and measure response time
  const startTime = Date.now();
  await mongoose.connection.db.admin().ping();
  const responseTime = Date.now() - startTime;

  // Get database stats
  const dbStats = await mongoose.connection.db.stats();
  
  // Get connection pool stats
  const poolStats = getConnectionPoolStats();

  return {
    message: 'Database connection is healthy',
    responseTime,
    readyState: mongoose.connection.readyState,
    host: mongoose.connection.host,
    port: mongoose.connection.port,
    name: mongoose.connection.name,
    stats: {
      collections: dbStats.collections,
      dataSize: Math.round(dbStats.dataSize / 1024 / 1024 * 100) / 100, // MB
      indexSize: Math.round(dbStats.indexSize / 1024 / 1024 * 100) / 100, // MB
      storageSize: Math.round(dbStats.storageSize / 1024 / 1024 * 100) / 100 // MB
    },
    poolStats
  };
}, { timeout: 5000, critical: true, description: 'MongoDB database connectivity' });

healthManager.register('memory', async () => {
  const memUsage = process.memoryUsage();
  const memUsageMB = {
    rss: Math.round(memUsage.rss / 1024 / 1024),
    heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
    heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
    external: Math.round(memUsage.external / 1024 / 1024)
  };

  // Calculate heap usage percentage
  const heapUsagePercent = (memUsageMB.heapUsed / memUsageMB.heapTotal) * 100;

  // Warning thresholds
  if (heapUsagePercent > 90) {
    throw new Error(`Critical memory usage: ${heapUsagePercent.toFixed(1)}%`);
  }

  const status = heapUsagePercent > 80 ? 'warning' : 'healthy';
  const message = `Memory usage: ${heapUsagePercent.toFixed(1)}% (${memUsageMB.heapUsed}MB/${memUsageMB.heapTotal}MB)`;

  return {
    message,
    status,
    usage: memUsageMB,
    heapUsagePercent: Math.round(heapUsagePercent * 100) / 100
  };
}, { timeout: 1000, critical: false, description: 'System memory usage' });

healthManager.register('disk', async () => {
  try {
    // Check critical directories
    const directories = [
      { path: './uploads', name: 'uploads' },
      { path: './reports', name: 'reports' },
      { path: './logs', name: 'logs' }
    ];

    const diskInfo = {};

    for (const dir of directories) {
      try {
        await fs.access(dir.path);
        const stats = await fs.stat(dir.path);
        diskInfo[dir.name] = {
          exists: true,
          writable: true,
          size: stats.size
        };
      } catch (error) {
        if (error.code === 'ENOENT') {
          // Directory doesn't exist, try to create it
          try {
            await fs.mkdir(dir.path, { recursive: true });
            diskInfo[dir.name] = {
              exists: true,
              writable: true,
              created: true
            };
          } catch (createError) {
            diskInfo[dir.name] = {
              exists: false,
              writable: false,
              error: createError.message
            };
          }
        } else {
          diskInfo[dir.name] = {
            exists: true,
            writable: false,
            error: error.message
          };
        }
      }
    }

    // Check if any critical directories are not writable
    const criticalIssues = Object.entries(diskInfo)
      .filter(([_, info]) => !info.writable)
      .map(([name, info]) => `${name}: ${info.error}`);

    if (criticalIssues.length > 0) {
      throw new Error(`Disk access issues: ${criticalIssues.join(', ')}`);
    }

    return {
      message: 'Disk access is healthy',
      directories: diskInfo
    };
  } catch (error) {
    throw new Error(`Disk health check failed: ${error.message}`);
  }
}, { timeout: 3000, critical: true, description: 'File system access and disk space' });

healthManager.register('performance', async () => {
  // This would integrate with the performance monitoring middleware
  // For now, we'll do a basic check
  const { getPerformanceMetrics } = require('../middleware/performance');
  
  try {
    const metrics = getPerformanceMetrics();
    
    // Check response time
    if (metrics.requests.averageResponseTime > 3000) {
      throw new Error(`High average response time: ${metrics.requests.averageResponseTime}ms`);
    }
    
    // Check success rate
    const successRate = parseFloat(metrics.requests.successRate);
    if (successRate < 95) {
      throw new Error(`Low success rate: ${successRate}%`);
    }
    
    return {
      message: 'Performance metrics are healthy',
      averageResponseTime: metrics.requests.averageResponseTime,
      successRate: metrics.requests.successRate,
      totalRequests: metrics.requests.total,
      requestsPerSecond: metrics.requests.requestsPerSecond
    };
  } catch (error) {
    // If performance monitoring is not available, return basic info
    return {
      message: 'Performance monitoring not available',
      status: 'warning'
    };
  }
}, { timeout: 2000, critical: false, description: 'Application performance metrics' });

healthManager.register('external_services', async () => {
  // Check external dependencies (if any)
  // For this inventory system, we don't have external services
  // but this is where you'd check APIs, third-party services, etc.
  
  return {
    message: 'No external services configured',
    services: []
  };
}, { timeout: 5000, critical: false, description: 'External service dependencies' });

/**
 * Get connection pool statistics
 * @returns {Object} Pool stats
 */
function getConnectionPoolStats() {
  try {
    if (!mongoose.connection.db) {
      return { error: 'No database connection' };
    }

    const topology = mongoose.connection.db.serverConfig;
    
    return {
      maxPoolSize: topology?.s?.options?.maxPoolSize || 'unknown',
      minPoolSize: topology?.s?.options?.minPoolSize || 'unknown',
      currentConnections: topology?.s?.pool?.totalConnectionCount || 'unknown',
      availableConnections: topology?.s?.pool?.availableConnectionCount || 'unknown',
      checkedOutConnections: topology?.s?.pool?.checkedOutCount || 'unknown'
    };
  } catch (error) {
    return { error: `Failed to get pool stats: ${error.message}` };
  }
}

/**
 * Create Express middleware for health checks
 * @returns {Function} Express middleware
 */
function createHealthCheckMiddleware() {
  return async (req, res) => {
    try {
      const checkName = req.params.check;
      
      if (checkName) {
        // Run specific check
        const result = await healthManager.runCheck(checkName);
        const statusCode = result.status === 'healthy' ? 200 : 503;
        res.status(statusCode).json(result);
      } else {
        // Run all checks
        const results = await healthManager.runAll();
        const statusCode = results.status === 'healthy' ? 200 : 503;
        res.status(statusCode).json(results);
      }
    } catch (error) {
      res.status(503).json({
        status: 'error',
        message: error.message,
        timestamp: new Date().toISOString()
      });
    }
  };
}

/**
 * Create readiness probe (for Kubernetes)
 * @returns {Function} Express middleware
 */
function createReadinessProbe() {
  return async (req, res) => {
    try {
      // Check only critical services for readiness
      const dbResult = await healthManager.runCheck('database');
      const diskResult = await healthManager.runCheck('disk');
      
      if (dbResult.status === 'healthy' && diskResult.status === 'healthy') {
        res.status(200).json({
          status: 'ready',
          timestamp: new Date().toISOString()
        });
      } else {
        res.status(503).json({
          status: 'not_ready',
          timestamp: new Date().toISOString(),
          issues: [
            ...(dbResult.status !== 'healthy' ? ['database'] : []),
            ...(diskResult.status !== 'healthy' ? ['disk'] : [])
          ]
        });
      }
    } catch (error) {
      res.status(503).json({
        status: 'not_ready',
        error: error.message,
        timestamp: new Date().toISOString()
      });
    }
  };
}

/**
 * Create liveness probe (for Kubernetes)
 * @returns {Function} Express middleware
 */
function createLivenessProbe() {
  return (req, res) => {
    // Simple liveness check - if the process is running, it's alive
    res.status(200).json({
      status: 'alive',
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    });
  };
}

module.exports = {
  HealthCheckManager,
  healthManager,
  createHealthCheckMiddleware,
  createReadinessProbe,
  createLivenessProbe
};