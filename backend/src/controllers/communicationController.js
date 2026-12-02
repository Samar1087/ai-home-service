import { Op } from '../models/mongoModel.js';
import { Booking, ChatMessage, Complaint, Notification, Service, User } from '../models/index.js';
import mongoDb from '../config/db.js';
import { createAndSendNotification } from '../services/notificationService.js';
import { sendRealTimeUpdate } from '../config/socket.js';
import { validateBase64Image } from '../middleware/fileUpload.js';

const canAccessBooking = (booking, user) => (
  (user.role === 'customer' && booking.customerId === user.id)
  || (user.role === 'provider' && booking.providerId === user.id)
);

const getBookingForParticipant = async (bookingId, user) => {
  const booking = await Booking.findByPk(bookingId);
  if (!booking) return { error: { status: 404, message: 'Booking not found' } };
  if (!canAccessBooking(booking, user)) {
    return { error: { status: 403, message: 'You are not a participant in this booking' } };
  }
  return { booking };
};

export const getBookingMessages = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const result = await getBookingForParticipant(bookingId, req.user);
    if (result.error) return res.status(result.error.status).json({ message: result.error.message });

    const messages = await ChatMessage.findAll({
      where: { bookingId },
      include: [{ model: User, as: 'Sender', attributes: ['id', 'name', 'role'] }],
      order: [['createdAt', 'ASC']],
    });
    res.json(messages);
  } catch (error) {
    console.error('Get booking messages error:', error);
    res.status(500).json({ message: 'Failed to load booking messages' });
  }
};

export const hideBookingChat = async (req, res) => {
  try {
    const result = await getBookingForParticipant(req.params.bookingId, req.user);
    if (result.error) return res.status(result.error.status).json({ message: result.error.message });

    const hiddenField = req.user.role === 'customer' ? 'customerChatHidden' : 'providerChatHidden';
    await mongoDb.transaction(async (transaction) => {
      result.booking[hiddenField] = true;
      await result.booking.save({ transaction });
      await Notification.update(
        { isRead: true },
        {
          where: { userId: req.user.id, bookingId: result.booking.id, type: 'chat', isRead: false },
          transaction,
        }
      );
    });
    res.json({ message: 'Booking chat removed from your chat list' });
  } catch (error) {
    console.error('Hide booking chat error:', error);
    res.status(500).json({ message: 'Failed to remove booking chat' });
  }
};

export const getUnreadChatCount = async (req, res) => {
  try {
    const count = await Notification.count({
      where: { userId: req.user.id, type: 'chat', isRead: false },
    });
    res.json({ count });
  } catch (error) {
    console.error('Get unread chat count error:', error);
    res.status(500).json({ message: 'Failed to retrieve unread chat count' });
  }
};

export const markBookingChatRead = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const result = await getBookingForParticipant(bookingId, req.user);
    if (result.error) return res.status(result.error.status).json({ message: result.error.message });

    await Notification.update(
      { isRead: true },
      { where: { userId: req.user.id, bookingId, type: 'chat', isRead: false } }
    );
    res.json({ message: 'Booking chat marked as read' });
  } catch (error) {
    console.error('Mark booking chat read error:', error);
    res.status(500).json({ message: 'Failed to mark booking chat as read' });
  }
};

export const createBookingMessage = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    const imageUrl = typeof req.body.imageUrl === 'string' && req.body.imageUrl.trim() ? req.body.imageUrl.trim() : null;
    if ((!message && !imageUrl) || message.length > 2000) {
      return res.status(400).json({ message: 'Provide a message (up to 2000 characters) or an image' });
    }
    if (imageUrl) {
      const imgCheck = validateBase64Image(imageUrl);
      if (!imgCheck.valid) {
        return res.status(400).json({ message: imgCheck.error });
      }
    }

    const result = await getBookingForParticipant(bookingId, req.user);
    if (result.error) return res.status(result.error.status).json({ message: result.error.message });
    const booking = result.booking;
    if (!booking.providerId) {
      return res.status(409).json({ message: 'Chat is available after a provider is assigned to the booking' });
    }

    const messageWithSender = await mongoDb.transaction(async (transaction) => {
      booking.customerChatHidden = false;
      booking.providerChatHidden = false;
      await booking.save({ transaction });

      const savedMessage = await ChatMessage.create({
        bookingId,
        senderId: req.user.id,
        message: message || (imageUrl ? 'Shared an image' : ''),
        imageUrl,
      }, { transaction });
      return ChatMessage.findByPk(savedMessage.id, {
        include: [{ model: User, as: 'Sender', attributes: ['id', 'name', 'role'] }],
        transaction,
      });
    });
    const recipientId = req.user.role === 'customer' ? booking.providerId : booking.customerId;
    await createAndSendNotification(
      recipientId,
      `New message from ${messageWithSender.Sender?.name || 'your booking participant'}`,
      message || 'Sent an image attachment',
      'chat',
      { bookingId }
    );
    sendRealTimeUpdate(recipientId, 'chatMessage', messageWithSender);
    res.status(201).json(messageWithSender);
  } catch (error) {
    console.error('Create booking message error:', error);
    res.status(500).json({ message: 'Failed to send message' });
  }
};

export const getMyComplaints = async (req, res) => {
  try {
    const where = { reporterId: req.user.id };
    if (req.query.bookingId) where.bookingId = req.query.bookingId;
    const complaints = await Complaint.findAll({
      where,
      include: [{ model: Booking, as: 'Booking', include: [{ model: Service, as: 'Service' }] }],
      order: [['createdAt', 'DESC']],
    });
    res.json(complaints);
  } catch (error) {
    console.error('Get user complaints error:', error);
    res.status(500).json({ message: 'Failed to load complaints' });
  }
};

export const createComplaint = async (req, res) => {
  try {
    const { bookingId } = req.body;
    const subject = typeof req.body.subject === 'string' ? req.body.subject.trim() : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    if (!bookingId || !subject || subject.length > 160 || !description || description.length > 3000) {
      return res.status(400).json({ message: 'Provide a booking, a subject (up to 160 characters), and a description (up to 3000 characters)' });
    }

    const result = await getBookingForParticipant(bookingId, req.user);
    if (result.error) return res.status(result.error.status).json({ message: result.error.message });
    const complaint = await Complaint.create({
      bookingId,
      reporterId: req.user.id,
      reporterRole: req.user.role,
      subject,
      description,
    });

    const admins = await User.findAll({ where: { role: 'admin', status: { [Op.ne]: 'suspended' }, isRemoved: false }, attributes: ['id'] });
    await Promise.all(admins.map((admin) => createAndSendNotification(
      admin.id,
      'New service complaint',
      `${req.user.name} submitted a complaint for booking ${bookingId.slice(0, 8)}.`,
      'info',
      { bookingId }
    )));
    res.status(201).json(complaint);
  } catch (error) {
    console.error('Create complaint error:', error);
    res.status(500).json({ message: 'Failed to submit complaint' });
  }
};

export const getAdminComplaints = async (req, res) => {
  try {
    const complaints = await Complaint.findAll({
      include: [
        {
          model: Booking,
          as: 'Booking',
          include: [
            { model: Service, as: 'Service', attributes: ['id', 'name'] },
            { model: User, as: 'Customer', attributes: ['id', 'name', 'email'] },
            { model: User, as: 'Provider', attributes: ['id', 'name', 'email'] },
          ],
        },
        { model: User, as: 'Reporter', attributes: ['id', 'name', 'email', 'role'] },
      ],
      order: [['createdAt', 'DESC']],
    });
    res.json(complaints);
  } catch (error) {
    console.error('Get admin complaints error:', error);
    res.status(500).json({ message: 'Failed to load complaints' });
  }
};

export const updateComplaint = async (req, res) => {
  try {
    const { status, adminResponse } = req.body;
    const allowedStatuses = ['open', 'in_review', 'resolved', 'dismissed'];
    const response = typeof adminResponse === 'string' ? adminResponse.trim() : adminResponse;
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ message: 'Choose a valid complaint status' });
    }
    if (response != null && (typeof response !== 'string' || response.length > 2000)) {
      return res.status(400).json({ message: 'Admin response cannot exceed 2000 characters' });
    }

    const complaint = await Complaint.findByPk(req.params.complaintId);
    if (!complaint) return res.status(404).json({ message: 'Complaint not found' });
    complaint.status = status;
    if (Object.prototype.hasOwnProperty.call(req.body, 'adminResponse')) {
      complaint.adminResponse = response || null;
    }
    await complaint.save();

    await createAndSendNotification(
      complaint.reporterId,
      'Complaint updated',
      `Your complaint for booking ${complaint.bookingId.slice(0, 8)} is now ${status.replaceAll('_', ' ')}.`,
      'info',
      { bookingId: complaint.bookingId }
    );
    res.json(complaint);
  } catch (error) {
    console.error('Update complaint error:', error);
    res.status(500).json({ message: 'Failed to update complaint' });
  }
};
