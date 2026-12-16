// Byte-exact CRT output comparison for shader and renderer changes
// (docs/CRT-FILTER.md, "Performance"). render stores full-canvas snapshots of fixed
// cases; compare reports every differing channel between two stored sets.
//   node tools/crt-snapshots.mjs render <dir>
//   node tools/crt-snapshots.mjs compare <dir a> <dir b>
// Render the baseline and the candidate into separate directories, and render
// each twice to show the GPU output is repeatable. Cases: game pictures at
// NMIs 2500, 4800 and 7900 of the live-benchmark route plus a ramp pattern;
// 1080p and 4K canvases with factory, preset (V.SIZE 110%) and largest sizes;
// the 60 Hz source; two small windows. Pictures are cached in <dir>/pictures.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withIsolatedPage } from './isolated-page.mjs';

const PICTURE_NMIS = [2500, 4800, 7900],
  FULL_HD = [1440, 1080],
  UHD = [2880, 2160],
  SMALL_WINDOWS = [
    [640, 480],
    [333, 251],
  ],
  WINDOW = [3000, 2300],
  PRESET_VERTICAL_SIZE = 1.1,
  RGBA_BYTES = 4,
  SHOWN_DIFFERENCES = 8;

const [command, ...paths] = process.argv.slice(2);
if (command === 'render' && paths.length === 1) await render(paths[0]);
else if (command === 'compare' && paths.length === 2) await compare(...paths);
else {
  console.error('Usage: crt-snapshots.mjs render <dir> | compare <dir a> <dir b>');
  process.exitCode = 1;
}

async function pictures(dir) {
  const folder = join(dir, 'pictures');
  const files = PICTURE_NMIS.map((nmi) => join(folder, `nmi${nmi}.rgba`));
  if (files.every(existsSync)) return files;
  await mkdir(folder, { recursive: true });
  const [{ cartridge }, { LiveGame }, { counterBytes }, { pad, COUNTER_SEED }] = await Promise.all([
    import('./cartridge-harness.mjs'),
    import('../src/video/live-game.mjs'),
    import('../src/platform/devices.mjs'),
    import('./live-benchmark.mjs'),
  ]);
  const wanted = new Map(PICTURE_NMIS.map((nmi, n) => [nmi, files[n]]));
  const pending = [];
  const game = new LiveGame(cartridge, {
    pad,
    counter: counterBytes(COUNTER_SEED),
    onFrame: ({ nmi, pixels }) => {
      if (wanted.has(nmi)) pending.push(writeFile(wanted.get(nmi), pixels.slice()));
    },
  });
  while (game.nmis <= Math.max(...PICTURE_NMIS)) game.step();
  await Promise.all(pending);
  assert.ok(files.every(existsSync), 'A picture NMI delivered no frame');
  return files;
}

function cases(names) {
  const list = [];
  for (const picture of [...names, 'pattern'])
    for (const size of [FULL_HD, UHD])
      for (const controls of ['factory', 'preset', 'largest'])
        list.push({ picture, size, controls, source: 'pal' });
  for (const size of [FULL_HD, UHD])
    list.push({ picture: names.at(-1), size, controls: 'preset', source: 'pal60' });
  list.push({ picture: names[1], size: SMALL_WINDOWS[0], controls: 'preset', source: 'pal' });
  list.push({ picture: names[1], size: SMALL_WINDOWS[1], controls: 'largest', source: 'pal' });
  return list;
}

async function render(dir) {
  const files = await pictures(dir);
  const names = PICTURE_NMIS.map((nmi) => `nmi${nmi}`);
  const data = Object.fromEntries(
    await Promise.all(
      files.map(async (file, n) => [names[n], (await readFile(file)).toString('base64')]),
    ),
  );
  await withIsolatedPage(
    { prefix: 'snes-crt-snapshots-', title: 'CRT snapshots', windowSize: WINDOW, keepLog: false },
    async ({ evaluate, version }) => {
      const info = { browser: version.product, cases: [] };
      for (const item of cases(names)) {
        const shot = await evaluate(
          snapshot,
          item,
          data[item.picture] ?? null,
          PRESET_VERTICAL_SIZE,
        );
        const name = `${item.picture}-${item.size.join('x')}-${item.controls}-${item.source}`;
        assert.deepEqual([shot.width, shot.height], item.size, `${name}: canvas size`);
        await writeFile(join(dir, name + '.bin'), Buffer.from(shot.data, 'base64'));
        info.renderer = shot.renderer;
        info.cases.push(name);
      }
      await writeFile(join(dir, 'info.json'), JSON.stringify(info, null, 2) + '\n');
      console.log(`${info.cases.length} snapshots in ${dir} (${info.renderer})`);
    },
  );
}

async function compare(a, b) {
  const names = (await readdir(a)).filter((name) => name.endsWith('.bin'));
  let differing = 0;
  for (const name of names) {
    const [x, y] = await Promise.all([readFile(join(a, name)), readFile(join(b, name))]);
    assert.equal(x.length, y.length, `${name}: snapshot sizes differ`);
    const width = Number(name.match(/-(\d+)x\d+-/)[1]);
    let count = 0,
      largest = 0;
    const shown = [];
    for (let i = 0; i < x.length; i++) {
      if (x[i] === y[i]) continue;
      count++;
      largest = Math.max(largest, Math.abs(x[i] - y[i]));
      const p = Math.floor(i / RGBA_BYTES);
      if (shown.length < SHOWN_DIFFERENCES)
        shown.push(
          `(${p % width}, ${Math.floor(p / width)}) ${'rgba'[i % RGBA_BYTES]} ${x[i]}->${y[i]}`,
        );
    }
    if (!count) continue;
    differing++;
    console.log(`${name}: ${count} channels, largest ${largest}: ${shown.join('; ')}`);
  }
  console.log(`${differing} of ${names.length} snapshots differ`);
}

// Executed in the isolated page, with no Node dependencies.
async function snapshot(item, base64, presetVerticalSize) {
  const { createCrt } = await import('/src/crt/crt.mjs');
  const { DEFAULT_CONTROLS } = await import('/src/crt/controls.mjs');
  const { SNES_PAL_RGB, SNES_PAL_RGB_60, SONY_PVM_20M2E } = await import('/src/crt/profiles.mjs');
  const source = item.source === 'pal60' ? SNES_PAL_RGB_60 : SNES_PAL_RGB;
  const [width, height] = item.size;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `display:block;width:${width}px;height:${height}px`;
  document.body.append(canvas);
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
  });
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  const crt = createCrt(canvas, {
    source,
    reference: SNES_PAL_RGB,
    monitor: SONY_PVM_20M2E,
    output: 'srgb',
  });
  if (!crt.available) throw Error('Float-target CRT is unavailable');
  if (item.controls === 'preset')
    crt.setControls({ ...DEFAULT_CONTROLS, verticalSize: presetVerticalSize });
  if (item.controls === 'largest')
    crt.setControls({
      horizontalSize: crt.limits.horizontalSize[1],
      verticalSize: crt.limits.verticalSize[1],
    });
  // Page code cannot reach module constants: RGBA bytes per pixel.
  const bytes = source.width * source.height * 4; // magic-number-ok: RGBA byte count
  let pixels;
  if (base64) {
    // The 60 Hz source has fewer lines: it shows the picture's top rows.
    pixels = Uint8ClampedArray.from(atob(base64), (c) => c.charCodeAt(0)).slice(0, bytes);
  } else {
    // The ramp pattern of crt-benchmark.mjs.
    pixels = new Uint8ClampedArray(bytes);
    for (let y = 0; y < source.height; y++)
      for (let x = 0; x < source.width; x++)
        pixels.set(
          [x, y, (x * 7 + y * 13) & 255, 255], // magic-number-ok: crt-benchmark.mjs ramp
          (y * source.width + x) * 4, // magic-number-ok: RGBA byte offset
        );
  }
  for (let frame = 0; frame < 2; frame++) await new Promise((r) => requestAnimationFrame(r));
  crt.draw(pixels);
  const out = crt.snapshot();
  const size = [canvas.width, canvas.height];
  crt.destroy();
  canvas.remove();
  let text = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < out.length; i += CHUNK)
    text += String.fromCharCode.apply(null, out.subarray(i, i + CHUNK));
  return { width: size[0], height: size[1], renderer, data: btoa(text) };
}
