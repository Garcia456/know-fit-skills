import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, '..');
const distDir = resolve(pkgRoot, 'dist');
const hostOutfile = resolve(distDir, 'host', 'index.js');
const clientOutfile = resolve(distDir, 'client.js');

if (process.argv.includes('--clean')) {
  rmSync(distDir, { recursive: true, force: true });
  process.exit(0);
}

const ifNeeded = process.argv.includes('--if-needed');

if (ifNeeded && existsSync(hostOutfile) && existsSync(clientOutfile)) {
  process.exit(0);
}

const manifest = JSON.parse(readFileSync(resolve(pkgRoot, 'package.json'), 'utf8'));
const packageId = String(manifest.name);

const require = createRequire(import.meta.url);
let yamlAlias = {};
try {
  const coreRequire = createRequire(resolve(pkgRoot, '..', 'core', 'package.json'));
  const yamlPkg = coreRequire.resolve('yaml/package.json');
  yamlAlias = { yaml: resolve(dirname(yamlPkg), 'browser', 'index.js') };
} catch {
  try {
    const yamlPkg = require.resolve('yaml/package.json');
    yamlAlias = { yaml: resolve(dirname(yamlPkg), 'browser', 'index.js') };
  } catch {
    yamlAlias = {};
  }
}

const coreDistEntry = resolve(pkgRoot, '..', 'core', 'dist', 'index.js');
const coreSrcEntry = resolve(pkgRoot, '..', 'core', 'src', 'index.ts');
const hostAlias = {
  ...yamlAlias,
  ...(!existsSync(coreDistEntry) && existsSync(coreSrcEntry)
    ? { '@know-fit/core': coreSrcEntry }
    : {}),
};

mkdirSync(dirname(hostOutfile), { recursive: true });
mkdirSync(dirname(clientOutfile), { recursive: true });
rmSync(resolve(pkgRoot, 'dist', 'client.js.map'), { force: true });

await build({
  entryPoints: [resolve(pkgRoot, 'src', 'host', 'index.ts')],
  outfile: hostOutfile,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  alias: hostAlias,
  external: [
    '@deepseek-ai/cordis',
    '@deepseek-ai/dsh-tools',
    '@deepseek-ai/dsh-system-prompt',
    '@deepseek-ai/dsh-host-webserver',
  ],
});

const rawCssPath = resolve(pkgRoot, 'src', 'client', 'styles.css');
let stylesheetMeta = '';
if (existsSync(rawCssPath)) {
  const rawCss = readFileSync(rawCssPath, 'utf8');
  const minifiedCss = await transform(rawCss, { loader: 'css', minify: true });
  stylesheetMeta = `, meta: () => ({ stylesheets: { "client/styles.css": { text: () => ${JSON.stringify(minifiedCss.code)} } } })`;
}

const CLIENT_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  'zod',
  '@tanstack/react-virtual',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-dockkit',
];

await build({
  entryPoints: [resolve(pkgRoot, 'src', 'client', 'index.tsx')],
  outfile: clientOutfile,
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  format: 'cjs',
  jsx: 'automatic',
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  external: CLIENT_EXTERNALS,
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV ?? 'production'),
    'import.meta.env.MODE': JSON.stringify(process.env.NODE_ENV ?? 'production'),
    'import.meta.env': JSON.stringify({ MODE: process.env.NODE_ENV ?? 'production' }),
  },
  banner: {
    js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(packageId)}, factory: (require) => {\nvar module = { exports: {} };\nvar exports = module.exports;`,
  },
  footer: {
    js: `return module.exports; }${stylesheetMeta} });`,
  },
});
