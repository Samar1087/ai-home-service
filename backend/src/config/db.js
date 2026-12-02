import mongoose from 'mongoose';
import env from './env.js';

const mongoDb = {
  async connect() {
    if (!env.MONGODB_URI) {
      throw new Error('MONGODB_URI must be configured before starting the backend.');
    }
    await mongoose.connect(env.MONGODB_URI);
  },
  async transaction(callback) {
    const session = await mongoose.startSession();
    let result;
    try {
      await session.withTransaction(async () => {
        result = await callback(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  },
  async close() {
    await mongoose.disconnect();
  },
};

export default mongoDb;
