import express from 'express';
import { timingSafeEqual } from 'crypto';
import routes from './routes/index.js';
import mongoDb from './config/db.js';
import env from './config/env.js';
import { seedDefaultServices } from './controllers/serviceController.js';
import { seedDefaultUsers } from './config/userSeeder.js';
import {
  helmetMiddleware,
  corsMiddleware,
  enforceHttpsMiddleware,
  csrfProtection,
} from './middleware/securityHeaders.js';
import { globalLimiter } from './middleware/rateLimiter.js';
import { sanitizeMiddleware } from './utils/sanitizer.js';
import { notFoundHandler, globalErrorHandler } from './middleware/errorHandler.js';
import * as models from './models/index.js';
import { rematchPendingBookings } from './controllers/bookingController.js';

const app = express();

app.set('trust proxy', 1);
app.use(enforceHttpsMiddleware);
app.use(helmetMiddleware);
app.use(corsMiddleware);
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));
app.use(sanitizeMiddleware);
app.use(csrfProtection);

app.get('/', (req, res) => {
  res.json({
    status: 'active',
    service: 'AI Home Services API',
    version: '1.0.0',
    security: 'hardened',
  });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'active', service: 'AI Home Services API' });
});

app.get('/api/cron/rematch', async (req, res, next) => {
  if (!env.CRON_SECRET) {
    return res.status(503).json({ success: false, message: 'CRON_SECRET is not configured.' });
  }

  const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  const supplied = Buffer.from(req.get('authorization') || '');
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return res.status(401).json({ success: false, message: 'Unauthorized.' });
  }

  try {
    const matchedCount = await rematchPendingBookings();
    return res.json({ success: true, matchedCount });
  } catch (error) {
    return next(error);
  }
});

app.use('/api', globalLimiter, routes);
app.use(notFoundHandler);
app.use(globalErrorHandler);

let databaseInitialization;

const initializeDatabaseOnce = async () => {
  await mongoDb.connect();
  console.log('Connection to MongoDB successful.');

  try {
    const reviewIndexes = await models.Review.collection.indexes();
    const legacyBookingIdx = reviewIndexes.find((idx) => idx.name === 'bookingId_1' && idx.unique);
    if (legacyBookingIdx) {
      await models.Review.collection.dropIndex('bookingId_1');
      console.log('Dropped legacy unique index bookingId_1 on reviews collection.');
    }
    await models.Review.updateMany(
      { reviewerRole: { $exists: false } },
      { $set: { reviewerRole: 'customer' } },
    );
  } catch (indexErr) {
    if (indexErr.codeName !== 'NamespaceNotFound') {
      console.warn('Review index migration note:', indexErr.message);
    }
  }

  await Promise.all(Object.values(models).map((model) => model.init()));
  await Promise.all([
    seedDefaultServices(),
    seedDefaultUsers(),
  ]);
};

export const initializeDatabase = () => {
  if (!databaseInitialization) {
    databaseInitialization = initializeDatabaseOnce().catch((error) => {
      databaseInitialization = null;
      throw error;
    });
  }
  return databaseInitialization;
};

export default app;
