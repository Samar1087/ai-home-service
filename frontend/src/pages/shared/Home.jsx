import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api.js';
import { serviceImages } from '../../constants/serviceImages.js';
import LoadingIndicator from '../../components/LoadingIndicator.jsx';
import {
  ArrowRight,
  BadgeCheck,
  CarFront,
  CheckCircle2,
  CookingPot,
  Droplets,
  Hammer,
  House,
  LockKeyhole,
  MapPin,
  Paintbrush,
  ShieldCheck,
  Shirt,
  Sparkles,
  Star,
  TreePine,
  Wrench,
  Zap,
} from 'lucide-react';

const Home = () => {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchServices = async () => {
      try {
        const response = await api.get('/services');
        setServices(response.data);
      } catch (error) {
        console.error('Failed to load services:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchServices();
  }, []);

  const getCategoryIcon = (category) => {
    switch (category) {
      case 'electrician':
        return <Zap className="h-6 w-6 text-amber-600" />;
      case 'plumber':
        return <Droplets className="h-6 w-6 text-sky-600" />;
      case 'cleaner':
        return <Sparkles className="h-6 w-6 text-cyan-700" />;
      case 'housekeeper':
        return <House className="h-6 w-6 text-cyan-700" />;
      case 'home_cook':
        return <CookingPot className="h-6 w-6 text-orange-600" />;
      case 'gardener':
        return <TreePine className="h-6 w-6 text-lime-700" />;
      case 'security':
        return <LockKeyhole className="h-6 w-6 text-violet-600" />;
      case 'appliance_repair':
      case 'ac_technician':
        return <Wrench className="h-6 w-6 text-orange-600" />;
      case 'pest_control':
        return <ShieldCheck className="h-6 w-6 text-emerald-600" />;
      case 'mechanic':
        return <CarFront className="h-6 w-6 text-rose-600" />;
      case 'laundry':
        return <Shirt className="h-6 w-6 text-pink-600" />;
      case 'painting':
      case 'painter':
        return <Paintbrush className="h-6 w-6 text-fuchsia-700" />;
      default:
        return <Hammer className="h-6 w-6 text-primary-700" />;
    }
  };

  return (
    <div className="home-page min-h-[calc(100vh-60px)]">
    <div className="max-w-7xl mx-auto px-6 font-sans">
      {/* Hero Section */}
      <section className="relative grid min-h-[550px] items-center gap-12 overflow-hidden py-12 md:grid-cols-2 md:py-20">
        <div className="absolute -left-32 top-12 h-80 w-80 rounded-full bg-orange-400/10 blur-[100px] pointer-events-none" />
        <div className="relative z-10">
          <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary-500/20 bg-primary-100/70 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-primary-700">
            <Sparkles className="h-4 w-4" /> Professional home services
          </span>

          <h1 className="max-w-2xl text-5xl font-extrabold font-display leading-[1.08] tracking-tight text-stone-950 md:text-6xl lg:text-7xl">
            Home services, <span className="text-primary-600">made simple.</span>
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-relaxed text-stone-600">
            From everyday repairs to a little extra care, find trusted local professionals for your home.
          </p>

          <div className="mt-9 flex flex-wrap gap-4">
            <Link
              to="/book"
              className="group inline-flex items-center gap-3 rounded-xl bg-primary-500 px-6 py-4 font-bold text-white shadow-lg shadow-orange-900/15 transition-all hover:-translate-y-0.5 hover:bg-primary-600"
            >
              Find a professional <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link
              to="/register?role=provider"
              className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white/60 px-6 py-4 font-semibold text-stone-900 transition-colors hover:border-stone-400 hover:bg-white"
            >
              Join as a partner
            </Link>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-stone-600">
            <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-700" /> Verified professionals</span>
            <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-700" /> Smart local matching</span>
          </div>

          {!loading && services.length > 0 && (
            <div className="mt-8 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-sm font-medium text-stone-500">Popular:</span>
              {services.slice(0, 4).map((service) => (
                <Link
                  key={service.id}
                  to={`/book/${service.id}`}
                  className="rounded-full border border-stone-300 bg-white/70 px-3.5 py-2 text-xs font-medium text-stone-700 transition-colors hover:border-primary-300 hover:text-primary-700"
                >
                  {service.name}
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="relative mx-auto w-full max-w-xl py-8">
          <div className="absolute inset-8 rounded-full bg-primary-300/20 blur-3xl" />
          <div className="relative h-[360px] overflow-hidden rounded-[2rem] bg-stone-200 shadow-xl shadow-stone-900/10 sm:h-[440px]">
            <img
              src="https://images.unsplash.com/photo-1621905251918-48416bd8575a?auto=format&fit=crop&w=1400&q=90"
              alt="Professional home service technician at work"
              className="h-full w-full object-cover"
              fetchPriority="high"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-stone-950/55 via-stone-950/5 to-transparent" />
            <div className="absolute bottom-6 left-6 right-6 flex items-end justify-between gap-4 sm:bottom-8 sm:left-8 sm:right-8">
              <div className="text-white">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/80">Help around the home</p>
                <p className="mt-2 text-2xl font-bold font-display sm:text-3xl">Local experts. Quality care.</p>
              </div>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary-500 text-white shadow-lg">
                <Wrench className="h-6 w-6" />
              </span>
            </div>
          </div>
          <div className="absolute -bottom-1 -left-2 flex items-center gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 shadow-lg sm:-left-6">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-100 text-primary-700"><BadgeCheck className="h-5 w-5" /></span>
            <span className="text-sm font-semibold text-stone-900">Trusted help, right at home</span>
          </div>
        </div>
      </section>

      {/* Services Section */}
      <section id="services" className="py-16 border-t border-stone-300/80">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12">
          <div>
            <h2 className="text-3xl font-bold font-display text-stone-950">Popular Home Services</h2>
            <p className="text-sm text-stone-600 mt-2">Transparent flat rates, professional service delivery</p>
          </div>
          <Link to="/book" className="text-sm text-primary-700 hover:text-primary-800 font-semibold flex items-center gap-1 mt-4 md:mt-0">
            View all categories <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {loading ? (
          <LoadingIndicator
            label="Finding trusted home services..."
            className="min-h-48 rounded-2xl border border-stone-200 bg-white/70"
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {services.slice(0, 6).map((service) => (
              <Link key={service.id} to={`/book/${service.id}`} className="service-card flex flex-col overflow-hidden rounded-2xl transition-all duration-300 hover:-translate-y-1 hover:border-primary-300 group">
                <div className="relative h-44 overflow-hidden bg-stone-200">
                  <img
                    src={serviceImages[service.category] || serviceImages.cleaner}
                    alt={`${service.name} service`}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-stone-950/35 to-transparent" />
                  <div className="absolute bottom-3 left-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/70 bg-white/90 shadow-sm">
                    {getCategoryIcon(service.category)}
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <h3 className="text-lg font-bold text-stone-950">{service.name}</h3>
                    <ArrowRight className="h-4 w-4 shrink-0 text-primary-700 transition-transform group-hover:translate-x-1" />
                  </div>
                  <p className="mb-4 text-xs leading-relaxed text-stone-600">{service.description}</p>
                  <div className="mt-auto flex items-center justify-between">
                    <span className="text-xs text-stone-500">Starting from</span>
                    <span className="text-md font-bold text-primary-700">Rs. {parseFloat(service.basePrice).toFixed(0)}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {services.some((service) => service.billingPeriod === 'monthly') && (
        <section className="border-t border-stone-300/80 py-16">
          <div className="mb-10 max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-widest text-primary-700">Ongoing household help</span>
            <h2 className="mt-3 font-display text-3xl font-bold text-stone-950">Monthly Home Help</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              Hire trusted help for regular household needs, with a clear monthly starting price and a schedule that suits your home.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
            {services.filter((service) => service.billingPeriod === 'monthly').map((service) => (
              <Link
                key={service.id}
                to={`/book/${service.id}`}
                className="service-card group flex flex-col overflow-hidden rounded-2xl transition-all duration-300 hover:-translate-y-1 hover:border-primary-300"
              >
                <div className="relative h-40 overflow-hidden bg-stone-200">
                  <img
                    src={serviceImages[service.category] || serviceImages.cleaner}
                    alt={`${service.name} service`}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    loading="lazy"
                  />
                  <span className="absolute left-3 top-3 rounded-full border border-white/70 bg-white/90 px-3 py-1 text-xs font-semibold text-primary-700">
                    Monthly
                  </span>
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center gap-2">
                    {getCategoryIcon(service.category)}
                    <h3 className="font-display text-lg font-bold text-stone-950">{service.name}</h3>
                  </div>
                  <p className="mt-2 flex-1 text-xs leading-relaxed text-stone-600">{service.description}</p>
                  <div className="mt-5 flex items-end justify-between gap-3 border-t border-stone-200 pt-4">
                    <span className="text-xs text-stone-500">Starting monthly rate</span>
                    <span className="font-bold text-primary-700">Rs. {parseFloat(service.basePrice).toFixed(0)} / month</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* AI Matching Engine Explanation */}
      <section id="how-it-works" className="py-20 border-t border-stone-300/80 relative">
        <div className="absolute top-1/2 right-10 w-[300px] h-[300px] bg-primary-500/10 rounded-full blur-[80px] pointer-events-none" />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div>
            <span className="text-xs font-bold text-primary-700 uppercase tracking-widest">Under the hood</span>
            <h2 className="text-3xl md:text-4xl font-bold font-display text-stone-950 mt-3">Smart Match AI</h2>
            <p className="text-sm text-stone-600 mt-4 leading-relaxed">
              When you submit a request, our recommendation engine processes multi-variable parameters to automatically select and dispatch the absolute best provider.
            </p>

            <div className="mt-8 space-y-6">
              <div className="flex gap-4">
                <div className="h-10 w-10 flex-shrink-0 rounded-lg bg-primary-100 border border-primary-200 flex items-center justify-center text-primary-700 font-bold">50%</div>
                <div>
                  <h4 className="text-md font-semibold text-stone-900">Distance Scoring</h4>
                  <p className="text-xs text-stone-600 mt-1">Computes real-time GPS coordinates using the Haversine formula to prioritize nearby providers.</p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="h-10 w-10 flex-shrink-0 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-700 font-bold">40%</div>
                <div>
                  <h4 className="text-md font-semibold text-stone-900">Rating Metrics</h4>
                  <p className="text-xs text-stone-600 mt-1">Weights cumulative review ratings (1-5 stars) to guarantee quality professionals.</p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="h-10 w-10 flex-shrink-0 rounded-lg bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-700 font-bold">10%</div>
                <div>
                  <h4 className="text-md font-semibold text-stone-900">Experience Verification</h4>
                  <p className="text-xs text-stone-600 mt-1">Incorporates historical job completeness rates and years of experience.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="ai-demo p-8 rounded-3xl relative overflow-hidden shadow-xl flex flex-col justify-between">
            <h3 className="text-lg font-bold text-stone-950 font-display mb-4">Assigning Best Match...</h3>
            
            <div className="space-y-4">
              {/* Mock visual matching scoring card */}
              <div className="p-4 rounded-xl bg-white border border-primary-200 shadow-sm relative">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-semibold text-stone-900">Muhammad Ali (Electrician)</span>
                  <span className="text-xs px-2.5 py-1 bg-primary-100 text-primary-700 rounded-full font-bold border border-primary-200">98% Match</span>
                </div>
                <div className="mt-3 flex gap-4 text-[11px] text-stone-600">
                  <span className="flex items-center gap-1"><MapPin className="h-3 w-3 text-red-400" /> 1.2 km away</span>
                  <span className="flex items-center gap-1"><Star className="h-3 w-3 text-yellow-500 fill-yellow-500" /> 4.9 Rating</span>
                  <span className="flex items-center gap-1"><Hammer className="h-3 w-3 text-indigo-400" /> 8 yrs Exp</span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 opacity-70">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-semibold text-stone-900">Kamran Khan (Electrician)</span>
                  <span className="text-xs text-stone-600">82% Match</span>
                </div>
                <div className="mt-3 flex gap-4 text-[11px] text-stone-500">
                  <span>3.8 km away</span>
                  <span>4.7 Rating</span>
                  <span>4 yrs Exp</span>
                </div>
              </div>
            </div>

            <div className="mt-8 p-4 rounded-xl bg-primary-100 border border-primary-200 text-xs text-primary-800 leading-relaxed">
              <strong>Algorithm:</strong> Score = (0.50 × Distance) + (0.40 × Rating) + (0.10 × Experience). The provider with the highest score is automatically assigned.
            </div>
          </div>
        </div>
      </section>
    </div>
    </div>
  );
};

export default Home;
