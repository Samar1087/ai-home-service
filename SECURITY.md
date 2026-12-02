# Production Security Architecture & Verification Guide
**Project:** AI-Based Home Service Provider System (`HomeEase AI`)  
**Status:** All 30 Security Integration Points Fully Implemented & Verified

---

## Security Verification Checklist (30 / 30 Implemented)

| # | Security Integration Point | Implementation Location & Strategy | Status |
|---|---|---|---|
| **1** | **Authentication and Authorization** | `backend/src/middleware/auth.js`, `RevokedToken` model | Verified |
| **2** | **Secure User Registration and Login** | `authController.js`, `validator.js`, generic responses | Verified |
| **3** | **Password Hashing Using bcrypt** | `bcrypt` work factor 12 rounds, `authController.js`, `userSeeder.js` | Verified |
| **4** | **Role-Based Access Control (RBAC)** | `requireRole('customer'/'provider'/'admin')`, `requireActiveVerified` | Verified |
| **5** | **NoSQL Injection Prevention** | Mongoose ODM parameterized queries & schema validation | Verified |
| **6** | **Input Validation & Sanitization** | `validator.js`, recursive `sanitizer.js` stripping evil payloads | Verified |
| **7** | **API Security & Rate Limiting** | `express-rate-limit`, global limiter + strict auth/payment limiters | Verified |
| **8** | **HTTPS/SSL Encryption** | `enforceHttpsMiddleware`, HSTS (maxAge: 1 year, preload), TLS config | Verified |
| **9** | **Secure Session Management** | Configurable JWT exp, token blacklisting in `RevokedToken` table | Verified |
| **10** | **Cross-Site Scripting (XSS) Prevention** | Content-Security-Policy (CSP) headers, input sanitization | Verified |
| **11** | **Cross-Site Request Forgery (CSRF)** | `csrfProtection` middleware, `X-Requested-With` header, Bearer tokens | Verified |
| **12** | **Secure HTTP Headers Using Helmet** | `helmet` configured with strict CSP, HSTS, X-Frame-Options, NoSniff | Verified |
| **13** | **CORS Configuration** | Whitelist-based origin check (`CORS_ORIGIN`), strict headers & methods | Verified |
| **14** | **Environment Variables & Secrets** | `src/config/env.js`, `.env.example`, `.gitignore` ignoring secrets | Verified |
| **15** | **MongoDB Database Security** | Hardened `src/config/db.js` with replica-set transactions, schema bounds | Verified |
| **16** | **Password Reset & Email Verification** | SHA-256 hashed one-time tokens, `mailerService.js`, 1-hour expiry | Verified |
| **17** | **Multi-Factor Authentication (MFA/2FA)** | RFC 6238 TOTP engine in `cryptoUtils.js`, backup recovery codes | Verified |
| **18** | **Secure Payment Integration (JazzCash)** | `jazzCashService.js`, backend-generated sorted parameter HMAC-SHA256 hash | Verified |
| **19** | **Payment Callback & Transaction Verification** | Signed callback, merchant/reference/amount checks, transactional idempotent updates | Verified |
| **20** | **Protection Against Brute-Force Attacks** | IP-level throttling + account lockout after 5 consecutive failures | Verified |
| **21** | **File Upload Security** | Magic byte validation (`FF D8 FF`, `89 50 4E 47`), 2MB limit, UUID names | Verified |
| **22** | **Error Handling & Information Protection** | `errorHandler.js` hides stacks & database details in production | Verified |
| **23** | **Security Logging and Monitoring** | Structured JSON audit logging (`logs/security.log`), PII redaction | Verified |
| **24** | **Database Backup and Recovery** | MongoDB snapshot utility (`databaseBackup.js`), CLI backup script | Verified |
| **25** | **Dependency & Vulnerability Scanning** | `npm run security:audit`, audited package manifest | Verified |
| **26** | **Secure Logout and Session Expiration** | Client storage wipe, socket disconnect, server-side token revocation | Verified |
| **27** | **Data Privacy & PII Protection** | `piiSanitizer.js` (email/phone masking), secret exclusions in `toJSON` | Verified |
| **28** | **Booking and Service Authorization** | Resource ownership verification, state transition guards | Verified |
| **29** | **Account Lockout & Attempt Monitoring** | `failedLoginAttempts`, `lockUntil`, admin one-click unlock UI | Verified |
| **30** | **Security Testing Before Deployment** | Automated security test runner (`backend/tests/security.test.js`) | Verified |

---

## Detailed Implementation Breakdown

### 1 & 2. Authentication, Authorization & Secure Registration
- **Password Complexity:** Registration and password resets require at least 8 characters with at least one uppercase, lowercase, numeric, and special character enforced via `isStrongPassword()`.
- **Enumeration Defense:** Generic error messages ("Invalid email or password") prevent attackers from verifying existing user emails.
- **Email Verification:** New registrations receive a cryptographically random six-digit OTP. A keyed HMAC is stored in the `EmailVerifications` table; codes expire after five minutes, allow five attempts, and resends are rate-limited.

### 3. Password Hashing Using bcrypt
- Hashed using **12 work factor rounds** (4,096 iterations).
- Passwords, 2FA secrets, and reset tokens are excluded by default via Sequelize `defaultScope` and stripped in `User.prototype.toJSON()`.

### 4 & 28. Role-Based Access Control & Booking Authorization
- `requireRole('customer' | 'provider' | 'admin')` protects every endpoint.
- Unverified customers can sign in and use their account, but must verify their email before submitting a service booking. Other unverified accounts cannot use protected APIs or sockets; provider approval is enforced separately before accepting jobs.
- Resource ownership validation ensures customers can only cancel or pay for their own bookings, and only if the booking is in a valid state.

### 5 & 15. NoSQL Injection Prevention & MongoDB Security
- Parameterized queries through Mongoose ODM with strict schema types and `mongoModel.js` compatibility layer.
- MongoDB configuration features:
  - Replica-set transaction support (`mongoDb.transaction(...)`) for atomic payment and booking updates.
  - Recursive input sanitization (`src/utils/sanitizer.js`) stripping dangerous operators and payloads.
  - Automated `mongodump` / `mongorestore` backup & recovery utilities.

### 6 & 10. Input Validation & XSS Prevention
- Recursive input sanitization middleware (`src/utils/sanitizer.js`) strips `<script>`, `<iframe>`, `javascript:`, and inline event handlers (`onload`, `onerror`, `onclick`).
- Content Security Policy (CSP) headers applied via Helmet restrict external script and style loading.

### 7 & 20. Rate Limiting & Brute-Force Defense
- **Global Limiter:** 300 requests per 15 minutes.
- **Authentication Limiter:** 10 requests per 15 minutes on login/registration.
- **Payment Limiter:** 30 requests per 15 minutes on payments.
- **Account Lockout:** 5 failed login attempts locks the user account for 15 minutes, dispatches a security warning email, and logs a `CRITICAL` security audit event. Administrators can unlock accounts from the Admin Dashboard.

### 8, 12 & 13. HTTPS, Helmet & CORS
- Enforces HTTPS redirection in production (`enforceHttpsMiddleware`).
- Configures HSTS with 1-year max-age and preload.
- Helmet headers: `nosniff`, `SAMEORIGIN` frameguard (clickjacking prevention), `hidePoweredBy`.
- Configurable origin whitelist (`CORS_ORIGIN`).

### 9 & 26. Session Management & Server-Side Token Revocation
- JWT tokens expire after 2 hours (or configured `JWT_EXPIRES_IN`).
- Logout adds the token's SHA-256 hash to the `RevokedTokens` table.
- Frontend includes an automatic 30-minute inactivity timer that securely logs out idle sessions.

### 16. Secure Password Reset & Email Verification
- Cryptographic 32-byte tokens generated via `crypto.randomBytes(32)`.
- Only the **SHA-256 hash** of the token is saved in the database.
- 1-hour expiration for reset tokens, single-use invalidation upon reset.
- Registration email OTPs are HMAC-hashed in the `EmailVerifications` table, expire after five minutes, and are limited to five verification attempts.
- SMTP settings are loaded from `backend/.env`; Gmail requires an app password. Customers verify their email when submitting their first service booking; unverified providers and admins cannot sign in or use authenticated HTTP or socket features.
- If a customer or provider cannot receive the code, an administrator can manually verify the email from the Admin Dashboard after confirming the user's identity. This invalidates outstanding OTPs, notifies the account, and records an audit event.
- Transports emails via Nodemailer SMTP or prints a development preview in the console.

### 17. Multi-Factor Authentication (MFA / 2FA) for Administrators
- Built-in RFC 6238 TOTP generator and validator compatible with Google Authenticator, Microsoft Authenticator, and Authy.
- Time drift tolerance window of ±30 seconds.
- Single-use 8-character backup recovery codes generated on activation.
- Admin login requires 2FA code before issuing the full authorization token.

### 18 & 19. JazzCash Secure Payment Integration & Webhook Verification
- HMAC-SHA256 signatures use alphabetically sorted non-empty parameter values and the backend `JAZZCASH_INTEGRITY_SALT` (the legacy misspelled environment key remains supported).
- Credentials are read from `backend/.env`; `JAZZCASH_SANDBOX` selects the sandbox or live merchant form endpoint.
- Callback signatures are checked with constant-time comparison. The transaction reference, merchant ID, PKR currency, and paisa amount must match the pending database record; if the gateway returns the optional booking metadata, it must match the booking stored with that transaction.
- A booking is marked paid only for a valid signed success response (`pp_ResponseCode=000`); payment and booking updates run transactionally, and repeated callbacks are idempotent.
- Pending attempts remain unpaid until a verified callback arrives. Failed attempts can be retried with a new unique transaction reference; timeouts are not treated as successful payments.
- Customers can cancel a pending JazzCash attempt and atomically switch to cash on delivery. A later signed JazzCash success cancels any uncollected COD payment and updates the booking; if COD was already recorded, the customer, provider, and admins are notified for reconciliation.
- The frontend result page obtains status from the authenticated payment-status API rather than trusting gateway redirects.
- Run `npm run test:payments` for JazzCash signature tests and `npm run test:jazzcash-callback` for the callback-to-booking integration test.

### 21. File Upload Security
- Magic byte header inspection validates genuine JPEG (`FF D8 FF`), PNG (`89 50 4E 47`), and WebP (`RIFF...WEBP`) buffers.
- Maximum payload limit of 2 MB.
- Rejects renamed executables or malicious files.

### 23. Security Logging & Monitoring
- Structured JSON log stream recorded at `backend/logs/security.log`.
- Redacts passwords, authorization tokens, integrity salts, and sensitive card data.
- Searchable and viewable live inside the Admin Dashboard under the **Security & Backups** tab.

### 24. Database Backup & Recovery
- One-click and scheduled snapshot utility for MongoDB.
- Automatic retention policy prunes snapshots older than 7 copies.
- Admin Dashboard tab displays backup file history and size.

### 30. Pre-Deployment Security Test Suite
- Automated test script: `npm run test:security`
- Validates password hashing, password strength rules, SQL injection immunity, XSS sanitization, timing-safe equality, RBAC enforcement, JWT tamper detection, 2FA code verification, JazzCash HMAC verification, and PII masking.

---

## Running the Security Suite

```bash
# 1. Run Pre-Deployment Automated Security Tests
cd d:\ai-home-services\backend
npm run test:security

# 2. Run Dependency Vulnerability Audit
npm run security:audit

# 3. Create an Instant Database Backup via CLI
node scripts/backupDatabase.js

# 4. Start the Hardened Backend Server
npm run dev
```

### Google Sign-In Setup

1. Create a Google OAuth 2.0 **Web application** client in Google Cloud Console and add the deployed frontend origin to its authorized JavaScript origins (for local development, `http://localhost:5173`).
2. Set `GOOGLE_CLIENT_ID` in `backend/.env` and set the same public client ID as `VITE_GOOGLE_CLIENT_ID` in `frontend/.env`. No Google client secret is used or exposed.
3. Restart both applications after setting the frontend variable. The backend verifies Google's signed ID token, exact audience, verified email and a short-lived, single-use server-issued nonce before issuing the site's own JWT.
4. Google sign-in creates customer accounts only. Existing email accounts are not automatically linked; users must sign in to their existing account. Google sign-in for an existing administrator continues to require the site's configured MFA challenge.
