import { Review, Booking, User } from '../models/index.js';
import { createAndSendNotification } from '../services/notificationService.js';

const recalculateUserRating = async (userId, role) => {
  if (role === 'provider') {
    const allReviews = await Review.findAll({ where: { providerId: userId, reviewerRole: 'customer' } });
    const avg = allReviews.length
      ? parseFloat((allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length).toFixed(1))
      : 5.0;
    const provider = await User.findByPk(userId);
    if (provider) {
      provider.rating = avg;
      await provider.save();
    }
    return avg;
  }

  const allReviews = await Review.findAll({ where: { customerId: userId, reviewerRole: 'provider' } });
  const avg = allReviews.length
    ? parseFloat((allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length).toFixed(1))
    : 5.0;
  const customer = await User.findByPk(userId);
  if (customer) {
    customer.customerRating = avg;
    await customer.save();
  }
  return avg;
};

export const submitReview = async (req, res) => {
  try {
    const { bookingId, rating, comment } = req.body;
    const reviewerId = req.user.id;
    const reviewerRole = req.user.role;

    if (!['customer', 'provider'].includes(reviewerRole)) {
      return res.status(403).json({ message: 'Only customers and providers can submit reviews' });
    }

    const parsedRating = parseInt(rating, 10);
    if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      return res.status(400).json({ message: 'Rating must be an integer between 1 and 5' });
    }

    const booking = await Booking.findByPk(bookingId);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (reviewerRole === 'customer' && booking.customerId !== reviewerId) {
      return res.status(403).json({ message: 'Unauthorized to review this booking' });
    }
    if (reviewerRole === 'provider' && booking.providerId !== reviewerId) {
      return res.status(403).json({ message: 'Unauthorized to review this booking' });
    }

    if (booking.status !== 'completed') {
      return res.status(400).json({ message: 'You can only review completed services' });
    }

    if (!booking.providerId) {
      return res.status(400).json({ message: 'No provider was assigned to this booking to review' });
    }

    const existingReview = await Review.findOne({ where: { bookingId, reviewerRole } });
    if (existingReview) {
      return res.status(400).json({ message: 'You have already submitted a review for this booking' });
    }

    const revieweeId = reviewerRole === 'customer' ? booking.providerId : booking.customerId;

    const review = await Review.create({
      bookingId,
      customerId: booking.customerId,
      providerId: booking.providerId,
      reviewerId,
      revieweeId,
      reviewerRole,
      rating: parsedRating,
      comment: typeof comment === 'string' ? comment.trim().slice(0, 1000) : null,
    });

    const newAverageRating = await recalculateUserRating(
      revieweeId,
      reviewerRole === 'customer' ? 'provider' : 'customer',
    );

    await createAndSendNotification(
      revieweeId,
      'New Review Received',
      `${req.user.name} rated you ${parsedRating} stars: "${review.comment || 'No comment left.'}"`,
      'info',
      { bookingId: booking.id }
    );

    res.status(201).json({
      message: 'Review submitted successfully',
      review,
      newAverageRating,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'You have already submitted a review for this booking' });
    }
    console.error('Submit review error:', error);
    res.status(500).json({ message: 'Failed to submit review', error: error.message });
  }
};

export const updateReview = async (req, res) => {
  try {
    const { reviewId } = req.params;
    const { rating, comment } = req.body;

    const review = await Review.findByPk(reviewId);
    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }

    const ownerId = review.reviewerId || review.customerId;
    if (ownerId !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'You can only edit your own reviews' });
    }

    if (rating !== undefined) {
      const parsedRating = parseInt(rating, 10);
      if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
        return res.status(400).json({ message: 'Rating must be an integer between 1 and 5' });
      }
      review.rating = parsedRating;
    }
    if (comment !== undefined) {
      review.comment = typeof comment === 'string' ? comment.trim().slice(0, 1000) : null;
    }
    review.editedAt = new Date();
    await review.save();

    const targetRole = review.reviewerRole === 'provider' ? 'customer' : 'provider';
    const targetId = targetRole === 'provider' ? review.providerId : review.customerId;
    const newAverageRating = await recalculateUserRating(targetId, targetRole);

    res.json({ message: 'Review updated successfully', review, newAverageRating });
  } catch (error) {
    console.error('Update review error:', error);
    res.status(500).json({ message: 'Failed to update review' });
  }
};

export const deleteReview = async (req, res) => {
  try {
    const { reviewId } = req.params;
    const review = await Review.findByPk(reviewId);
    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }

    const ownerId = review.reviewerId || review.customerId;
    if (ownerId !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'You can only delete your own reviews' });
    }

    const targetRole = review.reviewerRole === 'provider' ? 'customer' : 'provider';
    const targetId = targetRole === 'provider' ? review.providerId : review.customerId;

    await review.destroy();
    const newAverageRating = await recalculateUserRating(targetId, targetRole);

    res.json({ message: 'Review deleted successfully', newAverageRating });
  } catch (error) {
    console.error('Delete review error:', error);
    res.status(500).json({ message: 'Failed to delete review' });
  }
};

export const getProviderReviews = async (req, res) => {
  try {
    const { providerId } = req.params;
    const reviews = await Review.findAll({
      where: { providerId, reviewerRole: 'customer' },
      include: [{ model: User, as: 'Customer', attributes: ['name'] }],
      order: [['createdAt', 'DESC']],
    });
    res.json(reviews);
  } catch (error) {
    console.error('Fetch reviews error:', error);
    res.status(500).json({ message: 'Failed to fetch reviews' });
  }
};

export const getBookingReviews = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const booking = await Booking.findByPk(bookingId);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    if (req.user.role !== 'admin'
      && booking.customerId !== req.user.id
      && booking.providerId !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const reviews = await Review.findAll({
      where: { bookingId },
      order: [['createdAt', 'DESC']],
    });
    res.json(reviews);
  } catch (error) {
    console.error('Fetch booking reviews error:', error);
    res.status(500).json({ message: 'Failed to fetch booking reviews' });
  }
};
