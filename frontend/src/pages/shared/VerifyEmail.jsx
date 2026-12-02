import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

const VerifyEmail = () => {
  const { sendEmailOtp, verifyEmailOtp, fetchProfile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState(location.state?.email || '');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const handleVerify = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);

    try {
      await verifyEmailOtp(email.trim(), code);
      const hasSession = Boolean(localStorage.getItem('token'));
      if (hasSession) {
        await fetchProfile();
      }
      if (hasSession) {
        navigate(location.state?.returnTo || '/profile', {
          replace: true,
          state: location.state?.pendingBooking
            ? { pendingBooking: location.state.pendingBooking }
            : undefined,
        });
        return;
      }
      if (location.state?.returnTo) {
        navigate(location.state.returnTo, {
          replace: true,
          state: location.state.pendingBooking
            ? { pendingBooking: location.state.pendingBooking }
            : undefined,
        });
        return;
      }
      navigate('/login', {
        replace: true,
        state: { email: email.trim() },
      });
    } catch (verifyError) {
      setError(verifyError.response?.data?.message || 'Could not verify your email. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setNotice('');
    setLoading(true);

    try {
      const response = await sendEmailOtp(email.trim());
      setNotice(response.message || 'If this address needs verification and resend limits allow, a new code will be sent.');
      setCooldown(60);
    } catch (sendError) {
      setError(sendError.response?.data?.message || 'Could not send a verification code. Please try again.');
      if (sendError.response?.status === 429) setCooldown(60);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto my-12 md:my-20 px-6 font-sans">
      <div className="glass-panel p-8 rounded-3xl border border-white/10 shadow-2xl">
        <div className="h-10 w-10 rounded-2xl bg-primary-500/10 border border-primary-500/20 text-primary-400 flex items-center justify-center mb-4">
          <Mail className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold font-display text-white mb-2">Verify your email</h1>
        <p className="text-sm text-dark-300 mb-6">
          Enter the 6-digit code sent to your email. The code expires in 5 minutes.
        </p>

        {error && (
          <div role="alert" className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-400 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div role="status" className="mb-6 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="verification-email" className="block text-xs font-semibold text-dark-200">Email Address</label>
            <input
              id="verification-email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full glass-input px-4 py-3 rounded-xl text-sm"
              placeholder="name@example.com"
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="verification-code" className="block text-xs font-semibold text-dark-200">6-Digit Code</label>
            <input
              id="verification-code"
              type="text"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-full glass-input px-4 py-3 rounded-xl text-center text-lg tracking-[0.5em] font-mono"
              placeholder="000000"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl font-bold bg-primary-600 hover:bg-primary-500 text-white transition-colors disabled:opacity-50"
          >
            {loading ? 'Verifying...' : 'Verify Email'}
          </button>
        </form>

        <button
          type="button"
          onClick={handleResend}
          disabled={loading || cooldown > 0 || !email.trim()}
          className="w-full mt-4 py-2 text-sm text-primary-300 hover:text-white disabled:text-dark-500 disabled:cursor-not-allowed"
        >
          {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend verification code'}
        </button>
      </div>
    </div>
  );
};

export default VerifyEmail;
