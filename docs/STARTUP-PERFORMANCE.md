# Startup performance

How the page gets from navigation to the interactive start screen without stalls, the
last measurements and the known limits. Workstation observations, not timing
guarantees. Earlier measurement rounds (2026-11-29, 2026-12-01) are in the Git history
of this file.

## How startup works

- [asset-reader.mjs](../src/browser/asset-reader.mjs) starts up to six independent
  downloads concurrently, reuses requests by filename and gives required reads
  priority over speculation; reconstruction keeps its stage order. Optional tribute
  recordings (about 58 MB) load only after the required data and the language, unless
  the original soundtrack is selected.
- The game worker is created at page start and loads the content itself
  ([game-worker.mjs](../src/browser/game-worker.mjs), command `load`); the page reads only
  the language assets, so Start Game clones no content. A worker that ran a session is
  replaced by a fresh one.
- [boot.mjs](../src/browser/boot.mjs) creates the tube's WebGL 2 context and enables its
  extensions right after the loader's own context ([context.mjs](../src/crt/context.mjs)).
  `createCrtAsync` compiles the shader programs together and polls their completion
  through [KHR_parallel_shader_compile](https://registry.khronos.org/webgl/extensions/KHR_parallel_shader_compile/);
  browsers without the extension use the synchronous path.
- The static build preloads the module graph of `start.mjs` and ships gzip copies of
  the package BMPs, which Cloudflare does not compress
  ([STATIC-HOSTING.md](STATIC-HOSTING.md)).
- The audio settings' frequency chart is built when the settings first open.

The loading animation (6.2 s plus its fades) is deliberate; on a fast connection it
dominates the perceived startup time.

## Last measurement (2026-12-09)

`tools/startup-benchmark.mjs` on the local server, Windows Edge with the hardware
WebGL renderer: in three cold and three repeated runs every long task lies before the
first console draw, except one 50 ms task in the first faded-in frame. Content is ready
after about 3.0 s cold and 1.1 s repeated, well before the 4.35 s power-switch point.
With a simulated 100 ms latency and 10 Mbit/s the content was ready after 5.3 s, with a
largest frame interval of 50 ms.

## Known limits

- The first WebGL context of a freshly started browser can wait 1.3 to 2.8 s in its
  GPU process before the first draw; a browser whose GPU process already runs avoids
  it. Removing it would need the loader to render from a worker through an
  `OffscreenCanvas`.
- All responses use `max-age=0, must-revalidate`; long-lived caching would need
  content-hashed URLs, including the worker's module graph.
- The page evaluates about 170 modules (about 20 ms, in tasks below 50 ms), including
  game modules reached through the options and save screens.

## Repeating measurements

Run `node tools/startup-benchmark.mjs --network` outside the managed sandbox with the
normal hardware renderer. It prints two local samples and the synthetic network
sample; `--url https://example.workers.dev/` measures a hosted version. The command
only reads pages; it does not deploy, change settings or start a game.
