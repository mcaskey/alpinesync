import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Share2,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  fetchDownloadManifest,
  getFallbackDownloadManifest,
  type DownloadManifest,
} from '../lib/api';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type DetectedOs = 'android' | 'ios' | 'desktop';
type PlatformTab = 'android' | 'ios';

function detectUserOs(): DetectedOs {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (
    /iphone|ipad|ipod/i.test(ua) ||
    (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
  ) {
    return 'ios';
  }
  return 'desktop';
}

function formatSizeMb(sizeBytes: number | null): string {
  if (!sizeBytes || sizeBytes <= 0) return 'Release Build';
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatShaPrefix(sha256: string | null): string | null {
  if (!sha256) return null;
  return sha256.slice(0, 12);
}

interface DownloadAppsDialogProps {
  open: boolean;
  onClose: () => void;
  deferredInstallPrompt?: BeforeInstallPromptEvent | null;
  onConsumedInstallPrompt?: () => void;
}

export function DownloadAppsDialog({
  open,
  onClose,
  deferredInstallPrompt = null,
  onConsumedInstallPrompt,
}: DownloadAppsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [detectedOs] = useState<DetectedOs>(() => detectUserOs());
  const [activeTab, setActiveTab] = useState<PlatformTab>(() =>
    detectUserOs() === 'ios' ? 'ios' : 'android',
  );
  const [manifest, setManifest] = useState<DownloadManifest>(() =>
    getFallbackDownloadManifest(),
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(
    deferredInstallPrompt,
  );
  const [pwaInstalled, setPwaInstalled] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (deferredInstallPrompt) {
      setInstallPrompt(deferredInstallPrompt);
    }
  }, [deferredInstallPrompt]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchDownloadManifest().then((data) => {
      if (!cancelled) setManifest(data);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      setPwaInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/download`
      : 'https://alpinesync.app/download';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      setPwaInstalled(true);
      onConsumedInstallPrompt?.();
    }
  };

  const androidSha = formatShaPrefix(manifest.android.sha256);
  const iosSha = formatShaPrefix(manifest.ios.sha256);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="download-apps-title"
      className="overscroll-contain text-[var(--color-ink-primary)]"
    >
      <div className="max-h-[85vh] overflow-y-auto overscroll-contain p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-action-primary-bg)]">
              <Smartphone className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="download-apps-title"
                className="font-[var(--font-display)] text-2xl font-bold leading-none text-[var(--color-ink-primary)]"
              >
                AlpineSync Mobile Apps
              </h2>
              <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
                {detectedOs === 'android' && 'Android detected on this device · v2.1.0'}
                {detectedOs === 'ios' && 'iPhone or iPad detected on this device · v2.1.0'}
                {detectedOs === 'desktop' &&
                  'Gemini 4 Live voice, Powder & Avalanche 30–45°+ layers, and offline packs'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close mobile apps dialog"
            className="touch-target flex shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] transition-colors duration-150 hover:opacity-90"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Achromatic OS Toggle */}
        <div
          role="tablist"
          aria-label="Mobile platform"
          className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[var(--color-bg-surface)] p-1"
        >
          {(
            [
              { id: 'android', label: 'Android' },
              { id: 'ios', label: 'iOS' },
            ] as const
          ).map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[48px] rounded-lg px-3 text-sm font-semibold transition-colors duration-150 ${
                  selected
                    ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                    : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Android Tab */}
        {activeTab === 'android' && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--color-ink-primary)]">
                  Android Package (.apk)
                </span>
                <span className="tabular-nums rounded-md bg-[var(--color-bg-elevated)] px-2 py-0.5 text-xs font-medium text-[var(--color-ink-primary)]">
                  v{manifest.android.version}
                </span>
              </div>

              <div className="tabular-nums mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-ink-muted)]">
                <span>{formatSizeMb(manifest.android.sizeBytes)}</span>
                {androidSha && <span>SHA-256 {androidSha}</span>}
              </div>

              <a
                href={manifest.android.url}
                download="AlpineSync-android.apk"
                className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-action-primary-bg)] px-4 py-3 text-sm font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 hover:opacity-90"
              >
                <Download className="h-4 w-4" />
                <span>Download Android APK</span>
              </a>
            </div>

            {installPrompt && !pwaInstalled && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-4 py-3 text-sm font-semibold text-[var(--color-ink-primary)] transition-colors duration-150 hover:bg-[var(--color-bg-elevated)]"
              >
                <ShieldCheck className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
                <span>Install Web App (1-Tap)</span>
              </button>
            )}

            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3.5">
              <div className="text-xs font-semibold text-[var(--color-ink-muted)]">
                2-Step APK Install
              </div>
              <ol className="mt-2 space-y-1.5 text-xs leading-relaxed text-[var(--color-ink-primary)]">
                <li>1. Tap Download Android APK and open the file from your browser tray.</li>
                <li>2. Allow installs from your browser when Android prompts, then tap Install.</li>
              </ol>
            </div>
          </div>
        )}

        {/* iOS Tab */}
        {activeTab === 'ios' && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--color-ink-primary)]">
                  iOS App Archive (.ipa)
                </span>
                <span className="tabular-nums rounded-md bg-[var(--color-bg-elevated)] px-2 py-0.5 text-xs font-medium text-[var(--color-ink-primary)]">
                  v{manifest.ios.version}
                </span>
              </div>

              <div className="tabular-nums mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-ink-muted)]">
                <span>ARM64</span>
                <span>{formatSizeMb(manifest.ios.sizeBytes)}</span>
                {iosSha && <span>SHA-256 {iosSha}</span>}
              </div>

              <a
                href={manifest.ios.url}
                download="AlpineSync-ios.ipa"
                className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-action-primary-bg)] px-4 py-3 text-sm font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 hover:opacity-90"
              >
                <Download className="h-4 w-4" />
                <span>Download iOS IPA</span>
              </a>
            </div>

            <a
              href={manifest.ios.mobileconfigUrl}
              download="AlpineSync-iOS.mobileconfig"
              className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-4 py-3 text-sm font-semibold text-[var(--color-ink-primary)] transition-colors duration-150 hover:bg-[var(--color-bg-elevated)]"
            >
              <span className="flex items-center gap-2">
                <ExternalLink className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
                <span>1-Tap iOS Profile (Safari Full-Screen)</span>
              </span>
              <span className="tabular-nums text-xs text-[var(--color-ink-muted)]">
                .mobileconfig
              </span>
            </a>

            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3.5">
              <div className="text-xs font-semibold text-[var(--color-ink-muted)]">
                Sideload &amp; Profile Notes
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-ink-primary)]">
                Install the ARM64 .ipa with AltStore, SideStore, Sideloadly, or Xcode Devices. For immediate full-screen Safari access without a computer, install the .mobileconfig profile and confirm in Settings.
              </p>
            </div>
          </div>
        )}

        {/* Desktop Handoff Card */}
        {detectedOs === 'desktop' && (
          <div className="mt-4 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Share2 className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
                <span className="text-xs font-semibold text-[var(--color-ink-primary)]">
                  Send to Phone
                </span>
              </div>
              <span className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                /download
              </span>
            </div>

            <p className="mt-1.5 text-xs text-[var(--color-ink-muted)]">
              Open this link on your Android or iPhone browser to install directly.
            </p>

            <div className="mt-2.5 flex items-center gap-2">
              <code className="tabular-nums min-w-0 flex-1 truncate rounded-lg border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 py-2 text-xs text-[var(--color-ink-primary)]">
                {shareUrl}
              </code>
              <button
                type="button"
                onClick={handleCopyLink}
                aria-label="Copy download link"
                className="flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--color-control-selected-bg)] px-3 text-xs font-semibold text-[var(--color-control-selected-fg)] transition-opacity duration-150 hover:opacity-90"
              >
                {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedLink ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
