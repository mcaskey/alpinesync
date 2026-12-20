import { memo } from 'react';
import { Mic, Radio, Volume2 } from 'lucide-react';
import type { IncomingSpeaker } from '../hooks/useWalkieTalkie';

export interface WalkieTalkieBarProps {
  visible: boolean;
  squadName?: string;
  isTalking: boolean;
  micLevel: number;
  incomingSpeaker: IncomingSpeaker | null;
  onStartTalking: () => void;
  onStopTalking: () => void;
  onToggleRadio: () => void;
}

export const WalkieTalkieBar = memo(function WalkieTalkieBar({
  visible,
  squadName,
  isTalking,
  micLevel,
  incomingSpeaker,
  onStartTalking,
  onStopTalking,
  onToggleRadio,
}: WalkieTalkieBarProps) {
  if (!visible) return null;

  const meterWidthPct = Math.round(Math.min(100, Math.max(6, micLevel * 100)));

  return (
    <div
      role="region"
      aria-label="Squad walkie-talkie radio"
      className="hud-glass pointer-events-auto fixed bottom-[var(--dock-clearance)] left-2 right-[3.75rem] z-20 flex max-w-[300px] items-center gap-2 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/95 p-1.5 shadow-lg lg:bottom-4 lg:left-4 lg:right-auto lg:w-[260px] lg:max-w-[260px]"
    >
      <button
        type="button"
        onClick={onToggleRadio}
        aria-label="Turn radio off"
        title="Turn radio off"
        className="hud-press touch-target flex shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] hover:opacity-90"
      >
        <Radio className="h-5 w-5 text-[var(--color-ops-open)]" />
      </button>

      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          onStartTalking();
        }}
        onPointerUp={onStopTalking}
        onPointerCancel={onStopTalking}
        onPointerLeave={() => {
          if (isTalking) onStopTalking();
        }}
        aria-pressed={isTalking}
        className={`hud-press touch-target relative flex min-w-0 flex-1 select-none touch-none items-center justify-center gap-2 overflow-hidden rounded-xl px-3.5 py-2 text-sm font-semibold ${
          isTalking
            ? 'bg-[var(--color-action-primary-bg)] text-[var(--color-action-primary-fg)]'
            : 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
        }`}
      >
        {isTalking ? (
          <>
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 bg-white/20 transition-transform duration-75"
              style={{ width: `${meterWidthPct}%` }}
            />
            <Mic className="relative h-4 w-4 shrink-0" />
            <span className="relative truncate">Transmitting...</span>
          </>
        ) : incomingSpeaker ? (
          <>
            <Volume2 className="h-4 w-4 shrink-0 text-[var(--color-ops-open)]" />
            <span className="truncate">{incomingSpeaker.senderName} speaking</span>
          </>
        ) : (
          <>
            <Mic className="h-4 w-4 shrink-0" />
            <span className="truncate">
              Hold to Talk{squadName ? ` · ${squadName}` : ''}
            </span>
          </>
        )}
      </button>
    </div>
  );
});
