import React from 'react';
import { Banknote, Smartphone } from 'lucide-react';

const PaymentMethod = ({ amount, paymentMethod, onChange, disabled = false }) => (
  <div className="rounded-2xl border border-white/10 bg-dark-950/60 p-5">
    <p className="text-xs font-semibold uppercase tracking-widest text-primary-300">Payment summary</p>
    <div className="mt-3 flex items-center justify-between gap-4">
      <span className="text-sm text-dark-300">Amount due</span>
      <span className="text-xl font-bold text-white">
        Rs. {Number(amount || 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </span>
    </div>
    <fieldset className="mt-4 grid gap-3 sm:grid-cols-2" disabled={disabled}>
      <legend className="sr-only">Choose a payment method</legend>
      <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${paymentMethod === 'safepay' ? 'border-primary-400/50 bg-primary-500/10' : 'border-white/10 bg-dark-900/50'}`}>
        <input
          type="radio"
          name="paymentMethod"
          value="safepay"
          checked={paymentMethod === 'safepay'}
          onChange={() => onChange('safepay')}
          className="mt-1 accent-primary-500"
        />
        <Smartphone className="h-5 w-5 shrink-0 text-primary-300" />
        <span>
          <span className="block text-sm font-semibold text-white">Safepay</span>
          <span className="mt-1 block text-xs text-dark-400">Pay securely by card, bank, or mobile wallet via Safepay.</span>
        </span>
      </label>
      <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${paymentMethod === 'cod' ? 'border-primary-400/50 bg-primary-500/10' : 'border-white/10 bg-dark-900/50'}`}>
        <input
          type="radio"
          name="paymentMethod"
          value="cod"
          checked={paymentMethod === 'cod'}
          onChange={() => onChange('cod')}
          className="mt-1 accent-primary-500"
        />
        <Banknote className="h-5 w-5 shrink-0 text-emerald-300" />
        <span>
          <span className="block text-sm font-semibold text-white">Cash on delivery</span>
          <span className="mt-1 block text-xs text-dark-400">Pay the professional after service completion.</span>
        </span>
      </label>
    </fieldset>
  </div>
);

export default PaymentMethod;
