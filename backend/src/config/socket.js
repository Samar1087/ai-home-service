import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Emitter } from '@socket.io/redis-emitter';
import { createClient } from 'redis';
import jwt from 'jsonwebtoken';
import { Booking, User } from '../models/index.js';
import env from './env.js';

let io = null;
let emitter = null;
let socketInitialization = null;
let redisClients = [];

export const initSocket = (server) => {
  if (!socketInitialization) {
    socketInitialization = initializeSocket(server).catch((error) => {
      socketInitialization = null;
      throw error;
    });
  }
  return socketInitialization;
};

const initializeSocket = async (server) => {
  if (process.env.VERCEL && process.env.VERCEL_ENV !== 'development' && !env.REDIS_URL) {
    throw new Error('REDIS_URL must be configured on Vercel for realtime events.');
  }

  const socketServer = new Server(server, {
    path: '/api/socket.io',
    cors: {
      origin: env.CORS_ORIGIN,
      methods: ['GET', 'POST'],
    },
  });

  if (env.REDIS_URL) {
    const publisher = createClient({ url: env.REDIS_URL });
    const subscriber = publisher.duplicate();
    publisher.on('error', (error) => console.error('Socket.IO Redis publisher error:', error));
    subscriber.on('error', (error) => console.error('Socket.IO Redis subscriber error:', error));
    await Promise.all([publisher.connect(), subscriber.connect()]);
    socketServer.adapter(createAdapter(publisher, subscriber));
    emitter = new Emitter(publisher);
    redisClients = [publisher, subscriber];
  }

  io = socketServer;

  socketServer.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));

    jwt.verify(token, env.JWT_SECRET, async (error, decoded) => {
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

  socketServer.on('connection', (socket) => {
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
        socketServer.to(`booking_${bookingId}`).emit('locationUpdated', { lat, lng, eta });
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

  return socketServer;
};

export const getIO = () => io;

export const sendRealTimeUpdate = (userId, event, data) => {
  if (emitter) return emitter.to(`user_${userId}`).emit(event, data);
  if (io) io.to(`user_${userId}`).emit(event, data);
};

export const sendAdminRealTimeUpdate = (event, data) => {
  if (emitter) return emitter.to('admins').emit(event, data);
  if (io) io.to('admins').emit(event, data);
};

export const closeSocketResources = async () => {
  await Promise.all(redisClients.map((client) => (client.isOpen ? client.quit() : Promise.resolve())));
  redisClients = [];
  emitter = null;
  io = null;
};
