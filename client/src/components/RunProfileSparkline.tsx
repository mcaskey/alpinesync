import { useMemo, useRef } from 'react';
import type { TrackPoint } from '@alpinesync/core';
import { formatElevation, formatSpeed, type UnitSystem } from '../lib/units';

interface RunProfileSparklineProps {
  track: TrackPoint[];
  activeIndex: number;
  unitSystem: UnitSystem;
  onScrubIndex: (index: number) => void;
}

const VIEW_W = 480;
const VIEW_H = 124;
const PAD_X = 12;
const PAD_TOP = 14;
const PAD_BOTTOM = 18;

export function RunProfileSparkline({
  track,
  activeIndex,
  unitSystem,
  onScrubIndex,
}: RunProfileSparklineProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const safeIndex = Math.min(Math.max(0, activeIndex), Math.max(0, track.length - 1));

  const geometry = useMemo(() => {
    if (track.length === 0) {
      return null;
    }

    let minElev = Infinity;
    let maxElev = -Infinity;
    let maxSpeed = 10;

    for (const pt of track) {
      if (pt.elevationM < minElev) minElev = pt.elevationM;
      if (pt.elevationM > maxElev) maxElev = pt.elevationM;
      if (pt.speedKmh > maxSpeed) maxSpeed = pt.speedKmh;
    }

    const elevSpan = Math.max(40, maxElev - minElev);
    const innerW = VIEW_W - PAD_X * 2;
    const innerH = VIEW_H - PAD_TOP - PAD_BOTTOM;

    const coords = track.map((pt, idx) => {
      const x =
        track.length > 1 ? PAD_X + (idx / (track.length - 1)) * innerW : PAD_X + innerW / 2;
      const elevNorm = (pt.elevationM - minElev) / elevSpan;
      const yElev = PAD_TOP + (1 - elevNorm) * innerH;
      const speedNorm = Math.min(1, Math.max(0, pt.speedKmh / Math.max(20, maxSpeed)));
      const ySpeed = PAD_TOP + (1 - speedNorm) * innerH;
      return { x, yElev, ySpeed };
    });

    const elevLine = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.yElev.toFixed(1)}`)
      .join(' ');
    const lastX = coords[coords.length - 1]?.x ?? PAD_X;
    const firstX = coords[0]?.x ?? PAD_X;
    const baselineY = VIEW_H - PAD_BOTTOM;
    const elevArea = `${elevLine} L ${lastX.toFixed(1)} ${baselineY} L ${firstX.toFixed(1)} ${baselineY} Z`;

    const speedLine = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.ySpeed.toFixed(1)}`)
      .join(' ');

    return {
      minElev,
      maxElev,
      coords,
      elevLine,
      elevArea,
      speedLine,
      baselineY,
      midY: PAD_TOP + innerH * 0.5,
    };
  }, [track]);

  if (!geometry || track.length === 0) return null;

  const updateFromClientX = (clientX: number) => {
    const el = svgRef.current;
    if (!el || track.length <= 1) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const nextIdx = Math.round(ratio * (track.length - 1));
    onScrubIndex(nextIdx);
  };

  const activeCoord = geometry.coords[safeIndex] ?? geometry.coords[0];
  const currentPoint = track[safeIndex] ?? track[0];

  return (
    <div className="mt-2">
      <svg
        ref={svgRef}
        data-signature="true"
        role="slider"
        tabIndex={0}
        aria-label="Interactive elevation and speed profile scrubber"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, track.length - 1)}
        aria-valuenow={safeIndex}
        aria-valuetext={`${formatElevation(currentPoint.elevationM, unitSystem)} at ${formatSpeed(currentPoint.speedKmh, unitSystem)}`}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onScrubIndex(Math.max(0, safeIndex - 1));
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            onScrubIndex(Math.min(track.length - 1, safeIndex + 1));
          }
        }}
        className="h-28 w-full cursor-ew-resize touch-none select-none rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]"
      >
        {/* Neutral horizontal reference hairlines */}
        <line
          x1={PAD_X}
          y1={PAD_TOP}
          x2={VIEW_W - PAD_X}
          y2={PAD_TOP}
          stroke="currentColor"
          strokeOpacity="0.1"
          strokeWidth="1"
        />
        <line
          x1={PAD_X}
          y1={geometry.midY}
          x2={VIEW_W - PAD_X}
          y2={geometry.midY}
          stroke="currentColor"
          strokeOpacity="0.1"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <line
          x1={PAD_X}
          y1={geometry.baselineY}
          x2={VIEW_W - PAD_X}
          y2={geometry.baselineY}
          stroke="currentColor"
          strokeOpacity="0.14"
          strokeWidth="1"
        />

        {/* Subtle elevation area fill */}
        <path d={geometry.elevArea} fill="currentColor" fillOpacity="0.06" />

        {/* Neutral secondary speed profile hairline */}
        <path
          d={geometry.speedLine}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.32"
          strokeWidth="1.25"
          strokeDasharray="3 3"
        />

        {/* Singular Swiss Cobalt elevation trace */}
        <path
          d={geometry.elevLine}
          fill="none"
          stroke="var(--color-action-primary-bg)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Live playhead cursor */}
        {activeCoord && (
          <g>
            <line
              x1={activeCoord.x}
              y1={PAD_TOP - 4}
              x2={activeCoord.x}
              y2={geometry.baselineY}
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
            <circle
              cx={activeCoord.x}
              cy={activeCoord.yElev}
              r="4.5"
              fill="var(--color-action-primary-bg)"
              stroke="var(--color-bg-elevated)"
              strokeWidth="2"
            />
          </g>
        )}

        {/* Summit & base elevation labels */}
        <text
          x={PAD_X + 2}
          y={PAD_TOP + 9}
          fill="currentColor"
          fillOpacity="0.6"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          Peak {formatElevation(geometry.maxElev, unitSystem)}
        </text>
        <text
          x={VIEW_W - PAD_X - 2}
          y={VIEW_H - 4}
          textAnchor="end"
          fill="currentColor"
          fillOpacity="0.6"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          Base {formatElevation(geometry.minElev, unitSystem)}
        </text>
      </svg>
    </div>
  );
}
