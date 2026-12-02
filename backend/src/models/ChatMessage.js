import mongoose, { addMongoCompatibility, createMongoSchema } from './mongoModel.js';

const chatMessageSchema = createMongoSchema({
  bookingId: { type: String, required: true, index: true },
  senderId: { type: String, required: true, index: true },
  message: { type: String, default: '', maxlength: 2000, trim: true },
  imageUrl: { type: String, default: null },
});

chatMessageSchema.virtual('Sender', {
  ref: 'User',
  localField: 'senderId',
  foreignField: '_id',
  justOne: true,
});
chatMessageSchema.virtual('Booking', {
  ref: 'Booking',
  localField: 'bookingId',
  foreignField: '_id',
  justOne: true,
});

export default addMongoCompatibility(mongoose.model('ChatMessage', chatMessageSchema));
