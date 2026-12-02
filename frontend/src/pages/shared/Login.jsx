import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { KeyRound, Mail, AlertCircle, ArrowRight, ShieldCheck, CheckCircle2, Lock, Eye, EyeOff } from 'lucide-react';
import { isStrongPassword } from '../../services/passwordValidation.js';
import GoogleSignInButton from '../../components/GoogleSignInButton.jsx';

const Login = () => {
  const { login, googleLogin, verify2FALogin, forgotPassword, resetPassword, verifyEmail } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // Mode states: 'login' | 'mfa' | 'forgot' | 'reset'
  const [mode, setMode] = useState('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [tempToken, setTempToken] = useState('');
  
  // Password reset fields
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState('');
  const [invalidCredentials, setInvalidCredentials] = useState(false);
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  // Check query params on mount
  useEffect(() => {
    const expired = searchParams.get('expired');
    const qResetToken = searchParams.get('resetToken');
    const qEmail = searchParams.get('email');
    const qVerifyToken = searchParams.get('verifyToken');
    const verifiedEmail = location.state?.email || location.state?.verifiedEmail;
    const googleMfaTempToken = location.state?.googleMfaTempToken;

    if (expired) {
      setError('Your session has expired. Please log in again.');
    }

    if (googleMfaTempToken) {
      setTempToken(googleMfaTempToken);
      setMode('mfa');
      setSuccess('Enter the 6-digit authentication code from your Authenticator app.');
    }

    if (verifiedEmail) {
      setEmail(verifiedEmail);
    }

    if (qResetToken) {
      setMode('reset');
      setResetToken(qResetToken);
      if (qEmail) setEmail(qEmail);
    }

    if (qVerifyToken) {
      setLoading(true);
      verifyEmail(qVerifyToken)
        .catch((err) => {
          setError(err.response?.data?.message || 'Email verification link is invalid or expired.');
        })
        .finally(() => setLoading(false));
    }
  }, [searchParams, verifyEmail, location.state]);

  const handleRedirect = () => {
    const from = location.state?.from;
    navigate(
      from ? `${from.pathname}${from.search || ''}${from.hash || ''}` : '/',
      { replace: true },
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInvalidCredentials(false);
    setSuccess('');
    setLoading(true);

    try {
      if (mode === 'login') {
        if (!password || password.length < 8) {
          setError('Password must be at least 8 digits or characters long.');
          setLoading(false);
          return;
        }
        const result = await login(email, password);
        if (result?.emailVerificationRequired) {
          navigate(result.token ? '/profile' : '/verify-email', {
            state: result.token ? undefined : { email: result.email || email },
            replace: true,
          });
          return;
        }
        if (result?.mfaRequired) {
          setTempToken(result.tempToken);
          setMode('mfa');
          setSuccess('Enter the 6-digit authentication code from your Authenticator app.');
        } else {
          handleRedirect();
        }
      } else if (mode === 'mfa') {
        await verify2FALogin(tempToken, mfaCode);
        handleRedirect();
      } else if (mode === 'forgot') {
        const res = await forgotPassword(email);
        setSuccess(res.message || 'If an account exists, a reset link has been dispatched.');
      } else if (mode === 'reset') {
        if (!isStrongPassword(newPassword)) {
          setError('New password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a symbol.');
          setLoading(false);
          return;
        }
        if (newPassword !== confirmPassword) {
          setError('Passwords do not match.');
          setLoading(false);
          return;
        }
        const res = await resetPassword(resetToken, newPassword);
        setSuccess(res.message || 'Password reset successfully! Please sign in.');
        setMode('login');
        setPassword('');
      }
    } catch (err) {
      console.error('Auth operation error:', err);
      setInvalidCredentials(
        mode === 'login'
          && err.response?.status === 400
          && err.response?.data?.message === 'Invalid email or password.',
      );
      setError(err.response?.data?.message || 'Operation failed. Please verify your details.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredential = async (credential, nonce) => {
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const result = await googleLogin(credential, nonce);
      if (result?.mfaRequired) {
        setTempToken(result.tempToken);
        setMode('mfa');
        setSuccess('Enter the 6-digit authentication code from your Authenticator app.');
      } else {
        handleRedirect();
      }
    } catch (err) {
      console.error('Google sign-in error:', err);
      setError(err.response?.data?.message || 'Google sign-in failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto my-12 md:my-20 px-6 font-sans">
      <div className="glass-panel p-8 rounded-3xl border border-white/10 shadow-2xl relative overflow-hidden">
        <div className="absolute -top-10 -right-10 w-40 h-40 bg-primary-600/10 rounded-full blur-3xl pointer-events-none" />

        {/* Header based on current mode */}
        {mode === 'login' && (
          <>
            <h2 className="text-2xl font-bold font-display text-white mb-2">Welcome Back</h2>
            <p className="text-xs text-dark-300 mb-8">Sign in to your HomeEase account to manage your services and bookings.</p>
          </>
        )}

        {mode === 'mfa' && (
          <>
            <div className="h-10 w-10 rounded-2xl bg-primary-500/10 border border-primary-500/20 text-primary-400 flex items-center justify-center mb-4">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h2 className="text-2xl font-bold font-display text-white mb-2">2-Step Verification</h2>
            <p className="text-xs text-dark-300 mb-6">Enter the 6-digit code generated by your Authenticator app.</p>
          </>
        )}

        {mode === 'forgot' && (
          <>
            <div className="h-10 w-10 rounded-2xl bg-primary-500/10 border border-primary-500/20 text-primary-400 flex items-center justify-center mb-4">
              <Lock className="h-5 w-5" />
            </div>
            <h2 className="text-2xl font-bold font-display text-white mb-2">Reset Password</h2>
            <p className="text-xs text-dark-300 mb-6">Enter your registered email to receive a secure password reset link.</p>
          </>
        )}

        {mode === 'reset' && (
          <>
            <h2 className="text-2xl font-bold font-display text-white mb-2">Choose New Password</h2>
            <p className="text-xs text-dark-300 mb-6">Use at least 8 characters, including uppercase and lowercase letters, a number, and a symbol.</p>
          </>
        )}

        {/* Alerts */}
        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-400 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="mb-6 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Mode: Login */}
          {mode === 'login' && (
            <>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-dark-200">Email Address</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-dark-400">
                    <Mail className="h-4 w-4" />
                  </span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setInvalidCredentials(false);
                    }}
                    placeholder="name@example.com"
                    maxLength={254}
                    aria-invalid={invalidCredentials}
                    className={`w-full glass-input pl-10 pr-4 py-3 rounded-xl text-sm ${invalidCredentials ? 'border-red-500 ring-1 ring-red-500/30 focus:border-red-400' : ''}`}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-dark-200">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError('');
                      setInvalidCredentials(false);
                      setSuccess('');
                    }}
                    className="text-xs text-primary-400 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-dark-400">
                    <KeyRound className="h-4 w-4" />
                  </span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setInvalidCredentials(false);
                    }}
                    placeholder="Enter your password"
                    aria-invalid={invalidCredentials}
                    className={`w-full glass-input pl-10 pr-10 py-3 rounded-xl text-sm ${invalidCredentials ? 'border-red-500 ring-1 ring-red-500/30 focus:border-red-400' : ''}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-dark-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4 text-primary-400" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-dark-400">Enter the password.</p>
              </div>
            </>
          )}

          {/* Mode: 2FA MFA Code */}
          {mode === 'mfa' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-dark-200">Authenticator 6-Digit Code or Backup Code</label>
              <input
                type="text"
                required
                autoFocus
                maxLength={9}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="123456"
                className="w-full glass-input px-4 py-3 rounded-xl text-center text-lg tracking-widest font-mono"
              />
            </div>
          )}

          {/* Mode: Forgot Password Request */}
          {mode === 'forgot' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-dark-200">Registered Email Address</label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-dark-400">
                  <Mail className="h-4 w-4" />
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  maxLength={254}
                  className="w-full glass-input pl-10 pr-4 py-3 rounded-xl text-sm"
                />
              </div>
            </div>
          )}

          {/* Mode: Reset Password */}
          {mode === 'reset' && (
            <>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-dark-200">New Password</label>
                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="w-full glass-input px-4 pr-10 py-3 rounded-xl text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-dark-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4 text-primary-400" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-dark-200">Confirm New Password</label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="w-full glass-input px-4 pr-10 py-3 rounded-xl text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-dark-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4 text-primary-400" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl font-bold bg-gradient-to-r from-primary-600 to-primary-700 hover:from-primary-500 hover:to-primary-600 text-white border border-primary-500/20 shadow-lg shadow-primary-950/20 flex items-center justify-center gap-2 hover:translate-x-0.5 transition-all cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Processing...' : mode === 'login' ? 'Sign In' : mode === 'mfa' ? 'Verify Code' : mode === 'forgot' ? 'Send Reset Link' : 'Set New Password'} <ArrowRight className="h-4 w-4" />
          </button>

          {/* Back button for non-login modes */}
          {mode !== 'login' && (
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); setSuccess(''); }}
              className="w-full py-2.5 rounded-xl text-xs text-dark-300 hover:text-white transition-colors cursor-pointer text-center"
            >
              ← Back to Sign In
            </button>
          )}
        </form>

        {mode === 'login' && (
          <div className="mt-6">
            <div className="flex items-center gap-3 mb-5">
              <span className="h-px flex-1 bg-white/10" />
              <span className="text-xs text-dark-400">or continue with</span>
              <span className="h-px flex-1 bg-white/10" />
            </div>
            <GoogleSignInButton
              onCredential={handleGoogleCredential}
              onError={setError}
              disabled={loading}
            />
          </div>
        )}

        <div className="mt-8 pt-6 border-t border-white/5 text-center text-xs text-dark-300">
          New to HomeEase?{' '}
          <Link to="/register" state={{ from: location.state?.from }} className="text-primary-400 hover:underline font-semibold">
            Create an account
          </Link>
        </div>
      </div>
    </div>
  );
};

export default Login;
