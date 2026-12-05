import crypto from 'crypto';
import { Booking, User, Service, Payment } from '../models/index.js';
import mongoDb from '../config/db.js';
import { getNearbyProvidersForService, matchProviderForBooking } from '../services/matchingEngine.js';
import { createAndSendNotification } from '../services/notificationService.js';
import { sendRealTimeUpdate } from '../config/socket.js';
import { calculateServicePrice } from '../utils/serviceConfiguration.js';
import { validateBase64Image } from '../middleware/fileUpload.js';

export const createBooking = async (req, res) => {
  try {
    const {
      serviceId, scheduledDate, scheduledTime, problemDescription, address, lat, lng, providerId,
      options = {}, addOns = [], problemImages = [], maxDistanceKm, batchOrderId = null,
    } = req.body;
    const customerId = req.user.id;

    if (problemImages !== undefined) {
      if (!Array.isArray(problemImages) || problemImages.length > 3) {
        return res.status(400).json({ message: 'You can attach up to 3 problem images.' });
      }
      for (const img of problemImages) {
        const validation = validateBase64Image(img);
        if (!validation.valid) {
          return res.status(400).json({ message: `Problem image invalid: ${validation.error}` });
        }
      }
    }

    // 1. Fetch the requested service to know the category
    const service = await Service.findByPk(serviceId);
    if (!service) {
      return res.status(404).json({ message: 'Requested service not found' });
    }

    let pricing;
    try {
      pricing = calculateServicePrice(service, options, addOns);
    } catch (error) {
      if (error.status === 400) return res.status(400).json({ message: error.message });
      throw error;
    }

    const effectiveMaxDistance = Number(maxDistanceKm || service.maxDistanceKm || 20);

    // 2. Create the booking entry in 'pending' status
    const booking = await Booking.create({
      customerId,
      serviceId,
      batchOrderId,
      maxDistanceKm: Number.isFinite(effectiveMaxDistance) ? Math.max(1, Math.min(100, effectiveMaxDistance)) : 20,
      serviceSnapshot: {
        name: service.name,
        category: service.category,
        basePrice: service.basePrice,
      },
      selectedOptions: pricing.selectedOptions,
      optionSnapshot: pricing.optionSnapshot,
      selectedAddOns: pricing.selectedAddOns,
      priceBreakdown: pricing.priceBreakdown,
      estimatedAmount: pricing.estimatedAmount,
      quoteRequired: pricing.quoteRequired,
      quoteStatus: pricing.quoteRequired ? 'requested' : 'not_required',
      jobComplexity: pricing.jobComplexity,
      jobSize: pricing.jobSize,
      requiredSkills: pricing.requiredSkills,
      requiredEquipment: pricing.requiredEquipment,
      manpowerRequired: pricing.manpowerRequired,
      workScope: pricing.selectedOptions.work_scope || null,
      roomCount: pricing.selectedOptions.added_rooms ?? pricing.selectedOptions.individual_rooms ?? null,
      scheduledDate,
      scheduledTime,
      problemDescription,
      problemImages: Array.isArray(problemImages) ? problemImages : [],
      address,
      lat: parseFloat(lat),
      lng: parseFloat(lng),
      status: 'pending',
      paymentStatus: 'pending',
    });

    // 3. Invoke AI Matching Engine
    const matches = await matchProviderForBooking(booking, service.category);

    let assignedProvider = null;
    let matchReport = [];
    let reassignedFromSelection = false;

    if (providerId || (matches && matches.length > 0)) {
      let bestMatch = providerId
        ? matches.find((match) => match.provider.id === providerId)
        : matches[0];

      if (providerId && !bestMatch) {
        if (matches.length > 0) {
          bestMatch = matches[0];
          reassignedFromSelection = true;
        }
      }

      if (bestMatch) {
        assignedProvider = bestMatch.provider;

        // Assign the provider to the booking
        booking.providerId = assignedProvider.id;
        await booking.save();

        matchReport = matches.map(m => ({
          providerId: m.provider.id,
          name: m.provider.name,
          distance: m.distance,
          rating: m.provider.rating,
          experience: m.provider.experience,
          score: m.scores.totalScore,
        }));

        // Notify the provider
        await createAndSendNotification(
          assignedProvider.id,
          'New Job Request Assigned',
          `You have a new request for ${service.name} from ${req.user.name || 'a customer'} at ${address}.`,
          'booking',
          { bookingId: booking.id }
        );

        // Notify the customer
        await createAndSendNotification(
          customerId,
          reassignedFromSelection ? 'Provider Re-matched' : (providerId ? 'Provider Selected' : 'Provider Matched'),
          reassignedFromSelection
            ? `Your selected provider became unavailable, so we matched you with ${assignedProvider.name}.`
            : providerId
              ? `Your selected provider ${assignedProvider.name} has been assigned to your booking. Awaiting confirmation.`
              : `AI matched provider ${assignedProvider.name} for your booking. Awaiting confirmation.`,
          'booking',
          { bookingId: booking.id }
        );
      } else {
        await createAndSendNotification(
          customerId,
          'Booking Received',
          `Your selected provider is unavailable right now. Your booking is in our priority queue and we will assign the next available provider.`,
          'booking',
          { bookingId: booking.id }
        );
      }
    } else {
      // No available providers found
      await createAndSendNotification(
        customerId,
        'Booking Received',
        `We have received your booking. We are looking for available providers in your area.`,
        'booking',
        { bookingId: booking.id }
      );
    }

    // Return booking with service details and matching details
    const bookingDetails = await Booking.findByPk(booking.id, {
      include: [
        { model: Service, as: 'Service' },
        { model: User, as: 'Provider', attributes: ['id', 'name', 'phone', 'rating', 'experience'] }
      ]
    });

    res.status(201).json({
      message: assignedProvider
        ? providerId
          ? `Booking created. Assigned to your selected provider ${assignedProvider.name}.`
          : `Booking created. Assigned to provider ${assignedProvider.name} (AI Score: ${matchReport[0].score})`
        : 'Booking created. No online providers matching the category are currently nearby.',
      booking: bookingDetails,
      matches: matchReport,
    });
  } catch (error) {
    console.error('Create booking error:', error);
    res.status(500).json({ message: 'Failed to create booking', error: error.message });
  }
};

export const getNearbyProviders = async (req, res) => {
  try {
    const { serviceId } = req.params;
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ message: 'A valid service location is required to find nearby providers' });
    }

    const service = await Service.findByPk(serviceId);
    if (!service) {
      return res.status(404).json({ message: 'Requested service not found' });
    }

    const maxDistanceKm = Number(req.query.maxDistanceKm || service.maxDistanceKm || 20);
    const providers = await getNearbyProvidersForService(
      service.category,
      lat,
      lng,
      Number.isFinite(maxDistanceKm) ? Math.max(1, Math.min(100, maxDistanceKm)) : 20,
    );
    res.json(providers.map(({ provider, distance, scores }) => ({
      id: provider.id,
      name: provider.name,
      rating: provider.rating,
      experience: provider.experience,
      distance,
      score: scores.totalScore,
    })));
  } catch (error) {
    console.error('Find nearby providers error:', error);
    res.status(500).json({ message: 'Failed to find nearby providers' });
  }
};

export const getBookings = async (req, res) => {
  try {
    const { role, id } = req.user;
    let bookings;

    const includeOptions = [
      { model: Service, as: 'Service' },
      { model: User, as: 'Customer', attributes: ['id', 'name', 'phone', 'address', 'lat', 'lng'] },
      { model: User, as: 'Provider', attributes: ['id', 'name', 'phone', 'rating', 'experience', 'lat', 'lng'] },
      { model: Payment, as: 'Payment' }
    ];

    if (role === 'customer') {
      bookings = await Booking.findAll({
        where: { customerId: id },
        include: includeOptions,
        order: [['createdAt', 'DESC']],
      });
    } else if (role === 'provider') {
      bookings = await Booking.findAll({
        where: { providerId: id },
        include: includeOptions,
        order: [['createdAt', 'DESC']],
      });
    } else if (role === 'admin') {
      bookings = await Booking.findAll({
        include: includeOptions,
        order: [['createdAt', 'DESC']],
      });
    }

    res.json(bookings);
  } catch (error) {
    console.error('Get bookings error:', error);
    res.status(500).json({ message: 'Failed to fetch bookings' });
  }
};

export const getBookingById = async (req, res) => {
  try {
    const booking = await Booking.findByPk(req.params.id, {
      include: [
        { model: Service, as: 'Service' },
        { model: User, as: 'Customer', attributes: ['id', 'name', 'phone', 'address', 'lat', 'lng'] },
        { model: User, as: 'Provider', attributes: ['id', 'name', 'phone', 'rating', 'experience', 'lat', 'lng'] },
        { model: Payment, as: 'Payment' }
      ],
    });

    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    // Auth validation
    if (req.user.role === 'customer' && booking.customerId !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized access to booking' });
    }
    if (req.user.role === 'provider' && booking.providerId !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized access to booking' });
    }

    res.json(booking);
  } catch (error) {
    console.error('Get booking error:', error);
    res.status(500).json({ message: 'Failed to fetch booking details' });
  }
};

export const submitProviderQuote = async (req, res) => {
  try {
    const booking = await Booking.findByPk(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (booking.providerId !== req.user.id) {
      return res.status(403).json({ message: 'Only the assigned provider can submit a quote.' });
    }
    if (!booking.quoteRequired || booking.quoteStatus !== 'requested' || booking.status === 'cancelled') {
      return res.status(409).json({ message: 'This booking is not waiting for a provider quote.' });
    }

    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(Math.round(amount * 100))) {
      return res.status(400).json({ message: 'Enter a valid quote amount greater than zero.' });
    }

    booking.quotedAmount = Number(amount.toFixed(2));
    booking.quoteStatus = 'awaiting_customer';
    await booking.save();
    await createAndSendNotification(
      booking.customerId,
      'Service quote ready',
      `Your provider submitted a quote of Rs. ${booking.quotedAmount}. Review and approve it to continue.`,
      'booking',
      { bookingId: booking.id },
    );
    sendRealTimeUpdate(booking.customerId, 'bookingQuoteUpdate', {
      bookingId: booking.id,
      quoteStatus: booking.quoteStatus,
      quotedAmount: booking.quotedAmount,
    });

    res.json({ message: 'Quote sent to the customer for approval.', booking });
  } catch (error) {
    console.error('Submit provider quote error:', error);
    res.status(500).json({ message: 'Failed to submit provider quote.' });
  }
};

export const approveProviderQuote = async (req, res) => {
  try {
    const booking = await Booking.findByPk(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (booking.customerId !== req.user.id) {
      return res.status(403).json({ message: 'Only the customer can approve this quote.' });
    }
    if (booking.quoteStatus !== 'awaiting_customer' || !Number.isFinite(booking.quotedAmount)) {
      return res.status(409).json({ message: 'There is no provider quote waiting for approval.' });
    }

    booking.estimatedAmount = booking.quotedAmount;
    booking.quoteStatus = 'approved';
    booking.priceBreakdown = {
      ...(booking.priceBreakdown || {}),
      quoteAmount: booking.quotedAmount,
      total: booking.quotedAmount,
      estimated: false,
    };
    await booking.save();
    if (booking.providerId) {
      await createAndSendNotification(
        booking.providerId,
        'Service quote approved',
        `The customer approved the quote of Rs. ${booking.quotedAmount}.`,
        'booking',
        { bookingId: booking.id },
      );
      sendRealTimeUpdate(booking.providerId, 'bookingQuoteUpdate', {
        bookingId: booking.id,
        quoteStatus: booking.quoteStatus,
        quotedAmount: booking.quotedAmount,
      });
    }

    res.json({ message: 'Quote approved. You can now pay for the service.', booking });
  } catch (error) {
    console.error('Approve provider quote error:', error);
    res.status(500).json({ message: 'Failed to approve provider quote.' });
  }
};

export const acceptBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await Booking.findByPk(id);

    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (booking.providerId !== req.user.id) {
      return res.status(403).json({ message: 'You are not assigned to this booking' });
    }

    if (booking.status !== 'pending') {
      return res.status(400).json({ message: `Cannot accept booking in current status: ${booking.status}` });
    }

    booking.status = 'accepted';
    await booking.save();

    // Notify customer
    await createAndSendNotification(
      booking.customerId,
      'Booking Accepted',
      `Your booking has been accepted. The provider will schedule their departure shortly.`,
      'booking',
      { bookingId: booking.id }
    );

    // Socket updates
    sendRealTimeUpdate(booking.customerId, 'bookingStatusUpdate', { bookingId: booking.id, status: 'accepted' });

    res.json({ message: 'Booking accepted successfully', booking });
  } catch (error) {
    console.error('Accept booking error:', error);
    res.status(500).json({ message: 'Failed to accept booking' });
  }
};

export const rejectBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await Booking.findByPk(id, {
      include: [{ model: Service, as: 'Service' }]
    });

    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (booking.providerId !== req.user.id) {
      return res.status(403).json({ message: 'You are not assigned to this booking' });
    }

    if (booking.status !== 'pending') {
      return res.status(400).json({ message: 'Can only reject pending bookings' });
    }

    const previousProviderId = booking.providerId;
    const rejectedList = Array.isArray(booking.rejectedProviderIds) ? [...booking.rejectedProviderIds] : [];
    if (previousProviderId && !rejectedList.includes(previousProviderId)) {
      rejectedList.push(previousProviderId);
    }
    booking.rejectedProviderIds = rejectedList;

    // AI Re-matching: run algorithm (matchingEngine automatically excludes booking.rejectedProviderIds)
    const matches = await matchProviderForBooking(booking, booking.Service.category);
    
    // Filter out all providers who previously rejected
    const nextMatches = matches.filter(m => !rejectedList.includes(m.provider.id));

    let nextProvider = null;
    if (nextMatches && nextMatches.length > 0) {
      nextProvider = nextMatches[0].provider;
      booking.providerId = nextProvider.id;
      booking.status = 'pending'; // Stays pending for the next provider
      await booking.save();

      // Notify new provider
      await createAndSendNotification(
        nextProvider.id,
        'New Job Request Assigned (Backup)',
        `You have been assigned to service ${booking.Service.name} at ${booking.address}.`,
        'booking',
        { bookingId: booking.id }
      );

      // Notify customer
      await createAndSendNotification(
        booking.customerId,
        'Provider Re-matched',
        `Original provider rejected. We have re-matched your booking with provider ${nextProvider.name}.`,
        'booking',
        { bookingId: booking.id }
      );
    } else {
      // No more providers available
      booking.providerId = null;
      booking.status = 'pending';
      await booking.save();

      // Notify customer
      await createAndSendNotification(
        booking.customerId,
        'Finding New Provider',
        `Original provider rejected. We are searching for another service provider in your area.`,
        'booking',
        { bookingId: booking.id }
      );
    }

    // Socket updates
    sendRealTimeUpdate(booking.customerId, 'bookingStatusUpdate', { 
      bookingId: booking.id, 
      status: 'pending',
      providerId: booking.providerId 
    });

    res.json({ 
      message: nextProvider 
        ? `Booking rejected. Re-matched with provider ${nextProvider.name}.` 
        : 'Booking rejected. No other providers available; set to pending pool.',
      booking 
    });
  } catch (error) {
    console.error('Reject booking error:', error);
    res.status(500).json({ message: 'Failed to process rejection' });
  }
};

export const startJourney = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await Booking.findByPk(id);

    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (booking.providerId !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (booking.status !== 'accepted') {
      return res.status(409).json({ message: `Cannot start journey from status: ${booking.status}` });
    }

    booking.status = 'on_the_way';
    await booking.save();

    // Notify customer
    await createAndSendNotification(
      booking.customerId,
      'Provider On the Way',
      `Your provider is on their way. Track their location live on your dashboard!`,
      'booking',
      { bookingId: booking.id }
    );

    // Socket updates
    sendRealTimeUpdate(booking.customerId, 'bookingStatusUpdate', { bookingId: booking.id, status: 'on_the_way' });

    res.json({ message: 'Journey started. Coordinates are now trackable.', booking });
  } catch (error) {
    console.error('Start journey error:', error);
    res.status(500).json({ message: 'Failed to start journey' });
  }
};

export const startWork = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await Booking.findByPk(id);

    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (booking.providerId !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (!['accepted', 'on_the_way'].includes(booking.status)) {
      return res.status(409).json({ message: `Cannot start work from status: ${booking.status}` });
    }

    booking.status = 'in_progress';
    await booking.save();

    // Notify customer
    await createAndSendNotification(
      booking.customerId,
      'Work Started',
      `Your provider has arrived and has started work on your request.`,
      'booking',
      { bookingId: booking.id }
    );

    // Socket updates
    sendRealTimeUpdate(booking.customerId, 'bookingStatusUpdate', { bookingId: booking.id, status: 'in_progress' });

    res.json({ message: 'Job in progress.', booking });
  } catch (error) {
    console.error('Start work error:', error);
    res.status(500).json({ message: 'Failed to start work' });
  }
};

export const completeWork = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await Booking.findByPk(id);

    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (booking.providerId !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (booking.status !== 'in_progress') {
      return res.status(409).json({ message: `Cannot complete work from status: ${booking.status}` });
    }

    booking.status = 'completed';
    await booking.save();

    // Notify customer
    await createAndSendNotification(
      booking.customerId,
      'Service Completed',
      `The provider has completed your service. Please review your invoice and make a payment.`,
      'booking',
      { bookingId: booking.id }
    );

    // Socket updates
    sendRealTimeUpdate(booking.customerId, 'bookingStatusUpdate', { bookingId: booking.id, status: 'completed' });

    res.json({ message: 'Job completed. Pending payment.', booking });
  } catch (error) {
    console.error('Complete work error:', error);
    res.status(500).json({ message: 'Failed to complete work' });
  }
};

export const confirmCashPayment = async (req, res) => {
  try {
    const result = await mongoDb.transaction(async (transaction) => {
      const booking = await Booking.findByPk(req.params.id, {
        transaction,
      });

      if (!booking) {
        return { error: { status: 404, message: 'Booking not found.' } };
      }
      if (booking.providerId !== req.user.id) {
        return { error: { status: 403, message: 'You are not assigned to this booking.' } };
      }
      if (booking.status !== 'completed') {
        return { error: { status: 409, message: 'Cash can only be confirmed for a completed job.' } };
      }
      if (booking.paymentStatus === 'paid') {
        return { error: { status: 409, message: 'This booking has already been paid.' } };
      }

      const payment = await Payment.findOne({
        where: { bookingId: booking.id, paymentMethod: 'cod', status: 'pending' },
        order: [['createdAt', 'DESC']],
        transaction,
      });
      if (!payment) {
        return { error: { status: 409, message: 'There is no pending cash-on-delivery payment for this booking.' } };
      }

      payment.status = 'completed';
      await payment.save({ transaction });
      booking.paymentStatus = 'paid';
      await booking.save({ transaction });

      return { booking, payment };
    });

    if (result.error) {
      return res.status(result.error.status).json({ success: false, message: result.error.message });
    }

    await createAndSendNotification(
      result.booking.customerId,
      'Cash Payment Confirmed',
      `Your provider confirmed receiving Rs. ${result.payment.amount} in cash for booking ${result.booking.id.slice(0, 8)}.`,
      'payment',
      { bookingId: result.booking.id }
    );
    sendRealTimeUpdate(result.booking.customerId, 'paymentStatusUpdate', {
      bookingId: result.booking.id,
      paymentStatus: 'paid',
    });
    sendRealTimeUpdate(result.booking.providerId, 'paymentStatusUpdate', {
      bookingId: result.booking.id,
      paymentStatus: 'paid',
    });

    return res.json({
      success: true,
      message: 'Cash payment confirmed.',
      booking: result.booking,
      payment: result.payment,
    });
  } catch (error) {
    console.error('Confirm cash payment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to confirm cash payment.' });
  }
};

export const cancelBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : null;

    const result = await mongoDb.transaction(async (transaction) => {
      const booking = await Booking.findByPk(id, { transaction });

      if (!booking) {
        return { error: { status: 404, message: 'Booking not found' } };
      }

      if (req.user.role === 'customer' && booking.customerId !== req.user.id) {
        return { error: { status: 403, message: 'Unauthorized' } };
      }

      if (['completed', 'cancelled'].includes(booking.status)) {
        return { error: { status: 400, message: `Cannot cancel a booking that is already ${booking.status}` } };
      }

      if (req.user.role === 'customer' && booking.status === 'in_progress') {
        return { error: { status: 409, message: 'Cannot cancel a booking after work has started. Please raise a complaint or contact support.' } };
      }

      let cancellationFee = 0;
      if (req.user.role === 'customer' && booking.status === 'on_the_way') {
        const baseAmt = Number(booking.quotedAmount ?? booking.estimatedAmount ?? 0);
        cancellationFee = Math.min(500, Math.round(baseAmt * 0.1));
      }

      booking.status = 'cancelled';
      booking.cancellationReason = reason;
      booking.cancelledBy = req.user.role;
      booking.cancellationFee = cancellationFee;

      let refundedPayment = null;
      if (booking.paymentStatus === 'paid') {
        const completedPayment = await Payment.findOne({
          where: { bookingId: booking.id, status: 'completed' },
          order: [['createdAt', 'DESC']],
          transaction,
        });
        if (completedPayment && completedPayment.paymentMethod !== 'cod') {
          const refundAmount = Math.max(0, Number(completedPayment.amount) - cancellationFee);
          completedPayment.status = 'refunded';
          completedPayment.refundAmount = refundAmount;
          completedPayment.refundReason = reason || `Booking cancelled by ${req.user.role}`;
          completedPayment.refundedAt = new Date();
          completedPayment.refundedBy = req.user.id;
          await completedPayment.save({ transaction });
          refundedPayment = completedPayment;
          booking.paymentStatus = cancellationFee > 0 ? 'partially_refunded' : 'refunded';
        }
      }

      await booking.save({ transaction });
      return { booking, refundedPayment, cancellationFee };
    });

    if (result.error) {
      return res.status(result.error.status).json({ message: result.error.message });
    }

    const { booking, refundedPayment, cancellationFee } = result;

    if (booking.providerId) {
      await createAndSendNotification(
        booking.providerId,
        'Booking Cancelled',
        `Booking ${booking.id.substring(0, 8)} has been cancelled by ${req.user.role}.${cancellationFee > 0 ? ` Cancellation fee applied: Rs. ${cancellationFee}.` : ''}`,
        'booking',
        { bookingId: booking.id }
      );
      sendRealTimeUpdate(booking.providerId, 'bookingStatusUpdate', { bookingId: booking.id, status: 'cancelled' });
    }

    if (refundedPayment) {
      await createAndSendNotification(
        booking.customerId,
        'Refund Initiated',
        `A refund of Rs. ${refundedPayment.refundAmount} has been initiated for cancelled booking ${booking.id.substring(0, 8)}.`,
        'payment',
        { bookingId: booking.id }
      );
      sendRealTimeUpdate(booking.customerId, 'paymentStatusUpdate', {
        bookingId: booking.id,
        paymentStatus: booking.paymentStatus,
      });
    }

    sendRealTimeUpdate(booking.customerId, 'bookingStatusUpdate', { bookingId: booking.id, status: 'cancelled' });

    res.json({
      message: refundedPayment
        ? `Booking cancelled. Refund of Rs. ${refundedPayment.refundAmount} initiated.`
        : 'Booking cancelled successfully',
      booking,
      refundedAmount: refundedPayment?.refundAmount || 0,
    });
  } catch (error) {
    console.error('Cancel booking error:', error);
    res.status(500).json({ message: 'Failed to cancel booking' });
  }
};

export const rescheduleBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { scheduledDate, scheduledTime } = req.body;
    if (!scheduledDate || typeof scheduledDate !== 'string' || !scheduledTime || typeof scheduledTime !== 'string') {
      return res.status(400).json({ message: 'A valid scheduledDate and scheduledTime are required.' });
    }

    const booking = await Booking.findByPk(id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    if (req.user.role === 'customer' && booking.customerId !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (!['pending', 'accepted'].includes(booking.status)) {
      return res.status(409).json({ message: `Cannot reschedule a booking in ${booking.status} status.` });
    }

    booking.scheduledDate = scheduledDate.trim();
    booking.scheduledTime = scheduledTime.trim();
    booking.rescheduledCount = (booking.rescheduledCount || 0) + 1;
    await booking.save();

    if (booking.providerId) {
      await createAndSendNotification(
        booking.providerId,
        'Booking Rescheduled',
        `Booking ${booking.id.slice(0, 8)} has been rescheduled to ${booking.scheduledDate} at ${booking.scheduledTime}.`,
        'booking',
        { bookingId: booking.id }
      );
      sendRealTimeUpdate(booking.providerId, 'bookingStatusUpdate', { bookingId: booking.id, status: booking.status });
    }

    res.json({ message: 'Booking rescheduled successfully.', booking });
  } catch (error) {
    console.error('Reschedule booking error:', error);
    res.status(500).json({ message: 'Failed to reschedule booking' });
  }
};

export const createBatchBookings = async (req, res) => {
  try {
    const { items, scheduledDate, scheduledTime, address, lat, lng } = req.body;
    if (!Array.isArray(items) || items.length === 0 || items.length > 10) {
      return res.status(400).json({ message: 'Provide between 1 and 10 services in your booking cart.' });
    }
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!address || typeof address !== 'string' || !address.trim()
      || !Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      return res.status(400).json({ message: 'A valid service address and map coordinates are required.' });
    }
    if (!scheduledDate || !scheduledTime) {
      return res.status(400).json({ message: 'Scheduled date and time are required.' });
    }

    const batchOrderId = `BATCH-${crypto.randomUUID()}`;
    const createdBookings = [];
    const errors = [];

    for (const item of items) {
      try {
        const service = await Service.findByPk(item.serviceId);
        if (!service) {
          errors.push({ serviceId: item.serviceId, message: 'Service not found' });
          continue;
        }
        const pricing = calculateServicePrice(service, item.options || {}, item.addOns || []);
        const booking = await Booking.create({
          customerId: req.user.id,
          serviceId: service.id,
          batchOrderId,
          maxDistanceKm: Number(item.maxDistanceKm || service.maxDistanceKm || 20),
          serviceSnapshot: { name: service.name, category: service.category, basePrice: service.basePrice },
          selectedOptions: pricing.selectedOptions,
          optionSnapshot: pricing.optionSnapshot,
          selectedAddOns: pricing.selectedAddOns,
          priceBreakdown: pricing.priceBreakdown,
          estimatedAmount: pricing.estimatedAmount,
          quoteRequired: pricing.quoteRequired,
          quoteStatus: pricing.quoteRequired ? 'requested' : 'not_required',
          jobComplexity: pricing.jobComplexity,
          jobSize: pricing.jobSize,
          requiredSkills: pricing.requiredSkills,
          requiredEquipment: pricing.requiredEquipment,
          manpowerRequired: pricing.manpowerRequired,
          workScope: pricing.selectedOptions.work_scope || null,
          roomCount: pricing.selectedOptions.added_rooms ?? pricing.selectedOptions.individual_rooms ?? null,
          scheduledDate: item.scheduledDate || scheduledDate,
          scheduledTime: item.scheduledTime || scheduledTime,
          problemDescription: item.problemDescription || '',
          address,
          lat: parseFloat(lat),
          lng: parseFloat(lng),
          status: 'pending',
          paymentStatus: 'pending',
        });

        const matches = await matchProviderForBooking(booking, service.category);
        const preferred = item.providerId ? matches.find((m) => m.provider.id === item.providerId) : null;
        const bestMatch = preferred || matches[0];
        if (bestMatch) {
          booking.providerId = bestMatch.provider.id;
          await booking.save();
          await createAndSendNotification(
            bestMatch.provider.id,
            'New Job Request Assigned',
            `You have a new request for ${service.name} at ${address}.`,
            'booking',
            { bookingId: booking.id }
          );
        }
        createdBookings.push(booking);
      } catch (itemError) {
        errors.push({ serviceId: item.serviceId, message: itemError.message });
      }
    }

    if (createdBookings.length === 0) {
      return res.status(400).json({ message: 'No bookings could be created from your cart.', errors });
    }

    res.status(201).json({
      message: `Created ${createdBookings.length} booking(s) under order ${batchOrderId}.`,
      batchOrderId,
      bookings: createdBookings,
      errors,
    });
  } catch (error) {
    console.error('Batch booking error:', error);
    res.status(500).json({ message: 'Failed to create batch bookings' });
  }
};

export const rematchPendingBookings = async () => {
  try {
    const unassigned = await Booking.findAll({
      where: { status: 'pending', providerId: null },
      include: [{ model: Service, as: 'Service' }],
    });

    let matchedCount = 0;
    for (const booking of unassigned) {
      if (!booking.Service) continue;
      const matches = await matchProviderForBooking(booking, booking.Service.category);
      if (matches && matches.length > 0) {
        const best = matches[0].provider;
        booking.providerId = best.id;
        await booking.save();
        matchedCount += 1;

        await createAndSendNotification(
          best.id,
          'New Job Request Assigned',
          `You have been matched to a pending ${booking.Service.name} request at ${booking.address}.`,
          'booking',
          { bookingId: booking.id }
        );
        await createAndSendNotification(
          booking.customerId,
          'Provider Matched!',
          `Good news! Provider ${best.name} is now available and has been assigned to your booking.`,
          'booking',
          { bookingId: booking.id }
        );
        sendRealTimeUpdate(booking.customerId, 'bookingStatusUpdate', {
          bookingId: booking.id,
          status: 'pending',
          providerId: best.id,
        });
      }
    }
    return matchedCount;
  } catch (error) {
    console.error('Rematch pending bookings error:', error);
    throw error;
  }
};
