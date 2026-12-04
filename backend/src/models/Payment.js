import mongoose, { addMongoCompatibility, createMongoSchema } from './mongoModel.js';

const paymentSchema = createMongoSchema({
  bookingId: { type: String, required: true, index: true },
  amount: { type: Number, required: true, min: 0 },
  serviceName: { type: String, default: null },
  serviceCategory: { type: String, default: null },
  description: { type: String, default: null },
  paymentMethod: { type: String, enum: ['safepay', 'card', 'cod'], required: true },
  status: { type: String, enum: ['pending', 'completed', 'failed', 'cancelled', 'refunded'], default: 'pending', required: true },
  refundAmount: { type: Number, min: 0, default: 0 },
  refundReason: { type: String, default: null },
  refundedAt: { type: Date, default: null },
  refundedBy: { type: String, default: null },
  transactionId: { type: String, default: null },
  safepayTracker: { type: String, default: null, index: true },
  invoiceNumber: { type: String, default: null },
  pp_TxnRefNo: { type: String, default: null },
  pp_ResponseCode: { type: String, default: null },
  pp_ResponseMessage: { type: String, default: null },
  secureHash: { type: String, default: null },
  verifiedAt: { type: Date, default: null },
  rawGatewayResponse: { type: String, default: null },
});

paymentSchema.index(
  { pp_TxnRefNo: 1 },
  { unique: true, partialFilterExpression: { pp_TxnRefNo: { $type: 'string' } } },
);
paymentSchema.virtual('Booking', {
  ref: 'Booking',
  localField: 'bookingId',
  foreignField: '_id',
  justOne: true,
});

export default addMongoCompatibility(mongoose.model('Payment', paymentSchema));
