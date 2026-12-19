import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Phone, ShieldAlert, X } from 'lucide-react';
import type { SosPayload } from '@alpinesync/core';
import { formatElevation, type UnitSystem } from '../lib/units';

interface SosDialogProps {
  open: boolean;
  payload: SosPayload | null;
  unitSystem?: UnitSystem;
  onClose: () => void;
}

export function SosDialog({ open, payload, unitSystem = 'metric', onClose }: SosDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleCopy = async () => {
    if (!payload) return;
    const text = `SOS ${payload.resortName} | ${payload.formattedCoords} | ${formatElevation(payload.elevationM, unitSystem)} | Near ${payload.nearestPisteMarker} (${payload.nearestNodeName})`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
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

        {payload && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
              <div className="text-xs font-medium text-[var(--color-ink-muted)]">Current Position</div>
              <div className="tabular-nums mt-1 text-base font-bold text-[var(--color-ink-primary)]">
                {payload.formattedCoords}
              </div>
              <div className="tabular-nums mt-1 text-xs text-[var(--color-ink-muted)]">
                Elevation {formatElevation(payload.elevationM, unitSystem)} · Nearest marker:{' '}
                {payload.nearestPisteMarker} ({payload.nearestNodeName})
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <a
                href={`tel:${payload.patrolPhone.replace(/\s+/g, '')}`}
                className="touch-target flex items-center justify-between rounded-xl bg-[#B91C1C] px-4 py-3 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
              >
                <span className="flex items-center gap-2">
                  <Phone className="h-4 w-4" />
                  <span>Call Ski Patrol</span>
                </span>
                <span className="tabular-nums">{payload.patrolPhone}</span>
              </a>

              {payload.airRescuePhone && (
                <a
                  href={`tel:${payload.airRescuePhone.replace(/\s+/g, '')}`}
                  className="touch-target flex items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-4 py-3 text-sm font-semibold text-[var(--color-ink-primary)]"
                >
                  <span className="flex items-center gap-2">
                    <Phone className="h-4 w-4" />
                    <span>Air Rescue</span>
                  </span>
                  <span className="tabular-nums">{payload.airRescuePhone}</span>
                </a>
              )}

              <button
                type="button"
                onClick={handleCopy}
                className="touch-target flex items-center justify-center gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-4 py-3 text-sm font-semibold text-[var(--color-ink-primary)]"
              >
                {copied ? <Check className="h-4 w-4 text-[var(--color-ops-open)]" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? 'Coordinates Copied' : 'Copy Coordinates & Marker'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
