import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Search,
} from 'lucide-react';
import type { Bus, BusRoute, BusServiceType } from '../../shared/types.ts';
import { formatDuration, getStatusTextClass } from '../utils/format.ts';

interface RoutesViewProps {
  routes: BusRoute[];
  buses: Bus[];
  onTrackBus: (busNumber: string) => void;
}

const SERVICE_FILTERS: Array<'All' | BusServiceType> = [
  'All',
  'Electric AC',
  'Express',
  'Superfast',
  'Intercity Volvo',
  'City Shuttle',
];

export function RoutesView({ routes, buses, onTrackBus }: RoutesViewProps) {
  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState<'All' | BusServiceType>('All');
  const [expandedRouteId, setExpandedRouteId] = useState<string | null>(routes[0]?.id ?? null);

  const filteredRoutes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return routes.filter((rt) => {
      if (serviceFilter !== 'All' && rt.serviceType !== serviceFilter) return false;
      if (!q) return true;
      return (
        rt.name.toLowerCase().includes(q) ||
        rt.code.toLowerCase().includes(q) ||
        rt.origin.toLowerCase().includes(q) ||
        rt.destination.toLowerCase().includes(q) ||
        rt.destinationCity.toLowerCase().includes(q) ||
        rt.corporation.toLowerCase().includes(q)
      );
    });
  }, [routes, search, serviceFilter]);

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10">
        {/* Header */}
        <div className="pb-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Routes & Live Schedules
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Browse verified government bus corridors, fares, stop sequences, and departure frequencies.
            </p>
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search city, route code, or depot"
              aria-label="Search routes"
              className="w-full h-11 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E40AF]"
            />
          </div>
        </div>

        {/* Service Filter Segmented Controls */}
        <div className="py-5 flex items-center gap-1.5 overflow-x-auto">
          {SERVICE_FILTERS.map((type) => {
            const active = serviceFilter === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setServiceFilter(type)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {type === 'All' ? 'All Services' : type}
              </button>
            );
          })}
        </div>

        {/* Empty State */}
        {filteredRoutes.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <p className="text-sm font-semibold text-slate-900">No routes matched your search</p>
            <p className="mt-1 text-xs text-slate-500">
              Try clearing your filter or searching a different origin or destination city.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setServiceFilter('All');
              }}
              className="mt-4 px-4 py-2 text-xs font-semibold text-[#1E40AF] border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}

        {/* Route Accordion Table */}
        <div className="space-y-4">
          {filteredRoutes.map((route) => {
            const isOpen = expandedRouteId === route.id;
            const routeBuses = buses.filter((b) => b.routeId === route.id);

            return (
              <article
                key={route.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900">{route.code}</span>
                      <span aria-hidden="true">·</span>
                      <span>{route.corporation}</span>
                      <span aria-hidden="true">·</span>
                      <span>{route.serviceType}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${getStatusTextClass(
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
                    </div>

                    <h2 className="mt-1.5 font-display text-lg font-bold text-slate-900">
                      {route.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {route.origin} to {route.destination}
                    </p>
                  </div>

                  {/* Numeric Schedule Summary */}
                  <div className="grid grid-cols-3 sm:flex sm:items-center gap-6 text-xs shrink-0">
                    <div>
                      <span className="text-slate-500 block">First / Last</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 block">
                        {route.firstDeparture}–{route.lastDeparture}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Frequency</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 block">
                        Every {route.frequencyMins}m
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Duration / Fare</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 block">
                        {formatDuration(route.durationMins)} · ₹{route.fareInr}
                      </span>
                    </div>
                  </div>

                  {/* Expand & Track */}
                  <div className="flex items-center gap-2 shrink-0">
                    {routeBuses[0] && (
                      <button
                        type="button"
                        onClick={() => onTrackBus(routeBuses[0].busNumber)}
                        className="px-4 py-2 bg-[#1E40AF] hover:bg-[#1D358F] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Track Live</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedRouteId(isOpen ? null : route.id)}
                      aria-expanded={isOpen}
                      className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <span>Stops</span>
                      {isOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Expanded Timetable & Active Fleet */}
                {isOpen && (
                  <div className="border-t border-slate-200 bg-[#F8FAFC] p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-8 overflow-x-auto">
                      <h3 className="text-xs font-semibold text-slate-600 mb-3">
                        Stop Sequence & Distance ({route.distanceKm} km total)
                      </h3>
                      <table className="w-full text-left border-collapse min-w-[460px] text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-4 font-medium">Stop Name</th>
                            <th className="py-2 px-3 font-medium">City</th>
                            <th className="py-2 px-3 font-medium">Platform</th>
                            <th className="py-2 px-3 font-medium text-right">Distance</th>
                            <th className="py-2 pl-3 font-medium text-right">Travel Offset</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70">
                          {route.stops.map((stop) => (
                            <tr key={stop.id}>
                              <td className="py-2.5 pr-4 font-medium text-slate-900">
                                {stop.name}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">{stop.city}</td>
                              <td className="py-2.5 px-3 text-slate-600 font-mono">
                                {stop.platform ?? '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                {stop.distanceKm} km
                              </td>
                              <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-700">
                                +{formatDuration(stop.scheduledOffsetMins)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="lg:col-span-4">
                      <h3 className="text-xs font-semibold text-slate-600 mb-3">
                        Active Buses on Route ({routeBuses.length})
                      </h3>
                      {routeBuses.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No buses currently dispatched on this corridor.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
                          {routeBuses.map((bus) => (
                            <div
                              key={bus.busNumber}
                              className="p-3.5 flex items-center justify-between gap-3"
                            >
                              <div>
                                <p className="font-mono text-xs font-semibold text-slate-900">
                                  {bus.busNumber}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                  Dep {bus.departureTime} ·{' '}
                                  <span className={getStatusTextClass(bus.status)}>
                                    {bus.status}
                                    {bus.delayMinutes > 0 ? ` +${bus.delayMinutes}m` : ''}
                                  </span>
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => onTrackBus(bus.busNumber)}
                                className="text-xs font-semibold text-[#1E40AF] hover:text-[#1D358F] whitespace-nowrap cursor-pointer"
                              >
                                Track
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
