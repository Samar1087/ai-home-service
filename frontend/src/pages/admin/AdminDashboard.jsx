import React, { useState, useEffect, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../services/api.js';
import { getSocket } from '../../services/socket.js';
import {
  Users, Award, DollarSign, RefreshCw, TrendingUp, LayoutDashboard,
  CheckCircle2, Ban, Clock, Search, UserRound, UserX, RotateCcw,
  ClipboardList, X, ShieldCheck, MessageSquareWarning,
  Boxes, Plus, ExternalLink, UserCheck,
  Database, Key, FileText, Unlock, AlertTriangle,
} from 'lucide-react';
import { useNotifications } from '../../context/useNotifications.js';
import { SERVICE_SKILLS } from '../../constants/serviceSkills.js';
import LoadingIndicator from '../../components/LoadingIndicator.jsx';

const AdminDashboard = () => {
  const { tab } = useParams();
  const { notify } = useNotifications();
  const [activeTab, setActiveTab] = useState('analytics');
  const [analytics, setAnalytics] = useState(null);
  const [pendingProviders, setPendingProviders] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [bookingsList, setBookingsList] = useState([]);
  const [complaintsList, setComplaintsList] = useState([]);
  const [servicesList, setServicesList] = useState([]);
  const [newService, setNewService] = useState({
    name: '',
    description: '',
    basePrice: '',
    category: SERVICE_SKILLS[0].value,
    billingPeriod: 'per_job',
  });
  const [serviceSaving, setServiceSaving] = useState(false);
  const [serviceConfigDraft, setServiceConfigDraft] = useState(null);
  const [serviceConfigSaving, setServiceConfigSaving] = useState(false);
  const [serviceConfigError, setServiceConfigError] = useState('');
  const [complaintDrafts, setComplaintDrafts] = useState({});
  const [complaintSavingId, setComplaintSavingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [emailVerificationInProgressId, setEmailVerificationInProgressId] = useState(null);
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingUpdateInProgress, setBookingUpdateInProgress] = useState(false);

  // Security Management States
  const [securityLogs, setSecurityLogs] = useState([]);
  const [databaseBackups, setDatabaseBackups] = useState([]);
  const [backupLoading, setBackupLoading] = useState(false);
  const [mfaData, setMfaData] = useState(null);
  const [mfaInputCode, setMfaInputCode] = useState('');
  const [mfaBackupCodes, setMfaBackupCodes] = useState([]);
  const [mfaLoading, setMfaLoading] = useState(false);
  const [adminProfile, setAdminProfile] = useState(null);
  const [restoringFile, setRestoringFile] = useState(null);

  useEffect(() => {
    if (tab === 'verify') {
      setActiveTab('verification');
    } else if (tab === 'payments') {
      setActiveTab('bookings');
    } else if (tab === 'complaints') {
      setActiveTab('complaints');
    } else if (tab === 'security') {
      setActiveTab('security');
    } else {
      setActiveTab('analytics');
    }
  }, [tab]);

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError('');
      const [analyticsRes, pendingRes, usersRes, bookingsRes, complaintsRes, servicesRes] = await Promise.all([
        api.get('/admin/analytics'),
        api.get('/admin/pending-providers'),
        api.get('/admin/users'),
        api.get('/bookings'),
        api.get('/communication/admin'),
        api.get('/services'),
      ]);

      setAnalytics(analyticsRes.data);
      setPendingProviders(pendingRes.data);
      setUsersList(usersRes.data);
      setBookingsList(bookingsRes.data);
      setComplaintsList(complaintsRes.data);
      setServicesList(servicesRes.data);

      // Fetch security, backups, and admin profile details
      api.get('/admin/security/logs?limit=50').then((r) => setSecurityLogs(r.data?.logs || [])).catch(() => {});
      api.get('/admin/database/backups').then((r) => setDatabaseBackups(r.data?.backups || [])).catch(() => {});
      api.get('/auth/profile').then((r) => setAdminProfile(r.data)).catch(() => {});
    } catch (error) {
      console.error('Failed to load admin dashboard data:', error);
      const message = error.response?.data?.message || 'Unable to load dashboard data. Please try again.';
      setLoadError(message);
      notify({ title: 'Dashboard data could not be loaded', message, type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;

    const handleUserEmailVerified = ({ userId, isEmailVerified }) => {
      if (!userId || isEmailVerified !== true) return;
      setUsersList((currentUsers) => currentUsers.map((user) => (
        user.id === userId ? { ...user, isEmailVerified: true } : user
      )));
    };
    socket.on('userEmailVerified', handleUserEmailVerified);
    return () => socket.off('userEmailVerified', handleUserEmailVerified);
  }, []);

  const handleRestoreBackup = async (fileName) => {
    if (!window.confirm(`CRITICAL: Restore database from ${fileName}? Current data will be replaced by this snapshot.`)) return;
    setRestoringFile(fileName);
    try {
      const response = await api.post('/admin/database/restore', { fileName });
      notify({ title: 'Database Restored', message: response.data?.message || 'Restore completed.', type: 'success' });
      await fetchDashboardData();
    } catch (error) {
      notify({ title: 'Restore failed', message: error.response?.data?.message || 'Could not restore backup.', type: 'error' });
    } finally {
      setRestoringFile(null);
    }
  };

  const handleRefundPayment = async (paymentId) => {
    const reason = window.prompt('Enter refund reason for audit log:', 'Admin approved refund');
    if (reason === null) return;
    try {
      const response = await api.post(`/payments/${paymentId}/refund`, { reason });
      notify({ title: 'Refund Processed', message: response.data?.message || 'Payment refunded.', type: 'success' });
      await fetchDashboardData();
    } catch (error) {
      notify({ title: 'Refund failed', message: error.response?.data?.message || 'Could not refund payment.', type: 'error' });
    }
  };

  const handleVerify = async (providerId, action) => {
    if (!window.confirm(`Are you sure you want to ${action} this provider?`)) return;
    try {
      await api.post('/admin/verify-provider', { providerId, action });
      await fetchDashboardData();
    } catch (error) {
      console.error('Failed to update provider verification status:', error);
      notify({
        title: 'Provider verification failed',
        message: error.response?.data?.message || 'Unable to update provider verification status.',
        type: 'error',
      });
    }
  };

  const handleUserStatusUpdate = async (userId, currentStatus) => {
    const nextStatus = currentStatus === 'suspended' ? 'active' : 'suspended';
    if (!window.confirm(`Are you sure you want to ${nextStatus === 'suspended' ? 'block' : 'unblock'} this account?`)) return;
    try {
      const response = await api.post('/admin/user-status', { userId, status: nextStatus });
      setUsersList((current) => current.map((user) => user.id === userId ? response.data.user : user));
      setPendingProviders((current) => current.filter((provider) => provider.id !== userId));
    } catch (error) {
      console.error('Failed to update user account status:', error);
      notify({
        title: 'Account status update failed',
        message: error.response?.data?.message || 'Unable to update user account status.',
        type: 'error',
      });
    }
  };

  const handleRemoveUser = async (user) => {
    if (!window.confirm(`Deactivate ${user.name}'s account? Their profile and booking history will be preserved.`)) return;
    try {
      const response = await api.delete(`/admin/users/${user.id}`);
      setUsersList((current) => current.map((account) => account.id === user.id ? { ...account, ...response.data.user } : account));
      setPendingProviders((current) => current.filter((provider) => provider.id !== user.id));
      notify({ title: 'Account deactivated', message: `${user.name}'s account has been removed from the platform.`, type: 'success' });
    } catch (error) {
      console.error('Failed to deactivate user account:', error);
      notify({
        title: 'Account removal failed',
        message: error.response?.data?.message || 'Unable to deactivate this account.',
        type: 'error',
      });
    }
  };

  const handleBookingUpdate = async (bookingId, changes) => {
    setBookingUpdateInProgress(true);
    try {
      const response = await api.put(`/admin/bookings/${bookingId}`, changes);
      const savedBooking = response.data.booking;
      setBookingsList((current) => current.map((booking) => booking.id === bookingId ? {
        ...booking,
        ...savedBooking,
        Provider: activeProviders.find((provider) => provider.id === savedBooking.providerId) || null,
      } : booking));
      notify({ title: 'Task updated', message: 'The booking changes have been saved.', type: 'success' });
    } catch (error) {
      console.error('Failed to update booking:', error);
      notify({
        title: 'Task update failed',
        message: error.response?.data?.message || 'Unable to update this booking.',
        type: 'error',
      });
    } finally {
      setBookingUpdateInProgress(false);
    }
  };

  const handleComplaintUpdate = async (complaint) => {
    const draft = complaintDrafts[complaint.id] || {};
    setComplaintSavingId(complaint.id);
    try {
      const response = await api.patch(`/communication/admin/${complaint.id}`, {
        status: draft.status || complaint.status,
        adminResponse: draft.adminResponse ?? complaint.adminResponse ?? '',
      });
      setComplaintsList((current) => current.map((item) => item.id === complaint.id ? { ...item, ...response.data } : item));
      setComplaintDrafts((current) => {
        const next = { ...current };
        delete next[complaint.id];
        return next;
      });
      notify({ title: 'Complaint updated', message: 'The complaint status and response have been saved.', type: 'success' });
    } catch (error) {
      console.error('Failed to update complaint:', error);
      notify({
        title: 'Complaint update failed',
        message: error.response?.data?.message || 'Unable to save this complaint update.',
        type: 'error',
      });
    } finally {
      setComplaintSavingId(null);
    }
  };

  const handleCreateService = async (event) => {
    event.preventDefault();
    setServiceSaving(true);
    try {
      const response = await api.post('/services', {
        ...newService,
        basePrice: Number(newService.basePrice),
        icon: newService.category,
      });
      setServicesList((current) => [response.data.service, ...current]);
      setNewService({
        name: '',
        description: '',
        basePrice: '',
        category: SERVICE_SKILLS[0].value,
        billingPeriod: 'per_job',
      });
      notify({
        title: 'Service added to website',
        message: `${response.data.service.name} is now available in the service catalog.`,
        type: 'success',
      });
    } catch (error) {
      console.error('Failed to create service:', error);
      notify({
        title: 'Could not add service',
        message: error.response?.data?.message || 'Unable to add this service. Please try again.',
        type: 'error',
      });
    } finally {
      setServiceSaving(false);
    }
  };

  const handleEditServiceConfiguration = (service) => {
    setServiceConfigError('');
    setServiceConfigDraft({
      id: service.id,
      name: service.name,
      description: service.description || '',
      basePrice: String(service.basePrice),
      category: service.category,
      billingPeriod: service.billingPeriod || 'per_job',
      requiredSkills: (service.requiredSkills || []).join(', '),
      requiredEquipment: (service.requiredEquipment || []).join(', '),
      manpowerRequired: service.manpowerRequired ?? 1,
      options: JSON.stringify(service.options || [], null, 2),
      addOns: JSON.stringify(service.addOns || [], null, 2),
      pricingRules: JSON.stringify(service.pricingRules || {}, null, 2),
    });
  };

  const handleSaveServiceConfiguration = async (event) => {
    event.preventDefault();
    if (!serviceConfigDraft) return;
    setServiceConfigError('');
    let configuration;
    try {
      configuration = {
        options: JSON.parse(serviceConfigDraft.options),
        addOns: JSON.parse(serviceConfigDraft.addOns),
        pricingRules: JSON.parse(serviceConfigDraft.pricingRules),
      };
    } catch (error) {
      console.error('Invalid service configuration JSON:', error);
      setServiceConfigError('Options, add-ons, and pricing rules must each contain valid JSON.');
      return;
    }

    setServiceConfigSaving(true);
    try {
      const response = await api.put(`/services/${serviceConfigDraft.id}`, {
        name: serviceConfigDraft.name,
        description: serviceConfigDraft.description,
        basePrice: Number(serviceConfigDraft.basePrice),
        category: serviceConfigDraft.category,
        billingPeriod: serviceConfigDraft.billingPeriod,
        requiredSkills: serviceConfigDraft.requiredSkills.split(',').map((skill) => skill.trim()).filter(Boolean),
        requiredEquipment: serviceConfigDraft.requiredEquipment.split(',').map((item) => item.trim()).filter(Boolean),
        manpowerRequired: Number(serviceConfigDraft.manpowerRequired),
        ...configuration,
      });
      setServicesList((current) => current.map((service) => (
        service.id === response.data.service.id ? response.data.service : service
      )));
      setServiceConfigDraft(null);
      notify({ title: 'Service configuration saved', message: `${response.data.service.name} has been updated.`, type: 'success' });
    } catch (error) {
      console.error('Failed to update service configuration:', error);
      setServiceConfigError(error.response?.data?.message || 'Could not save this service configuration.');
    } finally {
      setServiceConfigSaving(false);
    }
  };

  const handleTriggerBackup = async () => {
    setBackupLoading(true);
    try {
      const res = await api.post('/admin/database/backup');
      notify({
        title: 'Database backup completed',
        message: `Snapshot ${res.data.backup?.fileName} (${Math.round(res.data.backup?.sizeBytes / 1024)} KB) created.`,
        type: 'success',
      });
      const backupsRes = await api.get('/admin/database/backups');
      setDatabaseBackups(backupsRes.data?.backups || []);
    } catch (err) {
      notify({
        title: 'Backup failed',
        message: err.response?.data?.message || 'Database backup failed.',
        type: 'error',
      });
    } finally {
      setBackupLoading(false);
    }
  };

  const handleInitiate2FA = async () => {
    setMfaLoading(true);
    try {
      const res = await api.post('/admin/mfa/generate');
      setMfaData(res.data);
    } catch (err) {
      notify({ title: '2FA setup error', message: err.response?.data?.message || 'Failed to start 2FA setup.', type: 'error' });
    } finally {
      setMfaLoading(false);
    }
  };

  const handleEnable2FA = async (e) => {
    e.preventDefault();
    if (!mfaData || !mfaInputCode) return;
    setMfaLoading(true);
    try {
      const res = await api.post('/admin/mfa/enable', { secret: mfaData.secret, code: mfaInputCode });
      setMfaBackupCodes(res.data.backupCodes || []);
      setAdminProfile((prev) => ({ ...prev, twoFactorEnabled: true }));
      setMfaData(null);
      setMfaInputCode('');
      notify({ title: 'Two-Factor Authentication Enabled', message: 'MFA protection is now active on your admin account.', type: 'success' });
    } catch (err) {
      notify({ title: 'Invalid 2FA code', message: err.response?.data?.message || 'Verification failed. Try again.', type: 'error' });
    } finally {
      setMfaLoading(false);
    }
  };

  const handleDisable2FA = async () => {
    const code = window.prompt('Enter your 6-digit Authenticator code to confirm disabling 2FA:');
    if (!code) return;
    try {
      await api.post('/admin/mfa/disable', { code });
      setAdminProfile((prev) => ({ ...prev, twoFactorEnabled: false }));
      notify({ title: '2FA Disabled', message: 'Two-factor authentication has been disabled.', type: 'info' });
    } catch (err) {
      notify({ title: 'Could not disable 2FA', message: err.response?.data?.message || 'Invalid code.', type: 'error' });
    }
  };

  const handleUnlockUser = async (userId, userName) => {
    try {
      await api.post(`/admin/users/${userId}/unlock`);
      notify({ title: 'Account Unlocked', message: `Account for ${userName} has been unlocked successfully.`, type: 'success' });
      await fetchDashboardData();
    } catch (err) {
      notify({ title: 'Unlock failed', message: err.response?.data?.message || 'Could not unlock account.', type: 'error' });
    }
  };

  const handleVerifyUserEmail = async (user) => {
    if (!window.confirm(`Manually verify ${user.email}? Only continue after confirming the user's identity through an approved process.`)) {
      return;
    }

    setEmailVerificationInProgressId(user.id);
    try {
      const response = await api.post(`/admin/users/${user.id}/verify-email`);
      setUsersList((currentUsers) => currentUsers.map((currentUser) => (
        currentUser.id === user.id ? { ...currentUser, isEmailVerified: true } : currentUser
      )));
      notify({
        title: 'Email verified',
        message: response.data.message || `Email for ${user.name} has been verified.`,
        type: 'success',
      });
    } catch (error) {
      if (error.response?.status === 409
        && error.response.data?.message?.toLowerCase().includes('already verified')) {
        setUsersList((currentUsers) => currentUsers.map((currentUser) => (
          currentUser.id === user.id ? { ...currentUser, isEmailVerified: true } : currentUser
        )));
        notify({
          title: 'Email already verified',
          message: `${user.email} is verified. The account directory has been updated.`,
          type: 'success',
        });
        return;
      }
      notify({
        title: 'Email verification failed',
        message: error.response?.data?.message || 'Could not verify this email address.',
        type: 'error',
      });
    } finally {
      setEmailVerificationInProgressId(null);
    }
  };

  const activeProviders = usersList.filter(
    (user) => user.role === 'provider' && user.status === 'active' && !user.isRemoved
  );
  const filteredUsers = usersList.filter((user) =>
    (userRoleFilter === 'all' || user.role === userRoleFilter) &&
    `${user.name} ${user.email} ${user.role} ${user.status}`.toLowerCase().includes(userSearch.toLowerCase())
  );
  const filteredBookings = bookingsList.filter((booking) =>
    `${booking.id} ${booking.Service?.name || ''} ${booking.Customer?.name || ''} ${booking.Provider?.name || ''} ${booking.status} ${booking.address || ''} ${booking.problemDescription || ''} ${(booking.optionSnapshot || []).map((item) => `${item.label} ${item.displayValue}`).join(' ')}`
      .toLowerCase()
      .includes(bookingSearch.toLowerCase())
  );

  if (loading && !analytics) {
    return (
      <LoadingIndicator
        label="Loading your dashboard..."
        className="mx-auto min-h-[60vh] w-full max-w-[1600px] px-6"
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-4 pb-10 pt-5 font-sans lg:flex-row lg:gap-7 lg:px-6">
      <aside className="h-fit shrink-0 rounded-2xl border border-white/10 bg-[#12171d] p-3 lg:sticky lg:top-24 lg:w-60">
        <div className="mb-4 flex items-center gap-3 border-b border-white/10 px-2 pb-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-600 font-bold text-white">HE</span>
          <div>
            <p className="font-display text-sm font-bold text-white">HomeEase Admin</p>
            <p className="text-xs text-dark-300">Service management</p>
          </div>
        </div>
        <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-dark-400">Workspace</p>
        <nav aria-label="Admin dashboard" className="flex gap-1 overflow-x-auto lg:flex-col">
          {[
            { id: 'analytics', label: 'Dashboard', icon: LayoutDashboard },
            { id: 'bookings', label: 'Bookings & tasks', icon: ClipboardList },
            { id: 'users', label: 'Customers & providers', icon: Users },
            { id: 'verification', label: 'Provider approvals', icon: UserCheck, count: pendingProviders.length },
            { id: 'services', label: 'Services', icon: Boxes },
            { id: 'complaints', label: 'Complaints', icon: MessageSquareWarning, count: complaintsList.filter((complaint) => !['resolved', 'dismissed'].includes(complaint.status)).length },
            { id: 'security', label: 'Security & Backups', icon: ShieldCheck },
          ].map(({ id, label, icon: Icon, count }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              aria-current={activeTab === id ? 'page' : undefined}
              className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors lg:w-full ${
                activeTab === id
                  ? 'bg-primary-500/15 text-primary-300 ring-1 ring-primary-500/20'
                  : 'text-dark-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1">{label}</span>
              {count > 0 && <span className="rounded-full bg-primary-600 px-2 py-0.5 text-[10px] font-bold text-white">{count}</span>}
            </button>
          ))}
        </nav>
        <Link
          to="/"
          className="mt-4 hidden items-center justify-between rounded-xl border border-white/10 px-3 py-2.5 text-sm font-medium text-dark-200 transition hover:border-white/20 hover:text-white lg:flex"
        >
          View live website <ExternalLink className="h-4 w-4" />
        </Link>
      </aside>

      <div className="min-w-0 flex-1">
      <div className="mb-8 flex items-center justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-primary-300">HomeEase / Admin</p>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
            {activeTab === 'analytics' ? 'Good day, Admin' : ({
              bookings: 'Bookings & tasks',
              users: 'Customers & providers',
              verification: 'Provider approvals',
              services: 'Service catalog',
              complaints: 'Service complaints',
              security: 'Security, Backups & Audit',
            }[activeTab] || 'Admin dashboard')}
          </h1>
          <p className="mt-1 text-sm text-dark-300">Manage the marketplace and view the live customer experience.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('services')}
            className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-500 sm:px-4"
          >
            <Plus className="h-4 w-4" /> <span className="hidden sm:inline">New service</span>
          </button>
          <Link to="/" className="hidden items-center gap-2 rounded-xl border border-white/10 px-3 py-2.5 text-sm font-semibold text-dark-200 transition hover:bg-white/5 hover:text-white sm:inline-flex">
            View website <ExternalLink className="h-4 w-4" />
          </Link>
          <button
            onClick={fetchDashboardData}
            className="rounded-xl border border-white/10 bg-dark-900 p-2.5 text-dark-300 transition-colors hover:bg-dark-800 hover:text-white"
            title="Refresh dashboard data"
            aria-label="Refresh dashboard data"
          >
            <RefreshCw className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mb-6">
        {[
          { id: 'revenue', tab: 'bookings', label: 'Revenue', value: analytics?.metrics.totalRevenue != null ? `Rs. ${Number(analytics.metrics.totalRevenue).toFixed(0)}` : '—', icon: DollarSign, color: 'text-emerald-400' },
          { id: 'accounts', tab: 'users', label: 'Accounts', value: usersList.length, icon: Users, color: 'text-primary-400' },
          { id: 'approvals', tab: 'verification', label: 'Pending approvals', value: pendingProviders.length, icon: Award, color: 'text-amber-400' },
          { id: 'service-tasks', tab: 'bookings', label: 'Service tasks', value: bookingsList.length, icon: ClipboardList, color: 'text-indigo-400' },
        ].map(({ id, tab: targetTab, label, value, icon: Icon, color }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(targetTab)}
            className={`glass-panel flex cursor-pointer items-center justify-between rounded-2xl p-4 text-left transition-all hover:-translate-y-0.5 hover:bg-white/5 ${activeTab === targetTab ? 'ring-1 ring-primary-500/40' : ''}`}
            aria-label={`View ${label.toLowerCase()}`}
          >
            <span>
              <span className="block text-xs text-dark-300">{label}</span>
              <span className={`mt-1 block text-xl font-bold ${color}`}>{value}</span>
            </span>
            <Icon className={`h-5 w-5 ${color}`} />
          </button>
        ))}
      </div>

      {loadError && (
        <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-red-200">{loadError}</p>
          <button
            type="button"
            onClick={fetchDashboardData}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-500/20 px-4 py-2 text-xs font-semibold text-red-200 transition-colors hover:bg-red-500/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Retry
          </button>
        </div>
      )}

      {activeTab === 'services' && (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.15fr)]">
          <form onSubmit={handleCreateService} className="space-y-4 rounded-2xl border border-white/10 bg-[#12171d] p-5 sm:p-6">
            <div>
              <h2 className="font-display text-lg font-bold text-white">Add a service to the website</h2>
              <p className="mt-1 text-sm text-dark-300">New services appear on the customer home page and booking catalog.</p>
            </div>
            <label className="block text-sm font-medium text-dark-200" htmlFor="service-name">Service name</label>
            <input
              id="service-name"
              required
              maxLength={120}
              value={newService.name}
              onChange={(event) => setNewService((current) => ({ ...current, name: event.target.value }))}
              placeholder="e.g. Monthly house cleaning"
              className="glass-input -mt-2 w-full rounded-xl px-3 py-2.5 text-sm"
            />
            <label className="block text-sm font-medium text-dark-200" htmlFor="service-description">Description</label>
            <textarea
              id="service-description"
              rows={3}
              maxLength={1000}
              value={newService.description}
              onChange={(event) => setNewService((current) => ({ ...current, description: event.target.value }))}
              placeholder="Describe what the customer can book."
              className="glass-input -mt-2 w-full rounded-xl px-3 py-2.5 text-sm"
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-dark-200" htmlFor="service-category">
                Provider category
                <select
                  id="service-category"
                  value={newService.category}
                  onChange={(event) => setNewService((current) => ({ ...current, category: event.target.value }))}
                  className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-sm"
                >
                  {SERVICE_SKILLS.map((skill) => <option key={skill.value} value={skill.value}>{skill.label}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium text-dark-200" htmlFor="service-period">
                Pricing period
                <select
                  id="service-period"
                  value={newService.billingPeriod}
                  onChange={(event) => setNewService((current) => ({ ...current, billingPeriod: event.target.value }))}
                  className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-sm"
                >
                  <option value="per_job">Per job</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
            </div>
            <label className="block text-sm font-medium text-dark-200" htmlFor="service-price">
              {newService.billingPeriod === 'monthly' ? 'Starting monthly price (Rs.)' : 'Starting price (Rs.)'}
              <input
                id="service-price"
                type="number"
                min="1"
                step="0.01"
                required
                value={newService.basePrice}
                onChange={(event) => setNewService((current) => ({ ...current, basePrice: event.target.value }))}
                placeholder="e.g. 2500"
                className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={serviceSaving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-primary-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> {serviceSaving ? 'Adding service...' : 'Publish service'}
            </button>
          </form>

          <section className="rounded-2xl border border-white/10 bg-[#12171d] p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-white">Live service catalog</h2>
                <p className="mt-1 text-sm text-dark-300">{servicesList.length} services available to customers</p>
              </div>
              <Boxes className="h-5 w-5 text-primary-300" />
            </div>
            {servicesList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-dark-300">
                No services are available yet. Add one to publish it on the website.
              </div>
            ) : (
              <div className="divide-y divide-white/10">
                {servicesList.map((service) => (
                  <article key={service.id} className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-white">{service.name}</h3>
                      <p className="mt-1 text-xs capitalize text-dark-300">{service.category?.replaceAll('_', ' ')} · {service.billingPeriod === 'monthly' ? 'Monthly' : 'Per job'} · {(service.options || []).filter((item) => item.enabled).length} options · {(service.addOns || []).filter((item) => item.enabled).length} add-ons</p>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <p className="shrink-0 text-sm font-bold text-emerald-300">
                        Rs. {Number(service.basePrice).toLocaleString()}{service.billingPeriod === 'monthly' ? ' / month' : ''}
                      </p>
                      <button type="button" onClick={() => handleEditServiceConfiguration(service)} className="rounded-lg border border-primary-400/20 px-3 py-2 text-xs font-semibold text-primary-200 hover:bg-primary-500/10">
                        Configure
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
          {serviceConfigDraft && (
            <form onSubmit={handleSaveServiceConfiguration} className="space-y-4 rounded-2xl border border-primary-400/20 bg-[#12171d] p-5 sm:col-span-2 sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">Configure {serviceConfigDraft.name}</h2>
                  <p className="mt-1 text-sm text-dark-300">Edit service details, required skills, inputs, pricing rules, and add-ons. Options and add-ons use JSON arrays.</p>
                </div>
                <button type="button" onClick={() => setServiceConfigDraft(null)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-dark-200 hover:bg-white/5">Close</button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-dark-200">Service name<input required value={serviceConfigDraft.name} onChange={(event) => setServiceConfigDraft((current) => ({ ...current, name: event.target.value }))} className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-sm" /></label>
                <label className="block text-sm font-medium text-dark-200">Base price (Rs.)<input required type="number" min="0.01" step="0.01" value={serviceConfigDraft.basePrice} onChange={(event) => setServiceConfigDraft((current) => ({ ...current, basePrice: event.target.value }))} className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-sm" /></label>
                <label className="block text-sm font-medium text-dark-200">Category<select value={serviceConfigDraft.category} onChange={(event) => setServiceConfigDraft((current) => ({ ...current, category: event.target.value }))} className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-sm">{SERVICE_SKILLS.map((skill) => <option key={skill.value} value={skill.value}>{skill.label}</option>)}</select></label>
                <label className="block text-sm font-medium text-dark-200">Billing period<select value={serviceConfigDraft.billingPeriod} onChange={(event) => setServiceConfigDraft((current) => ({ ...current, billingPeriod: event.target.value }))} className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-sm"><option value="per_job">Per job</option><option value="monthly">Monthly</option></select></label>
                <label className="block text-sm font-medium text-dark-200 sm:col-span-2">Description<textarea rows={2} value={serviceConfigDraft.description} onChange={(event) => setServiceConfigDraft((current) => ({ ...current, description: event.target.value }))} className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-sm" /></label>
                <label className="block text-sm font-medium text-dark-200 sm:col-span-2">Required provider skills (comma separated)<input value={serviceConfigDraft.requiredSkills} onChange={(event) => setServiceConfigDraft((current) => ({ ...current, requiredSkills: event.target.value }))} placeholder="e.g. electrical_wiring, appliance_diagnostics" className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-sm" /></label>
                <label className="block text-sm font-medium text-dark-200">Required equipment (comma separated)<input value={serviceConfigDraft.requiredEquipment} onChange={(event) => setServiceConfigDraft((current) => ({ ...current, requiredEquipment: event.target.value }))} placeholder="e.g. ladder, drain_camera" className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-sm" /></label>
                <label className="block text-sm font-medium text-dark-200">Minimum team size<input type="number" min="1" max="50" step="1" value={serviceConfigDraft.manpowerRequired} onChange={(event) => setServiceConfigDraft((current) => ({ ...current, manpowerRequired: event.target.value }))} className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-sm" /></label>
              </div>
              <div className="grid gap-4 xl:grid-cols-3">
                {[
                  ['options', 'Booking options'],
                  ['addOns', 'Add-on services'],
                  ['pricingRules', 'Pricing rules'],
                ].map(([key, label]) => (
                  <label key={key} className="block text-sm font-medium text-dark-200">
                    {label} (JSON)
                    <textarea
                      rows={18}
                      spellCheck="false"
                      value={serviceConfigDraft[key]}
                      onChange={(event) => setServiceConfigDraft((current) => ({ ...current, [key]: event.target.value }))}
                      className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 font-mono text-xs"
                    />
                  </label>
                ))}
              </div>
              {serviceConfigError && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{serviceConfigError}</p>}
              <button type="submit" disabled={serviceConfigSaving} className="rounded-xl bg-primary-600 px-5 py-3 text-sm font-bold text-white hover:bg-primary-500 disabled:opacity-50">
                {serviceConfigSaving ? 'Saving configuration...' : 'Save service configuration'}
              </button>
            </form>
          )}
        </div>
      )}

      {activeTab === 'analytics' && analytics && (
        /* ANALYTICS DASHBOARD VIEW */
        <div className="space-y-8">
          {analytics.metrics.unassignedPendingBookings > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-4 text-xs text-amber-200">
              <div className="flex items-center gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0" />
                <span>
                  <strong>{analytics.metrics.unassignedPendingBookings} unassigned pending booking(s)</strong> currently have no provider assigned. Review them in Bookings &amp; Payments to manually assign a provider.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('bookings')}
                className="rounded-lg bg-amber-500 px-3 py-1.5 font-bold text-dark-950 hover:bg-amber-400 cursor-pointer"
              >
                Inspect Bookings
              </button>
            </div>
          )}

          {/* Metrics summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('bookings')}
              aria-label="View bookings and payments for total platform revenue"
              className="glass-panel flex w-full cursor-pointer items-center justify-between rounded-2xl border border-white/5 p-6 text-left shadow-lg transition hover:-translate-y-0.5 hover:border-emerald-400/30 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <span className="block">
                <span className="text-xs text-dark-300 font-medium">Total Platform Revenue</span>
                <span className="mt-2 block text-2xl font-extrabold font-display text-emerald-400">Rs. {analytics.metrics.totalRevenue.toFixed(0)}</span>
              </span>
              <span className="p-3 bg-emerald-500/10 rounded-xl text-emerald-400">
                <DollarSign className="h-5 w-5" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('bookings')}
              aria-label="View service jobs"
              className="glass-panel flex w-full cursor-pointer items-center justify-between rounded-2xl border border-white/5 p-6 text-left shadow-lg transition hover:-translate-y-0.5 hover:border-primary-400/30 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            >
              <span className="block">
                <span className="text-xs text-dark-300 font-medium">Total Service Jobs</span>
                <span className="mt-2 block text-2xl font-extrabold font-display text-primary-400">{analytics.metrics.totalBookings}</span>
              </span>
              <span className="p-3 bg-primary-500/10 rounded-xl text-primary-400">
                <TrendingUp className="h-5 w-5" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setUserRoleFilter('customer');
                setUserSearch('');
                setActiveTab('users');
              }}
              aria-label="View registered customers"
              className="glass-panel flex w-full cursor-pointer items-center justify-between rounded-2xl border border-white/5 p-6 text-left shadow-lg transition hover:-translate-y-0.5 hover:border-indigo-400/30 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              <span className="block">
                <span className="text-xs text-dark-300 font-medium">Registered Customers</span>
                <span className="mt-2 block text-2xl font-extrabold font-display text-indigo-400">{analytics.metrics.totalCustomers}</span>
              </span>
              <span className="p-3 bg-indigo-500/10 rounded-xl text-indigo-400">
                <Users className="h-5 w-5" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setUserRoleFilter('provider');
                setUserSearch('');
                setActiveTab('users');
              }}
              aria-label="View partner providers"
              className="glass-panel flex w-full cursor-pointer items-center justify-between rounded-2xl border border-white/5 p-6 text-left shadow-lg transition hover:-translate-y-0.5 hover:border-yellow-400/30 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400"
            >
              <span className="block">
                <span className="text-xs text-dark-300 font-medium">Partner Providers</span>
                <span className="mt-2 block text-2xl font-extrabold font-display text-yellow-500">{analytics.metrics.totalProviders}</span>
              </span>
              <span className="p-3 bg-yellow-500/10 rounded-xl text-yellow-500">
                <Award className="h-5 w-5" />
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Status counts bar breakdown */}
            <div className="glass-panel p-6 rounded-3xl border border-white/10 shadow-xl space-y-4">
              <h3 className="text-md font-bold font-display text-white">Bookings Status Breakdown</h3>
              <div className="space-y-4 pt-2">
                {analytics.statusBreakdown.map((sb) => {
                  const percentage = analytics.metrics.totalBookings > 0 
                    ? (sb.count / analytics.metrics.totalBookings) * 100 
                    : 0;
                  return (
                    <div key={sb.status} className="space-y-1">
                      <div className="flex justify-between text-xs text-dark-200">
                        <span className="capitalize">{sb.status.replace('_', ' ')}</span>
                        <span className="font-bold">{sb.count} ({percentage.toFixed(0)}%)</span>
                      </div>
                      <div className="h-2 w-full bg-dark-900 rounded-full overflow-hidden border border-white/5">
                        <div className="h-full bg-primary-500 rounded-full" style={{ width: `${percentage}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Category counts bar breakdown */}
            <div className="glass-panel p-6 rounded-3xl border border-white/10 shadow-xl space-y-4">
              <h3 className="text-md font-bold font-display text-white">Bookings by Category</h3>
              <div className="space-y-4 pt-2">
                {analytics.categoryBreakdown.map((cb) => {
                  const percentage = analytics.metrics.totalBookings > 0 
                    ? (cb.bookingCount / analytics.metrics.totalBookings) * 100 
                    : 0;
                  return (
                    <div key={cb.category} className="space-y-1">
                      <div className="flex justify-between text-xs text-dark-200">
                        <span className="capitalize">{cb.category}</span>
                        <span className="font-bold">{cb.bookingCount} ({percentage.toFixed(0)}%)</span>
                      </div>
                      <div className="h-2 w-full bg-dark-900 rounded-full overflow-hidden border border-white/5">
                        <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${percentage}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'verification' && (
        /* PROVIDER VERIFICATION LIST VIEW */
        <div className="space-y-4">
          <h2 className="text-lg font-bold font-display text-white mb-4">Pending Provider Approvals</h2>
          {pendingProviders.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-white/5 rounded-3xl bg-dark-900/30 text-dark-400 text-sm">
              All provider profiles are currently verified. No pending items.
            </div>
          ) : (
            pendingProviders.map((p) => (
              <div key={p.id} className="p-6 rounded-2xl glass-card border border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                  <h3 className="font-bold text-white text-md">{p.name}</h3>
                  <p className="text-xs text-dark-300 mt-0.5">Email: {p.email} | Phone: {p.phone}</p>
                  <div className="flex flex-wrap items-center gap-3 text-[10px] text-dark-400 mt-2">
                    <span className="bg-primary-500/10 text-primary-400 border border-primary-500/20 px-2 py-0.5 rounded">
                      Experience: {p.experience} years
                    </span>
                    <span className="bg-dark-900 border border-white/10 px-2 py-0.5 rounded text-dark-200">
                      Radius: {p.serviceRadiusKm || 20} km
                    </span>
                    {p.cnicNumber && (
                      <span className="bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 px-2 py-0.5 rounded font-mono">
                        CNIC: {p.cnicNumber}
                      </span>
                    )}
                    <span>Skills: {p.skills.join(', ')}</span>
                  </div>
                  <p className="text-[10px] text-dark-400 mt-2">Address: {p.address}</p>
                  {(p.idDocumentImage || p.certificateImage) ? (
                    <div className="mt-3 flex flex-wrap gap-3">
                      {p.idDocumentImage && (
                        <a href={p.idDocumentImage} target="_blank" rel="noreferrer" className="group block">
                          <span className="block text-[9px] text-dark-400 mb-1">ID / CNIC Document</span>
                          <img src={p.idDocumentImage} alt="Provider ID" className="h-16 w-24 rounded-lg object-cover border border-white/15 group-hover:border-primary-400" />
                        </a>
                      )}
                      {p.certificateImage && (
                        <a href={p.certificateImage} target="_blank" rel="noreferrer" className="group block">
                          <span className="block text-[9px] text-dark-400 mb-1">Trade Certificate</span>
                          <img src={p.certificateImage} alt="Provider Certificate" className="h-16 w-24 rounded-lg object-cover border border-white/15 group-hover:border-primary-400" />
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="mt-2 text-[10px] text-amber-400">No ID document uploaded</p>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => handleVerify(p.id, 'reject')}
                    className="px-4 py-2 bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white border border-red-500/20 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Reject
                  </button>
                  <button
                    onClick={() => handleVerify(p.id, 'approve')}
                    className="px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-white border border-emerald-500/20 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Approve / Verify
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold font-display text-white">Account Directory</h2>
              <p className="mt-1 text-xs text-dark-400">Review profiles, block access, or deactivate accounts while keeping history.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="sr-only" htmlFor="account-role-filter">Filter accounts by role</label>
              <select
                id="account-role-filter"
                value={userRoleFilter}
                onChange={(event) => setUserRoleFilter(event.target.value)}
                className="glass-input rounded-xl px-3 py-2.5 text-sm"
              >
                <option value="all">All roles</option>
                <option value="customer">Customers</option>
                <option value="provider">Providers</option>
                <option value="admin">Admins</option>
              </select>
              <label className="relative block sm:w-72">
                <span className="sr-only">Search accounts</span>
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-400" />
                <input
                  value={userSearch}
                  onChange={(event) => setUserSearch(event.target.value)}
                  placeholder="Search name, email, role..."
                  className="glass-input w-full rounded-xl py-2.5 pl-9 pr-3 text-sm"
                />
              </label>
            </div>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-white/5">
            <table className="min-w-full divide-y divide-white/5 text-xs text-left">
              <thead className="bg-dark-900 text-dark-300 font-semibold">
                <tr>
                  <th className="px-6 py-4">User</th>
                  <th className="px-6 py-4">Email</th>
                  <th className="px-6 py-4">Role</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-white/5 transition-colors">
                    <td className="px-6 py-4 font-medium text-white">{u.name}</td>
                    <td className="px-6 py-4 text-dark-200">{u.email}</td>
                    <td className="px-6 py-4 capitalize text-dark-300">
                      {u.role === 'admin' ? (
                        <span className="text-red-400 bg-red-500/10 px-2 py-0.5 rounded border border-red-500/20 font-semibold text-[10px]">Admin</span>
                      ) : u.role}
                    </td>
                    <td className="px-6 py-4">
                      {u.status === 'active' ? (
                        <span className="text-emerald-400 flex items-center gap-1 font-semibold"><CheckCircle2 className="h-4 w-4" /> Active</span>
                      ) : u.status === 'suspended' ? (
                        <span className="text-red-500 flex items-center gap-1 font-semibold"><Ban className="h-4 w-4" /> Blocked</span>
                      ) : (
                        <span className="text-yellow-500 flex items-center gap-1 font-semibold"><Clock className="h-4 w-4" /> Verifying</span>
                      )}
                      <span className={`mt-1 block text-[10px] font-semibold ${u.isEmailVerified ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {u.isEmailVerified ? 'Email verified' : 'Email not verified'}
                      </span>
                      {u.isRemoved && <span className="mt-1 block text-[10px] font-semibold text-amber-300">Deactivated</span>}
                      {u.lockUntil && new Date(u.lockUntil) > new Date() && (
                        <span className="mt-1 block text-[10px] font-semibold text-rose-400">Locked (Brute-force)</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-2">
                        {u.lockUntil && new Date(u.lockUntil) > new Date() && (
                          <button
                            type="button"
                            onClick={() => handleUnlockUser(u.id, u.name)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-[10px] font-bold text-amber-400 hover:bg-amber-500 hover:text-white transition-colors"
                          >
                            <Unlock className="h-3.5 w-3.5" /> Unlock
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedProfile(u)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-[10px] font-bold text-dark-200 transition-colors hover:bg-white/5 hover:text-white"
                        >
                          <UserRound className="h-3.5 w-3.5" /> Profile
                        </button>
                        {u.role !== 'admin' && (
                          <>
                            {!u.isEmailVerified && (
                              <button
                                type="button"
                                onClick={() => handleVerifyUserEmail(u)}
                                disabled={emailVerificationInProgressId === u.id}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5 text-[10px] font-bold text-emerald-300 transition-colors hover:bg-emerald-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {emailVerificationInProgressId === u.id ? 'Verifying...' : 'Verify email'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleUserStatusUpdate(u.id, u.status)}
                              disabled={u.isRemoved}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[10px] font-bold transition-colors ${
                                u.status === 'suspended'
                                  ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500 hover:text-white'
                                  : 'border-red-500/20 bg-red-500/10 text-red-400 hover:bg-red-500 hover:text-white'
                              } disabled:cursor-not-allowed disabled:opacity-40`}
                            >
                              {u.status === 'suspended' ? <ShieldCheck className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                              {u.isRemoved ? 'Removed' : u.status === 'suspended' ? 'Unblock' : 'Block'}
                            </button>
                            {u.isRemoved ? (
                              <button
                                type="button"
                                onClick={() => handleUserStatusUpdate(u.id, 'suspended')}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-primary-500/20 bg-primary-500/10 px-3 py-1.5 text-[10px] font-bold text-primary-300 transition-colors hover:bg-primary-500 hover:text-white"
                              >
                                <RotateCcw className="h-3.5 w-3.5" /> Restore
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRemoveUser(u)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-[10px] font-bold text-amber-300 transition-colors hover:bg-amber-500 hover:text-white"
                              >
                                <UserX className="h-3.5 w-3.5" /> Remove
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredUsers.length === 0 && (
                  <tr><td colSpan="5" className="px-6 py-10 text-center text-dark-400">No accounts match your search.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'bookings' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold font-display text-white">Task Management</h2>
              <p className="mt-1 text-xs text-dark-400">Assign or reassign active providers and update booking progress.</p>
            </div>
            <label className="relative block sm:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-400" />
              <input
                value={bookingSearch}
                onChange={(event) => setBookingSearch(event.target.value)}
                placeholder="Search task, service, customer..."
                className="glass-input w-full rounded-xl py-2.5 pl-9 pr-3 text-sm"
              />
            </label>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-white/5">
            <table className="min-w-full divide-y divide-white/5 text-xs text-left">
              <thead className="bg-dark-900 text-dark-300 font-semibold">
                <tr>
                  <th className="px-6 py-4">Booking ID</th>
                  <th className="px-6 py-4">Service</th>
                  <th className="px-6 py-4">Schedule</th>
                  <th className="px-6 py-4">Service address</th>
                  <th className="px-6 py-4">Customer</th>
                  <th className="px-6 py-4">Provider</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Assign provider</th>
                  <th className="px-6 py-4 text-right">Payment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-white/5 transition-colors">
                    <td className="px-6 py-4 text-dark-400 font-mono" title={b.id}>{b.id.substring(0, 8)}</td>
                    <td className="px-6 py-4 font-medium text-white">{b.Service?.name}</td>
                    <td className="whitespace-nowrap px-6 py-4 text-dark-200">{b.scheduledDate}<br />{b.scheduledTime}</td>
                    <td className="max-w-56 px-6 py-4 text-dark-300">
                      <span>{b.address}</span>
                      {b.problemDescription && <span className="mt-1 block text-[10px] text-dark-400">{b.problemDescription}</span>}
                      {b.optionSnapshot?.map((item) => (
                        <span key={item.key} className="mt-1 block text-[10px] text-dark-400">
                          {item.label}: {Array.isArray(item.displayValue) ? item.displayValue.join(', ') : item.displayValue}
                        </span>
                      ))}
                      {b.selectedAddOns?.map((item) => <span key={item.key} className="mt-1 block text-[10px] text-dark-400">Add-on: {item.label}</span>)}
                      {b.priceBreakdown && <span className="mt-1 block text-[10px] font-semibold text-primary-200">Estimated total: Rs. {Number(b.estimatedAmount).toLocaleString()}</span>}
                    </td>
                    <td className="px-6 py-4 text-dark-200">{b.Customer?.name}</td>
                    <td className="px-6 py-4 text-dark-200">{b.Provider?.name || 'Unassigned'}</td>
                    <td className="px-6 py-4">
                      <select
                        aria-label={`Update status for booking ${b.id.substring(0, 8)}`}
                        value={b.status}
                        onChange={(event) => handleBookingUpdate(b.id, { status: event.target.value })}
                        disabled={bookingUpdateInProgress}
                        className="glass-input rounded-lg px-2 py-1.5 capitalize"
                      >
                        {['pending', 'accepted', 'on_the_way', 'in_progress', 'completed', 'cancelled'].map((status) => (
                          <option key={status} value={status} className="bg-dark-900">{status.replaceAll('_', ' ')}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-6 py-4">
                      <select
                        aria-label={`Assign provider for booking ${b.id.substring(0, 8)}`}
                        value={b.providerId || ''}
                        onChange={(event) => handleBookingUpdate(b.id, { providerId: event.target.value || null })}
                        disabled={bookingUpdateInProgress}
                        className="glass-input min-w-40 rounded-lg px-2 py-1.5"
                      >
                        <option value="" className="bg-dark-900">Unassigned</option>
                        {activeProviders.map((provider) => (
                          <option key={provider.id} value={provider.id} className="bg-dark-900">{provider.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-6 py-4 text-right font-semibold">
                      <div className="inline-flex flex-col items-end gap-1.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] ${
                          b.paymentStatus === 'paid'
                            ? 'text-emerald-400 bg-emerald-400/10'
                            : b.paymentStatus?.includes('refunded')
                              ? 'text-indigo-300 bg-indigo-500/10'
                              : 'text-yellow-500 bg-yellow-500/10'
                        }`}>
                          {b.paymentStatus.replaceAll('_', ' ').toUpperCase()}
                        </span>
                        {b.paymentStatus === 'paid' && (() => {
                          const completedOnline = (Array.isArray(b.Payment) ? b.Payment : [b.Payment].filter(Boolean))
                            .find((p) => p.status === 'completed' && p.paymentMethod !== 'cod');
                          return completedOnline ? (
                            <button
                              type="button"
                              onClick={() => handleRefundPayment(completedOnline.id)}
                              className="rounded border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[10px] text-red-300 hover:bg-red-500 hover:text-white cursor-pointer"
                            >
                              Issue Refund
                            </button>
                          ) : null;
                        })()}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredBookings.length === 0 && (
                  <tr><td colSpan="9" className="px-6 py-10 text-center text-dark-400">No tasks match your search.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'complaints' && (
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-bold font-display text-white">Service complaints</h2>
            <p className="mt-1 text-xs text-dark-400">Review customer and provider reports, update their status, and send a response.</p>
          </div>
          {complaintsList.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-dark-900/30 p-10 text-center text-sm text-dark-400">No complaints have been submitted.</div>
          ) : complaintsList.map((complaint) => {
            const draft = complaintDrafts[complaint.id] || {};
            return (
              <article key={complaint.id} className="glass-panel space-y-4 rounded-2xl border border-white/10 p-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <MessageSquareWarning className="h-4 w-4 text-primary-400" />
                      <h3 className="font-bold text-white">{complaint.subject}</h3>
                      <span className="rounded-full bg-primary-500/10 px-2.5 py-1 text-[10px] font-semibold capitalize text-primary-300">{complaint.status.replaceAll('_', ' ')}</span>
                    </div>
                    <p className="mt-2 text-xs text-dark-300">
                      Reported by {complaint.Reporter?.name || 'Unknown'} ({complaint.reporterRole}) · {new Date(complaint.createdAt).toLocaleString()}
                    </p>
                    <p className="mt-1 text-xs text-dark-400">
                      Booking {complaint.bookingId.slice(0, 8)} · {complaint.Booking?.Service?.name || 'Service'} · Customer: {complaint.Booking?.Customer?.name || '—'} · Provider: {complaint.Booking?.Provider?.name || 'Unassigned'}
                    </p>
                  </div>
                </div>
                <p className="whitespace-pre-wrap rounded-xl border border-white/5 bg-dark-950/60 p-4 text-sm text-dark-100">{complaint.description}</p>
                <div className="grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
                  <label className="block text-xs font-semibold text-dark-300">
                    Status
                    <select
                      value={draft.status || complaint.status}
                      onChange={(event) => setComplaintDrafts((current) => ({
                        ...current,
                        [complaint.id]: { ...current[complaint.id], status: event.target.value },
                      }))}
                      className="glass-input mt-1.5 w-full rounded-xl px-3 py-2.5 capitalize"
                    >
                      {['open', 'in_review', 'resolved', 'dismissed'].map((status) => (
                        <option key={status} value={status} className="bg-dark-900">{status.replaceAll('_', ' ')}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-dark-300">
                    Admin response
                    <textarea
                      value={draft.adminResponse ?? complaint.adminResponse ?? ''}
                      onChange={(event) => setComplaintDrafts((current) => ({
                        ...current,
                        [complaint.id]: { ...current[complaint.id], adminResponse: event.target.value },
                      }))}
                      maxLength={2000}
                      rows={2}
                      placeholder="Optional response visible to the reporter"
                      className="glass-input mt-1.5 w-full resize-y rounded-xl px-3 py-2.5 text-sm"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => handleComplaintUpdate(complaint)}
                    disabled={complaintSavingId === complaint.id}
                    className="rounded-xl bg-primary-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-primary-500 disabled:opacity-50"
                  >
                    {complaintSavingId === complaint.id ? 'Saving…' : 'Save update'}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {activeTab === 'security' && (
        <section className="space-y-6">
          <div>
            <h2 className="text-lg font-bold font-display text-white">Platform Security & Backups</h2>
            <p className="mt-1 text-xs text-dark-400">
              Manage administrator two-factor authentication (2FA), automated database snapshot backups, and inspect live security audit logs.
            </p>
          </div>

          {/* 1. Multi-Factor Authentication (MFA) */}
          <div className="glass-panel rounded-2xl border border-white/10 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-primary-500/10 border border-primary-500/20 text-primary-400 flex items-center justify-center">
                  <Key className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Administrator Multi-Factor Authentication (2FA)</h3>
                  <p className="text-xs text-dark-300">Requires a 6-digit TOTP code (Google Authenticator / Authy) upon login.</p>
                </div>
              </div>
              <div>
                {adminProfile?.twoFactorEnabled ? (
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      <ShieldCheck className="h-4 w-4" /> 2FA Active
                    </span>
                    <button
                      type="button"
                      onClick={handleDisable2FA}
                      className="text-xs text-rose-400 hover:text-rose-300 underline cursor-pointer"
                    >
                      Disable
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleInitiate2FA}
                    disabled={mfaLoading}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-xs font-bold transition disabled:opacity-50"
                  >
                    <ShieldCheck className="h-4 w-4" /> Enable 2FA Protection
                  </button>
                )}
              </div>
            </div>

            {/* MFA Setup Modal / Panel */}
            {mfaData && (
              <div className="mt-4 p-5 rounded-2xl border border-primary-500/20 bg-primary-950/20 space-y-4">
                <h4 className="text-sm font-bold text-white">Configure Authenticator App</h4>
                <p className="text-xs text-dark-300">
                  Open Google Authenticator, Microsoft Authenticator, or Authy on your phone and add this account using the secret key below:
                </p>
                <div className="p-3 bg-dark-950 rounded-xl border border-white/10 font-mono text-center text-sm text-primary-300 tracking-widest select-all">
                  {mfaData.secret}
                </div>
                <form onSubmit={handleEnable2FA} className="flex flex-col sm:flex-row gap-3 items-center">
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={mfaInputCode}
                    onChange={(e) => setMfaInputCode(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="glass-input w-full sm:w-48 px-3 py-2 rounded-xl text-center font-mono text-sm"
                  />
                  <button
                    type="submit"
                    disabled={mfaLoading}
                    className="w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition disabled:opacity-50"
                  >
                    Confirm & Activate
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMfaData(null); setMfaInputCode(''); }}
                    className="text-xs text-dark-400 hover:text-white"
                  >
                    Cancel
                  </button>
                </form>
              </div>
            )}

            {/* Backup Codes Display */}
            {mfaBackupCodes.length > 0 && (
              <div className="mt-4 p-5 rounded-2xl border border-amber-500/20 bg-amber-950/20 space-y-3">
                <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
                  <AlertTriangle className="h-4 w-4" /> Save Your 2FA Backup Recovery Codes
                </div>
                <p className="text-xs text-dark-300">
                  Store these single-use recovery codes in a secure location. You can use them if you ever lose access to your Authenticator app.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs text-amber-200">
                  {mfaBackupCodes.map((code) => (
                    <div key={code} className="p-2 bg-dark-950/80 rounded-lg text-center border border-amber-500/20 select-all">
                      {code}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 2. Database Backup & Disaster Recovery */}
          <div className="glass-panel rounded-2xl border border-white/10 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <Database className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Database Backup & Recovery</h3>
                  <p className="text-xs text-dark-300">Creates a point-in-time snapshot of SQLite or MySQL tables with automated 7-day retention.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleTriggerBackup}
                disabled={backupLoading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition disabled:opacity-50"
              >
                <Database className="h-4 w-4" /> {backupLoading ? 'Creating Backup...' : 'Create Instant Backup'}
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/5 mt-4">
              <table className="min-w-full divide-y divide-white/5 text-xs text-left">
                <thead className="bg-dark-900 text-dark-300 font-semibold">
                  <tr>
                    <th className="px-4 py-3">Backup File</th>
                    <th className="px-4 py-3">Size</th>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {databaseBackups.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-dark-400">
                        No previous backups found. Click &quot;Create Instant Backup&quot; to generate a snapshot.
                      </td>
                    </tr>
                  ) : (
                    databaseBackups.map((b) => (
                      <tr key={b.fileName} className="hover:bg-white/5 transition">
                        <td className="px-4 py-3 font-mono text-white text-[11px]">{b.fileName}</td>
                        <td className="px-4 py-3 text-dark-300">{Math.round(b.sizeBytes / 1024)} KB</td>
                        <td className="px-4 py-3 text-dark-300">{new Date(b.createdAt).toLocaleString()}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-3">
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" /> Ready
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRestoreBackup(b.fileName)}
                              disabled={restoringFile === b.fileName}
                              className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer"
                            >
                              {restoringFile === b.fileName ? 'Restoring...' : 'Restore'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 3. Security Audit Trail & Event Monitoring */}
          <div className="glass-panel rounded-2xl border border-white/10 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Security Audit Log & Activity Stream</h3>
                <p className="text-xs text-dark-300">Chronological security events, brute-force detections, account locks, and payment authentications.</p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/5 max-h-96 overflow-y-auto">
              <table className="min-w-full divide-y divide-white/5 text-xs text-left">
                <thead className="bg-dark-900 text-dark-300 font-semibold sticky top-0">
                  <tr>
                    <th className="px-4 py-3">Severity</th>
                    <th className="px-4 py-3">Event Type</th>
                    <th className="px-4 py-3">IP Address</th>
                    <th className="px-4 py-3">User / Actor</th>
                    <th className="px-4 py-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono text-[11px]">
                  {securityLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-dark-400 font-sans">
                        No security logs recorded yet.
                      </td>
                    </tr>
                  ) : (
                    securityLogs.map((log, idx) => (
                      <tr key={idx} className="hover:bg-white/5 transition">
                        <td className="px-4 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${
                              log.severity === 'CRITICAL'
                                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                : log.severity === 'WARN'
                                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                : 'bg-primary-500/20 text-primary-400 border border-primary-500/30'
                            }`}
                          >
                            {log.severity || 'INFO'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-white font-semibold">{log.event}</td>
                        <td className="px-4 py-2.5 text-dark-300">{log.ip}</td>
                        <td className="px-4 py-2.5 text-dark-300">{log.userEmail || log.userId || '—'}</td>
                        <td className="px-4 py-2.5 text-dark-400">{new Date(log.timestamp).toLocaleTimeString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {selectedProfile && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedProfile(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-dialog-title"
            className="glass-panel max-h-[calc(100vh-2rem)] w-full max-w-xl overflow-y-auto rounded-3xl p-6 shadow-2xl"
          >
            <div className="mb-6 flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-primary-400">Account profile</p>
                <h2 id="profile-dialog-title" className="mt-1 text-2xl font-bold text-white">{selectedProfile.name}</h2>
                <p className="mt-1 text-sm capitalize text-dark-300">{selectedProfile.role} · {selectedProfile.status.replaceAll('_', ' ')}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProfile(null)}
                aria-label="Close profile details"
                className="rounded-lg p-2 text-dark-300 hover:bg-white/5 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                ['Email', selectedProfile.email],
                ['Phone', selectedProfile.phone || 'Not provided'],
                ['Address', selectedProfile.address || 'Not provided'],
                ['Joined', new Date(selectedProfile.createdAt).toLocaleDateString()],
                ...(selectedProfile.role === 'provider' ? [
                  ['Rating', `${Number(selectedProfile.rating || 0).toFixed(1)} / 5`],
                  ['Experience', `${selectedProfile.experience || 0} years`],
                  ['Skills', selectedProfile.skills?.join(', ') || 'Not provided'],
                  ['Availability', selectedProfile.availability ? 'Available' : 'Unavailable'],
                ] : []),
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-white/5 bg-dark-950/40 p-3">
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-dark-400">{label}</dt>
                  <dd className="mt-1 break-words text-sm text-dark-100">{value}</dd>
                </div>
              ))}
              {(selectedProfile.lat != null || selectedProfile.lng != null) && (
                <div className="rounded-xl border border-white/5 bg-dark-950/40 p-3 sm:col-span-2">
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-dark-400">Location coordinates</dt>
                  <dd className="mt-1 text-sm text-dark-100">{selectedProfile.lat}, {selectedProfile.lng}</dd>
                </div>
              )}
            </dl>
          </section>
        </div>
      )}
      </div>
    </div>
  );
};

export default AdminDashboard;
