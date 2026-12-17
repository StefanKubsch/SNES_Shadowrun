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
  statically) for the window, the 4:3 picture, the sound and the keyboard. Each picture
  is shown when its sound starts playing; the pictures taken from the game count as
  shown, which paces the worker exactly as the page does (`LEAD` in game-worker.mjs).
- **Shared words** ([src/shared.rs](src/shared.rs)): the layout of
  [src/browser/shared-input.mjs](../src/browser/shared-input.mjs).

Measured on the reference machine (Ryzen 7 5800X3D): about 8 % of one core and
220 MB working set in play; the game core needs 0.85 ms per picture with the JIT. The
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

Keys (the browser defaults of [controls.mjs](../src/browser/controls.mjs)): WASD or
arrows move, F is A, B is B, X is X, Y is Y, Q is L, E is Start, G is Select, Escape is
Back. P pauses, F11 switches full screen.

## Status

The first cut (2026-12-17) runs intro, title, menu and play on Windows with picture,
sound, keyboard and saves. Not yet carried over from the page
([src/browser/start.mjs](../src/browser/start.mjs)): the CRT picture, the audio output
chain (volume, PAL output model, limiter) and the Tribute soundtrack, gamepad and
mouse, options and key bindings, start screen, manual, save slots and save previews,
recordings, cheats, language switch and the 50/60 Hz switch. Packaging the game files
into the program and the Linux build are open too.
