export interface LiveRouteProgress {
  nearestDistanceM: number;
  remainingDistanceM: number;
  remainingDurationSec: number;
  progressRatio: number;
  shouldAdvanceToStep: number | null;
  isOffRoute: boolean;
}

export interface RouteProgressStep {
  coordinates: [number, number][];
  distanceM: number;
  durationSec: number;
}

export interface RouteProgressInput {
  steps: RouteProgressStep[];
  totalDistanceM: number;
  totalDurationSec: number;
}

const EARTH_RADIUS_M = 6_371_000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineDistanceM(a: [number, number], b: [number, number]): number {
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * sinLng * sinLng;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function projectToLocalMeters(
  pt: [number, number],
  refLat: number,
  refLng: number,
): [number, number] {
  const cosLat = Math.max(0.2, Math.cos(toRad(refLat)));
  const x = toRad(pt[0] - refLng) * EARTH_RADIUS_M * cosLat;
  const y = toRad(pt[1] - refLat) * EARTH_RADIUS_M;
  return [x, y];
}

function distanceToPolylineM(
  point: [number, number],
  coords: [number, number][],
): { distanceM: number; alongRatio: number } {
  if (coords.length === 0) {
    return { distanceM: Infinity, alongRatio: 0 };
  }
  if (coords.length === 1) {
    return { distanceM: haversineDistanceM(point, coords[0]), alongRatio: 0 };
  }

  const refLat = point[1];
  const refLng = point[0];
  let bestDistSq = Infinity;
  let bestAlongM = 0;
  let totalLenM = 0;

  for (let i = 1; i < coords.length; i += 1) {
    const a = projectToLocalMeters(coords[i - 1], refLat, refLng);
    const b = projectToLocalMeters(coords[i], refLat, refLng);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const segLenSq = dx * dx + dy * dy;
    const segLen = Math.sqrt(segLenSq);

    let t = 0;
    if (segLenSq > 1e-6) {
      t = Math.max(0, Math.min(1, (-a[0] * dx - a[1] * dy) / segLenSq));
    }

    const projX = a[0] + t * dx;
    const projY = a[1] + t * dy;
    const distSq = projX * projX + projY * projY;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestAlongM = totalLenM + t * segLen;
    }
    totalLenM += segLen;
  }

  return {
    distanceM: Math.sqrt(bestDistSq),
    alongRatio: totalLenM > 1 ? Math.max(0, Math.min(1, bestAlongM / totalLenM)) : 0,
  };
}

export function computeLiveRouteProgress(
  route: RouteProgressInput,
  activeStepIndex: number,
  userLngLat: [number, number],
): LiveRouteProgress {
  const stepCount = route.steps.length;
  if (stepCount === 0) {
    return {
      nearestDistanceM: 0,
      remainingDistanceM: 0,
      remainingDurationSec: 0,
      progressRatio: 1,
      shouldAdvanceToStep: null,
      isOffRoute: false,
    };
  }

  const clampedIdx = Math.max(0, Math.min(activeStepIndex, stepCount - 1));
  const currentStep = route.steps[clampedIdx];
  const currHit = distanceToPolylineM(userLngLat, currentStep.coordinates);

  let nextDist = Infinity;
  let distToNextStart = Infinity;
  if (clampedIdx + 1 < stepCount) {
    const nextStep = route.steps[clampedIdx + 1];
    if (nextStep.coordinates.length > 0) {
      distToNextStart = haversineDistanceM(userLngLat, nextStep.coordinates[0]);
      nextDist = distanceToPolylineM(userLngLat, nextStep.coordinates).distanceM;
    }
  }

  const prevDist =
    clampedIdx > 0
      ? distanceToPolylineM(userLngLat, route.steps[clampedIdx - 1].coordinates).distanceM
      : Infinity;

  const nearestDistanceM = Math.round(Math.min(currHit.distanceM, nextDist, prevDist));
  const isOffRoute = Number.isFinite(nearestDistanceM) && nearestDistanceM > 140;

  let shouldAdvanceToStep: number | null = null;
  if (clampedIdx + 1 < stepCount) {
    if (distToNextStart <= 45 || (nextDist < currHit.distanceM - 30 && nextDist <= 75)) {
      shouldAdvanceToStep = clampedIdx + 1;
    }
  }

  const remainingCurrentFactor = 1 - currHit.alongRatio;
  let remainingDistanceM = currentStep.distanceM * remainingCurrentFactor;
  let remainingDurationSec = currentStep.durationSec * remainingCurrentFactor;

  for (let i = clampedIdx + 1; i < stepCount; i += 1) {
    remainingDistanceM += route.steps[i].distanceM;
    remainingDurationSec += route.steps[i].durationSec;
  }

  const totalDist = Math.max(1, route.totalDistanceM);
  const clampedRemDist = Math.max(0, Math.round(remainingDistanceM));
  const clampedRemDur = Math.max(0, Math.round(remainingDurationSec));
  const progressRatio = Math.max(0, Math.min(1, 1 - clampedRemDist / totalDist));

  return {
    nearestDistanceM,
    remainingDistanceM: clampedRemDist,
    remainingDurationSec: clampedRemDur,
    progressRatio,
    shouldAdvanceToStep,
    isOffRoute,
  };
}
