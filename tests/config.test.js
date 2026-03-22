/**
 * Configuration System Tests
 * Tests for environment-based configuration, health checks, and deployment setup
 */

const { getConfig, getDatabaseUri, isProduction, isDevelopment, isTest } = require('../config/environments');
const { healthManager } = require('../config/healthCheck');
const { deploymentManager } = require('../config/deployment');

describe('Configuration System', () => {
  describe('Environment Configuration', () => {
    test('should load development configuration by default', () => {
      const originalEnv = process.env.NODE_ENV;
      delete process.env.NODE_ENV;
      
      const config = getConfig();
      
      expect(config).toBeDefined();
      expect(config.app.name).toBe('Inventory System');
      expect(config.server.port).toBe(3000);
      expect(config.database.uri).toContain('inventory_system');
      
      process.env.NODE_ENV = originalEnv;
    });

    test('should load test configuration when NODE_ENV is test', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'test';
      
      const config = getConfig();
      
      expect(config.database.uri).toContain('inventory_system_test');
      expect(config.logging.level).toBe('error');
      expect(config.performance.enableMonitoring).toBe(false);
      
      process.env.NODE_ENV = originalEnv;
    });

    test('should validate required configuration for production', () => {
      const originalEnv = process.env.NODE_ENV;
      const originalUri = process.env.MONGODB_URI;
      const originalSecret = process.env.JWT_SECRET;
      
      process.env.NODE_ENV = 'production';
      delete process.env.MONGODB_URI;
      delete process.env.JWT_SECRET;
      
      expect(() => getConfig()).toThrow();
      
      process.env.NODE_ENV = originalEnv;
      process.env.MONGODB_URI = originalUri;
      process.env.JWT_SECRET = originalSecret;
    });

    test('should get correct database URI for environment', () => {
      const testUri = getDatabaseUri('test');
      const devUri = getDatabaseUri('development');
      
      expect(testUri).toContain('inventory_system_test');
      expect(devUri).toContain('inventory_system');
    });

    test('should detect environment correctly', () => {
      const originalEnv = process.env.NODE_ENV;
      
      process.env.NODE_ENV = 'test';
      expect(isTest()).toBe(true);
      expect(isProduction()).toBe(false);
      expect(isDevelopment()).toBe(false);
      
      process.env.NODE_ENV = 'development';
      expect(isDevelopment()).toBe(true);
      expect(isTest()).toBe(false);
      expect(isProduction()).toBe(false);
      
      process.env.NODE_ENV = 'production';
      expect(isProduction()).toBe(true);
      expect(isTest()).toBe(false);
      expect(isDevelopment()).toBe(false);
      
      process.env.NODE_ENV = originalEnv;
    });
  });

  describe('Health Check System', () => {
    test('should register health checks', () => {
      const testCheck = jest.fn().mockResolvedValue({ message: 'OK' });
      
      healthManager.register('test-check', testCheck, {
        timeout: 1000,
        critical: false
      });
      
      expect(healthManager.checks.has('test-check')).toBe(true);
    });

    test('should run individual health check', async () => {
      const testCheck = jest.fn().mockResolvedValue({ message: 'Test OK' });
      
      healthManager.register('individual-test', testCheck);
      
      const result = await healthManager.runCheck('individual-test');
      
      expect(result.status).toBe('healthy');
      expect(result.message).toBe('Test OK');
      expect(testCheck).toHaveBeenCalled();
    });

    test('should handle health check timeout', async () => {
      const slowCheck = jest.fn().mockImplementation(() => 
        new Promise(resolve => setTimeout(() => resolve({ message: 'Slow' }), 2000))
      );
      
      healthManager.register('timeout-test', slowCheck, { timeout: 100 });
      
      const result = await healthManager.runCheck('timeout-test');
      
      expect(result.status).toBe('unhealthy');
      expect(result.message).toContain('timed out');
    });

    test('should handle health check failure', async () => {
      const failingCheck = jest.fn().mockRejectedValue(new Error('Check failed'));
      
      healthManager.register('failing-test', failingCheck);
      
      const result = await healthManager.runCheck('failing-test');
      
      expect(result.status).toBe('unhealthy');
      expect(result.message).toBe('Check failed');
    });
  });

  describe('Deployment Manager', () => {
    test('should generate deployment ID', () => {
      const deploymentId = deploymentManager.deploymentId;
      
      expect(deploymentId).toBeDefined();
      expect(deploymentId).toMatch(/^deploy-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[a-z0-9]{6}$/);
    });

    test('should get deployment info', () => {
      const info = deploymentManager.getDeploymentInfo();
      
      expect(info).toBeDefined();
      expect(info.deploymentId).toBeDefined();
      expect(info.version).toBe('1.0.0');
      expect(info.environment).toBeDefined();
      expect(info.uptime).toBeGreaterThanOrEqual(0);
      expect(info.config).toBeDefined();
    });

    test('should validate configuration', async () => {
      const result = await deploymentManager.validateConfiguration();
      
      expect(result).toBeDefined();
      expect(result.configValid).toBe(true);
      expect(result.environment).toBeDefined();
      expect(Array.isArray(result.requiredEnvVars)).toBe(true);
    });

    test('should validate security configuration', async () => {
      const result = await deploymentManager.validateSecurity();
      
      expect(result).toBeDefined();
      expect(Array.isArray(result.securityIssues)).toBe(true);
      expect(['good', 'warnings']).toContain(result.securityLevel);
    });
  });

  describe('Configuration Integration', () => {
    test('should use environment variables for configuration', () => {
      const originalPort = process.env.PORT;
      const originalEnv = process.env.NODE_ENV;
      
      // Clear any cached config by requiring fresh
      delete require.cache[require.resolve('../config/environments')];
      
      process.env.PORT = '4000';
      process.env.NODE_ENV = 'development';
      
      const { getConfig: freshGetConfig } = require('../config/environments');
      const config = freshGetConfig();
      
      expect(config.server.port).toBe(4000);
      
      process.env.PORT = originalPort;
      process.env.NODE_ENV = originalEnv;
    });

    test('should apply environment-specific settings', () => {
      const originalEnv = process.env.NODE_ENV;
      
      process.env.NODE_ENV = 'test';
      const testConfig = getConfig();
      
      process.env.NODE_ENV = 'development';
      const devConfig = getConfig();
      
      expect(testConfig.logging.level).toBe('error');
      expect(devConfig.logging.level).toBe('debug');
      
      expect(testConfig.performance.enableMonitoring).toBe(false);
      expect(devConfig.performance.enableMonitoring).toBe(true);
      
      process.env.NODE_ENV = originalEnv;
    });

    test('should validate JWT secret in production', () => {
      const originalSecret = process.env.JWT_SECRET;
      const originalUri = process.env.MONGODB_URI;
      const originalEnv = process.env.NODE_ENV;
      
      // Set valid URI first to pass that validation
      process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
      process.env.NODE_ENV = 'production';
      
      // Test with default secret that should be rejected
      process.env.JWT_SECRET = 'default-secret-change-in-production';
      
      expect(() => getConfig('production')).toThrow('JWT secret must be changed');
      
      process.env.JWT_SECRET = originalSecret;
      process.env.MONGODB_URI = originalUri;
      process.env.NODE_ENV = originalEnv;
    });
  });
});