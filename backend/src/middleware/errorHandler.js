import env from '../config/env.js';
import { logSecurityEvent } from '../utils/securityLogger.js';

/**
 * 404 Route Not Found Handler
 */
export const notFoundHandler = (req, res, next) => {
  res.status(404).json({
    success: false,
    message: `Resource not found: ${req.method} ${req.originalUrl}`,
  });
};

/**
 * Global Error Handling Middleware
 * Protects internal implementation details, stack traces, and database schemas from being leaked
 */
export const globalErrorHandler = (err, req, res, next) => {
  const statusCode = err.status || err.statusCode || 500;
  const isProd = env.NODE_ENV === 'production';

  // Log error for auditing
  logSecurityEvent('SERVER_ERROR_CAUGHT', {
    severity: statusCode >= 500 ? 'CRITICAL' : 'WARN',
    ip: req.ip,
    action: req.originalUrl,
    meta: {
      status: statusCode,
      message: err.message,
      name: err.name,
      stack: isProd ? undefined : err.stack,
    },
  });

  if (err.name === 'ValidationError' || err.name === 'CastError' || err.code === 11000) {
    const messages = err.name === 'ValidationError'
      ? Object.values(err.errors).map((validationError) => validationError.message)
      : [err.message];
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: messages,
    });
  }

  // Handle JWT errors cleanly
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({ success: false, message: 'Invalid authentication credentials.' });
  }

  // Handle JSON syntax / payload parsing errors
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ success: false, message: 'Malformed JSON payload.' });
  }

  // Standardized error response
  res.status(statusCode).json({
    success: false,
    message: isProd && statusCode === 500 ? 'An unexpected server error occurred. Please try again later.' : err.message || 'Internal Server Error',
    ...(isProd ? {} : { stack: err.stack }),
  });
};

export default {
  notFoundHandler,
  globalErrorHandler,
};
