import mongoose, { addMongoCompatibility, createMongoSchema } from './mongoModel.js';

const complaintSchema = createMongoSchema({
  bookingId: { type: String, required: true, index: true },
  reporterId: { type: String, required: true, index: true },
  reporterRole: { type: String, enum: ['customer', 'provider'], required: true },
  subject: { type: String, required: true, maxlength: 160 },
  description: { type: String, required: true, maxlength: 3000 },
  status: { type: String, enum: ['open', 'in_review', 'resolved', 'dismissed'], default: 'open', required: true },
  adminResponse: { type: String, default: null, maxlength: 2000 },
});

complaintSchema.virtual('Booking', {
  ref: 'Booking',
  localField: 'bookingId',
  foreignField: '_id',
  justOne: true,
});
complaintSchema.virtual('Reporter', {
  ref: 'User',
  localField: 'reporterId',
  foreignField: '_id',
  justOne: true,
});

export default addMongoCompatibility(mongoose.model('Complaint', complaintSchema));
