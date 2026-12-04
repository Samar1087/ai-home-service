import express from 'express';
import {
  processPayment,
  handleSafepayCallback,
  getPaymentStatus,
  getPaymentHistory,
  refundPayment,
  cancelPendingSafepayAndSelectCod,
} from '../controllers/paymentController.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';
import { paymentLimiter } from '../middleware/rateLimiter.js';
import { validatePayment } from '../middleware/validator.js';

const router = express.Router();

// Safepay webhook / return URL (public endpoint protected by rate limiter & HMAC signature verification)
router.post('/safepay/callback', paymentLimiter, handleSafepayCallback);
router.get('/safepay/callback', paymentLimiter, handleSafepayCallback);

// Authenticated Payment Endpoints
router.post('/', paymentLimiter, authenticateToken, requireRole('customer', 'admin'), validatePayment, processPayment);
router.post('/safepay/:txnRefNo/cancel', paymentLimiter, authenticateToken, requireRole('customer'), cancelPendingSafepayAndSelectCod);
router.get('/:txnRefNo/status', authenticateToken, getPaymentStatus);
router.get('/history', authenticateToken, getPaymentHistory);
router.post('/:id/refund', paymentLimiter, authenticateToken, requireRole('admin'), refundPayment);

export default router;
