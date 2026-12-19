import { Router } from 'express';
import {
  getResortGraph,
  listResortSummaries,
  type OfflinePackManifest,
} from '@alpinesync/core';

export function createResortsRouter(): Router {
  const router = Router();

  router.get('/resorts', (_req, res) => {
    const summaries = listResortSummaries();
    res.json(summaries);
  });

  router.get('/resorts/:id/pack', (req, res) => {
    const { id } = req.params;
    try {
      const graph = getResortGraph(id);
      const serialized = JSON.stringify(graph);
      const manifest: OfflinePackManifest = {
        resortId: graph.summary.id,
        resortName: graph.summary.name,
        version: '2026.1',
        downloadedAtMs: Date.now(),
        sizeBytes: Buffer.byteLength(serialized, 'utf8'),
        graph,
      };
      res.json(manifest);
    } catch {
      res.status(404).json({ error: `Resort not found: ${id}` });
    }
  });

  return router;
}
