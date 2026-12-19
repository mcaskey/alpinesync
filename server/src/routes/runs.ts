import crypto from 'node:crypto';
import { Router } from 'express';
import { summarizeRunTrack, type RunLog, type TrackPoint } from '@alpinesync/core';
import type { AlpineStore } from '../db.js';

export function createRunsRouter(db: AlpineStore): Router {
  const router = Router();

  router.get('/runs', (req, res) => {
    const resortId =
      typeof req.query.resortId === 'string' ? req.query.resortId : undefined;
    res.json(db.listRunLogs(resortId));
  });

  router.post('/runs', (req, res) => {
    const body = req.body as Partial<RunLog> | undefined;
    if (!body?.resortId) {
      res.status(400).json({ error: 'resortId is required' });
      return;
    }

    const track: TrackPoint[] = Array.isArray(body.track) ? body.track : [];
    let summary = {
      verticalM: body.verticalM ?? 0,
      distanceM: body.distanceM ?? 0,
      topSpeedKmh: body.topSpeedKmh ?? 0,
      runsCount: body.runsCount ?? 0,
      liftsCount: body.liftsCount ?? 0,
    };

    if (
      track.length > 0 &&
      (body.verticalM === undefined ||
        body.distanceM === undefined ||
        body.topSpeedKmh === undefined)
    ) {
      try {
        summary = summarizeRunTrack(track);
      } catch {
        // Keep provided/default summary
      }
    }

    const now = Date.now();
    const run: RunLog = {
      id: body.id ?? `run_${crypto.randomBytes(6).toString('hex')}`,
      resortId: body.resortId,
      startedAtMs: body.startedAtMs ?? track[0]?.timestampMs ?? now - 600_000,
      endedAtMs:
        body.endedAtMs ?? track[track.length - 1]?.timestampMs ?? now,
      verticalM: summary.verticalM,
      distanceM: summary.distanceM,
      topSpeedKmh: summary.topSpeedKmh,
      runsCount: summary.runsCount,
      liftsCount: summary.liftsCount,
      track,
    };

    db.insertRunLog(run);
    res.status(201).json(run);
  });

  router.delete('/runs/:id', (req, res) => {
    const deleted = db.deleteRunLog(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: `Run not found: ${req.params.id}` });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  return router;
}
