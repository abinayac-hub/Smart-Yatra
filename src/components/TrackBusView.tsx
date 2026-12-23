import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  CloudRain,
  CloudSun,
  Droplets,
  Eye,
  Gauge,
  MapPin,
  Search,
  Sun,
  Users,
  Wind,
} from 'lucide-react';
import type { Bus, BusRoute, DelayAlert, WeatherReport } from '../../shared/types.ts';
import { BusTrackerMap } from './BusTrackerMap.tsx';
import {
  addMinutesToTimeString,
  formatDuration,
  formatRelativeTime,
  getStatusTextClass,
  normalizeBusKey,
} from '../utils/format.ts';

interface TrackBusViewProps {
  buses: Bus[];
  routes: BusRoute[];
  alerts: DelayAlert[];
  selectedBusNumber: string;
  onSelectBus: (busNumber: string) => void;
  pushEnabled: boolean;
  pushSupported: boolean;
  onEnablePush: () => Promise<void>;
  onSendTestPush: (bus: Bus) => void;
  onQuotaError: () => void;
}

function WeatherGlyph({ condition, isDaytime }: { condition: string; isDaytime: boolean }) {
  const lower = condition.toLowerCase();
  if (lower.includes('rain') || lower.includes('drizzle') || lower.includes('shower') || lower.includes('storm')) {
    return <CloudRain className="w-7 h-7 text-[#1E40AF]" />;
  }
  if (lower.includes('clear') || lower.includes('sun')) {
    return isDaytime ? (
      <Sun className="w-7 h-7 text-[#B45309]" />
    ) : (
      <CloudSun className="w-7 h-7 text-slate-600" />
    );
  }
  return <CloudSun className="w-7 h-7 text-[#1E40AF]" />;
}

export function TrackBusView({
  buses,
  routes,
  alerts,
  selectedBusNumber,
  onSelectBus,
  pushEnabled,
  pushSupported,
  onEnablePush,
  onSendTestPush,
  onQuotaError,
}: TrackBusViewProps) {
  const [searchInput, setSearchInput] = useState(selectedBusNumber);
  const [searchError, setSearchError] = useState('');
  const [weather, setWeather] = useState<WeatherReport | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState('');

  useEffect(() => {
    setSearchInput(selectedBusNumber);
  }, [selectedBusNumber]);

  const selectedBus =
    buses.find((b) => normalizeBusKey(b.busNumber) === normalizeBusKey(selectedBusNumber)) ??
    buses[0];

  const selectedRoute =
    routes.find((r) => r.id === selectedBus?.routeId) ?? routes[0];

  const destStop = selectedRoute?.stops[selectedRoute.stops.length - 1];
  const destLat = destStop?.lat;
  const destLng = destStop?.lng;
  const destCity = selectedRoute?.destinationCity ?? destStop?.city ?? 'Destination';

  useEffect(() => {
    if (destLat == null || destLng == null) return;
    let cancelled = false;
    setWeatherLoading(true);
    setWeatherError('');

    fetch(
      `/api/weather?lat=${encodeURIComponent(destLat)}&lng=${encodeURIComponent(
        destLng
      )}&city=${encodeURIComponent(destCity)}`
    )
      .then(async (res) => {
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(payload.error || 'Could not fetch destination weather.');
        }
        return payload as WeatherReport;
      })
      .then((report) => {
        if (cancelled) return;
        setWeather(report);
        if (report.quotaExceeded) onQuotaError();
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setWeatherError(
          err instanceof Error ? err.message : 'Weather information is currently unavailable.'
        );
      })
      .finally(() => {
        if (!cancelled) setWeatherLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [destLat, destLng, destCity, onQuotaError]);

  if (!selectedBus || !selectedRoute) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
        <p className="text-sm text-slate-600">Loading active government buses...</p>
      </div>
    );
  }

  const busAlerts = alerts.filter(
    (a) =>
      a.active &&
      (normalizeBusKey(a.busNumber) === normalizeBusKey(selectedBus.busNumber) ||
        a.routeCode === selectedRoute.code)
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchInput.trim();
    if (!cleaned) {
      setSearchError('Please enter a bus number.');
      return;
    }
    const found = buses.find((b) => normalizeBusKey(b.busNumber) === normalizeBusKey(cleaned));
    if (!found) {
      setSearchError(
        `No active bus matched "${cleaned}". Choose one from the active fleet row below.`
      );
      return;
    }
    setSearchError('');
    onSelectBus(found.busNumber);
  };

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10">
        {/* Top Search & Push Alerts Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-200">
          <div className="flex-1 max-w-2xl">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Track Bus Live
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Enter a government bus registration number to view live GPS location, route stops, and destination weather.
            </p>
            <form onSubmit={handleSearchSubmit} className="mt-4 flex flex-col sm:flex-row gap-2.5" noValidate>
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    if (searchError) setSearchError('');
                  }}
                  placeholder="Enter bus number (e.g. KA-01-G-1042)"
                  aria-label="Bus registration number"
                  className="w-full h-11 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm font-mono uppercase tracking-wide text-slate-900 placeholder:normal-case placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#1E40AF]"
                />
              </div>
              <button
                type="submit"
                className="h-11 px-5 bg-[#1E40AF] hover:bg-[#1D358F] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Locate Bus
              </button>
            </form>
            {searchError && (
              <p className="mt-2 text-xs text-[#B91C1C]" role="alert">
                {searchError}
              </p>
            )}
          </div>

          {/* Real Push Notification Opt-in Controls */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {pushEnabled ? (
              <>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                  <BellRing className="w-4 h-4" />
                  Delay alerts enabled
                </span>
                <button
                  type="button"
                  onClick={() => onSendTestPush(selectedBus)}
                  className="h-10 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Test Notification
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onEnablePush}
                className="h-10 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Bell className="w-4 h-4 text-[#1E40AF]" />
                <span>{pushSupported ? 'Enable Delay Alerts' : 'In-App Delay Alerts On'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Active Fleet Quick Selector Strip */}
        <div className="py-4 flex items-center gap-2 overflow-x-auto">
          {buses.map((bus) => {
            const rt = routes.find((r) => r.id === bus.routeId);
            const active = bus.busNumber === selectedBus.busNumber;
            return (
              <button
                key={bus.busNumber}
                type="button"
                onClick={() => {
                  setSearchError('');
                  onSelectBus(bus.busNumber);
                }}
                className={`px-3.5 py-2 rounded-lg border text-left transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
                }`}
              >
                <span className="font-mono text-xs font-semibold block">{bus.busNumber}</span>
                <span
                  className={`text-[11px] block mt-0.5 ${
                    active
                      ? 'text-slate-300'
                      : bus.status === 'Delayed'
                      ? 'text-[#B91C1C]'
                      : 'text-slate-500'
                  }`}
                >
                  {rt?.destinationCity ?? 'Active'} · {bus.status}
                  {bus.delayMinutes > 0 ? ` +${bus.delayMinutes}m` : ''}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Delay Banner for Selected Bus */}
        {busAlerts.length > 0 && (
          <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-amber-950">{busAlerts[0].title}</p>
                <p className="text-xs text-amber-900 mt-0.5">{busAlerts[0].message}</p>
              </div>
            </div>
            <span className="text-xs font-mono text-amber-800 whitespace-nowrap shrink-0 tabular-nums">
              {formatRelativeTime(busAlerts[0].createdAtIso)}
            </span>
          </div>
        )}

        {/* Main Tracking Grid: Interactive Map + Weather & Timeline */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Selected Bus Header, Map & Operational Metrics */}
          <div className="lg:col-span-8 space-y-6">
            {/* Bus Identity Header Row */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-slate-900">
                    {selectedBus.busNumber}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedBus.corporation}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedBus.serviceType}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${getStatusTextClass(
                      selectedBus.status
                    )}`}
                  >
                    {selectedBus.status === 'Delayed' ? (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    {selectedBus.status}
                    {selectedBus.delayMinutes > 0 ? ` (+${selectedBus.delayMinutes} min)` : ''}
                  </span>
                </div>
                <h2 className="mt-1.5 font-display text-xl font-bold text-slate-900">
                  {selectedRoute.name}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Depot: {selectedBus.depot} · Scheduled departure{' '}
                  <span className="font-mono tabular-nums text-slate-700">
                    {selectedBus.departureTime}
                  </span>
                </p>
              </div>

              <div className="sm:text-right shrink-0">
                <p className="text-xs text-slate-500">Estimated Arrival</p>
                <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatDuration(selectedBus.etaToDestinationMins)}
                </p>
                <p className="text-xs text-slate-500">
                  to {selectedRoute.destinationCity}
                </p>
              </div>
            </div>

            {/* Interactive Google Map */}
            <BusTrackerMap
              selectedBus={selectedBus}
              selectedRoute={selectedRoute}
              allBuses={buses}
              onSelectBus={onSelectBus}
              onQuotaError={onQuotaError}
            />

            {/* Clean Telemetry Strip */}
            <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              <div className="p-4">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Gauge className="w-3.5 h-3.5" />
                  <span>Current Speed</span>
                </div>
                <p className="mt-1.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {selectedBus.speedKmh} km/h
                </p>
              </div>

              <div className="p-4">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Next Stop</span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-slate-900 truncate" title={selectedBus.nextStopName}>
                  {selectedBus.nextStopName}
                </p>
              </div>

              <div className="p-4">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Next Stop ETA</span>
                </div>
                <p className="mt-1.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {formatDuration(selectedBus.etaToNextStopMins)}
                </p>
              </div>

              <div className="p-4">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Users className="w-3.5 h-3.5" />
                  <span>Occupancy</span>
                </div>
                <p className="mt-1.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  {selectedBus.occupancyPct}%
                </p>
              </div>
            </div>
          </div>

          {/* Right Column: Live Destination Weather + Stop Schedule */}
          <div className="lg:col-span-4 space-y-6">
            {/* Destination Weather Card */}
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">Destination Weather</p>
                  <h3 className="mt-0.5 font-display text-lg font-bold text-slate-900">
                    {destCity}
                  </h3>
                </div>
                {weather && (
                  <WeatherGlyph condition={weather.conditionText} isDaytime={weather.isDaytime} />
                )}
              </div>

              {weatherLoading && !weather && (
                <div className="mt-4 space-y-3 animate-pulse">
                  <div className="h-9 w-24 bg-slate-100 rounded" />
                  <div className="h-4 w-48 bg-slate-100 rounded" />
                  <div className="grid grid-cols-3 gap-2 pt-2">
                    <div className="h-12 bg-slate-100 rounded" />
                    <div className="h-12 bg-slate-100 rounded" />
                    <div className="h-12 bg-slate-100 rounded" />
                  </div>
                </div>
              )}

              {weatherError && !weather && (
                <p className="mt-4 text-xs text-[#B91C1C]">{weatherError}</p>
              )}

              {weather && (
                <>
                  <div className="mt-4 flex items-baseline gap-3">
                    <span className="font-mono text-4xl font-semibold text-slate-900 tabular-nums">
                      {weather.tempC}°C
                    </span>
                    <div className="text-xs text-slate-600">
                      <p className="font-semibold text-slate-900">{weather.conditionText}</p>
                      <p className="tabular-nums">Feels like {weather.feelsLikeC}°C</p>
                    </div>
                  </div>

                  {/* Weather Metrics Row */}
                  <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-3 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 inline-flex items-center gap-1">
                        <Droplets className="w-3 h-3" />
                        Humidity
                      </span>
                      <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                        {weather.humidityPct}%
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500 inline-flex items-center gap-1">
                        <Wind className="w-3 h-3" />
                        Wind
                      </span>
                      <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                        {weather.windKmh} km/h
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500 inline-flex items-center gap-1">
                        <Eye className="w-3 h-3" />
                        Rain Prob
                      </span>
                      <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                        {weather.precipChancePct}%
                      </p>
                    </div>
                  </div>

                  {/* Passenger Weather Advisory */}
                  <p className="mt-4 p-3 rounded-lg bg-[#F8FAFC] border border-slate-200/80 text-xs text-slate-700 leading-relaxed">
                    {weather.advisory}
                  </p>

                  {/* 6-Hour Forecast */}
                  {weather.hourly.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-slate-100">
                      <p className="text-xs font-medium text-slate-500 mb-3">
                        Upcoming Hourly Outlook
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {weather.hourly.slice(0, 6).map((slice) => (
                          <div
                            key={slice.timeLabel}
                            className="px-2.5 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200/70 text-center"
                          >
                            <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                              {slice.timeLabel}
                            </p>
                            <p className="text-sm font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                              {slice.tempC}°C
                            </p>
                            <p className="text-[10px] text-slate-500 truncate mt-0.5">
                              {slice.precipChancePct}% rain
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <p className="mt-4 text-[11px] text-slate-400">
                    Live meteorological feed · {weather.source === 'google-weather' ? 'Google Weather API' : 'Open-Meteo'}
                  </p>
                </>
              )}
            </section>

            {/* Live Stop-by-Stop Timeline */}
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Route Schedule
                </h3>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {selectedRoute.stops.length} stops · {selectedRoute.distanceKm} km
                </span>
              </div>

              <ol className="divide-y divide-slate-100">
                {selectedRoute.stops.map((stop, idx) => {
                  const isCurrent = idx === selectedBus.currentStopIndex;
                  const isPassed = idx < selectedBus.currentStopIndex;
                  const sched = addMinutesToTimeString(
                    selectedBus.departureTime,
                    stop.scheduledOffsetMins
                  );
                  const expected = addMinutesToTimeString(
                    selectedBus.departureTime,
                    stop.scheduledOffsetMins + selectedBus.delayMinutes
                  );

                  return (
                    <li key={stop.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-1.5 flex flex-col items-center shrink-0">
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${
                              isCurrent
                                ? 'bg-[#1E40AF] ring-4 ring-blue-100'
                                : isPassed
                                ? 'bg-slate-400'
                                : 'bg-white border-2 border-slate-300'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium truncate ${
                              isCurrent
                                ? 'text-[#1E40AF] font-semibold'
                                : isPassed
                                ? 'text-slate-500'
                                : 'text-slate-900'
                            }`}
                          >
                            {stop.name}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {stop.city}
                            {stop.platform ? ` · ${stop.platform}` : ''}
                            {isCurrent ? ' · Approaching' : isPassed ? ' · Departed' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <p
                          className={`text-xs font-semibold ${
                            selectedBus.delayMinutes > 0 && !isPassed
                              ? 'text-[#B91C1C]'
                              : isPassed
                              ? 'text-slate-400'
                              : 'text-slate-900'
                          }`}
                        >
                          {expected}
                        </p>
                        {selectedBus.delayMinutes > 0 && !isPassed && (
                          <p className="text-[10px] text-slate-400 line-through">{sched}</p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
