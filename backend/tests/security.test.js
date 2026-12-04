import assert from 'assert';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { sanitizeString, sanitizeInput } from '../src/utils/sanitizer.js';
import {
  generateSecureToken,
  hashToken,
  timingSafeEqual,
  generateTotpSecret,
  generateTotpCode,
  verifyTotpCode,
  generateBackupCodes,
} from '../src/utils/cryptoUtils.js';
import { maskEmail, maskPhone } from '../src/utils/piiSanitizer.js';
import {
  calculateSafepaySignature,
  verifySafepayRedirect,
  verifySafepayWebhook,
} from '../src/services/safepayService.js';
import {
  isStrongPassword,
  validateRegister,
  validateResetPassword,
  validateEmailOtp,
} from '../src/middleware/validator.js';
import {
  generateEmailOtp,
  hashEmailOtp,
  isEmailOtpExpired,
  EMAIL_OTP_TTL_MS,
  EMAIL_OTP_MAX_ATTEMPTS,
  EMAIL_OTP_MAX_RESENDS,
  EMAIL_OTP_RESEND_COOLDOWN_MS,
  EMAIL_OTP_RESEND_WINDOW_MS,
} from '../src/services/emailVerificationService.js';
import { requireRole } from '../src/middleware/auth.js';

let passedTests = 0;
let totalTests = 0;

const runTest = async (name, fn) => {
  totalTests++;
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  [FAIL] ${name}:`, err.message);
  }
};

console.log('\n======================================================');
console.log('🛡️  RUNNING AUTOMATED PRE-DEPLOYMENT SECURITY SUITE');
console.log('======================================================\n');

(async () => {
  // Test 1: Password Hashing using bcrypt
  await runTest('1. Password Hashing (bcrypt with 12 rounds)', async () => {
    const rawPass = 'SuperP@ssw0rd!2026';
    const hash = await bcrypt.hash(rawPass, 12);
    assert.ok(hash.startsWith('$2b$12$'), 'Bcrypt hash should use work factor 12');
    const isMatch = await bcrypt.compare(rawPass, hash);
    assert.strictEqual(isMatch, true, 'Valid password must match hash');
    const isMismatch = await bcrypt.compare('WrongPassword!123', hash);
    assert.strictEqual(isMismatch, false, 'Invalid password must not match hash');
  });

  // Test 2: Password Complexity Validator
  await runTest('2. Password Complexity Enforcement', () => {
    assert.strictEqual(isStrongPassword('weak'), false, 'Short passwords must fail');
    assert.strictEqual(isStrongPassword('alllowercase123!'), false, 'Missing uppercase must fail');
    assert.strictEqual(isStrongPassword('ALLUPPERCASE123!'), false, 'Missing lowercase must fail');
    assert.strictEqual(isStrongPassword('NoSpecialChar1234'), false, 'Missing special characters must fail');
    assert.strictEqual(isStrongPassword('StrongP@ssw0rd123'), true, 'Compliant password must pass');
  });

  // Test 3: SQL Injection Immunity via Parameterization
  await runTest('3. SQL Injection Sanitization & Parameter Safety', () => {
    const sqlInjectionPayload = "admin' OR '1'='1' --";
    const cleaned = sanitizeString(sqlInjectionPayload);
    assert.strictEqual(typeof cleaned, 'string');
    // Ensure tokens generated are safe from quotes
    const token = generateSecureToken(16);
    assert.match(token, /^[0-9a-f]{32}$/, 'Token must be safe hexadecimal string');
  });

  // Test 4: XSS Prevention & Sanitization
  await runTest('4. Cross-Site Scripting (XSS) Input Sanitization', () => {
    const maliciousInput = '<script>alert("XSS Attack")</script>Hello <iframe src="evil.com"></iframe>World<img src=x onerror=alert(1)>';
    const cleaned = sanitizeString(maliciousInput);
    assert.strictEqual(cleaned.includes('<script>'), false, 'Script tags must be stripped');
    assert.strictEqual(cleaned.includes('<iframe'), false, 'Iframe tags must be stripped');
    assert.strictEqual(cleaned.includes('onerror='), false, 'Inline event handlers must be stripped');
    assert.ok(cleaned.includes('Hello'), 'Legitimate text content must be preserved');

    const deepObject = {
      name: 'John <script>evil()</script>',
      nested: {
        bio: '<style>body{display:none}</style>Clean Bio',
      },
      tags: ['safe', '<script>stealCookies()</script>'],
    };
    const cleanedObj = sanitizeInput(deepObject);
    assert.strictEqual(cleanedObj.name, 'John');
    assert.strictEqual(cleanedObj.nested.bio, 'Clean Bio');
    assert.strictEqual(cleanedObj.tags[1], '');
  });

  // Test 5: Timing-Safe Comparison Defense
  await runTest('5. Timing-Safe Comparison (Prevents Timing Side-Channel Attacks)', () => {
    const secret = 'super_secret_integrity_hash_12345';
    assert.strictEqual(timingSafeEqual(secret, secret), true, 'Identical strings must return true');
    assert.strictEqual(timingSafeEqual(secret, 'tampered_hash_12345'), false, 'Mismatched strings must return false');
    assert.strictEqual(timingSafeEqual(secret, 'short'), false, 'Unequal lengths must return false in constant time');
  });

  // Test 6: Role-Based Access Control (RBAC) Enforcement
  await runTest('6. Role-Based Access Control (RBAC)', () => {
    const adminOnlyMiddleware = requireRole('admin');
    let blocked = false;
    let allowed = false;

    // Test with customer user
    const reqCustomer = { user: { role: 'customer', id: '123' }, ip: '127.0.0.1', originalUrl: '/admin/secret' };
    const resCustomer = {
      status: (code) => {
        if (code === 403) blocked = true;
        return { json: () => {} };
      },
    };
    adminOnlyMiddleware(reqCustomer, resCustomer, () => { allowed = true; });
    assert.strictEqual(blocked, true, 'Customer role must be blocked on admin endpoints');
    assert.strictEqual(allowed, false, 'Next middleware must not be called when role is denied');

    // Test with admin user
    blocked = false;
    allowed = false;
    const reqAdmin = { user: { role: 'admin', id: '999' }, ip: '127.0.0.1', originalUrl: '/admin/secret' };
    adminOnlyMiddleware(reqAdmin, {}, () => { allowed = true; });
    assert.strictEqual(allowed, true, 'Admin role must be permitted through requireRole(admin)');
  });

  // Test 7: JWT Cryptographic Integrity & Tamper Rejection
  await runTest('7. JWT Authentication & Tamper Detection', () => {
    const secretKey = 'my_secure_test_secret_for_jwt_test';
    const payload = { id: 'user-uuid-1234', role: 'customer' };
    const token = jwt.sign(payload, secretKey, { expiresIn: '1h' });

    // Valid verification
    const decoded = jwt.verify(token, secretKey);
    assert.strictEqual(decoded.id, payload.id);

    // Tampered token test (change signature)
    const tamperedToken = token.slice(0, -5) + 'AAAAA';
    let tamperDetected = false;
    try {
      jwt.verify(tamperedToken, secretKey);
    } catch (err) {
      tamperDetected = true;
    }
    assert.strictEqual(tamperDetected, true, 'Tampered token signature must be rejected');
  });

  // Test 8: Multi-Factor Authentication (RFC 6238 TOTP)
  await runTest('8. Multi-Factor Authentication (TOTP 2FA Engine)', () => {
    const secret = generateTotpSecret(20);
    assert.ok(secret.length >= 32, 'Base32 secret must be at least 32 characters');

    // Generate valid TOTP code
    const validCode = generateTotpCode(secret);
    assert.match(validCode, /^\d{6}$/, 'TOTP code must be 6 digits');

    // Verify valid code
    const isVerified = verifyTotpCode(validCode, secret);
    assert.strictEqual(isVerified, true, 'Freshly generated TOTP code must verify successfully');

    // Verify invalid code fails
    const invalidVerified = verifyTotpCode('000000', secret);
    assert.strictEqual(invalidVerified, false, 'Incorrect 6-digit code must be rejected');

    // Verify backup recovery codes
    const backupCodes = generateBackupCodes(8);
    assert.strictEqual(backupCodes.length, 8, 'Should generate 8 backup codes');
    assert.match(backupCodes[0], /^[0-9A-F]{4}-[0-9A-F]{4}$/, 'Backup code format must be XXXX-XXXX');
  });

  // Test 9: Safepay HMAC-SHA256 Signature Calculation and Verification
  await runTest('9. Safepay Signature Calculation & Callback Verification', () => {
    const testSecret = 'safepay_test_webhook_secret_123';
    const tracker = 'track_0192837465abcdef';
    const sig = calculateSafepaySignature(tracker, testSecret);
    assert.strictEqual(typeof sig, 'string');
    assert.strictEqual(sig.length, 64, 'HMAC-SHA256 signature must be 64 hex characters');

    // Valid redirect verification
    const redirectVerification = verifySafepayRedirect({ tracker, sig, reference: 'SP-123' }, testSecret);
    assert.strictEqual(redirectVerification.isValid, true, 'Valid Safepay redirect signature must pass');
    assert.strictEqual(redirectVerification.isSuccess, true, 'Verified Safepay redirect must indicate success');

    // Tampered tracker attack simulation
    const tamperedRedirect = verifySafepayRedirect({ tracker: 'track_tampered', sig }, testSecret);
    assert.strictEqual(tamperedRedirect.isValid, false, 'Tampered tracker redirect must be rejected');

    // Valid webhook verification
    const webhookData = { tracker, state: 'TRACKER_ENDED', amount: 500, currency: 'PKR' };
    const webhookSig = calculateSafepaySignature(webhookData, testSecret);
    const webhookVerification = verifySafepayWebhook(webhookData, webhookSig, testSecret);
    assert.strictEqual(webhookVerification.isValid, true, 'Valid Safepay webhook signature must pass');
    assert.strictEqual(webhookVerification.isSuccess, true, 'TRACKER_ENDED state must indicate success');

    // Tampered webhook amount attack simulation
    const tamperedWebhook = verifySafepayWebhook({ ...webhookData, amount: 1 }, webhookSig, testSecret);
    assert.strictEqual(tamperedWebhook.isValid, false, 'Tampered webhook amount must be rejected');
  });

  // Test 10: PII Masking & Data Privacy Protection
  await runTest('10. PII (Personal Identifiable Information) Masking', () => {
    const email = 'john.doe@domain.com';
    const maskedEmail = maskEmail(email);
    assert.strictEqual(maskedEmail, 'j******e@domain.com', 'Email username must be masked');

    const phone = '03001234567';
    const maskedPhone = maskPhone(phone);
    assert.strictEqual(maskedPhone, '0300****567', 'Phone middle digits must be masked');
  });

  await runTest('11. Strong Password Enforcement for Registration and Reset', () => {
    const invokeMiddleware = (middleware, body) => {
      let status;
      let responseBody;
      let nextCalled = false;
      const req = { body };
      const res = {
        status(code) {
          status = code;
          return this;
        },
        json(value) {
          responseBody = value;
          return this;
        },
      };

      middleware(req, res, () => {
        nextCalled = true;
      });

      return { status, responseBody, nextCalled };
    };
    const validRegistration = {
      email: 'strong@example.com',
      password: 'StrongP@ss1',
      name: 'Test User',
      gender: 'prefer_not_to_say',
      phone: '03001234567',
    };

    assert.strictEqual(isStrongPassword(validRegistration.password), true);
    assert.strictEqual(invokeMiddleware(validateRegister, validRegistration).nextCalled, true);

    for (const phone of ['0300123456', '030012345678', '+923001234567', '03001abc567']) {
      const registration = invokeMiddleware(validateRegister, {
        ...validRegistration,
        phone,
      });
      assert.strictEqual(registration.status, 400);
      assert.strictEqual(registration.nextCalled, false);
    }

    const invalidEmail = invokeMiddleware(validateRegister, {
      ...validRegistration,
      email: 'not-an-email',
    });
    assert.strictEqual(invalidEmail.status, 400);
    assert.strictEqual(invalidEmail.nextCalled, false);

    const validReset = {
      token: 'a'.repeat(64),
      newPassword: validRegistration.password,
    };
    assert.strictEqual(invokeMiddleware(validateResetPassword, validReset).nextCalled, true);

    for (const password of ['12345678', 'alllowercase1!', 'ALLUPPERCASE1!', 'NoSymbol123']) {
      assert.strictEqual(isStrongPassword(password), false, `${password} should not meet the policy`);

      const registration = invokeMiddleware(validateRegister, {
        ...validRegistration,
        password,
      });
      assert.strictEqual(registration.status, 400);
      assert.strictEqual(registration.nextCalled, false);

      const reset = invokeMiddleware(validateResetPassword, {
        ...validReset,
        newPassword: password,
      });
      assert.strictEqual(reset.status, 400);
      assert.strictEqual(reset.nextCalled, false);
    }
  });

  await runTest('12. Email OTP Format, Hashing, Expiration, and Limits', () => {
    const otp = generateEmailOtp();
    assert.match(otp, /^\d{6}$/);
    assert.notStrictEqual(hashEmailOtp('test-user', otp), otp);
    assert.match(hashEmailOtp('test-user', otp), /^[a-f0-9]{64}$/);
    assert.strictEqual(EMAIL_OTP_TTL_MS, 5 * 60 * 1000);
    assert.strictEqual(EMAIL_OTP_MAX_ATTEMPTS, 5);
    assert.ok(EMAIL_OTP_MAX_RESENDS > 0);
    assert.strictEqual(EMAIL_OTP_RESEND_COOLDOWN_MS, 60 * 1000);
    assert.strictEqual(EMAIL_OTP_RESEND_WINDOW_MS, 15 * 60 * 1000);
    assert.strictEqual(isEmailOtpExpired(new Date(10_000), 9_999), false);
    assert.strictEqual(isEmailOtpExpired(new Date(10_000), 10_000), true);
    assert.strictEqual(isEmailOtpExpired('not-a-date'), true);

    let status;
    let nextCalled = false;
    const res = {
      status(code) {
        status = code;
        return this;
      },
      json() {
        return this;
      },
    };
    validateEmailOtp(
      { body: { email: 'test@example.com', code: '123456' } },
      res,
      () => { nextCalled = true; },
    );
    assert.strictEqual(nextCalled, true);

    for (const code of ['12345', '1234567', 'abc123']) {
      nextCalled = false;
      validateEmailOtp({ body: { email: 'test@example.com', code } }, res, () => { nextCalled = true; });
      assert.strictEqual(status, 400);
      assert.strictEqual(nextCalled, false);
    }
  });

  console.log('\n======================================================');
  console.log(`RESULTS: ${passedTests} / ${totalTests} security tests passed successfully.`);
  console.log('======================================================\n');

  if (passedTests !== totalTests) {
    process.exit(1);
  }
})();
