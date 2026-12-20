import { useEffect, useRef, useState } from 'react';
import { Fingerprint, KeyRound, Mail, Mountain, UserPlus, X } from 'lucide-react';
import {
  loginWithEmail,
  loginWithPasskey,
  registerWithEmail,
  signInWithOAuth,
  type AuthSession,
} from '../lib/authService';

export interface AuthDialogProps {
  open: boolean;
  initialReferralCode?: string | null;
  onClose: () => void;
  onAuthenticated: (session: AuthSession) => void;
}

type AuthMode = 'signin' | 'signup';
type SkillLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';

const SKILL_OPTIONS: Array<{ value: SkillLevel; label: string }> = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'expert', label: 'Expert' },
];

export function AuthDialog({
  open,
  initialReferralCode = null,
  onClose,
  onAuthenticated,
}: AuthDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [mode, setMode] = useState<AuthMode>('signin');
  const [emailOrHandle, setEmailOrHandle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [skillLevel, setSkillLevel] = useState<SkillLevel>('intermediate');
  const [referralCode, setReferralCode] = useState(initialReferralCode ?? '');
  const [busyAction, setBusyAction] = useState<'oauth' | 'passkey' | 'submit' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialReferralCode) {
      setReferralCode(initialReferralCode);
      setMode('signup');
    }
  }, [initialReferralCode]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setError(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusyAction('oauth');
    try {
      const session = await signInWithOAuth(
        'google',
        mode === 'signup' ? referralCode : undefined,
      );
      if (session) {
        onAuthenticated(session);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePasskeySignIn = async () => {
    setError(null);
    setBusyAction('passkey');
    try {
      const session = await loginWithPasskey();
      onAuthenticated(session);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No matching passkey found on this device. Sign in with email first.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusyAction('submit');
    try {
      if (mode === 'signin') {
        const session = await loginWithEmail(emailOrHandle.trim(), password);
        onAuthenticated(session);
        onClose();
      } else {
        const cleanHandle = handle.trim().replace(/^@+/, '');
        const session = await registerWithEmail({
          email: email.trim(),
          password,
          displayName: displayName.trim(),
          handle: cleanHandle,
          skillLevel,
          referralCode: referralCode.trim() || undefined,
        });
        onAuthenticated(session);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Check your details.');
    } finally {
      setBusyAction(null);
    }
  };

  const isBusy = busyAction !== null;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="auth-dialog-title"
      className="overscroll-contain text-[var(--color-ink-primary)]"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]">
              <Mountain className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="auth-dialog-title"
                className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink-primary)]"
              >
                AlpineSync Account
              </h2>
              <p className="text-xs text-[var(--color-ink-muted)]">
                Squad radio, live location, and saved runs
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={handleGoogleSignIn}
            className="touch-target flex items-center justify-center gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-4 py-2.5 text-sm font-semibold text-[var(--color-ink-primary)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
          >
            <Mail className="h-4 w-4" />
            <span>{busyAction === 'oauth' ? 'Connecting to Google...' : 'Continue with Google'}</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={handlePasskeySignIn}
            className="touch-target flex items-center justify-center gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-4 py-2.5 text-sm font-semibold text-[var(--color-ink-primary)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
          >
            <Fingerprint className="h-4 w-4" />
            <span>{busyAction === 'passkey' ? 'Verifying Passkey...' : 'Sign in with Passkey'}</span>
          </button>
        </div>

        <div className="my-4 flex items-center gap-3">
          <div className="h-px flex-1 bg-[var(--color-border-whisper)]" />
          <span className="text-xs font-medium text-[var(--color-ink-muted)]">or with email</span>
          <div className="h-px flex-1 bg-[var(--color-border-whisper)]" />
        </div>

        <div
          role="tablist"
          aria-label="Authentication mode"
          className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--color-bg-surface)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`touch-target rounded-lg px-3 py-2 text-sm font-semibold transition-colors duration-150 ${
              mode === 'signin'
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'text-[var(--color-ink-muted)]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`touch-target rounded-lg px-3 py-2 text-sm font-semibold transition-colors duration-150 ${
              mode === 'signup'
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'text-[var(--color-ink-muted)]'
            }`}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-[#B91C1C]/30 bg-[#B91C1C]/10 px-3.5 py-2.5 text-sm font-medium text-[#B91C1C]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'signin' ? (
            <>
              <div>
                <label
                  htmlFor="auth-identifier"
                  className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
                >
                  Email or @handle
                </label>
                <input
                  id="auth-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={emailOrHandle}
                  onChange={(e) => setEmailOrHandle(e.target.value)}
                  placeholder="rider@example.com or @powderhound"
                  className="touch-target w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-signin-password"
                  className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
                >
                  Password
                </label>
                <input
                  id="auth-signin-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="touch-target w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-sm"
                />
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
                  >
                    Display Name
                  </label>
                  <input
                    id="auth-display-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="touch-target w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-handle"
                    className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
                  >
                    @handle
                  </label>
                  <input
                    id="auth-handle"
                    type="text"
                    required
                    autoComplete="username"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="@alex_ski"
                    className="touch-target w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-signup-email"
                  className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
                >
                  Email
                </label>
                <input
                  id="auth-signup-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@example.com"
                  className="touch-target w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="auth-signup-password"
                    className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
                  >
                    Password (6+ chars)
                  </label>
                  <input
                    id="auth-signup-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="touch-target w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-skill-level"
                    className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
                  >
                    Skill Level
                  </label>
                  <select
                    id="auth-skill-level"
                    value={skillLevel}
                    onChange={(e) => setSkillLevel(e.target.value as SkillLevel)}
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

              <div>
                <label
                  htmlFor="auth-referral-code"
                  className="mb-1 block text-xs font-semibold text-[var(--color-ink-muted)]"
                >
                  Referral Code (optional)
                </label>
                <input
                  id="auth-referral-code"
                  type="text"
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                  placeholder="ALPINE-XXXX"
                  className="tabular-nums touch-target w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-base uppercase text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-sm"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={isBusy}
            className="touch-target mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-action-primary-bg)] px-4 py-3 text-sm font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
          >
            {mode === 'signin' ? <KeyRound className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            <span>
              {busyAction === 'submit'
                ? mode === 'signin'
                  ? 'Signing In...'
                  : 'Creating Account...'
                : mode === 'signin'
                  ? 'Sign In'
                  : 'Create Free Account'}
            </span>
          </button>
        </form>
      </div>
    </dialog>
  );
}
