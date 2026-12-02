import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { OAuth2Client } from 'google-auth-library';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = `mongodb://127.0.0.1:27017/ai_home_services_test_google_${process.pid}_${Date.now()}?directConnection=true&serverSelectionTimeoutMS=5000`;
process.env.JWT_SECRET = 'google-auth-test-secret-with-at-least-32-characters';
process.env.GOOGLE_CLIENT_ID = 'google-auth-test-client-id';

const [
  { default: app, initializeDatabase },
  { User },
  { default: mongoDb },
  { default: env },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/models/index.js'),
  import('../src/config/db.js'),
  import('../src/config/env.js'),
]);

let googleClaims;
OAuth2Client.prototype.verifyIdToken = async ({ idToken, audience }) => {
  assert.equal(audience, process.env.GOOGLE_CLIENT_ID);
  if (idToken !== 'test-google-id-token') throw new Error('Rejected test token');
  return { getPayload: () => googleClaims };
};

const server = app.listen(0, '127.0.0.1');
const originalLog = console.log;
const request = async (method, path, body) => {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'X-Forwarded-For': '198.51.100.25',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
};

try {
  await initializeDatabase();

  const challenge = await request('GET', 'google/nonce');
  assert.equal(challenge.status, 200);
  assert.match(challenge.body.nonce, /^[0-9a-f]{64}$/);
  assert.match(challenge.headers.get('cache-control'), /no-store/);

  googleClaims = {
    sub: 'google-subject-for-test',
    email: 'google-customer@example.com',
    email_verified: true,
    name: 'Google Test Customer',
    nonce: challenge.body.nonce,
  };
  const login = await request('POST', 'google', {
    credential: 'test-google-id-token',
    nonce: challenge.body.nonce,
  });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.email, googleClaims.email);
  assert.equal(login.body.user.role, 'customer');
  assert.equal(login.body.user.isEmailVerified, true);
  assert.equal('password' in login.body.user, false);
  assert.equal(jwt.verify(login.body.token, env.JWT_SECRET).id, login.body.user.id);

  const createdUser = await User.unscoped().findByPk(login.body.user.id);
  assert.equal(createdUser.googleId, googleClaims.sub);
  assert.equal(await bcrypt.compare('test-google-id-token', createdUser.password), false);

  const replay = await request('POST', 'google', {
    credential: 'test-google-id-token',
    nonce: challenge.body.nonce,
  });
  assert.equal(replay.status, 401);

  const mismatchChallenge = await request('GET', 'google/nonce');
  googleClaims = {
    ...googleClaims,
    nonce: 'f'.repeat(64),
  };
  const mismatchedNonce = await request('POST', 'google', {
    credential: 'test-google-id-token',
    nonce: mismatchChallenge.body.nonce,
  });
  assert.equal(mismatchedNonce.status, 401);

  const unverifiedChallenge = await request('GET', 'google/nonce');
  googleClaims = {
    ...googleClaims,
    email: 'unverified@example.com',
    email_verified: false,
    nonce: unverifiedChallenge.body.nonce,
  };
  const unverifiedEmail = await request('POST', 'google', {
    credential: 'test-google-id-token',
    nonce: unverifiedChallenge.body.nonce,
  });
  assert.equal(unverifiedEmail.status, 401);

  const existingUser = await User.create({
    email: 'existing-customer@example.com',
    password: await bcrypt.hash('ExistingPass1!', 4),
    name: 'Existing Customer',
    role: 'customer',
    isEmailVerified: true,
  });
  const linkChallenge = await request('GET', 'google/nonce');
  googleClaims = {
    sub: 'different-google-subject',
    email: existingUser.email,
    email_verified: true,
    name: existingUser.name,
    nonce: linkChallenge.body.nonce,
  };
  const blockedLink = await request('POST', 'google', {
    credential: 'test-google-id-token',
    nonce: linkChallenge.body.nonce,
  });
  assert.equal(blockedLink.status, 409);
  assert.equal((await User.findByPk(existingUser.id)).googleId, null);

  originalLog('Google sign-in checks passed for verified-account creation, app JWT issuance, nonce replay rejection, and account-link protection.');
} finally {
  await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoDb.close();
}
