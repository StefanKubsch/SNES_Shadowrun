import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  copyFile,
  rm,
  appendFile,
  readdir,
} from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { verifyArtifactPasses, runLogged } from './verify-release.mjs';
import { createReleaseCache } from './release-cache.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'snes-cache-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const d of ['tools', 'analysis', 'assets', 'docs', 'data', 'logs'])
    await mkdir(join(root, d));
  for (const f of ['track-inputs.mjs', 'release-cache.mjs'])
    await copyFile(join(import.meta.dirname, f), join(root, 'tools', f));
  return root;
}
const generator = ['probe:render-test', 'node tools/gen.mjs'];
async function pass(root, { full = false, gen = [generator] } = {}) {
  const cache = await createReleaseCache({
      root,
      trackDir: await mkdtemp(join(root, 'logs', 'track-')),
      full,
    }),
    stats = {};
  await verifyArtifactPasses({
    root,
    generators: gen,
    logDir: join(root, 'logs'),
    announce: () => {},
    cache,
    stats,
  });
  return stats;
}

test('Generators rerun only after input, module, listing, existence or output changes', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, 'data/input.txt'), 'a');
  await writeFile(join(root, 'tools/helper.mjs'), 'export const h="1";');
  await writeFile(
    join(root, 'tools/gen.mjs'),
    `import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {h} from './helper.mjs';
const opt=existsSync('data/optional.txt');
writeFileSync('analysis/render-test.json',readFileSync('data/input.txt','utf8')+h+readdirSync('data').length+opt);`,
  );
  const runs = async () => (await pass(root)).executed;
  assert.equal(await runs(), 1);
  assert.equal(await runs(), 0);
  await writeFile(join(root, 'data/input.txt'), 'b');
  assert.equal(await runs(), 1);
  assert.equal(await runs(), 0);
  await writeFile(join(root, 'tools/helper.mjs'), 'export const h="2";');
  assert.equal(await runs(), 1);
  await writeFile(join(root, 'data/optional.txt'), '');
  assert.equal(await runs(), 1);
  await writeFile(join(root, 'data/extra.txt'), '');
  assert.equal(await runs(), 1);
  await writeFile(join(root, 'analysis/render-test.json'), 'tampered');
  assert.equal(await runs(), 1);
  assert.notEqual(await readFile(join(root, 'analysis/render-test.json'), 'utf8'), 'tampered');
  await rm(join(root, 'analysis/render-test.json'));
  assert.equal(await runs(), 1);
  assert.equal(await runs(), 0);
  assert.equal((await pass(root, { full: true })).executed, 1);
  await appendFile(join(root, 'tools/track-inputs.mjs'), '\n// Salt\n');
  assert.equal(await runs(), 1);
});

test('Subprocesses prevent caching; nondeterministic outputs still fail', async (t) => {
  const root = await fixture(t);
  await writeFile(
    join(root, 'tools/gen.mjs'),
    `import {spawnSync} from 'node:child_process';import {writeFileSync} from 'node:fs';
spawnSync('git',['--version']);writeFileSync('analysis/render-test.json','x');`,
  );
  const first = await pass(root);
  assert.match(first.uncacheable['probe:render-test'], /^subprocess:git/);
  assert.equal((await pass(root)).executed, 1);
  await writeFile(
    join(root, 'tools/gen.mjs'),
    `import {readFileSync,writeFileSync,existsSync} from 'node:fs';
const n=existsSync('count')?Number(readFileSync('count','utf8'))+1:1;writeFileSync('count',String(n));writeFileSync('analysis/render-test.json',String(n));`,
  );
  await assert.rejects(() => pass(root), /Non-reproducible artifacts: analysis\/render-test.json/);
});

test('Test input changes invalidate; repository writes and missing records are not cached', async (t) => {
  const root = await fixture(t),
    trackDir = join(root, 'logs', 'track');
  await writeFile(join(root, 'data/input.txt'), '1');
  await writeFile(
    join(root, 'tools/a.test.mjs'),
    `import test from 'node:test';import {readFileSync} from 'node:fs';test('a',()=>readFileSync('data/input.txt'));`,
  );
  await writeFile(
    join(root, 'tools/w.test.mjs'),
    `import test from 'node:test';import {writeFileSync} from 'node:fs';test('w',()=>writeFileSync('data/out.txt','x'));`,
  );
  const cache = await createReleaseCache({ root, trackDir });
  await runLogged(process.execPath, ['--test', 'tools/a.test.mjs', 'tools/w.test.mjs'], {
    root,
    logPath: join(root, 'logs', 't.log'),
    env: cache.env(),
  });
  assert.equal(await cache.store('tests', 'tools/a.test.mjs', { allowWrites: false }), null);
  assert.equal(
    await cache.store('tests', 'tools/w.test.mjs', { allowWrites: false }),
    'repo-writes',
  );
  assert.equal(
    await cache.store('tests', 'tools/missing.test.mjs', { allowWrites: false }),
    'no-record',
  );
  const fresh = await createReleaseCache({ root, trackDir });
  assert.equal(await fresh.valid('tests', 'tools/a.test.mjs'), true);
  assert.equal(await fresh.valid('tests', 'tools/w.test.mjs'), false);
  await writeFile(join(root, 'data/input.txt'), '2');
  fresh.changed();
  assert.equal(await fresh.valid('tests', 'tools/a.test.mjs'), false);
  await writeFile(join(root, 'data/input.txt'), '1');
  fresh.changed();
  assert.equal(await fresh.valid('tests', 'tools/a.test.mjs'), true);
  await writeFile(join(root, 'tools/a.test.mjs'), `import test from 'node:test';test('a',()=>{});`);
  fresh.changed();
  assert.equal(await fresh.valid('tests', 'tools/a.test.mjs'), false);
});

test('Recording preserves promisify(execFile) stdout and stderr', async (t) => {
  const root = await fixture(t),
    trackDir = join(root, 'logs', 'track');
  await writeFile(
    join(root, 'tools/p.mjs'),
    `import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {writeFileSync} from 'node:fs';
const r=await promisify(execFile)(process.execPath,['-e','console.log(1);console.error(2)']);writeFileSync('data/r.json',JSON.stringify(r));`,
  );
  const cache = await createReleaseCache({ root, trackDir });
  await runLogged(process.execPath, ['tools/p.mjs'], {
    root,
    logPath: join(root, 'logs', 'p.log'),
    env: cache.env('p'),
  });
  const r = JSON.parse(await readFile(join(root, 'data/r.json'), 'utf8'));
  assert.equal(r.stdout.trim(), '1');
  assert.equal(r.stderr.trim(), '2');
});

test('Deterministic tools are cacheable; executable and companion changes invalidate', async (t) => {
  const root = await fixture(t),
    trackDir = join(root, 'logs', 'track'),
    tool = await mkdtemp(join(tmpdir(), 'snes-tool-'));
  t.after(() => rm(tool, { recursive: true, force: true }));
  const exe = join(tool, 'Mesen.exe');
  await copyFile(process.execPath, exe);
  await writeFile(join(tool, 'settings.json'), '{}');
  await writeFile(join(root, 'data/rom.smc'), 'rom');
  await writeFile(join(root, 'data/noop.js'), '');
  await writeFile(
    join(root, 'tools/m.test.mjs'),
    `import test from 'node:test';import {spawnSync} from 'node:child_process';
test('m',()=>{const r=spawnSync(${JSON.stringify(exe)},['data/noop.js','data/rom.smc','--flag'],{env:{}});if(r.status!==0)throw Error('tool');});`,
  );
  const run = async () => {
    const cache = await createReleaseCache({ root, trackDir });
    await cache.clearRecords('tools/m.test.mjs');
    await runLogged(process.execPath, ['--test', 'tools/m.test.mjs'], {
      root,
      logPath: join(root, 'logs', 'm.log'),
      env: cache.env(),
    });
    return cache.store('tests', 'tools/m.test.mjs', { allowWrites: false });
  };
  const valid = async () =>
    (await createReleaseCache({ root, trackDir })).valid('tests', 'tools/m.test.mjs');
  assert.equal(await run(), null);
  assert.equal(await valid(), true);
  await writeFile(join(root, 'data/rom.smc'), 'rom2');
  assert.equal(await valid(), false);
  assert.equal(await run(), null);
  await writeFile(join(tool, 'settings.json'), '{"x":1}');
  assert.equal(await valid(), false);
  assert.equal(await run(), null);
  await writeFile(join(tool, 'MesenCore.dll'), 'core');
  assert.equal(await valid(), false);
  assert.equal(await run(), null);
  assert.equal(await valid(), true);
  await appendFile(exe, 'x');
  assert.equal(await valid(), false);
});

test('Pruning removes only the entries of deleted generators and test files', async (t) => {
  const root = await fixture(t),
    cacheDir = join(root, '.cache', 'release'),
    cache = await createReleaseCache({ root, trackDir: join(root, 'logs', 'track') });
  assert.equal(await cache.prune('tests', ['tools/a.test.mjs']), 0);
  await mkdir(join(cacheDir, 'tests'), { recursive: true });
  for (const name of ['tools_a.test.mjs.json', 'tools_gone.test.mjs.json', 'notes.txt'])
    await writeFile(join(cacheDir, 'tests', name), '{}');
  await mkdir(join(cacheDir, 'generators'), { recursive: true });
  for (const name of ['probe_render-test.json', 'probe_render-old.json'])
    await writeFile(join(cacheDir, 'generators', name), '{}');
  assert.equal(await cache.prune('tests', ['tools/a.test.mjs']), 1);
  assert.equal(await cache.prune('generators', ['probe:render-test']), 1);
  assert.equal(await cache.prune('tests', ['tools/a.test.mjs']), 0);
  assert.deepEqual((await readdir(join(cacheDir, 'tests'))).sort(), [
    'notes.txt',
    'tools_a.test.mjs.json',
  ]);
  assert.deepEqual(await readdir(join(cacheDir, 'generators')), ['probe_render-test.json']);
});
