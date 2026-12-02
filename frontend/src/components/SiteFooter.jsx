import React from 'react';
import { ArrowUpRight, Hammer } from 'lucide-react';
import { Link } from 'react-router-dom';

const SiteFooter = () => (
  <footer className="border-t border-stone-200 bg-[#f5f2ec] text-stone-700">
    <div className="mx-auto grid max-w-7xl gap-10 px-6 py-12 md:grid-cols-[1.5fr_1fr_1fr] md:py-14">
      <div>
        <Link to="/" className="inline-flex items-center gap-2 font-display text-xl font-bold tracking-tight text-stone-950">
          <Hammer className="h-6 w-6 text-primary-600" aria-hidden="true" />
          HomeEase
          <span className="rounded-full border border-primary-200 bg-primary-100 px-2 py-0.5 font-sans text-[10px] text-primary-700">AI</span>
        </Link>
        <p className="mt-4 max-w-sm text-sm leading-relaxed text-stone-600">
          Trusted local professionals for the everyday work that makes a house feel like home.
        </p>
      </div>

      <div>
        <h2 className="text-sm font-bold text-stone-950">Explore</h2>
        <div className="mt-4 flex flex-col items-start gap-3 text-sm">
          <Link to="/#services" className="transition-colors hover:text-primary-700">Home services</Link>
          <Link to="/#how-it-works" className="transition-colors hover:text-primary-700">How it works</Link>
          <Link to="/book" className="inline-flex items-center gap-1 transition-colors hover:text-primary-700">
            Book a service <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div>
        <h2 className="text-sm font-bold text-stone-950">Get started</h2>
        <div className="mt-4 flex flex-col items-start gap-3 text-sm">
          <Link to="/register" className="transition-colors hover:text-primary-700">Create an account</Link>
          <Link to="/register?role=provider" className="transition-colors hover:text-primary-700">Join as a professional</Link>
          <Link to="/login" className="transition-colors hover:text-primary-700">Sign in</Link>
        </div>
      </div>
    </div>
    <div className="border-t border-stone-200">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-6 py-5 text-xs text-stone-500 sm:flex-row sm:items-center sm:justify-between">
        <span>© {new Date().getFullYear()} HomeEase. All rights reserved.</span>
        <span>Helping make home care simpler.</span>
      </div>
    </div>
  </footer>
);

export default SiteFooter;
