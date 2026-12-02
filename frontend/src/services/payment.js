const allowedGatewayHosts = new Set([
  'sandbox.jazzcash.com.pk',
  'payments.jazzcash.com.pk',
]);

export const submitJazzCashCheckout = ({ postUrl, params }) => {
  const gatewayUrl = new URL(postUrl);
  if (gatewayUrl.protocol !== 'https:' || !allowedGatewayHosts.has(gatewayUrl.hostname)) {
    throw new Error('The JazzCash checkout URL is invalid.');
  }
  if (!params || typeof params !== 'object') {
    throw new Error('JazzCash checkout details are missing.');
  }

  const form = document.createElement('form');
  form.method = 'POST';
  form.action = gatewayUrl.toString();
  form.style.display = 'none';

  Object.entries(params).forEach(([name, value]) => {
    if (value === undefined || value === null) return;
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = String(value);
    form.appendChild(input);
  });

  document.body.appendChild(form);
  form.submit();
};
