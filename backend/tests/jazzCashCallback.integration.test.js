import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI
  || `mongodb://127.0.0.1:27017/ai_home_services_test_jazzcash_${process.pid}_${Date.now()}?replicaSet=rs0&serverSelectionTimeoutMS=5000`;
process.env.JWT_SECRET = 'jazzcash-callback-test-secret-with-at-least-32-characters';
process.env.JAZZCASH_MERCHANT_ID = 'test-merchant';
process.env.JAZZCASH_PASSWORD = 'test-password';
process.env.JAZZCASH_INTEGRITY_SALT = 'test-integrity-salt';
process.env.JAZZCASH_RETURN_URL = 'http://localhost:5000/api/payments/jazzcash/callback';
process.env.CLIENT_URL = 'http://localhost:5173';

const [
  { default: app, initializeDatabase },
  { default: env },
  { default: mongoDb },
  { User, Service, Booking, Payment },
  { calculateJazzCashHash },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/env.js'),
  import('../src/config/db.js'),
  import('../src/models/index.js'),
  import('../src/services/jazzCashService.js'),
]);

const server = app.listen(0, '127.0.0.1');

try {
  await initializeDatabase();

  const customer = await User.create({
    email: `jazzcash-${Date.now()}@example.com`,
    password: 'test-password-hash',
    name: 'JazzCash Callback Customer',
    role: 'customer',
    status: 'active',
    isEmailVerified: true,
  });
  const service = await Service.create({
    name: 'JazzCash callback test service',
    basePrice: 125,
    category: 'Testing',
  });
  const booking = await Booking.create({
    customerId: customer.id,
    serviceId: service.id,
    status: 'pending',
    scheduledDate: '2026-11-26',
    scheduledTime: '09:00',
    address: 'Test address',
    lat: 24.86,
    lng: 67.01,
    paymentStatus: 'pending',
  });
  const txnRefNo = `T${Date.now()}`;
  await Payment.create({
    bookingId: booking.id,
    amount: 125,
    paymentMethod: 'jazzcash',
    status: 'pending',
    pp_TxnRefNo: txnRefNo,
  });

  const callback = {
    pp_Amount: '12500',
    pp_MerchantID: process.env.JAZZCASH_MERCHANT_ID,
    pp_ResponseCode: '000',
    pp_ResponseMessage: 'Success',
    pp_TxnCurrency: 'PKR',
    pp_TxnRefNo: txnRefNo,
  };
  callback.pp_SecureHash = calculateJazzCashHash(callback, process.env.JAZZCASH_INTEGRITY_SALT);

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/jazzcash/callback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(callback),
    redirect: 'manual',
  });

  assert.equal(response.status, 303);
  assert.match(response.headers.get('location'), new RegExp(`txnRefNo=${txnRefNo}`));
  assert.equal((await Payment.findOne({ pp_TxnRefNo: txnRefNo })).status, 'completed');
  assert.equal((await Booking.findByPk(booking.id)).paymentStatus, 'paid');

  const switchableBooking = await Booking.create({
    customerId: customer.id,
    serviceId: service.id,
    status: 'completed',
    scheduledDate: '2026-11-26',
    scheduledTime: '10:00',
    address: 'Test address',
    lat: 24.86,
    lng: 67.01,
    paymentStatus: 'pending',
  });
  const switchableTxnRefNo = `T${Date.now()}SWITCH`;
  await Payment.create({
    bookingId: switchableBooking.id,
    amount: 125,
    paymentMethod: 'jazzcash',
    status: 'pending',
    pp_TxnRefNo: switchableTxnRefNo,
  });

  const customerToken = jwt.sign({ id: customer.id }, env.JWT_SECRET, { expiresIn: '5m' });
  const switchResponse = await fetch(
    `http://127.0.0.1:${server.address().port}/api/payments/jazzcash/${switchableTxnRefNo}/cancel`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${customerToken}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    },
  );
  const switched = await switchResponse.json();
  assert.equal(switchResponse.status, 200);
  assert.equal(switched.payment.paymentMethod, 'cod');
  assert.equal(switched.cancelledPayment.status, 'cancelled');

  const lateSuccess = {
    pp_Amount: '12500',
    pp_MerchantID: process.env.JAZZCASH_MERCHANT_ID,
    pp_ResponseCode: '000',
    pp_ResponseMessage: 'Success',
    pp_TxnCurrency: 'PKR',
    pp_TxnRefNo: switchableTxnRefNo,
  };
  lateSuccess.pp_SecureHash = calculateJazzCashHash(lateSuccess, process.env.JAZZCASH_INTEGRITY_SALT);
  const lateResponse = await fetch(
    `http://127.0.0.1:${server.address().port}/api/payments/jazzcash/callback`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(lateSuccess),
      redirect: 'manual',
    },
  );
  assert.equal(lateResponse.status, 303);
  assert.equal((await Payment.findOne({ pp_TxnRefNo: switchableTxnRefNo })).status, 'completed');
  assert.equal((await Payment.findOne({
    bookingId: switchableBooking.id,
    paymentMethod: 'cod',
  })).status, 'cancelled');
  assert.equal((await Booking.findByPk(switchableBooking.id)).paymentStatus, 'paid');

  console.log('JazzCash callback integration test passed.');
} finally {
  await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoDb.close();
}
