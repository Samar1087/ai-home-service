import validator from 'validator';

/**
 * Validates password:
 * - At least 8 digits or characters
 */
export const isValidPassword = (password) => {
  if (typeof password !== 'string') return false;
  return password.length >= 8;
};

/**
 * Validates password complexity for new and reset passwords
 */
export const isStrongPassword = (password) => {
  if (typeof password !== 'string') return false;
  return validator.isStrongPassword(password, {
    minLength: 8,
    minLowercase: 1,
    minUppercase: 1,
    minNumbers: 1,
    minSymbols: 1,
  });
};

/**
 * Middleware: Validates User Registration
 */
export const validateRegister = (req, res, next) => {
  const { email, password, name, gender, role, phone } = req.body;

  if (typeof email !== 'string' || email.length > 254 || !validator.isEmail(email)) {
    return res.status(400).json({ success: false, message: 'A valid email address is required.' });
  }

  if (!isStrongPassword(password)) {
    return res.status(400).json({
      success: false,
      message: 'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a symbol.',
    });
  }

  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
    return res.status(400).json({ success: false, message: 'Name must be between 2 and 100 characters.' });
  }

  if (!['male', 'female', 'other', 'prefer_not_to_say'].includes(gender)) {
    return res.status(400).json({ success: false, message: 'Please select a valid gender.' });
  }

  if (role && !['customer', 'provider'].includes(role)) {
    return res.status(400).json({ success: false, message: 'Role must be either customer or provider.' });
  }

  if (typeof phone !== 'string' || !/^\d{11}$/.test(phone)) {
    return res.status(400).json({ success: false, message: 'Phone number must contain exactly 11 digits.' });
  }

  if (req.body.address !== undefined
    && (typeof req.body.address !== 'string' || req.body.address.length > 255)) {
    return res.status(400).json({ success: false, message: 'Address must be 255 characters or fewer.' });
  }

  if (req.body.cnicNumber !== undefined && req.body.cnicNumber !== null && req.body.cnicNumber !== '') {
    const normalizedCnic = String(req.body.cnicNumber).replace(/-/g, '').trim();
    if (!/^\d{13}$/.test(normalizedCnic)) {
      return res.status(400).json({ success: false, message: 'CNIC must be a valid 13-digit national ID number.' });
    }
  }

  next();
};

/**
 * Middleware: Validates Login
 */
export const validateLogin = (req, res, next) => {
  const { email, password } = req.body;

  if (typeof email !== 'string' || email.length > 254 || !validator.isEmail(email)) {
    return res.status(400).json({ success: false, message: 'A valid email address is required.' });
  }

  if (!password || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ success: false, message: 'Password must be at least 8 digits or characters long.' });
  }

  next();
};

export const validateGoogleLogin = (req, res, next) => {
  const { credential, nonce } = req.body;

  if (typeof credential !== 'string' || credential.length > 8192) {
    return res.status(400).json({ success: false, message: 'A valid Google credential is required.' });
  }

  if (typeof nonce !== 'string' || !/^[0-9a-f]{64}$/.test(nonce)) {
    return res.status(400).json({ success: false, message: 'A valid sign-in challenge is required.' });
  }

  next();
};

/**
 * Middleware: Validates Password Reset Request
 */
export const validateForgotPassword = (req, res, next) => {
  const { email } = req.body;
  if (typeof email !== 'string' || email.length > 254 || !validator.isEmail(email)) {
    return res.status(400).json({ success: false, message: 'A valid email address is required.' });
  }
  next();
};

export const validateEmailOtpRequest = (req, res, next) => {
  const { email } = req.body;
  if (typeof email !== 'string' || email.length > 254 || !validator.isEmail(email)) {
    return res.status(400).json({ success: false, message: 'A valid email address is required.' });
  }
  next();
};

export const validateEmailOtp = (req, res, next) => {
  const { email, code } = req.body;
  if (typeof email !== 'string' || email.length > 254 || !validator.isEmail(email)) {
    return res.status(400).json({ success: false, message: 'A valid email address is required.' });
  }
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ success: false, message: 'Verification code must be exactly 6 digits.' });
  }
  next();
};

/**
 * Middleware: Validates Password Reset Execution
 */
export const validateResetPassword = (req, res, next) => {
  const { token, newPassword } = req.body;

  if (!token || typeof token !== 'string' || !/^[0-9a-fA-F]{64}$/.test(token.trim())) {
    return res.status(400).json({ success: false, message: 'Invalid or malformed password reset token.' });
  }

  if (!isStrongPassword(newPassword)) {
    return res.status(400).json({
      success: false,
      message: 'New password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a symbol.',
    });
  }

  next();
};

/**
 * Middleware: Validates 2FA Code
 */
export const validate2FACode = (req, res, next) => {
  const { code } = req.body;
  if (!code || !/^\d{6}$/.test(String(code).trim())) {
    return res.status(400).json({ success: false, message: 'Verification code must be exactly 6 digits.' });
  }
  next();
};

/**
 * Middleware: Validates Booking Creation
 */
export const validateBookingCreate = (req, res, next) => {
  const { serviceId, scheduledDate, scheduledTime, address, lat, lng } = req.body;

  if (!serviceId || !validator.isUUID(String(serviceId))) {
    return res.status(400).json({ success: false, message: 'A valid Service ID (UUID) is required.' });
  }

  if (!scheduledDate || typeof scheduledDate !== 'string') {
    return res.status(400).json({ success: false, message: 'Scheduled date is required.' });
  }

  if (!scheduledTime || typeof scheduledTime !== 'string') {
    return res.status(400).json({ success: false, message: 'Scheduled time is required.' });
  }

  if (!address || typeof address !== 'string' || address.trim().length < 5) {
    return res.status(400).json({ success: false, message: 'A valid service address is required.' });
  }

  const parsedLat = parseFloat(lat);
  const parsedLng = parseFloat(lng);
  if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
    return res.status(400).json({ success: false, message: 'Valid latitude (-90 to 90) is required.' });
  }
  if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
    return res.status(400).json({ success: false, message: 'Valid longitude (-180 to 180) is required.' });
  }

  next();
};

/**
 * Middleware: Validates Payment Request
 */
export const validatePayment = (req, res, next) => {
  const { bookingId, paymentMethod } = req.body;

  if (!bookingId || !validator.isUUID(String(bookingId))) {
    return res.status(400).json({ success: false, message: 'Valid booking ID is required.' });
  }

  if (!paymentMethod || !['jazzcash', 'cod'].includes(paymentMethod)) {
    return res.status(400).json({ success: false, message: 'Payment method must be jazzcash or cod.' });
  }

  next();
};

export default {
  isStrongPassword,
  validateRegister,
  validateLogin,
  validateForgotPassword,
  validateEmailOtpRequest,
  validateEmailOtp,
  validateResetPassword,
  validate2FACode,
  validateBookingCreate,
  validatePayment,
};
