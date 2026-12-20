import { useEffect, useRef } from 'react';
import { formatDmsCoords } from '@alpinesync/core';
import {
  AlertTriangle,
  BatteryWarning,
  Clock,
  Navigation,
  ShieldAlert,
  Siren,
  X,
} from 'lucide-react';
import type { ActiveSafetyCheckIn } from '../hooks/useAutoEmergency';
import type { AutoEmergencyAlert } from '../lib/emergencyEngine';
import { formatElevation, type UnitSystem } from '../lib/units';

interface AutoEmergencyBannerCardProps {
  alert: AutoEmergencyAlert;
  onAction: (alert: AutoEmergencyAlert) => void;
  onDismiss: (id: string) => void;
}

export function AutoEmergencyBannerCard({
  alert,
  onAction,
  onDismiss,
}: AutoEmergencyBannerCardProps) {
  const isUrgent = alert.severity === 'urgent';
  const Icon =
    alert.kind === 'low_battery'
      ? BatteryWarning
      : alert.kind === 'last_lift'
        ? Clock
        : AlertTriangle;

  return (
    <div
      role="status"
      aria-live={isUrgent ? 'assertive' : 'polite'}
      data-testid="auto-emergency-banner"
      className={`pointer-events-auto mx-auto flex w-full max-w-md items-center justify-between gap-2 rounded-2xl border px-3 py-2 shadow-lg backdrop-blur-md lg:mx-0 lg:w-[372px] ${
        isUrgent
          ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
          : 'border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 text-[var(--color-ink-primary)]'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <Icon
          aria-hidden="true"
          className={`mt-0.5 h-4 w-4 shrink-0 ${
            isUrgent ? 'text-white' : 'text-[var(--color-ops-caution)]'
          }`}
        />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-bold leading-tight">{alert.title}</div>
          <div
            className={`mt-0.5 line-clamp-2 text-[11px] leading-snug ${
              isUrgent ? 'text-white/90' : 'text-[var(--color-ink-muted)]'
            }`}
          >
            {alert.detail}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {alert.actionLabel && (
          <button
            type="button"
            onClick={() => onAction(alert)}
            className={`flex min-h-[44px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-opacity duration-150 hover:opacity-90 ${
              isUrgent
                ? 'bg-white text-[#101418]'
                : 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
            }`}
          >
            <Navigation className="h-3.5 w-3.5 shrink-0" />
            <span>{alert.actionLabel}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onDismiss(alert.id)}
          aria-label="Dismiss safety alert"
          className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl transition-opacity duration-150 hover:opacity-85 ${
            isUrgent
              ? 'bg-white/15 text-white'
              : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
          }`}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

interface AutoEmergencyOverlayProps {
  activeCheckIn: ActiveSafetyCheckIn | null;
  strobeActive: boolean;
  testCompletedNotice: string | null;
  resortName: string;
  coords: { lat: number; lng: number; elevationM: number };
  unitSystem: UnitSystem;
  onAcknowledgeOk: () => void;
  onSnoozeImmobility: () => void;
  onEscalateNow: () => void;
  onStopStrobe: () => void;
  onClearTestNotice: () => void;
}

export function AutoEmergencyOverlay({
  activeCheckIn,
  strobeActive,
  testCompletedNotice,
  resortName,
  coords,
  unitSystem,
  onAcknowledgeOk,
  onSnoozeImmobility,
  onEscalateNow,
  onStopStrobe,
  onClearTestNotice,
}: AutoEmergencyOverlayProps) {
  const checkInDialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = checkInDialogRef.current;
    if (!dialog) return;
    if (activeCheckIn && !dialog.open) {
      dialog.showModal();
    } else if (!activeCheckIn && dialog.open) {
      dialog.close();
    }
  }, [activeCheckIn]);

  const dms = formatDmsCoords(coords.lat, coords.lng, coords.elevationM);

  return (
    <>
      <dialog
        ref={checkInDialogRef}
        onCancel={(e) => {
          e.preventDefault();
          onAcknowledgeOk();
        }}
        aria-labelledby="auto-checkin-title"
        data-testid="auto-checkin-dialog"
        className="text-[var(--color-ink-primary)]"
      >
        {activeCheckIn && (
          <div className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#B91C1C] text-white">
                  <ShieldAlert className="h-6 w-6" />
                </span>
                <div>
                  <h1
                    id="auto-checkin-title"
                    className="font-[var(--font-display)] text-2xl font-bold leading-tight text-[var(--color-ink-primary)]"
                  >
                    {activeCheckIn.isTest ? 'Test Fall Check-In' : 'Are You OK?'}
                  </h1>
                  <p className="text-xs text-[var(--color-ink-muted)]">
                    {activeCheckIn.reasonLabel}
                  </p>
                </div>
              </div>
              <div
                data-testid="auto-checkin-countdown"
                className="tabular-nums rounded-xl bg-[#B91C1C] px-3 py-1.5 font-[var(--font-mono)] text-xl font-bold text-white"
              >
                {activeCheckIn.remainingSec}s
              </div>
            </div>

            {activeCheckIn.isTest && (
              <div className="mt-3 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-ink-primary)]">
                Dry-run test drill only. Reaching 0s will NOT call rescue or send a squad alert.
              </div>
            )}

            <div className="mt-3 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
                Auto-SOS Coordinates
              </div>
              <div className="tabular-nums mt-1 text-sm font-bold text-[var(--color-ink-primary)]">
                {activeCheckIn.lat.toFixed(5)}°, {activeCheckIn.lng.toFixed(5)}° ·{' '}
                {formatElevation(activeCheckIn.elevationM, unitSystem)}
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                autoFocus
                data-testid="checkin-ok-btn"
                onClick={onAcknowledgeOk}
                className="flex min-h-[60px] w-full items-center justify-center rounded-2xl bg-[var(--color-control-selected-bg)] px-4 text-base font-bold text-[var(--color-control-selected-fg)] transition-opacity duration-150 hover:opacity-90"
              >
                I&apos;m OK — Cancel
              </button>

              {activeCheckIn.kind === 'immobility' && (
                <button
                  type="button"
                  onClick={onSnoozeImmobility}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--color-bg-surface)] px-4 text-sm font-semibold text-[var(--color-ink-primary)]"
                >
                  Just Resting · Snooze 15 min
                </button>
              )}

              <button
                type="button"
                data-testid="checkin-escalate-btn"
                onClick={onEscalateNow}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#B91C1C] px-4 text-sm font-bold text-white transition-opacity duration-150 hover:opacity-90"
              >
                <Siren className="h-4 w-4" />
                <span>{activeCheckIn.isTest ? 'Finish Test Drill' : 'Send SOS Now'}</span>
              </button>
            </div>
          </div>
        )}
      </dialog>

      {strobeActive && (
        <div
          role="region"
          aria-label="Visual emergency rescue strobe beacon"
          data-testid="rescue-strobe-overlay"
          className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#B91C1C] p-6 text-center text-white motion-safe:animate-pulse"
        >
          <div className="mt-8 flex items-center gap-2 rounded-full bg-black/35 px-4 py-2 text-xs font-bold uppercase tracking-widest">
            <Siren className="h-4 w-4" />
            <span>Alpine Visual Rescue Beacon</span>
          </div>

          <div className="max-w-md rounded-2xl bg-black/45 p-5 backdrop-blur-md">
            <div className="font-[var(--font-display)] text-2xl font-bold">{resortName}</div>
            <div className="tabular-nums mt-2 font-[var(--font-mono)] text-xl font-bold">
              {coords.lat.toFixed(5)}°, {coords.lng.toFixed(5)}°
            </div>
            <div className="tabular-nums mt-1 text-sm font-semibold text-white/90">{dms}</div>
            <div className="tabular-nums mt-1 text-sm text-white/85">
              Elevation {formatElevation(coords.elevationM, unitSystem)}
            </div>
          </div>

          <button
            type="button"
            data-testid="stop-strobe-btn"
            onClick={onStopStrobe}
            className="mb-6 flex min-h-[64px] w-full max-w-sm items-center justify-center rounded-2xl bg-white px-6 text-base font-bold text-[#101418] shadow-xl"
          >
            Stop Rescue Strobe
          </button>
        </div>
      )}

      {testCompletedNotice && !activeCheckIn && (
        <div
          role="status"
          aria-live="polite"
          data-testid="test-drill-notice"
          className="pointer-events-auto fixed bottom-[var(--dock-clearance)] left-1/2 z-40 flex w-[min(92vw,420px)] -translate-x-1/2 items-center justify-between gap-2 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3.5 py-2.5 text-xs font-semibold text-[var(--color-ink-primary)] shadow-xl"
        >
          <span>{testCompletedNotice}</span>
          <button
            type="button"
            onClick={onClearTestNotice}
            aria-label="Dismiss drill confirmation"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );
}
