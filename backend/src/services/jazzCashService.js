import crypto from 'crypto';
import env from '../config/env.js';
import { timingSafeEqual } from '../utils/cryptoUtils.js';
import { logSecurityEvent } from '../utils/securityLogger.js';

const getIntegritySalt = (salt = env.JAZZCASH_INTEGRITY_SALT) => {
  if (typeof salt !== 'string' || !salt) {
    throw new Error('JazzCash integrity salt is not configured.');
  }
  return salt;
};

const getJazzCashConfig = () => {
  const missing = [
    ['JAZZCASH_MERCHANT_ID', env.JAZZCASH_MERCHANT_ID],
    ['JAZZCASH_PASSWORD', env.JAZZCASH_PASSWORD],
    ['JAZZCASH_INTEGRITY_SALT', env.JAZZCASH_INTEGRITY_SALT],
    ['JAZZCASH_RETURN_URL', env.JAZZCASH_RETURN_URL],
  ].filter(([, value]) => !value).map(([name]) => name);

  if (missing.length) {
    throw new Error(`JazzCash configuration is incomplete: ${missing.join(', ')}.`);
  }

  const returnUrl = new URL(env.JAZZCASH_RETURN_URL);
  if (env.NODE_ENV === 'production' && returnUrl.protocol !== 'https:') {
    throw new Error('JazzCash return URL must use HTTPS in production.');
  }

  return {
    merchantId: env.JAZZCASH_MERCHANT_ID,
    password: env.JAZZCASH_PASSWORD,
    integritySalt: getIntegritySalt(),
    returnUrl: returnUrl.toString(),
  };
};

/**
 * Formats a Date as JazzCash's YYYYMMDDHHMMSS timestamp in Pakistan time.
 */
export const formatJazzCashDateTime = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
};

/**
 * JazzCash signs non-empty parameter values in alphabetical key order.
 */
export const calculateJazzCashHash = (params, salt = env.JAZZCASH_INTEGRITY_SALT) => {
  const integritySalt = getIntegritySalt(salt);
  const values = Object.keys(params)
    .filter((key) => key !== 'pp_SecureHash'
      && params[key] !== undefined
      && params[key] !== null
      && String(params[key]) !== '')
    .sort()
    .map((key) => String(params[key]));
  const message = `${integritySalt}&${values.join('&')}`;

  return crypto.createHmac('sha256', integritySalt).update(message, 'utf8').digest('hex').toUpperCase();
};

const makeTransactionReference = (dateTime) => {
  const suffix = (crypto.randomBytes(4).readUInt32BE(0) % (36 ** 5))
    .toString(36)
    .toUpperCase()
    .padStart(5, '0');
  return `T${dateTime}${suffix}`;
};

export const createJazzCashPaymentPayload = ({ bookingId, amount, customerPhone, description }) => {
  const config = getJazzCashConfig();
  const amountValue = Number(amount);
  const amountInPaisas = Math.round(amountValue * 100);
  if (!Number.isFinite(amountValue) || amountValue <= 0 || !Number.isSafeInteger(amountInPaisas)) {
    throw new Error('Payment amount must be a positive PKR amount with at most two decimal places.');
  }
  if (Math.abs(amountValue * 100 - amountInPaisas) > 0.000001) {
    throw new Error('Payment amount must not have more than two decimal places.');
  }

  const now = new Date();
  const txnDateTime = formatJazzCashDateTime(now);
  const payload = {
    pp_Version: '1.1',
    pp_TxnType: 'MWALLET',
    pp_Language: 'EN',
    pp_MerchantID: config.merchantId,
    pp_SubMerchantID: '',
    pp_Password: config.password,
    pp_BankID: 'TBANK',
    pp_ProductID: 'REPOST',
    pp_TxnRefNo: makeTransactionReference(txnDateTime),
    pp_Amount: String(amountInPaisas),
    pp_TxnCurrency: 'PKR',
    pp_TxnDateTime: txnDateTime,
    pp_BillReference: `BK-${String(bookingId).slice(0, 8).toUpperCase()}`,
    pp_Description: (description || 'Home Service Booking Payment').slice(0, 100),
    pp_TxnExpiryDateTime: formatJazzCashDateTime(new Date(now.getTime() + 60 * 60 * 1000)),
    pp_ReturnURL: config.returnUrl,
    ppmpf_1: String(bookingId),
    ...(customerPhone ? { ppmpf_2: String(customerPhone) } : {}),
  };
  payload.pp_SecureHash = calculateJazzCashHash(payload, config.integritySalt);

  logSecurityEvent('PAYMENT_INITIATED', {
    severity: 'INFO',
    action: 'JAZZCASH_INITIATE',
    meta: { bookingId, amount: amountValue, txnRefNo: payload.pp_TxnRefNo },
  });

  return {
    postUrl: env.JAZZCASH_SANDBOX
      ? 'https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/'
      : 'https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/',
    params: payload,
  };
};

export const verifyJazzCashCallback = (callbackParams, salt = env.JAZZCASH_INTEGRITY_SALT) => {
  const receivedHash = callbackParams?.pp_SecureHash;
  if (typeof receivedHash !== 'string' || !/^[\da-f]{64}$/i.test(receivedHash)) {
    logSecurityEvent('PAYMENT_TAMPER_DETECTED', {
      severity: 'CRITICAL',
      action: 'JAZZCASH_CALLBACK',
      meta: { error: 'Missing or malformed callback signature' },
    });
    return { isValid: false, isSuccess: false, message: 'Missing or malformed payment signature.' };
  }

  const expectedHash = calculateJazzCashHash(callbackParams, salt);
  if (!timingSafeEqual(receivedHash.toUpperCase(), expectedHash)) {
    logSecurityEvent('PAYMENT_SIGNATURE_INVALID', {
      severity: 'CRITICAL',
      action: 'JAZZCASH_CALLBACK',
      meta: { txnRefNo: callbackParams.pp_TxnRefNo },
    });
    return { isValid: false, isSuccess: false, message: 'Payment signature verification failed.' };
  }

  const responseCode = String(callbackParams.pp_ResponseCode || '');
  const responseMessage = String(callbackParams.pp_ResponseMessage || '');
  const amountInPaisas = /^\d+$/.test(String(callbackParams.pp_Amount || ''))
    ? Number(callbackParams.pp_Amount)
    : null;
  const isSuccess = responseCode === '000';

  logSecurityEvent('JAZZCASH_RESPONSE_SIGNATURE_VERIFIED', {
    severity: isSuccess ? 'INFO' : 'WARN',
    action: 'JAZZCASH_VERIFIED',
    meta: {
      txnRefNo: callbackParams.pp_TxnRefNo,
      responseCode,
      bookingId: callbackParams.ppmpf_1,
    },
  });

  return {
    isValid: true,
    isSuccess,
    responseCode,
    responseMessage,
    txnRefNo: String(callbackParams.pp_TxnRefNo || ''),
    bookingId: String(callbackParams.ppmpf_1 || ''),
    merchantId: String(callbackParams.pp_MerchantID || ''),
    currency: String(callbackParams.pp_TxnCurrency || ''),
    amountInPaisas,
  };
};

export default {
  calculateJazzCashHash,
  createJazzCashPaymentPayload,
  verifyJazzCashCallback,
  formatJazzCashDateTime,
};
