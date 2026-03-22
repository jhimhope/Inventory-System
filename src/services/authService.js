const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const auditService = require('./auditService');

class AuthService {
  constructor() {
    this.jwtSecret = process.env.JWT_SECRET || 'fallback-secret-key';
    this.jwtExpiresIn = process.env.JWT_EXPIRES_IN || '24h';
    this.refreshTokenExpiresIn = process.env.REFRESH_TOKEN_EXPIRES_IN || '7d';
  }

  /**
   * Generate JWT token for authenticated user
   * @param {Object} user - User object
   * @returns {Object} Token information
   */
  generateTokens(user) {
    const payload = {
      userId: user._id,
      username: user.username,
      email: user.email,
      role: user.role
    };

    const accessToken = jwt.sign(payload, this.jwtSecret, {
      expiresIn: this.jwtExpiresIn,
      issuer: 'inventory-system',
      audience: 'inventory-users'
    });

    const refreshToken = jwt.sign(
      { userId: user._id, type: 'refresh' },
      this.jwtSecret,
      {
        expiresIn: this.refreshTokenExpiresIn,
        issuer: 'inventory-system',
        audience: 'inventory-users'
      }
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: this.jwtExpiresIn,
      tokenType: 'Bearer'
    };
  }

  /**
   * Verify and decode JWT token
   * @param {string} token - JWT token
   * @returns {Object} Decoded token payload
   */
  verifyToken(token) {
    try {
      return jwt.verify(token, this.jwtSecret, {
        issuer: 'inventory-system',
        audience: 'inventory-users'
      });
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        throw new Error('Token has expired');
      } else if (error.name === 'JsonWebTokenError') {
        throw new Error('Invalid token');
      } else {
        throw new Error('Token verification failed');
      }
    }
  }

  /**
   * Authenticate user with username/email and password
   * @param {string} identifier - Username or email
   * @param {string} password - Plain text password
   * @param {Object} request - Express request object for audit logging
   * @returns {Object} Authentication result
   */
  async authenticateUser(identifier, password, request = null) {
    const startTime = Date.now();
    let userId = null;
    
    try {
      // Validate input
      if (!identifier || !password) {
        throw new Error('Username/email and password are required');
      }

      // Find user by username or email
      const user = await User.findByCredentials(identifier);
      if (!user) {
        throw new Error('Invalid credentials');
      }

      userId = user._id;

      // Check if user is active
      if (!user.isActive) {
        throw new Error('Account is deactivated');
      }

      // Verify password
      const isPasswordValid = await user.comparePassword(password);
      if (!isPasswordValid) {
        throw new Error('Invalid credentials');
      }

      // Update last login
      await user.updateLastLogin();

      // Generate tokens
      const tokens = this.generateTokens(user);

      // Log successful login
      if (request) {
        await auditService.logAuthEvent(
          'login',
          user._id,
          request,
          true,
          null,
          Date.now() - startTime
        );
      }

      return {
        success: true,
        user: {
          id: user._id,
          username: user.username,
          email: user.email,
          role: user.role,
          lastLogin: user.lastLogin
        },
        tokens
      };
    } catch (error) {
      // Log failed login attempt
      if (request) {
        await auditService.logAuthEvent(
          'login',
          userId,
          request,
          false,
          error.message,
          Date.now() - startTime
        );
      }

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Refresh access token using refresh token
   * @param {string} refreshToken - Refresh token
   * @returns {Object} New tokens
   */
  async refreshAccessToken(refreshToken) {
    try {
      // Verify refresh token
      const decoded = this.verifyToken(refreshToken);
      
      if (decoded.type !== 'refresh') {
        throw new Error('Invalid refresh token');
      }

      // Find user
      const user = await User.findById(decoded.userId);
      if (!user || !user.isActive) {
        throw new Error('User not found or inactive');
      }

      // Generate new tokens
      const tokens = this.generateTokens(user);

      return {
        success: true,
        tokens
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Validate session token and return user info
   * @param {string} token - JWT access token
   * @returns {Object} Validation result
   */
  async validateSession(token) {
    try {
      // Verify token
      const decoded = this.verifyToken(token);

      // Find user to ensure they still exist and are active
      const user = await User.findById(decoded.userId);
      if (!user || !user.isActive) {
        throw new Error('User not found or inactive');
      }

      return {
        success: true,
        user: {
          id: user._id,
          username: user.username,
          email: user.email,
          role: user.role,
          lastLogin: user.lastLogin
        },
        decoded
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Logout user (token blacklisting would be implemented here in production)
   * @param {string} token - JWT token to invalidate
   * @param {Object} request - Express request object for audit logging
   * @returns {Object} Logout result
   */
  async logoutUser(token, request = null) {
    const startTime = Date.now();
    
    try {
      // In a production system, you would add the token to a blacklist
      // For now, we'll just verify the token is valid
      const decoded = this.verifyToken(token);

      // Log successful logout
      if (request) {
        await auditService.logAuthEvent(
          'logout',
          decoded.userId,
          request,
          true,
          null,
          Date.now() - startTime
        );
      }

      return {
        success: true,
        message: 'Logged out successfully',
        userId: decoded.userId
      };
    } catch (error) {
      // Log failed logout attempt
      if (request) {
        await auditService.logAuthEvent(
          'logout',
          null,
          request,
          false,
          error.message,
          Date.now() - startTime
        );
      }

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Create a new user account
   * @param {Object} userData - User registration data
   * @returns {Object} Registration result
   */
  async registerUser(userData) {
    try {
      const { username, email, password, role = 'operator' } = userData;

      // Validate required fields
      if (!username || !email || !password) {
        throw new Error('Username, email, and password are required');
      }

      // Check if user already exists
      const existingUser = await User.findOne({
        $or: [{ username }, { email }]
      });

      if (existingUser) {
        throw new Error('Username or email already exists');
      }

      // Create new user
      const user = new User({
        username,
        email,
        passwordHash: password, // Will be hashed by pre-save middleware
        role
      });

      await user.save();

      // Generate tokens
      const tokens = this.generateTokens(user);

      return {
        success: true,
        user: {
          id: user._id,
          username: user.username,
          email: user.email,
          role: user.role,
          createdAt: user.createdAt
        },
        tokens
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = new AuthService();