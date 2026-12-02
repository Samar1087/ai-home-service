import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI
  || `mongodb://127.0.0.1:27017/ai_home_services_test_payment_${process.pid}_${Date.now()}?replicaSet=rs0&serverSelectionTimeoutMS=5000`;
process.env.JWT_SECRET = 'provider-cash-payment-test-secret-with-at-least-32-characters';

const [
  { default: app, initializeDatabase },
  { default: env },
  { User, Service, Booking, Payment, Notification },
  { default: mongoDb },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/env.js'),
  import('../src/models/index.js'),
  import('../src/config/db.js'),
]);

const server = app.listen(0, '127.0.0.1');

const createUser = (email, role) => User.create({
  email,
  password: 'test-password-hash',
  name: role === 'provider' ? 'Test Provider' : 'Test Customer',
  role,
  status: 'active',
  isEmailVerified: true,
});

const requestCashConfirmation = async (bookingId, token) => {
  const response = await fetch(
    `http://127.0.0.1:${server.address().port}/api/bookings/${bookingId}/confirm-cash-payment`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    },
  );
  return { status: response.status, body: await response.json() };
};

const requestCashSelection = async (bookingId, token) => {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({ bookingId, paymentMethod: 'cod' }),
  });
  return { status: response.status, body: await response.json() };
};

try {
  await initializeDatabase();

  const provider = await createUser(`provider-${Date.now()}@example.com`, 'provider');
  const otherProvider = await createUser(`other-provider-${Date.now()}@example.com`, 'provider');
  const customer = await createUser(`customer-${Date.now()}@example.com`, 'customer');
  const service = await Service.create({
    name: 'Cash confirmation test service',
    basePrice: 125,
    category: 'Testing',
  });
  const providerToken = jwt.sign({ id: provider.id }, env.JWT_SECRET, { expiresIn: '5m' });
  const otherProviderToken = jwt.sign({ id: otherProvider.id }, env.JWT_SECRET, { expiresIn: '5m' });
  const customerToken = jwt.sign({ id: customer.id }, env.JWT_SECRET, { expiresIn: '5m' });

  const selectedCashBooking = await Booking.create({
    customerId: customer.id,
    providerId: provider.id,
    serviceId: service.id,
    status: 'accepted',
    scheduledDate: '2026-11-03',
    scheduledTime: '09:00',
    address: 'Test address',
    lat: 24.86,
    lng: 67.01,
    paymentStatus: 'pending',
  });
  const cashSelection = await requestCashSelection(selectedCashBooking.id, customerToken);
  assert.equal(cashSelection.status, 201);
  assert.equal(cashSelection.body.payment.paymentMethod, 'cod');
  assert.equal(cashSelection.body.payment.status, 'pending');
  assert.equal((await Booking.findByPk(selectedCashBooking.id)).paymentStatus, 'pending');
  const providerCashNotification = await Notification.findOne({
    where: {
      userId: provider.id,
      bookingId: selectedCashBooking.id,
      title: 'Cash on Delivery Selected',
    },
  });
  assert.ok(providerCashNotification);
  assert.equal(providerCashNotification.bookingId, selectedCashBooking.id);

  const cashBooking = await Booking.create({
    customerId: customer.id,
    providerId: provider.id,
    serviceId: service.id,
    status: 'completed',
    scheduledDate: '2026-11-03',
    scheduledTime: '10:00',
    address: 'Test address',
    lat: 24.86,
    lng: 67.01,
    paymentStatus: 'pending',
  });
  const cashPayment = await Payment.create({
    bookingId: cashBooking.id,
    amount: 125,
    paymentMethod: 'cod',
    status: 'pending',
  });

  const unauthorized = await requestCashConfirmation(cashBooking.id, otherProviderToken);
  assert.equal(unauthorized.status, 403);
  assert.equal((await Payment.findByPk(cashPayment.id)).status, 'pending');

  const confirmed = await requestCashConfirmation(cashBooking.id, providerToken);
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.booking.paymentStatus, 'paid');
  assert.equal(confirmed.body.payment.status, 'completed');
  assert.equal((await Booking.findByPk(cashBooking.id)).paymentStatus, 'paid');

  const duplicateConfirmation = await requestCashConfirmation(cashBooking.id, providerToken);
  assert.equal(duplicateConfirmation.status, 409);

  const onlineBooking = await Booking.create({
    customerId: customer.id,
    providerId: provider.id,
    serviceId: service.id,
    status: 'completed',
    scheduledDate: '2026-11-03',
    scheduledTime: '11:00',
    address: 'Test address',
    lat: 24.86,
    lng: 67.01,
    paymentStatus: 'pending',
  });
  const onlinePayment = await Payment.create({
    bookingId: onlineBooking.id,
    amount: 125,
    paymentMethod: 'jazzcash',
    status: 'pending',
  });
  const onlineConfirmation = await requestCashConfirmation(onlineBooking.id, providerToken);
  assert.equal(onlineConfirmation.status, 409);
  assert.equal((await Payment.findByPk(onlinePayment.id)).status, 'pending');

  console.log('Provider cash payment integration tests passed.');
} finally {
  server.close();
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoDb.close();
}
