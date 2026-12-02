import crypto from 'crypto';

/**
 * Generates a cryptographically secure random hex string
 * @param {number} bytes Number of random bytes (default: 32)
 * @returns {string} Hex string (64 characters for 32 bytes)
 */
export const generateSecureToken = (bytes = 32) => {
  return crypto.randomBytes(bytes).toString('hex');
};

/**
 * Computes a SHA-256 hash of a token
 * Useful for storing hashed reset tokens & verification tokens in the database
 * @param {string} token Plain token
 * @returns {string} SHA-256 hex digest
 */
export const hashToken = (token) => {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
};

/**
 * Performs a constant-time comparison between two strings to prevent timing attacks
 * @param {string} a First string
 * @param {string} b Second string
 * @returns {boolean} True if strings match
 */
export const timingSafeEqual = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    // Constant-time dummy comparison to prevent length leaking
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Computes HMAC-SHA256 of data using a secret key
 * @param {string} data Input data
 * @param {string} key Secret key
 * @returns {string} Uppercase or lowercase hex digest
 */
export const computeHmacSha256 = (data, key, uppercase = false) => {
  const hash = crypto.createHmac('sha256', key).update(data, 'utf8').digest('hex');
  return uppercase ? hash.toUpperCase() : hash;
};

// ============================================================================
// Multi-Factor Authentication (RFC 6238 TOTP Implementation)
// Works with Google Authenticator, Microsoft Authenticator, Authy, etc.
// ============================================================================

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Generates a cryptographically random Base32 secret string for TOTP
 * @param {number} length Default 20 bytes (32 characters base32)
 */
export const generateTotpSecret = (length = 20) => {
  const randomBytes = crypto.randomBytes(length);
  let secret = '';
  let value = 0;
  let bits = 0;

  for (let i = 0; i < randomBytes.length; i++) {
    value = (value << 8) | randomBytes[i];
    bits += 8;
    while (bits >= 5) {
      secret += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    secret += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return secret;
};

/**
 * Decodes a Base32 string into a Buffer
 */
const base32ToBuffer = (base32) => {
  const clean = base32.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];

  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
};

/**
 * Generates a TOTP code for a given secret at a specific counter/time
 * @param {string} secret Base32 secret
 * @param {number} timeStep 30-second interval counter
 * @returns {string} 6-digit zero-padded OTP
 */
export const generateTotpCode = (secret, timeStep = Math.floor(Date.now() / 1000 / 30)) => {
  const key = base32ToBuffer(secret);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigInt64BE(BigInt(timeStep), 0);

  const hmac = crypto.createHmac('sha1', key).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 1000000;
  return otp.toString().padStart(6, '0');
};

/**
 * Verifies a 6-digit TOTP code against a secret
 * Allows a +/- 1 step window (i.e. -30s to +30s) to absorb minor clock skew
 * @param {string} token 6-digit user input
 * @param {string} secret Base32 secret
 * @param {number} window Window drift tolerance (default: 1 step)
 * @returns {boolean} True if token matches
 */
export const verifyTotpCode = (token, secret, window = 1) => {
  if (!token || !secret) return false;
  const normalizedToken = String(token).trim();
  if (!/^\d{6}$/.test(normalizedToken)) return false;

  const currentStep = Math.floor(Date.now() / 1000 / 30);

  for (let i = -window; i <= window; i++) {
    const expected = generateTotpCode(secret, currentStep + i);
    if (timingSafeEqual(normalizedToken, expected)) {
      return true;
    }
  }

  return false;
};

/**
 * Builds an otpauth URI for standard QR code generators (Google Authenticator)
 */
export const getOtpAuthUri = (secret, email, issuer = 'HomeEase AI') => {
  const encodedIssuer = encodeURIComponent(issuer);
  const encodedAccount = encodeURIComponent(email);
  return `otpauth://totp/${encodedIssuer}:${encodedAccount}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
};

/**
 * Generates 8 random single-use backup recovery codes
 */
export const generateBackupCodes = (count = 8) => {
  const codes = [];
  for (let i = 0; i < count; i++) {
    // Format: XXXX-XXXX
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
};

export default {
  generateSecureToken,
  hashToken,
  timingSafeEqual,
  computeHmacSha256,
  generateTotpSecret,
  generateTotpCode,
  verifyTotpCode,
  getOtpAuthUri,
  generateBackupCodes,
};
