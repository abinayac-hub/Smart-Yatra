import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Lock,
  LogOut,
  Plus,
  Send,
} from 'lucide-react';
import type {
  AlertSeverity,
  Bus,
  BusRoute,
  BusServiceType,
  BusStatus,
  DelayAlert,
  TransitStateSnapshot,
} from '../../shared/types.ts';
import { formatRelativeTime, getStatusTextClass } from '../utils/format.ts';

interface AdminViewProps {
  token: string | null;
  officerName: string;
  routes: BusRoute[];
  buses: Bus[];
  alerts: DelayAlert[];
  stats: TransitStateSnapshot['stats'];
  onLogin: (token: string, name: string) => void;
  onLogout: () => void;
  onSnapshotUpdate: (snapshot: TransitStateSnapshot) => void;
  onTrackBus: (busNumber: string) => void;
}

const STATUS_OPTIONS: BusStatus[] = [
  'On Time',
  'Approaching',
  'Delayed',
  'Stopped',
  'Maintenance',
];

const SERVICE_TYPES: BusServiceType[] = [
  'Electric AC',
  'Express',
  'Superfast',
  'Intercity Volvo',
  'City Shuttle',
];

const DELAY_REASONS = [
  'Traffic Congestion',
  'Weather Advisory',
  'Road Maintenance',
  'Signal Delay',
  'Technical Inspection',
];

export function AdminView({
  token,
  officerName,
  routes,
  buses,
  alerts,
  stats,
  onLogin,
  onLogout,
  onSnapshotUpdate,
  onTrackBus,
}: AdminViewProps) {
  const [email, setEmail] = useState('admin@smartyatra.gov');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<'fleet' | 'alerts' | 'routes'>('fleet');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Local edits for fleet table
  const [draftDelay, setDraftDelay] = useState<Record<string, number>>({});
  const [draftStatus, setDraftStatus] = useState<Record<string, BusStatus>>({});

  // Broadcast alert form
  const [alertBus, setAlertBus] = useState(buses[0]?.busNumber ?? '');
  const [alertReason, setAlertReason] = useState(DELAY_REASONS[0]);
  const [alertDelayMins, setAlertDelayMins] = useState(15);
  const [alertSeverity, setAlertSeverity] = useState<AlertSeverity>('warning');
  const [alertMessage, setAlertMessage] = useState('');

  // Add bus form
  const [newBusNumber, setNewBusNumber] = useState('');
  const [newBusRouteId, setNewBusRouteId] = useState(routes[0]?.id ?? '');
  const [newBusDepot, setNewBusDepot] = useState('');
  const [newBusDriver, setNewBusDriver] = useState('');
  const [newBusDepTime, setNewBusDepTime] = useState('10:30');
  const [newBusService, setNewBusService] = useState<BusServiceType>('Electric AC');

  // Add route form
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteCode, setNewRouteCode] = useState('');
  const [newRouteOrigin, setNewRouteOrigin] = useState('');
  const [newRouteDest, setNewRouteDest] = useState('');
  const [newRouteCorp, setNewRouteCorp] = useState('');
  const [newRouteFare, setNewRouteFare] = useState(220);
  const [newRouteFreq, setNewRouteFreq] = useState(30);

  const showToast = (kind: 'success' | 'error', text: string) => {
    setFeedback({ kind, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'Authentication failed.');
        return;
      }
      onLogin(data.token, data.officer?.name ?? 'Regional Control Officer');
      setPassword('');
    } catch {
      setLoginError('Unable to reach authentication server.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleUpdateBus = async (bus: Bus) => {
    if (!token) return;
    setBusyKey(bus.busNumber);
    try {
      const status = draftStatus[bus.busNumber] ?? bus.status;
      const delayMinutes = draftDelay[bus.busNumber] ?? bus.delayMinutes;
      const res = await fetch(`/api/admin/bus/${encodeURIComponent(bus.busNumber)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status, delayMinutes }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Could not update bus status.');
        return;
      }
      onSnapshotUpdate(data.snapshot);
      showToast('success', `Updated ${bus.busNumber} to ${status}${delayMinutes > 0 && status === 'Delayed' ? ` (+${delayMinutes} min)` : ''}.`);
    } catch {
      showToast('error', 'Network error while updating bus status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBroadcastAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const targetBus = alertBus || buses[0]?.busNumber;
    if (!targetBus) return;
    setBusyKey('broadcast');
    try {
      const res = await fetch('/api/admin/alert', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          busNumber: targetBus,
          reason: alertReason,
          delayMinutes: Number(alertDelayMins),
          severity: alertSeverity,
          message: alertMessage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Could not broadcast alert.');
        return;
      }
      onSnapshotUpdate(data.snapshot);
      setAlertMessage('');
      showToast('success', `Delay notification pushed for bus ${targetBus}.`);
    } catch {
      showToast('error', 'Network error while pushing alert.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleResolveAlert = async (id: string) => {
    if (!token) return;
    setBusyKey(id);
    try {
      const res = await fetch(`/api/admin/alert/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Could not resolve alert.');
        return;
      }
      onSnapshotUpdate(data.snapshot);
      showToast('success', 'Advisory marked as resolved.');
    } catch {
      showToast('error', 'Network error while resolving alert.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddBus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusyKey('add-bus');
    try {
      const res = await fetch('/api/admin/bus', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          busNumber: newBusNumber,
          routeId: newBusRouteId || routes[0]?.id,
          depot: newBusDepot || 'Regional EV Depot',
          driverName: newBusDriver || 'Assigned Operator',
          departureTime: newBusDepTime,
          serviceType: newBusService,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Could not add bus.');
        return;
      }
      onSnapshotUpdate(data.snapshot);
      setNewBusNumber('');
      setNewBusDepot('');
      setNewBusDriver('');
      showToast('success', `Registered bus ${data.bus.busNumber} into active fleet.`);
    } catch {
      showToast('error', 'Network error while registering bus.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusyKey('add-route');
    try {
      const res = await fetch('/api/admin/route', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newRouteName,
          code: newRouteCode,
          origin: newRouteOrigin,
          destination: newRouteDest,
          destinationCity: newRouteDest,
          corporation: newRouteCorp || 'State Road Transport',
          fareInr: Number(newRouteFare),
          frequencyMins: Number(newRouteFreq),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Could not create route.');
        return;
      }
      onSnapshotUpdate(data.snapshot);
      setNewRouteName('');
      setNewRouteCode('');
      setNewRouteOrigin('');
      setNewRouteDest('');
      setNewRouteCorp('');
      showToast('success', `Created corridor ${data.route.code}.`);
    } catch {
      showToast('error', 'Network error while creating route.');
    } finally {
      setBusyKey(null);
    }
  };

  // Unauthenticated Admin Login Screen
  if (!token) {
    return (
      <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center mb-5">
            <Lock className="w-5 h-5" />
          </div>

          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Admin Login
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Authorized portal for Smart Yatra depot supervisors and transport control room officers.
          </p>

          <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Officer ID
              </label>
              <input
                id="admin-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full h-11 px-3.5 bg-[#F8FAFC] border border-slate-300 rounded-lg text-sm text-slate-900 focus:bg-white focus:border-[#1E40AF]"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                Passcode
              </label>
              <input
                id="admin-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter control room passcode"
                required
                className="w-full h-11 px-3.5 bg-[#F8FAFC] border border-slate-300 rounded-lg text-sm text-slate-900 focus:bg-white focus:border-[#1E40AF]"
              />
            </div>

            {loginError && (
              <p className="text-xs text-[#B91C1C]" role="alert">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full h-11 bg-[#1E40AF] hover:bg-[#1D358F] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {loginLoading ? 'Verifying...' : 'Sign In to Operations Console'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500">
            <p className="font-medium text-slate-700 mb-1">Demo officer credentials</p>
            <p className="font-mono">
              ID: <span className="text-slate-900">admin@smartyatra.gov</span>
            </p>
            <p className="font-mono mt-0.5">
              Passcode: <span className="text-slate-900">SmartYatra2026</span>
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated Operations Console
  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-4rem)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10">
        {/* Console Header */}
        <div className="pb-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#1E40AF]">Transit Operations Command</p>
            <h1 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Fleet & Delay Dispatch
            </h1>
            <p className="mt-1 text-xs text-slate-500">Signed in as {officerName}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="h-10 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-center cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 py-6 border-b border-slate-200">
          <div>
            <p className="text-xs text-slate-500">Active Fleet</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {stats.activeBuses}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Delayed Buses</p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#B91C1C] tabular-nums">
              {stats.delayedBuses}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">On-Time Rate</p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#15803D] tabular-nums">
              {stats.onTimePct}%
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Active Delay Alerts</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {stats.activeAlerts}
            </p>
          </div>
        </div>

        {/* Toast Feedback */}
        {feedback && (
          <div
            role="status"
            className={`mt-5 px-4 py-3 rounded-lg border text-xs font-medium ${
              feedback.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Section Tabs */}
        <div className="py-5 flex items-center gap-2 overflow-x-auto">
          {(
            [
              { id: 'fleet', label: 'Fleet Status' },
              { id: 'alerts', label: 'Delay Alerts' },
              { id: 'routes', label: 'Routes & Schedules' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: Fleet Status Management */}
        {activeTab === 'fleet' && (
          <div className="space-y-8">
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[820px] text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-3.5 px-5 font-medium">Bus Number</th>
                    <th className="py-3.5 px-3 font-medium">Route</th>
                    <th className="py-3.5 px-3 font-medium">Current Status</th>
                    <th className="py-3.5 px-3 font-medium">Delay (mins)</th>
                    <th className="py-3.5 px-3 font-medium">Speed</th>
                    <th className="py-3.5 px-5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {buses.map((bus) => {
                    const rt = routes.find((r) => r.id === bus.routeId);
                    const curStatus = draftStatus[bus.busNumber] ?? bus.status;
                    const curDelay = draftDelay[bus.busNumber] ?? bus.delayMinutes;
                    return (
                      <tr key={bus.busNumber} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-5">
                          <button
                            type="button"
                            onClick={() => onTrackBus(bus.busNumber)}
                            className="font-mono font-semibold text-[#1E40AF] hover:underline cursor-pointer"
                          >
                            {bus.busNumber}
                          </button>
                          <p className="text-[11px] text-slate-500 mt-0.5">{bus.depot}</p>
                        </td>
                        <td className="py-3.5 px-3 text-slate-700">
                          <p className="font-medium text-slate-900">{rt?.code ?? '—'}</p>
                          <p className="text-[11px] text-slate-500">{rt?.destinationCity}</p>
                        </td>
                        <td className="py-3.5 px-3">
                          <select
                            aria-label={`Status for ${bus.busNumber}`}
                            value={curStatus}
                            onChange={(e) =>
                              setDraftStatus((prev) => ({
                                ...prev,
                                [bus.busNumber]: e.target.value as BusStatus,
                              }))
                            }
                            className={`h-9 px-2.5 bg-white border border-slate-300 rounded-md font-medium ${getStatusTextClass(
                              curStatus
                            )}`}
                          >
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt} value={opt} className="text-slate-900">
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3.5 px-3">
                          <input
                            type="number"
                            min={0}
                            max={180}
                            aria-label={`Delay minutes for ${bus.busNumber}`}
                            value={curDelay}
                            onChange={(e) =>
                              setDraftDelay((prev) => ({
                                ...prev,
                                [bus.busNumber]: Math.max(0, Number(e.target.value) || 0),
                              }))
                            }
                            className="w-20 h-9 px-2.5 bg-white border border-slate-300 rounded-md font-mono tabular-nums text-slate-900"
                          />
                        </td>
                        <td className="py-3.5 px-3 font-mono tabular-nums text-slate-700">
                          {bus.speedKmh} km/h
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <button
                            type="button"
                            disabled={busyKey === bus.busNumber}
                            onClick={() => handleUpdateBus(bus)}
                            className="h-9 px-3.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            {busyKey === bus.busNumber ? 'Saving...' : 'Save Status'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Add New Bus Form */}
            <form
              onSubmit={handleAddBus}
              className="bg-white border border-slate-200 rounded-xl p-6"
            >
              <div className="flex items-center gap-2 mb-4">
                <Plus className="w-4 h-4 text-[#1E40AF]" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Register New Bus to Fleet
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Registration Number</label>
                  <input
                    required
                    value={newBusNumber}
                    onChange={(e) => setNewBusNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. KA-01-G-2088"
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg font-mono uppercase text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Route Corridor</label>
                  <select
                    value={newBusRouteId}
                    onChange={(e) => setNewBusRouteId(e.target.value)}
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg text-slate-900"
                  >
                    {routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} — {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Service Type</label>
                  <select
                    value={newBusService}
                    onChange={(e) => setNewBusService(e.target.value as BusServiceType)}
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg text-slate-900"
                  >
                    {SERVICE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Home Depot</label>
                  <input
                    value={newBusDepot}
                    onChange={(e) => setNewBusDepot(e.target.value)}
                    placeholder="e.g. Central EV Depot"
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Driver Name</label>
                  <input
                    value={newBusDriver}
                    onChange={(e) => setNewBusDriver(e.target.value)}
                    placeholder="e.g. Suresh Nair"
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Departure Time</label>
                  <input
                    type="time"
                    value={newBusDepTime}
                    onChange={(e) => setNewBusDepTime(e.target.value)}
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg font-mono text-slate-900"
                  />
                </div>
              </div>
              <div className="mt-5">
                <button
                  type="submit"
                  disabled={busyKey === 'add-bus'}
                  className="h-10 px-5 bg-[#1E40AF] hover:bg-[#1D358F] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {busyKey === 'add-bus' ? 'Adding...' : 'Add Bus to Active Fleet'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 2: Delay Alerts Broadcast */}
        {activeTab === 'alerts' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleBroadcastAlert}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs"
            >
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#1E40AF]" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Push Delay Notification
                </h2>
              </div>
              <p className="text-slate-600">
                Broadcast a live delay or weather advisory immediately to passengers tracking this bus.
              </p>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Target Bus</label>
                <select
                  value={alertBus}
                  onChange={(e) => setAlertBus(e.target.value)}
                  className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg font-mono text-slate-900"
                >
                  {buses.map((b) => (
                    <option key={b.busNumber} value={b.busNumber}>
                      {b.busNumber} ({b.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Reason</label>
                  <select
                    value={alertReason}
                    onChange={(e) => setAlertReason(e.target.value)}
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg text-slate-900"
                  >
                    {DELAY_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Delay (mins)</label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={alertDelayMins}
                    onChange={(e) => setAlertDelayMins(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg font-mono tabular-nums text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Severity</label>
                <select
                  value={alertSeverity}
                  onChange={(e) => setAlertSeverity(e.target.value as AlertSeverity)}
                  className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg text-slate-900"
                >
                  <option value="info">Information Update</option>
                  <option value="warning">Delay Warning</option>
                  <option value="critical">Critical Advisory</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Passenger Message (optional)
                </label>
                <textarea
                  rows={3}
                  value={alertMessage}
                  onChange={(e) => setAlertMessage(e.target.value)}
                  placeholder="Describe the detour, weather condition, or revised boarding bay..."
                  className="w-full p-3 bg-[#F8FAFC] border border-slate-300 rounded-lg text-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={busyKey === 'broadcast'}
                className="w-full h-11 bg-[#1E40AF] hover:bg-[#1D358F] text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{busyKey === 'broadcast' ? 'Sending...' : 'Broadcast Notification'}</span>
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              <div className="p-5">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Recent Control Room Advisories
                </h2>
              </div>
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          !alert.active
                            ? 'text-slate-400'
                            : alert.severity === 'critical'
                            ? 'text-[#B91C1C]'
                            : 'text-[#B45309]'
                        }`}
                      >
                        {alert.active ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {alert.active ? 'Active' : 'Resolved'}
                      </span>
                      <span>·</span>
                      <span className="font-mono font-medium text-slate-800">
                        {alert.busNumber}
                      </span>
                      <span>·</span>
                      <span className="tabular-nums">{formatRelativeTime(alert.createdAtIso)}</span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{alert.title}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{alert.message}</p>
                  </div>

                  {alert.active && (
                    <button
                      type="button"
                      disabled={busyKey === alert.id}
                      onClick={() => handleResolveAlert(alert.id)}
                      className="px-3.5 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: Routes & Schedules */}
        {activeTab === 'routes' && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[700px] text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-3.5 px-5 font-medium">Code</th>
                    <th className="py-3.5 px-3 font-medium">Corridor Name</th>
                    <th className="py-3.5 px-3 font-medium">Corporation</th>
                    <th className="py-3.5 px-3 font-medium text-right">Frequency</th>
                    <th className="py-3.5 px-3 font-medium text-right">Fare</th>
                    <th className="py-3.5 px-5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {routes.map((rt) => (
                    <tr key={rt.id}>
                      <td className="py-3.5 px-5 font-mono font-semibold text-slate-900">
                        {rt.code}
                      </td>
                      <td className="py-3.5 px-3 font-medium text-slate-900">{rt.name}</td>
                      <td className="py-3.5 px-3 text-slate-600">{rt.corporation}</td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {rt.frequencyMins}m
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-900 font-medium">
                        ₹{rt.fareInr}
                      </td>
                      <td className={`py-3.5 px-5 font-medium ${getStatusTextClass(rt.status)}`}>
                        {rt.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={handleAddRoute}
              className="bg-white border border-slate-200 rounded-xl p-6"
            >
              <div className="flex items-center gap-2 mb-4">
                <Plus className="w-4 h-4 text-[#1E40AF]" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Add Route Corridor
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Route Name</label>
                  <input
                    required
                    value={newRouteName}
                    onChange={(e) => setNewRouteName(e.target.value)}
                    placeholder="e.g. Bengaluru — Mangaluru Express"
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Route Code</label>
                  <input
                    required
                    value={newRouteCode}
                    onChange={(e) => setNewRouteCode(e.target.value.toUpperCase())}
                    placeholder="e.g. KA-EXP-605"
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg font-mono uppercase text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Corporation</label>
                  <input
                    value={newRouteCorp}
                    onChange={(e) => setNewRouteCorp(e.target.value)}
                    placeholder="e.g. KSRTC Karnataka"
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Origin Terminal</label>
                  <input
                    required
                    value={newRouteOrigin}
                    onChange={(e) => setNewRouteOrigin(e.target.value)}
                    placeholder="e.g. Majestic Terminal"
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Destination</label>
                  <input
                    required
                    value={newRouteDest}
                    onChange={(e) => setNewRouteDest(e.target.value)}
                    placeholder="e.g. Mangaluru Central"
                    className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Fare (₹)</label>
                    <input
                      type="number"
                      min={10}
                      value={newRouteFare}
                      onChange={(e) => setNewRouteFare(Number(e.target.value) || 0)}
                      className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg font-mono tabular-nums text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Freq (m)</label>
                    <input
                      type="number"
                      min={5}
                      value={newRouteFreq}
                      onChange={(e) => setNewRouteFreq(Number(e.target.value) || 0)}
                      className="w-full h-10 px-3 bg-[#F8FAFC] border border-slate-300 rounded-lg font-mono tabular-nums text-slate-900"
                    />
                  </div>
                </div>
              </div>
              <div className="mt-5">
                <button
                  type="submit"
                  disabled={busyKey === 'add-route'}
                  className="h-10 px-5 bg-[#1E40AF] hover:bg-[#1D358F] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {busyKey === 'add-route' ? 'Creating...' : 'Create Route Corridor'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
