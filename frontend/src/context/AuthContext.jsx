import React, { createContext, useState, useEffect, useContext, useRef, useCallback } from 'react';
import api from '../services/api.js';
import { initiateSocketConnection, disconnectSocket } from '../services/socket.js';

const AuthContext = createContext();

const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const inactivityTimerRef = useRef(null);

  const logout = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      if (token) {
        await api.post('/auth/logout').catch(() => {});
      }
    } finally {
      localStorage.removeItem('token');
      setUser(null);
      disconnectSocket();
    }
  }, []);

  // Inactivity detection & automatic logout
  const resetInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
    }
    const token = localStorage.getItem('token');
    if (token) {
      inactivityTimerRef.current = setTimeout(() => {
        console.warn('User session timed out due to 30 minutes of inactivity.');
        logout();
      }, INACTIVITY_TIMEOUT_MS);
    }
  }, [logout]);

  useEffect(() => {
    const activityEvents = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    const handleActivity = () => resetInactivityTimer();

    activityEvents.forEach((evt) => window.addEventListener(evt, handleActivity));
    resetInactivityTimer();

    return () => {
      activityEvents.forEach((evt) => window.removeEventListener(evt, handleActivity));
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    };
  }, [resetInactivityTimer]);

  const fetchProfile = async () => {
    try {
      const token = localStorage.getItem('token');
      if (token) {
        const response = await api.get('/auth/profile');
        setUser(response.data);
        if (response.data.isEmailVerified || response.data.role === 'admin') {
          initiateSocketConnection(token);
        } else {
          disconnectSocket();
        }
      }
    } catch (error) {
      console.error('Error fetching profile:', error);
      logout();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
    return () => disconnectSocket();
  }, []);

  const login = async (email, password) => {
    const response = await api.post('/auth/login', { email, password });

    if (response.data.emailVerificationRequired) {
      if (response.data.token && response.data.user) {
        localStorage.setItem('token', response.data.token);
        setUser(response.data.user);
        disconnectSocket();
        resetInactivityTimer();
      }
      return response.data;
    }
    
    // If Admin requires 2FA verification
    if (response.data.mfaRequired) {
      return {
        mfaRequired: true,
        tempToken: response.data.tempToken,
        message: response.data.message,
      };
    }

    const { token, user: loggedUser } = response.data;
    localStorage.setItem('token', token);
    setUser(loggedUser);
    if (loggedUser.isEmailVerified || loggedUser.role === 'admin') initiateSocketConnection(token);
    resetInactivityTimer();
    return loggedUser;
  };

  const googleLogin = async (credential, nonce) => {
    const response = await api.post('/auth/google', {
      credential,
      nonce,
    });

    if (response.data.mfaRequired) {
      return {
        mfaRequired: true,
        tempToken: response.data.tempToken,
        message: response.data.message,
      };
    }

    const { token, user: loggedUser } = response.data;
    localStorage.setItem('token', token);
    setUser(loggedUser);
    if (loggedUser.isEmailVerified || loggedUser.role === 'admin') initiateSocketConnection(token);
    resetInactivityTimer();
    return loggedUser;
  };

  const verify2FALogin = async (tempToken, code) => {
    const response = await api.post('/auth/mfa/verify', { tempToken, code });
    const { token, user: loggedUser } = response.data;
    localStorage.setItem('token', token);
    setUser(loggedUser);
    initiateSocketConnection(token);
    resetInactivityTimer();
    return loggedUser;
  };

  const register = async (userData) => {
    const response = await api.post('/auth/register', userData);
    return response.data.user;
  };

  const forgotPassword = async (email) => {
    const response = await api.post('/auth/forgot-password', { email });
    return response.data;
  };

  const resetPassword = async (token, newPassword) => {
    const response = await api.post('/auth/reset-password', { token, newPassword });
    return response.data;
  };

  const verifyEmail = async (token) => {
    const response = await api.post('/auth/verify-email', { token });
    return response.data;
  };

  const sendEmailOtp = async (email) => {
    const response = await api.post('/auth/email-verification/send-otp', { email });
    return response.data;
  };

  const verifyEmailOtp = async (email, code) => {
    const response = await api.post('/auth/email-verification/verify-otp', { email, code });
    return response.data;
  };

  const updateProfile = async (profileData) => {
    const response = await api.put('/auth/profile', profileData);
    setUser(response.data.user);
    return response.data.user;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        googleLogin,
        verify2FALogin,
        register,
        logout,
        forgotPassword,
        resetPassword,
        verifyEmail,
        sendEmailOtp,
        verifyEmailOtp,
        updateProfile,
        fetchProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
export default AuthContext;
