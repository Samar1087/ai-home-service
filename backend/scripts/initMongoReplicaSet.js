import 'dotenv/config';
import mongoose from 'mongoose';

const uri = process.env.MONGODB_ADMIN_URI || 'mongodb://127.0.0.1:27017/admin?directConnection=true';
const replicaSetName = 'rs0';

try {
  await mongoose.connect(uri);
  const admin = mongoose.connection.db.admin();
  let hello = await admin.command({ hello: 1 });

  if (hello.setName && hello.setName !== replicaSetName) {
    throw new Error(`MongoDB is already configured with replica set "${hello.setName}", not "${replicaSetName}".`);
  }

  if (!hello.setName) {
    await admin.command({
      replSetInitiate: {
        _id: replicaSetName,
        members: [{ _id: 0, host: '127.0.0.1:27017' }],
      },
    });
  }

  const deadline = Date.now() + 30_000;
  while (!hello.isWritablePrimary && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    hello = await admin.command({ hello: 1 });
  }
  if (!hello.isWritablePrimary) {
    throw new Error('MongoDB replica set did not elect a primary within 30 seconds.');
  }

  console.log(`MongoDB replica set "${replicaSetName}" is ready.`);
} finally {
  await mongoose.disconnect();
}
