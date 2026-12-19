# DESIGN.md — AlpineSync ("Alpine Snowpack & Swiss Wayfind")

## 1. Surface Mode & Calm `4 +- 1` Architecture
- **Surface Mode:** `Experience` (`>= 80%` living winter 2D/3D map stage from `(0, 0)`) + Calm `4 +- 1` HUD Simplicity.
- **Calm Viewport 1 Budget:**
  - Exactly `4` top-level nav pillars: `Map`, `Route`, `Group`, `Mountain`.
  - `<= 4` visual chunks on initial load (Map Stage, Compact Top Bar, Optional Alert Pill, 4-Pillar Bottom Dock).
  - `<= 80` visible words on initial hero viewport.
  - Progressive disclosure drawers/sheets for all secondary details.

## 2. 3-Tier Design Token Contract (60-30-10 Chromatic Restraint)
### Daylight Glare Mode (Default)
- `--color-bg-canvas`: `#F4F5F7` (60% dominant snowpack architectural canvas)
- `--color-bg-surface`: `#E9ECF0` (30% secondary tonal surface)
- `--color-bg-elevated`: `#FFFFFF` (floating HUD plates & drawers)
- `--color-ink-primary`: `#101418`
- `--color-ink-muted`: `#4A525C`
- `--color-border-whisper`: `oklch(0 0 0 / 0.10)`
- `--color-control-selected-bg`: `#101418` (Achromatic selected state for ALL active nav tabs, filter pills, segmented controls)
- `--color-control-selected-fg`: `#F4F6F9`
- `--color-action-primary-bg`: `#1D5FA8` (Swiss Alpine Cobalt — strictly `<= 2%` viewport pixels, reserved for 1 primary CTA & active route trace)
- `--color-action-primary-fg`: `#FFFFFF`

### Storm Night Mode (`data-theme="dark"`)
- `--color-bg-canvas`: `#0F1318`
- `--color-bg-surface`: `#171C23`
- `--color-bg-elevated`: `#1E252F`
- `--color-ink-primary`: `#F4F6F9`
- `--color-ink-muted`: `#9BA5B4`
- `--color-border-whisper`: `oklch(1 0 0 / 0.10)`
- `--color-control-selected-bg`: `#F4F6F9`
- `--color-control-selected-fg`: `#101418`
- `--color-action-primary-bg`: `#4A8FE7`
- `--color-action-primary-fg`: `#0F1318`

### Semantic Alpine Piste & Ops Swatches (Compact dots, map lines, and queue badges only)
- Piste Green: `#1F7A4C`
- Piste Blue: `#1D5FA8`
- Piste Red: `#C8352B`
- Piste Black: `#141618`
- Piste Yellow / Itinerary: `#B8860B`
- Queue `<5m` / Open: `#1F7A4C`
- Queue `10m` / Caution: `#B4690E`
- Queue `20m+` / Wind Hold / SOS: `#B91C1C`

## 3. Typography
- **Display / Station Signs:** `Barlow Condensed` (600/700, uniform weight & ink color; zero split-styled italic/colored gimmick words).
- **UI Body:** `Plus Jakarta Sans` (400/500/600).
- **Numeric / Wayfind Coordinates & ETAs:** `Chivo Mono` with `font-variant-numeric: tabular-nums`.

## 4. Ergonomics & Modern Web Standards
- Minimum `48x48px` gloved touch targets (`--target-size: 48px`).
- Native `<dialog>` + `showModal()` with `overscroll-behavior: contain` for SOS and confirmations.
- `color-scheme: light dark`, `env(safe-area-inset-*)`, `text-wrap: balance` on headings, `text-wrap: pretty` on body copy.
- **Anti-Slop Bans:** Zero `border-l-2`/`border-l-4` on rounded cards, zero `transition-all`, zero neon accents on tabs/pills, zero prompt jargon (`Telemetry`, `Protocol`, `Studio`, `Cinema`, `Spec`, `//`, `->`).
