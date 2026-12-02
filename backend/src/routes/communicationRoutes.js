import express from 'express';
import {
  createBookingMessage,
  createComplaint,
  getAdminComplaints,
  getBookingMessages,
  getUnreadChatCount,
  getMyComplaints,
  hideBookingChat,
  markBookingChatRead,
  updateComplaint,
} from '../controllers/communicationController.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';

const router = express.Router();

router.get('/unread', authenticateToken, requireRole('customer', 'provider'), getUnreadChatCount);
router.put('/bookings/:bookingId/read', authenticateToken, requireRole('customer', 'provider'), markBookingChatRead);
router.delete('/bookings/:bookingId', authenticateToken, requireRole('customer', 'provider'), hideBookingChat);
router.get('/bookings/:bookingId/messages', authenticateToken, requireRole('customer', 'provider'), getBookingMessages);
router.post('/bookings/:bookingId/messages', authenticateToken, requireRole('customer', 'provider'), createBookingMessage);
router.get('/mine', authenticateToken, requireRole('customer', 'provider'), getMyComplaints);
router.post('/', authenticateToken, requireRole('customer', 'provider'), createComplaint);
router.get('/admin', authenticateToken, requireRole('admin'), getAdminComplaints);
router.patch('/admin/:complaintId', authenticateToken, requireRole('admin'), updateComplaint);

export default router;
