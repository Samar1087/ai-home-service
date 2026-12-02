import React, { useEffect, useLayoutEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Navbar from './components/Navbar.jsx';
import Home from './pages/shared/Home.jsx';
import Login from './pages/shared/Login.jsx';
import Register from './pages/shared/Register.jsx';
import VerifyEmail from './pages/shared/VerifyEmail.jsx';
import BookService from './pages/customer/BookService.jsx';
import BookingHistory from './pages/customer/BookingHistory.jsx';
import PaymentResult from './pages/customer/PaymentResult.jsx';
import ProviderDashboard from './pages/provider/ProviderDashboard.jsx';
import AdminDashboard from './pages/admin/AdminDashboard.jsx';
import Profile from './pages/shared/Profile.jsx';
import Notifications from './pages/shared/Notifications.jsx';
import ChatInbox from './pages/shared/ChatInbox.jsx';
import { NotificationProvider } from './context/NotificationContext.jsx';
import SiteFooter from './components/SiteFooter.jsx';
import LoadingIndicator from './components/LoadingIndicator.jsx';

const AppLayout = () => {
  const location = useLocation();

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [location.pathname]);

  useEffect(() => {
    const main = document.querySelector('main');
    if (!main) return undefined;

    const targets = main.querySelectorAll(
      ':scope > *, section, article, .glass-panel, .glass-card, .service-card, .ai-demo',
    );
    if (!('IntersectionObserver' in window)) {
      targets.forEach((target) => target.classList.add('scroll-reveal', 'is-visible'));
      return undefined;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -32px 0px' });

    targets.forEach((target) => {
      target.classList.add('scroll-reveal');
      observer.observe(target);
    });

    return () => observer.disconnect();
  }, [location.key, location.pathname]);

  return (
    <div className="min-h-screen bg-[#0b1014] text-white font-sans flex flex-col">
      <Navbar />
      <main className="flex-1 w-full">
        <Routes key={location.key}>
          {/* Public Routes */}
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route
            path="/profile"
            element={
              <ProtectedRoute allowedRoles={['customer', 'provider', 'admin']}>
                <Profile />
              </ProtectedRoute>
            }
          />

          {/* Customer Protected Routes */}
          <Route path="/book" element={<ProtectedRoute allowedRoles={['customer', 'admin']}><BookService /></ProtectedRoute>} />
          <Route path="/book/:serviceId" element={<ProtectedRoute allowedRoles={['customer', 'admin']}><BookService /></ProtectedRoute>} />
          <Route path="/history" element={<ProtectedRoute allowedRoles={['customer']}><BookingHistory /></ProtectedRoute>} />
          <Route path="/payment/result" element={<ProtectedRoute allowedRoles={['customer', 'admin']}><PaymentResult /></ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute allowedRoles={['customer', 'provider', 'admin']}><Notifications /></ProtectedRoute>} />
          <Route path="/chat" element={<ProtectedRoute allowedRoles={['customer', 'provider']}><ChatInbox /></ProtectedRoute>} />
          <Route path="/notifications/:notificationId" element={<ProtectedRoute allowedRoles={['customer', 'provider', 'admin']}><Notifications /></ProtectedRoute>} />

          {/* Provider Protected Routes */}
          <Route path="/provider" element={<ProtectedRoute allowedRoles={['provider']}><ProviderDashboard /></ProtectedRoute>} />

          {/* Admin Protected Routes */}
          <Route path="/admin" element={<ProtectedRoute allowedRoles={['admin']}><AdminDashboard /></ProtectedRoute>} />
          <Route path="/admin/:tab" element={<ProtectedRoute allowedRoles={['admin']}><AdminDashboard /></ProtectedRoute>} />

          {/* Catch-all Redirect */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <SiteFooter />
    </div>
  );
};

// Role-based Protected Route component
const ProtectedRoute = ({ children, allowedRoles }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <LoadingIndicator className="min-h-screen bg-dark-950" />
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (!user.isEmailVerified
    && user.role !== 'customer'
    && user.role !== 'admin'
    && location.pathname !== '/profile') {
    return <Navigate to="/verify-email" replace state={{ email: user.email }} />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    // Redirect user to their default home page based on role
    if (user.role === 'customer') return <Navigate to="/book" replace />;
    if (user.role === 'provider') return <Navigate to="/provider" replace />;
    if (user.role === 'admin') return <Navigate to="/admin" replace />;
    return <Navigate to="/" replace />;
  }

  return children;
};

function App() {
  return (
    <Router>
      <AuthProvider>
        <NotificationProvider>
          <AppLayout />
        </NotificationProvider>
      </AuthProvider>
    </Router>
  );
}

export default App;
