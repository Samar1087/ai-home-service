const allowedGatewayHosts = new Set([
  'sandbox.api.getsafepay.com',
  'api.getsafepay.com',
  'getsafepay.com',
]);

export const redirectToSafepayCheckout = ({ checkoutUrl }) => {
  if (!checkoutUrl || typeof checkoutUrl !== 'string') {
    throw new Error('Safepay checkout URL is missing.');
  }

  const gatewayUrl = new URL(checkoutUrl);
  if (gatewayUrl.protocol !== 'https:' || !allowedGatewayHosts.has(gatewayUrl.hostname)) {
    throw new Error('The Safepay checkout URL is invalid.');
  }

  window.location.assign(gatewayUrl.toString());
};
