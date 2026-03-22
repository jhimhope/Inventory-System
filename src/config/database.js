const mongoose = require('mongoose');

class DatabaseConnection {
  constructor() {
    this.connection = null;
    this.isConnected = false;
    this.retryAttempts = 0;
    this.maxRetries = 5;
    this.retryDelay = 5000; // 5 seconds
  }

  /**
   * Connect to MongoDB with retry logic and optimized connection pooling
   * @param {string} uri - MongoDB connection URI
   * @param {Object} options - Connection options
   * @returns {Promise<mongoose.Connection>}
   */
  async connect(uri = null, options = {}) {
    const connectionUri = uri || this.getConnectionUri();
    
    const defaultOptions = {
      // Connection pooling optimization
      maxPoolSize: parseInt(process.env.DB_MAX_POOL_SIZE) || 20,
      minPoolSize: parseInt(process.env.DB_MIN_POOL_SIZE) || 5,
      maxIdleTimeMS: parseInt(process.env.DB_MAX_IDLE_TIME) || 30000,
      
      // Timeout configurations
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 10000,
      
      // Performance optimizations
      bufferCommands: false,
      
      // Monitoring and logging
      monitorCommands: process.env.NODE_ENV === 'development',
      
      // Write concern for better performance (adjusted for test environment)
      writeConcern: process.env.NODE_ENV === 'test' 
        ? { w: 1, j: false } // Simplified for test environment
        : {
            w: 'majority',
            j: true,
            wtimeout: 5000
          },
      
      // Read preference for load balancing
      readPreference: 'primaryPreferred',
      
      ...options
    };

    try {
      console.log(`Attempting to connect to MongoDB: ${this.maskUri(connectionUri)}`);
      
      this.connection = await mongoose.connect(connectionUri, defaultOptions);
      this.isConnected = true;
      this.retryAttempts = 0;
      
      console.log('MongoDB connected successfully');
      
      // Set up connection event listeners
      this.setupEventListeners();
      
      return this.connection;
    } catch (error) {
      console.error('MongoDB connection failed:', error.message);
      
      if (this.retryAttempts < this.maxRetries) {
        this.retryAttempts++;
        console.log(`Retrying connection in ${this.retryDelay}ms (attempt ${this.retryAttempts}/${this.maxRetries})`);
        
        await this.delay(this.retryDelay);
        return this.connect(uri, options);
      } else {
        throw new Error(`Failed to connect to MongoDB after ${this.maxRetries} attempts: ${error.message}`);
      }
    }
  }

  /**
   * Disconnect from MongoDB
   * @returns {Promise<void>}
   */
  async disconnect() {
    if (this.connection) {
      await mongoose.disconnect();
      this.isConnected = false;
      this.connection = null;
      console.log('MongoDB disconnected');
    }
  }

  /**
   * Get connection status
   * @returns {boolean}
   */
  getConnectionStatus() {
    return this.isConnected && mongoose.connection.readyState === 1;
  }

  /**
   * Get connection URI based on environment
   * @returns {string}
   */
  getConnectionUri() {
    const env = process.env.NODE_ENV || 'development';
    
    if (env === 'test') {
      return process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017/inventory_system_test';
    }
    
    return process.env.MONGODB_URI || 'mongodb://localhost:27017/inventory_system';
  }

  /**
   * Set up connection event listeners with performance monitoring
   */
  setupEventListeners() {
    mongoose.connection.on('connected', () => {
      console.log('Mongoose connected to MongoDB');
      console.log(`Connection pool: max=${mongoose.connection.db.serverConfig.s.options.maxPoolSize}, min=${mongoose.connection.db.serverConfig.s.options.minPoolSize}`);
    });

    mongoose.connection.on('error', (error) => {
      console.error('Mongoose connection error:', error);
      this.isConnected = false;
    });

    mongoose.connection.on('disconnected', () => {
      console.log('Mongoose disconnected from MongoDB');
      this.isConnected = false;
    });

    // Monitor connection pool events
    mongoose.connection.on('connectionPoolCreated', (event) => {
      console.log('Connection pool created:', event.address);
    });

    mongoose.connection.on('connectionPoolClosed', (event) => {
      console.log('Connection pool closed:', event.address);
    });

    mongoose.connection.on('connectionCreated', (event) => {
      if (process.env.NODE_ENV === 'development') {
        console.log('New connection created:', event.connectionId);
      }
    });

    mongoose.connection.on('connectionClosed', (event) => {
      if (process.env.NODE_ENV === 'development') {
        console.log('Connection closed:', event.connectionId);
      }
    });

    // Monitor slow operations
    if (process.env.NODE_ENV === 'development') {
      mongoose.connection.on('commandStarted', (event) => {
        console.log(`MongoDB command started: ${event.commandName}`);
      });

      mongoose.connection.on('commandSucceeded', (event) => {
        if (event.duration > 100) { // Log slow queries (>100ms)
          console.warn(`Slow MongoDB operation: ${event.commandName} took ${event.duration}ms`);
        }
      });

      mongoose.connection.on('commandFailed', (event) => {
        console.error(`MongoDB command failed: ${event.commandName} - ${event.failure}`);
      });
    }

    // Handle application termination
    process.on('SIGINT', async () => {
      await this.disconnect();
      process.exit(0);
    });

    process.on('SIGTERM', async () => {
      await this.disconnect();
      process.exit(0);
    });
  }

  /**
   * Mask sensitive information in URI for logging
   * @param {string} uri - MongoDB URI
   * @returns {string}
   */
  maskUri(uri) {
    return uri.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@');
  }

  /**
   * Delay utility for retry logic
   * @param {number} ms - Milliseconds to delay
   * @returns {Promise<void>}
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Health check for database connection with performance metrics
   * @returns {Promise<Object>}
   */
  async healthCheck() {
    try {
      const isConnected = this.getConnectionStatus();
      
      if (!isConnected) {
        return {
          status: 'disconnected',
          message: 'Database connection is not active'
        };
      }

      // Ping the database and measure response time
      const startTime = Date.now();
      await mongoose.connection.db.admin().ping();
      const responseTime = Date.now() - startTime;
      
      // Get connection pool stats
      const poolStats = this.getConnectionPoolStats();
      
      // Get database stats
      const dbStats = await mongoose.connection.db.stats();
      
      return {
        status: 'connected',
        message: 'Database connection is healthy',
        responseTime: responseTime,
        readyState: mongoose.connection.readyState,
        host: mongoose.connection.host,
        port: mongoose.connection.port,
        name: mongoose.connection.name,
        poolStats: poolStats,
        dbStats: {
          collections: dbStats.collections,
          dataSize: Math.round(dbStats.dataSize / 1024 / 1024 * 100) / 100, // MB
          indexSize: Math.round(dbStats.indexSize / 1024 / 1024 * 100) / 100, // MB
          storageSize: Math.round(dbStats.storageSize / 1024 / 1024 * 100) / 100 // MB
        }
      };
    } catch (error) {
      return {
        status: 'error',
        message: `Database health check failed: ${error.message}`
      };
    }
  }

  /**
   * Get connection pool statistics
   * @returns {Object}
   */
  getConnectionPoolStats() {
    try {
      if (!mongoose.connection.db) {
        return { error: 'No database connection' };
      }

      // Note: These stats may not be available in all MongoDB driver versions
      // This is a best-effort attempt to get pool information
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
}

// Create singleton instance
const dbConnection = new DatabaseConnection();

module.exports = {
  DatabaseConnection,
  dbConnection,
  connect: (uri, options) => dbConnection.connect(uri, options),
  disconnect: () => dbConnection.disconnect(),
  getConnectionStatus: () => dbConnection.getConnectionStatus(),
  healthCheck: () => dbConnection.healthCheck(),
  getConnectionPoolStats: () => dbConnection.getConnectionPoolStats()
};