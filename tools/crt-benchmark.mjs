// Reproducible CRT service-time measurement, separate from the game and tests.
// Run: npm run benchmark:crt -- [samples per case, default 40]
// Hardware acceleration is requested; the actual backend is recorded, never assumed.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withIsolatedPage } from './isolated-page.mjs';

const samples = Number(process.argv[2] ?? 40);
assert.ok(Number.isInteger(samples) && samples >= 5 && samples <= 1000, 'Use 5..1000 samples');
await withIsolatedPage(
  { prefix: 'snes-crt-benchmark-', title: 'CRT benchmark' },
  async ({ evaluate, logDir, version, gpu }) => {
    const result = {
      date: new Date().toISOString(),
      browser: version.product,
      gpu,
      ...(await evaluate(measure, samples)),
      logDir,
    };
    await writeFile(join(logDir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify(result, null, 2));
  },
);

// Executed in the isolated benchmark page, with no Node dependencies.
async function measure(samples) {
  const WARMUP_MS = 2000;
  const { createCrt } = await import('/src/crt/crt.mjs');
  const { SNES_PAL_RGB: source, SONY_PVM_20M2E: monitor } = await import('/src/crt/profiles.mjs');
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:1440px;height:1080px';
  document.body.append(canvas);
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
  });
  if (!gl) throw Error('WebGL2 is unavailable');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = info
    ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
    : gl.getParameter(gl.RENDERER);
  const softwareBackend = /swiftshader|llvmpipe|software|basic render/i.test(renderer);
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const probe = new Uint8Array(4);
  const textures = [];
  const allocate = gl.texStorage2D.bind(gl);
  gl.texStorage2D = (target, levels, format, width, height) => {
    const [name, bytesPerTexel] =
      {
        [gl.RGBA32F]: ['RGBA32F', 16],
        [gl.RGBA16F]: ['RGBA16F', 8],
        [gl.RGBA8]: ['RGBA8', 4],
        [gl.R32F]: ['R32F', 4],
      }[format] ?? [];
    if (levels !== 1 || !name) throw Error('Unaccounted texture format');
    textures.push({
      format: name,
      width,
      height,
      bytes: width * height * bytesPerTexel,
    });
    return allocate(target, levels, format, width, height);
  };
  const crt = createCrt(canvas, { source, monitor, output: 'srgb' });
  if (!crt.available) throw Error('Float-target CRT is unavailable');
  const pixels = new Uint8ClampedArray(source.width * source.height * 4);
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      pixels.set([x, y, (x * 7 + y * 13) & 255, 255], (y * source.width + x) * 4);
    }
  }
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const cases = [];
  const summary = (values) => {
    const sorted = values.toSorted((a, b) => a - b);
    return {
      median:
        (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2,
      p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
      min: sorted[0],
      max: sorted.at(-1),
    };
  };
  try {
    for (const [width, height] of [
      [1440, 1080],
      [2880, 2160],
    ]) {
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      await nextFrame();
      await nextFrame();
      if (canvas.width !== width || canvas.height !== height) throw Error('Canvas sizing mismatch');
      for (const enabled of [false, true]) {
        crt.setEnabled(enabled);
        // A few frames are not enough: the GPU starts in a low clock state and
        // the first case measured several times its warm service time.
        const warm = performance.now() + WARMUP_MS;
        // The renderer skips byte-identical frames, so every draw changes one byte.
        while (performance.now() < warm) {
          pixels[0] ^= 1;
          crt.draw(pixels);
          gl.finish();
        }
        const submissionMs = [],
          completedWithReadbackMs = [],
          queries = [];
        if (timer) gl.getParameter(timer.GPU_DISJOINT_EXT);
        for (let i = 0; i < samples; i++) {
          pixels[0] = (i * 8 + 4) & 255; // never the warmup values 0 and 1
          const query = timer ? gl.createQuery() : null;
          if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
          const start = performance.now();
          crt.draw(pixels);
          const submitted = performance.now();
          if (query) gl.endQuery(timer.TIME_ELAPSED_EXT);
          // A synchronous one-pixel readback establishes completion. Its cost
          // belongs to this diagnostic metric, not to the production renderer.
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe);
          completedWithReadbackMs.push(performance.now() - start);
          submissionMs.push(submitted - start);
          if (query) queries.push(query);
        }
        // Query results become observable only after returning to the browser.
        const deadline = performance.now() + 10_000;
        let disjoint = false;
        while (queries.some((query) => !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE))) {
          if (gl.getParameter(timer.GPU_DISJOINT_EXT)) {
            disjoint = true;
            break;
          }
          if (performance.now() > deadline) throw Error('GPU timer queries timed out');
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        if (timer) disjoint ||= gl.getParameter(timer.GPU_DISJOINT_EXT);
        const gpuMs = disjoint
          ? []
          : queries.map((query) => gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
        for (const query of queries) gl.deleteQuery(query);
        const error = gl.getError();
        if (gl.isContextLost() || error !== gl.NO_ERROR) throw Error(`WebGL error ${error}`);
        cases.push({
          width,
          height,
          enabled,
          samples,
          submissionMs: summary(submissionMs),
          completedWithReadbackMs: summary(completedWithReadbackMs),
          gpuMs: gpuMs.length ? summary(gpuMs) : null,
          gpuTimerDisjoint: disjoint,
          estimatedSingleRgba8OutputBytes: width * height * 4,
        });
      }
    }
    return {
      renderer,
      softwareBackend,
      gpuTimerAvailable: !!timer,
      warmupMs: WARMUP_MS,
      sourceBytes: pixels.byteLength,
      textures,
      textureBytes: textures.reduce((sum, texture) => sum + texture.bytes, 0),
      cases,
    };
  } finally {
    crt.destroy();
    canvas.remove();
  }
}
