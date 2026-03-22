#!/bin/bash

# Deployment script for Inventory System
# Usage: ./scripts/deploy.sh [environment]

set -e

# Configuration
ENVIRONMENT=${1:-production}
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "🚀 Starting deployment for environment: $ENVIRONMENT"

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Check prerequisites
echo "📋 Checking prerequisites..."

if ! command_exists docker; then
    echo "❌ Docker is not installed"
    exit 1
fi

if ! command_exists docker-compose; then
    echo "❌ Docker Compose is not installed"
    exit 1
fi

echo "✅ Prerequisites check passed"

# Navigate to project directory
cd "$PROJECT_DIR"

# Environment-specific configuration
case $ENVIRONMENT in
    "development")
        ENV_FILE=".env"
        COMPOSE_FILE="docker-compose.yml"
        ;;
    "staging")
        ENV_FILE=".env.staging"
        COMPOSE_FILE="docker-compose.staging.yml"
        ;;
    "production")
        ENV_FILE=".env.production"
        COMPOSE_FILE="docker-compose.yml"
        ;;
    *)
        echo "❌ Unknown environment: $ENVIRONMENT"
        echo "Valid environments: development, staging, production"
        exit 1
        ;;
esac

# Check if environment file exists
if [ ! -f "$ENV_FILE" ]; then
    echo "⚠️  Environment file $ENV_FILE not found"
    if [ -f ".env.docker" ]; then
        echo "📋 Copying .env.docker to $ENV_FILE"
        cp .env.docker "$ENV_FILE"
        echo "⚠️  Please review and update $ENV_FILE with your specific configuration"
        echo "❌ Deployment stopped. Please configure $ENV_FILE and run again."
        exit 1
    else
        echo "❌ No environment configuration found"
        exit 1
    fi
fi

# Load environment variables
export $(grep -v '^#' "$ENV_FILE" | xargs)

# Validate required environment variables
echo "🔍 Validating environment configuration..."

REQUIRED_VARS=("MONGODB_URI" "JWT_SECRET")

if [ "$ENVIRONMENT" = "production" ]; then
    REQUIRED_VARS+=("MONGO_ROOT_PASSWORD")
fi

for var in "${REQUIRED_VARS[@]}"; do
    if [ -z "${!var}" ]; then
        echo "❌ Required environment variable $var is not set"
        exit 1
    fi
done

# Check JWT secret strength for production
if [ "$ENVIRONMENT" = "production" ] && [ ${#JWT_SECRET} -lt 32 ]; then
    echo "❌ JWT_SECRET must be at least 32 characters long in production"
    exit 1
fi

echo "✅ Environment validation passed"

# Build and deploy
echo "🔨 Building application..."

# Build Docker image
docker-compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" build

echo "✅ Build completed"

# Stop existing containers
echo "🛑 Stopping existing containers..."
docker-compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" down

# Start services
echo "🚀 Starting services..."
docker-compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d

# Wait for services to be ready
echo "⏳ Waiting for services to be ready..."

# Wait for database
echo "📊 Waiting for database..."
timeout=60
counter=0

while [ $counter -lt $timeout ]; do
    if docker-compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T mongodb mongosh --eval "db.adminCommand('ping')" >/dev/null 2>&1; then
        echo "✅ Database is ready"
        break
    fi
    
    counter=$((counter + 1))
    sleep 1
    
    if [ $counter -eq $timeout ]; then
        echo "❌ Database failed to start within $timeout seconds"
        docker-compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" logs mongodb
        exit 1
    fi
done

# Wait for application
echo "🖥️  Waiting for application..."
APP_PORT=${APP_PORT:-3000}
timeout=120
counter=0

while [ $counter -lt $timeout ]; do
    if curl -f "http://localhost:$APP_PORT/ready" >/dev/null 2>&1; then
        echo "✅ Application is ready"
        break
    fi
    
    counter=$((counter + 1))
    sleep 1
    
    if [ $counter -eq $timeout ]; then
        echo "❌ Application failed to start within $timeout seconds"
        docker-compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" logs inventory-app
        exit 1
    fi
done

# Run health check
echo "🏥 Running health check..."
if curl -f "http://localhost:$APP_PORT/health" >/dev/null 2>&1; then
    echo "✅ Health check passed"
else
    echo "❌ Health check failed"
    docker-compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" logs inventory-app
    exit 1
fi

# Show deployment status
echo ""
echo "🎉 Deployment completed successfully!"
echo ""
echo "📊 Service Status:"
docker-compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" ps

echo ""
echo "🔗 Service URLs:"
echo "  Application: http://localhost:$APP_PORT"
echo "  Health Check: http://localhost:$APP_PORT/health"
echo "  API Documentation: http://localhost:$APP_PORT/api"

if [ "${MONGO_EXPRESS_PORT:-}" ]; then
    echo "  MongoDB Admin: http://localhost:$MONGO_EXPRESS_PORT"
fi

echo ""
echo "📋 Useful Commands:"
echo "  View logs: docker-compose -f $COMPOSE_FILE --env-file $ENV_FILE logs -f"
echo "  Stop services: docker-compose -f $COMPOSE_FILE --env-file $ENV_FILE down"
echo "  Restart services: docker-compose -f $COMPOSE_FILE --env-file $ENV_FILE restart"
echo ""

# Show deployment info
echo "📄 Deployment Information:"
curl -s "http://localhost:$APP_PORT/info" | jq '.' 2>/dev/null || curl -s "http://localhost:$APP_PORT/info"

echo ""
echo "✨ Deployment complete!"