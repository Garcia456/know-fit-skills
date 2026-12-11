import { chmodSync, copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, '..');
const repoRoot = resolve(pkgRoot, '..', '..');
const outfile = resolve(repoRoot, 'dist', 'knowfit.mjs');
const skillTargets = [
  resolve(repoRoot, 'skills', 'know-fit', 'scripts', 'knowfit.mjs'),
  resolve(repoRoot, 'skills', 'know-fit-review', 'scripts', 'knowfit.mjs'),
];
const require = createRequire(import.meta.url);
const yamlEsmEntry = resolve(dirname(require.resolve('yaml/package.json')), 'browser', 'index.js');

mkdirSync(dirname(outfile), { recursive: true });

await build({
  entryPoints: [resolve(pkgRoot, 'src', 'cli', 'main.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  alias: {
    yaml: yamlEsmEntry,
  },
  banner: {
    js: '#!/usr/bin/env node',
  },
});

if (process.platform !== 'win32') {
  chmodSync(outfile, 0o755);
}

for (const target of skillTargets) {
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(outfile, target);
  if (process.platform !== 'win32') {
    chmodSync(target, 0o755);
  }
}
