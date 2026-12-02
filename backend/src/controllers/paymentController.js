import crypto from 'crypto';
import { Payment, Booking, User, Service } from '../models/index.js';
import mongoDb from '../config/db.js';
import env from '../config/env.js';
import { createAndSendNotification } from '../services/notificationService.js';
import { sendRealTimeUpdate } from '../config/socket.js';
import {
  createJazzCashPaymentPayload,
  verifyJazzCashCallback,
} from '../services/jazzCashService.js';
import { logSecurityEvent } from '../utils/securityLogger.js';

export const processPayment = async (req, res) => {
  try {
    const { bookingId, paymentMethod } = req.body;
    const checkout = await mongoDb.transaction(async (transaction) => {
      const booking = await Booking.findByPk(bookingId, {
        include: [{ model: Service, as: 'Service' }],
        transaction,
      });

      if (!booking) {
        return { error: { status: 404, message: 'Booking not found.' } };
      }
      if (booking.customerId !== req.user.id && req.user.role !== 'admin') {
        logSecurityEvent('PAYMENT_UNAUTHORIZED_ATTEMPT', {
          severity: 'WARN',
          userId: req.user.id,
          ip: req.ip,
          meta: { bookingId },
        });
        return { error: { status: 403, message: 'You can only pay for your own bookings.' } };
      }
      if (booking.paymentStatus === 'paid') {
        return { error: { status: 409, message: 'This booking has already been paid.' } };
      }
      if (booking.status === 'cancelled') {
        return { error: { status: 409, message: 'A cancelled booking cannot be paid.' } };
      }
      if (booking.quoteRequired && booking.quoteStatus !== 'approved') {
        return { error: { status: 409, message: 'Wait for the provider quote and approve it before paying.' } };
      }

      await Booking.updateOne(
        { _id: booking.id },
        { $inc: { paymentVersion: 1 } },
        { session: transaction },
      );

      const service = booking.Service;
      const amount = Number(booking.quotedAmount ?? booking.estimatedAmount ?? service?.basePrice);
      if (!service || !Number.isFinite(amount) || amount <= 0) {
        return { error: { status: 400, message: 'The booking has no valid service amount.' } };
      }
      const description = `Payment for ${service.name} (${service.category}) - booking ${booking.id.slice(0, 8)}`;

      if (paymentMethod === 'jazzcash') {
        const existingPending = await Payment.findOne({
          where: { bookingId: booking.id, paymentMethod: 'jazzcash', status: 'pending' },
          transaction,
        });
        if (existingPending) {
          return {
            error: {
              status: 409,
              message: 'A JazzCash payment is already pending for this booking. Check its status before trying again.',
              txnRefNo: existingPending.pp_TxnRefNo,
            },
          };
        }

        const existingCodPayment = await Payment.findOne({
          where: { bookingId: booking.id, paymentMethod: 'cod', status: 'pending' },
          transaction,
        });
        if (existingCodPayment) {
          existingCodPayment.status = 'failed';
          existingCodPayment.pp_ResponseMessage = 'Cash on delivery selection was replaced by JazzCash checkout.';
          await existingCodPayment.save({ transaction });
        }

        const user = await User.findByPk(booking.customerId, { attributes: ['phone'], transaction });
        const gatewayCheckout = createJazzCashPaymentPayload({
          bookingId: booking.id,
          amount,
          customerPhone: user?.phone,
          description,
        });

        const payment = await Payment.create({
          bookingId: booking.id,
          amount,
          serviceName: service.name,
          serviceCategory: service.category,
          description,
          paymentMethod: 'jazzcash',
          status: 'pending',
          transactionId: gatewayCheckout.params.pp_TxnRefNo,
          pp_TxnRefNo: gatewayCheckout.params.pp_TxnRefNo,
          invoiceNumber: `INV-${crypto.randomUUID()}`,
        }, { transaction });

        return { payment, gatewayCheckout };
      }

      const existingJazzCashPayment = await Payment.findOne({
        where: { bookingId: booking.id, paymentMethod: 'jazzcash', status: 'pending' },
        transaction,
      });
      if (existingJazzCashPayment) {
        return {
          error: {
            status: 409,
            message: 'A JazzCash payment is already pending for this booking. Check its status before selecting another method.',
            txnRefNo: existingJazzCashPayment.pp_TxnRefNo,
          },
        };
      }

      const existingCodPayment = await Payment.findOne({
        where: { bookingId: booking.id, paymentMethod: 'cod', status: 'pending' },
        transaction,
      });
      if (existingCodPayment) {
        return { payment: existingCodPayment, booking, reused: true };
      }

      const payment = await Payment.create({
        bookingId: booking.id,
        amount,
        serviceName: service.name,
        serviceCategory: service.category,
        description,
        paymentMethod: 'cod',
        status: 'pending',
        invoiceNumber: `INV-${crypto.randomUUID()}`,
      }, { transaction });
      return { payment, booking };
    });

    if (checkout.error) {
      return res.status(checkout.error.status).json({
        success: false,
        message: checkout.error.message,
        ...(checkout.error.txnRefNo ? { txnRefNo: checkout.error.txnRefNo } : {}),
      });
    }

    if (paymentMethod === 'jazzcash') {
      return res.status(201).json({
        success: true,
        message: 'JazzCash checkout is ready. Payment remains pending until verified by the gateway.',
        payment: checkout.payment,
        checkout: checkout.gatewayCheckout,
      });
    }

    if (!checkout.reused) {
      await createAndSendNotification(
        req.user.id,
        'Cash on Delivery Selected',
        `Cash on delivery is selected for your service booking. Please pay Rs. ${checkout.payment.amount} after service completion.`,
        'payment',
        { bookingId: checkout.booking.id }
      );
      if (checkout.booking.providerId) {
        await createAndSendNotification(
          checkout.booking.providerId,
          'Cash on Delivery Selected',
          `The customer selected cash on delivery for booking ${checkout.booking.id.slice(0, 8)}. Collect Rs. ${checkout.payment.amount} after service completion.`,
          'payment',
          { bookingId: checkout.booking.id }
        );
      }
    }
    return res.status(201).json({
      success: true,
      message: 'Cash on delivery selected. This booking remains unpaid until payment is collected.',
      payment: checkout.payment,
      booking: checkout.booking,
    });
  } catch (error) {
    console.error('Process payment error:', error);
    res.status(500).json({ success: false, message: 'Failed to initiate payment.' });
  }
};

export const cancelPendingJazzCashAndSelectCod = async (req, res) => {
  try {
    const txnRefNo = String(req.params.txnRefNo || '').trim();
    const result = await mongoDb.transaction(async (transaction) => {
      const jazzCashPayment = await Payment.findOne({
        where: { pp_TxnRefNo: txnRefNo, paymentMethod: 'jazzcash' },
        transaction,
      });
      if (!jazzCashPayment) return { error: { status: 404, message: 'JazzCash payment was not found.' } };

      const booking = await Booking.findByPk(jazzCashPayment.bookingId, {
        include: [
          { model: Service, as: 'Service' },
          { model: User, as: 'Provider', attributes: ['id', 'name'] },
        ],
        transaction,
      });
      if (!booking || booking.customerId !== req.user.id) {
        return { error: { status: 404, message: 'Booking not found.' } };
      }
      if (booking.status === 'cancelled' || booking.paymentStatus === 'paid') {
        return { error: { status: 409, message: 'This booking can no longer be switched to cash on delivery.' } };
      }
      if (booking.quoteRequired && booking.quoteStatus !== 'approved') {
        return { error: { status: 409, message: 'Approve the provider quote before selecting a payment method.' } };
      }
      if (jazzCashPayment.status === 'completed') {
        return { error: { status: 409, message: 'This JazzCash payment is already complete.' } };
      }
      if (!['pending', 'cancelled'].includes(jazzCashPayment.status)) {
        return { error: { status: 409, message: 'Only a pending JazzCash payment can be switched to cash on delivery.' } };
      }

      if (jazzCashPayment.status === 'pending') {
        jazzCashPayment.status = 'cancelled';
        jazzCashPayment.pp_ResponseMessage = 'Cancelled by customer when switching to cash on delivery.';
        await jazzCashPayment.save({ transaction });
      }

      let codPayment = await Payment.findOne({
        where: { bookingId: booking.id, paymentMethod: 'cod', status: 'pending' },
        transaction,
      });
      if (!codPayment) {
        codPayment = await Payment.create({
          bookingId: booking.id,
          amount: jazzCashPayment.amount,
          serviceName: jazzCashPayment.serviceName,
          serviceCategory: jazzCashPayment.serviceCategory,
          description: jazzCashPayment.description,
          paymentMethod: 'cod',
          status: 'pending',
          invoiceNumber: `INV-${crypto.randomUUID()}`,
        }, { transaction });
      }

      return {
        booking,
        jazzCashPayment,
        codPayment,
      };
    });

    if (result.error) {
      return res.status(result.error.status).json({ success: false, message: result.error.message });
    }

    await createAndSendNotification(
      result.booking.customerId,
      'Cash on Delivery Selected',
      `The pending JazzCash attempt for booking ${result.booking.id.slice(0, 8)} was cancelled. Pay Rs. ${result.codPayment.amount} after service completion.`,
      'payment',
      { bookingId: result.booking.id }
    );
    if (result.booking.providerId) {
      await createAndSendNotification(
        result.booking.providerId,
        'Cash on Delivery Selected',
        `The customer switched booking ${result.booking.id.slice(0, 8)} from JazzCash to cash on delivery. Collect Rs. ${result.codPayment.amount} after service completion.`,
        'payment',
        { bookingId: result.booking.id }
      );
    }

    return res.json({
      success: true,
      message: 'The JazzCash attempt was cancelled and cash on delivery is selected.',
      payment: result.codPayment,
      cancelledPayment: result.jazzCashPayment,
      booking: result.booking,
    });
  } catch (error) {
    console.error('Cancel JazzCash payment error:', error);
    return res.status(500).json({ success: false, message: 'Could not switch this booking to cash on delivery.' });
  }
};

export const handleJazzCashCallback = async (req, res) => {
  try {
    const callbackData = { ...req.query, ...req.body };
    const verification = verifyJazzCashCallback(callbackData);

    if (!verification.isValid) {
      logSecurityEvent('JAZZCASH_TAMPER_ATTEMPT', {
        severity: 'CRITICAL',
        ip: req.ip,
        action: 'JAZZCASH_IPN',
        meta: { reason: verification.message },
      });
      return res.status(400).send(verification.message);
    }

    const {
      txnRefNo, bookingId, merchantId, currency, amountInPaisas,
      responseCode, responseMessage, isSuccess,
    } = verification;
    if (!txnRefNo || !merchantId || currency !== 'PKR' || amountInPaisas === null) {
      return res.status(400).send('Payment response is missing required transaction details.');
    }

    const result = await mongoDb.transaction(async (transaction) => {
      const payment = await Payment.findOne({
        where: { pp_TxnRefNo: txnRefNo, paymentMethod: 'jazzcash' },
        transaction,
      });
      if (!payment) return { error: { status: 404, message: 'Payment transaction not found.' } };
      if ((bookingId && payment.bookingId !== bookingId)
        || merchantId !== env.JAZZCASH_MERCHANT_ID
        || amountInPaisas !== Math.round(Number(payment.amount) * 100)) {
        logSecurityEvent('PAYMENT_DETAILS_MISMATCH', {
          severity: 'CRITICAL',
          ip: req.ip,
          meta: { txnRefNo, bookingId: payment.bookingId },
        });
        return { error: { status: 400, message: 'Payment response does not match the initiated transaction.' } };
      }

      const cancelledAttemptSucceeded = payment.status === 'cancelled' && isSuccess;
      if (payment.status !== 'pending' && !cancelledAttemptSucceeded) {
        return { payment, bookingId: payment.bookingId, alreadyProcessed: true };
      }

      const booking = await Booking.findByPk(payment.bookingId, {
        transaction,
      });
      if (!booking) return { error: { status: 404, message: 'Associated booking not found.' } };

      const pendingCodPayments = isSuccess
        ? await Payment.findAll({
          where: { bookingId: booking.id, paymentMethod: 'cod', status: 'pending' },
          transaction,
        })
        : [];
      pendingCodPayments.forEach((codPayment) => {
        codPayment.status = 'cancelled';
        codPayment.pp_ResponseMessage = 'JazzCash payment completed before cash collection.';
      });
      await Promise.all(pendingCodPayments.map((codPayment) => codPayment.save({ transaction })));
      const completedCodPayment = cancelledAttemptSucceeded
        ? await Payment.findOne({
          where: { bookingId: booking.id, paymentMethod: 'cod', status: 'completed' },
          transaction,
        })
        : null;

      payment.status = isSuccess ? 'completed' : 'failed';
      payment.pp_ResponseCode = responseCode;
      payment.pp_ResponseMessage = responseMessage.slice(0, 255);
      payment.secureHash = callbackData.pp_SecureHash;
      payment.verifiedAt = isSuccess ? new Date() : null;
      await payment.save({ transaction });

      if (isSuccess) {
        booking.paymentStatus = 'paid';
        await booking.save({ transaction });
      }
      return {
        payment,
        bookingId: booking.id,
        customerId: booking.customerId,
        providerId: booking.providerId,
        lateSuccessAfterCancellation: cancelledAttemptSucceeded,
        duplicateCashPayment: Boolean(completedCodPayment),
      };
    });

    if (result.error) {
      return res.status(result.error.status).send(result.error.message);
    }

    if (isSuccess && !result.alreadyProcessed) {
      await createAndSendNotification(
        result.customerId,
        result.duplicateCashPayment ? 'Possible Duplicate Payment' : 'JazzCash Payment Confirmed',
        result.duplicateCashPayment
          ? `JazzCash payment for booking ${result.bookingId.slice(0, 8)} completed after cash had already been recorded. Contact support to arrange a refund.`
          : result.lateSuccessAfterCancellation
            ? `JazzCash completed after you switched to cash on delivery. The booking is now paid; do not pay cash to your provider.`
            : `Your JazzCash payment of Rs. ${result.payment.amount} for booking ${result.bookingId.slice(0, 8)} was verified successfully.`,
        'payment',
        { bookingId: result.bookingId }
      );

      if (result.providerId) {
        await createAndSendNotification(
          result.providerId,
          result.duplicateCashPayment ? 'Possible Duplicate Payment' : 'Payment Received',
          result.duplicateCashPayment
            ? `Cash and JazzCash were both recorded for booking ${result.bookingId.slice(0, 8)}. Please contact support before further collection.`
            : `Customer completed JazzCash payment for booking ${result.bookingId.slice(0, 8)}. Do not collect cash for this booking.`,
          'payment',
          { bookingId: result.bookingId }
        );
        sendRealTimeUpdate(result.providerId, 'paymentStatusUpdate', { bookingId: result.bookingId, paymentStatus: 'paid' });
      }

      sendRealTimeUpdate(result.customerId, 'paymentStatusUpdate', { bookingId: result.bookingId, paymentStatus: 'paid' });

      if (result.duplicateCashPayment) {
        const admins = await User.findAll({ where: { role: 'admin', status: 'active' }, attributes: ['id'] });
        await Promise.all(admins.map((admin) => createAndSendNotification(
          admin.id,
          'Duplicate Booking Payment Needs Review',
          `Booking ${result.bookingId.slice(0, 8)} has both a completed cash payment and a late JazzCash payment. Review the payment records.`,
          'warning',
          { bookingId: result.bookingId }
        )));
      }
    }

    const resultUrl = new URL('/payment/result', process.env.CLIENT_URL || 'http://localhost:5173');
    resultUrl.searchParams.set('txnRefNo', txnRefNo);
    return res.redirect(303, resultUrl.toString());
  } catch (error) {
    console.error('JazzCash callback error:', error);
    res.status(500).send('Failed to verify JazzCash payment response.');
  }
};

export const getPaymentStatus = async (req, res) => {
  try {
    const payment = await Payment.findOne({
      where: { pp_TxnRefNo: req.params.txnRefNo, paymentMethod: 'jazzcash' },
      attributes: ['bookingId', 'amount', 'status', 'pp_TxnRefNo', 'pp_ResponseCode', 'pp_ResponseMessage', 'verifiedAt', 'createdAt'],
      include: [{ model: Booking, as: 'Booking', attributes: ['customerId', 'paymentStatus'] }],
    });
    if (!payment || !payment.Booking
      || (payment.Booking.customerId !== req.user.id && req.user.role !== 'admin')) {
      return res.status(404).json({ success: false, message: 'Payment transaction not found.' });
    }

    return res.json({
      success: true,
      payment: {
        bookingId: payment.bookingId,
        amount: payment.amount,
        status: payment.status,
        txnRefNo: payment.pp_TxnRefNo,
        responseCode: payment.pp_ResponseCode,
        responseMessage: payment.pp_ResponseMessage,
        verifiedAt: payment.verifiedAt,
        createdAt: payment.createdAt,
      },
      bookingPaymentStatus: payment.Booking.paymentStatus,
    });
  } catch (error) {
    console.error('Fetch payment status error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve payment status.' });
  }
};

export const getPaymentHistory = async (req, res) => {
  try {
    const { role, id } = req.user;
    let payments;

    if (role === 'admin') {
      payments = await Payment.findAll({
        include: [{
          model: Booking,
          as: 'Booking',
          include: [
            { model: User, as: 'Customer', attributes: ['name', 'email'] },
            { model: User, as: 'Provider', attributes: ['name'] },
            { model: Service, as: 'Service', attributes: ['name', 'category'] },
          ],
        }],
        order: [['createdAt', 'DESC']],
      });
    } else {
      const whereClause = role === 'customer' ? { customerId: id } : { providerId: id };
      const userBookings = await Booking.findAll({ where: whereClause, attributes: ['id'] });
      const bookingIds = userBookings.map((b) => b.id);

      payments = await Payment.findAll({
        where: { bookingId: bookingIds },
        include: [{
          model: Booking,
          as: 'Booking',
          include: [
            { model: User, as: 'Customer', attributes: ['name'] },
            { model: User, as: 'Provider', attributes: ['name'] },
            { model: Service, as: 'Service', attributes: ['name', 'category'] },
          ],
        }],
        order: [['createdAt', 'DESC']],
      });
    }

    res.json(payments);
  } catch (error) {
    console.error('Fetch payments error:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve payment records' });
  }
};

export const refundPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : 'Admin refund';
    const requestedAmount = req.body?.amount !== undefined ? Number(req.body.amount) : null;

    const result = await mongoDb.transaction(async (transaction) => {
      const payment = await Payment.findByPk(id, { transaction });
      if (!payment) return { error: { status: 404, message: 'Payment record not found.' } };
      if (payment.status !== 'completed') {
        return { error: { status: 409, message: `Only completed payments can be refunded (current status: ${payment.status}).` } };
      }

      const refundAmount = requestedAmount !== null ? requestedAmount : Number(payment.amount);
      if (!Number.isFinite(refundAmount) || refundAmount <= 0 || refundAmount > Number(payment.amount)) {
        return { error: { status: 400, message: 'Refund amount must be greater than zero and cannot exceed the payment amount.' } };
      }

      payment.status = 'refunded';
      payment.refundAmount = Number(refundAmount.toFixed(2));
      payment.refundReason = reason;
      payment.refundedAt = new Date();
      payment.refundedBy = req.user.id;
      await payment.save({ transaction });

      const booking = await Booking.findByPk(payment.bookingId, { transaction });
      if (booking) {
        booking.paymentStatus = refundAmount < Number(payment.amount) ? 'partially_refunded' : 'refunded';
        await booking.save({ transaction });
      }

      return { payment, booking };
    });

    if (result.error) {
      return res.status(result.error.status).json({ success: false, message: result.error.message });
    }

    if (result.booking) {
      await createAndSendNotification(
        result.booking.customerId,
        'Payment Refunded',
        `A refund of Rs. ${result.payment.refundAmount} has been issued for booking ${result.booking.id.slice(0, 8)}. Reason: ${reason}`,
        'payment',
        { bookingId: result.booking.id }
      );
      sendRealTimeUpdate(result.booking.customerId, 'paymentStatusUpdate', {
        bookingId: result.booking.id,
        paymentStatus: result.booking.paymentStatus,
      });
    }

    logSecurityEvent('ADMIN_PAYMENT_REFUNDED', {
      severity: 'WARN',
      userId: req.user.id,
      ip: req.ip,
      meta: { paymentId: result.payment.id, refundAmount: result.payment.refundAmount, reason },
    });

    return res.json({
      success: true,
      message: `Refund of Rs. ${result.payment.refundAmount} processed successfully.`,
      payment: result.payment,
    });
  } catch (error) {
    console.error('Refund payment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to process refund.' });
  }
};

export default {
  processPayment,
  handleJazzCashCallback,
  getPaymentStatus,
  getPaymentHistory,
  refundPayment,
};
