import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

// Critical secret validation
const JWT_SECRET = process.env.JWT_SECRET || 'supersecretkeyforaihomeservicessystem_dev_secure_32chars_long!';

if (isProduction) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.includes('supersecretkey')) {
    console.error('FATAL SECURITY ERROR: JWT_SECRET must be at least 32 random characters in production.');
    process.exit(1);
  }
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT, 10) || 5000,
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  CORS_ORIGIN: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim()) : ['http://localhost:5173', 'http://localhost:3000'],
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  
  // JWT
  JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '2h',
  
  // Database
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_home_services?replicaSet=rs0',
  REDIS_URL: process.env.REDIS_URL || '',
  CRON_SECRET: process.env.CRON_SECRET || '',

  // Safepay
  SAFEPAY_API_KEY: process.env.SAFEPAY_API_KEY || '',
  SAFEPAY_SECRET_KEY: process.env.SAFEPAY_SECRET_KEY || '',
  SAFEPAY_WEBHOOK_SECRET: process.env.SAFEPAY_WEBHOOK_SECRET || '',
  SAFEPAY_RETURN_URL: process.env.SAFEPAY_RETURN_URL || 'http://localhost:5000/api/payments/safepay/callback',
  SAFEPAY_SANDBOX: process.env.SAFEPAY_SANDBOX !== 'false',

  // Email
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: parseInt(process.env.SMTP_PORT, 10) || 587,
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_SECURE: process.env.SMTP_SECURE === 'true',
  EMAIL_FROM: process.env.EMAIL_FROM || '"HomeEase Security" <no-reply@homeease.ai>',

  // Rate Limiting & Account Security
  RATE_LIMIT_WINDOW_MS: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000,
  RATE_LIMIT_MAX_REQUESTS: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS, 10) || 300,
  AUTH_RATE_LIMIT_MAX: parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10) || 10,
  ACCOUNT_LOCKOUT_ATTEMPTS: parseInt(process.env.ACCOUNT_LOCKOUT_ATTEMPTS, 10) || 5,
  ACCOUNT_LOCKOUT_MINUTES: parseInt(process.env.ACCOUNT_LOCKOUT_MINUTES, 10) || 15,
};

export default env;
