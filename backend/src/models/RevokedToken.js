import mongoose, { addMongoCompatibility, createMongoSchema } from './mongoModel.js';

const revokedTokenSchema = createMongoSchema({
  tokenHash: { type: String, required: true, unique: true },
  userId: { type: String, default: null, index: true },
  expiresAt: { type: Date, required: true, index: true },
  reason: { type: String, default: 'logout', required: true },
});

revokedTokenSchema.virtual('User', {
  ref: 'User',
  localField: 'userId',
  foreignField: '_id',
  justOne: true,
});

export default addMongoCompatibility(mongoose.model('RevokedToken', revokedTokenSchema));
