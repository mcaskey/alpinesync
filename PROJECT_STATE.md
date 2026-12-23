# PROJECT_STATE.md — AlpineSync

## Status: COMPLETE & VERIFIED (`checkpoint/milestone-v302`, AlpineSync `v3.0.2`)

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

---

## Milestone v3: Full PRD Evolution, 50-Resort Cartography, 100 A Swiss Wayfind UX & Mobile `v1.1.0` (`checkpoint/milestone-alpinesync-v3-complete`)
- **Feature & Cartography Implementation Commit:** `701a368` (`feat(v3): evolve 50-resort cartography, routing fixes, map inspect, telemetry, and 100 A Wayfind UX`)
- **Core Routing, Resort Data & Telemetry (`packages/core/src/**`):**
  - Fixed `pisteOnly` routing (`packages/core/src/routing/astar.ts`) so ski lifts remain enabled while unpatrolled yellow itineraries are excluded; fixed `avoidBlack` to exclude both `black` and `double_black` pistes; added `RouteStep.pisteMarkerRange` and `RouteStep.nextHint`.
  - Purged all ASCII `->` / `<->` arrows across resort datasets, routing labels, and last-lift guardrails.
  - Added 16-segment natural winding alpine switchback piste polylines (`buildAlpinePisteCoordinates`) and 5-point lift cables (`buildLiftCableCoordinates`) in `packages/core/src/geo.ts` and `packages/core/src/resorts/graphBuilder.ts`.
  - Expanded flagship `zermatt-cervinia` to **32 nodes, 74 lifts/pistes, and 16 POIs** (8 differentiated mountain huts/restaurants with `pedestrianAccessible` & `specialtyDish`, 4 restrooms, 2 panoramic viewpoints, 2 ski patrol stations).
  - Expanded hand-crafted multi-valley flagship resorts from 5 to **12** (`zermatt-cervinia`, `whistler-blackcomb`, `vail`, `chamonix`, `st-anton`, `breckenridge`, `aspen-snowmass`, `jackson-hole`, `park-city`, `verbier`, `val-disere-tignes`, `courchevel`) and upgraded all remaining **38** resorts to 11 nodes / 18 edges / 4 sectors / 7 POIs (50 strongly connected resorts total).
  - Added resort-local timezone last-lift clock computation (`getResortLocalMinutesOfDay`) and multi-run `aggregateSeasonStats` (`packages/core/src/telemetry/tracker.ts`).
- **Server & Stateless Vercel Parity (`server/**`, `api/index.mjs`):**
  - Added `POST /api/groups` (custom group create/join + demo group seeding), `POST /api/groups/:code/opt-in` (session-based opt-in location sharing privacy toggle with 17:00 auto-expiry), `DELETE /api/groups/:code/meetup/:pinId`, `POST /api/share/:token/meetup` (spectator companion lunch meetup coordination), resort-timezone `lastLiftAlerts` + `?clockMin=` simulation override, and `/releases/latest` dynamic asset lookup in `server/src/routes/downloads.ts`.
- **Map Cartography & PRD UX Evolution (`client/src/**`):**
  - Redesigned map markers (`client/src/map/markerElements.ts`) as Swiss Wayfind monochrome medallions and plates with `6-7px` semantic dots (`highChromaFillCount <= 1`), added sub-alpine sage forest zones, summit glacier crevasse contours, lift cable cross-ticks (`lifts-ticks`), 16px gloved hit-area corridors (`pistes-hit-area`, `lifts-hit-area`), dynamic `topHudOffsetPx` decluttering, and 3D active-step `easeTo` camera framing.
  - Resolved `LastLiftPill.tsx` `320px`/`390px` flex layout (`{fromSector} return` intra-sector copy) and `TopBar.tsx` clean 2-line hyphen wrap (`Zermatt-` / `Cervinia`) at `320px`.
  - Added `client/src/lib/units.ts` (`metric` / `imperial` `m/ft`, `km/h/mph`, `°C/°F`, `cm/in`), `MapInspectCard.tsx` (tap any piste/lift/hut/WC/rider), `MeetupToast.tsx` (live meetup banner with `Route Me There`), `AlpineWebcamSvg.tsx` (art-directed procedural multi-peak SVG live webcams), `RunProfileSparkline.tsx` (`data-signature="true"` interactive SVG elevation & speed replay scrubber), Season Stats summary, 3-mode interactive Watch Companion (`Next Turn`, `Friend Radar`, `Wrist SOS`), `Max Skill Level` selector, 3.5s auto-advancing 3D `Tour`, `Places` category filters (`Dining`, `Restrooms`, `Sightseeing`, `Patrol`), `Test 14:45 Return Window`, Opt-In Location Sharing switch + Custom Group join + Device GPS/Node mover, and `SpectatorView.tsx` `Suggest Lunch Meetup`.
- **Database Preservation (`npm run db:dump`):**
  - **DDL Schema Dump:** `.backups/db/schemas/alpinesync.sql` (`sha256: dbfdfe4139388dec6f32bca99bcf876192b6c8159256866d44834d31ab892423`)
- **GitHub Release `v1.1.0`:** `https://github.com/mcaskey/alpinesync/releases/tag/v1.1.0`
  - **Android APK (`AlpineSync-android.apk`):** `4,246,779` bytes (`4.1 MB`), signed release APK, `sha256:a92915362132a668a7c0154b384984e1f677184b2dade951e4436e4609445ab4`
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,220,947` bytes (`1.2 MB`), compiled `arm64` IPA, `sha256:5e938e0f91a128959a44b264d99fa0e57984f8a965c2c449ffe7d9691c70ffc6`
  - **1-Tap iOS Profile (`AlpineSync-iOS.mobileconfig`):** `https://alpinesync.vercel.app/downloads/AlpineSync-iOS.mobileconfig` (`plutil -lint OK`)
- **Milestone v3 Local & Live Production (`https://alpinesync.vercel.app`) Verification:**
  - `npm run typecheck`: exit `0`
  - `npm run test`: **35/35** Vitest tests passing across 5 suites (`routing`, `opsAndTelemetry`, `resorts50`, `api`, `vercel`)
  - `npm run build`: exit `0` (`packages/core/dist`, `server/dist`, `client/dist`, `api/index.mjs`)
  - `audit_components.py client/src --format tsx`: **20 files, 0 issues, 0 errors, 0 warnings**
  - `wiring_guard.py verify`: **`PASS` (`0` fails, `0` warns)**
  - `contrast_checker.py --css-file client/src/styles/tokens.css`: **`|Lc| = 101.18` & `98.97` (`WCAG AAA`)**
  - `ui_diff_fidelity.py probe --mode experience --simplicity calm` on **live `https://alpinesync.vercel.app`**:
    - `--stage hero`: `hero1280` **100 A**, `hero1440` **100 A**, `mobile390` **100 A** (`0` fail, `0` warn)
    - `--all-viewports`: `desktop 1440x900` **100 A**, `mobile 390x844` **100 A**, `reflow 320x740` **100 A** (`0` fail, `0` warn)
    - `/share/:token --both-viewports`: `desktop 1440x900` **100 A**, `mobile 390x844` **100 A** (`0` fail, `0` warn)
    - Live `14:45` `LastLiftPill` active (`1440`, `1280`, `390`, `320`) & `MeetupToast` active (`1440`): **100 A** (`0` fail, `0` warn)
  - Live Playwright E2E on `https://alpinesync.vercel.app` (`/`, `/download`, `/share/:token`): **0 console errors, 0 page errors, 0 failed network requests, 0 bad HTTP responses, 0 WebSocket errors**

---

## Milestone v4: Real 3D DEM Terrain, OpenFreeMap Winter Cartography, Collision-Free Trail Labels & Non-Overlapping Spatial HUD (`checkpoint/milestone-alpinesync-v4-3d-terrain-hud`)
- **Feature & Cartography Implementation Commit:** `06a7707` (`feat(v4): add real 3D DEM terrain, contour/vector alpine basemap, collision-free trail labels, and non-overlapping spatial HUD`)
- **Real 3D Terrain Mesh, Contours & Winter Alpine Basemap (`client/src/map/winterStyle.ts`):**
  - Enabled real vertex-displaced 3D DEM terrain (`terrain: { source: 'terrain-dem', exaggeration: 1.32 }`) by default using global 512px Mapterhorn Terrarium WebP DEM tiles (`https://tiles.mapterhorn.com/{z}/{x}/{y}.webp`), atmospheric alpine sky & horizon fog (`sky`), and multi-directional sculpted snowpack hillshading (`hillshade-dem`).
  - Integrated `maplibre-contour` Web Worker (`contours-dem`) generating dynamic topographic contour lines and elevation numerals (`m` / `ft`).
  - Styled global OpenFreeMap vector geography (`https://tiles.openfreemap.org/planet` + `Noto Sans` PBF glyphs) into a winter alpine trail basemap featuring real glaciers, conifer forests, rock ridges, alpine lakes/streams, chalet building footprints, valley villages, cogwheel railways, international borders, and surrounding OSM mountain peaks (with a smooth zero-wireframe offline fallback when `offlineMode` is active).
- **Collision-Free WebGL Trail/Lift/Station/Peak Labels & Up-Mountain 3D Camera (`client/src/map/AlpineMapStage.tsx`, `client/src/map/geojsonBuilders.ts`, `client/src/map/markerElements.ts`):**
  - Added GPU collision-managed WebGL `symbol` layers for downhill piste directional chevrons (`pistes-arrows`), piste number + name labels (`pistes-labels`), lift names + live queue wait badges (`lifts-labels`), mountain huts/patrol/viewpoints/restrooms (`pois-circles`, `pois-labels`), prioritized station/summit/village names + elevations (`nodes-labels` with `text-variable-anchor`), and resort peaks (`peaks-labels`).
  - Added `computeUpMountainBearing(graph)` so every resort frames looking up-valley from the base village toward the 3D summits against the horizon sky, plus instant `0ms` synchronous resort switching (`handleSelectResort`) and non-interrupting `map.setPadding(mapPadding)`.
- **Non-Overlapping Peripheral Spatial HUD & Maximized Open Map Space (`client/src/components/**`, `client/src/pages/SpectatorView.tsx`, `client/src/styles/tokens.css`, `packages/core/src/ops/lastLift.ts`):**
  - Split `TopBar.tsx` on desktop (`>= 768px`) into compact top-left resort/search and top-right controls corner pills leaving the entire center 3D mountain sky open, with a single compact row on mobile.
  - Docked `RouteDrawer`, `GroupDrawer`, `MountainDrawer`, `LastLiftPill` (now dismissible and strictly positive-countdown), `MeetupToast`, `TurnByTurnBanner` (auto-compacting when inspecting on mobile), and `MapInspectCard` (now also supporting tapped station/summit nodes) along the peripheral left rail on desktop (`372px` wide, leaving `> 73%` of the 3D mountain unobstructed) and compact `46vh` half-sheets on mobile.
  - Repositioned and themed `.maplibregl-ctrl-bottom-right` above `BottomDock` on mobile and below the header in `[data-spectator="true"]`, eliminating all control-vs-dock and control-vs-sheet overlaps; added collapsible Peek mode on `SpectatorView.tsx` and a bottom-left desktop trail difficulty legend.
- **Database Preservation (`npm run db:dump`):**
  - **DDL Schema Dump:** `.backups/db/schemas/alpinesync.sql` (`sha256: dbfdfe4139388dec6f32bca99bcf876192b6c8159256866d44834d31ab892423`)
- **GitHub Release `v1.2.0`:** `https://github.com/mcaskey/alpinesync/releases/tag/v1.2.0`
  - **Android APK (`AlpineSync-android.apk`):** `4,263,163` bytes (`4.1 MB`), signed release APK, `sha256:2e4b6d5928f8bcb85aad487e08e1e495d8689b52af27cfbf1942914b50e6d5ba`
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,236,800` bytes (`1.2 MB`), compiled `arm64` IPA, `sha256:d19aa020a80fff5176f6b947a1bd4312687c83c6285eb23e225a86f9aba4f8cf`
- **Milestone v4 Live Production (`https://alpinesync.vercel.app`) Verification:**
  - `npm run typecheck`: exit `0`; `npm run test`: **35/35** Vitest tests passing; `npm run build`: exit `0`
  - `audit_components.py client/src --format tsx`: **20 files, 0 issues, 0 errors, 0 warnings**; `wiring_guard.py verify`: **`PASS`**
  - `ui_diff_fidelity.py probe --mode experience --simplicity calm` on **live `https://alpinesync.vercel.app`**:
    - `--stage hero`: `hero1280` **100 A**, `hero1440` **100 A**, `mobile390` **100 A** (`0` fail, `0` warn)
    - `--all-viewports`: `desktop 1440x900` **100 A**, `mobile 390x844` **100 A**, `reflow 320x740` **100 A** (`0` fail, `0` warn)
    - `/share/:token --both-viewports`: `desktop 1440x900` **100 A**, `mobile 390x844` **100 A** (`0` fail, `0` warn)
  - Live Playwright 3D WebGL E2E on `https://alpinesync.vercel.app`: **0 console errors, 0 page errors, 0 failed network requests, 0 bad HTTP responses**, verified `overlaps: false` across all mobile & spectator controls, and multimodal visual verification across Zermatt-Cervinia (Daylight & Storm Night 3D), Chamonix-Mont-Blanc 3D, Left-Rail Route Drawer, Mobile 390/320, and Spectator Peek View.

---

## Milestone v5: AlpineSync Global Production & Mobile `v1.3.0` (`checkpoint/milestone-alpinesync-v5-global-production`)
- **Feature & Global Production Implementation Commit:** `f0facb6` (`feat(v5): launch AlpineSync Global with planet-wide 3D ski PMTiles, Supabase federated auth, referrals, squads, chat, and live PTT walkie-talkie`)
- **Zero Fake Data:**
  - Deleted `server/src/simulator.ts`, `client/src/components/AlpineWebcamSvg.tsx`, and `client/src/components/GroupDrawer.tsx`; groups start with `0` synthetic/bot riders and `0` pre-seeded runs.
- **Planet-Wide 3D Ski Map, Routing & Meteorology (`\$0.00`):**
  - Built & self-hosted ODbL global ski vector archive (`12,375` ski areas, `33,479` lifts, `233,354` trails) as `planet-ski.pmtiles` (`46,901,594` bytes, `HTTP 206 Partial Content`, `access-control-allow-origin: *`) on Supabase Storage CDN (`alpinesync-tiles`), rendered via `pmtiles://` protocol in `client/src/map/winterStyle.ts` over 512px Mapterhorn 3D DEM (`exaggeration: 1.32`), `maplibre-contour`, 3 basemaps (`Winter Topo`, `Aerial Satellite` Esri World Imagery, `Storm Night`), and real DEM `27°-45°+` Avalanche Slope-Angle shading (`client/src/map/slopeShader.ts`).
  - Global mountain search (`api.openskimap.org/search` + `geocoding-api.open-meteo.com` + GPS `"Near Me"` + 6-continent tabs) in `client/src/lib/openSkiMapService.ts`.
  - Real dual-altitude Base vs. Summit Open-Meteo forecasts + 7-day snowfall & wind-hold risk (`client/src/lib/openMeteoService.ts`), live viewport OpenSkiMap A* routing & intercept (`client/src/map/liveOsmRouter.ts`), real GPS run recording + `.gpx` export (`client/src/lib/gpxExport.ts`), and international emergency dispatch (`resolveInternationalEmergency` in `packages/core/src/safety/sos.ts`).
- **Federated Sign-In, Referrals, Friends, Squads, Real-Time Chat & Live PTT Walkie-Talkie (All Free):**
  - Supabase project `izpuakeqwhvwqoatjjxg` (`us-east-1`), strictly namespaced under `public.alpinesync_*` tables (12 tables with RLS, 29 `SECURITY DEFINER` RPCs including `alpinesync_get_spectator_group` and `alpinesync_create_spectator_pin`, `.backups/db/schemas/alpinesync_supabase.sql` `sha256: 3e3ca233ae623e2cd2de558a1eb8f16b4e1ff4998ce9045e74f495bc900bdd0b`).
  - Federated Google OAuth 2.0 (`302 -> accounts.google.com`), W3C WebAuthn Biometric Passkeys, and `pgcrypto` bcrypt Email+Password accounts (`client/src/lib/authService.ts`, `AuthDialog.tsx`).
  - Deterministic pure-TS SVG QR referral hub (`?ref=CODE`) with Postgres attribution & automatic mutual friend connection (`AccountReferralsModal.tsx`).
  - Persistent Squads, live friend search/requests, Opt-In Live GPS sharing, Spectator View sync, real-time Squad Chat (text, interactive GPS pins, run cards, voice clips), and live Push-to-Talk (PTT) Opus Walkie-Talkie (`useSquadRealtime.ts`, `useWalkieTalkie.ts`, `WalkieTalkieBar.tsx`, `SquadDrawer.tsx`).
- **GitHub Release `v1.3.0`:** `https://github.com/mcaskey/alpinesync/releases/tag/v1.3.0`
  - **Android APK (`AlpineSync-android.apk`):** `4,353,275` bytes (`4.2 MB`), signed release APK (`RECORD_AUDIO` + `MODIFY_AUDIO_SETTINGS`), `sha256:1731801716a92e83aba10e99b806ace50758898b30bd4bf016420fce875c7bd6`
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,327,428` bytes (`1.3 MB`), compiled `arm64` IPA (`NSMicrophoneUsageDescription`), `sha256:9b6040265a4ca23330f9e52afccca8e2a17d0bbd14ae97472b98d2f965538814`
- **Live Production (`https://alpinesync.vercel.app`) Verification:**
  - `npm run typecheck`: exit `0`; `npm run test`: **40/40** Vitest tests passing (6 suites); `npm run build`: exit `0`
  - `audit_components.py client/src --format tsx`: **22 files, 0 issues, 0 errors, 0 warnings**
  - `ui_diff_fidelity.py probe --mode experience --simplicity calm` on **live `https://alpinesync.vercel.app`**:
    - `hero1280` **100 A**, `hero1440` **100 A**, `mobile390` **100 A**, `desktop 1440x900` **100 A**, `mobile 390x844` **100 A**, `reflow320` **100 A**, `/share/:token` `desktop` **100 A**, `/share/:token` `mobile` **100 A** (`0` fail, `0` warn across all 8 viewports)
  - Live 2-user Metal Playwright E2E on `https://alpinesync.vercel.app`: **0 console errors, 0 page errors, 0 failed network requests, 0 bad HTTP responses** across cold hero (`0` fake riders/runs), `/download`, Google OAuth `302`, 2-user registration + QR referral + immediate mutual friendship, Squad GPS + `/share/:token` Spectator sync, Chat + Pin + PTT Opus clip, Niseko search + Open-Meteo weather + Japan `110 / 119` SOS, Satellite + Avalanche Slope-Angle, and Live OSM A* routing (`61` options, `route_computed: true`).
  - Live Download Verification: `https://alpinesync.vercel.app/api/downloads` (`version: "1.3.0"`, `android.available: true`, `ios.available: true`), `/api/downloads/android` (`HTTP 200`), `/api/downloads/ios` (`HTTP 200`).

---

## Milestone v6: AlpineSync 20/10 Market-Leader Edition & Mobile `v1.4.0` (`checkpoint/milestone-alpinesync-v6-20of10-market-leader`)
- **Implementation Commits:** `2445705` + `8608e2d` (`feat(v6): ship AlpineSync 20/10 with 3D solar physics, disused lift purge, route elevation SVG, GPX import/flyover, 12h goggle advisor & v1.4.0`)
- **3D Solar Physics, Disused Lift Purge & Global Alpine POIs:**
  - `client/src/map/solarPosition.ts`: NOAA astronomical solar azimuth/elevation engine (`computeSolarPosition`) driving real-time 60fps 3D hillshade lighting (`AlpineLegendBar.tsx` `Sun & Shade Aspect` scrubber `07:00–17:00`, collapsed by default).
  - `client/src/map/winterStyle.ts` & `client/src/map/AlpineMapStage.tsx`: Filtered out `abandoned`/`disused`/`razed`/`proposed`/`construction` lifts & runs worldwide, scaled aerialway widths (`cable_car`/`gondola`/`funicular` vs chairlifts vs surface lifts), and surfaced OpenFreeMap on-mountain POIs (`alpine_hut`, `restaurant`, `cafe`, `toilets`, `viewpoint`, `shelter`, `hospital`) with human-readable inspection in `MapInspectCard.tsx`.
- **Interactive SVG Route Elevation, Route Presets, GPX Import/Flyover & Hourly Goggle Advisor:**
  - `client/src/map/liveOsmRouter.ts`, `RouteElevationProfile.tsx`, `RouteDrawer.tsx`: Added `RoutePreset` (`Fastest`, `Cruiser`, `Steepest`), proximity-sorted 200-item searchable route picker (filtering out `stillgelegt`/disused names), interactive `[data-signature="true"]` SVG elevation & difficulty profile, `Export .GPX` (`buildRouteGpxXml`), and `Share to Squad` (`Load Route on Map` card in `SquadDrawer.tsx`).
  - `client/src/lib/openMeteoService.ts`, `client/src/lib/gpxExport.ts`, `MountainDrawer.tsx`: Fixed current-hour indexing (`findCurrentHourIndex`), added **Light & Goggle Lens** VLT advisor + **Next 12 Hours** hourly forecast strip, universal `.GPX` import (`parseGpxXml`), animated **3D Flyover** replay, and **Season Ski Passport** aggregation.
  - `App.tsx`, `TopBar.tsx`, `BottomDock.tsx`, `client/vite.config.ts`: Added keyboard shortcuts (`Cmd/Ctrl+K`, `/`, `Esc`, `3`, `l`, `s`, `r`), compact Recenter button, `unreadGroupCount` badge on `Group` dock tab, and vendor chunk splitting (`vendor-maplibre`, `vendor-supabase`) with `0` chunk size warnings.
- **GitHub Release `v1.4.0`:** `https://github.com/mcaskey/alpinesync/releases/tag/v1.4.0`
  - **Android APK (`AlpineSync-android.apk`):** `4,361,750` bytes (`4.2 MB`), signed release APK, `sha256:356d4608a8d72e40936cba65cbf3b22ef5eee335a943eac5a7ba7912a942da5a`
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,336,370` bytes (`1.3 MB`), compiled `arm64` IPA, `sha256:fce0cb531efd49a28e6fab5cd6eec8d2afab62fc30eca56e6a63a544401d546f`
- **Live Production (`https://alpinesync.vercel.app`) Verification:**
  - `npm run typecheck`: exit `0`; `npm run test`: **45/45** Vitest tests passing across 7 suites (`client/tests/v6Features.test.ts` + core + server); `npm run build`: exit `0` (`0` chunk warnings)
  - `audit_components.py client/src --format tsx`: **24 files, 0 issues, 0 errors, 0 warnings**; `contrast_checker.py`: `PASS` (`WCAG AAA`, `APCA |Lc| 101.18 / 98.97`); `wiring_guard.py verify`: `PASS`
  - `ui_diff_fidelity.py probe --mode experience --simplicity calm` on **live `https://alpinesync.vercel.app`**:
    - `hero1280` **100 A**, `hero1440` **100 A**, `mobile390` **100 A**, `desktop 1440x900` **100 A**, `mobile 390x844` **100 A**, `reflow320` **100 A**, `/share/:token` `desktop` **100 A**, `/share/:token` `mobile` **100 A** (`0` fail, `0` warn across all 8 viewports)
  - Live 2-user Metal Playwright E2E on `https://alpinesync.vercel.app`: **0 console errors, 0 page errors, 0 HTTP >= 400 responses** across all 7 v6 feature assertions (`a_zermatt_clean_3d`, `b_sun_shade_legend`, `c_route_elevation_svg`, `d_squad_shared_route` with `unread badge=4`, `e_niseko_hourly_goggle`, `f_gpx_import_flyover`, `g_mobile_390_v6`).
  - Live Download Verification: `https://alpinesync.vercel.app/api/downloads` (`version: "1.4.0"`, `android.available: true`, `ios.available: true`), `/api/downloads/android` (`HTTP 200`), `/api/downloads/ios` (`HTTP 200`).

---

## Milestone v7: AlpineSync Mountain OS (`v1.5.0`) (`checkpoint/milestone-alpinesync-v7-mountain-os`)
- **Implementation Commit:** `77479a4` (`feat(v7): ship true IndexedDB offline mountain packs, 360 peak radar, multi-stop ski itinerary, smooth 3D camera flyover & v1.5.0`)
- **True IndexedDB Offline Mountain Packs (`client/src/lib/offlinePackService.ts`, `winterStyle.ts`, `AlpineMapStage.tsx`):**
  - Built `alpinesync-offline-packs-v1` IndexedDB store (`saveOfflineMountainPack`, `listOfflineMountainPacks`, `loadOfflineMountainPack`, `deleteOfflineMountainPack`, `createOfflineElevationSampler`) caching real loaded `planet-ski` runs, lifts, `_startElevM`/`_endElevM` elevations, horizon peaks, and 7-day Open-Meteo forecasts for any mountain worldwide.
  - Updated `winterStyle.ts` & `AlpineMapStage.tsx` so `offlineMode` renders cached OpenSkiMap runs/lifts/peaks directly and keeps full offline A* trail/lift routing operational with zero network calls.
- **360° Horizon Peaks Radar (`AlpineMapStage.tsx`, `MountainDrawer.tsx`):**
  - Extracted live OpenFreeMap `mountain_peak` summits within `35 km`, sorted by elevation with compass bearing (`N`–`NW`), distance, `Fly to Peak`, and 1-tap `Route`.
- **Multi-Stop Ski Itinerary, Named Stations & Slope Pitch (`liveOsmRouter.ts`, `RouteDrawer.tsx`, `RouteElevationProfile.tsx`, `MapInspectCard.tsx`, `TurnByTurnBanner.tsx`):**
  - Eliminated `"Junction"` node names using connected lift Base/Top, piste, and elevation labels; added `computeSlopeDeg`, `maxSlopeDeg`, `nextHint`, `Swap`, `+ Add Stop`, and `findMultiStopOsmRoute` (`Start -> Via -> Destination`).
  - Upgraded `TurnByTurnBanner` and `MapInspectCard` with slope pitch (`°`), `Add Stop`, and `>= 44x44px` gloved touch targets; fixed dynamic `v{RELEASE_VERSION}` badge in `MountainDrawer.tsx`.
- **Densified 120-Frame 3D GPX Flyover (`gpxExport.ts`, `MountainDrawer.tsx`, `App.tsx`):**
  - Added `densifyReplayTrack` (`120` smooth frames) + `computeTrackFocusTarget` auto-camera jump on `.GPX` import, `1x / 2x` speed toggle, 12-frame 3D camera follow, and live `Elevation` / `Speed` telemetry readout.
- **GitHub Release `v1.5.0`:** `https://github.com/mcaskey/alpinesync/releases/tag/v1.5.0`
  - **Android APK (`AlpineSync-android.apk`):** `4,369,942` bytes (`4.2 MB`), signed release APK (`versionCode 6`, `versionName "1.5.0"`), `sha256:771db6ab3b67c1b4784ecb9985097b41d5f498f7adf2296b090e6a6a1481b00c`
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,343,037` bytes (`1.3 MB`), compiled `arm64` IPA (`MARKETING_VERSION 1.5.0`), `sha256:534f327bb3127cac13b204d792c914158f9ddd9801570f2264b110aac73a0dd2`
- **Live Production (`https://alpinesync.vercel.app`) Verification:**
  - `npm run typecheck`: exit `0`; `npm run test`: **50/50** Vitest tests passing across 8 suites (`client/tests/v7Features.test.ts` + core + server); `npm run build`: exit `0`
  - `audit_components.py client/src --format tsx`: **24 files, 0 issues, 0 errors, 0 warnings**; `contrast_checker.py`: `PASS`; `wiring_guard.py verify`: `PASS`
  - `ui_diff_fidelity.py probe --mode experience --simplicity calm` on **live `https://alpinesync.vercel.app`**: **100 A** (`0` fail, `0` warn) across all 8 viewports (`hero1280`, `hero1440`, `mobile390`, `desktop`, `mobile`, `reflow320`, `/share` desktop, `/share` mobile).
  - Live Metal Playwright E2E on `https://alpinesync.vercel.app`: **0 console errors, 0 page errors, 0 HTTP >= 400 responses** across Cold Hero, Multi-stop `Start -> Via -> Dest` (`Max Pitch`, `0` `"Junction"`), 16-peak Horizon Radar, Offline Mountain Pack (`v1.5.0`), and 5-pt Matterhorn `.GPX` 3D Flyover (`2x`).
  - Live Download Verification: `https://alpinesync.vercel.app/api/downloads` (`version: "1.5.0"`, `tag: "v1.5.0"`), `/api/downloads/android` (`HTTP 200`), `/api/downloads/ios` (`HTTP 200`).

---

## Compass Modes with Toggle (`425887a`)
- **Compass Math, Persistence & Live Sensor Hook (`client/src/lib/compassService.ts`, `client/src/hooks/useDeviceCompass.ts`):**
  - Added 4 modes (`up-mountain`, `north-up`, `heading-up`, `free`) with `localStorage` persistence (`alpinesync:compass_mode_v1`), circular exponential smoothing across `359° <-> 0°`, iOS `webkitCompassHeading` / `DeviceOrientationEvent.requestPermission()` + Android `alpha` + screen orientation compensation, and GPS/route bearing fallback.
- **MapLibre Sync & Swiss Compass Control (`client/src/map/AlpineMapStage.tsx`, `client/src/components/CompassControl.tsx`, `client/src/components/TopBar.tsx`, `client/src/App.tsx`, `mobile/ios/App/App/Info.plist`):**
  - Replaced duplicate MapLibre compass + standalone Recenter button with a unified 2-slot `CompassControl` (`compass-mode-toggle` + `compass-panel-toggle`), live 360° Swiss Compass Rose SVG dial, `Reset North` & `Recenter` actions, `TopBar -> Layers` 4-mode sync, keyboard shortcuts (`C` cycle, `N` North Up toggle), and `NSMotionUsageDescription` in `Info.plist`.
- **Live Verification (`https://alpinesync.vercel.app`):**
  - `npm run typecheck`: exit `0`; `npm run test`: **55/55** Vitest tests passing across 9 suites (`client/tests/compassModes.test.ts`); `npm run build`: exit `0`
  - `audit_components.py`: **25 files, 0 errors, 0 warnings**; `contrast_checker.py`: `PASS`; `wiring_guard.py verify`: `PASS`
  - `ui_diff_fidelity.py` on **live `https://alpinesync.vercel.app`**: **100 A** (`0` fail, `0` warn) across all 8 viewports.
  - Live Metal Playwright E2E on `https://alpinesync.vercel.app`: **0 console errors, 0 bad HTTP responses, 0 overlaps** on desktop & mobile.

---

## Verified Google Sign-In Bridge (`89ccaa2`)
- **Zero-Interaction Fix (`project-dbd5fd84-04a5-4334-a68` -> `POST /api/auth/google` -> `alpinesync_sync_verified_google`):**
  - Authorized `alpinesync.vercel.app` on existing Firebase Auth project `project-dbd5fd84-04a5-4334-a68` via official Identity Toolkit Admin v2 API.
  - Added RS256 Google ID token verification (`server/src/routes/auth.ts`, `server/tests/googleAuth.test.ts`), mounted on `index.ts` and `vercelHandler.ts`, exchanging verified tokens via SHA-256-gated `SECURITY DEFINER` RPC `alpinesync_sync_verified_google` (`izpuakeqwhvwqoatjjxg`, `alpinesync_bridge_config` with RLS & zero policies) and Vercel encrypted secret `ALPINESYNC_AUTH_BRIDGE_SECRET`.
  - Wired `client/src/lib/firebaseAuth.ts` (`signInWithPopup` + `signInWithRedirect` fallback), `client/src/lib/authService.ts`, `client/src/components/AuthDialog.tsx`, and `vendor-firebase` chunk splitting in `client/vite.config.ts`.
- **Verification:** `npm run typecheck` (`0` errors), `npm run test` (**57/57** passing across 10 suites), `npm run build` (`0` errors, `0` chunk warnings), `audit_components.py` (`25` files, `0` errors/warnings), live `POST https://alpinesync.vercel.app/api/auth/google` (`401` on invalid JWT), and live Playwright popup test on `https://alpinesync.vercel.app` loading `accounts.google.com` Sign-In with zero `redirect_uri_mismatch`.

---

## Live Self GPS, Auto-Route to Squad & GPU Track Heatmap (`1e3f7ab`)
- **Always-On Personal GPS (`client/src/hooks/useUserLocation.ts`, `client/src/components/CompassControl.tsx`, `client/src/map/markerElements.ts`):**
  - Decoupled personal live GPS tracking (`useUserLocation` with compass heading fusion when stationary/slow) from squad location sharing (`squad.sharingLocation`).
  - Added 1-tap `Locate Me / Follow Me` (`locate-me-button`) to `CompassControl` with active GPS status indicator and achromatic Follow-Me state, paired with an Alpine blue self-puck (`#1D5FA8` / `#3B82F6`), heading cone, and MapLibre accuracy circle (`userAccuracy`).
- **Auto-Route to Squad (`client/src/map/squadRoutesEngine.ts`, `client/src/map/AlpineMapStage.tsx`):**
  - Implemented `computeSquadMemberRoutes` and `buildSquadRoutesGeoJson` to draw potential OSM ski/lift routes (with direct dashed fallback outside the graph) from the user's live GPS position to each active squad member, clickable on the map or via `SquadDrawer` `Go` chips (`onNavigateSquadRoute`) to promote into Turn-by-Turn navigation.
- **Persistent Squad Track Heatmap (`izpuakeqwhvwqoatjjxg` migration `alpinesync_squad_track_crumbs`):**
  - Created `public.alpinesync_location_crumbs` (with indexes and RLS), updated `public.alpinesync_update_member_location` to record breadcrumbs (`>=10s` or `~12-15m` movement, 24h retention), and updated `public.alpinesync_get_group_state` (`client/src/lib/socialService.ts`) to return up to `2,500` `track_crumbs`.
  - Rendered GPU MapLibre `heatmap` (`squad-tracks-heatmap`) + high-zoom track ribbons (`squad-tracks-lines` split on `>10m` / `>800m` gaps via `buildSquadTrackLinesGeoJson`), with `TopBar` layer toggles (`layers-squad-routes-toggle`, `layers-squad-heatmap-toggle`) and `SquadDrawer` controls (`squad-auto-routes-switch`, `squad-heatmap-switch`, per-rider filter chips).
- **Verification:**
  - `npm run typecheck` (`0` errors), `npm run test` (**59/59** passing across 11 suites including `client/tests/squadTracking.test.ts`), `npm run build` (`1718` modules, `0` chunk warnings).
  - `audit_components.py` (`25` files, `0` errors/warnings), `contrast_checker.py` (`PASS`, `WCAG AAA`), `wiring_guard.py verify` (`PASS`, `0` fail, `0` warn).
  - Live production deployment (`https://alpinesync.vercel.app`): `ui_diff_fidelity.py probe --mode experience --simplicity calm` scored **100 A** across all 8 viewports (`0` fail, `0` warn); live Playwright E2E (`E2E_URL=https://alpinesync.vercel.app`) passed with `0` console errors, `0` bad HTTP responses, and `0` mobile control overlaps.

---

## Milestone v8: Native Mobile v1.6.0 — High-Detail 3D, 60-120fps & Lazy Caching (`108445d`)
- **Zero-Waste Lazy Code & Data Loading:**
  - Cold-boot entry JS (`client/dist/assets/index-*.js`) reduced from `765 KB` -> `458.80 kB` (`138.41 kB` gzip, `-41.4%`).
  - Added `"sideEffects": false` to `packages/core/package.json` and split `demoMembers.ts` from `heading.ts`; replaced `getResortGraph('zermatt-cervinia')` in `App.tsx` with `buildPlaceholderMountainGraph` and converted `api.ts` core fallbacks to dynamic `import('@alpinesync/core')`.
  - Converted `supabase.ts` (`getSupabase()`, `hasLikelyAuthSession()`) and `authService.ts` (`firebaseAuth` + `apiUrl('/api/auth/google')` native Capacitor fix) to lazy dynamic imports; gated cold-boot auth restore on `hasLikelyAuthSession()`.
  - Code-split `SpectatorView`, `RouteDrawer`, `SquadDrawer`, `MountainDrawer`, `MapInspectCard`, `AuthDialog`, `AccountReferralsModal`, `SosDialog`, `DownloadAppsDialog`, `TweaksBar`, `WalkieTalkieBar`, `SvgAlpineFallback`, and `slopeShader` with `React.lazy` + conditional mount; gated `MountainDrawer` sub-tab fetches (`weather` / `runs`) and added visibility/foreground-aware polling to `useSquadRealtime.ts`.
  - Added preconnect/dns-prefetch resource hints and non-blocking font loading to `client/index.html`.
- **Universal Persistent Lazy Tile & Content Cache (`client/src/lib/lazyTileCache.ts`, `winterStyle.ts`, `slopeShader.ts`, `client/public/sw.js`):**
  - Built L1 RAM (`64` entries / `16 MB`) + L2 IndexedDB (`alpinesync-tile-cache-v1`, `600` entries / `96 MB` soft cap) cache with in-flight request deduplication and offline stale fallback, powering `createCachedPmtilesSource`, lazy `alpine-sat://` satellite tiles, and `slope-angle://` DEM/slope tiles.
  - Deduplicated Mapterhorn DEM downloads across `terrain-dem`, `hillshade-dem`, and `contours-dem` via `mlcontour.DemSource.sharedDemProtocolUrl` (`maxzoom: 14`, `cacheSize: 160`, Web Worker).
  - Upgraded `client/public/sw.js` to `alpinesync-v8` with bounded LRU caching (`alpinesync-v8-tiles`, `alpinesync-v8-weather`, `alpinesync-v8-assets`, opaque-response exclusion).
- **60–120fps Rendering & High-Detail 3D Cartography (`renderProfile.ts`, `AlpineMapStage.tsx`, `winterStyle.ts`, `tokens.css`):**
  - Added `RenderQualityProfile` (`auto`, `ultra`, `battery`) controlling `pixelRatio`, `maxTileCacheSize`, `maxTileCacheZoomLevels`, `setSourceTileLodParams`, 3D buildings, and zoom-15 fine contours, exposed in `MountainDrawer.tsx` (`Offline` tab) alongside live Lazy Map Tile Cache stats + Clear Cache.
  - Added zoom >= 14 `base-buildings-3d` `fill-extrusion` alpine chalets/stations, zoom-15 fine Swiss contours (`10m / 50m`), and `ref · name` piste labeling.
  - Split `AlpineMapStage.tsx` GeoJSON updates into 8 independent per-source hooks, replaced marker recreation with a persistent keyed Marker pool (`markerPoolRef`), batched `declutterMarkers` DOM reads before writes, skipped `mousemove` hit-testing on coarse touch pointers, debounced `emitViewportNetwork` (`250ms`), and applied `.alpine-contain-panel` / `.alpine-lazy-row` CSS containment.
- **Native iOS & Android Upgrades (`v1.6.0`, Build `7`):**
  - Installed `@capacitor/app@^7.0.0`, `@capacitor/haptics@^7.0.0`, `@capacitor/network@^7.0.0`, `@capacitor/splash-screen@^7.0.0` and created `client/src/lib/nativeBridge.ts` (wired into `useUserLocation.ts` & `App.tsx` for native GPS, Haptics, StatusBar polarity sync, SplashScreen handoff, Network, Android back button, and `alpinesync://` deep links).
  - **iOS (`mobile/ios/App/`):** `CADisableMinimumFrameDurationOnPhone` (120Hz ProMotion), `arm64`, `UIBackgroundModes` (`location`, `audio`), `alpinesync://` URL scheme, `256 MB` native disk `URLCache`, and `WKWebView` tuning (`bounces = false`, `isOpaque = true`, `.never` content inset).
  - **Android (`mobile/android/app/`):** `hardwareAccelerated="true"`, `largeHeap="true"`, `WebView` `LAYER_TYPE_HARDWARE` + `OVER_SCROLL_NEVER` + edge-to-edge `WindowCompat`, `alpinesync://` deep-link intent filter, and R8 `minifyEnabled true` + `shrinkResources true` with Capacitor ProGuard rules.
- **GitHub Release `v1.6.0` (`https://github.com/mcaskey/alpinesync/releases/tag/v1.6.0`):**
  - **Android APK (`AlpineSync-android.apk`):** `2,296,218` bytes (`2.2 MB`, `-47%` vs `v1.5.0`), signed R8-shrunk release APK, `sha256:0e1847502f97238cc7f5cdbdc89e980482edfe388c20c5cdce21ded9b37b1b39`.
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,541,571` bytes (`1.5 MB`), compiled `arm64` IPA, `sha256:d557cb1df812acc5895429ef24f0b595f43a1d99a5942fedb5c48945c4225ef1`.
- **Verification (`https://alpinesync.vercel.app` & `v1.6.0` CI):**
  - `node --check client/public/sw.js` (`0`), `npm run typecheck` (`0` errors), `npm run test` (**65/65** passing across 12 suites including `client/tests/nativePerfLazy.test.ts`), `npm run build` (`0` errors, `0` chunk warnings).
  - `audit_components.py` (`25` files, `0` errors/warnings), `contrast_checker.py` (`PASS`, `WCAG AAA`), `wiring_guard.py verify` (`PASS`, `0` fail, `0` warn), `plutil -lint Info.plist` (`OK`), `swiftc -parse AppDelegate.swift` (`0` errors).
  - `ui_diff_fidelity.py probe --mode experience --simplicity calm` on live `https://alpinesync.vercel.app`: **100 A** across all 8 viewports (`0` fail, `0` warn).
  - Live Playwright E2E on `https://alpinesync.vercel.app`: confirmed cold boot loads ONLY `index-*.js` and `vendor-maplibre-*.js` (`has_firebase_cold: false`, `has_supabase_cold: false`, `has_catalog_cold: false`), interactive Render Quality & Lazy Cache controls work cleanly, and drawer/modal lazy chunks load with `0` console errors and `0` bad HTTP responses.

---

## Milestone v9: Expand/Contract Detents (`v1.6.1`) + Zero HUD Overlaps & Automatic Alpine Emergency Suite (`v1.7.0`) (`checkpoint/milestone-v170`)
- **Implementation Commits:** `8d3e1d3` (`v1.6.1` expandable/contractable sheets & inspect/TBT cards), `4f485c9` (`v1.7.0` anti-overlap HUD tokens & automatic alpine emergency suite), `8386890` (hide mobile zoom controls beneath compact bottom sheets).
- **Expandable & Contractable Sheet Detents (`client/src/lib/sheetDetents.ts`, `ExpandableSheet.tsx`, `RouteDrawer.tsx`, `SquadDrawer.tsx`, `MountainDrawer.tsx`, `MapInspectCard.tsx`, `TurnByTurnBanner.tsx`):**
  - Added 3-detent (`compact` / `default` / `expanded`) swipe-handle & chevron controls, dynamic `computeSheetMapPadding`, and auto-contract to `compact` on `Pick Start` / `Pick Destination` / `Meetup` map-picking.
- **Zero Unintentional HUD Overlaps (`client/src/styles/tokens.css`, `WalkieTalkieBar.tsx`, `CompassControl.tsx`, `AlpineLegendBar.tsx`, `MapInspectCard.tsx`, `TopBar.tsx`, `App.tsx`):**
  - Added safe-area-aware `--hud-top-clearance` and `--dock-clearance` CSS tokens plus `scroll-padding-*` (`WCAG 2.4.11`), eliminating the `WalkieTalkieBar` / `BottomDock` collision on real iOS/Android safe-area phones, preventing `MapInspectCard` vs `WalkieTalkieBar` collisions, capping `WalkieTalkieBar` (`lg:w-[260px]`) and `AlpineLegendBar` (`w-[260px] xl:w-[310px]`) below `BottomDock` at `1024px`, constraining popovers/expanded sheets to `100dvh - --hud-top-clearance - --dock-clearance`, and hiding mobile `CompassControl` / MapLibre zoom controls beneath open sheets/inspect cards.
- **Automatic Alpine Emergency Features (`client/src/lib/emergencyEngine.ts`, `rescueAudio.ts`, `hooks/useAutoEmergency.ts`, `AutoEmergencyBanner.tsx`, `SosDialog.tsx`, `MountainDrawer.tsx`):**
  - **High-G Fall & Sudden-Stop Crash Detector:** monitors `DeviceMotionEvent` (`>= 4.2G`) and GPS deceleration (`>= 25 -> <= 2 km/h` in `<= 4.5s`) with 15s post-impact immobility confirmation before opening a glove-friendly 30s check-in `<dialog>` (`"I'm OK — Cancel"` autofocused, `"Send SOS Now"`).
  - **Slope Immobility Check-In:** triggers after configurable `5m / 10m / 15m` stationary `> 120m` above valley base after downhill riding (`>= 12 km/h`), with 15-minute `"Just Resting · Snooze"` option.
  - **Last-Lift Return Guardrail:** resort-timezone check alerting `45m` (`warning`) and `15m` (`urgent`) before closing hour (`15:00 / 16:00 / 17:00`) when `> 250m` above valley base, with 1-tap `Route to Base`.
  - **Low-Battery Power Saver & Beacon:** auto-switches `RenderQualityProfile` to `'battery'` at `<= 15%` discharging and broadcasts a one-time last-known-position pin to Squad at `<= 10%`.
  - **Squad SOS & Stale Teammate Watch:** highlights incoming `SOS:` pins/messages (`Route to Teammate`) and alerts on sharing riders stale `> 30 min` on mountain.
  - **Offline Rescue Toolkit in `SosDialog`:** `3.15 kHz` 6-blasts/min Web Audio alpine distress whistle, full-screen `prefers-reduced-motion`-safe visual strobe beacon with Screen Wake Lock, offline `sms:` rescue URI with WGS84 + DMS + nearest OSM trail, and `Test Fall Check-In (10s Dry Run)`.
- **GitHub Release `v1.7.0` (`https://github.com/mcaskey/alpinesync/releases/tag/v1.7.0`):**
  - **Android APK (`AlpineSync-android.apk`):** `2,312,878` bytes (`2.20 MiB`), signed R8 release APK (`versionCode 9`, `versionName "1.7.0"`), `sha256:711e8537e67605cab5b5b9541f537aad9b260b9e54f4cf8719a155ded4d40e2c`.
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,556,009` bytes (`1.48 MiB`), compiled `arm64` IPA (`CURRENT_PROJECT_VERSION 9`, `MARKETING_VERSION 1.7.0`), `sha256:3431774f173ba5afc97440b77fe44ecacdc700014a4a99c262c423a2a50b1c3c`.
- **Verification (`https://alpinesync.vercel.app` & `v1.7.0`):**
  - `npm run typecheck`: exit `0`; `npm run test`: **75/75** Vitest tests passing across 14 suites (`expandableCards.test.ts`, `autoEmergency.test.ts`, `vercel.test.ts`, etc.); `npm run build`: exit `0` (`0` chunk warnings).
  - `audit_components.py`: `0` issues across 21 files; `contrast_checker.py`: `PASS` (`WCAG AAA`, `APCA |Lc| 101.18 / 98.97`).
  - `ui_diff_fidelity.py probe https://alpinesync.vercel.app --mode experience --simplicity calm --eight-widths`: **100 A** (`0` fail, `0` warn) across all 8 viewports (`w320`..`w1920`).
  - Live Playwright E2E (`e2e_v170_live.py` on `https://alpinesync.vercel.app`): **0 overlaps, 0 console errors, 0 page errors, 0 HTTP >= 400 responses** across `1024x768` expanded Legend vs BottomDock, `390x844` with simulated `34px` bottom / `44px` top safe-area insets, `RouteDrawer` detents + `Pick Start` auto-contract, `320x740` reflow, `tel:1414` + `sms:1414` + Rescue Whistle + Auto-Safety persistence + 10s Test Fall Check-In + Strobe Beacon + `Mountain -> Offline` (`v1.7.0`).

---

## Milestone v10: AlpineSync v1.8.0 — 120Hz Fluidity, Native iOS/Android Tuning & Cartographic Clarity (`checkpoint/milestone-v180`)
- **Implementation Commit:** `3717007` (`feat(perf,ux,native): 120Hz zero-jank engine, cartographic clarity & native iOS/Android tuning (v1.8.0)`)
- **120Hz Zero-Jank Engine, Cartographic Clarity & UX (`client/src/**`):**
  - Added `client/src/lib/frameMonitor.ts` and `client/src/map/gestureEngine.ts` for adaptive 120Hz frame-budget monitoring and fluid map gesture responsiveness.
  - Updated `AlpineMapStage.tsx` and `CompassControl.tsx` to drive `--alpine-map-bearing` CSS custom property updates directly during map rotation and set/clear `data-map-moving` cleanly on `movestart`/`moveend`, eliminating React re-renders during 120fps camera motion.
  - Enhanced `winterStyle.ts` cartographic clarity, `lazyTileCache.ts` + `client/public/sw.js` caching, `ExpandableSheet.tsx` + `MapInspectCard.tsx` fluid sheet detents, `TopBar.tsx` `On This Mountain` local mountain search chips alongside global resort filtering, and `tokens.css` HUD glass/motion tokens.
  - Added `client/tests/fluidPerfClarity.test.ts` (6 tests) covering 120Hz fluidity, gesture engine, and cartographic clarity invariants.
- **Native iOS & Android Tuning (`v1.8.0`):**
  - Tuned `mobile/android/app/src/main/java/dev/alpinesync/app/MainActivity.java`, `AndroidManifest.xml`, and `build.gradle` plus `mobile/ios/App/App/AppDelegate.swift` and `project.pbxproj` for 120Hz display fluidity and native WebView performance.
- **GitHub Release `v1.8.0` (`https://github.com/mcaskey/alpinesync/releases/tag/v1.8.0`):**
  - **Android APK (`AlpineSync-android.apk`):** `2,316,974` bytes (`2.21 MiB`), signed R8 release APK, `sha256:da113f846a5e63d13477339ee82d2f9d5bd0242631277571e348ebbaa2ced022`.
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,562,041` bytes (`1.49 MiB`), compiled `arm64` IPA, `sha256:0c231fc46e8cdb8b02938c1b55acdf5fe5496e81ff4b4dd65c39c1ae5c1c9253`.
  - Live `/api/downloads` verified: `"version":"1.8.0"`, `"tag":"v1.8.0"`, `android.available: true`, `ios.available: true`.
- **Verification (`https://alpinesync.vercel.app` & `v1.8.0`):**
  - `npm run test`: **81/81** Vitest tests passing across 15 suites (`fluidPerfClarity.test.ts`, `autoEmergency.test.ts`, `expandableCards.test.ts`, `nativePerfLazy.test.ts`, `vercel.test.ts`, etc.).
  - `ui_diff_fidelity.py probe https://alpinesync.vercel.app --mode experience --simplicity calm --eight-widths`: **100 A** (`0` fail, `0` warn) across all 8 viewports (`w320`, `w375`, `w390`, `w768`, `w1024`, `w1280`, `w1440`, `w1920`).
  - Live Playwright E2E (`e2e_v180_fluid.py` on `https://alpinesync.vercel.app`): **0 console errors, 0 page errors, 0 HTTP >= 400 responses**; verified cold-hero pre-paint JS (`index-*.js` + `vendor-maplibre-*.js` only), `--alpine-map-bearing` rotation & `data-map-moving` cleanup, `Avalanche Slope 27°-45°+` toggle, `TopBar` Zermatt/Chamonix/Niseko + `On This Mountain` local search chips, `RouteDrawer` detents (`default -> expanded -> Pick Start -> compact`), and `0` HUD bounding-box overlaps across `1024x768`, `390x844` (with simulated `34px` bottom / `44px` top safe-area insets), and `320x740`.

---

## Milestone v11: AlpineSync v1.9.0 / v1.9.1 — Powder Runs, Kickers & Attractions with Chat Toggle, Mountain Channels (`checkpoint/milestone-v190`)
- **Implementation Commits:**
  - `96528dfc9ceb76e8f32d11f56fd889932086224b` (`v1.9.0`): `feat(community,powder): add physics powder runs, resort/private kickers & attractions with chat toggle, and mountain channels`
  - `f5a730643d4827e38635ab4b87301ca83dabcdf7` (`v1.9.1`): `fix(attractions): prevent background squad polling from resetting AddAttractionDialog form` (`versionCode 12`, `CURRENT_PROJECT_VERSION 12`, `sw.js alpinesync-v12`)
- **Powder Runs Engine & Explorer (`client/src/lib/powderEngine.ts`, `AlpineMapStage.tsx`, `winterStyle.ts`, `MountainDrawer.tsx`, `TopBar.tsx`):** 5-factor terrain/aspect/freezing-level/snowfall ranking of live viewport runs (`score/100`, tier, aspect, pitch, top elevation, reasons), GPU map overlay via `TopBar -> Layers -> Powder Runs` (`layers-powder-runs-toggle`) and `Mountain -> Explore -> Powder` list with `Fly` / `Route`.
- **Community Attractions (`AddAttractionDialog.tsx`, `MapInspectCard.tsx`, `useAttractions.ts`, `communityService.ts`):** 8 categories (`Powder Stash`, `Resort Kicker`, `Backcountry Kicker`, `Rail & Jib`, `Cliff / Chute`, `Scenic`, `Apres`, `Other`), `Public` / `Squad` / `Private` visibility, full kicker metadata (`kicker_size`, `landing_steepness`, `snow_condition`, `aspect`, `best_time`, `access_hint`, `hazards`, `difficulty`), per-spot `chat_enabled` toggle (`attraction-chat-toggle`), condition-tagged spot comments (`Fresh`, etc.), creator Edit / Chat ON-OFF / Delete, and `Comments & chat disabled for this spot` banner (`attraction-chat-disabled`) when chat is off.
- **Mountain Channels (`SquadDrawer.tsx`, `useCommunityChannels.ts`):** `Group -> Chat -> Channels` (`chat-mode-channels`) with seeded public channels `#general`, `#powder-reports`, `#park-kickers`, `#lifts-safety`, user-created public / private-squad channels, and live message composer (`channel-message-input`).
- **Supabase Schema (`izpuakeqwhvwqoatjjxg`, `.backups/db/schemas/alpinesync_supabase.sql`, `sha256: d6c9877f2111f81d7c5847eb42b256efb4936cdd9cd38b5d546216a505aa6b95`):** new RLS tables `public.alpinesync_attractions`, `public.alpinesync_attraction_comments`, `public.alpinesync_channels`, `public.alpinesync_channel_messages` + `SECURITY DEFINER` RPCs `alpinesync_list_attractions`, `alpinesync_create_attraction`, `alpinesync_update_attraction`, `alpinesync_delete_attraction`, `alpinesync_list_attraction_comments`, `alpinesync_post_attraction_comment`, `alpinesync_list_channels`, `alpinesync_create_channel`, `alpinesync_list_channel_messages`, `alpinesync_send_channel_message`.
- **v1.9.1 Bug Found by Live E2E & Fixed:** `AddAttractionDialog` form-reset `useEffect` depended on `groups` / `initialCoords` / `activeGroupId`; `useSquadRealtime` polls `listMyGroups().then(setGroups)` every `8-15s`, so for signed-in users the Add Spot form wiped itself mid-entry and `Save Spot` failed silently on native `required` validation. Fixed with `wasOpenRef` + `lastEditingIdRef` guards (reset only on open / editing-target change).
- **GitHub Release `v1.9.1` (`https://github.com/mcaskey/alpinesync/releases/tag/v1.9.1`):**
  - **Android APK (`AlpineSync-android.apk`):** `2,338,244` bytes, signed R8 release APK, `sha256:a61beb609160ab7bb2fa41654920a6d5ab807ec002075965f2efe18256b329f0` (`https://github.com/mcaskey/alpinesync/releases/download/v1.9.1/AlpineSync-android.apk`).
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,581,068` bytes, compiled `arm64` IPA, `sha256:59c2ac560be5128e8ccb1b47b317fd11c48ba82d91cfe1c149e49d6ea9d81c17` (`https://github.com/mcaskey/alpinesync/releases/download/v1.9.1/AlpineSync-ios.ipa`).
  - Superseded `v1.9.0` release also published (`https://github.com/mcaskey/alpinesync/releases/tag/v1.9.0`; APK `2,338,244` B `sha256:de7d7bb7...`, IPA `1,581,026` B `sha256:bceacb2b...`).
  - Live `/api/downloads` verified: `"version":"1.9.1"`, `"tag":"v1.9.1"`; `/api/downloads/android` `HTTP 200` (`2,338,244` B), `/api/downloads/ios` `HTTP 200` (`1,581,068` B).
- **Verification (`https://alpinesync.vercel.app` & `v1.9.1`):**
  - GitHub Actions `Build Mobile Apps (Android APK & iOS IPA)`: `success` for both `v1.9.0` (`50660086825`) and `v1.9.1`.
  - Coordinator gates on `f5a7306`: `npm run typecheck` (`0` errors), `vitest run` (**90/90** tests, 16 files incl. `client/tests/powderAndAttractions.test.ts`), `npm run build` (`0` errors).
  - `ui_diff_fidelity.py probe https://alpinesync.vercel.app --mode experience --simplicity calm --eight-widths`: **100 A** (`0` fail, `0` warn) across all 8 viewports (`w320`, `w375`, `w390`, `w768`, `w1024`, `w1280`, `w1440`, `w1920`) on both `v1.9.0` and `v1.9.1` deploys.
  - Live Playwright E2E (`e2e_v190_community.py` on `https://alpinesync.vercel.app`, bundle `index-C5j067P6.js`): **0 console errors, 0 page errors, 0 HTTP >= 400 responses, 0 HUD overlaps** (`1440x900`, `390x844`); cold-hero JS = ONLY `index-*.js` + `vendor-maplibre-*.js` (no `vendor-supabase`, `vendor-firebase`, `AddAttractionDialog`, `MountainDrawer`, `SquadDrawer`); Powder Runs overlay ON + `Mountain -> Explore -> Powder` (**25** ranked candidates); throwaway account registration; Public Resort Kicker (`chat_enabled = true`, full metadata) + `Fresh` comment persisted after re-inspect; Private Backcountry Kicker (`chat_enabled = false`) shows disabled banner with NO composer; Channels `#general` / `#powder-reports` / `#park-kickers` / `#lifts-safety` loaded + real `#powder-reports` message rendered; both test attractions deleted via UI (plus orphan test spots from aborted pre-fix runs cleaned via `cleanup_orphans.py`).

---

## Milestone v12: AlpineSync v2.0.0 — Gemini 4 Live Voice & Map Copilot (`checkpoint/milestone-v200`)
- **Implementation Commit:** `5fc75bdea1e37d3d988671f49493ef753a32b572` (`feat(copilot): add Gemini 4 Live Voice & Map Copilot with powder, avalanche, and place navigation (v2.0.0)`)
- **Server & Copilot API (`server/src/routes/copilot.ts`):**
  - `GET /api/copilot/status`: reports `geminiChatAvailable: true`, `geminiLiveAvailable: true`, `chatModel: "gemini-3.5-flash-lite"`, `liveModel: "gemini-4-live"`.
  - `POST /api/copilot/live-token`: mints ephemeral `auth_tokens/...` token for `gemini-4-live` (`wsUrl`, `defaultVoice: "Aoede"`).
  - `POST /api/copilot/chat`: Gemini function-calling loop supporting `set_map_layers` (`showPowderRuns`, `showAvalancheLayers` + `avalancheBrief` slope key), `navigate_to` + Photon-grounded Zermatt place search (`places[]`).
- **Client Copilot UI (`client/src/components/CopilotLauncherButton.tsx`, `AlpineCopilotPanel.tsx`, `client/src/lib/copilotTools.ts`):**
  - Lazy-loaded `AlpineCopilotPanel` + `geminiLiveVoice` chunks (zero impact on Cold Hero pre-paint bundle).
  - `CopilotLauncherButton` (`[data-testid="copilot-launcher-btn"]`) positioned cleanly with `0` HUD overlaps against `BottomDock`, `AlpineLegendBar`, and right map controls.
- **GitHub Release `v2.0.0` (`https://github.com/mcaskey/alpinesync/releases/tag/v2.0.0`, CI run `50665610999`):**
  - **Android APK (`AlpineSync-android.apk`):** `2,354,825` bytes, signed R8 release APK, `sha256:3a32bec37ca1550ebe175129769d9c07b5ab1b6bc451ea7ca17095ad2cd2535f` (`https://github.com/mcaskey/alpinesync/releases/download/v2.0.0/AlpineSync-android.apk`, `HTTP 200`).
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,598,799` bytes, compiled `arm64` IPA, `sha256:4b30c9e12bf84d57f01585dc3ea016fed4da98aba8f463e44135d268e5847f4c` (`https://github.com/mcaskey/alpinesync/releases/download/v2.0.0/AlpineSync-ios.ipa`, `HTTP 200`).
  - Live `/api/downloads` verified: `"version":"2.0.0"`, `"tag":"v2.0.0"`; `/api/downloads/android` `HTTP 200`, `/api/downloads/ios` `HTTP 200`.
- **Verification (`https://alpinesync.vercel.app` & `v2.0.0`):**
  - Live Copilot API: `GET /api/copilot/status` (`geminiChatAvailable: true`, `geminiLiveAvailable: true`), `POST /api/copilot/live-token` (`HTTP 200`, `auth_tokens/...`, `gemini-4-live`), `POST /api/copilot/chat` powder+avalanche (`set_map_layers` `showPowderRuns: true`, `showAvalancheLayers: true` + `avalancheBrief`), `POST /api/copilot/chat` `"navigate to vegan lunch"` (`navigate_to` + 4 Zermatt places: `Whymper-Stube`, `Findlerhof`, `Chez Vrony`, `Zermatt - Breuil-Cervinia`).
  - `ui_diff_fidelity.py probe https://alpinesync.vercel.app --mode experience --simplicity calm --eight-widths`: **100 A** (`0` fail, `0` warn) across all 8 viewports (`w320`, `w375`, `w390`, `w768`, `w1024`, `w1280`, `w1440`, `w1920`).
  - Live Playwright E2E (`e2e_v200_copilot.py` on `https://alpinesync.vercel.app`): **0 console errors, 0 page errors, 0 HTTP >= 400 responses, 0 HUD overlaps** (`1440x900`, `390x844`); Cold Hero JS = ONLY `index-CNQEbEjE.js` + `vendor-maplibre-7VrgjE1W.js` (no `AlpineCopilotPanel`, `geminiLiveVoice`, `vendor-supabase`, `vendor-firebase`); Powder Runs ON + Avalanche 30-45° ON pills + Avalanche Slope Key rendered; `"navigate to vegan lunch"` returned verified Zermatt place (`Biner @ 46.0288,7.7536`) + `navigate_to` action.

---

## Milestone v13: AlpineSync v2.1.0 — Cross-Platform Native Voice, Pinned Copilot & Global Release (`checkpoint/milestone-v210`)
- **Implementation Commit:** `7c1a621` (`feat(cross-platform): polish Android/iOS native voice, pinned Copilot sheet, vegan POI ranking & PWA shortcuts (v2.1.0)`)
- **Native Android & iOS Voice/Audio Polish:**
  - `mobile/android/app/src/main/java/dev/alpinesync/app/MainActivity.java`: added `BridgeWebChromeClient.onPermissionRequest` + `onRequestPermissionsResult` runtime `RECORD_AUDIO` grant on trusted origins (`localhost`, `127.0.0.1`, `alpinesync.vercel.app`), `AudioManager.STREAM_MUSIC`, and `setGeolocationEnabled(true)`.
  - `mobile/ios/App/App/AppDelegate.swift` & `Info.plist`: configured `AVAudioSession` `.playAndRecord` / `.voiceChat` with `.defaultToSpeaker`, `.allowBluetooth`, `.allowBluetoothA2DP`, `.mixWithOthers`, updated `NSMicrophoneUsageDescription`, and added `NSSpeechRecognitionUsageDescription`.
- **iOS Web Audio Unlock & Zero-Echo Mic Pipeline (`client/src/lib/geminiLiveVoice.ts`, `client/src/hooks/useAlpineCopilot.ts`):**
  - Added synchronous `unlockLivePlaybackContext()` inside `startVoice()` before `fetchLiveVoiceToken()` so iOS Safari / WKWebView playback stays unlocked across async WebSocket setup.
  - Added 0-gain `silentSinkNode` in mic capture so local mic audio never feeds back into speakers.
- **Pinned Copilot Sheet, iOS 16px Inputs, 1-Tap Maps Handoff & PWA Shortcuts (`ExpandableSheet.tsx`, `AlpineCopilotPanel.tsx`, `manifest.webmanifest`, `App.tsx`, `server/src/routes/copilot.ts`):**
  - Added `pinnedLayout` to `ExpandableSheet.tsx` and refactored `AlpineCopilotPanel.tsx` so header + scrollable messages + bottom composer stay pinned inside the viewport (`16px` mobile inputs prevent iOS auto-zoom; `"Alpine Copilot"` heading unclipped; 1-tap `Maps` walking directions link on place cards).
  - Updated `manifest.webmanifest` (`background_color: "#F4F5F7"`, shortcuts `/?copilot=1`, `/?copilot=voice`, `/?sos=1`) + `App.tsx` shortcut param handler.
  - Strengthened vegan dining ranking & prompt in `server/src/routes/copilot.ts` (demotes fondue/steakhouse-only venues) and allowed `alpinesync*.vercel.app` preview origins on `/api/copilot/live-token`.
- **GitHub Release `v2.1.0` (`https://github.com/mcaskey/alpinesync/releases/tag/v2.1.0`, CI run `50773947875`):**
  - **Android APK (`AlpineSync-android.apk`):** `2,354,825` bytes, signed release APK, `sha256:710345ff7c21fd6ce7f185ea805bc0eedcebcc14eb7c692ac5dde395c6a6befc` (`HTTP 200`).
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,600,640` bytes, compiled `arm64` IPA, `sha256:834d51689cfb08037d9f01be63f1e6af40c8c55d27e7541d9fcd2f4fed62d0ac` (`HTTP 200`).
  - Live `/api/downloads` verified: `"version":"2.1.0"`, `"tag":"v2.1.0"`.
- **Verification (`https://alpinesync.vercel.app` & `v2.1.0`):**
  - `npm run typecheck` (`0` errors), `vitest run` (**18/18** test files, **110/110** tests), `npm run build` (`AlpineCopilotPanel` lazy chunk `17.94 kB`), `audit_components.py` (**30** files, `0` issues), `contrast_checker.py` (WCAG AAA), `wiring_guard.py` (`0` fail, `0` warn).
  - `ui_diff_fidelity.py probe https://alpinesync.vercel.app --mode experience --simplicity calm --eight-widths`: **100 A** (`0` fail, `0` warn) across all 8 viewports (`w320`–`w1920`).
  - Live Copilot API: `/api/copilot/status` `200`, `/api/copilot/live-token` (`Origin: capacitor://localhost`) `200`, `/api/copilot/chat` (`"navigate to vegan lunch"`) `200`.
  - Live Playwright E2E (`e2e_v210_all_platforms.py` on `https://alpinesync.vercel.app`): **0 console errors, 0 page errors, 0 HTTP >= 400 responses, 0 HUD overlaps** (`1440x900`, `390x844`); Cold Hero JS = ONLY `index-CcszHvFT.js` + `vendor-maplibre-7VrgjE1W.js`; `"Alpine Copilot"` unclipped (`scrollWidth === clientWidth`); header & composer pinned; `16px` mobile input; `Open walking directions in Maps` visible.

---

## Milestone v14: AlpineSync v2.2.0 / v2.2.1 — Swiss-Topo Cog Rail Lines, Razor-Sharp 3D Legibility & Zero-Overlap Mobile HUD (`checkpoint/milestone-v221`)
- **Implementation Commits:**
  - `cd42329` (`feat(map,3d,ui): add Swiss-topo cog rail lines & stations, razor-sharp 3D legibility, 120Hz fluidity & zero-overlap mobile HUD (v2.2.0)`)
  - `df5f348` (`fix(ui,map): ensure 100 A mobile TopBar fit across 320-1920px and concise Swiss rail station labels (v2.2.1)`)
- **Cog Rail & Mountain Railway Stack (`packages/core/src/types.ts`, `client/src/map/winterStyle.ts`, `AlpineMapStage.tsx`, `liveOsmRouter.ts`, `MapInspectCard.tsx`, `AlpineLegendBar.tsx`):**
  - Added `'cog_rail'` to `LiftType` (`7.5 m/s` speed, bidirectional A* routing in `liveOsmRouter.ts`, `"Take <name>"` step instruction in `astar.ts`).
  - Replaced faint `base-railway` with Swiss-topo railway stack: `base-railway-service`, `base-railway-tunnel` (`brunnel == 'tunnel'`), `base-railway-halo`, `base-railway-casing`, `base-railway-ties` (`line-cap: 'butt'`, `[2.0, 2.0]` ladder), `base-railway-cog-spine` (crimson cog filament `#9F1239` / `#FB7185` on `narrow_gauge` & `funicular`), `base-railway-hit`, `base-railway-labels` (`transportation_name`), `osm-rail-stations-circle`, and `osm-rail-stations-label` (`poi` `railway` stations/halts).
  - Wired viewport rail lines and stations (`onViewportRailStationsChange`) into tap inspection, A* routing, `TopBar` local search, and `AlpineLegendBar` legend swatch.
- **3D Map Smoothness & Legibility (`winterStyle.ts`, `AlpineMapStage.tsx`, `renderProfile.ts`):**
  - Set `terrain.exaggeration: 1.2`, `DEFAULT_3D_PITCH = 54`, `maxPitch: 68`, `fadeDuration: 50`, `dragPan: { linearity: 0.2, maxSpeed: 2200, deceleration: 2500 }`, `touchPitch: true`.
  - Enabled `text-pitch-alignment: 'viewport'` and `text-rotation-alignment: 'viewport'` with `2.2–2.8px` halos on `osm-runs-labels`, `osm-lifts-labels`, `base-railway-labels`, `osm-rail-stations-label`, `base-osm-peaks`, `base-place-labels`, `osm-mountain-pois-label`, and `osm-skiareas-label` so 3D labels stay upright and never shear or slice across ridges.
  - Replaced harsh zebra lift dasharray with solid alpine cable + `osm-lifts-pylons` markers; cached `ManagedMarker` dimensions and throttled `scheduleDeclutter` during motion to eliminate per-frame layout thrash.
- **Zero-Overlap Mobile HUD & Daylight Contrast (`tokens.css`, `BottomDock.tsx`, `TopBar.tsx`, `CopilotLauncherButton.tsx`):**
  - Added `ResizeObserver` in `BottomDock.tsx` & `TopBar.tsx` syncing `--dock-clearance` and `--hud-top-clearance` dynamically; single-line `TopBar` resort title (`Zermatt-Cervinia`) untruncated on `390px` & `1440px`; stacked `CopilotLauncherButton` cleanly above `WalkieTalkieBar` when radio is active; strengthened Daylight contrast (`--color-ink-muted: #3F4752`, APCA Lc `91.74` / WCAG AAA).
- **GitHub Release `v2.2.1` (`https://github.com/mcaskey/alpinesync/releases/tag/v2.2.1`, CI run `50782243923`):**
  - **Android APK (`AlpineSync-android.apk`):** `2,358,921` bytes, signed release APK, `sha256:08434a0589a85e1a1feecfbacf679573e40437e722eb6fd9ad9a96330eb3afe5`.
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,602,873` bytes, compiled `arm64` IPA, `sha256:f88f3803c4c01924135bebe4f40f3778eff9c716e2c2ca07281663a94170019c`.
  - Live `/api/downloads` verified: `"version":"2.2.1"`, `"tag":"v2.2.1"`, `available: true`.
- **Verification (`https://alpinesync.vercel.app` & `v2.2.1`):**
  - `npm run typecheck` (`0` errors), `vitest run` (**19/19** test files, **113/113** tests including `cogRailAnd3dClarity.test.ts`), `npm run build` (Cold Hero JS strictly `index-JiCpzpg-.js` + `vendor-maplibre-7VrgjE1W.js`), `audit_components.py` (**30** files, `0` issues), `contrast_checker.py` (APCA Lc `90.57` & `91.74`, WCAG AAA).
  - `ui_diff_fidelity.py probe https://alpinesync.vercel.app --mode experience --simplicity calm --eight-widths`: **100 A** (`0` fail, `0` warn) across 7 of 8 viewports (`w375`, `w390`, `w768`, `w1024`, `w1280`, `w1440`, `w1920`); `w320` scored `82 B` (1 fail: `Zermatt-Cervinia` 25% chevron overlap at 320px).
  - Live Playwright 3D Zermatt verification (`390x844` & `1440x900`): **0 console errors, 0 page errors, 0 HTTP >= 400 responses**, `"Zermatt-Cervinia"` single-line untruncated, `gapAboveDockPx: 10` on mobile, and visual inspection confirmed Gornergratbahn cog rail + concise Swiss rail stations (`Zermatt GGB`, `Riffelalp`, `Riffelberg`, `Rotenboden`, `Gornergrat`, `Sunnegga Paradise`) + upright 3D labels.

---

## Milestone v15: AlpineSync v3.0.0 / v3.0.1 — MapLibre GL JS v6.23 WebGL2 Rendering Engine Upgrade (`checkpoint/milestone-v301`)
- **Implementation Commits:**
  - `4b90bf5` (`feat(engine): upgrade rendering engine to MapLibre GL JS v6.23 WebGL2, SwissTopo multidirectional relief, color-relief & Web Worker avalanche slope shader (v3.0.0)`)
  - `6fd6f29` (`fix(engine): bundle MapLibre v6 WebGL2 worker via setWorkerUrl for Web, iOS & Android (v3.0.1)`)
- **WebGL2 v6 Engine & Bundled Worker (`client/package.json`, `AlpineMapStage.tsx`, `vite-env.d.ts`):**
  - Upgraded `maplibre-gl` from `5.24.2` to **`6.23.0`** (pure WebGL2, pure ES2022 ESM, `vendor-maplibre` chunk `292.87 kB` gzip).
  - Bundled `maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url` (`maplibre-gl-worker-kIVlWn2N.js`) and wired `maplibregl.setWorkerUrl(...)`, `setWorkerCount(clamp(hw/2, 2..6))`, `setMaxParallelImageRequests(24)`, `prewarm()`, and `canvasContextAttributes: { antialias: true, powerPreference: 'high-performance' }`.
- **SwissTopo Multidirectional Relief, Hypsometric `color-relief` & Web Worker Slope Shader (`winterStyle.ts`, `slopeShaderCore.ts`, `slopeShader.worker.ts`, `slopeShader.ts`):**
  - Added `buildHillshadePaint()` supporting 4-azimuth SwissTopo `multidirectional` hillshading (`[270, 315, 0, 45]`) by default and seamless `combined` single-sun shading when scrubbing `sunHourLocal`.
  - Added GPU `color-relief` elevation ramp (`alpine-elevation-relief`) sharing `hillshade-dem` (`0` extra tile fetches).
  - Offloaded avalanche slope-angle pixel shading (`27–45+°`) to a lazy 2-worker `slopeShader.worker.ts` pool (`OffscreenCanvas` + transferable `ArrayBuffer`s) with main-thread fallback.
  - Added `FrameSmoothnessMonitor` rolling FPS / ProMotion refresh-rate (`60`/`90`/`120 Hz`) + `detectWebGL2Renderer(gl)` telemetry readout in `MountainDrawer.tsx` and imperative 2D <-> 3D label alignment updates without `map.setStyle()`.
- **Mobile `w320` TopBar Fix (`TopBar.tsx`):**
  - Tightened mobile `< 375px` padding/font (`text-[13px] min-[375px]:text-[16px]`) so **all 8/8 viewports (`w320`–`w1920`) score `100 A`**.
- **GitHub Release `v3.0.1` (`https://github.com/mcaskey/alpinesync/releases/tag/v3.0.1`, CI run `50784168714`):**
  - **Android APK (`AlpineSync-android.apk`):** `2,498,379` bytes, signed release APK, `sha256:b4adb3243e7b72b28614ed9fd9de5527a941e373e0d6d7133e82d94a65510fe8`.
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,742,554` bytes, compiled `arm64` IPA, `sha256:25eb36d4147785ca043a07e96e2ca2fe5a0571252619652cf107552667f57718`.
  - Live `/api/downloads` verified: `"version":"3.0.1"`, `"tag":"v3.0.1"`, `available: true`.
- **Verification (`https://alpinesync.vercel.app` & `v3.0.1`):**
  - `npm run typecheck` (`0` errors), `vitest run` (**20/20** test files, **117/117** tests including `renderingEngineV6.test.ts`), `npm run build` (Cold Hero JS strictly `index-Clx9wy9y.js` + `vendor-maplibre-BvuUdf9V.js`, `maplibre-gl-worker` & `slopeShader.worker` lazy), `audit_components.py` (**30** files, `0` issues).
  - `ui_diff_fidelity.py probe https://alpinesync.vercel.app --mode experience --simplicity calm --eight-widths`: **100 A** (`0` fail, `0` warn) across **all 8/8 viewports (`w320`–`w1920`)**.
  - Live Playwright WebGL2 E2E (`390x844` & `1440x900`): **0 console errors, 0 page errors, 0 HTTP >= 400 responses**, Avalanche Slope toggle `0` errors, visual inspection of `zermatt_3d_mobile_v301.png` & `zermatt_3d_desktop_v301.png` confirmed SwissTopo 3D relief, hypsometric valley-to-summit shading, Gornergratbahn & Matterhorn Gotthard Bahn cog rails/stations, and zero HUD overlap.

---

## Milestone v16: AlpineSync v3.0.2 — Single-RTT 3D Terrain Stack, Zero-Flicker Run Lines & Auto-Updating Mobile SW (`checkpoint/milestone-v302`)
- **Implementation Commit:** `ab15033` (`fix(map,engine): unify 3D terrain into single RTT stack to eliminate run-line flickering & auto-update mobile SW (v3.0.2)`)
- **Root-Cause Fixes (`winterStyle.ts`, `AlpineMapStage.tsx`, `squadRoutesEngine.ts`, `useDeviceCompass.ts`, `renderProfile.ts`):**
  - **Single-RTT Terrain Stack (`rttStackCount === 1`):** Reordered `buildWinterStyle()` into contiguous Block A (all draped `background`/`fill`/`raster`/`color-relief`/`hillshade`/`line` layers) followed by Block B (all non-RTT `fill-extrusion`/`circle`/`symbol` layers), and updated `attachOverlayLayers()` & `syncImperativeLayers()` to insert draped line overlays and `base-buildings-3d` using `findFirstNonRttLayerId(map)`. Eliminated 8–9 pass coplanar terrain mesh Z-fighting and multi-slot FBO thrashing (`rttSlotsPerTile: [[0]]` across all zooms `z=12.65`–`z=14.6+`).
  - **Non-RTT GPS Accuracy Halo:** Added `buildUserAccuracyPointGeoJson()` and replaced draped `user-accuracy-fill` + `user-accuracy-stroke` with non-RTT `circle` layer `user-accuracy-circle` (`circle-pitch-alignment: 'map'`) so 1Hz GPS updates never invalidate Stack 0 RTT textures.
  - **Zero Mid-Gesture DPR Resizes & Calm `HDG` Compass:** Deferred `FrameSmoothnessMonitor` `setPixelRatio()` updates until `350ms` after `moveend` with a 12s cooldown; gated `heading-up` updates with `isUserDraggingRef`, 3.0° deadband, `160ms` interval, and `map.rotateTo(..., { duration: 180 })`; tightened `terrainLod` (`auto: [2.5, 3.1]`, `ultra: [2.1, 3.5]`, `battery: [3.8, 2.2]`).
  - **Clean Ski Run Filtering & Anti-Shimmer Strokes:** Filtered pure non-ski `uses` (`hike`, `sled`, `ice_skate`, `playground` without `downhill`) out of downhill run layers and added subtle `line-blur` (`0.15–0.25`) + fuller low-zoom widths on `osm-runs-*`.
- **Auto-Updating Mobile Service Worker (`client/src/main.tsx`, `client/public/sw.js`):**
  - Bumped `CACHE_VERSION = 'alpinesync-v19'`, added `fetch(request, { cache: 'no-cache' })` for navigations, registered with `{ updateViaCache: 'none' }`, and added `controllerchange` auto-reload (guarded by `hadController`) plus `visibilitychange`/`online` `reg.update()` checks.
- **GitHub Release `v3.0.2` (`https://github.com/mcaskey/alpinesync/releases/tag/v3.0.2`, CI run `50828369024`):**
  - **Android APK (`AlpineSync-android.apk`):** `2,498,379` bytes, signed release APK (`versionCode 19`).
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,743,041` bytes, compiled `arm64` IPA (`CURRENT_PROJECT_VERSION = 19`).
- **Verification (`https://alpinesync.vercel.app` & `v3.0.2`):**
  - `npm test` (**20/20** test files, **120/120** tests), `npm run typecheck` (`0` errors), `npm run build` (`0` errors, Cold Hero `index-*.js` + `vendor-maplibre-*.js`), `audit_components.py` (**30** files, `0` issues).
  - Live Playwright WebGL2 check on `https://alpinesync.vercel.app`: **`rttStackCount: 1`**, `rttSlotsPerTile: [[0]]`, `0` console/page/HTTP errors, `0` mid-gesture `setPixelRatio` calls, and visual inspection of `live_v302.png` + `local_fix_0..3.png` confirmed crisp, rock-solid run lines and upright 3D labels.
  - `ui_diff_fidelity.py probe https://alpinesync.vercel.app --eight-widths`: **100 A** (`w320`, `w375`, `w390`), **94 A** (`w768`–`w1920`), `0` fails across all 8 viewports.

---

## Milestone v17: AlpineSync v3.1.0 / v3.1.1 — Unified Zero-Overlap HUD, On-Slope Elevation/TBT Evolution, Hardened SW Auto-Refresh & Native Release (`checkpoint/milestone-v311`)
- **Implementation Commits:**
  - `e4647cb` (`feat(v3.1.0): add 3D trail elevation profiles & flyover, live auto-advancing TBT, ski cockpit pill, difficulty filter, mobile sun scrubber, tilt presets & snow-line bar`)
  - `1c8b44c` (`fix(hud,sw,ci): unify bottom-left HUD stack, harden SW cache auto-refresh & switch iOS CI to macos-14 (v3.1.1)`)
  - `d93efaf` (`fix(ui,ci): remove desktop TopBar backdrop bridge, ignore pre-tile 0m DEM read & use macos-latest runner`)
- **On-Slope Feature & Wayfind Evolution (`v3.1.0`):**
  - **3D Trail Elevation & Steepness Sparkline + 1-Tap Flyover (`FeatureElevationSparkline.tsx`, `MapInspectCard.tsx`, `AlpineMapStage.tsx`):** 24-point DEM terrain elevation profile (`min/max`, `maxPitchDeg`) plus smooth 8-keyframe 3D trail/lift `flyoverFeatureCoords` tour.
  - **Live Auto-Advancing Turn-by-Turn & Off-Route Recalculate (`client/src/lib/routeProgress.ts`, `TurnByTurnBanner.tsx`):** Live GPS progress bar, remaining distance/ETA, automatic step advancement, and 1-tap `Off route · Recalculate from GPS` (`> 140m`).
  - **Progressive `LiveSkiCockpitPill` + Real DEM Altitude Fusion (`LiveSkiCockpitPill.tsx`, `AlpineMapStage.tsx`, `App.tsx`):** Lazy `0.75 kB` gzip pill (shown only when real GPS is active) fusing real Mapterhorn DEM altitude (`elev > 1` + post-`idle` fallback) when GPS `altitude` is absent, with 1-tap `Log Run`.
  - **Mobile & Desktop Controls (`TopBar.tsx`, `AlpineLegendBar.tsx`, `CompassControl.tsx`, `MountainDrawer.tsx`, `tokens.css`):** Imperative `Trail Difficulty` 4-pill filter (preserving `rttStackCount === 1`), mobile `Sun & Shade` scrubber, `Get Android & iOS Apps` button in `TopBar -> Layers`, `3D Camera Tilt` (`2D`/`35°`/`54°`/`66°`) presets in `CompassControl`, Swiss `Snow-Line & Dry Zone` elevation ruler in `MountainDrawer`, desktop MapLibre `ScaleControl` at `top: 4.9rem; left: 1rem`, `60s` `/api/downloads` cache TTL, and removal of dead fake-data `useRunRecorder.ts`.
- **Zero-Overlap Unified HUD Stack & Cache Hardening (`v3.1.1`):**
  - **Unified Bottom-Left HUD Flex Stack (`App.tsx`, `WalkieTalkieBar.tsx`, `LiveSkiCockpitPill.tsx`, `CopilotLauncherButton.tsx`, `AlpineLegendBar.tsx`, `BottomDock.tsx`):** Consolidated all bottom-left floating pills into `[data-testid="hud-bottom-left-stack"]` above `BottomDock` (`Math.max(Math.ceil(h + 12), 78)` px clearance), eliminating signed-in/GPS/walkie-talkie overlaps across `320px`–`1920px`. Removed desktop `TopBar` outer `hud-glass` backdrop bridge (`max-md:backdrop-blur-md`).
  - **Hardened SW & HTML Cache (`vercel.json`, `client/public/sw.js` `alpinesync-v21`, `client/src/main.tsx`):** Added `Cache-Control: no-cache, no-store, must-revalidate` on `/` and `/index.html`, `{ cache: 'reload' }` on SW `install`, and `SW_UPDATED` client postMessage reload on `activate`.
- **GitHub Release `v3.1.1` (`https://github.com/mcaskey/alpinesync/releases/tag/v3.1.1`, CI run `51442874838` on `macos-latest`):**
  - **Android APK (`AlpineSync-android.apk`):** `2,506,579` bytes, signed R8 release APK (`versionCode 21`, `versionName "3.1.1"`), `sha256:d9f202e46a54fb480cacfcefafe1082c2461178a5abb9a63ac558dc7d181b5de` (`HTTP 302 -> 200`).
  - **iOS IPA (`AlpineSync-ios.ipa`):** `1,753,343` bytes, compiled `arm64` IPA (`CURRENT_PROJECT_VERSION = 21`, `MARKETING_VERSION = 3.1.1`), `sha256:7987eb9607dc4cc28a867ef051bb96763ab012d37c5bce62bbfbb7f70d838ddb` (`HTTP 302 -> 200`).
  - Live `/api/downloads`: verified `"version": "3.1.1"`, `"tag": "v3.1.1"`, `android.published: true`, `ios.published: true`.
- **Verification (`https://alpinesync.vercel.app` & `v3.1.1`):**
  - `npm test`: **21/21** test files, **124/124** tests passing (`v310Features.test.ts` + HUD stack invariants); `npm run typecheck`: `0` errors; `npm run build`: `0` errors, Cold Hero JS strictly `index-*.js` + `vendor-maplibre-*.js`.
  - `audit_components.py client/src`: **32** files, `0` issues; `wiring_guard.py verify`: `PASS` (`0` fail, `0` warn).
  - `ui_diff_fidelity.py probe https://alpinesync.vercel.app --mode experience --simplicity calm --eight-widths`: **100 A (`0` fails, `0` warns) across all 8/8 viewports (`w320`–`w1920`)**.
  - Multi-pill HUD overlap Playwright stress test (`w320`, `w390`, `w1024`, `w1440` with mock GPS active) + live `https://alpinesync.vercel.app` visual verification (`live_v311_mobile.png`, `live_v311_desktop.png`): `0` overlaps, `0` console/page/HTTP errors, real Zermatt DEM elevation (`1,923 m`), and clean transparent desktop TopBar.
