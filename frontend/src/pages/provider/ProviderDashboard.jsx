import React, { useState, useEffect, useRef } from 'react';
import api from '../../services/api.js';
import { getSocket } from '../../services/socket.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Check, X, Shield, MapPin, Hammer, Award, Activity, Compass, Play, CheckSquare, Clock, BriefcaseBusiness, Navigation, Star } from 'lucide-react';
import BookingCommunication from '../../components/BookingCommunication.jsx';
import ReviewsDialog from '../../components/ReviewsDialog.jsx';
import { useLocation } from 'react-router-dom';

const getPendingCashPayment = (booking) => booking.Payment?.find(
  (payment) => payment.paymentMethod === 'cod' && payment.status === 'pending'
);

const ProviderDashboard = () => {
  const { user, updateProfile } = useAuth();
  const location = useLocation();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const bookingsRequestIdRef = useRef(0);
  const [availability, setAvailability] = useState(user?.availability ?? true);
  const [confirmingPaymentId, setConfirmingPaymentId] = useState(null);
  const [focusedBookingId, setFocusedBookingId] = useState(null);
  const [quoteAmounts, setQuoteAmounts] = useState({});
  const [quoteSubmittingId, setQuoteSubmittingId] = useState(null);

  // Simulation & Live GPS State
  const [simulatingBookingId, setSimulatingBookingId] = useState(null);
  const [simulatedProgress, setSimulatedProgress] = useState(0); // 0 to 100
  const simIntervalRef = useRef(null);
  const [gpsTrackingBookingId, setGpsTrackingBookingId] = useState(null);
  const gpsWatchIdRef = useRef(null);

  const [reviewBookingId, setReviewBookingId] = useState(null);

  const fetchBookings = async (showLoading = false) => {
    const requestId = ++bookingsRequestIdRef.current;
    try {
      if (showLoading) setLoading(true);
      const response = await api.get('/bookings');
      if (requestId === bookingsRequestIdRef.current) {
        setBookings(response.data);
      }
    } catch (error) {
      console.error('Failed to load provider bookings:', error);
    } finally {
      if (requestId === bookingsRequestIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchBookings(true);

    const socket = getSocket();
    const handleDashboardFocus = () => fetchBookings();
    if (socket) {
      // Listen for socket notifications
      const handleNewNotification = () => {
        fetchBookings();
      };
      const handleBookingAssignmentUpdate = () => {
        fetchBookings();
      };
      const handlePaymentUpdate = () => fetchBookings();
      const handleSocketConnect = () => fetchBookings();
      socket.on('notification', handleNewNotification);
      socket.on('bookingAssignmentUpdate', handleBookingAssignmentUpdate);
      socket.on('paymentStatusUpdate', handlePaymentUpdate);
      socket.on('connect', handleSocketConnect);
      window.addEventListener('focus', handleDashboardFocus);
      return () => {
        socket.off('notification', handleNewNotification);
        socket.off('bookingAssignmentUpdate', handleBookingAssignmentUpdate);
        socket.off('paymentStatusUpdate', handlePaymentUpdate);
        socket.off('connect', handleSocketConnect);
        window.removeEventListener('focus', handleDashboardFocus);
      };
    }

    window.addEventListener('focus', handleDashboardFocus);
    return () => window.removeEventListener('focus', handleDashboardFocus);
  }, []);

  useEffect(() => {
    const bookingId = new URLSearchParams(location.search).get('bookingId');
    if (!bookingId || loading || !bookings.some((booking) => booking.id === bookingId)) return undefined;

    setFocusedBookingId(bookingId);
    const timeoutId = window.setTimeout(() => {
      document.getElementById(`booking-${bookingId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [bookings, loading, location.search]);

  const handleAvailabilityToggle = async () => {
    const nextVal = !availability;
    setAvailability(nextVal);
    try {
      await updateProfile({ availability: nextVal });
    } catch (error) {
      console.error('Failed to toggle availability', error);
      setAvailability(availability);
    }
  };

  const handleAccept = async (id) => {
    try {
      await api.put(`/bookings/${id}/accept`);
      fetchBookings();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to accept booking');
    }
  };

  const handleReject = async (id) => {
    try {
      await api.put(`/bookings/${id}/reject`);
      fetchBookings();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to reject booking');
    }
  };

  const handleStartJourney = async (id) => {
    try {
      await api.put(`/bookings/${id}/start-journey`);
      fetchBookings();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to start journey');
    }
  };

  const stopLiveGpsTracking = () => {
    if (gpsWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    setGpsTrackingBookingId(null);
  };

  const startLiveGpsTracking = (booking) => {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser. Use Simulate Travel instead.');
      return;
    }
    if (gpsTrackingBookingId === booking.id) {
      stopLiveGpsTracking();
      return;
    }
    stopLiveGpsTracking();
    const socket = getSocket();
    if (!socket) return;
    socket.emit('trackBooking', booking.id);
    setGpsTrackingBookingId(booking.id);

    gpsWatchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const currentLat = position.coords.latitude;
        const currentLng = position.coords.longitude;
        const dLat = (booking.lat - currentLat) * 111;
        const dLng = (booking.lng - currentLng) * 111 * Math.cos((currentLat * Math.PI) / 180);
        const approxKm = Math.sqrt(dLat * dLat + dLng * dLng);
        const eta = Math.max(1, Math.round((approxKm / 30) * 60));

        socket.emit('updateLocation', {
          bookingId: booking.id,
          lat: currentLat,
          lng: currentLng,
          eta,
        });
      },
      (geoErr) => {
        alert(`GPS location error: ${geoErr.message}`);
        stopLiveGpsTracking();
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  };

  const startTravelSimulation = (booking) => {
    if (simulatingBookingId) return;

    setSimulatingBookingId(booking.id);
    setSimulatedProgress(0);

    const socket = getSocket();
    if (!socket) return;

    // Join tracking room
    socket.emit('trackBooking', booking.id);

    // Initial position (e.g. slightly offset from customer coordinates by ~0.02 deg)
    const providerStartLat = booking.lat + 0.015;
    const providerStartLng = booking.lng - 0.015;
    const customerLat = booking.lat;
    const customerLng = booking.lng;

    let step = 0;
    const totalSteps = 10; // 10 ticks

    simIntervalRef.current = setInterval(() => {
      step++;
      const progress = (step / totalSteps) * 100;
      setSimulatedProgress(progress);

      // Linear interpolation of coordinates
      const currentLat = providerStartLat + (customerLat - providerStartLat) * (step / totalSteps);
      const currentLng = providerStartLng + (customerLng - providerStartLng) * (step / totalSteps);
      const remainingEta = totalSteps - step;

      // Send location update to socket server
      socket.emit('updateLocation', {
        bookingId: booking.id,
        lat: currentLat,
        lng: currentLng,
        eta: remainingEta,
      });

      if (step >= totalSteps) {
        clearInterval(simIntervalRef.current);
        simIntervalRef.current = null;
        setSimulatingBookingId(null);
        // Automatically prompt to start work
        handleStartWork(booking.id);
      }
    }, 2000); // update every 2 seconds
  };

  const handleStartWork = async (id) => {
    try {
      stopLiveGpsTracking();
      await api.put(`/bookings/${id}/start-work`);
      fetchBookings();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to start job');
    }
  };

  const handleCompleteWork = async (id) => {
    try {
      await api.put(`/bookings/${id}/complete`);
      fetchBookings();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to complete job');
    }
  };

  const handleConfirmCashPayment = async (id) => {
    try {
      setConfirmingPaymentId(id);
      await api.put(`/bookings/${id}/confirm-cash-payment`);
      await fetchBookings();
    } catch (error) {
      alert(error.response?.data?.message || 'Failed to confirm cash payment');
    } finally {
      setConfirmingPaymentId(null);
    }
  };

  const handleSubmitQuote = async (bookingId) => {
    const amount = Number(quoteAmounts[bookingId]);
    if (!Number.isFinite(amount) || amount <= 0) {
      alert('Enter a quote amount greater than zero.');
      return;
    }
    try {
      setQuoteSubmittingId(bookingId);
      await api.put(`/bookings/${bookingId}/quote`, { amount });
      setQuoteAmounts((current) => ({ ...current, [bookingId]: '' }));
      await fetchBookings();
    } catch (error) {
      alert(error.response?.data?.message || 'Failed to send service quote');
    } finally {
      setQuoteSubmittingId(null);
    }
  };

  const renderQuoteControls = (booking) => {
    if (!booking.quoteRequired) return null;
    if (booking.quoteStatus === 'awaiting_customer') {
      return <p className="mt-3 text-xs font-semibold text-amber-300">Quote sent · Rs. {Number(booking.quotedAmount).toLocaleString()} · Waiting for customer approval</p>;
    }
    if (booking.quoteStatus !== 'requested') return null;
    return (
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-xs font-medium text-dark-200">
          Your final quote (Rs.)
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={quoteAmounts[booking.id] || ''}
            onChange={(event) => setQuoteAmounts((current) => ({ ...current, [booking.id]: event.target.value }))}
            className="glass-input mt-1 block w-40 rounded-lg px-3 py-2"
          />
        </label>
        <button
          type="button"
          onClick={() => handleSubmitQuote(booking.id)}
          disabled={quoteSubmittingId === booking.id}
          className="rounded-lg bg-primary-600 px-4 py-2 text-xs font-semibold text-white hover:bg-primary-500 disabled:opacity-50"
        >
          {quoteSubmittingId === booking.id ? 'Sending...' : 'Send quote'}
        </button>
      </div>
    );
  };

  useEffect(() => {
    return () => {
      if (simIntervalRef.current) {
        clearInterval(simIntervalRef.current);
      }
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
    };
  }, []);

  // Filter Bookings
  const incomingRequests = bookings.filter(b => b.status === 'pending');
  const activeJobs = bookings.filter(b => ['accepted', 'on_the_way', 'in_progress'].includes(b.status));
  const completedJobs = bookings.filter(b => b.status === 'completed');
  
  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-6 py-20 flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-500" />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-6 pb-20 font-sans">
      {/* Header Info */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8 bg-gradient-to-br from-dark-900 to-dark-950 border border-white/5 p-6 md:p-7 rounded-3xl">
        <div>
          <p className="text-[10px] uppercase tracking-[0.18em] font-bold text-primary-300 mb-2">Service partner workspace</p>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold font-display text-white">{user?.name}</h1>
            {user?.status === 'pending_verification' && (
              <span className="px-2.5 py-0.5 bg-yellow-500/10 border border-yellow-500/20 text-yellow-500 text-[10px] font-bold rounded-full">
                Pending Verification
              </span>
            )}
            {user?.status === 'active' && (
              <span className="px-2.5 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-bold rounded-full">
                Active Partner
              </span>
            )}
          </div>
          <p className="text-xs text-dark-300 mt-2">Manage job requests, appointments, and your service performance.</p>
          {user?.address && (
            <p className="flex items-center gap-1.5 text-[11px] text-dark-400 mt-2">
              <MapPin className="h-3.5 w-3.5 text-primary-400" /> Service area: {user.address}
            </p>
          )}
        </div>

        {/* Availability Toggle */}
        {user?.status === 'active' && (
          <div className="flex items-center gap-3 bg-dark-950 p-2 px-4 rounded-2xl border border-white/5">
            <span className="text-xs font-semibold text-dark-200">{availability ? 'Online · accepting jobs' : 'Offline · not accepting jobs'}</span>
            <button
              onClick={handleAvailabilityToggle}
              aria-label={availability ? 'Go offline' : 'Go online'}
              aria-pressed={availability}
              className={`w-12 h-6 rounded-full p-1 transition-all duration-300 cursor-pointer ${
                availability ? 'bg-primary-500' : 'bg-dark-700'
              }`}
            >
              <div className={`w-4 h-4 rounded-full bg-white transition-all transform ${
                availability ? 'translate-x-6' : 'translate-x-0'
              }`} />
            </button>
          </div>
        )}
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 mb-10">
        <div className="glass-panel p-6 rounded-2xl border border-white/5 flex items-center justify-between shadow-lg">
          <div>
            <span className="text-xs text-dark-300 font-medium">Active Tasks</span>
            <h3 className="text-3xl font-extrabold font-display text-primary-400 mt-2">{activeJobs.length}</h3>
            <p className="text-[10px] text-dark-400 mt-1">{incomingRequests.length} new request{incomingRequests.length === 1 ? '' : 's'}</p>
          </div>
          <div className="p-3 bg-primary-500/10 rounded-xl text-primary-400">
            <Activity className="h-6 w-6" />
          </div>
        </div>

        <div className="glass-panel p-6 rounded-2xl border border-white/5 flex items-center justify-between shadow-lg">
          <div>
            <span className="text-xs text-dark-300 font-medium">Jobs completed</span>
            <h3 className="text-3xl font-extrabold font-display text-indigo-300 mt-2">{completedJobs.length}</h3>
            <p className="text-[10px] text-dark-400 mt-1">Lifetime completed services</p>
          </div>
          <div className="p-3 bg-indigo-500/10 rounded-xl text-indigo-300">
            <BriefcaseBusiness className="h-6 w-6" />
          </div>
        </div>

        <div className="glass-panel p-6 rounded-2xl border border-white/5 flex items-center justify-between shadow-lg">
          <div>
            <span className="text-xs text-dark-300 font-medium">Ratings Average</span>
            <h3 className="text-3xl font-extrabold font-display text-yellow-500 mt-2">★ {user?.rating || 5.0}</h3>
            <p className="text-[10px] text-dark-400 mt-1">Current customer score</p>
          </div>
          <div className="p-3 bg-yellow-500/10 rounded-xl text-yellow-500">
            <Award className="h-6 w-6" />
          </div>
        </div>
      </div>

      {user?.status === 'pending_verification' ? (
        <div className="p-8 glass-panel border border-yellow-500/20 text-center rounded-3xl max-w-xl mx-auto space-y-4">
          <Shield className="h-10 w-10 text-yellow-500 mx-auto animate-pulse" />
          <h2 className="text-xl font-bold font-display text-white">Under Admin Verification</h2>
          <p className="text-xs text-dark-300 leading-relaxed">
            Your application is currently pending verification. The system administrator must review your skills, coordinates, and details before activating your online booking reception. You will receive a notification when activated.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Content (Left Columns) */}
          <div className="lg:col-span-2 space-y-8">
            {/* INCOMING REQUESTS */}
            <div>
              <h2 className="text-lg font-bold font-display text-white mb-4 flex items-center gap-2">
                <Compass className="h-5 w-5 text-yellow-500" />
                Incoming Job Requests ({incomingRequests.length})
              </h2>

              <div className="space-y-4">
                {incomingRequests.length === 0 ? (
                  <div className="text-center py-8 border border-dashed border-white/5 rounded-2xl bg-dark-900/20 text-dark-400 text-xs">
                    No new incoming job offers at the moment. Keep status online.
                  </div>
                ) : (
                  incomingRequests.map((b) => (
                    <div
                      key={b.id}
                      id={`booking-${b.id}`}
                      className={`glass-card border p-5 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                        focusedBookingId === b.id ? 'border-amber-400/60 ring-2 ring-amber-400/20' : 'border-white/10'
                      }`}
                    >
                      <div>
                        <span className="text-[9px] uppercase font-bold text-primary-400 bg-primary-500/10 px-2 py-0.5 rounded-full border border-primary-500/20">
                          {b.Service?.name}
                        </span>
                        <h4 className="font-bold text-white text-md mt-2">Customer: {b.Customer?.name}</h4>
                        <div className="flex gap-4 text-[10px] text-dark-300 mt-1">
                          <span className="flex items-center gap-0.5"><Clock className="h-3 w-3" /> {b.scheduledDate} @ {b.scheduledTime}</span>
                          <span className="flex items-center gap-0.5"><MapPin className="h-3 w-3" /> {b.address}</span>
                        </div>
                        <p className="text-xs text-dark-300 bg-dark-950 p-2.5 rounded-lg border border-white/5 mt-3">
                          <strong>Note:</strong> {b.problemDescription}
                        </p>
                        {b.problemImages?.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {b.problemImages.map((img, idx) => (
                              <img key={idx} src={img} alt={`Issue ${idx + 1}`} className="h-14 w-14 rounded-lg object-cover border border-white/10" />
                            ))}
                          </div>
                        )}
                        {b.optionSnapshot?.length > 0 && (
                          <div className="mt-2 space-y-1 text-[10px] text-dark-300">
                            {b.optionSnapshot.map((item) => <p key={item.key}><strong>{item.label}:</strong> {Array.isArray(item.displayValue) ? item.displayValue.join(', ') : item.displayValue}</p>)}
                            {b.selectedAddOns?.map((item) => <p key={item.key}><strong>Add-on:</strong> {item.label}</p>)}
                          </div>
                        )}
                        {renderQuoteControls(b)}
                        {b.workScope && (
                          <p className="mt-2 text-[10px] font-semibold text-primary-200">
                            Painting: {b.workScope === 'whole_house'
                              ? `Whole house${b.roomCount ? ` + ${b.roomCount} added room${b.roomCount === 1 ? '' : 's'}` : ''}`
                              : `${b.roomCount} room${b.roomCount === 1 ? '' : 's'}`}
                            {' · '}Rs. {Number(b.estimatedAmount).toLocaleString()}
                          </p>
                        )}
                        {getPendingCashPayment(b) && (
                          <p className="mt-2 text-[10px] font-semibold text-amber-300">
                            Cash on delivery selected · Rs. {getPendingCashPayment(b).amount} due after service
                          </p>
                        )}
                      </div>

                      <div className="flex gap-2 flex-shrink-0">
                        <BookingCommunication booking={b} />
                        <button
                          onClick={() => handleReject(b.id)}
                          className="p-2.5 rounded-xl border border-red-500/20 bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white transition-all cursor-pointer"
                          title="Reject Offer"
                        >
                          <X className="h-4.5 w-4.5" />
                        </button>
                        <button
                          onClick={() => handleAccept(b.id)}
                          className="px-4 py-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-950/15"
                        >
                          <Check className="h-4.5 w-4.5" /> Accept Job
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* ACTIVE JOBS IN PROGRESS */}
            <div>
              <h2 className="text-lg font-bold font-display text-white mb-4 flex items-center gap-2">
                <Hammer className="h-5 w-5 text-primary-400" />
                Active Jobs in Progress ({activeJobs.length})
              </h2>

              <div className="space-y-4">
                {activeJobs.length === 0 ? (
                  <div className="text-center py-8 border border-dashed border-white/5 rounded-2xl bg-dark-900/20 text-dark-400 text-xs">
                    No active bookings being serviced right now.
                  </div>
                ) : (
                  activeJobs.map((b) => (
                    <div
                      key={b.id}
                      id={`booking-${b.id}`}
                      className={`glass-card border p-6 rounded-2xl space-y-4 relative overflow-hidden ${
                        focusedBookingId === b.id ? 'border-amber-400/60 ring-2 ring-amber-400/20' : 'border-primary-500/10'
                      }`}
                    >
                      {b.status === 'on_the_way' && (
                        <div className="absolute top-0 right-0 left-0 h-1 bg-indigo-500/20">
                          {simulatingBookingId === b.id && (
                            <div className="h-full bg-gradient-to-r from-primary-500 to-indigo-500 transition-all duration-300" style={{ width: `${simulatedProgress}%` }} />
                          )}
                        </div>
                      )}

                      <div className="flex justify-between items-start">
                        <div>
                          <h4 className="font-bold text-white text-md">{b.Service?.name}</h4>
                          <span className="text-[10px] text-dark-300">Customer: {b.Customer?.name} (Phone: {b.Customer?.phone})</span>
                        </div>
                        <span className="px-2.5 py-0.5 bg-primary-500/10 border border-primary-500/20 text-primary-400 rounded-full font-bold text-[9px] uppercase tracking-wider">
                          {b.status.replace('_', ' ')}
                        </span>
                      </div>

                      <p className="text-xs text-dark-300 leading-relaxed bg-dark-950 p-3 border border-white/5 rounded-xl">
                        <strong>Problem Detail:</strong> {b.problemDescription}
                      </p>
                      {b.optionSnapshot?.length > 0 && (
                        <div className="space-y-1 text-xs text-dark-300">
                          {b.optionSnapshot.map((item) => <p key={item.key}><strong>{item.label}:</strong> {Array.isArray(item.displayValue) ? item.displayValue.join(', ') : item.displayValue}</p>)}
                          {b.selectedAddOns?.map((item) => <p key={item.key}><strong>Add-on:</strong> {item.label}</p>)}
                        </div>
                      )}
                      {renderQuoteControls(b)}
                      {b.workScope && (
                        <p className="text-xs font-semibold text-primary-200">
                          Painting: {b.workScope === 'whole_house'
                            ? `Whole house${b.roomCount ? ` + ${b.roomCount} added room${b.roomCount === 1 ? '' : 's'}` : ''}`
                            : `${b.roomCount} room${b.roomCount === 1 ? '' : 's'}`}
                          {' · '}Rs. {Number(b.estimatedAmount).toLocaleString()}
                        </p>
                      )}

                      <div className="flex items-center gap-2 text-xs text-dark-300">
                        <MapPin className="h-4 w-4 text-red-400" />
                        <span>{b.address}</span>
                      </div>
                      {getPendingCashPayment(b) && (
                        <p className="text-xs font-semibold text-amber-300">
                          Cash on delivery selected · Rs. {getPendingCashPayment(b).amount} due after service
                        </p>
                      )}

                      {/* Simulation Progress Card */}
                      {simulatingBookingId === b.id && (
                        <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-xs flex justify-between items-center animate-pulse">
                          <span>Simulating coordinates movement:</span>
                          <span className="font-bold text-indigo-400">{simulatedProgress.toFixed(0)}% Completed</span>
                        </div>
                      )}

                      <hr className="border-white/5" />

                      {/* State actions */}
                      <div className="flex gap-3">
                        <BookingCommunication booking={b} />
                        {b.status === 'accepted' && (
                          <button
                            onClick={() => handleStartJourney(b.id)}
                            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <Play className="h-4 w-4" /> Start Journey (On The Way)
                          </button>
                        )}

                        {b.status === 'on_the_way' && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => startLiveGpsTracking(b)}
                              className={`px-4 py-2.5 rounded-xl font-semibold text-xs flex items-center gap-1.5 cursor-pointer ${
                                gpsTrackingBookingId === b.id
                                  ? 'bg-emerald-600 text-white animate-pulse'
                                  : 'bg-primary-600 hover:bg-primary-500 text-white'
                              }`}
                            >
                              <Navigation className="h-4 w-4" />
                              {gpsTrackingBookingId === b.id ? 'Stop Live GPS' : 'Share Live GPS'}
                            </button>
                            <button
                              onClick={() => handleStartWork(b.id)}
                              className="px-4 py-2.5 rounded-xl bg-emerald-600/20 border border-emerald-500/30 hover:bg-emerald-600 text-emerald-300 hover:text-white font-semibold text-xs cursor-pointer"
                            >
                              Arrived · Start Work
                            </button>
                            <button
                              onClick={() => startTravelSimulation(b)}
                              disabled={simulatingBookingId !== null}
                              className="px-4 py-2.5 rounded-xl bg-dark-800 border border-white/10 hover:bg-dark-700 text-dark-200 font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <Compass className="h-4 w-4" /> 
                              {simulatingBookingId === b.id ? 'Simulating...' : 'Simulate Travel'}
                            </button>
                          </div>
                        )}

                        {b.status === 'in_progress' && (
                          <button
                            onClick={() => handleCompleteWork(b.id)}
                            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-950/20"
                          >
                            <CheckSquare className="h-4 w-4" /> Complete Work
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Sidebar Analytics (Right Column) */}
          <div className="lg:col-span-1 space-y-6">
            {/* Completed job history */}
            <div className="glass-panel p-6 rounded-3xl border border-white/10 shadow-xl space-y-4">
              <h3 className="font-bold text-white text-md font-display">Completed Job History ({completedJobs.length})</h3>
              <div className="space-y-3">
                {completedJobs.length === 0 ? (
                  <p className="text-xs text-dark-400">No completed jobs documented yet.</p>
                ) : (
                  completedJobs.map(job => {
                    const cashPaymentPending = job.Payment?.some(
                      payment => payment.paymentMethod === 'cod' && payment.status === 'pending'
                    );
                    const recordedPayment = job.Payment?.find(payment => payment.status === 'pending')
                      || job.Payment?.find(payment => payment.status === 'completed');

                    return (
                      <div
                        key={job.id}
                        id={`booking-${job.id}`}
                        className={`space-y-3 rounded-xl border bg-dark-950 p-3 text-xs ${
                          focusedBookingId === job.id ? 'border-amber-400/60 ring-2 ring-amber-400/20' : 'border-white/5'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-white">{job.Service?.name}</p>
                            <span className="text-[9px] text-dark-400">{job.scheduledDate} @ {job.scheduledTime}</span>
                            <p className="mt-1 text-[10px] text-dark-300">Customer: {job.Customer?.name}</p>
                          </div>
                          <span className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${
                            job.paymentStatus === 'paid' ? 'bg-emerald-400/10 text-emerald-400' : 'bg-yellow-500/10 text-yellow-500'
                          }`}>
                            {job.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
                          </span>
                        </div>
                        {recordedPayment && (
                          <p className="text-[10px] text-dark-400">
                            Payment: {recordedPayment.paymentMethod === 'cod' ? 'Cash' : 'JazzCash'}
                          </p>
                        )}
                        {cashPaymentPending && job.paymentStatus !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => handleConfirmCashPayment(job.id)}
                            disabled={confirmingPaymentId === job.id}
                            className="w-full rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-[10px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {confirmingPaymentId === job.id ? 'Confirming payment…' : 'Confirm cash received'}
                          </button>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <BookingCommunication booking={job} />
                          <button
                            type="button"
                            onClick={() => setReviewBookingId(job.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-yellow-500/20 bg-yellow-500/10 px-3 py-1.5 text-[10px] font-semibold text-yellow-300 hover:bg-yellow-500/20 cursor-pointer"
                          >
                            <Star className="h-3 w-3" /> Rate Customer
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ReviewsDialog
        isOpen={reviewBookingId !== null}
        onClose={() => setReviewBookingId(null)}
        bookingId={reviewBookingId}
        onReviewSubmitted={fetchBookings}
      />
    </div>
  );
};

export default ProviderDashboard;
