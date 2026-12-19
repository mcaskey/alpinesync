#!/usr/bin/env node
/**
 * Generates an Apple iOS Configuration Profile (.mobileconfig) that installs
 * AlpineSync as a full-screen 1-tap Home Screen Web Clip with the embedded
 * 180x180 PNG icon.
 *
 * Usage:
 *   node scripts/generate-mobileconfig.mjs [url]
 *   Default URL: https://alpinesync.vercel.app
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const targetUrl = process.argv[2] || "https://alpinesync.vercel.app";
const iconPath = path.join(ROOT, "client", "public", "icons", "icon-180.png");
const outDir = path.join(ROOT, "client", "public", "downloads");
const outPath = path.join(outDir, "AlpineSync-iOS.mobileconfig");

if (!fs.existsSync(iconPath)) {
  console.error(`Missing icon at ${iconPath}. Run scripts/generate-icons.mjs first.`);
  process.exit(1);
}

const iconBase64 = fs.readFileSync(iconPath).toString("base64");
// Wrap base64 at 76 chars per Apple plist convention
const wrappedBase64 = iconBase64.replace(/.{1,76}/g, "$&\n\t\t\t\t").trim();

function escapeXml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const escapedUrl = escapeXml(targetUrl);

const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>PayloadContent</key>
	<array>
		<dict>
			<key>FullScreen</key>
			<true/>
			<key>Icon</key>
			<data>
				${wrappedBase64}
			</data>
			<key>IgnoreManifestScope</key>
			<false/>
			<key>IsRemovable</key>
			<true/>
			<key>Label</key>
			<string>AlpineSync</string>
			<key>PayloadDescription</key>
			<string>Installs AlpineSync as a full-screen Home Screen app</string>
			<key>PayloadDisplayName</key>
			<string>AlpineSync Web Clip</string>
			<key>PayloadIdentifier</key>
			<string>dev.alpinesync.app.webclip</string>
			<key>PayloadType</key>
			<string>com.apple.webClip.managed</string>
			<key>PayloadUUID</key>
			<string>A1B2C3D4-E5F6-47A8-9B0C-1D2E3F4A5B6C</string>
			<key>PayloadVersion</key>
			<integer>1</integer>
			<key>Precomposed</key>
			<true/>
			<key>URL</key>
			<string>${escapedUrl}</string>
		</dict>
	</array>
	<key>PayloadDescription</key>
	<string>1-tap installation profile for AlpineSync offline mountain navigation.</string>
	<key>PayloadDisplayName</key>
	<string>AlpineSync</string>
	<key>PayloadIdentifier</key>
	<string>dev.alpinesync.app.profile</string>
	<key>PayloadOrganization</key>
	<string>AlpineSync</string>
	<key>PayloadRemovalDisallowed</key>
	<false/>
	<key>PayloadType</key>
	<string>Configuration</string>
	<key>PayloadUUID</key>
	<string>F1E2D3C4-B5A6-4987-8654-3210FEDCBA98</string>
	<key>PayloadVersion</key>
	<integer>1</integer>
</dict>
</plist>
`;

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outPath, plist, "utf8");
console.log(`Generated ${path.relative(ROOT, outPath)} -> ${targetUrl}`);
