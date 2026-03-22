# Database Configuration

This directory contains the database configuration and connection management for the Inventory System.

## Files

### `database.js`
Main database connection module with the following features:

- **Connection Management**: Handles MongoDB connections with retry logic
- **Environment Configuration**: Supports different database URIs for development, test, and production
- **Health Checks**: Provides database health monitoring
- **Error Handling**: Comprehensive error handling with retry mechanisms
- **Graceful Shutdown**: Proper cleanup on application termination

#### Key Features

1. **Retry Logic**: Automatically retries failed connections up to 5 times with 5-second delays
2. **Connection Pooling**: Optimized connection settings for performance
3. **Event Listeners**: Monitors connection status and logs events
4. **Health Monitoring**: Provides health check endpoint for monitoring systems
5. **Security**: Masks sensitive information in logs

#### Usage

```javascript
const { connect, disconnect, healthCheck } = require('./config/database');

// Connect to database
await connect();

// Check health
const health = await healthCheck();

// Disconnect
await disconnect();
```

#### Environment Variables

- `MONGODB_URI`: Production/development database URI
- `MONGODB_TEST_URI`: Test database URI
- `NODE_ENV`: Environment (development, test, production)

## Connection Settings

The database connection uses the following optimized settings:

- **maxPoolSize**: 10 connections
- **serverSelectionTimeoutMS**: 5 seconds
- **socketTimeoutMS**: 45 seconds
- **bufferMaxEntries**: 0 (no buffering)
- **bufferCommands**: false (fail fast)

These settings ensure optimal performance and quick failure detection.