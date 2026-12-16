# How the game works

A plain-language tour of this port: where the game data comes from, how the
"VM" runs the original scripts, and what happens every frame until a picture
and sound reach the browser. Detailed contracts live in [docs/](docs/); this
page is the map.

## The big idea

The original Shadowrun cartridge contains two kinds of things:

1. **Machine code** for the SNES processor (65816): the engine that moves
   characters, draws the screen, reads the controller and plays sound.
2. **Data**: rooms, graphics, palettes, texts, music and about 940 small
   **scripts** written in Beam Software's own bytecode language. The scripts
   describe the story: who stands where, what a character says, what happens
   when you use an item.

This port does **not emulate** the SNES. Instead:

- the engine code was translated by hand into readable JavaScript
  (`src/game/`, `src/state/`, `src/frontend/` and others),
- the scripts were **decompiled** into JavaScript generator functions
  (`src/scripts/`),
- tools extracted the game data into `assets/`, so no ROM file is needed to
  play. The game uses decoded records for content such as rooms, objects and
  texts. A small set of bytes retains its original form for compatibility.

The result runs natively in the browser. Golden trace tests
(`tools/golden-*.test.mjs`) check pixels, game state, saves and audio against
recorded reference traces for selected gameplay scenarios.

## The "VM": scripts, tasks and natives

In the original, a small virtual machine (the script interpreter) runs many
scripts side by side. The port keeps that model, in plain JS:

| Part           | What it is                                                                                                                 | Where                                                            |
| -------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **Script**     | One decompiled story routine, a JS generator (`function*`). It runs until it needs the engine, then `yield`s a call.       | [src/scripts/](src/scripts/)                                     |
| **Task**       | One running script with its arguments and its position. Up to 48 tasks exist at once (one per character, door, event ...). | [src/script/tasks.mjs](src/script/tasks.mjs)                     |
| **Scheduler**  | Visits every ready task once per frame ("round"), handles waits, child scripts and events.                                 | [src/script/scheduler.mjs](src/script/scheduler.mjs)             |
| **Native**     | An engine function a script may call: move an object, show a dialog, add karma, play a sound. About 150 of them.           | [src/script/natives.mjs](src/script/natives.mjs), `native-*.mjs` |
| **Game state** | Named, typed fields for objects, party, rooms, menus and so on. Scripts and natives read and write it by name.             | [src/state/](src/state/)                                         |

How a task proceeds:

- The scheduler starts the task's generator. The script computes and decides.
- When the script calls a native (for example "walk to this point"), it
  yields. The scheduler runs the native and hands the result back.
- When a script says "wait", it tells the scheduler what to wait for: a
  number of frames, or events such as _talked to_, _arrived_, _animation ended_
  or _defeated_ (see `EVENT` in [src/scripts/runtime.mjs](src/scripts/runtime.mjs)).
  The task sleeps until that happens and the round skips it.
- A script can start another script as a child task and wait for it.
- Some natives take several frames (a dialog box, a menu). They **pause**,
  and the whole loop continues at the next frame exactly where it stopped.

## From power-on to the main loop

The game loop ([src/script/game-loop.mjs](src/script/game-loop.mjs)) is one
long generator that follows the original program flow:

1. **Reset**: the hardware state is set up as after power-on.
2. **Startup**: boot screens and the transfer of the sound program.
3. **Owner** (`src/frontend/`): intro, title, start menu, attract demo, load
   and new game. It returns the player's choice.
4. **Game start** ([src/game/game-start.mjs](src/game/game-start.mjs)): builds
   the first room, the party and the starting tasks.
5. **Main loop**, once per frame, until game over, quit or reload; then back
   to step 3.

One frame of the main loop ([src/game/frame-loop.mjs](src/game/frame-loop.mjs)):

- **End of frame**: wait for the next frame, apply colour effects and palette
  cycles, read the controller, move the glove (the mouse pointer) and carry
  out its action (talk, use, attack ...).
- **Scheduler round**: every ready script task gets its turn.
- **Update**: check room zones and exits, scene requests, hits, object motion
  and animation, the party's formation, the camera, the tile buffers, the
  sprite list, notices and time limits.

### Frame timing

The original SNES sometimes needed more than one frame to finish its work.
The port advances the game's frame interrupt (NMI) at explicit waits instead
of counting SNES CPU cycles. While the game waits for the sound driver,
audio time can advance and the browser can show idle pictures even with the
frame interrupt disabled.
See [src/vm/frame-events.mjs](src/vm/frame-events.mjs).

## Picture and sound

- **Picture** work is moving behind the platform interface. For example, the
  game asks to open a portrait window or stage a scene picture.
  [src/platform/](src/platform/) translates those requests into SNES-style
  tiles, palettes, sprites and window settings. The typed picture state
  describes the resulting frame, and the renderer turns that description
  into pixels. See [picture-video.mjs](src/video/picture-video.mjs) and
  [frame-renderer.mjs](src/video/frame-renderer.mjs).
- **CRT filter** (`src/crt/`): an optional WebGL model of the signal path to a
  Sony PVM CRT monitor.
- **Sound** (`src/apu/`): the original sound driver, lifted to JS, feeds a model
  of the SNES sound chip (DSP) at 32 kHz. The browser plays the samples through
  an audio worklet, optionally with the modelled analogue output filters.

## Where it runs in the browser

- The **start page** manages language, controls and settings and starts the
  worker while the loading animation runs. See [start.mjs](src/browser/start.mjs).
- The **game worker** loads and validates the data package from `assets/` off
  the main thread. `LiveGame` owns the game loop, picture state and sound unit.
  The worker sends picture updates and audio samples to the page. See
  [game-worker.mjs](src/browser/game-worker.mjs) and [live-game.mjs](src/video/live-game.mjs).
- The page shows pictures at 50 Hz or about 60 Hz, sends the controller,
  keyboard and mouse input back, and stores saves in the original `.srm`
  format.

## Diagram

```mermaid
flowchart TD
    subgraph Build["Once, in tools/"]
        ROM["Original ROM"] --> EXTRACT["Extractors and decompiler"]
        EXTRACT --> ASSETS["assets/: rooms, graphics, texts, music"]
        EXTRACT --> SCRIPTS["src/scripts/: 937 decompiled scripts"]
    end

    subgraph Page["Browser page"]
        START["Start page: settings, language and worker startup"]
        INPUT["Pad, keyboard, mouse"]
        SHOW["Show picture at 50 or 60 Hz"]
        CRT["Optional CRT filter"]
        AUDIO["Audio worklet and output filters"]
        SAVE[".srm save files"]
    end

    subgraph Worker["Game worker"]
        CONTENT["Load and validate game content"]
        LIVE["LiveGame"]
        LOOP["Game loop"]
        RESET["Reset and startup"]
        OWNER["Owner: intro, title, menus"]
        GSTART["Game start: first room, party, tasks"]
        FRAME["Main loop: one frame"]
        EOF["End of frame: wait, palettes, input, glove"]
        ROUND["Scheduler round"]
        UPDATE["Update: zones, motion, camera, sprites"]
        TASKS["Tasks: up to 48 running scripts"]
        NATIVES["Natives: about 150 engine functions"]
        STATE["Game state: named fields"]
        PLATFORM["Platform: SNES-style presentation"]
        PICTURE["Picture state and renderer"]
        APU["Sound driver and DSP model"]
    end

    ASSETS --> CONTENT
    SCRIPTS --> TASKS
    START --> CONTENT --> LIVE
    LIVE --> LOOP
    LOOP --> RESET --> OWNER --> GSTART --> FRAME
    FRAME --> EOF --> ROUND --> UPDATE
    UPDATE -->|"next frame"| FRAME
    UPDATE -->|"game over, quit, reload"| OWNER
    ROUND --> TASKS
    TASKS -->|"yield a call"| NATIVES
    NATIVES -->|"result"| TASKS
    TASKS -->|"wait for frames or events"| ROUND
    NATIVES --> STATE
    UPDATE --> STATE
    EOF --> STATE
    STATE --> PLATFORM --> PICTURE
    STATE --> APU
    INPUT --> EOF
    PICTURE -->|"pixels per frame"| SHOW
    SHOW --> CRT
    APU -->|"32 kHz samples"| AUDIO
    STATE <--> SAVE
```

## Further reading

- Goals and direction: [docs/STRATEGY.md](docs/STRATEGY.md)
- Readable, system-agnostic rebuild (current work): [docs/READABLE-GAME.md](docs/READABLE-GAME.md)
- Scripts and their decompiled form: [docs/SCRIPT-LANGUAGE.md](docs/SCRIPT-LANGUAGE.md)
- Sound driver: [docs/SOUND-DRIVER.md](docs/SOUND-DRIVER.md)
- Frame descriptions and renderer: [docs/FRAME-DESCRIPTION.md](docs/FRAME-DESCRIPTION.md)
- CRT filter: [docs/CRT-FILTER.md](docs/CRT-FILTER.md)
- Working process and tests: [docs/WORKFLOW.md](docs/WORKFLOW.md)
