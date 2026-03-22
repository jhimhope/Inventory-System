const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
require('dotenv').config();

// Configuration system
const { getConfig } = require('../config/environments');
const { deploymentManager } = require('../config/deployment');
const { createHealthCheckMiddleware, createReadinessProbe, createLivenessProbe } = require('../config/healthCheck');

// Database connection
const { connect: connectDB, healthCheck: dbHealthCheck, getConnectionPoolStats } = require('./config/simpleDatabase');

// Error handling middleware
const { 
  correlationId, 
  requestTiming, 
  errorHandler, 
  notFoundHandler 
} = require('./middleware/errorHandler');

// Performance monitoring middleware
const { 
  performanceMonitor, 
  startPerformanceMonitoring,
  getPerformanceMetrics 
} = require('./middleware/performance');

// Audit cleanup utility
const auditCleanup = require('./utils/auditCleanup');

const app = express();

// Get environment-based configuration
const config = getConfig();
const PORT = config.server.port;

// Request tracking middleware
app.use(correlationId);
app.use(requestTiming);
app.use(performanceMonitor);

// Security middleware
if (config.security.enableHelmet) {
  app.use(helmet());
}

if (config.security.enableCors) {
  app.use(cors({
    origin: config.cors.origins,
    credentials: config.cors.credentials
  }));
}

// Rate limiting
if (config.security.enableRateLimit) {
  const limiter = rateLimit({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.max,
    message: config.rateLimit.message
  });
  app.use(limiter);
}

// Body parsing middleware
app.use(express.json({ limit: `${Math.floor(config.fileUpload.maxFileSize / 1024 / 1024)}mb` }));
app.use(express.urlencoded({ extended: true, limit: `${Math.floor(config.fileUpload.maxFileSize / 1024 / 1024)}mb` }));
app.use(cookieParser());

// Serve static files from public directory
app.use(express.static('public'));

// Health check endpoints with new system
app.get('/health', createHealthCheckMiddleware());
app.get('/health/:check', createHealthCheckMiddleware());
app.get('/ready', createReadinessProbe());
app.get('/live', createLivenessProbe());

// Deployment info endpoint
app.get('/info', (req, res) => {
  res.json(deploymentManager.getDeploymentInfo());
});

// Import routes
const authRoutes = require('./routes/auth');
const itemRoutes = require('./routes/items');
const rackRoutes = require('./routes/racks');
const assignmentRoutes = require('./routes/assignments');
const reportRoutes = require('./routes/reports');
const dataProcessorRoutes = require('./routes/dataProcessor');
const auditRoutes = require('./routes/audit');

// API routes
app.use('/auth', authRoutes);
app.use('/items', itemRoutes);
app.use('/racks', rackRoutes);
app.use('/assignments', assignmentRoutes);
app.use('/reports', reportRoutes);
app.use('/import', dataProcessorRoutes);
app.use('/export', dataProcessorRoutes);
app.use('/audit', auditRoutes);

// Keep API prefixed routes for compatibility
app.use('/api/auth', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/racks', rackRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/data', dataProcessorRoutes);
app.use('/api/audit', auditRoutes);

// API info endpoint
app.get('/api', (req, res) => {
  res.json({
    message: config.app.name,
    version: config.app.version,
    description: config.app.description,
    environment: process.env.NODE_ENV || 'development',
    endpoints: {
      health: '/health',
      ready: '/ready',
      live: '/live',
      info: '/info',
      metrics: '/metrics',
      auth: '/api/auth',
      items: '/api/items',
      racks: '/api/racks',
      assignments: '/api/assignments',
      reports: '/api/reports',
      data: '/api/data',
      audit: '/api/audit'
    }
  });
});

// Performance metrics endpoint
app.get('/metrics', (req, res) => {
  try {
    const metrics = getPerformanceMetrics();
    res.json({
      success: true,
      data: metrics,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve performance metrics',
      timestamp: new Date().toISOString()
    });
  }
});

// 404 handler for unknown routes
app.use(notFoundHandler);

// Global error handling middleware
app.use(errorHandler);

// Start server
if (require.main === module) {
  // Initialize deployment
  deploymentManager.initialize()
    .then(() => {
      // Connect to database
      return connectDB(config.database.uri);
    })
    .then(() => {
      app.listen(PORT, config.server.host || '0.0.0.0', () => {
        console.log(`${config.app.name} server running on port ${PORT}`);
        console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
        console.log(`Health check: http://localhost:${PORT}/health`);
        console.log(`Readiness probe: http://localhost:${PORT}/ready`);
        console.log(`Liveness probe: http://localhost:${PORT}/live`);
        console.log(`Performance metrics: http://localhost:${PORT}/metrics`);
        console.log(`API info: http://localhost:${PORT}/api`);
        console.log(`Deployment info: http://localhost:${PORT}/info`);
        
        // Start performance monitoring if enabled
        if (config.performance.enableMonitoring) {
          startPerformanceMonitoring();
        }
        
        // Start audit log cleanup scheduler if enabled
        if (config.audit.enableCleanup && process.env.NODE_ENV !== 'test') {
          auditCleanup.start();
        }
        
        console.log('All system components initialized successfully');
      });
    })
    .catch((error) => {
      console.error('Failed to start server:', error.message);
      process.exit(1);
    });
}

module.exports = app;