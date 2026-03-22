/**
 * Deployment configuration and utilities for the Inventory System
 * Handles environment setup, health checks, and deployment validation
 */

const { getConfig, isProduction, isDevelopment } = require('./environments');
const { migrationManager } = require('./migrations');
const { healthManager } = require('./healthCheck');

class DeploymentManager {
  constructor() {
    this.config = getConfig();
    this.deploymentId = this.generateDeploymentId();
    this.startTime = new Date();
  }

  /**
   * Initialize deployment
   * @returns {Promise<Object>} Deployment status
   */
  async initialize() {
    console.log(`🚀 Starting Inventory System deployment ${this.deploymentId}`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`Version: ${this.config.app.version}`);
    
    const steps = [
      { name: 'Configuration Validation', fn: () => this.validateConfiguration() },
      { name: 'Database Connection', fn: () => this.validateDatabase() },
      { name: 'Database Migrations', fn: () => this.runMigrations() },
      { name: 'Directory Setup', fn: () => this.setupDirectories() },
      { name: 'Health Checks', fn: () => this.validateHealthChecks() },
      { name: 'Security Validation', fn: () => this.validateSecurity() }
    ];

    const results = [];
    
    for (const step of steps) {
      try {
        console.log(`⏳ ${step.name}...`);
        const startTime = Date.now();
        
        const result = await step.fn();
        const duration = Date.now() - startTime;
        
        results.push({
          step: step.name,
          status: 'success',
          duration,
          result
        });
        
        console.log(`✅ ${step.name} completed (${duration}ms)`);
      } catch (error) {
        console.error(`❌ ${step.name} failed:`, error.message);
        
        results.push({
          step: step.name,
          status: 'failed',
          error: error.message
        });
        
        throw new Error(`Deployment failed at step: ${step.name} - ${error.message}`);
      }
    }

    const totalDuration = Date.now() - this.startTime.getTime();
    
    console.log(`🎉 Deployment ${this.deploymentId} completed successfully in ${totalDuration}ms`);
    
    return {
      deploymentId: this.deploymentId,
      status: 'success',
      startTime: this.startTime,
      duration: totalDuration,
      steps: results,
      config: {
        environment: process.env.NODE_ENV || 'development',
        version: this.config.app.version,
        port: this.config.server.port
      }
    };
  }

  /**
   * Validate configuration
   */
  async validateConfiguration() {
    // Configuration is already validated in getConfig()
    // Additional deployment-specific validation can go here
    
    if (isProduction()) {
      // Production-specific validations
      if (!process.env.JWT_SECRET || process.env.JWT_SECRET.includes('default')) {
        throw new Error('JWT_SECRET must be set to a secure value in production');
      }
      
      if (!process.env.MONGODB_URI) {
        throw new Error('MONGODB_URI must be set in production');
      }
    }
    
    return {
      environment: process.env.NODE_ENV || 'development',
      configValid: true,
      requiredEnvVars: this.getRequiredEnvVars()
    };
  }

  /**
   * Validate database connection
   */
  async validateDatabase() {
    if (process.env.SKIP_DATABASE === 'true') {
      return {
        connected: true,
        host: 'memory',
        port: 0,
        name: 'in_memory_db',
        readyState: 1
      };
    }
    
    const mongoose = require('mongoose');
    
    if (mongoose.connection.readyState !== 1) {
      throw new Error('Database connection not established');
    }
    
    // Test database operations
    await mongoose.connection.db.admin().ping();
    
    return {
      connected: true,
      host: mongoose.connection.host,
      port: mongoose.connection.port,
      name: mongoose.connection.name,
      readyState: mongoose.connection.readyState
    };
  }

  /**
   * Run database migrations
   */
  async runMigrations() {
    if (process.env.SKIP_MIGRATIONS === 'true' || process.env.SKIP_DATABASE === 'true') {
      return { skipped: true, reason: 'Migrations skipped for in-memory database' };
    }
    
    const results = await migrationManager.migrate();
    
    return {
      migrationsRun: results.length,
      results: results.map(r => ({
        version: r.version,
        status: r.status,
        duration: r.duration
      }))
    };
  }

  /**
   * Setup required directories
   */
  async setupDirectories() {
    const fs = require('fs').promises;
    const path = require('path');
    
    const directories = [
      this.config.fileUpload.uploadPath,
      this.config.reports.path,
      './logs'
    ];
    
    const results = [];
    
    for (const dir of directories) {
      try {
        await fs.access(dir);
        results.push({ directory: dir, status: 'exists' });
      } catch (error) {
        if (error.code === 'ENOENT') {
          await fs.mkdir(dir, { recursive: true });
          results.push({ directory: dir, status: 'created' });
        } else {
          throw new Error(`Failed to setup directory ${dir}: ${error.message}`);
        }
      }
    }
    
    return { directories: results };
  }

  /**
   * Validate health checks
   */
  async validateHealthChecks() {
    const healthResult = await healthManager.runAll();
    
    if (healthResult.status !== 'healthy') {
      const unhealthyServices = Object.entries(healthResult.services)
        .filter(([_, service]) => service.status !== 'healthy')
        .map(([name, _]) => name);
      
      throw new Error(`Health checks failed for services: ${unhealthyServices.join(', ')}`);
    }
    
    return {
      status: healthResult.status,
      servicesChecked: Object.keys(healthResult.services).length,
      allHealthy: true
    };
  }

  /**
   * Validate security configuration
   */
  async validateSecurity() {
    const issues = [];
    
    // Check JWT secret strength
    if (this.config.jwt.secret.length < 32) {
      issues.push('JWT secret should be at least 32 characters long');
    }
    
    // Check if running as root (in production)
    if (isProduction() && process.getuid && process.getuid() === 0) {
      issues.push('Application should not run as root user in production');
    }
    
    // Check CORS configuration
    if (isProduction() && this.config.cors.origins.includes('*')) {
      issues.push('CORS should not allow all origins in production');
    }
    
    if (issues.length > 0) {
      console.warn('Security warnings:', issues);
    }
    
    return {
      securityIssues: issues,
      securityLevel: issues.length === 0 ? 'good' : 'warnings'
    };
  }

  /**
   * Generate unique deployment ID
   */
  generateDeploymentId() {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const random = Math.random().toString(36).substring(2, 8);
    return `deploy-${timestamp}-${random}`;
  }

  /**
   * Get required environment variables for current environment
   */
  getRequiredEnvVars() {
    const base = ['NODE_ENV', 'PORT', 'MONGODB_URI'];
    
    if (isProduction()) {
      return [...base, 'JWT_SECRET'];
    }
    
    return base;
  }

  /**
   * Create deployment info endpoint data
   */
  getDeploymentInfo() {
    return {
      deploymentId: this.deploymentId,
      version: this.config.app.version,
      environment: process.env.NODE_ENV || 'development',
      startTime: this.startTime,
      uptime: process.uptime(),
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      memory: process.memoryUsage(),
      config: {
        port: this.config.server.port,
        database: {
          maxPoolSize: this.config.database.maxPoolSize,
          minPoolSize: this.config.database.minPoolSize
        },
        performance: {
          monitoringEnabled: this.config.performance.enableMonitoring,
          slowRequestThreshold: this.config.performance.slowRequestThreshold
        }
      }
    };
  }

  /**
   * Graceful shutdown handler
   */
  async shutdown(signal = 'SIGTERM') {
    console.log(`🛑 Received ${signal}, starting graceful shutdown...`);
    
    const shutdownSteps = [
      { name: 'Stop accepting new requests', fn: () => this.stopAcceptingRequests() },
      { name: 'Complete pending requests', fn: () => this.completePendingRequests() },
      { name: 'Close database connections', fn: () => this.closeDatabaseConnections() },
      { name: 'Cleanup resources', fn: () => this.cleanupResources() }
    ];

    for (const step of shutdownSteps) {
      try {
        console.log(`⏳ ${step.name}...`);
        await step.fn();
        console.log(`✅ ${step.name} completed`);
      } catch (error) {
        console.error(`❌ ${step.name} failed:`, error.message);
      }
    }
    
    console.log(`👋 Graceful shutdown completed for deployment ${this.deploymentId}`);
  }

  async stopAcceptingRequests() {
    // This would be implemented to stop the HTTP server from accepting new connections
    return Promise.resolve();
  }

  async completePendingRequests() {
    // Wait for pending requests to complete (with timeout)
    return new Promise(resolve => setTimeout(resolve, 5000));
  }

  async closeDatabaseConnections() {
    const mongoose = require('mongoose');
    await mongoose.disconnect();
  }

  async cleanupResources() {
    // Cleanup any other resources (file handles, timers, etc.)
    return Promise.resolve();
  }
}

// Create deployment manager instance
const deploymentManager = new DeploymentManager();

// Setup graceful shutdown handlers
process.on('SIGTERM', () => deploymentManager.shutdown('SIGTERM'));
process.on('SIGINT', () => deploymentManager.shutdown('SIGINT'));

module.exports = {
  DeploymentManager,
  deploymentManager
};