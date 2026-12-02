import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bell, Check, CreditCard, Hammer, Info } from 'lucide-react';
import api from '../../services/api.js';
import { getNotificationActionLabel, getNotificationDestination } from '../../services/notificationNavigation.js';
import { useAuth } from '../../context/AuthContext.jsx';

const Notifications = () => {
  const { notificationId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const fetchNotifications = async () => {
      setLoading(true);
      setError('');
      try {
        const response = await api.get('/notifications');
        if (active) setNotifications(response.data);
      } catch (fetchError) {
        console.error('Failed to load notifications:', fetchError);
        if (active) setError(fetchError.response?.data?.message || 'Notifications could not be loaded. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchNotifications();
    return () => {
      active = false;
    };
  }, []);

  const notification = notifications.find((item) => String(item.id) === notificationId);

  useEffect(() => {
    if (!notificationId || !notification || notification.isRead) return;
    let active = true;
    const markRead = async () => {
      try {
        await api.put(`/notifications/${notificationId}/read`);
        if (active) {
          setNotifications((items) => items.map((item) => (
            String(item.id) === notificationId ? { ...item, isRead: true } : item
          )));
          window.dispatchEvent(new Event('homeease:notifications-read'));
        }
      } catch (markError) {
        console.error('Failed to mark notification as read:', markError);
        if (active) setError(markError.response?.data?.message || 'This notification could not be marked as read.');
      }
    };
    markRead();
    return () => {
      active = false;
    };
  }, [notification, notificationId]);

  const getIcon = (type) => {
    if (type === 'booking') return <Hammer className="h-5 w-5 text-amber-300" />;
    if (type === 'payment') return <CreditCard className="h-5 w-5 text-emerald-300" />;
    return <Info className="h-5 w-5 text-primary-300" />;
  };

  const formatDate = (createdAt) => new Date(createdAt).toLocaleString([], {
    dateStyle: 'long',
    timeStyle: 'short',
  });

  const handleMarkAllRead = async () => {
    try {
      await api.put('/notifications/mark-read');
      setNotifications((items) => items.map((item) => ({ ...item, isRead: true })));
      window.dispatchEvent(new Event('homeease:notifications-read'));
    } catch (markError) {
      console.error('Failed to mark notifications as read:', markError);
      setError(markError.response?.data?.message || 'Notifications could not be marked as read.');
    }
  };

  if (loading) {
    return <div className="flex min-h-[60vh] items-center justify-center"><div className="h-10 w-10 animate-spin rounded-full border-b-2 border-primary-500" /></div>;
  }

  if (notificationId) {
    return (
      <div className="mx-auto max-w-3xl px-5 pb-20 pt-8 sm:px-8">
        <button type="button" onClick={() => navigate('/notifications')} className="inline-flex items-center gap-2 text-sm font-medium text-dark-300 transition hover:text-white"><ArrowLeft className="h-4 w-4" /> All notifications</button>
        {error && <div role="alert" className="mt-5 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-200">{error}</div>}
        {!notification ? (
          <div className="mt-6 rounded-3xl border border-white/10 bg-dark-900/70 p-8 text-center">
            <Bell className="mx-auto h-10 w-10 text-dark-400" />
            <h1 className="mt-4 text-xl font-bold text-white">Notification not found</h1>
            <p className="mt-2 text-sm text-dark-300">It may have been removed or is not available to your account.</p>
          </div>
        ) : (
          <article className="glass-panel mt-6 rounded-3xl border border-white/10 p-7 shadow-2xl sm:p-10">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-dark-950/70">{getIcon(notification.type)}</div>
            <p className="mt-6 text-xs font-semibold uppercase tracking-widest text-primary-300">{notification.type || 'Update'}</p>
            <h1 className="mt-2 font-display text-3xl font-bold text-white">{notification.title}</h1>
            <p className="mt-3 text-sm text-dark-400">{formatDate(notification.createdAt)}</p>
            <div className="my-7 border-t border-white/10" />
            <p className="whitespace-pre-wrap text-base leading-8 text-dark-100">{notification.message}</p>
            {notification.isRead && <p className="mt-8 inline-flex items-center gap-2 text-xs text-emerald-300"><Check className="h-4 w-4" /> Read</p>}
          </article>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-5 pb-20 pt-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary-300"><Bell className="h-4 w-4" /> Your updates</p>
          <h1 className="mt-2 font-display text-3xl font-bold text-white">Notifications</h1>
          <p className="mt-2 text-sm text-dark-300">Open any message to read the full details.</p>
        </div>
        {notifications.some((item) => !item.isRead) && <button type="button" onClick={handleMarkAllRead} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-dark-900 px-4 py-2.5 text-sm font-medium text-dark-200 transition hover:bg-dark-800 hover:text-white"><Check className="h-4 w-4" /> Mark all as read</button>}
      </div>
      {error && <div role="alert" className="mt-5 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-200">{error}</div>}
      {notifications.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-white/10 bg-dark-900/60 p-10 text-center">
          <Bell className="mx-auto h-10 w-10 text-dark-400" />
          <h2 className="mt-4 font-semibold text-white">You are all caught up</h2>
          <p className="mt-2 text-sm text-dark-300">New booking and account updates will appear here.</p>
          <Link to="/book" className="mt-6 inline-flex rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-500">Browse services</Link>
        </div>
      ) : (
        <div className="mt-7 space-y-3">
          {notifications.map((item) => (
            <Link
              key={item.id}
              to={getNotificationDestination(item, user)}
              onClick={async (event) => {
                if (item.isRead) return;
                event.preventDefault();
                try {
                  await api.put(`/notifications/${item.id}/read`);
                  window.dispatchEvent(new Event('homeease:notifications-read'));
                } catch (markError) {
                  console.error('Failed to mark notification as read:', markError);
                }
                navigate(getNotificationDestination(item, user));
              }}
              className={`flex gap-4 rounded-2xl border p-5 transition hover:border-primary-400/30 ${item.isRead ? 'border-white/5 bg-dark-900/50' : 'border-primary-400/20 bg-dark-900/80'}`}
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/5 bg-dark-950">{getIcon(item.type)}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="font-semibold text-white">{item.title}</span>
                  {!item.isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-primary-400" />}
                </span>
                <span className="mt-1 block line-clamp-2 text-sm leading-relaxed text-dark-300">{item.message}</span>
                <span className="mt-2 block text-xs font-semibold text-primary-300">{getNotificationActionLabel(item, user)}</span>
                <span className="mt-2 block text-xs text-dark-400">{formatDate(item.createdAt)}</span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

export default Notifications;
