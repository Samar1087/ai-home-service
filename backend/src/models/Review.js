import mongoose, { addMongoCompatibility, createMongoSchema } from './mongoModel.js';

const reviewSchema = createMongoSchema({
  bookingId: { type: String, required: true, index: true },
  customerId: { type: String, required: true, index: true },
  providerId: { type: String, required: true, index: true },
  reviewerId: { type: String, default: null, index: true },
  revieweeId: { type: String, default: null, index: true },
  reviewerRole: { type: String, enum: ['customer', 'provider'], default: 'customer', required: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, default: null },
  editedAt: { type: Date, default: null },
});

reviewSchema.index({ bookingId: 1, reviewerRole: 1 }, { unique: true });

reviewSchema.virtual('Customer', {
  ref: 'User',
  localField: 'customerId',
  foreignField: '_id',
  justOne: true,
});
reviewSchema.virtual('Provider', {
  ref: 'User',
  localField: 'providerId',
  foreignField: '_id',
  justOne: true,
});
reviewSchema.virtual('Booking', {
  ref: 'Booking',
  localField: 'bookingId',
  foreignField: '_id',
  justOne: true,
});

export default addMongoCompatibility(mongoose.model('Review', reviewSchema));
