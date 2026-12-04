import helmet from 'helmet';
import cors from 'cors';
import env from '../config/env.js';
import { logSecurityEvent } from '../utils/securityLogger.js';

/**
 * Helmet Security Headers Configuration
 */
export const helmetMiddleware = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: [
        "'self'",
        'ws:',
        'wss:',
        'http://localhost:*',
        'http://127.0.0.1:*',
        'https:',
      ],
      frameAncestors: ["'self'"], // Clickjacking defense
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'", 'https://sandbox.api.getsafepay.com', 'https://getsafepay.com'],
    },
  },
  crossOriginEmbedderPolicy: false, // Allows cross-origin asset loading where necessary
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  dnsPrefetchControl: { allow: false },
  frameguard: { action: 'sameorigin' },
  hidePoweredBy: true,
  hsts: {
    maxAge: 31536000, // 1 year
    includeSubDomains: true,
    preload: true,
  },
  ieNoOpen: true,
  noSniff: true,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  xssFilter: true,
});

/**
 * Configurable CORS Middleware
 */
const corsHandler = cors({
  origin: (origin, callback) => {
    // Allow non-browser requests (e.g. mobile apps, curl, server-to-server) with no origin
    if (!origin) return callback(null, true);

    if (env.CORS_ORIGIN.includes('*') || env.CORS_ORIGIN.includes(origin)) {
      return callback(null, true);
    }

    // In local development, also allow localhost with any port
    if (env.NODE_ENV === 'development' && /^http:\/\/localhost:\d+$/.test(origin)) {
      return callback(null, true);
    }

    logSecurityEvent('CORS_ORIGIN_BLOCKED', {
      severity: 'WARN',
      action: 'CORS_CHECK',
      meta: { blockedOrigin: origin },
    });

    return callback(new Error(`CORS policy: Access denied for origin ${origin}`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
    'X-CSRF-Token',
    'Accept',
  ],
  exposedHeaders: ['RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
  maxAge: 86400, // Cache preflight response for 24 hours
});

export const corsMiddleware = (req, res, next) => {
  if (req.originalUrl.split('?')[0] === '/api/payments/safepay/callback') {
    return next();
  }
  return corsHandler(req, res, next);
};

/**
 * Enforce HTTPS in production environments
 */
export const enforceHttpsMiddleware = (req, res, next) => {
  if (env.NODE_ENV === 'production') {
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (!isHttps) {
      logSecurityEvent('HTTP_INSECURE_REDIRECT', {
        severity: 'INFO',
        ip: req.ip,
        meta: { url: req.originalUrl },
      });
      return res.redirect(301, `https://${req.headers.host}${req.url}`);
    }
  }
  next();
};

/**
 * CSRF Protection for state-altering requests (POST, PUT, DELETE, PATCH)
 * When using Bearer tokens in Authorization header, standard CSRF is mitigated.
 * This middleware adds defense-in-depth by checking Origin / Referer against whitelist.
 */
export const csrfProtection = (req, res, next) => {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) {
    return next();
  }

  // 1. If request has Bearer authorization header, browser does not attach it cross-origin
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return next();
  }

  // 2. Otherwise verify Origin / Referer matches trusted CORS origins
  const origin = req.headers['origin'] || req.headers['referer'];
  if (origin) {
    const isAllowed = env.CORS_ORIGIN.some((allowed) => allowed === '*' || origin.startsWith(allowed));
    if (isAllowed || (env.NODE_ENV === 'development' && origin.includes('localhost'))) {
      return next();
    }
  }

  // 3. For public webhook callbacks (e.g. Safepay webhook / return URL)
  if (req.originalUrl.includes('/payments/safepay/callback')) {
    return next();
  }

  // 4. Require X-Requested-With header as fallback
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return next();
  }

  logSecurityEvent('CSRF_VERIFICATION_FAILED', {
    severity: 'WARN',
    ip: req.ip,
    action: req.originalUrl,
    meta: { method: req.method, origin },
  });

  return res.status(403).json({
    success: false,
    message: 'CSRF verification failed: Untrusted request origin',
  });
};

export default {
  helmetMiddleware,
  corsMiddleware,
  enforceHttpsMiddleware,
  csrfProtection,
};
