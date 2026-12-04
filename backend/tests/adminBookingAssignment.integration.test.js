import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_TEST_URI
  || `mongodb://127.0.0.1:27017/ai_home_services_test_assignment_${process.pid}_${Date.now()}?replicaSet=rs0&serverSelectionTimeoutMS=5000`;
process.env.JWT_SECRET = 'admin-booking-assignment-test-secret-with-at-least-32-characters';

const [
  { default: app, initializeDatabase },
  { default: env },
  { User, Service, Booking },
  { default: mongoDb },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/env.js'),
  import('../src/models/index.js'),
  import('../src/config/db.js'),
]);

const server = app.listen(0, '127.0.0.1');

const createUser = (role) => User.create({
  email: `${role}-${randomUUID()}@example.com`,
  password: 'test-password-hash',
  name: `${role} Test User`,
  role,
  status: 'active',
  isEmailVerified: true,
});

const request = async (path, token, options = {}) => {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...options.headers,
    },
  });
  return { status: response.status, body: await response.json() };
};

try {
  await initializeDatabase();

  const admin = await createUser('admin');
  const previousProvider = await createUser('provider');
  const removedProvider = await createUser('provider');
  removedProvider.isRemoved = true;
  await removedProvider.save();
  const customer = await createUser('customer');
  const service = await Service.create({
    name: 'Admin assignment test service',
    basePrice: 125,
    category: 'Testing',
  });
  const providerId = randomUUID();
  await User.collection.insertOne({
    _id: providerId,
    email: `legacy-provider-${providerId}@example.com`,
    password: 'test-password-hash',
    name: 'Legacy Provider',
    role: 'provider',
    status: 'active',
    isEmailVerified: true,
  });

  const booking = await Booking.create({
    customerId: customer.id,
    providerId: previousProvider.id,
    serviceId: service.id,
    status: 'accepted',
    scheduledDate: '2026-12-03',
    scheduledTime: '10:00',
    address: 'Test service address',
    lat: 24.86,
    lng: 67.01,
  });
  const adminToken = jwt.sign({ id: admin.id }, env.JWT_SECRET, { expiresIn: '5m' });
  const providerToken = jwt.sign({ id: providerId }, env.JWT_SECRET, { expiresIn: '5m' });
  const previousProviderToken = jwt.sign({ id: previousProvider.id }, env.JWT_SECRET, { expiresIn: '5m' });

  const assignment = await request(`/admin/bookings/${booking.id}`, adminToken, {
    method: 'PUT',
    body: JSON.stringify({ providerId }),
  });
  assert.equal(assignment.status, 200);
  assert.equal(assignment.body.booking.providerId, providerId);
  assert.equal(assignment.body.booking.status, 'pending');

  const removedProviderAssignment = await request(`/admin/bookings/${booking.id}`, adminToken, {
    method: 'PUT',
    body: JSON.stringify({ providerId: removedProvider.id }),
  });
  assert.equal(removedProviderAssignment.status, 400);
  assert.equal((await Booking.findByPk(booking.id)).providerId, providerId);

  const providerBookings = await request('/bookings', providerToken);
  assert.equal(providerBookings.status, 200);
  assert.ok(providerBookings.body.some((assignedBooking) => assignedBooking.id === booking.id));
  const previousProviderBookings = await request('/bookings', previousProviderToken);
  assert.equal(previousProviderBookings.status, 200);
  assert.ok(!previousProviderBookings.body.some((assignedBooking) => assignedBooking.id === booking.id));

  console.log('Admin booking assignment integration tests passed.');
} finally {
  server.close();
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoDb.close();
}
