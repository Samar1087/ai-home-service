import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { User, RevokedToken, Booking } from '../models/index.js';
import { hashToken } from '../utils/cryptoUtils.js';
import { logSecurityEvent } from '../utils/securityLogger.js';

/**
 * Validates JWT access token, checks session revocation, and loads active account
 */
export const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, message: 'Authentication required. No token provided.' });
  }

  // 1. Check if token has been revoked in database (e.g. logged out or password changed)
  try {
    const hashed = hashToken(token);
    const isRevoked = await RevokedToken.findOne({ where: { tokenHash: hashed } });
    if (isRevoked) {
      logSecurityEvent('REVOKED_TOKEN_USED', {
        severity: 'WARN',
        ip: req.ip,
        action: 'TOKEN_VALIDATION',
        meta: { path: req.path },
      });
      return res.status(401).json({
        success: false,
        message: 'This session has been revoked. Please log in again.',
      });
    }
  } catch (err) {
    console.warn('Revoked token check warning:', err.message);
  }

  // 2. Verify JWT signature & expiration
  jwt.verify(token, env.JWT_SECRET, async (err, decoded) => {
    if (err) {
      logSecurityEvent('INVALID_TOKEN_SUPPLIED', {
        severity: 'WARN',
        ip: req.ip,
        action: 'JWT_VERIFY',
        meta: { error: err.message, path: req.path },
      });
      return res.status(403).json({
        success: false,
        message: err.name === 'TokenExpiredError' ? 'Your session has expired. Please log in again.' : 'Invalid authentication token.',
      });
    }

    try {
      const account = await User.findByPk(decoded.id);

      if (!account) {
        return res.status(401).json({ success: false, message: 'Account no longer exists.' });
      }

      if (account.isRemoved) {
        return res.status(403).json({ success: false, message: 'This account has been deleted.' });
      }

      if (account.status === 'suspended') {
        return res.status(403).json({ success: false, message: 'This account has been suspended. Please contact support.' });
      }

      const emailVerificationOnly = decoded.emailVerificationOnly === true && !account.isEmailVerified;
      if (!account.isEmailVerified
        && account.role !== 'customer'
        && account.role !== 'admin'
        && !emailVerificationOnly) {
        return res.status(403).json({
          success: false,
          message: 'Please verify your email address before accessing your account.',
        });
      }

      if (emailVerificationOnly
        && !((req.method === 'GET' && req.route?.path === '/profile')
          || (req.method === 'POST' && req.route?.path === '/logout'))) {
        return res.status(403).json({
          success: false,
          emailVerificationRequired: true,
          message: 'Verify your email address before accessing your account.',
        });
      }

      // Check account lockout
      if (account.lockUntil && new Date(account.lockUntil) > new Date()) {
        const remainingMinutes = Math.ceil((new Date(account.lockUntil) - new Date()) / 60000);
        return res.status(423).json({
          success: false,
          message: `Account is temporarily locked. Try again in ${remainingMinutes} minute(s).`,
        });
      }

      req.user = {
        id: account.id,
        name: account.name,
        email: account.email,
        role: account.role,
        status: account.status,
        isEmailVerified: account.isEmailVerified,
        twoFactorEnabled: account.twoFactorEnabled,
        mfaVerified: decoded.mfaVerified || false,
      };

      req.rawToken = token;
      next();
    } catch (error) {
      console.error('Token account validation error:', error);
      return res.status(500).json({ success: false, message: 'Failed to validate user credentials.' });
    }
  });
};

/**
 * Enforces Role-Based Access Control (RBAC)
 */
export const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    if (!roles.includes(req.user.role)) {
      logSecurityEvent('UNAUTHORIZED_ACCESS_BLOCKED', {
        severity: 'WARN',
        userId: req.user.id,
        role: req.user.role,
        ip: req.ip,
        action: req.originalUrl,
        meta: { requiredRoles: roles },
      });
      return res.status(403).json({
        success: false,
        message: 'Access denied: Insufficient permissions for this action.',
      });
    }

    next();
  };
};

/**
 * Ensures user is active and approved (e.g. providers must be verified by admin)
 */
export const requireActiveVerified = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  if (req.user.role === 'provider' && req.user.status === 'pending_verification') {
    return res.status(403).json({
      success: false,
      message: 'Your service provider account is pending admin approval. You cannot perform this action yet.',
    });
  }

  next();
};

export const requireEmailVerified = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  if (req.user.role !== 'admin' && !req.user.isEmailVerified) {
    return res.status(403).json({
      success: false,
      emailVerificationRequired: true,
      message: 'Verify your email address before applying for a service.',
    });
  }

  next();
};

/**
 * Resource-level authorization: Ensures user owns the booking or is the assigned provider or admin
 */
export const requireBookingAccess = async (req, res, next) => {
  const bookingId = req.params.bookingId || req.body.bookingId;
  if (!bookingId) {
    return res.status(400).json({ success: false, message: 'Booking ID is required.' });
  }

  try {
    const booking = await Booking.findByPk(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const { id: userId, role } = req.user;

    if (role === 'admin') {
      req.booking = booking;
      return next();
    }

    if (role === 'customer' && booking.customerId === userId) {
      req.booking = booking;
      return next();
    }

    if (role === 'provider' && booking.providerId === userId) {
      req.booking = booking;
      return next();
    }

    logSecurityEvent('BOOKING_ACCESS_VIOLATION', {
      severity: 'WARN',
      userId,
      role,
      ip: req.ip,
      action: req.originalUrl,
      meta: { bookingId },
    });

    return res.status(403).json({
      success: false,
      message: 'Access denied: You do not have permission to view or manage this booking.',
    });
  } catch (error) {
    console.error('Booking access check error:', error);
    return res.status(500).json({ success: false, message: 'Failed to verify booking authorization.' });
  }
};

export default {
  authenticateToken,
  requireRole,
  requireActiveVerified,
  requireEmailVerified,
  requireBookingAccess,
};
