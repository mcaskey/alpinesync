import {
  formatDmsCoords,
  getResortLocalMinutesOfDay,
  type InternationalEmergencyInfo,
  type SosPayload,
} from '@alpinesync/core';

export function haversineMeters(
  lng1: number,
  lat1: number,
  lng2: number,
  lat2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
import type { GroupStateSnapshot } from './socialService';
import { formatElevation, type UnitSystem } from './units';
import type { OsmTopologyGraph } from '../map/liveOsmRouter';

export interface AutoSafetySettings {
  crashDetection: boolean;
  immobilityCheckIn: boolean;
  immobilityMinutes: 5 | 10 | 15;
  lastLiftGuard: boolean;
  closingHourLocal: 15 | 16 | 17;
  lowBatteryBeacon: boolean;
  squadSosWatch: boolean;
  autoShareSosToSquad: boolean;
  checkInCountdownSec: number;
}

export const AUTO_SAFETY_STORAGE_KEY = 'alpinesync:auto_safety_v1';

export const DEFAULT_AUTO_SAFETY_SETTINGS: AutoSafetySettings = {
  crashDetection: true,
  immobilityCheckIn: true,
  immobilityMinutes: 10,
  lastLiftGuard: true,
  closingHourLocal: 16,
  lowBatteryBeacon: true,
  squadSosWatch: true,
  autoShareSosToSquad: true,
  checkInCountdownSec: 30,
};

export type AutoEmergencyAlertKind =
  | 'teammate_sos'
  | 'stale_teammate'
  | 'last_lift'
  | 'low_battery';

export interface AutoEmergencyAlert {
  id: string;
  kind: AutoEmergencyAlertKind;
  severity: 'urgent' | 'warning';
  title: string;
  detail: string;
  actionLabel?: string;
  coords?: [number, number];
  elevationM?: number;
  memberName?: string;
}

export function loadAutoSafetySettings(): AutoSafetySettings {
  if (typeof window === 'undefined') return { ...DEFAULT_AUTO_SAFETY_SETTINGS };
  try {
    const raw = window.localStorage.getItem(AUTO_SAFETY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUTO_SAFETY_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AutoSafetySettings>;
    const immobilityMinutes =
      parsed.immobilityMinutes === 5 || parsed.immobilityMinutes === 15
        ? parsed.immobilityMinutes
        : 10;
    const closingHourLocal =
      parsed.closingHourLocal === 15 || parsed.closingHourLocal === 17
        ? parsed.closingHourLocal
        : 16;
    return {
      crashDetection:
        typeof parsed.crashDetection === 'boolean'
          ? parsed.crashDetection
          : DEFAULT_AUTO_SAFETY_SETTINGS.crashDetection,
      immobilityCheckIn:
        typeof parsed.immobilityCheckIn === 'boolean'
          ? parsed.immobilityCheckIn
          : DEFAULT_AUTO_SAFETY_SETTINGS.immobilityCheckIn,
      immobilityMinutes,
      lastLiftGuard:
        typeof parsed.lastLiftGuard === 'boolean'
          ? parsed.lastLiftGuard
          : DEFAULT_AUTO_SAFETY_SETTINGS.lastLiftGuard,
      closingHourLocal,
      lowBatteryBeacon:
        typeof parsed.lowBatteryBeacon === 'boolean'
          ? parsed.lowBatteryBeacon
          : DEFAULT_AUTO_SAFETY_SETTINGS.lowBatteryBeacon,
      squadSosWatch:
        typeof parsed.squadSosWatch === 'boolean'
          ? parsed.squadSosWatch
          : DEFAULT_AUTO_SAFETY_SETTINGS.squadSosWatch,
      autoShareSosToSquad:
        typeof parsed.autoShareSosToSquad === 'boolean'
          ? parsed.autoShareSosToSquad
          : DEFAULT_AUTO_SAFETY_SETTINGS.autoShareSosToSquad,
      checkInCountdownSec:
        typeof parsed.checkInCountdownSec === 'number' &&
        parsed.checkInCountdownSec >= 10 &&
        parsed.checkInCountdownSec <= 60
          ? Math.round(parsed.checkInCountdownSec)
          : DEFAULT_AUTO_SAFETY_SETTINGS.checkInCountdownSec,
    };
  } catch {
    return { ...DEFAULT_AUTO_SAFETY_SETTINGS };
  }
}

export function saveAutoSafetySettings(settings: AutoSafetySettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_SAFETY_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function countArmedSafetyGuards(settings: AutoSafetySettings): number {
  let count = 0;
  if (settings.crashDetection) count += 1;
  if (settings.immobilityCheckIn) count += 1;
  if (settings.lastLiftGuard) count += 1;
  if (settings.lowBatteryBeacon) count += 1;
  if (settings.squadSosWatch) count += 1;
  return count;
}

export interface ImpactEventInput {
  accelG?: number | null;
  prevSpeedKmh?: number | null;
  currSpeedKmh?: number | null;
  elapsedSec?: number | null;
}

export interface ImpactEventResult {
  detected: boolean;
  reason: 'impact_g' | 'sudden_stop' | null;
  peakG?: number;
  speedDropKmh?: number;
}

export function evaluateImpactEvent(input: ImpactEventInput): ImpactEventResult {
  const accelG = typeof input.accelG === 'number' && Number.isFinite(input.accelG) ? input.accelG : 0;
  if (accelG >= 4.2) {
    return {
      detected: true,
      reason: 'impact_g',
      peakG: Number(accelG.toFixed(1)),
    };
  }

  const prev =
    typeof input.prevSpeedKmh === 'number' && Number.isFinite(input.prevSpeedKmh)
      ? input.prevSpeedKmh
      : 0;
  const curr =
    typeof input.currSpeedKmh === 'number' && Number.isFinite(input.currSpeedKmh)
      ? input.currSpeedKmh
      : 0;
  const elapsed =
    typeof input.elapsedSec === 'number' && Number.isFinite(input.elapsedSec)
      ? input.elapsedSec
      : 0;

  if (prev >= 25 && curr <= 2 && elapsed > 0 && elapsed <= 4.5) {
    return {
      detected: true,
      reason: 'sudden_stop',
      speedDropKmh: Math.round(prev - curr),
    };
  }

  return { detected: false, reason: null };
}

export function shouldConfirmFallAfterImmobility(params: {
  elapsedSinceImpactSec: number;
  displacementM: number;
  currentSpeedKmh: number;
}): 'confirmed' | 'cancelled' | 'pending' {
  if (params.displacementM >= 6 || params.currentSpeedKmh >= 5) {
    return 'cancelled';
  }
  if (
    params.elapsedSinceImpactSec >= 15 &&
    params.displacementM < 6 &&
    params.currentSpeedKmh < 3
  ) {
    return 'confirmed';
  }
  return 'pending';
}

export function evaluateSlopeImmobility(params: {
  stoppedDurationMs: number;
  displacementM: number;
  currentSpeedKmh: number;
  recentMaxSpeedKmh: number;
  userElevM: number;
  baseElevM: number;
  thresholdMinutes: number;
}): { triggered: boolean; stoppedMinutes: number } {
  const stoppedMinutes = Math.floor(Math.max(0, params.stoppedDurationMs) / 60_000);
  const onMountainAfterRun =
    params.recentMaxSpeedKmh >= 12 && params.userElevM - params.baseElevM >= 120;
  const stationary = params.displacementM < 8 && params.currentSpeedKmh < 2;
  const triggered =
    onMountainAfterRun &&
    stationary &&
    params.stoppedDurationMs >= Math.max(1, params.thresholdMinutes) * 60_000;
  return { triggered, stoppedMinutes };
}

export function evaluateLastLiftReturn(params: {
  nowMs: number;
  timezone?: string;
  userElevM: number;
  baseElevM: number;
  closingHourLocal?: number;
  hasUserGps: boolean;
}): AutoEmergencyAlert | null {
  if (!params.hasUserGps) return null;
  const vertAboveBase = Math.round(params.userElevM - params.baseElevM);
  if (vertAboveBase < 250) return null;

  const closingHour = params.closingHourLocal ?? 16;
  const closingMinOfDay = closingHour * 60;
  const localMinOfDay = getResortLocalMinutesOfDay(
    params.timezone || 'Europe/Zurich',
    params.nowMs,
  );
  const minutesLeft = Math.round(closingMinOfDay - localMinOfDay);

  if (minutesLeft > 45 || minutesLeft < -20) return null;

  const closingLabel = `${String(closingHour).padStart(2, '0')}:00`;
  const urgent = minutesLeft <= 15;
  return {
    id: `last-lift-${closingLabel}-${urgent ? 'urgent' : 'warn'}`,
    kind: 'last_lift',
    severity: urgent ? 'urgent' : 'warning',
    title:
      minutesLeft <= 0
        ? `Lifts closing (${closingLabel} local)`
        : `Last-Lift Return Alert · ${minutesLeft}m left`,
    detail:
      minutesLeft <= 0
        ? `You are ${vertAboveBase}m above base past ${closingLabel}. Start your descent to the valley now.`
        : `You are ${vertAboveBase}m above base. Lifts close around ${closingLabel} local time.`,
    actionLabel: 'Route to Base',
  };
}

export function evaluateBatteryEmergency(params: {
  levelPct: number;
  charging: boolean;
}): {
  severity: 'warning' | 'urgent';
  shouldSwitchBatteryProfile: boolean;
  shouldSendLastPosBeacon: boolean;
  title: string;
  detail: string;
} | null {
  if (params.charging || !Number.isFinite(params.levelPct) || params.levelPct > 15) {
    return null;
  }
  const rounded = Math.max(1, Math.round(params.levelPct));
  const urgent = rounded <= 10;
  return {
    severity: urgent ? 'urgent' : 'warning',
    shouldSwitchBatteryProfile: true,
    shouldSendLastPosBeacon: urgent,
    title: urgent
      ? `Critical Battery (${rounded}%) · Beacon Armed`
      : `Low Battery (${rounded}%) · Power Saver Active`,
    detail: urgent
      ? 'Preserve remaining power for emergency calls. Share your last position with your squad if needed.'
      : 'Switched map to Battery profile to extend cold-weather GPS runtime.',
  };
}

export function detectSquadEmergencies(params: {
  groupState: GroupStateSnapshot | null;
  selfUserId: string | null;
  baseElevM: number;
  nowMs?: number;
}): AutoEmergencyAlert | null {
  const { groupState, selfUserId, baseElevM } = params;
  if (!groupState) return null;
  const nowMs = params.nowMs ?? Date.now();
  const maxSosAgeMs = 30 * 60_000;

  for (const pin of groupState.meetup_pins ?? []) {
    const labelUpper = pin.label.toUpperCase();
    const isSos = labelUpper.startsWith('SOS:') || labelUpper.startsWith('EMERGENCY:');
    if (!isSos) continue;
    if (selfUserId) {
      const selfProfile = groupState.members.find((m) => m.user_id === selfUserId);
      const selfName = selfProfile?.display_name || selfProfile?.handle;
      if (selfName && pin.created_by_name === selfName) continue;
    }
    const ageMs = nowMs - (Date.parse(pin.created_at) || nowMs);
    if (ageMs > maxSosAgeMs) continue;

    return {
      id: `squad-sos-pin-${pin.id}`,
      kind: 'teammate_sos',
      severity: 'urgent',
      title: `Teammate SOS · ${pin.created_by_name}`,
      detail: `${pin.label}${pin.note ? ` · ${pin.note}` : ''}`,
      actionLabel: 'Route to Teammate',
      coords: [pin.lng, pin.lat],
      elevationM: pin.elevation_m,
      memberName: pin.created_by_name,
    };
  }

  for (const msg of groupState.messages ?? []) {
    if (selfUserId && msg.sender_id === selfUserId) continue;
    const bodyUpper = (msg.body || '').toUpperCase();
    const payloadLabel =
      typeof msg.payload?.label === 'string' ? msg.payload.label.toUpperCase() : '';
    const isSos =
      bodyUpper.startsWith('SOS:') ||
      bodyUpper.startsWith('EMERGENCY:') ||
      payloadLabel.startsWith('SOS:');
    if (!isSos) continue;
    const ageMs = nowMs - (Date.parse(msg.created_at) || nowMs);
    if (ageMs > maxSosAgeMs) continue;

    const lng = typeof msg.payload?.lng === 'number' ? msg.payload.lng : undefined;
    const lat = typeof msg.payload?.lat === 'number' ? msg.payload.lat : undefined;
    const elev = typeof msg.payload?.elev === 'number' ? msg.payload.elev : undefined;
    return {
      id: `squad-sos-msg-${msg.id}`,
      kind: 'teammate_sos',
      severity: 'urgent',
      title: `Teammate SOS · ${msg.sender_name}`,
      detail: msg.body,
      actionLabel: lng !== undefined && lat !== undefined ? 'Route to Teammate' : 'Open SOS',
      coords: lng !== undefined && lat !== undefined ? [lng, lat] : undefined,
      elevationM: elev,
      memberName: msg.sender_name,
    };
  }

  for (const m of groupState.members ?? []) {
    if (selfUserId && m.user_id === selfUserId) continue;
    if (!m.sharing_location || typeof m.lng !== 'number' || typeof m.lat !== 'number') continue;
    if ((m.elevation_m ?? 0) < baseElevM + 150) continue;
    const updatedMs = Date.parse(m.updated_at);
    if (!Number.isFinite(updatedMs)) continue;
    const staleMin = Math.floor((nowMs - updatedMs) / 60_000);
    if (staleMin < 30 || staleMin > 180) continue;

    const memberName = m.display_name || m.handle || 'Squad Rider';
    return {
      id: `squad-stale-${m.user_id}`,
      kind: 'stale_teammate',
      severity: 'warning',
      title: `Check on ${memberName}`,
      detail: `No GPS update for ${staleMin} min on mountain (${Math.round(m.elevation_m ?? baseElevM)}m).`,
      actionLabel: 'Focus Last Position',
      coords: [m.lng, m.lat],
      elevationM: m.elevation_m ?? undefined,
      memberName,
    };
  }

  return null;
}

export function findNearestOsmTrailName(
  osmGraph: OsmTopologyGraph | null | undefined,
  lng: number,
  lat: number,
): string | undefined {
  if (!osmGraph || osmGraph.edges.length === 0) return undefined;
  let bestName = '';
  let bestDistM = Infinity;

  for (const edge of osmGraph.edges) {
    if (!edge.name || edge.name === 'Unnamed') continue;
    for (let i = 0; i < edge.coordinates.length; i += 2) {
      const [cLng, cLat] = edge.coordinates[i];
      const d = haversineMeters(lng, lat, cLng, cLat);
      if (d < bestDistM) {
        bestDistM = d;
        bestName = edge.name;
      }
    }
  }

  if (!bestName || bestDistM > 2500) return undefined;
  return `${bestName} (${Math.round(bestDistM)}m)`;
}

export function buildRescueSmsUri(
  payload: SosPayload,
  intl: InternationalEmergencyInfo,
  unitSystem: UnitSystem,
  emergencyContact?: string | null,
): string {
  const contactDigits = emergencyContact?.replace(/[^+\d]/g, '') ?? '';
  const target = contactDigits || intl.mountainRescuePhone.replace(/\s+/g, '');
  const dms = payload.dmsCoords || formatDmsCoords(payload.lat, payload.lng, payload.elevationM);
  const lines = [
    `ALPINE SOS - ${payload.resortName}`,
    `GPS: ${payload.lat.toFixed(5)}, ${payload.lng.toFixed(5)} (${dms})`,
    `Elevation: ${formatElevation(payload.elevationM, unitSystem)}`,
    `Near: ${payload.nearestPisteMarker}`,
    `Local Rescue (${intl.countryCode}): ${intl.mountainRescuePhone}`,
  ];
  return `sms:${target}?body=${encodeURIComponent(lines.join('\n'))}`;
}
