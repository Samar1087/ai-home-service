import rateLimit from 'express-rate-limit';
import env from '../config/env.js';
import { logSecurityEvent } from '../utils/securityLogger.js';

const createRateLimiter = ({ windowMs, max, message, eventName = 'RATE_LIMIT_TRIGGERED' }) => {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true, // Return standard `RateLimit-*` headers
    legacyHeaders: false, // Disable the `X-RateLimit-*` headers
    handler: (req, res, next, options) => {
      const clientIp = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
      logSecurityEvent(eventName, {
        severity: 'WARN',
        ip: clientIp,
        action: req.originalUrl,
        meta: { path: req.path, method: req.method },
      });

      res.status(options.statusCode).json({
        success: false,
        message: message || 'Too many requests from this IP, please try again later.',
        retryAfter: Math.ceil(options.windowMs / 1000 / 60) + ' minutes',
      });
    },
  });
};

/**
 * Global rate limiter across all /api routes
 */
export const globalLimiter = createRateLimiter({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX_REQUESTS,
  message: 'API rate limit exceeded. Please wait before submitting more requests.',
});

/**
 * Strict rate limiter for Authentication endpoints (login, register)
 * Mitigates credential stuffing, dictionary attacks, and user enumeration
 */
export const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: env.AUTH_RATE_LIMIT_MAX, // 10 attempts
  message: 'Too many authentication attempts from this IP. Please wait 15 minutes before trying again.',
  eventName: 'BRUTE_FORCE_AUTH_THROTTLED',
});

/**
 * Strict limiter for payment initiation and callbacks
 */
export const paymentLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many payment requests. Please wait a moment before trying again.',
  eventName: 'PAYMENT_RATE_LIMITED',
});

/**
 * Sensitive operations rate limiter (2FA validation, password reset requests)
 */
export const sensitiveOpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'Too many sensitive requests. Please wait 15 minutes before retrying.',
  eventName: 'SENSITIVE_OP_THROTTLED',
});

export default {
  globalLimiter,
  authLimiter,
  paymentLimiter,
  sensitiveOpLimiter,
};
