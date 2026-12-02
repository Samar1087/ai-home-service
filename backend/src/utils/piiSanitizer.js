/**
 * Utilities for Data Privacy and PII (Personally Identifiable Information) Protection
 */

/**
 * Masks an email address: 'john.doe@example.com' -> 'j***e@example.com'
 */
export const maskEmail = (email) => {
  if (!email || typeof email !== 'string') return '';
  const parts = email.split('@');
  if (parts.length !== 2) return '***';

  const [username, domain] = parts;
  if (username.length <= 2) {
    return `${username[0]}*@${domain}`;
  }
  const first = username[0];
  const last = username[username.length - 1];
  return `${first}${'*'.repeat(Math.max(username.length - 2, 3))}${last}@${domain}`;
};

/**
 * Masks a phone number: '03001234567' -> '0300****567'
 */
export const maskPhone = (phone) => {
  if (!phone || typeof phone !== 'string') return '';
  const clean = phone.replace(/\s+/g, '');
  if (clean.length < 7) return '****';
  const prefix = clean.slice(0, 4);
  const suffix = clean.slice(-3);
  return `${prefix}${'*'.repeat(clean.length - 7)}${suffix}`;
};

/**
 * Sanitizes user profile data for external or public consumption
 * Removes confidential internal credentials, tokens, and PII
 */
export const sanitizeUserObject = (user, viewerRole = 'customer') => {
  if (!user) return null;
  const raw = typeof user.toJSON === 'function' ? user.toJSON() : { ...user };

  // Always strip sensitive authentication secrets
  delete raw.password;
  delete raw.twoFactorSecret;
  delete raw.twoFactorBackupCodes;
  delete raw.passwordResetToken;
  delete raw.passwordResetExpires;
  delete raw.emailVerificationToken;
  delete raw.emailVerificationExpires;
  delete raw.failedLoginAttempts;
  delete raw.lockUntil;

  // If viewer is not admin, mask sensitive details of third parties
  if (viewerRole !== 'admin') {
    delete raw.lastLoginIp;
  }

  return raw;
};

export default {
  maskEmail,
  maskPhone,
  sanitizeUserObject,
};
