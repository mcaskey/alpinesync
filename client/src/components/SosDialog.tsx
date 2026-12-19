import { useEffect, useRef, useState } from 'react';
import { Check, Copy, MessageSquare, Phone, ShieldAlert, UserCheck, X } from 'lucide-react';
import {
  formatDmsCoords,
  resolveInternationalEmergency,
  type SosPayload,
} from '@alpinesync/core';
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
}: SosDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [sharedToSquad, setSharedToSquad] = useState(false);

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
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#B91C1C] text-white">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="sos-dialog-title"
                className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink-primary)]"
              >
                Emergency Ski Patrol
              </h2>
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
                {payload.nearestNodeName}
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

              {hasActiveSquad && onShareToSquad && (
                <button
                  type="button"
                  onClick={handleShareSquad}
                  className="touch-target flex items-center justify-center gap-2 rounded-xl bg-[var(--color-action-primary-bg)] px-4 py-3 text-sm font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 hover:opacity-90"
                >
                  {sharedToSquad ? <Check className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}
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
                {copied ? <Check className="h-4 w-4 text-[var(--color-ops-open)]" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? 'Coordinates Copied' : 'Copy Coordinates & Elevation'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
