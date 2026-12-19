import { Router } from 'express';
import {
  findInterceptRoute,
  findRoute,
  type InterceptRequest,
  type RouteRequest,
} from '@alpinesync/core';
import type { AlpineStore } from '../db.js';
import { computeWaitEstimates, safeGetResortGraph } from '../snapshot.js';

export function createRoutingRouter(db: AlpineStore): Router {
  const router = Router();

  router.post('/route', (req, res) => {
    const body = req.body as Partial<RouteRequest> | undefined;
    if (!body?.resortId || !body.fromNodeId || !body.toNodeId) {
      res.status(400).json({
        error: 'resortId, fromNodeId, and toNodeId are required',
      });
      return;
    }

    const graph = safeGetResortGraph(body.resortId);
    if (!graph) {
      res.status(404).json({ error: `Resort not found: ${body.resortId}` });
      return;
    }

    const dbOverrides = db.getOpsOverrides(body.resortId);
    const dbWaits: Record<string, number> = {};
    for (const est of computeWaitEstimates(db, body.resortId)) {
      dbWaits[est.liftId] = est.waitMinutes;
    }

    const routeReq: RouteRequest = {
      resortId: body.resortId,
      fromNodeId: body.fromNodeId,
      toNodeId: body.toNodeId,
      preferences: body.preferences ?? {
        avoidBlack: false,
        avoidDoubleBlack: true,
        avoidDragLifts: false,
        pisteOnly: false,
      },
      waitEstimates: { ...dbWaits, ...(body.waitEstimates ?? {}) },
      opsOverrides: { ...dbOverrides, ...(body.opsOverrides ?? {}) },
    };

    const result = findRoute(graph, routeReq);
    res.json(result);
  });

  router.post('/route/intercept', (req, res) => {
    const body = req.body as Partial<InterceptRequest> | undefined;
    if (
      !body?.resortId ||
      !body.selfNodeId ||
      !body.friendId ||
      !body.friendNodeId
    ) {
      res.status(400).json({
        error:
          'resortId, selfNodeId, friendId, and friendNodeId are required',
      });
      return;
    }

    const graph = safeGetResortGraph(body.resortId);
    if (!graph) {
      res.status(404).json({ error: `Resort not found: ${body.resortId}` });
      return;
    }

    const dbOverrides = db.getOpsOverrides(body.resortId);
    const dbWaits: Record<string, number> = {};
    for (const est of computeWaitEstimates(db, body.resortId)) {
      dbWaits[est.liftId] = est.waitMinutes;
    }

    const interceptReq: InterceptRequest = {
      resortId: body.resortId,
      selfNodeId: body.selfNodeId,
      friendId: body.friendId,
      friendNodeId: body.friendNodeId,
      friendTargetNodeId: body.friendTargetNodeId,
      friendEtaSec: body.friendEtaSec,
      preferences: body.preferences ?? {
        avoidBlack: false,
        avoidDoubleBlack: true,
        avoidDragLifts: false,
        pisteOnly: false,
      },
      waitEstimates: { ...dbWaits, ...(body.waitEstimates ?? {}) },
      opsOverrides: { ...dbOverrides, ...(body.opsOverrides ?? {}) },
    };

    const result = findInterceptRoute(graph, interceptReq);
    res.json(result);
  });

  return router;
}
