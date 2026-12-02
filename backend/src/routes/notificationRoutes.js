import express from 'express';
import { getNotifications, markNotificationAsRead, markNotificationsAsRead } from '../controllers/notificationController.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

router.get('/', authenticateToken, getNotifications);
router.put('/:id/read', authenticateToken, markNotificationAsRead);
router.put('/mark-read', authenticateToken, markNotificationsAsRead);

export default router;
