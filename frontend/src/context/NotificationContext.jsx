import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle, CircleAlert, CreditCard, Hammer, Info, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { getSocket } from '../services/socket.js';
import api from '../services/api.js';
import { getNotificationActionLabel, getNotificationDestination } from '../services/notificationNavigation.js';
import NotificationContext from './notificationContext.js';

const toastStyles = {
  booking: {
    icon: Hammer,
    color: 'text-amber-400',
    border: 'border-amber-400/20',
    background: 'bg-amber-400/10',
  },
  payment: {
    icon: CreditCard,
    color: 'text-emerald-400',
    border: 'border-emerald-400/20',
    background: 'bg-emerald-400/10',
  },
  success: {
    icon: CheckCircle,
    color: 'text-emerald-400',
    border: 'border-emerald-400/20',
    background: 'bg-emerald-400/10',
  },
  error: {
    icon: CircleAlert,
    color: 'text-red-400',
    border: 'border-red-400/20',
    background: 'bg-red-400/10',
  },
  warning: {
    icon: CircleAlert,
    color: 'text-amber-400',
    border: 'border-amber-400/20',
    background: 'bg-amber-400/10',
  },
  info: {
    icon: Info,
    color: 'text-primary-400',
    border: 'border-primary-400/20',
    background: 'bg-primary-400/10',
  },
};

export const NotificationProvider = ({ children }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [toasts, setToasts] = useState([]);
  const timeoutIds = useRef(new Map());
  const nextToastId = useRef(0);

  const dismiss = useCallback((id) => {
    const timeoutId = timeoutIds.current.get(id);
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutIds.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(({ title, message, type = 'info', duration = 6000, actionPath, notificationId, actionLabel }) => {
    const id = ++nextToastId.current;
    const toast = { id, title, message, type: toastStyles[type] ? type : 'info', actionPath, notificationId, actionLabel };
    setToasts((current) => [toast, ...current].slice(0, 4));
    timeoutIds.current.set(id, setTimeout(() => dismiss(id), duration));
    return id;
  }, [dismiss]);

  useEffect(() => {
    if (!user) return undefined;

    const socket = getSocket();
    if (!socket) return undefined;

    const handleNotification = (notification) => {
      notify({
        title: notification.title || 'New notification',
        message: notification.message || '',
        type: notification.type || 'info',
        actionPath: getNotificationDestination(notification, user),
        notificationId: notification.id,
        actionLabel: getNotificationActionLabel(notification, user),
      });
    };

    socket.on('notification', handleNotification);
    return () => socket.off('notification', handleNotification);
  }, [notify, user]);

  useEffect(() => () => {
    timeoutIds.current.forEach(clearTimeout);
    timeoutIds.current.clear();
  }, []);

  const openToast = async (toast) => {
    if (toast.notificationId) {
      try {
        await api.put(`/notifications/${toast.notificationId}/read`);
        window.dispatchEvent(new Event('homeease:notifications-read'));
      } catch (error) {
        console.error('Failed to mark notification as read:', error);
      }
    }
    dismiss(toast.id);
    navigate(toast.actionPath);
  };

  return (
    <NotificationContext.Provider value={{ notify }}>
      {children}
      <div
        className="fixed top-4 right-4 z-[110] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-3 pointer-events-none"
        aria-live="polite"
        aria-relevant="additions"
      >
        {toasts.map((toast) => {
          const style = toastStyles[toast.type] || toastStyles.info;
          const Icon = style.icon || Bell;
          return (
            <div
              key={toast.id}
              role="status"
              className={`notification-toast pointer-events-auto flex items-start gap-3 rounded-2xl border ${style.border} ${style.background} bg-dark-900/95 p-4 shadow-2xl shadow-black/30 backdrop-blur-xl`}
            >
              <span className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-dark-950/70 ${style.color}`}>
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white">{toast.title}</p>
                {toast.message && <p className="mt-1 text-xs leading-relaxed text-dark-200">{toast.message}</p>}
                {toast.actionPath && (
                  <button
                    type="button"
                    onClick={() => openToast(toast)}
                    className="mt-2 text-xs font-semibold text-primary-300 transition hover:text-primary-200"
                  >
                    {toast.actionLabel || 'Open'}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="rounded-lg p-1 text-dark-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </NotificationContext.Provider>
  );
};
