import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { generateTotpCode, generateTotpSecret } from '../src/utils/cryptoUtils.js';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = `mongodb://127.0.0.1:27017/ai_home_services_test_email_${process.pid}_${Date.now()}?directConnection=true&serverSelectionTimeoutMS=5000`;
process.env.JWT_SECRET = 'email-verification-test-secret-with-at-least-32-characters';
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';

const [{ default: app, initializeDatabase }, { default: env }, { User, EmailVerification }, { default: mongoDb }] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/env.js'),
  import('../src/models/index.js'),
  import('../src/config/db.js'),
]);

const originalLog = console.log;
const developmentEmails = [];
console.log = (...args) => {
  const message = args.join(' ');
  if (message.includes('[EMAIL VERIFICATION - DEVELOPMENT ONLY]')) {
    developmentEmails.push(message);
    return;
  }
  originalLog(...args);
};

const server = app.listen(0, '127.0.0.1');

const request = async (path, body, requestNumber) => {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'X-Forwarded-For': `198.51.100.${requestNumber}`,
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};

const latestCode = (email) => {
  const matchingEmail = developmentEmails.filter((message) => message.includes(`To: ${email};`)).at(-1);
  assert.ok(matchingEmail, `Expected development email delivery for ${email}`);
  const code = matchingEmail.match(/code: (\d{6})$/)?.[1];
  assert.ok(code, 'Email delivery preview should contain a six-digit OTP');
  return code;
};

const registerAccount = async (email, role, requestNumber) => request('register', {
  email,
  password: 'StrongPass1!',
  name: 'OTP Test User',
  gender: 'prefer_not_to_say',
  phone: '03001234567',
  role,
}, requestNumber);

try {
  await initializeDatabase();
  const customerEmail = `otp-customer-${Date.now()}@example.com`;
  const registration = await registerAccount(customerEmail, 'customer', 1);
  assert.equal(registration.status, 201);
  assert.equal(registration.body.user.isEmailVerified, false);
  assert.equal('token' in registration.body, false);
  const firstCode = latestCode(customerEmail);
  assert.equal(JSON.stringify(registration.body).includes(firstCode), false);

  const customer = await User.findOne({ where: { email: customerEmail } });
  const customerOtp = await EmailVerification.unscoped().findOne({ where: { userId: customer.id } });
  assert.equal(customerOtp.otpHash.length, 64);
  assert.notEqual(customerOtp.otpHash, firstCode);

  const accessToken = jwt.sign(
    { id: customer.id, email: customer.email, role: customer.role, status: customer.status },
    env.JWT_SECRET,
    { expiresIn: '5m' },
  );
  const protectedResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/profile`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  assert.equal(protectedResponse.status, 200);

  const unverifiedLogin = await request('login', {
    email: customerEmail,
    password: 'StrongPass1!',
  }, 16);
  assert.equal(unverifiedLogin.status, 200);
  assert.equal(unverifiedLogin.body.user.isEmailVerified, false);
  assert.ok(unverifiedLogin.body.token);
  const customerSessionToken = unverifiedLogin.body.token;
  const bookingUrl = `http://127.0.0.1:${server.address().port}/api/bookings`;
  const unverifiedBookingResponse = await fetch(bookingUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerSessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  assert.equal(unverifiedBookingResponse.status, 403);
  assert.equal((await unverifiedBookingResponse.json()).emailVerificationRequired, true);

  const incorrectCode = firstCode === '000000' ? '000001' : '000000';
  for (let attempt = 1; attempt <= 5; attempt++) {
    const invalid = await request('email-verification/verify-otp', {
      email: customerEmail,
      code: incorrectCode,
    }, attempt + 1);
    assert.equal(invalid.status, 400);
  }
  let customerOtpAfterResend = await EmailVerification.unscoped().findOne({ where: { userId: customer.id } });
  assert.equal(customerOtpAfterResend.attempts, 5);
  await customerOtpAfterResend.update({ lastSentAt: new Date(Date.now() - 61_000) });

  const initialResend = await request('email-verification/send-otp', { email: customerEmail }, 7);
  assert.equal(initialResend.status, 200);
  assert.equal(JSON.stringify(initialResend.body).includes(latestCode(customerEmail)), false);
  const sentCount = developmentEmails.length;
  const cooldownResponse = await request('email-verification/send-otp', { email: customerEmail }, 8);
  assert.equal(cooldownResponse.status, 200);
  assert.equal(developmentEmails.length, sentCount);

  customerOtpAfterResend = await EmailVerification.unscoped().findOne({ where: { userId: customer.id } });
  await customerOtpAfterResend.update({ lastSentAt: new Date(Date.now() - 61_000) });
  const secondResend = await request('email-verification/send-otp', { email: customerEmail }, 9);
  assert.equal(secondResend.status, 200);
  const expiredCode = latestCode(customerEmail);
  customerOtpAfterResend = await EmailVerification.unscoped().findOne({ where: { userId: customer.id } });
  await customerOtpAfterResend.update({ expiresAt: new Date(Date.now() - 1_000) });
  const expiredResponse = await request('email-verification/verify-otp', {
    email: customerEmail,
    code: expiredCode,
  }, 10);
  assert.equal(expiredResponse.status, 400);

  customerOtpAfterResend = await EmailVerification.unscoped().findOne({ where: { userId: customer.id } });
  await customerOtpAfterResend.update({ lastSentAt: new Date(Date.now() - 61_000) });
  const finalResend = await request('email-verification/send-otp', { email: customerEmail }, 11);
  assert.equal(finalResend.status, 200);
  const validCode = latestCode(customerEmail);
  const verified = await request('email-verification/verify-otp', {
    email: customerEmail,
    code: validCode,
  }, 12);
  assert.equal(verified.status, 200);
  assert.equal(JSON.stringify(verified.body).includes(validCode), false);
  const verifiedBookingResponse = await fetch(bookingUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerSessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  assert.equal(verifiedBookingResponse.status, 400);
  assert.equal((await verifiedBookingResponse.json()).emailVerificationRequired, undefined);

  const loginResponse = await request('login', {
    email: customerEmail,
    password: 'StrongPass1!',
  }, 13);
  assert.equal(loginResponse.status, 200);
  assert.equal(loginResponse.body.user.isEmailVerified, true);

  const adminEmail = `unverified-admin-${Date.now()}@example.com`;
  const admin = await User.create({
    email: adminEmail,
    password: await bcrypt.hash('StrongPass1!', 4),
    name: 'Unverified Admin',
    role: 'admin',
    status: 'active',
    isEmailVerified: false,
  });
  const adminLogin = await request('login', {
    email: adminEmail,
    password: 'StrongPass1!',
  }, 18);
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.body.emailVerificationRequired, undefined);
  assert.ok(adminLogin.body.token);
  const adminUsersResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/users`, {
    headers: { Authorization: `Bearer ${adminLogin.body.token}` },
  });
  assert.equal(adminUsersResponse.status, 200);
  const adminUsers = await adminUsersResponse.json();
  assert.equal(adminUsers.find((listedUser) => listedUser.id === customer.id)?.isEmailVerified, true);
  const adminProfile = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/profile`, {
    headers: { Authorization: `Bearer ${adminLogin.body.token}` },
  });
  assert.equal(adminProfile.status, 200);
  assert.equal(admin.id, adminLogin.body.user.id);

  const mfaAdminEmail = `unverified-mfa-admin-${Date.now()}@example.com`;
  const mfaSecret = generateTotpSecret();
  await User.create({
    email: mfaAdminEmail,
    password: await bcrypt.hash('StrongPass1!', 4),
    name: 'Unverified MFA Admin',
    role: 'admin',
    status: 'active',
    isEmailVerified: false,
    twoFactorEnabled: true,
    twoFactorSecret: mfaSecret,
  });
  const mfaAdminLogin = await request('login', {
    email: mfaAdminEmail,
    password: 'StrongPass1!',
  }, 19);
  assert.equal(mfaAdminLogin.status, 200);
  assert.equal(mfaAdminLogin.body.mfaRequired, true);
  const mfaAdminVerification = await request('mfa/verify', {
    tempToken: mfaAdminLogin.body.tempToken,
    code: generateTotpCode(mfaSecret),
  }, 20);
  assert.equal(mfaAdminVerification.status, 200);
  assert.ok(mfaAdminVerification.body.token);

  const providerEmail = `otp-provider-${Date.now()}@example.com`;
  const providerRegistration = await registerAccount(providerEmail, 'provider', 14);
  assert.equal(providerRegistration.status, 201);
  const providerLogin = await request('login', {
    email: providerEmail,
    password: 'StrongPass1!',
  }, 17);
  assert.equal(providerLogin.status, 200);
  assert.equal(providerLogin.body.emailVerificationRequired, true);
  assert.ok(providerLogin.body.token);
  const profileOnlyToken = providerLogin.body.token;
  const limitedProfileResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/profile`, {
    headers: { Authorization: `Bearer ${profileOnlyToken}` },
  });
  assert.equal(limitedProfileResponse.status, 200);
  const limitedBookingsResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings`, {
    headers: { Authorization: `Bearer ${profileOnlyToken}` },
  });
  assert.equal(limitedBookingsResponse.status, 403);
  const limitedProfileUpdate = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/profile`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${profileOnlyToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ name: 'Should Not Update' }),
  });
  assert.equal(limitedProfileUpdate.status, 403);
  const providerCode = latestCode(providerEmail);
  const provider = await User.findOne({ where: { email: providerEmail } });
  const providerToken = jwt.sign(
    { id: provider.id, email: provider.email, role: provider.role, status: provider.status },
    env.JWT_SECRET,
    { expiresIn: '5m' },
  );
  const providerProtectedResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/profile`, {
    headers: { Authorization: `Bearer ${providerToken}` },
  });
  assert.equal(providerProtectedResponse.status, 403);

  const providerVerified = await request('email-verification/verify-otp', {
    email: providerEmail,
    code: providerCode,
  }, 15);
  assert.equal(providerVerified.status, 200);
  assert.equal((await User.findByPk(provider.id)).isEmailVerified, true);
  const verifiedBookingsResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings`, {
    headers: { Authorization: `Bearer ${profileOnlyToken}` },
  });
  assert.equal(verifiedBookingsResponse.status, 200);

  originalLog('Email verification integration checks passed for OTP delivery, expiry, attempt limits, resend cooldown, and service booking access.');
} finally {
  console.log = originalLog;
  await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoDb.close();
}
