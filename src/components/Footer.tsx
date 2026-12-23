import React from 'react';
import type { AppView } from '../../shared/types.ts';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const go = (view: AppView) => {
    onNavigate(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="bg-white border-t border-slate-200 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-8 pb-8 border-b border-slate-200/80">
          <div className="max-w-sm">
            <p className="font-display text-lg font-bold tracking-tight text-slate-900">
              Smart Yatra
            </p>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Public transport tracking platform for real-time government bus locations, route schedules, delay alerts, and destination weather forecasts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => go('home')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => go('track')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
            >
              Track Bus
            </button>
            <button
              type="button"
              onClick={() => go('routes')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
            >
              Routes
            </button>
            <button
              type="button"
              onClick={() => go('admin')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
            >
              Admin Login
            </button>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Smart Yatra Public Transit System. All rights reserved.</p>
          <p>
            Interactive mapping powered by Google Maps Platform · Subject to{' '}
            <a
              href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-slate-700"
            >
              Terms of Service
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
