import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type {
  AppView,
  Bus,
  DelayAlert,
  TransitStateSnapshot,
} from '../shared/types.ts';
import { Header } from './components/Header.tsx';
import { Footer } from './components/Footer.tsx';
import { QuotaBanner } from './components/QuotaBanner.tsx';
import { LandingView } from './components/LandingView.tsx';
import { TrackBusView } from './components/TrackBusView.tsx';
import { RoutesView } from './components/RoutesView.tsx';
import { AdminView } from './components/AdminView.tsx';

const TOKEN_STORAGE_KEY = 'smart_yatra_admin_token';
const OFFICER_STORAGE_KEY = 'smart_yatra_officer_name';

export default function App() {
  const [view, setView] = useState<AppView>('home');
  const [snapshot, setSnapshot] = useState<TransitStateSnapshot | null>(null);
  const [selectedBusNumber, setSelectedBusNumber] = useState<string>('KA-01-G-1042');
  const [loadError, setLoadError] = useState<string>('');
  const [quotaBannerVisible, setQuotaBannerVisible] = useState(false);

  // Admin auth state
  const [adminToken, setAdminToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [officerName, setOfficerName] = useState<string>(() => {
    try {
      return localStorage.getItem(OFFICER_STORAGE_KEY) || 'Regional Control Officer';
    } catch {
      return 'Regional Control Officer';
    }
  });

  // Push notification state
  const pushSupported = typeof window !== 'undefined' && 'Notification' in window;
  const [pushEnabled, setPushEnabled] = useState<boolean>(() => {
    return typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted';
  });
  const [toasts, setToasts] = useState<DelayAlert[]>([]);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const initialLoadDoneRef = useRef(false);

  const triggerPushNotification = useCallback(
    (alert: DelayAlert) => {
      setToasts((prev) => {
        if (prev.some((t) => t.id === alert.id)) return prev;
        return [alert, ...prev].slice(0, 3);
      });
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== alert.id));
      }, 7500);

      if (pushSupported && Notification.permission === 'granted') {
        try {
          new Notification(`Smart Yatra · ${alert.busNumber}`, {
            body: alert.message,
            tag: alert.id,
          });
        } catch {
          // Notification constructor may be restricted inside sandboxed iframes
        }
      }
    },
    [pushSupported]
  );

  // Listen for global Google Maps quota events
  useEffect(() => {
    const onQuota = () => setQuotaBannerVisible(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Validate persisted admin token once on load
  useEffect(() => {
    if (!adminToken) return;
    fetch('/api/admin/session', {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (!data.authenticated) {
          setAdminToken(null);
          try {
            localStorage.removeItem(TOKEN_STORAGE_KEY);
          } catch {
            // ignore storage errors
          }
        }
      })
      .catch(() => {
        // leave current state unchanged on transient network failure
      });
  }, [adminToken]);

  // Poll live GPS transit snapshot from Express backend
  const fetchTransitState = useCallback(async () => {
    try {
      const res = await fetch('/api/transit/state');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as TransitStateSnapshot;
      setSnapshot(data);
      setLoadError('');

      // Check for newly issued active delay alerts to fire real push notifications
      const activeAlerts = data.alerts.filter((a) => a.active);
      if (!initialLoadDoneRef.current) {
        activeAlerts.forEach((a) => seenAlertIdsRef.current.add(a.id));
        initialLoadDoneRef.current = true;
      } else {
        for (const alert of activeAlerts) {
          if (!seenAlertIdsRef.current.has(alert.id)) {
            seenAlertIdsRef.current.add(alert.id);
            triggerPushNotification(alert);
          }
        }
      }
    } catch {
      if (!initialLoadDoneRef.current) {
        setLoadError('Unable to reach the live transit service. Retrying shortly...');
      }
    }
  }, [triggerPushNotification]);

  useEffect(() => {
    fetchTransitState();
    const timer = window.setInterval(fetchTransitState, 2500);
    return () => window.clearInterval(timer);
  }, [fetchTransitState]);

  const handleTrackBus = useCallback((busNumber: string) => {
    setSelectedBusNumber(busNumber.toUpperCase());
    setView('track');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleEnablePush = useCallback(async () => {
    if (!pushSupported) {
      setPushEnabled(true);
      return;
    }
    try {
      const result = await Notification.requestPermission();
      if (result === 'granted') {
        setPushEnabled(true);
        triggerPushNotification({
          id: `welcome-${Date.now()}`,
          busNumber: selectedBusNumber,
          routeCode: 'ALERTS',
          routeName: 'Smart Yatra Push Alerts',
          title: 'Delay notifications enabled',
          message: `You will now receive instant alerts whenever ${selectedBusNumber} or tracked corridors report a delay.`,
          reason: 'Subscription Active',
          delayMinutes: 0,
          severity: 'info',
          createdAtIso: new Date().toISOString(),
          active: true,
          issuedBy: 'Smart Yatra',
        });
      }
    } catch {
      setPushEnabled(true);
    }
  }, [pushSupported, selectedBusNumber, triggerPushNotification]);

  const handleSendTestPush = useCallback(
    (bus: Bus) => {
      triggerPushNotification({
        id: `test-${Date.now()}`,
        busNumber: bus.busNumber,
        routeCode: bus.corporation,
        routeName: bus.nextStopName,
        title: `Live update · ${bus.busNumber}`,
        message: `Current status: ${bus.status}${
          bus.delayMinutes > 0 ? ` (+${bus.delayMinutes} min)` : ''
        }. Next stop: ${bus.nextStopName} in ${bus.etaToNextStopMins} min.`,
        reason: 'Live Status Check',
        delayMinutes: bus.delayMinutes,
        severity: bus.status === 'Delayed' ? 'warning' : 'info',
        createdAtIso: new Date().toISOString(),
        active: true,
        issuedBy: 'Smart Yatra',
      });
    },
    [triggerPushNotification]
  );

  const handleAdminLogin = (token: string, name: string) => {
    setAdminToken(token);
    setOfficerName(name);
    try {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
      localStorage.setItem(OFFICER_STORAGE_KEY, name);
    } catch {
      // ignore storage errors
    }
  };

  const handleAdminLogout = async () => {
    if (adminToken) {
      fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    setAdminToken(null);
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      localStorage.removeItem(OFFICER_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const handleSnapshotUpdate = (updated: TransitStateSnapshot) => {
    setSnapshot(updated);
    const active = updated.alerts.filter((a) => a.active);
    for (const alert of active) {
      if (!seenAlertIdsRef.current.has(alert.id)) {
        seenAlertIdsRef.current.add(alert.id);
        triggerPushNotification(alert);
      }
    }
  };

  const handleQuotaError = useCallback(() => {
    setQuotaBannerVisible(true);
  }, []);

  const routes = snapshot?.routes ?? [];
  const buses = snapshot?.buses ?? [];
  const alerts = snapshot?.alerts ?? [];
  const stats = snapshot?.stats ?? {
    activeBuses: 0,
    totalRoutes: 0,
    onTimePct: 100,
    activeAlerts: 0,
    delayedBuses: 0,
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <QuotaBanner
        visible={quotaBannerVisible}
        onDismiss={() => setQuotaBannerVisible(false)}
      />

      <Header
        currentView={view}
        onNavigate={setView}
        isAdminAuthenticated={Boolean(adminToken)}
      />

      <main className="flex-1">
        {loadError && !snapshot && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
              {loadError}
            </div>
          </div>
        )}

        {view === 'home' && (
          <LandingView
            routes={routes}
            buses={buses}
            alerts={alerts}
            stats={stats}
            onTrackBus={handleTrackBus}
            onViewRoutes={() => setView('routes')}
          />
        )}

        {view === 'track' && (
          <TrackBusView
            buses={buses}
            routes={routes}
            alerts={alerts}
            selectedBusNumber={selectedBusNumber}
            onSelectBus={setSelectedBusNumber}
            pushEnabled={pushEnabled}
            pushSupported={pushSupported}
            onEnablePush={handleEnablePush}
            onSendTestPush={handleSendTestPush}
            onQuotaError={handleQuotaError}
          />
        )}

        {view === 'routes' && (
          <RoutesView
            routes={routes}
            buses={buses}
            onTrackBus={handleTrackBus}
          />
        )}

        {view === 'admin' && (
          <AdminView
            token={adminToken}
            officerName={officerName}
            routes={routes}
            buses={buses}
            alerts={alerts}
            stats={stats}
            onLogin={handleAdminLogin}
            onLogout={handleAdminLogout}
            onSnapshotUpdate={handleSnapshotUpdate}
            onTrackBus={handleTrackBus}
          />
        )}
      </main>

      <Footer onNavigate={setView} />

      {/* Live Push Delay Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)]"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="animate-slide-up bg-white border border-slate-200 rounded-xl shadow-lg p-4 flex items-start gap-3"
            >
              <AlertTriangle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  toast.severity === 'critical'
                    ? 'text-[#B91C1C]'
                    : toast.severity === 'warning'
                    ? 'text-[#B45309]'
                    : 'text-[#1E40AF]'
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-mono font-semibold text-slate-500">
                  {toast.busNumber}
                </p>
                <p className="text-sm font-semibold text-slate-900 mt-0.5">
                  {toast.title}
                </p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {toast.message}
                </p>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                className="p-1 text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
