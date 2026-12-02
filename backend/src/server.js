import http from 'http';
import app, { initializeDatabase } from './app.js';
import { initSocket } from './config/socket.js';
import mongoDb from './config/db.js';
import env from './config/env.js';
import { logSecurityEvent } from './utils/securityLogger.js';
import { rematchPendingBookings } from './controllers/bookingController.js';

// Global Process Security & Exception Guards
process.on('uncaughtException', (error) => {
  console.error('[FATAL UNCAUGHT EXCEPTION]:', error);
  logSecurityEvent('UNCAUGHT_EXCEPTION', {
    severity: 'CRITICAL',
    action: 'PROCESS_CRASH_GUARD',
    meta: { message: error.message, stack: error.stack },
  });
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[UNHANDLED PROMISE REJECTION]:', reason);
  logSecurityEvent('UNHANDLED_REJECTION', {
    severity: 'CRITICAL',
    action: 'PROMISE_GUARD',
    meta: { reason: String(reason) },
  });
});

const startServer = async () => {
  // Connect to MongoDB and seed required data
  await initializeDatabase();

  // Create Node HTTP Server
  const server = http.createServer(app);

  // Initialize Socket.io listener
  initSocket(server);

  // Bind listener to port
  server.listen(env.PORT, () => {
    console.log(`\n======================================================`);
    console.log(`🛡️  AI Home Services Backend (Hardened Production Suite)`);
    console.log(`🚀  Server running on http://localhost:${env.PORT}`);
    console.log(`🔒  Environment: ${env.NODE_ENV}`);
    console.log('🗄️  Database: MongoDB');
    console.log(`======================================================\n`);
  });

  // Periodically re-match unassigned pending bookings every 60 seconds
  const rematchInterval = setInterval(() => {
    rematchPendingBookings().catch((err) => console.error('Background rematch error:', err));
  }, 60 * 1000);

  // Graceful shutdown
  const handleShutdown = (signal) => {
    console.log(`\nReceived ${signal}. Gracefully shutting down HTTP server...`);
    clearInterval(rematchInterval);
    server.close(async () => {
      console.log('HTTP server terminated cleanly.');
      await mongoDb.close();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));
};

startServer().catch((error) => {
  console.error('Fatal crash on server start:', error);
  process.exit(1);
});
