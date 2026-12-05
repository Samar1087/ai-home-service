import { io } from 'socket.io-client';
import { API_BASE_URL } from './api.js';

const SOCKET_URL = new URL(API_BASE_URL, window.location.origin).origin;
let socket = null;

export const initiateSocketConnection = (token) => {
  if (socket) {
    if (socket.auth.token !== token) {
      socket.auth = { token };
      socket.disconnect().connect();
    }
    return socket;
  }

  socket = io(SOCKET_URL, {
    auth: { token },
    path: '/api/socket.io',
    transports: ['websocket'],
  });

  console.log(`Authenticated socket connection initialized at ${SOCKET_URL}`);
  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    console.log('Socket connection disconnected');
    socket.disconnect();
    socket = null;
  }
};

export const getSocket = () => {
  return socket;
};
