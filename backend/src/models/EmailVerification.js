import mongoose, { addMongoCompatibility, createMongoSchema } from './mongoModel.js';

const emailVerificationSchema = createMongoSchema({
  userId: { type: String, required: true, unique: true },
  otpHash: { type: String, required: true, maxlength: 64 },
  expiresAt: { type: Date, required: true, index: true },
  attempts: { type: Number, default: 0, required: true },
  lastSentAt: { type: Date, required: true },
  resendWindowStartedAt: { type: Date, required: true },
  resendCount: { type: Number, default: 0, required: true },
});

emailVerificationSchema.virtual('User', {
  ref: 'User',
  localField: 'userId',
  foreignField: '_id',
  justOne: true,
});

export default addMongoCompatibility(mongoose.model('EmailVerification', emailVerificationSchema));
