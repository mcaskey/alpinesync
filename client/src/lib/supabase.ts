import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://izpuakeqwhvwqoatjjxg.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml6cHVha2Vxd2h2d3FvYXRqanhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU4NzY0NTIsImV4cCI6MjEwMTQ1MjQ1Mn0.1mYPSt82sGZfC7PYcZFbM8aYILQ24M7_iQ_-UoMJegg';

export const SUPABASE_URL: string =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || DEFAULT_SUPABASE_URL;

export const SUPABASE_ANON_KEY: string =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  DEFAULT_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export const ALPINESYNC_SESSION_KEY = 'alpinesync:session_token';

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
  const { data, error } = await supabase.rpc(fnName, params);
  if (error) {
    throw new Error(error.message || `Supabase RPC ${fnName} failed`);
  }
  return data as T;
}
