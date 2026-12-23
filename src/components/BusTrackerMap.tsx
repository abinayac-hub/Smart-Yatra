/// <reference types="google.maps" />
import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMapView,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Bus as BusIcon, Crosshair } from 'lucide-react';
import type { Bus, BusRoute, BusStop } from '../../shared/types.ts';
import { addMinutesToTimeString } from '../utils/format.ts';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

interface BusTrackerMapProps {
  selectedBus: Bus;
  selectedRoute: BusRoute;
  allBuses: Bus[];
  onSelectBus: (busNumber: string) => void;
  onQuotaError: () => void;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function serializeLatLng(lat: number, lng: number): string {
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

function RoutePolylineLayer({
  route,
  onQuotaError,
}: {
  route: BusRoute;
  onQuotaError: () => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const routeRef = useRef(route);
  const onQuotaErrorRef = useRef(onQuotaError);

  useEffect(() => {
    routeRef.current = route;
    onQuotaErrorRef.current = onQuotaError;
  });

  const firstStop = route.stops[0];
  const lastStop = route.stops[route.stops.length - 1];
  const originKey = firstStop ? serializeLatLng(firstStop.lat, firstStop.lng) : '';
  const destinationKey = lastStop ? serializeLatLng(lastStop.lat, lastStop.lng) : '';
  const routeIdKey = route.id;

  useEffect(() => {
    if (!map || !originKey || !destinationKey) return;

    const clearPolylines = () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };

    const drawFallbackCorridor = () => {
      clearPolylines();
      const currentRoute = routeRef.current;
      const fallbackPath =
        currentRoute.corridorPath.length >= 2
          ? currentRoute.corridorPath
          : currentRoute.stops.map((s) => ({ lat: s.lat, lng: s.lng }));
      const polyline = new google.maps.Polyline({
        path: fallbackPath,
        strokeColor: '#1E40AF',
        strokeOpacity: 0.88,
        strokeWeight: 5,
        map,
      });
      polylinesRef.current = [polyline];
      const bounds = new google.maps.LatLngBounds();
      fallbackPath.forEach((pt) => bounds.extend(pt));
      map.fitBounds(bounds, 56);
    };

    const requestKey = `${routeIdKey}:${originKey}->${destinationKey}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    if (!routesLib) {
      drawFallbackCorridor();
      return;
    }

    let cancelled = false;
    const currentRoute = routeRef.current;
    const origin = { lat: currentRoute.stops[0].lat, lng: currentRoute.stops[0].lng };
    const destination = {
      lat: currentRoute.stops[currentRoute.stops.length - 1].lat,
      lng: currentRoute.stops[currentRoute.stops.length - 1].lng,
    };
    const intermediates = currentRoute.stops
      .slice(1, -1)
      .map((s) => ({ location: { lat: s.lat, lng: s.lng } }));

    let activePromise: ComputeRoutesPromise;
    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      clearPolylines();
      drawFallbackCorridor();
      activePromise = routesLib.Route.computeRoutes({
        origin,
        destination,
        ...(intermediates.length > 0 ? { intermediates } : {}),
        travelMode: 'DRIVING',
        fields: ['path', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes: computed }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        if (!computed || computed.length === 0) return;

        clearPolylines();
        const primaryRoute = computed[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((p: google.maps.Polyline) => {
          p.setOptions({
            strokeColor: '#1E40AF',
            strokeOpacity: 0.92,
            strokeWeight: 5,
          });
          p.setMap(map);
        });
        polylinesRef.current = newPolylines;
        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 56);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('429')
        ) {
          onQuotaErrorRef.current();
        }
        // Keep the fallback highway corridor polyline rendered cleanly
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, routeIdKey, originKey, destinationKey]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function StopMarker({
  stop,
  index,
  total,
  bus,
}: {
  stop: BusStop;
  index: number;
  total: number;
  bus: Bus;
}) {
  const [open, setOpen] = useState(false);
  const [markerRef, marker] = useAdvancedMarkerRef();
  const isOrigin = index === 0;
  const isDestination = index === total - 1;
  const isPassed = index <= bus.currentStopIndex;
  const scheduledTime = addMinutesToTimeString(bus.departureTime, stop.scheduledOffsetMins);
  const expectedTime = addMinutesToTimeString(
    bus.departureTime,
    stop.scheduledOffsetMins + bus.delayMinutes
  );

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: stop.lat, lng: stop.lng }}
        title={stop.name}
        onClick={() => setOpen((prev) => !prev)}
        zIndex={isDestination || isOrigin ? 25 : 15}
      >
        {isOrigin || isDestination ? (
          <Pin
            background={isDestination ? '#0F172A' : '#1E40AF'}
            borderColor="#FFFFFF"
            glyphColor="#FFFFFF"
            scale={1.05}
          />
        ) : (
          <div
            className={`w-3.5 h-3.5 rounded-full border-2 border-white shadow-sm ${
              isPassed ? 'bg-[#1E40AF]' : 'bg-slate-400'
            }`}
          />
        )}
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} maxWidth={240} onCloseClick={() => setOpen(false)}>
          <div className="text-slate-900 font-sans">
            <p className="text-[11px] font-medium text-slate-500">
              {isOrigin ? 'Origin Terminal' : isDestination ? 'Destination Terminal' : `Stop ${index + 1}`}
              {stop.platform ? ` · ${stop.platform}` : ''}
            </p>
            <p className="text-sm font-semibold mt-0.5">{stop.name}</p>
            <div className="mt-2 flex items-center justify-between gap-4 text-xs text-slate-600 tabular-nums font-mono">
              <span>Sched {scheduledTime}</span>
              <span className={bus.delayMinutes > 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#15803D] font-semibold'}>
                Exp {expectedTime}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
              {stop.distanceKm} km from origin
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function ActiveBusMarker({
  bus,
  isSelected,
  onClick,
}: {
  bus: Bus;
  isSelected: boolean;
  onClick: () => void;
}) {
  const [infoOpen, setInfoOpen] = useState(false);
  const [markerRef, marker] = useAdvancedMarkerRef();

  const statusColor =
    bus.status === 'Delayed'
      ? '#B91C1C'
      : bus.status === 'Stopped'
      ? '#B45309'
      : '#1E40AF';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: bus.currentLat, lng: bus.currentLng }}
        title={`${bus.busNumber} · ${bus.status}`}
        onClick={() => {
          onClick();
          setInfoOpen(true);
        }}
        zIndex={isSelected ? 50 : 20}
      >
        {isSelected ? (
          <div className="flex flex-col items-center cursor-pointer -translate-y-2">
            <div
              className="px-2.5 py-1 rounded-md text-white font-mono text-[11px] font-semibold shadow-md border border-white/80 whitespace-nowrap"
              style={{ backgroundColor: statusColor }}
            >
              {bus.busNumber}
            </div>
            <div
              className="w-8 h-8 rounded-full border-2 border-white shadow-lg flex items-center justify-center text-white mt-1"
              style={{ backgroundColor: statusColor }}
            >
              <BusIcon className="w-4 h-4" />
            </div>
          </div>
        ) : (
          <div
            className="w-6 h-6 rounded-full border-2 border-white bg-slate-700 hover:bg-[#1E40AF] text-white shadow flex items-center justify-center transition-colors cursor-pointer"
            title={`Track ${bus.busNumber}`}
          >
            <BusIcon className="w-3 h-3" />
          </div>
        )}
      </AdvancedMarker>
      {isSelected && infoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={250} onCloseClick={() => setInfoOpen(false)}>
          <div className="font-sans text-slate-900">
            <p className="font-mono text-xs font-semibold text-[#1E40AF]">{bus.busNumber}</p>
            <p className="text-xs text-slate-600 mt-0.5">{bus.corporation} · {bus.serviceType}</p>
            <div className="mt-2 pt-2 border-t border-slate-100 text-xs space-y-1 text-slate-700">
              <p>
                Status:{' '}
                <strong className={bus.status === 'Delayed' ? 'text-[#B91C1C]' : 'text-[#15803D]'}>
                  {bus.status}
                  {bus.delayMinutes > 0 ? ` (+${bus.delayMinutes}m)` : ''}
                </strong>
              </p>
              <p className="tabular-nums">Speed: {bus.speedKmh} km/h</p>
              <p>Next stop: {bus.nextStopName}</p>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapCameraController({
  bus,
  recenterSignal,
}: {
  bus: Bus;
  recenterSignal: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || recenterSignal === 0) return;
    map.panTo({ lat: bus.currentLat, lng: bus.currentLng });
    if ((map.getZoom() ?? 8) < 10) {
      map.setZoom(11);
    }
  }, [map, recenterSignal, bus.currentLat, bus.currentLng]);

  return null;
}

export function BusTrackerMap({
  selectedBus,
  selectedRoute,
  allBuses,
  onSelectBus,
  onQuotaError,
}: BusTrackerMapProps) {
  const [recenterSignal, setRecenterSignal] = useState(0);

  if (!MAPS_API_KEY) {
    return (
      <div className="w-full h-[460px] lg:h-[560px] bg-slate-100 border border-slate-200 rounded-xl flex flex-col items-center justify-center p-8 text-center">
        <BusIcon className="w-10 h-10 text-slate-400 mb-3" />
        <h3 className="font-display text-lg font-semibold text-slate-900">
          Interactive map awaiting API key
        </h3>
        <p className="mt-1.5 text-sm text-slate-600 max-w-md">
          Configure <code className="font-mono text-xs bg-white px-1.5 py-0.5 rounded border border-slate-200">VITE_GOOGLE_MAPS_API_KEY</code> to render live GPS locations and route directions on Google Maps.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[460px] lg:h-[560px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <APIProvider
        apiKey={MAPS_API_KEY}
        libraries={['marker', 'routes']}
        language="en"
        region="IN"
      >
        <GoogleMapView
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={{ lat: selectedBus.currentLat, lng: selectedBus.currentLng }}
          defaultZoom={9}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={true}
          style={{ width: '100%', height: '100%' }}
        >
          <RoutePolylineLayer route={selectedRoute} onQuotaError={onQuotaError} />
          <MapCameraController bus={selectedBus} recenterSignal={recenterSignal} />

          {selectedRoute.stops.map((stop, idx) => (
            <StopMarker
              key={stop.id}
              stop={stop}
              index={idx}
              total={selectedRoute.stops.length}
              bus={selectedBus}
            />
          ))}

          {allBuses.map((bus) => (
            <ActiveBusMarker
              key={bus.busNumber}
              bus={bus}
              isSelected={bus.busNumber === selectedBus.busNumber}
              onClick={() => onSelectBus(bus.busNumber)}
            />
          ))}
        </GoogleMapView>
      </APIProvider>

      {/* Clean corner map overlay for recenter action */}
      <button
        type="button"
        onClick={() => setRecenterSignal((s) => s + 1)}
        className="absolute bottom-5 left-4 z-10 inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 text-xs font-semibold rounded-lg shadow-sm transition-colors cursor-pointer"
      >
        <Crosshair className="w-3.5 h-3.5 text-[#1E40AF]" />
        <span>Center on {selectedBus.busNumber}</span>
      </button>

      {/* Live coordinate readout */}
      <div className="absolute top-3 left-3 z-10 px-3 py-1.5 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg text-[11px] font-mono tabular-nums text-slate-700 shadow-sm">
        {selectedBus.currentLat.toFixed(4)}° N, {selectedBus.currentLng.toFixed(4)}° E
      </div>
    </div>
  );
}
