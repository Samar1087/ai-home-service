import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Calendar, Check, CheckCircle2, Clock, Hammer,
  ImagePlus, MapPin, ShieldCheck, ShoppingCart, Sparkles, Star, Trash2, Users, X,
} from 'lucide-react';
import api from '../../services/api.js';
import LeafletMap from '../../components/LeafletMap.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications } from '../../context/useNotifications.js';
import { serviceImages } from '../../constants/serviceImages.js';
import PaymentMethod from '../../components/PaymentMethod.jsx';
import { redirectToSafepayCheckout } from '../../services/payment.js';

const getPrice = (price) => Number.parseFloat(price || 0).toLocaleString();
const isOptionVisible = (option, values) => !option.visibleWhen?.optionKey
  || values[option.visibleWhen.optionKey] === option.visibleWhen.value;
const isOptionRequired = (option, values) => option.required
  || (Boolean(option.requiredWhen?.optionKey)
    && values[option.requiredWhen.optionKey] === option.requiredWhen.value);
const hasOptionValue = (value) => value !== undefined
  && value !== null
  && value !== ''
  && (!Array.isArray(value) || value.length > 0);

const BookService = () => {
  const { serviceId } = useParams();
  const { user, sendEmailOtp } = useAuth();
  const { notify } = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();
  const pendingBooking = location.state?.pendingBooking;
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [servicesError, setServicesError] = useState('');
  const [scheduledDate, setScheduledDate] = useState(pendingBooking?.scheduledDate || '');
  const [scheduledTime, setScheduledTime] = useState(pendingBooking?.scheduledTime || '');
  const [problemDescription, setProblemDescription] = useState(pendingBooking?.problemDescription || '');
  const [serviceConfiguration, setServiceConfiguration] = useState(null);
  const [configurationError, setConfigurationError] = useState('');
  const [selectedOptions, setSelectedOptions] = useState(pendingBooking?.options || {});
  const [selectedAddOns, setSelectedAddOns] = useState(pendingBooking?.addOns || []);
  const [priceBreakdown, setPriceBreakdown] = useState(null);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingError, setPricingError] = useState('');
  const [address, setAddress] = useState(pendingBooking?.address || user?.address || '');
  const [lat, setLat] = useState(pendingBooking?.lat ?? null);
  const [lng, setLng] = useState(pendingBooking?.lng ?? null);
  const [providers, setProviders] = useState([]);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [providerError, setProviderError] = useState('');
  const [selectedProviderId, setSelectedProviderId] = useState(pendingBooking?.providerId || '');
  const [bookingResult, setBookingResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('safepay');
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [cashOnDeliverySelected, setCashOnDeliverySelected] = useState(false);
  const [problemImages, setProblemImages] = useState([]);
  const [maxDistanceKm, setMaxDistanceKm] = useState(20);
  const [cartItems, setCartItems] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('homeease_cart') || '[]');
    } catch {
      return [];
    }
  });
  const [cartSubmitting, setCartSubmitting] = useState(false);

  const saveCart = (items) => {
    setCartItems(items);
    localStorage.setItem('homeease_cart', JSON.stringify(items));
  };

  const handleProblemImagesChange = (event) => {
    const files = Array.from(event.target.files || []).slice(0, 3 - problemImages.length);
    for (const file of files) {
      if (file.size > 2 * 1024 * 1024) {
        notify({ title: 'Image too large', message: 'Each photo must be 2MB or smaller.', type: 'error' });
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setProblemImages((prev) => (prev.length < 3 ? [...prev, reader.result] : prev));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const selectedService = services.find((service) => service.id === serviceId);
  const isMonthlyService = selectedService?.billingPeriod === 'monthly';
  const visibleOptions = serviceConfiguration?.options?.filter((option) => (
    option.enabled && isOptionVisible(option, selectedOptions)
  )) || [];
  const requiredOptionsComplete = visibleOptions.every((option) => (
    !isOptionRequired(option, selectedOptions) || hasOptionValue(selectedOptions[option.key])
  ));
  const hasLocation = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
    && lat !== null && lng !== null && lat !== '' && lng !== '';

  useEffect(() => {
    const fetchServices = async () => {
      try {
        const response = await api.get('/services');
        setServices(response.data);
      } catch (error) {
        console.error('Failed to load services:', error);
        setServicesError('Services could not be loaded. Please try again.');
      } finally {
        setLoading(false);
      }
    };
    fetchServices();
  }, []);

  useEffect(() => {
    if (!serviceId) {
      setServiceConfiguration(null);
      return undefined;
    }

    let active = true;
    const fetchServiceConfiguration = async () => {
      setServiceConfiguration(null);
      setConfigurationError('');
      setSelectedOptions(pendingBooking?.serviceId === serviceId ? pendingBooking.options || {} : {});
      setSelectedAddOns(pendingBooking?.serviceId === serviceId ? pendingBooking.addOns || [] : []);
      setPriceBreakdown(null);
      try {
        const response = await api.get(`/services/${serviceId}/options`);
        if (active) setServiceConfiguration(response.data);
      } catch (error) {
        console.error('Failed to load service options:', error);
        if (active) setConfigurationError(error.response?.data?.message || 'Service options could not be loaded. Please try again.');
      }
    };

    fetchServiceConfiguration();
    return () => {
      active = false;
    };
  }, [pendingBooking, serviceId]);

  useEffect(() => {
    if (!serviceId || !serviceConfiguration || !requiredOptionsComplete) {
      setPriceBreakdown(null);
      setPricingError('');
      setPricingLoading(false);
      return undefined;
    }

    let active = true;
    const timeoutId = window.setTimeout(async () => {
      setPricingLoading(true);
      setPricingError('');
      try {
        const response = await api.post(`/services/${serviceId}/calculate-price`, {
          options: selectedOptions,
          addOns: selectedAddOns,
        });
        if (active) setPriceBreakdown(response.data);
      } catch (error) {
        console.error('Failed to calculate service price:', error);
        if (active) {
          setPriceBreakdown(null);
          setPricingError(error.response?.data?.message || 'Price could not be calculated. Review your selections.');
        }
      } finally {
        if (active) setPricingLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [requiredOptionsComplete, selectedAddOns, selectedOptions, serviceConfiguration, serviceId]);

  useEffect(() => {
    if (!serviceId || !hasLocation) {
      setProviders([]);
      setProviderError('');
      return undefined;
    }

    let active = true;
    const fetchProviders = async () => {
      setProvidersLoading(true);
      setProviderError('');
      setSelectedProviderId('');
      try {
        const response = await api.get(`/bookings/services/${serviceId}/providers`, {
          params: { lat, lng, maxDistanceKm },
        });
        if (active) setProviders(response.data);
      } catch (error) {
        console.error('Failed to find nearby providers:', error);
        if (active) setProviderError(error.response?.data?.message || 'Nearby providers could not be loaded. Please try again.');
      } finally {
        if (active) setProvidersLoading(false);
      }
    };

    fetchProviders();
    return () => {
      active = false;
    };
  }, [hasLocation, lat, lng, maxDistanceKm, serviceId]);

  useEffect(() => {
    if (serviceId && !loading && !selectedService) {
      navigate('/book', { replace: true });
    }
  }, [loading, navigate, selectedService, serviceId]);

  const handleBook = async (event) => {
    event.preventDefault();
    if (!selectedService) return;
    if (!priceBreakdown || pricingLoading || !requiredOptionsComplete) {
      notify({
        title: 'Complete service options',
        message: 'Select all required service details and wait for the price estimate before booking.',
        type: 'error',
      });
      return;
    }
    if (!hasLocation) {
      notify({
        title: 'Choose a service location',
        message: 'Use your current location or select a precise point on the map before booking.',
        type: 'error',
      });
      return;
    }

    setSubmitting(true);
    const bookingPayload = {
      serviceId: selectedService.id,
      scheduledDate,
      scheduledTime,
      problemDescription,
      problemImages,
      maxDistanceKm,
      options: selectedOptions,
      addOns: selectedAddOns,
      address,
      lat,
      lng,
      ...(selectedProviderId ? { providerId: selectedProviderId } : {}),
    };

    try {
      const response = await api.post('/bookings', bookingPayload);
      setBookingResult(response.data);
      notify({
        title: 'Booking request confirmed',
        message: response.data.message || 'Your service booking has been received.',
        type: 'success',
      });
    } catch (error) {
      if (error.response?.data?.emailVerificationRequired) {
        try {
          await sendEmailOtp(user.email);
          notify({
            title: 'Verify your email',
            message: 'Enter the verification code sent to your email to continue with your service request.',
            type: 'info',
          });
          navigate('/verify-email', {
            state: {
              email: user.email,
              returnTo: location.pathname,
              pendingBooking: bookingPayload,
            },
          });
        } catch (sendError) {
          console.error('Failed to send service-request verification code:', sendError);
          notify({
            title: 'Could not send verification code',
            message: sendError.response?.data?.message || 'Please try again before applying for the service.',
            type: 'error',
          });
        }
        return;
      }

      console.error('Booking failed', error);
      notify({
        title: 'Booking request failed',
        message: error.response?.data?.message || 'Please check your details and try again.',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckout = async () => {
    const bookingId = bookingResult?.booking?.id;
    if (!bookingId) return;

    setPaymentSubmitting(true);
    setPaymentError('');
    try {
      const response = await api.post('/payments', { bookingId, paymentMethod });
      if (paymentMethod === 'safepay') {
        redirectToSafepayCheckout(response.data.checkout);
      } else {
        setCashOnDeliverySelected(true);
        notify({
          title: 'Cash on delivery selected',
          message: 'Your booking remains unpaid until payment is collected after service completion.',
          type: 'success',
        });
      }
    } catch (error) {
      const existingTxnRef = error.response?.data?.txnRefNo;
      if (existingTxnRef) {
        navigate(`/payment/result?txnRefNo=${encodeURIComponent(existingTxnRef)}`);
        return;
      }
      console.error('Payment checkout failed:', error);
      setPaymentError(error.response?.data?.message || error.message || 'Payment checkout could not be started.');
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const updateOptionValue = (optionKey, value) => {
    setPriceBreakdown(null);
    setSelectedOptions((current) => {
      const next = { ...current, [optionKey]: value };
      for (const option of serviceConfiguration?.options || []) {
        if (option.visibleWhen?.optionKey
          && next[option.visibleWhen.optionKey] !== option.visibleWhen.value) {
          delete next[option.key];
        }
      }
      return next;
    });
  };

  const toggleAddOn = (key) => {
    setPriceBreakdown(null);
    setSelectedAddOns((current) => current.includes(key)
      ? current.filter((item) => item !== key)
      : [...current, key]);
  };

  const renderServiceOption = (option) => {
    const value = selectedOptions[option.key];
    const required = isOptionRequired(option, selectedOptions);
    const inputClassName = 'glass-input mt-2 w-full rounded-xl px-4 py-3 text-sm';
    const choices = option.choices || [];

    if (option.type === 'radio' || option.type === 'checkbox') {
      const multipleChoice = option.type === 'checkbox' && choices.length > 0;
      return (
        <fieldset key={option.key} className="space-y-2">
          <legend className="text-sm font-medium text-dark-200">{option.label}{required ? ' *' : ''}</legend>
          {multipleChoice ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {choices.map((choice) => {
                const checked = Array.isArray(value) && value.includes(choice.value);
                return (
                  <label key={choice.value} className="flex items-center gap-3 rounded-xl border border-white/10 bg-dark-900/50 px-4 py-3 text-sm text-dark-200">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        const values = Array.isArray(value) ? value : [];
                        updateOptionValue(option.key, checked
                          ? values.filter((item) => item !== choice.value)
                          : [...values, choice.value]);
                      }}
                      className="accent-primary-500"
                    />
                    {choice.label}
                  </label>
                );
              })}
            </div>
          ) : option.type === 'radio' ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {choices.map((choice) => (
                <label key={choice.value} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm ${value === choice.value ? 'border-primary-400/50 bg-primary-500/10 text-white' : 'border-white/10 bg-dark-900/50 text-dark-200'}`}>
                  <input
                    type="radio"
                    name={option.key}
                    value={choice.value}
                    checked={value === choice.value}
                    onChange={() => updateOptionValue(option.key, choice.value)}
                    className="accent-primary-500"
                  />
                  {choice.label}
                </label>
              ))}
            </div>
          ) : (
            <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-dark-900/50 px-4 py-3 text-sm text-dark-200">
              <input
                type="checkbox"
                checked={Boolean(value)}
                onChange={(event) => updateOptionValue(option.key, event.target.checked)}
                className="accent-primary-500"
              />
              {option.placeholder || 'Yes'}
            </label>
          )}
        </fieldset>
      );
    }

    if (option.type === 'select') {
      return (
        <label key={option.key} className="block text-sm font-medium text-dark-200">
          {option.label}{required ? ' *' : ''}
          <select required={required} value={value ?? ''} onChange={(event) => updateOptionValue(option.key, event.target.value)} className={inputClassName}>
            <option value="">Choose an option</option>
            {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select>
        </label>
      );
    }

    if (option.type === 'textarea') {
      return (
        <label key={option.key} className="block text-sm font-medium text-dark-200">
          {option.label}{required ? ' *' : ''}
          <textarea required={required} maxLength={1000} value={value ?? ''} onChange={(event) => updateOptionValue(option.key, event.target.value)} placeholder={option.placeholder} rows={3} className={inputClassName} />
        </label>
      );
    }

    const inputType = ['number', 'area', 'date', 'time'].includes(option.type)
      ? (option.type === 'area' ? 'number' : option.type)
      : 'text';
    return (
      <label key={option.key} className="block text-sm font-medium text-dark-200">
        {option.label}{required ? ' *' : ''}{option.unit ? ` (${option.unit})` : ''}
        <input
          required={required}
          type={inputType}
          min={option.min ?? undefined}
          max={option.max ?? undefined}
          step={option.step || (['number', 'area'].includes(option.type) ? 'any' : undefined)}
          maxLength={['text', 'textarea'].includes(option.type) ? 1000 : undefined}
          value={value ?? ''}
          onChange={(event) => updateOptionValue(option.key, event.target.value)}
          placeholder={option.placeholder}
          className={inputClassName}
        />
      </label>
    );
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-primary-500" />
      </div>
    );
  }

  if (!serviceId) {
    return (
      <div className="home-page mx-auto max-w-7xl px-5 pb-20 pt-8 sm:px-8">
        <div className="mb-10 max-w-3xl">
          <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-500/20 bg-primary-100/70 px-3 py-1.5 text-xs font-semibold text-primary-700">
            <Sparkles className="h-4 w-4" /> Trusted help for your home
          </span>
          <h1 className="font-display text-4xl font-bold tracking-tight text-stone-950 sm:text-5xl">What can we help you with?</h1>
          <p className="mt-4 text-base leading-relaxed text-stone-600">Choose a service to see the full details, compare nearby professionals, and schedule a visit that works for you.</p>
        </div>
        {servicesError ? (
          <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-5 text-sm text-red-800">{servicesError}</div>
        ) : services.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white/80 p-8 text-center text-stone-600">No services are available right now.</div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {services.map((service) => (
              <button
                key={service.id}
                type="button"
                onClick={() => navigate(`/book/${service.id}`)}
                className="service-card group overflow-hidden rounded-3xl text-left transition-all hover:-translate-y-1 hover:border-primary-300"
              >
                <div className="relative h-44 overflow-hidden bg-stone-200">
                  <img
                    src={serviceImages[service.category] || serviceImages.cleaner}
                    alt={`${service.name} service`}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-stone-950/55 via-stone-950/5 to-transparent" />
                  <span className="absolute bottom-4 left-4 rounded-full border border-white/30 bg-stone-950/35 px-3 py-1 text-xs font-medium capitalize text-white backdrop-blur-sm">{service.category?.replaceAll('_', ' ')}</span>
                </div>
                <div className="p-6">
                  <h2 className="font-display text-xl font-bold text-stone-950">{service.name}</h2>
                  <p className="mt-2 min-h-12 text-sm leading-relaxed text-stone-600">{service.description}</p>
                  <div className="mt-6 flex items-center justify-between border-t border-stone-200 pt-4">
                    <div>
                      <span className="block text-[11px] uppercase tracking-wider text-stone-500">Starting from</span>
                      <span className="mt-1 block font-semibold text-primary-700">
                        Rs. {getPrice(service.basePrice)}{service.billingPeriod === 'monthly' ? ' / month' : ''}
                      </span>
                    </div>
                    <span className="flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white transition group-hover:bg-primary-500">
                      Book now <ArrowRight className="h-4 w-4" />
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!selectedService) return null;

  if (bookingResult) {
    const booking = bookingResult.booking;
    const provider = booking?.Provider;
    const quotePending = booking?.quoteRequired && booking.quoteStatus !== 'approved';
    return (
      <div className="mx-auto max-w-4xl px-5 pb-20 pt-8 sm:px-8">
        <div className="glass-panel rounded-3xl border border-white/10 p-7 shadow-2xl sm:p-10">
          <div className="text-center">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-emerald-400/20 bg-emerald-400/10 text-emerald-300"><Check className="h-8 w-8" /></span>
            <h1 className="mt-5 font-display text-3xl font-bold text-white">Your request is in</h1>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-dark-300">{bookingResult.message}</p>
          </div>
          <div className="mt-8 rounded-2xl border border-white/10 bg-dark-950/60 p-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary-300">Booking summary</p>
            <h2 className="mt-2 text-lg font-bold text-white">{selectedService.name}</h2>
            <p className="mt-1 text-sm text-dark-300">
              {address} · {isMonthlyService ? 'Starts' : 'Scheduled'} {scheduledDate} at {scheduledTime}
              {isMonthlyService ? ' · Monthly service' : ''}
            </p>
            <div className="mt-4 space-y-2 border-t border-white/10 pt-4 text-sm">
              {booking?.optionSnapshot?.map((item) => (
                <p key={item.key} className="text-dark-200"><span className="text-dark-400">{item.label}:</span> {Array.isArray(item.displayValue) ? item.displayValue.join(', ') : item.displayValue}</p>
              ))}
              {booking?.selectedAddOns?.map((item) => <p key={item.key} className="text-dark-200"><span className="text-dark-400">Add-on:</span> {item.label}</p>)}
              <p className="pt-2 font-semibold text-primary-200">
                {quotePending ? 'Estimated total' : 'Total'}: Rs. {getPrice(booking?.estimatedAmount ?? booking?.Service?.basePrice ?? selectedService.basePrice)}
              </p>
              {quotePending && <p className="text-xs text-amber-200">This service needs a custom quote. Your provider will send the final price for your approval before payment.</p>}
            </div>
          </div>
          {!quotePending && (
            <div className="mt-5">
            <PaymentMethod
              amount={booking?.estimatedAmount ?? booking?.Service?.basePrice ?? selectedService.basePrice}
              paymentMethod={paymentMethod}
              onChange={setPaymentMethod}
              disabled={paymentSubmitting || cashOnDeliverySelected}
            />
            {paymentError && <p role="alert" className="mt-3 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{paymentError}</p>}
            {cashOnDeliverySelected ? (
              <p role="status" className="mt-3 rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-200">
                Cash on delivery is selected. Your booking is still unpaid.
              </p>
            ) : (
              <button
                type="button"
                onClick={handleCheckout}
                disabled={paymentSubmitting}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-primary-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {paymentSubmitting ? 'Preparing checkout...' : paymentMethod === 'safepay' ? 'Continue to Safepay' : 'Confirm cash on delivery'}
                {!paymentSubmitting && <ArrowRight className="h-4 w-4" />}
              </button>
            )}
            </div>
          )}
          {provider ? (
            <div className="mt-5 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">{selectedProviderId ? 'Your chosen professional' : 'Recommended professional'}</p>
                  <h2 className="mt-2 text-xl font-bold text-white">{provider.name}</h2>
                  <p className="mt-1 text-sm text-dark-300">{provider.experience || 0} years of experience · {provider.phone || 'Contact details available after confirmation'}</p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-dark-950 px-3 py-1.5 text-sm font-semibold text-amber-300"><Star className="h-4 w-4 fill-current" /> {provider.rating || 'New'}</span>
              </div>
            </div>
          ) : (
            <div className="mt-5 rounded-2xl border border-amber-400/20 bg-amber-400/5 p-5 text-sm leading-relaxed text-amber-200">We received your request and will notify you when a nearby professional becomes available.</div>
          )}
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to={user?.role === 'admin' ? '/admin' : '/history'} className="flex flex-1 items-center justify-center rounded-xl border border-white/10 bg-dark-900 px-5 py-3 text-sm font-semibold text-white hover:bg-dark-800">
              {user?.role === 'admin' ? 'Return to admin dashboard' : 'View my bookings'}
            </Link>
            <Link to="/book" className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-500">Book another service <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
      </div>
    );
  }

  const handleAddToCart = () => {
    if (!selectedService || !priceBreakdown) return;
    const item = {
      cartId: `${selectedService.id}-${Date.now()}`,
      serviceId: selectedService.id,
      serviceName: selectedService.name,
      estimatedAmount: priceBreakdown.estimatedAmount,
      options: selectedOptions,
      addOns: selectedAddOns,
      problemDescription,
      scheduledDate,
      scheduledTime,
      maxDistanceKm,
      ...(selectedProviderId ? { providerId: selectedProviderId } : {}),
    };
    saveCart([...cartItems, item]);
    notify({ title: 'Added to cart', message: `${selectedService.name} added to your multi-service cart.`, type: 'success' });
  };

  const handleCheckoutCart = async () => {
    if (cartItems.length === 0 || !hasLocation || !address.trim()) {
      notify({ title: 'Location required', message: 'Set your address and map location before checking out your cart.', type: 'error' });
      return;
    }
    setCartSubmitting(true);
    try {
      const response = await api.post('/bookings/batch', {
        items: cartItems,
        scheduledDate: scheduledDate || cartItems[0].scheduledDate,
        scheduledTime: scheduledTime || cartItems[0].scheduledTime,
        address,
        lat,
        lng,
      });
      saveCart([]);
      notify({ title: 'Cart booked!', message: response.data.message, type: 'success' });
      navigate('/history');
    } catch (error) {
      notify({ title: 'Cart checkout failed', message: error.response?.data?.message || 'Unable to book cart items.', type: 'error' });
    } finally {
      setCartSubmitting(false);
    }
  };

  const today = new Date();
  const minimumDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  return (
    <div className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link to="/book" className="inline-flex items-center gap-2 text-sm font-medium text-dark-300 transition hover:text-white"><ArrowLeft className="h-4 w-4" /> All services</Link>
        {cartItems.length > 0 && (
          <div className="flex items-center gap-3 rounded-xl border border-primary-500/30 bg-primary-500/10 px-4 py-2 text-xs text-primary-200">
            <ShoppingCart className="h-4 w-4" />
            <span><strong>{cartItems.length}</strong> service{cartItems.length === 1 ? '' : 's'} in cart</span>
            <button type="button" onClick={() => saveCart([])} className="text-red-300 hover:underline ml-2">Clear</button>
          </div>
        )}
      </div>

      {user && user.role !== 'admin' && !user.isEmailVerified && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-5 py-3 text-xs text-amber-200">
          <span>Your email address is not verified yet. Verify your email before submitting a booking request.</span>
          <button
            type="button"
            onClick={async () => {
              try {
                await sendEmailOtp(user.email);
                navigate('/verify-email', { state: { email: user.email, returnTo: location.pathname } });
              } catch {
                navigate('/verify-email', { state: { email: user.email, returnTo: location.pathname } });
              }
            }}
            className="rounded-lg bg-amber-500 px-3 py-1.5 font-bold text-dark-950 hover:bg-amber-400"
          >
            Verify Email Now
          </button>
        </div>
      )}
      <div className="mt-6 overflow-hidden rounded-3xl border border-white/10 bg-dark-900/70">
        <div className="relative overflow-hidden bg-gradient-to-r from-blue-950 via-indigo-950 to-dark-900 px-6 py-8 sm:px-10 sm:py-10">
          <div className="absolute -right-12 -top-24 h-72 w-72 rounded-full bg-primary-500/10 blur-3xl" />
          <div className="relative flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/15 px-3 py-1.5 text-xs font-semibold capitalize text-primary-200"><ShieldCheck className="h-4 w-4" /> Verified local professionals</span>
              <h1 className="mt-4 font-display text-3xl font-bold text-white sm:text-4xl">{selectedService.name}</h1>
              <p className="mt-3 text-sm leading-relaxed text-blue-100/75 sm:text-base">{selectedService.description}</p>
            </div>
            <div className="shrink-0 rounded-2xl border border-white/15 bg-black/20 px-5 py-4">
              <span className="text-xs text-blue-100/70">{isMonthlyService ? 'Monthly rate from' : 'Service price from'}</span>
              <span className="mt-1 block text-2xl font-bold text-white">Rs. {getPrice(selectedService.basePrice)}</span>
            </div>
          </div>
        </div>

        <form onSubmit={handleBook} className="grid gap-8 p-5 sm:p-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,0.9fr)]">
          <div className="space-y-8">
            <div>
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-500/15 font-bold text-primary-300">1</span>
                <div><h2 className="font-display text-lg font-bold text-white">Tell us what you need</h2><p className="text-xs text-dark-400">Add details so your professional can arrive prepared.</p></div>
              </div>
              <label htmlFor="problem-description" className="mb-2 block text-sm font-medium text-dark-200">Describe the job</label>
              <textarea id="problem-description" required value={problemDescription} onChange={(event) => setProblemDescription(event.target.value)} placeholder={isMonthlyService ? 'Tell us your household needs, preferred days per week, and hours per day...' : 'What needs attention? Include any helpful details about the issue...'} rows={4} className="glass-input w-full rounded-xl px-4 py-3 text-sm" />
              <div className="mt-4">
                <label className="mb-2 block text-xs font-medium text-dark-300">Attach problem photos (optional, up to 3 images, max 2MB each)</label>
                <div className="flex flex-wrap items-center gap-3">
                  {problemImages.length < 3 && (
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-white/20 bg-dark-950/60 px-4 py-2.5 text-xs font-semibold text-dark-200 hover:border-primary-400 hover:text-white">
                      <ImagePlus className="h-4 w-4 text-primary-400" /> Add Photo
                      <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={handleProblemImagesChange} />
                    </label>
                  )}
                  {problemImages.map((img, idx) => (
                    <div key={idx} className="relative">
                      <img src={img} alt={`Problem ${idx + 1}`} className="h-16 w-16 rounded-xl object-cover border border-white/10" />
                      <button
                        type="button"
                        onClick={() => setProblemImages((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute -right-1.5 -top-1.5 rounded-full bg-red-600 p-0.5 text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-6 space-y-5">
                <div>
                  <h3 className="font-semibold text-white">Service details</h3>
                  <p className="mt-1 text-xs text-dark-400">Options and requirements for {selectedService.name.toLowerCase()}.</p>
                </div>
                {configurationError ? (
                  <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-200">{configurationError}</p>
                ) : !serviceConfiguration ? (
                  <div className="flex items-center gap-3 text-sm text-dark-300"><span className="h-4 w-4 animate-spin rounded-full border-b-2 border-primary-400" /> Loading service options...</div>
                ) : visibleOptions.length ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {visibleOptions.map(renderServiceOption)}
                  </div>
                ) : (
                  <p className="text-sm text-dark-300">No extra service options are required.</p>
                )}
                {serviceConfiguration?.addOns?.length > 0 && (
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium text-dark-200">Additional services</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {serviceConfiguration.addOns.map((item) => (
                        <label key={item.key} className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-dark-900/50 px-4 py-3">
                          <input type="checkbox" checked={selectedAddOns.includes(item.key)} onChange={() => toggleAddOn(item.key)} className="mt-1 accent-primary-500" />
                          <span className="flex-1">
                            <span className="block text-sm font-medium text-white">{item.label}</span>
                            {item.description && <span className="mt-1 block text-xs text-dark-400">{item.description}</span>}
                          </span>
                          <span className="text-xs font-semibold text-primary-200">+ Rs. {getPrice(item.price)}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                {pricingError && <p role="alert" className="text-sm text-red-300">{pricingError}</p>}
              </div>
            </div>

            <div>
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-500/15 font-bold text-primary-300">2</span>
                <div>
                  <h2 className="font-display text-lg font-bold text-white">{isMonthlyService ? 'Choose a start date' : 'Choose a time'}</h2>
                  <p className="text-xs text-dark-400">
                    {isMonthlyService
                      ? 'Choose when your one-month service should begin, then include your preferred weekly schedule in the job details.'
                      : 'Select when you would like the service.'}
                  </p>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-dark-200">{isMonthlyService ? 'Start date' : 'Date'}
                  <span className="relative mt-2 block"><Calendar className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-400" /><input type="date" required min={minimumDate} value={scheduledDate} onChange={(event) => setScheduledDate(event.target.value)} className="glass-input w-full rounded-xl py-3 pl-10 pr-3 text-sm" /></span>
                </label>
                <label className="block text-sm font-medium text-dark-200">{isMonthlyService ? 'Preferred daily start time' : 'Preferred time'}
                  <span className="relative mt-2 block"><Clock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-400" /><input type="time" required value={scheduledTime} onChange={(event) => setScheduledTime(event.target.value)} className="glass-input w-full rounded-xl py-3 pl-10 pr-3 text-sm" /></span>
                </label>
              </div>
            </div>

            <div>
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-500/15 font-bold text-primary-300">3</span>
                <div><h2 className="font-display text-lg font-bold text-white">Where should we come?</h2><p className="text-xs text-dark-400">Set the exact service address and map pin.</p></div>
              </div>
              <label htmlFor="service-address" className="mb-2 block text-sm font-medium text-dark-200">Service address</label>
              <div className="relative mb-4">
                <MapPin className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-400" />
                <input id="service-address" type="text" required value={address} onChange={(event) => setAddress(event.target.value)} placeholder="House number, street, area..." className="glass-input w-full rounded-xl py-3 pl-10 pr-4 text-sm" />
              </div>
              <div className="h-80 overflow-hidden rounded-2xl"><LeafletMap lat={lat} lng={lng} onChange={(newLat, newLng, selectedAddress) => { setLat(newLat); setLng(newLng); if (selectedAddress) setAddress(selectedAddress); }} /></div>
            </div>

            <div>
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-500/15 font-bold text-primary-300">4</span>
                <div><h2 className="font-display text-lg font-bold text-white">Choose your professional</h2><p className="text-xs text-dark-400">Select someone nearby, or let us match the best fit.</p></div>
              </div>
              {hasLocation && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-dark-950/50 px-4 py-2.5 text-xs">
                  <label htmlFor="distance-radius" className="font-medium text-dark-200">Search radius: <strong className="text-primary-300">{maxDistanceKm} km</strong></label>
                  <input
                    id="distance-radius"
                    type="range"
                    min="5"
                    max="60"
                    step="5"
                    value={maxDistanceKm}
                    onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
                    className="w-40 accent-primary-500"
                  />
                </div>
              )}
              {!hasLocation ? (
                <div className="flex items-center gap-3 rounded-2xl border border-dashed border-white/10 bg-dark-900/40 p-5 text-sm text-dark-300"><MapPin className="h-5 w-5 shrink-0 text-primary-300" /> Choose your service location on the map to see professionals near you.</div>
              ) : (
                <>
                  <button type="button" onClick={() => setSelectedProviderId('')} className={`mb-4 flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition ${!selectedProviderId ? 'border-primary-400/40 bg-primary-400/10' : 'border-white/10 bg-dark-900/50 hover:border-white/20'}`}>
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-500/15 text-primary-300"><Sparkles className="h-5 w-5" /></span>
                    <span className="min-w-0 flex-1"><span className="block font-semibold text-white">Find the best match for me</span><span className="mt-1 block text-xs text-dark-300">Our matching system recommends a suitable available professional.</span></span>
                    {!selectedProviderId && <CheckCircle2 className="h-5 w-5 shrink-0 text-primary-300" />}
                  </button>
                  {providersLoading ? (
                    <div className="flex items-center justify-center gap-3 rounded-2xl border border-white/10 bg-dark-900/40 p-8 text-sm text-dark-300"><span className="h-5 w-5 animate-spin rounded-full border-b-2 border-primary-400" /> Finding nearby professionals...</div>
                  ) : providerError ? (
                    <div role="alert" className="rounded-2xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-200">{providerError}</div>
                  ) : providers.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-dark-900/40 p-5 text-sm leading-relaxed text-dark-300">No available professionals for this service are within 20 km right now. You can still submit the request and we will notify you when someone is available.</div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {providers.map((provider) => (
                        <button key={provider.id} type="button" onClick={() => setSelectedProviderId(provider.id)} className={`rounded-2xl border p-4 text-left transition ${selectedProviderId === provider.id ? 'border-primary-400/40 bg-primary-400/10' : 'border-white/10 bg-dark-900/50 hover:border-white/20'}`}>
                          <div className="flex items-start justify-between gap-3">
                            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-dark-800 text-lg font-bold text-primary-200">{provider.name?.charAt(0)?.toUpperCase()}</span>
                            {selectedProviderId === provider.id && <CheckCircle2 className="h-5 w-5 text-primary-300" />}
                          </div>
                          <h3 className="mt-3 font-semibold text-white">{provider.name}</h3>
                          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-dark-300">
                            <span className="inline-flex items-center gap-1 text-amber-300"><Star className="h-3.5 w-3.5 fill-current" /> {provider.rating}</span>
                            <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {provider.experience || 0} yrs</span>
                            <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {provider.distance} km away</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <aside className="lg:sticky lg:top-28 lg:self-start">
            <div className="rounded-3xl border border-white/10 bg-dark-900/80 p-6 shadow-xl">
              <h2 className="font-display text-lg font-bold text-white">Your booking</h2>
              <div className="mt-5 flex items-start gap-4 border-b border-white/5 pb-5">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-500/15 text-primary-300"><Hammer className="h-6 w-6" /></span>
                <div><p className="font-semibold text-white">{selectedService.name}</p><p className="mt-1 text-xs capitalize text-dark-400">{selectedService.category?.replaceAll('_', ' ')}</p></div>
              </div>
              <div className="space-y-3 border-b border-white/5 py-5 text-sm">
                <div className="flex justify-between gap-4 text-dark-300"><span>Professional</span><span className="text-right font-medium text-white">{selectedProviderId ? providers.find((item) => item.id === selectedProviderId)?.name : 'Best available match'}</span></div>
                <div className="flex justify-between gap-4 text-dark-300"><span>{isMonthlyService ? 'Service starts' : 'Appointment'}</span><span className="text-right text-white">{scheduledDate && scheduledTime ? `${scheduledDate} · ${scheduledTime}` : isMonthlyService ? 'Choose start date & time' : 'Choose date & time'}</span></div>
              </div>
                <div className="space-y-2 border-b border-white/5 py-4 text-sm">
                  {pricingLoading ? (
                    <p className="text-dark-300">Calculating estimate...</p>
                  ) : priceBreakdown ? (
                    <>
                      <div className="flex justify-between gap-3 text-dark-300"><span>Estimated labor</span><span>Rs. {getPrice(priceBreakdown.priceBreakdown.labor)}</span></div>
                      <div className="flex justify-between gap-3 text-dark-300"><span>Materials</span><span>Rs. {getPrice(priceBreakdown.priceBreakdown.materials)}</span></div>
                      {priceBreakdown.priceBreakdown.addOns.map((item) => (
                        <div key={item.key} className="flex justify-between gap-3 text-dark-300"><span>{item.label}</span><span>Rs. {getPrice(item.amount)}</span></div>
                      ))}
                      <div className="flex justify-between gap-3 pt-2 font-bold text-white">
                        <span>{priceBreakdown.quoteRequired ? 'Estimated total' : 'Total estimated price'}</span>
                        <span>Rs. {getPrice(priceBreakdown.estimatedAmount)}</span>
                      </div>
                      {priceBreakdown.quoteRequired && <p className="pt-1 text-xs text-amber-200">A provider will send the final quote for your approval before payment.</p>}
                    </>
                  ) : (
                    <p className="text-xs text-dark-400">{pricingError || (requiredOptionsComplete ? 'Select your service options to calculate a price.' : 'Complete the required service details to see your price.')}</p>
                  )}
                </div>
              <p className="py-4 text-xs leading-relaxed text-dark-400">
                  {priceBreakdown?.quoteRequired
                    ? 'This is an estimate only. Payment becomes available after you approve your provider’s quote.'
                    : 'The price is calculated from your selections. Your provider will confirm the work before starting.'}
              </p>
                <button type="submit" disabled={submitting || !priceBreakdown || pricingLoading || !requiredOptionsComplete || !scheduledDate || !scheduledTime || !problemDescription.trim() || !address.trim() || !hasLocation} className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-600 to-primary-700 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-primary-950/30 transition hover:from-primary-500 hover:to-primary-600 disabled:cursor-not-allowed disabled:opacity-50">
                {submitting ? 'Sending request...' : 'Confirm service request'} {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={!priceBreakdown || pricingLoading || !requiredOptionsComplete || !scheduledDate || !scheduledTime || !problemDescription.trim()}
                className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-dark-950 px-4 py-2.5 text-xs font-semibold text-dark-200 hover:bg-dark-800 disabled:opacity-40"
              >
                <ShoppingCart className="h-4 w-4" /> Add to Multi-Service Cart
              </button>
              {cartItems.length > 0 && (
                <div className="mt-4 space-y-2 rounded-2xl border border-primary-500/20 bg-primary-500/5 p-3">
                  <p className="text-xs font-semibold text-primary-200">Cart ({cartItems.length})</p>
                  {cartItems.map((item) => (
                    <div key={item.cartId} className="flex items-center justify-between text-[11px] text-dark-300">
                      <span className="truncate">{item.serviceName}</span>
                      <button type="button" onClick={() => saveCart(cartItems.filter((c) => c.cartId !== item.cartId))} className="text-red-400 hover:text-red-300"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={handleCheckoutCart}
                    disabled={cartSubmitting || !hasLocation || !address.trim()}
                    className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {cartSubmitting ? 'Booking Cart...' : `Book All (${cartItems.length})`}
                  </button>
                </div>
              )}
                <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-dark-400"><ShieldCheck className="h-4 w-4 text-emerald-400" /> Booking prices are verified by the server</div>
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
};

export default BookService;
