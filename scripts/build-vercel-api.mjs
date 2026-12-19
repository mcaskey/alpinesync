import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const entryPoint = path.join(rootDir, 'server', 'src', 'vercelHandler.ts');
const outfile = path.join(rootDir, 'api', 'index.mjs');

fs.mkdirSync(path.dirname(outfile), { recursive: true });

await build({
  entryPoints: [entryPoint],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['node:sqlite'],
  banner: {
    js: "import { createRequire as __alpinesyncCreateRequire } from 'node:module'; const require = __alpinesyncCreateRequire(import.meta.url);",
  },
  logLevel: 'info',
});
