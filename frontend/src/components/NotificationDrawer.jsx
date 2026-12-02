import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import api from '../services/api.js';
import { X, Bell, Hammer, CreditCard, Info, Check, MessageCircle } from 'lucide-react';
import { getSocket } from '../services/socket.js';
import { getNotificationActionLabel } from '../services/notificationNavigation.js';

const NotificationDrawer = ({ isOpen, onClose, onMarkAllRead, onOpenNotification, onViewAll, userRole }) => {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchNotifications = async () => {
    try {
      setLoading(true);
      const response = await api.get('/notifications');
      setNotifications(response.data);
    } catch (error) {
      console.error('Failed to load notifications', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchNotifications();
    }
  }, [isOpen]);

  useEffect(() => {
    const socket = getSocket();
    if (socket) {
      const handleNewNotification = (notif) => {
        setNotifications(prev => [notif, ...prev]);
      };
      socket.on('notification', handleNewNotification);
      return () => {
        socket.off('notification', handleNewNotification);
      };
    }
  }, []);

  const handleMarkAllRead = async () => {
    try {
      await api.put('/notifications/mark-read');
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
      onMarkAllRead();
    } catch (error) {
      console.error('Failed to mark read', error);
    }
  };

  const handleClose = () => {
    onClose();
  };

  if (!isOpen) return null;

  const getIcon = (type) => {
    switch (type) {
      case 'booking':
        return <Hammer className="h-5 w-5 text-yellow-500" />;
      case 'payment':
        return <CreditCard className="h-5 w-5 text-emerald-500" />;
      case 'chat':
        return <MessageCircle className="h-5 w-5 text-primary-400" />;
      default:
        return <Info className="h-5 w-5 text-primary-400" />;
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-hidden font-sans">
      <div className="absolute inset-0 bg-dark-950/60 backdrop-blur-sm transition-opacity" onClick={handleClose} />

      <div className="absolute inset-y-0 right-0 w-full max-w-md">
        <div className="h-full flex flex-col bg-dark-900 border-l border-white/5 shadow-2xl">
            {/* Header */}
            <div className="px-6 py-5 border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-2 font-display text-xl font-bold">
                <Bell className="h-5 w-5 text-primary-500" />
                <h2>Notifications</h2>
              </div>
              <button
                onClick={handleClose}
                className="p-1 rounded-lg hover:bg-dark-800 text-dark-300 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {loading && notifications.length === 0 ? (
                <div className="h-40 flex items-center justify-center text-dark-400">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-500" />
                </div>
              ) : notifications.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center gap-2 opacity-50 py-20">
                  <Bell className="h-10 w-10 text-dark-400" />
                  <p className="text-sm">You have no notifications yet.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {notifications.map((notif) => (
                    <button
                      key={notif.id}
                      type="button"
                      onClick={() => onOpenNotification(notif)}
                      className={`flex w-full gap-3 p-4 rounded-xl border text-left transition-all duration-300 hover:border-primary-500/30 ${
                        notif.isRead
                          ? 'bg-dark-900/50 border-white/5 opacity-70'
                          : 'bg-dark-800/80 border-primary-500/20 shadow-md shadow-primary-950/10'
                      }`}
                    >
                      <div className="flex-shrink-0 p-2 rounded-lg bg-dark-900 border border-white/5">
                        {getIcon(notif.type)}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-start justify-between gap-1">
                          <h3 className={`text-sm font-semibold ${notif.isRead ? 'text-white' : 'text-primary-300'}`}>
                            {notif.title}
                          </h3>
                          {!notif.isRead && (
                            <span className="h-2 w-2 rounded-full bg-primary-500 mt-1 flex-shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-dark-300 mt-1 leading-relaxed">{notif.message}</p>
                        <span className="mt-2 block text-[10px] font-semibold text-primary-300">
                          {getNotificationActionLabel(notif, { role: userRole })}
                        </span>
                        <span className="text-[10px] text-dark-400 block mt-2">
                          {new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-white/5 bg-dark-950/40 flex items-center justify-between gap-3">
                {notifications.length > 0 ? (
                  <button
                    onClick={handleMarkAllRead}
                    className="flex items-center gap-1.5 text-xs text-primary-400 hover:text-primary-300 transition-colors cursor-pointer"
                  >
                    <Check className="h-4 w-4" /> Mark all as read
                  </button>
                ) : <span />}
                <button
                  onClick={onViewAll}
                  className="rounded-lg bg-primary-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-primary-500"
                >
                  Open full page
                </button>
            </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default NotificationDrawer;
