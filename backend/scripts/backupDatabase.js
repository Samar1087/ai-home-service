import { createDatabaseBackup } from '../src/utils/databaseBackup.js';

console.log('Initiating database backup...');
createDatabaseBackup('cli_scheduled_task')
  .then((res) => {
    console.log(`Backup completed successfully: ${res.fileName} (${res.sizeBytes} bytes)`);
    process.exit(0);
  })
  .catch((err) => {
    console.error('Database backup failed:', err);
    process.exit(1);
  });
