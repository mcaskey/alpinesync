import { memo } from 'react';
import { LocateFixed, X } from 'lucide-react';
import type {
  CompassPermissionState,
  CompassSensorSource,
} from '../hooks/useDeviceCompass';
import type { UserLocationStatus } from '../hooks/useUserLocation';
import {
  COMPASS_MODE_META,
  COMPASS_MODE_ORDER,
  formatHeadingReadout,
  type CompassMode,
} from '../lib/compassService';

interface CompassControlProps {
  compassMode: CompassMode;
  mapBearingDeg: number;
  liveHeadingDeg: number | null;
  sensorSource: CompassSensorSource;
  permissionState: CompassPermissionState;
  gpsStatus?: UserLocationStatus;
  isFollowingGps?: boolean;
  open: boolean;
  hiddenOnMobile?: boolean;
  cameraPitchDeg?: number;
  onSelectCameraPitch?: (pitchDeg: number) => void;
  onToggleOpen: () => void;
  onCycleMode: () => void;
  onSelectMode: (mode: CompassMode) => void;
  onResetNorth: () => void;
  onRecenterMountain: () => void;
  onLocateMe?: () => void;
}

const SENSOR_LABELS: Record<CompassSensorSource, string> = {
  magnetometer: 'Magnetometer Live',
  gps: 'GPS Course',
  route: 'Route Bearing',
  none: 'Map Bearing',
};

export const CompassControl = memo(function CompassControl({
  compassMode,
  mapBearingDeg,
  liveHeadingDeg,
  sensorSource,
  permissionState,
  gpsStatus = 'idle',
  isFollowingGps = false,
  open,
  hiddenOnMobile = false,
  cameraPitchDeg = 54,
  onSelectCameraPitch,
  onToggleOpen,
  onCycleMode,
  onSelectMode,
  onResetNorth,
  onRecenterMountain,
  onLocateMe,
}: CompassControlProps) {
  const displayDeg =
    compassMode === 'heading-up' && typeof liveHeadingDeg === 'number'
      ? liveHeadingDeg
      : mapBearingDeg;
  const readout = formatHeadingReadout(displayDeg);
  const activeMeta = COMPASS_MODE_META[compassMode];
  const isLockedMode = compassMode === 'north-up' || compassMode === 'heading-up';
  const compactTag =
    compassMode === 'free' ? `${readout.degrees}°` : activeMeta.badge;

  return (
    <div
      className={`pointer-events-auto fixed right-2 bottom-[calc(var(--dock-clearance)+5.9rem)] z-20 flex-col items-end md:right-[0.85rem] md:bottom-[6.75rem] ${
        hiddenOnMobile ? 'hidden lg:flex' : 'flex'
      }`}
    >
      {open && (
        <section
          aria-label="Compass modes and dial"
          data-testid="compass-panel"
          className="hud-glass absolute right-[calc(100%+0.5rem)] bottom-0 w-[min(calc(100vw-4.5rem),288px)] rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 p-3.5 shadow-xl"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="font-[var(--font-display)] text-sm font-bold tracking-wide text-[var(--color-ink-primary)]">
              Compass Modes
            </span>
            <button
              type="button"
              onClick={onToggleOpen}
              aria-label="Close compass dial"
              className="hud-press flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[var(--color-ink-muted)] hover:bg-[var(--color-bg-surface)] hover:text-[var(--color-ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-3 flex items-center gap-3 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
            <svg
              width="68"
              height="68"
              viewBox="0 0 68 68"
              aria-hidden="true"
              className="shrink-0"
            >
              <circle
                cx="34"
                cy="34"
                r="30"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.16"
                strokeWidth="1.5"
              />
              <g transform={`rotate(${-displayDeg} 34 34)`}>
                <line x1="34" y1="5" x2="34" y2="10" stroke="#C8352B" strokeWidth="2" />
                <line x1="63" y1="34" x2="58" y2="34" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
                <line x1="34" y1="63" x2="34" y2="58" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
                <line x1="5" y1="34" x2="10" y2="34" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
                <text
                  x="34"
                  y="19"
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="700"
                  fill="#C8352B"
                >
                  N
                </text>
                <text
                  x="53"
                  y="37"
                  textAnchor="middle"
                  fontSize="7"
                  fontWeight="600"
                  fill="currentColor"
                  opacity="0.55"
                >
                  E
                </text>
                <text
                  x="34"
                  y="54"
                  textAnchor="middle"
                  fontSize="7"
                  fontWeight="600"
                  fill="currentColor"
                  opacity="0.55"
                >
                  S
                </text>
                <text
                  x="15"
                  y="37"
                  textAnchor="middle"
                  fontSize="7"
                  fontWeight="600"
                  fill="currentColor"
                  opacity="0.55"
                >
                  W
                </text>
                <polygon points="34,21 38,34 30,34" fill="#C8352B" />
                <polygon points="34,47 38,34 30,34" fill="currentColor" opacity="0.3" />
                <circle cx="34" cy="34" r="2.2" fill="currentColor" />
              </g>
            </svg>

            <div className="min-w-0 flex-1">
              <div
                data-testid="compass-heading-readout"
                className="tabular-nums font-[var(--font-display)] text-2xl font-bold leading-none text-[var(--color-ink-primary)]"
              >
                {readout.padded}° {readout.cardinal}
              </div>
              <div className="mt-1 text-xs font-semibold text-[var(--color-ink-primary)]">
                {activeMeta.label}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                {SENSOR_LABELS[sensorSource]}
              </div>
            </div>
          </div>

          <p className="mb-2.5 text-[11px] leading-snug text-[var(--color-ink-muted)]">
            {activeMeta.description}
          </p>

          <div className="grid grid-cols-2 gap-1.5">
            {COMPASS_MODE_ORDER.map((mode) => {
              const meta = COMPASS_MODE_META[mode];
              const selected = compassMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onSelectMode(mode)}
                  aria-pressed={selected}
                  data-testid={`compass-mode-option-${mode}`}
                  className={`hud-press flex min-h-[44px] items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-semibold ${
                    selected
                      ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                      : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] hover:opacity-90'
                  }`}
                >
                  <span>{meta.label}</span>
                  <span className="tabular-nums font-[var(--font-mono)] text-[10px] opacity-75">
                    {meta.badge}
                  </span>
                </button>
              );
            })}
          </div>

          {compassMode === 'heading-up' && sensorSource !== 'magnetometer' && (
            <p className="mt-2 rounded-lg bg-[var(--color-bg-surface)] px-2.5 py-1.5 text-[11px] text-[var(--color-ink-muted)]">
              {permissionState === 'denied'
                ? 'Compass sensor access denied. Using GPS or route course when moving.'
                : 'No live magnetometer reading yet. Tracking GPS or active route bearing.'}
            </p>
          )}

          <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-[var(--color-border-whisper)] pt-2.5">
            <button
              type="button"
              onClick={onResetNorth}
              className="hud-press flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)] hover:opacity-90"
            >
              Reset North
            </button>
            <button
              type="button"
              onClick={onRecenterMountain}
              aria-label="Recenter mountain camera"
              className="hud-press flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)] hover:opacity-90"
            >
              Recenter
            </button>
          </div>

          {onSelectCameraPitch && (
            <div className="mt-2.5 border-t border-[var(--color-border-whisper)] pt-2.5">
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
                3D Camera Tilt
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { pitch: 0, label: '2D' },
                  { pitch: 35, label: '35°' },
                  { pitch: 54, label: '54°' },
                  { pitch: 66, label: '66°' },
                ].map((opt) => {
                  const selected = Math.abs(cameraPitchDeg - opt.pitch) <= 4;
                  return (
                    <button
                      key={opt.pitch}
                      type="button"
                      data-testid={`compass-tilt-${opt.pitch}`}
                      onClick={() => onSelectCameraPitch(opt.pitch)}
                      aria-pressed={selected}
                      className={`tabular-nums min-h-[40px] rounded-xl px-1.5 text-xs font-semibold transition-colors duration-150 ${
                        selected
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] hover:opacity-90'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      <div className="hud-glass overflow-hidden rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/94 shadow-md">
        {onLocateMe && (
          <button
            type="button"
            onClick={onLocateMe}
            data-testid="locate-me-button"
            aria-label={isFollowingGps ? 'Following your GPS location' : 'Center on my GPS location'}
            aria-pressed={isFollowingGps}
            title={
              gpsStatus === 'denied'
                ? 'Location permission denied'
                : isFollowingGps
                  ? 'Following my GPS position'
                  : 'Center on my GPS position'
            }
            className={`hud-press relative flex min-h-[44px] min-w-[44px] items-center justify-center border-b border-[var(--color-border-whisper)] ${
              isFollowingGps
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'text-[var(--color-ink-primary)] hover:bg-[var(--color-bg-surface)]'
            }`}
          >
            <LocateFixed className="h-4 w-4" />
            {gpsStatus === 'active' && !isFollowingGps && (
              <svg
                width="6"
                height="6"
                viewBox="0 0 6 6"
                aria-hidden="true"
                className="absolute right-1.5 top-1.5"
              >
                <circle cx="3" cy="3" r="2.5" fill="#1D5FA8" />
              </svg>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onCycleMode}
          data-testid="compass-mode-toggle"
          aria-label={`Compass mode: ${activeMeta.label}. Tap to switch`}
          title={`Compass: ${activeMeta.label} (C to cycle)`}
          className={`hud-press flex min-h-[44px] min-w-[44px] items-center justify-center ${
            isLockedMode
              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
              : 'text-[var(--color-ink-primary)] hover:bg-[var(--color-bg-surface)]'
          }`}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            aria-hidden="true"
            style={{
              transform:
                compassMode !== 'heading-up'
                  ? 'rotate(var(--alpine-map-bearing, 0deg))'
                  : `rotate(${-displayDeg}deg)`,
              willChange: 'transform',
            }}
          >
            <circle
              cx="12"
              cy="12"
              r="9.5"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.24"
              strokeWidth="1.25"
            />
            <polygon points="12,3.5 15,12 9,12" fill="#C8352B" />
            <polygon points="12,20.5 15,12 9,12" fill="currentColor" opacity="0.42" />
            <circle cx="12" cy="12" r="1.4" fill="currentColor" />
          </svg>
        </button>

        <button
          type="button"
          onClick={onToggleOpen}
          data-testid="compass-panel-toggle"
          aria-expanded={open}
          aria-label="Open compass modes and dial"
          title="Open compass modes and dial"
          className={`hud-press flex min-h-[44px] min-w-[44px] items-center justify-center border-t border-[var(--color-border-whisper)] font-[var(--font-mono)] text-[11px] font-bold tracking-tight ${
            open
              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
              : 'text-[var(--color-ink-primary)] hover:bg-[var(--color-bg-surface)]'
          }`}
        >
          {compactTag}
        </button>
      </div>
    </div>
  );
});
