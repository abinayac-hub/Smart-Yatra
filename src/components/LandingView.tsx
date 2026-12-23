import React, { useState } from 'react';
import {
  ArrowRight,
  AlertTriangle,
  Bus as BusIcon,
  CheckCircle2,
  Clock,
  CloudSun,
  MapPin,
  Search,
} from 'lucide-react';
import type { Bus, BusRoute, DelayAlert } from '../../shared/types.ts';
import { formatDuration, formatRelativeTime, getStatusTextClass } from '../utils/format.ts';

interface LandingViewProps {
  routes: BusRoute[];
  buses: Bus[];
  alerts: DelayAlert[];
  stats: {
    activeBuses: number;
    totalRoutes: number;
    onTimePct: number;
    activeAlerts: number;
    delayedBuses: number;
  };
  onTrackBus: (busNumber: string) => void;
  onViewRoutes: () => void;
}

const HERO_IMAGE = '/src/assets/images/hero_smart_yatra_bus_1797922049501.jpg';
const STATION_IMAGE = '/src/assets/images/station_hub_card_1797922050003.jpg';
const HIGHWAY_IMAGE = '/src/assets/images/highway_express_card_1797922050231.jpg';
const WEATHER_IMAGE = '/src/assets/images/route_weather_card_1797922049995.jpg';

function ImageFrame({
  src,
  alt,
  className,
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-blue-50 to-slate-200 text-slate-600 p-6 ${className ?? ''}`}
      >
        <BusIcon className="w-8 h-8 text-[#1E40AF] mb-2" />
        <p className="text-sm font-medium text-center">{fallbackTitle}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function LandingView({
  routes,
  buses,
  alerts,
  stats,
  onTrackBus,
  onViewRoutes,
}: LandingViewProps) {
  const [query, setQuery] = useState('');
  const [searchError, setSearchError] = useState('');

  const activeAlerts = alerts.filter((a) => a.active).slice(0, 3);
  const sampleBuses = buses.slice(0, 4);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim();
    if (!cleaned) {
      setSearchError('Enter a government bus number (for example KA-01-G-1042).');
      return;
    }
    setSearchError('');
    onTrackBus(cleaned);
  };

  return (
    <div className="bg-[#F8FAFC]">
      {/* Hero Section: Balanced 2-Column Split */}
      <section className="bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Copy + Search Focal Anchor */}
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-[#1E40AF] mb-4">
                State Public Transport Network
              </p>

              <h1
                className="font-display font-bold tracking-tight text-slate-900 leading-[1.08] text-balance"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)' }}
              >
                Your journey, made simpler
              </h1>

              <p className="mt-4 font-display text-xl sm:text-2xl font-semibold text-slate-700 tracking-tight">
                Travel smarter. Reach on time.
              </p>

              <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-[54ch]">
                Find government buses, check routes and departure times, and follow your bus journey in one simple place.
              </p>

              {/* Quick Bus Number Lookup Form */}
              <form
                onSubmit={handleSubmit}
                className="mt-8 w-full max-w-xl"
                noValidate
              >
                <label
                  htmlFor="hero-bus-search"
                  className="block text-xs font-medium text-slate-600 mb-2"
                >
                  Enter bus number for live GPS location and destination weather
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="hero-bus-search"
                      type="text"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        if (searchError) setSearchError('');
                      }}
                      placeholder="e.g. KA-01-G-1042"
                      className="w-full h-12 pl-10 pr-4 bg-[#F8FAFC] border border-slate-300 rounded-lg text-sm font-mono uppercase tracking-wide text-slate-900 placeholder:normal-case placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#1E40AF] focus:bg-white transition-colors"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-12 px-6 bg-[#1E40AF] hover:bg-[#1D358F] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Track Bus</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
                {searchError && (
                  <p className="mt-2 text-xs text-[#B91C1C]" role="alert">
                    {searchError}
                  </p>
                )}

                {/* Quick active bus selector row */}
                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
                  <span className="text-slate-500">Active now:</span>
                  {sampleBuses.map((bus, idx) => (
                    <React.Fragment key={bus.busNumber}>
                      <button
                        type="button"
                        onClick={() => onTrackBus(bus.busNumber)}
                        className="font-mono font-medium text-slate-700 hover:text-[#1E40AF] underline decoration-slate-300 hover:decoration-[#1E40AF] underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {bus.busNumber}
                      </button>
                      {idx < sampleBuses.length - 1 && (
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </form>
            </div>

            {/* Right Dominant Photographic Anchor */}
            <div className="lg:col-span-6 flex">
              <div className="relative w-full overflow-hidden rounded-2xl border border-slate-200 min-h-[280px] sm:min-h-[360px] lg:min-h-[420px]">
                <ImageFrame
                  src={HERO_IMAGE}
                  alt="Modern electric government transit bus traveling along a sunlit city avenue"
                  fallbackTitle="Smart Yatra Electric Transit Fleet"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/75 via-[#0F172A]/15 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                  <p className="text-xs font-medium text-blue-100">
                    Real-time GPS & destination forecasts
                  </p>
                  <p className="mt-1 font-display text-lg font-semibold leading-snug">
                    Live corridor tracking across state express and electric city fleets.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-Column Operational Metrics Strip */}
          <div className="mt-12 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="text-xs font-medium text-slate-500">Active Fleet Online</p>
              <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
                {stats.activeBuses}
              </p>
              <p className="mt-1 text-xs text-slate-500">Transmitting live GPS coordinates</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Verified Corridors</p>
              <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
                {stats.totalRoutes}
              </p>
              <p className="mt-1 text-xs text-slate-500">Express, AC & shuttle routes</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">On-Time Performance</p>
              <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
                {stats.onTimePct}%
              </p>
              <p className="mt-1 text-xs text-slate-500">Across currently operating trips</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Active Delay Alerts</p>
              <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
                {stats.activeAlerts}
              </p>
              <p className="mt-1 text-xs text-slate-500">Live control room advisories</p>
            </div>
          </div>
        </div>
      </section>

      {/* Active Delay Advisories (only when present) */}
      {activeAlerts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                Active Service Advisories
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Real-time delay notifications pushed directly from regional transit control rooms.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onTrackBus(activeAlerts[0].busNumber)}
              className="text-sm font-medium text-[#1E40AF] hover:text-[#1D358F] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <span>Inspect on map</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {activeAlerts.map((alert) => (
              <div
                key={alert.id}
                className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1 font-medium text-[#B91C1C]">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {alert.severity === 'critical' ? 'Critical Advisory' : 'Delay Notice'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-medium text-slate-800">{alert.busNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span>{alert.routeCode}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatRelativeTime(alert.createdAtIso)}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{alert.title}</p>
                  <p className="text-sm text-slate-600 max-w-3xl">{alert.message}</p>
                </div>

                <button
                  type="button"
                  onClick={() => onTrackBus(alert.busNumber)}
                  className="px-4 py-2 border border-slate-300 hover:border-slate-900 text-slate-900 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-center"
                >
                  Track {alert.busNumber}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Asymmetric Capabilities Bento Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="max-w-2xl mb-10">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
            Built for daily commuters and intercity passengers
          </h2>
          <p className="mt-3 text-base text-slate-600 leading-relaxed">
            Every essential detail for public bus travel—live coordinates, platform stops, delay warnings, and arrival weather—organized cleanly before you leave home.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Wide Primary Card */}
          <article className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="h-60 sm:h-72 overflow-hidden bg-slate-100">
              <ImageFrame
                src={STATION_IMAGE}
                alt="Modern public transit bus terminal hub with organized electric buses"
                fallbackTitle="Live GPS Bus Tracking"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 flex-1 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-[#1E40AF]">01. Live GPS Location</p>
                <h3 className="mt-2 font-display text-xl font-bold text-slate-900">
                  Pinpoint any government bus on an interactive map
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-[58ch]">
                  Type your bus registration number to watch its live position move along the route corridor, inspect upcoming stops with bay numbers, and verify real-time arrival estimates before reaching the terminal.
                </p>
              </div>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => onTrackBus(buses[0]?.busNumber ?? 'KA-01-G-1042')}
                  className="text-sm font-semibold text-[#1E40AF] hover:text-[#1D358F] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Open live map tracker</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </article>

          {/* Tall Right Card */}
          <article className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="h-60 sm:h-72 overflow-hidden bg-slate-100">
              <ImageFrame
                src={WEATHER_IMAGE}
                alt="View from a clean glass bus terminal lounge looking at a partly cloudy city skyline"
                fallbackTitle="Destination Weather Forecasts"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 flex-1 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-[#1E40AF]">02. Destination Weather</p>
                <h3 className="mt-2 font-display text-xl font-bold text-slate-900">
                  Plan arrivals with live weather updates
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  See temperature, rain probability, wind speed, and a 6-hour forecast for your bus destination so you can pack appropriately and prepare for weather-related delays.
                </p>
              </div>
              <div className="mt-6 flex items-center gap-2 text-xs text-slate-500">
                <CloudSun className="w-4 h-4 text-[#1E40AF]" />
                <span>Updated automatically per destination terminal</span>
              </div>
            </div>
          </article>

          {/* Bottom Split Row */}
          <article className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-[#1E40AF]">03. Instant Delay Alerts</p>
              <h3 className="mt-2 font-display text-xl font-bold text-slate-900">
                Push notifications when schedules shift
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Opt in once on the tracking page to receive immediate browser notifications whenever control rooms issue a delay, traffic detour, or weather advisory for your selected bus.
              </p>
            </div>
            <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-2 gap-4 text-xs text-slate-600">
              <div className="flex items-start gap-2">
                <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <span>Revised ETA updates in real time</span>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <span>Depot-verified detour reasons</span>
              </div>
            </div>
          </article>

          <article className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-2">
            <div className="h-52 sm:h-auto overflow-hidden bg-slate-100">
              <ImageFrame
                src={HIGHWAY_IMAGE}
                alt="Government intercity express coach driving along a scenic highway"
                fallbackTitle="Intercity Highway Corridors"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-[#1E40AF]">04. Complete Timetables</p>
                <h3 className="mt-2 font-display text-xl font-bold text-slate-900">
                  Verified routes, fares, and stop sequences
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Browse state transport corporations, compare express and AC services, and check first and last departure times before heading to the bus stand.
                </p>
              </div>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={onViewRoutes}
                  className="text-sm font-semibold text-[#1E40AF] hover:text-[#1D358F] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Browse all routes</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* Featured Corridors Preview Table */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Popular Government Corridors
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Select any route to follow an active bus along the corridor.
            </p>
          </div>
          <button
            type="button"
            onClick={onViewRoutes}
            className="text-sm font-medium text-slate-700 hover:text-[#1E40AF] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <span>View full schedule directory</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3.5 px-5">Route</th>
                <th className="py-3.5 px-4">Corporation</th>
                <th className="py-3.5 px-4">Service</th>
                <th className="py-3.5 px-4 text-right">Duration</th>
                <th className="py-3.5 px-4 text-right">Fare</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {routes.slice(0, 5).map((route) => {
                const activeBus = buses.find((b) => b.routeId === route.id);
                return (
                  <tr
                    key={route.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-4 px-5">
                      <p className="font-semibold text-slate-900">{route.name}</p>
                      <p className="text-xs text-slate-500 font-mono mt-0.5">{route.code}</p>
                    </td>
                    <td className="py-4 px-4 text-slate-600">{route.corporation}</td>
                    <td className="py-4 px-4 text-slate-600">{route.serviceType}</td>
                    <td className="py-4 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatDuration(route.durationMins)}
                    </td>
                    <td className="py-4 px-4 text-right font-mono tabular-nums text-slate-900 font-medium">
                      ₹{route.fareInr}
                    </td>
                    <td className="py-4 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium ${getStatusTextClass(
                          route.status
                        )}`}
                      >
                        {route.status === 'On Time' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {route.status}
                      </span>
                    </td>
                    <td className="py-4 px-5 text-right">
                      {activeBus ? (
                        <button
                          type="button"
                          onClick={() => onTrackBus(activeBus.busNumber)}
                          className="text-xs font-semibold text-[#1E40AF] hover:text-[#1D358F] whitespace-nowrap cursor-pointer"
                        >
                          Track {activeBus.busNumber}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onViewRoutes}
                          className="text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          Timetable
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
