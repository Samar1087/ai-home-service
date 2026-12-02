import React, { useEffect, useState } from 'react';
import { Star, Trash2, X } from 'lucide-react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

const ReviewsDialog = ({ isOpen, onClose, bookingId, onReviewSubmitted }) => {
  const { user } = useAuth();
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [existingReview, setExistingReview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !bookingId) return undefined;
    let active = true;
    const loadExisting = async () => {
      setLoading(true);
      setError('');
      try {
        const response = await api.get(`/reviews/booking/${bookingId}`);
        if (!active) return;
        const own = (response.data || []).find((r) => r.reviewerRole === user?.role);
        if (own) {
          setExistingReview(own);
          setRating(own.rating);
          setComment(own.comment || '');
        } else {
          setExistingReview(null);
          setRating(5);
          setComment('');
        }
      } catch {
        if (active) setExistingReview(null);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadExisting();
    return () => { active = false; };
  }, [bookingId, isOpen, user?.role]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      if (existingReview) {
        await api.put(`/reviews/${existingReview.id}`, { rating, comment });
      } else {
        await api.post('/reviews', { bookingId, rating, comment });
      }
      if (onReviewSubmitted) {
        onReviewSubmitted();
      }
      onClose();
    } catch (err) {
      console.error('Failed to submit review', err);
      setError(err.response?.data?.message || 'Failed to submit review. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!existingReview || !window.confirm('Delete your review?')) return;
    setSubmitting(true);
    setError('');
    try {
      await api.delete(`/reviews/${existingReview.id}`);
      if (onReviewSubmitted) onReviewSubmitted();
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete review.');
    } finally {
      setSubmitting(false);
    }
  };

  const title = user?.role === 'provider'
    ? (existingReview ? 'Edit Customer Rating' : 'Rate Customer')
    : (existingReview ? 'Edit Service Review' : 'Rate Service');

  const subtitle = user?.role === 'provider'
    ? 'Share feedback about the customer (punctuality, payment, and communication).'
    : 'How was your service experience? Let us know your feedback to help us improve.';

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-dark-950/60 backdrop-blur-sm font-sans">
      <div className="w-full max-w-md glass-panel rounded-2xl shadow-2xl p-6 relative border border-white/10">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-dark-300 hover:text-white cursor-pointer"
        >
          <X className="h-6 w-6" />
        </button>

        <h2 className="text-xl font-display font-bold text-white mb-2">{title}</h2>
        <p className="text-xs text-dark-300 mb-6">{subtitle}</p>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400">
            {error}
          </div>
        )}

        {loading ? (
          <p className="py-8 text-center text-xs text-dark-400">Loading review...</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="flex flex-col items-center justify-center gap-2">
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    className="p-1 hover:scale-110 transition-transform cursor-pointer"
                  >
                    <Star
                      className={`h-9 w-9 transition-colors ${
                        star <= (hoverRating || rating)
                          ? 'fill-yellow-500 text-yellow-500'
                          : 'text-dark-600 fill-transparent'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <span className="text-sm font-medium text-yellow-500">
                {rating === 5 ? 'Excellent!' : rating === 4 ? 'Good Job' : rating === 3 ? 'Satisfactory' : rating === 2 ? 'Could be better' : 'Poor'}
              </span>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-dark-200">Comment / Review</label>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Write your feedback..."
                rows={4}
                required
                className="w-full glass-input px-4 py-3 rounded-xl text-sm"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-3 rounded-xl font-semibold bg-gradient-to-r from-primary-600 to-primary-700 hover:from-primary-500 hover:to-primary-600 text-white border border-primary-500/20 shadow-lg shadow-primary-950/20 transition-all cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Saving...' : existingReview ? 'Update Review' : 'Submit Feedback'}
              </button>
              {existingReview && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={submitting}
                  className="px-4 py-3 rounded-xl font-semibold bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500 hover:text-white transition-all cursor-pointer disabled:opacity-50"
                  title="Delete review"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default ReviewsDialog;
