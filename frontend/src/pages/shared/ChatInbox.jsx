import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, MessageCircle, Trash2 } from 'lucide-react';
import api from '../../services/api.js';
import { getSocket } from '../../services/socket.js';
import BookingCommunication from '../../components/BookingCommunication.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const ChatInbox = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deletingBookingId, setDeletingBookingId] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const selectedBookingId = searchParams.get('bookingId');

  useEffect(() => {
    let active = true;
    const loadBookings = async () => {
      try {
        const response = await api.get('/bookings');
        if (active) {
          const hiddenChatField = user?.role === 'customer' ? 'customerChatHidden' : 'providerChatHidden';
          setBookings(response.data.filter((booking) => booking.providerId && !booking[hiddenChatField]));
          setError('');
        }
      } catch (requestError) {
        console.error('Failed to load chat bookings:', requestError);
        if (active) setError(requestError.response?.data?.message || 'Unable to load your conversations.');
      } finally {
        if (active) setLoading(false);
      }
    };
    const socket = getSocket();
    loadBookings();
    socket?.on('chatMessage', loadBookings);
    return () => {
      active = false;
      socket?.off('chatMessage', loadBookings);
    };
  }, [user?.id, user?.role]);

  const deleteChat = async (booking) => {
    if (!window.confirm('Remove this chat from your chat list? The booking and the other participant’s chat will remain.')) return;

    setDeleteError('');
    setDeletingBookingId(booking.id);
    try {
      await api.delete(`/communication/bookings/${booking.id}`);
      setBookings((current) => current.filter((item) => item.id !== booking.id));
      window.dispatchEvent(new Event('homeease:notifications-read'));
    } catch (requestError) {
      console.error('Failed to remove chat:', requestError);
      setDeleteError(requestError.response?.data?.message || 'Unable to remove this chat. Please try again.');
    } finally {
      setDeletingBookingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-5 pb-20 pt-8 sm:px-8">
      <div className="mb-8 flex items-center gap-4">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary-500/20 bg-primary-500/10 text-primary-300">
          <MessageCircle className="h-7 w-7" />
        </span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary-300">Your conversations</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Booking chat</h1>
          <p className="mt-1 text-sm text-dark-300">Message customers and providers about your service bookings.</p>
        </div>
      </div>

      {error && <div role="alert" className="mb-5 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-200">{error}</div>}
      {deleteError && <div role="alert" className="mb-5 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-200">{deleteError}</div>}
      {loading ? (
        <div className="flex min-h-40 items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-primary-500" />
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-dark-900/60 p-10 text-center">
          <MessageCircle className="mx-auto h-10 w-10 text-dark-400" />
          <h2 className="mt-4 font-semibold text-white">No conversations yet</h2>
          <p className="mt-2 text-sm text-dark-300">
            {user?.role === 'customer'
              ? 'Your chat will be available after a provider is assigned to a booking.'
              : 'Your assigned bookings will appear here.'}
          </p>
          {user?.role === 'customer' && (
            <Link to="/history" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-500">
              View bookings <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((booking) => {
            const otherParty = user?.role === 'customer' ? booking.Provider : booking.Customer;
            return (
              <article key={booking.id} className="rounded-2xl border border-white/10 bg-dark-900/70 p-5">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-white">{booking.Service?.name || 'Service booking'}</h2>
                    <p className="mt-1 text-sm text-dark-300">
                      {user?.role === 'customer' ? 'Provider' : 'Customer'}: {otherParty?.name || 'Booking participant'}
                    </p>
                    <p className="mt-1 text-xs text-dark-400">
                      {booking.scheduledDate} · {booking.scheduledTime} · Booking {booking.id.slice(0, 8)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-white/10 bg-dark-950 px-3 py-1 text-xs capitalize text-dark-200">
                      {booking.status.replaceAll('_', ' ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteChat(booking)}
                      disabled={deletingBookingId === booking.id}
                      aria-label={`Delete chat for ${booking.Service?.name || 'service booking'}`}
                      title="Remove chat from your list"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/20 bg-red-400/10 px-2.5 py-1.5 text-xs font-medium text-red-200 transition-colors hover:bg-red-400/20 disabled:cursor-wait disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {deletingBookingId === booking.id ? 'Removing…' : 'Delete chat'}
                    </button>
                  </div>
                </div>
                <BookingCommunication
                  booking={booking}
                  autoOpenChat={selectedBookingId === booking.id}
                />
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ChatInbox;
