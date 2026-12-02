import express from 'express';
import {
  processPayment,
  handleJazzCashCallback,
  getPaymentStatus,
  getPaymentHistory,
  refundPayment,
  cancelPendingJazzCashAndSelectCod,
} from '../controllers/paymentController.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';
import { paymentLimiter } from '../middleware/rateLimiter.js';
import { validatePayment } from '../middleware/validator.js';

const router = express.Router();

// JazzCash IPN callback / return URL (public webhook endpoint protected by rate limiter & HMAC verification)
router.post('/jazzcash/callback', paymentLimiter, handleJazzCashCallback);
router.get('/jazzcash/callback', paymentLimiter, handleJazzCashCallback);

// Authenticated Payment Endpoints
router.post('/', paymentLimiter, authenticateToken, requireRole('customer', 'admin'), validatePayment, processPayment);
router.post('/jazzcash/:txnRefNo/cancel', paymentLimiter, authenticateToken, requireRole('customer'), cancelPendingJazzCashAndSelectCod);
router.get('/:txnRefNo/status', authenticateToken, getPaymentStatus);
router.get('/history', authenticateToken, getPaymentHistory);
router.post('/:id/refund', paymentLimiter, authenticateToken, requireRole('admin'), refundPayment);

export default router;
