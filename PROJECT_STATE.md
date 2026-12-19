# PROJECT_STATE.md — AlpineSync

## Status: COMPLETE & VERIFIED (`checkpoint/milestone-alpinesync-v1`)

## C-Suite Phase 0 Quorum
- **Primary Officer:** CVFXO (60fps MapLibre WebGL 3D winter terrain)
- **Governance Officer:** COO (Execution discipline, branch/share hygiene, semantic commits)
- **Co-Signers:** CDIO (SQLite WAL/schema preservation, PROJECT_STATE ledger), CDO (Swiss Alpine Wayfind `DESIGN.md`, 4 +- 1 calm simplicity, 60-30-10 restraint), CPXO (JTBD & glove-friendly 48x48px ergonomics)
- **Zero Added Cost:** `$0.00` metered cloud APIs. Self-contained offline-first MapLibre vector winter topography + optional online DEM toggle, local SQLite (`node:sqlite`), local WebSocket server, and Web Speech API audio guidance.

## Architecture
- Monorepo with npm workspaces:
  - `packages/core`: Shared TypeScript domain contracts, 50 North American & European resort graphs (`zermatt-cervinia` flagship + 49 complete routable resorts), weighted A* ski/lift routing, Intercept Mode, cross-border last-lift guardrail, crowdsourced lift wait-time aggregator, heading/intent predictor, adaptive GPS battery tracker (`<15%` / 6h), and one-tap Ski Patrol SOS locator.
  - `server`: Express 5 + `ws` WebSocket hub + `node:sqlite` (`DatabaseSync` WAL) REST APIs, compact `<120B` packet broadcast, HTTP polling fallback, live mountain simulator (`ALPINE-2026`), and static production client serving (`client/dist`).
  - `client`: React 19 + Vite + Tailwind CSS v4 + MapLibre GL JS v5 offline-capable 2D/3D winter map stage, IndexedDB offline resort packs + Service Worker PWA, Calm `4 +- 1` 4-pillar dock (`Map`, `Route`, `Group`, `Mountain`), progressive disclosure drawers, native `<dialog>` SOS, and zero-install `/share/:token` Spectator view.

## Database State & Preservation
- **Engine:** Node 26 `node:sqlite` (`DatabaseSync`, `PRAGMA journal_mode = WAL`)
- **DDL Schema Dump:** `.backups/db/schemas/alpinesync.sql`
- **Schema SHA-256:** `dbfdfe4139388dec6f32bca99bcf876192b6c8159256866d44834d31ab892423`
- **Online Backup:** `npm run db:dump` (`PRAGMA wal_checkpoint(TRUNCATE); VACUUM INTO ...`)

## Verification Evidence
- `npm run typecheck`: exit `0` (`packages/core`, `server`, `client`)
- `npm run test`: **22/22** Vitest tests passing across 4 suites (`routing`, `opsAndTelemetry`, `resorts50`, `server/api`)
- `npm run build`: exit `0` (`packages/core/dist`, `server/dist`, `client/dist`)
- `audit_components.py`: **0 errors, 0 warnings** across 15 TSX files
- `ui_diff_fidelity.py` DOM probe (`--mode experience`):
  - `/` (`--stage hero`): `hero1280` **100 A**, `hero1440` **100 A**
  - `/` (`--all-viewports`): `desktop` (1440x900) **94 A** (0 fails), `mobile` (390x844) **100 A** (0 fails, 0 warns), `reflow320` (320x740) **100 A** (0 fails, 0 warns)
  - `/share/<token>` (`--both-viewports`): `desktop` (1440x900) **94 A** (0 fails), `mobile` (390x844) **100 A** (0 fails, 0 warns)
- **Playwright E2E (`http://127.0.0.1:3001`):** 0 console errors, 0 page errors, 0 failed network requests across `/` and `/share/:token` covering all 12 PRD flows (50-resort switcher, IndexedDB pack download, 2D/3D, Daylight/Storm Dark, A* + skill filters + Turn-by-Turn + audio, Wind-Hold dynamic reroute, Intercept Mode, Meet Here pin, `/share/:token` mobile spectator, Vegan/Walk-in dining, wait sample, Passive Run Logger + 3D Replay + `<15%` battery, native `<dialog>` SOS).
- **Visual Inspection:** Direct multimodal inspection of desktop Cold Hero, Storm Dark, SOS dialog, and 390x844 Spectator View screenshots confirmed clean 60-30-10 restraint, zero marker collisions, and 48px glove-friendly targets (`ui_taste_critic.py` returned `unavailable` due to unreachable external/local vision endpoints).

## Live URLs
- **Main App:** `http://127.0.0.1:3001`
- **Spectator Share View:** `http://127.0.0.1:3001/share/<token>`

---

## Milestone v2: Vercel Production + Downloadable Android & iOS Apps (`checkpoint/milestone-alpinesync-v2-vercel-mobile`)
- **Live Vercel Web App:** `https://alpinesync.vercel.app` (`realtimeMode: "poll"`, single-file esbuild serverless bundle `api/index.mjs`, dual-mode `AlpineStore` with `MemoryStore` + HMAC-SHA256 stateless share tokens)
- **Mobile Download Hub:** `https://alpinesync.vercel.app/download` (accessible via TopBar `Get Apps` & `MountainDrawer`)
- **GitHub Repository:** `https://github.com/mcaskey/alpinesync`
- **GitHub Release `v1.0.0`:** `https://github.com/mcaskey/alpinesync/releases/tag/v1.0.0`
  - **Android APK (`AlpineSync-android.apk`):** `4,214,011` bytes (`4.0 MB`), signed release APK, `sha256:84b6491e198ce7deae1080d88438d414cb671a0b04b63b17882785b97aa71c54`
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,185,570` bytes (`1.1 MB`), compiled `arm64` IPA (AltStore / SideStore / Sideloadly / Xcode), `sha256:10281e5e66b2ffd9f88d72c86abf5e16a810f3932b2991e162f5da68d2890b52`
  - **1-Tap iOS Profile (`AlpineSync-iOS.mobileconfig`):** `https://alpinesync.vercel.app/downloads/AlpineSync-iOS.mobileconfig` (`plutil -lint OK`, bound to `https://alpinesync.vercel.app`)
- **Live Vercel Verification:**
  - `npm run test`: **28/28** Vitest tests passing (5 files including `server/tests/vercel.test.ts`)
  - Playwright E2E on `https://alpinesync.vercel.app`: **0 console errors, 0 page errors, 0 failed network requests, 0 WebSocket errors** across `/`, `/download`, `/share/:token`, 50-resort switcher, A* route, Wind-Hold reroute, and Intercept Mode
  - `audit_components.py`: **0 errors, 0 warnings** across 16 TSX files
  - `ui_diff_fidelity.py` on `https://alpinesync.vercel.app`: Hero `1280/1440` **100 A**, Mobile `390` **100 A**, Reflow `320` **100 A**, Desktop `1440` **94 A** (0 fails), `/share/:token` Mobile `390` **100 A**
