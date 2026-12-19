import crypto from 'node:crypto';
import { Router } from 'express';
import type { ShareSession } from '@alpinesync/core';
import type { AlpineDb } from '../db.js';
import { DEFAULT_GROUP_CODE, DEFAULT_RESORT_ID } from '../simulator.js';
import { buildGroupSnapshot } from '../snapshot.js';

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

    const token = crypto.randomBytes(12).toString('base64url');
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
    const session = db.getShareSession(req.params.token);
    if (!session) {
      res.status(404).json({ error: 'Share session not found' });
      return;
    }

    if (session.expiresAtMs <= Date.now()) {
      res.status(410).json({
        error: 'Share session expired',
        expiredAtMs: session.expiresAtMs,
      });
      return;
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
