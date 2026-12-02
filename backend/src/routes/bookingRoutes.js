import express from 'express';
import {
  createBooking,
  createBatchBookings,
  getNearbyProviders,
  getBookings,
  getBookingById,
  acceptBooking,
  rejectBooking,
  startJourney,
  startWork,
  completeWork,
  confirmCashPayment,
  cancelBooking,
  rescheduleBooking,
  submitProviderQuote,
  approveProviderQuote,
} from '../controllers/bookingController.js';
import { authenticateToken, requireRole, requireActiveVerified, requireEmailVerified } from '../middleware/auth.js';
import { validateBookingCreate } from '../middleware/validator.js';

const router = express.Router();

router.post('/', authenticateToken, requireRole('customer', 'admin'), requireEmailVerified, validateBookingCreate, createBooking);
router.post('/batch', authenticateToken, requireRole('customer', 'admin'), requireEmailVerified, createBatchBookings);
router.get('/services/:serviceId/providers', authenticateToken, requireRole('customer', 'admin'), getNearbyProviders);
router.get('/', authenticateToken, getBookings);
router.get('/:id', authenticateToken, getBookingById);
router.put('/:id/quote', authenticateToken, requireRole('provider'), requireActiveVerified, submitProviderQuote);
router.put('/:id/quote/approve', authenticateToken, requireRole('customer'), approveProviderQuote);

// Provider action lifecycles (Must be authenticated, verified, and role provider)
router.put('/:id/accept', authenticateToken, requireRole('provider'), requireActiveVerified, acceptBooking);
router.put('/:id/reject', authenticateToken, requireRole('provider'), requireActiveVerified, rejectBooking);
router.put('/:id/start-journey', authenticateToken, requireRole('provider'), requireActiveVerified, startJourney);
router.put('/:id/start-work', authenticateToken, requireRole('provider'), requireActiveVerified, startWork);
router.put('/:id/complete', authenticateToken, requireRole('provider'), requireActiveVerified, completeWork);
router.put('/:id/confirm-cash-payment', authenticateToken, requireRole('provider'), requireActiveVerified, confirmCashPayment);

// Cancellation & Rescheduling
router.put('/:id/cancel', authenticateToken, cancelBooking);
router.put('/:id/reschedule', authenticateToken, rescheduleBooking);

export default router;
