import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Fingerprint,
  Gift,
  LogOut,
  Save,
  Share2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  listReferrals,
  logout,
  registerPasskey,
  updateProfile,
  type AlpineProfile,
  type AuthSession,
  type ReferralEntry,
} from '../lib/authService';

export interface AccountReferralsModalProps {
  open: boolean;
  session: AuthSession;
  onClose: () => void;
  onUpdated: (profile: AlpineProfile) => void;
  onSignedOut: () => void;
}

const SKILL_OPTIONS = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'expert', label: 'Expert' },
];

// Compact pure-TS QR Code generator (Byte mode, ECC Level L, Versions 1..5)
const QR_VERSIONS = [
  { version: 1, size: 21, dataBytes: 19, ecBytes: 7, align: [] as number[] },
  { version: 2, size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
  { version: 3, size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
  { version: 4, size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] },
  { version: 5, size: 37, dataBytes: 108, ecBytes: 26, align: [6, 30] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: number[], ecCount: number): number[] {
  const gen = rsGeneratorPoly(ecCount);
  const res = [...data, ...new Array(ecCount).fill(0)];
  for (let i = 0; i < data.length; i += 1) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

function buildQrMatrix(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text));
  const spec =
    QR_VERSIONS.find((v) => bytes.length + 2 <= v.dataBytes) ??
    QR_VERSIONS[QR_VERSIONS.length - 1];
  const capped = bytes.slice(0, spec.dataBytes - 2);

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(capped.length, 8);
  for (const b of capped) pushBits(b, 8);
  const maxBits = spec.dataBytes * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < maxBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx += 1;
  }

  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) val = (val << 1) | bits[i + b];
    dataCodewords.push(val);
  }
  const ecCodewords = rsComputeEc(dataCodewords, spec.ecBytes);
  const allCodewords = [...dataCodewords, ...ecCodewords];
  const streamBits: number[] = [];
  for (const cw of allCodewords) {
    for (let i = 7; i >= 0; i -= 1) streamBits.push((cw >> i) & 1);
  }

  const n = spec.size;
  const grid: Array<Array<number | null>> = Array.from({ length: n }, () =>
    new Array<number | null>(n).fill(null),
  );
  const reserved: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));

  const setModule = (r: number, c: number, val: number, lock = true) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    grid[r][c] = val;
    if (lock) reserved[r][c] = true;
  };

  const placeFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const isDark =
          inBox &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setModule(rr, cc, isDark ? 1 : 0, true);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  if (spec.align.length > 0) {
    const pos = spec.align[spec.align.length - 1];
    for (let r = -2; r <= 2; r += 1) {
      for (let c = -2; c <= 2; c += 1) {
        const isDark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
        setModule(pos + r, pos + c, isDark ? 1 : 0, true);
      }
    }
  }

  for (let i = 8; i < n - 8; i += 1) {
    const bit = i % 2 === 0 ? 1 : 0;
    if (!reserved[6][i]) setModule(6, i, bit, true);
    if (!reserved[i][6]) setModule(i, 6, bit, true);
  }
  setModule(n - 8, 8, 1, true);

  // Reserve format info strips
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = n - 8; i < n; i += 1) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }

  // Place data + ECC bits (Mask 0: (r + c) % 2 === 0)
  let bitIdx = 0;
  let dir = -1;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < n; step += 1) {
      const row = dir === -1 ? n - 1 - step : step;
      for (const offset of [0, -1]) {
        const c = col + offset;
        if (!reserved[row][c]) {
          const rawBit = bitIdx < streamBits.length ? streamBits[bitIdx] : 0;
          bitIdx += 1;
          const masked = (row + c) % 2 === 0 ? rawBit ^ 1 : rawBit;
          grid[row][c] = masked;
        }
      }
    }
    dir *= -1;
  }

  // Format bits for ECC Level L (01) + Mask 0 (000) -> 111011111000100
  const formatBits = [1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0];
  const fCoordsA: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const fCoordsB: Array<[number, number]> = [
    [n - 1, 8], [n - 2, 8], [n - 3, 8], [n - 4, 8], [n - 5, 8], [n - 6, 8], [n - 7, 8],
    [8, n - 8], [8, n - 7], [8, n - 6], [8, n - 5], [8, n - 4], [8, n - 3], [8, n - 2], [8, n - 1],
  ];
  for (let i = 0; i < 15; i += 1) {
    grid[fCoordsA[i][0]][fCoordsA[i][1]] = formatBits[i];
    grid[fCoordsB[i][0]][fCoordsB[i][1]] = formatBits[i];
  }

  return grid.map((row) => row.map((cell) => cell === 1));
}

export function AccountReferralsModal({
  open,
  session,
  onClose,
  onUpdated,
  onSignedOut,
}: AccountReferralsModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [displayName, setDisplayName] = useState(session.profile.display_name);
  const [skillLevel, setSkillLevel] = useState(session.profile.skill_level || 'intermediate');
  const [homeMountain, setHomeMountain] = useState(session.profile.home_mountain ?? '');
  const [emergencyContact, setEmergencyContact] = useState(session.profile.emergency_contact ?? '');
  const [referrals, setReferrals] = useState<ReferralEntry[]>([]);
  const [loadingReferrals, setLoadingReferrals] = useState(false);
  const [saving, setSaving] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setDisplayName(session.profile.display_name);
    setSkillLevel(session.profile.skill_level || 'intermediate');
    setHomeMountain(session.profile.home_mountain ?? '');
    setEmergencyContact(session.profile.emergency_contact ?? '');
  }, [session.profile]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setFeedback(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open || !session.token) return;
    let cancelled = false;
    setLoadingReferrals(true);
    listReferrals()
      .then((rows) => {
        if (!cancelled) setReferrals(rows);
      })
      .catch(() => {
        if (!cancelled) setReferrals([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingReferrals(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, session.token]);

  const inviteUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://alpinesync.app';
    return `${origin}/?ref=${encodeURIComponent(session.profile.referral_code)}`;
  }, [session.profile.referral_code]);

  const qrMatrix = useMemo(() => buildQrMatrix(inviteUrl), [inviteUrl]);
  const qrSize = qrMatrix.length + 4;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await updateProfile({
        displayName: displayName.trim(),
        skillLevel,
        homeMountain: homeMountain.trim() || null,
        emergencyContact: emergencyContact.trim() || null,
      });
      onUpdated(updated);
      setFeedback({ kind: 'ok', text: 'Profile updated.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to save profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRegisterPasskey = async () => {
    setPasskeyBusy(true);
    setFeedback(null);
    try {
      await registerPasskey();
      setFeedback({ kind: 'ok', text: 'Device passkey registered for instant biometric sign-in.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not register passkey on this device.',
      });
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setFeedback({ kind: 'err', text: 'Clipboard access unavailable.' });
    }
  };

  const handleShareInvite = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join me on AlpineSync',
          text: `Ride together on AlpineSync with free live squad tracking and radio. Use my invite code ${session.profile.referral_code}.`,
          url: inviteUrl,
        });
        return;
      } catch {
        // Fallback to copy if share sheet dismissed or unsupported
      }
    }
    await handleCopyInvite();
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      onSignedOut();
      onClose();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="account-modal-title"
      className="overscroll-contain max-h-[90vh] overflow-y-auto text-[var(--color-ink-primary)]"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="account-modal-title"
              className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink-primary)]"
            >
              Account & Referrals
            </h2>
            <p className="text-xs text-[var(--color-ink-muted)]">
              @{session.profile.handle} · {session.profile.email ?? 'Biometric / OAuth Rider'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {feedback && (
          <div
            role={feedback.kind === 'err' ? 'alert' : 'status'}
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium ${
              feedback.kind === 'err'
                ? 'border-[#B91C1C]/30 bg-[#B91C1C]/10 text-[#B91C1C]'
                : 'border-[#1F7A4C]/30 bg-[#1F7A4C]/10 text-[#1F7A4C]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="acct-display-name"
                className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
              >
                Display Name
              </label>
              <input
                id="acct-display-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="touch-target w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-base text-[var(--color-ink-primary)] sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="acct-skill-level"
                className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
              >
                Skill Level
              </label>
              <select
                id="acct-skill-level"
                value={skillLevel}
                onChange={(e) => setSkillLevel(e.target.value)}
                className="touch-target w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-base text-[var(--color-ink-primary)] sm:text-sm"
              >
                {SKILL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="acct-home-mountain"
                className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
              >
                Home Mountain
              </label>
              <input
                id="acct-home-mountain"
                type="text"
                value={homeMountain}
                onChange={(e) => setHomeMountain(e.target.value)}
                placeholder="Breckenridge, Whistler..."
                className="touch-target w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="acct-sos-contact"
                className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
              >
                Emergency SOS Contact
              </label>
              <input
                id="acct-sos-contact"
                type="text"
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
                placeholder="Name & phone"
                className="touch-target w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="touch-target flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-action-primary-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </form>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={passkeyBusy}
            onClick={handleRegisterPasskey}
            className="touch-target flex items-center justify-center gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--color-ink-primary)]"
          >
            <Fingerprint className="h-4 w-4" />
            <span>{passkeyBusy ? 'Registering...' : 'Register Device Passkey'}</span>
          </button>

          <button
            type="button"
            disabled={signingOut}
            onClick={handleSignOut}
            className="touch-target flex items-center justify-center gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--color-ink-primary)]"
          >
            <LogOut className="h-4 w-4" />
            <span>{signingOut ? 'Signing Out...' : 'Sign Out'}</span>
          </button>
        </div>

        <section
          aria-label="Viral Referral Hub"
          className="mt-5 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gift className="h-4 w-4 text-[var(--color-ink-primary)]" />
              <h3 className="font-[var(--font-display)] text-lg font-bold text-[var(--color-ink-primary)]">
                Invite Your Squad
              </h3>
            </div>
            <span className="rounded-lg bg-[var(--color-bg-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--color-ink-primary)]">
              All Features Free
            </span>
          </div>

          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
            Every rider who joins with your code automatically connects as your mountain friend.
          </p>

          <div className="mt-3 flex flex-col items-center gap-3 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-3 sm:flex-row">
            <div className="shrink-0 rounded-xl bg-white p-2">
              <svg
                role="img"
                aria-label={`QR code for invite link ${inviteUrl}`}
                viewBox={`0 0 ${qrSize} ${qrSize}`}
                className="h-24 w-24"
                shapeRendering="crispEdges"
              >
                <rect width={qrSize} height={qrSize} fill="#FFFFFF" />
                {qrMatrix.map((row, rIdx) =>
                  row.map((dark, cIdx) =>
                    dark ? (
                      <rect
                        key={`${rIdx}-${cIdx}`}
                        x={cIdx + 2}
                        y={rIdx + 2}
                        width={1}
                        height={1}
                        fill="#101418"
                      />
                    ) : null,
                  ),
                )}
              </svg>
            </div>

            <div className="min-w-0 flex-1 text-center sm:text-left">
              <div className="text-xs font-medium text-[var(--color-ink-muted)]">
                Personal Referral Code
              </div>
              <div className="tabular-nums mt-0.5 text-xl font-bold tracking-wider text-[var(--color-ink-primary)]">
                {session.profile.referral_code}
              </div>
              <div className="mt-1 truncate text-xs text-[var(--color-ink-muted)]">{inviteUrl}</div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCopyInvite}
              className="touch-target flex items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 py-2.5 text-sm font-semibold text-[var(--color-ink-primary)]"
            >
              {copiedInvite ? (
                <Check className="h-4 w-4 text-[var(--color-ops-open)]" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              <span>{copiedInvite ? 'Copied Link' : 'Copy Invite Link'}</span>
            </button>

            <button
              type="button"
              onClick={handleShareInvite}
              className="touch-target flex items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 py-2.5 text-sm font-semibold text-[var(--color-ink-primary)]"
            >
              <Share2 className="h-4 w-4" />
              <span>Share</span>
            </button>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--color-ink-muted)]">
              <span className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" />
                <span>Referred Riders ({referrals.length})</span>
              </span>
            </div>

            {loadingReferrals ? (
              <p className="mt-2 text-xs text-[var(--color-ink-muted)]">Loading referrals...</p>
            ) : referrals.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--color-ink-muted)]">
                No riders joined from your link yet. Share your QR code at the lift.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {referrals.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between rounded-xl bg-[var(--color-bg-elevated)] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <UserCheck className="h-3.5 w-3.5 text-[var(--color-ops-open)]" />
                      <span className="font-semibold text-[var(--color-ink-primary)]">
                        {entry.display_name}
                      </span>
                      <span className="text-[var(--color-ink-muted)]">@{entry.handle}</span>
                    </div>
                    <span className="capitalize text-[var(--color-ink-muted)]">
                      {entry.skill_level}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </dialog>
  );
}
