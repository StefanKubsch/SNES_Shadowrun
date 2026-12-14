// Static-build delivery: gzip copies of package BMPs, their reader path and the
// module preload list in dist/index.html (tools/build-web.mjs, docs/STATIC-HOSTING.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ASSET_ENCODING_META, buildWeb, staticImportGraph } from './build-web.mjs';
import { createAssetReader } from '../src/browser/asset-reader.mjs';
import { testTempDir } from './temp-dir.mjs';
import { TRIBUTE_MAIN_THEME } from '../src/browser/tribute-tracks.mjs';

const BOOT = '<script type="module" src="./src/browser/boot.mjs"></script>';

test('the static build packs BMPs and preloads the start module graph', async (t) => {
  const root = await testTempDir(t, 'snes-build-delivery-'),
    out = join(root, 'dist');
  await mkdir(join(root, 'src/browser'), { recursive: true });
  await mkdir(join(root, 'src/data'), { recursive: true });
  await mkdir(join(root, 'assets'), { recursive: true });
  const page = `<!doctype html>\n  <link rel="modulepreload" href="./src/browser/boot.mjs" />\n  ${BOOT}\n`;
  await writeFile(join(root, 'index.html'), page);
  await writeFile(join(root, 'src/browser/boot.mjs'), 'export {};');
  await writeFile(
    join(root, 'src/browser/start.mjs'),
    "import { a } from './a.mjs';\nimport {\n  b,\n} from '../data/b.mjs';\nimport('./lazy.mjs');\n",
  );
  await writeFile(
    join(root, 'src/browser/a.mjs'),
    "export * from '../data/b.mjs';\nexport const a = 1;",
  );
  await writeFile(join(root, 'src/data/b.mjs'), 'export const b = 2;');
  await writeFile(join(root, 'src/browser/lazy.mjs'), 'export {};');
  const bmp = Buffer.alloc(4096, 7);
  await writeFile(join(root, 'assets/vm-font.bmp'), bmp);

  assert.deepEqual(await staticImportGraph(root, 'src/browser/start.mjs'), [
    'src/browser/start.mjs',
    'src/browser/a.mjs',
    'src/data/b.mjs',
  ]);
  const copied = await buildWeb(root, out);
  assert.ok(copied.includes('/assets/vm-font.bmp.gz'));
  assert.deepEqual(gunzipSync(await readFile(join(out, 'assets/vm-font.bmp.gz'))), bmp);
  const built = await readFile(join(out, 'index.html'), 'utf8');
  assert.ok(built.includes(ASSET_ENCODING_META));
  for (const file of ['src/browser/start.mjs', 'src/browser/a.mjs', 'src/data/b.mjs'])
    assert.ok(built.includes(`<link rel="modulepreload" href="./${file}" />`), file);
  assert.ok(!built.includes('lazy.mjs'), 'dynamic imports are not preloaded');
  assert.equal(built.split('href="./src/browser/boot.mjs"').length, 2, 'no duplicate preload');
  assert.ok(built.indexOf('start.mjs') < built.indexOf(BOOT), 'preloads precede the boot script');
});

test('pages without the game boot script are copied unchanged', async (t) => {
  const root = await testTempDir(t, 'snes-build-plain-');
  await writeFile(join(root, 'index.html'), 'plain page');
  await buildWeb(root, join(root, 'dist'));
  assert.equal(await readFile(join(root, 'dist/index.html'), 'utf8'), 'plain page');
});

test('production uses the original audio adapters and excludes directly requestable preview content', async (t) => {
  const root = await testTempDir(t, 'snes-web-editions-');
  const preview = join(root, 'dist/preview'),
    production = join(root, 'dist/production');
  const track = `/assets/tribute/${TRIBUTE_MAIN_THEME.file}`;
  const adapters = ['soundtrack-ui.mjs', 'soundtrack-mix.mjs', 'soundtrack-session.mjs'];
  const previewFiles = [
    track,
    '/src/browser/tribute-player.mjs',
    '/src/browser/tribute.css',
    '/src/apu/soundtrack-apu.mjs',
  ];
  const fixture = {
    '/index.html':
      '<p>Marshall Parker</p>\n<!-- preview-only -->\n<p>Julian Daniels</p>\n<!-- /preview-only -->\n' +
      BOOT,
    '/src/browser/boot.mjs': 'export {};',
    '/src/browser/start.mjs': "import './soundtrack-ui.mjs';",
    ...Object.fromEntries(
      adapters.map((name) => [`/src/browser/${name}`, "import './tribute-player.mjs';"]),
    ),
    ...Object.fromEntries(previewFiles.map((name) => [name, 'Preview fixture'])),
  };
  for (const [name, content] of Object.entries(fixture)) {
    await mkdir(join(root, name, '..'), { recursive: true });
    await writeFile(join(root, name), content);
  }
  const previewCopy = await buildWeb(root, preview, 'preview');
  const productionCopy = await buildWeb(root, production);
  assert.match(await readFile(join(preview, 'index.html'), 'utf8'), /Julian Daniels/);
  const page = await readFile(join(production, 'index.html'), 'utf8');
  assert.match(page, /Marshall Parker/);
  assert.doesNotMatch(page, /Julian Daniels|tribute-player\.mjs|preview-only/);
  for (const name of previewFiles) {
    assert.ok(previewCopy.includes(name), name);
    assert.ok(!productionCopy.includes(name), name);
    await assert.rejects(readFile(join(production, name)), { code: 'ENOENT' });
  }
  for (const name of adapters) {
    const adapter = await readFile(join(production, 'src/browser', name), 'utf8');
    assert.doesNotMatch(adapter, /tribute/i);
  }
  await assert.rejects(buildWeb(root, production, 'typo'), /Unknown web edition/);
});

test('the asset reader inflates packed BMPs and accepts host-decoded responses', async () => {
  const bytes = new Uint8Array([66, 77, 1, 2, 3, 4]);
  const requested = [];
  const reader = (encoded) =>
    createAssetReader(
      new URL('https://example.test/assets/'),
      async (url) => {
        requested.push(url.pathname);
        return { ok: true, arrayBuffer: async () => encoded };
      },
      { gzipBmp: true },
    );
  assert.deepEqual(await reader(gzipSync(bytes)).read('vm-font.bmp'), bytes);
  assert.deepEqual(await reader(bytes).read('vm-font.bmp'), bytes);
  assert.deepEqual(requested, ['/assets/vm-font.bmp.gz', '/assets/vm-font.bmp.gz']);
  const plain = createAssetReader(new URL('https://example.test/assets/'), async (url) => {
    requested.push(url.pathname);
    return { ok: true, arrayBuffer: async () => bytes };
  });
  await plain.read('vm-font.bmp');
  assert.equal(requested.at(-1), '/assets/vm-font.bmp');
});
