import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle2, Clock3, RefreshCw, XCircle } from 'lucide-react';
import api from '../../services/api.js';

const PaymentResult = () => {
  const location = useLocation();
  const txnRefNo = new URLSearchParams(location.search).get('txnRefNo');
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [switchingToCash, setSwitchingToCash] = useState(false);
  const [cashBookingId, setCashBookingId] = useState(null);

  useEffect(() => {
    if (!txnRefNo) {
      setError('A payment transaction reference was not provided.');
      return undefined;
    }

    let active = true;
    let timeout;
    let attempts = 0;
    const fetchStatus = async () => {
      try {
        const response = await api.get(`/payments/${encodeURIComponent(txnRefNo)}/status`);
        if (!active) return;
        setPayment(response.data.payment);
        if (response.data.payment.status === 'cancelled') {
          setCashBookingId(response.data.payment.bookingId);
        }
        setError('');
        if (response.data.payment.status === 'pending' && attempts < 12) {
          attempts += 1;
          timeout = window.setTimeout(fetchStatus, 5000);
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.response?.data?.message || 'Payment status could not be loaded.');
        }
      }
    };

    fetchStatus();
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [refreshKey, txnRefNo]);

  const handleSwitchToCash = async () => {
    if (!payment?.txnRefNo || !window.confirm(
      'Cancel this pending JazzCash attempt and switch to cash on delivery? If you already approved the payment in JazzCash, its confirmation may still arrive.',
    )) return;

    setSwitchingToCash(true);
    setError('');
    try {
      const response = await api.post(
        `/payments/jazzcash/${encodeURIComponent(payment.txnRefNo)}/cancel`,
      );
      setPayment((current) => ({
        ...current,
        status: 'cancelled',
        responseMessage: 'Cancelled by customer when switching to cash on delivery.',
      }));
      setCashBookingId(response.data.booking.id);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not switch this booking to cash on delivery.');
    } finally {
      setSwitchingToCash(false);
    }
  };

  const status = payment?.status;
  const isSuccess = status === 'completed';
  const isFailure = status === 'failed';
  const isCancelled = status === 'cancelled';
  const Icon = isSuccess ? CheckCircle2 : isFailure || isCancelled ? XCircle : Clock3;
  const heading = isSuccess
    ? 'Payment confirmed'
    : isCancelled
      ? 'JazzCash attempt cancelled'
      : isFailure
        ? 'Payment was not completed'
        : 'Payment status pending';

  return (
    <div className="mx-auto max-w-2xl px-5 py-16 sm:px-8">
      <section className="glass-panel rounded-3xl border border-white/10 p-8 text-center sm:p-10">
        <Icon className={`mx-auto h-14 w-14 ${isSuccess ? 'text-emerald-300' : isFailure || isCancelled ? 'text-red-300' : 'text-amber-300'}`} />
        <h1 className="mt-5 font-display text-3xl font-bold text-white">{heading}</h1>
        <p className="mt-3 text-sm leading-relaxed text-dark-300">
          {isSuccess
            ? 'JazzCash verified this payment and your booking has been updated.'
            : isCancelled && cashBookingId
              ? 'JazzCash was cancelled and cash on delivery is now selected for this booking.'
              : isCancelled || isFailure
              ? payment?.responseMessage || 'No payment was recorded for this attempt. You can try again from your booking history.'
              : 'We are checking the verified gateway response. This page reads the status from your account and will not assume a redirect means payment succeeded.'}
        </p>

        {payment && (
          <dl className="mt-7 grid gap-3 rounded-2xl border border-white/10 bg-dark-950/60 p-5 text-left text-sm sm:grid-cols-2">
            <div><dt className="text-dark-400">Amount</dt><dd className="mt-1 font-semibold text-white">Rs. {Number(payment.amount).toFixed(2)}</dd></div>
            <div><dt className="text-dark-400">Status</dt><dd className="mt-1 font-semibold capitalize text-white">{payment.status}</dd></div>
            <div className="sm:col-span-2"><dt className="text-dark-400">Transaction reference</dt><dd className="mt-1 break-all font-mono text-xs text-white">{payment.txnRefNo}</dd></div>
          </dl>
        )}

        {error && <p role="alert" className="mt-5 text-sm text-red-300">{error}</p>}
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link to="/history" className="rounded-xl bg-primary-600 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-500">View my bookings</Link>
          {payment?.status === 'pending' && (
            <button
              type="button"
              onClick={handleSwitchToCash}
              disabled={switchingToCash}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-400/20 px-5 py-3 text-sm font-semibold text-amber-100 hover:bg-amber-400/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {switchingToCash ? 'Switching to cash...' : 'Cancel JazzCash & choose COD'}
            </button>
          )}
          {cashBookingId && (
            <Link
              to={`/history?bookingId=${encodeURIComponent(cashBookingId)}`}
              className="rounded-xl border border-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/5"
            >
              View booking
            </Link>
          )}
          {(error || (payment && payment.status === 'pending')) && (
            <button type="button" onClick={() => setRefreshKey((value) => value + 1)} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/5">
              <RefreshCw className="h-4 w-4" /> Check again
            </button>
          )}
        </div>
      </section>
    </div>
  );
};

export default PaymentResult;
