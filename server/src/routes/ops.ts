import { Router } from 'express';
import {
  buildSosPayload,
  type LiftWaitEstimate,
  type OpsStatus,
} from '@alpinesync/core';
import type { AlpineStore } from '../db.js';
import type { MountainSimulator } from '../simulator.js';
import { computeWaitEstimates, safeGetResortGraph } from '../snapshot.js';
import type { AlpineWsHub } from '../ws.js';

const VALID_OPS_STATUSES = new Set<OpsStatus>([
  'open',
  'wind_hold',
  'closed',
  'grooming',
]);

export function createOpsRouter(
  db: AlpineStore,
  wsHub?: AlpineWsHub,
  simulator?: MountainSimulator,
): Router {
  const router = Router();

  router.post('/ops/status', (req, res) => {
    const body = req.body as
      | { resortId?: string; edgeId?: string; status?: OpsStatus }
      | undefined;

    if (
      !body?.resortId ||
      !body.edgeId ||
      !body.status ||
      !VALID_OPS_STATUSES.has(body.status)
    ) {
      res.status(400).json({
        error:
          'resortId, edgeId, and valid status (open|wind_hold|closed|grooming) are required',
      });
      return;
    }

    db.setOpsOverride(body.resortId, body.edgeId, body.status);
    wsHub?.broadcastOpsUpdate(body.resortId, body.edgeId, body.status);

    res.json({
      ok: true,
      resortId: body.resortId,
      edgeId: body.edgeId,
      status: body.status,
      opsOverrides: db.getOpsOverrides(body.resortId),
    });
  });

  router.post('/ops/wait-sample', (req, res) => {
    const body = req.body as
      | { resortId?: string; liftId?: string; dwellSec?: number }
      | undefined;

    if (
      !body?.resortId ||
      !body.liftId ||
      typeof body.dwellSec !== 'number' ||
      !Number.isFinite(body.dwellSec) ||
      body.dwellSec < 0
    ) {
      res.status(400).json({
        error: 'resortId, liftId, and non-negative dwellSec are required',
      });
      return;
    }

    const now = Date.now();
    db.insertWaitSample(body.resortId, {
      liftId: body.liftId,
      dwellSec: Math.round(body.dwellSec),
      recordedAtMs: now,
    });

    const waitEstimates = computeWaitEstimates(db, body.resortId);
    const estimate: LiftWaitEstimate = waitEstimates.find(
      (e) => e.liftId === body.liftId,
    ) ?? {
      liftId: body.liftId,
      liftName: body.liftId,
      waitMinutes: Math.round(body.dwellSec / 60),
      badge:
        body.dwellSec >= 1200 ? '20m+' : body.dwellSec >= 450 ? '10m' : '<5m',
      sampleCount: 1,
      updatedAtMs: now,
    };

    wsHub?.broadcastWaitUpdate(body.resortId, estimate);

    res.status(201).json({
      ok: true,
      estimate,
      waitEstimates,
    });
  });

  router.post('/ops/simulator', (req, res) => {
    if (!simulator) {
      res.status(503).json({ error: 'Simulator not attached' });
      return;
    }

    const body = (req.body ?? {}) as {
      enabled?: boolean;
      tick?: boolean;
      incident?: boolean;
    };

    if (typeof body.enabled === 'boolean') {
      simulator.setEnabled(body.enabled);
    }

    const members = body.tick ? simulator.tick() : undefined;
    const incident = body.incident
      ? simulator.triggerDefaultWindHold()
      : undefined;

    res.json({
      enabled: simulator.isEnabled(),
      ...(members ? { members } : {}),
      ...(incident ? { incident } : {}),
    });
  });

  router.post('/sos', (req, res) => {
    const body = req.body as
      | {
          resortId?: string;
          lng?: number;
          lat?: number;
          elevationM?: number;
        }
      | undefined;

    if (
      !body?.resortId ||
      typeof body.lng !== 'number' ||
      typeof body.lat !== 'number' ||
      typeof body.elevationM !== 'number'
    ) {
      res.status(400).json({
        error: 'resortId, lng, lat, and elevationM are required numbers',
      });
      return;
    }

    const graph = safeGetResortGraph(body.resortId);
    if (!graph) {
      res.status(404).json({ error: `Resort not found: ${body.resortId}` });
      return;
    }

    const payload = buildSosPayload(graph, body.lng, body.lat, body.elevationM);
    res.json(payload);
  });

  return router;
}
