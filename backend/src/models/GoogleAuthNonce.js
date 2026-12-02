import mongoose, { addMongoCompatibility, createMongoSchema } from './mongoModel.js';

const googleAuthNonceSchema = createMongoSchema({
  nonceHash: { type: String, required: true, unique: true, maxlength: 64 },
  expiresAt: { type: Date, required: true, index: true },
  consumedAt: { type: Date, default: null },
});

export default addMongoCompatibility(mongoose.model('GoogleAuthNonce', googleAuthNonceSchema));
