# Standalone host

The game as a native program for Windows and Linux, without a browser or browser
engine. User decision 2026-12-17: no browser engine; Rust host; Windows and Linux
first, Android and iOS later.

## How it works

- **Game thread** ([src/game.rs](src/game.rs)): one V8 isolate (the `v8` crate, with
  JIT) runs [js/prelude.js](js/prelude.js) and then [js/main.mjs](js/main.mjs), which
  loads the unchanged game worker [src/browser/game-worker.mjs](../src/browser/game-worker.mjs)
  straight from the repository. Every change to the JavaScript game therefore reaches
  the standalone program without porting.
- **Prelude**: the few web APIs the worker and its imports use (`self`, `postMessage`,
  `fetch` of package files, `URL`, `TextDecoder`, timers, `crypto.getRandomValues`,
  `performance.now`, `atob`/`btoa`). `Atomics.wait` on the shared input words waits in
  the host.
- **Page role** ([js/main.mjs](js/main.mjs)): loads the game data, starts a session with
  shared input words and hands pictures, sound and saves to the host.
- **Display thread** ([src/main.rs](src/main.rs)): SDL3 (built from source and linked
  statically) for the window, an OpenGL 4.3 core context and the input. Each picture is shown
  when its sound starts to be heard; the pictures taken from the game count as shown,
  which paces the worker exactly as the page does (`LEAD` in game-worker.mjs). It
  takes pictures while the sound in flight is below the device stream, the worklet
  queue's prebuffer and one picture period (about 84 ms at the default prebuffer).
- **Audio thread** ([src/audio.rs](src/audio.rs)): a second V8 isolate runs
  [js/audio.mjs](js/audio.mjs) with the unchanged audio worklet
  [src/browser/audio-worklet.mjs](../src/browser/audio-worklet.mjs) (bus mix, PAL
  output model, master volume, limiter) in an AudioWorklet scope
  ([js/worklet-scope.mjs](js/worklet-scope.mjs)) at 32 kHz, as the page's
  AudioContext runs. It keeps 768 rendered frames in the SDL stream (Float32 stereo;
  SDL resamples to the device) and publishes the pairs heard. Settings are the page's
  defaults: output model on, default profile, every volume at 0 dB.
  `SHADOWRUN_AUDIO_LOG=1` prints the worklet's report every five seconds.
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
  window, centred at the output's aspect. Without a bezel the tube shows the largest
  picture, as the page does with its bezel off. F9 switches between tube and plain
  pixels; the mouse maps through the tube's geometry (`crt.toSource`).
  `SHADOWRUN_DISPLAY_LOG=1` prints the canvas layout.
- **Input** ([src/input.rs](src/input.rs)): keyboard, mouse and gamepad as the page
  reads them, with the default bindings of
  [controls.mjs](../src/browser/controls.mjs). Mouse buttons count on the picture and
  are released anywhere; the pointer word carries the SNES pixel and a movement
  counter; the wheel counts whole steps. The mouse cursor hides over the open glove.
- **Shared words** ([src/shared.rs](src/shared.rs)): the layout of
  [src/browser/shared-input.mjs](../src/browser/shared-input.mjs).

Measured on the reference machine (Ryzen 7 5800X3D, GeForce RTX 4070): about 17 % of
one core with the CRT picture (8 % without), 260 MB working set in play; the game core needs 0.85 ms per picture with the JIT. The
same core without a JIT needs about 18 ms per picture (`node --jitless
tools/live-benchmark.mjs`), so an interpreter-only engine is not enough.

## Build and run

Requirements on the build machine: Rust (rustup, stable), on Windows Visual Studio
with the C++ desktop workload (MSVC, Windows SDK, CMake). The first build downloads a
prebuilt V8 library and compiles SDL3.

```sh
cd standalone
cargo build --release
./target/release/shadowrun
```

On Windows, CMake ships with Visual Studio; put
`Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin` on `PATH` if `cmake` is not
found. The C runtime is linked statically ([.cargo/config.toml](.cargo/config.toml)), so
the program needs no Visual C++ runtime.

The program finds the game files (`src/`, `assets/`, `standalone/js/`) in the first
folder above itself or the working directory that holds them, or in `SHADOWRUN_ROOT`.
The save (cartridge SRAM) is `%APPDATA%/Shadowrun/shadowrun.srm` on Windows and
`$XDG_DATA_HOME/Shadowrun/shadowrun.srm` (default `~/.local/share`) on Linux.

Controls (the browser defaults of [controls.mjs](../src/browser/controls.mjs)):

- Keyboard: WASD or arrows move, F is A, B is B, X is X, Y is Y, Q is L, E is Start,
  G is Select, Escape is Back.
- Mouse on the picture: left L (examine), middle B, right R (acts by context), wheel
  as in the browser.
- Gamepad (SDL's positional layout, as the W3C standard mapping): bottom B, right A,
  left Y, top X, shoulders and triggers L and R, Back is Select, Start, D-pad and left
  stick move.
- P pauses, F9 switches the CRT picture, F11 switches full screen.

## Status

The first cut (2026-12-17) runs intro, title, menu and play on Windows with picture,
sound, keyboard, mouse, gamepad and saves; the gamepad is not yet tried on hardware. The
start screen, options and manual will be drawn in the game's original pixel style (user
decision 2026-12-17). The audio output chain runs as in the browser (no underrun over a
measured 50 s of intro, menu and play). The CRT picture runs as in the browser. Not yet
carried over from the page ([src/browser/start.mjs](../src/browser/start.mjs)): the
monitor bezel, CRT controls and Display P3 output, the Tribute soundtrack (prepared
only), options for volume and output model, key bindings, start screen, manual, save
slots and save previews, recordings, cheats, language switch and the 50/60 Hz switch.
Packaging the game files into the program and the Linux build are open too.
