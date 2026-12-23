import type { BusStatus } from '../../shared/types.ts';

export function formatDuration(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  if (safe < 60) return `${safe} min`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function addMinutesToTimeString(hhmm: string, addMins: number): string {
  const [hStr, mStr] = hhmm.split(':');
  const baseH = Number(hStr);
  const baseM = Number(mStr);
  if (!Number.isFinite(baseH) || !Number.isFinite(baseM)) return hhmm;
  const total = ((baseH * 60 + baseM + Math.round(addMins)) % 1440 + 1440) % 1440;
  const outH = Math.floor(total / 60);
  const outM = total % 60;
  return `${String(outH).padStart(2, '0')}:${String(outM).padStart(2, '0')}`;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return 'Just now';
  if (mins === 1) return '1 min ago';
  if (mins < 60) return `${mins} mins ago`;
  const hrs = Math.floor(mins / 60);
  return hrs === 1 ? '1 hr ago' : `${hrs} hrs ago`;
}

export function getStatusTextClass(status: BusStatus | 'Minor Delay' | 'Service Advisory'): string {
  if (status === 'Delayed' || status === 'Service Advisory') return 'text-[#B91C1C]';
  if (status === 'Minor Delay' || status === 'Stopped') return 'text-[#B45309]';
  if (status === 'Maintenance') return 'text-slate-500';
  return 'text-[#15803D]';
}

export function normalizeBusKey(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
