// Static copy of the game page for a private static host (docs/STATIC-HOSTING.md): copies
// exactly the files the local server serves (isServedPath in tools/serve-browser.mjs) into
// dist/ and adds a _headers file with the cross-origin isolation headers. The ROMs, the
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
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { ISOLATION_HEADERS, isServedPath } from './serve-browser.mjs';

const LFS_POINTER = 'version https://git-lfs.github.com/spec/';
// Top-level entries that can hold served files.
const SOURCES = ['index.html', 'src', 'assets'];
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

async function* files(path) {
  const entries = await readdir(path, { withFileTypes: true }).catch(() => null);
  if (!entries) {
    yield path;
    return;
  }
  for (const entry of entries) yield* files(join(path, entry.name));
}

export async function buildWeb(root = process.cwd(), out = resolve(root, 'dist')) {
  await rm(out, { recursive: true, force: true });
  const copied = [];
  for (const source of SOURCES)
    for await (const file of files(resolve(root, source))) {
      const path = '/' + relative(root, file).split(sep).join('/');
      if (!isServedPath(path)) continue;
      const head = (await readFile(file)).subarray(0, LFS_POINTER.length).toString('latin1');
      if (head === LFS_POINTER)
        throw new Error(`${path} is a Git LFS pointer; run git lfs pull before building`);
      const target = join(out, path);
      await mkdir(dirname(target), { recursive: true });
      if (path === '/index.html')
        await writeFile(target, await deliveryPage(root, await readFile(file, 'utf8')));
      else await cp(file, target);
      copied.push(path);
      if (PACKED.test(path)) {
        await writeFile(target + '.gz', gzipSync(await readFile(file), { level: GZIP_LEVEL }));
        copied.push(path + '.gz');
      }
    }
  const headers = Object.entries(ISOLATION_HEADERS)
    .map(([name, value]) => `  ${name}: ${value}`)
    .join('\n');
  await writeFile(join(out, '_headers'), `/*\n${headers}\n`);
  return copied;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const copied = await buildWeb();
  console.log(`dist/: ${copied.length} files and _headers.`);
}
