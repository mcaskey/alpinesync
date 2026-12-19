import crypto from 'node:crypto';
import { Router } from 'express';
import type { ShareSession } from '@alpinesync/core';
import type { AlpineDb } from '../db.js';
import {
  DEFAULT_GROUP_CODE,
  DEFAULT_RESORT_ID,
  MountainSimulator,
} from '../simulator.js';
import { buildGroupSnapshot } from '../snapshot.js';

interface SignedSharePayload {
  g: string;
  r: string;
  c: string;
  e: number;
}

function getShareSecret(): string {
  return process.env.ALPINESYNC_SHARE_SECRET || 'alpinesync-stateless-share-v1';
}

function computeHmac8(payloadB64: string): string {
  return crypto
    .createHmac('sha256', getShareSecret())
    .update(payloadB64)
    .digest('base64url')
    .slice(0, 8);
}

export function signShareToken(session: Omit<ShareSession, 'token' | 'urlPath'>): string {
  const payload: SignedSharePayload = {
    g: session.groupCode,
    r: session.resortId,
    c: session.createdBy,
    e: session.expiresAtMs,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = computeHmac8(payloadB64);
  return `v1.${payloadB64}.${sig}`;
}

export function verifySignedShareToken(token: string): ShareSession | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return null;
  }

  const [, payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) {
    return null;
  }

  const expectedSig = computeHmac8(payloadB64);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const raw = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw) as Partial<SignedSharePayload>;
    if (
      typeof parsed.g !== 'string' ||
      typeof parsed.r !== 'string' ||
      typeof parsed.c !== 'string' ||
      typeof parsed.e !== 'number' ||
      !Number.isFinite(parsed.e)
    ) {
      return null;
    }
    return {
      token,
      groupCode: parsed.g,
      resortId: parsed.r,
      createdBy: parsed.c,
      expiresAtMs: parsed.e,
      urlPath: `/share/${token}`,
    };
  } catch {
    return null;
  }
}

export function createShareRouter(db: AlpineDb): Router {
  const router = Router();

  router.post('/share', (req, res) => {
    const body = (req.body ?? {}) as {
      groupCode?: string;
      resortId?: string;
      createdBy?: string;
      ttlMinutes?: number;
      expiresAtMs?: number;
    };

    const groupCode = body.groupCode?.trim() || DEFAULT_GROUP_CODE;
    const group = db.getGroup(groupCode);
    const resortId =
      body.resortId?.trim() || group?.resortId || DEFAULT_RESORT_ID;
    const createdBy = body.createdBy?.trim() || 'Maya Chen';

    const ttlMinutes =
      typeof body.ttlMinutes === 'number' && Number.isFinite(body.ttlMinutes)
        ? body.ttlMinutes
        : 240;
    const expiresAtMs =
      typeof body.expiresAtMs === 'number' && Number.isFinite(body.expiresAtMs)
        ? body.expiresAtMs
        : Date.now() + ttlMinutes * 60 * 1000;

    const token = signShareToken({
      groupCode,
      resortId,
      createdBy,
      expiresAtMs,
    });
    const session: ShareSession = {
      token,
      groupCode,
      resortId,
      createdBy,
      expiresAtMs,
      urlPath: `/share/${token}`,
    };

    db.createShareSession(session);
    res.status(201).json(session);
  });

  router.get('/share/:token', (req, res) => {
    const token = req.params.token;
    let session = db.getShareSession(token);
    let recoveredFromToken = false;

    if (!session) {
      session = verifySignedShareToken(token);
      if (!session) {
        res.status(404).json({ error: 'Share session not found' });
        return;
      }
      recoveredFromToken = true;
    }

    if (session.expiresAtMs <= Date.now()) {
      res.status(410).json({
        error: 'Share session expired',
        expiredAtMs: session.expiresAtMs,
      });
      return;
    }

    if (recoveredFromToken) {
      db.createShareSession(session);
      if (
        session.groupCode === DEFAULT_GROUP_CODE &&
        db.getGroupMembers(DEFAULT_GROUP_CODE).length === 0
      ) {
        new MountainSimulator(db).seedDefaultGroup();
      }
    }

    const snapshot = buildGroupSnapshot(
      db,
      session.groupCode,
      session.resortId,
    );
    res.json({
      session,
      snapshot,
    });
  });

  return router;
}
