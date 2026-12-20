import crypto from 'node:crypto';
import { Router } from 'express';

export const FIREBASE_GOOGLE_PROJECT_ID = 'project-dbd5fd84-04a5-4334-a68';
export const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const DEFAULT_SUPABASE_URL = 'https://izpuakeqwhvwqoatjjxg.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml6cHVha2Vxd2h2d3FvYXRqanhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU4NzY0NTIsImV4cCI6MjEwMTQ1MjQ1Mn0.1mYPSt82sGZfC7PYcZFbM8aYILQ24M7_iQ_-UoMJegg';

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}

export interface VerifyFirebaseGoogleOptions {
  expectedProjectId?: string;
  fetchImpl?: typeof fetch;
  nowSec?: number;
  certsOverride?: Record<string, string>;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let certCache: CertCache | null = null;

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '==='.slice((normalized.length + 3) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
}

function decodeBase64UrlBuffer(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '==='.slice((normalized.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

async function loadGoogleCerts(fetchImpl: typeof fetch): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAtMs > now) {
    return certCache.certs;
  }

  const res = await fetchImpl(GOOGLE_SECURETOKEN_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Google signing certificates (HTTP ${res.status})`);
  }

  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;

  certCache = {
    certs,
    expiresAtMs: now + maxAgeSec * 1000,
  };
  return certs;
}

export async function verifyFirebaseGoogleIdToken(
  idToken: string,
  options: VerifyFirebaseGoogleOptions = {},
): Promise<VerifiedGoogleIdentity> {
  const raw = typeof idToken === 'string' ? idToken.trim() : '';
  const parts = raw.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Google ID token');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header: { alg?: unknown; kid?: unknown };
  let payload: {
    aud?: unknown;
    iss?: unknown;
    sub?: unknown;
    exp?: unknown;
    iat?: unknown;
    email?: unknown;
    email_verified?: unknown;
    name?: unknown;
    picture?: unknown;
    firebase?: { sign_in_provider?: unknown };
  };

  try {
    header = decodeBase64UrlJson(headerB64);
    payload = decodeBase64UrlJson(payloadB64);
  } catch {
    throw new Error('Invalid JWT encoding');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported Google ID token algorithm or key ID');
  }

  const expectedProjectId = options.expectedProjectId || FIREBASE_GOOGLE_PROJECT_ID;
  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`;
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);

  if (payload.aud !== expectedProjectId) {
    throw new Error('Invalid Google ID token audience');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Invalid Google ID token issuer');
  }
  if (typeof payload.sub !== 'string' || payload.sub.trim() === '' || payload.sub.length > 128) {
    throw new Error('Invalid Google ID token subject');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Expired Google ID token');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Invalid Google ID token issued-at timestamp');
  }
  if (payload.firebase?.sign_in_provider !== 'google.com') {
    throw new Error('Token was not issued via Google Sign-In');
  }
  if (typeof payload.email !== 'string' || !payload.email.includes('@') || payload.email_verified !== true) {
    throw new Error('Verified Google email address is required');
  }

  const certs =
    options.certsOverride ?? (await loadGoogleCerts(options.fetchImpl ?? fetch));
  const pem = certs[header.kid];
  if (!pem) {
    throw new Error('Unknown Google signing key ID');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signatureValid = verifier.verify(pem, decodeBase64UrlBuffer(signatureB64));
  if (!signatureValid) {
    throw new Error('Invalid Google ID token signature');
  }

  return {
    sub: payload.sub.trim(),
    email: payload.email.trim().toLowerCase(),
    name:
      typeof payload.name === 'string' && payload.name.trim()
        ? payload.name.trim()
        : payload.email.split('@')[0] || 'Rider',
    picture:
      typeof payload.picture === 'string' && payload.picture.trim()
        ? payload.picture.trim()
        : null,
  };
}

export function createAuthRouter(fetchImpl: typeof fetch = fetch): Router {
  const router = Router();

  router.post('/auth/google', async (req, res) => {
    const body = (req.body ?? {}) as { idToken?: unknown; referralCode?: unknown };
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    const referralCode =
      typeof body.referralCode === 'string' && body.referralCode.trim()
        ? body.referralCode.trim()
        : null;

    if (!idToken) {
      res.status(400).json({ error: 'Missing Google ID token.' });
      return;
    }

    const bridgeSecret = process.env.ALPINESYNC_AUTH_BRIDGE_SECRET?.trim();
    if (!bridgeSecret) {
      res.status(503).json({ error: 'Google auth bridge secret is not configured.' });
      return;
    }

    let identity: VerifiedGoogleIdentity;
    try {
      identity = await verifyFirebaseGoogleIdToken(idToken, { fetchImpl });
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Invalid Google ID token.',
      });
      return;
    }

    const supabaseUrl =
      (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL)?.trim() ||
      DEFAULT_SUPABASE_URL;
    const supabaseAnonKey =
      (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY)?.trim() ||
      DEFAULT_SUPABASE_ANON_KEY;

    try {
      const rpcRes = await fetchImpl(
        `${supabaseUrl}/rest/v1/rpc/alpinesync_sync_verified_google`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: supabaseAnonKey,
            Authorization: `Bearer ${supabaseAnonKey}`,
          },
          body: JSON.stringify({
            p_bridge_secret: bridgeSecret,
            p_google_sub: identity.sub,
            p_email: identity.email,
            p_display_name: identity.name,
            p_avatar_url: identity.picture,
            p_referral_code: referralCode,
          }),
        },
      );

      const text = await rpcRes.text();
      if (!rpcRes.ok) {
        let msg = `Supabase RPC error (HTTP ${rpcRes.status})`;
        try {
          const parsed = JSON.parse(text) as { message?: string; error?: string };
          msg = parsed.message || parsed.error || msg;
        } catch {
          // Keep default error message
        }
        res.status(502).json({ error: msg });
        return;
      }

      const session = JSON.parse(text);
      res.json(session);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to exchange Google session.',
      });
    }
  });

  return router;
}
