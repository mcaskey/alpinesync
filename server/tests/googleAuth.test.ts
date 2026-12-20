import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  FIREBASE_GOOGLE_PROJECT_ID,
  verifyFirebaseGoogleIdToken,
} from '../src/routes/auth.js';

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function signTestJwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKeyPem: string,
): string {
  const h = toBase64Url(JSON.stringify(header));
  const p = toBase64Url(JSON.stringify(payload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = signer.sign(privateKeyPem);
  return `${h}.${p}.${toBase64Url(sig)}`;
}

describe('verifyFirebaseGoogleIdToken', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const nowSec = 1_790_000_000;
  const kid = 'test-key-1';
  const certsOverride = { [kid]: publicKey };

  const validPayload = () => ({
    aud: FIREBASE_GOOGLE_PROJECT_ID,
    iss: `https://securetoken.google.com/${FIREBASE_GOOGLE_PROJECT_ID}`,
    sub: 'google-uid-12345',
    iat: nowSec - 60,
    exp: nowSec + 3600,
    email: 'Mike@Example.com',
    email_verified: true,
    name: 'Mike Caskey',
    picture: 'https://lh3.googleusercontent.com/a/test',
    firebase: { sign_in_provider: 'google.com' },
  });

  it('verifies a valid RS256 Firebase Google ID token and normalizes email', async () => {
    const token = signTestJwt({ alg: 'RS256', kid }, validPayload(), privateKey);
    const identity = await verifyFirebaseGoogleIdToken(token, { nowSec, certsOverride });
    expect(identity).toEqual({
      sub: 'google-uid-12345',
      email: 'mike@example.com',
      name: 'Mike Caskey',
      picture: 'https://lh3.googleusercontent.com/a/test',
    });
  });

  it('rejects tampered signatures, wrong audience, expired tokens, and unverified emails', async () => {
    const valid = signTestJwt({ alg: 'RS256', kid }, validPayload(), privateKey);
    const parts = valid.split('.');
    const tamperedPayload = toBase64Url(
      JSON.stringify({ ...validPayload(), email: 'attacker@example.com' }),
    );
    await expect(
      verifyFirebaseGoogleIdToken(`${parts[0]}.${tamperedPayload}.${parts[2]}`, {
        nowSec,
        certsOverride,
      }),
    ).rejects.toThrow(/signature/i);

    const wrongAud = signTestJwt(
      { alg: 'RS256', kid },
      { ...validPayload(), aud: 'wrong-project' },
      privateKey,
    );
    await expect(
      verifyFirebaseGoogleIdToken(wrongAud, { nowSec, certsOverride }),
    ).rejects.toThrow(/audience/i);

    const expired = signTestJwt(
      { alg: 'RS256', kid },
      { ...validPayload(), exp: nowSec - 10 },
      privateKey,
    );
    await expect(
      verifyFirebaseGoogleIdToken(expired, { nowSec, certsOverride }),
    ).rejects.toThrow(/expired/i);

    const unverified = signTestJwt(
      { alg: 'RS256', kid },
      { ...validPayload(), email_verified: false },
      privateKey,
    );
    await expect(
      verifyFirebaseGoogleIdToken(unverified, { nowSec, certsOverride }),
    ).rejects.toThrow(/verified google email/i);

    const nonGoogle = signTestJwt(
      { alg: 'RS256', kid },
      { ...validPayload(), firebase: { sign_in_provider: 'password' } },
      privateKey,
    );
    await expect(
      verifyFirebaseGoogleIdToken(nonGoogle, { nowSec, certsOverride }),
    ).rejects.toThrow(/google sign-in/i);
  });
});
