import express from 'express';
import {
  submitReview,
  updateReview,
  deleteReview,
  getProviderReviews,
  getBookingReviews,
} from '../controllers/reviewController.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';

const router = express.Router();

router.post('/', authenticateToken, requireRole('customer', 'provider'), submitReview);
router.put('/:reviewId', authenticateToken, requireRole('customer', 'provider', 'admin'), updateReview);
router.delete('/:reviewId', authenticateToken, requireRole('customer', 'provider', 'admin'), deleteReview);
router.get('/provider/:providerId', getProviderReviews);
router.get('/booking/:bookingId', authenticateToken, getBookingReviews);

export default router;
