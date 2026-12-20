import type { SupabaseClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://izpuakeqwhvwqoatjjxg.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml6cHVha2Vxd2h2d3FvYXRqanhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU4NzY0NTIsImV4cCI6MjEwMTQ1MjQ1Mn0.1mYPSt82sGZfC7PYcZFbM8aYILQ24M7_iQ_-UoMJegg';

export const SUPABASE_URL: string =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || DEFAULT_SUPABASE_URL;

export const SUPABASE_ANON_KEY: string =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  DEFAULT_SUPABASE_ANON_KEY;

let clientPromise: Promise<SupabaseClient> | null = null;

/**
 * Lazily loads @supabase/supabase-js only when auth, social, or realtime features are needed.
 */
export async function getSupabase(): Promise<SupabaseClient> {
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      }),
    );
  }
  return clientPromise;
}

export const ALPINESYNC_SESSION_KEY = 'alpinesync:session_token';

/**
 * Lightweight check for existing session tokens or OAuth callback params before loading Supabase/Firebase SDKs.
 */
export function hasLikelyAuthSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.localStorage.getItem(ALPINESYNC_SESSION_KEY)) return true;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('sb-') && k.includes('auth-token')) {
        return true;
      }
    }
    const loc = `${window.location.search}${window.location.hash}`;
    if (
      loc.includes('access_token=') ||
      loc.includes('refresh_token=') ||
      loc.includes('code=')
    ) {
      return true;
    }
    if (window.sessionStorage.getItem('alpinesync:google_redirect_pending') === '1') {
      return true;
    }
  } catch {
    // Ignore storage access errors
  }
  return false;
}

export function getStoredSessionToken(): string | null {
  try {
    return window.localStorage.getItem(ALPINESYNC_SESSION_KEY);
  } catch {
    return null;
  }
}

export function setStoredSessionToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(ALPINESYNC_SESSION_KEY, token);
    } else {
      window.localStorage.removeItem(ALPINESYNC_SESSION_KEY);
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export async function rpc<T>(
  fnName: string,
  params: Record<string, unknown> = {},
): Promise<T> {
  const sb = await getSupabase();
  const { data, error } = await sb.rpc(fnName, params);
  if (error) {
    throw new Error(error.message || `Supabase RPC ${fnName} failed`);
  }
  return data as T;
}
