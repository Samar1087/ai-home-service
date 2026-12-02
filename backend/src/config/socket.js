import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { Booking, User } from '../models/index.js';

dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || 'supersecretkeyforaihomeservicessystem';
let io = null;

export const initSocket = (server) => {
  io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));

    jwt.verify(token, JWT_SECRET, async (error, decoded) => {
      if (error) return next(new Error('Invalid or expired token'));
      try {
        const account = await User.findByPk(decoded.id, {
          attributes: ['id', 'role', 'status', 'isRemoved', 'isEmailVerified'],
        });
        if (!account
          || account.status === 'suspended'
          || account.isRemoved
          || (!account.isEmailVerified && account.role !== 'admin')) {
          return next(new Error('Account is unavailable'));
        }
        socket.data.user = { id: account.id, role: account.role };
        return next();
      } catch (lookupError) {
        console.error('Socket authentication error:', lookupError);
        return next(new Error('Unable to authenticate socket connection'));
      }
    });
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    socket.join(`user_${user.id}`);
    if (user.role === 'admin') {
      socket.join('admins');
    }

    socket.on('updateLocation', async ({ bookingId, lat, lng, eta } = {}) => {
      if (user.role !== 'provider') return;
      try {
        const booking = await Booking.findByPk(bookingId, { attributes: ['id', 'providerId'] });
        if (!booking || booking.providerId !== user.id) return;
        io.to(`booking_${bookingId}`).emit('locationUpdated', { lat, lng, eta });
      } catch (error) {
        console.error('Socket location update error:', error);
      }
    });

    socket.on('trackBooking', async (bookingId) => {
      try {
        const booking = await Booking.findByPk(bookingId, {
          attributes: ['id', 'customerId', 'providerId'],
        });
        if (booking && (booking.customerId === user.id || booking.providerId === user.id)) {
          socket.join(`booking_${bookingId}`);
        }
      } catch (error) {
        console.error('Socket booking tracking error:', error);
      }
    });

    socket.on('untrackBooking', (bookingId) => {
      socket.leave(`booking_${bookingId}`);
    });
  });

  return io;
};

export const getIO = () => io;

export const sendRealTimeUpdate = (userId, event, data) => {
  if (io) {
    io.to(`user_${userId}`).emit(event, data);
  }
};

export const sendAdminRealTimeUpdate = (event, data) => {
  if (io) {
    io.to('admins').emit(event, data);
  }
};
