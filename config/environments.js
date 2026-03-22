/**
 * Environment-based configuration for the Inventory System
 * Supports development, test, production, and staging environments
 */

const path = require('path');

// Base configuration shared across all environments
const baseConfig = {
  app: {
    name: 'Inventory System',
    version: '1.0.0',
    description: 'A comprehensive warehouse management application'
  },
  
  server: {
    port: parseInt(process.env.PORT) || 3000,
    host: process.env.HOST || 'localhost',
    timeout: parseInt(process.env.SERVER_TIMEOUT) || 30000
  },
  
  database: {
    maxPoolSize: parseInt(process.env.DB_MAX_POOL_SIZE) || 20,
    minPoolSize: parseInt(process.env.DB_MIN_POOL_SIZE) || 5,
    maxIdleTime: parseInt(process.env.DB_MAX_IDLE_TIME) || 30000,
    serverSelectionTimeout: parseInt(process.env.DB_SERVER_SELECTION_TIMEOUT) || 5000,
    socketTimeout: parseInt(process.env.DB_SOCKET_TIMEOUT) || 45000,
    connectTimeout: parseInt(process.env.DB_CONNECT_TIMEOUT) || 10000
  },
  
  jwt: {
    secret: process.env.JWT_SECRET || 'default-secret-change-in-production',
    expiresIn: process.env.JWT_EXPIRES_IN || '24h',
    algorithm: 'HS256'
  },
  
  cors: {
    origins: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
    credentials: true
  },
  
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW) || 15 * 60 * 1000, // 15 minutes
    max: parseInt(process.env.RATE_LIMIT_MAX) || 100,
    message: 'Too many requests from this IP, please try again later.'
  },
  
  fileUpload: {
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024, // 10MB
    uploadPath: process.env.UPLOAD_PATH || './uploads',
    allowedTypes: ['text/csv', 'application/json', 'text/plain']
  },
  
  reports: {
    path: process.env.REPORTS_PATH || './reports',
    maxReportSize: parseInt(process.env.MAX_REPORT_SIZE) || 50 * 1024 * 1024, // 50MB
    retentionDays: parseInt(process.env.REPORT_RETENTION_DAYS) || 30
  },
  
  audit: {
    retentionDays: parseInt(process.env.AUDIT_LOG_RETENTION_DAYS) || 365,
    enableCleanup: process.env.ENABLE_AUDIT_CLEANUP === 'true',
    cleanupInterval: process.env.AUDIT_CLEANUP_INTERVAL || '0 2 * * *' // Daily at 2 AM
  },
  
  performance: {
    enableMonitoring: process.env.ENABLE_PERFORMANCE_MONITORING === 'true',
    logSlowRequests: process.env.PERFORMANCE_LOG_SLOW_REQUESTS === 'true',
    slowRequestThreshold: parseInt(process.env.SLOW_REQUEST_THRESHOLD) || 3000,
    metricsRetentionHours: parseInt(process.env.METRICS_RETENTION_HOURS) || 24
  },
  
  security: {
    enableHelmet: true,
    enableCors: true,
    enableRateLimit: true,
    bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS) || 12
  }
};

// Environment-specific configurations
const environments = {
  development: {
    ...baseConfig,
    database: {
      ...baseConfig.database,
      uri: process.env.MONGODB_URI || 'mongodb://localhost:27017/inventory_system',
      debug: true,
      writeConcern: { w: 1, j: false }
    },
    logging: {
      level: 'debug',
      enableConsole: true,
      enableFile: false,
      enableDatabase: true
    },
    performance: {
      ...baseConfig.performance,
      enableMonitoring: true,
      logSlowRequests: true
    },
    security: {
      ...baseConfig.security,
      enableHelmet: false // Relaxed for development
    }
  },
  
  test: {
    ...baseConfig,
    server: {
      ...baseConfig.server,
      port: parseInt(process.env.TEST_PORT) || 3001
    },
    database: {
      ...baseConfig.database,
      uri: process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017/inventory_system_test',
      debug: false,
      writeConcern: { w: 1, j: false }
    },
    logging: {
      level: 'error',
      enableConsole: false,
      enableFile: false,
      enableDatabase: false
    },
    performance: {
      ...baseConfig.performance,
      enableMonitoring: false,
      logSlowRequests: false
    },
    audit: {
      ...baseConfig.audit,
      enableCleanup: false
    },
    jwt: {
      ...baseConfig.jwt,
      expiresIn: '1h' // Shorter expiry for tests
    }
  },
  
  staging: {
    ...baseConfig,
    database: {
      ...baseConfig.database,
      uri: process.env.MONGODB_URI || 'mongodb://localhost:27017/inventory_system_staging',
      debug: false,
      writeConcern: { w: 'majority', j: true, wtimeout: 5000 }
    },
    logging: {
      level: 'info',
      enableConsole: true,
      enableFile: true,
      enableDatabase: true
    },
    performance: {
      ...baseConfig.performance,
      enableMonitoring: true,
      logSlowRequests: true
    },
    security: {
      ...baseConfig.security,
      enableHelmet: true
    }
  },
  
  production: {
    ...baseConfig,
    database: {
      ...baseConfig.database,
      uri: process.env.MONGODB_URI,
      debug: false,
      writeConcern: { w: 'majority', j: true, wtimeout: 5000 }
    },
    logging: {
      level: 'warn',
      enableConsole: false,
      enableFile: true,
      enableDatabase: true
    },
    performance: {
      ...baseConfig.performance,
      enableMonitoring: true,
      logSlowRequests: true
    },
    security: {
      ...baseConfig.security,
      enableHelmet: true
    },
    rateLimit: {
      ...baseConfig.rateLimit,
      max: 50 // Stricter rate limiting in production
    }
  }
};

/**
 * Get configuration for the current environment
 * @param {string} env - Environment name (development, test, staging, production)
 * @returns {Object} Configuration object
 */
function getConfig(env = null) {
  const environment = env || process.env.NODE_ENV || 'development';
  
  if (!environments[environment]) {
    throw new Error(`Unknown environment: ${environment}`);
  }
  
  const config = environments[environment];
  
  // Validate required configuration
  validateConfig(config, environment);
  
  return config;
}

/**
 * Validate configuration for required fields
 * @param {Object} config - Configuration object
 * @param {string} environment - Environment name
 */
function validateConfig(config, environment) {
  const required = {
    production: [
      'database.uri',
      'jwt.secret'
    ],
    staging: [
      'database.uri',
      'jwt.secret'
    ]
  };
  
  const requiredFields = required[environment] || [];
  
  for (const field of requiredFields) {
    const value = getNestedValue(config, field);
    if (!value || (typeof value === 'string' && value.includes('default'))) {
      throw new Error(`Required configuration missing for ${environment}: ${field}`);
    }
  }
  
  // Additional validation
  if (environment === 'production' && config.jwt.secret === 'default-secret-change-in-production') {
    throw new Error('JWT secret must be changed in production environment');
  }
}

/**
 * Get nested object value by dot notation
 * @param {Object} obj - Object to search
 * @param {string} path - Dot notation path
 * @returns {*} Value at path
 */
function getNestedValue(obj, path) {
  return path.split('.').reduce((current, key) => current && current[key], obj);
}

/**
 * Get environment-specific database URI
 * @param {string} env - Environment name
 * @returns {string} Database URI
 */
function getDatabaseUri(env = null) {
  const environment = env || process.env.NODE_ENV || 'development';
  const config = getConfig(environment);
  return config.database.uri;
}

/**
 * Check if current environment is production
 * @returns {boolean}
 */
function isProduction() {
  return (process.env.NODE_ENV || 'development') === 'production';
}

/**
 * Check if current environment is development
 * @returns {boolean}
 */
function isDevelopment() {
  return (process.env.NODE_ENV || 'development') === 'development';
}

/**
 * Check if current environment is test
 * @returns {boolean}
 */
function isTest() {
  return (process.env.NODE_ENV || 'development') === 'test';
}

module.exports = {
  getConfig,
  getDatabaseUri,
  isProduction,
  isDevelopment,
  isTest,
  environments
};