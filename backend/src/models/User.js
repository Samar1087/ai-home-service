import mongoose, { addMongoCompatibility, createMongoSchema } from './mongoModel.js';

const hiddenFields = [
  'password',
  'twoFactorSecret',
  'twoFactorBackupCodes',
  'passwordResetToken',
  'passwordResetExpires',
  'emailVerificationToken',
  'emailVerificationExpires',
];

const userSchema = createMongoSchema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  googleId: { type: String, default: null },
  password: { type: String, required: true, select: false },
  name: { type: String, required: true },
  gender: { type: String, enum: ['male', 'female', 'other', 'prefer_not_to_say'], default: null },
  profileImage: { type: String, default: null },
  phone: { type: String, default: null },
  role: { type: String, enum: ['customer', 'provider', 'admin'], default: 'customer', required: true },
  status: { type: String, enum: ['pending_verification', 'active', 'suspended'], default: 'active', required: true },
  isRemoved: { type: Boolean, default: false, required: true },
  address: { type: String, default: null },
  lat: { type: Number, default: null },
  lng: { type: Number, default: null },
  skills: { type: [String], default: [] },
  specializedSkills: { type: [String], default: [] },
  equipment: { type: [String], default: [] },
  manpower: { type: Number, min: 1, default: 1 },
  maxJobSize: { type: Number, min: 0, default: null },
  minJobPrice: { type: Number, min: 0, default: null },
  maxJobPrice: { type: Number, min: 0, default: null },
  experience: { type: Number, default: 0 },
  rating: { type: Number, default: 5, required: true },
  customerRating: { type: Number, default: 5, required: true },
  availability: { type: Boolean, default: true, required: true },
  serviceRadiusKm: { type: Number, min: 1, max: 100, default: 20 },
  cnicNumber: { type: String, default: null },
  idDocumentImage: { type: String, default: null },
  certificateImage: { type: String, default: null },
  isEmailVerified: { type: Boolean, default: false, required: true },
  emailVerificationToken: { type: String, default: null, select: false },
  emailVerificationExpires: { type: Date, default: null, select: false },
  passwordResetToken: { type: String, default: null, select: false },
  passwordResetExpires: { type: Date, default: null, select: false },
  twoFactorEnabled: { type: Boolean, default: false, required: true },
  twoFactorSecret: { type: String, default: null, select: false },
  twoFactorBackupCodes: { type: String, default: null, select: false },
  failedLoginAttempts: { type: Number, default: 0, required: true },
  lockUntil: { type: Date, default: null },
  lastLoginAt: { type: Date, default: null },
  lastLoginIp: { type: String, default: null },
}, { hiddenFields });

userSchema.index({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });

const User = addMongoCompatibility(mongoose.model('User', userSchema), {
  secretFields: hiddenFields,
});

export default User;
