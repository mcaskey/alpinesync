import { memo } from 'react';
import { Mic, Sparkles } from 'lucide-react';

export interface CopilotLauncherButtonProps {
  visible: boolean;
  voiceActive?: boolean;
  stackedAboveWalkie?: boolean;
  onOpenChat: () => void;
  onStartVoice: () => void;
}

export const CopilotLauncherButton = memo(function CopilotLauncherButton({
  visible,
  voiceActive = false,
  stackedAboveWalkie = false,
  onOpenChat,
  onStartVoice,
}: CopilotLauncherButtonProps) {
  if (!visible) return null;

  return (
    <div
      className={`fixed z-20 flex items-center gap-1 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/94 p-1 shadow-md hud-glass lg:bottom-4 lg:left-auto lg:right-[4.75rem] ${
        stackedAboveWalkie
          ? 'bottom-[calc(var(--dock-clearance)+4.5rem)] left-2'
          : 'bottom-[var(--dock-clearance)] left-3'
      }`}
    >
      <button
        type="button"
        data-testid="copilot-launcher-btn"
        onClick={onOpenChat}
        className="hud-press flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[var(--color-ink-primary)] transition-colors duration-150 hover:bg-[var(--color-bg-surface)]"
      >
        <Sparkles className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
        <span>Ask AI</span>
      </button>

      <button
        type="button"
        data-testid="copilot-voice-launcher-btn"
        aria-label="Start Gemini Live voice assistant"
        aria-pressed={voiceActive}
        onClick={onStartVoice}
        className={`hud-press relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl transition-colors duration-150 ${
          voiceActive
            ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
            : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] hover:bg-[var(--color-border-whisper)]'
        }`}
      >
        <Mic className={`h-4 w-4 shrink-0 ${voiceActive ? 'animate-pulse' : ''}`} />
      </button>
    </div>
  );
});
