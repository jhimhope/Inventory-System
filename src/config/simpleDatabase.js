/**
 * Simple database configuration that works with or without MongoDB
 */

const { mockMongoose } = require('./memoryDatabase');

async function connect(uri) {
  if (process.env.SKIP_DATABASE === 'true') {
    console.log('📝 Using in-memory database for development');
    return await mockMongoose.connect();
  }
  
  // Try to connect to MongoDB
  try {
    const mongoose = require('mongoose');
    console.log('🔌 Attempting MongoDB connection...');
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 3000, // Short timeout for quick failure
    });
    console.log('✅ Connected to MongoDB');
    return mongoose.connection;
  } catch (error) {
    console.log('⚠️  MongoDB not available, using in-memory database');
    return await mockMongoose.connect();
  }
}

async function healthCheck() {
  try {
    if (process.env.SKIP_DATABASE === 'true') {
      return {
        status: 'connected',
        message: 'In-memory database is healthy',
        responseTime: 1
      };
    }
    
    const mongoose = require('mongoose');
    if (mongoose.connection.readyState === 1) {
      const startTime = Date.now();
      await mongoose.connection.db.admin().ping();
      const responseTime = Date.now() - startTime;
      
      return {
        status: 'connected',
        message: 'Database connection is healthy',
        responseTime,
        host: mongoose.connection.host,
        port: mongoose.connection.port
      };
    } else {
      return {
        status: 'disconnected',
        message: 'Database connection is not active'
      };
    }
  } catch (error) {
    return {
      status: 'error',
      message: `Database health check failed: ${error.message}`
    };
  }
}

function getConnectionPoolStats() {
  if (process.env.SKIP_DATABASE === 'true') {
    return {
      type: 'in-memory',
      status: 'active'
    };
  }
  
  try {
    const mongoose = require('mongoose');
    return {
      readyState: mongoose.connection.readyState,
      host: mongoose.connection.host,
      port: mongoose.connection.port
    };
  } catch (error) {
    return { error: error.message };
  }
}

module.exports = {
  connect,
  healthCheck,
  getConnectionPoolStats
};