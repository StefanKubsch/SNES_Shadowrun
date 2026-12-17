// Static copy of the game page for a private static host (docs/STATIC-HOSTING.md): copies
// the files allowed by the local server (isServedPath in tools/serve-browser.mjs) into
// the chosen edition's directory and adds the cross-origin isolation headers. The ROMs, the
// manuals and every other repository file stay out. Git LFS pointer files are refused, so a
// checkout without LFS content fails instead of deploying a broken game.
//
// Two delivery optimizations apply to dist/ only (docs/STATIC-HOSTING.md):
// - Cloudflare does not compress image/bmp, so each package BMP also gets a
//   gzip copy. dist/index.html announces it with an asset-encoding meta tag and
//   the asset reader fetches and inflates the .gz files.
// - dist/index.html preloads the whole static import graph of start.mjs, so
//   the browser fetches all modules in parallel instead of import level by level.
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { ISOLATION_HEADERS, isServedPath } from './serve-browser.mjs';

const LFS_POINTER = 'version https://git-lfs.github.com/spec/';
// Top-level entries that can hold served files.
export const SOURCES = ['index.html', 'src', 'assets'];
const EDITIONS = ['production', 'preview'];
export const PREVIEW_ONLY =
  /^\/(?:assets\/tribute\/|src\/browser\/tribute[-.]|src\/browser\/soundtrack-player\.mjs$)/;
const PREVIEW_HTML =
  /^[ \t]*<!-- preview-only -->\r?\n[\s\S]*?^[ \t]*<!-- \/preview-only -->\r?\n/gm;
const SOUNDTRACK_MODULES = new Set(['soundtrack-ui.mjs', 'soundtrack-session.mjs']);
// Package BMPs that get a gzip copy, and the strongest gzip level.
const PACKED = /^\/assets\/vm-[a-z0-9-]+\.bmp$/;
const GZIP_LEVEL = 9;
export const ASSET_ENCODING_META = '<meta name="asset-encoding" content="bmp-gzip" />';
// The page's boot script marks a real game page; test pages stay unchanged.
const BOOT_SCRIPT = '<script type="module" src="./src/browser/boot.mjs"></script>';
const ENTRY_MODULE = 'src/browser/start.mjs';
const STATIC_IMPORT = /(?:^|[;\n])\s*(?:import|export)\s+(?:[^'"]*?\sfrom\s*)?['"](\.[^'"]+)['"]/g;

// Relative static imports reachable from an entry module, in discovery order.
export async function staticImportGraph(root, entry) {
  const seen = new Set([entry]),
    order = [entry];
  for (let i = 0; i < order.length; i++) {
    const file = order[i],
      source = await readFile(join(root, file), 'utf8');
    for (const [, specifier] of source.matchAll(STATIC_IMPORT)) {
      const target = relative(root, resolve(root, dirname(file), specifier))
        .split(sep)
        .join('/');
      if (!seen.has(target)) {
        seen.add(target);
        order.push(target);
      }
    }
  }
  return order;
}

// Announce packed assets and preload the entry graph after the page's own preloads.
async function deliveryPage(root, page) {
  // Only a game page with its entry module gets the delivery additions.
  if (!page.includes(BOOT_SCRIPT) || !existsSync(join(root, ENTRY_MODULE))) return page;
  const graph = await staticImportGraph(root, ENTRY_MODULE),
    links = graph
      .filter((file) => !page.includes(`href="./${file}"`))
      .map((file) => `  <link rel="modulepreload" href="./${file}" />`);
  return page.replace(
    BOOT_SCRIPT,
    [`${ASSET_ENCODING_META}`, ...links.map((link) => link.trim()), BOOT_SCRIPT].join('\n  '),
  );
}

// The file an edition ships for a served path: production replaces the soundtrack
// modules with stubs of its own.
export function editionSource(file, path, production) {
  const browserModule = path.slice('/src/browser/'.length);
  return production && path.startsWith('/src/browser/') && SOUNDTRACK_MODULES.has(browserModule)
    ? fileURLToPath(new URL(`./web-production/${browserModule}`, import.meta.url))
    : file;
}

export async function* files(path) {
  const entries = await readdir(path, { withFileTypes: true }).catch(() => null);
  if (!entries) {
    yield path;
    return;
  }
  for (const entry of entries) yield* files(join(path, entry.name));
}

export async function buildWeb(root = process.cwd(), out, edition = 'production') {
  if (!EDITIONS.includes(edition)) throw new Error(`Unknown web edition: ${edition}`);
  out ??= resolve(root, 'dist', edition);
  const production = edition === 'production';
  await rm(out, { recursive: true, force: true });
  const copied = [];
  for (const source of SOURCES)
    for await (const file of files(resolve(root, source))) {
      const path = '/' + relative(root, file).split(sep).join('/');
      if (!isServedPath(path) || (production && PREVIEW_ONLY.test(path))) continue;
      const head = (await readFile(file)).subarray(0, LFS_POINTER.length).toString('latin1');
      if (head === LFS_POINTER)
        throw new Error(`${path} is a Git LFS pointer; run git lfs pull before building`);
      const target = join(out, path);
      await mkdir(dirname(target), { recursive: true });
      await cp(editionSource(file, path, production), target);
      copied.push(path);
      if (PACKED.test(path)) {
        await writeFile(target + '.gz', gzipSync(await readFile(file), { level: GZIP_LEVEL }));
        copied.push(path + '.gz');
      }
    }
  const index = join(out, 'index.html');
  let page = await readFile(index, 'utf8');
  if (production) {
    page = page.replace(PREVIEW_HTML, '');
    if (page.includes('<!-- preview-only -->') || page.includes('<!-- /preview-only -->'))
      throw new Error('Invalid preview-only HTML block.');
  }
  await writeFile(index, await deliveryPage(out, page));
  const headers = Object.entries(ISOLATION_HEADERS)
    .map(([name, value]) => `  ${name}: ${value}`)
    .join('\n');
  await writeFile(join(out, '_headers'), `/*\n${headers}\n`);
  return copied;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const edition = process.argv[2] ?? 'production';
  const copied = await buildWeb(process.cwd(), undefined, edition);
  console.log(`dist/${edition}/: ${copied.length} files and _headers.`);
}
