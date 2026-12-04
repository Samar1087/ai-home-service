import { User, Booking, Payment, Service, EmailVerification } from '../models/index.js';
import { createAndSendNotification } from '../services/notificationService.js';
import mongoDb from '../config/db.js';
import { sendAdminRealTimeUpdate, sendRealTimeUpdate } from '../config/socket.js';
import {
  generateTotpSecret,
  verifyTotpCode,
  getOtpAuthUri,
  generateBackupCodes,
} from '../utils/cryptoUtils.js';
import { logSecurityEvent, getRecentSecurityLogs } from '../utils/securityLogger.js';
import { createDatabaseBackup, listDatabaseBackups, restoreDatabaseBackup } from '../utils/databaseBackup.js';
import { rematchPendingBookings } from './bookingController.js';

export const getAdminAnalytics = async (req, res) => {
  try {
    const totalCustomers = await User.count({ where: { role: 'customer' } });
    const totalProviders = await User.count({ where: { role: 'provider' } });
    const pendingVerificationProviders = await User.count({ where: { role: 'provider', status: 'pending_verification' } });

    const totalBookings = await Booking.count();
    const completedBookings = await Booking.count({ where: { status: 'completed' } });
    const unassignedPendingBookings = await Booking.count({ where: { status: 'pending', providerId: null } });
    const activeBookings = await Booking.count({ 
      where: { 
        status: ['accepted', 'on_the_way', 'in_progress'] 
      } 
    });

    // Sum of successful payments
    const [revenue] = await Payment.aggregate([
      { $match: { status: 'completed' } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$amount' },
        },
      },
    ]);
    const totalRevenue = Number(revenue?.totalRevenue || 0);

    // Bookings status breakdown
    const statusCounts = await Booking.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $project: { _id: 0, status: '$_id', count: 1 } },
    ]);

    // Earnings by category
    const bookingsByCategory = await Booking.aggregate([
      {
        $lookup: {
          from: Service.collection.name,
          localField: 'serviceId',
          foreignField: '_id',
          as: 'service',
        },
      },
      { $unwind: '$service' },
      { $group: { _id: '$service.category', bookingCount: { $sum: 1 } } },
      { $project: { _id: 0, category: '$_id', bookingCount: 1 } },
    ]);

    res.json({
      metrics: {
        totalCustomers,
        totalProviders,
        pendingVerificationProviders,
        totalBookings,
        completedBookings,
        activeBookings,
        unassignedPendingBookings,
        totalRevenue,
      },
      statusBreakdown: statusCounts,
      categoryBreakdown: bookingsByCategory,
    });
  } catch (error) {
    console.error('Analytics error:', error);
    res.status(500).json({ message: 'Failed to retrieve analytics', error: error.message });
  }
};

export const getPendingProviders = async (req, res) => {
  try {
    const pending = await User.findAll({
      where: {
        role: 'provider',
        status: 'pending_verification',
      },
      attributes: [
        'id', 'name', 'email', 'phone', 'skills', 'experience', 'address', 'rating',
        'cnicNumber', 'idDocumentImage', 'certificateImage', 'serviceRadiusKm', 'createdAt',
      ],
      order: [['createdAt', 'ASC']],
    });
    res.json(pending);
  } catch (error) {
    console.error('Get pending providers error:', error);
    res.status(500).json({ message: 'Failed to fetch pending providers' });
  }
};

export const verifyProvider = async (req, res) => {
  try {
    const { providerId, action } = req.body; // action: 'approve' or 'reject'

    const provider = await User.findByPk(providerId);
    if (!provider || provider.role !== 'provider') {
      return res.status(404).json({ message: 'Provider not found' });
    }

    if (action === 'approve') {
      provider.status = 'active';
      await provider.save();

      await createAndSendNotification(
        providerId,
        'Profile Verified!',
        'Congratulations! Your provider profile has been verified by the administrator. You are now active and ready to accept jobs.',
        'info'
      );

      rematchPendingBookings().catch((err) => console.error('Rematch on verify error:', err));

      return res.json({ message: 'Provider verified and activated successfully', provider });
    } else if (action === 'reject') {
      provider.status = 'suspended';
      await provider.save();

      await createAndSendNotification(
        providerId,
        'Application Rejected',
        'We regret to inform you that your registration details did not pass verification. Your profile has been suspended.',
        'info'
      );

      return res.json({ message: 'Provider rejected and suspended', provider });
    } else {
      return res.status(400).json({ message: 'Invalid action. Must be approve or reject.' });
    }
  } catch (error) {
    console.error('Verification error:', error);
    res.status(500).json({ message: 'Failed to update verification state' });
  }
};

export const getAllUsers = async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: [
        'id', 'name', 'email', 'phone', 'role', 'status', 'isRemoved',
        'isEmailVerified',
        'address', 'lat', 'lng', 'rating', 'experience', 'skills', 'availability', 'createdAt',
      ],
      order: [['createdAt', 'DESC']],
    });
    res.json(users);
  } catch (error) {
    console.error('Get all users error:', error);
    res.status(500).json({ message: 'Failed to retrieve user accounts' });
  }
};

export const verifyUserEmail = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(userId)) {
      return res.status(400).json({ success: false, message: 'A valid user ID is required.' });
    }

    const result = await mongoDb.transaction(async (transaction) => {
      const user = await User.findByPk(userId, {
        transaction,
      });
      if (!user || user.role === 'admin') return { error: { status: 404, message: 'Customer or provider account not found.' } };
      if (user.isEmailVerified) return { error: { status: 409, message: 'This email address is already verified.' } };

      user.isEmailVerified = true;
      user.emailVerificationToken = null;
      user.emailVerificationExpires = null;
      await user.save({ transaction });
      await EmailVerification.destroy({ where: { userId: user.id }, transaction });

      return { user: { id: user.id, name: user.name, email: user.email } };
    });

    if (result.error) {
      return res.status(result.error.status).json({ success: false, message: result.error.message });
    }

    logSecurityEvent('ADMIN_VERIFIED_USER_EMAIL', {
      severity: 'WARN',
      userId: result.user.id,
      userEmail: result.user.email,
      ip: req.ip,
      meta: { verifiedBy: req.user.email },
    });
    sendAdminRealTimeUpdate('userEmailVerified', {
      userId: result.user.id,
      isEmailVerified: true,
    });
    await createAndSendNotification(
      result.user.id,
      'Email Verified by Administrator',
      'An administrator has verified your email address. You can now continue using your account.',
      'info'
    );

    return res.json({
      success: true,
      message: `Email address for ${result.user.name} (${result.user.email}) has been verified.`,
      user: { ...result.user, isEmailVerified: true },
    });
  } catch (error) {
    console.error('Admin email verification error:', error);
    return res.status(500).json({ success: false, message: 'Failed to verify user email address.' });
  }
};

export const updateUserStatus = async (req, res) => {
  try {
    const { userId, status } = req.body; // status: 'active', 'suspended', 'pending_verification'

    if (!['active', 'suspended'].includes(status)) {
      return res.status(400).json({ message: 'Status must be active or suspended' });
    }
    if (userId === req.user.id) {
      return res.status(400).json({ message: 'You cannot change your own account status' });
    }

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    if (user.role === 'admin') {
      return res.status(403).json({ message: 'Administrator accounts cannot be changed here' });
    }

    user.status = status;
    if (status === 'active') user.isRemoved = false;
    await user.save();

    await createAndSendNotification(
      userId,
      'Account Status Updated',
      `An administrator has updated your account status to: ${status}.`,
      'info'
    );

    res.json({ message: `User status changed to ${status}`, user });
  } catch (error) {
    console.error('Update user status error:', error);
    res.status(500).json({ message: 'Failed to update user status' });
  }
};

export const removeUser = async (req, res) => {
  try {
    const { userId } = req.params;
    if (userId === req.user.id) {
      return res.status(400).json({ message: 'You cannot remove your own account' });
    }

    const user = await User.findByPk(userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.role === 'admin') {
      return res.status(403).json({ message: 'Administrator accounts cannot be removed here' });
    }

    user.status = 'suspended';
    user.isRemoved = true;
    await user.save();

    await createAndSendNotification(
      userId,
      'Account Deactivated',
      'An administrator has deactivated your account. Your profile and booking history have been preserved.',
      'info'
    );

    res.json({ message: 'Account deactivated; profile and booking history preserved', user });
  } catch (error) {
    console.error('Remove user error:', error);
    res.status(500).json({ message: 'Failed to deactivate user account' });
  }
};

export const updateAdminBooking = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { providerId, status } = req.body;
    const allowedStatuses = ['pending', 'accepted', 'on_the_way', 'in_progress', 'completed', 'cancelled'];
    const hasProviderUpdate = Object.prototype.hasOwnProperty.call(req.body, 'providerId');
    const hasStatusUpdate = Object.prototype.hasOwnProperty.call(req.body, 'status');

    if (!hasProviderUpdate && !hasStatusUpdate) {
      return res.status(400).json({ message: 'Provide a providerId or status to update' });
    }
    if (hasStatusUpdate && !allowedStatuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid booking status' });
    }

    const booking = await Booking.findByPk(bookingId, {
      include: [{ model: Service, as: 'Service' }],
    });
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    let provider = null;
    const previousProviderId = booking.providerId;
    if (hasProviderUpdate && providerId !== null) {
      provider = await User.findOne({
        where: { id: providerId, role: 'provider', status: 'active' },
        attributes: ['id', 'name', 'isRemoved'],
      });
      if (!provider || provider.isRemoved) {
        return res.status(400).json({ message: 'Choose an active provider account' });
      }
    }

    if (hasProviderUpdate) {
      booking.providerId = provider?.id || null;
      if (!hasStatusUpdate && previousProviderId !== booking.providerId && !['completed', 'cancelled'].includes(booking.status)) {
        booking.status = 'pending';
      }
    }
    if (hasStatusUpdate) booking.status = status;
    await booking.save();

    if (hasProviderUpdate && previousProviderId !== booking.providerId) {
      const assignmentUpdate = { bookingId: booking.id, providerId: booking.providerId };
      if (previousProviderId) {
        sendRealTimeUpdate(previousProviderId, 'bookingAssignmentUpdate', assignmentUpdate);
      }
      if (booking.providerId) {
        sendRealTimeUpdate(booking.providerId, 'bookingAssignmentUpdate', assignmentUpdate);
      }
    }

    if (hasProviderUpdate && previousProviderId !== booking.providerId) {
      if (previousProviderId) {
        await createAndSendNotification(
          previousProviderId,
          'Job Reassigned',
          `Booking ${booking.id.slice(0, 8)} has been reassigned by an administrator.`,
          'booking',
          { bookingId: booking.id }
        );
      }
      if (provider) {
        await createAndSendNotification(
          provider.id,
          'Job Assigned by Administrator',
          `You have been assigned to ${booking.Service?.name || 'a service booking'} at ${booking.address}.`,
          'booking',
          { bookingId: booking.id }
        );
      }
      await createAndSendNotification(
        booking.customerId,
        provider ? 'Provider Assigned' : 'Provider Unassigned',
        provider
          ? `${provider.name} has been assigned to your booking.`
          : 'Your booking is now unassigned while a provider is selected.',
        'booking',
        { bookingId: booking.id }
      );
      sendRealTimeUpdate(booking.customerId, 'bookingStatusUpdate', {
        bookingId: booking.id,
        status: booking.status,
        providerId: booking.providerId,
      });
    }

    if (hasStatusUpdate) {
      await createAndSendNotification(
        booking.customerId,
        'Booking Status Updated',
        `An administrator updated your booking status to ${booking.status.replaceAll('_', ' ')}.`,
        'booking',
        { bookingId: booking.id }
      );
      if (booking.providerId) {
        await createAndSendNotification(
          booking.providerId,
          'Booking Status Updated',
          `An administrator updated booking ${booking.id.slice(0, 8)} to ${booking.status.replaceAll('_', ' ')}.`,
          'booking',
          { bookingId: booking.id }
        );
      }
      sendRealTimeUpdate(booking.customerId, 'bookingStatusUpdate', {
        bookingId: booking.id,
        status: booking.status,
        providerId: booking.providerId,
      });
    }

    res.json({ message: 'Booking updated successfully', booking });
  } catch (error) {
    console.error('Admin booking update error:', error);
    res.status(500).json({ message: 'Failed to update booking' });
  }
};

/**
 * Admin Security: Generate 2FA Secret for Administrator
 */
export const generateAdmin2FA = async (req, res) => {
  try {
    const admin = await User.findByPk(req.user.id);
    if (!admin) {
      return res.status(404).json({ success: false, message: 'Admin not found.' });
    }

    const secret = generateTotpSecret(20);
    const otpauthUri = getOtpAuthUri(secret, admin.email, 'HomeEase AI');

    res.json({
      success: true,
      secret,
      otpauthUri,
      message: 'Scan the QR code or enter the secret key in Google Authenticator or your authenticator app.',
    });
  } catch (error) {
    console.error('Generate 2FA error:', error);
    res.status(500).json({ success: false, message: 'Failed to generate 2FA secret.' });
  }
};

/**
 * Admin Security: Verify and Enable 2FA for Administrator
 */
export const enableAdmin2FA = async (req, res) => {
  try {
    const { secret, code } = req.body;
    if (!secret || !code) {
      return res.status(400).json({ success: false, message: 'Secret and verification code are required.' });
    }

    const isValid = verifyTotpCode(code, secret);
    if (!isValid) {
      return res.status(400).json({ success: false, message: 'Invalid 6-digit verification code.' });
    }

    const admin = await User.scope('withSecrets').findByPk(req.user.id);
    const backupCodes = generateBackupCodes(8);

    await admin.update({
      twoFactorEnabled: true,
      twoFactorSecret: secret,
      twoFactorBackupCodes: JSON.stringify(backupCodes),
    });

    logSecurityEvent('ADMIN_2FA_ENABLED', {
      severity: 'INFO',
      userId: admin.id,
      userEmail: admin.email,
      ip: req.ip,
    });

    res.json({
      success: true,
      message: 'Two-factor authentication has been enabled successfully.',
      backupCodes,
    });
  } catch (error) {
    console.error('Enable 2FA error:', error);
    res.status(500).json({ success: false, message: 'Failed to enable 2FA.' });
  }
};

/**
 * Admin Security: Disable 2FA for Administrator
 */
export const disableAdmin2FA = async (req, res) => {
  try {
    const { code } = req.body;
    const admin = await User.scope('withSecrets').findByPk(req.user.id);

    if (!admin.twoFactorEnabled) {
      return res.status(400).json({ success: false, message: '2FA is not currently enabled.' });
    }

    const isValid = verifyTotpCode(code, admin.twoFactorSecret);
    if (!isValid) {
      return res.status(400).json({ success: false, message: 'Invalid verification code.' });
    }

    await admin.update({
      twoFactorEnabled: false,
      twoFactorSecret: null,
      twoFactorBackupCodes: null,
    });

    logSecurityEvent('ADMIN_2FA_DISABLED', {
      severity: 'WARN',
      userId: admin.id,
      userEmail: admin.email,
      ip: req.ip,
    });

    res.json({
      success: true,
      message: 'Two-factor authentication has been disabled.',
    });
  } catch (error) {
    console.error('Disable 2FA error:', error);
    res.status(500).json({ success: false, message: 'Failed to disable 2FA.' });
  }
};

/**
 * Admin Security: Unlock user account locked by brute-force detector
 */
export const unlockUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    await user.update({
      failedLoginAttempts: 0,
      lockUntil: null,
    });

    logSecurityEvent('ADMIN_UNLOCKED_USER', {
      severity: 'INFO',
      userId: user.id,
      userEmail: user.email,
      ip: req.ip,
      meta: { unlockedBy: req.user.email },
    });

    res.json({
      success: true,
      message: `Account for ${user.name} (${user.email}) has been unlocked.`,
    });
  } catch (error) {
    console.error('Unlock user error:', error);
    res.status(500).json({ success: false, message: 'Failed to unlock user.' });
  }
};

/**
 * Admin Security: Trigger Database Backup
 */
export const triggerDatabaseBackup = async (req, res) => {
  try {
    const result = await createDatabaseBackup(req.user.email);
    res.json({
      success: true,
      message: 'Database backup completed successfully.',
      backup: result,
    });
  } catch (error) {
    console.error('Database backup error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Admin Security: List Database Backups
 */
export const getDatabaseBackups = async (req, res) => {
  try {
    const backups = await listDatabaseBackups();
    res.json({ success: true, backups });
  } catch (error) {
    console.error('List backups error:', error);
    res.status(500).json({ success: false, message: 'Failed to list backups.' });
  }
};

export const restoreDatabaseBackupEndpoint = async (req, res) => {
  try {
    const { fileName } = req.body;
    const result = await restoreDatabaseBackup(fileName, req.user.email);
    res.json({
      success: true,
      message: `Database restored successfully from ${result.fileName}.`,
      restore: result,
    });
  } catch (error) {
    console.error('Database restore error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Admin Security: View Security Audit Logs
 */
export const getSecurityAuditLogs = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 100;
    const logs = await getRecentSecurityLogs(Math.min(limit, 500));
    res.json({ success: true, logs });
  } catch (error) {
    console.error('Get security logs error:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve security logs.' });
  }
};
