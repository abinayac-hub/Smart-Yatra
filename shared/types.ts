export type BusServiceType =
  | 'Electric AC'
  | 'Express'
  | 'Superfast'
  | 'City Shuttle'
  | 'Intercity Volvo';

export type BusStatus =
  | 'On Time'
  | 'Delayed'
  | 'Approaching'
  | 'Stopped'
  | 'Maintenance';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface BusStop {
  id: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
  scheduledOffsetMins: number;
  distanceKm: number;
  platform?: string;
}

export interface BusRoute {
  id: string;
  code: string;
  name: string;
  origin: string;
  destination: string;
  destinationCity: string;
  corporation: string;
  serviceType: BusServiceType;
  distanceKm: number;
  durationMins: number;
  fareInr: number;
  frequencyMins: number;
  firstDeparture: string;
  lastDeparture: string;
  status: 'On Time' | 'Minor Delay' | 'Service Advisory';
  stops: BusStop[];
  corridorPath: LatLngPoint[];
}

export interface Bus {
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
  progress: number; // 0..1 along route corridor
  direction: 1 | -1;
  currentLat: number;
  currentLng: number;
  headingDeg: number;
  currentStopIndex: number;
  nextStopName: string;
  etaToNextStopMins: number;
  etaToDestinationMins: number;
  lastUpdatedIso: string;
  acEnabled: boolean;
  wheelchairAccessible: boolean;
  delayReason?: string;
}

export interface DelayAlert {
  id: string;
  busNumber: string;
  routeCode: string;
  routeName: string;
  title: string;
  message: string;
  reason: string;
  delayMinutes: number;
  severity: AlertSeverity;
  createdAtIso: string;
  active: boolean;
  issuedBy: string;
}

export interface HourlyWeatherSlice {
  timeLabel: string;
  tempC: number;
  conditionText: string;
  precipChancePct: number;
  windKmh: number;
  isDaytime: boolean;
}

export interface WeatherReport {
  city: string;
  lat: number;
  lng: number;
  tempC: number;
  feelsLikeC: number;
  humidityPct: number;
  windKmh: number;
  windDirection: string;
  visibilityKm: number;
  uvIndex: number;
  precipChancePct: number;
  conditionText: string;
  conditionCode: string;
  isDaytime: boolean;
  advisory: string;
  observedAtIso: string;
  source: 'google-weather' | 'open-meteo';
  hourly: HourlyWeatherSlice[];
  quotaExceeded?: boolean;
}

export interface TransitStateSnapshot {
  serverTimeIso: string;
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
}

export type AppView = 'home' | 'track' | 'routes' | 'admin';
