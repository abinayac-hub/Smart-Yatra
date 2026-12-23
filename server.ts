import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { SEED_ALERTS, SEED_BUSES, SEED_ROUTES } from './server/data.ts';
import type {
  AlertSeverity,
  Bus,
  BusRoute,
  BusServiceType,
  BusStatus,
  DelayAlert,
  HourlyWeatherSlice,
  LatLngPoint,
  TransitStateSnapshot,
  WeatherReport,
} from './shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'transit-state.json');

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@smartyatra.gov';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'SmartYatra2026';

interface StoredState {
  routes: BusRoute[];
  buses: Array<{
    busNumber: string;
    routeId: string;
    corporation: string;
    serviceType: BusServiceType;
    depot: string;
    driverName: string;
    status: BusStatus;
    delayMinutes: number;
    occupancyPct: number;
    departureTime: string;
    speedKmh: number;
    progress: number;
    direction: 1 | -1;
    acEnabled: boolean;
    wheelchairAccessible: boolean;
    delayReason?: string;
  }>;
  alerts: DelayAlert[];
}

function loadState(): StoredState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as StoredState;
      if (Array.isArray(parsed.routes) && Array.isArray(parsed.buses) && Array.isArray(parsed.alerts)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to read persisted transit state, falling back to seeds:', err);
  }
  return {
    routes: SEED_ROUTES,
    buses: SEED_BUSES.map((b) => ({ ...b })),
    alerts: SEED_ALERTS.map((a) => ({ ...a })),
  };
}

function saveState(state: StoredState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist transit state:', err);
  }
}

const state: StoredState = loadState();
const adminTokens = new Set<string>();
const weatherCache: Record<string, { expiresAt: number; data: WeatherReport }> = {};

function normalizeBusNumber(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function computeHeading(from: LatLngPoint, to: LatLngPoint): number {
  const y = Math.sin(((to.lng - from.lng) * Math.PI) / 180) * Math.cos((to.lat * Math.PI) / 180);
  const x =
    Math.cos((from.lat * Math.PI) / 180) * Math.sin((to.lat * Math.PI) / 180) -
    Math.sin((from.lat * Math.PI) / 180) *
      Math.cos((to.lat * Math.PI) / 180) *
      Math.cos(((to.lng - from.lng) * Math.PI) / 180);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

function interpolateCorridor(pathPoints: LatLngPoint[], progress: number, direction: 1 | -1) {
  const clamped = Math.max(0, Math.min(1, progress));
  if (pathPoints.length < 2) {
    const p = pathPoints[0] ?? { lat: 12.9716, lng: 77.5946 };
    return { lat: p.lat, lng: p.lng, headingDeg: 0 };
  }
  const segCount = pathPoints.length - 1;
  const scaled = clamped * segCount;
  const idx = Math.min(segCount - 1, Math.floor(scaled));
  const localT = scaled - idx;
  const a = pathPoints[idx];
  const b = pathPoints[idx + 1];
  const lat = a.lat + (b.lat - a.lat) * localT;
  const lng = a.lng + (b.lng - a.lng) * localT;
  const headingDeg = direction === 1 ? computeHeading(a, b) : computeHeading(b, a);
  return { lat, lng, headingDeg };
}

function hydrateBus(raw: StoredState['buses'][number], routes: BusRoute[]): Bus {
  const route = routes.find((r) => r.id === raw.routeId) ?? routes[0];
  const pos = interpolateCorridor(route.corridorPath, raw.progress, raw.direction);
  const stopCount = route.stops.length;
  const stopIdx = Math.min(
    stopCount - 1,
    Math.max(0, Math.floor(raw.progress * (stopCount - 1)))
  );
  const nextStopIdx =
    raw.direction === 1
      ? Math.min(stopCount - 1, stopIdx + 1)
      : Math.max(0, stopIdx);
  const nextStop = route.stops[nextStopIdx];
  const remainingFrac =
    raw.direction === 1
      ? Math.max(0, 1 - raw.progress)
      : Math.max(0, raw.progress);
  const baseDestEta = Math.round(remainingFrac * route.durationMins);
  const etaToDestinationMins = Math.max(1, baseDestEta + raw.delayMinutes);
  const segFrac = 1 / Math.max(1, stopCount - 1);
  const nextStopTarget =
    raw.direction === 1 ? (stopIdx + 1) * segFrac : stopIdx * segFrac;
  const distFracToNext = Math.max(0.02, Math.abs(nextStopTarget - raw.progress));
  const etaToNextStopMins = Math.max(
    1,
    Math.round(distFracToNext * route.durationMins + Math.round(raw.delayMinutes * 0.4))
  );

  return {
    ...raw,
    currentLat: Number(pos.lat.toFixed(5)),
    currentLng: Number(pos.lng.toFixed(5)),
    headingDeg: Math.round(pos.headingDeg),
    currentStopIndex: stopIdx,
    nextStopName: nextStop?.name ?? route.destination,
    etaToNextStopMins,
    etaToDestinationMins,
    lastUpdatedIso: new Date().toISOString(),
  };
}

// Smooth real-time GPS movement tick on server (every 2.5 seconds)
setInterval(() => {
  for (const bus of state.buses) {
    if (bus.status === 'Stopped' || bus.status === 'Maintenance') continue;
    const speedFactor = bus.status === 'Delayed' ? 0.0022 : 0.0042;
    bus.progress += bus.direction * speedFactor;
    if (bus.progress >= 0.96) {
      bus.progress = 0.96;
      bus.direction = -1;
    } else if (bus.progress <= 0.04) {
      bus.progress = 0.04;
      bus.direction = 1;
    }
  }
}, 2500);

function buildSnapshot(): TransitStateSnapshot {
  const buses = state.buses.map((b) => hydrateBus(b, state.routes));
  const operationalBuses = buses.filter((b) => b.status !== 'Maintenance');
  const onTimeBuses = operationalBuses.filter((b) => b.status !== 'Delayed');
  const delayedBuses = buses.filter((b) => b.status === 'Delayed').length;
  const activeAlerts = state.alerts.filter((a) => a.active).length;

  return {
    serverTimeIso: new Date().toISOString(),
    routes: state.routes,
    buses,
    alerts: state.alerts.sort(
      (a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
    ),
    stats: {
      activeBuses: operationalBuses.length,
      totalRoutes: state.routes.length,
      onTimePct:
        operationalBuses.length > 0
          ? Math.round((onTimeBuses.length / operationalBuses.length) * 100)
          : 100,
      activeAlerts,
      delayedBuses,
    },
  };
}

function buildTravelAdvisory(condition: string, tempC: number, precipPct: number, windKmh: number): string {
  const lower = condition.toLowerCase();
  if (lower.includes('thunder') || lower.includes('storm')) {
    return 'Thunderstorms forecast at destination. Allow 15–20 extra minutes and carry rain protection.';
  }
  if (lower.includes('rain') || lower.includes('drizzle') || precipPct >= 60) {
    return 'Wet roads likely near arrival terminal. Consider carrying an umbrella and allowing buffer time.';
  }
  if (lower.includes('fog') || lower.includes('mist')) {
    return 'Low visibility conditions may slow evening departures along highway segments.';
  }
  if (tempC >= 35) {
    return 'Warm weather at destination. Stay hydrated and prefer AC Express coaches where available.';
  }
  if (windKmh >= 30) {
    return 'Breezy arrival conditions reported. Highway traffic is moving normally.';
  }
  return 'Favorable travel weather at destination. Bus schedules are expected to operate normally.';
}

function mapWmoCode(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code === 1) return 'Mainly Clear';
  if (code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Misty Fog';
  if (code >= 51 && code <= 57) return 'Light Drizzle';
  if (code >= 61 && code <= 65) return 'Rain Showers';
  if (code >= 66 && code <= 67) return 'Freezing Rain';
  if (code >= 71 && code <= 77) return 'Light Snow';
  if (code >= 80 && code <= 82) return 'Passing Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Partly Cloudy';
}

function degToCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8] ?? 'N';
}

async function fetchGoogleWeather(
  lat: number,
  lng: number,
  city: string,
  apiKey: string
): Promise<{ report?: WeatherReport; quotaExceeded?: boolean; failedReason?: string }> {
  const headers = {
    'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
  };

  const currentUrl = new URL('https://weather.googleapis.com/v1/currentConditions:lookup');
  currentUrl.searchParams.set('key', apiKey);
  currentUrl.searchParams.set('location.latitude', String(lat));
  currentUrl.searchParams.set('location.longitude', String(lng));
  currentUrl.searchParams.set('unitsSystem', 'METRIC');

  const currentRes = await fetch(currentUrl.toString(), { method: 'GET', headers });
  if (currentRes.status === 429) {
    return { quotaExceeded: true, failedReason: 'RESOURCE_EXHAUSTED' };
  }
  if (!currentRes.ok) {
    const errText = await currentRes.text().catch(() => '');
    if (errText.includes('RESOURCE_EXHAUSTED') || errText.includes('QuotaExceeded')) {
      return { quotaExceeded: true, failedReason: 'RESOURCE_EXHAUSTED' };
    }
    return { failedReason: `HTTP ${currentRes.status}` };
  }

  const cur = (await currentRes.json()) as Record<string, any>;

  const hourly: HourlyWeatherSlice[] = [];
  try {
    const hourlyUrl = new URL('https://weather.googleapis.com/v1/forecast/hours:lookup');
    hourlyUrl.searchParams.set('key', apiKey);
    hourlyUrl.searchParams.set('location.latitude', String(lat));
    hourlyUrl.searchParams.set('location.longitude', String(lng));
    hourlyUrl.searchParams.set('hours', '6');
    hourlyUrl.searchParams.set('pageSize', '6');
    hourlyUrl.searchParams.set('unitsSystem', 'METRIC');
    const hRes = await fetch(hourlyUrl.toString(), { method: 'GET', headers });
    if (hRes.ok) {
      const hJson = (await hRes.json()) as Record<string, any>;
      for (const item of (hJson.forecastHours ?? []).slice(0, 6)) {
        const dt = item.displayDateTime ?? {};
        const hr = typeof dt.hours === 'number' ? dt.hours : 0;
        const suffix = hr >= 12 ? 'PM' : 'AM';
        const hr12 = hr % 12 === 0 ? 12 : hr % 12;
        hourly.push({
          timeLabel: `${hr12}:00 ${suffix}`,
          tempC: Math.round(Number(item.temperature?.degrees ?? 0)),
          conditionText: item.weatherCondition?.description?.text ?? 'Clear',
          precipChancePct: Number(item.precipitation?.probability?.percent ?? 0),
          windKmh: Math.round(Number(item.wind?.speed?.value ?? 0)),
          isDaytime: Boolean(item.isDaytime ?? true),
        });
      }
    }
  } catch {
    // Hourly forecast is supplemental; keep current observation if hourly fails
  }

  const tempC = Math.round(Number(cur.temperature?.degrees ?? 26));
  const feelsLikeC = Math.round(Number(cur.feelsLikeTemperature?.degrees ?? tempC));
  const conditionText = cur.weatherCondition?.description?.text ?? 'Partly Cloudy';
  const conditionCode = cur.weatherCondition?.type ?? 'PARTLY_CLOUDY';
  const precipChancePct = Number(cur.precipitation?.probability?.percent ?? 0);
  const windKmh = Math.round(Number(cur.wind?.speed?.value ?? 0));

  return {
    report: {
      city,
      lat,
      lng,
      tempC,
      feelsLikeC,
      humidityPct: Number(cur.relativeHumidity ?? 50),
      windKmh,
      windDirection: cur.wind?.direction?.cardinal?.replace(/_/g, ' ') ?? 'Variable',
      visibilityKm: Math.round(Number(cur.visibility?.distance ?? 10)),
      uvIndex: Number(cur.uvIndex ?? 3),
      precipChancePct,
      conditionText,
      conditionCode,
      isDaytime: Boolean(cur.isDaytime ?? true),
      advisory: buildTravelAdvisory(conditionText, tempC, precipChancePct, windKmh),
      observedAtIso: cur.currentTime ?? new Date().toISOString(),
      source: 'google-weather',
      hourly,
    },
  };
}

async function fetchOpenMeteoWeather(lat: number, lng: number, city: string): Promise<WeatherReport> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lng));
  url.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m'
  );
  url.searchParams.set(
    'hourly',
    'temperature_2m,precipitation_probability,weather_code,wind_speed_10m,is_day'
  );
  url.searchParams.set('forecast_hours', '6');
  url.searchParams.set('timezone', 'auto');

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Open-Meteo HTTP ${res.status}`);
  }
  const data = (await res.json()) as Record<string, any>;
  const cur = data.current ?? {};
  const tempC = Math.round(Number(cur.temperature_2m ?? 26));
  const feelsLikeC = Math.round(Number(cur.apparent_temperature ?? tempC));
  const windKmh = Math.round(Number(cur.wind_speed_10m ?? 10));
  const conditionText = mapWmoCode(Number(cur.weather_code ?? 2));
  const precipArr: number[] = data.hourly?.precipitation_probability ?? [];
  const precipChancePct = Math.round(Number(precipArr[0] ?? 10));

  const hourly: HourlyWeatherSlice[] = [];
  const times: string[] = data.hourly?.time ?? [];
  for (let i = 0; i < Math.min(6, times.length); i++) {
    const rawTime = times[i];
    const hourPart = Number((rawTime.split('T')[1] ?? '12:00').split(':')[0]);
    const suffix = hourPart >= 12 ? 'PM' : 'AM';
    const hr12 = hourPart % 12 === 0 ? 12 : hourPart % 12;
    hourly.push({
      timeLabel: `${hr12}:00 ${suffix}`,
      tempC: Math.round(Number(data.hourly?.temperature_2m?.[i] ?? tempC)),
      conditionText: mapWmoCode(Number(data.hourly?.weather_code?.[i] ?? 2)),
      precipChancePct: Math.round(Number(data.hourly?.precipitation_probability?.[i] ?? 0)),
      windKmh: Math.round(Number(data.hourly?.wind_speed_10m?.[i] ?? windKmh)),
      isDaytime: Boolean(data.hourly?.is_day?.[i] ?? 1),
    });
  }

  return {
    city,
    lat,
    lng,
    tempC,
    feelsLikeC,
    humidityPct: Math.round(Number(cur.relative_humidity_2m ?? 55)),
    windKmh,
    windDirection: degToCardinal(Number(cur.wind_direction_10m ?? 0)),
    visibilityKm: 10,
    uvIndex: Number(cur.is_day ? 4 : 0),
    precipChancePct,
    conditionText,
    conditionCode: String(cur.weather_code ?? 2),
    isDaytime: Boolean(cur.is_day ?? 1),
    advisory: buildTravelAdvisory(conditionText, tempC, precipChancePct, windKmh),
    observedAtIso: cur.time ? new Date(cur.time).toISOString() : new Date().toISOString(),
    source: 'open-meteo',
    hourly,
  };
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const authHeader = req.headers.authorization ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !adminTokens.has(token)) {
    res.status(401).json({ error: 'Unauthorized. Please sign in as a transit administrator.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'Smart Yatra Transit Server' });
  });

  app.get('/api/transit/state', (_req, res) => {
    res.json(buildSnapshot());
  });

  app.get('/api/transit/bus/:busNumber', (req, res) => {
    const target = normalizeBusNumber(req.params.busNumber ?? '');
    if (!target) {
      res.status(400).json({ error: 'Please provide a valid bus number.' });
      return;
    }
    const found = state.buses.find((b) => normalizeBusNumber(b.busNumber) === target);
    if (!found) {
      res.status(404).json({
        error: `No active government bus matched "${req.params.busNumber}". Try KA-01-G-1042 or TN-01-N-2208.`,
      });
      return;
    }
    const bus = hydrateBus(found, state.routes);
    const route = state.routes.find((r) => r.id === bus.routeId) ?? state.routes[0];
    const alerts = state.alerts.filter(
      (a) =>
        a.active &&
        (normalizeBusNumber(a.busNumber) === target || a.routeCode === route.code)
    );
    res.json({ bus, route, alerts, serverTimeIso: new Date().toISOString() });
  });

  app.get('/api/weather', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const city = typeof req.query.city === 'string' && req.query.city.trim() ? req.query.city.trim() : 'Destination';

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
      return;
    }

    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const cached = weatherCache[cacheKey];
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ ...cached.data, city });
      return;
    }

    const gmpKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    let quotaExceeded = false;

    if (gmpKey) {
      try {
        const gmpResult = await fetchGoogleWeather(lat, lng, city, gmpKey);
        if (gmpResult.report) {
          weatherCache[cacheKey] = {
            expiresAt: Date.now() + 10 * 60 * 1000,
            data: gmpResult.report,
          };
          res.json(gmpResult.report);
          return;
        }
        if (gmpResult.quotaExceeded) {
          quotaExceeded = true;
        }
      } catch (err) {
        console.warn('Google Weather API unavailable, checking Open-Meteo:', err);
      }
    }

    try {
      const liveFallback = await fetchOpenMeteoWeather(lat, lng, city);
      const report: WeatherReport = {
        ...liveFallback,
        ...(quotaExceeded ? { quotaExceeded: true } : {}),
      };
      weatherCache[cacheKey] = {
        expiresAt: Date.now() + 10 * 60 * 1000,
        data: report,
      };
      res.json(report);
    } catch (err) {
      console.error('Weather lookup error:', err);
      res.status(502).json({
        error: 'Destination weather is temporarily unavailable. Please try again shortly.',
        quotaExceeded,
      });
    }
  });

  // Admin authentication routes
  app.post('/api/admin/login', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!email || !password) {
      res.status(400).json({ error: 'Officer ID and passcode are required.' });
      return;
    }
    if (email !== ADMIN_EMAIL.toLowerCase() || password !== ADMIN_PASSWORD) {
      res.status(401).json({ error: 'Invalid credentials. Please verify your Officer ID and passcode.' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    adminTokens.add(token);
    res.json({
      token,
      officer: {
        email: ADMIN_EMAIL,
        name: 'Regional Control Officer',
        division: 'State Transport Command',
      },
    });
  });

  app.get('/api/admin/session', (req, res) => {
    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const valid = Boolean(token && adminTokens.has(token));
    res.json({ authenticated: valid });
  });

  app.post('/api/admin/logout', (req, res) => {
    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token) adminTokens.delete(token);
    res.json({ ok: true });
  });

  // Admin fleet mutations
  app.patch('/api/admin/bus/:busNumber', requireAdmin, (req, res) => {
    const target = normalizeBusNumber(req.params.busNumber ?? '');
    const bus = state.buses.find((b) => normalizeBusNumber(b.busNumber) === target);
    if (!bus) {
      res.status(404).json({ error: 'Bus not found.' });
      return;
    }

    const allowedStatuses: BusStatus[] = [
      'On Time',
      'Delayed',
      'Approaching',
      'Stopped',
      'Maintenance',
    ];
    const previousStatus = bus.status;
    const previousDelay = bus.delayMinutes;

    if (typeof req.body?.status === 'string' && allowedStatuses.includes(req.body.status as BusStatus)) {
      bus.status = req.body.status as BusStatus;
    }
    if (typeof req.body?.delayMinutes === 'number' && Number.isFinite(req.body.delayMinutes)) {
      bus.delayMinutes = Math.max(0, Math.min(240, Math.round(req.body.delayMinutes)));
    }
    if (typeof req.body?.occupancyPct === 'number' && Number.isFinite(req.body.occupancyPct)) {
      bus.occupancyPct = Math.max(0, Math.min(100, Math.round(req.body.occupancyPct)));
    }
    if (typeof req.body?.departureTime === 'string' && req.body.departureTime.trim()) {
      bus.departureTime = req.body.departureTime.trim().slice(0, 10);
    }
    if (typeof req.body?.delayReason === 'string') {
      bus.delayReason = req.body.delayReason.trim().slice(0, 160);
    }
    if (bus.status === 'On Time') {
      bus.delayMinutes = 0;
      bus.delayReason = '';
    } else if (bus.status === 'Delayed' && bus.delayMinutes === 0) {
      bus.delayMinutes = 10;
    }

    const route = state.routes.find((r) => r.id === bus.routeId);
    // Automatically emit a push delay alert if newly delayed or delay grew meaningfully
    if (
      route &&
      bus.status === 'Delayed' &&
      (previousStatus !== 'Delayed' || bus.delayMinutes >= previousDelay + 5)
    ) {
      const alert: DelayAlert = {
        id: `alt-${Date.now()}`,
        busNumber: bus.busNumber,
        routeCode: route.code,
        routeName: route.name,
        title: `${bus.delayMinutes}-minute delay on ${bus.busNumber}`,
        message: bus.delayReason
          ? `Bus ${bus.busNumber} on ${route.name} is delayed by ${bus.delayMinutes} minutes. Reason: ${bus.delayReason}.`
          : `Bus ${bus.busNumber} on ${route.name} is currently delayed by ${bus.delayMinutes} minutes. Arrival times updated automatically.`,
        reason: bus.delayReason || 'Operational Delay',
        delayMinutes: bus.delayMinutes,
        severity: bus.delayMinutes >= 20 ? 'critical' : 'warning',
        createdAtIso: new Date().toISOString(),
        active: true,
        issuedBy: 'Regional Control Officer',
      };
      state.alerts.unshift(alert);
    }

    // Recompute parent route status
    if (route) {
      const routeBuses = state.buses.filter((b) => b.routeId === route.id);
      const anySevere = routeBuses.some((b) => b.delayMinutes >= 15);
      const anyDelayed = routeBuses.some((b) => b.status === 'Delayed');
      route.status = anySevere ? 'Service Advisory' : anyDelayed ? 'Minor Delay' : 'On Time';
    }

    saveState(state);
    res.json({ bus: hydrateBus(bus, state.routes), snapshot: buildSnapshot() });
  });

  app.post('/api/admin/bus', requireAdmin, (req, res) => {
    const busNumber = String(req.body?.busNumber ?? '').trim().toUpperCase();
    const routeId = String(req.body?.routeId ?? '').trim();
    const depot = String(req.body?.depot ?? '').trim() || 'Central Depot';
    const driverName = String(req.body?.driverName ?? '').trim() || 'Assigned Driver';
    const departureTime = String(req.body?.departureTime ?? '').trim() || '10:00';
    const serviceType = (String(req.body?.serviceType ?? 'Electric AC') as BusServiceType);

    if (!busNumber || busNumber.length < 5) {
      res.status(400).json({ error: 'Please enter a valid registration bus number (e.g., KA-01-G-2050).' });
      return;
    }
    const route = state.routes.find((r) => r.id === routeId);
    if (!route) {
      res.status(400).json({ error: 'Please select a valid route corridor.' });
      return;
    }
    if (state.buses.some((b) => normalizeBusNumber(b.busNumber) === normalizeBusNumber(busNumber))) {
      res.status(409).json({ error: `Bus ${busNumber} is already registered in the fleet.` });
      return;
    }

    const newBus: StoredState['buses'][number] = {
      busNumber,
      routeId: route.id,
      corporation: route.corporation,
      serviceType,
      depot,
      driverName,
      status: 'On Time',
      delayMinutes: 0,
      occupancyPct: 28,
      departureTime,
      speedKmh: 52,
      progress: 0.12,
      direction: 1,
      acEnabled: serviceType === 'Electric AC' || serviceType === 'Intercity Volvo',
      wheelchairAccessible: true,
    };
    state.buses.push(newBus);
    saveState(state);
    res.status(201).json({ bus: hydrateBus(newBus, state.routes), snapshot: buildSnapshot() });
  });

  app.post('/api/admin/alert', requireAdmin, (req, res) => {
    const busNumberRaw = String(req.body?.busNumber ?? '').trim().toUpperCase();
    const reason = String(req.body?.reason ?? 'Traffic Congestion').trim().slice(0, 80);
    const delayMinutes = Math.max(0, Math.min(240, Math.round(Number(req.body?.delayMinutes ?? 10))));
    const message = String(req.body?.message ?? '').trim().slice(0, 280);
    const severityRaw = String(req.body?.severity ?? 'warning');
    const severity: AlertSeverity =
      severityRaw === 'critical' || severityRaw === 'info' ? severityRaw : 'warning';

    const bus = state.buses.find(
      (b) => normalizeBusNumber(b.busNumber) === normalizeBusNumber(busNumberRaw)
    );
    if (!bus) {
      res.status(404).json({ error: 'Select a valid active bus for the notification.' });
      return;
    }
    const route = state.routes.find((r) => r.id === bus.routeId);
    if (!route) {
      res.status(400).json({ error: 'Route not found for selected bus.' });
      return;
    }

    if (delayMinutes > 0 && severity !== 'info') {
      bus.status = 'Delayed';
      bus.delayMinutes = delayMinutes;
      bus.delayReason = reason;
      route.status = delayMinutes >= 15 ? 'Service Advisory' : 'Minor Delay';
    }

    const alert: DelayAlert = {
      id: `alt-${Date.now()}`,
      busNumber: bus.busNumber,
      routeCode: route.code,
      routeName: route.name,
      title:
        delayMinutes > 0
          ? `${delayMinutes}-min delay · ${reason}`
          : `${reason} update · ${bus.busNumber}`,
      message:
        message ||
        `Passengers tracking ${bus.busNumber} (${route.name}): ${reason}. Expected delay of ${delayMinutes} minutes.`,
      reason,
      delayMinutes,
      severity,
      createdAtIso: new Date().toISOString(),
      active: true,
      issuedBy: 'Regional Control Officer',
    };
    state.alerts.unshift(alert);
    saveState(state);
    res.status(201).json({ alert, snapshot: buildSnapshot() });
  });

  app.delete('/api/admin/alert/:id', requireAdmin, (req, res) => {
    const id = req.params.id;
    const alert = state.alerts.find((a) => a.id === id);
    if (!alert) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    alert.active = false;
    saveState(state);
    res.json({ ok: true, snapshot: buildSnapshot() });
  });

  app.post('/api/admin/route', requireAdmin, (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    const origin = String(req.body?.origin ?? '').trim();
    const destination = String(req.body?.destination ?? '').trim();
    const destinationCity = String(req.body?.destinationCity ?? destination).trim();
    const corporation = String(req.body?.corporation ?? 'State Road Transport').trim();
    const serviceType = (String(req.body?.serviceType ?? 'Express') as BusServiceType);
    const distanceKm = Math.max(5, Math.round(Number(req.body?.distanceKm ?? 80)));
    const durationMins = Math.max(15, Math.round(Number(req.body?.durationMins ?? 120)));
    const fareInr = Math.max(10, Math.round(Number(req.body?.fareInr ?? 150)));
    const frequencyMins = Math.max(5, Math.round(Number(req.body?.frequencyMins ?? 30)));

    if (!name || !code || !origin || !destination) {
      res.status(400).json({ error: 'Route name, code, origin, and destination are required.' });
      return;
    }

    const baseLat = 12.97;
    const baseLng = 77.59;
    const newRoute: BusRoute = {
      id: `rt-${Date.now()}`,
      code,
      name,
      origin,
      destination,
      destinationCity,
      corporation,
      serviceType,
      distanceKm,
      durationMins,
      fareInr,
      frequencyMins,
      firstDeparture: String(req.body?.firstDeparture ?? '05:30'),
      lastDeparture: String(req.body?.lastDeparture ?? '22:30'),
      status: 'On Time',
      stops: [
        { id: `st-${Date.now()}-1`, name: origin, city: origin, lat: baseLat, lng: baseLng, scheduledOffsetMins: 0, distanceKm: 0, platform: 'Bay 1' },
        { id: `st-${Date.now()}-2`, name: destination, city: destinationCity, lat: baseLat + 0.35, lng: baseLng + 0.25, scheduledOffsetMins: durationMins, distanceKm, platform: 'Bay 2' },
      ],
      corridorPath: [
        { lat: baseLat, lng: baseLng },
        { lat: baseLat + 0.18, lng: baseLng + 0.12 },
        { lat: baseLat + 0.35, lng: baseLng + 0.25 },
      ],
    };

    state.routes.push(newRoute);
    saveState(state);
    res.status(201).json({ route: newRoute, snapshot: buildSnapshot() });
  });

  // Vite middleware in development, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Yatra server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Smart Yatra server:', err);
  process.exit(1);
});
