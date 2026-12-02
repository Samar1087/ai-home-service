import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { logSecurityEvent } from '../utils/securityLogger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

// Ensure upload directory exists
try {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
} catch (err) {
  console.warn('Could not initialize uploads directory:', err.message);
}

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Validates magic bytes / buffer signature of common image formats
 */
export const verifyImageBufferMagicBytes = (buffer) => {
  if (!buffer || buffer.length < 12) return false;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  return false;
};

/**
 * Validates and safely extracts a base64-encoded profile image
 * @param {string} base64String Data URL string e.g. "data:image/jpeg;base64,..."
 * @returns {{ valid: boolean, buffer?: Buffer, mimeType?: string, error?: string }}
 */
export const validateBase64Image = (base64String) => {
  if (!base64String || typeof base64String !== 'string') {
    return { valid: false, error: 'No image data provided' };
  }

  const matches = base64String.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!matches) {
    return { valid: false, error: 'Invalid image format. Only JPEG, PNG, and WebP data URLs are accepted.' };
  }

  const declaredMime = matches[1];
  const base64Data = matches[2];

  let buffer;
  try {
    buffer = Buffer.from(base64Data, 'base64');
  } catch (err) {
    return { valid: false, error: 'Malformed base64 data' };
  }

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    return { valid: false, error: 'Image file exceeds maximum allowed size of 2MB' };
  }

  const detectedMime = verifyImageBufferMagicBytes(buffer);
  if (!detectedMime) {
    logSecurityEvent('SUSPICIOUS_FILE_UPLOAD', {
      severity: 'WARN',
      action: 'MAGIC_BYTE_MISMATCH',
      meta: { declaredMime },
    });
    return { valid: false, error: 'File content signature does not match a valid image format.' };
  }

  return { valid: true, buffer, mimeType: detectedMime };
};

export default {
  verifyImageBufferMagicBytes,
  validateBase64Image,
};
