import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Bell, LogOut, User, Menu, X, Shield, Hammer, MessageCircle } from 'lucide-react';
import api from '../services/api.js';
import { getSocket } from '../services/socket.js';
import NotificationDrawer from './NotificationDrawer.jsx';
import { getNotificationDestination } from '../services/notificationNavigation.js';

const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [isNotifOpen, setIsNotifOpen] = useState(false);

  useEffect(() => {
    if (!user) return;

    const fetchUnreadCount = async () => {
      try {
        const response = await api.get('/notifications');
        const unread = response.data.filter(n => !n.isRead).length;
        setUnreadCount(unread);
      } catch (error) {
        console.error('Failed to load notifications count', error);
      }
    };

    const fetchUnreadChatCount = async () => {
      try {
        const response = await api.get('/communication/unread');
        setUnreadChatCount(response.data.count);
      } catch (error) {
        console.error('Failed to load unread chat count', error);
      }
    };

    const handleNotificationsRead = () => {
      fetchUnreadCount();
      fetchUnreadChatCount();
    };
    window.addEventListener('homeease:notifications-read', handleNotificationsRead);
    fetchUnreadCount();
    fetchUnreadChatCount();

    const socket = getSocket();
    if (socket) {
      const handleNotification = (notification) => {
        setUnreadCount(prev => prev + 1);
        if (notification.type === 'chat') {
          setUnreadChatCount((current) => current + 1);
        }
      };
      socket.on('notification', handleNotification);
      return () => {
        socket.off('notification', handleNotification);
        window.removeEventListener('homeease:notifications-read', handleNotificationsRead);
      };
    }
    return () => window.removeEventListener('homeease:notifications-read', handleNotificationsRead);
  }, [user]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (path) => location.pathname === path;

  const linkClass = (path) => `
    px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200
    ${isActive(path)
      ? 'bg-primary-100 text-primary-700 border border-primary-200'
      : 'text-stone-600 hover:text-stone-950 hover:bg-stone-200/70'
    }
  `;

  const homeAnchor = (section) => `${location.pathname === '/' ? '' : '/'}#${section}`;

  return (
    <nav className="sticky top-0 z-40 border-b border-[#e7e1d9] bg-[#f5f2ec]/95 px-6 py-4 shadow-sm backdrop-blur-xl">
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        {/* Logo */}
        <Link to="/" className="flex items-center gap-2 text-2xl font-bold tracking-tight font-display text-stone-950">
          <Hammer className="text-primary-600 h-7 w-7" />
          HomeEase <span className="text-xs px-2 py-0.5 bg-primary-100 text-primary-700 rounded-full font-sans border border-primary-200">AI</span>
        </Link>

        {/* Desktop Nav Items */}
        <div className="hidden md:flex items-center gap-3">
          {location.pathname === '/' && (
            <>
              <a href={homeAnchor('services')} className="px-3 py-2 text-sm font-medium text-stone-600 transition-colors hover:text-stone-950">Services</a>
              <a href={homeAnchor('how-it-works')} className="px-3 py-2 text-sm font-medium text-stone-600 transition-colors hover:text-stone-950">How it works</a>
              <div className="h-6 w-px bg-stone-300 mx-1" />
            </>
          )}
          {user ? (
            <>
              {/* Customer Links */}
              {user.role === 'customer' && (
                <>
                  <Link to="/book" className={linkClass('/book')}>Book Service</Link>
                  <Link to="/history" className={linkClass('/history')}>Dashboard</Link>
                  <Link to="/chat" className={`${linkClass('/chat')} relative inline-flex items-center gap-1.5`}>
                    <MessageCircle className="h-4 w-4" /> Chat
                    {unreadChatCount > 0 && <span aria-label={`${unreadChatCount} unread messages`} className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">{unreadChatCount}</span>}
                  </Link>
                </>
              )}

              {/* Provider Links */}
              {user.role === 'provider' && (
                <>
                  <Link to="/provider" className={linkClass('/provider')}>Dashboard</Link>
                  <Link to="/chat" className={`${linkClass('/chat')} relative inline-flex items-center gap-1.5`}>
                    <MessageCircle className="h-4 w-4" /> Chat
                    {unreadChatCount > 0 && <span aria-label={`${unreadChatCount} unread messages`} className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">{unreadChatCount}</span>}
                  </Link>
                </>
              )}

              {/* Admin Links */}
              {user.role === 'admin' && (
                <>
                  <Link to="/" className={linkClass('/')}>Website</Link>
                  <Link to="/admin" className={linkClass('/admin')}>Dashboard</Link>
                  <Link to="/admin/verify" className={linkClass('/admin/verify')}>Verifications</Link>
                  <Link to="/admin/payments" className={linkClass('/admin/payments')}>Revenue</Link>
                </>
              )}

              <div className="h-6 w-px bg-stone-300 mx-2" />

              {/* User badge */}
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-stone-200 text-xs text-stone-700">
                {user.profileImage ? (
                  <img src={user.profileImage} alt="" className="h-6 w-6 rounded-full object-cover" />
                ) : user.role === 'admin' ? (
                  <Shield className="h-3.5 w-3.5 text-red-500" />
                ) : user.role === 'provider' ? (
                  <Hammer className="h-3.5 w-3.5 text-yellow-500" />
                ) : (
                  <User className="h-3.5 w-3.5 text-primary-400" />
                )}
                <Link
                  to="/profile"
                  aria-label={`View profile for ${user.name}`}
                  className="font-medium text-stone-700 transition-colors hover:text-primary-700 focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  {user.name}
                </Link>
              </div>

              {/* Notification icon */}
              <button
                onClick={() => setIsNotifOpen(true)}
                className="relative p-2.5 rounded-full bg-white hover:bg-stone-100 border border-stone-200 text-stone-600 hover:text-stone-950 transition-all"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center bg-primary-600 text-white text-[10px] font-bold rounded-full border border-[#f5f2ec] animate-pulse">
                    {unreadCount}
                  </span>
                )}
              </button>

              {/* Logout */}
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 p-2.5 rounded-full bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition-all cursor-pointer"
                title="Logout"
              >
                <LogOut className="h-5 w-5" />
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="px-4 py-2 text-sm font-medium text-stone-600 hover:text-stone-950">Login</Link>
              <Link to="/register" className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-primary-600 to-primary-700 hover:from-primary-500 hover:to-primary-600 text-white shadow-lg shadow-primary-950/40 border border-primary-500/20 transition-all">
                Get Started
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu toggle */}
        <div className="md:hidden flex items-center gap-3">
          {user && (
            <button
              onClick={() => setIsNotifOpen(true)}
              className="relative p-2 rounded-full bg-white border border-stone-200 text-stone-600"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-5 w-5 flex items-center justify-center bg-primary-600 text-white text-[9px] font-bold rounded-full">
                  {unreadCount}
                </span>
              )}
            </button>
          )}
          <button
            onClick={() => setIsOpen(!isOpen)}
            className="p-2 rounded-xl bg-white border border-stone-200 text-stone-700"
          >
            {isOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Nav Links */}
      {isOpen && (
        <div className="md:hidden mt-4 pt-4 border-t border-stone-200 flex flex-col gap-2">
          {location.pathname === '/' && (
            <>
              <a href={homeAnchor('services')} onClick={() => setIsOpen(false)} className="px-4 py-2.5 rounded-lg text-sm text-stone-600 hover:bg-stone-200/70">Services</a>
              <a href={homeAnchor('how-it-works')} onClick={() => setIsOpen(false)} className="px-4 py-2.5 rounded-lg text-sm text-stone-600 hover:bg-stone-200/70">How it works</a>
            </>
          )}
          {user ? (
            <>
              <Link
                to="/profile"
                onClick={() => setIsOpen(false)}
                aria-label={`View profile for ${user.name}`}
                className="px-4 py-2.5 rounded-lg text-sm font-semibold text-stone-800 hover:bg-stone-200/70"
              >
                {user.name}
              </Link>
              {user.role === 'customer' && (
                <>
                  <Link to="/book" onClick={() => setIsOpen(false)} className="px-4 py-2.5 rounded-lg text-sm text-stone-600 hover:bg-stone-200/70">Book Service</Link>
                  <Link to="/history" onClick={() => setIsOpen(false)} className="px-4 py-2.5 rounded-lg text-sm text-stone-600 hover:bg-stone-200/70">Dashboard</Link>
                  <Link to="/chat" onClick={() => setIsOpen(false)} className="flex items-center justify-between rounded-lg px-4 py-2.5 text-sm text-stone-600 hover:bg-stone-200/70">
                    <span className="inline-flex items-center gap-2"><MessageCircle className="h-4 w-4" /> Chat</span>
                    {unreadChatCount > 0 && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">{unreadChatCount} new</span>}
                  </Link>
                </>
              )}
              {user.role === 'provider' && (
                <>
                  <Link to="/provider" onClick={() => setIsOpen(false)} className="px-4 py-2.5 rounded-lg text-sm text-stone-600 hover:bg-stone-200/70">Dashboard</Link>
                  <Link to="/chat" onClick={() => setIsOpen(false)} className="flex items-center justify-between rounded-lg px-4 py-2.5 text-sm text-stone-600 hover:bg-stone-200/70">
                    <span className="inline-flex items-center gap-2"><MessageCircle className="h-4 w-4" /> Chat</span>
                    {unreadChatCount > 0 && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">{unreadChatCount} new</span>}
                  </Link>
                </>
              )}
              {user.role === 'admin' && (
                <>
                  <Link to="/" onClick={() => setIsOpen(false)} className="px-4 py-2.5 rounded-lg text-sm text-stone-600 hover:bg-stone-200/70">View website</Link>
                  <Link to="/admin" onClick={() => setIsOpen(false)} className="px-4 py-2.5 rounded-lg text-sm text-stone-600 hover:bg-stone-200/70">Dashboard</Link>
                  <Link to="/admin/verify" onClick={() => setIsOpen(false)} className="px-4 py-2.5 rounded-lg text-sm text-stone-600 hover:bg-stone-200/70">Verifications</Link>
                  <Link to="/admin/payments" onClick={() => setIsOpen(false)} className="px-4 py-2.5 rounded-lg text-sm text-stone-600 hover:bg-stone-200/70">Revenue</Link>
                </>
              )}
              <hr className="border-stone-200 my-2" />
              <button
                onClick={handleLogout}
                className="w-full flex items-center justify-between px-4 py-2.5 rounded-lg text-sm text-red-400 hover:bg-red-500/10"
              >
                <span>Sign Out</span>
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <Link to="/login" onClick={() => setIsOpen(false)} className="px-4 py-2.5 rounded-lg text-sm text-stone-600">Login</Link>
              <Link to="/register" onClick={() => setIsOpen(false)} className="mx-4 my-2 px-4 py-2.5 text-center rounded-xl bg-primary-600 text-white font-semibold">
                Get Started
              </Link>
            </>
          )}
        </div>
      )}

      {/* Notification Drawer Component */}
      <NotificationDrawer
        isOpen={isNotifOpen}
        userRole={user?.role}
        onClose={() => setIsNotifOpen(false)}
        onMarkAllRead={() => {
          setUnreadCount(0);
          setUnreadChatCount(0);
        }}
        onOpenNotification={async (notification) => {
          setIsNotifOpen(false);
          if (!notification.isRead) {
            try {
              await api.put(`/notifications/${notification.id}/read`);
              window.dispatchEvent(new Event('homeease:notifications-read'));
            } catch (error) {
              console.error('Failed to mark notification as read:', error);
            }
          }
          navigate(getNotificationDestination(notification, user));
        }}
        onViewAll={() => {
          setIsNotifOpen(false);
          navigate('/notifications');
        }}
      />
    </nav>
  );
};

export default Navbar;
