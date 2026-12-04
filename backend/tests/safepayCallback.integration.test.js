import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_URI
  || `mongodb://127.0.0.1:27017/ai_home_services_test_safepay_${process.pid}_${Date.now()}?replicaSet=rs0&serverSelectionTimeoutMS=5000`;
process.env.JWT_SECRET = 'safepay-callback-test-secret-with-at-least-32-characters';
process.env.SAFEPAY_API_KEY = 'sec_test_key';
process.env.SAFEPAY_WEBHOOK_SECRET = 'safepay-test-webhook-secret';
process.env.SAFEPAY_RETURN_URL = 'http://localhost:5000/api/payments/safepay/callback';

const [
  { default: mongoDb },
  { default: app },
  { User, Service, Booking, Payment },
  { calculateSafepaySignature },
] = await Promise.all([
  import('../src/config/db.js'),
  import('../src/app.js'),
  import('../src/models/index.js'),
  import('../src/services/safepayService.js'),
]);

await mongoDb.connect();
const server = app.listen(0);

try {
  const customer = await User.create({
    email: `safepay-${Date.now()}@example.com`,
    password: 'StrongPassword1!',
    name: 'Safepay Callback Customer',
    role: 'customer',
    isEmailVerified: true,
    status: 'active',
  });
  const service = await Service.create({
    name: 'Safepay callback test service',
    category: 'plumbing',
    basePrice: 1200,
    pricingType: 'fixed',
  });
  const booking = await Booking.create({
    customerId: customer.id,
    serviceId: service.id,
    scheduledDate: '2026-08-01',
    scheduledTime: '11:00',
    address: 'Test address',
    lat: 24.86,
    lng: 67.01,
    paymentStatus: 'pending',
  });

  const txnRefNo = `SP-${Date.now()}-TEST1`;
  const tracker = `track_${Date.now()}_1`;
  await Payment.create({
    bookingId: booking.id,
    amount: 1200,
    paymentMethod: 'safepay',
    status: 'pending',
    transactionId: txnRefNo,
    pp_TxnRefNo: txnRefNo,
    safepayTracker: tracker,
  });

  const sig = calculateSafepaySignature(tracker, process.env.SAFEPAY_WEBHOOK_SECRET);
  const callbackUrl = new URL(`http://127.0.0.1:${server.address().port}/api/payments/safepay/callback`);
  callbackUrl.searchParams.set('tracker', tracker);
  callbackUrl.searchParams.set('sig', sig);
  callbackUrl.searchParams.set('order_id', txnRefNo);

  const response = await fetch(callbackUrl, { redirect: 'manual' });
  assert.equal(response.status, 303);
  assert.match(response.headers.get('location') || '', new RegExp(`txnRefNo=${txnRefNo}`));
  assert.equal((await Booking.findByPk(booking.id)).paymentStatus, 'paid');

  const customerToken = jwt.sign(
    { id: customer.id, role: 'customer', tokenVersion: customer.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: '1h' },
  );
  const switchableBooking = await Booking.create({
    customerId: customer.id,
    serviceId: service.id,
    scheduledDate: '2026-08-02',
    scheduledTime: '12:00',
    address: 'Switch address',
    lat: 24.86,
    lng: 67.01,
    paymentStatus: 'pending',
  });
  const switchableTxnRefNo = `SP-${Date.now()}-TEST2`;
  const switchableTracker = `track_${Date.now()}_2`;
  await Payment.create({
    bookingId: switchableBooking.id,
    amount: 1200,
    paymentMethod: 'safepay',
    status: 'pending',
    transactionId: switchableTxnRefNo,
    pp_TxnRefNo: switchableTxnRefNo,
    safepayTracker: switchableTracker,
  });

  const cancelResponse = await fetch(
    `http://127.0.0.1:${server.address().port}/api/payments/safepay/${switchableTxnRefNo}/cancel`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
    },
  );
  assert.equal(cancelResponse.status, 200);
  const cancelBody = await cancelResponse.json();
  assert.equal(cancelBody.payment.paymentMethod, 'cod');
  assert.equal(cancelBody.cancelledPayment.status, 'cancelled');

  const webhookData = {
    tracker: switchableTracker,
    state: 'TRACKER_ENDED',
    amount: 1200,
    currency: 'PKR',
    metadata: { order_id: switchableTxnRefNo },
  };
  const webhookSig = calculateSafepaySignature(webhookData, process.env.SAFEPAY_WEBHOOK_SECRET);
  const lateWebhookResponse = await fetch(
    `http://127.0.0.1:${server.address().port}/api/payments/safepay/callback`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sfpy-signature': webhookSig,
      },
      body: JSON.stringify({ data: webhookData }),
    },
  );
  assert.equal(lateWebhookResponse.status, 200);
  assert.equal((await Booking.findByPk(switchableBooking.id)).paymentStatus, 'paid');
  assert.equal((await Payment.findOne({ where: { bookingId: switchableBooking.id, paymentMethod: 'cod' } })).status, 'cancelled');

  console.log('Safepay callback integration test passed.');
} finally {
  server.close();
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoDb.close();
}
