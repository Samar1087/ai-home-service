import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOGS_DIR = path.resolve(__dirname, '../../logs');
const SECURITY_LOG_FILE = path.join(LOGS_DIR, 'security.log');

// Ensure log directory exists
try {
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }
} catch (err) {
  console.warn('Could not initialize logs directory:', err.message);
}

const SENSITIVE_KEYS = [
  'password',
  'token',
  'secret',
  'twoFactorSecret',
  'salt',
  'pp_SecureHash',
  'jwt',
  'creditCard',
  'cvv',
  'pin',
  'authorization',
];

/**
 * Strips sensitive keys from metadata before logging
 */
const sanitizeLogMetadata = (meta) => {
  if (!meta || typeof meta !== 'object') return meta;
  const cleaned = {};
  for (const [key, value] of Object.entries(meta)) {
    const lowerKey = key.toLowerCase();
    if (SENSITIVE_KEYS.some((s) => lowerKey.includes(s))) {
      cleaned[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null) {
      cleaned[key] = sanitizeLogMetadata(value);
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
};

/**
 * Logs a structured security audit event
 * @param {string} eventType Security Event identifier
 * @param {object} details Event metadata (ip, userId, role, status, message)
 */
export const logSecurityEvent = (eventType, details = {}) => {
  const timestamp = new Date().toISOString();
  const logEntry = {
    timestamp,
    event: eventType,
    severity: details.severity || 'INFO',
    ip: details.ip || 'unknown',
    userId: details.userId || null,
    userEmail: details.userEmail || null,
    role: details.role || null,
    action: details.action || eventType,
    status: details.status || 'SUCCESS',
    details: sanitizeLogMetadata(details.meta || {}),
  };

  const line = JSON.stringify(logEntry) + '\n';

  // Asynchronous append to file
  fs.appendFile(SECURITY_LOG_FILE, line, (err) => {
    if (err) {
      console.error('Failed to write to security log file:', err.message);
    }
  });

  // Output to console in development or if warning/critical
  if (logEntry.severity === 'CRITICAL' || logEntry.severity === 'WARN') {
    console.warn(`[SECURITY ${logEntry.severity}] ${timestamp} - ${eventType}:`, details.meta || '');
  } else if (process.env.NODE_ENV !== 'production') {
    console.log(`[SECURITY] ${eventType} from ${logEntry.ip}`);
  }
};

/**
 * Retrieves the most recent N lines of security logs for admin review
 */
export const getRecentSecurityLogs = async (limit = 100) => {
  try {
    if (!fs.existsSync(SECURITY_LOG_FILE)) {
      return [];
    }
    const content = await fs.promises.readFile(SECURITY_LOG_FILE, 'utf8');
    const lines = content.trim().split('\n').filter(Boolean);
    const recent = lines.slice(-limit).reverse();
    return recent.map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return { raw: line };
      }
    });
  } catch (err) {
    console.error('Error reading security log file:', err);
    return [];
  }
};

export default {
  logSecurityEvent,
  getRecentSecurityLogs,
};
