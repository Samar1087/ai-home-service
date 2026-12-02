import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Flag, ImagePlus, MessageCircle, Send, X } from 'lucide-react';
import api from '../services/api.js';
import { getSocket } from '../services/socket.js';
import { useAuth } from '../context/AuthContext.jsx';

const mergeMessages = (...messageLists) => {
  const messagesById = new Map();
  messageLists.flat().forEach((message) => messagesById.set(message.id, message));
  return [...messagesById.values()].sort((first, second) => (
    new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime()
  ));
};

const BookingCommunication = ({ booking, autoOpenChat = false }) => {
  const { user } = useAuth();
  const [view, setView] = useState(null);
  const [messages, setMessages] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [draftMessage, setDraftMessage] = useState('');
  const [draftImage, setDraftImage] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const bottomRef = useRef(null);
  const canChat = Boolean(booking.providerId);

  useEffect(() => {
    if (autoOpenChat) setView('chat');
  }, [autoOpenChat]);

  useEffect(() => {
    if (view !== 'chat') return undefined;

    let active = true;
    const socket = getSocket();
    const markChatRead = async () => {
      try {
        await api.put(`/communication/bookings/${booking.id}/read`);
        window.dispatchEvent(new Event('homeease:notifications-read'));
      } catch (requestError) {
        console.error('Failed to mark booking chat as read:', requestError);
        if (active) setError(requestError.response?.data?.message || 'Unable to update chat notifications.');
      }
    };
    const handleMessage = (message) => {
      if (message.bookingId === booking.id) {
        setMessages((current) => mergeMessages(current, [message]));
        markChatRead();
      }
    };

    const loadMessages = async (showLoading = false) => {
      if (showLoading) setLoading(true);
      try {
        const response = await api.get(`/communication/bookings/${booking.id}/messages`);
        if (active) {
          setMessages((current) => mergeMessages(current, response.data));
          setError('');
        }
      } catch (requestError) {
        if (active) setError(requestError.response?.data?.message || 'Unable to load messages.');
      } finally {
        if (active && showLoading) setLoading(false);
      }
    };

    setError('');
    loadMessages(true);
    markChatRead();
    socket?.on('chatMessage', handleMessage);
    socket?.on('connect', loadMessages);
    return () => {
      active = false;
      socket?.off('chatMessage', handleMessage);
      socket?.off('connect', loadMessages);
    };
  }, [booking.id, view]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages]);

  const openComplaints = async () => {
    setView('complaint');
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const response = await api.get('/communication/mine', { params: { bookingId: booking.id } });
      setComplaints(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load your complaints.');
    } finally {
      setLoading(false);
    }
  };

  const handleImageSelect = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Chat image must be 2MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setDraftImage(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsDataURL(file);
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    const message = draftMessage.trim();
    if ((!message && !draftImage) || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const response = await api.post(`/communication/bookings/${booking.id}/messages`, {
        message,
        ...(draftImage ? { imageUrl: draftImage } : {}),
      });
      setMessages((current) => current.some((item) => item.id === response.data.id) ? current : [...current, response.data]);
      setDraftMessage('');
      setDraftImage('');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to send your message.');
    } finally {
      setSubmitting(false);
    }
  };

  const openChat = () => {
    setView('chat');
    setError('');
  };

  const submitComplaint = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const response = await api.post('/communication', {
        bookingId: booking.id,
        subject,
        description,
      });
      setComplaints((current) => [response.data, ...current]);
      setSubject('');
      setDescription('');
      setSuccess('Your complaint has been sent to the admin team.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to submit your complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  const close = () => {
    setView(null);
    setError('');
    setSuccess('');
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={openChat}
          disabled={!canChat}
          title={canChat ? 'Message the other booking participant' : 'Chat opens when a provider is assigned'}
          className="inline-flex items-center gap-2 rounded-xl border border-primary-500/20 bg-primary-500/10 px-3.5 py-2 text-xs font-semibold text-primary-300 transition-colors hover:bg-primary-500/20 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <MessageCircle className="h-4 w-4" /> Chat
        </button>
        <button
          type="button"
          onClick={openComplaints}
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-dark-900 px-3.5 py-2 text-xs font-semibold text-dark-200 transition-colors hover:border-primary-500/30 hover:text-white"
        >
          <Flag className="h-4 w-4" /> Report an issue
        </button>
      </div>

      {view && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={(event) => { if (event.target === event.currentTarget) close(); }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="booking-communication-title"
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-dark-900 shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <h2 id="booking-communication-title" className="font-display text-lg font-bold text-white">
                  {view === 'chat' ? 'Booking chat' : 'Report an issue'}
                </h2>
                <p className="mt-1 text-xs text-dark-300">{booking.Service?.name || 'Service booking'} · {booking.id.slice(0, 8)}</p>
              </div>
              <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-2 text-dark-300 hover:bg-white/5 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="flex gap-2 border-b border-white/5 px-5 py-3">
              <button type="button" onClick={() => { setView('chat'); setError(''); setSuccess(''); }} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${view === 'chat' ? 'bg-primary-500/15 text-primary-300' : 'text-dark-300 hover:text-white'}`}>
                Chat
              </button>
              <button type="button" onClick={openComplaints} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${view === 'complaint' ? 'bg-primary-500/15 text-primary-300' : 'text-dark-300 hover:text-white'}`}>
                Complaints
              </button>
            </div>

            {error && (
              <div role="alert" className="mx-5 mt-4 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}
            {success && <p role="status" className="mx-5 mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-300">{success}</p>}

            {view === 'chat' ? (
              <>
                <div className="min-h-56 flex-1 space-y-3 overflow-y-auto p-5">
                  {!canChat && <p className="rounded-xl bg-dark-950 p-4 text-sm text-dark-300">Chat will be available once a provider is assigned.</p>}
                  {loading ? <p className="text-center text-xs text-dark-400">Loading messages…</p> : messages.map((message) => {
                    const isOwn = message.senderId === user?.id;
                    return (
                      <div key={message.id} className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${isOwn ? 'bg-primary-600 text-white' : 'bg-dark-950 text-dark-100'}`}>
                          <p className="mb-1 text-[10px] font-semibold opacity-75">{isOwn ? 'You' : message.Sender?.name || 'Booking participant'}</p>
                          {message.imageUrl && (
                            <img src={message.imageUrl} alt="Chat attachment" className="mb-2 max-h-48 rounded-lg object-cover border border-white/10" />
                          )}
                          {message.message && <p className="whitespace-pre-wrap break-words text-sm">{message.message}</p>}
                          <time className="mt-1 block text-right text-[9px] opacity-60">{new Date(message.createdAt).toLocaleString()}</time>
                        </div>
                      </div>
                    );
                  })}
                  {!loading && canChat && messages.length === 0 && <p className="py-12 text-center text-sm text-dark-400">No messages yet. Send a message to start the conversation.</p>}
                  <div ref={bottomRef} />
                </div>
                <form onSubmit={sendMessage} className="border-t border-white/10 p-4 space-y-2">
                  {draftImage && (
                    <div className="relative inline-block">
                      <img src={draftImage} alt="Preview" className="h-16 w-16 rounded-lg object-cover border border-white/10" />
                      <button
                        type="button"
                        onClick={() => setDraftImage('')}
                        className="absolute -top-1.5 -right-1.5 rounded-full bg-red-600 p-0.5 text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-end gap-2">
                    <label className={`cursor-pointer rounded-xl border border-white/10 bg-dark-950 p-3 text-dark-300 hover:text-white ${!canChat || submitting ? 'opacity-50 pointer-events-none' : ''}`} title="Attach image">
                      <ImagePlus className="h-4 w-4" />
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleImageSelect} disabled={!canChat || submitting} />
                    </label>
                    <textarea
                      aria-label="Write a message"
                      value={draftMessage}
                      onChange={(event) => setDraftMessage(event.target.value)}
                      maxLength={2000}
                      rows={2}
                      placeholder={canChat ? 'Write a message…' : 'A provider must be assigned before chatting'}
                      disabled={!canChat || submitting}
                      className="glass-input max-h-28 min-h-12 flex-1 resize-y rounded-xl px-3 py-2.5 text-sm disabled:opacity-50"
                    />
                    <button type="submit" disabled={!canChat || (!draftMessage.trim() && !draftImage) || submitting} aria-label="Send message" className="rounded-xl bg-primary-600 p-3 text-white hover:bg-primary-500 disabled:cursor-not-allowed disabled:opacity-50">
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                <form onSubmit={submitComplaint} className="space-y-3">
                  <label className="block text-xs font-semibold text-dark-200">
                    Subject
                    <input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={160} required className="glass-input mt-1.5 w-full rounded-xl px-3 py-2.5 text-sm" placeholder="Briefly describe the issue" />
                  </label>
                  <label className="block text-xs font-semibold text-dark-200">
                    Details
                    <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={3000} rows={4} required className="glass-input mt-1.5 w-full resize-y rounded-xl px-3 py-2.5 text-sm" placeholder="Tell the admin team what happened" />
                  </label>
                  <button type="submit" disabled={submitting} className="rounded-xl bg-primary-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-primary-500 disabled:opacity-50">
                    {submitting ? 'Submitting…' : 'Submit complaint'}
                  </button>
                </form>

                <div className="border-t border-white/10 pt-4">
                  <h3 className="mb-3 text-sm font-bold text-white">Your reports for this booking</h3>
                  {loading ? <p className="text-xs text-dark-400">Loading reports…</p> : complaints.length === 0 ? (
                    <p className="text-xs text-dark-400">No complaints submitted for this booking.</p>
                  ) : (
                    <div className="space-y-3">
                      {complaints.map((complaint) => (
                        <article key={complaint.id} className="rounded-xl border border-white/5 bg-dark-950 p-3">
                          <div className="flex items-start justify-between gap-3">
                            <h4 className="text-sm font-semibold text-white">{complaint.subject}</h4>
                            <span className="shrink-0 rounded-full bg-primary-500/10 px-2 py-1 text-[10px] font-semibold capitalize text-primary-300">{complaint.status.replaceAll('_', ' ')}</span>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-xs text-dark-300">{complaint.description}</p>
                          {complaint.adminResponse && <p className="mt-3 border-t border-white/5 pt-3 text-xs text-emerald-300"><strong>Admin response:</strong> {complaint.adminResponse}</p>}
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>,
        document.body
      )}
    </>
  );
};

export default BookingCommunication;
