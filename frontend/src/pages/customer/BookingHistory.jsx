import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../../services/api.js';
import { getSocket } from '../../services/socket.js';
import { Hammer, Calendar, Clock, MapPin, CheckCircle, RefreshCw, XCircle, ArrowDown, BriefcaseBusiness, CircleDollarSign, ClipboardCheck } from 'lucide-react';
import LiveTracker from '../../components/LiveTracker.jsx';
import ReviewsDialog from '../../components/ReviewsDialog.jsx';
import BookingCommunication from '../../components/BookingCommunication.jsx';
import PaymentMethod from '../../components/PaymentMethod.jsx';
import { submitJazzCashCheckout } from '../../services/payment.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications } from '../../context/useNotifications.js';

const getCompletedPayment = (booking) => {
  const payments = Array.isArray(booking.Payment) ? booking.Payment : booking.Payment ? [booking.Payment] : [];
  return payments.find((payment) => payment.status === 'completed');
};

const getPendingCashPayment = (booking) => {
  const payments = Array.isArray(booking.Payment) ? booking.Payment : booking.Payment ? [booking.Payment] : [];
  return payments.find((payment) => payment.paymentMethod === 'cod' && payment.status === 'pending');
};

const getPendingJazzCashPayment = (booking) => {
  const payments = Array.isArray(booking.Payment) ? booking.Payment : booking.Payment ? [booking.Payment] : [];
  return payments.find((payment) => payment.paymentMethod === 'jazzcash' && payment.status === 'pending');
};

const BookingHistory = () => {
  const { user } = useAuth();
  const { notify } = useNotifications();
  const location = useLocation();
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('active'); // 'active' or 'history'
  
  // Payment Modal/State
  const [payingBooking, setPayingBooking] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('jazzcash');
  const [paymentError, setPaymentError] = useState('');
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [cancelingPaymentId, setCancelingPaymentId] = useState(null);
  const [paymentReceipt, setPaymentReceipt] = useState(null);
  const [focusedBookingId, setFocusedBookingId] = useState(null);
  const [approvingQuoteId, setApprovingQuoteId] = useState(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState(null);

  // Review Modal State
  const [reviewBookingId, setReviewBookingId] = useState(null);

  // Reschedule Modal State
  const [reschedulingBooking, setReschedulingBooking] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleSubmitting, setRescheduleSubmitting] = useState(false);

  // Tracking Modal
  const [trackingBooking, setTrackingBooking] = useState(null);

  const fetchBookings = async () => {
    try {
      setLoading(true);
      const response = await api.get('/bookings');
      setBookings(response.data);
    } catch (error) {
      console.error('Failed to load bookings:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBookings();

    const socket = getSocket();
    if (socket) {
      // Listen for dynamic booking updates
      const handleStatusUpdate = ({ bookingId, status, providerId }) => {
        setBookings(prev => prev.map(b => {
          if (b.id === bookingId) {
            return { ...b, status, ...(providerId && { providerId }) };
          }
          return b;
        }));
        // Reload details if booking changes
        fetchBookings();
      };

      const handlePaymentUpdate = ({ bookingId, paymentStatus }) => {
        setBookings(prev => prev.map(b => {
          if (b.id === bookingId) {
            return { ...b, paymentStatus };
          }
          return b;
        }));
      };
      const handleQuoteUpdate = () => fetchBookings();

      socket.on('bookingStatusUpdate', handleStatusUpdate);
      socket.on('paymentStatusUpdate', handlePaymentUpdate);
      socket.on('bookingQuoteUpdate', handleQuoteUpdate);

      return () => {
        socket.off('bookingStatusUpdate', handleStatusUpdate);
        socket.off('paymentStatusUpdate', handlePaymentUpdate);
        socket.off('bookingQuoteUpdate', handleQuoteUpdate);
      };
    }
  }, []);

  useEffect(() => {
    const bookingId = new URLSearchParams(location.search).get('bookingId');
    const booking = bookings.find((item) => item.id === bookingId);
    if (!booking || loading) return undefined;

    const isSettled = ['paid', 'refunded', 'partially_refunded'].includes(booking.paymentStatus);
    const targetTab = booking.status === 'cancelled'
      || (booking.status === 'completed' && isSettled)
      ? 'history'
      : 'active';
    setFocusedBookingId(bookingId);
    if (activeTab !== targetTab) {
      setActiveTab(targetTab);
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      document.getElementById(`booking-${bookingId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [activeTab, bookings, loading, location.search]);

  const handleCancel = async (booking) => {
    const promptMsg = booking.status === 'on_the_way'
      ? 'The provider is already on the way. Cancelling now incurs a 10% cancellation fee (up to Rs. 500). Continue?'
      : 'Are you sure you want to cancel this booking? Any online payment will be refunded.';
    if (!window.confirm(promptMsg)) return;
    try {
      const response = await api.put(`/bookings/${booking.id}/cancel`);
      notify({
        title: 'Booking cancelled',
        message: response.data?.message || 'Your booking has been cancelled.',
        type: 'info',
      });
      fetchBookings();
    } catch (error) {
      notify({
        title: 'Cancellation failed',
        message: error.response?.data?.message || 'Failed to cancel booking.',
        type: 'error',
      });
    }
  };

  const openRescheduleModal = (booking) => {
    setReschedulingBooking(booking);
    setRescheduleDate(booking.scheduledDate || '');
    setRescheduleTime(booking.scheduledTime || '');
  };

  const handleRescheduleSubmit = async (e) => {
    e.preventDefault();
    if (!reschedulingBooking) return;
    setRescheduleSubmitting(true);
    try {
      await api.put(`/bookings/${reschedulingBooking.id}/reschedule`, {
        scheduledDate: rescheduleDate,
        scheduledTime: rescheduleTime,
      });
      notify({
        title: 'Booking rescheduled',
        message: `Updated to ${rescheduleDate} at ${rescheduleTime}.`,
        type: 'success',
      });
      setReschedulingBooking(null);
      await fetchBookings();
    } catch (error) {
      notify({
        title: 'Reschedule failed',
        message: error.response?.data?.message || 'Could not reschedule booking.',
        type: 'error',
      });
    } finally {
      setRescheduleSubmitting(false);
    }
  };

  const handleApproveQuote = async (bookingId) => {
    try {
      setApprovingQuoteId(bookingId);
      await api.put(`/bookings/${bookingId}/quote/approve`);
      await fetchBookings();
    } catch (error) {
      console.error('Failed to approve provider quote:', error);
      notify({
        title: 'Quote approval failed',
        message: error.response?.data?.message || 'Could not approve this provider quote.',
        type: 'error',
      });
    } finally {
      setApprovingQuoteId(null);
    }
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!payingBooking) return;

    setPaymentSubmitting(true);
    setPaymentError('');

    try {
      const response = await api.post('/payments', {
        bookingId: payingBooking.id,
        paymentMethod,
      });
      if (paymentMethod === 'jazzcash') {
        submitJazzCashCheckout(response.data.checkout);
        return;
      }

      setPaymentReceipt(response.data);
      setPayingBooking(null);
      fetchBookings();
    } catch (err) {
      const existingTxnRef = err.response?.data?.txnRefNo;
      if (existingTxnRef) {
        navigate(`/payment/result?txnRefNo=${encodeURIComponent(existingTxnRef)}`);
        return;
      }
      console.error('Payment checkout failed:', err);
      setPaymentError(err.response?.data?.message || err.message || 'Payment processing failed. Try again.');
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleSwitchToCash = async (booking, jazzCashPayment) => {
    if (!window.confirm(
      'Cancel this pending JazzCash attempt and switch to cash on delivery? If you already approved the payment in JazzCash, its confirmation may still arrive.',
    )) return;

    setCancelingPaymentId(jazzCashPayment.id);
    setPaymentError('');
    try {
      const response = await api.post(
        `/payments/jazzcash/${encodeURIComponent(jazzCashPayment.pp_TxnRefNo)}/cancel`,
      );
      setPaymentReceipt(response.data);
      setPayingBooking(null);
      await fetchBookings();
      notify({
        title: 'Cash on delivery selected',
        message: response.data.message,
        type: 'success',
      });
    } catch (error) {
      const message = error.response?.data?.message || 'Could not switch this booking to cash on delivery.';
      setPaymentError(message);
      notify({ title: 'Payment method could not be changed', message, type: 'error' });
      await fetchBookings();
    } finally {
      setCancelingPaymentId(null);
    }
  };

  const downloadInvoice = (booking) => {
    const inv = getCompletedPayment(booking);
    if (!inv) return;
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[character]);
    const serviceName = inv.serviceName || booking.Service?.name || 'Home service';
    const serviceCategory = inv.serviceCategory || booking.Service?.category || 'Service';
    
    const invoiceHtml = `
      <html>
      <head>
        <title>Invoice - ${inv.invoiceNumber}</title>
        <style>
          body { font-family: sans-serif; padding: 40px; color: #333; }
          .header { display: flex; justify-content: space-between; border-bottom: 2px solid #eee; padding-bottom: 20px; }
          .title { font-size: 24px; font-weight: bold; }
          .meta { font-size: 12px; color: #666; line-height: 1.5; }
          .details { margin-top: 40px; width: 100%; border-collapse: collapse; }
          .details th { background: #f5f5f5; text-align: left; padding: 10px; font-size: 14px; }
          .details td { padding: 12px 10px; border-bottom: 1px solid #eee; font-size: 14px; }
          .total { font-weight: bold; font-size: 18px; color: #1440d9; text-align: right; margin-top: 30px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="title">HOMEEASE INVOICE</div>
            <div class="meta" style="margin-top:5px;">Invoice Number: ${escapeHtml(inv.invoiceNumber)}<br/>Date: ${new Date(inv.createdAt).toLocaleDateString()}</div>
          </div>
          <div class="meta" style="text-align: right;">
            <strong>HomeEase Services Pvt Ltd</strong><br/>
            Sector F-8, Islamabad, Pakistan<br/>
            support@homeease.ai
          </div>
        </div>
        
        <div style="margin-top: 30px; font-size:14px;">
          <strong>Bill To:</strong><br/>
          Name: ${escapeHtml(booking.Customer?.name || 'Customer')}<br/>
          Address: ${escapeHtml(booking.address)}
        </div>
        <div style="margin-top: 16px; font-size:14px;">
          <strong>Job details:</strong><br/>
          Booking reference: ${escapeHtml(booking.id)}<br/>
          Scheduled: ${escapeHtml(booking.scheduledDate)} at ${escapeHtml(booking.scheduledTime)}<br/>
          Provider: ${escapeHtml(booking.Provider?.name || 'Not assigned')}<br/>
          Work requested: ${escapeHtml(booking.problemDescription || 'No additional details')}
        </div>

        <table class="details">
          <thead>
            <tr>
              <th>Service Item</th>
              <th>Category</th>
              <th>Payment Channel</th>
              <th>Transaction ID</th>
              <th style="text-align: right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>${escapeHtml(serviceName)}</td>
              <td>${escapeHtml(serviceCategory.toUpperCase())}</td>
              <td>${escapeHtml(inv.paymentMethod.toUpperCase())}</td>
              <td>${escapeHtml(inv.transactionId || 'COD - CASH')}</td>
              <td style="text-align: right; font-weight: bold;">Rs. ${parseFloat(inv.amount).toFixed(2)}</td>
            </tr>
          </tbody>
        </table>

        <div style="margin-top:20px; font-size:13px;">
          Transaction: ${escapeHtml(inv.description || `Payment for ${serviceName}`)}<br/>
          Payment status: ${escapeHtml(inv.status)}
        </div>
        <div class="total">
          TOTAL AMOUNT: Rs. ${parseFloat(inv.amount).toFixed(2)}
        </div>
        <div style="margin-top:50px; text-align:center; font-size:12px; color:#999;">
          Thank you for choosing HomeEase! Generated automatically.
        </div>
      </body>
      </html>
    `;
    
    const win = window.open('', '_blank');
    win.document.write(invoiceHtml);
    win.document.close();
  };

  const isPaymentSettled = (status) => ['paid', 'refunded', 'partially_refunded'].includes(status);

  const activeBookings = bookings.filter(b => 
    ['pending', 'accepted', 'on_the_way', 'in_progress', 'completed'].includes(b.status) &&
    !(b.status === 'completed' && isPaymentSettled(b.paymentStatus))
  );

  const historicalBookings = bookings.filter(b => 
    b.status === 'cancelled' || (b.status === 'completed' && isPaymentSettled(b.paymentStatus))
  );
  const completedBookings = bookings.filter(b => b.status === 'completed');
  const awaitingPayment = completedBookings.filter(b => b.paymentStatus === 'pending');
  const openBookings = bookings.filter(b => ['pending', 'accepted', 'on_the_way', 'in_progress'].includes(b.status));

  const getStatusBadge = (status) => {
    switch (status) {
      case 'pending':
        return <span className="px-2.5 py-1 bg-yellow-500/10 border border-yellow-500/20 text-yellow-500 rounded-full font-bold text-[10px]">Awaiting Match</span>;
      case 'accepted':
        return <span className="px-2.5 py-1 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-full font-bold text-[10px]">Accepted</span>;
      case 'on_the_way':
        return <span className="px-2.5 py-1 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 rounded-full font-bold text-[10px] animate-pulse">On the Way</span>;
      case 'in_progress':
        return <span className="px-2.5 py-1 bg-purple-500/10 border border-purple-500/20 text-purple-400 rounded-full font-bold text-[10px]">In Progress</span>;
      case 'completed':
        return <span className="px-2.5 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full font-bold text-[10px]">Work Completed</span>;
      case 'cancelled':
        return <span className="px-2.5 py-1 bg-red-500/10 border border-red-500/20 text-red-400 rounded-full font-bold text-[10px]">Cancelled</span>;
      default:
        return null;
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 pb-20 font-sans">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-5 mb-7 p-6 md:p-8 rounded-3xl border border-primary-500/15 bg-gradient-to-br from-primary-500/10 via-dark-900 to-dark-900">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] font-bold text-primary-300 mb-2">Customer dashboard</p>
          <h1 className="text-2xl md:text-3xl font-bold font-display text-white">Welcome back, {user?.name?.split(' ')[0] || 'there'}</h1>
          <p className="text-sm text-dark-300 mt-2">Keep an eye on upcoming visits, service progress, and payments.</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchBookings}
            className="p-3 rounded-xl bg-dark-900 hover:bg-dark-800 border border-white/5 text-dark-300 hover:text-white cursor-pointer transition-colors"
            title="Refresh bookings"
            aria-label="Refresh bookings"
          >
            <RefreshCw className="h-5 w-5" />
          </button>
          <Link
            to="/book"
            className="px-5 py-3 rounded-xl text-sm font-bold bg-primary-600 hover:bg-primary-500 text-white transition-colors"
          >
            Book a service
          </Link>
        </div>
      </div>

      {paymentReceipt && (
        <section role="status" aria-live="polite" className="mb-6 rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-5">
          <h2 className="font-display text-base font-bold text-emerald-300">
            {paymentReceipt.payment.status === 'completed' ? 'Payment successful' : 'Cash on delivery selected'}
          </h2>
          <p className="mt-1 text-sm text-white">
            {paymentReceipt.payment.description}
          </p>
          <div className="mt-3 grid gap-2 text-xs text-dark-200 sm:grid-cols-2">
            <p>Amount: Rs. {Number(paymentReceipt.payment.amount).toFixed(2)}</p>
            <p>Payment method: {paymentReceipt.payment.paymentMethod.toUpperCase()}</p>
            <p>Service: {paymentReceipt.payment.serviceName} ({paymentReceipt.payment.serviceCategory})</p>
            <p>Work requested: {paymentReceipt.booking.problemDescription || 'No additional details'}</p>
            <p>Status: {paymentReceipt.payment.status}</p>
            <p>Invoice: {paymentReceipt.payment.invoiceNumber}</p>
            <p>Transaction ID: {paymentReceipt.payment.transactionId || 'Cash on delivery'}</p>
            <p>Booking: {paymentReceipt.booking.id}</p>
            <p>Scheduled: {paymentReceipt.booking.scheduledDate} at {paymentReceipt.booking.scheduledTime}</p>
            <p>Provider: {paymentReceipt.booking.Provider?.name || 'Not assigned'}</p>
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-9">
        <button
          type="button"
          onClick={() => {
            setActiveTab('active');
            setTrackingBooking(null);
          }}
          className="glass-panel p-5 rounded-2xl border border-white/5 text-left cursor-pointer transition-all hover:-translate-y-1 hover:border-primary-500/30 hover:bg-primary-500/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
        >
          <div className="flex justify-between items-center">
            <span className="text-xs text-dark-300">Total requests</span>
            <BriefcaseBusiness className="h-4 w-4 text-primary-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-3">{bookings.length}</p>
          <p className="text-[10px] text-dark-400 mt-1">All your service bookings</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('active');
            setTrackingBooking(null);
            window.setTimeout(() => document.querySelector('[data-dashboard-tab="active"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
          }}
          className="glass-panel p-5 rounded-2xl border border-white/5 text-left cursor-pointer transition-all hover:-translate-y-1 hover:border-indigo-500/30 hover:bg-indigo-500/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <div className="flex justify-between items-center">
            <span className="text-xs text-dark-300">In progress</span>
            <Clock className="h-4 w-4 text-indigo-400" />
          </div>
          <p className="text-2xl font-bold text-indigo-300 mt-3">{openBookings.length}</p>
          <p className="text-[10px] text-dark-400 mt-1">Requests not yet completed</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('history');
            setTrackingBooking(null);
            setExpandedHistoryId(null);
          }}
          className="glass-panel p-5 rounded-2xl border border-white/5 text-left cursor-pointer transition-all hover:-translate-y-1 hover:border-emerald-500/30 hover:bg-emerald-500/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <div className="flex justify-between items-center">
            <span className="text-xs text-dark-300">Completed</span>
            <ClipboardCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-300 mt-3">{completedBookings.length}</p>
          <p className="text-[10px] text-dark-400 mt-1">Finished service visits</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('active');
            setTrackingBooking(null);
            const payableBooking = completedBookings.find((booking) =>
              booking.paymentStatus === 'pending'
              && !getPendingCashPayment(booking)
              && (!booking.quoteRequired || booking.quoteStatus === 'approved')
            );
            if (payableBooking) {
              setPayingBooking(payableBooking);
              setPaymentMethod('jazzcash');
              setPaymentError('');
            }
          }}
          className="glass-panel p-5 rounded-2xl border border-white/5 text-left cursor-pointer transition-all hover:-translate-y-1 hover:border-yellow-500/30 hover:bg-yellow-500/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500"
        >
          <div className="flex justify-between items-center">
            <span className="text-xs text-dark-300">Payment due</span>
            <CircleDollarSign className="h-4 w-4 text-yellow-400" />
          </div>
          <p className="text-2xl font-bold text-yellow-300 mt-3">{awaitingPayment.length}</p>
          <p className="text-[10px] text-dark-400 mt-1">Completed jobs awaiting payment</p>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-4 border-b border-white/5 mb-8">
        <button
          data-dashboard-tab="active"
          type="button"
          onClick={() => { setActiveTab('active'); setTrackingBooking(null); }}
          className={`pb-4 text-sm font-semibold border-b-2 transition-all cursor-pointer ${
            activeTab === 'active'
              ? 'border-primary-500 text-primary-400'
              : 'border-transparent text-dark-300 hover:text-white'
          }`}
        >
          Active Requests ({activeBookings.length})
        </button>
        <button
          type="button"
          onClick={() => { setActiveTab('history'); setTrackingBooking(null); }}
          className={`pb-4 text-sm font-semibold border-b-2 transition-all cursor-pointer ${
            activeTab === 'history'
              ? 'border-primary-500 text-primary-400'
              : 'border-transparent text-dark-300 hover:text-white'
          }`}
        >
          Service History ({historicalBookings.length})
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-20">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-500" />
        </div>
      ) : activeTab === 'active' ? (
        /* ACTIVE REQUESTS VIEW */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Active Job Cards */}
          <div className="lg:col-span-2 space-y-4">
            {activeBookings.length === 0 ? (
              <div className="text-center py-12 p-8 border border-dashed border-white/5 rounded-3xl bg-dark-900/30 text-dark-400 text-sm">
                No active bookings right now.
              </div>
            ) : (
              activeBookings.map((b) => (
                <div
                  key={b.id}
                  id={`booking-${b.id}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => setTrackingBooking(b)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setTrackingBooking(b);
                    }
                  }}
                  className={`p-6 rounded-2xl glass-card border transition-all ${
                    focusedBookingId === b.id
                      ? 'border-amber-400/60 ring-2 ring-amber-400/20'
                      : trackingBooking?.id === b.id ? 'border-primary-500/40 bg-dark-900/45' : 'border-white/5 hover:border-white/10'
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 bg-dark-950 border border-white/5 rounded-xl flex items-center justify-center text-primary-400">
                        <Hammer className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-white text-md">{b.Service?.name}</h3>
                        <div className="flex items-center gap-3 text-[11px] text-dark-300 mt-1">
                          <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {b.scheduledDate}</span>
                          <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {b.scheduledTime}</span>
                        </div>
                      </div>
                    </div>
                    {getStatusBadge(b.status)}
                  </div>

                  <p className="text-xs text-dark-300 mt-4 leading-relaxed bg-dark-900/40 border border-white/5 p-3 rounded-xl">
                    <strong>Problem Description:</strong> {b.problemDescription}
                  </p>
                  {b.optionSnapshot?.length > 0 && (
                    <div className="mt-2 space-y-1 text-xs text-dark-300">
                      {b.optionSnapshot.map((item) => <p key={item.key}><strong>{item.label}:</strong> {Array.isArray(item.displayValue) ? item.displayValue.join(', ') : item.displayValue}</p>)}
                      {b.selectedAddOns?.map((item) => <p key={item.key}><strong>Add-on:</strong> {item.label}</p>)}
                    </div>
                  )}
                  {b.quoteRequired && b.quoteStatus === 'requested' && (
                    <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-200">Your provider is preparing a custom quote. Payment will be available after you approve it.</p>
                  )}
                  {b.quoteStatus === 'awaiting_customer' && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-400/20 bg-primary-400/5 p-3">
                      <p className="text-sm text-white">Provider quote: <strong>Rs. {Number(b.quotedAmount).toLocaleString()}</strong></p>
                      <button
                        type="button"
                        onClick={() => handleApproveQuote(b.id)}
                        disabled={approvingQuoteId === b.id}
                        className="rounded-lg bg-primary-600 px-4 py-2 text-xs font-semibold text-white hover:bg-primary-500 disabled:opacity-50"
                      >
                        {approvingQuoteId === b.id ? 'Approving...' : 'Approve quote'}
                      </button>
                    </div>
                  )}
                  {b.workScope && (
                    <p className="mt-2 text-xs font-semibold text-primary-200">
                      Painting work: {b.workScope === 'whole_house'
                        ? `Whole house${b.roomCount ? ` + ${b.roomCount} added room${b.roomCount === 1 ? '' : 's'}` : ''}`
                        : `${b.roomCount} room${b.roomCount === 1 ? '' : 's'}`}
                      {' · '}Rs. {Number(b.estimatedAmount ?? b.Service?.basePrice).toLocaleString()}
                    </p>
                  )}

                  <div className="flex items-center gap-2 mt-4 text-xs text-dark-300">
                    <MapPin className="h-4 w-4 text-red-400 flex-shrink-0" />
                    <span>{b.address}</span>
                  </div>

                  <hr className="border-white/5 my-4" />

                  {/* Matched Provider profile inside details card */}
                  {b.Provider && (
                    <div className="mb-4 p-3 bg-dark-950 border border-white/5 rounded-xl flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold text-white">{b.Provider.name}</p>
                        <p className="text-[10px] text-dark-400 mt-0.5">Rating: <span className="text-yellow-500">★ {b.Provider.rating}</span> | Exp: {b.Provider.experience} yrs</p>
                      </div>
                      <a href={`tel:${b.Provider.phone}`} className="px-3 py-1.5 bg-dark-900 rounded-lg text-dark-200 border border-white/5 hover:text-white">
                        Call: {b.Provider.phone}
                      </a>
                    </div>
                  )}

                  {getPendingCashPayment(b) && (
                    <p className="mb-4 text-xs font-semibold text-amber-300">
                      Cash on delivery selected · Rs. {getPendingCashPayment(b).amount} due after service
                    </p>
                  )}

                  {/* Dynamic actions based on status */}
                  <div className="flex flex-wrap gap-3" onClick={(event) => event.stopPropagation()}>
                    <BookingCommunication booking={b} />
                    {/* Live Tracking triggers */}
                    {b.status === 'on_the_way' && (
                      <button
                        onClick={() => setTrackingBooking(b)}
                        className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer shadow-lg shadow-indigo-950/20 transition-all border border-indigo-500/20 animate-pulse"
                      >
                        Track Provider Live
                      </button>
                    )}

                    {b.status !== 'cancelled'
                      && b.paymentStatus === 'pending'
                      && !getPendingCashPayment(b)
                      && getPendingJazzCashPayment(b) && (
                      <button
                        type="button"
                        onClick={() => handleSwitchToCash(b, getPendingJazzCashPayment(b))}
                        disabled={cancelingPaymentId === getPendingJazzCashPayment(b).id}
                        className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-amber-500/10 border border-amber-400/20 text-amber-200 hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {cancelingPaymentId === getPendingJazzCashPayment(b).id
                          ? 'Switching to cash...'
                          : 'Cancel JazzCash & choose COD'}
                      </button>
                    )}

                    {/* Pay trigger */}
                    {b.status !== 'cancelled'
                      && b.paymentStatus === 'pending'
                      && !getPendingCashPayment(b)
                      && !getPendingJazzCashPayment(b)
                      && ((b.status === 'completed' && !b.quoteRequired)
                        || (b.quoteRequired && b.quoteStatus === 'approved')) && (
                      <button
                        onClick={() => {
                          setPayingBooking(b);
                          setPaymentMethod('jazzcash');
                          setPaymentError('');
                        }}
                        className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shadow-lg shadow-emerald-950/20 transition-all border border-emerald-500/20"
                      >
                        Pay Invoice (Rs. {Number(b.quotedAmount ?? b.estimatedAmount ?? b.Service?.basePrice).toFixed(0)})
                      </button>
                    )}

                    {/* Reschedule & Cancel triggers */}
                    {['pending', 'accepted'].includes(b.status) && (
                      <button
                        type="button"
                        onClick={() => openRescheduleModal(b)}
                        className="px-4 py-2 rounded-lg text-xs font-semibold text-primary-300 border border-primary-500/20 bg-primary-500/10 hover:bg-primary-500/20 transition-all cursor-pointer"
                      >
                        Reschedule
                      </button>
                    )}
                    {['pending', 'accepted', 'on_the_way'].includes(b.status) && (
                      <button
                        onClick={() => handleCancel(b)}
                        className="px-4 py-2 rounded-lg text-xs font-semibold text-red-400 hover:bg-red-500/10 transition-all cursor-pointer"
                      >
                        {b.status === 'on_the_way' ? 'Cancel (10% fee)' : 'Cancel Booking'}
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Active Side panel map tracking or details */}
          <div className="lg:col-span-1">
            {trackingBooking ? (
              <div className="glass-panel p-6 rounded-3xl border border-white/10 shadow-2xl sticky top-24">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="font-bold text-white text-md">
                    {trackingBooking.status === 'on_the_way' ? 'Live GPS Tracking' : 'Booking Details'}
                  </h3>
                  <button onClick={() => setTrackingBooking(null)} className="text-xs text-red-400 cursor-pointer">
                    Close
                  </button>
                </div>
                {trackingBooking.status === 'on_the_way' ? (
                  <LiveTracker
                    bookingId={trackingBooking.id}
                    customerLat={trackingBooking.lat}
                    customerLng={trackingBooking.lng}
                    initialProviderLat={trackingBooking.Provider?.lat}
                    initialProviderLng={trackingBooking.Provider?.lng}
                  />
                ) : (
                  <div className="space-y-4 text-sm">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-dark-400">Service</p>
                      <p className="mt-1 font-bold text-white">{trackingBooking.Service?.name}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-white/5 bg-dark-950/60 p-3">
                        <p className="text-[10px] text-dark-400">Date</p>
                        <p className="mt-1 text-xs text-white">{trackingBooking.scheduledDate}</p>
                      </div>
                      <div className="rounded-xl border border-white/5 bg-dark-950/60 p-3">
                        <p className="text-[10px] text-dark-400">Time</p>
                        <p className="mt-1 text-xs text-white">{trackingBooking.scheduledTime}</p>
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/5 bg-dark-950/60 p-3">
                      <p className="text-[10px] text-dark-400">Status</p>
                      <div className="mt-2">{getStatusBadge(trackingBooking.status)}</div>
                    </div>
                    <div className="rounded-xl border border-white/5 bg-dark-950/60 p-3">
                      <p className="text-[10px] text-dark-400">Address</p>
                      <p className="mt-1 text-xs leading-relaxed text-dark-200">{trackingBooking.address}</p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="glass-panel p-6 rounded-3xl border border-white/10 shadow-xl text-center py-12 text-xs text-dark-300 sticky top-24">
                <Hammer className="h-8 w-8 text-primary-400 mx-auto mb-3" />
                Select "Track Provider Live" from active cards to watch your assigned provider move to your location in real time.
              </div>
            )}
          </div>
        </div>
      ) : (
        /* SERVICE HISTORY VIEW */
        <div className="space-y-4 max-w-4xl">
          {historicalBookings.length === 0 ? (
            <div className="text-center py-12 p-8 border border-dashed border-white/5 rounded-3xl bg-dark-900/30 text-dark-400 text-sm">
              No historical records.
            </div>
          ) : (
            historicalBookings.map((b) => (
              <div
                key={b.id}
                id={`booking-${b.id}`}
                role="button"
                tabIndex={0}
                onClick={() => setExpandedHistoryId((current) => current === b.id ? null : b.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setExpandedHistoryId((current) => current === b.id ? null : b.id);
                  }
                }}
                className={`p-6 rounded-2xl glass-card border flex flex-col justify-between gap-6 transition-all duration-300 cursor-pointer ${
                  focusedBookingId === b.id ? 'border-amber-400/60 ring-2 ring-amber-400/20' : 'border-white/5 hover:border-white/10'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="flex gap-4">
                    <div className="h-10 w-10 bg-dark-950 border border-white/5 rounded-xl flex items-center justify-center text-dark-300 flex-shrink-0">
                      <CheckCircle className="h-5 w-5 text-emerald-400" />
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-md">{b.Service?.name}</h3>
                      <div className="flex items-center gap-3 text-[10px] text-dark-400 mt-1">
                        <span>Date: {b.scheduledDate}</span>
                        <span>Time: {b.scheduledTime}</span>
                        <span className="text-dark-300">Provider: {b.Provider?.name || 'Unassigned'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3" onClick={(event) => event.stopPropagation()}>
                    <BookingCommunication booking={b} />
                    {b.status === 'completed' && b.paymentStatus === 'paid' && getCompletedPayment(b) && (
                      <button
                        onClick={() => downloadInvoice(b)}
                        className="px-4 py-2 text-xs font-semibold rounded-xl bg-dark-900 border border-white/5 text-dark-200 hover:text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" /> Invoice PDF
                      </button>
                    )}

                    {b.status === 'completed' && b.paymentStatus === 'paid' && (
                      <button
                        onClick={() => setReviewBookingId(b.id)}
                        className="px-4 py-2 text-xs font-semibold rounded-xl bg-primary-600/10 border border-primary-500/20 text-primary-400 hover:bg-primary-600 hover:text-white cursor-pointer"
                      >
                        Leave Review
                      </button>
                    )}

                    {b.status === 'cancelled' && (
                      <span className="flex items-center gap-1 text-xs text-red-500 font-bold">
                        <XCircle className="h-4 w-4" /> Cancelled
                      </span>
                    )}
                  </div>
                </div>
                {expandedHistoryId === b.id && (
                  <div className="grid gap-3 rounded-xl border border-white/5 bg-dark-950/50 p-4 text-xs text-dark-300 sm:grid-cols-2">
                    <p><strong className="text-white">Address:</strong> {b.address}</p>
                    <p><strong className="text-white">Problem:</strong> {b.problemDescription || 'No additional details'}</p>
                    <p><strong className="text-white">Amount:</strong> Rs. {Number(b.quotedAmount ?? b.estimatedAmount ?? b.Service?.basePrice).toLocaleString()}</p>
                    <p><strong className="text-white">Payment:</strong> {b.paymentStatus === 'paid' ? 'Paid' : b.paymentStatus === 'refunded' ? 'Refunded' : b.paymentStatus === 'partially_refunded' ? 'Partially Refunded' : 'Pending'}</p>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Payment Dialog portal */}
      {payingBooking && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-dark-950/60 backdrop-blur-sm">
          <div className="w-full max-w-md glass-panel rounded-2xl p-6 relative border border-white/10">
            <button onClick={() => setPayingBooking(null)} className="absolute top-4 right-4 text-dark-300 hover:text-white cursor-pointer">
              <XCircle className="h-6 w-6" />
            </button>
            <h2 className="text-xl font-display font-bold mb-2">Settle Service Invoice</h2>
            <p className="text-xs text-dark-300 mb-6">Settle booking details for service ID {payingBooking.id.substring(0, 8)}.</p>

            {paymentError && (
              <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-xs text-red-400 rounded-lg">
                {paymentError}
              </div>
            )}

            {getPendingJazzCashPayment(payingBooking) ? (
              <div className="space-y-4">
                <p className="rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-100">
                  A JazzCash attempt is still pending. Cancel it to switch this booking to cash on delivery.
                </p>
                <button
                  type="button"
                  onClick={() => handleSwitchToCash(payingBooking, getPendingJazzCashPayment(payingBooking))}
                  disabled={cancelingPaymentId === getPendingJazzCashPayment(payingBooking).id}
                  className="w-full rounded-xl bg-amber-500 px-5 py-3.5 text-xs font-bold text-dark-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {cancelingPaymentId === getPendingJazzCashPayment(payingBooking).id
                    ? 'Switching to cash...'
                    : 'Cancel JazzCash & choose COD'}
                </button>
              </div>
            ) : (
              <form onSubmit={handlePaymentSubmit} className="space-y-4">
                <PaymentMethod
                  amount={payingBooking.quotedAmount ?? payingBooking.estimatedAmount ?? payingBooking.Service?.basePrice}
                  paymentMethod={paymentMethod}
                  onChange={setPaymentMethod}
                  disabled={paymentSubmitting}
                />

                <button
                  type="submit"
                  disabled={paymentSubmitting}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-primary-600 to-primary-700 hover:from-primary-500 hover:to-primary-600 text-white font-bold text-xs cursor-pointer shadow-lg transition-all"
                >
                  {paymentSubmitting ? 'Preparing checkout...' : paymentMethod === 'jazzcash' ? 'Continue to JazzCash' : 'Confirm cash on delivery'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Review Dialog */}
      <ReviewsDialog
        isOpen={reviewBookingId !== null}
        onClose={() => setReviewBookingId(null)}
        bookingId={reviewBookingId}
        onReviewSubmitted={fetchBookings}
      />

      {/* Reschedule Dialog */}
      {reschedulingBooking && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-dark-950/60 backdrop-blur-sm">
          <div className="w-full max-w-md glass-panel rounded-2xl p-6 relative border border-white/10">
            <button onClick={() => setReschedulingBooking(null)} className="absolute top-4 right-4 text-dark-300 hover:text-white cursor-pointer">
              <XCircle className="h-6 w-6" />
            </button>
            <h2 className="text-xl font-display font-bold mb-2">Reschedule Booking</h2>
            <p className="text-xs text-dark-300 mb-6">Choose a new date and time for {reschedulingBooking.Service?.name}.</p>
            <form onSubmit={handleRescheduleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-dark-200 mb-1">New Date</label>
                <input
                  type="date"
                  required
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="w-full glass-input px-4 py-2.5 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-dark-200 mb-1">New Time</label>
                <input
                  type="time"
                  required
                  value={rescheduleTime}
                  onChange={(e) => setRescheduleTime(e.target.value)}
                  className="w-full glass-input px-4 py-2.5 rounded-xl text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={rescheduleSubmitting}
                className="w-full py-3 rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {rescheduleSubmitting ? 'Updating...' : 'Confirm Reschedule'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default BookingHistory;
