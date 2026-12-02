import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFile } from 'child_process';
import util from 'util';
import os from 'os';
import env from '../config/env.js';
import { logSecurityEvent } from './securityLogger.js';

const execFileAsync = util.promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BACKUPS_DIR = path.resolve(__dirname, '../../backups');

// Ensure backups folder exists
try {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
} catch (err) {
  console.warn('Could not initialize backups directory:', err.message);
}

/**
 * Creates a timestamped database backup
 * @param {string} triggeredBy Admin email or 'automated_scheduler'
 */
export const createDatabaseBackup = async (triggeredBy = 'system') => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  
  const backupFileName = `backup_mongodb_${timestamp}.archive.gz`;
  const backupFilePath = path.join(BACKUPS_DIR, backupFileName);
  let configDirectory;

  try {
    configDirectory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'homeease-mongodump-'));
    const configPath = path.join(configDirectory, 'mongodump.yml');
    await fs.promises.writeFile(configPath, `uri: ${JSON.stringify(env.MONGODB_URI)}\n`, { mode: 0o600 });
    await execFileAsync('mongodump', [
      `--config=${configPath}`,
      `--archive=${backupFilePath}`,
      '--gzip',
    ]);
    const stats = await fs.promises.stat(backupFilePath);
    logSecurityEvent('DATABASE_BACKUP_CREATED', {
      severity: 'INFO',
      action: 'MONGODB_BACKUP',
      meta: { fileName: backupFileName, sizeBytes: stats.size, triggeredBy },
    });
    await pruneOldBackups(7);
    return { success: true, fileName: backupFileName, path: backupFilePath, sizeBytes: stats.size };
  } catch (error) {
    await fs.promises.rm(backupFilePath, { force: true });
    const errorMessage = error.message.replace(env.MONGODB_URI, '[redacted MongoDB URI]');
    logSecurityEvent('DATABASE_BACKUP_FAILED', {
      severity: 'CRITICAL',
      action: 'MONGODB_BACKUP',
      meta: { error: errorMessage, triggeredBy },
    });
    throw new Error(`MongoDB backup failed: ${errorMessage}`);
  } finally {
    if (configDirectory) {
      await fs.promises.rm(configDirectory, { recursive: true, force: true });
    }
  }
};

/**
 * Retains only the most recent N backups and deletes older files
 */
export const pruneOldBackups = async (maxKeep = 7) => {
  try {
    if (!fs.existsSync(BACKUPS_DIR)) return;
    const files = await fs.promises.readdir(BACKUPS_DIR);
    const backupFiles = [];

    for (const file of files) {
      if (file.startsWith('backup_mongodb_') && file.endsWith('.archive.gz')) {
        const fullPath = path.join(BACKUPS_DIR, file);
        const stats = await fs.promises.stat(fullPath);
        backupFiles.push({ file, fullPath, mtime: stats.mtimeMs });
      }
    }

    backupFiles.sort((a, b) => b.mtime - a.mtime);

    if (backupFiles.length > maxKeep) {
      const toDelete = backupFiles.slice(maxKeep);
      for (const item of toDelete) {
        await fs.promises.unlink(item.fullPath);
        console.log(`Pruned old database backup: ${item.file}`);
      }
    }
  } catch (err) {
    console.warn('Failed to prune old backups:', err.message);
  }
};

/**
 * Lists all existing database backups
 */
export const listDatabaseBackups = async () => {
  try {
    if (!fs.existsSync(BACKUPS_DIR)) return [];
    const files = await fs.promises.readdir(BACKUPS_DIR);
    const list = [];
    for (const file of files) {
      if (file.startsWith('backup_mongodb_') && file.endsWith('.archive.gz')) {
        const fullPath = path.join(BACKUPS_DIR, file);
        const stats = await fs.promises.stat(fullPath);
        list.push({
          fileName: file,
          sizeBytes: stats.size,
          createdAt: stats.birthtime || stats.mtime,
        });
      }
    }
    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  } catch (err) {
    return [];
  }
};

/**
 * Restores a MongoDB archive backup file using mongorestore
 */
export const restoreDatabaseBackup = async (fileName, triggeredBy = 'admin') => {
  if (typeof fileName !== 'string' || !/^backup_mongodb_[\w\-.:TZ]+\.archive\.gz$/.test(fileName)) {
    throw new Error('Invalid backup file name.');
  }

  const backupFilePath = path.resolve(BACKUPS_DIR, fileName);
  if (!backupFilePath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(backupFilePath)) {
    throw new Error('Backup file not found.');
  }

  let configDirectory;
  try {
    configDirectory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'homeease-mongorestore-'));
    const configPath = path.join(configDirectory, 'mongorestore.yml');
    await fs.promises.writeFile(configPath, `uri: ${JSON.stringify(env.MONGODB_URI)}\n`, { mode: 0o600 });
    await execFileAsync('mongorestore', [
      `--config=${configPath}`,
      `--archive=${backupFilePath}`,
      '--gzip',
      '--drop',
    ]);

    logSecurityEvent('DATABASE_BACKUP_RESTORED', {
      severity: 'CRITICAL',
      action: 'MONGODB_RESTORE',
      meta: { fileName, triggeredBy },
    });
    return { success: true, fileName };
  } catch (error) {
    const errorMessage = error.message.replace(env.MONGODB_URI, '[redacted MongoDB URI]');
    logSecurityEvent('DATABASE_RESTORE_FAILED', {
      severity: 'CRITICAL',
      action: 'MONGODB_RESTORE',
      meta: { fileName, error: errorMessage, triggeredBy },
    });
    throw new Error(`MongoDB restore failed: ${errorMessage}`);
  } finally {
    if (configDirectory) {
      await fs.promises.rm(configDirectory, { recursive: true, force: true });
    }
  }
};

export default {
  createDatabaseBackup,
  listDatabaseBackups,
  pruneOldBackups,
  restoreDatabaseBackup,
};
