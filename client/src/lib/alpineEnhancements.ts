import type * as maplibregl from 'maplibre-gl';

export type TrailDifficultyFilter = 'all' | 'easy' | 'intermediate' | 'advanced';

export interface SnowLineMetrics {
  clampedRatio: number;
  drySnowSharePct: number;
  zoneLabel: string;
}

const DIFF_EXPR: maplibregl.ExpressionSpecification = [
  'coalesce',
  ['get', 'difficulty'],
  '',
];

export function buildTrailDifficultyOpacityExpr(
  filter: TrailDifficultyFilter,
  baseOpacity: number,
): number | maplibregl.ExpressionSpecification {
  if (filter === 'all') {
    return baseOpacity;
  }

  const dimOpacity = Math.min(baseOpacity, 0.18);

  if (filter === 'easy') {
    return [
      'case',
      ['in', DIFF_EXPR, ['literal', ['novice', 'easy']]],
      baseOpacity,
      dimOpacity,
    ];
  }

  if (filter === 'intermediate') {
    return [
      'case',
      ['==', DIFF_EXPR, 'intermediate'],
      baseOpacity,
      dimOpacity,
    ];
  }

  return [
    'case',
    ['in', DIFF_EXPR, ['literal', ['advanced', 'expert', 'extreme', 'freeride']]],
    baseOpacity,
    dimOpacity,
  ];
}

export function computeSnowLineMetrics(
  baseM: number,
  summitM: number,
  freezingLevelM: number | null,
  unitSystem: 'metric' | 'imperial' = 'metric',
): SnowLineMetrics {
  if (freezingLevelM === null || !Number.isFinite(freezingLevelM)) {
    return {
      clampedRatio: 0,
      drySnowSharePct: 100,
      zoneLabel: 'Freezing level unavailable',
    };
  }

  const span = Math.max(100, summitM - baseM);
  const rawRatio = (freezingLevelM - baseM) / span;
  const clampedRatio = Math.max(0, Math.min(1, Number(rawRatio.toFixed(3))));
  const drySnowSharePct = Math.round((1 - clampedRatio) * 100);

  if (freezingLevelM <= baseM) {
    return {
      clampedRatio: 0,
      drySnowSharePct: 100,
      zoneLabel: 'All-Mountain Dry Snow',
    };
  }

  if (freezingLevelM >= summitM) {
    return {
      clampedRatio: 1,
      drySnowSharePct: 0,
      zoneLabel: 'Spring Conditions Below Summit',
    };
  }

  const elevFormatted =
    unitSystem === 'imperial'
      ? `${Math.round(freezingLevelM * 3.28084).toLocaleString()} ft`
      : `${Math.round(freezingLevelM).toLocaleString()} m`;

  return {
    clampedRatio,
    drySnowSharePct,
    zoneLabel: `Dry Above ${elevFormatted}`,
  };
}
