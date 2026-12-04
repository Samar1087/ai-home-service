import crypto from 'crypto';
import env from '../config/env.js';
import { timingSafeEqual } from '../utils/cryptoUtils.js';
import { logSecurityEvent } from '../utils/securityLogger.js';

const getWebhookSecret = (secret = env.SAFEPAY_WEBHOOK_SECRET) => {
  if (typeof secret !== 'string' || !secret) {
    throw new Error('Safepay webhook secret is not configured.');
  }
  return secret;
};

const getSafepayConfig = () => {
  const missing = [
    ['SAFEPAY_API_KEY', env.SAFEPAY_API_KEY],
    ['SAFEPAY_WEBHOOK_SECRET', env.SAFEPAY_WEBHOOK_SECRET],
    ['SAFEPAY_RETURN_URL', env.SAFEPAY_RETURN_URL],
  ].filter(([, value]) => !value).map(([name]) => name);

  if (missing.length) {
    throw new Error(`Safepay configuration is incomplete: ${missing.join(', ')}.`);
  }

  const returnUrl = new URL(env.SAFEPAY_RETURN_URL);
  if (env.NODE_ENV === 'production' && returnUrl.protocol !== 'https:') {
    throw new Error('Safepay return URL must use HTTPS in production.');
  }

  return {
    apiKey: env.SAFEPAY_API_KEY,
    secretKey: env.SAFEPAY_SECRET_KEY,
    webhookSecret: getWebhookSecret(),
    returnUrl: returnUrl.toString(),
    sandbox: env.SAFEPAY_SANDBOX,
  };
};

export const makeSafepayOrderRef = () => {
  const randomPart = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `SP-${Date.now()}-${randomPart}`;
};

/**
 * Computes Safepay HMAC-SHA256 signature over a tracker string or JSON payload.
 */
export const calculateSafepaySignature = (payload, secret = env.SAFEPAY_WEBHOOK_SECRET) => {
  const webhookSecret = getWebhookSecret(secret);
  const message = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return crypto.createHmac('sha256', webhookSecret).update(message, 'utf8').digest('hex');
};

export const createSafepayCheckoutSession = async ({ bookingId, amount, orderId = makeSafepayOrderRef(), description }) => {
  const config = getSafepayConfig();
  const amountValue = Number(amount);
  const amountInPaisas = Math.round(amountValue * 100);
  if (!Number.isFinite(amountValue) || amountValue <= 0 || !Number.isSafeInteger(amountInPaisas)) {
    throw new Error('Payment amount must be a positive PKR amount with at most two decimal places.');
  }
  if (Math.abs(amountValue * 100 - amountInPaisas) > 0.000001) {
    throw new Error('Payment amount must not have more than two decimal places.');
  }

  const apiBaseUrl = config.sandbox ? 'https://sandbox.api.getsafepay.com' : 'https://api.getsafepay.com';
  const response = await fetch(`${apiBaseUrl}/order/v1/init`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client: config.apiKey,
      amount: amountValue,
      currency: 'PKR',
      environment: config.sandbox ? 'sandbox' : 'production',
    }),
  });

  const result = await response.json().catch(() => null);
  const tracker = result?.data?.token;
  if (!response.ok || !tracker) {
    const gatewayError = result?.status?.errors?.[0] || result?.message || `Safepay returned HTTP ${response.status}`;
    throw new Error(`Failed to initialize Safepay checkout: ${gatewayError}`);
  }

  const checkoutBaseUrl = config.sandbox
    ? 'https://sandbox.api.getsafepay.com/checkout/pay'
    : 'https://getsafepay.com/checkout/pay';
  const checkoutUrl = new URL(checkoutBaseUrl);
  checkoutUrl.searchParams.set('env', config.sandbox ? 'sandbox' : 'production');
  checkoutUrl.searchParams.set('beacon', tracker);
  checkoutUrl.searchParams.set('source', 'custom');
  checkoutUrl.searchParams.set('order_id', orderId);
  checkoutUrl.searchParams.set('redirect_url', config.returnUrl);

  const cancelUrl = new URL('/payment/result', env.CLIENT_URL || 'http://localhost:5173');
  cancelUrl.searchParams.set('txnRefNo', orderId);
  cancelUrl.searchParams.set('cancelled', '1');
  checkoutUrl.searchParams.set('cancel_url', cancelUrl.toString());

  logSecurityEvent('PAYMENT_INITIATED', {
    severity: 'INFO',
    action: 'SAFEPAY_INITIATE',
    meta: { bookingId, amount: amountValue, orderId, tracker, description },
  });

  return {
    checkoutUrl: checkoutUrl.toString(),
    tracker,
    orderId,
  };
};

export const verifySafepayRedirect = (params, secret = env.SAFEPAY_WEBHOOK_SECRET) => {
  const tracker = String(params?.tracker || '').trim();
  const receivedSig = params?.sig;
  if (!tracker || typeof receivedSig !== 'string' || !/^[\da-f]{64}$/i.test(receivedSig)) {
    logSecurityEvent('PAYMENT_TAMPER_DETECTED', {
      severity: 'CRITICAL',
      action: 'SAFEPAY_REDIRECT',
      meta: { error: 'Missing or malformed redirect signature' },
    });
    return { isValid: false, isSuccess: false, message: 'Missing or malformed payment signature.' };
  }

  const expectedSig = calculateSafepaySignature(tracker, secret);
  if (!timingSafeEqual(receivedSig.toLowerCase(), expectedSig.toLowerCase())) {
    logSecurityEvent('PAYMENT_SIGNATURE_INVALID', {
      severity: 'CRITICAL',
      action: 'SAFEPAY_REDIRECT',
      meta: { tracker },
    });
    return { isValid: false, isSuccess: false, message: 'Payment signature verification failed.' };
  }

  const orderId = String(params?.reference || params?.order_id || '').trim();
  logSecurityEvent('SAFEPAY_REDIRECT_SIGNATURE_VERIFIED', {
    severity: 'INFO',
    action: 'SAFEPAY_VERIFIED',
    meta: { tracker, orderId },
  });

  return {
    isValid: true,
    isSuccess: true,
    tracker,
    orderId,
    signature: receivedSig.toLowerCase(),
  };
};

export const verifySafepayWebhook = (data, signatureHeader, secret = env.SAFEPAY_WEBHOOK_SECRET) => {
  if (!data || typeof signatureHeader !== 'string' || !/^[\da-f]{64}$/i.test(signatureHeader)) {
    logSecurityEvent('PAYMENT_TAMPER_DETECTED', {
      severity: 'CRITICAL',
      action: 'SAFEPAY_WEBHOOK',
      meta: { error: 'Missing or malformed webhook signature' },
    });
    return { isValid: false, isSuccess: false, message: 'Missing or malformed webhook signature.' };
  }

  const expectedSig = calculateSafepaySignature(data, secret);
  if (!timingSafeEqual(signatureHeader.toLowerCase(), expectedSig.toLowerCase())) {
    logSecurityEvent('PAYMENT_SIGNATURE_INVALID', {
      severity: 'CRITICAL',
      action: 'SAFEPAY_WEBHOOK',
      meta: { tracker: data?.tracker },
    });
    return { isValid: false, isSuccess: false, message: 'Webhook signature verification failed.' };
  }

  const state = String(data.state || '').toUpperCase();
  const isSuccess = state === 'TRACKER_ENDED' || state === 'PAID';
  const tracker = String(data.tracker || '').trim();
  const orderId = String(data.metadata?.order_id || data.reference || '').trim();
  const amount = data.amount !== undefined && data.amount !== null ? Number(data.amount) : null;
  const currency = String(data.currency || '').toUpperCase();

  logSecurityEvent('SAFEPAY_WEBHOOK_SIGNATURE_VERIFIED', {
    severity: isSuccess ? 'INFO' : 'WARN',
    action: 'SAFEPAY_VERIFIED',
    meta: { tracker, orderId, state },
  });

  return {
    isValid: true,
    isSuccess,
    state,
    tracker,
    orderId,
    amount,
    currency,
    signature: signatureHeader.toLowerCase(),
  };
};

export default {
  makeSafepayOrderRef,
  calculateSafepaySignature,
  createSafepayCheckoutSession,
  verifySafepayRedirect,
  verifySafepayWebhook,
};
