/**
 * Input sanitization and XSS prevention utilities
 */

const DANGEROUS_PATTERNS = [
  /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
  /javascript:/gi,
  /vbscript:/gi,
  /onload\s*=/gi,
  /onerror\s*=/gi,
  /onclick\s*=/gi,
  /onmouseover\s*=/gi,
  /<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi,
  /<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi,
];

/**
 * Strips script tags, evil inline event handlers, and null bytes from a string
 */
export const sanitizeString = (value) => {
  if (typeof value !== 'string') return value;

  // Remove null bytes which can bypass file extension and path checks
  let cleaned = value.replace(/\0/g, '');

  // Strip known dangerous executable HTML/JS patterns
  for (const pattern of DANGEROUS_PATTERNS) {
    cleaned = cleaned.replace(pattern, '');
  }

  // Normalize Unicode characters to NFKC form
  try {
    cleaned = cleaned.normalize('NFKC');
  } catch (err) {
    // ignore normalization error if environment does not support it
  }

  return cleaned.trim();
};

/**
 * Recursively sanitizes any plain object or array, mutating strings in-place or returning a cleaned copy
 */
export const sanitizeInput = (target) => {
  if (target === null || target === undefined) return target;

  if (typeof target === 'string') {
    return sanitizeString(target);
  }

  if (Array.isArray(target)) {
    return target.map((item) => sanitizeInput(item));
  }

  if (typeof target === 'object' && target.constructor === Object) {
    const result = {};
    for (const [key, value] of Object.entries(target)) {
      // Do not allow prototype pollution via __proto__, constructor, prototype
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      result[key] = sanitizeInput(value);
    }
    return result;
  }

  return target;
};

/**
 * Express middleware to automatically sanitize req.body, req.query, and req.params
 */
export const sanitizeMiddleware = (req, res, next) => {
  if (req.originalUrl.split('?')[0] === '/api/payments/jazzcash/callback') {
    return next();
  }

  if (req.body) {
    req.body = sanitizeInput(req.body);
  }
  if (req.query) {
    req.query = sanitizeInput(req.query);
  }
  if (req.params) {
    req.params = sanitizeInput(req.params);
  }
  next();
};

export default {
  sanitizeString,
  sanitizeInput,
  sanitizeMiddleware,
};
