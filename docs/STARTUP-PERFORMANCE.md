# Startup performance

Measured on 2026-11-29 in Windows Edge 158.0.4370.45, with the hardware
WebGL renderer. These are workstation observations, not timing guarantees.
The before version is b5399e3. The measurements include CPU profiling,
requestAnimationFrame sampling, long-task observation and disabled HTTP cache.
The second local sample reuses the browser's warmed graphics/compiler state.
The measurement ends at the browser's Start Game screen. The gameplay worker
is still created on Start Game; first-room startup and audio activation are
covered by functional tests, but were not timed in this comparison.

## Before and after

| Measurement                                           |   Before |    After |
| ----------------------------------------------------- | -------: | -------: |
| First local sample: first console draw                |   228 ms |   247 ms |
| First local sample: required content ready            |   2.73 s |   2.30 s |
| First local sample: largest frame interval            | 2,050 ms |   133 ms |
| First local sample: interactive start screen          |   8.04 s |   7.98 s |
| Repeated local sample: required content ready         |   0.52 s |   0.55 s |
| Repeated local sample: 95th percentile frame interval | 16.75 ms | 16.75 ms |
| Simulated 100 ms latency, 10 Mbit/s: content ready    |  26.50 s |   9.33 s |
| Same simulated network: interactive start screen      |  30.00 s |  12.85 s |

The animation's 6.2 seconds and its 650 ms plus one-second fades deliberately
remain. On a fast connection these dominate perceived startup time; faster
downloads therefore do not significantly shorten the approximately eight-second
presentation. On slower connections, eliminating serial request waits reduces
the hold before power-on. No pulse, transition or readiness gate was shortened.

Frame intervals measure browser scheduling throughout startup, including held
poses. They are not a GPU benchmark. The first measured local run still had
133 ms and 78 ms long tasks; the repeated run had an 81 ms task. Context setup,
allocation and reconstruction can still cause short interruptions. The original
roughly two-second shader status wait is absent in the measured optimized run.
A final smoke run of the reusable benchmark reported 2.07 s content readiness
and an 83 ms maximum interval on its first navigation, and 0.45 s on repetition.

## Changes

- [asset-reader.mjs](../src/browser/asset-reader.mjs) starts up to six independent
  downloads concurrently and reuses requests by filename. The manifest, sheet
  metadata and sound catalog reveal further file dependencies. Required reads
  get priority over queued speculation. Reconstruction stays in the existing
  stage order; the ROM bytes, presence bitmap and text edits are compared
  against the serial reader. Required bytes are released from the reader cache
  after readiness. Speculative errors surface when their ordinary stage reads
  the file, without unhandled promise rejections.
- Downloads start before the browser UI's CRT setup completes. Optional tribute
  recordings begin after required game data and the selected language are ready,
  so those large responses no longer compete with required startup requests.
- `createCrtAsync` prepares the same shader programs together, polls completion
  through [KHR_parallel_shader_compile](https://registry.khronos.org/webgl/extensions/KHR_parallel_shader_compile/),
  and gives the linked handles to the existing renderer. The extension specifies
  nonblocking completion queries; link success is checked afterwards. The existing
  synchronous API remains available, and browsers without the extension retain
  that path. Unused prepared programs are deleted. Browser tests compare output
  pixels between synchronous and asynchronous setup, including the fallback.

## Actual Cloudflare Worker

The supplied [Worker URL](https://shadowrun.stefan-kubsch.workers.dev/) was read
without deployment. Its current page still loads the earlier start module
directly; `/src/browser/boot.mjs` returns 404. It does not yet contain this
loading-screen delivery, so its timings must not be presented as a deployed
before/after comparison for these changes.

The observed live responses already use Brotli compression, HTTP/3, edge-cache
hits and revalidating browser caching. The cartridge JSON has an ETag;
COOP/COEP are present. The live page fetched 155 modules, and its required data
responses totalled about 2.22 MB in encoded bodies. Its data-ready stage was
6.53 s on the first measured cache-disabled navigation and 3.70 s on repetition.
These live results have different network conditions from the synthetic test.

[wrangler.jsonc](../wrangler.jsonc) serves `dist/` as Workers Static Assets.
Cloudflare documents the default
[Cache-Control and ETag behavior](https://developers.cloudflare.com/workers/static-assets/headers/).
Unversioned modules and game files currently revalidate on navigation; long-lived
immutable headers would require fingerprinted deployment URLs. The current cache headers
and cross-origin isolation settings remain appropriate. The local development
server's `no-store` header is not the deployed Worker's cache policy.

## Worker review, 2026-12-01

Read-only header checks and cold headless-Edge loads of the deployed Worker
(c89d6d9) found these points:

- The deployed loader was current, with Brotli, HTTP/3, edge-cache hits and
  COOP/COEP. The twelve package BMPs (1.38 MB) arrived uncompressed because
  Cloudflare does not compress `image/bmp`. Compression Rules cannot change that
  on a `workers.dev` address. The static build now ships gzip copies; see
  [STATIC-HOSTING.md](STATIC-HOSTING.md).
- Modules were discovered import level by level. The build now preloads the
  static graph of `start.mjs`.
- In about three of four cold remote loads, one main-thread task blocked for
  1.5 to 2.2 s. The first console frame then appeared at about 2.1 s instead of
  0.2 to 0.4 s. The CPU profile placed the wait in the loader's synchronous
  `getProgramParameter(LINK_STATUS)`. The same shaders link in 1 to 15 ms in a
  fresh browser, and the stall never occurred against the local server or with
  `start.mjs` blocked. The wait therefore lies in the cold GPU process, not in
  shader size. The loader now polls `KHR_parallel_shader_compile` completion
  and reads links, locations and uniforms only afterwards; motion starts once
  both the shaders and the label are ready. After deployment (ff2c963) the
  stall moved to `canvas.getContext('webgl')`, in three of five cold loads
  (1.3 to 1.8 s). The cause is the freshly started browser's first WebGL
  context: in the same browser, creating one context on another page first
  took 0.1 to 1.1 s. The game page then showed the console after 0.37 to
  1.0 s without a long task. A browser whose GPU process is already running
  therefore avoids the wait. Removing it entirely would need the loader to
  render from a worker through an `OffscreenCanvas`.
- Deployed results with packed BMPs and the module preload list (two cold and
  two repeated headless loads): content ready 2.8 to 3.0 s instead of 3.3 to
  3.6 s, and 1.0 to 1.2 s instead of 1.3 to 1.7 s on repetition. The twelve
  `.bmp.gz` files transfer 292,030 bytes as `application/gzip`, without a
  second transfer encoding.
- All responses use `max-age=0, must-revalidate`. Long-lived caching would need
  content-hashed URLs, including for the worker's module graph, and remains
  open. The optional tribute soundtrack preloads 58 MB after the required
  data, unless the original soundtrack is selected.

## Smooth loading animation, 2026-12-09

User report: the loading animation stuttered sporadically while content loaded.
Cold local loads (cache disabled, CPU profile at 0.2 ms sampling) showed three
main-thread blocks during the cartridge insertion: about 120 ms (the tube's
WebGL 2 context creation plus the start of cartridge reconstruction), 147 ms
(LZ streams, tiles, VRAM sheets) and 106 ms (unpacking, sound and BRR, sound
driver, map edits). A fourth block of 73 ms came from the audio settings'
frequency chart, which computed every profile's response at page start.

- The game worker is created at page start and reconstructs the cartridge
  itself (command `load` in [game-worker.mjs](../src/browser/game-worker.mjs)).
  The page only reads the language assets. Start Game no longer clones the
  decoded content (about 4.4 MB, roughly 90 ms) into the worker. A worker that
  ran a session (after a fault or a save import) is replaced by a fresh one,
  which loads the data again before the next start.
- [boot.mjs](../src/browser/boot.mjs) creates the tube's WebGL 2 context and
  enables its two extensions ([crt/context.mjs](../src/crt/context.mjs)) right
  after the loader's own context, before the motion starts; `createCrtAsync`
  receives the same context.
- The frequency chart is built at the first opening of the audio settings.
- The page imports the SRAM sizes from `storage/srm.mjs` instead of `vm/memory.mjs`.

Results (`tools/startup-benchmark.mjs`, local server). Before the change, cold
runs had two to three long tasks of 55 to 86 ms during the motion. With the
worker and the early context, two of five cold runs still had one 55 ms task
after the first draw (the evaluation of `start.mjs`, including about 10 ms of
extension queries). `boot.mjs` therefore also enables the tube's two extensions
early. In the final three cold and three repeated runs every long task lies
before the first console draw, except one 50 ms task in the first faded-in frame.
Content readiness moves from about 0.6 s to 1.1 s on repetition and stays about
3.0 s cold, because the worker loads its module graph without the page's module
preloads; the cartridge still arrives well before the 4.35 s power-switch
boundary. In the synthetic 100 ms / 10 Mbit/s case content was ready after
5.3 s instead of 9.3 s and the largest frame interval was 50 ms. One cold run
showed a 2.8 s stall before the first draw, the known first-WebGL-context wait
of a freshly started browser described above; it did not repeat in eight
further runs.

Tests: two start-screen browser tests replaced `globalThis.Worker` before the
click; they now intercept `Worker.prototype.postMessage` of the prepared worker.

Remaining: the page still evaluates about 170 modules, including game state and
script modules reached through `bugfixes.mjs`, `save-slots.mjs`,
`save-preview.mjs`, `controls.mjs` and `data/language.mjs` (about 20 ms, split
into tasks below 50 ms). Separating those would touch modules outside
`src/browser/` and the src line ceiling.

## Repeating measurements

Run `node tools/startup-benchmark.mjs --network` outside the managed sandbox
with the normal hardware renderer. It prints two local samples and the synthetic
network sample. `--url https://example.workers.dev/` measures a hosted version.
The command only reads pages. It does not deploy, change settings or start a game.
Browser profiles and passing logs are removed by the shared browser harness.

Validation: the selected block suite passed 40/42 initially. Its two failures
were test assumptions: a directory asset URL was traversed as a module, and
the new pixel comparison read one canvas before its ResizeObserver settled.
After correcting those conditions, production-boundary checks passed 2/2
and CRT-renderer checks passed 3/3. The passing selection includes all ten
golden traces, the deferred-music loading assertion, startup/error handling,
and actual tribute playback. `npm run build:web` produced 666 files and the
isolation headers. No Worker deployment was performed.
