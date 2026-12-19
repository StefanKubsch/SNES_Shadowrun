# Standalone host

The game as a native program for Windows and Linux, without a browser or browser
engine. User decision 2026-12-17: no browser engine; Rust host; Windows and Linux
first, Android and iOS later.

Download [Shadowrun Enhanced 0.3.3 for Windows x64](https://github.com/StefanKubsch/SNES_Shadowrun/raw/main/release/Shadowrun-Enhanced-0.3.3-Windows-x64.zip) ([SHA-256 checksum](https://github.com/StefanKubsch/SNES_Shadowrun/raw/main/release/Shadowrun-Enhanced-0.3.3-Windows-x64.zip.sha256)).
Version 0.3.3 fixes the [German bed menu crash](../docs/SAVING.md#flow) and
includes the [Cortex bomb countdown fix](../docs/TEXT-REFERENCES.md) and the
Examination quest fix. Earlier Windows builds can find this release under
**Options > Check for updates**.

## How it works

- **Game thread** ([src/game.rs](src/game.rs)): one V8 isolate (the `v8` crate, with
  JIT) runs [js/prelude.js](js/prelude.js) and then [js/main.mjs](js/main.mjs), which
  loads the shared game worker [src/browser/game-worker.mjs](../src/browser/game-worker.mjs)
  straight from the repository. Every change to the JavaScript game therefore reaches
  the standalone program without porting.
- **Prelude**: the few web APIs the worker and its imports use (`self`, `postMessage`,
  `fetch` of package files, `URL`, `TextDecoder`, timers, `crypto.getRandomValues`,
  `performance.now`, `atob`/`btoa`). `Atomics.wait` on the shared input words waits in
  the host.
- **Page role** ([js/main.mjs](js/main.mjs)): loads the game data, starts a session with
  shared input words and hands pictures, sound and saves to the host.
- **Display thread** ([src/main.rs](src/main.rs)): SDL3 (built from source and linked
  statically) for the window, an OpenGL 4.3 core context and the input. The game runs
  on its own clock (user decision 2026-12-17, [src/game_clock.rs](src/game_clock.rs)):
  a clock thread advances the worker's "shown" word once per game picture, and the
  worker computes until it is two pictures ahead of it (`LEAD` in
  game-worker.mjs). Each picture's sound goes from the game thread straight to the
  audio thread, and at each refresh the display shows the newest picture up to one
  past the clock. When the display's rate is within 1 % of the game's (NTSC on 60 Hz),
  the clock locks to the display mode's rate and keeps its ticks midway between
  refreshes, so exactly one picture is shown per refresh; otherwise it runs at the
  game's own rate and drops or repeats a picture now and then. The worklet's rate
  control holds its queue against the sound device's clock. The time of
  each refresh is taken once the GPU has executed the swap ([src/vsync.rs](src/vsync.rs):
  a fence polled with short sleeps; in full screen the swap itself does not block once per
  refresh). Without vsync (the swap returns at once, seen under WSLg) the clock sleeps
  to the display mode's refresh period instead (60 Hz when unknown); under WSLg this cut
  the load from about 60 % to 25 % of one core. Formerly the display paced the game,
  as on the page, and handed each picture's sound on when it took the picture: a late
  refresh then delayed the sound, and the worklet queue ran dry several times a
  minute (2026-12-17). With the game clock, each two-minute intro run still had exactly
  one underrun: single costly pictures of the worker (36 ms for the attract demo's
  first room build at picture 3956, cold code that later takes 6 ms; 29 ms for two
  costly pictures at 2914) left too little margin over the page's 40 ms prebuffer.
  The queue then doubles its prebuffer to 80 ms, so js/audio.mjs starts there; two
  110 s runs had no underrun (2026-12-18). Shared accessors for the tile stack and
  tile cache entries and module-level row helpers in the frame renderer (no closures
  per frame, which deoptimized its loop) then cut picture 3956 to 33 ms and picture
  2914 to 20 ms between deliveries, and the picture share from 0.52 to 0.44 ms per
  picture. Only the borders around the canvas are cleared. The tube's render resolution (Video: dynamic, up to 1080 lines, full) is by default
  dynamic (user decision 2026-12-17, instead of forcing the GPU's power state): a timer
  query measures the CRT filter's GPU time per picture, read after the executed swap;
  above 60 % of a refresh the render size shrinks (to at least half), below 35 % for 5 s
  it grows again, and the host scales it to the box. In 4K full screen on an RTX 4070
  in its lowest power state (210 MHz) it settles at about half the size. NVIDIA's
  driver busy-waits a core on any query in a picture (glGetUniformLocation, glFinish,
  blocking fence waits): the layer shaders fix their uniform locations, js/webgl2.mjs
  keeps the CRT filter's locations per program, and fences are only polled. The
  fence is flushed with glFlush right after the swap; a fence query with the flush
  flag blocked until the swap had executed and spun the CPU on NVIDIA's driver.
  While the swap follows the display, the thread then sleeps until 2 ms before the
  expected refresh before it polls.
  On the start screen, in Options and the handbook, or while paused, the
  window presents only when the picture or menu changes or the window needs
  repainting. The display thread waits for SDL events between those updates.
  Save results and native file dialogs wake it when they finish. Minimising
  the window pauses picture and audio delivery until it is restored. In full
  screen these screens present at every refresh instead (2026-12-18): after a few
  quiet seconds Windows handed the full screen window back to the compositor, and
  the next picture (choosing another entry) switched the output again, which
  blanked the user's monitor for 1-2 s (with the program's own pictures intact). With
  the refresh wait in the kernel the full screen start screen costs about 1.7 % of
  one core.
- **Audio thread** ([src/audio.rs](src/audio.rs)): a second V8 isolate runs
  [js/audio.mjs](js/audio.mjs) with the unchanged audio worklet
  [src/browser/audio-worklet.mjs](../src/browser/audio-worklet.mjs) (bus mix, PAL
  output model, master volume, limiter) in an AudioWorklet scope
  ([js/worklet-scope.mjs](js/worklet-scope.mjs)) at 32 kHz, as the page's
  AudioContext runs. It keeps 768 rendered frames in the SDL stream (Float32 stereo;
  SDL resamples to the device). The worklet's queue starts with the 80 ms prebuffer it
  would reach after its first underrun. Settings are the page's
  defaults: output model on, default profile, every volume at 0 dB.
  `SHADOWRUN_AUDIO_LOG=1` prints the worklet's report every five seconds and the
  lowest sound held (queue and device stream, in 32 kHz pairs) in that interval.
  `SHADOWRUN_GAME_LOG=1` prints each gap over 20 ms between two worker pictures with
  the picture number; `SHADOWRUN_V8_FLAGS` passes V8 options such as `--trace-gc`.
- **Tribute soundtrack (prepared, not active)**: js/audio.mjs receives the worker's
  music state with each picture and has the slot for a source that would feed the
  recordings into the worklet's input and announce itself with `tribute-active`. No
  source exists yet, so the original music plays; Ogg decoding and the track choice
  of [tribute-player.mjs](../src/browser/tribute-player.mjs) are still to come.
- **CRT picture** ([js/display.mjs](js/display.mjs)): a third V8 isolate on the
  display thread runs the unchanged CRT filter [src/crt/crt.mjs](../src/crt/crt.mjs)
  as the page sets it up (PAL source, Sony PVM-20M2E, tube on, V.SIZE preset). Its
  WebGL 2 calls go through [js/webgl2.mjs](js/webgl2.mjs) to native OpenGL
  ([src/webgl.rs](src/webgl.rs)); desktop OpenGL 4.3 compiles the GLSL ES 3.00 shaders
  unchanged. WebGL's canvas is an offscreen framebuffer that the host copies into the
  window, centred at the output's aspect. F9 switches between tube and plain
  pixels; the mouse maps through the tube's geometry (`crt.toSource`).
- **Monitor bezel**: the page's photograph of the monitor front
  ([pvm-20m2e-bezel.png](../src/browser/pvm-20m2e-bezel.png)), decoded by the host (the
  `png` crate) into a mipmapped texture with premultiplied alpha. The geometry is the
  page's own ([bezel.mjs](../src/browser/bezel.mjs), `fitBezel`): js/display.mjs lays
  out the front, the canvas, the glass opening and the artwork in window pixels
  (`layout`, `host.setFrame`); the host shows the canvas through the opening only and
  draws the artwork over it, cropped to the front. While the bezel is shown the chosen
  H.SIZE and V.SIZE apply up to the opening; without it (or with the tube off) the
  tube shows the largest picture, as on the page. The mouse counts inside the opening only.
  `SHADOWRUN_DISPLAY_LOG=1` prints the OpenGL renderer and the canvas layout;
  `SHADOWRUN_SNAPSHOT=<file.bmp>` saves the canvas once, `SHADOWRUN_SNAPSHOT_AT`
  seconds (default 20) after the start.
  `SHADOWRUN_DISPLAY_PROFILE=1` prints median and 95th-percentile times after
  every 300 active refreshes. Draw submission, composition, swap, fence wait,
  fallback sleep, the interval between refresh timestamps and query read are
  elapsed host times. On Windows the profile also reports the display thread's
  CPU cycles in the fence wait and in the whole refresh, and within them in
  creating and flushing the fence, in the costliest single fence query and in
  the swap call. The GPU timer covers
  the game picture draw. Unchanged pictures can skip rendering. Empty GPU
  queries are excluded from both the log and the dynamic resolution control.
- **Start screen** ([js/start-screen.mjs](js/start-screen.mjs)): the page's start screen
  ([docs/START-SCREEN.md](../docs/START-SCREEN.md)) in the game's pixel style (user
  decision 2026-12-17): a 256 x 224 overlay through the tube (`crt.setOverlay`) with the
  supplied logo ([shadowrun-logo.png](../src/browser/shadowrun-logo.png), decoded by the
  host's `decodePng` and scaled by area averaging with the page's pixel-aspect rule),
  the "Enhanced" subtitle in the game font and a window with Start game, Options,
  Handbook, About this game and Quit. Start sends `begin`. [js/main.mjs](js/main.mjs) starts the session
  once the data has loaded, and the game's first picture ends the screen. Keys,
  gamepad and mouse work as in the menu. Handbook opens directly from the start
  screen and returns there when closed. About this game (user request 2026-12-18)
  shows the page's "About this project" text with the project's GitHub address;
  its entry opens the address in the system's browser (`host.openUrl`, SDL_OpenURL).
  Quitting asks first (user request 2026-12-18): Quit on the start screen and in the
  options, the window's close button and Alt+F4 show "Quit the game?" with Yes and
  No, No chosen first; in a running game a note says that progress since the last save
  is lost. SDL's quit on closing the last window is off
  (SDL_HINT_QUIT_ON_LAST_WINDOW_CLOSE), so a close request only asks; a quit from the
  system (logoff, Ctrl+C in a console) still ends at once.
- **Handbook** ([js/handbook.mjs](js/handbook.mjs)): the bilingual guide from
  [manual-data.mjs](../src/browser/manual-data.mjs) uses a chapter sidebar, article
  panels, and tables with wrapped columns for current bindings and equipment.
  Choose a chapter with the mouse or Left/Right. Read with Up/Down,
  Page Up/Page Down or the wheel. Typing searches as the page does (both languages,
  the original names and the current bindings, `manualMatches`): the results are
  grouped by chapter under their count, and the sidebar follows the visible result's
  chapter (2026-12-18). The search field always has the input: a bright frame and a
  text cursor that blinks every 530 ms and shows at once after typing or a click; the
  idle display wakes for it (`menuWakeIn`). The host turns on SDL's text input while the handbook is
  open (`menuTyping`), so letters, digits and Space type instead of acting; Backspace
  erases, Esc clears the search before it closes the handbook, and choosing a chapter
  ends the search.
- **Text language**: the page's switch (English or German game texts,
  [language.mjs](../src/data/language.mjs)) in the options, by default the system's; it
  applies at once, also in a running game ([js/main.mjs](js/main.mjs) loads the
  language asset), and the menu follows it.
- **Menu** ([js/menu.mjs](js/menu.mjs), [js/pixel-font.mjs](js/pixel-font.mjs), pages in
  [js/display.mjs](js/display.mjs)): user decisions 2026-12-17: drawn outside the game
  picture at window resolution in the game font with the German umlauts of the language asset and the page's
  phosphor-green interface palette (user, 2026-12-17: the first red, thick-framed
  version looked clumsy): a thin line around a dark card, opened with Esc,
  the gamepad's Home or Select+Start; the game and the sound device pause while it is
  open. First version: Video (CRT picture, brightness, contrast, monitor bezel,
  H.SIZE and V.SIZE in 0.5 % steps up to the opening, restore defaults, 50/60 Hz with the
  page's automatic rule, window or full screen, window size). The automatic window
  uses three quarters of the display height, fits within the usable desktop area
  and keeps a 4:3 aspect ratio. Manual sizes use whole 4:3 scale steps.
  The other pages cover Audio (three volume sliders, analog filter, audio profile),
  Game (the page's seven gameplay choices with its defaults and help texts,
  fixed once the game has started, and the page's Highlight objects, which stays
  adjustable in a running game because it only marks the picture; 2026-12-18), and Controls (each function's keys and mouse
  buttons with the page's explanations. Enter waits for the new key or mouse button
  and Esc cancels). Values share a centred column on each page. The selected
  row shows its arrows at the sides of that column and its help text below
  the entries. Volume sliders display the dB reading inside the bar. Click
  the bar to choose a level or use Left and Right for 1 dB steps. Texts come from the page
  (`menuText`, `AUDIO_COPY`) where it has them; the menu follows the system language
  (German or English). Settings are kept in `settings.json` beside the save. The host
  draws the menu image at the largest whole scale that leaves a layout of at
  least 480 x 360 menu pixels, with a minimum scale of 1 (720 x 540 until 2026-12-18,
  which left a Full HD display's automatic 1080 x 810 window at scale 1). That window
  now draws each menu pixel as 2 x 2 window pixels, Full HD full screen as 3 x 3 and
  2160 x 1620 as 4 x 4. Drawing is in
  [src/webgl.rs](src/webgl.rs) and the display isolate's host functions are
  in [src/display.rs](src/display.rs).
- **Input** ([src/input.rs](src/input.rs)): keyboard, mouse and gamepad as the page
  reads them, with the default bindings of
  [controls.mjs](../src/browser/controls.mjs). Mouse buttons count on the picture and
  are released anywhere; the pointer word carries the SNES pixel and a movement
  counter; the wheel counts whole steps. The mouse cursor hides over the open glove.
- **Shared words** ([src/shared.rs](src/shared.rs)): the layout of
  [src/browser/shared-input.mjs](../src/browser/shared-input.mjs).

Measured on the reference machine (Ryzen 7 5800X3D, GeForce RTX 4070): about 28 % of
one core in play with the CRT picture and bezel (2026-12-17, before the fence flush
change below cut the intro in the window to 6–13 %), 260 MB working set; the game core needs 0.85 ms per picture with the JIT. The
same core without a JIT needs about 18 ms per picture (`node --jitless
tools/live-benchmark.mjs`), so an interpreter-only engine is not enough.

### Display profile on Windows

On 2026-12-17 the Ryzen 7 5800X3D and RTX 4070 (driver 621.47) ran the same
60 Hz intro (seed 12345) once in each mode. The automatic window was 2160 x 1620
and full screen was 3840 x 2160. CRT modes used the bezel. The GPU timer
reports pictures actually drawn during refreshes 901–1200. Windows process
CPU and 3D-engine load were sampled separately over about seconds 6–19.
CPU percentages are shares of one logical core.

| Mode                | Process CPU | Display thread CPU | GPU 3D busy | Picture GPU median / p95 |
| ------------------- | ----------: | -----------------: | ----------: | -----------------------: |
| Window, dynamic CRT |       27.3% |              20.4% |       14.3% |           9.44 / 9.53 ms |
| Window, 1080 lines  |       28.1% |              20.5% |        9.4% |           6.34 / 6.52 ms |
| Window, plain       |       25.2% |              19.3% |        2.6% |           0.37 / 0.40 ms |
| 4K, dynamic CRT     |       30.1% |              20.0% |       12.1% |           6.50 / 9.67 ms |
| 4K, 1080 lines      |       27.5% |              20.5% |       15.4% |           6.30 / 6.36 ms |
| 4K, plain           |       26.7% |              19.2% |       16.4% |           0.56 / 1.20 ms |

Across that interval, the median swap call took 0.023–0.025 ms, reading the
GPU timer took 0.024–0.026 ms and the fence wait took 16.47–16.51 ms of
elapsed time. The display thread used about one fifth of a logical core in
every mode. All runs settled around 60 Hz. The audio worklet reported zero
underruns in all six runs. The device stream sometimes found an empty queue
while starting. Each configuration ran once. The Windows 3D counter includes
presentation work outside the picture timer, and GPU clocks were not logged
per run.

Follow-up tests on the same day traced the display thread's CPU time with
thread cycle counts. In the automatic window, the first fence query after the
swap used about 0.12 M cycles in the median but about 54 M cycles at p90, so
NVIDIA's driver spun for about 12 ms in roughly a third of the refreshes.
Sleeping 2 ms before the expected swap after that flush did not help: the
display thread stayed at 23.0–24.1 % of a core against 23.3–23.7 % before.
Sleeping before the flush did help. Over seconds 6–19 of the intro, the process
used 6.0–12.5 % of a core in five window runs, against 26.7–31.5 % in ten
runs of the previous build. The fence wait then used about 0.23 M cycles in the
median and at most 0.34 M at p95. The refresh interval median stayed at
16.4–16.8 ms; its p95 fell from 18.6–19.5 ms (previous build and first variant)
to 17.3–18.9 ms. Two full screen runs at
3840 x 2160 kept similar cadence, at 7.6 % and 8.3 % process CPU. In this
session the previous build also used only 5.8 % and 12.4 % in full screen, so
the spinning mainly affected the window. Audio underruns occurred in single
runs of both builds. Linux and the path without vsync are unchanged by design
but were not rerun.

Flushing only after that sleep handed the picture's GPU work over late: two-minute
intro runs with the user's settings then had 6–8 worklet queue underruns, against 1–2
without the sleep, and the user heard them. Flushing with glFlush right after the
swap and then sleeping kept the lower CPU time (6.7–11.8 % process CPU) with 1
underrun per run (2026-12-17).

### Threads and memory (2026-12-18)

Seconds 6–19 of the intro show little that changes, so the figures above understate
the load. Over seconds 20–60 of the same 60 Hz intro in the automatic window (2160 x
1620, dynamic CRT, bezel), four runs used 20–25 % of one core, read per thread by
name (GetThreadDescription):

| Thread                          | Share of one core |
| ------------------------------- | ----------------: |
| main (display, CRT, menu)       |           10–13 % |
| game (V8 worker, 60 pictures/s) |         5.4–5.8 % |
| unnamed (V8 background, driver) |             4–5 % |
| audio and SDL's audio device    |         0.6–1.5 % |
| game clock                      |       under 0.1 % |

The display profile over the same span: drawing a picture 0.11–0.21 ms (median), the
CRT filter on the GPU 3.3–6.5 ms (median, up to 8.8 ms at p95), and 21–151 of every
300 refreshes drawn a new picture. The first fence query after the swap still spun
in NVIDIA's driver in some spans (48 M cycles at p95, about 11 ms, against about 0.1 M
in the median), which accounts for much of the display thread's time.
Memory: 260–310 MB working set, about 420 MB private. The V8 heaps were about 36 MB
used of 95 MB committed for the game, and 12 MB and up to 2.5 MB for the display and
audio isolates (--trace-gc does not tell these two apart); the rest is V8's code and the graphics driver, not split
further.

The spin sat in a single fence query with a zero timeout: whenever the swap had not
yet executed, NVIDIA's driver returned only once it had, up to about 11 ms later
(48–51 M cycles at p95; the status query glGetSynciv spun the same way). On Windows
the display thread now sleeps in the kernel until the next refresh
(D3DKMTWaitForVerticalBlankEvent, [src/vblank.rs](src/vblank.rs)) and queries the
fence only then, and the refresh is timestamped when that event returns. Over the
same seconds 20–60: the costliest query fell to under 1 M cycles at p95 in the window
and to 7 k in 3840 x 2160 full screen; the display thread used 1.7–2.7 % of one core
and the process 12–13 %. The interval between refresh timestamps was 16.67 ms in the
median and 16.8–17.0 ms at p95 (before: 17.6–19.1 ms), in full screen as well, with
no missed refresh. A 110 s intro run had no worklet underrun.

After that change a run over the same seconds used 10.4 % of one core: game 5.1 %,
NVIDIA's OpenGL driver threads 1.7 % (unnamed, starting in nvoglv64.dll), the display
thread 1.0 %, V8's background threads 0.9 % (unnamed, starting in shadowrun.exe),
audio 0.9 % and SDL's audio device 0.7 %. Unnamed threads are told apart by the module
their start address lies in. Garbage collection took about 16 ms in 40 s over all
three isolates (--trace-gc); the game allocated about 2.3 MB/s, some 38 KB per picture.
The game core is thus the remaining cost that matters.

### Game core profile (2026-12-18)

The worker's picture path in Node (the benchmark route of tools/live-benchmark.mjs with
the worker's SoundtrackPlayer and effects bus, shared pictures, save preview, recorder
and save watch, 60 Hz, 9000 pictures) took 0.88–0.90 ms per picture. 5880 pictures were
drawn anew, each about 0.58 ms in a room with three layers and 128 OBJ. Self time:
frame renderer 36 % (BG row decoding 18 %, output rows 6 %, OBJ rows 5.5 %), the
cycle-exact sound chip model 25 % (both echo buses), the save preview 4.4 %, picture
copies for sending 4 %; the game's own code is spread thinly. Two changes cut it to
0.85–0.86 ms: OBJ are sorted into their output rows once per frame (before, each of
224 rows tested all 128 OBJ), and the save preview samples an unchanged picture only
once per room. A cache of decoded BG character rows would gain at most another 3 %,
before invalidating it on VRAM writes, so it was left out. No single larger lever
remains: the sound model and BG decoding are near their floor without changing the
model's exactness.

## Build and run

Requirements on the build machine: Rust (rustup, stable), on Windows Visual Studio
with the C++ desktop workload (MSVC, Windows SDK, CMake). The first build downloads a
prebuilt V8 library and compiles SDL3.

```sh
cd standalone
cargo build --release
./target/release/shadowrun
```

For a program that runs on its own, pack the game files first and then build
(user decision 2026-12-17: the files are embedded in the program):

```sh
npm run build:standalone   # standalone/target/release/Shadowrun Enhanced.exe
```

[tools/build-standalone.mjs](../tools/build-standalone.mjs) packs the game files into
`standalone/target/game.pak`, runs `cargo build --release` and copies the program to
its product name (user decision 2026-12-18): `Shadowrun Enhanced.exe` on Windows,
`Shadowrun Enhanced` elsewhere. Rust crate names cannot hold a space, so Cargo itself
still builds `shadowrun(.exe)`. `npm run release:standalone` also writes the versioned download
archive `release/Shadowrun-Enhanced-<version>-Windows-x64.zip` and its SHA-256 checksum
(`.zip.sha256`); the web start screen links to the archive
(docs/START-SCREEN.md, "Download").

Set `CARGO_TARGET_DIR` to build into a separate directory while another copy
of the program is running.

[tools/pack-standalone.mjs](../tools/pack-standalone.mjs) takes the files the
production web edition ships from `src/` and `assets/` and the host's scripts in
`standalone/js/`, each compressed with raw deflate (810 files, 8.4 MiB in 2.2 MiB on
2026-12-17). The Tribute soundtrack stays out (user, 2026-12-17). [build.rs](build.rs)
embeds the pack (or the file named by `SHADOWRUN_PACK`) and
[src/pack.rs](src/pack.rs) serves every game file read from it. Without a pack the
build warns and the program needs the repository. `SHADOWRUN_ROOT` and a repository
found above the program or the working directory take precedence over the pack, so
a development build in the repository always runs the current files. Rebuild the
pack whenever game or host scripts change.

`npm run check:standalone` runs rustfmt's check, Clippy with warnings as errors and
the unit tests; `npm run test:block` and `npm run verify:release` run them when the
Rust code changed (docs/WORKFLOW.md, "Block checks").

On Windows, CMake ships with Visual Studio; put
`Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin` on `PATH` if `cmake` is not
found. The C runtime is linked statically ([.cargo/config.toml](.cargo/config.toml)), so
the program needs no Visual C++ runtime.
The Windows executable starts as a GUI application. Fatal startup errors still
appear in a message box. For diagnostic output, launch it with standard output
and error redirected to files.

On Linux (checked on Ubuntu 24.04 under WSL2 with WSLg), install the build tools and
the headers SDL3 builds against, then Rust with rustup:

```sh
sudo apt-get install build-essential cmake git curl pkg-config python3 \
  libx11-dev libxext-dev libxrandr-dev libxcursor-dev libxfixes-dev libxi-dev \
  libxss-dev libxtst-dev libxkbcommon-dev libwayland-dev wayland-protocols \
  libdecor-0-dev libegl-dev libgl-dev libgles-dev libdrm-dev libgbm-dev \
  libpulse-dev libpipewire-0.3-dev libasound2-dev libudev-dev libdbus-1-dev
```

The Linux program links only the C library; SDL loads X11 or Wayland, OpenGL and the
sound system at run time. It needs OpenGL 4.3 core (Mesa provides it). Under WSL, Mesa
falls back to software rendering, which is too slow for the CRT filter; the program
then selects Mesa's d3d12 driver itself (`GALLIUM_DRIVER=d3d12`, the Windows GPU)
unless `GALLIUM_DRIVER` is set.

The program finds the game files (`src/`, `assets/`, `standalone/js/`) in
`SHADOWRUN_ROOT`, in the first folder above itself or the working directory that
holds them, or else in its embedded pack.
The data folder is `%APPDATA%/Shadowrun Enhanced` on Windows and
`$XDG_DATA_HOME/Shadowrun Enhanced` (default `~/.local/share`) on Linux. A
former `Shadowrun` data folder is moved to the new name at the first start when no
`Shadowrun Enhanced` folder exists yet ([src/js.rs](src/js.rs), `data_dir`).

The standalone uses the version in [Cargo.toml](Cargo.toml). The current version
appears under **About this game** and on the command line with
`"Shadowrun Enhanced.exe" --version` (`./"Shadowrun Enhanced" --version` on Linux).
On Windows, the executable's Properties dialog also shows the product name and
the Cargo version in its Details tab.
Bump the Cargo version for a standalone release and update `Cargo.lock`.
Use a patch increment for fixes and a minor increment for new features before
1.0. The release command reads the version from the executable for the ZIP name
and updates the web download link after writing the archive and checksum.

After publishing a Windows release, download the ZIP from the public download
link in a browser on a fresh Windows system with Microsoft Defender Antivirus
enabled. Extract the ZIP, check the executable's Details tab against the release
version, and start the game. Record whether it starts immediately, starts after a
cloud check, or is blocked. For a block, record the Windows Security protection
history entry.

On Windows, **Options > Check for updates** reads the version metadata published
alongside the Windows archive on GitHub. If a newer version is available, the
menu offers its ZIP download in your browser. The option checks only on demand.

- Press **Esc**, **Home** or **Select+Start** for the pause menu. **Save game**
  writes a new file while Jake can move freely. Saving at a bed also adds a
  library entry. **Load game** shows the newest games first, with a preview, room
  and save time when available. It asks before replacing the running game and
  takes Jake to the saved room's entrance. The start screen offers **Continue**
  for the most recent readable save and **Load game** for choosing a save.
  **Start new game** begins the usual boot and intro sequence.
- **Debug room** in the pause menu takes Jake to the hidden room while he can
  move freely. The invisible exit at the bottom centre returns to the previous
  room. Press **Esc** to close the pause menu and resume play.
- Each game lives in its own `.shadowrun` bundle in the data folder's `saves`
  directory. The first launch copies each valid slot from an older
  `shadowrun.srm` and keeps any matching preview and date from `save-details.json`.
  The original files stay available for use with earlier versions.
- The standalone title menu offers **New Game** and **Credits**. Use
  **Options > Controls** for bindings and **Options > Audio** for volume.
  The game starts with the original default sound and control modes even if
  an imported SRAM file contains different settings.
- **Options > Save files > Import .srm** accepts 8 KiB and 16 KiB SRAM files and
  adds a separate library entry for every valid occupied slot.
  **Export .srm** exports the selected game as an 8 KiB file with its save in slot 1.
  File selection uses SDL's system dialogs. On Linux these need a desktop file
  chooser, such as an XDG Desktop Portal backend or Zenity.
- **Options > Game > Highlight objects** is on by default and can be changed
  during play. The chosen value is saved in `settings.json`.
- **Options > Cheats** toggles health, money, attributes and skills, and spells.
  Changes take effect at the game's next input read. The switches start off at
  each program launch. Saved games retain changes to Jake's stats, money and spells.
- **Options > Recording** exports the session recording as the page does
  ([docs/RECORDING.md](../docs/RECORDING.md)): a save dialog proposes
  `Shadowrun-recording-<time>.json`. The menu holds the pictures, so the worker
  waits in `Atomics.wait` and takes no messages; the request is a host flag that
  the game isolate serves after each wait slice and on a 100 ms timer, through
  the worker's own synchronous handler ([src/recording.rs](src/recording.rs),
  [js/recording.mjs](js/recording.mjs)). After a game fault the program first
  keeps the recording in `recordings/` of the data folder and names the file in
  its error message.

Controls (defaults; keyboard and mouse can be changed on the Controls page of the options,
in the page's model of [controls.mjs](../src/browser/controls.mjs): js/display.mjs keeps
the bindings in settings.json and hands input.rs a table of inputs and pad bits; Esc, P,
F9 and F11 cannot be bound; the gamepad layout is fixed, as on the page):

- Keyboard: WASD or arrows move, F is A, B is B, X is X, Y is Y, Q is L, E is Start,
  G is Select, Backspace is Back (Esc opens the menu).
- Mouse on the picture: left L (examine), middle B, right R (acts by context), wheel
  as in the browser.
- Gamepad (SDL's positional layout, as the W3C standard mapping): bottom B, right A,
  left Y, top X, shoulders and triggers L and R, Back is Select, Start, D-pad and left
  stick move.
- Esc, Home or Select+Start open the menu: arrows or WASD choose, left and right
  change a value, Enter or Space accept, Esc or Backspace go back; on the gamepad
  the D-pad or left stick, south or Start accept, east goes back; the mouse chooses,
  a left click on < or > steps a value (fixed arrows; an arrow is left out at the end of the range), on the label it accepts, right click goes back.
- P pauses, F9 switches the CRT picture, F11 switches full screen.

## Status

The first cut (2026-12-17) runs intro, title, menu and play on Windows and Linux with
picture, sound, keyboard, mouse, gamepad and saves; the gamepad is not yet tried on
hardware. The start screen, options and manual use the game's original pixel style.
The audio output chain runs as in the browser
(no underrun over a measured 50 s of intro, menu and play). The CRT picture runs as in
the browser, framed by the monitor bezel; the menu holds the video and audio settings. Linux (2026-12-17, Ubuntu
24.04 under WSL2 on the GPU through d3d12): picture, CRT, sound and keyboard checked;
mouse and gamepad not yet. The remaining browser feature
([src/browser/start.mjs](../src/browser/start.mjs)) is the Tribute soundtrack
(prepared only). Linux packages follow once the standalone is
complete (user decision 2026-12-18).

Display P3 output is deliberately not implemented (user decision 2026-12-18). The
page's tube writes Display P3 where the browser can tag its buffer, because the
modelled P-22 red lies just outside sRGB (docs/CRT-FILTER.md). The standalone
always writes sRGB: an OpenGL window cannot tell Windows that its pixels are P3
without a different output chain, which tends towards HDR (not wanted), and on
Linux it depends on the compositor. The gain would be a slightly more saturated red
on P3 displays only.
