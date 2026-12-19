export type UnitSystem = 'metric' | 'imperial';

export const UNITS_STORAGE_KEY = 'alpinesync-units';

const METERS_TO_FEET = 3.28084;
const METERS_TO_MILES = 0.000621371;
const KMH_TO_MPH = 0.621371;
const CM_TO_INCHES = 1 / 2.54;

export function loadUnitSystem(): UnitSystem {
  if (typeof window === 'undefined') return 'metric';
  try {
    const raw = window.localStorage.getItem(UNITS_STORAGE_KEY);
    return raw === 'imperial' ? 'imperial' : 'metric';
  } catch {
    return 'metric';
  }
}

export function saveUnitSystem(units: UnitSystem): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UNITS_STORAGE_KEY, units);
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

export function formatElevation(meters: number, units: UnitSystem = 'metric'): string {
  const safeMeters = Number.isFinite(meters) ? meters : 0;
  if (units === 'imperial') {
    const feet = Math.round(safeMeters * METERS_TO_FEET);
    return `${feet.toLocaleString('en-US')} ft`;
  }
  return `${Math.round(safeMeters).toLocaleString('en-US')} m`;
}

export function formatDistance(meters: number, units: UnitSystem = 'metric'): string {
  const safeMeters = Math.max(0, Number.isFinite(meters) ? meters : 0);
  if (units === 'imperial') {
    const miles = safeMeters * METERS_TO_MILES;
    return `${miles.toFixed(1)} mi`;
  }
  const km = safeMeters / 1000;
  return `${km.toFixed(1)} km`;
}

export function formatSpeed(kmh: number, units: UnitSystem = 'metric'): string {
  const safeKmh = Math.max(0, Number.isFinite(kmh) ? kmh : 0);
  if (units === 'imperial') {
    return `${Math.round(safeKmh * KMH_TO_MPH)} mph`;
  }
  return `${Math.round(safeKmh)} km/h`;
}

export function formatTemp(celsius: number, units: UnitSystem = 'metric'): string {
  const safeC = Number.isFinite(celsius) ? celsius : 0;
  if (units === 'imperial') {
    const fahrenheit = Math.round((safeC * 9) / 5 + 32);
    return `${fahrenheit}°F`;
  }
  return `${Math.round(safeC)}°C`;
}

export function formatSnow(cm: number, units: UnitSystem = 'metric'): string {
  const safeCm = Math.max(0, Number.isFinite(cm) ? cm : 0);
  if (units === 'imperial') {
    return `${Math.round(safeCm * CM_TO_INCHES)} in`;
  }
  return `${Math.round(safeCm)} cm`;
}
