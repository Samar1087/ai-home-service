import express from 'express';
import {
  register,
  login,
  getGoogleNonce,
  googleLogin,
  verify2FALogin,
  logout,
  forgotPassword,
  resetPassword,
  verifyEmail,
  verifyEmailOtp,
  resendVerificationEmail,
  getProfile,
  updateProfile,
} from '../controllers/authController.js';
import { authenticateToken } from '../middleware/auth.js';
import { authLimiter, sensitiveOpLimiter } from '../middleware/rateLimiter.js';
import {
  validateRegister,
  validateLogin,
  validateGoogleLogin,
  validateForgotPassword,
  validateResetPassword,
  validate2FACode,
  validateEmailOtpRequest,
  validateEmailOtp,
} from '../middleware/validator.js';

const router = express.Router();

// Public Authentication Endpoints (protected by auth rate limiter)
router.post('/register', authLimiter, validateRegister, register);
router.post('/login', authLimiter, validateLogin, login);
router.get('/google/nonce', authLimiter, getGoogleNonce);
router.post('/google', authLimiter, validateGoogleLogin, googleLogin);
router.post('/mfa/verify', authLimiter, validate2FACode, verify2FALogin);

// Password Reset & Email Verification (protected by sensitive operations limiter)
router.post('/forgot-password', sensitiveOpLimiter, validateForgotPassword, forgotPassword);
router.post('/reset-password', sensitiveOpLimiter, validateResetPassword, resetPassword);
router.post('/verify-email', sensitiveOpLimiter, verifyEmail);
router.post('/email-verification/send-otp', sensitiveOpLimiter, validateEmailOtpRequest, resendVerificationEmail);
router.post('/email-verification/verify-otp', sensitiveOpLimiter, validateEmailOtp, verifyEmailOtp);
router.post('/resend-verification', sensitiveOpLimiter, validateEmailOtpRequest, resendVerificationEmail);

// Authenticated Endpoints
router.post('/logout', authenticateToken, logout);
router.get('/profile', authenticateToken, getProfile);
router.put('/profile', authenticateToken, updateProfile);

export default router;
