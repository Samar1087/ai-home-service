import { randomInt, createHmac } from 'node:crypto';
import env from '../config/env.js';

export const EMAIL_OTP_TTL_MS = 5 * 60 * 1000;
export const EMAIL_OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const EMAIL_OTP_RESEND_WINDOW_MS = 15 * 60 * 1000;
export const EMAIL_OTP_MAX_RESENDS = 3;
export const EMAIL_OTP_MAX_ATTEMPTS = 5;

export const generateEmailOtp = () => randomInt(0, 1000000).toString().padStart(6, '0');

export const hashEmailOtp = (userId, otp) => (
  createHmac('sha256', env.JWT_SECRET)
    .update(`${userId}:${otp}`)
    .digest('hex')
);

export const isEmailOtpExpired = (expiresAt, now = Date.now()) => {
  const expiryTime = new Date(expiresAt).getTime();
  return !Number.isFinite(expiryTime) || expiryTime <= now;
};
