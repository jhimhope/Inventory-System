const authService = require('../services/authService');

/**
 * Authentication middleware to protect routes
 * Verifies JWT token and adds user info to request
 */
const authenticate = async (req, res, next) => {
  try {
    // Get token from Authorization header
    const authHeader = req.headers.authorization;
    
    if (!authHeader) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'NO_TOKEN',
          message: 'Access token is required',
          timestamp: new Date().toISOString()
        }
      });
    }

    // Extract token from "Bearer <token>" format
    const token = authHeader.startsWith('Bearer ') 
      ? authHeader.slice(7) 
      : authHeader;

    if (!token) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_TOKEN_FORMAT',
          message: 'Token format should be: Bearer <token>',
          timestamp: new Date().toISOString()
        }
      });
    }

    // Validate token
    const validation = await authService.validateSession(token);
    
    if (!validation.success) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_TOKEN',
          message: validation.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    // Add user info to request
    req.user = validation.user;
    req.token = token;
    req.decoded = validation.decoded;

    next();
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'AUTH_ERROR',
        message: 'Authentication failed',
        timestamp: new Date().toISOString()
      }
    });
  }
};

/**
 * Authorization middleware to check user roles
 * @param {string|Array} allowedRoles - Role(s) allowed to access the route
 */
const authorize = (allowedRoles) => {
  return (req, res, next) => {
    try {
      // Ensure user is authenticated first
      if (!req.user) {
        return res.status(401).json({
          success: false,
          error: {
            code: 'NOT_AUTHENTICATED',
            message: 'User must be authenticated',
            timestamp: new Date().toISOString()
          }
        });
      }

      // Convert single role to array
      const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
      
      // Check if user has required role
      if (!roles.includes(req.user.role)) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'INSUFFICIENT_PERMISSIONS',
            message: `Access denied. Required role(s): ${roles.join(', ')}`,
            timestamp: new Date().toISOString()
          }
        });
      }

      next();
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: {
          code: 'AUTHORIZATION_ERROR',
          message: 'Authorization check failed',
          timestamp: new Date().toISOString()
        }
      });
    }
  };
};

/**
 * Optional authentication middleware
 * Adds user info if token is present but doesn't require it
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (authHeader) {
      const token = authHeader.startsWith('Bearer ') 
        ? authHeader.slice(7) 
        : authHeader;

      if (token) {
        const validation = await authService.validateSession(token);
        
        if (validation.success) {
          req.user = validation.user;
          req.token = token;
          req.decoded = validation.decoded;
        }
      }
    }

    next();
  } catch (error) {
    // Continue without authentication on error
    next();
  }
};

/**
 * Middleware to validate request body fields
 * @param {Array} requiredFields - Array of required field names
 */
const validateFields = (requiredFields) => {
  return (req, res, next) => {
    const missingFields = [];
    
    for (const field of requiredFields) {
      if (!req.body[field]) {
        missingFields.push(field);
      }
    }

    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: `Missing required fields: ${missingFields.join(', ')}`,
          fields: missingFields,
          timestamp: new Date().toISOString()
        }
      });
    }

    next();
  };
};

/**
 * Rate limiting middleware for authentication endpoints
 */
const authRateLimit = process.env.NODE_ENV === 'test' 
  ? (req, res, next) => next() // Skip rate limiting in test environment
  : require('express-rate-limit')({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 5, // limit each IP to 5 requests per windowMs for auth endpoints
      message: {
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many authentication attempts, please try again later',
          timestamp: new Date().toISOString()
        }
      },
      standardHeaders: true,
      legacyHeaders: false
    });

module.exports = {
  authenticate,
  authorize,
  optionalAuth,
  validateFields,
  authRateLimit
};