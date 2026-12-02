import React, { useEffect, useRef, useState } from 'react';
import api from '../services/api.js';

const GOOGLE_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

const loadGoogleIdentityServices = () => {
  if (window.google?.accounts?.id) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existingScript = document.querySelector(`script[src="${GOOGLE_SCRIPT_URL}"]`);
    if (existingScript) {
      existingScript.addEventListener('load', resolve, { once: true });
      existingScript.addEventListener('error', reject, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GOOGLE_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
};

const GoogleSignInButton = ({ onCredential, onError, disabled }) => {
  const buttonRef = useRef(null);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
  }, [onCredential, onError]);

  useEffect(() => {
    let cancelled = false;
    let refreshTimer;

    const initializeButton = async () => {
      const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
      if (!clientId) {
        setStatus('error');
        setMessage('Google sign-in is not configured. Set VITE_GOOGLE_CLIENT_ID to enable it.');
        return;
      }

      try {
        await loadGoogleIdentityServices();
        const response = await api.get('/auth/google/nonce');
        if (cancelled || !buttonRef.current) return;

        buttonRef.current.replaceChildren();
        window.google.accounts.id.initialize({
          client_id: clientId,
          nonce: response.data.nonce,
          callback: (googleResponse) => {
            if (googleResponse.credential) {
              onCredentialRef.current(googleResponse.credential, response.data.nonce);
            } else {
              onErrorRef.current('Google did not return a sign-in credential. Please try again.');
            }
          },
          error_callback: () => {
            onErrorRef.current('Google sign-in was cancelled or could not be opened.');
          },
        });
        window.google.accounts.id.renderButton(buttonRef.current, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: Math.min(buttonRef.current.clientWidth, 400),
        });
        setMessage('');
        setStatus('ready');
        refreshTimer = window.setTimeout(initializeButton, 8 * 60 * 1000);
      } catch {
        if (cancelled) return;
        setStatus('error');
        setMessage('Google sign-in is temporarily unavailable. Please try again later.');
      }
    };

    initializeButton();
    return () => {
      cancelled = true;
      window.clearTimeout(refreshTimer);
    };
  }, []);

  return (
    <div>
      <div
        ref={buttonRef}
        className={`min-h-10 flex justify-center ${disabled || status !== 'ready' ? 'pointer-events-none opacity-60' : ''}`}
        aria-label="Continue with Google"
      />
      {status === 'loading' && (
        <p className="mt-2 text-center text-xs text-dark-400">Preparing secure Google sign-in...</p>
      )}
      {message && <p className="mt-2 text-center text-xs text-red-400" role="status">{message}</p>}
    </div>
  );
};

export default GoogleSignInButton;
