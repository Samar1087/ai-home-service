import nodemailer from 'nodemailer';
import env from '../config/env.js';

let transporter = null;

const initializeTransporter = () => {
  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
    console.log('SMTP mail transporter initialized successfully.');
  }
};

initializeTransporter();

/**
 * Sends a security email or prints the link to console if in development/unconfigured
 */
const sendEmail = async ({ to, subject, html, text }) => {
  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from: env.EMAIL_FROM,
        to,
        subject,
        text,
        html,
      });
      return { success: true, messageId: info.messageId };
    } catch (error) {
      console.error('Failed to dispatch email via SMTP:', error.message);
    }
  }

  // Graceful fallback for development / test: Log to console in formatted box
  console.log('\n======================================================');
  console.log(`[EMAIL DISPATCH] To: ${to}`);
  console.log(`[SUBJECT] ${subject}`);
  console.log('------------------------------------------------------');
  console.log(text || html);
  console.log('======================================================\n');

  return { success: true, simulated: true };
};

/**
 * Sends password reset link with cryptographically secure token
 */
export const sendPasswordResetEmail = async (email, resetToken) => {
  const resetUrl = `${env.CLIENT_URL}/login?resetToken=${resetToken}&email=${encodeURIComponent(email)}`;
  const subject = 'HomeEase - Password Reset Request';
  const text = `You requested a password reset for your HomeEase account.\n\nPlease click the link below to set a new password:\n${resetUrl}\n\nThis link is single-use and will expire in 1 hour.\nIf you did not request this, please ignore this email or review your account security.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
      <h2 style="color: #0284c7;">HomeEase Security</h2>
      <p>Hello,</p>
      <p>You requested a password reset for your account associated with <strong>${email}</strong>.</p>
      <p>Click the button below to choose a new password:</p>
      <div style="text-align: center; margin: 25px 0;">
        <a href="${resetUrl}" style="background-color: #0284c7; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Reset Password</a>
      </div>
      <p style="color: #64748b; font-size: 13px;">This secure link expires in <strong>1 hour</strong> and can only be used once.</p>
      <p style="color: #64748b; font-size: 12px;">If you did not make this request, someone may have mistyped their email. Your password remains unchanged.</p>
    </div>
  `;

  return sendEmail({ to: email, subject, text, html });
};

/**
 * Sends an email verification link
 */
export const sendEmailVerificationEmail = async (email, verificationToken) => {
  const verifyUrl = `${env.CLIENT_URL}/login?verifyToken=${verificationToken}&email=${encodeURIComponent(email)}`;
  const subject = 'HomeEase - Verify Your Email Address';
  const text = `Welcome to HomeEase!\n\nPlease verify your email address by opening the following link:\n${verifyUrl}\n\nThis verification link expires in 24 hours.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
      <h2 style="color: #0284c7;">Welcome to HomeEase!</h2>
      <p>Please confirm your email address to activate your full account features.</p>
      <div style="text-align: center; margin: 25px 0;">
        <a href="${verifyUrl}" style="background-color: #10b981; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Verify Email Address</a>
      </div>
      <p style="color: #64748b; font-size: 13px;">Link expires in 24 hours.</p>
    </div>
  `;

  return sendEmail({ to: email, subject, text, html });
};

export const sendEmailVerificationOtp = async (email, otp) => {
  const subject = 'HomeEase - Verify Your Email Address';
  const text = `Your HomeEase verification code is ${otp}. It expires in 5 minutes. If you did not create an account, you can ignore this email.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
      <h2 style="color: #0284c7;">Verify your HomeEase email</h2>
      <p>Enter this verification code to finish creating your account:</p>
      <p style="font-size: 32px; font-weight: bold; letter-spacing: 8px; text-align: center;">${otp}</p>
      <p style="color: #64748b; font-size: 13px;">This code expires in <strong>5 minutes</strong>. Never share it with anyone.</p>
    </div>
  `;

  if (!transporter && env.NODE_ENV === 'test') {
    console.log(`[EMAIL VERIFICATION - DEVELOPMENT ONLY] To: ${email}; code: ${otp}`);
    return { success: true, simulated: true };
  }

  if (!transporter) {
    throw new Error('Email delivery is not configured. Set SMTP_HOST, SMTP_USER, and SMTP_PASS.');
  }

  const info = await transporter.sendMail({
    from: env.EMAIL_FROM,
    to: email,
    subject,
    text,
    html,
  });
  return { success: true, messageId: info.messageId };
};

/**
 * Alerts the user if their account has been temporarily locked
 */
export const sendAccountLockoutAlert = async (email, clientIp) => {
  const subject = 'HomeEase Security Alert: Account Temporarily Locked';
  const text = `Your HomeEase account has been temporarily locked for ${env.ACCOUNT_LOCKOUT_MINUTES} minutes after 5 consecutive failed login attempts originating from IP: ${clientIp}.\n\nIf this was not you, we recommend resetting your password immediately once your account unlocks.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ef4444; border-radius: 8px;">
      <h2 style="color: #ef4444;">Security Alert</h2>
      <p>Your HomeEase account was temporarily locked after multiple failed login attempts.</p>
      <p><strong>Lockout duration:</strong> ${env.ACCOUNT_LOCKOUT_MINUTES} minutes</p>
      <p><strong>Attempt source IP:</strong> ${clientIp}</p>
      <p>If you forgot your password, you can request a password reset from the login page.</p>
    </div>
  `;

  return sendEmail({ to: email, subject, text, html });
};

export default {
  sendPasswordResetEmail,
  sendEmailVerificationEmail,
  sendEmailVerificationOtp,
  sendAccountLockoutAlert,
};
