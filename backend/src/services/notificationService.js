import { Notification } from '../models/index.js';
import { sendRealTimeUpdate } from '../config/socket.js';

/**
 * Creates a notification in the database, sends it via WebSockets, and simulates external channel dispatches (SMS/Email).
 */
export async function createAndSendNotification(userId, title, message, type = 'info', metadata = {}) {
  try {
    // 1. Persist notification in database
    const notification = await Notification.create({
      userId,
      title,
      message,
      type,
      ...metadata,
      isRead: false,
    });

    // 2. Send real-time socket message
    sendRealTimeUpdate(userId, 'notification', notification);

    // 3. Simulate SMS, Email, and Push Notifications
    console.log(`\n======================================================`);
    console.log(`[NOTIFICATION SENT] Channel: DB, Socket, Email, SMS`);
    console.log(`To User ID:  ${userId}`);
    console.log(`Type:        ${type.toUpperCase()}`);
    console.log(`Title:       ${title}`);
    console.log(`Message:     ${message}`);
    console.log(`======================================================\n`);

    return notification;
  } catch (error) {
    console.error('Error dispatching notification:', error);
  }
}
