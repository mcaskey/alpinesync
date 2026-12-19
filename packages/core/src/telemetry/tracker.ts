import { haversineMeters } from '../geo.js';
import type { ActivityState, BatteryEstimate, RunLog, SeasonStats, TrackPoint } from '../types.js';

const POLLING_BY_STATE: Record<ActivityState, { pollingSec: number; sixHourDrainPct: number }> = {
  descending: { pollingSec: 1, sixHourDrainPct: 13.8 },
  riding_lift: { pollingSec: 15, sixHourDrainPct: 6.4 },
  lift_queue: { pollingSec: 15, sixHourDrainPct: 5.8 },
  stationary: { pollingSec: 60, sixHourDrainPct: 2.4 },
  indoor: { pollingSec: 60, sixHourDrainPct: 1.5 },
};

export function classifyActivityState(
  speedKmh: number,
  verticalDeltaMPerMin: number,
  nearLiftBase: boolean,
): ActivityState {
  if (speedKmh < 2.5) {
    if (nearLiftBase) return 'lift_queue';
    if (speedKmh < 0.8 && Math.abs(verticalDeltaMPerMin) < 0.5) return 'indoor';
    return 'stationary';
  }

  if (verticalDeltaMPerMin > 12 && speedKmh <= 42) {
    return 'riding_lift';
  }

  if (verticalDeltaMPerMin < -10 || speedKmh > 18) {
    return 'descending';
  }

  if (nearLiftBase && speedKmh < 5) {
    return 'lift_queue';
  }

  return 'stationary';
}

export function estimateAdaptiveBattery(state: ActivityState): BatteryEstimate {
  const cfg = POLLING_BY_STATE[state];
  return {
    sixHourDrainPct: cfg.sixHourDrainPct,
    currentPollingSec: cfg.pollingSec,
    state,
    withinBudget: cfg.sixHourDrainPct < 15,
  };
}

export function summarizeRunTrack(track: TrackPoint[]): {
  verticalM: number;
  distanceM: number;
  topSpeedKmh: number;
  runsCount: number;
  liftsCount: number;
} {
  if (track.length === 0) {
    return {
      verticalM: 0,
      distanceM: 0,
      topSpeedKmh: 0,
      runsCount: 0,
      liftsCount: 0,
    };
  }

  let verticalM = 0;
  let distanceM = 0;
  let topSpeedKmh = track[0].speedKmh;
  let runsCount = track[0].state === 'descending' ? 1 : 0;
  let liftsCount = track[0].state === 'riding_lift' ? 1 : 0;

  for (let i = 1; i < track.length; i++) {
    const prev = track[i - 1];
    const curr = track[i];

    distanceM += haversineMeters(prev.lng, prev.lat, curr.lng, curr.lat);
    if (curr.elevationM < prev.elevationM) {
      verticalM += prev.elevationM - curr.elevationM;
    }
    if (curr.speedKmh > topSpeedKmh) {
      topSpeedKmh = curr.speedKmh;
    }
    if (curr.state === 'descending' && prev.state !== 'descending') {
      runsCount++;
    }
    if (curr.state === 'riding_lift' && prev.state !== 'riding_lift') {
      liftsCount++;
    }
  }

  return {
    verticalM: Math.round(verticalM),
    distanceM: Math.round(distanceM),
    topSpeedKmh: Number(topSpeedKmh.toFixed(1)),
    runsCount,
    liftsCount,
  };
}

export function aggregateSeasonStats(runs: RunLog[]): SeasonStats {
  if (runs.length === 0) {
    return {
      totalVerticalM: 0,
      totalDistanceM: 0,
      topSpeedKmh: 0,
      totalRuns: 0,
      totalLifts: 0,
      daysCount: 0,
      resortsCount: 0,
    };
  }
  const days = new Set<string>();
  const resorts = new Set<string>();
  let totalVerticalM = 0;
  let totalDistanceM = 0;
  let topSpeedKmh = 0;
  let totalRuns = 0;
  let totalLifts = 0;

  for (const run of runs) {
    totalVerticalM += run.verticalM;
    totalDistanceM += run.distanceM;
    if (run.topSpeedKmh > topSpeedKmh) topSpeedKmh = run.topSpeedKmh;
    totalRuns += run.runsCount;
    totalLifts += run.liftsCount;
    resorts.add(run.resortId);
    days.add(new Date(run.startedAtMs).toISOString().slice(0, 10));
  }

  return {
    totalVerticalM: Math.round(totalVerticalM),
    totalDistanceM: Math.round(totalDistanceM),
    topSpeedKmh: Number(topSpeedKmh.toFixed(1)),
    totalRuns,
    totalLifts,
    daysCount: days.size,
    resortsCount: resorts.size,
  };
}
