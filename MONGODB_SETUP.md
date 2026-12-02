# MongoDB Community Server Setup

The backend uses Mongoose and MongoDB.

## 1. Configure MongoDB Community as a single-node replica set

The backend uses multi-document transactions for payment, booking, and authentication operations. A standalone MongoDB server does not support transactions, so configure the local server as a one-member replica set.

1. Stop the MongoDB Windows service from **Services** (usually named `MongoDB`).
2. Open the MongoDB server configuration file, usually:
   `C:\Program Files\MongoDB\Server\<version>\bin\mongod.cfg`
3. Add this top-level YAML section, keeping the indentation:

   ```yaml
   replication:
     replSetName: rs0
   ```

4. Start the MongoDB service again.
5. From the backend directory, initialize the replica set once:

   ```powershell
   npm run mongo:init-replica
   ```

   The command uses `127.0.0.1:27017`. For an authenticated or differently hosted local server, set `MONGODB_ADMIN_URI` to a direct-connection URI before running it. It is safe to run again after initialization.

## 2. Configure and install the backend

In `backend/.env`, set:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/ai_home_services?replicaSet=rs0
```

Then install dependencies and start the backend:

```powershell
cd D:\ai-home-services\backend
npm install
npm run dev
```

The backend creates the MongoDB database and collections when needed and seeds the default service catalog and demo accounts if those collections are empty.

## 3. MongoDB backups

The admin backup action uses `mongodump` from MongoDB Database Tools. Install the Database Tools and ensure `mongodump` is available on `PATH`. Backups are compressed archive files under `backend/backups`.

To restore an archive manually, stop the backend and run:

```powershell
mongorestore --uri="mongodb://127.0.0.1:27017/ai_home_services?replicaSet=rs0" --archive="D:\ai-home-services\backend\backups\<backup-file>.archive.gz" --gzip
```

Take a fresh backup before restoring. The restore command merges data by default; add `--drop` only when intentionally replacing existing collections.
