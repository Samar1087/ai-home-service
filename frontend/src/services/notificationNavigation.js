export const getNotificationDestination = (notification, user) => {
  if (notification.type === 'chat' && notification.bookingId) {
    return `/chat?bookingId=${encodeURIComponent(notification.bookingId)}`;
  }

  if (notification.bookingId) {
    const destinations = {
      customer: '/history',
      provider: '/provider',
      admin: '/admin',
    };
    const destination = destinations[user?.role];
    if (destination) {
      return `${destination}?bookingId=${encodeURIComponent(notification.bookingId)}`;
    }
  }

  return `/notifications/${notification.id}`;
};

export const getNotificationActionLabel = (notification, user) => {
  if (notification.type === 'chat' && notification.bookingId) return 'Open chat';
  if (notification.bookingId && user?.role === 'provider') return 'Open job';
  if (notification.bookingId && user?.role === 'customer') return 'View booking';
  if (notification.bookingId) return 'Open booking';
  return 'Read notification';
};
