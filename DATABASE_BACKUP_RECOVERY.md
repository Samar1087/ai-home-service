# Database Backup & Recovery

The backend uses MongoDB. Configure MongoDB Community as a replica set before using backup or transaction-dependent features; see [MongoDB setup](./MONGODB_SETUP.md).

## Create a backup

The admin dashboard's **Create Instant Backup** action uses MongoDB Database Tools (`mongodump`) to create a compressed archive in `backend/backups`. Keep the tools installed and available on `PATH`.

To create a backup manually from the backend directory:

```powershell
node scripts/backupDatabase.js
```

Only the seven newest MongoDB archive backups are retained.

## Restore a backup

Stop the backend and take a separate copy of the current data before restoring. Then run:

```powershell
mongorestore --uri="mongodb://127.0.0.1:27017/ai_home_services?replicaSet=rs0" --archive="D:\ai-home-services\backend\backups\<backup-file>.archive.gz" --gzip
```

By default, restore merges documents. Add `--drop` only when intentionally replacing destination collections. Restart the backend after confirming the restore completed successfully.
