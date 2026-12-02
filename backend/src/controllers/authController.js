import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { Op } from '../models/mongoModel.js';
import env from '../config/env.js';
import { User, RevokedToken, EmailVerification, GoogleAuthNonce } from '../models/index.js';
import { createAndSendNotification } from '../services/notificationService.js';
import {
  generateSecureToken,
  hashToken,
  timingSafeEqual,
  verifyTotpCode,
} from '../utils/cryptoUtils.js';
import {
  sendPasswordResetEmail,
  sendEmailVerificationOtp,
  sendAccountLockoutAlert,
} from '../services/mailerService.js';
import {
  EMAIL_OTP_MAX_ATTEMPTS,
  EMAIL_OTP_MAX_RESENDS,
  EMAIL_OTP_RESEND_COOLDOWN_MS,
  EMAIL_OTP_RESEND_WINDOW_MS,
  EMAIL_OTP_TTL_MS,
  generateEmailOtp,
  hashEmailOtp,
  isEmailOtpExpired,
} from '../services/emailVerificationService.js';
import { logSecurityEvent } from '../utils/securityLogger.js';
import { validateBase64Image } from '../middleware/fileUpload.js';
import { sendAdminRealTimeUpdate } from '../config/socket.js';
import { rematchPendingBookings } from './bookingController.js';

const BCRYPT_ROUNDS = 12;
const googleOAuthClient = new OAuth2Client();

/**
 * 1. User Registration with Password Complexity & Email Verification OTP
 */
export const register = async (req, res) => {
  try {
    const {
      email, password, name, gender, phone, role, address, lat, lng, skills, experience,
      cnicNumber, idDocumentImage, certificateImage, serviceRadiusKm,
    } = req.body;

    const existingUser = await User.findOne({ where: { email: email.toLowerCase().trim() } });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'An account with this email address already exists.' });
    }

    if (role === 'provider') {
      if (idDocumentImage) {
        const idCheck = validateBase64Image(idDocumentImage);
        if (!idCheck.valid) {
          return res.status(400).json({ success: false, message: `ID Document: ${idCheck.error}` });
        }
      }
      if (certificateImage) {
        const certCheck = validateBase64Image(certificateImage);
        if (!certCheck.valid) {
          return res.status(400).json({ success: false, message: `Certificate: ${certCheck.error}` });
        }
      }
    }

    // Hash password with bcrypt work factor 12
    const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const status = role === 'provider' ? 'pending_verification' : 'active';
    const parsedLat = lat ? parseFloat(lat) : null;
    const parsedLng = lng ? parseFloat(lng) : null;
    const parsedRadius = serviceRadiusKm ? Math.max(1, Math.min(100, Number(serviceRadiusKm))) : 20;

    const user = await User.create({
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      name: name.trim(),
      gender,
      phone: phone ? phone.trim() : null,
      role: role || 'customer',
      status,
      isEmailVerified: false,
      emailVerificationToken: null,
      emailVerificationExpires: null,
      address: address ? address.trim() : null,
      lat: parsedLat,
      lng: parsedLng,
      skills: role === 'provider' ? skills : [],
      experience: role === 'provider' ? parseInt(experience || 0, 10) : 0,
      serviceRadiusKm: Number.isFinite(parsedRadius) ? parsedRadius : 20,
      cnicNumber: role === 'provider' && cnicNumber ? String(cnicNumber).trim() : null,
      idDocumentImage: role === 'provider' && idDocumentImage ? idDocumentImage : null,
      certificateImage: role === 'provider' && certificateImage ? certificateImage : null,
      rating: 5.0,
      availability: true,
      lastLoginIp: req.ip,
    });

    const now = new Date();
    const otp = generateEmailOtp();
    await EmailVerification.create({
      userId: user.id,
      otpHash: hashEmailOtp(user.id, otp),
      expiresAt: new Date(now.getTime() + EMAIL_OTP_TTL_MS),
      attempts: 0,
      lastSentAt: now,
      resendWindowStartedAt: now,
      resendCount: 0,
    });
    await sendEmailVerificationOtp(user.email, otp);

    // Log security audit
    logSecurityEvent('AUTH_REGISTER', {
      severity: 'INFO',
      userId: user.id,
      userEmail: user.email,
      role: user.role,
      ip: req.ip,
      action: 'USER_REGISTER',
    });

    // Notifications
    await createAndSendNotification(
      user.id,
      'Welcome to HomeEase!',
      `Hi ${name}, your account has been registered successfully as a ${user.role}.`,
      'info'
    );

    if (role === 'provider') {
      await createAndSendNotification(
        user.id,
        'Profile Under Review',
        'Your profile has been submitted for admin verification. You will be notified once approved.',
        'info'
      );
    }

    res.status(201).json({
      success: true,
      user: user.toJSON(),
      message: 'Account created. Enter the verification code sent to your email.',
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ success: false, message: 'Registration failed due to a server error.' });
  }
};

/**
 * 2. Secure User Login with Account Lockout, Brute-Force Defense & MFA Challenge
 */
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const clientIp = req.ip || req.socket.remoteAddress;

    const user = await User.scope('withSecrets').findOne({
      where: { email: email.toLowerCase().trim() },
    });

    // Generic error message to prevent account enumeration
    if (!user) {
      logSecurityEvent('AUTH_LOGIN_FAILED', {
        severity: 'WARN',
        ip: clientIp,
        action: 'USER_LOGIN',
        meta: { emailAttempted: email, reason: 'User not found' },
      });
      return res.status(400).json({ success: false, message: 'Invalid email or password.' });
    }

    // Check account status
    if (user.isRemoved) {
      return res.status(403).json({ success: false, message: 'This account has been deleted.' });
    }

    if (user.status === 'suspended') {
      return res.status(403).json({ success: false, message: 'Your account has been suspended. Please contact support.' });
    }

    // Check Account Lockout
    if (user.lockUntil && new Date(user.lockUntil) > new Date()) {
      const remainingMinutes = Math.ceil((new Date(user.lockUntil) - new Date()) / 60000);
      logSecurityEvent('AUTH_LOCKED_ATTEMPT', {
        severity: 'WARN',
        userId: user.id,
        userEmail: user.email,
        ip: clientIp,
        action: 'LOCKED_LOGIN_ATTEMPT',
        meta: { remainingMinutes },
      });
      return res.status(423).json({
        success: false,
        message: `Account is temporarily locked due to multiple failed login attempts. Please try again in ${remainingMinutes} minute(s).`,
      });
    }

    // Verify Password using bcrypt
    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      const attempts = (user.failedLoginAttempts || 0) + 1;
      let lockUntil = null;

      if (attempts >= env.ACCOUNT_LOCKOUT_ATTEMPTS) {
        lockUntil = new Date(Date.now() + env.ACCOUNT_LOCKOUT_MINUTES * 60 * 1000);
        await sendAccountLockoutAlert(user.email, clientIp);
        logSecurityEvent('AUTH_ACCOUNT_LOCKED', {
          severity: 'CRITICAL',
          userId: user.id,
          userEmail: user.email,
          ip: clientIp,
          action: 'ACCOUNT_LOCKOUT',
          meta: { attempts, lockoutMinutes: env.ACCOUNT_LOCKOUT_MINUTES },
        });
      } else {
        logSecurityEvent('AUTH_LOGIN_FAILED', {
          severity: 'WARN',
          userId: user.id,
          userEmail: user.email,
          ip: clientIp,
          action: 'INVALID_PASSWORD',
          meta: { attempts },
        });
      }

      await user.update({
        failedLoginAttempts: attempts,
        lockUntil,
      });

      if (lockUntil) {
        return res.status(423).json({
          success: false,
          message: `Account locked for ${env.ACCOUNT_LOCKOUT_MINUTES} minutes due to multiple failed attempts.`,
        });
      }

      return res.status(400).json({ success: false, message: 'Invalid email or password.' });
    }

    // Password is valid - reset lockout counters
    await user.update({
      failedLoginAttempts: 0,
      lockUntil: null,
      lastLoginAt: new Date(),
      lastLoginIp: clientIp,
    });

    if (!user.isEmailVerified && user.role === 'provider') {
      const token = jwt.sign(
        {
          id: user.id,
          email: user.email,
          role: user.role,
          status: user.status,
          emailVerificationOnly: true,
        },
        env.JWT_SECRET,
        { expiresIn: '15m' },
      );

      return res.json({
        success: true,
        emailVerificationRequired: true,
        token,
        user: user.toJSON(),
        email: user.email,
        message: 'Verify your email address from your profile to access provider features.',
      });
    }

    // Check Multi-Factor Authentication (MFA) for Administrators
    if (user.role === 'admin' && user.twoFactorEnabled) {
      // Issue short-lived temporary token (valid for 5 minutes) strictly for MFA verification
      const tempToken = jwt.sign(
        { id: user.id, email: user.email, role: user.role, mfaPending: true },
        env.JWT_SECRET,
        { expiresIn: '5m' }
      );

      logSecurityEvent('MFA_CHALLENGE_ISSUED', {
        severity: 'INFO',
        userId: user.id,
        userEmail: user.email,
        ip: clientIp,
      });

      return res.json({
        success: true,
        mfaRequired: true,
        tempToken,
        message: 'Two-factor authentication code required.',
      });
    }

    // Issue Full Access JWT
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, status: user.status },
      env.JWT_SECRET,
      { expiresIn: env.JWT_EXPIRES_IN }
    );

    logSecurityEvent('AUTH_LOGIN_SUCCESS', {
      severity: 'INFO',
      userId: user.id,
      userEmail: user.email,
      role: user.role,
      ip: clientIp,
    });

    res.json({
      success: true,
      token,
      user: user.toJSON(),
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: 'Login failed due to a server error.' });
  }
};

export const getGoogleNonce = async (req, res) => {
  if (!env.GOOGLE_CLIENT_ID) {
    return res.status(503).json({ success: false, message: 'Google sign-in is not configured.' });
  }

  try {
    const nonce = generateSecureToken(32);
    const now = new Date();
    await GoogleAuthNonce.destroy({ where: { expiresAt: { [Op.lte]: now } } });
    await GoogleAuthNonce.create({
      nonceHash: hashToken(nonce),
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
    });

    res.set('Cache-Control', 'no-store');
    res.set('Pragma', 'no-cache');
    return res.json({ success: true, nonce });
  } catch (error) {
    console.error('Google sign-in challenge error:', error);
    return res.status(500).json({ success: false, message: 'Could not start Google sign-in.' });
  }
};

export const googleLogin = async (req, res) => {
  if (!env.GOOGLE_CLIENT_ID) {
    return res.status(503).json({ success: false, message: 'Google sign-in is not configured.' });
  }

  const { credential, nonce } = req.body;
  let googleProfile;
  try {
    const ticket = await googleOAuthClient.verifyIdToken({
      idToken: credential,
      audience: env.GOOGLE_CLIENT_ID,
    });
    googleProfile = ticket.getPayload();
  } catch {
    logSecurityEvent('GOOGLE_LOGIN_FAILED', {
      severity: 'WARN',
      ip: req.ip,
      action: 'GOOGLE_ID_TOKEN_REJECTED',
    });
    return res.status(401).json({ success: false, message: 'Google sign-in could not be verified. Please try again.' });
  }

  if (!googleProfile
    || !googleProfile.sub
    || typeof googleProfile.email !== 'string'
    || googleProfile.email_verified !== true
    || googleProfile.nonce !== nonce) {
    logSecurityEvent('GOOGLE_LOGIN_FAILED', {
      severity: 'WARN',
      ip: req.ip,
      action: 'GOOGLE_IDENTITY_CLAIMS_REJECTED',
    });
    return res.status(401).json({ success: false, message: 'Google sign-in could not be verified. Please try again.' });
  }

  try {
    const now = new Date();
    const [claimedNonceCount] = await GoogleAuthNonce.update(
      { consumedAt: now },
      {
        where: {
          nonceHash: hashToken(nonce),
          consumedAt: null,
          expiresAt: { [Op.gt]: now },
        },
      },
    );
    if (claimedNonceCount !== 1) {
      return res.status(401).json({ success: false, message: 'Google sign-in challenge expired. Please try again.' });
    }

    const email = googleProfile.email.toLowerCase().trim();
    let user = await User.findOne({ where: { googleId: googleProfile.sub } });

    if (user && user.email.toLowerCase() !== email) {
      return res.status(401).json({ success: false, message: 'Google sign-in could not be verified. Please try again.' });
    }

    if (!user) {
      const existingEmailUser = await User.findOne({ where: { email } });
      if (existingEmailUser) {
        logSecurityEvent('GOOGLE_ACCOUNT_LINK_REJECTED', {
          severity: 'WARN',
          userId: existingEmailUser.id,
          userEmail: email,
          ip: req.ip,
          action: 'AUTOMATIC_ACCOUNT_LINK_BLOCKED',
        });
        return res.status(409).json({
          success: false,
          message: 'This Google account cannot be linked automatically. Sign in using the existing account.',
        });
      }

      const name = typeof googleProfile.name === 'string' && googleProfile.name.trim()
        ? googleProfile.name.trim().slice(0, 100)
        : email.split('@')[0];
      user = await User.create({
        email,
        googleId: googleProfile.sub,
        password: await bcrypt.hash(generateSecureToken(32), BCRYPT_ROUNDS),
        name,
        role: 'customer',
        status: 'active',
        isEmailVerified: true,
        lastLoginAt: now,
        lastLoginIp: req.ip,
      });
    } else {
      if (user.isRemoved) {
        return res.status(403).json({ success: false, message: 'This account has been deleted.' });
      }
      if (user.status === 'suspended') {
        return res.status(403).json({ success: false, message: 'Your account has been suspended. Please contact support.' });
      }

      await user.update({ lastLoginAt: now, lastLoginIp: req.ip });
    }

    if (!user.isEmailVerified && user.role !== 'customer' && user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Please verify your email address before signing in.' });
    }

    if (user.role === 'admin' && user.twoFactorEnabled) {
      const tempToken = jwt.sign(
        { id: user.id, email: user.email, role: user.role, mfaPending: true },
        env.JWT_SECRET,
        { expiresIn: '5m' },
      );
      logSecurityEvent('MFA_CHALLENGE_ISSUED', {
        severity: 'INFO',
        userId: user.id,
        userEmail: user.email,
        ip: req.ip,
        action: 'GOOGLE_LOGIN',
      });
      return res.json({
        success: true,
        mfaRequired: true,
        tempToken,
        message: 'Two-factor authentication code required.',
      });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, status: user.status },
      env.JWT_SECRET,
      { expiresIn: env.JWT_EXPIRES_IN },
    );
    logSecurityEvent('AUTH_LOGIN_SUCCESS', {
      severity: 'INFO',
      userId: user.id,
      userEmail: user.email,
      role: user.role,
      ip: req.ip,
      action: 'GOOGLE_LOGIN',
    });

    return res.json({ success: true, token, user: user.toJSON() });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'This Google account cannot be linked automatically. Sign in using the existing account.',
      });
    }
    console.error('Google login error:', error);
    return res.status(500).json({ success: false, message: 'Google sign-in failed due to a server error.' });
  }
};

/**
 * 3. Verify 2FA Login for Administrators
 */
export const verify2FALogin = async (req, res) => {
  try {
    const { tempToken, code } = req.body;
    const clientIp = req.ip;

    if (!tempToken || !code) {
      return res.status(400).json({ success: false, message: 'Temporary token and 6-digit code are required.' });
    }

    let decoded;
    try {
      decoded = jwt.verify(tempToken, env.JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ success: false, message: 'MFA session expired. Please log in again.' });
    }

    if (!decoded.mfaPending) {
      return res.status(400).json({ success: false, message: 'Invalid MFA session token.' });
    }

    const user = await User.scope('withSecrets').findByPk(decoded.id);
    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
      return res.status(400).json({ success: false, message: '2FA is not enabled for this account.' });
    }
    if (!user.isEmailVerified && user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Please verify your email address before signing in.' });
    }

    // Verify TOTP code against stored Base32 secret
    let isValidCode = verifyTotpCode(code, user.twoFactorSecret);

    // If TOTP code fails, check backup codes
    if (!isValidCode && user.twoFactorBackupCodes) {
      try {
        const backupCodes = JSON.parse(user.twoFactorBackupCodes);
        const matchIndex = backupCodes.findIndex((b) => b.toUpperCase() === String(code).trim().toUpperCase());
        if (matchIndex !== -1) {
          isValidCode = true;
          // Consume backup code
          backupCodes.splice(matchIndex, 1);
          await user.update({ twoFactorBackupCodes: JSON.stringify(backupCodes) });
          logSecurityEvent('MFA_BACKUP_CODE_USED', {
            severity: 'WARN',
            userId: user.id,
            userEmail: user.email,
            ip: clientIp,
          });
        }
      } catch (err) {
        console.warn('Backup code check error:', err.message);
      }
    }

    if (!isValidCode) {
      logSecurityEvent('MFA_VERIFICATION_FAILED', {
        severity: 'WARN',
        userId: user.id,
        userEmail: user.email,
        ip: clientIp,
      });
      return res.status(400).json({ success: false, message: 'Invalid 2FA verification code.' });
    }

    // Issue Full Access JWT with mfaVerified flag
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, status: user.status, mfaVerified: true },
      env.JWT_SECRET,
      { expiresIn: env.JWT_EXPIRES_IN }
    );

    logSecurityEvent('MFA_LOGIN_SUCCESS', {
      severity: 'INFO',
      userId: user.id,
      userEmail: user.email,
      ip: clientIp,
    });

    res.json({
      success: true,
      token,
      user: user.toJSON(),
    });
  } catch (error) {
    console.error('2FA verification error:', error);
    res.status(500).json({ success: false, message: 'Failed to verify 2FA code.' });
  }
};

/**
 * 4. Secure Logout: Invalidate Token in Database (Session Revocation)
 */
export const logout = async (req, res) => {
  try {
    const token = req.rawToken;
    if (token) {
      const hashed = hashToken(token);
      let expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000); // fallback 2 hours
      try {
        const decoded = jwt.decode(token);
        if (decoded && decoded.exp) {
          expiresAt = new Date(decoded.exp * 1000);
        }
      } catch (e) {
        // use fallback
      }

      await RevokedToken.findOrCreate({
        where: { tokenHash: hashed },
        defaults: {
          tokenHash: hashed,
          userId: req.user ? req.user.id : null,
          expiresAt,
          reason: 'user_logout',
        },
      });

      logSecurityEvent('AUTH_LOGOUT', {
        severity: 'INFO',
        userId: req.user ? req.user.id : null,
        ip: req.ip,
        action: 'LOGOUT_SUCCESS',
      });
    }

    res.json({ success: true, message: 'Logged out successfully.' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ success: false, message: 'Logout failed.' });
  }
};

/**
 * 5. Forgot Password: Generate SHA-256 Hashed Reset Token & Send Email
 */
export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    const clientIp = req.ip;

    const user = await User.findOne({ where: { email: email.toLowerCase().trim() } });

    // Always respond with success to avoid account enumeration
    const genericResponse = {
      success: true,
      message: 'If an account exists with that email, a password reset link has been sent.',
    };

    if (!user || user.isRemoved || user.status === 'suspended') {
      logSecurityEvent('PASSWORD_RESET_IGNORED', {
        severity: 'INFO',
        ip: clientIp,
        meta: { email },
      });
      return res.json(genericResponse);
    }

    // Generate random 32-byte token
    const rawResetToken = generateSecureToken(32);
    const hashedResetToken = hashToken(rawResetToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await user.update({
      passwordResetToken: hashedResetToken,
      passwordResetExpires: expiresAt,
    });

    await sendPasswordResetEmail(user.email, rawResetToken);

    logSecurityEvent('PASSWORD_RESET_REQUESTED', {
      severity: 'INFO',
      userId: user.id,
      userEmail: user.email,
      ip: clientIp,
    });

    res.json(genericResponse);
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ success: false, message: 'Failed to process password reset request.' });
  }
};

/**
 * 6. Reset Password: Verify Hashed Token & Update Password
 */
export const resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    const hashedToken = hashToken(token.trim());

    const user = await User.scope('withSecrets').findOne({
      where: {
        passwordResetToken: hashedToken,
      },
    });

    if (!user || !user.passwordResetExpires || new Date(user.passwordResetExpires) < new Date()) {
      logSecurityEvent('PASSWORD_RESET_INVALID_TOKEN', {
        severity: 'WARN',
        ip: req.ip,
      });
      return res.status(400).json({ success: false, message: 'Password reset link is invalid or has expired.' });
    }

    // Hash new password with bcrypt work factor 12
    const hashedPassword = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

    await user.update({
      password: hashedPassword,
      passwordResetToken: null,
      passwordResetExpires: null,
      failedLoginAttempts: 0,
      lockUntil: null,
    });

    // Invalidate all active sessions for this user
    await RevokedToken.create({
      tokenHash: hashToken(generateSecureToken(16)),
      userId: user.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      reason: 'password_reset_invalidation',
    });

    logSecurityEvent('PASSWORD_RESET_SUCCESS', {
      severity: 'INFO',
      userId: user.id,
      userEmail: user.email,
      ip: req.ip,
    });

    res.json({
      success: true,
      message: 'Your password has been reset successfully. Please log in with your new credentials.',
    });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ success: false, message: 'Failed to reset password.' });
  }
};

/**
 * 7. Email Verification
 */
export const verifyEmail = async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) {
      return res.status(400).json({ success: false, message: 'Verification token is required.' });
    }

    const hashedToken = hashToken(token.trim());
    const user = await User.scope('withSecrets').findOne({
      where: { emailVerificationToken: hashedToken },
    });

    if (!user || !user.emailVerificationExpires || new Date(user.emailVerificationExpires) < new Date()) {
      return res.status(400).json({ success: false, message: 'Email verification link is invalid or has expired.' });
    }

    await user.update({
      isEmailVerified: true,
      emailVerificationToken: null,
      emailVerificationExpires: null,
    });
    await EmailVerification.destroy({ where: { userId: user.id } });

    logSecurityEvent('EMAIL_VERIFIED', {
      severity: 'INFO',
      userId: user.id,
      userEmail: user.email,
      ip: req.ip,
    });

    sendAdminRealTimeUpdate('userEmailVerified', {
      userId: user.id,
      isEmailVerified: true,
    });

    res.json({ success: true, message: 'Email address verified successfully!' });
  } catch (error) {
    console.error('Email verification error:', error);
    res.status(500).json({ success: false, message: 'Failed to verify email.' });
  }
};

/**
 * Verifies a short-lived email OTP
 */
export const verifyEmailOtp = async (req, res) => {
  try {
    const { email, code } = req.body;
    const user = await User.findOne({
      where: { email: email.toLowerCase().trim() },
    });
    const verification = user
      ? await EmailVerification.unscoped().findOne({ where: { userId: user.id } })
      : null;

    if (!user || user.isEmailVerified || !verification) {
      return res.status(400).json({ success: false, message: 'The verification code is invalid or expired.' });
    }

    if (isEmailOtpExpired(verification.expiresAt)) {
      return res.status(400).json({ success: false, message: 'The verification code is invalid or expired.' });
    }

    if (verification.attempts >= EMAIL_OTP_MAX_ATTEMPTS) {
      return res.status(400).json({ success: false, message: 'The verification code is invalid or expired.' });
    }

    const candidateHash = hashEmailOtp(user.id, code);
    if (!timingSafeEqual(candidateHash, verification.otpHash)) {
      await verification.increment('attempts', { by: 1 });
      return res.status(400).json({ success: false, message: 'The verification code is invalid or expired.' });
    }

    const claimed = await EmailVerification.destroy({
      where: {
        id: verification.id,
        otpHash: verification.otpHash,
        attempts: { [Op.lt]: EMAIL_OTP_MAX_ATTEMPTS },
        expiresAt: { [Op.gt]: new Date() },
      },
    });
    if (!claimed) {
      return res.status(400).json({ success: false, message: 'The verification code is invalid or expired.' });
    }

    await user.update({
      isEmailVerified: true,
      emailVerificationToken: null,
      emailVerificationExpires: null,
    });

    logSecurityEvent('EMAIL_VERIFIED', {
      severity: 'INFO',
      userId: user.id,
      userEmail: user.email,
      ip: req.ip,
    });

    sendAdminRealTimeUpdate('userEmailVerified', {
      userId: user.id,
      isEmailVerified: true,
    });

    res.json({ success: true, message: 'Email address verified successfully.' });
  } catch (error) {
    console.error('Email OTP verification error:', error);
    res.status(500).json({ success: false, message: 'Failed to verify email address.' });
  }
};

/**
 * Resends a verification OTP with cooldowns and per-email limits.
 */
export const resendVerificationEmail = async (req, res) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ where: { email: email.toLowerCase().trim() } });
    const genericResponse = {
      success: true,
      message: 'If this address needs verification and resend limits allow, a new code will be sent.',
    };

    if (!user || user.isEmailVerified) {
      return res.json(genericResponse);
    }

    const now = new Date();
    let verification = await EmailVerification.unscoped().findOne({
      where: { userId: user.id },
    });
    const isInResendWindow = verification
      && now.getTime() - new Date(verification.resendWindowStartedAt).getTime() < EMAIL_OTP_RESEND_WINDOW_MS;

    if (verification && now.getTime() - new Date(verification.lastSentAt).getTime() < EMAIL_OTP_RESEND_COOLDOWN_MS) {
      return res.json(genericResponse);
    }

    if (isInResendWindow && verification.resendCount >= EMAIL_OTP_MAX_RESENDS) {
      return res.json(genericResponse);
    }

    const otp = generateEmailOtp();
    const windowStartedAt = isInResendWindow ? verification.resendWindowStartedAt : now;
    const resendCount = isInResendWindow ? verification.resendCount + 1 : 1;
    const values = {
      otpHash: hashEmailOtp(user.id, otp),
      expiresAt: new Date(now.getTime() + EMAIL_OTP_TTL_MS),
      attempts: 0,
      lastSentAt: now,
      resendWindowStartedAt: windowStartedAt,
      resendCount,
    };

    if (verification) {
      await verification.update(values);
    } else {
      verification = await EmailVerification.create({
        ...values,
        userId: user.id,
      });
    }

    await sendEmailVerificationOtp(user.email, otp);
    res.json(genericResponse);
  } catch (error) {
    console.error('Resend email OTP error:', error);
    res.status(500).json({ success: false, message: 'Could not send a verification code. Please try again later.' });
  }
};

/**
 * 9. Get User Profile (Sanitized)
 */
export const getProfile = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    res.json(user.toJSON());
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve profile.' });
  }
};

/**
 * 10. Update User Profile with File Upload Validation
 */
export const updateProfile = async (req, res) => {
  try {
    const {
      name, gender, phone, address, lat, lng, skills, experience, availability, profileImage,
      equipment, specializedSkills, manpower, maxJobSize, minJobPrice, maxJobPrice,
      cnicNumber, idDocumentImage, certificateImage, serviceRadiusKm,
    } = req.body;

    const user = await User.findByPk(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
        return res.status(400).json({ success: false, message: 'Name must be between 1 and 100 characters.' });
      }
      user.name = name.trim();
    }

    if (gender !== undefined) {
      if (gender === '' || gender === null) {
        user.gender = null;
      } else if (!['male', 'female', 'other', 'prefer_not_to_say'].includes(gender)) {
        return res.status(400).json({ success: false, message: 'Please select a valid gender.' });
      } else {
        user.gender = gender;
      }
    }

    if (phone !== undefined) {
      if (phone && (typeof phone !== 'string' || !/^\d{11}$/.test(phone))) {
        return res.status(400).json({ success: false, message: 'Phone number must contain exactly 11 digits.' });
      }
      user.phone = phone ? phone.trim() : null;
    }

    if (address !== undefined) {
      if (address && (typeof address !== 'string' || address.length > 255)) {
        return res.status(400).json({ success: false, message: 'Address must be 255 characters or fewer.' });
      }
      user.address = address ? address.trim() : null;
    }

    // Profile Image upload security: validate magic bytes & size
    if (profileImage !== undefined && profileImage !== null && profileImage !== '') {
      const validation = validateBase64Image(profileImage);
      if (!validation.valid) {
        return res.status(400).json({ success: false, message: validation.error });
      }
      user.profileImage = profileImage;
    } else if (profileImage === null || profileImage === '') {
      user.profileImage = null;
    }

    if (user.role === 'provider') {
      if (skills !== undefined) {
        if (!Array.isArray(skills)) {
          return res.status(400).json({ success: false, message: 'Skills must be an array of strings.' });
        }
        user.skills = skills;
      }
      if (experience !== undefined) {
        const parsedExperience = Number(experience);
        if (!Number.isInteger(parsedExperience) || parsedExperience < 0 || parsedExperience > 50) {
          return res.status(400).json({ success: false, message: 'Experience must be a number between 0 and 50.' });
        }
        user.experience = parsedExperience;
      }
      if (availability !== undefined) {
        user.availability = Boolean(availability);
      }
      if (equipment !== undefined) {
        if (!Array.isArray(equipment) || equipment.length > 50
          || equipment.some((item) => typeof item !== 'string' || !item.trim() || item.length > 80)) {
          return res.status(400).json({ success: false, message: 'Equipment must be a list of up to 50 non-empty labels.' });
        }
        user.equipment = [...new Set(equipment.map((item) => item.trim()))];
      }
      if (specializedSkills !== undefined) {
        if (!Array.isArray(specializedSkills) || specializedSkills.length > 50
          || specializedSkills.some((item) => typeof item !== 'string' || !item.trim() || item.length > 80)) {
          return res.status(400).json({ success: false, message: 'Specialized skills must be a list of up to 50 non-empty labels.' });
        }
        user.specializedSkills = [...new Set(specializedSkills.map((item) => item.trim()))];
      }
      if (manpower !== undefined) {
        const parsedManpower = Number(manpower);
        if (!Number.isInteger(parsedManpower) || parsedManpower < 1 || parsedManpower > 50) {
          return res.status(400).json({ success: false, message: 'Manpower must be a whole number between 1 and 50.' });
        }
        user.manpower = parsedManpower;
      }
      for (const [field, value] of Object.entries({ maxJobSize, minJobPrice, maxJobPrice })) {
        if (value === undefined) continue;
        const parsedValue = value === null || value === '' ? null : Number(value);
        if (parsedValue !== null && (!Number.isFinite(parsedValue) || parsedValue < 0)) {
          return res.status(400).json({ success: false, message: 'Job size and price limits must be non-negative numbers.' });
        }
        user[field] = parsedValue;
      }
      if (user.minJobPrice !== null && user.maxJobPrice !== null && user.minJobPrice > user.maxJobPrice) {
        return res.status(400).json({ success: false, message: 'Minimum job price cannot exceed maximum job price.' });
      }
      if (serviceRadiusKm !== undefined) {
        const parsedRadius = Number(serviceRadiusKm);
        if (!Number.isFinite(parsedRadius) || parsedRadius < 1 || parsedRadius > 100) {
          return res.status(400).json({ success: false, message: 'Service radius must be between 1 and 100 km.' });
        }
        user.serviceRadiusKm = parsedRadius;
      }
      if (cnicNumber !== undefined) {
        if (cnicNumber) {
          const normalizedCnic = String(cnicNumber).replace(/-/g, '').trim();
          if (!/^\d{13}$/.test(normalizedCnic)) {
            return res.status(400).json({ success: false, message: 'CNIC must be a valid 13-digit national ID number.' });
          }
          user.cnicNumber = String(cnicNumber).trim();
        } else {
          user.cnicNumber = null;
        }
      }
      if (idDocumentImage !== undefined && idDocumentImage !== null && idDocumentImage !== '') {
        const validation = validateBase64Image(idDocumentImage);
        if (!validation.valid) {
          return res.status(400).json({ success: false, message: `ID Document: ${validation.error}` });
        }
        user.idDocumentImage = idDocumentImage;
      }
      if (certificateImage !== undefined && certificateImage !== null && certificateImage !== '') {
        const validation = validateBase64Image(certificateImage);
        if (!validation.valid) {
          return res.status(400).json({ success: false, message: `Certificate: ${validation.error}` });
        }
        user.certificateImage = certificateImage;
      }
    }

    if (lat !== undefined || lng !== undefined) {
      if (lat === null || lng === null) {
        user.lat = null;
        user.lng = null;
      } else {
        const parsedLat = parseFloat(lat);
        const parsedLng = parseFloat(lng);
        if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
          user.lat = parsedLat;
          user.lng = parsedLng;
        }
      }
    }

    await user.save();

    if (user.role === 'provider' && user.status === 'active' && user.availability) {
      rematchPendingBookings().catch((err) => console.error('Rematch on profile update error:', err));
    }

    res.json({
      success: true,
      message: 'Profile updated successfully.',
      user: user.toJSON(),
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ success: false, message: 'Failed to update profile.' });
  }
};

export default {
  register,
  login,
  verify2FALogin,
  logout,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerificationEmail,
  getProfile,
  updateProfile,
};
