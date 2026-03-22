const express = require('express');
const authService = require('../services/authService');
const { authenticate, authRateLimit } = require('../middleware/auth');
const { validateRequest, asyncHandler } = require('../middleware/errorHandler');
const { authSchemas } = require('../utils/validation');

const router = express.Router();

/**
 * POST /auth/login
 * Authenticate user with username/email and password
 */
router.post('/login', 
  authRateLimit,
  validateRequest(authSchemas.login),
  asyncHandler(async (req, res) => {
    const { identifier, password } = req.body;

    // Authenticate user
    const result = await authService.authenticateUser(identifier, password, req);

    if (!result.success) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'AUTHENTICATION_FAILED',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    // Set secure HTTP-only cookie for refresh token
    res.cookie('refreshToken', result.tokens.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        user: result.user,
        accessToken: result.tokens.accessToken,
        expiresIn: result.tokens.expiresIn,
        tokenType: result.tokens.tokenType
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * POST /auth/logout
 * Logout user and invalidate token
 */
router.post('/logout', authenticate, asyncHandler(async (req, res) => {
  const result = await authService.logoutUser(req.token, req);

  if (!result.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'LOGOUT_FAILED',
        message: result.error,
        timestamp: new Date().toISOString()
      }
    });
  }

  // Clear refresh token cookie
  res.clearCookie('refreshToken');

  res.status(200).json({
    success: true,
    message: 'Logout successful',
    timestamp: new Date().toISOString()
  });
}));

/**
 * GET /auth/validate
 * Validate current session and return user info
 */
router.get('/validate', authenticate, asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Session is valid',
    data: {
      user: req.user,
      expiresAt: new Date(req.decoded.exp * 1000).toISOString()
    },
    timestamp: new Date().toISOString()
  });
}));

/**
 * POST /auth/refresh
 * Refresh access token using refresh token
 */
router.post('/refresh', 
  validateRequest(authSchemas.refresh),
  asyncHandler(async (req, res) => {
    // Get refresh token from cookie or body
    const refreshToken = req.cookies.refreshToken || req.body.refreshToken;

    if (!refreshToken) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'NO_REFRESH_TOKEN',
          message: 'Refresh token is required',
          timestamp: new Date().toISOString()
        }
      });
    }

    const result = await authService.refreshAccessToken(refreshToken);

    if (!result.success) {
      // Clear invalid refresh token cookie
      res.clearCookie('refreshToken');
      
      return res.status(401).json({
        success: false,
        error: {
          code: 'REFRESH_FAILED',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    // Set new refresh token cookie
    res.cookie('refreshToken', result.tokens.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });

    res.status(200).json({
      success: true,
      message: 'Token refreshed successfully',
      data: {
        accessToken: result.tokens.accessToken,
        expiresIn: result.tokens.expiresIn,
        tokenType: result.tokens.tokenType
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * POST /auth/register
 * Register new user account
 */
router.post('/register',
  authRateLimit,
  validateRequest(authSchemas.register),
  asyncHandler(async (req, res) => {
    const { username, email, password, role } = req.body;

    const result = await authService.registerUser({
      username,
      email,
      password,
      role
    });

    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'REGISTRATION_FAILED',
          message: result.error,
          timestamp: new Date().toISOString()
        }
      });
    }

    // Set secure HTTP-only cookie for refresh token
    res.cookie('refreshToken', result.tokens.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });

    res.status(201).json({
      success: true,
      message: 'Registration successful',
      data: {
        user: result.user,
        accessToken: result.tokens.accessToken,
        expiresIn: result.tokens.expiresIn,
        tokenType: result.tokens.tokenType
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * GET /auth/me
 * Get current user profile
 */
router.get('/me', authenticate, asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    message: 'User profile retrieved successfully',
    data: {
      user: req.user
    },
    timestamp: new Date().toISOString()
  });
}));

module.exports = router;