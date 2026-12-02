import express from 'express';
import {
  getAdminAnalytics,
  getPendingProviders,
  verifyProvider,
  getAllUsers,
  verifyUserEmail,
  updateUserStatus,
  removeUser,
  updateAdminBooking,
  generateAdmin2FA,
  enableAdmin2FA,
  disableAdmin2FA,
  unlockUser,
  triggerDatabaseBackup,
  getDatabaseBackups,
  restoreDatabaseBackupEndpoint,
  getSecurityAuditLogs,
} from '../controllers/adminController.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';
import { sensitiveOpLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

// All routes require authentication & admin role
router.use(authenticateToken, requireRole('admin'));

router.get('/analytics', getAdminAnalytics);
router.get('/pending-providers', getPendingProviders);
router.post('/verify-provider', verifyProvider);
router.get('/users', getAllUsers);
router.post('/users/:userId/verify-email', sensitiveOpLimiter, verifyUserEmail);
router.post('/user-status', updateUserStatus);
router.delete('/users/:userId', removeUser);
router.post('/users/:userId/unlock', unlockUser);
router.put('/bookings/:bookingId', updateAdminBooking);

// Administrator MFA Management
router.post('/mfa/generate', sensitiveOpLimiter, generateAdmin2FA);
router.post('/mfa/enable', sensitiveOpLimiter, enableAdmin2FA);
router.post('/mfa/disable', sensitiveOpLimiter, disableAdmin2FA);

// Database Backup & Recovery
router.post('/database/backup', sensitiveOpLimiter, triggerDatabaseBackup);
router.get('/database/backups', getDatabaseBackups);
router.post('/database/restore', sensitiveOpLimiter, restoreDatabaseBackupEndpoint);

// Security Audit Logs
router.get('/security/logs', getSecurityAuditLogs);

export default router;
