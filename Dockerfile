# Multi-stage Docker build for the Inventory System
# Stage 1: Build stage
FROM node:18-alpine AS builder

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies (including dev dependencies for build)
RUN npm ci --only=production && npm cache clean --force

# Stage 2: Production stage
FROM node:18-alpine AS production

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Create app user for security
RUN addgroup -g 1001 -S nodejs && \
    adduser -S inventory -u 1001

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install only production dependencies
RUN npm ci --only=production && npm cache clean --force

# Copy application code
COPY --chown=inventory:nodejs src/ ./src/
COPY --chown=inventory:nodejs config/ ./config/

# Create necessary directories with proper permissions
RUN mkdir -p uploads reports logs && \
    chown -R inventory:nodejs uploads reports logs && \
    chmod 755 uploads reports logs

# Copy environment template
COPY --chown=inventory:nodejs .env.example ./.env.example

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (res) => { \
    process.exit(res.statusCode === 200 ? 0 : 1) \
  }).on('error', () => process.exit(1))"

# Switch to non-root user
USER inventory

# Use dumb-init to handle signals properly
ENTRYPOINT ["dumb-init", "--"]

# Start the application
CMD ["node", "src/server.js"]

# Labels for metadata
LABEL maintainer="Inventory System Team"
LABEL version="1.0.0"
LABEL description="Inventory System - Warehouse Management Application"