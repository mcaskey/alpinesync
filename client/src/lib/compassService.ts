import { bearingToCardinal } from './offlinePackService';

export type CompassMode = 'up-mountain' | 'north-up' | 'heading-up' | 'free';

export const COMPASS_MODE_ORDER: readonly CompassMode[] = [
  'up-mountain',
  'north-up',
  'heading-up',
  'free',
];

export const COMPASS_MODE_META: Record<
  CompassMode,
  { label: string; shortLabel: string; badge: string; description: string }
> = {
  'up-mountain': {
    label: 'Up-Mountain',
    shortLabel: 'Alpine',
    badge: 'MTN',
    description: 'Frames base village looking up toward summit peaks.',
  },
  'north-up': {
    label: 'North Up',
    shortLabel: 'North',
    badge: 'N',
    description: 'Locks true north to the top of your screen.',
  },
  'heading-up': {
    label: 'Heading Up',
    shortLabel: 'Heading',
    badge: 'HDG',
    description: 'Rotates the mountain to match your live compass or course.',
  },
  free: {
    label: 'Free Orbit',
    shortLabel: 'Free',
    badge: '360',
    description: 'Drag or twist freely in 360-degree 3D orbit.',
  },
};

const COMPASS_STORAGE_KEY = 'alpinesync:compass_mode_v1';

export function normalizeHeadingDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

export function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  const from = normalizeHeadingDeg(fromDeg);
  const to = normalizeHeadingDeg(toDeg);
  return ((to - from + 540) % 360) - 180;
}

export function smoothHeadingDeg(
  prevDeg: number | null,
  nextDeg: number,
  alpha = 0.25,
): number {
  const normalizedNext = normalizeHeadingDeg(nextDeg);
  if (prevDeg === null || !Number.isFinite(prevDeg)) {
    return normalizedNext;
  }
  const clampedAlpha = Math.max(0.01, Math.min(1, alpha));
  const delta = shortestAngleDeltaDeg(prevDeg, normalizedNext);
  return normalizeHeadingDeg(prevDeg + delta * clampedAlpha);
}

export function cycleCompassMode(current: CompassMode): CompassMode {
  const idx = COMPASS_MODE_ORDER.indexOf(current);
  if (idx === -1) return 'up-mountain';
  return COMPASS_MODE_ORDER[(idx + 1) % COMPASS_MODE_ORDER.length];
}

export function extractDeviceCompassHeading(
  ev: {
    webkitCompassHeading?: number;
    alpha?: number | null;
    absolute?: boolean;
  },
  screenAngleDeg = 0,
): number | null {
  if (
    typeof ev.webkitCompassHeading === 'number' &&
    Number.isFinite(ev.webkitCompassHeading) &&
    ev.webkitCompassHeading >= 0
  ) {
    return normalizeHeadingDeg(ev.webkitCompassHeading);
  }
  if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
    const safeScreen = Number.isFinite(screenAngleDeg) ? screenAngleDeg : 0;
    return normalizeHeadingDeg(360 - ev.alpha + safeScreen);
  }
  return null;
}

export function formatHeadingReadout(deg: number): {
  degrees: number;
  padded: string;
  cardinal: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';
} {
  const degrees = Math.round(normalizeHeadingDeg(deg)) % 360;
  return {
    degrees,
    padded: String(degrees).padStart(3, '0'),
    cardinal: bearingToCardinal(degrees),
  };
}

export function loadCompassMode(): CompassMode {
  if (typeof window === 'undefined') return 'up-mountain';
  try {
    const raw = window.localStorage.getItem(COMPASS_STORAGE_KEY);
    if (raw && COMPASS_MODE_ORDER.includes(raw as CompassMode)) {
      return raw as CompassMode;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'up-mountain';
}

export function saveCompassMode(mode: CompassMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COMPASS_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota errors
  }
}
