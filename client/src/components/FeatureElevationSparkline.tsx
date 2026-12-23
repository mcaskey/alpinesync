import { useRef, useState } from 'react';
import { formatDistance, formatElevation, type UnitSystem } from '../lib/units';

export interface FeatureElevationPoint {
  distM: number;
  elevM: number;
  slopeDeg: number;
  lngLat: [number, number];
}

interface FeatureElevationSparklineProps {
  profile: FeatureElevationPoint[];
  unitSystem: UnitSystem;
}

const SVG_W = 320;
const SVG_H = 84;
const PAD_X = 6;
const PAD_TOP = 8;
const PAD_BOTTOM = 10;

function slopeStrokeColor(slopeDeg: number): string {
  if (slopeDeg >= 35) return '#141618';
  if (slopeDeg >= 25) return '#C8352B';
  if (slopeDeg >= 15) return '#1D5FA8';
  return '#1F7A4C';
}

export function FeatureElevationSparkline({
  profile,
  unitSystem,
}: FeatureElevationSparklineProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [scrubIdx, setScrubIdx] = useState<number | null>(null);

  if (profile.length < 3) return null;

  const maxDist = Math.max(1, profile[profile.length - 1]?.distM ?? 1);
  let minElev = Infinity;
  let maxElev = -Infinity;
  for (const pt of profile) {
    if (pt.elevM < minElev) minElev = pt.elevM;
    if (pt.elevM > maxElev) maxElev = pt.elevM;
  }
  const elevSpan = Math.max(20, maxElev - minElev);
  const plotW = SVG_W - PAD_X * 2;
  const plotH = SVG_H - PAD_TOP - PAD_BOTTOM;
  const baselineY = SVG_H - PAD_BOTTOM;

  const toX = (d: number) => PAD_X + (d / maxDist) * plotW;
  const toY = (e: number) => PAD_TOP + (1 - (e - minElev) / elevSpan) * plotH;

  const fullAreaPoints = [
    `${toX(profile[0].distM).toFixed(1)},${baselineY.toFixed(1)}`,
    ...profile.map((pt) => `${toX(pt.distM).toFixed(1)},${toY(pt.elevM).toFixed(1)}`),
    `${toX(profile[profile.length - 1].distM).toFixed(1)},${baselineY.toFixed(1)}`,
  ].join(' ');

  const activeIdx =
    scrubIdx !== null && scrubIdx >= 0 && scrubIdx < profile.length
      ? scrubIdx
      : null;
  const activePt = activeIdx !== null ? profile[activeIdx] : null;

  const updateScrubFromPointer = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetDist = ratio * maxDist;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < profile.length; i += 1) {
      const diff = Math.abs(profile[i].distM - targetDist);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    setScrubIdx(bestIdx);
  };

  return (
    <div className="mt-2.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2">
      <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-[var(--color-ink-muted)]">
          {activePt ? 'Scrubbed Point' : 'Elevation & Steepness'}
        </span>
        <span className="tabular-nums font-semibold text-[var(--color-ink-primary)]">
          {activePt
            ? `${formatElevation(activePt.elevM, unitSystem)} · ${formatDistance(activePt.distM, unitSystem)} · ${activePt.slopeDeg}°`
            : `${formatElevation(minElev, unitSystem)} – ${formatElevation(maxElev, unitSystem)}`}
        </span>
      </div>

      <svg
        ref={svgRef}
        data-signature="true"
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        role="img"
        aria-label="Trail elevation and slope profile"
        onPointerDown={(e) => {
          updateScrubFromPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons > 0) {
            updateScrubFromPointer(e.clientX);
          }
        }}
        onPointerLeave={() => setScrubIdx(null)}
        className="h-20 w-full cursor-crosshair touch-none select-none overflow-visible"
      >
        <polygon points={fullAreaPoints} fill="currentColor" fillOpacity={0.07} />
        <line
          x1={PAD_X}
          y1={baselineY}
          x2={SVG_W - PAD_X}
          y2={baselineY}
          stroke="currentColor"
          strokeOpacity={0.12}
          strokeWidth={1}
        />

        {profile.slice(1).map((pt, idx) => {
          const prev = profile[idx];
          return (
            <line
              key={idx}
              x1={toX(prev.distM)}
              y1={toY(prev.elevM)}
              x2={toX(pt.distM)}
              y2={toY(pt.elevM)}
              stroke={slopeStrokeColor(pt.slopeDeg)}
              strokeWidth={2.6}
              strokeLinecap="round"
            />
          );
        })}

        {activePt && (
          <g>
            <line
              x1={toX(activePt.distM)}
              y1={PAD_TOP}
              x2={toX(activePt.distM)}
              y2={baselineY}
              stroke="currentColor"
              strokeOpacity={0.35}
              strokeDasharray="2 2"
              strokeWidth={1}
            />
            <circle
              cx={toX(activePt.distM)}
              cy={toY(activePt.elevM)}
              r={4}
              fill="var(--color-action-primary-bg)"
              stroke="var(--color-bg-elevated)"
              strokeWidth={1.5}
            />
          </g>
        )}
      </svg>
    </div>
  );
}
