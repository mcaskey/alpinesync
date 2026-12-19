import crypto from 'node:crypto';
import { Router } from 'express';
import {
  getResortGraph,
  type MeetupPin,
  type ShareSession,
} from '@alpinesync/core';
import type { AlpineStore } from '../db.js';
import {
  DEFAULT_GROUP_CODE,
  DEFAULT_RESORT_ID,
  MountainSimulator,
} from '../simulator.js';
import { buildGroupSnapshot, normalizeGroupCode } from '../snapshot.js';
import type { AlpineWsHub } from '../ws.js';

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

type ShareResolution =
  | { status: 200; session: ShareSession }
  | { status: 404; error: string }
  | { status: 410; error: string; expiredAtMs: number };

function resolveShareSession(
  db: AlpineStore,
  token: string,
): ShareResolution {
  let session = db.getShareSession(token);
  let recoveredFromToken = false;

  if (!session) {
    session = verifySignedShareToken(token);
    if (!session) {
      return { status: 404, error: 'Share session not found' };
    }
    recoveredFromToken = true;
  }

  if (session.expiresAtMs <= Date.now()) {
    return {
      status: 410,
      error: 'Share session expired',
      expiredAtMs: session.expiresAtMs,
    };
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

  return { status: 200, session };
}

export function createShareRouter(
  db: AlpineStore,
  wsHub?: AlpineWsHub,
): Router {
  const router = Router();

  router.post('/share', (req, res) => {
    const body = (req.body ?? {}) as {
      groupCode?: string;
      resortId?: string;
      createdBy?: string;
      ttlMinutes?: number;
      expiresAtMs?: number;
    };

    const groupCode = normalizeGroupCode(body.groupCode) || DEFAULT_GROUP_CODE;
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
    const resolved = resolveShareSession(db, req.params.token);
    if (resolved.status === 404) {
      res.status(404).json({ error: resolved.error });
      return;
    }
    if (resolved.status === 410) {
      res.status(410).json({
        error: resolved.error,
        expiredAtMs: resolved.expiredAtMs,
      });
      return;
    }

    const snapshot = buildGroupSnapshot(
      db,
      resolved.session.groupCode,
      resolved.session.resortId,
    );
    res.json({
      session: resolved.session,
      snapshot,
    });
  });

  router.post('/share/:token/meetup', (req, res) => {
    const resolved = resolveShareSession(db, req.params.token);
    if (resolved.status === 404) {
      res.status(404).json({ error: resolved.error });
      return;
    }
    if (resolved.status === 410) {
      res.status(410).json({
        error: resolved.error,
        expiredAtMs: resolved.expiredAtMs,
      });
      return;
    }

    const body = (req.body ?? {}) as {
      nodeId?: string;
      label?: string;
      note?: string;
      createdBy?: string;
    };

    const rawNodeId =
      typeof body.nodeId === 'string' ? body.nodeId.trim() : '';
    if (!rawNodeId) {
      res.status(400).json({ error: 'nodeId is required' });
      return;
    }

    const { session } = resolved;
    let graph;
    try {
      graph = getResortGraph(session.resortId);
    } catch {
      res
        .status(404)
        .json({ error: `Resort not found: ${session.resortId}` });
      return;
    }

    const directNode = graph.nodes.find((n) => n.id === rawNodeId);
    const matchingPoi = !directNode
      ? graph.pois.find((p) => p.id === rawNodeId || p.nodeId === rawNodeId)
      : undefined;
    const poiAnchorNode = matchingPoi
      ? graph.nodes.find((n) => n.id === matchingPoi.nodeId)
      : undefined;

    const resolvedNodeId = directNode?.id ?? matchingPoi?.nodeId;
    const lng = directNode?.lng ?? poiAnchorNode?.lng ?? matchingPoi?.lng;
    const lat = directNode?.lat ?? poiAnchorNode?.lat ?? matchingPoi?.lat;
    const elevationM =
      directNode?.elevationM ??
      poiAnchorNode?.elevationM ??
      matchingPoi?.elevationM ??
      2000;
    const defaultLabel =
      directNode?.name ?? matchingPoi?.name ?? 'Lunch Meetup';

    if (
      !resolvedNodeId ||
      typeof lng !== 'number' ||
      typeof lat !== 'number'
    ) {
      res.status(400).json({
        error: `Unknown nodeId ${rawNodeId} for resort ${session.resortId}`,
      });
      return;
    }

    const cleanLabel =
      typeof body.label === 'string' && body.label.trim()
        ? body.label.trim()
        : defaultLabel;
    const cleanNote =
      typeof body.note === 'string' && body.note.trim()
        ? body.note.trim()
        : undefined;
    const cleanCreatedBy =
      typeof body.createdBy === 'string' && body.createdBy.trim()
        ? body.createdBy.trim()
        : 'Spectator Companion';

    const pin: MeetupPin = {
      id: `pin_${crypto.randomBytes(6).toString('hex')}`,
      groupCode: session.groupCode,
      resortId: session.resortId,
      nodeId: resolvedNodeId,
      label: cleanLabel,
      ...(cleanNote ? { note: cleanNote } : {}),
      createdBy: cleanCreatedBy,
      lng,
      lat,
      elevationM,
      createdAtMs: Date.now(),
    };

    db.insertMeetupPin(pin);
    wsHub?.broadcastMeetupPin(session.groupCode, pin);
    res.status(201).json({ pin });
  });

  return router;
}
