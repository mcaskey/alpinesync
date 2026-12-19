# PROJECT_STATE.md — AlpineSync

## C-Suite Phase 0 Triage
- **Primary Officer:** CVFXO (60fps MapLibre WebGL 3D winter terrain)
- **Governance Officer:** COO (Execution discipline, branch/share hygiene, semantic commits)
- **Co-Signers:** CDIO (SQLite WAL/schema preservation, PROJECT_STATE ledger), CDO (Swiss Alpine Wayfind `DESIGN.md`, 4 +- 1 calm simplicity, 60-30-10 restraint), CPXO (JTBD & glove-friendly 48x48px ergonomics)
- **Zero Added Cost:** `$0.00` metered cloud APIs. Self-contained offline-first MapLibre vector winter topography + optional online DEM toggle, local SQLite (`node:sqlite`), local WebSocket server, Web Speech API audio guidance, and `$0.00` VLM taste verification.

## Architecture
- Monorepo with npm workspaces:
  - `packages/core`: Shared TypeScript domain contracts, 50 North American & European resort graphs (Zermatt-Cervinia flagship), weighted A* ski/lift routing, Intercept Mode, cross-border last-lift guardrail, crowdsourced lift wait-time aggregator, heading/intent predictor, adaptive GPS battery tracker (<15% / 6h), and one-tap Ski Patrol SOS locator.
  - `server`: Express + `ws` WebSocket hub + `node:sqlite` (`DatabaseSync` WAL) REST APIs, compact `<120B` packet broadcast, HTTP polling fallback, live mountain simulator (`ALPINE-2026`), and static production client serving.
  - `client`: React 19 + Vite + Tailwind CSS v4 + MapLibre GL JS v5 offline-capable 2D/3D winter map stage, IndexedDB offline resort packs + Service Worker PWA, Calm `4 +- 1` 4-pillar dock, progressive disclosure drawers, native `<dialog>` SOS, and zero-install `/share/:token` Spectator view.

## Database Schema Plan
- `server/src/schema.sql` using `node:sqlite` `DatabaseSync` (`PRAGMA journal_mode = WAL`):
  - `groups`, `group_members`, `telemetry_packets`, `meetup_pins`, `share_sessions`, `lift_ops_overrides`, `lift_wait_samples`, `run_logs`, `run_track_points`.
  - Backups at `.backups/db/` and DDL dumps at `.backups/db/schemas/alpinesync.sql`.

## Swarm Roster
- `core-engine` (`workspace:"share"`): `packages/core/src/**` & `packages/core/tests/**`
- `backend-sync` (`workspace:"share"`): `server/**`
- `map-stage` (`workspace:"share"`): `client/src/map/**`, `client/src/offline/**`, `client/public/**`
- `ui-experience` (`workspace:"share"`): `client/index.html`, `client/src/main.tsx`, `client/src/App.tsx`, `client/src/styles/**`, `client/src/components/**`, `client/src/pages/**`, `client/src/hooks/**`, `client/src/lib/**`
- `verifier` (`workspace:"inherit"`): Full E2E Playwright, 8-width DOM geometry probe (`100 A`), component audit, and 7-Axis VLM Taste Critic (`PASS >= 85/100`).
- `monitor` (`workspace:"inherit"`): Stall monitor.

## Verification Gates
- `npm run typecheck` -> exit `0`
- `npm run test` -> 100% pass
- `npm run build` -> exit `0`
- `ui_diff_fidelity.py probe` (`--stage hero` & `--all-viewports` & `/share/:token`) -> `100 A` (0 FAILs, 0 WARNs)
- `audit_components.py` -> `0` violations
- `ui_taste_critic.py` -> `PASS` (`>= 85/100`, all axes `>= 8/10`)
