#!/usr/bin/env node
/**
 * Generates Swiss Alpine Cobalt (#1D5FA8 + #0B1220) PNG app icons for
 * AlpineSync PWA, iOS .mobileconfig, iOS AppIcon, and Android mipmaps.
 *
 * Uses ImageMagick (`magick`) to rasterize a crisp 1024x1024 SVG master
 * into `client/public/icons/`:
 *   - icon-180.png
 *   - icon-192.png
 *   - icon-512.png
 *   - icon-1024.png
 *   - icon-maskable-512.png
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ICONS_DIR = path.join(ROOT, "client", "public", "icons");

fs.mkdirSync(ICONS_DIR, { recursive: true });

// Standard full-bleed square SVG (safe for iOS AppIcon, Android, and PWA `any`)
const STANDARD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0B1220"/>
      <stop offset="100%" stop-color="#111D35"/>
    </linearGradient>
    <linearGradient id="peak" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2874C7"/>
      <stop offset="100%" stop-color="#1D5FA8"/>
    </linearGradient>
    <linearGradient id="ridge" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#164A85"/>
      <stop offset="100%" stop-color="#0F3561"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <!-- Subtle alpine horizon glow -->
  <circle cx="712" cy="272" r="140" fill="#38BDF8" fill-opacity="0.12"/>
  <!-- Secondary ridge -->
  <path d="M460 784 L688 392 L864 784 Z" fill="url(#ridge)"/>
  <!-- Primary Swiss Alpine Cobalt peak -->
  <path d="M160 784 L432 288 L640 652 L540 784 Z" fill="url(#peak)"/>
  <!-- Crisp snowcap -->
  <path d="M432 288 L520 442 L456 410 L432 444 L398 412 L344 442 Z" fill="#F8FAFC"/>
  <!-- Secondary snowcap -->
  <path d="M688 392 L744 494 L696 474 L652 496 L632 488 Z" fill="#E2E8F0"/>
  <!-- Live telemetry beacon -->
  <circle cx="712" cy="272" r="56" fill="#38BDF8"/>
  <circle cx="712" cy="272" r="24" fill="#F8FAFC"/>
</svg>`;

// Maskable icon SVG: artwork scaled to inner 72% safe zone on solid #0B1220
const MASKABLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" fill="#0B1220"/>
  <g transform="translate(143.36, 143.36) scale(0.72)">
    <circle cx="712" cy="272" r="140" fill="#38BDF8" fill-opacity="0.14"/>
    <path d="M460 784 L688 392 L864 784 Z" fill="#164A85"/>
    <path d="M160 784 L432 288 L640 652 L540 784 Z" fill="#1D5FA8"/>
    <path d="M432 288 L520 442 L456 410 L432 444 L398 412 L344 442 Z" fill="#F8FAFC"/>
    <path d="M688 392 L744 494 L696 474 L652 496 L632 488 Z" fill="#E2E8F0"/>
    <circle cx="712" cy="272" r="56" fill="#38BDF8"/>
    <circle cx="712" cy="272" r="24" fill="#F8FAFC"/>
  </g>
</svg>`;

const tmpStandardSvg = path.join(ICONS_DIR, ".tmp-standard.svg");
const tmpMaskableSvg = path.join(ICONS_DIR, ".tmp-maskable.svg");

fs.writeFileSync(tmpStandardSvg, STANDARD_SVG, "utf8");
fs.writeFileSync(tmpMaskableSvg, MASKABLE_SVG, "utf8");

function renderPng(svgPath, size, outName) {
  const outPath = path.join(ICONS_DIR, outName);
  execFileSync(
    "magick",
    [
      "-background",
      "#0B1220",
      "-density",
      "300",
      svgPath,
      "-resize",
      `${size}x${size}`,
      "-alpha",
      "remove",
      "-alpha",
      "off",
      `PNG32:${outPath}`,
    ],
    { stdio: "inherit" }
  );
  console.log(`Generated ${path.relative(ROOT, outPath)} (${size}x${size})`);
}

try {
  renderPng(tmpStandardSvg, 180, "icon-180.png");
  renderPng(tmpStandardSvg, 192, "icon-192.png");
  renderPng(tmpStandardSvg, 512, "icon-512.png");
  renderPng(tmpStandardSvg, 1024, "icon-1024.png");
  renderPng(tmpMaskableSvg, 512, "icon-maskable-512.png");
} finally {
  fs.rmSync(tmpStandardSvg, { force: true });
  fs.rmSync(tmpMaskableSvg, { force: true });
}
