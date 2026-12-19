import type { PisteDifficulty } from '@alpinesync/core';
import { formatElevation, type UnitSystem } from '../lib/units';
import type { RouteElevationSample } from '../map/liveOsmRouter';

export interface RouteElevationProfileProps {
  samples: RouteElevationSample[];
  totalVerticalDropM: number;
  totalVerticalClimbM: number;
  maxSlopeDeg?: number;
  activeStepIndex: number;
  unitSystem: UnitSystem;
  onSelectStep: (stepIndex: number) => void;
}

const SVG_WIDTH = 320;
const SVG_HEIGHT = 96;
const PAD_X = 8;
const PAD_TOP = 10;
const PAD_BOTTOM = 12;

function getDifficultyStroke(difficulty?: PisteDifficulty): string {
  switch (difficulty) {
    case 'green':
      return '#1F7A4C';
    case 'blue':
      return '#1D5FA8';
    case 'red':
      return '#C8352B';
    case 'black':
    case 'double_black':
      return '#141618';
    case 'yellow':
      return '#B8860B';
    default:
      return '#1D5FA8';
  }
}

interface ChartSegment {
  stepIndex: number;
  kind: 'lift' | 'piste';
  difficulty?: PisteDifficulty;
  pointsAttr: string;
  areaAttr: string;
  stroke: string;
}

export function RouteElevationProfile({
  samples,
  totalVerticalDropM,
  totalVerticalClimbM,
  maxSlopeDeg,
  activeStepIndex,
  unitSystem,
  onSelectStep,
}: RouteElevationProfileProps) {
  if (samples.length < 2) {
    return null;
  }

  const maxDist = Math.max(1, samples[samples.length - 1]?.distanceM ?? 1);
  let minElev = Infinity;
  let maxElev = -Infinity;
  for (const s of samples) {
    if (s.elevationM < minElev) minElev = s.elevationM;
    if (s.elevationM > maxElev) maxElev = s.elevationM;
  }
  const elevSpan = Math.max(20, maxElev - minElev);
  const plotW = SVG_WIDTH - PAD_X * 2;
  const plotH = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const baselineY = SVG_HEIGHT - PAD_BOTTOM;

  const toX = (distM: number) => PAD_X + (distM / maxDist) * plotW;
  const toY = (elevM: number) =>
    PAD_TOP + (1 - (elevM - minElev) / elevSpan) * plotH;

  // Group samples into contiguous step segments, bridging from the previous point
  const segments: ChartSegment[] = [];
  let currentStep = samples[0].stepIndex;
  let currentPoints: Array<{ x: number; y: number; sample: RouteElevationSample }> = [];

  const flushSegment = () => {
    if (currentPoints.length < 2) return;
    const first = currentPoints[0];
    const last = currentPoints[currentPoints.length - 1];
    const rep = currentPoints[currentPoints.length - 1].sample;
    const pointsAttr = currentPoints
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    const areaAttr = `${first.x.toFixed(1)},${baselineY.toFixed(1)} ${pointsAttr} ${last.x.toFixed(1)},${baselineY.toFixed(1)}`;

    segments.push({
      stepIndex: currentStep,
      kind: rep.kind,
      difficulty: rep.difficulty,
      pointsAttr,
      areaAttr,
      stroke: rep.kind === 'lift' ? '#475569' : getDifficultyStroke(rep.difficulty),
    });
  };

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const pt = { x: toX(s.distanceM), y: toY(s.elevationM), sample: s };
    if (s.stepIndex !== currentStep) {
      flushSegment();
      const bridge = currentPoints[currentPoints.length - 1];
      currentStep = s.stepIndex;
      currentPoints = bridge ? [bridge, pt] : [pt];
    } else {
      currentPoints.push(pt);
    }
  }
  flushSegment();

  return (
    <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="text-[var(--color-ink-muted)]">
            Descent{' '}
            <strong className="tabular-nums font-semibold text-[var(--color-ink-primary)]">
              {formatElevation(totalVerticalDropM, unitSystem)}
            </strong>
          </span>
          <span className="text-[var(--color-ink-muted)]">
            Lift Climb{' '}
            <strong className="tabular-nums font-semibold text-[var(--color-ink-primary)]">
              {formatElevation(totalVerticalClimbM, unitSystem)}
            </strong>
          </span>
          {typeof maxSlopeDeg === 'number' && maxSlopeDeg > 0 && (
            <span className="text-[var(--color-ink-muted)]">
              Max Pitch{' '}
              <strong className="tabular-nums font-semibold text-[var(--color-ink-primary)]">
                {maxSlopeDeg}°
              </strong>
            </span>
          )}
        </div>
        <span className="tabular-nums text-[10px] text-[var(--color-ink-muted)]">
          {formatElevation(minElev, unitSystem)} - {formatElevation(maxElev, unitSystem)}
        </span>
      </div>

      <svg
        data-signature="true"
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        role="img"
        aria-label="Route elevation and difficulty profile"
        className="h-24 w-full overflow-visible select-none"
      >
        <line
          x1={PAD_X}
          y1={baselineY}
          x2={SVG_WIDTH - PAD_X}
          y2={baselineY}
          stroke="currentColor"
          strokeOpacity={0.12}
          strokeWidth={1}
        />

        {segments.map((seg) => {
          const isActive = seg.stepIndex === activeStepIndex;
          return (
            <g
              key={seg.stepIndex}
              role="button"
              tabIndex={0}
              aria-label={`Select route step ${seg.stepIndex + 1}`}
              onClick={() => onSelectStep(seg.stepIndex)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectStep(seg.stepIndex);
                }
              }}
              className="cursor-pointer focus:outline-none"
            >
              {isActive && (
                <polygon
                  points={seg.areaAttr}
                  fill={seg.stroke}
                  fillOpacity={0.16}
                />
              )}
              <polyline
                fill="none"
                stroke="transparent"
                strokeWidth={14}
                points={seg.pointsAttr}
              />
              <polyline
                fill="none"
                stroke={seg.stroke}
                strokeWidth={isActive ? 3.5 : 2.2}
                strokeDasharray={seg.kind === 'lift' ? '4 3' : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={isActive ? 1 : 0.78}
                points={seg.pointsAttr}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
