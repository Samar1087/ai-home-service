import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSafepaySignature,
  makeSafepayOrderRef,
  verifySafepayRedirect,
  verifySafepayWebhook,
} from '../src/services/safepayService.js';

test('generates unique Safepay order references', () => {
  const ref1 = makeSafepayOrderRef();
  const ref2 = makeSafepayOrderRef();
  assert.match(ref1, /^SP-\d+-[A-F0-9]{12}$/);
  assert.notEqual(ref1, ref2);
});

test('accepts a signed Safepay redirect callback and rejects tampered tracker', () => {
  const secret = 'safepay-test-webhook-secret';
  const tracker = 'track_abc123';
  const sig = calculateSafepaySignature(tracker, secret);

  assert.deepEqual(
    verifySafepayRedirect({ tracker, sig, order_id: 'SP-1001' }, secret),
    {
      isValid: true,
      isSuccess: true,
      tracker,
      orderId: 'SP-1001',
      signature: sig,
    },
  );

  assert.equal(verifySafepayRedirect({ tracker: 'track_other', sig }, secret).isValid, false);
  assert.equal(verifySafepayRedirect({ tracker, sig: 'invalid-sig' }, secret).isValid, false);
});

test('accepts a signed Safepay webhook and distinguishes paid vs unpaid states', () => {
  const secret = 'safepay-test-webhook-secret';
  const paidPayload = {
    tracker: 'track_paid_1',
    state: 'TRACKER_ENDED',
    amount: 1500,
    currency: 'PKR',
    metadata: { order_id: 'SP-2002' },
  };
  const paidSig = calculateSafepaySignature(paidPayload, secret);

  assert.deepEqual(
    verifySafepayWebhook(paidPayload, paidSig, secret),
    {
      isValid: true,
      isSuccess: true,
      state: 'TRACKER_ENDED',
      tracker: 'track_paid_1',
      orderId: 'SP-2002',
      amount: 1500,
      currency: 'PKR',
      signature: paidSig,
    },
  );

  const failedPayload = { ...paidPayload, state: 'TRACKER_CANCELLED' };
  const failedSig = calculateSafepaySignature(failedPayload, secret);
  assert.equal(verifySafepayWebhook(failedPayload, failedSig, secret).isSuccess, false);
  assert.equal(verifySafepayWebhook({ ...paidPayload, amount: 1 }, paidSig, secret).isValid, false);
});
