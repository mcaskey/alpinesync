import { X } from 'lucide-react';
import type { UnitSystem } from '../lib/units';

interface TweaksBarProps {
  visible: boolean;
  theme: 'light' | 'dark';
  is3D: boolean;
  unitSystem: UnitSystem;
  showOnlineTerrain: boolean;
  offlineMode: boolean;
  onToggleTheme: () => void;
  onToggle3D: () => void;
  onToggleUnits: () => void;
  onToggleOnlineTerrain: () => void;
  onToggleOfflineMode: () => void;
  onClose: () => void;
}

export function TweaksBar({
  visible,
  theme,
  is3D,
  unitSystem,
  showOnlineTerrain,
  offlineMode,
  onToggleTheme,
  onToggle3D,
  onToggleUnits,
  onToggleOnlineTerrain,
  onToggleOfflineMode,
  onClose,
}: TweaksBarProps) {
  if (!visible) return null;

  return (
    <aside
      aria-label="Display tweaks"
      className="pointer-events-auto fixed right-3 top-20 z-40 w-64 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-3 shadow-xl"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="font-[var(--font-display)] text-base font-bold text-[var(--color-ink-primary)]">
          Display Tweaks
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close tweaks"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--color-ink-muted)] hover:bg-[var(--color-bg-surface)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-2 text-xs">
        <button
          type="button"
          onClick={onToggleUnits}
          className="flex min-h-[48px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 font-medium text-[var(--color-ink-primary)]"
        >
          <span>Units</span>
          <span className="font-semibold">{unitSystem === 'metric' ? 'Metric (m)' : 'Imperial (ft)'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="flex min-h-[48px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 font-medium text-[var(--color-ink-primary)]"
        >
          <span>Theme</span>
          <span className="font-semibold">{theme === 'light' ? 'Daylight' : 'Storm Dark'}</span>
        </button>

        <button
          type="button"
          onClick={onToggle3D}
          className="flex min-h-[48px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 font-medium text-[var(--color-ink-primary)]"
        >
          <span>Perspective</span>
          <span className="font-semibold">{is3D ? '3D Terrain' : '2D Flat'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleOnlineTerrain}
          className="flex min-h-[48px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 font-medium text-[var(--color-ink-primary)]"
        >
          <span>Online Terrain</span>
          <span className="font-semibold">{showOnlineTerrain ? 'On' : 'Off'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleOfflineMode}
          className="flex min-h-[48px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 font-medium text-[var(--color-ink-primary)]"
        >
          <span>Offline Mode</span>
          <span className="font-semibold">{offlineMode ? 'Offline' : 'Online'}</span>
        </button>
      </div>
    </aside>
  );
}
