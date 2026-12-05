import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

process.env.NODE_ENV = 'test';
process.env.CRON_SECRET = 'vercel-cron-test-secret';

const { default: app } = await import('../src/app.js');
const { initSocket } = await import('../src/config/socket.js');

test('rematch cron endpoint rejects requests without the Vercel bearer secret', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/cron/rematch`);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { success: false, message: 'Unauthorized.' });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('Vercel Socket.IO startup requires Redis for cross-instance events', async () => {
  process.env.VERCEL = '1';
  try {
    await assert.rejects(
      initSocket(http.createServer()),
      /REDIS_URL must be configured on Vercel/,
    );
  } finally {
    delete process.env.VERCEL;
  }
});
