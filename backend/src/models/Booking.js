import mongoose, { addMongoCompatibility, createMongoSchema } from './mongoModel.js';

const bookingSchema = createMongoSchema({
  customerId: { type: String, required: true, index: true },
  providerId: { type: String, default: null, index: true },
  rejectedProviderIds: { type: [String], default: [] },
  batchOrderId: { type: String, default: null, index: true },
  maxDistanceKm: { type: Number, min: 1, max: 100, default: null },
  paymentVersion: { type: Number, default: 0, select: false },
  customerChatHidden: { type: Boolean, default: false, required: true },
  providerChatHidden: { type: Boolean, default: false, required: true },
  serviceId: { type: String, required: true, index: true },
  serviceSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
  workScope: { type: String, enum: ['whole_house', 'individual'], default: null },
  roomCount: { type: Number, min: 0, default: null },
  estimatedAmount: { type: Number, min: 0, default: null },
  selectedOptions: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  optionSnapshot: { type: [mongoose.Schema.Types.Mixed], default: [] },
  selectedAddOns: { type: [mongoose.Schema.Types.Mixed], default: [] },
  priceBreakdown: { type: mongoose.Schema.Types.Mixed, default: null },
  quoteRequired: { type: Boolean, default: false },
  quoteStatus: { type: String, enum: ['not_required', 'requested', 'awaiting_customer', 'approved'], default: 'not_required' },
  quotedAmount: { type: Number, min: 0, default: null },
  jobComplexity: { type: Number, min: 0, default: 0 },
  jobSize: { type: Number, min: 0, default: 0 },
  requiredSkills: { type: [String], default: [] },
  requiredEquipment: { type: [String], default: [] },
  manpowerRequired: { type: Number, min: 1, default: 1 },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'on_the_way', 'in_progress', 'completed', 'cancelled'],
    default: 'pending',
    required: true,
  },
  scheduledDate: { type: String, required: true },
  scheduledTime: { type: String, required: true },
  rescheduledCount: { type: Number, default: 0 },
  problemDescription: { type: String, default: null },
  problemImages: { type: [String], default: [] },
  address: { type: String, required: true },
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  cancellationReason: { type: String, default: null },
  cancelledBy: { type: String, enum: ['customer', 'provider', 'admin', null], default: null },
  cancellationFee: { type: Number, min: 0, default: 0 },
  paymentStatus: { type: String, enum: ['pending', 'paid', 'refunded', 'partially_refunded'], default: 'pending', required: true },
});

bookingSchema.virtual('Service', {
  ref: 'Service',
  localField: 'serviceId',
  foreignField: '_id',
  justOne: true,
});
bookingSchema.virtual('Customer', {
  ref: 'User',
  localField: 'customerId',
  foreignField: '_id',
  justOne: true,
});
bookingSchema.virtual('Provider', {
  ref: 'User',
  localField: 'providerId',
  foreignField: '_id',
  justOne: true,
});
bookingSchema.virtual('Payment', {
  ref: 'Payment',
  localField: '_id',
  foreignField: 'bookingId',
});

export default addMongoCompatibility(mongoose.model('Booking', bookingSchema));
