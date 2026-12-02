import mongoose, { addMongoCompatibility, createMongoSchema } from './mongoModel.js';

const notificationSchema = createMongoSchema({
  userId: { type: String, required: true, index: true },
  bookingId: { type: String, default: null, index: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, default: 'info', required: true },
  isRead: { type: Boolean, default: false, required: true },
});

notificationSchema.virtual('User', {
  ref: 'User',
  localField: 'userId',
  foreignField: '_id',
  justOne: true,
});

export default addMongoCompatibility(mongoose.model('Notification', notificationSchema));
