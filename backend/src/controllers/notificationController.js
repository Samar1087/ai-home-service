import { Notification } from '../models/index.js';

export const getNotifications = async (req, res) => {
  try {
    const notifications = await Notification.findAll({
      where: { userId: req.user.id },
      order: [['createdAt', 'DESC']],
      limit: 50,
    });
    res.json(notifications);
  } catch (error) {
    console.error('Fetch notifications error:', error);
    res.status(500).json({ message: 'Failed to retrieve notifications' });
  }
};

export const markNotificationsAsRead = async (req, res) => {
  try {
    await Notification.update(
      { isRead: true },
      { where: { userId: req.user.id, isRead: false } }
    );
    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Mark read notifications error:', error);
    res.status(500).json({ message: 'Failed to clear notifications' });
  }
};

export const markNotificationAsRead = async (req, res) => {
  try {
    const [updatedCount] = await Notification.update(
      { isRead: true },
      { where: { id: req.params.id, userId: req.user.id, isRead: false } }
    );

    if (updatedCount === 0) {
      const notification = await Notification.findOne({
        where: { id: req.params.id, userId: req.user.id },
      });
      if (!notification) {
        return res.status(404).json({ message: 'Notification not found' });
      }
    }

    res.json({ message: 'Notification marked as read' });
  } catch (error) {
    console.error('Mark notification as read error:', error);
    res.status(500).json({ message: 'Failed to mark notification as read' });
  }
};
