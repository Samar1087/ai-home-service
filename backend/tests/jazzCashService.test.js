import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateJazzCashHash,
  formatJazzCashDateTime,
  verifyJazzCashCallback,
} from '../src/services/jazzCashService.js';

const salt = 'test-salt';

test('calculates the JazzCash hash from sorted, non-empty values', () => {
  const hash = calculateJazzCashHash({
    pp_B: 'two',
    pp_SecureHash: 'excluded',
    empty: '',
    pp_A: 'one',
  }, salt);

  assert.equal(hash, 'EDAF446E38D237267F3819F58E40550872A326BFD5C9A21D67154F92596CC9FB');
});

test('formats gateway timestamps in Pakistan time', () => {
  assert.equal(formatJazzCashDateTime(new Date('2024-01-02T03:04:05.000Z')), '20240102080405');
});

test('accepts a signed JazzCash success callback', () => {
  const callback = {
    pp_Amount: '12500',
    pp_MerchantID: 'merchant',
    pp_ResponseCode: '000',
    pp_ResponseMessage: 'Success',
    pp_TxnCurrency: 'PKR',
    pp_TxnRefNo: 'T20240102080405ABCDE',
    ppmpf_1: 'booking-id',
  };
  callback.pp_SecureHash = calculateJazzCashHash(callback, salt);

  assert.deepEqual(verifyJazzCashCallback(callback, salt), {
    isValid: true,
    isSuccess: true,
    responseCode: '000',
    responseMessage: 'Success',
    txnRefNo: 'T20240102080405ABCDE',
    bookingId: 'booking-id',
    merchantId: 'merchant',
    currency: 'PKR',
    amountInPaisas: 12500,
  });
});

test('rejects altered callback values and does not treat duplicate codes as success', () => {
  const callback = {
    pp_Amount: '12500',
    pp_MerchantID: 'merchant',
    pp_ResponseCode: '121',
    pp_ResponseMessage: 'Already processed',
    pp_TxnCurrency: 'PKR',
    pp_TxnRefNo: 'T20240102080405ABCDE',
    ppmpf_1: 'booking-id',
  };
  callback.pp_SecureHash = calculateJazzCashHash(callback, salt);
  assert.equal(verifyJazzCashCallback(callback, salt).isSuccess, false);

  callback.pp_Amount = '1';
  assert.equal(verifyJazzCashCallback(callback, salt).isValid, false);
});
