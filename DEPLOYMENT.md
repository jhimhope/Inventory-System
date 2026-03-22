# Deployment Guide - Inventory System

This guide covers deployment options for the Inventory System, including Docker, Docker Compose, and manual deployment methods.

## Table of Contents

- [Prerequisites](#prerequisites)
- [Quick Start with Docker](#quick-start-with-docker)
- [Environment Configuration](#environment-configuration)
- [Database Setup](#database-setup)
- [Health Checks](#health-checks)
- [Monitoring](#monitoring)
- [Troubleshooting](#troubleshooting)
- [Production Considerations](#production-considerations)

## Prerequisites

### Required Software

- **Docker** (version 20.10 or higher)
- **Docker Compose** (version 2.0 or higher)
- **Node.js** (version 18 or higher) - for manual deployment
- **MongoDB** (version 7.0 or higher) - for manual deployment

### System Requirements

- **Memory**: Minimum 2GB RAM (4GB recommended)
- **Storage**: Minimum 10GB free space
- **Network**: Ports 3000 (app) and 27017 (MongoDB) available

## Quick Start with Docker

### 1. Clone and Setup

```bash
git clone <repository-url>
cd inventory-system
```

### 2. Configure Environment

```bash
# Copy the Docker environment template
cp .env.docker .env

# Edit the environment file with your settings
nano .env  # or use your preferred editor
```

**Important**: Update the following values in `.env`:
- `JWT_SECRET`: Use a secure 32+ character string
- `MONGO_ROOT_PASSWORD`: Set a strong password
- `ALLOWED_ORIGINS`: Set your domain(s)

### 3. Deploy

**Linux/macOS:**
```bash
./scripts/deploy.sh production
```

**Windows (PowerShell):**
```powershell
.\scripts\deploy.ps1 production
```

### 4. Verify Deployment

The deployment script will automatically verify the services. You can also manually check:

```bash
# Check service status
docker-compose ps

# Check application health
curl http://localhost:3000/health

# View logs
docker-compose logs -f inventory-app
```

## Environment Configuration

### Environment Files

The system supports multiple environment configurations:

- `.env` - Default environment file
- `.env.docker` - Template for Docker deployment
- `.env.production` - Production-specific settings
- `.env.staging` - Staging environment settings

### Key Configuration Options

#### Application Settings
```env
NODE_ENV=production
PORT=3000
HOST=0.0.0.0
```

#### Database Configuration
```env
MONGODB_URI=mongodb://admin:password@mongodb:27017/inventory_system?authSource=admin
DB_MAX_POOL_SIZE=20
DB_MIN_POOL_SIZE=5
```

#### Security Settings
```env
JWT_SECRET=your-super-secure-jwt-secret-key-at-least-32-characters-long
JWT_EXPIRES_IN=24h
BCRYPT_ROUNDS=12
```

#### Performance Tuning
```env
ENABLE_PERFORMANCE_MONITORING=true
SLOW_REQUEST_THRESHOLD=3000
RATE_LIMIT_MAX=100
```

#### File Upload Limits
```env
MAX_FILE_SIZE=10485760  # 10MB in bytes
UPLOAD_PATH=/app/uploads
REPORTS_PATH=/app/reports
```

## Database Setup

### Automatic Setup (Docker)

When using Docker Compose, the database is automatically configured with:
- Initial collections and indexes
- Data validation rules
- User accounts and permissions
- Performance optimizations

### Manual Database Setup

If deploying manually, run the database migrations:

```bash
# Run migrations
node config/migrations.js migrate

# Check migration status
node config/migrations.js status
```

### Database Migrations

The system includes an automated migration system:

```javascript
// Run all pending migrations
const { runMigrations } = require('./config/migrations');
await runMigrations();

// Check migration status
const { showStatus } = require('./config/migrations');
await showStatus();
```

## Health Checks

The system provides comprehensive health monitoring:

### Health Check Endpoints

- **`/health`** - Complete system health check
- **`/health/:check`** - Specific component health check
- **`/ready`** - Kubernetes readiness probe
- **`/live`** - Kubernetes liveness probe
- **`/info`** - Deployment and system information

### Health Check Components

1. **Database Connectivity**
   - Connection status
   - Response time
   - Pool statistics

2. **Memory Usage**
   - Heap utilization
   - Memory warnings
   - Garbage collection metrics

3. **Disk Space**
   - Directory accessibility
   - Write permissions
   - Storage availability

4. **Performance Metrics**
   - Average response time
   - Success rate
   - Request throughput

### Example Health Check Response

```json
{
  "status": "healthy",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "uptime": 3600,
  "version": "1.0.0",
  "environment": "production",
  "services": {
    "database": {
      "status": "healthy",
      "responseTime": 15,
      "message": "Database connection is healthy"
    },
    "memory": {
      "status": "healthy",
      "heapUsagePercent": 45.2,
      "message": "Memory usage: 45.2%"
    }
  }
}
```

## Monitoring

### Performance Metrics

Access performance metrics at `/metrics`:

```json
{
  "requests": {
    "total": 1250,
    "successful": 1198,
    "failed": 52,
    "averageResponseTime": 245,
    "successRate": "95.84%"
  },
  "system": {
    "uptime": 7200,
    "memory": {
      "heapUsed": 128,
      "heapTotal": 256
    }
  }
}
```

### Log Management

Logs are structured and include:
- Request correlation IDs
- Performance timing
- Error tracking
- Audit trails

### Audit Logging

All operations are automatically logged:
- User actions (create, update, delete)
- Authentication events
- Data import/export operations
- System events

## Troubleshooting

### Common Issues

#### 1. Database Connection Failed

**Symptoms:**
- Health check shows database as unhealthy
- Application fails to start
- Connection timeout errors

**Solutions:**
```bash
# Check MongoDB container status
docker-compose ps mongodb

# View MongoDB logs
docker-compose logs mongodb

# Restart MongoDB
docker-compose restart mongodb

# Check network connectivity
docker-compose exec inventory-app ping mongodb
```

#### 2. High Memory Usage

**Symptoms:**
- Memory warnings in health checks
- Slow response times
- Application crashes

**Solutions:**
```bash
# Check memory usage
docker stats

# Restart application
docker-compose restart inventory-app

# Adjust memory limits in docker-compose.yml
```

#### 3. Permission Errors

**Symptoms:**
- File upload failures
- Report generation errors
- Directory access denied

**Solutions:**
```bash
# Check directory permissions
docker-compose exec inventory-app ls -la /app/uploads

# Fix permissions
docker-compose exec inventory-app chown -R inventory:nodejs /app/uploads
```

### Debug Mode

Enable debug logging:

```env
NODE_ENV=development
LOG_LEVEL=debug
```

### Container Debugging

```bash
# Access application container
docker-compose exec inventory-app sh

# View real-time logs
docker-compose logs -f inventory-app

# Check container resources
docker stats inventory-app
```

## Production Considerations

### Security Checklist

- [ ] JWT secret is 32+ characters and randomly generated
- [ ] Database passwords are strong and unique
- [ ] CORS origins are restricted to your domains
- [ ] Rate limiting is enabled and configured appropriately
- [ ] File upload limits are set appropriately
- [ ] SSL/TLS is configured (reverse proxy)

### Performance Optimization

#### Database Optimization
```env
DB_MAX_POOL_SIZE=50
DB_MIN_POOL_SIZE=10
DB_MAX_IDLE_TIME=30000
```

#### Application Tuning
```env
RATE_LIMIT_MAX=50
SLOW_REQUEST_THRESHOLD=2000
ENABLE_PERFORMANCE_MONITORING=true
```

### Backup Strategy

#### Database Backups
```bash
# Create backup
docker-compose exec mongodb mongodump --out /data/backup

# Restore backup
docker-compose exec mongodb mongorestore /data/backup
```

#### File Backups
```bash
# Backup uploads and reports
docker cp inventory-app:/app/uploads ./backup/uploads
docker cp inventory-app:/app/reports ./backup/reports
```

### Scaling Considerations

#### Horizontal Scaling
- Use MongoDB replica sets
- Implement session storage (Redis)
- Load balancer configuration
- Container orchestration (Kubernetes)

#### Vertical Scaling
```yaml
# docker-compose.yml
services:
  inventory-app:
    deploy:
      resources:
        limits:
          memory: 2G
          cpus: '1.0'
        reservations:
          memory: 1G
          cpus: '0.5'
```

### Kubernetes Deployment

Example Kubernetes manifests are available in the `k8s/` directory:

```bash
# Deploy to Kubernetes
kubectl apply -f k8s/

# Check deployment status
kubectl get pods -l app=inventory-system

# View logs
kubectl logs -l app=inventory-system -f
```

### Reverse Proxy Configuration

#### Nginx Example
```nginx
server {
    listen 80;
    server_name yourdomain.com;
    
    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    
    # Health check endpoint
    location /health {
        proxy_pass http://localhost:3000/health;
        access_log off;
    }
}
```

### Monitoring and Alerting

#### Prometheus Integration
The system exposes metrics compatible with Prometheus monitoring.

#### Alert Rules
Set up alerts for:
- High response times (>3 seconds)
- Low success rates (<95%)
- High memory usage (>80%)
- Database connection failures

### Maintenance

#### Regular Tasks
- Monitor disk space usage
- Review audit logs
- Update dependencies
- Backup verification
- Performance analysis

#### Automated Cleanup
The system includes automated cleanup for:
- Old audit logs (configurable retention)
- Temporary files
- Expired sessions

For additional support or questions, please refer to the main README.md or contact the development team.