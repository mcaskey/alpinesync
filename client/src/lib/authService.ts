import { apiUrl } from './api';
import {
  getStoredSessionToken,
  getSupabase,
  rpc,
  setStoredSessionToken,
} from './supabase';

export interface AlpineProfile {
  id: string;
  email: string | null;
  supabase_auth_uid: string | null;
  handle: string;
  display_name: string;
  avatar_color: string;
  avatar_url: string | null;
  skill_level: string;
  home_mountain: string | null;
  referral_code: string;
  referred_by_id: string | null;
  referral_count: number;
  emergency_contact: string | null;
  last_lat: number | null;
  last_lng: number | null;
  last_elevation_m: number | null;
  last_mountain_name: string | null;
  sharing_active: boolean;
  sharing_expires_at: string | null;
  last_seen_at: string | null;
  created_at: string | null;
}

export interface AuthSession {
  token: string;
  profile: AlpineProfile;
}

export interface ReferralEntry {
  id: string;
  handle: string;
  display_name: string;
  avatar_color: string;
  skill_level: string;
  created_at: string;
}

const PENDING_REFERRAL_KEY = 'alpinesync:pending_referral';
const PASSKEY_IDS_KEY = 'alpinesync:passkey_ids';
const AUTH_PROVIDER_KEY = 'alpinesync:auth_provider';
const GOOGLE_REDIRECT_PENDING_KEY = 'alpinesync:google_redirect_pending';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy.buffer;
}

function readStoredPasskeyIds(): string[] {
  try {
    const raw = window.localStorage.getItem(PASSKEY_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function rememberPasskeyId(credentialId: string): void {
  try {
    const next = Array.from(new Set([credentialId, ...readStoredPasskeyIds()])).slice(0, 10);
    window.localStorage.setItem(PASSKEY_IDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
}

export async function registerWithEmail(params: {
  email: string;
  password: string;
  displayName: string;
  handle: string;
  skillLevel?: string;
  referralCode?: string;
}): Promise<AuthSession> {
  const session = await rpc<AuthSession>('alpinesync_register_email', {
    p_email: params.email,
    p_password: params.password,
    p_display_name: params.displayName,
    p_handle: params.handle,
    p_skill_level: params.skillLevel ?? 'intermediate',
    p_referral_code: params.referralCode?.trim() || null,
  });
  setStoredSessionToken(session.token);
  return session;
}

export async function loginWithEmail(
  emailOrHandle: string,
  password: string,
): Promise<AuthSession> {
  const session = await rpc<AuthSession>('alpinesync_login_email', {
    p_email_or_handle: emailOrHandle,
    p_password: password,
  });
  setStoredSessionToken(session.token);
  return session;
}

export async function exchangeGoogleIdToken(
  idToken: string,
  referralCode?: string,
): Promise<AuthSession> {
  let pendingReferral = referralCode?.trim() || null;
  if (!pendingReferral) {
    try {
      pendingReferral = window.localStorage.getItem(PENDING_REFERRAL_KEY);
    } catch {
      pendingReferral = null;
    }
  }

  const res = await fetch(apiUrl('/api/auth/google'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idToken,
      referralCode: pendingReferral,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<AuthSession> & {
    error?: string;
  };
  if (!res.ok || !payload.token || !payload.profile) {
    throw new Error(payload.error || 'Failed to verify Google Sign-In.');
  }

  const session: AuthSession = {
    token: payload.token,
    profile: payload.profile,
  };
  setStoredSessionToken(session.token);
  try {
    window.localStorage.setItem(AUTH_PROVIDER_KEY, 'google');
    window.localStorage.removeItem(PENDING_REFERRAL_KEY);
    window.sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
  } catch {
    // Ignore
  }
  return session;
}

export async function signInWithOAuth(
  provider: 'google' | 'apple' | 'github',
  referralCode?: string,
): Promise<AuthSession | null> {
  try {
    if (referralCode?.trim()) {
      window.localStorage.setItem(PENDING_REFERRAL_KEY, referralCode.trim());
    }
  } catch {
    // Ignore storage error
  }

  if (provider === 'google') {
    try {
      window.sessionStorage.setItem(GOOGLE_REDIRECT_PENDING_KEY, '1');
    } catch {
      // Ignore
    }
    const { signInWithGooglePopupOrRedirect } = await import('./firebaseAuth');
    const idToken = await signInWithGooglePopupOrRedirect();
    if (!idToken) return null;
    try {
      window.sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
    } catch {
      // Ignore
    }
    return exchangeGoogleIdToken(idToken, referralCode);
  }

  const sb = await getSupabase();
  const { error } = await sb.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: window.location.origin,
    },
  });
  if (error) {
    throw new Error(error.message);
  }
  return null;
}

export async function syncOAuthSession(referralCode?: string): Promise<AuthSession | null> {
  const sb = await getSupabase();
  const { data } = await sb.auth.getSession();
  if (!data.session) return null;

  let pendingReferral = referralCode?.trim() || null;
  if (!pendingReferral) {
    try {
      pendingReferral = window.localStorage.getItem(PENDING_REFERRAL_KEY);
    } catch {
      pendingReferral = null;
    }
  }

  const session = await rpc<AuthSession>('alpinesync_sync_oauth', {
    p_referral_code: pendingReferral,
  });
  setStoredSessionToken(session.token);
  try {
    window.localStorage.removeItem(PENDING_REFERRAL_KEY);
  } catch {
    // Ignore
  }
  return session;
}

export async function restoreSession(): Promise<AuthSession | null> {
  const token = getStoredSessionToken();
  if (token) {
    try {
      const session = await rpc<AuthSession | null>('alpinesync_get_session', {
        p_token: token,
      });
      if (session?.token && session?.profile) {
        return session;
      }
      setStoredSessionToken(null);
    } catch {
      setStoredSessionToken(null);
    }
  }

  let hasPendingGoogleRedirect = false;
  try {
    hasPendingGoogleRedirect =
      window.sessionStorage.getItem(GOOGLE_REDIRECT_PENDING_KEY) === '1';
  } catch {
    hasPendingGoogleRedirect = false;
  }

  if (hasPendingGoogleRedirect) {
    try {
      const { consumePendingGoogleRedirectIdToken } = await import('./firebaseAuth');
      const redirectIdToken = await consumePendingGoogleRedirectIdToken();
      if (redirectIdToken) {
        return await exchangeGoogleIdToken(redirectIdToken);
      }
    } catch {
      // Fall through to Supabase OAuth restore
    } finally {
      try {
        window.sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
      } catch {
        // Ignore
      }
    }
  }

  try {
    return await syncOAuthSession();
  } catch {
    return null;
  }
}

export async function updateProfile(params: {
  displayName: string;
  skillLevel: string;
  homeMountain?: string | null;
  emergencyContact?: string | null;
}): Promise<AlpineProfile> {
  const token = getStoredSessionToken();
  if (!token) throw new Error('Not signed in');
  return rpc<AlpineProfile>('alpinesync_update_profile', {
    p_token: token,
    p_display_name: params.displayName,
    p_skill_level: params.skillLevel,
    p_home_mountain: params.homeMountain ?? null,
    p_emergency_contact: params.emergencyContact ?? null,
  });
}

export async function logout(): Promise<void> {
  const token = getStoredSessionToken();
  setStoredSessionToken(null);
  if (token) {
    await rpc<boolean>('alpinesync_logout', { p_token: token }).catch(() => false);
  }
  let usedGoogle = false;
  try {
    usedGoogle = window.localStorage.getItem(AUTH_PROVIDER_KEY) === 'google';
    window.localStorage.removeItem(AUTH_PROVIDER_KEY);
  } catch {
    usedGoogle = false;
  }
  if (usedGoogle) {
    const { signOutFirebaseAuth } = await import('./firebaseAuth');
    await signOutFirebaseAuth().catch(() => undefined);
  }
  const sb = await getSupabase();
  await sb.auth.signOut().catch(() => undefined);
}

export async function listReferrals(): Promise<ReferralEntry[]> {
  const token = getStoredSessionToken();
  if (!token) return [];
  return rpc<ReferralEntry[]>('alpinesync_list_referrals', { p_token: token });
}

export async function verifyPasskeySignature(
  publicKeySpkiBase64: string,
  authenticatorData: ArrayBuffer,
  clientDataJSON: ArrayBuffer,
  signature: ArrayBuffer,
): Promise<boolean> {
  if (!window.crypto?.subtle) return false;
  try {
    const spkiBytes = fromBase64Url(publicKeySpkiBase64);
    const key = await window.crypto.subtle.importKey(
      'spki',
      toArrayBuffer(spkiBytes),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const clientHash = await window.crypto.subtle.digest('SHA-256', clientDataJSON);
    const signedData = new Uint8Array(authenticatorData.byteLength + clientHash.byteLength);
    signedData.set(new Uint8Array(authenticatorData), 0);
    signedData.set(new Uint8Array(clientHash), authenticatorData.byteLength);

    return await window.crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      signature,
      signedData,
    );
  } catch {
    return false;
  }
}

export async function registerPasskey(deviceLabel = 'This Device'): Promise<{
  ok: boolean;
  credential_id: string;
}> {
  const token = getStoredSessionToken();
  if (!token) throw new Error('Sign in before registering a passkey');

  const session = await restoreSession();
  if (!session) throw new Error('Session expired');

  let credentialId: string;
  let publicKeySpki: string;

  if (window.PublicKeyCredential && navigator.credentials?.create) {
    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);
    const userIdBytes = new TextEncoder().encode(session.profile.id);

    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'AlpineSync',
          id: window.location.hostname || 'localhost',
        },
        user: {
          id: userIdBytes,
          name: session.profile.email || session.profile.handle,
          displayName: session.profile.display_name,
        },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'preferred',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!cred) {
      throw new Error('Passkey creation cancelled');
    }

    credentialId = cred.id;
    const response = cred.response as AuthenticatorAttestationResponse;
    const spkiBuf = typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
    if (spkiBuf) {
      publicKeySpki = toBase64Url(new Uint8Array(spkiBuf));
    } else {
      const pair = await window.crypto.subtle.generateKey(
        { name: 'ECDSA', namedCurve: 'P-256' },
        true,
        ['sign', 'verify'],
      );
      const exported = await window.crypto.subtle.exportKey('spki', pair.publicKey);
      publicKeySpki = toBase64Url(new Uint8Array(exported));
    }
  } else {
    throw new Error('WebAuthn passkeys are not supported in this browser');
  }

  const res = await rpc<{ ok: boolean; credential_id: string }>('alpinesync_register_passkey', {
    p_token: token,
    p_credential_id: credentialId,
    p_public_key_spki: publicKeySpki,
    p_device_label: deviceLabel,
  });
  rememberPasskeyId(credentialId);
  return res;
}

export async function loginWithPasskey(credentialId?: string): Promise<AuthSession> {
  let resolvedId = credentialId?.trim();

  if (!resolvedId) {
    if (!window.PublicKeyCredential || !navigator.credentials?.get) {
      throw new Error('WebAuthn passkeys are not supported in this browser');
    }
    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);
    const storedIds = readStoredPasskeyIds();

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: window.location.hostname || 'localhost',
        userVerification: 'preferred',
        allowCredentials:
          storedIds.length > 0
            ? storedIds.map((id) => ({
                type: 'public-key' as const,
                id: toArrayBuffer(fromBase64Url(id)),
              }))
            : undefined,
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      throw new Error('Passkey sign-in cancelled');
    }
    resolvedId = assertion.id;
  }

  const res = await rpc<AuthSession & { public_key_spki?: string }>('alpinesync_login_passkey', {
    p_credential_id: resolvedId,
  });
  setStoredSessionToken(res.token);
  rememberPasskeyId(resolvedId);
  return { token: res.token, profile: res.profile };
}
