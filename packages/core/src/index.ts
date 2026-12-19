export * from './types.js';
export * from './mapContract.js';

import type {
  ActivityState,
  BatteryEstimate,
  GroupMember,
  HeadingIntent,
  InterceptRequest,
  InterceptResult,
  LastLiftAlert,
  LiftWaitEstimate,
  LiftWaitSample,
  OpsStatus,
  ResortGraph,
  ResortSummary,
  RouteRequest,
  RouteResult,
  SosPayload,
  TrackPoint,
} from './types.js';

export function listResortSummaries(): ResortSummary[] {
  throw new Error('Implemented by core-engine');
}

export function getResortGraph(_resortId: string): ResortGraph {
  throw new Error('Implemented by core-engine');
}

export function findRoute(_graph: ResortGraph, _req: RouteRequest): RouteResult {
  throw new Error('Implemented by core-engine');
}

export function findInterceptRoute(_graph: ResortGraph, _req: InterceptRequest): InterceptResult {
  throw new Error('Implemented by core-engine');
}

export function evaluateLastLiftGuardrails(
  _graph: ResortGraph,
  _currentNodeId: string,
  _nowMinutesOfDay: number,
  _waitEstimates?: Record<string, number>,
  _opsOverrides?: Record<string, OpsStatus>,
): LastLiftAlert[] {
  throw new Error('Implemented by core-engine');
}

export function aggregateLiftWaitTimes(
  _graph: ResortGraph,
  _samples: LiftWaitSample[],
  _nowMs?: number,
): Record<string, LiftWaitEstimate> {
  throw new Error('Implemented by core-engine');
}

export function predictHeadingIntent(
  _graph: ResortGraph,
  _lng: number,
  _lat: number,
  _speedKmh: number,
  _bearingDeg: number,
): HeadingIntent {
  throw new Error('Implemented by core-engine');
}

export function classifyActivityState(_speedKmh: number, _verticalDeltaMPerMin: number, _nearLiftBase: boolean): ActivityState {
  throw new Error('Implemented by core-engine');
}

export function estimateAdaptiveBattery(_state: ActivityState): BatteryEstimate {
  throw new Error('Implemented by core-engine');
}

export function summarizeRunTrack(_track: TrackPoint[]): {
  verticalM: number;
  distanceM: number;
  topSpeedKmh: number;
  runsCount: number;
  liftsCount: number;
} {
  throw new Error('Implemented by core-engine');
}

export function buildSosPayload(
  _graph: ResortGraph,
  _lng: number,
  _lat: number,
  _elevationM: number,
): SosPayload {
  throw new Error('Implemented by core-engine');
}

export function findNearestNode(_graph: ResortGraph, _lng: number, _lat: number): { nodeId: string; name: string; distanceM: number } {
  throw new Error('Implemented by core-engine');
}

export function createDemoMembersForResort(_resortId: string): GroupMember[] {
  throw new Error('Implemented by core-engine');
}
