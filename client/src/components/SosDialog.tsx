import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  MessageSquare,
  MessageSquareWarning,
  Phone,
  ShieldAlert,
  Siren,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatDmsCoords,
  resolveInternationalEmergency,
  type SosPayload,
} from '@alpinesync/core';
import type { BatteryTelemetry, MotionPermissionState } from '../hooks/useAutoEmergency';
import {
  buildRescueSmsUri,
  countArmedSafetyGuards,
  type AutoSafetySettings,
} from '../lib/emergencyEngine';
import { formatElevation, type UnitSystem } from '../lib/units';

interface SosDialogProps {
  open: boolean;
  payload: SosPayload | null;
  unitSystem?: UnitSystem;
  countryCode?: string;
  emergencyContact?: string | null;
  hasActiveSquad?: boolean;
  onShareToSquad?: () => void;
  onClose: () => void;
  autoSafetySettings?: AutoSafetySettings;
  onUpdateAutoSafety?: (patch: Partial<AutoSafetySettings>) => void;
  motionPermission?: MotionPermissionState;
  onRequestMotionAccess?: () => void;
  batteryState?: BatteryTelemetry | null;
  whistleActive?: boolean;
  onToggleWhistle?: () => void;
  onActivateStrobe?: () => void;
  onTriggerTestFallCheckIn?: () => void;
  initialShowSafetySettings?: boolean;
}

export function SosDialog({
  open,
  payload,
  unitSystem = 'metric',
  countryCode,
  emergencyContact,
  hasActiveSquad = false,
  onShareToSquad,
  onClose,
  autoSafetySettings,
  onUpdateAutoSafety,
  motionPermission = 'granted',
  onRequestMotionAccess,
  batteryState = null,
  whistleActive = false,
  onToggleWhistle,
  onActivateStrobe,
  onTriggerTestFallCheckIn,
  initialShowSafetySettings = false,
}: SosDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [sharedToSquad, setSharedToSquad] = useState(false);
  const [safetyExpanded, setSafetyExpanded] = useState(initialShowSafetySettings);

  useEffect(() => {
    if (open && initialShowSafetySettings) {
      setSafetyExpanded(true);
    }
  }, [open, initialShowSafetySettings]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const intl = payload
    ? resolveInternationalEmergency(payload.lat, payload.lng, countryCode)
    : null;
  const dmsCoords = payload
    ? formatDmsCoords(payload.lat, payload.lng, payload.elevationM)
    : null;
  const smsHref =
    payload && intl
      ? buildRescueSmsUri(payload, intl, unitSystem, emergencyContact)
      : undefined;

  const handleCopy = async () => {
    if (!payload) return;
    const text = `SOS ${payload.resortName} | ${payload.formattedCoords}${dmsCoords ? ` (${dmsCoords})` : ''} | ${formatElevation(payload.elevationM, unitSystem)} | Near ${payload.nearestPisteMarker} (${payload.nearestNodeName})`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleShareSquad = () => {
    if (!onShareToSquad) return;
    onShareToSquad();
    setSharedToSquad(true);
    window.setTimeout(() => setSharedToSquad(false), 2500);
  };

  const contactDigits = emergencyContact?.replace(/[^+\d]/g, '') ?? '';
  const armedCount = autoSafetySettings ? countArmedSafetyGuards(autoSafetySettings) : 0;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="sos-dialog-title"
      className="text-[var(--color-ink-primary)]"
    >
      <div className="max-h-[88dvh] overflow-y-auto p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#B91C1C] text-white">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <h1
                id="sos-dialog-title"
                className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink-primary)]"
              >
                Emergency Ski Patrol
              </h1>
              <p className="text-xs text-[var(--color-ink-muted)]">
                {payload?.resortName ?? 'Alpine Rescue Dispatch'}
                {intl ? ` · ${intl.displayLabel}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close SOS dialog"
            className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {payload && intl && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--color-ink-muted)]">
                <span>Current WGS84 Position</span>
                <span>{intl.countryName}</span>
              </div>
              <div className="tabular-nums mt-1 text-base font-bold text-[var(--color-ink-primary)]">
                {payload.formattedCoords}
              </div>
              {dmsCoords && (
                <div className="tabular-nums mt-0.5 text-xs font-medium text-[var(--color-ink-muted)]">
                  {dmsCoords}
                </div>
              )}
              <div className="tabular-nums mt-1 text-xs text-[var(--color-ink-muted)]">
                Elevation {formatElevation(payload.elevationM, unitSystem)} · Nearest:{' '}
                {payload.nearestPisteMarker || payload.nearestNodeName}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <a
                href={`tel:${intl.mountainRescuePhone.replace(/\s+/g, '')}`}
                className="touch-target flex items-center justify-between rounded-xl bg-[#B91C1C] px-4 py-3 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
              >
                <span className="flex items-center gap-2">
                  <Phone className="h-4 w-4" />
                  <span>Mountain Rescue ({intl.countryCode})</span>
                </span>
                <span className="tabular-nums">{intl.mountainRescuePhone}</span>
              </a>

              {intl.medicalPhone !== intl.mountainRescuePhone && (
                <a
                  href={`tel:${intl.medicalPhone.replace(/\s+/g, '')}`}
                  className="touch-target flex items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-4 py-3 text-sm font-semibold text-[var(--color-ink-primary)]"
                >
                  <span className="flex items-center gap-2">
                    <Phone className="h-4 w-4" />
                    <span>Medical / Ambulance</span>
                  </span>
                  <span className="tabular-nums">{intl.medicalPhone}</span>
                </a>
              )}

              {smsHref && (
                <a
                  href={smsHref}
                  data-testid="sos-sms-link"
                  className="touch-target flex items-center justify-between rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-4 py-3 text-sm font-semibold text-[var(--color-ink-primary)] transition-opacity duration-150 hover:opacity-90"
                >
                  <span className="flex items-center gap-2">
                    <MessageSquareWarning className="h-4 w-4" />
                    <span>Offline Rescue SMS (Low Signal)</span>
                  </span>
                  <span className="text-xs text-[var(--color-ink-muted)]">GPS + DMS</span>
                </a>
              )}

              {emergencyContact && (
                <a
                  href={contactDigits ? `tel:${contactDigits}` : undefined}
                  className="touch-target flex items-center justify-between rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-4 py-3 text-sm font-semibold text-[var(--color-ink-primary)]"
                >
                  <span className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4" />
                    <span>Personal Emergency Contact</span>
                  </span>
                  <span className="tabular-nums max-w-[160px] truncate text-xs text-[var(--color-ink-muted)]">
                    {emergencyContact}
                  </span>
                </a>
              )}

              {(onToggleWhistle || onActivateStrobe) && (
                <div className="grid grid-cols-2 gap-2">
                  {onToggleWhistle && (
                    <button
                      type="button"
                      data-testid="sos-whistle-btn"
                      aria-pressed={whistleActive}
                      onClick={onToggleWhistle}
                      className={`touch-target flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors duration-150 ${
                        whistleActive
                          ? 'bg-[#B91C1C] text-white'
                          : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                      }`}
                    >
                      {whistleActive ? (
                        <Volume2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <VolumeX className="h-4 w-4 shrink-0" />
                      )}
                      <span>{whistleActive ? 'Stop Whistle' : 'Rescue Whistle'}</span>
                    </button>
                  )}

                  {onActivateStrobe && (
                    <button
                      type="button"
                      data-testid="sos-strobe-btn"
                      onClick={() => {
                        onClose();
                        onActivateStrobe();
                      }}
                      className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-3 py-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                    >
                      <Siren className="h-4 w-4 shrink-0 text-[#B91C1C]" />
                      <span>Strobe Beacon</span>
                    </button>
                  )}
                </div>
              )}

              {hasActiveSquad && onShareToSquad && (
                <button
                  type="button"
                  onClick={handleShareSquad}
                  className="touch-target flex items-center justify-center gap-2 rounded-xl bg-[var(--color-action-primary-bg)] px-4 py-3 text-sm font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 hover:opacity-90"
                >
                  {sharedToSquad ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <MessageSquare className="h-4 w-4" />
                  )}
                  <span>
                    {sharedToSquad ? 'SOS Pin Sent to Squad Chat' : 'Share SOS Pin to Squad Chat'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopy}
                className="touch-target flex items-center justify-center gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-4 py-3 text-sm font-semibold text-[var(--color-ink-primary)]"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-[var(--color-ops-open)]" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span>{copied ? 'Coordinates Copied' : 'Copy Coordinates & Elevation'}</span>
              </button>
            </div>

            {autoSafetySettings && onUpdateAutoSafety && (
              <div
                data-testid="auto-safety-section"
                className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3"
              >
                <button
                  type="button"
                  data-testid="auto-safety-expand-btn"
                  aria-expanded={safetyExpanded}
                  onClick={() => setSafetyExpanded((v) => !v)}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left"
                >
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 shrink-0 text-[var(--color-ops-open)]" />
                    <div>
                      <div className="text-xs font-bold text-[var(--color-ink-primary)]">
                        Automatic Safety Guards
                      </div>
                      <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                        {armedCount}/5 Armed
                        {batteryState ? ` · Battery ${batteryState.levelPct}%` : ''}
                      </div>
                    </div>
                  </div>
                  {safetyExpanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
                  )}
                </button>

                {safetyExpanded && (
                  <div className="mt-2.5 space-y-2 border-t border-[var(--color-border-whisper)] pt-2.5">
                    {motionPermission === 'prompt' && onRequestMotionAccess && (
                      <button
                        type="button"
                        onClick={onRequestMotionAccess}
                        className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                      >
                        Enable Accelerometer Fall Sensor
                      </button>
                    )}

                    {(
                      [
                        {
                          key: 'crashDetection',
                          label: 'High-G Fall & Crash Detection',
                          checked: autoSafetySettings.crashDetection,
                        },
                        {
                          key: 'immobilityCheckIn',
                          label: `Slope Immobility Check-In (${autoSafetySettings.immobilityMinutes}m)`,
                          checked: autoSafetySettings.immobilityCheckIn,
                        },
                        {
                          key: 'lastLiftGuard',
                          label: `Last-Lift Return Alert (${autoSafetySettings.closingHourLocal}:00)`,
                          checked: autoSafetySettings.lastLiftGuard,
                        },
                        {
                          key: 'lowBatteryBeacon',
                          label: 'Low-Battery Saver & Last-Pos Beacon',
                          checked: autoSafetySettings.lowBatteryBeacon,
                        },
                        {
                          key: 'squadSosWatch',
                          label: 'Squad SOS & Missing Rider Watch',
                          checked: autoSafetySettings.squadSosWatch,
                        },
                        {
                          key: 'autoShareSosToSquad',
                          label: 'Auto-Pin Squad on SOS Escalation',
                          checked: autoSafetySettings.autoShareSosToSquad,
                        },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        role="switch"
                        aria-checked={item.checked}
                        data-testid={`safety-switch-${item.key}`}
                        onClick={() => onUpdateAutoSafety({ [item.key]: !item.checked })}
                        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-elevated)] px-3 py-2 text-left text-xs font-semibold text-[var(--color-ink-primary)]"
                      >
                        <span>{item.label}</span>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            item.checked
                              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                              : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-muted)]'
                          }`}
                        >
                          {item.checked ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    ))}

                    <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-elevated)] px-3 py-2">
                      <span className="text-xs font-semibold text-[var(--color-ink-primary)]">
                        Immobility Window
                      </span>
                      <div className="flex gap-1">
                        {([5, 10, 15] as const).map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => onUpdateAutoSafety({ immobilityMinutes: mins })}
                            className={`min-h-[36px] rounded-lg px-2.5 text-xs font-semibold ${
                              autoSafetySettings.immobilityMinutes === mins
                                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                                : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                            }`}
                          >
                            {mins}m
                          </button>
                        ))}
                      </div>
                    </div>

                    {onTriggerTestFallCheckIn && (
                      <button
                        type="button"
                        data-testid="test-fall-checkin-btn"
                        onClick={() => {
                          onClose();
                          onTriggerTestFallCheckIn();
                        }}
                        className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-xs font-bold text-[var(--color-ink-primary)] transition-colors duration-150 hover:bg-[var(--color-bg-canvas)]"
                      >
                        Test Fall Check-In (10s Dry Run)
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
