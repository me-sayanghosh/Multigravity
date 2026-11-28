import esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');

const sharedOptions = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  sourcemap: true,
  external: ['electron', 'better-sqlite3'],
};

await Promise.all([
  esbuild.build({
    ...sharedOptions,
    entryPoints: [path.join(desktopDir, 'electron', 'main.ts')],
    outfile: path.join(desktopDir, 'dist-electron', 'main.cjs'),
  }),
  esbuild.build({
    ...sharedOptions,
    entryPoints: [path.join(desktopDir, 'electron', 'preload.ts')],
    outfile: path.join(desktopDir, 'dist-electron', 'preload.cjs'),
  }),
]);
