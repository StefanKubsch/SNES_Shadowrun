# Readable, system-agnostic game

User decisions of 2026-11-27. This plan follows the state model rebuild
([STATE-MODEL-REBUILD.md](STATE-MODEL-REBUILD.md)) and the removal of the register-level
code ([REGISTER-COMPAT-BOUNDARY.md](REGISTER-COMPAT-BOUNDARY.md)).

## Goal

The product code (`src/`) knows nothing about the SNES: no WRAM or ROM addresses, no
banks, direct page words or data bank, no hardware registers and no SNES concepts such
as DMA, HDMA channels, OBJSEL or VRAM word addresses. All game data and content are
readable records, tables and arrays, addressed by name or index. The code is plain game
logic that a person can follow and that ports to simpler systems (for example Amiga or
C).

Knowledge of the original layout stays in `tools/` only: the extractors that turn the
ROM into assets, and the projection that maps the game state back to the original
layout for the golden traces.

## Starting point (measured 2026-11-27)

- 453 modules, 55,220 lines in `src/`.
- 1,253 ROM address literals in code (comments excluded) in 127 files; the largest are
  the lookup tables, the native target tables (146 entries each), line of sight and the
  game NMI.
- 158 files import the 707 WRAM address constants of `src/data/wram.mjs`; 389
  direct page constants (`DP_…`).
- 27 files use hardware registers.
- The content is decoded in `assets/` (60 files: rooms, objects, kinds, texts,
  palettes, pictures, portraits, sound, …), but `src/data/cartridge.mjs` writes it back
  into a ROM address image, and the code reads it through addresses.
- The 937 scripts run as bytecode on an interpreter; natives are found by their ROM
  entry address.

## Decisions (2026-11-27)

1. **Reference: golden traces only.** The golden traces (tools/golden/) stay binding
   through a projection in `tools/` that maps the new state to the original layout. The
   frozen lift and caller vectors (tools/lift-vectors/) and the register forms that serve
   them are given up; paths the traces do not reach are no longer compared.
2. **Save files stay `.srm`-compatible**, through one serializer between named fields
   and the file's bytes. No other code knows the save format.
3. **The scripts are decompiled now** into readable code; the bytecode interpreter,
   task frames and native tables by address go.
4. **Pilot: the dialog** with portraits and windows, as the pattern for every later
   subsystem.
5. **No references to WRAM, ROM or hardware** in `src/` (user, 2026-11-27).
6. **Platform boundary** (user, 2026-11-27): game logic and data in `src/` are
   agnostic; the platform layer (renderer, audio player, input) implements the drawing,
   sound output and input for its system. The browser renderer keeps reproducing the
   original picture from tiles and palettes, so the golden pictures stay pixel-identical;
   another system (Amiga) would bring its own platform layer. The SNES presentation
   layer lives in `src/platform/`: the game calls it in neutral terms (show these
   portraits, open the portrait window this far), and it turns them into the original's
   video memory, HDMA tables and register writes. tools/agnostic-counts.mjs counts it
   apart and the ratchet does not limit it.
7. **Audio is sample-identical** (user, 2026-11-27): music and effects become note
   sequences, instruments and samples played by a neutral mixer that reproduces the
   original filters, envelopes, pitch interpolation and echo; the golden audio check
   compares the mixed samples.

## Golden traces during the rebuild

- Binding: the picture (rendered pixels), the game state through the projection, and
  the save data.
- The video memory hash becomes diagnostic once the presentation no longer has video
  memory (phase 5). The audio hash covered the DSP registers and the sound processor
  memory through phase 7 part A; since 2026-12-16 (part B, first block) it covers the
  mixed samples of each frame.
- Pokes of the test plans (WRAM writes) go through the projection's named fields.
- A deliberate difference is recorded in [BUGFIXES.md](BUGFIXES.md) and the trace is
  recorded again in the same block, with the reason in the commit.

A ratchet test counts the remaining address literals, WRAM constant imports, `DP_`
names and hardware register imports in `src/`; the counts may only fall.

## Replace and delete in the same block (user decision 2026-12-05)

Until 2026-12-05 the phases built each new path beside the old one and left deletion
to a final retirement group, so `src/` grew from 82,449 to 90,146 lines between
2026-11-29 and 2026-12-05. From now on:

1. **A block deletes the path it replaces, in the same commit.** The old reader, byte
   view, bridge or compatibility wrapper goes once its regular consumers use the new
   path. An exhaustive comparison with the old path runs in the block's test (in
   `tools/`, against the raw reader there) and does not stay in `src/` as a second
   implementation.
2. **Line ratchet.** tools/agnostic-ratchet.test.mjs also limits the code lines of
   `src/` outside `src/browser/` and `src/crt/` (78,183 at d7b477d). Each block lowers
   the ceiling to its new count. Raising it needs a stated reason in the commit
   message, for example a new game feature.
3. **Groups delete their own sources.** Each phase 4 group removes its readers in
   `src/data/` and its share of the cartridge image when it closes;
   `cartridge-retirement` only removes what no group owns. The same applies to the
   presentation (phase 5), input (phase 6) and audio (phase 7) bridges.

Exceptional original indices with a permanent contract keep their isolated provider;
that is not a reason to keep the general old path.

## Lean runtime (user decision 2026-12-06)

Use the remaining migrations to remove repeated work together with the old paths.
Prepare immutable content once during validation; pass shared records directly to
consumers. Avoid repeated searches, decoding, copies and temporary wrappers in hot
loops. Keep mutable sources live and retain exceptional access and publication order.
Do not add caches without a measured need or keep duplicate representations after
retiring their consumers. Measure changed workloads before and after each relevant
block, with golden traces binding as before. Microbenchmarks describe their workload,
not browser FPS; rendering, audio and startup need separate measurements.
User clarification today: resource efficiency is the goal. Assess total CPU work,
allocations and retained memory, including the cost of loading and worker cloning.
Do not use frame-rate gains as the acceptance criterion.

## Phases

0. **Clear the old references.** Delete the frozen vector tests, tools/lift-vectors/,
   the register forms and the harnesses only they use. Add the ratchet test.
1. **Pilot: dialog.** The dialog records, portraits and topics as readable data; the
   dialog state (current record, portraits, windows, topic list) as a state object; the
   portrait window and its opening animation as a neutral presentation element (a
   rectangle that opens and closes) instead of HDMA tables and window registers. The
   module `src/system/native-dialog-portrait.mjs` disappears.
2. **Scripts.** A decompiler in `tools/` turns the 937 scripts into readable code with
   named variables and calls of named game functions; the interpreter, opcodes, task
   frames and native tables go. The scheduler runs the decompiled scripts as
   coroutines.
3. **Game state.** The remaining WRAM state moves into named state modules (objects,
   party and runners, rooms and camera, windows and text, combat, matrix, front end,
   timers and flags). The save serializer maps the saved fields to the `.srm` format.
4. **Data.** The code reads the decoded records directly (rooms, objects, kinds,
   actions, pictures, palettes, texts, tables); the cartridge address image goes.
5. **Presentation.** The frame description uses neutral terms: tile layers, sprites,
   palettes, screen rectangles (windows), fades and colour effects. SNES modes, VRAM
   addresses and register writes go.
6. **Input.** Pad bits become named buttons.
7. **Audio.** Part A draws the platform boundary; part B builds the neutral player of
   decision 7 (see "Phase 7 completion").

Each phase is split into subsystem blocks with `npm run test:block` and the golden
traces; release and push as in [WORKFLOW.md](WORKFLOW.md).

### Phase 3 completion

The remaining completion groups and their exit criteria are maintained only in
`phase3_completion` in [PROJECT-STATUS.json](PROJECT-STATUS.json). These groups are
scope boundaries, not a promise of one commit each or an estimate of elapsed time.
The numbered progress entries below record delivered changes; their count is not
a denominator for phase completion.

A named accessor over the old workspace is an intermediate result. A group closes
when its game state has named ownership and no longer requires that workspace.
Any dependency deferred to data, presentation, input or audio needs a specific
contract and destination phase. The state schemas, diagnostic projection, saved
format and recording compatibility must be considered together. Helper/import
counts locate dependencies but do not establish a completion percentage.

Run `node tools/game-state-inventory.mjs` for the current provider/import counts,
consumer findings and completion-group status. Its test rejects new raw helper
imports/re-exports, explicit byte-image indexing and bank-zero methods in game,
browser, frontend, intro, Matrix and script consumers. Screen transfer setup is the one
individually classified remaining boundary; the recording format's state hash belongs
to the storage adapter src/storage/recording-image.mjs, beside the .srm serializer.
State providers that import a workspace bridge or call a bank zero bus method are
listed with a reason and destination in PROVIDER_BOUNDARIES; other layers require their own migration review.
The scan is not a data-flow proof: arbitrary aliases, indirect calls and ambiguous
content or presentation bus reads remain outside its automatic classification. Its
helper **import** count differs from the baseline's lexical helper-name count.

Decision (user, 2026-12-04): an index past its table that the original resolves
through its data bank is original behaviour and a permanent compatibility contract
(`contract:original-index` in PROVIDER_BOUNDARIES). This covers the object none
index, the object list carry, the Matrix text queue carry and the topic list overflow.
Each stays isolated in its provider, is listed under `permanent_contracts` of its
group and does not block that group from closing. The inventory test pins the set,
so a new path of this kind needs its own review.

### Phase 4 completion

The eight content groups and their exit criteria are maintained only in
`phase4_completion` in [PROJECT-STATUS.json](PROJECT-STATUS.json). They describe
subsystems, not eight commits or a completion percentage. Start with entity
records, follow their action and room dependencies, then migrate scene, text,
lookup and graphics sources before retiring the cartridge image.

Load validated assets once and pass the decoded records through the page, worker
and LiveGame to their content consumers. Golden traces must exercise that same
path. Compare every migrated record with the existing byte view in the block's test,
then delete the replaced reader from `src/` in the same commit (see "Replace and delete
in the same block"), and verify that regular queries still work when address reads
throw. Preserve editable assets,
language selection, saved references and explicit original-index behaviour.

Until their consumers migrate, actor numbers and saved-record references retain
their existing identifiers, and text names retain the printer's identifiers. Raw
ROM comparisons and exceptional indices keep the existing byte readers. Keeping
those compatibility bytes does not close cartridge-retirement. Moving the bytes
or wrapping an address reader alone is not decoded content. Presentation encoding
belongs to phase 5; audio playback belongs to phase 7, with their content transport
reviewed before retiring the image.

### Phase 5 completion

Accepted by the user on 2026-12-11. The completion groups and their exit criteria are maintained only
in `phase5_completion` in [PROJECT-STATUS.json](PROJECT-STATUS.json); this section
states the approach.

Phase 5 applies decision 6 (platform boundary). Game code (`src/game`, `src/frontend`,
`src/matrix`, `src/cutscene`, `src/intro`, `src/system`, `src/vm`, `src/state`) states
what the screen shows in neutral terms: tile layers with a tile set, a map and a
scroll position; sprites with position, picture, palette, priority and flips; palette
slots and colours; screen rectangles (windows); fades, brightness and colour effects;
and requests to show decoded pictures, texts and maps. The SNES presentation layer in
`src/platform/` and `src/video/` turns these into video memory, OAM, CGRAM, H-DMA
tables, DMA transfers and register values. The browser renderer keeps drawing from that
layer, so the golden pictures stay pixel-identical.

Starting point (2026-12-11, 3afda62): 148 SNES-style video calls (VRAM, DMA, H-DMA,
OAM, CGRAM and register setters of PictureVideo) in 16 files outside `src/video/` and
`src/platform/`; 725 lines naming VRAM, DMA, H-DMA, OAM or CGRAM in 69 such files;
hardware register imports in 25 files (11 of them presentation, the others audio,
input and system); `src/platform/` holds 687 lines.

Rules for the blocks:

1. **The game owns state, the platform owns encoding.** A presentation buffer in work
   RAM (OAM buffer, H-DMA tables, window map and text tile buffers, NMI job lists,
   VRAM upload records, camera map columns and rows) moves into the platform layer
   once its producers speak neutral terms. The golden projection in `tools/` reads it
   from there, so the state hash stays byte-identical without re-recording; a
   deliberate re-recording is named in the block's commit as in phase 4.
2. **Replace and delete in the same block** applies unchanged: the SNES-style call
   and its game-side encoding go in the commit that adds the neutral call. Code moved
   into `src/platform/` must be hardware translation only; game decisions do not move
   there to escape the line ratchet. Since 2026-12-11 (user decision, step 490) the line
   ratchet leaves `src/platform/` out, as decision 6 intended; tools/agnostic-counts.mjs
   reports its lines apart.
3. **Transfer sources become content references.** The transfer sources deferred from
   phase 4 (VRAM upload records, palette cycle table and request pointers, NMI
   portrait and window uploads, camera map uploads, the ending palette copy into
   81:FF40) carry picture, palette, stream or map references; only the platform
   resolves them to bytes.
4. **Hardware sources.** Blocks that change H-DMA, window, colour math, OAM or VRAM
   transfer semantics in the platform layer cite the relevant chapter of the Nintendo
   manuals (Book I) in their source contract, as AGENTS.md requires.
5. **Lean runtime** applies: the neutral calls must not add per-frame allocations or
   copies compared with the current path; measure the changed workloads per block.

### Phase 6 completion

Accepted by the user on 2026-12-15. The completion groups and their exit criteria are
maintained only in `phase6_completion` in [PROJECT-STATUS.json](PROJECT-STATUS.json);
this section states the approach.

Phase 6 applies decision 6 (platform boundary) to input. Game code reads named
buttons and a neutral pointer; the platform layer (`src/platform/` and the browser)
reads the controller, keyboard, gamepad and mouse and turns them into those terms.
Another system would bring its own input layer.

Starting point (2026-12-15, c4239bb): 13 `PAD_` constants in `src/data/wram.mjs`
with 48 references in 15 files outside `src/browser/`; 8 raw button mask literals in 6
files, 5 of them in decompiled scripts (`held & 0xf0f0`); the joypad read through
`HVBJOY` and `STDCNTRL1L` in `src/system/joypad.mjs` and the device model's pad
injection at the original read site in `src/vm/frame-events.mjs`; the mouse control
(`src/browser/mouse-control.mjs`) writes glove state, injects pad keys and sends
task events itself.

Rules for the blocks:

1. **Physical button names** (user decision 2026-12-15): B, Y, Select, Start, up,
   down, left, right, A, X, L and R, plus named groups (directions, the action
   buttons of `0xf0f0`). Meanings such as confirm or cancel belong to the platform's
   bindings, because the original gives one button different meanings per screen.
   Decompiled scripts change through the decompiler, not by hand.
2. **The game owns the pad state, the platform owns the read.** Held, previous and
   newly pressed buttons stay named game state; the golden projection writes them
   back byte-identically, so no golden trace is re-recorded for the renaming.
3. **The pointer is game input** (user decision 2026-12-15): the browser delivers
   pointer position and clicks; following, snapping to objects, choosing actions and
   sending task events move into `src/game`. `fluidControls` stays an option.
4. **Recordings stay compatible.** They keep raw inputs per pad read; older
   recordings must still replay with equal state checks.
5. Replace and delete in the same block, the line ratchet and the lean runtime rules
   of phases 4 and 5 apply. System registers (`NMITIMEN`, `WRIO`, reset code) stay
   with the system group after phase 6; key bindings and gamepad detection are
   already platform.

### System group

Accepted by the user on 2026-12-16. The groups (arithmetic, interrupts, reset,
devices) and their exit criteria are maintained only in `system_completion` in
[PROJECT-STATUS.json](PROJECT-STATUS.json); this section states the approach.

The system group applies decision 6 (platform boundary) to the remaining system
registers. Game code states what it needs in neutral terms: a product or a quotient,
the frame interrupt on or off, a platform reset, counter bytes for a random draw. The
platform layer turns these into register accesses. The audio ports (`APUIO0` to
`APUIO3`) stay with phase 7.

Starting point (2026-12-16, ca4f6ea): 19 files outside `src/platform/` and
`src/video/` import hardware registers. Counted in src/ outside the platform, video,
browser, CRT and constants folders: 49 NMITIMEN references in 12 files, 45
multiplier and divider references in 5 files, 10 beam counter references in 2 files,
15 MEMSEL, WRIO and DMA enable references, 12 HVBJOY and STAT78 references, and 45
audio port references in 7 files (out of scope). `src/vm/` holds 832 lines and is only
the device model; no CPU interpreter remains.

Rules for the blocks:

1. **Plain arithmetic.** The hardware multiplier (8 by 8 bit product) and divider
   (16 by 8 bit quotient, FFFF and the dividend as remainder for a zero divisor)
   become plain functions; the arithmetic unit of the device model goes with its last
   caller.
2. **The game owns the interrupt state, the platform owns the register.** The NMITIMEN
   shadow becomes named game state (frame interrupt, auto joypad); the golden
   projection writes the byte back unchanged. The device model learns the state from
   the neutral call, not from register writes.
3. **The reset is hardware translation.** Its register writes move to `src/platform/`;
   the reset residue stays game state.
4. **Split device model** (user decision 2026-12-16): the register answers (PAL bit,
   VBlank poll, VRAM prefetch, mode 7 product, text DMA guard) move to
   `src/platform/`; the lag-free frame logic (blocking branches, NMI point) is game
   timing and stays outside, so the line ratchet does not fall without readable code.
5. **Open bus stays with the original-index contract** (user decision 2026-12-16), as
   an address range table without register imports.
6. **Recordings stay compatible.** The random draw keeps the counter seed and read
   order, so older recordings replay with equal state checks. Golden traces are
   expected to stay unchanged in all four blocks.
7. Replace and delete in the same block, the line ratchet and the lean runtime rules
   apply as in phases 4 to 6.

### Phase 7 completion

Accepted by the user on 2026-12-16 (part A, then part B). The groups and their exit
criteria are maintained only in `phase7_completion` in
[PROJECT-STATUS.json](PROJECT-STATUS.json); this section states the approach.

Phase 7 applies decision 6 (platform boundary) to sound. Part A: game code asks for
sound in neutral terms: play a song or a music mode, play a sound with its levels and
voices, set or fade the volume, set the song level, load a sample set, start the
audio, read the music beat. The SNES audio player in `src/platform/audio/` turns these
into driver commands, the port handshake and the IPL upload; the native sound driver,
the DSP model and the sound processor memory move there as that player. Part B
applies decision 7 afterwards: songs become note sequences and instruments as assets,
the sequencer keeps named state instead of sound processor memory, and the golden
audio check compares mixed samples. Part B is planned in detail when part A closes.

Starting point (2026-12-16, 62504b7): outside `src/platform/`, `src/video/`,
`src/browser/`, `src/crt/` and `src/constants/`, 31 audio port references in 5 files
(the command and byte pair handshake, the IPL upload, the title and start menu beat
polls); 75 driver command and sound directory references in 13 files; 38 scene
runtime sound calls (`m.sound(command, parameter)`) in 9 files; `src/apu/` holds 3,170
code lines in 15 files. Hardware imports: 6 (the five audio port users and
`src/video/`). The golden audio hash covers the DSP registers and the sound processor
memory.

Rules for the part A blocks:

1. **The game names the sound, the platform owns the protocol.** Driver command
   numbers, the command token, the buffered byte pair and the IPL handshake belong to
   the platform. The token, pair and directory pointer bytes stay in the golden
   projection unchanged, read from their new owner as in phase 5 rule 1.
2. **Game decisions stay game code.** Which effect plays, its levels from the
   object's screen position, music mode choices and the mode lists stay outside
   `src/platform/`; only the translation to driver commands, block lists with sound
   processor destinations and port traffic moves.
3. **The player is platform.** The native driver, the DSP, the sound processor I/O
   and their data readers move to `src/platform/audio/` unchanged in behaviour; the
   line ratchet falls by the moved lines. The browser mix buses and the Tribute
   soundtrack import from there.
4. **Golden traces stay unchanged** in all part A blocks, including the audio hash
   (DSP registers and sound processor memory), which stays binding through part A.
   Recordings keep their port observations for the beat polls.
5. **Lean runtime.** The sample transfer sends about 41,000 byte pairs in the room
   run through the handshake; a direct transfer is allowed only if sound processor
   memory, driver state and token stay identical, and is measured before and after.
6. **Hardware sources.** Changes to the IPL protocol, port clearing or timers cite
   Book I (sound part, appendix D) in their source contract.
7. Replace and delete in the same block and the line ratchet apply as in phases 4 to 6.

Part A closed on 2026-12-16 (blocks 636 to 639, cdc753e).

#### Part B: neutral sequencer and mixer

Accepted by the user on 2026-12-16 after part A; the groups are in `phase7_completion` (ids starting
with `b-`). Part B applies decision 7: songs, tracks, patterns, sounds and instruments
become records addressed by index; a sequencer with named state (tracks, voices, sounds,
volumes, fades) plays them; a mixer with named voice state reproduces the original
envelopes, pitch interpolation, noise, pitch modulation, echo and FIR filter. Neither
knows sound processor memory, the IPL, the ports or the driver's direct page.

Starting point (2026-12-16, cdc753e): `src/platform/audio/` holds 3,839 code lines in
16 files: the driver (memory, voices, sequencer, commands: 1,805), the DSP with its
register names (665), the IPL, transfers and command handshake (240), the content
readers (sound records, driver bytes, SPC700 text, BRR, title arrangement: 851) and
the sound processor I/O (127).

Rules for the part B blocks:

1. **Mixed samples are the reference** (user decision 2026-12-16). The first block
   changes the golden audio hash to the mixed 32 kHz samples of each frame, before the
   analogue output model, and re-records that column once with the current player.
   Every later block must produce exactly these samples. Comparisons of sound processor
   memory and DSP registers stay in `tools/` as diagnosis.
2. **The transport bytes leave the projection** (user decision 2026-12-16). The command
   token, the buffered byte pair and the directory bank have no meaning without the
   port handshake; the block that retires them re-records the state column of the
   golden traces once and names it in its commit. Older recordings keep replaying:
   their state checks leave these bytes out.
3. **The original stays the reference in `tools/`.** Before a block deletes a driver or
   DSP part, its test compares the new code with the original SPC700 instructions
   (tools/spc700-reference.mjs) and the old DSP on the full schedule of
   tools/sound-apu-schedule.mjs (all songs, sounds and the requests the game makes),
   sample for sample.
4. **Portable code is counted.** The sequencer and mixer live in `src/audio/`, outside
   the platform, because another system reuses them; the line ceiling rises once by
   the lines moved there, stated in the commit, and falls with every deletion after
   it. The platform keeps only the sample output to the browser.
5. **Hardware sources.** The mixer keeps the Book I chapter 7 citations of the DSP
   model (PDF 168 to 179); a changed calculation needs its page.
6. **Optional soundtrack.** The Tribute soundtrack and the mix buses follow the new
   player's song and voice state in the same blocks.
7. **Lean runtime.** Measure audio CPU time per frame, startup and retained memory
   before the first and after the last block; sample sets no longer copy bytes.
8. Replace and delete in the same block applies.

## Open decisions

- None.

Decisions (user, 2026-12-16, phase 7):

- Phase 7 first draws the platform boundary (part A: neutral sound calls, the SNES
  driver and DSP as the platform's audio player, golden traces unchanged), then
  builds the neutral sequencer and mixer of decision 7 as part B.
- Part B: the golden audio hash becomes the mixed samples per frame in the first block
  (re-recorded once with the current player); the transport bytes (token, byte pair,
  directory bank) leave the golden projection, with one state re-recording.
- b-mixer: the mixer's echo memory is its own and starts silent. The original DSP reads
  its four-byte echo from the driver's direct page while the driver has set the echo
  volumes but not yet the echo start and delay; the golden audio column is re-recorded
  once in b-mixer for these frames (tools/mixer-reference.test.mjs).
- b-sequencer, sound 2E of the title set: the intro requests game sound 2E at volume 0
  while the title set (22 sounds) is loaded; the driver reads the 16 bytes behind its
  sound table, takes voice 6 silently at rank 7A for 7868 effect rounds and cuts the
  title note playing there. The title set gets a readable record for this silent
  voice hold, and the sequencer reproduces it (leaving it out changes 101 intro frames).
- b-sequencer scope: the sequencer offers only the requests the game makes (driver
  commands 01 to 08, 0D, 0F, 10, 14 and 18). Sound sequences from C0 (empty tables in the
  content) and commands 00, 09 to 0C, 0E, 11 to 13, 15 to 17 and 19 leave the plan; the
  song format keeps glide, bend, ramps, tempo events and repeat, covered by the
  synthetic song of tools/sound-apu-schedule.mjs.
- b-sequencer timing: one sequencer pass per request, the main loop round in which the
  driver reads a command. The port model ran one pass per port write, and each pass
  retried a waiting key-on, which delays later key-ons by a few Ts in 6 of 10 golden
  scenarios. The golden audio column is re-recorded once when the product switches; the
  tools comparison runs the original with one pass per request and stays sample exact.

Decisions (user, 2026-12-16):

- The system group plan is accepted with its four groups and order; work starts with
  arithmetic. The device model is split as in rule 4, and open bus stays with the
  original-index contract.

Decisions (user, 2026-12-11):

- The phase 5 plan is accepted with its seven groups and order; work starts with
  frame-jobs.
- The video memory hash stays binding through phase 5, because the platform layer
  still holds the original video memory; it becomes diagnostic only if a later
  platform no longer has video memory.
- System registers (NMITIMEN, WRIO, the hardware multiplier for window tiles, open bus
  and the reset code) are not presentation; they stay out of phase 5 and go to a short
  system group after phase 6 (input).

Decisions (user, 2026-12-08):

- Published cursor tokens in work state (action, frame and picture cursors, room,
  list, scene and text references) may be replaced by record indices. Golden traces
  are re-recorded deliberately in the block that changes them, and the recording
  format rises to 6; older recordings are no longer compared. Save files (.srm) are
  not affected.
- Original-index contracts and the other remaining original reads take their bytes
  from a small loaded raw-byte asset; the product loader then no longer builds a full
  cartridge address image. The asset holds the bytes observed in golden runs, the
  live benchmark and the four permanent contracts (about 100 bytes), not the whole
  banks their 16-bit indices could reach; an exceptional path never observed reports
  rom_byte_absent, as absent code bytes already do.

## Progress

- 2026-12-06, phase 4 step 381 (validated text indexes): text placement produces
  character pairs and their numeric-id map while encoding each text with the same
  tree and leaf traversal. The second encoder/tree construction, separate pair
  generation pass, retained row wrappers and lazy runtime index/cache are deleted.
  Worker queries use the loaded map directly. All 1,603 texts, port precedence,
  exceptional starts, width results and worker cloning remain covered.
  Line ceiling: 76,821. Five-sample median first text query: 0.1041 to 0.0110 ms;
  load: 206.59 to 183.45 ms; clone: 96.63 to 89.42 ms. Loaded text serialization
  falls from 206,451 to 184,006 bytes; total loaded-content serialization falls
  from 3,869,571 to 3,847,126 bytes. Serialization sizes are payload comparisons,
  not heap measurements. Samples describe these workloads, not overall CPU time.

  Batch 378 to 381 live resource comparison: isolated source at 2186050 against
  this batch, identical assets and the same 6,000-step workload. Three samples per
  version, alternating processes. The live benchmark now waits three event-loop
  turns with explicit GC before reading retained memory; its earlier synchronous
  reading still included pending buffer finalizers. A 100-step CLI check verifies
  the changed measurement tool; test:block selects no tests for that tools-only edit.
  Settled medians: managed heap 52,169,024 to 52,097,408 bytes (about 70 KiB less),
  loaded heap 43,220,144 to 43,264,544 bytes (about 43 KiB more). ArrayBuffer memory
  is identical at 4,184,145 bytes and external memory at 6,073,856 bytes. These
  categories overlap and must not be added together. Total time is 22.46 to 22.64 s
  with overlapping sample ranges; non-picture/non-audio time is 0.182 ms per step
  in both medians. No overall CPU improvement is established. The small retained
  heap reduction does not imply a lower startup footprint or a general memory bound.
  Reproduce with node --expose-gc tools/live-benchmark.mjs 6000; samples, including
  the superseded one-pass-GC readings, are in .cache/batch-378-resource-final.json.
  The temporary baseline, junction and measurement scripts were removed.

  Batch block checks: 378 passed 616/616 in 314 s; 379 passed 646/646 in
  265 s; 380 passed 610/610 in 310 s; 381 passed 634/634 in 241 s. Zero
  failures/skips, passing edited-file ESLint, unchanged golden references.

- 2026-12-06, phase 4 step 380 (validated scene geometry): packed scene placement
  returns numeric backdrops, shapes and both object lists with their publication
  tokens. Scene construction shares these worker records directly. The runtime
  catalogue, cache, duplicate shape/placement encoding and source row aliases are
  deleted. All 165 scene/collision states, backdrop edits and independent geometry
  edits remain exact. Line ceiling: 76,836. Five-sample median first scene query:
  0.1093 to 0.0046 ms; load: 223.89 to 206.59 ms; clone: 94.10 to 96.63 ms.
  These workload samples do not establish an overall resource or throughput gain.

- 2026-12-06, phase 4 step 379 (validated runner records): placement returns
  numeric object, record and name references, unsigned equipment ranges and named
  stats. Worker queries share those validated rows; the runtime parser and cache
  are deleted. Repeated name and record string parsing is removed. Original rows,
  edits, Jake's live stats and missing-runner boundaries remain covered.
  Line ceiling: 76,851. Five-sample median first runner query: 0.0235 to
  0.0057 ms. Asset loading: 215.89 to 223.89 ms; worker clone: 91.27 to
  94.10 ms in these runs (entity and runner changes together). These small,
  noisy samples establish removed work, not an overall throughput gain.

- 2026-12-06, phase 4 step 378 (validated entity records): actor and kind placement
  returns the numeric fields already checked for compatibility bytes. The separate
  entity parser is deleted; actor placement shares the loaded record, including its
  flags word, without allocating a result per query. All actors and kinds retain
  raw-byte, asset-edit and exceptional-index comparisons. Line ceiling: 76,859.

- 2026-12-06, phase 4 step 377 (loaded colour sources): palette, portrait and
  cycle validation returns shared numeric colour ranges before worker cloning.
  Cycle fields and the first-match palette index are prepared from the same validated
  values. Runtime parsing/sorting, two caches, repeated palette searches and duplicate
  colour strings are deleted. Every colour and transfer matches the byte view; asset
  edits, duplicate palette keys, odd starts and partial failures remain covered.
  The resource review replaces 13,704 per-cell objects and their unused source
  addresses with compact depth-byte and tile-word arrays. Drawing reads the arrays
  directly; row-depth mode and lazy fallback ordering remain intact. This avoids
  per-cell object allocation and reduces cloning traversal compared with expanded cells. The line ceiling falls to 76,884
  (from the preceding committed ceiling of 76,900). Golden references are unchanged.

  Block checks: 374 passed 608/608 in 236 s; 375 passed 603/603 in 244 s;
  376 passed 603/603 in 298 s; final 377 passed 648/648 in 239 s. All had
  zero failures/skips and passed changed-file ESLint.

  Batch 374 to 377 resource comparison against d9011bf: use
  node tools/content-benchmark.mjs for the content workloads and
  node --expose-gc tools/live-benchmark.mjs 6000 for the live workload.
  The baseline used an isolated copy of the same benchmark tools with all product
  source at d9011bf and the same assets. No tests ran during these measurements.
  Content figures are medians of five warm or independently cloned cold samples:

  | Workload                      | Before (ms) | After (ms) |
  | ----------------------------- | ----------: | ---------: |
  | First object definition query |       0.168 |      0.006 |
  | First scene graphic query     |       4.370 |      0.007 |
  | First tileset query           |       0.573 |      0.008 |
  | First palette source query    |       0.304 |      0.011 |
  | 200,000 palette-cycle lookups |       4.507 |      1.595 |
  | Complete asset loading        |     195.701 |    188.527 |
  | Worker-content clone          |      90.273 |     93.676 |

  The compact graphics contain 32,463 payload bytes in typed arrays, replacing
  13,704 cell objects, per-cell source addresses and their reference arrays.
  Other loaded records also shed their duplicate raw headers, graphics, blocks and
  colour strings. The source line count falls from 76,970 to 76,884 for the batch.
  This is a resource-efficiency change, with no additional runtime cache.

  Three isolated Node live runs per version, each over 6,000 steps with explicit GC,
  measured median managed heap of 53,914,352 before and 52,502,552 bytes after:
  1,411,800 bytes (about 1.35 MiB) less after the workload. Median heap immediately
  after loading was effectively unchanged: 43,062,776 versus 43,054,296 bytes.
  These heap figures exclude ArrayBuffer payloads; the new graphic payload above
  is reported separately. External/ArrayBuffer totals varied after GC and support
  no additional retained-memory claim. The observations are not leak bounds.
  Elapsed live-workload time was 21.20 s (21.19 to 21.39) before and 21.55 s
  (21.29 to 21.60) after. Rendering stayed about 2.48 to 2.50 ms per step, and
  the audio portion varied from 0.872 to 0.953 ms. There is no established overall
  throughput gain. The resource result is reduced retained heap, object allocation,
  duplicate parsing and palette lookup work; cloning is slightly dearer in this run.

- 2026-12-06, phase 4 step 376 (loaded tileset blocks): validation retains the
  numeric words it writes in column-first order and each independent attribute.
  Worker queries share those records directly. The runtime string parser, WeakMap
  and duplicate source blocks/layout are deleted. All six sets match the byte view;
  edited words and attributes pass through validation and worker cloning. Exceptional
  table indices keep lazy reads. The line ceiling falls to 76,900. Golden references
  are unchanged.

- 2026-12-06, phase 4 step 375 (loaded scene graphics): validation parses each
  graphic cell once while writing compatibility bytes. Dimensions, palette attributes,
  depth modes and cells share sorted range records after worker cloning. The runtime
  parser, sort, WeakMap and duplicate source graphics/layout are deleted. Every cell
  matches the byte view; asset edits and malformed starts retain their contracts.
  The line ceiling falls to 76,921. Golden references are unchanged.

- 2026-12-06, phase 4 step 374 (loaded scene definitions): object validation returns
  numeric positions, parts and signed boxes directly. The runtime object catalogue
  and duplicate source headers/layout are deleted. Every definition matches the byte
  view after cloning; header and signed-box asset edits pass through validation.
  Malformed starts retain their existing boundary. The line ceiling falls to 76,948.
  Golden references are unchanged.

- 2026-12-06, phase 4 step 373 (validated picture records): picture validation
  returns numeric picture/layout records and tile source pairs directly. Worker queries
  share these records; the raw catalogue, runtime parsing/sorting and WeakMap are
  deleted. All 2,329 pictures, exact starts, layout identity, edited sources and tile
  publications retain their checks. The first picture query after a content clone
  measured 3.47 ms before and 0.0033 ms after (median of five); Node asset loading
  stayed about 201 ms. This removes deferred work, not the presentation encoding.
  The line count falls from 76,990 to 76,970. Block check: 630/630, no failures or
  skips; changed-file ESLint passed. Golden references are unchanged.

  Batch performance comparison: consecutive isolated Node live runs over 6,000
  steps measured 23.03 s at cedd0e9 and 22.93 s after this batch. This does not
  establish an overall frame-rate improvement; rendering and audio dominate.
  Heap used after explicit garbage collection was 54,801,960 versus 53,768,576 bytes.
  These are single-run retained-heap observations, not allocation or leak bounds.
  The earlier initial baseline was 21.49 s, illustrating why the local content
  benchmarks and the whole-game timings must be reported separately.

- 2026-12-06, phase 4 step 372 (shared room records): validation returns header,
  camera and list-successor indexes with shared room/list records before worker cloning.
  The runtime WeakMap/index builder, header indexOf search and regular header result
  wrappers are deleted. The room carries its compatibility camera token; exceptional
  headers keep lazy field reads and camera publication can still redirect the live
  header. Tests cover every room, list, camera and zone, shared clone identity and
  edited placement/list sizes through validation. The focused room benchmark measured
  18.07 ms before and 3.17 ms after for 200,000 queries (five warm rounds).
  The line count falls from 77,010 to 76,990. Block check: 217/217, no failures or
  skips; changed-file ESLint passed. Golden references are unchanged.

- 2026-12-06, phase 4 step 371 (indexed language font): validation produces one
  glyph collection indexed by character code. Font rows and widths no longer search
  the translated glyph list; the original-width initializer is a shared function.
  Metric overlays use the same collection. Language edits, cloned languages, switching
  back, English restoration and partial editing contexts remain covered. The focused
  benchmark (200,000 width/row pairs, five warm rounds) measured 7.33 ms before and
  4.95 ms after; the line count remains 77,010. Block check: 467/467, no failures or
  skips; changed-file ESLint passed. Golden references are unchanged.

- 2026-12-06, phase 4 step 370 (direct animation queries): direction, first-frame
  and picture queries no longer allocate a sequence wrapper and its closures. Turning,
  animation and tile reloads call direct queries; exceptional first-frame word reads,
  direction byte reads and long carries stay distinct. The focused content benchmark
  (200,000 picture queries, median of five warm rounds) measured 6.70 ms before and
  3.52 ms after; this is not a browser frame-rate measurement. The game/content/platform
  line count falls from 77,016 to 77,010. Block check: 93/93, no failures or skips;
  changed-file ESLint passed. Golden references are unchanged.

- 2026-12-05, phase 4 step 349 (language font image): installing a language no longer
  copies the address image and patches glyph rows and widths into it. Every glyph
  row and width query takes the selected language's records first (step 328); alias
  indices of 256 and above lie outside the patched range. Tests compare the language
  records directly; the image stays English for every game memory.

- 2026-12-05, phase 4 step 348 (original readers to tools): the readers that decode
  dialogs, portraits, topics, runners, the font, tiles, tilesets, object graphics and
  types, VRAM tiles, the header and menu texts from the address image moved out of
  src/data to tools/read-dialogs.mjs, read-graphics.mjs and read-frontend.mjs, with
  the portrait stream and palette range helpers of the extraction tools. src/data
  keeps placement and validation; the module constants those readers share are
  exported. Sound and SPC driver readers remain with their phase 7 transport.

- 2026-12-05, phase 4 step 347 (entity catalogue fallbacks): actor, kind, runner,
  dialog, portrait and topic queries no longer rebuild their catalogues from the
  address image when a memory has no loaded content. Actor and kind queries then take
  the existing per-entry byte boundary; dialog and runner content require the loaded
  records. Test memories carry the loaded records (cartridgeMemory in
  tools/cartridge-harness.mjs, DialogTestMemory); the comparison tests decode their
  image reference with the original readers. Original actor and kind extraction moved
  to tools/read-entities.mjs.

- 2026-12-05, phase 4 step 346 (Matrix texts): the loader retains the Matrix texts and
  lists. Text cursor words, the IC count template and each system's queue entries come
  from the loaded codes. A bank word keeps the byte that follows its entry: the next
  entry, the next list's count or the first text code. Every text word from C539 to
  CDB0, the template and all six lists match the image without image reads. A cursor
  outside the loaded texts (the WRAM count text, the byte after the last text) reads
  memory. A list index past the lists keeps the original word reads and the count-zero
  loop. Original Matrix extraction moved to tools/read-matrix-texts.mjs.

- 2026-12-05, phase 4 step 345 (text sequences): the loader retains every text's
  decoded character pairs by text id, and installed port texts carry theirs. The
  printer and the width measurement traverse those pairs. All 1603 texts and both
  port texts match the encoded bits without image reads, and width, character pair
  and state match the encoded reader for the 991 texts whose width sum stays inside
  the width table. The others fail identically. The decoder's bit words 0206 to 0209
  passed the scratch probe over every golden trace and became scratch by user decision
  (recording format 5). Traces were re-recorded on the encoded path with unchanged
  picture, video, audio and SRAM hashes before the decoded path was switched on. Original
  text extraction moved to tools/read-texts.mjs. Ids that start no loaded text keep the
  isolated encoded reader (src/content/encoded-text.mjs).

- 2026-12-05, phase 4 step 328 (font content): the loader retains the validated
  bitmap as glyph row records. Drawing, width queries and language text sizing use
  those rows and loaded metrics. Selected-language glyph records override them at
  query time, and English restoration returns to the original loaded values. All
  rows and normal widths match without image reads; abnormal glyph indices retain
  their byte boundary. The Huffman tree and encoded text streams remain open.

- 2026-12-05, phase 4 step 327 (scene graphics): all 658 part graphics provide
  their palette attributes, dimensions, tile words and per-row or per-cell depth
  values from loaded records. The loader supplies their source tokens in all nine
  runs. Every cell and overlapping word matches without image reads, including
  zero tiles and both depth modes; malformed table indices keep the byte fallback.

- 2026-12-05, phase 4 step 326 (tilesets): scene construction reads all six
  tilesets, block words and attributes from loaded records. Column-first word
  order, zero cells and palette attributes retain their original meaning. All
  regular bytes and overlapping words match with image reads disabled; edited
  blocks and odd pointer-table queries have separate checks. Transfer encoding
  and published cursor tokens remain explicit boundaries.

- 2026-12-05, phase 4 step 325 (scene object definitions): collision construction
  and scene drawing read the loaded headers, parts and boxes for all 548 types.
  Loader-owned tokens preserve the current cursor publications. Every field and
  overlapping word matches without image reads, including flip bits and signed box
  starts. Odd and out-of-table type queries keep their original byte boundary.

- 2026-12-05, phase 4 step 324 (palette cycles): lookup, direction, length,
  speed and step count read loaded cycle records. Palette-source copies from cycle
  colours use their decoded arrays. All palettes, fields and colour bytes match
  without image reads; duplicate palette entries retain first-match behaviour.
  The NMI colour transfer still uses its source token and image until phase 5.

- 2026-12-05, phase 4 step 323 (object pictures): all 2,329 loaded pictures supply
  tile sources, layout dimensions, cells and shadow values directly. Upload jobs
  take named source/bank pairs while preserving live cursor publication and slot
  order. Exhaustive byte/word and source comparisons run with image reads disabled.
  Cursor tokens and graphics transfer encoding remain explicit phase 4/5 boundaries.

- 2026-12-05, phase 4 step 322 (animation streams): frame stepping and tile reloads
  consume loaded frame words and direction offsets. Zero offsets still read the
  direction table itself; odd direction word reads retain their adjacent byte.
  Every regular stream word matches the byte view with address reads disabled.
  Picture bank bits, content edits and long-carry fallback remain covered.

- 2026-12-05, phase 4 step 321 (action content): the loader retains validated action
  assets and layout identifiers. List words, record headers, direction offsets and
  collision shapes read decoded values, including the final kind whose list is the
  kind table itself. All regular entries match the byte view with address reads
  disabled. Unmapped cursors retain byte reads, long carries and open bus. Published
  cursor identifiers remain a motion-content boundary.

- 2026-12-05, phase 4 step 320 (movement and named numeric tables): named table
  consumers use loaded records without image reads; the numeric adapter preserves
  unsigned words, signed-word representations and existing text/pointer identifiers.
  Formation spacing, player directions and steps, NPC target movement and selection
  steps use those values directly. Odd and out-of-table indices retain their existing
  word/byte boundaries; the player's axis reads and stores remain ordered separately.
  All named tables and regular movement directions match the byte reader with
  address reads disabled. Caches distinguish content catalogues sharing an image;
  language glyph metrics override the original widths and restore on English.
  Remaining direct combat/numeric lookups keep the lookup-content group open.
- 2026-12-05, phase 4 step 319 (frontend labels): start-menu drawing and save-slot
  labels use names instead of source addresses. The content adapter reads original
  strings directly from loaded records and resolves names for language and edit
  overrides, retaining empty overrides, shifts and slot-digit placement. All fifteen
  original labels and terminators match the byte view with cartridge reads disabled.
  Numeric compatibility callers, positions beyond a string and raw-ROM tools keep
  the original bank wrap. Packed frontend streams remain separate content work.
- 2026-12-05, phase 4 step 318 (room initialization content): all room entries,
  start coordinates, facing, scene/music metadata, actor placements and camera
  limits use decoded room records. Placement records retain height flags and actor
  identifiers. The loader returns the header/camera tokens it already establishes
  during placement; those tokens keep saved cursors and the unmigrated room-list
  parser compatible. All 498 entries and 192 room headers, their actors and camera
  bounds match the byte view with cartridge reads disabled. A missing camera still
  reports the original sentinel; invalid cursors and indices keep their byte reads.
  Collision, zone, waypoint, sight and map streams remain open room-content work.
- 2026-12-05, phase 4 step 317 (dialog content): all dialog records, topic labels,
  portrait metadata, music and dialog menu labels come directly from loaded assets.
  The existing named dialog flow and its cached immutable catalogue stay intact.
  The complete catalogue matches the raw reader with cartridge reads disabled;
  edited topics and dialog entries retain optional scripts, zero music, entry order
  and portrait matching. Packed portrait graphics and text sequences remain later
  content work; this block does not claim their source transport is migrated.
- 2026-12-05, phase 4 step 316 (interface content): member and karma menu rows,
  upgrade limits, skill and spell names, status-menu labels, numbered text identities
  and notice sounds consume loaded table records. Every regular text number, status
  row, spell-level label and notice sound matches the byte view with address reads
  disabled. Edits to the decoded tables are authoritative. Wrapped spell-name
  indexing and unwrapped width indexing remain distinct, with their existing byte
  boundaries beyond the decoded table. Text printing and language overrides keep
  their current identifiers and are not claimed as migrated text sequences.
- 2026-12-05, phase 4 step 315 (runner content): runner metadata, names, default
  equipment, record cursors, record fields and weapon bonuses use retained assets
  and named stats. Captured references still see Jake's mutable saved stats.
  Room placement and addition resolve regular runner numbers from the catalogue
  when the caller uses its normal bank. Missing rows, other caller banks and the
  extra equipment row retain their byte-boundary contracts. The loader retains
  validated metadata for the following content blocks without loading any file
  twice. All runner records and fields match the existing content view with
  cartridge reads disabled for regular queries. The entity-records group closes.
- 2026-12-05, phase 4 step 314 (decoded entity records): the asset loader validates
  actors and kinds with the existing placement checks, then creates numeric records
  once. The page passes this catalogue to the worker and LiveGame installs it for
  content queries. Actor placement, saved-record and kind references, inventory
  catalogues, object creation, glove names and script kind queries read those records
  directly for regular indices. All 1,191 actors and 275 kinds match the existing
  address view with address reads disabled on the decoded side; edited and nameless
  records work as well. The placement flags word retains the low byte of the saved
  record reference as its high byte. Raw-ROM tools, unaligned actor numbers and
  out-of-table indices keep the existing readers, including the second doubling
  carry of the kind index and partial byte-read failures. The cartridge bytes remain
  for those paths and unmigrated consumers. Actor numbers, saved-record references
  and printer text identifiers retain their existing meaning. Phase 4's completion
  groups and remaining work are recorded in PROJECT-STATUS.json.
- 2026-11-27: plan and decisions recorded.
- 2026-11-27, phase 0: the 92 frozen vector tests (14,400 lines) and tools/lift-vectors/
  (1.2 MB) are gone, with 40 register-form modules that only they used; the harness keeps
  the side and outcome helpers. The fast suite has 957 tests, among them the ten golden
  traces. tools/agnostic-counts.mjs measures the remaining references, and
  tools/agnostic-ratchet.test.mjs keeps them from growing: 1,253 ROM address literals,
  158 WRAM layout imports, 27 hardware register imports, 2,416 direct page names and
  2,946 addresses in comments.
- 2026-11-27, phase 1 step 1 (dialog flow): the dialog reads its records from a content
  layer (`src/content/dialogs.mjs`, `src/content/texts.mjs`: portrait, music, mirror,
  entries with key, topics, script and text, the menu and topic names) and keeps its
  state in `src/state/dialog.mjs` (end word, record flags, windows, partner, topics).
  `talk` takes the partner and dialog number as arguments; windows, text and menus go
  through named entries (`openWindowAt`, `releaseWindowAt`, `setWindowTextArea`,
  `printTextIn`, `chooseFromList`). The portrait and screen work sits in
  `src/game/dialog-screen.mjs` for the next steps. The scratch mask gained the direct
  page long pointer 41 to 43 (a local of several routines; traces re-recorded with the
  old code first). Ratchet: 1,248 ROM literals, 157 WRAM imports, 2,326 direct page
  names, 2,888 address comments.
- 2026-11-27, phase 1 step 2 (portraits and portrait window): the presentation layer
  `src/platform/` begins with the portrait tiles (unpack, row shift, VRAM uploads, the
  dialog's `showDialogPortraits`), the portrait window (`beginPortraitWindow`,
  `setPortraitWindowOpening`, `endPortraitWindow`) and the dialog's screen effects
  (`clearColourEffect`, `hidePortraits`, `restoreFont`).
  `src/system/native-dialog-portrait.mjs` is gone. The game side keeps only the window's
  opening (2 to 32 in steps of 3, closing from 31) and the order of the dialog's screen
  steps. Ratchet: 1,212 ROM literals, 153 WRAM imports, 26 hardware imports, 2,319 direct
  page names, 2,850 address comments.
- 2026-11-27, member portrait: the status and spell menus' portrait goes through
  `showMemberPortrait` and the member window of the presentation layer.
- 2026-11-27, phase 2 step 1 (scripts decompiled and running):
  `tools/decompile-scripts.mjs` turns the 937 scripts into generator functions in
  `src/scripts/` (32 files of 32 scripts, about 31,000 lines; `index.mjs` by number,
  `natives.mjs` the native calls by name, `runtime.mjs` the word arithmetic and the
  original's comparison quirks). The operand stack becomes expressions, locals become
  variables (seven scripts that read a local at two widths keep a byte array), local
  subroutines nested functions, and jumps structured code along the dominator tree
  (N. Ramsey, "Beyond Relooper"). All scripts have reducible control flow and no stack
  value across a jump. The scheduler runs the generators (`stepTask` in
  `src/script/tasks.mjs`); the bytecode interpreter moved to
  `tools/script-interpreter.mjs` as the reference. `tools/decompile-scripts.test.mjs`
  runs every script 16 times on both, with arguments, native results and first state
  reads steered by the script's own constants, and compares calls, state writes and
  results (about 85 to 90 percent of the bytecode is reached; long AI loops stay partly
  unvisited); it also checks that `src/scripts/` matches the decompiler. All ten golden
  traces and the slow replays pass unchanged. Dropped frontiers: the interpreter's
  endless-loop guard and the operand stack and local call depth checks (no script
  reaches them). Task identity is the script number (`tasks.script`), not the bytecode
  address. Next: names for locals, arguments and state from what the scripts do; script
  calls by name; `src/script/codec.mjs` and the opcode table leave `src/` with the data
  readers that still decode bytecode.
- 2026-11-27, phase 2 step 2 (decompiler output tidied): expressions carry the variables
  they read and the calls the variables they may change, so a pending value becomes a
  temporary only when the next statement or a call before it could change it (`const t =
local1` and argument copies are gone; a word stored and tested reads back from the
  local, `x = word(x - 1); if (x === 0)`). Jumps that fall through to where they lead go
  (a break at the end of its block, a continue at the end of its loop, a plain return at
  the end of a subroutine), empty branches go and an empty then turns its condition;
  `truth(a) & truth(b)` becomes `a && b` when b has no call. The natives table lists the
  183 natives some script calls, all by name (the factory-made ones from the names in
  `src/script/native-targets.mjs`). Every state access in the scripts has a name: the
  spell effects 1D6F to 1D72, the circling leader flag and nine bytes of Jake's runner
  record joined `src/data/wram.mjs`. `src/scripts/` shrank from 31,700 to 26,400 lines.
  Next: names for the 87 scripts other scripts call and for arguments and locals.
- 2026-11-27, phase 2 step 3 (names in the scripts): 44 of the scripts that other
  scripts start have names (tools/script-names.mjs: leaveBody, waitUntilDefeated,
  walkToWaypoint, goToRoom, giveWeapon, lockedDoor, usePhone and more); scripts start
  them through the generated table `run` in `src/scripts/started.mjs`
  (`yield* run.leaveBody(object)`), the others keep their number (`run.script045`).
  Constant text numbers, topics and object kinds carry their text as a comment
  (`notice(..., 0x9b /* "This door is locked." */, ...)`, `addTopic(7 /* "Cortex Bomb" */)`,
  `createObject(0x78 /* "Jester Spirit" */, ...)`). Locals passed first to a game
  function on objects are named `object` (the one from the first argument), `created`
  (from createObject) or `object2`; counters that count down are `count`. The remaining
  unnamed scripts are mostly fight behaviours with parameters.
- 2026-11-27, phase 2 step 4 (events and parameters): a wait names the task events it
  ends on (`EVENT` in `src/scripts/runtime.mjs`: TIMER, TALK, ARRIVED, ANIMATION_END,
  the glove actions PICK_UP to MOVE_TO and DEFEATED, from the action menu, the motion
  and animation ends and the defeat, when the count of its record falls to 0), in its
  mask and in tests of its result (`wait(EVENT.DEFEATED | EVENT.TIMER, 0xc) &
EVENT.DEFEATED`). The 37 most used game functions have parameter names (PARAMETERS in the decompiler; `natives.mjs` shows them as
  signatures, `notice(left, top, columns, rows, attributes, text, frames)`), and a local
  handed to one takes its name. 61 of the 158 started scripts are named, among them the
  doors (openDoorOnRequest, closeDoorOnRequest, closedDoor, openDoor). About 3,400
  plain locals remain.
- 2026-11-27, phase 2 step 5 (bytecode out of src/): the script codec and the opcode
  table moved to `tools/script-codec.mjs` and `tools/script-opcodes.mjs`; nothing in
  `src/` decodes bytecode any more. The scans for fillers and unreferenced scripts
  (`tools/filler-scan.mjs`, `tools/orphan-script-scan.mjs`) went with them; the game
  places those bytes from the assets with bounds checks only, and
  `tools/orphan-scripts.test.mjs` checks that the asset holds complete scripts. Ratchet:
  1,194 ROM literals, 2,807 address comments.
- 2026-11-27, phase 2 step 6 (actors, defeat, more names): the task event 800 is
  DEFEATED, not a hit: object-hit sends it only when the count of the target's record
  falls to 0. Constant actor numbers (byte offsets of the seven-byte actor rows) carry
  the name of their kind as a comment (`isActorStateProperty(0x8b2 /* "Me" */, 0x15bd /*
"Detonator" */)`). A call result stored and kept is assigned directly
  (`local = yield* game.wait(...)`), and a local that only holds wait results is named
  `events`, its tests by event. 91 of the 158 started scripts are named; new are the
  ending (script variable 2C counts its 13 scenes, playEndingScene and endingScene1 to
  13), NPCs that talk or strike back, item scripts (combineTimeBomb, playPickUpSound)
  and fight rounds (shootRound, standAndShoot, chaseAndFight). Script variables other than
  2C are per-room scratch words (2A counts the active spawned fighters in their rooms and
  holds other values elsewhere). The 67 unnamed ones are longer fight behaviours.
- 2026-11-27, phase 2 step 7 (fight behaviours named): 138 of the 158 started scripts
  have names. A feature pass (karma, waypoints, chasing, shooting, created kinds, texts,
  callers) sorted the long ones into patrols (patrolAndShoot, guardRoute,
  approachUntilInRange), spawned fighters (spawnedGunman, spawnedBrawler), creatures
  (waveSwarm, orbiterAttacks, waterCreature), runners (offerToHire, hiredRunner,
  isRunnerActor) and places (rideToNextStop, passingVehicle, dataTerminal, buyFromCase,
  phoneCall). Variants of one behaviour with other constants carry a letter (B to F).
  The 20 unnamed ones are short helpers whose action and direction numbers have no
  established meaning yet.
- 2026-11-28, phase 3 step 1 (script state): all 41 direct state operands of the
  decompiled scripts use named, typed fields (`state.room.number`,
  `state.jake.spells.heal`, `state.combat.aimingWeapon`). `src/state/scripts.mjs`
  shares the existing owners' independent arrays with game functions, masks byte and
  word writes, and preserves the high byte on byte writes to word fields. The view is
  cached per game, with no field-name lookup or allocation per access. The decompiler's
  address-to-field projection lives in `tools/script-state-fields.mjs`; an unrecognized
  operand or width stops generation. Raw diagnostic fixtures temporarily use a schema
  bridge; the state owners' original schemas and other consumers remain for phase 3.
  Original-source check of the handoff's Leadership/Skillsoft question: both uses are
  real. In the European ROM, 80:E90D and 80:E971 read 7E:3C05 for the notes window's
  Skillsoft row; the six skill labels at 80:E8BC name record byte 10 Leadership.
  Jake's record begins at 7E:3BFB, so these uses alias. The new field is
  `jake.leadership`; the existing Skillsoft note keeps sharing it. No behaviour or
  recorded trace is changed, and no separate cyberware flag is invented.
- 2026-11-28, phase 3 step 2 (save serializer): `src/storage/srm.mjs` is the single
  codec for saved game fields, slot offsets, both checksums and global settings.
  Saving, title loading and the browser's slot descriptions use it. It serializes
  every byte from the scene and combat owners by field name, including odd word
  positions, interleaved equipment, actor records, script scratch words and topics.
  `src/state/saved-game.mjs` bridges the current owners; live games use independent
  arrays, raw fixtures keep a temporary schema bridge. No save operation needs the
  cartridge's slot-offset table or copies a work-memory range. The two original
  slots, optional slots 3/4, padding, global options and completed-save notifications
  keep their behaviour. Invalid slot numbers and short images fail before mutation.
  The global settings view is cached and preserves existing complete-word consumers
  during migration. Legacy, unused address declarations remain in data/wram.mjs until
  its phase 3 cleanup. Ratchet: 1,192 ROM literals, 150 WRAM imports, 26 hardware
  imports, 2,313 direct page names and 2,776 address comments.
- 2026-11-28, phase 3 step 3 (party records): membership, scene creation, targeting,
  status displays, runner recovery and matrix entry use cached named member records
  (kind, number, position and object slot). No game consumer imports the group layout
  constants. Scripts and saves share the existing independent arrays. Removal keeps
  the extra copy after the last member, including adjacent saved fields. The party
  bridge provides ordinary member indices; unmigrated callers temporarily retain a
  doubled lastIndex, which the later consumer cleanup must remove. The original state
  schemas and raw fixture bridge remain a phase 3 boundary. Ratchet: 1,192 ROM literals,
  149 WRAM imports, 26 hardware imports, 2,313 direct page names, 2,767 address comments.
- 2026-11-28, phase 3 step 4 (runner equipment): equipping, unequipping, shots,
  aiming, scene creation and the equipment display use cached runner records with
  named armour and weapon fields. New-game initialization takes named default records
  through the content boundary. Magic points share the same record and saved owner.
  The extra unequip scan row still aliases the first magic bytes, and both the original
  weapon-default bug and its optional correction retain their behaviour. The content
  reader and the selected member's legacy index remain temporary migration bridges.
- 2026-11-28, phase 3 step 5 (runner attributes and resources): Jake's attributes,
  six skills, six spell levels and three portrait/cyberware flags have a shared named
  view. New Game, cheats, armour bonuses, portraits, health bars, karma health increases
  and notes use it. Leadership still shares the Skillsoft byte. The unidentified fourth
  attribute stays untouched by New Game. Runner records provide the other runners'
  immutable named stats through the content boundary. Recovery and shot bonuses use
  them; every magic-point consumer now uses named runner resources. Word arithmetic,
  byte truncation and optional cheats retain their behaviour. Status/skill/spell menus
  and karma choices still use indirect record pointers; their migration belongs with
  the window/menu and content work. Native return metadata and raw-fixture aliases
  remain temporary boundaries, alongside the legacy state schemas.
- 2026-11-28, phase 3 step 6 (party formation): the leader's trail and followers use
  named step records, ordinary step indices and a moving flag. The frame loop records
  movement; room entry clears only the first X/Y and all heights, as before. Follower
  spacing comes from named content. Ring wrap, hits that suspend recording, the empty
  height marker, directions and walking/standing selection retain their behaviour.
  The temporary state bridge keeps unaligned and overrun aliases. It also distinguishes
  a missing party slot's low-mirror alias from the member number's long alias.
  Ratchet: 1,192 ROM literals, 147 WRAM imports, 26 hardware imports, 2,307 direct page
  names and 2,736 address comments. The original state schemas, doubled indices of
  other consumers and indirect menu records remain migration work.
- 2026-11-28, phase 3 step 7 (member status displays): a shared named menu state
  owns selection, portrait, datajack, health and window handles over the existing
  independent storage. Status attributes and party maxima read runner records; labels
  and rows come from named content. Equipment uses the same selected member, retaining
  odd-index aliases. Status no longer reads or walks a member-record pointer. A temporary
  producer supplies the old skill/spell consumers until their next blocks. The content
  boundary retains the missing runner row for raw diagnostic fixtures. Ratchet: 1,192
  ROM literals, 147 WRAM imports, 26 hardware imports, 2,276 direct page names and
  2,694 address comments.
- 2026-11-28, phase 3 step 8 (skills and notes): the skill display reads the selected
  runner's named skills and content labels; it has no member-record pointer input.
  Skills and notes open and release windows by handle, retaining the nonzero-skill
  filter, Select-to-close behaviour, datajack handling and Leadership/Skillsoft alias.
  Translated skill widths use the same named labels. The state bridge supplies the
  original compatibility cursor for the still unmigrated spell menu and golden metadata.
  Ratchet: 1,191 ROM literals, 146 WRAM imports, 26 hardware imports, 2,254 direct page
  names and 2,678 address comments.
- 2026-11-28, phase 3 step 9 (member spells): spell menus build named choices from
  runner spell levels and content definitions (name, level text and both scripts).
  The game code neither walks a member-record pointer nor reads the selected-level
  reference. A state bridge serializes the legacy choice columns and saved selection;
  casting rereads the current named level. Raw caller fixtures retain their explicit
  record argument; unusual levels and the original address carry retain content aliases.
  Jake selection, other runners' nested scripts, status-only mode, notices, portrait
  redraw and translated windows retain their behaviour. Ratchet: 1,189 ROM literals,
  145 WRAM imports, 26 hardware imports, 2,219 direct page names, 2,651 address comments.
- 2026-11-28, phase 3 step 10 (karma upgrades): named upgrade records connect labels,
  limits and Jake's attribute/skill/spell fields. The purchase checks its complete cost
  before mutation; the UI still excludes zero and capped values. Body health increases,
  health/magic refill, failed-purchase notices, translated window fitting and numbered
  choices retain their behaviour. Source table locations moved to tools/karma-source-layout.mjs
  for the extractor. The shared choice API accepts named numeric values and a selected
  row. Counts and the selected row are ordinary game values; only an actual change
  in the available row count resets the selection. Source check: DP_CURSOR_ROW is 04,
  DP_KARMA_PREVIOUS_ROW_BYTES is 1D; they are independent. Live status, skills, spells and karma no longer
  read member-record or upgrade pointers; compatibility serialization, raw fixtures,
  shared renderer workspace and the original state schemas remain migration boundaries.
  Ratchet: 1,165 ROM literals, 144 WRAM imports, 26 hardware imports, 2,158 direct page
  names and 2,610 address comments.
- 2026-11-28, phase 3 step 11 (inventory and item use): inventory reads named actor,
  kind and saved actor-record fields. Story stage, item class and holder remain separate
  filters, actors retain reverse order and single/zero counts remain unnumbered. Shared
  menu rows retain their original aliases, including rereads of class/member per actor.
  Item use creates the actor at the member's coarse position through a named creation
  entry, completes number/depth/record fields before the nested task visit and preserves
  notice/portrait/equipment cleanup. Creation workspace stays in its existing adapter;
  actor record identifiers and the data readers remain temporary migration boundaries.
  Ratchet: 1,163 ROM literals, 144 WRAM imports, 26 hardware imports, 2,146 direct page
  names and 2,591 address comments.
- 2026-11-28, phase 3 step 12 (shared menus): navigation and list drawing share named
  selection, page, repeat, input and rendering state. Caller list/number arguments and
  doubled row offsets remain in a temporary bridge. Texts and values are reread for
  every row, with the caller's current data bank. Item menus now use the shared choice
  and window APIs; their existing member row storage is read live without rewriting
  terminators after window opening. This retains long-list aliases. Window records
  provide named columns/rows for corner marks and are shared with the next window block.
  Ratchet: 1,163 ROM literals, 142 WRAM imports, 26 hardware imports, 2,073 direct page
  names and 2,560 address comments.
- 2026-11-28, phase 3 step 13 (notice lifecycle): show, replacement, expiry, release
  and game-screen reset share four named notice records and effect duration. Free-slot
  search, equal-minimum replacement order, zero-duration wrap, translated pages and
  cursor restoration retain their behaviour. Reset clears window handles without
  clearing stale durations. Text-bank validation and effect arguments live in content;
  confirmation reads named input. Caller argument fitting and serialized shown.slot
  stay explicit compatibility boundaries. Ratchet: 1,160 ROM literals, 140 WRAM imports,
  26 hardware imports, 2,049 direct page names and 2,542 address comments.
- 2026-11-28, phase 3 step 14 (window management and text cursor): allocation,
  release, notice/glove cleanup, cursor positioning and decimal digits use named window,
  manager, glove and text-buffer fields. Clamp quirks, no-free-window result, tile wrap,
  active-window holes, relative text area widths and byte/word truncation are retained.
  The existing hardware arithmetic, access sites and upload/wait protocol are unchanged;
  they remain the phase 5 presentation boundary. Legacy caller arguments, opaque handles,
  original state schemas and raw fixtures still use explicit bridges. Ratchet: 1,160 ROM
  literals, 138 WRAM imports, 26 hardware imports, 2,014 direct page names and 2,514
  address comments.

- 2026-11-28, phase 3 step 15 (window list rendering): border and text map drawing
  use named window records, map cells and drawing workspace. Active-window holes,
  the first/last range, live tile-range rereads, word-loop wrap and upload request
  waits retain their behaviour. Shared scratch and out-of-span aliases stay in a
  cached compatibility view; hardware map presentation remains phase 5 work.
  Ratchet: 1,160 ROM literals, 137 WRAM imports, 26 hardware imports, 1,986 direct
  page names and 2,508 address comments.

- 2026-11-28, phase 3 step 16 (text decoding and measurement): the decoder,
  text-buffer writes and width measurement share named state. Bit refill order,
  source-pointer/bank overlap, paired characters, translated replacements and
  the second-character width-table index's retained high byte are preserved.
  Encoded tree/glyph readers, caller arguments and compatibility scratch remain
  explicit migration boundaries. Ratchet: 1,160 ROM literals, 135 WRAM imports,
  26 hardware imports, 1,974 direct page names and 2,495 address comments.

- 2026-11-28, phase 3 step 17 (text composition and drawing): glyph composition,
  word measurement/wrap, style changes, cursor geometry, mask buffers and upload
  requests use named window and text state. Byte writes retain neighbouring scratch
  bytes; empty line breaks retain the running index's unusual window alias.
  Mask overflow, partial tiles, translated glyph fitting, arithmetic access sites
  and upload waits are unchanged. Encoded font/mask data and hardware presentation
  remain phase 4/5 boundaries. Ratchet: 1,160 ROM literals, 134 WRAM imports,
  26 hardware imports, 1,964 direct page names and 2,481 address comments.

- 2026-11-28, phase 3 step 18 (camera tracking and bounds): player targeting,
  projected position, room-axis clamping and follow speeds use named camera and
  scene state. Missing-player/no-box exits, minimum/maximum order, unsigned axis
  arithmetic, dead zone, speed caps and step rounding retain their behaviour.
  The source box bytes and projected scratch still have compatibility views.
  Encoded box limits, map scrolling/upload and other camera consumers remain
  migration boundaries. Ratchet: 1,159 ROM literals, 132 WRAM imports, 26 hardware
  imports, 1,937 direct page names and 2,475 address comments.

- 2026-11-28, phase 3 step 19 (glove motion and object search): movement, speeds,
  marked-object offsets, projection bases, camera/input reads and name-window state
  share a named glove view. Reverse draw order, restricted-kind filtering, snapping,
  name lookup, translated width and window replacement retain their behaviour.
  Draw-list bounds and shared search scratch remain compatibility bridges; encoded
  kind/runner names and object identifiers remain phase 4 migration work. Ratchet:
  1,159 ROM literals, 132 WRAM imports, 26 hardware imports, 1,905 direct page names
  and 2,462 address comments.

- 2026-11-28, phase 3 step 20 (glove selection and action dispatch): object/number,
  spell and floor choices, script-choice markers, reach notices and task actions
  use shared named glove, camera, window, notice and player state. Borrow chains,
  separate action/choice reach thresholds, late target/task rereads, spell filters
  and result/input ordering are retained. Caller result and projection scratch
  remain compatibility bridges; action-menu rows are the next shared consumer.
  Ratchet: 1,159 ROM literals, 130 WRAM imports, 26 hardware imports, 1,866 direct
  page names and 2,429 address comments.

- 2026-11-28, phase 3 step 21 (camera scrolling and map edges): movement clamps,
  tile-crossing detection and edge-buffer copies use named camera, map and scrolling
  state. Direction-dependent offsets, ring wrap, layer overflow aliases, request
  counters and stopped speeds remain unchanged. The existing edge uploads and
  scroll-register writes move unchanged to src/platform/map-edges.mjs; the game
  keeps its public upload entry. Byte offsets and target-address arithmetic remain
  phase 5 presentation work. Ratchet: 1,159 ROM literals, 129 WRAM imports,
  26 hardware imports, 1,844 direct page names and 2,426 address comments.

- 2026-11-28, phase 3 step 22 (action-menu rows and choice): action names, flags,
  hotkeys, override, accepted mask and saved window have a shared named view. The
  menu uses named window/navigation arguments and reads its existing rows live.
  Exit/cancel, cast versus open/close, no-action return and override clearing keep
  their order. Flag row seven still aliases the override, and name overflow still
  aliases hotkeys; tests cover both raw and detached owners and row-index wrap.
  Encoded action texts, original schemas and caller argument projection remain
  migration boundaries. Ratchet: 1,157 ROM literals, 128 WRAM imports, 26 hardware
  imports, 1,813 direct page names and 2,416 address comments.

- 2026-11-28, phase 3 step 23 (fight lifecycle and targets): list mutation and
  queries, first-removal party spacing, karma rewards, music transitions and visible
  target selection share named fight state. Live end rereads, extra gap-closing copy,
  overflow into adjacent state, low-bank index carry, target filters and random draw
  order remain unchanged. Tests cover raw/detached carry aliases. List offsets,
  object identifiers, sound/window arguments and original schemas remain bridges.
  Ratchet: 1,157 ROM literals, 127 WRAM imports, 26 hardware imports, 1,788 direct
  page names and 2,402 address comments.

- 2026-11-28, phase 3 step 24 (player control and aim): walking/idle transitions,
  facing the glove, menus, weapon/spell aim and aim results read named player,
  glove, input, camera and facing state. Input precedence, two-button special cases,
  projection borrow chains and action order retain their behaviour. Aim release
  preserves the original live action-entry argument and its optional correction.
  Direction content, caller arguments and original schemas remain bridges. Ratchet:
  1,157 ROM literals, 127 WRAM imports, 26 hardware imports, 1,766 direct page names
  and 2,389 address comments.

- 2026-11-28, phase 3 step 25 (hits and player stun): damage, harmless-hit warnings
  and karma penalties, hit/impact creation, player sound and shake countdown share
  named state. Actor count-byte writes and the negative-task count-word store retain
  their distinct widths, including the holder-byte and long-bank aliases. Raw and
  detached tests cover these cases. Notice waits, late karma rereads, protected
  health, event order, random high bytes and creation carries remain unchanged.
  Creation/sound arguments, record identifiers and encoded impact tables remain
  bridges. Ratchet: 1,157 ROM literals, 126 WRAM imports, 26 hardware imports,
  1,737 direct page names and 2,369 address comments.

- 2026-11-28, phase 3 step 26 (learned-spell selection): the learned list, name
  buffer, header, saved window and plain menu arguments use named state. List reads
  retain full-storage carry while name writes retain low-bank carry. The two spell
  text readers preserve wrapped menu lookup versus unwrapped translated width
  lookup. Tests cover both owners, carry aliases, untouched value pointer and
  content lookup width. Exit/cancel, the 32,768-entry guard and release of the
  caller's existing saved window with no spells remain unchanged. Caller/schema
  and encoded-content bridges remain. Ratchet: 1,155 ROM literals, 125 WRAM imports,
  26 hardware imports, 1,714 direct page names and 2,362 address comments.

- 2026-11-28, phase 3 step 27 (shooting): weapon bonuses, shot parameters, facing,
  miss creation and sound share named shooting/hit/glove state. Borrow chains,
  random order, low-box penalties, late damage/result reads and record-bank overlap
  retain their behaviour. Caller arguments, creation adapters and encoded weapon/
  miss data remain migration bridges. Ratchet: 1,155 ROM literals, 125 WRAM imports,
  26 hardware imports, 1,644 direct page names and 2,345 address comments.

- 2026-11-28, phase 3 step 28 (explosions and animation selection): blast centre/
  damage, turn arguments and action-selection workspace use named state. Reverse
  target order, per-target damage rereads, the strict range boundary, action carry,
  direction phase and caller/pointer aliases remain unchanged. Animation streams,
  picture uploads and encoded action records remain later data/presentation work.
  Ratchet: 1,155 ROM literals, 124 WRAM imports, 26 hardware imports, 1,615 direct
  page names and 2,338 address comments.

- 2026-11-28, phase 3 step 29 (room and scene transitions): room entry, scene
  dispatch, script requests and story stages share named state. Music restoration,
  request rereads after waits, matrix health return, camera start/jump/clamping,
  fade order, fight resets and story-mask rotation retain their behaviour. Tests
  cover independent owners, camera/start and pointer-bank aliases and byte-only
  bank writes. Encoded room headers/lists and screen upload protocols remain
  content/presentation bridges. Ratchet: 1,155 ROM literals, 121 WRAM imports,
  26 hardware imports, 1,573 direct page names and 2,294 address comments.

- 2026-11-28, phase 3 step 30 (object creation and room placement): creation,
  item use, hit effects and room/group placement share named creation fields. Party
  placement uses ordinary member indices. Full-slot exits, reverse creation order,
  late slot rereads after task append/turn, coordinate flags, hidden/held actor
  filtering, stale record/count workspace and draw-list carry are retained. Tests
  cover raw and independent owners, empty/hidden/held rooms and argument overwrite
  during task append. Encoded actor/kind records, dynamic scene additions, caller
  adapters and original state schemas remain migration bridges. Ratchet: 1,155 ROM
  literals, 121 WRAM imports, 26 hardware imports, 1,506 direct page names and
  2,285 address comments.

- 2026-11-28, phase 3 step 31 (dynamic party objects): scene additions use named
  creation/turn arguments and ordinary member indices. The row factor still shares
  Jake's Leadership byte. Saved slot versus live turn result, late party rereads,
  caller-bank player/runner access and index carry retain their behaviour. Encoded
  actors/runners and native caller arguments remain migration bridges.

- 2026-11-28, phase 3 step 32 (main loop, timer and zones): frame exit/reload,
  the Cortex timer and zone checks use named state and shared notice/window/sound
  arguments. Timer stop/query semantics, warning cadence, notice waits, inclusive
  zone limits, captured player positions and live list/count rereads are retained.
  Encoded zone lists, caller arguments and presentation remain migration bridges.

- 2026-11-28, phase 3 step 33 (static collision grid): scene-definition and room
  boxes, linked nodes, cell heads and construction workspace use named state.
  Box/node order, coordinate masks, object flips, signed starts, list cursors,
  byte-only definition bank writes and overflow aliases remain unchanged. Tests
  cover shared cells, script-list positioning, unaligned owner rounding and the
  box/node boundary. Encoded definitions and byte-offset caller bridges remain.

- 2026-11-28, phase 3 step 34 (palette lifecycle and colour effects): scene and
  object palette allocation/reset, cycle creation/advancement and colour effects
  use shared named state. Zero-step/first-request ordering, reverse wrapping,
  pointer carry, stale reset fields, low-mirror guards and partial writes before
  an upload guard failure are retained. Cycle counts use ordinary indices.
  Tests cover independent owners, guard ordering, cycle carry and effect priority.
  Encoded colour tables, upload offsets and hardware presentation remain bridges.

- Static grid follow-up: owner stores keep their two byte calls through the
  actual memory bus. A malformed box offset can carry beyond bank 7F into device
  space; the state-only fallback must not drop those calls. A synthetic address/
  width test covers the carry without assigning new hardware effects.

- 2026-11-28, phase 3 step 35 (scene shapes and record cursor): diagonal, border
  and rectangle construction use named grid/workspace fields. The scene entry and
  object-list continuation share the named count, record cursor and scratch.
  Clipping, repeated writes, count wrap, observer order, cross-bank content reads
  and low-word cursor wrap retain their behaviour. Encoded records and the remaining
  layer/tile-stack fields stay explicit migration boundaries.

- 2026-11-28, phase 3 step 36 (tile-stack lifecycle): interning, both resets,
  reference release, layer composition and upload consumers share named triples,
  counts, hash links and free entries. Common-flip reuse, empty tails, allocation
  order and unwrapped negative/unaligned aliases retain their behaviour. Tests pin
  the previous-link store for a negative next entry and free-pointer wrap.
  Layer storage and encoded tile content remain migration boundaries.

- 2026-11-28, phase 3 step 37 (scene layers and walls): grid blocks, object parts,
  depth-sorted layer cells, wall records and wall tiles use named fields/buffers.
  The scene-load module no longer imports the work-memory layout or names direct
  page operands. Shared drawing aliases, captured layer bases, mixed byte/word
  cursor-bank writes, depth overflow, clear ranges and observer order are retained.
  Tests cover pointer overlap and layer/stack/wall boundary aliases. Encoded source
  cursors and layer selection tokens remain content/presentation bridges.

- 2026-11-28, phase 3 step 38 (scene tile cache and composition): cache keys,
  links, working cursors, tile quarters and composed bytes use named state.
  Move-to-front/eviction order, adjacent cache terminator, byte/word overlays,
  flip paths, live post-unpack rereads and upload ordering remain unchanged.
  Tests pin the cyclic-list guard, shared terminator, unwrapped data reads and
  wrapped unpack output. Encoded tile streams and video upload remain the later
  content/presentation boundary; the hardware renderer is unchanged.

- 2026-11-28, phase 3 step 39 (action collision and sight queries): action/shape
  pointers, corner cells, height and object arguments use named state. Collision
  reads retain actual long-memory fallbacks, including owner carries into device
  space; sight lists share room state. Corner order, live rereads, filters, source
  arithmetic and its hardware access sites remain unchanged. Tests cover pointer
  aliases, unaligned fields, owner bus carry and empty sight lists. Encoded shape/
  sight data and arithmetic presentation remain migration boundaries.

- 2026-11-28, phase 3 step 40 (moving collision grid and object pass): moving
  boxes, node links, cell heads, draw-list reads and pass workspace use named state.
  Reverse insertion, corner deduplication, separate movement/animation passes and
  halted-object filtering remain unchanged. This caller wraps each byte through
  the state buffer, including owner stores; query/static long bus accesses stay
  distinct. Tests pin wrapped owners/nodes and the frame-bank/column alias.
  Movement algorithms and animation/upload consumers remain later blocks.

- 2026-11-28, phase 3 step 41 (object animation and picture queue): animation
  pointers, clocks, tile-slot free state and upload jobs use named fields. Frame
  completion/events, held pictures, free-list mutation and queue ordering retain
  their behaviour. Guards run per access in the original order; creating a job
  record adds no preflight. Tests pin animation completion, pointer/count overlap
  and retained source/bank writes before an address guard fails. Encoded pictures,
  source tables and hardware upload addresses remain migration boundaries.

- 2026-11-28, phase 3 step 42 (draw sorting and sprite pass): depth sorting and
  sprite-list lifecycle use named lists, keys, size fields, player and job state.
  Bias rules, stale key fields, reserved glove sprite, hidden-entry order, hide-jump
  metadata/guard and job wrap retain their behaviour. Tests cover sorting and
  reserved entries under raw/independent owners and partial hide-guard metadata.
  Per-object picture/occlusion state and presentation remain migration boundaries.

- 2026-11-29, phase 3 step 43 (target movement and integration): target distances,
  signed differences, turn arguments and movement flags use named state. Blocked-axis
  delays, direction-change pauses, post-turn velocity selection, missing-target reads,
  floor stopping and wrapped draw depth are retained. Encoded step tables and turn
  caller aliases remain bridges. Tests cover both raw and independent object owners.
  Ratchet: 1,155 ROM literals, 111 WRAM imports, 26 hardware imports, 875 direct page
  names and 2,191 address comments.

- 2026-11-29, phase 3 step 44 (movement collision queries): edge and height tests
  read named boxes, nodes, cell heads, owners and player state. Static-before-moving
  order, corner deduplication, live filters, unaligned reads and the owner bound guard
  remain unchanged. These reads keep their unwrapped state-buffer semantics, distinct
  from action queries through the bus and wrapped moving-grid stores. Tests cover
  both owners, static objects, self/player exclusion and the last valid owner word.
  Ratchet: 1,155 ROM literals, 111 WRAM imports, 26 hardware imports, 875 direct page
  names and 2,173 address comments.

- 2026-11-29, phase 3 step 45 (per-object sprites and occlusion): picture projection,
  wall-map traversal, occlusion masks/tiles, entered-object flags and sprite output
  access named state. Picture-bank/screen-position overlap, depth/priority byte aliases,
  per-access guards, live wall reads, grid step order and tile-chain advancement are
  retained. Tests cover explicit priority and wall-map paths under raw/independent
  owners, sprite bytes, pointer overlap and the final valid occlusion access. Encoded
  pictures, lookup masks and hardware sprite output remain migration boundaries.
  Ratchet: 1,155 ROM literals, 111 WRAM imports, 26 hardware imports, 709 direct page
  names and 2,153 address comments.

- 2026-11-29, phase 3 step 46 (matrix messages and gauges): the message ring, text
  cursor, typing delays, colour cycles and shown/target gauge values use named state.
  Ring bank words and odd offsets, pointer-only wrap, command/delay ordering, edited
  text lifecycle, stale reset fields and gauge stepping retain their behaviour.
  Tests cover independent owners, bank high bytes, a pause across pointer wrap and
  malformed queue offsets without introducing a new guard. Encoded message/font data,
  tile rows and upload presentation remain migration boundaries.
  Ratchet: 1,155 ROM literals, 111 WRAM imports, 26 hardware imports, 709 direct page
  names and 2,138 address comments.

- 2026-11-29, phase 3 step 47 (matrix world and persona): map/node queries, object
  creation and animation, movement, IC attacks and node actions share named world,
  persona and object records. Gate lookup order, no-side displacement, late node
  reads after table calls, stale reset fields, animation-stop ordering and missing
  start fallback are retained. Tests cover raw and independent owners. Object/node
  byte offsets, encoded map/animation/text content and sprite/upload presentation
  remain compatibility boundaries. Ratchet: 1,155 ROM literals, 111 WRAM imports,
  26 hardware imports, 709 direct page names and 2,105 address comments.

- 2026-11-29, phase 3 step 48 (matrix scene and frame lifecycle): entry, decker
  transfer, persona setup, scrolling, jack-out and frame callbacks use named state.
  System-map carry, extra-node word/system-byte overlap, byte-only result copies,
  wait order and late cursor reads after video work remain unchanged. Tests cover
  raw/independent owners and mutation of the cursor during the previous cursor's
  removal. Scene lists, packed content, screen splits, colour and upload protocols
  remain content/presentation boundaries. Ratchet: 1,155 ROM literals, 111 WRAM
  imports, 26 hardware imports, 709 direct page names and 2,094 address comments.

- 2026-11-29, phase 3 step 49 (prologue and title): line decoding, scrolling, pan
  acceleration, upload progress, window narrowing and scene playback use named title
  state. Shared prologue/title workspace aliases, centred line padding, terminator
  delay, window byte wrap, early exits and input/wait order are retained. Tests cover
  raw/independent owners, a single-character line and the one-line window boundary.
  Packed text/font data, source descriptors, audio beat polls and screen output
  remain migration boundaries. Ratchet: 1,155 ROM literals, 111 WRAM imports,
  26 hardware imports, 674 direct page names and 2,075 address comments.

- 2026-11-29, phase 3 step 50 (start menu and title animations): choice, cursor,
  timeout, disabled rows, frame counters, animation frames and random state use named
  records. Reverse animation/carry order, the conditional second random draw, byte-only
  frame updates, late disabled-row reads, arrow/cursor aliases and settings persistence
  retain their behaviour. Tests cover raw/independent owners, a wrapped animation frame,
  finished-frame random draws, live row changes and arrow arguments. Encoded texts,
  fonts, stripe sources, packed graphics and output protocols remain boundaries.
  Ratchet: 1,155 ROM literals, 111 WRAM imports, 26 hardware imports, 642 direct page
  names and 2,038 address comments.

- 2026-11-29, phase 3 step 51 (intro/title objects): near/far slot records, animation
  cursors, positions, fractions, spawn events and the frame counter use named state.
  Last-free allocation, adjacent-list aliases, reverse draw order, captured event
  frames, departure borrow and partial sprite writes before exhaustion are retained.
  Tests cover raw/independent owners, slot fifteen through the near-list alias and
  the last sprite entry. Encoded animation/spawn tables and sprite presentation remain
  boundaries. Ratchet: 1,155 ROM literals, 111 WRAM imports, 26 hardware imports,
  642 direct page names and 2,021 address comments.

- 2026-11-29, phase 3 step 52 (intro scene lifecycle): screen setup, starting objects,
  sound transitions, input and the frame loop compose the shared intro/title state.
  Map priority writes, sound-state order, fractional starting positions and window
  source/copy/mode order remain unchanged. Tests cover raw/independent owners and
  inspect the window bytes between output phases. Encoded streams, scene lists,
  window presentation and audio loading remain boundaries. Ratchet: 1,155 ROM
  literals, 111 WRAM imports, 26 hardware imports, 636 direct page names and
  2,006 address comments.

- 2026-11-29, phase 3 step 53 (cutscene animations): shaking, pitch/line scroll,
  portrait motion and credits pages share named position, speed, argument, animation,
  counter and input fields. Mixed byte/word portrait arguments, the 128-frame boundary,
  mirrored scroll, credits input clearing, send-before-clear and empty-page timing
  remain unchanged. Tests cover raw/independent owners and retained high bytes.
  Encoded scene tables, text/font buffers and line/sprite presentation remain
  boundaries. Ratchet: 1,155 ROM literals, 111 WRAM imports, 26 hardware imports,
  623 direct page names and 1,998 address comments.

- 2026-11-29, phase 3 step 54 (cutscene scene/frame lifecycle): setup, sound state,
  frame counts, skip input, ending and brightness share the named animation state.
  Mirroring, byte-separated scroll output, late speed/position reads after output,
  wrapped speed steps, target clamps and captured brightness values remain unchanged.
  Tests cover raw/independent owners and output callbacks that mutate motion/fade
  fields. Scene/animation identifiers, packed content, screen protocols and hardware
  wait observations remain boundaries. Ratchet: 1,155 ROM literals, 110 WRAM imports,
  26 hardware imports, 594 direct page names and 1,994 address comments.

- 2026-11-29, phase 3 step 55 (object direction and distance): facing queries share
  movement magnitudes, signed differences and turn arguments. Player lookup keeps its
  actual code-bank bus read. Wrapped half-range differences, dominant-axis ties, the
  object argument captured before player lookup and the low-byte missing-target exit
  remain unchanged. Tests cover raw/independent owners and a player-read callback
  that changes the caller argument. Object identifiers and turn/content adapters remain
  boundaries. Ratchet: 1,155 ROM literals, 109 WRAM imports, 26 hardware imports,
  573 direct page names and 1,973 address comments.

- 2026-11-29, phase 3 step 56 (object release and task halt): graphics/free-list
  release, draw-list removal and halt/resume use named lifecycle arguments and lists.
  The caller bank is resolved on every actual bus access; long object fields retain
  their distinct access path. Free-list reversal, count wrap, live draw-index stores
  and waiting-parent halt bits remain unchanged. Tests cover raw/independent objects,
  bank changes with full index carry, draw rotation and task wait preservation.
  Caller banks, object/task identifiers and sprite slots remain compatibility bridges.
  Ratchet: 1,155 ROM literals, 108 WRAM imports, 26 hardware imports, 562 direct page
  names and 1,961 address comments.

- 2026-11-29, phase 3 step 57 (script object fields and records): flag/depth rules
  and the script-facing record's first byte, flags, count and property use named views.
  Property is the actor holder word, distinct from its tag field. Zero-record reads
  retain caller bytes while writes skip guards; nonzero writes keep the captured
  record through callbacks. Actual byte bus access, long record carry, count masking
  and object field access paths remain unchanged. Tests cover raw/independent owners,
  zero records and a guard that redirects the object during a carried count store.
  Opaque record IDs and the first byte's meaning remain open. Ratchet: 1,155 ROM
  literals, 108 WRAM imports, 26 hardware imports, 562 direct page names and
  1,883 address comments.

- 2026-11-29, phase 3 step 58 (compatibility task allocation): task lists, heap
  blocks, allocation requests, caller arguments and frame workspace use named views.
  Encoded script metadata reads are isolated in content. Merge/split arithmetic, live
  request rereads, bank-word/frame overlap, carried argument sources, current-frame
  writes and partial changes before allocation frontiers remain unchanged. Tests cover
  split-time request mutation, frame/header aliases, argument copy, list insertion
  and retained writes before odd-argument/no-task failures. Live JS task allocation
  remains unchanged; original frame/heap offsets stay compatibility boundaries.
  Ratchet: 1,155 ROM literals, 108 WRAM imports, 26 hardware imports, 549 direct page
  names and 1,876 address comments.

- 2026-11-29, phase 3 step 59 (swarm goals, bobbing and orbit): named swarm fields
  share member phases, follower counters and wave workspace. Reset order, goal masks,
  phase wrapping and full bus index carry remain unchanged. Tests cover both object
  owners, overlapping origins/phases and a carried member store. Encoded wave content
  and caller offsets remain compatibility boundaries.

- 2026-11-29, phase 3 step 60 (swarm path and wave movement): movement uses named
  origins, targets, phases and goals, sharing the room's point cursor. Member rereads,
  the special quarter-phase speed lookup, first-member carry, equality stepping and
  point cursor rereads remain unchanged. Tests cover both object owners and a point
  cursor changed during a content read. Wave/point content and member offsets remain
  compatibility boundaries.

- 2026-11-29, phase 3 step 61 (swarm creation and circle leader): shared creation
  and turn arguments compose named swarm state. Masked origins versus unmasked
  placement reads, low-byte member retention, failed allocation arguments, follower
  order and the final countdown remain unchanged. Tests cover both object owners,
  full object tables and the last follower's overlap with the origin. Encoded script/
  wave tables, kind identifiers and caller offsets remain compatibility boundaries.

- 2026-11-29, phase 3 step 62 (object picture reloads): reloads share animation
  pointers, tile counts, draw-list state and upload jobs. The reload picture cursor
  remains distinct from the animation picture cursor; their bank words retain byte
  aliases with adjacent fields. Draw reads capture the caller bank once and retain
  byte access and full index carry. Existing dialog tests cover queue capacity,
  pending changes and wait failures; state tests pin pointer aliases and carried
  draw reads. Per-access guards, read/write order and partial changes remain intact.
  Ratchet: 1,155 ROM literals, 104 WRAM imports, 26 hardware imports, 497 direct page
  names and 1,824 address comments. Encoded pictures and upload protocols remain
  content/presentation boundaries.

- 2026-11-29, phase 3 step 63 (movement requests and party facing): movement uses
  the shared room point cursor and named action/direction arguments. Waypoint height
  reads still occur when only X/Y are used; point scaling, live cursor reads and
  code-bank player lookup retain their order. Party turns capture object/direction
  before action selection overwrites shared fields. Tests cover both object owners,
  wrapped coordinates and cursor changes during reads. Encoded waypoints, direction
  tables and caller object/member offsets remain compatibility boundaries.

- 2026-11-29, phase 3 step 64 (party rewards and magic spending): karma, funds and
  resource arguments use named state; learned-spell insertion shares the menu list.
  Word/byte wrapping, high-word saturation order, duplicate detection and writing the
  new terminator first remain unchanged. Magic spending keeps its low-byte cost and
  notice field order. Tests cover raw/independent scene, combat and window owners,
  saturation, spell endings, payment and insufficient-points arguments. Banked member
  reads and malformed list offsets remain explicit compatibility bridges.

- 2026-11-29, phase 3 step 65 (script state services): input/player/glove queries
  and variable operations use a named service view. Queries retain actual word-wide
  bus reads, including glove bytes extracted from words. Variable operations retain
  byte order and full index carry. Payments share named party balances; actor holder
  stores retain their raw workspace path and zero-record exit. Tests cover independent
  saved state, insufficient funds, borrowing, carried variables and holder stores.
  Encoded actor lookups and variable byte offsets remain migration bridges.

- 2026-11-29, phase 3 step 66 (actor and runner lifecycle): actor flags/counts,
  health restoration, Strength lookup and equipment changes use shared named record
  and caller views. Zero-record reads, captured IDs through guards, unmasked guarded
  count writes, word-wide property stores and late object-number reads are retained.
  Runner restoration keeps reverse order, shared count aliases, byte-only cursor-bank
  writes and the extra equipment row. Tests cover raw/independent owners, callback
  mutation, carried records and shared restoration targets. Ratchet: 1,155 ROM literals,
  95 WRAM imports, 26 hardware imports, 459 direct page names and 1,760 address
  comments. Encoded actor/runner tables, opaque IDs and fallback offsets remain
  content/compatibility boundaries.

- 2026-11-29, phase 3 step 67 (game startup state): new-game clears, balances,
  selected spell, initial topics/story and room reset requests use named state.
  Ascending script-byte clears, field reset order, untouched attributes, captured
  default choice and deferred reload/exit resets are retained. Tests cover raw and
  independent owners, both clear boundaries and choice mutation before execution.
  Packed initial records, save decoding and screen/room composition remain existing
  content/presentation boundaries.

- 2026-11-29, phase 3 step 68 (topic lifecycle): script insertion/lookup/marking
  and dialog topic access use named views of the same topic bytes and flags. Live
  argument rereads, displaced flag order, duplicate exits and scan guards remain
  unchanged. Script accesses keep long bus wrapping; dialog access keeps its raw,
  unwrapped path. Tests cover raw/independent owners, sorted insertion, stale flags
  and the documented 51st-topic overwrite. No topic overflow correction is claimed.

- 2026-11-29, phase 3 step 69 (main/save menus and save diagnostics): menu windows,
  caller choices, list pointers and sound arguments use named state. Saved-window
  and timer reads keep their actual code-bank bus accesses; window release retains
  the captured choice. Checksum diagnostics retain byte-only writes and adjacent
  high bytes. Tests cover a full cancel/open/release flow, running/stopped timers,
  two/four-slot window sizes and repeated unchanged-save notifications, with raw and
  independent saved/window owners. Encoded lists, localization and .srm format stay
  in their existing content/storage boundaries.

- 2026-11-29, phase 3 step 70 (status bar map/workspace): the health bar uses named
  map writes, value reads and calculation fields. Row/cap order, unwrapped writes,
  zero-count loops, late health rereads and zero/partial value paths are retained.
  Tests cover raw/independent scene, combat and window owners, partial tiles and
  a zero maximum whose long row loop overwrites health before its second division.
  Divider calls, widths/sites and encoded tile tables are unchanged presentation/
  content boundaries. Ratchet: 1,155 ROM literals, 90 WRAM imports,
  26 hardware imports, 415 direct page names and 1,730 address comments.

- 2026-11-30, phase 3 step 71 (equipment display): rows share named text/window
  arguments, selected spell and kind-index workspace. Leader queries retain their
  caller-bank word reads, independently before the spell and equipment rows. Tests
  cover both state owners, a changed leader between queries, wrapped dermal armour
  bonus and equipment rating captured before rendering. Encoded item/kind names
  remain content boundaries. Ratchet: 1,155 ROM literals, 89 WRAM imports,
  26 hardware imports, 411 direct page names and 1,728 address comments.

- 2026-11-30, phase 3 step 72 (status screen): entry, window setup, attributes,
  balances, submenu selection and cleanup share named display arguments. Health
  retains its word-wide long read before taking the low byte; balance reads keep
  their bus path. Tests cover both owners, a carried record read, shared magic/list
  arguments and a native object captured before notice cleanup overwrites it.
  Encoded submenu tables, caller entry IDs and portrait/presentation remain existing
  boundaries. Ratchet: 1,155 ROM literals, 88 WRAM imports, 26 hardware imports,
  376 direct page names and 1,724 address comments.

- 2026-11-30, phase 3 step 73 (confirmation dialogs): question opening, saved
  window, menu list and result use named shared arguments. The answer stays captured
  across release. Tests exercise Yes with B or Y, No and Select cancellation with
  both owners; a release callback overwrites the result before the captured answer
  is restored. Language fitting and encoded Yes/No text IDs remain unchanged.
  Ratchet: 1,153 ROM literals, 87 WRAM imports, 26 hardware imports,
  352 direct page names and 1,719 address comments.

- 2026-11-30, phase 3 step 74 (decimal text): money conversion uses named
  low/high input, remainder, digit offset and text buffer fields. Repeated subtraction,
  live high-word reads after power lookups, comma placement and terminators retain
  their order. Tests cover both owners, zero through the maximum unsigned value,
  grouping boundaries, retained subtraction fields and lookup-time input mutation.
  The shared display spell-name getter also retains its raw workspace path, pinned
  by a test. Encoded powers and rendering remain content/presentation boundaries.
  Ratchet: 1,153 ROM literals, 86 WRAM imports, 26 hardware imports,
  340 direct page names and 1,713 address comments.

- 2026-11-30, phase 3 step 75 (party status display): member cursor, name, maximum
  magic and text arguments use named state. Health retains its raw byte read,
  including carried records. Tests cover raw/independent owners, the full party,
  leader-only display, a wrapped cursor that ends iteration and a maximum changed
  during rendering. Captured row positioning and late cursor reads remain distinct.
  Encoded runner names and window presentation remain existing boundaries.
  Ratchet: 1,153 ROM literals, 86 WRAM imports, 26 hardware imports,
  331 direct page names and 1,712 address comments.

- 2026-11-30, phase 3 step 76 (karma menu caller workspace): labels, balance
  numbers, header windows and health/magic restoration use named text arguments
  and a restoration adapter. The player is reread for each restoration. Tests cover
  raw/independent owners, balance changes during label rendering and full Exit
  cleanup with a player change between health and magic restoration. Existing
  upgrade limits, costs, source tables and presentation remain unchanged.

- 2026-11-30, phase 3 step 77 (member submenus): skill/notes text and numbers,
  the spell-menu object input and selected spell level use the shared named member
  arguments. Tests cover raw/independent owners, captured skill values versus later
  skill reads, cyberware enabled during rendering, Select closing semantics and a
  full spell selection through window release. Record-pointer compatibility and
  encoded spell/name content remain in their existing adapters.

- 2026-11-30, phase 3 step 78 (pad-boundary play options): cheats and save-anywhere
  availability use named player balances/health, scene/timer and matrix fields.
  Callback gating, decker byte widths, dead-record exclusion and one-time magic
  refill remain unchanged. Tests cover both owners, callback/bank/record mismatches,
  dead Jake, an adjacent computer byte, spent magic, disabling options and save
  availability boundaries. The callback identity and record token remain isolated
  compatibility fields; the .srm serializer and recording events are unchanged.
  Ratchet: 1,153 ROM literals, 85 WRAM imports, 26 hardware imports,
  331 direct page names and 1,706 address comments.

- 2026-11-30, phase 3 step 79 (frame display and fades): input, display layers and
  fade counters use named frontend state. Byte writes retain display high bytes;
  zero-counter wrapping, signed fade magnitude and terminal-frame reloads are tested
  with raw and independent owners. Frame job order and presentation sites remain
  unchanged.

- 2026-11-30, phase 3 step 80 (frame transfer requests): palette, picture,
  portrait, glove, map, sprite and text jobs use named shared request fields.
  List-byte guards, reverse queue traversal, byte-only colours/coordinates, captured
  counts and late pointer/backdrop/text reads are retained. Tests cover both owners,
  output failures before acknowledgement and request changes during output. Packed
  sources, buffer locations and transfer protocols remain presentation boundaries.

- 2026-11-30, phase 3 step 81 (game screen world reset): screen setup composes
  the named display, glove, camera, animation, room and sound views. Tests cover raw
  and independent owners, transfer-before-free-list order, every free-list link,
  task reset before scene/sound cleanup and final layer changes after callback
  enabling. Input and the existing fade countdown remain untouched by setup.
  Video setup, packed font/style content and transfer protocols remain boundaries.

- 2026-11-30, phase 3 step 82 (window screen lifecycle): font/style setup, map
  composition and direct text transfers use named window and frame-request views.
  Reverse map carry, unwrapped map boundaries, full source-bank words, cached-style
  exits, late reads after colour output, chunk remainders and readback failure
  acknowledgements are tested with both owners. All sixteen window slots and list
  endpoints are covered during full setup. Packed styles/fonts, buffer locations
  and output protocols remain content/presentation boundaries.
  Ratchet: 1,153 ROM literals, 84 WRAM imports, 26 hardware imports, 321 direct
  page names and 1,704 address comments.

- 2026-11-30, phase 3 step 83 (frame control and screen start): callback dispatch,
  interrupt control and scene-screen clearing use named frame-control state.
  Byte-only bank/mask writes, callback capture before counter changes, distinct
  bus widths and sprite-word aliases retain their order. Tests cover raw and
  independent owners, failed dispatch without counter changes, clear-colour
  rereads and output callbacks that mutate published control state. Callback
  tokens, sprite-buffer locations and video protocols remain compatibility bounds.

- 2026-11-30, phase 3 step 84 (frame waits and instant text): waits use named
  interrupt-mask and counter views; instant text uses the distinct bank-zero
  callback read. Tests cover both owners, high-byte changes versus byte waits,
  deferred counter capture, byte-wide blank polling, early text gating and
  interval cleanup after output failures. Existing pause/audio behavior, hardware
  observations and callback tokens remain unchanged compatibility boundaries.

- 2026-11-30, phase 3 step 85 (controller edge service): held, previous and
  newly pressed input share the named frame/frontend view. Tests cover raw and
  independent owners, held/released edges, every invalid low bit, retained previous
  input after rejection and writes completed before the soft-reset frontier.
  Controller sampling keeps its word-wide busy polls and full latched value;
  button masks and hardware input remain existing phase 6/platform boundaries.

- 2026-11-30, phase 3 step 86 (random service and native callers): random draws
  share named last-byte, frame-counter and caller result/range/mask fields.
  Service callers publish range/mask after drawing; script natives publish before
  drawing, and sight callers retain their existing post-draw copies. Tests cover
  both owners, counter changes during observations, late repeat avoidance with
  byte wrap, adjacent saved state, rejection counts, mask boundaries, zero ranges
  and partial caller state after observation failures. Encoded permutation/mask
  tables and beam-counter observations remain content/platform boundaries.
  Ratchet: 1,153 ROM literals, 79 WRAM imports, 26 hardware imports, 311 direct
  page names and 1,703 address comments.

- 2026-11-30, phase 3 step 87 (movement/jump native callers): object and point
  arguments, target coordinates, axis signs/magnitudes, halving and divisor
  results use named velocity workspace. The point-list cursor shares room state.
  Tests cover raw/independent object owners, wrapped divisor bytes, axis order,
  point-index borrow with bank carry, list/index capture before content reads,
  object capture after content reads and retained velocity writes before failures.
  Workspace publication still follows all three quotient reads; jump rise uses
  the captured object. Encoded point records and divider observations remain
  content/platform boundaries.
  Ratchet: 1,153 ROM literals, 78 WRAM imports, 26 hardware imports, 288 direct
  page names and 1,702 address comments.

- 2026-11-30, phase 3 step 88 (sound caller and effect state): effects, song
  panning, hit/fight audio arguments, stereo camera reads and playback caches
  share named sound state. Tests cover raw/independent owners, captured arguments
  versus live camera/cache reads, full level words, callback-time cache changes,
  cache publication before failed sample loading, zero-voice partial output and
  success-only caller bank changes. Encoded effect/sample tables, APU handshakes
  and multiplier observations remain content/platform boundaries.

- 2026-11-30, phase 3 step 89 (combat-query native callers): fight insertion,
  target selection, nearest-member and attack queries use named caller/result
  fields and distance workspace. Tests cover both owners, off-screen exits with
  untouched scratch, reversed equal-distance ties, partial last distances,
  captured arguments across callbacks and live candidate exclusion after a draw.
  Random range/mask publication retains its post-query order. Target/list tokens,
  line-of-sight content and hardware observations remain existing boundaries.

- 2026-11-30, phase 3 step 90 (saved-state service consumers): payment and actor
  holder callers and existing vest/topic/defeat policies use named caller and
  record views. The native leaf module no longer reads raw caller workspace.
  Tests cover raw/independent saved owners, exact accessor widths and short-circuit
  order, byte-only vest flags, zero/carried records, captured eligibility and
  actor/holder arguments, sorted topic shift order, duplicate flags and both
  capacity guards. Policy values, existing corrections and save format are
  unchanged; actor tokens and topic capacity remain compatibility boundaries.
  Ratchet: 1,153 ROM literals, 76 WRAM imports, 26 hardware imports, 260 direct
  page names and 1,701 address comments.

- 2026-11-30, phase 3 step 91 (audio transport state): commands and paired sample
  bytes share named acknowledgement, pending and first-byte fields. Tests pin token
  capture and wrapping, live first-byte reads after waits, pending clearance before
  output and retained state after failures, with raw and independent frontend owners.
  Port widths, sites and transfer order remain unchanged platform boundaries.

- 2026-11-30, phase 3 step 92 (music loading state): the persistent directory,
  current music word and mode-list byte use shared named sound state. Tests pin
  partial directory publication, directory capture during content changes, live mode
  matches, full music-word publication before stop failures, raw destination-byte
  wrapping and repeated-word transfers. Encoded directories and block lists remain
  content boundaries; command and sample order are unchanged.

- 2026-11-30, phase 3 step 93 (audio and frontend startup): driver loading uses
  named source publication, music and command state; the title cycle and outer game
  owner share named music options, choice and timer fields. Tests pin source capture
  through callbacks, counter wrapping, publication before readiness failures, token
  retention after final-output failures, post-upload commands and deferred frontend
  changes with raw/independent owners. IPL and title/game transfer protocols remain
  unchanged compatibility boundaries.

- 2026-11-30, phase 3 step 94 (scene-list shared state): callback offset and full
  bank word share frame-control state; palette writes use its named buffer access,
  and credits read shared frame input. Tests pin callback aliases and partial argument
  failures, palette write/output failures, zero-count transfers, full source wrapping
  and separate shadow-index wrapping with raw/independent owners. Encoded commands,
  packed graphics, buffer locations and output protocols remain content/presentation
  boundaries. Ratchet: 1,153 ROM literals, 70 WRAM imports, 26 hardware imports,
  260 direct page names and 1,681 address comments.

- 2026-11-30, phase 3 step 95 (Matrix entry): scene requests, deck settings,
  caller inputs and the runner cursor use named entry state. Tests pin byte copies,
  separate caller/accessor memory paths, live bank changes, runner capture versus
  the later party argument, carried object records, missing runners/members, zero
  records and changes retained before argument failures. Encoded runner tables,
  object tokens and banked compatibility access remain boundaries.

- 2026-11-30, phase 3 step 96 (runner native callers): health/magic raises, full
  restoration and weapon equipment share named lifecycle arguments and result fields.
  Tests pin captured inputs, live return values, result publication after successful
  raises, retained workspace on failures, absent refill values, byte-only writes and
  weapon parameters captured before selection callbacks. Resource arithmetic, runner
  defaults, compatibility cursor aliases and existing equipment behavior are unchanged.

- 2026-11-30, phase 3 step 97 (translated list layout): menu fitting uses the shared
  named window-opening arguments. It captures the shape before measuring labels and
  publishes only left/columns after successful measurement. Tests pin callback-time
  shape changes, untouched live top/rows/attributes, width limits, absent labels,
  failed glyph reads, language gating and text-list word reads. Existing translated
  sizes, tile allocation, rendering and encoded text lists remain unchanged.

- 2026-11-30, phase 3 step 98 (unpacking results): long-entry decompression publishes
  its shared result fields through named unpacking state after decoding succeeds.
  Tests pin whole bank-word retention/replacement, literal word carry, overlapping
  references, wrapped cursors, output overrun, fixed-length streams, publication over
  output aliases, unchanged stream-call workspace and partial output on failures.
  Encoded streams, output buffer locations and the decoding algorithm are unchanged.
  Ratchet: 1,153 ROM literals, 65 WRAM imports, 26 hardware imports,
  185 direct page names and 1,671 address comments.

- 2026-11-30, phase 3 step 99 (boot/reset workspace): startup clearing and the
  reset's retained bank bytes use named boot state. Clearing remains deferred until
  the startup action executes; reset residue follows forced blanking and keeps a
  completed first byte if the second write fails. Tests pin both failure boundaries,
  adjacent storage and live shared-word changes. Hardware register initialization,
  boot screen lists and settings handling retain their existing platform/content bounds.

- 2026-11-30, phase 3 step 100 (compatibility task tables): task queries, event/wait
  updates, reset links and frame-code reads use named shared records. Fixed long
  accesses remain distinct from the allocator's live caller-bank accesses. Tests pin
  validation before access, masked writes, carried frame reads and partial reset
  publication on a failed link; existing API tests compare scheduler and table state.
  Script header lookup and legacy frame layout remain compatibility/content bounds.
  Ratchet: 1,153 ROM literals, 64 WRAM imports, 26 hardware imports,
  185 direct page names and 1,671 address comments.

- 2026-11-30, phase 3 step 101 (script caller state): native dispatch, leaf
  arguments/results and task argument collection share named caller state. Raw byte
  words remain distinct from full bus publication and result reads. Tests pin odd
  aliases, detached frontend ownership, replaced caller storage, live argument reads,
  target lookup before publication and retained partial arguments on failures.
  Argument offsets and native target tables remain compatibility/content boundaries.

- 2026-11-30, phase 3 step 102 (task/caller metadata boundary): task creation,
  return handling, native target lookup and compatibility script lookup use named
  content queries. Argument counts, return flags and targets remain live reads. Tests
  pin odd script argument bytes, exact read widths, return publication/failure order,
  first-match lookup and carried code addresses. Scheduler and native dispatch no
  longer read encoded table locations directly; decoding those tables and removing
  compatibility task frames remain migration work. Ratchet: 1,153 ROM literals,
  64 WRAM imports, 26 hardware imports, 185 direct page names and 1,671 address comments.

- 2026-11-30, phase 3 step 103 (member record boundary): member cursor publication,
  spell-level reads and spell-address carry use one record adapter. Live menus read
  named runner stats; raw callers retain bank capture before pointer reads and long
  carry. Cursor publication retains word-pointer then byte-bank order. Existing
  member-menu tests cover raw/independent owners and late levels; a focused test
  pins carried raw reads. Serialized cursors and encoded runner records remain
  explicit migration boundaries.

- 2026-11-30, phase 3 step 104 (persistent spell selection): selection copies and
  cast argument publication share a dedicated state view. Casting no longer opens
  the member-menu state. Saved references retain their existing format; selected
  levels are read after publishing the reference and bank. Tests pin partial writes
  on bank failures and late level changes. Menu columns, raw fallback reads and
  saved reference encoding remain contained compatibility boundaries.

- 2026-11-30, phase 3 step 105 (runner record queries): health/magic restoration
  and Strength resolve runner identities and record cursors through named content
  queries. Game loops use runner indices rather than table byte offsets. Fixed
  byte reads and caller word reads remain distinct, including the missing-runner
  carried alias and pointer-offset wrapping. Focused query tests pin both paths;
  existing runner tests cover resource changes and retained caller state. Encoded
  records, actor lookup and diagnostic cursor values remain migration boundaries.

- 2026-11-30, phase 3 step 106 (weapon owner queries): shooting resolves owners
  and fallback bonus records through named content queries, while retaining named
  runner skills/equipment. The reverse wrapped search, full captured bank word,
  late fallback bytes and long carry are tested. Shooting tests pin named skill
  mapping, rounded ranged bonuses and signed range before an absent-target exit
  with both owners. Packed owner/record tables and diagnostic cursor publication
  remain compatibility boundaries.

- 2026-11-30, phase 3 step 107 (menu and notice sound callers): menu confirmation,
  navigation and notice effects publish through shared named sound arguments.
  Menu window/result words share the window manager's argument view. Repeat input,
  paging, restored move arguments and sound ordering remain unchanged. Notice tests
  pin elapsed effect time with untouched sound arguments when the random observation
  fails; existing menu tests cover confirmation, cancellation, repeat and hotkeys.
  Encoded list pointers and platform input masks remain migration boundaries.

- 2026-11-30, phase 3 step 108 (notice layout arguments): translated notice fitting
  consumes named duration, text number, opening shape and tile allocation state.
  Notice text/window/attributes share the window manager's arguments. Fitting captures
  the seven arguments in their existing order and publishes rows then columns only
  after successful measurement. Tests pin glyph failures without size publication and
  live changes to unrelated fields during fitting with both owners. Encoded language
  size keys, text lookup and tile budgets remain content/presentation boundaries.

- 2026-11-30, phase 3 step 109 (saved actor record schema): scene, script and policy
  adapters share one named field schema. The scene's legacy property alias names the
  first tag/flags word; script property names the holder. Byte/word accessor paths,
  count-word overlap, long carry and unnormalized explicit stores remain distinct.
  Tests compare the three adapters with raw/independent owners, pin lazy construction
  and preserve a completed low byte after a failed high-byte write. Opaque record
  identifiers and the serializer's encoded layout remain compatibility boundaries.

- 2026-11-30, phase 3 step 110 (live actor record queries): actor flags/counts,
  holder updates and runner restoration resolve record references through one named
  content query. It reads exactly two live bytes without loading the actor catalogue.
  Tests pin full address carry, missing high bytes and a changed reference between
  a property's nonzero guard and its second lookup. Existing actor/runner tests pin
  captured update records and reverse restoration order. Encoded actor entries,
  room-placement reads and opaque reference values remain migration boundaries.

- 2026-11-30, phase 3 step 111 (object list bus boundary): creation, animation and
  lifecycle share named draw-list locations and caller-bank access. Creation retains
  unnormalized word publication; lifecycle retains accessor memory and masked stores;
  animation captures the bank before its two byte reads. Tests pin full address carry,
  bank changes during reads and distinct accessor memory. Workspace draw indices share
  one descriptor. Encoded object tokens and list offsets remain compatibility bounds.

- 2026-11-30, phase 3 step 112 (shared object list consumers): motion, sorting,
  glove selection, sprite tiles, animation and frontend setup share the draw-list
  and graphics-slot schema. Tests pin independent Matrix aliases, live shared indices,
  shifted sorting guards, unchecked motion reads and the sprite byte read's existing
  whole-word guard. Title/cutscene free counts remain shared with animation. Existing
  per-caller guards and access paths stay explicit. Ratchet: 62 WRAM imports.

- 2026-11-30, phase 3 step 113 (script query schemas): input, player and glove
  target queries use the shared frontend, scene and combat field definitions.
  Glove screen queries share the frame request's coordinate definition while retaining
  full bus-word reads before script byte masking. Tests pin late owner detachment,
  live input/target changes, untouched coordinate high bytes and exact target-query
  bus widths. Script queries no longer import WRAM constants. Ratchet: 61 WRAM imports.

- 2026-11-30, phase 3 step 114 (saved script variable boundary): scripts, startup
  clearing and the debug room share one saved-variable adapter. The debug shortcut
  names its unlock and return-room words and uses named room transition state.
  Tests pin odd overlapping words, the adjacent leader record, full address wrapping,
  live high-byte reads, retained low bytes after failures and saved-return publication
  before a failed room write. Existing clear bounds and debug replay contracts remain.
  General script byte offsets and the save serializer stay compatibility boundaries.
  Ratchet: 1,153 ROM literals, 60 WRAM imports, 26 hardware imports,
  174 direct page names and 1,663 address comments.

- 2026-11-30, phase 3 step 115 (browser mouse state): mouse movement, aim release
  and contextual use read named glove state instead of fixed byte addresses.
  Coordinate high-byte access remains explicit in the state adapter. Tests cover
  raw and independent combat/object owners, fractional positions, clamping, wrapped
  target offsets, negative tasks, waiting parents and task failure propagation.
  The phase 3 completion scope is now maintained in PROJECT-STATUS.json; the
  historical step count and legacy-helper/import counts are not completion quotas.

- 2026-11-30, phase 3 step 116 (save preview state): preview capture uses named
  room, window-list and glove state. Snapshot gating order, room-key aliases,
  retained bed views, downsampling and buffer ownership remain unchanged. Tests
  cover late owner detachment and deliberately stale compatibility bytes, live
  glove/window suppression and a room change before a new capture. The browser
  preview no longer imports state addresses. Ratchet: 59 WRAM imports.

- 2026-11-30, phase 3 step 117 (formation state consumers): trail recording reads
  a named leader record with captured identity and live coordinate/direction fields.
  Follower placement shares the existing object action arguments with turning and
  selection. Neither formation game module reads layout metadata or scratch words.
  Tests cover late leader changes, live direction updates, retained missing-player
  aliases and failure before trail publication; existing ring and placement tests
  retain reset bounds and the no-height exit. The adapter's raw fallback remains open.

- 2026-11-30, phase 3 step 118 (state completion inventory): the structural
  inventory reads the canonical completion plan and reports actual provider imports
  and direct consumer findings. Tests detect renamed raw imports, namespace/re-export
  escapes, bank-zero access, explicit byte indexing, new unclassified operations and
  stale exceptions, while ignoring comments and strings. Four retained helper imports
  in three consumer modules have explicit remaining contracts. All eight completion
  areas remain open; the tool does not infer closure from names or counts. The short
  status CLI retains its existing fields; the detailed plan stays in the status file.

- 2026-11-30, phase 3 step 119 (independent creation arguments): live games import
  creation kind, coordinates, script and item metadata into a named object-work owner
  once. Creation reads the independent arrays; overlapping script/action callers
  reach the same fields through the compatibility byte boundary. The diagnostic
  projection and snapshot restore include every field without refreshing raw bytes.
  Tests pin disjoint ownership, import-once behavior, late detachment and odd aliases.
  Explicit inter-service parameters and content cursor separation remain open; this
  owner alone does not close the object/animation completion group.

- 2026-11-30, phase 3 step 120 (shared action and animation work owner): the named
  object-work owner now includes action/blast/movement arguments, animation counters,
  content cursors and free-slot counters. This imports each shared byte once instead
  of creating separate copies for overlapping services. Turning, selection and movement
  views read the owner directly; existing blast and movement behavior tests exercise
  detached work fields. The storage contract checks every new span against all other
  owners and round-trips the diagnostic snapshot. Content cursor encodings and cross-
  service aliases remain explicit migration work, not completion of phase 3.

- 2026-11-30, phase 3 step 121 (animation state access): animation counters, free
  slot state and cursor components read the independent object-work arrays directly;
  its pending-job counter reads the existing Matrix overlay owner. Animation tests
  now detach work storage as well as object/Matrix fields and verify stale raw bytes,
  overlapping cursor words, reload counters and retained writes before queue errors.
  Encoded cursor bank words remain a compatibility view: they intentionally include
  the next field byte, and the picture cursor high byte is still raw storage.
  Replacing encoded content cursors belongs to phase 4; upload encoding to phase 5.

- 2026-11-30, phase 3 step 122 (draw and upload owner access): draw indices,
  animation tile chains and complete upload words resolve directly to their existing
  named Matrix overlay fields. The cached descriptors follow late detachment; odd,
  split and unowned words retain the byte compatibility path. Frame transfer and
  sprite consumers share job counters, and frame/animation upload indices share the
  object-work owner. Existing access-time guards, caller-bank bus operations, byte
  reads and partial queue publication stay distinct. Tests connect producer/consumer
  values with deliberately stale raw bytes and check that LiveGame installs the owner.
  Shared argument aliases, Matrix/room transitions and encoded content/presentation
  cursors remain open; none of the eight completion groups closes in this batch.
  Ratchet: 1,153 ROM literals, 59 WRAM imports, 26 hardware imports,
  167 direct page names and 1,663 address comments.

- 2026-11-30, phase 3 step 123 (explicit creation requests): object creation accepts
  a named request and returns the live caller result. Actor-item creation uses this
  interface, including ordered actor and position reads. The result remains the input
  kind on a full table and may differ from the allocated slot after task append. Tests
  cover both owners, wrapping coordinates, late append publication and a request getter
  failing after earlier arguments were published. The compatibility core still serves
  script natives and copies their shared task arguments; this is an explicit remaining
  boundary, not closure of object state.

- 2026-11-30, phase 3 step 124 (explicit turning and selection): named calls take
  the object and direction/selection explicitly and return the live caller result.
  The turn body receives captured arguments; native wrappers retain capture order
  and late selection reads. Formation and target/player facing use the named calls.
  Tests pin word normalization, unchanged/no-selection exits and retained selection
  and entry publications when a content read fails, with both storage owners.
  Record decoding and shared native/result publication remain compatibility bounds.

- 2026-11-30, phase 3 step 125 (swarm service calls): path/wave origins arrive as
  explicit arguments from the native boundary. All three member creators pass named
  requests and store their returned caller result; circling uses an explicit turn call.
  Coordinate/script getters preserve publication order and the path retains its
  deliberately unmasked position source. Tests exercise full tables, partial allocation
  and an append that changes the caller result, with both work-storage owners.
  Swarm game code no longer opens object-creation or movement argument views.

- 2026-11-30, phase 3 step 126 (effect creation calls): hit, impact and miss effects
  pass named requests and assign armour through the returned caller value. A prepared
  creation command preserves the facing read between argument publication and slot
  allocation; miss-marker getters preserve the second draw and facing-read order.
  The hit state no longer exposes a creation workspace. Tests cover live changes
  between preparation and creation, facing-read failure without allocation, retained
  published arguments and an append redirecting the armour recipient, with both owners.
  Prepared commands intentionally consume the live compatibility words. Room/party
  creation, native task arguments/results and encoded cursors remain open; the shared
  core is retained until those callers migrate. All eight phase 3 groups remain open.
  Source-order review also keeps circle turn-object publication before its final
  phase read through a prepared turn command. Tests pin a failed phase observation
  and a phase read changing the live recipient before the turn.

- 2026-11-30, phase 3 step 127 (group placement calls): party setup publishes a named
  creation request, creates in the next yielded step, publishes facing in another
  step and turns separately. Creation/facing commands expose live results so player
  assignment and post-turn metadata retain their distinct lifetimes. Tests alter
  coordinates, append results, turn recipients and metadata recipients between steps
  with both work-storage owners. Native caller/task aliases remain a boundary.

- 2026-11-30, phase 3 step 128 (room actor placement): visible and skipped actors
  use partial prepared creation requests at the original yielded boundaries. Actor
  kind and script update in order; metadata reads the live result after creation.
  Placement state no longer exposes creation/action views, and unused scene-runtime
  creation/turn wrappers are removed. Tests cover hidden/held/empty actors, full and
  available tables, inter-step metadata changes and a failed script high-byte read
  retaining the completed kind publication without allocation, for both owners.

- 2026-11-30, phase 3 step 129 (dynamic party addition): scene addition uses named
  kind/direction inputs instead of exposing creation/action views. A partial script
  request creates the object, then a separate facing command consumes its live result.
  Metadata retains the captured creation result while player assignment reads the
  post-turn result. Tests cover normal creation, selection replacing the player result
  with an entry cursor, full tables and caller-bank carry with both work owners.
  Native position/task arguments and the shared creation core remain boundaries.

- 2026-11-30, phase 3 step 130 (member action composition): room-facing setup
  publishes the intended direction through a prepared action command before velocity
  reads. Selection then captures the current recipient/direction before record lookup
  overwrites caller words; explicit turning restores those captured values. Native
  action/direction calls share that composition. Tests pin a failed velocity read
  retaining its prefix and a successful read redirecting the subsequent action,
  including record selection overwriting the caller words, with both owners.
  All eight completion groups remain open. The next object boundary is the creation
  core copying task arguments and publishing results through shared caller words.
  Ratchet: 1,153 ROM literals, 59 WRAM imports, 26 hardware imports,
  167 direct page names and 1,660 address comments.

- 2026-11-30, phase 3 step 131 (creation initialization boundary): slot search and
  object initialization no longer collect task arguments or start scripts. The
  composition retains the allocated slot separately from the live caller result;
  draw publication still precedes script selection and argument collection. Tests
  cover a damaged draw index replacing the script, append replacing the result,
  and partial writes after content, draw and append failures, with both storage
  models. Shared caller inputs, task argument copying and encoded kind content
  remain explicit boundaries. Golden references are unchanged.

- 2026-11-30, phase 3 step 132 (caller task-start composition): creation and casting
  delegate argument collection to the task API, alongside dialog, zone and menu
  starts. The API returns the allocated task separately from mutated caller words.
  Selected casting retains both live script reads after provider/method resolution;
  creation retains its explicit argument source. Tests pin provider, method, count,
  word and append failures, method receiver identity and selection changes. The
  compatibility argument publication and frame allocator remain in their boundary.

- 2026-11-30, phase 3 step 133 (lifecycle caller ownership): graphics release,
  removal and halt/resume read their object argument and release counter directly
  from the shared object-work owner. Late detachment and overlapping byte writes
  preserve creation/task aliases without refreshing stale input bytes. Tile chains,
  draw entries and their indices retain live caller-bank bus access, including
  damaged indices and word wrap. Both storage models cover release order, draw
  rotation and waiting tasks; a focused test pins the independent caller fields.

- 2026-11-30, phase 3 step 134 (explicit lifecycle targets): graphics release and
  halt/resume take the target object as an argument. Native adapters capture it
  before calling game logic and retain the live caller result on return. Removal
  deliberately rereads its target after graphics release and during draw rotation;
  it must not inherit the graphics operation's retained target. Tests cover caller
  changes in graphics/task callbacks, direct and native calls, missing tasks and
  partial halt updates on failure, with both storage models. All eight phase 3
  completion groups remain open. Creation result publication, removal's live target,
  list aliases and content cursors still require migration; golden references stay
  unchanged.

- 2026-11-30, phase 3 step 135 (creation completion): native and explicit game
  creation share one returned completion value. The state boundary binds the task
  to the live post-append target, then the composition reads the result again after
  that write. The allocated slot stays local. A damaged binding target can overwrite
  the caller result; tests cover this real mirror alias, binding failures, absent
  scripts and full tables in both storage models. Task copying and binding access
  paths remain compatibility boundaries; golden references are unchanged.

- 2026-11-30, phase 3 step 136 (live removal requests): removal accepts an explicit
  live subject. Its native adapter owns the shared caller alias; independent game
  requests need no argument publication. Graphics release captures the first target,
  freeing the kind reads it again, and draw comparisons keep reading after each
  callback. Tests cover target changes during initial reads, rotation reads/writes,
  partial draw failures and native graphics callbacks in both storage models. The
  alias adapter and caller-bank list accesses remain explicit state boundaries.

- 2026-11-30, phase 3 step 137 (initialization records): allocation searches named
  kind entries by ordinary index and returns a cached object record. Initialization
  writes that record directly, without word-access helpers or a byte-offset scan.
  Records resolve the current independent arrays after late detachment and copy no
  game fields. Tests cover full tables, last-free selection, index boundaries, word
  wrap and detachment during the kind read, including fields that creation must
  leave untouched. Existing script handles and kind content remain boundaries.

- 2026-11-30, phase 3 step 138 (lifecycle object records): graphics release, removal
  and halt/resume operate on named object records. Their state provider preserves
  independent arrays, distinct explicit/service memories and the original mixed
  access paths for unusual handles, resolving caller banks at each operation.
  Cached valid records copy no fields and share prototype accessors; unusual
  handles are not retained. Tests pin bank changes between flag reads/writes,
  stale bytes, memory reselection and partial graphics resets in source order.
  Creation inputs, task argument copying, list aliases and encoded content remain
  boundaries. All eight phase 3 groups stay open; golden references are unchanged.

- 2026-12-01, phase 3 step 139 (draw list owner): the shared object draw order has one
  named owner, `objectDrawList` in src/state/object-lists.mjs, with the last index,
  workspace reads/writes and caller-bank reads/writes (including the two-byte read
  whose high byte carries into the next bank). Creation, animation, lifecycle, glove,
  motion grid and sprite pass no longer compute list addresses themselves; the
  graphics-slot chain's bank accesses use `objectTileChain`. Low-mirror guards are
  shared predicates, while each consumer keeps its own stop reason. The storage stays
  the Matrix overlay; the owner change is not yet a separate store. Tests pin cached
  owner identity, shared indices, guard boundaries and per-access bank resolution with
  24-bit wrap. Golden references are unchanged; all eight groups remain open.

- 2026-12-01, phase 3 step 140 (shared scratch slots): the direct page's three-byte
  scratch slots AE to D8 have one independent owner, src/state/scratch-slots.mjs,
  detached by the live game, routed by the byte boundary and projected by
  tools/to-wram.mjs. Velocity, shooting, hits, text drawing, text decoding, window
  drawing and window screen name their slot uses on it; velocity and shooting name
  their arguments and parameters on the object work words. Third bytes, odd byte views
  and the shot record bank word that straddles a slot edge keep the byte path. Tests
  cover the storage contract, live installation, cross-service sharing and straddling
  aliases with and without detachment. Golden references are unchanged.

- 2026-12-01, phase 3 step 141 (low scratch grid): the scratch slot owner also takes
  the unowned slots of the lower direct page grid (0E, 1A/1D, 23/26, 2F/32, 38 and
  47 to 80), in runs named by their first address; grid slots held by the object work
  arguments stay there. `workspaceWord` (src/state/workspace-words.mjs) gives a
  workspace word by its owner (scratch slot, object work word, or the byte path), and
  camera, camera scrolling, collision query, static grid, scene building, glove,
  player control, room transition, runner lifecycle, sprite pass, start menu,
  confirmation, status display and Matrix text build their named fields with it.
  Tests cover disjoint runs, owner resolution and a word straddling a slot and the
  upload index. Golden references are unchanged.

- 2026-12-01, phase 3 step 142 (unpacking work owner): the unpacker's published work
  words (DB to F2) have their own owner, src/state/unpacking-work.mjs, detached by the
  live game, routed by the byte boundary and projected by tools/to-wram.mjs; the
  unpacking service names its fields on it. src/state/work-owner.mjs now builds such
  independent owners (import, byte routing) from a schema; the scratch slot owner uses
  it as well. The encoded stream pointers the words hold remain data-phase content.
  Tests cover the storage contract and the published results in the live layout.
  Golden references are unchanged.

- 2026-12-02, phase 3 step 143 (complete low workspace ownership): scratch slots
  also own the remaining gaps and third bytes below the unpacker. Object work and
  scratch storage cover every byte exactly once; split words retain the byte path.
  Diagnostic restore respects byte-sized fields. Tests cover exhaustive low-byte
  ownership, late detachment, cross-owner words and byte-field snapshot round trips.
  This completes storage coverage, not the removal of caller aliases or phase 3.

- 2026-12-02, phase 3 step 144 (frontend owner access): the shared word resolver
  now recognizes complete fields in every existing state owner, including object
  records. Frontend title, intro, cutscene, startup, random and frame-control views
  use those arrays directly. Split words and encoded presentation buffers retain
  their compatibility paths; the resolver preserves each pre-detachment access path.
  Tests pin late installation, caller-method observations, word normalization,
  shared motion tails and intro/object aliases with stale compatibility bytes.
  Callback tokens, content sources and presentation output remain boundaries.

- 2026-12-02, phase 3 step 145 (menu, combat and text caller owners): menu
  arguments, party rows/resources, saved-service requests, nearest-member queries,
  decimal conversion and text work read complete words from their named owners.
  Byte publications and split decoder pointers retain the shared byte boundary.
  Tests connect cost/result, text inputs, distance calculations and menu cursors
  before and after late detachment, with stale compatibility bytes. Saved member
  bus reads, gameplay record access and encoded menu/text buffers remain explicit
  compatibility contracts; the shared argument aliases have not been removed.

- 2026-12-02, phase 3 step 146 (room composition and tile work owners): actor
  placement, party addition, zone queries, palette requests, tile-cache entries
  and tile-stack pending words resolve complete fields to their existing owners.
  Odd and cross-field words preserve byte routing and overflow aliases. Placement,
  addition, cache and tile-stack tests now also detach the shared work owners; a
  cross-service test pins doubled member cursors, partial triple writes, palette
  aliases and late installation. Encoded tile data, unwrapped cache reads and
  caller-bank operations stay bounded compatibility paths. All eight phase 3
  completion groups remain open; the inventory has no unclassified consumers.

- 2026-12-02, phase 3 step 147 (creation input and completion boundary): object
  initialization receives a read-only live request and an explicit completion
  publisher. It never writes request fields. The creation boundary publishes the
  allocated slot and doubled kind before content reads, retaining task-copy aliases.
  Reviewed callers include native creation, actor items, all swarm/effect creators,
  group/room placement and party addition, including yielded partial requests. Tests
  cover immutable inputs, full tables and published initialization before content
  failure with both object owners; existing creation tests retain binding/draw errors.

- 2026-12-02, phase 3 step 148 (named task argument sources): task creation
  accepts a source that supplies the arguments for a script, independently of any
  memory interface. Object creation and selected casting use this interface. The
  caller boundary owns signature lookup and live bus-word collection; legacy task
  starts retain their existing adapter. Provider/method resolution precedes argument
  collection, and casting preserves its two separate script observations. Tests pin
  each failure stage, method receivers and an immutable memory-free argument source.
  Bus reads, task argument publication and compatibility allocation remain boundaries.

- 2026-12-02, phase 3 step 149 (native caller word ownership): leaf argument
  reads and writes resolve cached descriptors to the shared named owners. The
  cache follows the actual storage buffer, including replacement and reselection;
  it copies no argument values. Split and unowned words retain byte routing. Task
  collection, native publication and dispatcher result reads deliberately retain
  full bus access as distinct compatibility contracts. Tests pin odd aliases, late
  detachment, cross-owner words, bank-edge words and switching between two stores.

- 2026-12-02, phase 3 step 150 (live kind metadata boundary): creation, glove
  search and script kind queries read named content fields. The content provider
  owns the encoded kind index, its unusual carry, and each original read width;
  actor-kind lookup also stays in content. No catalogue is eagerly decoded and no
  field values are cached. Tests cover every word-sized kind index, separate byte
  and word reads, live changes and partial failures. Cached item-menu metadata and
  the optional marker linear lookup remain distinct phase 4 paths. Shared doubled-
  kind publication remains explicit caller state. All eight phase 3 groups stay open.
  Ratchet: 1,152 ROM literals and 1,648 address comments; other ceilings unchanged.
  Final source review also pins collection-method resolution before a signature
  callback, retaining the pre-migration argument API observation order.

- 2026-12-02, phase 3 step 151 (default task-start sources): dialog topic scripts,
  member spell scripts and zone scripts now pass named argument sources. The default
  source defers service-memory selection until after append-method resolution and
  follows later memory changes. All game task starts use the source API; the old
  memory-parameter append helpers and argumentWords export are removed. Tests pin
  lazy memory selection, provider receivers and retained source failure ordering.
  Signature lookup and argument bus copying remain explicit state/data boundaries.

- 2026-12-02, phase 3 step 152 (dialog state ownership): dialog flags, windows,
  partner, portraits and options resolve directly to their existing named owners.
  The provider no longer assembles words through raw state-byte helpers. Cached
  descriptors retain the storage selected when each dialog view was constructed;
  Jake portrait lookup keeps its separate live service-memory lifetime. Tests pin
  late detachment, shared object-work aliases, stale bytes and old/new views after
  storage replacement. Topic records retain their existing independent ownership.

- 2026-12-02, phase 3 step 153 (window, menu and notice caller owners): opening
  geometry, navigation arguments, list pointers and notice inputs access complete
  fields through their existing owners. callerWord preserves the original supplied
  bank-zero methods for fixtures and non-enumerable argument properties. The menu
  keeps live data-bank reads and byte-width token-bank reads. Existing UI tests now
  detach the work owners too, covering overflow, cursor arithmetic and notice errors.
  A focused test pins the pre-detachment access path and stale bytes afterwards.
  Encoded lists and text/map buffers remain data/presentation boundaries.

- 2026-12-02, phase 3 step 154 (Matrix field ownership): Matrix world/object/node
  views and scene/text state read complete words and individual bytes directly from
  the existing owners. workspaceByte shares the schema ranges with workspaceWord;
  it preserves word halves, strided tails and late detachment without a byte-sized
  lookup table. Tests connect world, scene and text with stale raw bytes, including
  odd object offsets and byte/word aliases. Encoded text queues, sprite output,
  count-text bus writes and ordinary-room transition aliases remain explicit
  migration boundaries. All eight phase 3 completion groups remain open.
  Ratchet: 165 direct page names and 1,645 address comments; other ceilings unchanged.

- 2026-12-02, phase 3 step 155 (frame request owners): frame transfer flags,
  counts, pointers and byte fields resolve directly to their existing shared owners.
  Frame tests also detach Matrix and low work storage, covering reverse queues,
  callback changes, failed output and acknowledgement order. Encoded lists retain
  per-byte guards; picture and text buffers remain phase 5 presentation contracts.

- 2026-12-02, phase 3 step 156 (sprite work owners): sprite projection and
  occlusion work use the shared word and byte resolvers. Tests also detach the
  low work owners and pin late installation, cross-owner picture pointers,
  screen coordinates, priority bytes and the output cursor with stale raw bytes.
  Guarded occlusion lists, encoded pictures and sprite output retain their
  existing data and presentation boundaries.

- 2026-12-02, phase 3 step 157 (Matrix text ring ownership): normal ring entries
  read and write the Matrix owner's address and bank arrays directly, following
  late detachment without copying values. Odd, negative and out-of-ring cursors
  keep their existing overlap path. Tests pin full bank words, live array changes,
  stale raw bytes and damaged cursors against the diagnostic projection. Text
  content pointers and drawing buffers remain phase 4 and 5 contracts.

- 2026-12-02, phase 3 step 158 (Matrix transfer boundary): encoded picture-copy
  records now belong to the presentation layer; their control words resolve to
  the shared Matrix owner. Game modules call that interface and the runtime no
  longer exports raw word helpers or offset conversion. The consumer inventory's
  runtime exception is removed. Tests pin lazy record reads, failure without
  acknowledgement, successful clearing and a damaged end cursor overwriting its
  own control words. Record layout and ordinary-room overlays remain an explicit
  phase 5 contract. All eight phase 3 groups remain open. Ratchet: 58 WRAM imports;
  other ceilings unchanged.

- 2026-12-02, phase 3 step 159 (transition and camera byte owners): room cursor
  banks and camera box-copy bytes use their existing shared owners directly.
  Transition tests also detach the low work fields. A cross-view test covers late
  detachment, stale raw bytes and a failed second source byte retaining the first
  publication. Encoded room cursors and camera bounds remain phase 4 content;
  named accessors alone do not close the room or motion completion groups.

- 2026-12-02, phase 3 step 160 (room-entry content boundary): room entry and
  story queries delegate table lookup, header locations, start fields, scene,
  music and camera-box content to src/content/room-entry.mjs. The game retains
  publication order and separate live header observations. Tests pin the unusual
  table carry, byte versus word query methods, deferred fields, bank carry and
  read failures. Content remains live and encoded until phase 4; no eager room
  catalogue replaces the existing source or its failure behaviour.

- 2026-12-02, phase 3 step 161 (room placement content boundary): group and room
  placement read live actor metadata through a field-only content view. Room rows
  use ordinary indices with decoded coordinates and height; their header location
  is captured, while final list publication still uses the live header offset.
  The runner-number search is isolated too, preserving its full wrapped byte-read
  search and frontier while returning an ordinary runner index. Tests cover row
  read failures, late metadata, address carry and the whole missing-runner search;
  existing placement tests retain staged requests and failed script publication.
  Cached actor/runner catalogues remain separate phase 4 paths.

- 2026-12-02, phase 3 step 162 (named camera limits): camera clamping reads named
  bounds through a live content view. Only the last view is retained per memory;
  values are never cached. The state boundary encodes the named clamp result for
  diagnostic projection. Tests pin disabled and sentinel exits, repeated minimum
  reads, maximum equality, inconsistent limits, last-limit selection and failures
  retaining only the published prefix, with both storage models. Camera source
  pointers remain phase 4 content; shared projected/start aliases remain open.
  All eight phase 3 groups remain open. Ratchet: 1,150 ROM literals, 58 WRAM
  imports, 26 hardware imports, 165 direct page names and 1,643 address comments.

- 2026-12-02, phase 3 step 163 (scene addition content boundary): adding a party
  member reads the actor script, depth flags and record through the lazy actor
  placement view; the depth read keeps its word width. The runner search moves to
  src/content/room-actors.mjs, which shares one loop with placement but keeps the
  caller's data bank, its extra repeated first read and its stop reason. Tests pin
  lazy reads, the bank carry and the complete failing search. The scene addition
  state no longer exposes a raw runner-table reader.

- 2026-12-02, phase 3 step 164 (room facing content): aligning a party member
  with the room reads the room's facing direction and the selection steps through
  src/content/room-facing.mjs. The game module no longer names ROM addresses or
  the encoded room-record stride. The view keeps the index carry for any room word
  and reads each step axis only when the velocity is published. Tests pin both.

- 2026-12-02, phase 3 step 165 (equipment content reads): the equipment window
  reads an item's kind and the kind's name through the actor and kind content
  views; actor item properties read the state record the same way. The doubled
  kind is still published before the name read. The game modules no longer name
  actor or kind table addresses. A test pins the six-byte index carry.

- 2026-12-02, phase 3 step 166 (glove runner names): the glove search reads a
  runner object's name through src/content/runners.mjs. The live row search keeps
  its order and, without a match, the name read at index FFFE before the column
  with the next-bank carry. The game module no longer names runner table columns.
  Steps 163 to 166 isolate content reads; they do not close a phase 3 group. All
  eight groups remain open.

- 2026-12-02, phase 3 step 167 (action content): animation selection and the
  action-box collision test read a kind's action list and the encoded action
  records through src/content/actions.mjs. It keeps the doubled-kind word
  arithmetic, the next-bank carry and open-bus bytes reading as the bank byte.
  Published entry, record and shape cursors stay in their game state; the shape
  cursor reads remain phase 4 content.

- 2026-12-02, phase 3 step 168 (object tile uploads): the animation step and the
  picture reload queue a tile's two upload jobs through one presentation helper,
  src/platform/object-tile-uploads.mjs. It owns the picture-word source encoding
  and the bank 80 table of each graphics slot's VRAM halves, previously duplicated
  in both game modules. Reads, job publications, cursor steps and the slot-list
  advance keep their order; a test pins them across a bank carry. The helper is a
  phase 5 presentation contract. Ratchet: 1,143 ROM literals.

- 2026-12-02, phase 3 step 169 (window style and colour ramp sources): loading a
  window style reads its entry through src/platform/window-styles.mjs (lazy, bank
  byte before the tiles word, word index and bank carry kept) and its colour bytes
  with the in-bank wrap; the game still publishes the source bank and end cursor
  in order. The fixed-colour effect reads its ramp through
  src/platform/colour-ramp.mjs. Both are phase 5 presentation contracts.
  Ratchet: 1,141 ROM literals and 1,642 address comments.

- 2026-12-02, phase 3 step 170 (scene content): the scene load reads its packed
  stream source, palette cycles, tileset tables, object definitions and graphic
  sources through src/content/scenes.mjs. The view reads lazily in source order,
  keeps the word index of scene entries, the cycle search's partial reads, the
  record carry into the next bank and the graphic's bank-before-offset order.
  Published cursors and banks stay in the scene building state. Steps 167 to 170
  isolate content and presentation reads; all eight phase 3 groups remain open.

- 2026-12-02, phase 3 step 171 (font and text code content): text measuring,
  decoding and drawing read glyph widths, glyph rows and the text code tree through
  src/content/font.mjs, and the offset and width masks through
  src/platform/text-masks.mjs (a phase 5 presentation contract). The views keep
  the reads past table ends, the word read of a glyph width and the doubled word
  index of the masks. The game modules no longer name these tables. Ratchet:
  1,134 ROM literals.

- 2026-12-02, phase 3 step 172 (room list content): the static collision grid,
  the player zones, line of sight and the waypoint movement read the room lists
  through src/content/room-lists.mjs (bytes and words at the published long
  cursors with each byte's carry, sight box records, waypoint words with the
  original entry arithmetic and borrow). The static grid reads object definitions
  through the scene content view. The list cursors stay in room state and remain
  phase 4 dependencies. Ratchet: 1,133 ROM literals.

- 2026-12-02, phase 3 step 173 (pictures and state bar sources): sprite entry
  reads the picture anchor, size and part bytes through src/content/pictures.mjs
  (bank 9B or 9C by bit 15, each byte with the long carry); animation and tile
  reload take the picture bank from it. The OAM high table patterns moved to
  src/platform/sprite-high-bits.mjs, the state bar's partial tiles to
  src/platform/state-bar-tiles.mjs (phase 5 presentation contracts) and its value
  pointer to src/content/state-bar.mjs (merged into src/game/state-bar.mjs in step 427). Ratchet: 1,130 ROM literals.

- 2026-12-02, phase 3 step 174 (animation content): the animation step and the
  tile reload read direction frame offsets and stream picture words through
  src/content/animations.mjs, and the picture's tile count, shadow rule and depth
  bias through the picture record readers of src/content/pictures.mjs, each at the
  published long cursor with the per-byte carry. The frame bank 8C has one owner
  for animation, tile reload and motion. Steps 171 to 174 isolate content and
  presentation reads; all eight phase 3 groups remain open.

- 2026-12-02, phase 3 step 175 (scene cursor content): the scene load reads its
  packed records, shapes, tileset blocks and attributes, definitions and graphics
  at the published cursors through sceneCursorByte and sceneCursorWord of
  src/content/scenes.mjs; the tile cache takes a key's packed source from
  sceneTileSource and mirrored tile bytes from src/platform/bit-reverse.mjs (a
  phase 5 presentation contract). Ratchet: 1,127 ROM literals.

- 2026-12-02, phase 3 step 176 (remaining game content reads): the text bit
  reader takes its source words from src/content/font.mjs, the room list search
  and the point list from src/content/room-lists.mjs (the point list keeps its
  unwrapped list address), the action-box test its shape pointer and bytes from
  src/content/actions.mjs, the state count and magic raises their record bytes
  from src/content/runner-records.mjs, and the game screen the packed stream's
  output length from src/system/unpack.mjs. Modules under src/game no longer read
  memory directly, except the ending music byte through the room header table.
  Ratchet: 1,126 ROM literals.

- 2026-12-02, phase 3 step 177 (cutscene and intro content): the cutscene scene
  reads its scene list through src/content/cutscenes.mjs, which also names the
  intro's screen and scene lists and the credits streams; the intro copies its
  window edge table through src/platform/intro-window.mjs (a phase 5 presentation
  contract). The cutscene animation's remaining reads are work buffers in bank
  7E and stay with the frontend group. Ratchet: 1,125 ROM literals.

- 2026-12-02, phase 3 step 178 (frontend content): the start menu reads its
  fifteen texts by name through src/content/frontend.mjs (menuTextByte keeps the
  in-bank offset wrap), and the title takes the prologue font, text and scene
  list, the pan and scroll lists and the menu font from the same view. The
  title's other reads are work buffers in bank 7E. Steps 171 to 178 isolate
  content and presentation reads; all eight phase 3 groups remain open.

- 2026-12-02, phase 3 step 179 (audio transport owner): an instrumented replay of
  all ten golden scenarios found that live play reaches only 24 bytes of the old
  workspace image without an owner (7E:00F3 to 00FE, 0D14 to 0D15 and 1CDE to
  1CE7). The audio transport words and bytes 1CDE to 1CE7 (music, cached sound set
  and voice mask, command token, mode byte and byte pair) now belong to
  src/state/audio-work.mjs: detached by the live game, routed at the byte
  boundary, resolved by workspace words and projected by tools/to-wram.mjs. Sound,
  cutscene, intro and room views share it. The credits test and the lift harness
  read the music and token through the named sound state instead of raw WRAM.

- 2026-12-02, phase 3 step 180 (service pointers): the remaining raw bytes of live
  play belong to src/state/service-pointers.mjs: the room's point and sight list
  cursors (7E:00F3 and 00FC, offset word and bank byte), the portrait tile source
  (00F6), the status screen's member record cursor (00F9) and the scene graphic's
  depth mode word (0D14). Room transition, frame jobs, scene building, portrait
  loading and the member record reach them through workspace words or the byte
  boundary unchanged. The cursors' content meaning stays a phase 4 dependency.

- 2026-12-02, phase 3 step 181 (raw workspace ratchet): the byte boundary offers
  observeRawWorkspace, a diagnostic observer of reads and writes that reach the old
  byte image because no detached owner holds the byte (null in play). Every golden
  trace test installs it during its replay and fails on any such access, so the
  ten golden scenarios now prove that live play needs no unowned workspace byte.
  This is a behavioural signal for the covered routes, not a proof for all paths:
  about 10,000 workspace bytes still have no owner, and the compatibility
  projection, save format and recording hashes still read the byte image.

- 2026-12-02, phase 3 step 182 (state owner registry): src/state/state-owners.mjs
  lists the thirteen independent owners with their schema, table, detach and byte
  accessors. The byte boundary, workspace words, the live game's detachment and
  the diagnostic projection and restore (tools/to-wram.mjs) iterate it instead of
  four separate lists; a new owner is registered once. A test proves the owners
  are disjoint from each other and from the object table and that every detaching
  state module is registered.

- 2026-12-02, phase 3 step 183 (Matrix content): Matrix text queueing and the IC
  count text read the system message lists, the "FOUND X IC!" template and the
  encoded text words at the text cursor through src/content/matrix.mjs, keeping
  each word's long carry. The other Matrix word reads are work buffers in banks
  7E and 7F (map, character tiles, gauges) and stay with the Matrix group.

- 2026-12-02, phase 3 step 184 (script call and status menu content): the
  scheduler recognises the wait native through the native target of
  src/content/script-calls.mjs, and the translated status menu takes its row text
  ids from statusMenuTextId in src/content/member-menus.mjs (word reads, as
  before). Neither module names a table address any longer.

- 2026-12-02, phase 3 step 185 (scene lists and object markers): the scene command
  list interpreter reads command bytes and palette source bytes through
  src/content/scene-lists.mjs, and the browser's object markers ask the kind
  view (src/content/kinds.mjs) for a kind's name and flags instead of indexing the
  kind table themselves (the view keeps the original entry arithmetic).

- 2026-12-02, phase 3 step 186 (packed stream sources and ratchet): the unpacker
  reads stream bytes and words, and the game screen the output length, through
  src/content/packed-streams.mjs; the decoder still reads its own output for
  references. The audio and service pointer owners describe their layout with
  offsets, as the unpacking owner does, so they add no WRAM-name imports.
  Ratchet: 1,124 ROM literals and 1,635 address comments. Steps 179 to 186 give
  live play's last unowned bytes owners, prove it in every golden replay,
  register owners once and isolate further content reads; all eight phase 3
  groups remain open.

- 2026-12-02, phase 3 step 187 (test watchdog): every test runner preloads
  tools/test-watchdog.mjs. A synchronous endless loop in a fixture (two fixtures
  looped once owners held bytes that their raw reads expected) ended a test
  process only through the watchdog, which reports the file as failed after five
  minutes of a blocked main thread instead of stalling the run.

- 2026-12-02, phase 3 step 188 (one owner implementation): the nine owners that
  copied the table, detach and byte accessor code use workOwner(schema) like the
  four newer ones.

- 2026-12-02, phase 3 steps 189 to 193 (resident owners): owner by owner (audio,
  service pointers, unpacking, collision; Matrix, sprites, frontend; combat, scene
  room; object work, scratch slots, camera maps; windows and text), an owner holds
  its fields in every store from the first access on and imports the store's bytes
  once at that moment. Fixtures that wrote or read the raw image after that moment
  now go through the byte boundary or the projection (tools/to-wram.mjs); reference
  and live pairs that compared a raw run with a detached run assert expected values
  or compare projections. The decompiled script comparison reaches script fields
  through the byte boundary so that both sides log the same accesses. Two shared
  caller harnesses carried most of the windows and text fixtures.

- 2026-12-02, phase 3 step 194 (no raw fallback for owned bytes): workOwner has no
  non-resident mode, and the script, saved game, Matrix text and named field
  accessors drop their branches for a missing owner table. An owned workspace byte
  never takes the old byte image path in play or in tests; the raw image remains
  for unowned bytes and for the object table, which is still a view on the image
  until the live game detaches it. Workspace words keep their fallback for that
  table. Next: make the object table resident the same way.

- 2026-12-02, phase 3 step 195 (resident object table): the object table is a
  workOwner like the other thirteen owners and holds its fields in every store from
  the first access on; detachObjectStorage only names that moment. The byte
  boundary routes object bytes through the owner, workspace words resolve them
  without a fallback, and the projection always writes them back. The member
  record bridge used object detachment as its live game signal; it now always
  reads named runner spells and computes the skills pointer from the record
  address. Two fixtures that wrote raw record or object bytes use the named state.

- 2026-12-02, phase 3 step 196 (one fixture variant): with every owner resident,
  the raw and detached variants of 97 test files ran the same code. A codemod
  removed the `for (const detached of [false, true])` loops and kept the detached
  branch; four fixture helpers lost their detached parameter. 292 tests remain
  where twice as many ran before.

- 2026-12-02, phase 3 step 197 (fixed named fields): src/state/named-fields.mjs
  adds ownedField(wram, owner, name, index), a named field at a fixed valid index
  without the out-of-range workspace fallback. The 64 stateField calls with no
  index or index 0 use it, so 23 providers lose stateField and five lose their
  workspace memory facade. Providers with legacy helper imports: 84 to 79;
  stateField imports: 52 to 29.

- 2026-12-02, phase 3 step 198 (semantic owner fields by name): eight accessors
  that named an owned field by its old address (Matrix transfer queue, Matrix
  messages and computer skill, current music, random state, camera box bank,
  dialog window) use ownedField with the owner's field name. A resolver found
  26 more constant addresses, but they land on layout-named scratch slots or on
  object work fields that the old workspace shares between unrelated callers
  (for example the clear colour on the free object count); they stay until those
  caller arguments get semantic owners.

- 2026-12-02, phase 3 step 199 (object markers by name): the usable object
  markers read the draw order, camera position and glove kind through the object
  list, camera map and combat owners instead of byte reads at old addresses;
  src/video imports no WRAM address any more.

- 2026-12-02, phase 3 step 200 (game start by name): the game start clears its 32
  saved script words through the scene owner's scriptVariables field, which stops
  the task for a count past the field instead of writing beyond it, and clears the
  first spell through the spells field rather than through bank-zero bytes.

- 2026-12-02, phase 3 step 201 (constant indexes through wrappers): calls that
  reached a named field at a constant valid index through a local stateField
  wrapper (karma menu windows, the action override row in the glove and action
  menu, karma and funds) use ownedField; party resources drop stateField. The
  remaining stateField calls take run-time indexes whose out-of-range aliases need
  per-caller review.

- 2026-12-02, phase 3 step 202 (workspace words without fallback): with every
  owner resident, a workspace word or byte that lands on an owned field reads
  the owner directly; the descriptors lose their fallback branches and the long
  memory special case for object work and scratch slots. Object list words and
  the camera box use ownedField. Batch 195 to 202: providers with legacy helper
  imports 84 to 78, stateField imports 52 to 24. Remaining stateField calls take
  run-time indexes (action rows, formation steps, list rows, tile offsets) whose
  out-of-range aliases need per-caller review.

- 2026-12-02, phase 3 step 203 (camera edges and tile stacks without fallback): a
  probe of every out-of-range stateField access in the golden traces and the test
  suite located the reachable aliases. A camera at the right map edge copies the
  column past the last layer column; camera scrolling now reads on through the named
  sequence high layer, low layer, first tile stack ids instead of through old
  addresses, and writes the edge buffers directly. Tile stacks index their tables
  directly and stop the task outside them; the one reachable alias, the back link
  of an empty hash chain (FFFF), writes its two bytes into the named wall tiles it
  reaches in the original (7F:C6A7).

- 2026-12-02, phase 3 step 204 (scene buffers without fallback): the scene builder
  reads and writes the shape grid, both layers and the wall map, heights and tiles
  as owner word buffers by byte offset. The scene shape and stream audits find no
  store outside these buffers in the 165 original scenes; an offset outside (the
  escaping upper border corner of a synthetic shape, unaligned or past-the-end
  fixture writes) now stops the task instead of reaching the next table.

- 2026-12-02, phase 3 step 205 (runner and party rows without fallback): runner
  records index the combat owner for the thirteen runners; the take-off search's
  row past them (row 13) reads and writes the magic point bytes it lies on, and any
  other row stops the task. src/state/continued-fields.mjs adds continuedWord, a
  word that runs past a named field into the named fields the original lays out
  after it. Party member rows use it: removing the last of four members copies the
  row after the table, and the Matrix entry searches the party from the decker's
  runner row downwards, so rows 4 to 12 are reachable and continue through the
  following group columns, actor records and fight list. A row before the table
  stops the task.

- 2026-12-02, phase 3 step 206 (window and menu rows without fallback):
  src/state/named-fields.mjs adds indexedField, a named field at a run-time index
  that stops the task outside the field. Window records (even handles of the
  sixteen rows), the text, map and mask buffers, notices, karma, member and item
  list rows and the learned spell list and names use it. Two reachable overruns
  continue by name: the eighth spell row's name lies on the portrait HDMA bytes
  after the seven spell names, and an action menu with more than seven actions
  writes flag rows 8 to 10 onto the party slots after the eight flag words, as the
  original does. Fixtures with odd handles, wrapped row numbers or list offsets
  past the end now expect the stop.

- 2026-12-02, phase 3 step 207 (fight list, trail and fixed rows): the fight list
  appends without a capacity check in the original, so entries past its twelve
  words continue by name on the fight music, karma, removal, unread, spell target
  and harmless hit words, the options and four scene words after it (beyond them
  the task stops). Trail steps, sprite Y rows and the hide pass index their owners
  and stop outside them; Jake's record fields and service scratch slots, whose
  indexes are fixed by construction, use ownedField. Remaining stateField
  callers: actor records (negative task tokens address other records), collision
  query and static grid (strided boxes and unaligned offsets) and palettes (object
  palette slots allocated at run time).

- 2026-12-02, phase 3 step 208 (actor records without fallback): actor record
  bytes index the scene owner's actor records and stop outside them. The one
  reachable alias is named: a hit on an object without a record (or with its count
  used up) stores the count word on the object's task as a record, and an object
  without a task holds NO_TASK (FFFF), so the original's indexed store reaches
  7F:0001; record byte n of that token is wall map byte n - 1
  (continuedByte in src/state/continued-fields.mjs).

- 2026-12-02, phase 3 step 209 (palettes without fallback): palette cycles, scene
  palette slots and lists and object palette slots index the scene owner and stop
  outside their tables (cycles are bounded by the cycle end check, scene palettes
  by the 165-scene audit). The object palette upload list is assigned without a
  capacity check in the original, so entries past its eight words continue by name
  on the object palette slots after it; the old low-mirror guard is gone.

- 2026-12-02, phase 3 step 210 (no generic schema bridge): stateField is gone from
  src/state/named-fields.mjs, which keeps ownedField and indexedField. The only
  remaining run-time layout fallback is collisionLayoutField in
  src/state/collision.mjs, used by the collision query and the static grid: static
  boxes and nodes come from room lists without a capacity check, and no audit
  bounds them over all rooms yet. Batch 203 to 210: providers with legacy helper
  imports 78 to 68; stateField imports 24 to 0. Next: an audit of static boxes and
  nodes over every room, then collision indexes through the owner.

- 2026-12-02, phase 3 step 211 (collision through the owner): a capacity audit
  (tools/collision-capacity-audit.test.mjs) builds the static grid of every room
  through the lifted path (scene load, actor list end, grid build). Over 189 room
  headers the largest room has 219 static boxes and 338 static nodes. Moving boxes
  start at box 223 (0A74 / 12) and take at most one box per object slot (44, ending
  at box 266 of 268); moving nodes follow the static ones with at most four per
  object (176), so static nodes stay below 896 of 1072. Every reachable box, node,
  cell and owner offset therefore lies inside its field and is aligned. The
  collision query and the static grid index the collision owner through
  collisionField (indexedField over the byte offset) and stop outside a field;
  collisionLayoutField and the long-bus owner store are gone. No run-time layout
  fallback remains.

- 2026-12-02, phase 3 step 212 (moving grid and motion collision through the
  owner): the moving grid and the movement collision reads index the collision
  owner through collisionField instead of byte paths at old addresses. Their
  wrapped bytewise stores and the owner bound guard are gone: over all rooms
  moving boxes, nodes and owner words stay inside their fields (step 211), and an
  offset outside a field stops the task. The motion pass words resolve to their
  owners or the scratch slots; the player word reads the scene owner.

- 2026-12-02, phase 3 step 213 (formation without workspace reads): the party
  trail reads the leader's position and direction from the object owner. A probe
  of the golden traces found one reachable non-slot leader: without a player
  figure (attract mode, game over, new game) the player word is NO_OBJECT (FFFF),
  and the original's indexed read lands one byte before each field. objects.mjs
  names that word as noObjectWord: the high byte of the preceding field's last
  entry and the low byte of the first entry (x after velocityZ, y after x, height
  after y, direction after pictureChange). Any other non-slot leader stops the
  task. Formation imports no raw state helper any more.

- 2026-12-02, phase 3 step 214 (interface values by record): the status bar's
  shown value and a party row's health are both the count byte of an actor record.
  The status bar's content word (8D:B8D2, 33DC) is the record's offset from
  7E:0002; the party row takes its object's record. Both read
  actorRecordState(...).count instead of a raw byte at record + 2, so a value
  outside the actor records stops the task. The text decoder's source bank byte
  uses workspaceByte. Fixtures that placed the status value at 7E:5002 use the
  original record.

- 2026-12-02, phase 3 step 215 (tile cache as a named union of the collision
  owner): the scene build's tile stream cache (64 link words, 64 key words and 64
  entries of 128 data bytes) lies entirely in the collision owner's storage and is
  used before the room builds its grid. collision.mjs now names that use
  (tileCacheByte, tileCacheWord and their setters over the links, keys and data
  tables), and scene-tile-cache.mjs reads through it instead of raw state bytes
  and address-resolved words. The composed tile reads the scene owner's
  tileCompose bytes. A cache byte outside the owner's fields or a composed offset
  past the 32 bytes stops the task; the fixture's bank-crossing data read now
  expects that stop.

- 2026-12-02, phase 3 step 216 (frame jobs over named owners): outside the
  Matrix the frame's VRAM upload records (64 words each of source bank, source
  address and VRAM word address) use the Matrix owner's storage. matrix.mjs names
  that use (uploadRecordWord and its setter, by list and word offset); the
  animation queue and the NMI upload read and write through it. The NMI palette
  jobs read the scene owner through paletteState: the object palette upload list
  with its named continuation (step 209), the scene palette list and the low byte
  of a cycle's direction word. frame-jobs.mjs imports no raw state helper. The
  empty upload index is FFFE, so records start at offset 0; across the golden
  traces the largest record offset is 90 (record 45 of 64). An odd offset or one
  past the 64 records stops the task; four fixtures that used FFFF or odd and
  out-of-list offsets now use the empty list or expect the stop.

- 2026-12-02, phase 3 step 217 (object sprites over owners): the object sprite
  pass reads and writes the scene owner's occlusion masks and tiles, wall map,
  wall heights and wall tiles by byte offset, and the entered object and its flags
  by name; it writes sprite and size bytes into the sprite list owner. A part's
  priority is the occlusion mask three parts before it (picture parts start at
  part 3). The raw word helpers, the low-mirror guard on the occlusion buffers and
  the long-bus reads of the wall tables are gone; an offset outside a field stops
  the task. The next-tile byte keeps the slot list's whole-word guard.

- 2026-12-02, phase 3 step 218 (frontend buffers as a named union of the camera
  map owner): the title, prologue and intro keep their buffers in the scene layer
  storage that a room builds only later: the prologue map in the high layer, the
  intro map and the intro window table in the low layer. camera-maps.mjs names
  these buffers (frontendBufferByte and frontendBufferWord with their setters);
  the intro scene's map and window writes, the title's window narrowing and the
  prologue map clear use them instead of raw state bytes. Past the layer the task
  stops.

- Batch 211 to 218: no run-time layout fallback remains (collisionLayoutField is
  gone after an all-room capacity audit). Four shared-storage unions are named in
  their owner: the tile cache in the collision owner, the VRAM upload records in
  the Matrix owner, the frontend buffers in the camera map owner and the
  no-object word in the object owner. Providers with legacy helper imports 68 to
  65; raw state byte and word helpers left frame jobs, formation, motion
  collision, moving grid, object sprites, party display, state bar, text decoding,
  scene tile cache, title and intro scene.

- 2026-12-03, phase 3 step 219 (frontend sprite buffer as a named union of the
  object owner): the title, start menu, intro, cutscenes, Matrix and scene screen
  build 512 sprite entry bytes and 32 size bytes in the object table's storage
  (height entry 35 to frame count entry 42), where no room objects live while they
  run. objects.mjs names that use (frontendSpriteByte and frontendSpriteWord with
  their setters over 'entries' and 'sizes', clearFrontendSpriteSizes and
  FRONTEND_SPRITE_SOURCE for the transfer); the intro objects, start menu, cutscene,
  frame control and Matrix world write through it instead of raw state bytes and
  bank-zero words. Past the 544 bytes the task stops. The sprite transfer still
  takes the buffer's bus address (phase 5).

- 2026-12-03, phase 3 step 220 (workspace words on the store): workspaceWord,
  callerWord and the scratch slot views take the WRAM store instead of the raw
  workspace memory. A complete word reads its owner's field as before; an odd or
  split word now joins two byte views, each on the owner of its byte, instead of
  the bank-zero word path. A constructor-time resolver over all state factories
  found 33 such split words and no word without an owner. 24 providers no longer
  build a raw workspace memory only to name their caller arguments; providers with
  legacy helper imports 65 to 41.

- 2026-12-03, phase 3 step 221 (scratch helpers resolved by owner): the state
  providers' scratchByte and scratchWord views (frame control, glove, hits, runner
  lifecycle, scene building, sound, start menu, topics and ten more) use
  workspaceByte and workspaceWord, which read the owner of each byte directly; only
  a byte no owner holds keeps the old byte image. The object draw list reads and
  writes its words through objectListWordField instead of bank-zero words.
  Providers with legacy helper imports 41 to 31.

- 2026-12-03, phase 3 step 222 (window manager on the store): the window manager
  state is built and cached per WRAM store instead of per memory object; it only
  read the store's window and text owner and caller words. Its callers (menus,
  confirmation, decimal text, party and status display, text decoding and drawing,
  menu layout and their tests) pass the store; six providers drop a raw workspace
  memory they built only for it. Providers with legacy helper imports 31 to 25.

- 2026-12-03, phase 3 step 223 (window records and map words by owner): window
  records are built per WRAM store. windows-text.mjs names the window map word at a
  byte offset (windowMapField, cached; an odd offset or one past the map stops the
  task); window drawing uses it. The sprite pass resets the size table in the sprite
  list owner, and the karma restoration names its two caller arguments. Camera,
  game frame and text decoding drop a raw workspace memory they only used for its
  store. The window screen map and the status bar keep the byte path: their tests
  pin original aliases before the map and through a zero maximum. Providers with
  legacy helper imports 25 to 19.

- 2026-12-03, phase 3 step 224 (menu rows, audio pointers and pending tiles):
  the start menu keeps its 16 disabled-row words in the object table's storage
  (direction entries 6 to 21); objects.mjs names that use (menuRowDisabled, its
  setter and enableMenuRows; an odd offset or one past the 16 words stops the task).
  The sound state writes the audio directory and upload source through owner byte
  and word views, the tile stacks write their pending tiles through cached
  workspace words, and text drawing drops a raw memory it only used for its store.
  The dialog topic list keeps its unwrapped byte path (the keyword overflow in
  BUGFIXES.md). Providers with legacy helper imports 19 to 15.

- 2026-12-03, phase 3 step 225 (game start and scene layers by owner): the game
  start clears karma and both funds words through the scene owner's fields and its
  script variables through clearScriptVariableWords, instead of party resources and
  saved variables built on a raw workspace memory. The scene build reads and writes
  layer cells through the camera map owner's layerLow and layerHigh words; an odd
  offset, one past the layer or an unknown layer base stops the task. Providers
  with legacy helper imports 15 to 13.

- 2026-12-03, phase 3 step 226 (actor records on the store): actor record views
  are built and cached per WRAM store; they only read the scene owner's actor
  records. Runner restoration and the state count raise use them for the object
  record's count instead of a script record over a raw workspace memory, so a
  record outside the actor records now stops the task. Providers with legacy
  helper imports 13 to 12.

- Batch 219 to 226: the frontend sprite buffer and the start menu's disabled rows
  are named unions of the object owner. workspaceWord, callerWord, the scratch
  slot views, the window manager, window records and actor records take the WRAM
  store; split words join two owner byte views. Providers with legacy helper
  imports 65 to 12. The remaining twelve are deliberate boundaries: data bank
  words for values that are no slot (frame jobs, object facing, objects, script
  services, swarm), bank list words (object lifecycle), the Matrix text ring's
  damaged cursors, the dialog topics (keyword overflow), the window screen map
  and status bar aliases, and the workspace word boundary itself.

- 2026-12-03, phase 3 step 227 (frontend work by name): the intro's six object
  lists, its two event words and the scene words (cutscene argument and its moved
  copy, animation step, counter, frame counter with brightness and brightness
  target as its two bytes) are named frontend work in the object owner
  (FRONTEND_WORK, frontendWorkWord and frontendWorkByte in objects.mjs), next to
  the sprite buffer and the menu rows. The intro objects, intro scene, cutscene,
  title and start menu read them by name, and their pad, random and audio
  transport fields by owner field instead of address. Two original adjacencies are
  now explicit: clearing the intro objects clears the near, then the far list, and
  the intro's ninth drawn object is the first far slot. A slot past a list stops
  the task; two fixtures that reached the far list through the near list use the
  far list or expect the stop.

- 2026-12-03, phase 3 step 228 (Matrix work by name): the Matrix's two colour
  cycle words, ten text window words and five object lists (kinds, flags,
  pictures, directions, turn targets; 33 words each) lie in the object table's
  storage and are named there (MATRIX_WORK and matrixWorkWord in objects.mjs, over
  a union lookup shared with the frontend work). The Matrix scene, text window and
  world read them by name. The x and x speed lists run on from the object fields
  into the Matrix owner and keep the per-word owner lookup. A world object's list
  words resolve at first use, so an odd object offset stops the task only when one
  of these lists is read; a union word outside the object fields stops it as well.

- 2026-12-03, phase 3 step 229 (owner fields by name instead of address): frame
  jobs (19 upload and palette fields), play options (8), the Matrix scene (34),
  Matrix text window (8), Matrix world (21) and the moving grid (static node end)
  named owner fields by their old address and let the workspace word resolver
  find the owner. They now list [owner, field, index] and build the fields with
  ownedField. Caller arguments in scratch slots and object work, split words and
  object lists keep the per-word resolver.

- 2026-12-03, phase 3 step 230 (scripted motion words by name): the 38 swarm,
  orbit, path and bob words are named entries of the frontend owner's
  scriptedMotion field (scriptedMotionWord in frontend.mjs; names may share a
  word, as members and orbit phases do). The swarm state reads them from the
  owner instead of through bus words in data bank 80; its member and follower
  lists keep the bus with full index carry. The circle-order fixture observes the
  named phase getter instead of the bus read. Room transitions read the current
  music and the map upload hold by owner field.

- 2026-12-03, phase 3 step 231 (last address-named owner fields): the dialog reads
  its end, member portrait and record flags from the window and text owner, the
  music from the audio owner and the options from the frontend owner; its two
  windows and partner stay caller arguments. The scene build names the graphic
  depth mode in the service pointer owner and the runner lifecycle names the
  player object in the scene owner.

- 2026-12-03, phase 3 step 232 (remaining fixed owner words): frame jobs name the
  portrait source pointer and bank, and room transitions the point and sight list
  cursors, in the service pointer owner; play options name the high funds word in
  the scene owner, and the moving grid takes the draw list's last index from the
  object list owner. A constructor-time resolver over all state factories finds no
  fixed state field named by its address that lands on a complete owner field;
  the only such words left are words of the Matrix object lists that run on
  across owners (x and x speed: the scene reads their first entries, the world
  reads them and the y, speed y and animation lists at run-time offsets).

- 2026-12-03, phase 3 step 233 (start menu random by name): the start menu's two
  random sequence words (7F:0000 and 0002) lie in the first two words of the scene
  owner's wall map, which no room uses while the menu runs. scene-room.mjs names
  that use (startMenuRandomWord); the start menu reads and writes them there
  instead of through long bus bytes.

- Batch 227 to 233 (with the bezel shift): the frontend work (intro lists, scene
  words, frame counter), the Matrix work (colour cycles, text window words, five
  object lists), the scripted motion words and the start menu random words are
  named uses of their owners' storage. Fixed state fields that land on a complete
  owner field are named by owner instead of address everywhere except the Matrix
  object lists that run on across owners.

- 2026-12-03, phase 3 step 234 (wall tables past their end, regression fix): step
  217 made a wall table read outside its field stop the task. A user recording
  (new game, German) reached it: an object above the map made the occlusion pass
  read the wall map at offset FFF6. The original reads long in bank 7F at the
  table plus the 16-bit offset, so that word is 7F:FFF6, and the wrapped offset
  returns to the table start. Wall map, height and tile reads inside their table
  use the scene owner as before; other offsets read the word that owns that bank
  7F address. Only a word at 7F:FFFF, whose high byte lies past bank 7F, stops.
  tools/object-sprite-state.test.mjs pins both reads; the recording now replays
  past the fault.

- 2026-12-03, phase 3 step 235 (review of the new field stops): after the wall
  table regression (step 234) the other run-time offsets that now stop outside a
  field were checked for reachable original aliases. Scene layer cells (step 225)
  and the wall tables are written only by the scene build, which the collision
  capacity audit runs for all 189 room headers. The occlusion masks and tiles (step 217) take at most 11 cell columns of 0x20 bytes and 11 rows for the largest
  picture (5 by 5 parts), so the last word is 0x154 of 0x200. Upload records (step 216) stay below 0x50 bytes or start from an empty queue; the largest picture (23
  tiles) then ends at offset 90 of 128, as in the golden traces. Every picture has
  at least one tile, so none counts down from 0. The tile cache and the frontend
  buffers have fixed sizes. tools/object-picture-capacity-audit.test.mjs pins the
  picture bounds, so an edited picture past them fails the test instead of
  stopping the game.

- 2026-12-03, phase 3 step 236 (frame control by owner): the frame job dispatch steps
  the frame counter in the frontend owner's random state instead of a long bus
  read and write; the callback stays an opaque token read over the bus, before the
  counter steps. Scene screens keep their clear colour in object work's free
  object count word; object-work.mjs names that use (clearColourWord), one of the
  shared caller words step 198 left for a semantic owner. The dispatch fixture
  asserts the two callback bus reads and the counter wrap.

- 2026-12-03, phase 3 step 237 (Matrix object lists across owners): the eight Matrix
  object lists are named by segments (matrixObjectListWord in matrix-world.mjs, over
  continued-fields.mjs): x runs from the object numbers (entry 13 on) into the
  Matrix owner's persona x tail, x speed from the object flags (entry 36 on) into
  the speed x tail, y speed from the speed y head into the object numbers; y and
  the four animation lists lie in the Matrix owner. Each list has 33 words. The
  Matrix world and scene read them by list name instead of the address resolver;
  an odd object offset still joins two list bytes. With this no state factory names
  a fixed field by an address that lands on a complete owner field.

- 2026-12-03, phase 3 step 238 (NMI callback out of the scratch slots): the long
  NMI callback pointer (DP 6E to 70) is lasting frontend control state, not
  scratch, but it was slot 13 of the scratch run from 47 and its tail. The scratch
  slots split around it (runs 47 with 13 slots and 71 with 6, tails 49 with 13 and
  73 with 5), and the frontend owner holds it as nmiCallback and nmiCallbackBank.
  Frame control names its callback by these fields; the callback stays an opaque
  frame job token, and its two bus read paths keep their access widths. The low
  workspace coverage test counts the two fields.

- 2026-12-03, phase 3 step 239 (owner bytes by name): named-fields.mjs gains
  ownedByte, one byte of an owner word at a fixed index. Frame control names the
  frame counter's two bytes in the frontend owner; frame jobs and the glove name the
  glove's screen coordinates as the high bytes of its fixed-point position and the
  portrait colour as the low byte of the portrait palette start; the Matrix scene's
  health, data bit and download bit bytes are low bytes of their Matrix owner
  words; play options read Jake's health as the count of his actor record. A byte
  resolver over all state factories then finds address-named bytes only in caller
  arguments (scratch slots, object work) and in split words. The interrupt mask (DP 30) stays a shared alias: collision queries, the object sprite pass and the scene
  build use the word at DP 2F as scratch and so overwrite it, as in the original.

- 2026-12-03, phase 3 step 240 (whole words over byte fields): named-fields.mjs gains
  joinedWord, a word over two byte descriptors. The game start writes the first two
  topic bytes as one word, room transitions read the camera box pointer as words
  from its first and second byte, and the Matrix scene reads the extra node byte
  with the system byte after it; all three now join named owner bytes instead of
  resolving split words by address. The NMI callback bank word stays a split word:
  its high byte is the first byte of the scratch run at DP 71.

- Batch 234 to 240 (with the CRT settings change 7a6da71): the wall table
  regression is fixed and the remaining field stops are audited against all rooms
  and pictures. Frame control, the NMI callback, the clear colour, the Matrix object
  lists and the owner bytes and joined words are named by owner. A resolver over
  all state factories finds no fixed state word or byte named by an address that
  lands on an owner field, apart from caller arguments in scratch slots and object
  work and the NMI callback bank word.

- 2026-12-03, phase 3 step 241 (provider boundaries and script queries by owner): the
  phase 3 review starts with the exit criterion that every remaining legacy-layout
  dependency names a contract and destination. tools/game-state-inventory.mjs now
  lists each state provider that imports a workspace bridge in PROVIDER_BOUNDARIES
  with its reason and destination (a completion group or a later phase); a new bridge
  import or a stale entry fails its test, as for the consumers. Nine providers remain:
  out-of-range object, list and text queue indexes that the original resolves through
  its data bank (objects, object lifecycle, swarm, Matrix text queue), the topic
  buffer path, the window map buffer (state bar, window screen; phase 5), caller
  argument bytes in scratch slots and the compatibility view itself. Script queries
  (buttons, player object, glove target and the glove's screen bytes) and the facing
  queries' player object now read their named owners instead of data-bank words
  that mirror the same fields; the coordinate queries keep only the byte, so the
  neighbouring byte the original also reads is never observed. Their fixtures count
  player reads at the scene owner.

- 2026-12-03, phase 3 step 242 (swarm lists by owner): the swarm member slots (also
  the orbit phases) and the circle follower slots are entries of the frontend owner's
  scripted motion words at a byte offset (members from its start, followers 16 bytes
  later) instead of data-bank words. Every caller uses fixed, even offsets inside the
  field (four or twelve members, sixteen orbit phases, eight followers, the orbit
  entry points for slots 0 to 14), so an offset outside it or between words stops
  the task. The swarm provider leaves PROVIDER_BOUNDARIES.

- 2026-12-03, phase 3 step 243 (address-named owner fields found at run time): the
  address resolver was instrumented for one run to log every fixed address it
  resolves onto an owner other than the scratch slots and object work, over all ten
  golden traces and the 103 state test files. Three fixed names remained and are now
  named by owner: play options read the NMI callback through the frontend owner's
  nmiCallback and nmiCallbackBank fields; the four title animation frames are one
  list across the object table's last frame count word and first three picture
  change words (the title has no objects); Matrix node columns and rows are the
  Matrix owner's nodeColumns and nodeRows, a column past its list running on into
  the rows. Left are the NMI callback bank word (step 240) and run-time offsets that
  carry past a field in the script argument and object list tests, as the original.

- 2026-12-03, phase 3 step 244 (guard against address-named owner fields): the
  instrumentation of step 243 becomes a lasting check. workspace-words.mjs gains
  observeOwnerResolution, a diagnostic observer (null in play) of every address the
  resolver places on an owner other than the caller argument owners (scratch slots,
  object work). Each golden trace now also fails when a state factory or caller
  names such a field by address; the only listed exception is the NMI callback bank
  word (step 240).

- 2026-12-03, phase 3 step 245 (group review and bus-keyed consumers): the eight
  completion groups were reviewed against their criteria; PROJECT-STATUS.json
  records the evidence (phase3_completion.review) and each group's remaining items.
  No group closes yet. The consumer inventory now also flags workspaceMemory: nine
  game and browser modules build a memory bus over the workspace view only because
  the glove, hit, notice, spell, record and saved variable factories are keyed by a
  bus. They are classified (state boundaries; the game screen with its phase 5
  transfer setup) until those factories take the state store directly. Original
  out-of-range aliases through the data bank are an open decision: permanent
  compatibility contracts or phase 3 work (closed in step 249: permanent contracts).

- 2026-12-03, phase 3 step 246 (hit and spell state over the store): hitState and
  learnedSpellState used only the memory's state store, so they now take the store
  (wram) and are cached by it. The player hit and the spell choice no longer build a
  memory bus over the workspace view, and their two consumer boundaries go.

- 2026-12-03, phase 3 step 247 (glove and notice state over the store): gloveState
  and noticeState are cached by the state store. Only the notice window fit needs
  the memory (its language data and glyph widths), so fitWindow now takes it as an
  argument from the notice sequence. The mouse control, save preview, game screen,
  glove target and magic points no longer build a memory bus over the workspace
  view; two consumer boundaries remain for it (debug room, script records).

- 2026-12-03, phase 3 step 248 (last bus shims in consumers): payments read the
  party funds through partyFundsState over the state store, actor holder writes use
  the caller's memory for their original long access, and the debug room names its
  two script words through debugRoomVariables over the scene owner. No game or
  browser consumer builds a memory bus over the workspace view any more; the
  consumer inventory lists only the recording hash and the screen transfer setup.

- Batch 241 to 248: the phase 3 groups were reviewed (PROJECT-STATUS.json records
  evidence and remaining items; none closes yet). Provider and consumer bridge
  imports are classified with reasons and destinations, golden traces fail on owner
  fields named by address, and script queries, swarm lists, title frames, Matrix
  nodes and the NMI callback in play options are named by owner. Glove, notice, hit,
  spell, funds and debug room state are keyed by the state store.
- 2026-12-04, phase 3 step 249 (original out-of-range index contracts): the four
  provider boundaries for out-of-range index paths are permanent contracts
  (contract:original-index), recorded per group as permanent_contracts; the open
  review decision is closed.
- 2026-12-04, phase 3 step 250 (party resources and script records over the store): the
  selected and equipment member read the window owner's member index instead of a bank
  80 bus word. Script records inside the scene owner's actorRecords (all 704 records
  the actor table names) read and write the state store; other identifiers keep the
  original indexed access as a permanent contract.
- 2026-12-04, phase 3 step 251 (frontend phase words): state/frontend-phase.mjs names
  the prologue, title and cutscene words in direct page 14 to 1F per phase; title and
  cutscene state no longer bind addresses, and the DP_ constants left data/wram.mjs.
- 2026-12-04, phase 3 step 252 (recording hash adapter): the recording format's state
  hash moved from browser/recording.mjs to src/storage/recording-image.mjs, which owns
  the projected 128 KiB image like srm.mjs owns the save layout. The hash is unchanged
  (FNV-1a in address order), so existing recordings replay; the browser consumer
  boundary is gone.
- 2026-12-04, phase 3 step 253 (recording format 2): by user decision, recordings hash
  the state without the scratch ranges the golden traces leave out (STATE_SCRATCH, now
  defined once in src/storage/recording-image.mjs and used by tools/golden/trace.mjs).
  Format 1 files still replay their inputs; their checks are not compared. This frees
  the caller arguments in direct page scratch to move into service owners.
- 2026-12-04, phase 3 step 254 (frontend phase owner): the six prologue, title and
  cutscene words are an owner of their own, created on first access from the bytes
  there; they no longer alias the scratch slots and object-work words of play. Names of
  different phases still share their word. All golden traces pass unchanged; this is
  the first caller workspace moved out of direct page scratch after recording format 2.
- 2026-12-04, phase 3 step 255 (service owners for caller workspaces):
  state/service-words.mjs gives a single service its direct page words as an owner
  of its own (bytes taken on first access, aliases inside the service kept, only
  inside STATE_SCRATCH). Camera scrolling, the glove search and the player facing
  words use it; all golden traces pass. Room transition start words and the main
  loop zone words were tried and reverted: their unit tests pin aliases with the
  camera words and the tile stacks that ROOM-ENTRY-LIFT.md describes as real flows.
- 2026-12-04, phase 3 step 256 (more service owners): the start menu's title colour
  words and the sprite pass sort keys and hide jump use service-words.mjs; all golden
  traces pass. The sprite pass draw offset (84) lies outside the state scratch and
  stays a scratch slot word.
- 2026-12-04, phase 3 step 257 (direct page caller words as scratch): by user decision,
  tools/golden/scratch-probe.mjs replays every golden trace twice in lockstep and
  overwrites candidate bytes with random values at each NMI entry in one game; picture,
  video, audio, SRAM and the remaining state must stay equal. Between 34 and 88 the
  bytes 37 to 67, 6A to 6D, 71 to 76, 7A to 81, 84 and 85 passed and joined
  STATE_SCRATCH; 34 to 36 (the Matrix text pointer), 68 and 69, 77 to 79, 82 and 83 and
  86 to 88 keep frame state. The traces were re-recorded with unchanged code (record.mjs
  keeps inputs and the other hashes); recordings move to format 3.
- 2026-12-04, phase 3 step 258 (camera and motion pass locals): the camera's box copy
  and clamp words (3E to 4B) and the motion pass's cell and column locals (3E to 5A)
  are service words of their own. The camera's projected coordinates (0E, 11) stay
  shared with the room transition start, and the animation pass's frame bank (40),
  which the motion pass sets for it, stays a shared argument. All golden traces pass.
- 2026-12-04, phase 3 step 259 (sprite pass and scene builder words): the object
  sprite words (0E to 6B and the OAM offset at 84, which the sprite list shares) and
  the scene builder's drawing and shape words are service words of their own. The
  words at 35 (sprite depth, scene x) and 68 (camera y copy, scene flip) keep frame
  state between services and stay shared. The scene shape audit reads the wall
  cursor and the layer base through the scene builder. All golden traces pass.
- 2026-12-04, phase 3 step 260 (small service locals): the action box query's bounds
  and cell words (11 to 3F, without the shared word at 35), the runner resource
  pointer and bank (6B to 6D, the bank as the high byte of the word at 6C) and the
  6B locals of the palettes, the party addition and the glove interaction are
  service words of their own. All golden traces pass.
- 2026-12-04, phase 3 step 261 (tile cache and task allocator words): the tile cache
  lookup words (7A to 81) and the task allocator's header pointer and new frame (71
  to 75) are service words of their own; the allocator no longer reaches them over
  the bank zero bus. The cache's stack offset at 26 stays shared with the room
  placement. All golden traces pass.
- 2026-12-04, phase 3 step 262 (static grid locals): the static collision grid's list,
  box and cell locals (11 to 21, 3E to 48, 5C to 60, 6B) are service words of their
  own; its node cursor at A0, shared with the moving grid, and its content pointers
  stay shared. All golden traces pass.
- 2026-12-04, phase 3 step 263 (upper direct page scratch): the scratch probe over the
  rest of the direct page found A0 to A7, AD, AF to D1 and D4 to DA free of frame state
  over every golden trace; they joined STATE_SCRATCH. 8C to 8E, 9A to 9F, A8 to AC, AE,
  D2 and D3 and F3 to FF keep frame state. Single-byte probes can miss a read whose
  effect depends on the value: in the spell trace every byte passed alone while the
  combined range failed, so every set is confirmed as a whole over all traces. The
  traces were re-recorded with unchanged code; format 3 is still unreleased.
- 2026-12-04, phase 3 step 264 (text and combat query words): the text decoder's and
  the text drawing's locals (A2, A5, B1 to C1, CF to D1) are one text service's own
  words (textWords in text-decoding.mjs; the drawing's work word is the decoder's
  width), and the combat query's two distance words are its own. The words at A8,
  AB, AE and D2 keep frame state and stay shared. service-words.mjs gains low and
  high byte views. All golden traces pass.
- Batch 257 to 264: STATE_SCRATCH grew by the direct page bytes the scratch probe
  proved free of frame state (golden traces re-recorded with unchanged code,
  recording format 3), and the camera, motion pass, static grid, sprite pass, scene
  builder, action box query, tile cache, task allocator, text and several 6B locals
  moved into service words of their own.
- 2026-12-04, phase 3 step 265 (Matrix text pointer owner): the scratch probe over 34
  to 36 fails only in the Matrix trace; in the nine other traces the bytes hold no
  frame state. The text pointer (word at 34, bank byte at 36) is now the Matrix
  owner's (textPointer, textPointerBank in matrix.mjs); the scratch slot tail at 34
  and the object work's unused picture offset name left the overlap. The word at 35,
  which the animation pass (picture cursor), the action box query, the sprite pass and
  the scene builder use within a frame, reaches the same bytes through the named view
  textPointerUpperWord instead of an address. The bank is a byte field; the word
  write's high byte at 37 lies in STATE_SCRATCH. All golden traces pass.
- 2026-12-04, phase 3 step 266 (direct page long pointers): the room header, actor
  list end and script list cursors (86 to 88, 9A to 9F), which room entry sets and the
  room actors, collision grid and zone gate read in later frames, are service pointer
  fields (roomHeader, roomActorsEnd, roomScriptList); the sound directory pointer (8C
  to 8E) is the audio work owner's (directoryOffset, directoryBank). The scratch slot
  run of words from 84 to A1 is split around them. All golden traces pass.
- 2026-12-04, phase 3 step 267 (scene object list cursor): the object list cursor at
  77 to 79, which the scene load sets and the static collision grid reads in later
  frames, is a service pointer field (sceneObjects). service-pointers.mjs gains a
  servicePointer view (offset, bank, long address) that room transition, scene builder
  and static grid share. All golden traces pass.
- 2026-12-04, phase 3 step 268 (text style and character): per-range scratch probes
  show the word at AE (text style) and the one at D2 (the decoder's character pair)
  keeping frame state while a text is drawn over several frames (new game, badge,
  alley, bed, game over, Matrix), and AA alone free. Both are windows-text fields
  (textStyle, textCharacter); the shot service's unarmed bonus and record bank word,
  the velocity sign height and the window drawing tile reach the same storage by name.
  The scratch slot run from AE is split around them. All golden traces pass.
- 2026-12-04, phase 3 step 269 (action menu window): the word at 68 keeps frame state
  in the badge, alley, bed and game over traces: the action menu's window while the
  menu stays open. It is a windows-text field (actionWindow); the scene builder's flip
  and tile palette, the sprite pass's camera y copy and the runner refill flag (its
  low byte) reach it by name. All golden traces pass.
- 2026-12-04, phase 3 step 270 (text line pixels and pending bytes): the probe over A8
  and AB fails in the same traces as AE and D2, at the text drawing's mask index. The
  two words are windows-text fields (textLinePixels, textPendingBytes); the object
  work's sign words (negativeX, negativeY) left that owner, and object services reach
  them through objectWorkField. The glove place, combat query and status bar words at
  A8 name the same storage. All golden traces pass.
- 2026-12-04, phase 3 step 271 (Matrix closure review): Matrix entry reads its caller
  arguments as object work words instead of over the bank zero bus and keeps the
  selected runner's record cursor (A2 to A4) in service words of its own; the Matrix
  scene drops an empty address word table. The completion groups in PROJECT-STATUS.json
  record steps 265 to 271. The Matrix group stays open: Matrix entry still writes the
  decker and scene fields through the caller's data bank, which needs a decision as a
  compatibility contract or a named write path. All golden traces pass.
- 2026-12-04, phase 3 step 272 (Matrix entry writes): the decker and scene fields
  that Matrix entry publishes (deck memory, messages, system, extra nodes, computer
  skill, health, decker record, scene request, room) are named owner writes. The
  original writes them through its data bank 80, whose low 8 KB mirror WRAM, and the
  native always runs with that bank. The runner table reads stay content reads (phase
  4); the object record lookup keeps the objects group's data bank contract. All
  golden traces pass.
- Batch 265 to 272: the direct page words that keep frame state have named owners
  (Matrix text pointer; room list, scene object and sound directory pointers; text
  style, character, line pixels and pending bytes; action menu window), shared users
  reach them by name, and Matrix entry no longer uses the bank zero bus or data bank
  writes for its own state.
- 2026-12-04, phase 3 step 273 (Matrix entry runner rows): Matrix entry finds the
  decker's runner row and its record cursor through the content queries of
  content/runner-records.mjs (findRunnerRecordIndex, runnerRecordCursor) instead of
  its own reads over the caller's data bank, which live play always sets to 80. The
  state module no longer imports the data bank. The Matrix group stays open: the
  Matrix work words (colour cycles, text lines, cursor, scroll) are still a union over
  the ordinary object table resolved by address (MATRIX_WORK in objects.mjs). All
  golden traces pass.
- 2026-12-04, phase 3 step 274 (Matrix count text): the IC count text ("FOUND X IC!"
  with the count digit at byte 8) is a named overlay of the wall map words A0 to A7
  in scene-room.mjs (matrixCountTextWord), like the start menu's random words; no
  room is built while the Matrix runs. The Matrix scene's template copy, the world's
  count write and the text edit's digit read no longer write or read WRAM by
  address. The Matrix text queue still points at the text by its original long
  address, which is queue state. All golden traces pass.
- 2026-12-04, phase 3 step 275 (Matrix bank): the Matrix keeps its map and screen
  buffers in bank 7F, where a room keeps its wall map, heights and tiles.
  state/matrix-bank.mjs names the buffers (character tiles with the gauge tiles, count
  text, scroll H-DMA table, text row, map edit ring, gauge width and rows, the maps)
  and gives Matrix code word and byte access by bank offset; the transfer queues get
  the buffers' long addresses from it (presentation, phase 5). The Matrix scene, text
  and world no longer hold long WRAM addresses, and the runtime's long word helpers
  are gone. tools/matrix-bank-state.test.mjs pins the original addresses. All golden
  traces pass.
- 2026-12-04, phase 3 step 276 (Matrix group closure): the Matrix completion group is
  complete. Its state has named owners, its shared storage is explicit (the Matrix work
  words are a named overlay in the object owner, its bank 7F buffers are reached only
  through matrix-bank.mjs), and its drawing and content work is bounded (content
  queries and decoded tables for phase 4, buffer addresses for the transfers of phase
  5). The text queue overflow stays a permanent contract. The owners' layout bases
  remain with the state-boundaries group. The evidence is under `closure` in the
  group's entry in PROJECT-STATUS.json.
- 2026-12-04, phase 3 step 277 (cutscene buffers): the cutscene's buffers in bank 7E
  (picture map and line scroll H-DMA table, text map, TM H-DMA table, unpacked credits
  text and character map) are named in state/cutscene.mjs (cutsceneBuffer, with
  cutsceneBufferAddress for the transfers). The cutscene animation no longer reads or
  writes the bus by long address. The cutscene and title views take the free tile
  slot count from the object work owner by name instead of an address view. All
  golden traces pass.
- 2026-12-04, phase 3 step 278 (front end buffers): state/named-buffers.mjs gives a
  scene its screen buffers by name and offset, with their long addresses for the
  transfers. The cutscene buffers use it, the title names the prologue text, font and
  tilemap and the title palette (titleBuffer), and the start menu the menu font and
  tilemap, the title palette with its gradient and fade colours and the stripe sources
  (menuBuffer). Title and start menu no longer read or write the bus by long address;
  the start menu's two cartridge colour tables stay content reads (phase 4). All
  golden traces pass.
- 2026-12-04, phase 3 step 279 (status and main menu owners): the status display
  reads health through the script record of the object, karma and funds through the
  scene room owner, and the main menu reads the play timer and its window from their
  owners. They no longer keep a word bus read by address, which in live play reaches
  the same bytes (WRAM, or its mirror in bank 80). The unit tests that pinned those
  bus addresses now check the owner values. All golden traces pass.
- 2026-12-04, phase 3 step 280 (NMI callback): the scene list's callback bank word
  joins the frontend owner's bank byte with the first byte of the scratch run at
  direct page 71 (joinedWord) instead of resolving direct page 70 by address, and
  frame dispatch and instant text read the callback through the frame control owner
  instead of word and byte bus reads. The golden test's last exception for owner
  fields named by address is gone. All golden traces pass.
- Batch 273 to 280: Matrix entry reads runner rows through content queries, the
  Matrix count text and bank 7F buffers are named, and the Matrix completion group is
  complete. The cutscene, title and start menu buffers are named screen buffers; the
  status display, main menu and NMI callback read their owners by name, and no golden
  trace names an owner field by address any more.
- 2026-12-04, phase 3 step 281 (low direct page evidence): the frontend closure review
  found that STATE_SCRATCH had taken direct page 00 to 33 whole from the first golden
  trace definition, without probe evidence. The scratch probe (bisection, then the
  remainder as a whole over every trace) shows 00 and 01, 04, 08 to 0F, 14 and 15, 17
  to 19, 1C and 1D (object work arguments and scratch slots that callers read across
  frames) and 30 (the NMITIMEN shadow, read by every frame wait) keeping frame state;
  the other low bytes and the old range DB to F2 are free of it. With the shared phase
  words below, 16 (the cutscene speed's low byte) keeps frame state as well; all
  direct page scratch ranges then pass together. By user decision STATE_SCRATCH keeps only the proved bytes
  (recording format 4, golden traces re-recorded with unchanged picture, video, audio
  and SRAM hashes). The interrupt mask is a named byte of the frontend owner, and the
  scratch slot word at 2F joins its slot byte with it (interruptMaskSlotWord). The
  service words and frontend phase words on the frame-state bytes share them again,
  as the original writes them there: service-words.mjs routes words at 0E, 14, 17, 1D
  and 2F to their owners, and the phase words at 14, 16, 18 and 1C join the object
  work and scratch slot bytes. All golden traces pass.
- 2026-12-04, phase 3 step 282 (frontend words by name): the random caller arguments
  are the object work kind, x and y words by name, the scene start's cleared word at
  2E and the boot screens' cleared word at 10 are joined words of their slot and
  object work bytes, and the scene list writes the palette shadow through the byte
  boundary (a long copy runs on past the shadow, as the original's does) instead of
  the bus. Frame control, random and boot state no longer resolve addresses through
  workspace-words.mjs. The scene list tests check the shadow bytes instead of bus
  writes. All golden traces pass.
- 2026-12-04, phase 3 step 283 (low page words and sound arguments): the words the
  original reads whole across a scratch slot byte and an object work or frontend byte
  are named once in scratch-slots.mjs (lowPageWord: 10, 16, 18, 1C, 2E and 2F); the
  boot screens, scene start, frontend phases, start menu and service words use them.
  The start menu cursor is the scratch slot at 0E. The sound caller arguments are the
  object work kind, x, y and height words, and the audio upload source joins the slot
  bytes at 89 to 8B by name. Start menu and sound state no longer resolve addresses
  through workspace-words.mjs. All golden traces pass.
- 2026-12-04, phase 3 step 284 (frontend closure): the frontend completion group is
  complete. Its control state has named owners (input, display shadows, fade, frame
  counter, random byte, interrupt mask, NMI callback, phase words and the frontend
  work words in the object owner), its caller words are named object work and low
  page words, the callback stays an opaque frame job token and the hardware transport
  goes through the port, and packed sources are named presentation buffers. The reset
  residue in the stack stays a permanent platform contract. The evidence is under
  `closure` in the group's entry in PROJECT-STATUS.json.
- 2026-12-04, phase 3 step 285 (caller arguments by position): object-work.mjs names
  the caller arguments by position (argumentWord, argumentByte, argumentWords: the
  six words at direct page 0 to 0B). Confirmation, main menu and save diagnostics,
  status display, member and karma menus, game start, text decoding and drawing,
  decimal text, party resources, saved services, combat query, runner lifecycle, hits,
  glove, player control and topics take their arguments by position and their other
  words from the object work and scratch slot owners by name, instead of resolving
  direct page addresses through workspace-words.mjs. The palette shadow write of step
  282 is registered as an original-index contract in the state inventory. All golden
  traces pass.
- 2026-12-04, phase 3 step 286 (interface caller words): the window manager, menu
  navigation and notices take the window, list and notice arguments by position
  (non-enumerable as before); the list value pointer and notice frames are the scratch
  slot word at 0C, and the list bank is read from its argument byte instead of a bank
  zero bus read. The action menu mask, learned spell window, dialog windows and
  partner, party display and status bar words are named by their scratch slot and
  object work owners. All golden traces pass.
- 2026-12-04, phase 3 step 287 (room, scene and motion caller words): the camera's
  projected coordinates, the action box query's arguments and pointers (the pointer
  bank from its argument byte instead of a bus read), the moving and static grids'
  arguments, node cursor and definition pointer, the scene addition, tile cache, room
  placement, palette cycle record and shooting record bank, and the scene builder's
  content cursors, record cursor and build words are named by position or by their
  object work and scratch slot owners. The room transition start words, the zone words
  and the tile stack pending words keep their address layout until the flow review of
  ROOM-ENTRY-LIFT.md. All golden traces pass.
- 2026-12-04, phase 3 step 288 (animation bank words): the animation cursors' bank
  words join the bank byte with the byte after it by name (the tile count's low byte,
  the scratch slot at 38, the reload picture offset's and reload tile count's low
  bytes) instead of resolving the bank address. The open groups' remaining items in
  PROJECT-STATUS.json now list only the address resolution left: script call
  arguments by byte offset, the object list fallback, wall words outside their table,
  and the room transition, zone and tile stack words before their flow review. All
  golden traces pass.
- Batch 281 to 288: the low direct page scratch is probe-proved (recording format 4)
  and frame-state words share their owners as in the original; the frontend group is
  complete; caller arguments are named by position and the other caller words of
  interface, party, room, scene and motion state by owner.
- 2026-12-04, phase 3 step 289 (script call arguments by position): scripts pass up to
  eight argument words and natives up to seven (the call signature tables: 100 scripts
  take none, 757 one, the longest eight; natives take at most seven). script-calls.mjs
  names them by position: the first six are the object work argument words, the
  seventh and eighth the scratch slot words at 0C and 0E. Native leaves read and leave
  their arguments by position (FIRST_ARGUMENT to FOURTH_ARGUMENT are positions), and
  task and native calls publish their arguments and read the result through these
  words instead of bus words at 7E0000. script-calls.mjs no longer resolves addresses
  through workspace-words.mjs. All golden traces pass.
- 2026-12-04, phase 3 step 290 (object list fallback): an odd or out-of-span draw or
  tile list entry, which only a damaged index reaches (a probe over all golden traces
  found none), reads and writes the two bytes the original's absolute access reaches
  through the byte boundary, over whichever owners hold them. It is registered as an
  original-index contract of object-lists.mjs in the state inventory and in the
  objects group's permanent contracts; object-lists.mjs no longer resolves addresses
  through workspace-words.mjs. All golden traces pass.
- 2026-12-04, phase 3 step 291 (wall words outside their table): a wall map, height or
  tile word outside its table, which an object above or left of the map reaches through
  the original's long access in bank 7F, reads its two bytes through the byte boundary
  over whichever owners hold them. It is an original-index contract of
  object-sprites.mjs in the state inventory and the objects group; object-sprites.mjs
  no longer resolves addresses through workspace-words.mjs. All golden traces pass.
- 2026-12-04, phase 3 step 292 (room start, zone and tile stack words): the room
  transition's start direction and position, the zone search's position, list index
  and count and the tile stack's pending triple and free offset share the direct page
  words 0E to 21 in turn, as in the original (ROOM-ENTRY-LIFT.md). They are named by
  their owners: the scratch slots at 0E and 1A, the object work words at 11, 14, 17
  and 20, and the low page words at 1C and 1E (1E joins the slot byte with the tail at
  1F). The pending writes address the triple by word offset; an odd offset, which the
  stack's word steps never form, stops the task. No game state module imports
  workspace-words.mjs any more. All golden traces pass.
- 2026-12-04, phase 3 step 293 (address resolver retired): with no game state module
  resolving a direct page or workspace address any more (steps 289 to 292),
  workspace-words.mjs and its test are deleted. The golden traces keep the raw
  workspace observer (observeRawWorkspace: no byte without an owner); the owner
  resolution observer of step 244 went with the resolver, since nothing can name an
  owner field by address now. workspace.mjs loses its unused scratch word and byte
  views and keeps only the byte boundary view for the window map and status bar
  buffers (phase 5) and the Matrix text queue and topic list contracts. All golden
  traces pass.
- 2026-12-04, phase 3 step 294 (member record and spell cast words): the state
  inventory checks bank zero methods only in consumers; four state providers still
  wrote direct page words through the bus. The member record cursor (F9 to FB) is
  now written through the member record service pointer, and the spell cast's long
  level reference through the object work blast centre word at A2 and the low page
  word at A4 (the slot tail with the blast damage's low byte, named in
  scratch-slots.mjs), its level through the first argument. All golden traces pass.
- 2026-12-04, phase 3 step 295 (choice list rows): the menu writes choice list texts
  and values into the topic choice words of the windows-text owner (the original's
  buffers at 154 and 180 are its first and 23rd words), through the owner's index
  guard, instead of bank zero bus writes. The list pointers keep their addresses for
  the window list arguments. All golden traces pass.
- 2026-12-04, phase 3 step 296 (bank zero methods in providers): the state inventory
  now records the bank zero bus methods (read16Bank0, write16Bank0) a state provider
  calls, like its bridge imports (scanStateProvider), so the gap that hid the bus
  writes of steps 294 and 295 is closed. The remaining calls are classified: the
  window map and status bar buffers (phase 5), the Matrix text queue
  (original-index contract) and the compatibility task allocator, which copies the
  script arguments into the new task frame of the heap (state-boundaries).
- Batch 289 to 296: script and native call arguments are named by position; the
  object list fallback and wall words outside their table are original-index
  contracts over the byte boundary; the room start, zone and tile stack words are
  named by owner, and the address resolver workspace-words.mjs is retired. The member
  record cursor, spell cast words and choice list rows are written by owner, and the
  state inventory now classifies bank zero bus methods in state providers.
- 2026-12-04, phase 3 step 297 (draw and tile lists through the caller bank): object
  creation, the animation's draw reads and removal reach the draw and tile lists
  through the caller's data bank with index carry, as the original. A word that bank
  maps onto work RAM (bank 7E/7F or a low mirror; wramOffsetOf in memory-map.mjs
  follows the bus map of VmMemory) is now the named list word there; only a word that
  leaves work RAM stays a bus access, under the existing original-index contract. All
  golden traces pass.
- 2026-12-04, phase 3 step 298 (spell level fallback): a saved spell level reference
  outside the leader's spell levels read its level byte through the bus at 7E plus
  the reference; it now reads the same work RAM byte through the byte boundary. The
  path is an original-index contract of spell-selection.mjs in the state inventory
  and the combat-party group. All golden traces pass.
- 2026-12-04, phase 3 step 299 (objects, motion and combat-party closure): the three
  groups are complete. Their state and caller words have named owners, the state
  inventory lists no provider of theirs with a bridge or bank zero method other than
  original-index contracts, and the motion modules have no work RAM bus access or
  compatibility path. The evidence is under `closure` in each group's entry in
  PROJECT-STATUS.json.
- 2026-12-04, phase 3 step 300 (topic places by owner): topic and topic flag places in
  the list are the scene owner's bytes for the dialog and the topic list services.
  A place past the list keeps the original's access, now through the byte boundary:
  the topic list's long access in bank 7E with index carry (the bus only once it
  leaves work RAM), the dialog's unwrapped path. topics.mjs no longer uses the
  compatibility view workspace.mjs. All golden traces pass.
- 2026-12-04, phase 3 step 301 (script variables by owner): a script variable at an
  even byte offset in the field is the scene owner's named word. An odd offset or one
  past the field keeps the original's long access in bank 7E with carry, now through
  the byte boundary (the bus only once it leaves work RAM); it is an original-index
  contract of saved-script-variables.mjs in the state inventory and the rooms-scenes
  group. All golden traces pass.
- 2026-12-04, phase 3 step 302 (interface closure): the interface group is complete.
  Its state uses named records, its consumers including the browser have no raw
  access, and save previews read through storage/srm.mjs. The window map buffer of
  state-bar.mjs and window-screen.mjs stays an explicit presentation contract until
  phase 5 (listed under `deferred`), and the topic list overflow a permanent
  original-index contract. The evidence is under `closure` in PROJECT-STATUS.json.
- 2026-12-04, phase 3 step 303 (player object by owner): the scene addition sets the
  player object through the caller's data bank, as the original. A bank that maps
  the field (7E or a low mirror, as for every live caller) now sets the scene owner's
  player object; any other bank keeps the bus write the original makes there. All
  golden traces pass.
- 2026-12-04, phase 3 step 304 (rooms-scenes closure): the rooms-scenes group is
  complete. Scene state has named owners, the scene and room code has no bus access
  of its own, content streams stay in content modules until phase 4 and transfer
  buffers are named presentation buffers until phase 5 (both under `deferred`). The
  evidence is under `closure` in PROJECT-STATUS.json. Only the state-boundaries group
  of phase 3 remains open.
- Batch 297 to 304: caller bank list words, topic places, script variables and the
  player object reach their owners when the bank maps work RAM (wramOffsetOf), the
  spell level fallback reads through the byte boundary, and the objects, motion,
  combat-party, interface and rooms-scenes groups are complete.
- 2026-12-05, phase 3 step 309 (task heap retired): live play always reaches tasks
  through the JS scheduler (`a.tasks`, JsTasks); a 9000-picture run through title,
  new game and morgue constructed no WRAM task API. The WRAM fallback of `tasksOf`,
  `WramTasks`, compatibility-tasks.mjs, task-allocation.mjs and task-append.mjs moved
  to tools/task-oracle as the test oracle of task-api.test.mjs; `tasksOf` now stops
  at `tasks_required` without a scheduler. Lift tests that set the running task
  through WRAM tables (dialog task append, member spell graph, Akimi's arrival, the
  death event of a lethal hit) attach a JS scheduler instead. The state inventory no
  longer lists the allocator's bank zero writes. All golden traces pass.
- 2026-12-05, phase 3 step 310 (service words without hydration): the service words
  (service-words.mjs) and the front end phase words (frontend-phase.mjs) took their
  bytes from the byte boundary on first access, so a word read before written held
  the original's scratch residue. A read-before-write probe over all golden traces and
  the live recording, save, combat, credits and 50/60 Hz tests, counting only the
  bytes a read uses (byte views keep the other byte), found no such read. Both stores
  now start at zero and no longer read the byte boundary; a read before write gives
  zero. Both providers leave the state inventory. All golden traces pass.
- 2026-12-05, phase 3 step 311 (workspace.mjs to phase 5): the Matrix text queue's
  original-index carry reads and writes its words directly through the byte boundary,
  as the topic list does. workspace.mjs now serves only the window map and status bar
  buffers at run-time offsets (state-bar.mjs, window-screen.mjs) and is a phase 5
  presentation boundary in the state inventory, which lists no phase 3 provider any
  more. All golden traces pass.
- 2026-12-05, phase 3 step 312 (state layout split, phase 3 complete): owner schemas
  (work-owner.mjs) carry only their shape { count, bytes, stride }. Every work RAM
  base moved into the compatibility layout src/state/state-layout.mjs, with WRAM names
  where the original expression was one; `workOwner(schema, layout)` routes by it.
  Pointer values the game stores as work RAM addresses, original-index contracts, the
  recording hash and the diagnostic projection read the layout; tests use
  tools/state-layout-fields.mjs. A snapshot of all 425 owner fields (shape and base)
  was identical before and after. The agnostic ratchet falls to 49 WRAM imports and
  127 direct page names. All golden traces pass. The state-boundaries group closes
  (evidence under `closure` in PROJECT-STATUS.json), so all eight phase 3 groups are
  complete; the game screen transfer channel and the window map/status bar view stay
  phase 5 presentation boundaries.

- 2026-12-05, phase 4 step 329 (picture layout traversal): sprite drawing reads the
  loaded layout dimensions, rows, columns and cells directly after one lookup.
  The replaced bank-relative pictureByte/pictureWord readers are deleted. Original
  picture extraction moves to tools/read-pictures.mjs; the loader retains its
  validated placement until graphics transport retires the image. All 2,329 layouts
  are compared to original bytes with product image reads disabled. Published
  layout identifiers remain open motion-content work. The line ceiling falls to 78,132.

- 2026-12-05, phase 4 step 330 (picture upload traversal): animation and portrait
  reloads resolve each picture once and pass its tile pairs to the upload boundary.
  Tile count, shadow rule and signed shadow bias read named fields. The decoded
  byte reconstruction and per-half address resolver are deleted; picture-records.mjs
  joins its sole owner in pictures.mjs. Exceptional starts retain isolated raw reads.
  Cursor publication and upload encoding remain open; the line ceiling is 78,128.

- 2026-12-05, phase 4 step 331 (action and frame traversal): selection, turning
  and collision read named action headers and direction starts. Animation reads
  picture words directly; a null direction retains the original table-word read.
  The byte maps, animationByte and shape wrappers are deleted, and original
  extraction moves to tools/read-actions.mjs. Exceptional starts and frame offsets
  keep isolated raw readers; collision retains direct bytes instead of open bus.
  Published action/frame tokens remain open. The line ceiling falls to 78,047.

- 2026-12-05, phase 4 step 332 (room navigation content): sight boxes and points
  use loaded room arrays, indexed once by their published list tokens. All rooms
  are compared with image reads disabled; out-of-range indices retain the original
  borrow and long-carry rules. Original room extraction moves to tools/read-rooms.mjs
  and is removed from src/. Zone and grid consumers remain open. The line ceiling
  falls to 78,015.

- 2026-12-05, phase 4 step 333 (scene object definition traversal): scene layers
  and collision grids read named object positions, parts and signed box fields.
  The full object-byte reconstruction and objectDefinitionByte wrapper are deleted.
  All 548 definitions are compared directly with original fields; malformed starts
  retain the generic raw boundary. Published definition identifiers remain open.
  The line ceiling falls to 78,001.

- 2026-12-05, phase 4 step 334 (scene graphic traversal): scene drawing reads
  dimensions, palette attributes and row/cell depths from named graphic records,
  then traverses cells directly. decodedGraphicByte is deleted. All 658 graphics
  are compared field by field with original bytes, including both depth modes.
  Published source tokens and presentation encoding remain open. The line ceiling
  falls to 77,997.

- 2026-12-05, phase 4 step 335 (tileset block traversal): grid placement reads
  the loaded block words and attributes directly in column-first order. The
  decodedTilesetByte reconstruction and its section ranges are deleted. All six
  sets are compared with original words and attributes; cursor-pair reconstruction
  is checked separately, and exceptional table indices retain raw reads. The line
  ceiling falls to 77,984.

- 2026-12-05, phase 4 step 336 (frontend room references): credits choose their
  music through loaded entrance and room records. Save previews group entrances
  by decoded room identity, including null entries, instead of cartridge headers.
  The product roomHeader reader is deleted; the capacity audit retains its raw
  reader in tools/read-rooms.mjs. Tests compare all 498 entrance groupings and
  edited room/music references. The line ceiling falls to 77,973.

- 2026-12-05, phase 4 step 337 (named action selection): selection and collision
  choose headers through decoded kind lists and record references. The cursor-keyed
  list-word map is deleted. Diagnostic publications retain the original arithmetic;
  exceptional selections, including the final self-referencing kind, keep the raw
  boundary. Exhaustive regular selections match original headers without image reads,
  and edited list references select their replacement record. Animation state still
  publishes direction tokens. The line ceiling falls to 77,972.

- 2026-12-05, phase 4 step 338 (room spatial lists): collision construction reads
  the loaded box arrays; player zones traverse the script and exit records. The
  regular byte-list path is replaced in both consumers, and the box-owner wrapper
  is deleted. Every room grid and all script/exit limits match the raw reader with
  room image reads disabled, including inclusive edges and misses. Zero script
  identifiers and edited boxes remain authoritative. The live zone pointer and
  counter survive task creation; exceptional cursors keep lazy byte reads. Shared
  sight traversal and point-address arithmetic replace their duplicate paths.
  Published list tokens remain open. The line ceiling falls to 77,968.

- 2026-12-05, phase 4 step 339 (combat numeric content): misses and impact effects
  use loaded spread, offset and facing tables by name. Their game-side source
  offsets are deleted. One shared word-table adapter replaces the movement decoder
  and its bundled cache. All word tables match original words with image reads
  disabled; odd and out-of-table queries retain the original single-word bus call
  and long carry. Impact creation tests cover signed edits, kind zero and the
  failure prefix before allocation. The line ceiling falls to 77,938.

- 2026-12-05, phase 4 step 340 (swarm content): bobbing, orbit, path and wave
  movement use loaded phase bytes, and creation uses named member/follower script
  references. Three duplicate wave readers and their source offsets are deleted.
  Shared numeric bounds and caching replace the separate word/byte paths. Swarm
  targets traverse loaded room points; their duplicate offset arithmetic is deleted.
  All 512 phases, every room point, actual motion and edited creation references
  match without image reads. Exceptional wave loads keep their word width; point
  reads retain pointer-bank open bus and live per-axis cursors. The line ceiling
  falls to 77,934.

- 2026-12-05, phase 4 step 341 (scene command content): the loader retains all
  validated scene lists. Intro, title, Matrix and cutscene setup traverse normalized
  callback, palette, unpack, register and no-op commands, including continuation
  chains; cutscene selection uses loaded list references. The replaced byte parser
  is isolated to exceptional starts and edited handler aliases, preserving lazy
  field reads and partial failures. Original extraction and graphics inference
  move to tools/read-scene-lists.mjs. Every list matches the byte parser without
  image reads; edited commands execute through the product path. Packed sources,
  palette transport and published references remain open. The line ceiling falls
  to 77,779.

- 2026-12-05, phase 4 step 342 (scene geometry traversal): the loader retains
  validated scene records and applies backdrop edits to those records. Shapes,
  both drawing layers and static object collision traverse their named arrays.
  The replaced regular scene-buffer parser is now an exceptional fallback; original
  scene and packed-stream extraction move to tools/read-scenes.mjs and
  tools/read-lz-streams.mjs. All 165 scene/collision results have identical projected
  state with scene-buffer reads disabled after unpacking. Independent shape/list
  edits control construction. The unpacker still fills the compatibility buffer
  and its diagnostic state; retiring that transport remains open. The line ceiling
  falls to 77,679.

- 2026-12-05, phase 4 step 343 (interface numeric content): decimal formatting,
  status dispatch, member/dialog/text tables, formation and fixed-colour phases use
  named numeric entries. The whole-table compatibility reader is deleted, and
  original table and Matrix-animation extraction move to tools/read-tables.mjs.
  Four-byte decimal entries provide their two words without image reads; decimal
  grouping, remainders and source edits remain exact. Exceptional reads keep their
  original widths, and wrapped formation indices explicitly use raw words. All
  word tables and byte phases match, including zero and signed edits. Lookup-content
  closes; presentation/input/audio identities keep their destination-phase boundary.
  The line ceiling falls to 77,620.

- 2026-12-05, phase 4 step 344 (palette content transport): the loader retains
  validated palettes as colour records. Scene copies traverse their loaded words
  and cycle colour arrays; byte encoding moves to the presentation adapter. The
  content paletteSourceByte/cycleColourByte readers are deleted, and original
  palette/cycle extraction moves to tools/read-palettes.mjs. Every palette and
  cycle copy matches raw bytes and projected state with image reads disabled.
  Edits, odd starts, zero-count wrapping and partial failures remain covered.
  Sources that overlap packed streams retain isolated byte reads; NMI transfers
  and published source tokens remain open presentation transport. The line ceiling
  falls to 77,594.

- 2026-12-05, phase 4 step 350 (named table loading boundary): whole-table queries
  require decoded records and report the missing table by name. Their remaining
  general image fallback is deleted. Product fixtures carry loaded records;
  reference comparisons extract tables with tools/read-tables.mjs. Every table is
  compared with the image while product image reads throw. Cache identity, edited
  values and language glyph overrides remain covered. Exceptional single-entry
  reads retain their width and carry contracts. The line ceiling falls to 77,152.

- 2026-12-05, phase 4 step 351 (packed asset execution): after applying source
  edits, the loader decodes all 253 length-prefixed sources into literal arrays,
  reference runs and projected unpacking results. Runtime unpacking executes
  those records without fetching packed image bytes. Shared copy operations
  preserve literal word carry, live overlapping references, output failures and
  wrapped destinations. Every source matches the encoded parser's output and
  diagnostics at regular and wrapping destinations after worker cloning. The
  replaced regular decoding path is confined to the loading boundary; exceptional
  starts, mutable streams and fixed-length mismatches retain lazy decoding.
  Language, temporary text and fixed room-tile sources remain open. Compatibility
  placement still exists for other consumers. The line ceiling falls to 77,139.

- 2026-12-05, phase 4 step 352 (translated packed sources): language installation
  prepares its seven streams as loaded literal/reference runs before publishing
  the selection. Runtime translation no longer decodes language-bank bytes.
  Every translated source matches encoded output and projected state across both
  output banks with wrapping destinations; language switching releases its plans.
  Shared credits graphics retain their English sources outside the credits owner.
  Raw tools without loaded tables retain encoded reads; temporary snapshots are
  the next separate source owner. The line ceiling falls to 77,138.

- 2026-12-05, phase 4 step 353 (packed text snapshots): each original, translated
  or edited text owner pins the loaded text, map and font records together.
  Temporary source banks prepare their own runs before publication. Font/map
  payloads come from the loaded records, deleting the runtime source decoder
  and image byte-copy path. Exact payload lengths exclude word-fetch margins;
  new source ordering retains its own adjacent bytes and projected bit state.
  All source triplets match encoded output after an intervening language switch
  with image reads disabled. Invalid sources leave the provider unpublished.
  Temporary text encoding remains for compatibility tokens and diagnostics;
  fixed room-tile transport and published content identities remain open.
  The line ceiling falls to 77,137 and ROM literals to 1,103.

- 2026-12-05, phase 4 step 354 (fixed room-tile transport): all 1,536 room-tile
  lookup entries and fixed 128-byte sources are loaded after edits. Cache misses
  execute literal/reference records without image reads. Headerless plans neither
  fetch the unused preceding bytes nor supply a length to ordinary header queries;
  other requested lengths retain lazy decoding. Every tile matches raw output and
  projected state at ordinary and wrapping destinations. Exceptional lookup keys
  retain their byte width and long carry. The line ceiling falls to 77,136.

- 2026-12-06, phase 4 step 355 (uncompressed character transport): the loader
  retains all eleven validated character ranges and their indexed pixel sheets.
  Forward picture transfers select those records; planar encoding is cached at
  the presentation boundary. Every byte, destination memory and transfer result
  matches the image with image reads disabled. Pixel edits and separate content
  identities are authoritative; WRAM and other sources retain live reads.
  The BMP writer and its extraction-only constants move to tools/write-bmp.mjs;
  product loading retains only the reader. Transfer modes and published source
  identifiers remain presentation contracts. The line ceiling falls to 77,113.

- 2026-12-06, phase 4 step 356 (animation sequence traversal): action selection,
  turns, frame steps and tile reloads use one sequence view of the loaded action
  record. The duplicate direction index and frameWord/actionDirection readers
  are deleted. Every direction, including odd indices and zero starts, and every
  regular frame matches the source without image reads. Exceptional first-frame
  words and turning bytes keep their distinct widths, carry and open-bus rules.
  Frame cursors are resolved after their preceding publications, preserving live
  aliases. No-op return wrappers are removed; published frame/picture identifiers
  remain open content work. The line ceiling falls to 77,110.

- 2026-12-06, phase 4 step 357 (call metadata): placement returns named script
  and native call signatures. Task creation, result handling and native dispatch
  read their argument counts, result flags and target identities without image
  reads. Every signature matches the original tables, including zero values,
  byte normalization and odd argument-byte truncation. Result metadata remains
  observed after clearing the pending call; exceptional ids preserve raw widths.
  The bytecode-to-script lookup used only by the WRAM oracle moves to tools and
  leaves the product. Native target identifiers remain compatibility identities.
  The line ceiling falls to 77,109.

- 2026-12-06, phase 4 step 358 (scene source selection): loading retains all 165
  offset and full bank-word records, including the following table byte. Scene
  selection reads those cloneable records without image reads; exceptional indices
  retain lazy reads and word index wrapping. Original table extraction is tools-only.

- 2026-12-06, phase 4 step 359 (room transition content): scene, music and camera
  selection share one header reader. Scene selection refreshes the live header after
  camera publication, preserving redirects during exceptional source reads. Discovery
  follows loaded list successors instead
  of reading image count bytes. Every room publishes the same point/sight cursors
  with image reads disabled; exceptional cursors keep bank-local offset wrapping.

- 2026-12-06, phase 4 step 360 (object graphics sources): sprite high-bit patterns,
  mirrored bytes and slot-half targets use loaded numeric records. All entries match
  the image with reads disabled; edited targets control real queue jobs. Exceptional
  target words keep two ordered byte reads and failures. Duplicate picture reads go.

- 2026-12-06, phase 4 step 361 (text raster content): printer masks and partial
  status-bar tiles use loaded records. Source addresses and duplicate word readers
  are deleted. Every mask and tile matches without image reads; zero and high-bit
  edits remain authoritative. Doubled index wrapping and exceptional byte reads stay.

- 2026-12-06, phase 4 step 362 (window edge content): intro and both portrait
  windows initialize from loaded edge records. Original source addresses are deleted.
  All bytes, projected window state and channel setup match without image reads;
  edited edges are authoritative. The intro byte past its table stays a raw boundary.

- 2026-12-06, phase 4 step 363 (portrait source content): loading selects each
  portrait stream from its record and exposes its colours through shared palette
  ranges. The pointer byte reader and no-op unpack wrapper are deleted. All 139
  portraits match raw source fields and unpacked/shifted projected state without
  image reads; independent stream and colour edits remain authoritative.

- 2026-12-06, phase 4 step 364 (palette transfer sources): forward transfers and
  scene colour copies share one encoder for loaded palette/cycle/portrait words.
  transfer-sources.mjs replaces the character-only adapter and duplicate copy path.
  Every colour byte and actual transfer matches the image with reads disabled;
  edited colours, incomplete prefixes and live mutable sources remain covered.

- 2026-12-06, phase 4 step 365 (display program content): frame construction reads
  all seven immutable H-DMA programs from loaded byte records. Their complete frame
  descriptions and channel state match original reads; edits control the actual
  rows. Mutable tables keep live reads on each frame, while unusual starts and
  missing tails retain lazy failures. The line ceiling falls to 77,075.

- 2026-12-06, phase 4 step 366 (window style content): source metadata uses loaded
  long table entries, and all six colour bytes use the shared palette encoder.
  The dedicated source address and byte reader are deleted. Every wrapped style
  index retains lazy field ordering; the second entry can supply tiles without
  inventing its absent colour fields. Zero-valued edits and cloned records are
  authoritative. The source line ceiling falls to 77,073. Delivery returns to four
  complete subsystem blocks per shared release and push (user decision today).

- 2026-12-06, phase 4 step 367 (loaded Matrix programs): validation and placement
  produce the character/command codes and message queue entries once. The loaded
  worker records preserve the following byte in each bank word. Runtime text
  encoding, catalogue construction and retained source strings are deleted. Every
  word and list matches the byte view after cloning, including edited asset text
  and references. Live WRAM, absent tails and count-zero lists keep their byte
  boundary. The source line ceiling falls to 77,050.

- 2026-12-06, phase 4 step 368 (loaded scene programs): scene placement produces
  the named commands and compatibility bytes from the same validated fields.
  Continuation chains and scene-list references are prepared before worker
  cloning. Runtime command normalization, catalogue construction and retained
  source runs are deleted. Every program matches the lazy byte parser, including
  edited asset commands and references; command-table aliases and unknown starts
  retain their original reads and failures. The source line ceiling falls to 77,038.

- 2026-12-06, phase 4 step 369 (loaded motion records): placement produces kind
  lists, shared action headers, direction starts and picture words from the same
  validated fields as the compatibility bytes. Selection, turning, frame steps
  and tile reloads consume those worker records directly. The runtime action
  catalogue and retained source blocks/layout are deleted. Every original record
  and frame matches the byte view without image reads; edited source fields,
  list references and picture-bank bits survive loading and cloning. Shared
  header identity and exceptional read/publication ordering remain covered.
  Published content cursors remain open. The source line ceiling falls to 77,016.

- 2026-12-06, phase 4 step 382 (validated numeric tables): placement publishes
  unsigned numeric values from the same validation pass that writes compatibility
  bytes, with a shared name index preserved by worker cloning. Runtime re-encoding
  and the text-number, notice-sound and font-width caches are deleted. Source table
  strings are no longer retained. Every loaded table matches an independent raw
  byte view, including signed and text edits. Language width overrides copy only
  their changed view; exceptional widths, carry and missing-entry reads remain
  unchanged. The source line ceiling falls to 76,800.
  Resource check against a52a020 (three fresh Node processes per version, 200,000
  mixed queries after warm-up): checksum, ArrayBuffer and external memory match.
  Retained heap falls by about 35 KiB in the representative samples; loaded heap
  overlaps within sampling noise. Query timings vary and establish no total CPU
  gain. Loading and worker-clone times remain within the sampled spread. The name
  index shares its arrays with the numeric rows; JSON duplicates those aliases
  and is not a measure of worker-clone storage. Samples: .cache/batch-382-resource-*.json.

- 2026-12-06, phase 4 step 383 (validated dialog programs): placement returns
  dialog entries and topic text identifiers while validating their compatibility
  bytes. Portrait and music references are shared before worker cloning. The
  runtime builder/cache and source dialog/topic rows are deleted. Every record,
  optional script, topic and portrait reference matches the independent byte
  view; asset edits and worker-clone identity are covered. The source line ceiling
  falls to 76,763. Three fresh-process samples against d54b1b9 keep identical
  checksums and buffer memory. First mixed queries fall from 1.65-1.75 ms to
  0.79-0.88 ms, including the removed first dialog build; loading, clone time and
  retained heap overlap within their sampling spread. This does not establish a
  total CPU or retained-memory gain. Samples: .cache/batch-383-resource-*.json.

- 2026-12-06, phase 4 step 384 (validated start-menu labels): the placement
  pass returns its indexed strings directly. Runtime address parsing, the lazy
  catalogue/cache and retained source row wrappers are deleted. Every character
  and terminator matches the byte view after worker cloning, including an edited
  asset label. Numeric callers, exceptional positions, bank wrapping and language/
  edit precedence retain their boundaries. The source line ceiling falls to 76,754.
  Three fresh-process samples against f014a4f retain identical checksums and
  buffer memory. The small startup, mixed-query CPU and heap samples establish
  no overall resource gain for this catalogue removal. Samples:
  .cache/batch-384-resource-*.json.

- 2026-12-06, phase 4 step 385 (shared member-menu definitions): the loader
  prepares karma categories/upgrades, spells, skills and status rows from the
  validated numeric tables. Worker cloning carries plain records; runtime menu
  construction, its cache and the redundant runner-name conversion are deleted.
  Spell-level names use a plain query with unchanged offset arithmetic, carry
  and exceptional word reads. All definitions and level names match an independent
  raw-byte view; asset edits and worker-clone identity are covered. The source
  line ceiling falls to 76,743. Resource samples against 9c8779a use the same mixed
  query workload and three fresh processes per version; checksums and buffer memory
  remain equal. Loading/worker cloning now includes menu preparation, so removing
  first-query work alone is not evidence of lower total CPU or memory use.
  Samples: .cache/batch-385-resource-*.json.
  A separate live workload (three samples per version, 6,000 NMIs, the existing
  live-benchmark.mjs with --expose-gc) retains about 101 KiB less settled heap and
  92 KiB less loaded heap than 9c8779a. ArrayBuffer/external memory matches. Total
  medians are 3.561 versus 3.536 ms/NMI, while game-work medians are 0.160 versus
  0.162 ms/NMI; audio/rendering spread prevents a total CPU improvement claim.
  Samples: .cache/batch-385-live-{baseline,current}-{1,2,3}.json.

- 2026-12-06, phase 4 step 386 (loaded Matrix control tables): validated numeric
  arrays and animation words reach the worker through shared plain table views.
  Matrix animation validation now returns its words; the runtime image traversal,
  per-table closures and lazy catalogue are deleted. A shared table accessor keeps
  the original index frontier, table name and index. Every value and animation
  step matches an independent byte view, including edited assets and worker clone
  identities. Golden references are unchanged. The source line ceiling remains
  76,743 while introducing the shared accessor for this batch.
  Three short-process resource samples against 2afd916 give median load 267.65
  to 273.06 ms, clone 66.15 to 65.27 ms and one million warmed Matrix damage
  queries 6.32 to 2.52 ms. Serialized content grows by 3,208 bytes for the shared
  views and animation words. Heap differences are small and noisy; no overall
  game CPU or memory improvement is established. Samples include loading and
  cloning: .cache/batch-386-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-06, phase 4 step 387 (loaded title and menu tables): title uploads,
  fades, menu stripes, sounds and objects share validated arrays through plain
  views prepared before worker cloning. Both runtime catalogue builders,
  per-table closures and caches are deleted. Every byte and word matches the
  independent image, including edits before loading; shared references and
  index frontier details are tested. Golden references are unchanged. The source
  line ceiling falls to 76,726.
  Three short-process samples against d74126c give median load 271.97 to
  276.45 ms and clone 66.43 to 66.13 ms. Serialized content grows by 864 bytes.
  These startup/clone samples do not establish an overall CPU or memory gain;
  they do not measure frontend frame work. Samples:
  .cache/batch-387-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-06, phase 4 step 388 (loaded intro and cutscene tables): animation,
  spawn/event, sprite, sound, displacement and scene setup tables share validated
  numeric arrays before worker cloning. Both runtime catalogue builders, table
  closures and lazy caches are deleted. The common value accessor retains index
  diagnostics, while odd animation/event offsets keep their separate guards and
  state reads keep their order. Every table matches independent bytes; edited
  assets, clone identity and getter-driven state interactions are covered. Golden
  references are unchanged. The source line ceiling falls to 76,718.
  Three short-process samples against 24ac9e7 give median load 269.24 to
  275.09 ms and clone 66.39 to 65.58 ms. Serialized content grows by 2,668 bytes.
  These startup/clone samples do not measure cinematic frame work and do not
  establish an overall CPU or memory gain. Samples:
  .cache/batch-388-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-06, phase 4 step 389 (direct call signature queries): task creation,
  scheduler wait selection, caller arguments, native dispatch and return metadata
  use plain functions over loaded signatures. The per-memory accessor object,
  five closures and WeakMap lookup/cache are deleted; the task/native argument
  and target exports now reuse those functions. Every signature matches the byte
  view, including metadata edits before loading and worker cloning. Zero counts,
  catalogue replacement, exceptional identifiers, odd argument-byte truncation
  and clearing a pending call before its metadata read retain their contracts.
  Golden references are unchanged. The source line ceiling falls to 76,708;
  address-comment references across the batch fall from 1,475 to 1,474.
  Three short-process samples against 75c1a36 give median load 267.75 to
  269.86 ms, clone 65.99 to 65.48 ms and one million warmed script signature
  queries 21.32 to 4.45 ms, with identical checksums. Serialized content is
  unchanged. The microbenchmark establishes only this query cost; startup and
  heap samples do not establish an overall game CPU or memory gain. Samples:
  .cache/batch-389-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-07, phase 4 step 390 (direct system tables): random byte permutation,
  range masks and exceptional encoded unpacking use the shared loaded arrays.
  The two lazy system caches and decode closures are deleted. Random bytes are
  still captured before device reads; masks and bit lengths resolve current
  content on each call. Every entry matches independent bytes after worker
  cloning. Rejection, device order, partial writes and publication stay covered
  by the existing state and golden tests. The source line ceiling falls to 76,699.
  Three short-process samples against fa3b02e give median load 297.62 to
  282.08 ms, clone 73.33 to 77.35 ms and one million paired random-word/mask
  queries 100.52 to 91.55 ms, with identical checksums. Serialized content stays
  at 4,503,288 bytes. Heap samples are noisy; these microqueries and startup
  measurements establish no overall game CPU or memory gain. Samples:
  .cache/batch-390-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-07, phase 4 step 391 (loaded scene dispatch): target addresses,
  operation names and compatibility with decoded scene programs are prepared
  before worker cloning. The runtime decoder, cache entry, accessor and repeated
  compatibility scan are deleted. Equivalent no-op aliases still use decoded
  programs; other aliases and unsupported targets retain the lazy parser,
  partial arguments and exact frontier. All targets and scene programs match
  independent bytes. Asset edits, unknown targets and clone transport are tested.
  The source line ceiling falls to 76,697. Golden references are unchanged.
  Three short-process samples against 4b8813d give median load 282.52 to
  288.16 ms, clone 73.62 to 73.79 ms and 100,000 scene-program traversals
  42.63 to 40.68 ms, with identical checksums. Serialized content grows by
  371 bytes. The noisy startup, heap and microquery samples establish no overall
  game CPU or memory gain. Samples:
  .cache/batch-391-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-07, phase 4 step 392 (shared selection directions): the eight movement
  step pairs are prepared as unsigned records before worker cloning. Regular
  queries return the shared pair rather than allocate a result and query the
  runtime table cache; that cache and its decode closure are deleted. Every
  direction matches independent bytes. Negative, fractional, out-of-range and
  string indices retain lazy per-axis byte reads and failure prefixes. Existing
  member-facing tests retain partial velocity writes and late action arguments.
  Asset edits and worker record identities are covered. Golden references are
  unchanged. The source line ceiling falls to 76,696.
  Three short-process samples against 8948699 give median load 287.78 to
  287.18 ms, clone 74.96 to 74.55 ms and one million selection queries
  23.85 to 6.77 ms, with identical checksums. Eight retained pairs add 153
  serialized bytes in exchange for deleting per-query result allocation. The
  microquery, startup and noisy heap samples establish no overall game CPU or
  retained-memory gain. Samples:
  .cache/batch-392-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-07, phase 4 step 393 (direct display programs and cache retirement):
  H-DMA frame preparation captures its shared loaded array once per channel.
  The final generic cache consumer, decodeOnce, its WeakMap and per-content
  Maps are deleted. Every one of the seven immutable display programs retains
  the independent byte view's complete frame and channel state. Replacement
  arrays are visible on the next frame, while the current channel keeps its
  captured source. Missing tails, unusual starts and mutable RAM programs retain
  live byte reads and failures. Language font overrides and catalogue isolation
  remain covered after removing the cache test adapter. The byte-backed caller
  fixture now prepares scene dispatch too, retaining all frontend budget cases.
  Golden references are
  unchanged. The source line ceiling falls to 76,682; ROM literals stay 1,102.
  Three short-process samples against e32d9e3 give median load 294.92 to
  285.21 ms, clone 73.94 to 73.71 ms and 10,000 intro H-DMA frame descriptions
  148.12 to 144.98 ms, with identical checksums. Serialized content is unchanged.
  Across 390 to 393, scene dispatch and selection pairs add 524 serialized bytes.
  These frame-description, startup and noisy heap samples establish no overall
  game CPU or memory gain. Samples:
  .cache/batch-393-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-07, phase 4 step 394 (shared room spatial records): validated sight boxes
  and camera limits become named records before worker cloning. Sight queries return
  their loaded box directly; camera queries return their loaded bounds. The source
  arrays and regular result construction are deleted. The limited exceptional camera
  view cache remains, avoiding new wrappers for rooms without camera limits. Point
  queries also stop constructing a field-index object. Every spatial record matches
  independent bytes, including asset edits and worker identities. Exceptional boxes
  keep ordered eager reads; exceptional camera views keep captured addresses and
  late reads. Published tokens and image retirement remain open. Golden references
  are unchanged. The source line ceiling falls to 76,674.
  Three fresh-process samples against dbc7404, including loading and worker cloning,
  give median load 267.66 to 272.95 ms, clone 73.51 to 80.94 ms and one million
  paired sight/camera queries 332.73 to 22.37 ms with identical checksums. JSON content
  serialization grows by 9,924 bytes for named fields; this repeats shared aliases
  and is not retained heap size. The query sample demonstrates the removed wrapper
  work, not an overall game CPU or memory gain. Samples:
  .cache/batch-394-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-07, phase 4 step 395 (direct room entrances): entry queries return the
  shared validated entrance. The start height is named once during placement;
  the redundant source z field and runtime entry copy are deleted. Room entry
  publishes a scalar header identity through a plain query, removing its temporary
  bank/offset object without adding retained header objects. Every entrance and
  header matches independent bytes, including edited assets, null room identities,
  worker cloning and exceptional byte/word read ordering. Preview grouping and
  ending music keep their room identifiers. Golden references are unchanged.
  The source line ceiling falls to 76,671.
  Three fresh-process samples against 5fa65d7 give median load 270.57 to 275.96 ms,
  clone 72.92 to 71.95 ms and one million entry/header queries 9.64 to 9.28 ms,
  with identical checksums. JSON serialization grows by 2,490 bytes from renaming
  z to height, not additional retained values. Loading and cloning are included;
  these small timings do not establish an overall CPU or memory gain. Samples:
  .cache/batch-395-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-07, phase 4 step 396 (direct room placements): validated room actors
  contain their named coordinates, packed height flags and actor number once.
  The source flags/actor fields, per-query placement copies, list methods and
  getter closures are deleted. List capture returns the shared room; plain queries
  retain its ownership across catalogue replacement, with lazy counts and eager
  exceptional row reads. Every actor matches independent bytes, including edited
  assets, worker identities, coordinate limits and exceptional index/read order.
  Golden references are unchanged. The source line ceiling falls to 76,670.
  Three fresh-process samples against d1977d1 give median load 268.74 to 272.45 ms,
  clone 72.83 to 72.77 ms and one million list/count/actor queries 291.79 to 12.54 ms,
  with identical checksums. JSON serialization grows by 7,748 bytes from named fields
  and each room's captured source token, not another actor representation. Loading,
  cloning and noisy heap samples establish no overall game CPU or memory gain.
  Samples: .cache/batch-396-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-07, phase 4 step 397 (shared action selections): validation prepares
  selection entry and direction identities once and shares aliased kind lists.
  Regular selection/record queries return the loaded record directly. Both temporary
  result objects and the deferred-read closure are deleted; exceptional selections
  carry only a scalar sum until the record read. Turning and collision publish the
  entry first, then resolve the record with their distinct open-bus modes. Header
  fallback getters share one field definition and remain lazy. Every selection and
  header matches independent bytes, including edits, worker identities, shared lists,
  carry, publication failures and catalogue replacement. Golden references are
  unchanged. The source line ceiling remains 76,670; ROM literals remain 1,102.
  Three fresh-process samples against 1ccb5f4 give median load 268.48 to 275.74 ms,
  clone 71.81 to 69.81 ms and one million selection/record queries 28.24 to 7.92 ms,
  with identical checksums. JSON serialization grows by 30,261 bytes for publication
  identities; worker cloning shares aliased lists instead of duplicating their
  records. Loading, cloning and noisy heap samples establish no overall game CPU
  or retained-memory gain. Samples:
  .cache/batch-397-resource-{baseline,current}-{1,2,3}.json.

  The batch live resource review also found that renaming entrance fields through
  property deletion converted the loaded objects to dictionary storage in V8.
  Placement now builds plain records instead; a diagnostic with V8 intrinsics
  confirmed all 498 loaded entrance objects retain fast properties. The product
  has no dependency on that diagnostic. Record contents and golden references
  are unchanged. Final block checks include this allocation correction.

  Batch 394 to 397 live resource comparison: isolated source at dbc7404 against
  the final batch, identical assets and the existing 6,000-NMI live-benchmark.mjs
  workload, three fresh processes per version with explicit GC and settling turns.
  Median loaded heap falls by about 67 KiB and settled live heap by about 219 KiB;
  the current settled samples still span about 110 KiB. ArrayBuffer and external
  memory match exactly. Total medians are both 3.503 ms/NMI; remaining game-work
  medians are 0.155 versus 0.160 ms/NMI. This establishes no overall CPU improvement
  and describes only this workload's heap use. The full content JSON grows by
  50,423 bytes across the batch; repeated aliases and field names make that a
  serialization comparison, not retained heap. Samples:
  .cache/batch-397-live-{baseline,current}-{1,2,3}.json. The initial current samples
  are retained as batch-397-live-allocation-review-{1,2,3}.json for the entrance
  allocation correction above. Temporary benchmark scripts are removed.

- 2026-12-07, phase 4 step 398 (shared scene sources): graphic source queries
  return the loaded graphic, with bank and offset prepared during validation;
  tileset source queries return the loaded tileset using its existing full source
  identities. Both regular result wrappers are deleted. Worker identities and
  captured ownership across content replacement are tested against independent
  bytes; exceptional getters keep their field order. Golden references are unchanged.
  The source line ceiling remains 76,670. Three fresh-process samples against
  54b698a, including loading and worker cloning, give median load 287.27 to
  290.78 ms, clone 66.03 to 66.76 ms and one million paired graphic/tileset queries
  32.08 to 26.19 ms, with identical checksums. JSON grows by 34,216 bytes, including
  repeated graphic aliases. Heap differences are noisy; these query samples do not
  establish an overall CPU or memory gain. Samples:
  .cache/batch-398-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-07, phase 4 step 399 (named room points): validation replaces point
  coordinate arrays with shared x/y/height records. Waypoint, swarm and velocity
  consumers select named fields; regular field-index arithmetic is deleted. Field
  branches avoid a measured dynamic-property regression. Point/list identities,
  edited assets, all coordinates and exceptional indices match independent bytes.
  Live per-axis reads, open bus and carry remain distinct. Waypoint placement also
  drops its callback and redundant write wrapper. The line ceiling remains 76,670.
  Three fresh-process samples against 99e7545 give median load 291.94 to 287.61 ms,
  clone 66.83 to 64.17 ms and one million three-axis point query groups 42.17 to
  39.53 ms, with identical checksums. JSON grows by 7,820 bytes. Small heap and timing
  differences establish no overall CPU or memory gain; loading/cloning are included.
  Samples: .cache/batch-399-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-07, phase 4 step 400 (direct animation upload traversal): animation
  steps query named object fields directly. Four per-step closures and the deferred
  picture closure are deleted. Tile upload traversal returns the next slot as a
  scalar; both animation and reload advance their local job index only after success,
  deleting the per-tile result object. Ordered half publication, wrapping jobs,
  damaged sources and failed second destinations retain the committed prefix. Loaded
  picture pairs stay captured, while per-half destination and cursor reads stay live.
  Golden references are unchanged; published animation tokens remain open.
  The source line ceiling falls to 76,662. Three fresh-process samples against
  e6254a6 give median load 303.30 to 285.51 ms, clone 66.00 to 66.48 ms and one
  million paired idle animation steps/tile uploads 170.60 to 140.60 ms, with identical
  checksums. Loaded JSON is unchanged. Heap differences are small and noisy; these
  microqueries do not establish an overall CPU or memory gain. Samples:
  .cache/batch-400-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-07, phase 4 step 401 (direct packed source preparation): the encoded
  parser reports each completed literal/reference run through scalar arguments.
  Preparation retains the final runs directly, deleting temporary literal-count
  tokens, the length reduction and the second conversion pass. This applies to
  original, translated, fixed-length and temporary text sources. Run notification
  follows successful writes; a failed run keeps its written prefix and is not
  published. Independent synthetic runs and every existing packed source retain
  output and diagnostic comparisons, including wrapping destinations. Compatibility
  bytes and temporary snapshot encoding remain open. Golden references are unchanged.
  The source line ceiling falls to 76,660. Three fresh-process samples against
  39b2e37 give median load 293.72 to 283.73 ms, clone 65.33 to 65.97 ms and 1,000
  edited prologue snapshot constructions 132.70 to 137.48 ms, with identical
  checksums. Loaded JSON falls by 34,216 bytes after the source review below.
  The snapshot time does not improve in these
  samples; the removed token allocations and traversal do not establish an overall
  CPU or retained-memory gain. Samples include loading/cloning:
  .cache/batch-401-resource-{baseline,current}-{1,2,3}.json.

  Batch resource review: graphic bank and offset fields introduced in 398 duplicate
  the graphic's existing source identity. The final source query now captures that
  record and uses plain bank/offset functions, which also delete the exceptional
  wrapper and its getters. No duplicate fields remain. A raw bank read installing
  a catalogue still leaves the captured exceptional offset read on its raw source.
  The final source line ceiling is 76,656; ROM literals remain 1,102. Final scene
  samples: .cache/batch-401-scene-final-{1,2,3}.json. The initial resource-review
  live samples remain as .cache/batch-401-live-allocation-review-{1,2,3}.json.

  A second resource review identified retained growth capacity in the directly
  appended run arrays. A compact slice now owns the final run references; the
  token-to-run conversion remains deleted. A V8 diagnostic on a one-entry array
  showed 17 backing slots after push and one after slice. The product does not
  depend on V8 diagnostics. This allocation correction is included in the final
  block check. Initial source/snapshot samples remain as
  .cache/batch-401-resource-initial-current-{1,2,3}.json; intermediate live samples
  remain as .cache/batch-401-live-run-capacity-review-{1,2,3}.json.

  Batch 398 to 401 live comparison: isolated source at 54b698a against the final
  batch, identical assets and the existing 6,000-NMI live-benchmark.mjs workload,
  three fresh processes per version with explicit GC and settling turns. Median
  loaded heap falls by about 87 KiB and settled live heap by about 184 KiB; the
  final settled samples span about 11 KiB. ArrayBuffer and external memory match
  exactly. Total medians are 3.499 versus 3.522 ms/NMI; remaining game-work medians
  are 0.156 versus 0.160 ms/NMI. No overall CPU improvement is established. These
  are workload observations, not a general memory guarantee. Final scene query
  median is 19.23 ms per million pairs; full loaded JSON grows by 7,820 bytes across
  the batch. JSON repeats aliases and is not retained heap size. Samples:
  .cache/batch-401-live-{baseline,current}-{1,2,3}.json.

  Batch block checks: 398 passed 211/211 in 102 s; 399 passed 217/217 in 103 s;
  400 passed 51/51 in 85 s. Initial 401 passed 337/337 in 129 s; after the source
  and capacity review, final 401 passed 403/403 in 135 s. Zero failures/skips,
  edited-file ESLint passes, unchanged golden references.

- 2026-12-08, phase 4 step 402 (direct camera bounds): the camera clamp reads
  named fields of the shared loaded bounds. The exceptional getter view, its
  WeakMap cache and the per-call clamp closure are deleted. Exceptional sources
  read each limit live through one plain function, keeping the original order
  (the no-box minimum twice, then both limits of each axis before clamping it).
  A first version with a variable-key limit helper was slower than the closure
  it replaced (keyed property loads) and was rewritten with named fields. A
  formation-spacing cache removal measured slower (string-keyed table lookup per
  member) and was reverted; its cache stays as a measured need. The source line
  ceiling falls to 76,648. Three fresh-process samples against b46f838 give
  median load 432.63 to 392.26 ms, clone 65.88 to 66.77 ms and one million
  loaded-room clamps 505.4 to 480.0 ms, with identical checksums. Heap differences
  are small; no overall CPU or memory gain is established. Samples:
  .cache/batch-402-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-08, phase 4 step 403 (direct action box traversal): the action-box
  collision test writes the four signed header box offsets, edges, rows and
  columns through named collision fields; action selection writes the object box
  words in a loop over one constant name list. Per-call name arrays, forEach
  closures, the tuple loop and variable-key accessor loads/stores are deleted.
  Exceptional header boxes keep each byte read before its write. Golden references
  are unchanged; the line ceiling stays 76,648. Three fresh-process samples against
  29cff84 (the baseline source copy loads through a junction, so its load time is
  not comparable) give clone 65.88 to 69.29 ms and 500,000 paired selections and
  collision tests over all kinds with two loaded actions 1,308.7 to 1,152.0 ms,
  with identical checksums. Heap differences are small. Samples:
  .cache/batch-403-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-08, phase 4 step 404 (per-frame zones and swarm motion): the player
  zone pass keeps the captured position in three locals and tests each zone with
  one plain function that stops at the first failing limit; list words and records
  are still read through the live list pointer at each access. Swarm path motion
  steps its member axes and phases with plain functions over named fields, and the
  goal approach and wave origin step named fields directly. Per-frame position
  arrays, the list, content and limit-search closures, five per-member closures and
  two tuple loops are deleted. Golden references are unchanged. The line ceiling
  rises by five to 76,653 for the unrolled hot paths, still below the batch start
  of 76,656. Three fresh-process samples against b46f838 give clone 67.40 to
  67.70 ms and 200,000 zone passes over every room's script and exit lists, each
  with one swarm path step, 1,096.6 to 855.4 ms, with identical checksums. Heap
  differences are small. Samples:
  .cache/batch-404-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-08, phase 4 step 405 (shared item-menu entity queries): inventory rows
  traverse the loaded actors and query kind flags and names through the shared
  kind functions; item use takes the actor's placement record. The duplicate
  actorDetails, kindDetails and actorContent queries, their eager exceptional
  readers and the empty-catalogue object are deleted. All 1,191 loaded actors
  reference one of the 275 loaded kinds, so the menu never reaches an exceptional
  kind; placement and kind boundaries keep their existing tests. Golden references
  are unchanged. The source line ceiling falls to 76,627. Three fresh-process
  samples against b46f838 give clone 66.15 to 65.64 ms and 5,000 inventory row
  builds over all actors and item classes 320.8 to 284.3 ms, with identical
  checksums. Samples: .cache/batch-405-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-08, phase 4 step 406 (resident owner fields): a named owner field
  resolves its owner's typed array at its first access and keeps it, since a
  resident owner never replaces a field array for its store. Each later access is
  one indexed load instead of a WeakMap lookup and a variable-key property load.
  The first access still marks the moment the owner imports the store's bytes.
  Four hand-written copies of the same descriptor (clear colour word, start menu
  random words, scripted motion words and actor record words) use the shared
  function and are deleted. One room transition test now injects its failing box
  field before the first access. Golden references are unchanged. The source line
  ceiling falls to 76,607. Three fresh-process samples against 7aba352 give
  2,000,000 rounds of animation, cursor and status bar field reads and writes
  median 356.5 to 50.3 ms, with identical checksums. Samples:
  .cache/batch-406-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-08, phase 4 step 407 (direct glove object search): the glove's search
  reads a regular slot's fields from the object table with named fields and one
  entry index, resolving the table once per search. A draw list value that is no
  slot reads each field word anew through the bank 80 or bank 7E word, as before.
  The per-field keyed near/far readers, the per-object tuple array and the snap
  axis tuple loop are deleted; word subtractions are joined in their read order.
  tools/object-search.test.mjs compares the hit, published search words and
  failures with the replaced per-field reader over 3,000 random draw lists with
  odd and out-of-table values (143 hits, 202 equal failures). Golden references
  are unchanged; the line ceiling stays 76,607. Three fresh-process samples
  against deb8c22 give 40,000 searches over a 40-entry draw list median 165.6 to
  91.0 ms, with identical checksums. Samples:
  .cache/batch-407-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-08, phase 4 step 408 (row-wise picture composition): a CPU profile of
  the 6,000-NMI live benchmark puts about two thirds of all time in the frame
  renderer (src/video/frame-renderer.mjs), against a few per cent for game work.
  BG rows now decode one character column at a time from one combined plane row,
  each screen composes its layers over the whole row into rank, colour and source
  buffers (a later layer must still be strictly in front, and window tests remain
  pure), and each output pixel is one 32-bit word whose byte order is found once.
  The sub screen is composed for the whole row when colour math uses it. BG and
  OBJ pixels share the plane row and index helpers; planarIndex and the
  per-pixel front closure are deleted. Golden references, which hash every
  rendered picture, are unchanged; the line ceiling stays 76,607. Workload: 300
  frame descriptions captured every 20th NMI of the live benchmark input, drawn
  five times each in fresh processes. Against c30c6ba the median falls from 2.559
  to 1.772 ms per frame, with an identical pixel checksum. Samples:
  .cache/batch-408-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-08, phase 4 step 409 (reused renderer buffers and split output tables):
  the output word of a 15-bit colour comes from two per-frame tables, red and green
  by the low ten bits with alpha and blue by the top five, instead of three
  component lookups; no table is kept between frames. The output tables, BG line
  buffers, OBJ row buffers and composed screen rows are allocated once per module
  and reused by every frame (rendering is synchronous); the OBJ ranks are cleared
  at each frame start. The OBJ pixel closure created per row is deleted: each
  sprite's name row and character row start are found once per row, outside its
  pixel loop. Golden picture hashes are unchanged. The source line ceiling falls
  to 76,603. With the step 408 workload, the median falls from 1.772 ms per frame
  (step 408 samples) to 1.476 ms, with an identical pixel checksum. Samples:
  .cache/batch-409-resource-current-{1,2,3}.json.

- 2026-12-08, phase 4 step 410 (dead original-system names): exports in src/ that
  no module in src/ or tools/ names any more are deleted, repeated until none is
  left: 324 names, mostly unused WRAM and direct-page addresses (src/data/wram.mjs),
  unused register names (src/constants/hardware-registers.mjs), PPU, scheduler
  layout and CPU flag constants, and single dead exports of native data modules.
  Comments that only described them are removed or narrowed.
  tools/script-state.test.mjs found 16 script-only state words through the deleted
  WRAM names; it now keeps those legacy names and addresses in its own frozen table,
  so the operands are still found independently of the field map. Golden references
  are unchanged. The ratchet falls: code lines 76,603 to 76,219, direct-page names
  127 to 32, address comments 1,474 to 1,458 and ROM literals 1,102 to 1,101.

- 2026-12-08, phase 4 step 411 (unchanged pictures copied): in the 6,000-NMI live
  benchmark run 3,202 pictures equal their predecessor (logo, title, menu and
  dialog). LiveGame now keeps the inputs of its last drawn picture and copies the
  pixels when they are unchanged instead of drawing again. Without H-DMA the
  renderer reads only the scalar settings (PictureVideo.settings, the key the
  golden traces use with the memories), VRAM, the palette and the sprite arrays;
  with H-DMA it also reads work RAM tables, so those pictures are always drawn. Each
  handed-out picture is a new buffer, as the worker transfers it. All 6,000 pictures
  of the benchmark run equal a fresh drawing; tools/live-picture-cache.test.mjs
  checks 1,200 NMIs of logo, intro and title the same way. To keep the line ceiling
  falling, the tools-only extraction helpers charactersToSheets, mergeVramRanges and
  streamToSheet move from src/data to tools/tile-sheets.mjs. The ceiling falls to
  76,184. Three fresh live benchmark processes against b4799fe
  (.cache/batch-409-live-current) give total 2.696 to 1.950 ms/NMI and picture
  1.576 to 0.928 ms/NMI; the settled heap is about 95 KB lower and ArrayBuffer memory
  about 296 KB higher (the kept picture and its inputs). Samples:
  .cache/batch-411-live-current-{1,2,3}.json.

- 2026-12-08, phase 4 step 412 (lighter DSP step dispatch): the browser plays
  through SoundtrackApu, whose audio measured 1.40 ms/NMI against 0.87 ms/NMI for
  the plain Apu of tools/live-benchmark.mjs. Its DSP subclass overrode step, so each
  of about 100 steps per sample passed an extra method and range test to reach the
  effects mix. The base DSP now runs an optional output-only DSP after each echo
  step E22-E30 itself; the override and the exported echo step range are deleted.
  The combined V3 step of voices 1 to 7 performs V3A, V3B and V3C directly instead
  of dispatching three nested steps. A flattened phase sequence measured no gain and
  was dropped. Golden references are unchanged; the line ceiling stays 76,184.
  Workload: the live benchmark input with SoundtrackApu, 6,000 NMIs, hashing both
  output mixes. Three fresh processes against b047d0b give audio median 1.402 to
  1.245 ms/NMI with an identical hash. Samples:
  .cache/batch-412-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-08, phase 4 step 413 (spread-table character decoding): a table of 256
  words spreads a plane byte's bits to bit 0 of eight nibbles, so four table reads
  give all eight colour indices of a character row, pixel x in nibble x. BG and OBJ
  pixels take their index with one shift and mask instead of four; the plane row and
  per-pixel index helpers are replaced. A mirrored second table for horizontal flips
  measured about 1.5 per cent more for four lines and was dropped. Golden picture
  hashes are unchanged; the line ceiling stays 76,184. With the step 408 workload
  (300 frames captured again at b047d0b), the median falls from 1.474 to
  1.342 ms per frame with an identical pixel checksum. Samples:
  .cache/batch-413-resource-{baseline,current}-{1,2,3}.json.

- 2026-12-08, phase 4 step 426 (fill and title colour sources): a per-caller count
  of cartridge image reads over all ten golden scenarios (a scratch read8 hook)
  found that, apart from audio, the product still read the image in fixed-source
  DMA fills (VRAM zero byte, OAM fill, text clear and Matrix fill bytes: 5.6 million
  reads), in the start menu's title colours and in a few small menu and state-bar
  references. Transfers now resolve any byte inside a loaded named table from that
  table (tableSourceByte, without the language glyph-width overlay); a fixed
  cartridge source is read once per DMA instead of once per byte. The title base
  and fade colours read the loaded title palette 85:EBC0 (paletteColour). The
  loader prepares the character transfer records in placeVramTiles, so the runtime
  WeakMap and sheet decoding in transfer-sources are deleted, and the presentation
  byte readers tableByte and tableByteWord take loaded bytes inside their table.
  Alley, attract and new-game replays read no image byte outside audio afterwards;
  golden references are unchanged. Code lines are 75,857 against the ceiling of
  75,836; the following blocks of the batch delete the difference.

- 2026-12-08, phase 4 step 427 (table bytes and remaining references): one rule
  now serves every presentation byte of a named table: a byte inside any loaded
  table comes from that table, a byte outside every table is read live
  (tableOrMemoryByte and tableOrMemoryWord). Menu list texts (status, modal, save
  and main menu items), sound effect words, H-DMA display programs at any start
  and glyph widths past their table use it; the HDMA source map and its
  once-per-channel resolution are deleted. The state bar reads the record
  reference of actor 318 (8D:B8D2 is that actor's record word) through the loaded
  actor query; src/content/state-bar.mjs is deleted. Tests now pin that wrapped
  window style indices, unusual H-DMA starts and glyph codes past the widths read
  neighbouring loaded tables. A recount over all ten golden scenarios leaves,
  outside audio, only original-index contracts (intro window table end 81:D694,
  action and object exceptions) and the ending palette copy that runs 45 colours
  past 81:FF1A into the packed tilemap stream 81:FF40, whose packed bytes exist
  only in the image. Code lines are back at the ceiling of 75,836.

- 2026-12-08, phase 4 step 428 (sound source transport): sound placement returns
  both validated directories with their base list, item lists by id and mode pairs;
  each block list keeps its total, destination and chunks of encoded bytes or a
  repeated word, shared by every item that names it. The music loader traverses
  these records: directory loading publishes the directory address from its record,
  sample sets and mode lists search the loaded items and modes, and uploads and
  transfers send the chunk bytes. The byte-level directory, list and long-pointer
  readers are deleted. A directory address without a loaded record fails as
  sound_directory_required. Every list, chunk byte, item and mode pair is compared
  with the original bytes in tools/sound-transport-content.test.mjs; golden audio
  hashes are unchanged. Sound effect sample sets use the same loader. The line
  ceiling falls to 75,787.

- 2026-12-08, phase 4 step 429 (sound driver upload): driver placement returns the
  0C55 bytes it assembles from assets/vm-spc-driver.json, and the startup IPL upload
  sends those loaded bytes; the source pointer 97:8000 is still published in direct
  page 89-8B. The per-byte image read of the upload is deleted; the driver bytes are
  compared with the original in tools/sound-transport-content.test.mjs. Outside
  sample playback no audio path reads the cartridge image. The line ceiling falls
  to 75,786.

- 2026-12-08, phase 4 step 430 (product original bytes): following the user
  decisions of this date, tools/extract-original-bytes.mjs replays all golden
  scenarios and the live benchmark over the full image and records every ROM byte
  that still reaches VmMemory.read8: 83 bytes in 7 runs (assets/vm-original-bytes.json:
  the object none-index words at 80:9906 and 80:9A66, the intro window table end
  81:D694, the 66 bytes of the packed stream 81:FF40 that the ending palette copy
  reads, the exceptional action header 8C:8C8C, the kind list word 8C:EFDA and the
  animation word 8C:FFFE). The browser loads the cartridge with originalOnly, so
  only these bytes are present; any other cartridge read reports rom_byte_absent.
  The bytes still come from placement, so asset edits stay authoritative. Golden
  tests replay on this product view (tools/cartridge-harness.mjs productCartridge);
  other tools keep the full image. The first block run exhausted 32 GB: tests that
  loaded the cartridge directly got the restricted view, and failing deepEqual
  comparisons of 1 MB arrays built huge diffs; the restricted view is now opt-in
  and the new test compares by first difference. The user approved raising the
  line ceiling to 75,806 for the new module and loader option.

- 2026-12-08, phase 4 step 431 (reachable original bytes): a review of the
  remaining fallback readers found a regular path the recorded runs miss:
  unequipping searches one row past the 13 runner rows and then reads the default
  equipment row 80:9811. tools/extract-original-bytes.mjs now adds documented
  contract ranges to the recorded bytes (91 bytes in 8 runs), and a test unequips
  that row on the product view. All 16 live test files (tools/live-*.test.mjs,
  recording and save-anywhere) were replayed with a read hook: none reads a
  cartridge byte outside the asset.

- 2026-12-08, phase 4 step 432 (runner glove names): a runner glove name takes the
  last matching loaded row; without a match it reads only the original name word at
  80:9782 + FFFE (carried into bank 81). The second search over the image rows is
  deleted. Those two bytes are code bytes the package already leaves out, so this
  path reports rom_byte_absent on the full package and the product alike; the
  generator now skips absent bytes instead of recording zeros. The line ceiling
  falls to 75,791.

- 2026-12-08, phase 4 step 433 (directions references): following the user decision
  of this date, the object word actionDirections (7E:1090) and the selection's
  directions argument hold a loaded action record's index (1 to 673, 0 for none)
  instead of its bank 8C address. A direction table without a loaded record (an
  exceptional selection) keeps its address; record addresses and indices swap, so
  every 16-bit word has one meaning and src/content/actions.mjs derives the original
  cursor (directionsAddress) for exceptional reads such as 8C:FFFE. Animation steps
  and tile reloads pass the reference to the animation queries; their transient
  stream and pointer publications of the directions address are deleted (scratch
  bytes, overwritten in the same step). Recording format 6; golden traces were
  re-recorded with unchanged picture, audio and SRAM hashes in every frame. Video
  hashes change in attract, matrix, cutscenes, intro and game-over only through
  hidden OAM entries 111 to 113: the frontend OAM buffer at 7E:0EF4 reaches into the
  object words from 7E:1090, so objects 19 to 21 carry their reference into entries
  that are never displayed. The line ceiling stays at 75,791.

- 2026-12-08, step 434 (tools-only original constants): 72 literal constants that
  no src module names any more (36 WRAM addresses of src/data/wram.mjs, 29 task,
  frame and heap layout words of src/vm/layout.mjs, five hardware registers, two
  CPU flags and one bank pair) move to tool modules beside their users:
  tools/original-wram.mjs, tools/original-vm-layout.mjs,
  tools/original-hardware-registers.mjs, tools/original-cpu-flags.mjs and
  tools/original-memory-map.mjs. Each re-exports its src module, so the 40 tool
  files that used a moved name only change their import path. The line ceiling
  falls to 75,718; ROM literal, direct page name and address comment ceilings fall
  to 1,067, 24 and 1,446.

- 2026-12-09, phase 4 step 435 (picture references): src/content/reference-codec.mjs
  turns record words into indices from 1 and keeps 0 and FFFF; a word without a loaded
  record keeps its value unless it equals an index, and those words swap in order with
  the record words that are no index, so the word space stays a permutation (tested
  over all 65,536 words). Directions references (step 433) use it unchanged. The
  object word pictureChange holds the index of the picture start word and the object
  word picture the index of the picture layout word (the uploads leave the cursor
  there); the animation step encodes both and decodes a held change, and the sprite
  list decodes the layout word before drawing. Frame words, tile upload sources and
  layout fallbacks keep their picture words. Golden traces were re-recorded without
  --accept: only state hashes change. By user decision of this date the line ceiling
  rises once to 75,756 for the codec and this block; later token families offset
  their encoding lines through deletions.

- 2026-12-09, phase 4 step 436 (motion content closes): with directions (433) and
  picture references (435) the motion-content group closes. The animation step no
  longer writes the picture word into the pointer cursor (direct page 11) before the
  start word overwrites it; nothing reads the cursor in between. The action entry
  cursor and the record cursor at direct page 04 remain bank 8C addresses as
  compatibility contracts: the original reuses the entry cursor as the object slot of
  the idle selection after a turn (docs/BUGFIXES.md), and the record cursor shares its
  word with the direction argument. Frame offsets stay byte offsets because turning
  keeps their low-byte phase; frame words and upload sources stay picture words
  until phase 5. The line ceiling falls to 75,755.

- 2026-12-09, phase 4 step 437 (byte-only placements leave the loader): a placement
  probe attributed the 91 product bytes to raw data, packed streams, object graphics,
  kinds, actions, portraits and runners. The header and vectors (64 bytes) and the
  unreferenced scripts (349) give the product nothing, so src/data/cartridge.mjs no
  longer places them. Their placements move to tools/image-header.mjs and
  tools/image-orphan-scripts.mjs; tools/full-cartridge.mjs (loadFullCartridge) adds
  them after the product loader for the harness, the cartridge build, the audits,
  edited cartridges and the original byte extraction. Content tests keep the product
  loader. The filler runs stay: packed-run preparation fetches words past a stream end
  into them (8A:FFFB). The line ceiling falls to 75,612.

- 2026-12-09, phase 4 step 438 (script bytecode leaves the loader): placement of the
  script assets returns only the call signatures (src/data/scripts.mjs,
  scriptCallSignatures); the script bytecode, its local and stack header bytes and the
  script and native tables (93,632 bytes) are placed by tools/image-scripts.mjs in
  tools/full-cartridge.mjs. A probe of the packed-run preparation found one absent
  read: its word fetch past a stream end reads the bytecode byte 82:D7B8. That byte
  joins assets/vm-original-bytes.json as a contract range (92 bytes in 9 runs), and
  the loader now writes asset bytes that no placement wrote before it prepares the
  packed runs (placeOriginalBytes), as the user decision of 2026-12-08 foresees. The
  line ceiling falls to 75,610.

- 2026-12-09, phase 4 step 439 (character sheets and pictures leave the image): the
  loader returns the character transfer records (characterSources) and the validated
  picture records (pictureRecords, with their placed length for the layout checks)
  without writing 259,168 and 37,563 bytes into the image. tools/image-content.mjs
  writes them for tools (placeVramTiles and placePictures keep their names for the
  cartridge tests). Placed after the loader, the character copy accepts a byte another
  placement wrote first only with the same value, the rule the object graphics already
  apply to the bytes they share with the sheets. The line ceiling falls to 75,573.

- 2026-12-09, phase 4 step 440 (action data leaves the image): action placement
  (actionRecords) validates the lists, records and kind lists and returns the records
  with their layout and end, without writing the 28,592 bytes of lists, records, zero
  fill and kind table. tools/image-content.mjs (placeActionBytes) writes them for
  tools. The exceptional header bytes 8C:8C8C now reach the product from
  assets/vm-original-bytes.json through the loader's original byte fill; the tools
  writer accepts such a byte only with the same value, so an edited record that
  changes it asks for the asset to be regenerated. The line ceiling falls to 75,547.

- 2026-12-09, phase 4 step 441 (rooms leave the image): room placement (roomRecords)
  still encodes every room once to validate it and find its camera box and lists, but
  no longer writes the 33,982 bytes of rooms, zero fill and entrance table.
  tools/image-content.mjs (placeRoomBytes) encodes them again from the unchanged
  asset for tools; encodeRoom is exported for it. The line ceiling falls to 75,542.

- 2026-12-09, phase 4 step 442 (texts leave the image): text placement
  (textPairRecords) still encodes each text to check the contiguous layout and to
  collect its character pairs, but no longer writes the text tree or the 44,303
  encoded bytes. tools/image-content.mjs (placeTextBytes) writes both for tools.
  The line ceiling falls to 75,533.

- 2026-12-09, phase 4 step 443 (object types and graphics leave the image): object
  type and graphic placement (objectTypeRecords, objectGraphicRecords) validate and
  lay out the definitions and graphics and return their records without writing the
  16,244 and 35,689 bytes or their tables. tools/image-content.mjs writes them for
  tools. A placement probe found two more bytes the packed-run preparation fetches past
  a stream end: the object graphic byte 81:FFF2 and the first object type byte
  8A:883E. Both join assets/vm-original-bytes.json as contract ranges (94 bytes in 11
  runs); the original graphic word 8C:FFFE now reaches the product from that asset too.
  The tools writers accept these loader-written bytes only with the same value. The
  line ceiling falls to 75,479 and the address comment ceiling to 1,442. The loader
  now fills those bytes right after the fillers, because scene edits read them too.

- 2026-12-09, phase 4 step 444 (tilesets leave the image): tileset placement
  (tilesetRecords) validates and lays out the six tilesets and returns their block
  words and attributes without writing the 8,456 bytes or the two pointer tables;
  tools/image-content.mjs writes them. The palettes stay in the loader: a probe with
  them moved found seven palette bytes the packed-run preparation fetches past stream
  ends (81:FF1A, 84:FD0B, 84:FEEE, 85:EBC0, 86:FA31, 88:8598, 89:E04E), since the
  colour ranges sit right behind packed streams. The line ceiling falls to 75,465.

- 2026-12-09, phase 4 step 445 (sound and its driver leave the image): a placement
  probe over every remaining placement (a temporary loader copy whose image logs each
  read of a byte another stage wrote) found load-time readers only for the lookup
  tables (tile and stream encoders), room tile and LZ streams (packed-run preparation,
  scene edits), seven palette bytes, two portrait bytes (87:FFB4, 89:C1AA) and one
  filler byte. Runtime reads only the original bytes (originalOnly). Sound placement
  (soundRecords) therefore validates and encodes the data, block lists and directories
  without writing their 106,982 bytes; data chunks keep their source address. The
  loader keeps the driver bytes for the startup upload (spcDriverBytes) without
  writing them at 97:8000. tools/image-sound.mjs writes both for tools, with the
  offsets only the writer needs. The line ceiling falls to 75,415.

- 2026-12-09, phase 4 step 446 (dialog content leaves the image): dialog, portrait,
  topic and runner placement return their validated records (dialogRecords,
  portraitRecords, topicWords, runnerRecords) without writing the dialog records and
  table, the portraits, the topic table and the runner columns, equipment rows and
  attribute records. tools/image-dialogs.mjs writes them for tools; portrait records
  keep their stream address, and the dialog and runner writers encode the unchanged
  assets again. The portrait bytes 87:FFB4 and 89:C1AA, which packed-run preparation
  fetches past stream ends, join assets/vm-original-bytes.json as contract ranges (96
  bytes in 13 runs); the tools writers accept them and the runner record 80:9811 only
  with the same value. Portrait 0's stream pointer 81:FF7F is such a byte (a cutscene
  palette copy reads past its range into it), so the portrait edit test now edits
  portrait 1. The line ceiling falls to 75,366 and the ROM literal ceiling
  to 1,063.

- 2026-12-09, phase 4 step 447 (world tables leave the image): actor, kind, scene list
  and palette cycle placement return their validated records (actorRecords,
  kindRecords, sceneListRecords, paletteCycleRecords) without writing the actor and
  kind tables, the scene list runs or the palette cycle table. tools/image-world.mjs
  writes them; scene lists and palette cycles encode their bytes while validating, so
  their record functions hand each run to an optional emit callback that only the
  tools pass. The kind writer accepts the original bytes 8C:EFDA only with the same
  value. With an edited scene command table the lazy parser still reads list bytes from
  the image; in the product that exceptional path now reports rom_byte_absent, and its
  tests load the full image. The line ceiling falls to 75,336.

- 2026-12-09, phase 4 step 448 (texts, font and raw bytes leave the image): menu text,
  Matrix text and font placement return their validated records (menuTextRecords,
  matrixTextRecords, fontGlyphs) without writing the menu texts, the Matrix texts and
  list table or the 1,136 font bytes; tools/image-texts.mjs writes them. The raw bytes
  move whole to tools/image-raw.mjs, so the product no longer reads vm-raw.json; the
  tools writer accepts the original bytes the loader wrote (80:9906, 80:9A66,
  81:D694) only with the same value. The product loader now writes only room tile and
  LZ streams, palettes, fillers, the original bytes and the edits that read them; it
  has 31 stages. The line ceiling falls to 75,279 and the address comment ceiling to
  1,440.

- 2026-12-09, phase 4 step 449 (lookup tables leave the image): table placement
  (tableRecords) validates and encodes the lookup tables and the Matrix animation lists
  without writing them. The tile and stream encoders and the four edit kinds take the
  unpacker bit lengths from the loaded lz_bit_lengths record instead of reading 80:A033
  from the image. tools/image-tables.mjs writes the tables for tools; loaded-table tests
  that compare with image reads load the full image. The line ceiling falls to 75,276,
  the ROM literal ceiling to 1,057 and the address comment ceiling to 1,439.

- 2026-12-09, phase 4 step 450 (palettes and fillers leave the image): palette placement
  (paletteRecords) validates the colour ranges without writing them, and the filler
  module moves whole to tools/image-fillers.mjs; tools/image-world.mjs writes the
  palettes. A probe of packed-run preparation over the full image confirmed the bytes it
  fetches past stream ends in these ranges: seven palette bytes (81:FF1A, 84:FD0B,
  84:FEEE, 85:EBC0, 86:FA31, 88:8598, 89:E04E) and the filler byte 8A:FFFB. They join
  assets/vm-original-bytes.json as contract ranges (104 bytes in 21 runs); the tools
  writers accept them only with the same value. The loader has 30 stages and writes
  only room tile and LZ streams, the original bytes and the edits. The line ceiling falls
  to 75,229.

- 2026-12-09, phase 4 step 451 (streams leave the image): the loader keeps the room
  tile and LZ streams, the scene table and the original bytes in source bytes
  (src/data/source-bytes.mjs), segments sorted by CPU address with binary-search reads.
  Tile and LZ placement add segments, the four edit kinds read and replace bytes there,
  and packed-run preparation reads them. The product image now holds only the 104
  original bytes, read from the source bytes so asset edits stay authoritative
  (originalImage); the originalOnly option is gone. With keepSources the loader returns
  the source bytes, and tools/full-cartridge.mjs writes them and the room tile pointer
  table (tools/image-streams.mjs). The image helpers romWriter and placedReader and
  the image adapter imageSources move to tools/image-content.mjs. A placement that grows
  into a neighbour that is not a source now faults only in the tools image. The full
  tools image stays byte-identical (996,257 bytes). The line ceiling falls to 75,228.

- 2026-12-09, phase 4 step 452 (no cartridge image in the product): the loader returns
  the 104 original bytes as a Map by ROM offset (originalByteMap) instead of two 1 MB
  arrays, and VmMemory reads cartridge bytes from that Map when it is given one; any
  other cartridge read still reports rom_byte_absent. The page passes the Map to the
  worker by structured clone instead of transferring the image and its present map.
  tools/full-cartridge.mjs builds its own image from the source bytes and the tools
  writers, and tools/cartridge-harness.mjs derives the product view with the same
  function. The shipped loader thus builds no cartridge address image. The line count
  stays at 75,228.

- 2026-12-09, phase 4 steps 461 to 464 (list and stream references): the room list
  cursors hold list indices (461); published unpacking results (462) and the window map
  source (463) hold stream indices, so the language A1 and snapshot A2 tokens stay
  internal run keys. Step 464: a reference codec whose swaps undo themselves (9 of the
  11 loaded codecs; the picture codecs keep two maps) keeps one map for both
  directions. Resource review against c969d45, three fresh-process runs each
  (tools/content-benchmark.mjs): serialized worker content 4,456,897 to 4,477,808
  bytes (the list and stream codecs add 110 KB, the shared maps save 91 KB), median
  asset load 208.2 to 175.5 ms and worker clone 98.5 to 93.4 ms; content microqueries
  stay within noise. These samples do not establish a frame-rate or overall CPU gain.
  The line ceiling falls to 75,212.
- 2026-12-09, phase 4 step 466 (sound directory reference): the sound directory pointer
  (7E:008C to 008E) holds the index from 1 of the loaded directory that
  loadSoundDirectory chose, with the directory's original bank in its bank byte. The
  music and sample loaders index gameContent.soundDirectories directly; the search by
  address and the byte-wise pointer writer are deleted. No path reads bytes through
  the pointer, so no exceptional decoding remains. Golden traces re-recorded without
  --accept: only state hashes change. The line ceiling falls to 75,202.
- 2026-12-09, phase 4 step 467 (no published driver source): the IPL upload kept the
  driver's original address (97:8000) in direct page 89 to 8B. Those bytes are
  STATE_SCRATCH (the scratch probe of step 281 proved them written before read in every
  frame) and no service reads them, so uploadToApu takes only the bytes and the ARAM
  address; the source parameter, the joined scratch word writer in the sound state and
  the address constant are deleted. The scratch slot layout keeps the bytes. Golden
  traces unchanged. The line ceiling falls to 75,187.
- 2026-12-09, phase 4 step 468 (scene object list cursor): with the scene's loaded
  content the object list cursor (direct page 77 to 79, sceneObjects) holds the list
  index from 1; addObjectBoxes takes the loaded list by index and advances the cursor by
  one list. A scene without loaded content keeps the address in the unpacked record at
  7F:DA14 and its byte reads. The WRAM address token of each loaded list and the search
  over them are deleted. tools/scene-geometry-decoded-content.test.mjs projects the
  final index (3) to the record's end and still matches the byte path for every scene.
  Golden traces re-recorded without --accept: only state hashes change. The line
  ceiling falls to 75,184.
- 2026-12-09, phase 4 step 474 (no member record cursor): the status screen, party
  status, karma menu and spell menu published the member record cursor (direct page F9
  to FB) as the record's long address plus the read position, but every value they show
  comes from named runner stats and no service reads the cursor any longer. The cursor
  writers, the record position, the service pointer fields and their layout entries
  are deleted; the bytes stay unowned and unwritten. The spell menu keeps the record's
  skill and spell addresses as level references. Golden traces re-recorded without
  --accept: only the state bytes F9 to FB change. The line ceiling falls to 75,300.
- 2026-12-09, phase 4 step 475 (portrait pointer): the portrait record pointer (direct
  page F6 to F8) holds the loaded portrait's index from 1, with the record's original
  bank in its bank byte. The NMI's palette upload takes the colours of that loaded
  portrait; a value past the loaded portraits is an original record address, whose
  colours follow 3 bytes after it, as before. The pointer is still read after the tile
  transfer starts. Golden traces re-recorded without --accept: only the state bytes F6
  and F7 change. The line count stays at 75,300.
- 2026-12-09, phase 4 step 476 (Matrix text cursor): the published text pointer (direct
  page 34 to 36) holds a loaded Matrix text's index from 1 above a 10-bit position, in the
  text's bank (src/content/matrix.mjs, matrixTextCursor and matrixTextAddress). A cursor
  at a text's end names the next text's start; the last text's end stays in the last
  text. Any other cursor, such as the IC count text in WRAM, keeps its address, so the
  16-bit wrap within its bank is unchanged. Starting, advancing and parking an edited
  text after its original terminator go through the cursor; text words are still read
  by address. The upper word at 35 keeps its frame-scratch aliases (step 265): the
  scratch probe finds frame state there only while a text is typed. The queue entries
  keep their addresses. Golden traces: only the matrix trace's state bytes 34 and 35
  change; re-recorded without --accept. The line ceiling rises by 24 to 75,324 by user
  decision 2026-12-09.
- 2026-12-09, phase 4 step 477 (Matrix text queue cursors): each entry of the Matrix
  text ring (7E:1714, eight entries) holds the same cursor as the text pointer: a loaded
  text's index from 1 above its 10-bit position, beside the unchanged bank word. Starting
  a text copies the entry's cursor into the pointer; the address conversion at the start
  is deleted. matrixTextCursor now ignores the bits above the bank: a message list's bank
  word carries the list's next byte in its upper half, which in step 476 made list texts
  keep their address cursor. Edits still follow the queued address. Damaged ring offsets
  keep their word aliases over the neighbouring owners. Golden traces: only the matrix
  trace's state bytes change; re-recorded without --accept. The line count stays 75,324.
- 2026-12-09, phase 4 step 478 (text references): the printer and width arguments, the
  menu text lists in work memory (member, action, spell and choice lists, the spell list
  header) and the notice text hold text references: a loaded text's index from 1 through
  the shared reference codec over the 1,603 original text ids (gameContent.textReferences,
  src/content/texts.mjs). The loader keeps the decoded pairs as an array
  (gameContent.texts); the id-keyed pair map is deleted and the printer indexes the array.
  A reference that names no loaded text decodes to its original id: a port text or the
  encoded bits at that address, as before. Content records, languages, text edits and
  native constants keep original ids; their queries (kind and runner names, text numbers,
  spell level and status menu names) and the native sites encode them, and prepared menu
  definitions, dialog menu items and topic names hold references. Lists read from tables
  or the port bank hold original ids and are encoded as they are read. The saved spell
  name keeps the original id (decoded on selection, encoded when shown), so .srm files are
  unchanged. Golden traces alley, badge, bed, game-over and spell re-recorded without
  --accept: only state bytes change. The line ceiling rises by 69 to 75,393 for the native
  encoding sites (user permission 2026-12-09).
- 2026-12-09, phase 4 step 479 (no stream token banks): translated and edited packed
  streams are selected by their English stream instead of the token addresses A1:8000
  (language) and A2:8000 (edit snapshot). buildLanguage keeps its prepared runs in a map
  keyed by the English address; beginPackedTextEdit pins the three plans of its domain by
  English address (snapshot.plans); translatedStreamPlan (src/data/language.mjs) returns
  the pinned, translated or no replacement, with the shared credits graphics English
  outside their snapshot as before. The unpacker runs the replacement plan for the English
  source; a replacement asked for another length fails with rom_byte_absent, as the
  unreadable token bank did. LANGUAGE_BANK, PACKED_TEXT_BANK, languageStreamSource,
  languageStream and memory.languagePackedStreams are deleted; the raw comparisons in
  tools/ keep the two layouts at tools-only addresses (tools/packed-layouts.mjs). Golden
  traces unchanged. The line ceiling falls to 75,385.
- 2026-12-09, phase 4 step 480 (frame callback references): the published NMI callback
  (direct page 6E to 70) holds its frame job's index from 1 in the original callback's
  bank, through the shared reference codec over the ten named frame jobs
  (src/content/frame-callbacks.mjs, FRAME_CALLBACKS). setNmiCallback and the scene list's
  callback command encode the installed address; the scene list still reads the offset
  before the bank word and writes the offset first. The frame job dispatch, the instant
  text gate and the Matrix gating of the play options compare the published reference;
  the job map keyed by code address is replaced by one keyed by reference. An unknown
  callback keeps its value and still stops with live_frame_callback_frontier. Golden
  traces re-recorded without --accept: only state bytes change. The line ceiling rises by
  30 to 75,415 (user permission 2026-12-09).
- 2026-12-09, phase 4 step 481 (Matrix text words by cursor): typing reads the code word
  at the published cursor from the loaded text's codes by index and position
  (matrixCursorWord) and steps the cursor within the text (matrixNextCursor); only a word
  across a text's end, a step past it and cursors outside the loaded texts (the IC count
  text) take the address path as before. The address getter of the text window state and
  matrixTextWord are deleted. Microbenchmark (tools-free script over all 2,169 codes, 200
  rounds, three runs): reading and stepping every code took 39.4 to 42.5 ms through the
  per-byte text search and 8.0 to 10.3 ms through the cursor; this describes the query,
  not browser FPS. Golden traces unchanged. The line ceiling rises by 24 to 75,439 (user
  permission 2026-12-09).
- 2026-12-09, phase 4 step 482 (no runner resource cursor): restoring the runners and
  raising a member's state count or magic published the runner record's long address (or
  twice the magic attribute over its word) at direct page 6B to 6D, but nothing reads those
  bytes. The writes, the resource pointer, bank and doubled-magic fields and their service
  words are deleted; restoreRunners returns only the doubled magic byte that lands in the
  action window's low byte (68), and the raises return only their maximum, which stays the
  caller's argument. Exceptional rows still read their record bytes for the maximum.
  Golden traces unchanged (the bytes lie in a scratch run). The line ceiling falls to
  75,404.
- 2026-12-09, phase 4 step 483 (runner record references): the runner record pointer that
  the Strength lookup (80:D02F) and the Matrix entry publish at direct page A2 to A4 holds
  the runner's index from 1 in its record's bank, through a shared reference codec over
  the loaded runners' record addresses (gameContent.runnerReferences,
  src/content/runner-records.mjs). The Matrix entry takes the decker's computer skill from
  the runner's named stats; a missing row's table alias keeps its address and its record
  byte read. Golden traces unchanged (the words lie in scratch runs; the Matrix entry's are
  its own service words). The line ceiling rises by 28 to 75,432 (user permission
  2026-12-09).
- 2026-12-09, phase 4 step 484 (Matrix message lists by cursor): the loader names each
  message list entry's text by its cursor (the text's index from 1, position 0;
  MATRIX_POSITION_BITS in src/data/matrix-texts.mjs) beside the bank word with the list's
  next byte. queueSystemMessages queues those cursors directly; queueText converts a long
  address once and both share queueCursor, which captures edits by the text's address.
  An index past the lists still reads the words there in the original order and names
  each address by its cursor. The image placement in tools writes the addresses back.
  Golden traces unchanged (the queue already held cursors since step 477). The line
  ceiling rises by 13 to 75,445 (user permission 2026-12-09).
- 2026-12-09, phase 4 step 485 (named Matrix texts): the Matrix natives queue their
  fourteen fixed texts by name (MATRIX_TEXT in src/data/matrix-texts.mjs, each text's index
  from 1 in the validated layout) through queueMatrixText, which queues the text's cursor
  with the texts' bank; the twelve ROM address constants of matrix-world.mjs and the two
  of matrix-scene.mjs are deleted. The IC count text in work RAM still queues by address.
  tools/matrix-content.test.mjs pins each name to the original address. Golden traces
  unchanged. ROM literals fall from 1,054 to 1,033; the line ceiling rises by 10 to 75,455
  (user permission 2026-12-09).
- 2026-12-09, phase 4 step 486 (named native texts): the 45 texts the natives print (menu
  labels and marks, actions, status, karma and party labels, notices) are named text
  references in src/data/native-texts.mjs (NATIVE_TEXT, each text's index from 1 in the
  validated text layout); tools/native-texts.test.mjs pins each name to its original id.
  The native sites use the names directly, so their original id constants and the
  textReference calls of step 478 are deleted. The port bank's save list keeps its
  original ids (it is read as a table list and encoded), the port texts are still encoded
  by id, and the saved selected spell name keeps the original id of "none". Golden traces
  unchanged. The line ceiling rises by 15 to 75,470 (user permission 2026-12-09).
- 2026-12-09, phase 4 text-content group closed: published text references (steps 476 to
  479, 481, 484 to 486) leave no original text id or token address in regular published
  state. The remaining original ids are the documented boundaries in PROJECT-STATUS.json
  (content records, languages and edits, the port bank, the saved spell name, the IC count
  text in work RAM).
- 2026-12-11, phase 4 closed: room-content, scene-content and graphics-content close
  after an inventory of the address words left in their areas. Room tile and scene
  streams already publish stream indices through the unpacking source (step 462; the
  1536 fixed-length room tile streams are in the same codec). The animation picture
  cursors (direct page 11 to 13, 35 to 37, 3E to 43) and the sprite pass picture words
  lie in STATE_SCRATCH (steps 257 and 281), so they are call-local work, not published
  state; object picture words already hold picture references. What remains are transfer
  sources: queued VRAM upload records, the palette cycle colour table and request
  pointers, NMI portrait and window uploads, camera map uploads and the ending palette
  copy into 81:FF40. By user decision (2026-12-11) these move to phase 5 as presentation
  work instead of further phase 4 blocks. The boundaries are listed per group in
  PROJECT-STATUS.json. All eight phase 4 groups are complete; no code changed.
- 2026-12-11, phase 5 step 487 (frame-jobs, video sites): the video interface calls no
  longer pass original instruction sites. PictureVideo ignored them (only sendOamBuffer
  still named the parameter); the site tables of the game NMI jobs, the game screen, the
  dialog screen, the portrait window and the portrait tiles are deleted. A scan of every
  PictureVideo call against its parameter count finds no surplus argument left. Hardware
  port sites stay: the device model tells the joypad latch and beam counter reads apart
  by them, and system registers belong to the system group after phase 6. Golden traces
  unchanged. ROM literals fall from 1,033 to 952 and the line ceiling to 75,305.
- 2026-12-11, phase 5 step 488 (frame-jobs, one text upload job): the game screen kept
  its own copy of the text upload job 81:A9E1 (runTextUploads), reading back through a
  DMA part list and a separate latch read on the hardware port. Its only caller, the
  font upload, clears every request except the window map right before, so the
  read-back branch never ran there. The copy and its unit test are deleted; the font
  upload calls the NMI job clearTextTiles, whose read-back latches inside the picture
  back end. Golden traces unchanged. The line ceiling falls to 75,258.
- 2026-12-11, phase 5 step 489 (frame-jobs, uploads in the platform layer): the upload
  jobs of the game NMI move from src/game/game-nmi.mjs to src/platform/frame-uploads.mjs:
  the palette sources in banks 8C and 8D, the cycle table bank, the VRAM upload records,
  the portrait characters and colours, the glove pictures and sprite, the text tile
  clear, window map, text mask and read-back, and the OAM buffer. Each reads its request
  from the frame job state, sends it through the video interface and acknowledges it.
  game-nmi.mjs keeps the handler's order, the map edge job, the joypad read, the
  brightness fade and the screen shadows. Golden traces unchanged. ROM literals outside
  the platform fall to 945; the line ceiling to 75,253.
- 2026-12-11, phase 5 step 490 (frame-jobs, game screen set-up in the platform layer):
  the SNES set-up of the game screen moves from src/game/game-screen.mjs to
  src/platform/game-screen-video.mjs: mode 1 with its map and character bases, the map
  edge, palette, VRAM record and OAM channels, the OAM fill from 81:A7FB, the font and
  its colours with the text transfer channels and colour math, the window style tiles
  and colours, and the unscrolled text layer. game-screen.mjs keeps the glove, camera,
  palette, object slot, window and music state. The move added module overhead, so the
  user decided that the line ratchet leaves src/platform/ out, as decision 6 intended:
  74,253 lines remain outside it and tools/agnostic-counts.mjs reports the platform's
  1,039 lines apart. Golden traces unchanged. ROM literals outside the platform fall to 941.
- 2026-12-11, phase 5 step 491 (frame-jobs, scene screen uploads in the platform layer):
  src/platform/scene-screen-video.mjs takes the video reset of the scene start (default
  registers, VRAM cleared from the zero byte 81:EE4E, the scene sprites into the OAM, the
  colours from 16 on in the clear colour), the packed pictures of the scene command lists
  (DMA on channel 0 from the scene list buffer) and the composed scene tiles of the room
  load (VRAM word address 1000, two plane pairs per 4-bit character; Book I PDF 197, A-2).
  The game screen's H-DMA stop joins setUpGameLayers. src/system/nmi.mjs,
  src/system/scene-list.mjs and src/game/scene-tiles.mjs keep the order, the sprite hiding,
  the command decoding (fields read in list order) and the tile cache. Golden traces
  unchanged. ROM literals outside the platform fall to 940; the line ceiling to 74,228.
- 2026-12-11, phase 5 step 492 (frame-jobs, title uploads in the platform layer):
  src/platform/title-video.mjs takes the title's frame uploads: the prologue map to VRAM
  word 1000 with the text layer scroll set between the channel's set-up and its start,
  the title sprite buffer into the OAM, the 800-byte pan and scroll maps from bank 7E and
  the 96 scroll colours to CGRAM from colour 16, all by DMA on channel 0.
  src/frontend/title.mjs keeps the positions, speeds, upload tables, layers and the
  H-DMA stops (screen-setups group). Golden traces unchanged. The line ceiling falls to
  74,192.
- 2026-12-11, phase 5 step 493 (frame-jobs, start menu uploads in the platform layer):
  src/platform/start-menu-video.mjs takes the start menu's frame uploads: the menu sprite
  buffer into the OAM, the menu map to VRAM word 800, the menu palette to CGRAM from
  colour 0 and the ten animated title stripes from bank 7F to the VRAM words of the menu
  table, all by DMA on channel 0. src/frontend/start-menu.mjs keeps the frame counter,
  the animation steps and their sources, the menu text and the layers. Golden traces
  unchanged. The line ceiling falls to 74,154.
- 2026-12-11, phase 5 step 494 (frame-jobs, Matrix video writes in the platform layer):
  src/platform/matrix-video.mjs takes the Matrix scene's video memory writes: the sprite
  buffer into the OAM, the text layer (BG3 map at VRAM word 0800) cleared by DMA from the
  fixed word 81:B258, the text row 232 lines below the text scroll cleared each frame,
  and single map words for the map tiles and the text cursor. src/matrix/ keeps the
  scrolls, colours, text cursor positions, the map tile encoding and the VRAM copy queue
  (src/platform/matrix-transfers.mjs). Golden traces unchanged. ROM literals outside the
  platform fall to 939; the line ceiling to 74,132.
- 2026-12-11, phase 5 step 495 (frame-jobs, palette cycle steps as colour positions):
  a loaded palette cycle record's colours field is now a position in the cycles'
  colours, counted in bytes from 1 over all records (src/data/palette-cycles.mjs). The
  cycle slots and the step request (paletteRequestPointer) therefore hold that position
  instead of the colour words' offset in bank 8B; paletteCycleSource in
  src/platform/frame-uploads.mjs resolves it to the colour range's token for the step
  transfer, and a position outside the loaded colours stops at the frontier
  palette_cycle_step_open. Without loaded records the record word path is unchanged.
  Golden traces alley, badge and game-over re-recorded without --accept: only state bytes
  (the cycle slot tables and the request word) change. The geometry and cycle content
  tests project the position back to the original word. The line ceiling falls to 74,129.
- 2026-12-11, phase 5: frame-jobs closed by user decision after step 495. No game module
  calls setUpDma, copyWramToVram or readVramToWram; the remaining transfer calls are the
  H-DMA set-ups of the cutscenes, the intro and the title, which move to screen-setups.
  Portrait requests already carry the loaded portrait index (src/platform/portrait-tiles.mjs).
  The bank and offset words of the object tile upload records move to sprites, together
  with the tile slot uploads.
- 2026-12-11, phase 5 step 496 (sprites, first block: sprite entries in the platform
  layer): src/platform/sprite-entries.mjs takes the OAM form of the object pass's sprite
  entries: the low table entry (X, the line above the top, character name, attributes
  with the picture cell's flips, palette slot and priority), the wall sprites' name and
  attribute bytes from their tile word, the end of the list, the step to the next entry
  and the high table's X bit 8 and small size through the loaded patterns (Book I PDF
  198, A-3). src/game/object-sprites.mjs keeps the projection, the wall walk, the
  occlusion grids and the order of the writes. Group decision: the object tile slots
  (the per-object slot chains and the free list) stay game state, because a full free
  list holds an object's picture change and so changes play timing; the VRAM word of a
  slot (motion_offsets) and the upload records stay platform encoding. Golden traces
  unchanged. The line ceiling falls to 74,108.
- 2026-12-11, phase 5 step 497 (sprites, Matrix and intro sprite entries in the platform
  layer): src/platform/matrix-video.mjs takes the Matrix sprite entries (the cleared high
  table, the three overlapping word writes of X, Y and picture word, X bit 8 through the
  oamXBits pattern in the first high table word, the hidden entries up to the word
  wrap); the new src/platform/intro-sprites.mjs takes the intro and title objects' OAM
  copy, their grid sprite entries (name word, X bit 8 at the offset's low byte, column
  and top line, the intro_oam_frontier stop) and the hidden entries.
  src/matrix/matrix-world.mjs and src/intro/intro-objects.mjs keep positions, animation,
  visibility and the grid walk. Golden traces unchanged. The line ceiling falls to 74,064.
- 2026-12-11, phase 5 step 498 (sprites, cutscene, scene start and menu sprites in the
  platform layer): the new src/platform/cutscene-sprites.mjs takes the cutscene sprite
  buffer's OAM copy, the scene's two large sprites (position word and picture word per
  part) and the portrait sprite (OAM entry 7, character 08 with priority 3); the scene
  start's sprite hiding (81:EDB6, X FF and Y F0 with a cleared high table) moves from
  src/system/nmi.mjs to src/platform/scene-screen-video.mjs as hideSceneSprites; the
  start menu's OBJSEL (size 1 with name base 3; Book I PDF 115, 2-27-1) moves to
  src/platform/start-menu-video.mjs. Golden traces unchanged. The line ceiling falls to
  74,048.
- 2026-12-11, phase 5 step 499 (sprites, neutral sprite list): src/state/sprites.mjs holds
  the 128 sprites in neutral fields (screen column 0-511, top line, picture 0-511 over
  both character tables, palette, priority, horizontal and vertical flip, large size);
  a top line of F1 hides a sprite. The new src/platform/oam-sprites.mjs holds the OAM
  form (Book I PDF 198, A-3): the old buffer 7E:3D08-3F27 stays a registered owner whose
  bytes encode and decode the neutral fields, so legacy byte writers (the dialog
  portrait entries) and the diagnostic projection see the same bytes; tools/to-wram.mjs
  takes project and restore hooks for such owners. src/platform/sprite-entries.mjs
  writes the list through that form, the sprite pass (src/state/sprite-pass.mjs)
  resets sizes and hides entries in neutral fields, and the picture back end encodes
  the list at the OAM job (writeOamFields). Golden traces unchanged; live benchmark
  1.115 to 1.126 ms per NMI in total, the VM share 0.159 to 0.156 (noise). The line
  ceiling falls to 74,021.
- 2026-12-11, phase 5 step 500 (sprites, neutral priorities): src/game/object-sprites.mjs
  writes the part priorities 2 (in front of the walls) and 3 (covered) into the
  occlusion masks instead of the attribute bits 20 and 30; setPartSpriteTile in
  src/platform/sprite-entries.mjs shifts them into the attribute byte. The intro and
  title objects (src/intro/intro-objects.mjs) pass a look of palette and priority;
  setIntroGridSprite in src/platform/intro-sprites.mjs adds its bits to the character
  as the original adds the attribute word (the intro characters stay below 200, so
  adding equals the original OR). No game module imports an OAM_PRIORITY constant now.
  The glove sprite needs no block: the game keeps glove kind and position, and only
  uploadGlove in src/platform/frame-uploads.mjs writes OAM entry 0. All ten golden
  traces re-recorded without --accept: only state bytes change (the mask values and the
  priority word on the text pointer alias at 7E:0035). The line ceiling falls to
  74,020.
- 2026-12-11, phase 5 step 501 (sprites, object tile upload records as content
  references): queueTileUploads in src/platform/object-tile-uploads.mjs queues per tile
  half the object character number (the bank above 8E times 400 plus the source offset
  over 40, from the picture record's tile word or a decoded tile pair) and the tile slot
  position (the slot plus 10 for the lower half) instead of the source bank, the source
  offset and the slot's VRAM word. At the NMI, uploadVramRecords in
  src/platform/frame-uploads.mjs resolves the character to its long source address and
  the position to its word in motion_offsets. The bank list of the records is no longer
  written. A damaged slot position now stops at the NMI instead of at the queue; the
  regular path reads the same table words. All ten golden traces re-recorded without
  --accept: only state bytes change (the record lists). The line ceiling stays 74,020.
- 2026-12-11, phase 5 step 502 (sprites, title objects in the platform layer): the copy
  of the four title objects' OAM entries from the menu table (frontend_oam) and their
  high table bits 10 (81:E57E; Book I PDF 198, A-3) move from showTitleObjects in
  src/frontend/start-menu.mjs to setTitleSprites in src/platform/start-menu-video.mjs;
  the start menu state (src/state/start-menu.mjs) drops writeSpriteByte and
  setSpriteSizes. The front end sprite buffer in the object table's storage stays
  OAM-shaped: its producers are all platform modules now (intro, title, menu, cutscene,
  Matrix and scene start sprites). Golden traces unchanged. The line ceiling falls to
  74,012.
- 2026-12-11, phase 5 step 503 (sprites, the front end sprite list; user decision
  2026-12-11): the front end sprite buffer (title, start menu, intro, cutscenes, Matrix and
  scene start) was 544 OAM bytes in the object table's storage at 7E:0F1E. It becomes a
  second neutral list, frontendSprites in src/state/sprites.mjs, with the fields of the
  game's list. The accessors by OAM byte offset (frontendSpriteByte and Word, their
  setters, clearFrontendSpriteSizes) move from src/state/objects.mjs to
  src/platform/oam-sprites.mjs and encode into the list; sendFrontendSprites sends it
  with PictureVideo.copySpritesToOam, which leaves the OAM address and DMA channel 0 as
  the 544-byte transfer from 7E:0F1E did. copyToOam is removed. The object fields under
  the old buffer are no longer overwritten by front end sprites, and the list is not part
  of the projected game state (its content reaches the video hash with every transfer).
  Golden traces: alley, badge, bed, new-game and spell re-recorded without --accept
  (state bytes only). attract, matrix, cutscenes, intro and game-over re-recorded with
  --accept: their OAM bytes differ only in the name and attribute bytes of hidden
  sprites (Y F0), which held object table leftovers and now hold those of earlier front
  end sprites. A full replay of the five against the old traces found the picture,
  audio and SRAM hashes identical in every frame and the inputs (pads, pokes, counter
  bytes) unchanged. Live benchmark 1.200 to 1.203 ms per NMI (noise). The line ceiling
  falls to 73,996.
- 2026-12-11, phase 5 step 504 (sprites, entries by index; group closed): the object
  pass (src/game/object-sprites.mjs, sprite-list.mjs) keeps the index of the next sprite
  in its direct page word 84 (spriteIndex) instead of the OAM byte offset; sprite 0 stays
  reserved for the glove. It passes the palette slot number (the upload list offset over 2) instead of the offset's low byte; setPartSpriteTile in
  src/platform/sprite-entries.mjs shifts the number back into the attribute byte, so a
  slot past 7 still reaches the priority bits as in the original. The sprite pass
  (src/state/sprite-pass.mjs) hides the sprites from the index on; the original's jump
  target into its unrolled hide sequence (word 7E:000E) is no longer computed or
  written. All ten golden traces re-recorded without --accept: only state bytes change.
  The line ceiling falls to 73,986. The sprites group is closed (closure in
  docs/PROJECT-STATUS.json); tile-layers follows.
- 2026-12-11, phase 5 step 505 (tile-layers, camera map edges by map column and row): the
  camera (src/game/camera-scroll.mjs) stores the layer map column or row (0-31) a new
  edge fills (MAP_COLUMN_TILE at 7E:0CCC, MAP_ROW_TILE at 7E:0CD2) instead of the BG1 and
  BG2 VRAM word addresses; uploadMapEdges in src/platform/map-edges.mjs derives them from
  the game screen's map bases (7000 and 7400, exported by
  src/platform/game-screen-video.mjs): a column at its word in map row 0, a row at 32
  words per row. The BG2 address words (7E:0CCE, 0CD4) are no longer written. Transfer
  order and DMA parameters are unchanged. All ten golden traces re-recorded without
  --accept: only state bytes change. The line ceiling falls to 73,973.
- 2026-12-11, phase 5 step 506 (tile-layers, title layers by name): the title
  (src/frontend/title.mjs) names its layers front, middle and back and calls
  src/platform/title-video.mjs to show the picture at a view line (showTitlePicture,
  setTitlePictureView), to show the front layer alone, to start and end the blend and to
  scroll the layers across (scrollTitleAcross) and down (scrollTitleDown). The platform
  maps them to BG1, BG2 and BG3 and holds the picture's character bases (3 and 1), the
  main and sub screen layers and the blend's colour math. The game keeps the positions,
  the parallax shifts and the view lines. Golden traces unchanged. The line ceiling
  falls to 73,954.
- 2026-12-11, phase 5 step 507 (tile-layers, cutscene layers by name): the new
  src/platform/cutscene-layers.mjs maps the cutscene's near, far and text layers to BG1,
  BG2 and BG3 and holds their map addresses (picture map at VRAM word 0000, text map at
  0800). The cutscenes call it to scroll the far layer across and the near layer down
  (scrollCutsceneLayers), to set the far layer's line (setCutsceneFarLine), to show the
  mirrored picture (showMirroredCutscenePicture: the row halves swap with the map word's
  H flip), and to clear and show the text layer (clearCutsceneText with the blank
  priority tile, sendCutsceneText). The scroll values, the mirror decision and the
  credits text stay in src/cutscene/. The per-line H-DMA programs (main layers, far
  layer line scroll) stay for screen-setups. Golden traces unchanged. The line ceiling
  falls to 73,905.
- 2026-12-11, phase 5 step 508 (tile-layers, Matrix and start menu layers by name):
  src/platform/matrix-video.mjs maps the Matrix near, far and text layers to BG1, BG2
  and BG3 and holds the near and far map addresses (VRAM words 2000 and 2400). The
  Matrix scene shows its layers (showMatrixLayers), the Matrix screen with the text
  layer added from the sub screen (showMatrixScreen), scrolls the three layers
  (scrollMatrixLayers) and shows a map on the near or far layer by column and row
  (setMatrixLayerTile); uploadMap takes the layer name instead of a VRAM word. The start
  menu shows its title layers with or without sprites through showMenuTitleLayers in
  src/platform/start-menu-video.mjs. The Matrix map edits still queue the near map's
  VRAM word (MATRIX_MAP_VRAM, now private to src/matrix/matrix-world.mjs) and the text
  cursor keeps its VRAM word; both follow with the map edits and the text layers. The
  fades' colour math stays for palettes-and-effects. Golden traces unchanged. The line
  ceiling falls to 73,891.
- 2026-12-11, phase 5 step 509 (tile-layers, Matrix layer copies by position): the Matrix
  copy queue (src/platform/matrix-transfers.mjs) records per copy the byte count, the layer
  (near, far or text), the source buffer as an offset in the Matrix bank and the word
  position in the layer's map (row times 32 plus column), in the original eight-byte record
  spacing. The VMAINC and bank bytes are no longer written. At the NMI sendVramCopies
  resolves the layer's map base (src/platform/matrix-video.mjs: near 2000, far 2400, text
  0800; matrixLayerWord adds with the word wrap of the original sum) and the long source
  address, and copies with the increment after the high byte (VMAINC, Book I PDF 120,
  2-27-6; unchanged). Map edits call queueMapEdit with the edit ring slot, the near map
  position and the Matrix map word; the platform writes its BG map word
  (matrixTileEntry, moved from tilemapEntry in src/matrix/matrix-world.mjs) into the ring.
  uploadMap passes map words to setMatrixLayerTile, which encodes them. The text cursor
  (state.textCursor and textCursorShown) is a text layer position: home 2 instead of 0802;
  new lines, the back step and its word wrap give the same VRAM words. The gauges target
  positions 06C1 and 0701. setMatrixMapWord becomes setMatrixTextTile. A map edit position
  is the persona tile's row OR column plus the tile step, then added to the base; the
  original ORed the base in, which differs only for objects at y 1000 (4,096 pixels) or
  more, far outside every Matrix map (512 pixels). Golden trace matrix re-recorded
  without --accept: only state bytes change; the other nine are unchanged. The line
  ceiling falls to 73,869.
- 2026-12-11, phase 5 step 510 (tile-layers, game screen layers by name): the game screen
  (src/game/game-screen.mjs) shows its near and far map layers with the sprites
  (showGameLayers, after the screen set-up) and its text layer (showGameTextLayer, with
  the font) through src/platform/game-screen-video.mjs, which ORs BG1, BG2 and OBJ or BG3
  into the main layer shadow the game NMI copies to the main screen designation. The
  game screen no longer imports layer masks. Golden traces unchanged. The line ceiling
  falls to 73,863.
- 2026-12-11, tile-layers closed after step 510. The scene layer maps keep their map
  word format (tile stack number, palette, priority, flips): that is the neutral tile map
  of the scene composition, with the composed stacks as its tile set. The title map
  uploads move to screen-setups: their targets follow the title scene list's register
  state (81:F6EF: BG1SC 01, BG2SC 09, BG3SC 11) and include character uploads. The
  register resets in src/system/main-reset.mjs stay with the system start.
- 2026-12-11, phase 5 step 511 (text-and-windows, text tiles by number): the window open
  (src/game/window-open.mjs) requests the clear of its text tiles from the first tile's
  number (the window map word without priority bit), and the text drawing
  (src/game/text-draw.mjs) names the cursor's text tile for the mask upload and its read
  back (the map word without priority and flip bits). The fields at 7E:020A and 020E are
  now clearTile and bufferTile (TEXT_CLEAR_TILE, TEXT_BUFFER_TILE). At the NMI
  clearTextTiles (src/platform/frame-uploads.mjs) resolves them with textTileWord
  (src/platform/game-screen-video.mjs: BG3 character base 5000 plus 8 words per 2-bit
  tile, wrapped in the word); a clear chunk of 1400 bytes moves on by 140 tiles. The
  original window open added 4FFF and the priority bit's carry instead of 5000; both
  agree for every allocated window tile (2027 to 23FF, so the priority bit is always set).
  Golden traces alley, badge, bed, game-over, matrix, new-game and spell re-recorded
  without --accept: only state bytes change; the others are unchanged. The line ceiling
  falls to 73,861.
- 2026-12-11, phase 5 step 512 (text-and-windows, window and state bar arithmetic): the
  window open (src/game/window-open.mjs) counts a window's text tiles as text columns
  times the rows byte taken as signed, the low word of the product, as the original's
  PPU multiplier (M7A, M7B, MPYL) gave it. The window text cursor and decimal digits
  (src/game/window-text.mjs), the text drawing's line and column of the cursor
  (src/game/text-draw.mjs) and the state bar's segments and remainders
  (src/game/state-bar.mjs) multiply and divide in plain arithmetic instead of the CPU's
  multiplier and divider (WRMPYA, WRMPYB, WRDIVL, WRDIVB, RDDIVL, RDMPYL).
  src/system/word-division.mjs keeps the zero divisor rule of the arithmetic unit in
  src/vm/memory.mjs (quotient FFFF, remainder the dividend); tools/word-division.test.mjs
  compares both. The state bar still reads the maximum again after drawing the frame, so
  a 65536-column frame that overwrites it keeps its effect. The device sites of these
  accesses (39 ROM literals) and four hardware imports leave src/; the multiplier
  results are no longer left behind, and no later reader depends on them (golden traces
  unchanged). The line ceiling falls to 73,798.
- 2026-12-11, phase 5 step 513 (text-and-windows, state bar cells by name): Jake's state
  bar (src/game/state-bar.mjs) draws named cells: the right cap at column 30, segments
  from column 29 to the left, the left end (with or without a partial segment), empty
  segments above the value in the middle row and the partial segment by its table entry.
  src/platform/state-bar-tiles.mjs encodes them as BG3 map words (font tile, palette 3,
  priority; the bottom row mirrors the top row vertically, the cap mirrors the left end
  horizontally; Book I PDF 205, A-10) and writes them into the window map buffer at map
  rows 1 to 3. The column offset from column 19 still wraps in its word, so a frame of
  65536 segments runs into bank 7F as before. The state bar state no longer writes map
  words. Golden traces unchanged. The line ceiling falls to 73,781.
- 2026-12-11, phase 5 step 514 (text-and-windows, window frames by name): window drawing
  (src/game/window-list.mjs) names its frame pieces (corners, top, bottom and side edges)
  and text cells and places them by window map cell (row times 32 plus column) instead of
  writing BG3 map words at byte offsets. The window record keeps its first map cell
  (mapCell, the field at mapOffsets) and the drawing's row start (scratch slot C3) is a
  cell; both wrap at 15 bits, as the original's byte offsets wrapped in their word. The
  new src/platform/window-map.mjs encodes the frame pieces (font tiles 1 to 3, priority,
  mirrored on the right and bottom; Book I PDF 205, A-10), writes the cells and loads the
  window map from the style's stream with the tile bias 2017 and its carry (81:A9B2), moved
  from src/game/game-screen.mjs. The window screen and drawing states no longer access
  map words. Golden traces alley, badge, bed, game-over, matrix, new-game and spell
  re-recorded without --accept (state only: the map cell and the row start); the others
  are unchanged. The line ceiling falls to 73,769.
- 2026-12-11, phase 5 step 515 (text-and-windows, window text tiles as numbers): the
  window manager's next tile and each window's first, initial and cursor tile are text
  tile numbers (27 to 3FF, after the font and the style's tiles) instead of map words
  with the priority bit 2000. The allocation wraps at 400 instead of 2400; the text tile
  clear and the text buffer no longer mask the priority bit. The original's word sums
  with the priority bit stay exact: the allocation's comparison with 2400 let sums from
  E000 on (a negative count, rows below 2) through, and the text cursor's carry came from
  E000 on (src/game/window-open.mjs, src/game/window-text.mjs). writeWindowTextRow in
  src/platform/window-map.mjs adds the priority bit and counts the map word up from the
  row's first tile with the attributes, as the original did; a zero column count still
  writes 65536 cells. The German notice fitting counts the tiles left from 3FF. The tests
  that read window positions from WRAM (tools/text-layout-language.test.mjs,
  tools/text-edits.test.mjs, tools/lift-window-samples.mjs) now read cells (step 514).
  All ten golden traces re-recorded without --accept (state only). The line ceiling
  stays at 73,769.
- 2026-12-11, phase 5 step 516 (text-and-windows, text upload requests): the four text
  uploads the window code requests from the game NMI (window map, text tile clear, text
  buffer, read back) go through one path, requestTextUpload in the new
  src/game/text-uploads.mjs: an optional preparation, the request counted up in the
  same step, and the wait until the NMI takes it at the original's back branch (81:ACB2,
  ACC0, ACC6, ACCC). Window drawing (src/game/window-list.mjs), window open
  (src/game/window-open.mjs) and text drawing (src/game/text-draw.mjs) drop their three
  copies of the loop; instant text takes the branch set from there. The request aliases
  in the window and text drawing states are removed. Golden traces unchanged. Ceilings:
  ROM literals 896, lines 73,730.
- 2026-12-11, phase 5 step 517 (text-and-windows, window style load in the platform):
  loading a window style (81:AA9C) keeps only its game decisions in
  src/game/game-screen.mjs: the loaded style check, the style argument and the window
  map source that follows the style. showWindowStyle in src/platform/window-styles.mjs
  reads the style's source record, unpacks its tiles into the window map buffer as
  staging, reads its six colour bytes and sends both (after the font, from colour 13),
  and returns the window map's source. The lazy read order of the source record (tile
  bank before offset, then the colour bank and offset) is unchanged. The window map
  source is now recorded after the style is shown instead of its bank before the
  colours; tools/window-screen-state.test.mjs checks the new order. Golden traces
  unchanged. The line ceiling falls to 73,722.
- 2026-12-11, phase 5 step 518 (text-and-windows, text mask as glyph rows): text drawing
  (src/game/text-draw.mjs) names mask rows (tile times 8 plus row) and pixel bytes (the
  leftmost pixel in bit 7) instead of 2-bit plane bytes. src/platform/text-masks.mjs
  stores them in the BG3 character form (Book I PDF 207, A-12, the character layout
  figure; a byte of plane 0 and a byte of plane 1 per tile row): maskFirstTile keeps or
  sets the pixels left of the cursor in the cursor tile, drawMaskRow joins a glyph row to
  its tile row and starts the next tile's row (plane 1 set, colours 2 and 3),
  closeMaskTile sets the pixels from the offset on in a partly drawn tile (81:AEC8, the
  loaded mask word), and setMaskUpload notes the upload size. The pending mask is counted
  in rows (pendingRows); its field keeps the original's byte count, which the object work
  shares. The drawing's direct page scratch words (initial mask, glyph row and bits, and
  the work word as mask) are no longer written; the scratch probe lists them as scratch.
  The mask bytes and all golden traces are unchanged. The line ceiling falls to 73,689.
- 2026-12-11, phase 5 step 519 (text-and-windows, window palettes): a window record keeps
  its palette (0 to 7; field palettes at 7E:2180, formerly attributes) instead of BG3
  map word bits. The boundary is the script argument: all 367 script calls of the notice
  native 80:FEC1 (native C8, analysis/event-scripts.txt) pass the constant 0, 400 or
  800, and the native windows use 0 and 800 (the glove's name window). The opening
  arguments keep the raw attribute word for the language notice sizes, and a palette
  view (src/state/windows.mjs) reads bits 10 to 12 and writes the palette back there;
  other bits of an edited script's attribute word are not kept. The natives set palette
  0 or 2, the notice's random sounds start for palette 1 (formerly attribute word 400),
  and writeWindowFrame and writeWindowTextRow in src/platform/window-map.mjs place the
  palette in the map word (Book I PDF 205, A-10). Golden traces alley, badge, bed,
  game-over, matrix, new-game and spell re-recorded without --accept (state only: the
  window palettes); the others are unchanged. Line savings: the pass-through
  renderTextBuffer and the cursor upload helper of text drawing, two unused WRAM
  constants (DMA_RECORD_BANK, OAM_SHADOW_HIGH) and the font load's double map upload
  write. The line ceiling falls to 73,684.
- 2026-12-11, phase 5 step 520 (text-and-windows, presentation buffers in the platform):
  the window map and the text mask are reached only through src/platform/. The mask
  byte fields move from the text drawing state (src/state/text-drawing.mjs) into
  src/platform/text-masks.mjs, the window map cells from src/state/windows-text.mjs into
  src/platform/window-map.mjs, and the work RAM addresses of the NMI's presentation
  buffers (FRAME_BUFFERS: OAM buffer, window map, text mask, picture bytes) from
  src/state/frame-jobs.mjs into src/platform/frame-uploads.mjs. Their storage stays in
  the window and text owner's layout, which the golden projection reads (phase 5 rule
  1). Golden traces unchanged. The line ceiling falls to 73,652. The group
  text-and-windows is closed (PROJECT-STATUS.json).
- 2026-12-11, phase 5 step 521 (palettes-and-effects, colour effects by name): the new
  src/platform/colour-effects.mjs holds the fixed colour (COLDATA, Book I PDF 132,
  2-27-18) and colour math (CGADSUB, PDF 131, 2-27-17; CGSWSEL, PDF 130, 2-27-16) values
  of the colour effects: clearColourEffect (black fixed colour, no colour math; also the
  dialog's clear in src/platform/dialog-screen.mjs), showColourFlash (grey 5 subtracted
  from BG1, BG2 and the backdrop, halved), showColourRamp (a grey or red level added to
  them; the red ramp still writes red, then green and blue) and the white fade
  (startWhiteFade, setWhiteLevel). src/game/fixed-colour.mjs keeps the requests, the
  phase and the ramp levels; the Matrix scene keeps its fade order and levels. The Matrix
  text colours name text palettes instead of CGRAM colours (showMatrixTextColours,
  setMatrixBlinkColour in src/platform/matrix-video.mjs; BG3 colour 1 of palette p is
  CGRAM colour 4p + 1 in mode 1, PDF 212, A-17). Golden traces unchanged. The line
  ceiling falls to 73,621.
- 2026-12-11, phase 5 step 522 (palettes-and-effects, brightness and fades by name): the
  new src/platform/display.mjs is the only module that reads or writes the bits of the
  display byte (INIDISP, Book I PDF 115, 2-27-1: brightness in bits 0-3, forced blank in
  bit 7). It turns the screen off (the game NMI's start and the scene screen start in
  src/system/nmi.mjs), shows a brightness level with level 0 as screen off (the
  cutscenes), runs the fades in and out (moved from src/video/fades.mjs for the boot
  screens, title, start menu, intro and Matrix), turns the game screen's shadow off
  (game screen set-up, room entry's forceBlank) and steps it one level darker or brighter
  (stepGameBrightness; 81:B0D1). The game NMI (src/game/game-nmi.mjs) keeps the fade word
  and its frame count; the copy of its screen shadows to the registers moves to
  sendScreenShadows in src/platform/frame-uploads.mjs. Golden traces unchanged. The line
  ceiling falls to 73,576.
- 2026-12-11, phase 5 step 523 (palettes-and-effects, palette slots to CGRAM in the
  platform): the scene colour shadow (CGRAM bytes from colour 0 at 7E:0D1E) is written
  only by copyPalette in src/platform/scene-palette.mjs; its byte writer and the
  original-index contract of a long copy past the 512 bytes move there from
  src/state/frame-control.mjs, whose provider boundary in tools/game-state-inventory.mjs
  is deleted. The frame jobs publish a palette cycle slot's direction word
  (cycleDirection: the scene palette slot in bits 4-7 and the cycle's first colour in
  bits 0-3, as src/game/scene-load.mjs builds it) instead of its low byte as CGRAM
  colour; uploadPaletteCycleStep in src/platform/frame-uploads.mjs maps it to the CGRAM
  colour (16 colours per BG palette from colour 0 in mode 1, Book I PDF 212, A-17). The
  scene, object and portrait palette uploads were already platform encoding (steps 489
  and 495). Golden traces unchanged. The line ceiling falls to 73,570.
- 2026-12-11, phase 5 step 524 (palettes-and-effects, title and menu colours by number):
  the start menu (src/frontend/start-menu.mjs) sets its base colours (0 to 15), the
  title light's gradient colours (8 to 15, the tail three behind) and the fade colours
  (16 to 63, from white) by CGRAM colour number through setMenuColour and menuColour
  in src/platform/start-menu-video.mjs; the title (src/frontend/title.mjs) clears and
  blends its scroll colours (16 to 63) through setTitleScrollColour in
  src/platform/title-video.mjs, which places colour 16 at the start of the title
  palette buffer as its transfer sends it. The gradient tail after the fade's sixth step
  names its colours (10, 9, 8, two steps each) instead of the original's byte offset
  arithmetic; the values are the same. The named buffers titleGradient and titleFade
  in src/state/start-menu.mjs are deleted. Golden traces unchanged. The line ceiling
  stays at 73,570.
- 2026-12-11, palettes-and-effects closed after step 524. Colour values stay 15-bit
  BGR words, the content format of every palette (src/data/palettes.mjs), so the title
  light still steps its colour by the word 0863. The ending palette copy that runs past
  81:FF1A into the packed stream 81:FF40 is resolved only in the platform
  (copyPalette, paletteSourceByte) from the raw-byte asset, like every other palette
  source. The scene list's palette commands carry their CGRAM start from the list and
  go with screen-setups; the register resets of src/system/main-reset.mjs stay with the
  system start (decision 2026-12-11); the work RAM name of the display shadow
  (INIDISP_SHADOW) goes with presentation-retirement.
- 2026-12-11, phase 5 step 525 (screen-setups, scene windows by name): the new
  src/platform/scene-window.mjs replaces src/platform/intro-window.mjs and holds the
  window of the intro and the cutscenes: the edge program on H-DMA channel 7 (WH0 and
  WH1, Book I PDF 126, 2-27-12), window 1 inverted on the masked layers (W12SEL, W34SEL,
  WOBJSEL, same page; TMW, PDF 129, 2-27-15) and the OR window logic (WBGLOG, WOBJLOG,
  PDF 127). showIntroWindow copies the intro's 14 edge bytes (the 13 of
  intro_window_hdma and the byte after it) to work RAM and masks BG1 to BG3 and the
  sprites; showCutsceneWindow takes the scene's edge table offset (bank 81) and masks
  BG1, BG2 and the sprites. The intro (src/intro/intro-scene.mjs) and the cutscenes
  (src/cutscene/cutscene-scene.mjs) keep only the choice of table; the intro state drops
  its window byte writer. Golden traces unchanged. The line ceiling falls to 73,519.
- 2026-12-11, phase 5 step 526 (screen-setups, cutscene display programs by name): the
  new src/platform/cutscene-programs.mjs holds the cutscenes' two per-line programs (H-DMA
  tables, Book I PDF 87, 2-17-4; line count byte 43xA, PDF 152): the layer program on
  channel 5 (TM, PDF 128, 2-27-14; two bytes an entry: the near and far layers and the
  sprites for 76 lines, then 64 single lines) and the far layer scroll program on
  channel 6 (BG2HOFS written twice, PDF 120, 2-27-6; three bytes an entry in the picture
  map buffer). startLayerProgram fills and points the layer program, setTextLine shows or
  hides the text layer on one of its 64 lines (the credits fade), pointFarScrollProgram,
  setFarScrollEntry (entry index, line count, register value) and endFarScrollProgram
  build the scroll program, runFarScrollProgram starts it with the window and, for the
  credits, the layer program, and stopCutscenePrograms ends them. The animations in
  src/cutscene/cutscene-animation.mjs keep the scroll terms, the entry counts (45 line
  scroll entries; the pitch scene's end mark one entry behind, as in the original) and
  the fade's line order; they no longer write table bytes or name channels. Golden traces
  unchanged. The line ceiling falls to 73,484.
- 2026-12-11, phase 5 step 527 (screen-setups, Matrix window split and title program
  stop): the Matrix message window split moves from src/matrix/matrix-scene.mjs to
  src/platform/matrix-video.mjs. startMatrixWindowSplit sets up channel 6 to switch the
  text layer's map base (BG3SC, Book I PDF 118, 2-27-4) from the table 81:C101 and
  channel 5 to scroll the text layer (BG3VOFS written twice, PDF 120, 2-27-6) from the
  scroll table in bank 7F (0 for the top 6 lines, the window's line for its 68 lines, 0
  for the rest; H-DMA tables, PDF 87 and 152), and starts both; setMatrixWindowScroll
  writes the window's line into the table each frame. The Matrix scene no longer imports
  hardware registers or H-DMA constants. The title's exit stops its programs through
  stopTitlePrograms in src/platform/title-video.mjs; the exit by a held button still
  writes the word 0 (HDMAEN and MEMSEL). The citation of BG2HOFS in step 526 is
  corrected to PDF 120, 2-27-6. Golden traces unchanged. Ceilings: ROM literals 895,
  hardware imports 20, lines 73,457.
- 2026-12-11, phase 5 step 528 (screen-setups, title map uploads and scene list
  registers): the title (src/frontend/title.mjs) keeps the time column of its upload
  tables (frontend_vram_copies for the pan, frontend_vram_uploads for the scroll) and
  names the due entry; sendTitleUpload in src/platform/title-video.mjs reads the entry's
  source word in bank 7E and its VRAM word, which follow the title scene list's map and
  character bases, and sends the 800-byte map (sendTitleMap is now private). The scene
  list (src/system/scene-list.mjs) keeps its command dispatch; the single register
  command writes through setSceneRegister in src/platform/scene-screen-video.mjs (bank
  80, a byte at the original's site 81:ECC7). The tables keep their content form; whether
  their VRAM words become layer names is left to presentation-retirement, since the
  tables are loaded content shared with the editing tools. Golden traces unchanged.
  Ceilings: ROM literals 893, lines 73,453.
- 2026-12-11, screen-setups closed before step 529. No module outside src/platform/
  and src/video/ calls an H-DMA, transfer or window setter or names a DMA channel. The
  scene layout of src/video/scene-screen.mjs is presentation layer already. The title
  upload tables keep their VRAM words as loaded content (step 528); the platform alone
  reads them.
- 2026-12-11, phase 5 step 529 (presentation-retirement, neutral buffer names): 33
  constants of src/data/wram.mjs and their users in src/ and tools/ (43 files) are
  renamed without VRAM, DMA, H-DMA, OAM or register names: TILE_SLOT_COUNT,
  TILE_SLOT_FREE_LIST, TILE_SLOT_NEXT, OBJECT_TILE_SLOT_COUNT and OBJECT_TILE_SLOT_HEAD
  (with the game screen's slot constants), DP_PICTURE_UPLOAD_INDEX and the
  PICTURE_UPLOAD_BANKS, SOURCES, SLOTS and BYTES records, MATRIX_TRANSFER_END and
  RECORDS, the Matrix copy record fields MATRIX_COPY_BYTE_COUNT, LAYER, SOURCE, POSITION
  and RECORD_BYTES, the shadows DISPLAY_SHADOW, MAIN_LAYERS_SHADOW, SUB_LAYERS_SHADOW,
  WINDOW_LAYERS_SHADOW and PROGRAMS_SHADOW, the window edge tables PORTRAIT_WINDOW_EDGES,
  DIALOG_WINDOW_EDGES and INTRO_WINDOW_EDGES, PORTRAIT_UPLOAD_REQUEST, SPRITE_BUFFER,
  SPRITE_SIZE_TABLE and FRONTEND_SPRITE_BUFFER, CREDITS_SCROLL_ENTRIES and
  SCENE_COMMAND_PACKED_PICTURE (its content value packed-vram is kept for the scene
  list edits). Only identifiers change; addresses, state field names and golden traces
  are unchanged. Earlier progress entries keep the old names.
- 2026-12-11, phase 5 step 530 (presentation-retirement, character sheets and sprite
  fields): src/data/vram-tiles.mjs becomes src/data/character-sheets.mjs with
  CHARACTER_FORMATS and CHARACTER_SHEET_WIDTH; it reads and writes the editable
  character sheets for placement and the character edits (src/data/lz-streams.mjs,
  src/data/character-edits.mjs, src/data/cartridge.mjs and their tools). The asset files
  (assets/vm-vram.json and the sheets) and the format string shadowrun-vram-tiles-v1
  keep their names, so the generators and editors read the same files. The field layout
  of the sprite buffer that src/platform/oam-sprites.mjs exports to the state owners is
  SPRITE_BUFFER_FIELDS. The comments of the tile slot chain, the palette step length and
  the sprite buffer layout no longer name VRAM, DMA or OAM. Outside src/platform/,
  src/video/ and src/constants/, only system code (the register resets, open bus, the VM
  devices and frame events) still names these terms in code; it stays with the system
  group. Golden traces unchanged. The line ceiling stays at 73,453.
- 2026-12-11, phase 5 step 531 (presentation-retirement, the title's PAL check):
  isPalPicture in src/platform/display.mjs reads whether the picture is PAL (STAT78 bit
  4, Book I PDF 137, 2-27-23) as the high byte of a word read from STAT77 at the
  caller's original site (81:D7DA for the title end), so the port read keeps its width
  and site. The title (src/frontend/title.mjs) ends 0200 positions earlier on PAL and
  imports only the audio port APUIO2 from the hardware registers. The remaining hardware
  register imports outside src/platform/ and src/video/ are system code (NMITIMEN,
  MEMSEL, joypad, random, open bus, the VM devices) and the audio port, out of the
  presentation scope by the decision of 2026-12-11. Golden traces unchanged. The line
  ceiling falls to 73,451.
- 2026-12-11, phase 5 step 532 (presentation-retirement, platform-only addresses): the
  work RAM addresses that only platform modules use move out of src/data/wram.mjs, as
  FRAME_BUFFERS did in step 520 (phase 5 rule 1): PALETTE_SHADOW to
  src/platform/scene-palette.mjs, PICTURE_UPLOAD_BYTES to frame-uploads.mjs, the Matrix
  copy record fields (MATRIX_COPY_BYTE_COUNT, LAYER, SOURCE, POSITION and RECORD_BYTES)
  to matrix-transfers.mjs, and the window edges (PORTRAIT_WINDOW_LEFT and RIGHT, the
  dialog table's LEFT and RIGHT_WINDOW edges) to portrait-window.mjs. Seven tools import
  them from these modules. The storage and the golden projection are unchanged (the
  projection reads the whole work RAM image). Golden traces unchanged. Ceilings: lines
  73,434, address comments 1,399.
- 2026-12-11, phase 5 step 533 (presentation-retirement, platform owner of the window
  buffers): the form of the closure criterion "the projection reads every presentation
  buffer from the platform" is a platform-declared owner in STATE_OWNERS, as the sprite
  buffer already was; it keeps the bytes at their addresses, so golden traces need no
  re-recording. src/platform/window-buffers.mjs holds the window map and text mask
  fields with their layout (TEXT_MASK_BUFFER moves there from src/data/wram.mjs) and
  exports WINDOW_BUFFER_OWNER; the windowsText owner drops map and mask. window-map.mjs,
  text-masks.mjs, state-bar-tiles.mjs and frame-uploads.mjs read the platform owner.
  tools/state-owners.test.mjs counts platform work owners and pins the platform owners
  of the presentation buffers. Golden traces unchanged. Line ceiling 73,431.
- 2026-12-11, phase 5 step 534 (presentation-retirement, platform owner of the map
  edges): src/platform/map-edge-buffers.mjs holds the camera's map edge words (a column
  and a row of the high and low scene layers, 32 words each) as rowHigh, rowLow,
  columnHigh and columnLow with their layout, and registers MAP_EDGE_OWNER in
  STATE_OWNERS. The camera scroll state writes edge words through writeMapEdgeWord;
  map-edges.mjs takes the upload sources from MAP_EDGE_LAYOUT. The cameraMaps owner
  drops columnBg1/2 and rowBg1/2, and their addresses and MAP_LINE_BYTES leave
  src/data/wram.mjs. Golden traces unchanged. Ceilings: lines 73,412, address comments
  1,397.
- 2026-12-11, phase 5 step 535 (presentation-retirement, platform owner of the screen
  shadows): src/platform/screen-shadows.mjs holds the game NMI's layer and program
  shadows (TM, TS, TMW and HDMAEN words at 7E:01BE to 01C5; Book I 2-27) as mainLayers,
  subLayers, windowLayers and programs, and registers SCREEN_SHADOW_OWNER. The game
  screen setup clears them with clearScreenShadows; showGameLayers, the portrait window
  and sendScreenShadows use the platform owner. The frontend owner and gameFrameState
  drop the four fields (the state field name hdmaChannels is gone); the brightness and
  fade stay game state. The script interpreter's old alias of the TM and TS words no
  longer exists in live code, so the wram.mjs note about it goes. Golden traces
  unchanged. Line ceiling 73,391.
- 2026-12-11, phase 5 step 536 (presentation-retirement, platform owner of the dialog
  window edges): src/platform/window-edges.mjs holds the dialog's edge table (16 bytes
  from 7E:0144, sent by H-DMA channel 0 to WH0 to WH3; Book I 2-27) and registers
  WINDOW_EDGE_OWNER; the windowsText owner drops dialogHdma and DIALOG_WINDOW_EDGES
  moves there from src/data/wram.mjs. The portrait window edges (portraitHdma, 7E:1F3F)
  stay in the windowsText owner: the eighth spell name row of the member menu reads on
  into them (member-spells.mjs), so moving them needs that overlap resolved first.
  Golden traces unchanged. Ceilings: lines 73,388, address comments 1,396.
- 2026-12-11, phase 5 step 537 (presentation-retirement, Matrix copy queue names): the
  matrix owner's dmaEnd and dmaRecords become copyEnd and copiesPending (same layout),
  sendVramCopies in src/platform/matrix-transfers.mjs becomes sendLayerCopies, and the
  Matrix sprite pass (matrix-world.mjs) names sprite list entries instead of OAM
  offsets. No golden plan pokes these fields by name, so the rename leaves the
  projection and the traces unchanged.
- 2026-12-11, phase 5 step 538 (presentation-retirement, object tile slots): the
  object fields vramSlotCount and vramSlotHead become tileSlotCount and tileSlotHead
  (same layout; object animation, tiles, sprites, initialisation, release and lifecycle
  targets), and the platform's frame upload functions uploadVramRecords and uploadOam
  become uploadPictureRecords and uploadSprites, so the game NMI names no hardware
  memory. Golden traces unchanged.
- 2026-12-11, phase 5 step 539 (presentation-retirement, portrait window edges): the
  member menus' portrait edge table (13 bytes from 7E:1F3F) becomes the field portrait
  of the platform's window edge owner (src/platform/window-edges.mjs); the windowsText
  owner drops portraitHdma and PORTRAIT_WINDOW_EDGES moves to that module. The eighth
  spell name row of the member spell menu and the spell selection read on into these
  bytes as the original does; their continued word now names the platform owner as its
  second segment. Golden traces unchanged. Ceilings: lines 73,387, address comments
  1,395.
- 2026-12-11, phase 5 step 540 (presentation-retirement, sprite buffer module name):
  src/platform/oam-sprites.mjs becomes src/platform/sprite-buffer.mjs; the exports the
  state registry uses become detachSpriteBuffer, spriteBufferByte, setSpriteBufferByte,
  projectSpriteBuffer and restoreSpriteBuffer. The state modules that import the module
  (cutscene, frame control, intro objects, Matrix world, the registry) no longer name
  OAM. In src/data/character-sheets.mjs vramLayout becomes sheetLayout and the fault
  codes become sheet_format_required, sheet_size_required and
  sheet_pixel_range_required. Golden traces unchanged.
- 2026-12-13, phase 5 step 541 (presentation-retirement, table names): the lookup
  catalog, assets/vm-tables.json, loaded views and extraction tool use neutral names
  for frontend copies and text positions, sprite masks, window edges and fill bytes.
  The format validates names against the catalog, so both sides change together;
  addresses, sizes, order and values stay identical. Existing editable assets need
  the same name migration. Raw-byte round trips remain covered by vm-cartridge tests.
- 2026-12-13, phase 5 step 542 (presentation-retirement, palette upload buffers):
  the scene and object upload lists become paletteBuffers in src/platform/. The
  sceneRoom owner drops both lists; allocation slots and cycles stay game state.
  The continued object upload word crosses from the platform list into the game
  allocation slots without adding a capacity guard. The owner registry supplies
  byte routing and golden projection from the same arrays.
- 2026-12-13, phase 5 step 543 (presentation-retirement, picture upload records):
  the three list fragments between Matrix fields move to the platform transferBuffers
  owner. The guarded uploadRecordWord/setUploadRecordWord interface moves with them;
  shared Matrix fields retain their game ownership. Reads and writes join the same
  arrays without copying or new per-frame allocation. Odd offsets and outside records
  retain their previous stop; import, byte routing and projection cover every fragment.
- 2026-12-13, phase 5 step 544 (presentation-retirement, frame transfer requests):
  window, text and portrait transfer mailboxes and the Matrix copy queue controls
  become the platform frameRequests owner. Window/text and Matrix producers publish
  through the same arrays that the NMI reads and acknowledges. The guarded picture
  source record view still reaches the Matrix copy controls at their original offsets.
  Matrix copy records retain their object-field aliases; their platform projection
  remains open. Storage contracts and registry disjointness cover every mailbox.
  Local warmed workload (Node, 2026-12-13): 200,000 iterations of palette list,
  picture source record and frame request reads/writes, 1,200,000 operations total,
  took 25.7 ms. This is a host microbenchmark, not a browser frame-rate measurement.
  The moved paths add no per-frame array copies or allocations. Line ceiling 73,331.

- 2026-12-13, phase 5 step 545 (shared Matrix copy records): aligned copy words
  resolve directly to live object arrays, including records that continue into the
  next object field. The layer byte preserves its neighbouring high byte. Odd and
  outside indices retain the byte boundary. Projection still reads the shared game
  arrays; no independent copy of their bytes is introduced. Golden traces unchanged.

- 2026-12-13, phase 5 step 546 (frame job count): frameRequests owns the open job
  count. Animation, sprite and portrait producers publish there; the NMI consumes
  and clears the same word. Matrix persona x coordinates continue through it,
  including odd words across both neighbours. The old Matrix tail loses that word;
  byte routing and golden projection use its platform owner. Golden traces unchanged.

- 2026-12-13, phase 5 step 547 (palette transfer mailboxes): frameRequests owns
  the scene upload request and count, cycle source and slot, and object upload size.
  The scene owner loses these fields. Palette allocation and cycle progression
  stay in game state; the first cycle length still serves the upload as before.
  The existing storage contract covers import, byte routing, projection and restore.
  Golden traces unchanged.

- 2026-12-13, phase 5 step 548 (display shadow ownership): the encoded display
  word joins platform screenShadows. The frontend owner loses brightness and the
  game frame view loses its encoded displayByte property; it still offers the live
  brightness word for game decisions. Low-byte and forced-blank operations stay in
  platform/display.mjs (Book I PDF 115, 2-27-1), preserving the upper byte on fades.
  Layer/program clearing explicitly excludes brightness. Fade progression stays
  in game state. DISPLAY_SHADOW leaves data/wram.mjs. Golden traces unchanged.
  Local warmed workload for steps 545 to 548 (Node, 2026-12-13), 200,000
  iterations per case: queue and consume one Matrix copy 55.25 ms; publish/read/clear
  frame jobs 2.08 ms; publish/read/clear palette requests 3.61 ms; update/read the
  display shadow 4.22 ms. Host microbenchmarks, not browser frame-rate evidence.
  The changes add no per-frame array copies; the Matrix transfer object and
  callback allocation already existed. Line ceiling 73,319; WRAM imports 47.
  Final batch review also pins the layer field to one byte at odd and outside
  indices: its fallback neither reads nor rewrites the adjacent padding byte.
  A store-observing regression covers the odd word shared with the source byte.

- 2026-12-13, phase 5 step 549 (shared Matrix record projection): the frameCount
  and pictureChange arrays retain their game storage in shared-object-storage.mjs;
  the platform sharedObjectRecords registry entry routes and projects their original
  bytes. The object table exposes the very same arrays. The final frameCount word,
  layer padding, odd indices and spill into neighbouring fields retain their aliases.
  Animation decisions stay in game code. No second buffer or per-frame copy is added.
  Tests cover either initialization order, stale raw storage and the existing queue
  boundaries; golden traces are not re-recorded.

- 2026-12-13, phase 5 step 550 (Matrix bank presentation views): the platform names
  the character tiles, scroll table, text row, edit ring, width mailbox and gauge
  rows in matrix-buffers.mjs. They still use the bus over the room geometry owner's
  live arrays; map geometry and count text stay in state/matrix-bank.mjs. Text glyph
  encoding, palette bits, gauge tile assembly and row copy setup move to
  matrix-text-video.mjs. Text commands and shown-value progression stay in the game.
  The existing per-gauge write closure is retained; no row buffer or copy is added.
  Hardware source: Ressources/book1_text.pdf, Appendix, BG SC Data (Mode 0 to 6),
  PDF 205: character bits 0 to 9, palette bits 10 to 12, priority bit 13, H flip bit
  14 and V flip bit 15. This establishes tile-word encoding, not the game's choice
  of widths, glyphs or rows. Transfer and display semantics are unchanged. Tests pin
  the glyph/text-row alias, partial/full gauges, queued order and a failed second
  row retaining the first request. Golden traces are not re-recorded.

- 2026-12-13, phase 5 step 551 (cutscene presentation views): cutscene-buffers.mjs
  owns the picture, line-scroll, text map, layer-program and character-map views.
  They still reach the existing camera/object owners through the bus; no independent
  storage or projection is introduced. Credits content remains in state/cutscene.mjs.
  The platform copies a credit glyph's low map byte with its original byte-wrapped
  character lookup; the destination high byte stays intact, including odd offsets.
  Tests connect the picture/scroll alias, layer-program geometry, overflow into the
  next layer, snapshot restoration and credits reads across a bank boundary.
  Existing hardware contracts in cutscene-programs.mjs and cutscene-layers.mjs
  remain unchanged; tile-word fields follow Book I PDF 205 (step 550). Credits
  layout, scrolling, animation and timers stay game code. Golden traces unchanged.

- 2026-12-13, phase 5 step 552 (frontend layer and intro window views):
  frontend-map-buffers.mjs exposes the prologue map, intro map and intro window
  table over the existing camera layer arrays. Priority encoding of the intro map
  and clearing of the prologue map move there; narrowIntroWindow in scene-window.mjs
  updates the window line-count bytes in their original store order. Game code
  chooses when to call them. The four intro map/window layout constants leave
  data/wram.mjs, and the intro state no longer exposes map bytes or resources.
  Tests retain source/copy/mode ordering, byte wrapping and the one-line early exit;
  new cases cover exact map limits, shared geometry/snapshot aliases, unchanged
  window edge bytes and a boundary word's written prefix before its second byte
  stops. Hardware encoding follows the unchanged scene-window.mjs contract
  (Book I PDF 126, 2-27-12; H-DMA line-count format PDF 87 and 152) and tile priority
  follows PDF 205 (step 550). No timing or transfer semantics change.
  Golden traces are not re-recorded. Ceilings: lines 73,133, WRAM imports 46,
  address comments 1,387; ROM literals 893 and hardware imports 20 stay unchanged.

  Local warmed workloads for 549 to 552 (Node, 2026-12-13, 10,000 warm-up calls):
  200,000 shared animation/platform array writes and reads took 1.12 ms;
  200,000 Matrix glyph row writes took 26.29 ms; 20,000 health gauge draws and
  copy requests (copy cursor reset per draw) took 25.68 ms; 200,000 pairs of cutscene
  scroll-entry/layer-line writes took 43.65 ms; 200,000 intro-window narrowing calls
  (first count reset to two each time) took 26.97 ms. These are isolated workload
  timings, not evidence for a whole-game CPU or retained-memory improvement.
  Storage remains shared; there are no new per-frame arrays, row copies or mirrors.

  Batch 549 to 552 shared incremental release passed: 1,309/1,309 tests in 325
  files, 51 files unchanged, no failures or skips; test phase 660 seconds, total
  recorded steps 679 seconds. Both artifact passes ran 30 generators and reused
  three; all 98 artifacts matched. AC sources stayed unchanged; syntax parsed 1,312
  modules. Format, diff and LFS checks passed. Summary:
  .cache/release/last-summary.json; passing logs were removed automatically.

- 2026-12-13, phase 5 step 553 (title and start-menu presentation buffers):
  title-buffers.mjs and start-menu-buffers.mjs own the font, map, palette, text
  and stripe views and their upload resources. State modules retain clocks,
  choices and shared animation fields. The views still use the same live bus;
  camera geometry, snapshots, overflow and bank-crossing accesses are unchanged.
  Existing title-state and named-buffer tests follow the new presentation entry.
  Golden traces are unchanged. Ceilings: lines 73,084, WRAM imports 45,
  direct-page names 19.

- 2026-12-13, phase 5 step 554 (start-menu text encoding): the platform owns
  font lookup, tile priority/palette encoding, disabled masks, row highlighting
  and descending map clearing. Text choice, translations, layout and row state
  stay in the frontend. The resume digit still reads its glyph before translation
  lookup, even when no destination is drawn. Tests cover odd destinations, retained
  flip bits, exact clearing order and bounds, wrapped glyph indices and failure
  before destination writes. Tile fields follow the existing Book I PDF 205
  contract (step 550); no hardware semantics change. Golden traces unchanged.
  Line ceiling: 73,077.

- 2026-12-13, phase 5 step 555 (title animation graphics layout): the platform
  owns the two unpack destinations and the frame-to-stripe mapping for the title
  graphics. The four live frame values are read between their stripe groups, as
  before; ten source words are published in order without a copied frame array.
  Progression, random restarts, sounds and loading time stay game decisions.
  Tests pin both sheet halves, ten exact sources, source-word wrapping and
  partial publication when a later frame read fails. Golden traces unchanged.
  Ceilings: lines 73,038, address comments 1,385.

- 2026-12-13, phase 5 step 556 (prologue font and map encoding): the platform
  reads glyph words, retains flip bits and low character bits, writes blank tiles
  without reading the font and resolves the title/prologue unpack destinations.
  Text reading, centring, row progression, end delay and scrolling remain game
  decisions. Tests cover a full row without clearing its successor, glyph masks,
  odd map offsets, wrapped glyph lookup and partial writes across a bank end.
  Tile fields follow the existing Book I PDF 205 contract (step 550). Storage
  remains shared, and golden traces are not re-recorded. Line ceiling: 73,033.

  Focused checks for 553 to 556 passed: 76, 59, 58 and 61 tests respectively,
  no failures or skips; durations 40, 40, 39 and 36 seconds. Edited-file ESLint
  passed. Passing block logs were removed automatically.

  Local before/after workloads against 108dbbf (Node, 2026-12-13): seven
  alternating samples in one process after 10,000 warm-up calls per version;
  medians in milliseconds. 200,000 title palette word write/read pairs:
  22.56 before, 24.40 after; 20,000 menu copyright draws: 113.59 / 120.16;
  100,000 ten-stripe publications: 143.09 / 144.67; 20,000 centred 16-character
  prologue rows: 155.03 / 158.46. Both versions use the current shared storage
  owners; the old frontend and state-view source was loaded from 108dbbf.
  These isolated workloads show modest additional CPU cost, not a speed gain
  or a browser FPS result. The moved views retain their existing weak caches;
  there are no added per-frame arrays, copied buffers or mirrors. The stripe
  loop also avoids the old pair-table iteration. Retained heap, loading and
  worker cloning were not measured, so no whole-game memory claim is made.

  Batch 553 to 556 shared incremental release passed: 435/435 tests in 111
  files, 268 files unchanged, no failures or skips; test phase 577 seconds.
  All 33 generators were unchanged; both passes confirmed the same 98
  artifacts. Both AC sources stayed unchanged; syntax parsed 1,320 modules.
  Format, diff and LFS checks passed. Summary:
  .cache/release/last-summary.json; passing logs were removed automatically.

- 2026-12-13, phase 5 step 557 (cutscene sprite encoding): the platform toggles
  horizontal sprite flips and writes the shared sprite entries and size word directly.
  The state owner loses its encoded sprite writer closures. Mirrored movement,
  descending part order and live scene reads remain in game code. Existing Book I
  PDF 198 (A-3) sprite fields are unchanged; tests cover pre-existing flips, position
  wrapping and the two large-sprite bits. Golden traces unchanged. Line ceiling: 73,025.

- 2026-12-13, phase 5 step 558 (intro sprite storage boundary): intro/title sprite
  encoding, high-bit updates, clearing and hiding now access platform sprite storage
  directly. The intro state retains only object lists, animation, events and input;
  its five sprite writer/reader closures and source alias are deleted. Grid layout,
  sheet progression, animation and timing stay in the intro. Tests pin additive
  attribute carry, negative X, the entry-64 high-bit alias, hiding and exhaustion.
  The existing Book I PDF 198 (A-3) contract and golden traces stay unchanged.
  Line ceiling: 73,013.

- 2026-12-13, phase 5 step 559 (scene tile composition): the platform copies and
  overlays the cached tiles' planar bytes, including both flips and live reversal
  table reads. Cache lookup, eviction, unpacking and stack selection remain game
  orchestration. The old game-side encoder is deleted. Overlay mask calculation
  no longer creates a four-element array and two callbacks for every row group;
  the existing staged source units retain read-before-write failure behaviour.
  Tests cover all four flip combinations, byte/word accesses, transparency,
  clear-before-OR publication, source failure before any destination write and
  edited reversal values. Existing Book I PDF 197 (A-2) and 207 (A-12) layout
  contract unchanged; golden traces not re-recorded. Ceilings: lines 72,973,
  address comments 1,384.

  Isolated before/after workloads against 920bb29 (Node, 2026-12-13): seven
  alternating samples after 10,000 warm-up calls per version; medians in ms.
  200,000 cutscene sprite writes including mirror: 10.38 / 10.05; 200,000 intro
  sprite writes with high X: 23.83 / 22.09; 100,000 unflipped planar copies:
  15.35 / 14.62; 100,000 unflipped planar overlays: 195.30 / 13.26. The baseline
  platform modules were loaded from Git and used equivalent former state writer
  closures over the same current sprite storage. The former planar helper and
  overlay loop were measured against the new platform entry over identical
  arrays. These host microbenchmarks establish only the cost of these calls;
  no browser FPS, whole-game CPU or retained-memory gain is claimed. Intro and
  cutscene states together drop seven retained writer/reader closures; overlays
  avoid four temporary row arrays without H flip, eight with H flip. Loading,
  worker cloning and retained heap were not measured. Samples:
  .cache/batch-557-560-resources.json. Temporary measurement script removed at delivery.

- 2026-12-13, phase 5 step 560 (retired presentation constants): six constants with
  no remaining product consumers leave data/wram.mjs. Five original layout values
  needed by tests and audit tools move to tools/original-wram.mjs; the unused text
  scratch constant is deleted. Five tests follow the tools-only exports. Static
  token and whole-source searches established the absence of product consumers;
  the camera pointer and runner count constants belong to other groups and remain.
  Constant retirement changes no storage, runtime logic or hardware behaviour.
  Golden traces unchanged.
  Final review also restores the initial captured cutscene sprite flip while part
  offset reads remain live; a table getter changing the scene pins this chronology.
  Ceilings: lines 72,958, direct-page names 18, address comments 1,381.

  Block checks: 557 selected 72 tests (71 initially passed, corrected test file
  then 4/4); 558 final 62/62 in 40 seconds; 559 29/29 in 51 seconds; 560 final
  839/839 in 99 seconds, with all golden traces and no failures or skips. The
  final correction tests also passed 27/27. Edited-file ESLint passed. Failed
  initial checks found a table-record fixture mistake, two missed intro writer
  substitutions and two tests importing retired constants; each was corrected.
  Passing block logs were removed automatically.

  Batch 557 to 560 shared incremental release passed: 1,356/1,356 tests in
  331 files, 49 files unchanged, no failures or skips; test phase 667 seconds.
  Both generator passes ran 30 generators, left 3 unchanged and confirmed the
  same 98 artifacts. AC sources stayed unchanged; syntax parsed 1,322 modules.
  Format, diff, staged diff and LFS checks passed. Summary:
  .cache/release/last-summary.json; passing release logs were removed automatically.

- 2026-12-14, phase 5 step 561 (scene layer entries and stack interning): the
  platform combines palette slots, stack indices and priority into scene layer
  words and manages the presentation stack hash/free lists. Cell geometry, depth
  insertion, resets and audit notifications remain in scene-load.mjs. The original
  slot byte swap, flip matching, reference counts and empty-chain back link are
  unchanged. Golden traces are not re-recorded. Line ceiling 72,913.
  Block check passed: 52/52 tests in 47 seconds; ESLint passed.

- 2026-12-14, phase 5 step 562 (Matrix map entries): Matrix gameplay reads tile
  identifiers through the platform and passes the node palette as slot 4. The
  platform encodes that slot only in the queued display word; the gameplay map
  still stores the bare changed node. Upload scanning retains the captured map
  word across the video call, so a live map mutation cannot change node discovery.
  No additional retained buffers or per-entry allocations. Line ceiling 72,911.
  Block check passed: 60/60 tests in 36 seconds; ESLint passed.

- 2026-12-14, phase 5 step 563 (shared scene map storage): platform sceneMaps
  owns the high and low layer words once. Scene building, camera scrolling, intro
  maps, fonts, palettes and window tables share those arrays. The state registry
  routes bytes and the golden projection to the platform; camera reads still
  continue high to low to stackFirst at the original right-edge overlap.
  Two contiguous ranges replace 24,576 retained byte descriptors. Three fresh
  Node processes, each retaining ten newly constructed LiveGame instances over
  the same cartridge image, measured median heap 26,647,760 to 25,490,592 bytes
  after explicit GC; ArrayBuffers stayed 5,057,181 bytes. Median construction
  elapsed time was 8.747 to 8.511 ms for ten instances. This isolated startup
  observation establishes no whole-game CPU improvement. Line ceiling 72,895.
  Final block coverage: 687 regular tests and one elevated browser test passed.
  Three stale-owner assertions were corrected; their two files passed 4/4. The
  first browser run stalled without elevated local connection permission; only
  the browser file was rerun elevated (1/1 in 31 seconds). ESLint passed.

- 2026-12-14, phase 5 step 564 (Matrix sprite storage access): platform sprite
  operations use the shared frontend sprite owner directly. Matrix world state
  drops its sprite/size word wrappers, their two objects and four closures.
  Object animation and clipping remain game code. Overlapping word writes and
  the original high-table slot lookup keep their order and shared bytes.
  Five samples of 10,000 synthetic 32-object sprite rebuilds measured median
  elapsed time 72.392 to 70.519 ms and process CPU 78 to 78 ms. This focused
  workload supports no whole-game CPU claim. Line ceiling 72,886.
  Additional isolated checks for 561/562: scene builders for scenes 0 to 3,
  against the same current state owners, measured median elapsed 55.438 to
  54.946 ms (five samples); process CPU 78 to 63 ms has coarse timer granularity.
  100,000 queued node map edits measured 17.548 to 17.685 ms, CPU 16 to 16 ms.
  Neither establishes a CPU improvement. No additional content copies or
  retained display buffers are introduced. Golden traces are not re-recorded.
  Block check passed: 63/63 tests in 35 seconds; ESLint passed.
  The first shared release passed all 1,281 regular tests and 38/39 browser
  tests, then exposed the existing loading-screen readback race. The test's
  early motion observer could create WebGL before the renderer and lock in
  default attributes. A deterministic blocked-boot regression failed with one
  early context request; guarding observation on shader readiness passed the
  complete browser file in 27 seconds. The configured context attributes are
  now asserted. Product rendering and all image assertions remain unchanged.
  Batch 561 to 564 shared incremental release passed: 1,320/1,320 tests in
  327 files, 55 unchanged, no skips; tests 755 seconds. The retry reused all
  33 generators in both passes and confirmed the same 98 artifacts; the first
  attempt had run 30 generators twice with 3 unchanged. AC sources unchanged;
  syntax parsed 1,327 modules. Format, diff, staged diff and LFS passed. Passing
  logs removed; summary: .cache/release/last-summary.json. Resource measurement
  summary: .cache/batch-561-564-resources.json; temporary scripts removed.

- 2026-12-14, phase 5 step 565 (wall cell presentation): the platform strips
  layer palette/priority bits and expands each wall cell's remaining stack with its
  common flip. The game retains wall map traversal and cell positions. Pending
  words are read again after interning and its audit observer; absent tiles leave
  their unused tails unchanged. No buffers or per-cell allocations are added.
  Five isolated Node samples, each building scenes 0 to 3 three times, measured
  median elapsed 49.724 to 50.333 ms; CPU 62 to 47 ms is coarsely quantized.
  Both projections hash to 1423092170. No CPU improvement is established.
  Golden traces were not re-recorded. Line ceiling 72,868.
  Block check passed: 52/52 tests in 49 seconds; ESLint passed.

- 2026-12-14, phase 5 step 566 (occupied scene cell decoding): the platform
  reads a layer cell's palette and common flip and populates the shared pending
  triple. Stack length follows the stored words before applying the flip; an absent
  second word ignores the third, and an unflipped cell retains the scratch word.
  All depth comparisons, height shifts and insertion decisions remain game code.
  No extra arrays, wrappers or per-cell allocations. Five isolated samples of
  twelve scene builds measured median 50.511 to 49.327 ms, CPU 62 to 47 ms;
  the projection hash remains 1423092170. These timings establish no overall CPU
  gain. Golden traces were not re-recorded. Line ceiling 72,852.
  Block check passed: 54/54 tests in 48 seconds; ESLint passed.

- 2026-12-14, phase 5 step 567 (platform scene stack storage): the platform owns
  the eight interned tile, link, use, free and hash arrays. Camera state drops
  these fields; the pending triple adapter moves to platform/tile-stack-state.mjs
  without a duplicate. Pending aliases, offset guards, the odd empty-chain back
  link and camera edge carry into stackFirst retain their shared live storage.
  Eight byte ranges replace 14,848 retained byte descriptors. Three isolated
  processes per version, each constructing ten LiveGame instances over the same
  product package, measured median heap 45,751,216 to 43,511,192 bytes after GC;
  ArrayBuffers stayed 4,404,382 bytes. Median construction time was 8.487 to
  9.073 ms. Five samples of twelve scene builds measured median 48.051 to
  46.982 ms, CPU 47 to 47 ms, with identical projection hash 1423092170.
  No whole-game CPU gain is established; golden traces were not re-recorded.
  Line ceiling 72,726; WRAM imports 44. ESLint and the new-file hook scan passed.
  Block coverage: 737/737 regular tests in 110 seconds, plus the browser test
  passing elevated in 31 seconds. The initial sandboxed browser batch stalled
  and was interrupted; its regular results remain valid. Initial block log:
  %TEMP%/snes-block-71ToMS. Only the browser file was rerun elevated.

- 2026-12-14, phase 5 step 568 (shared wall tile storage): the platform owns the
  wall tile array used by scene building, object occlusion and the odd back link
  of an empty stack chain. The scene owner drops it; wall maps and heights stay
  game state. Negative, odd and past-table reads keep their original-index overlap
  into neighbouring owners, with the original upper boundary. Byte reads stay in
  a separate platform reader to avoid a registry initialization cycle found by
  the new direct test. Wall map clears use the caller's existing builder state.
  One range replaces 24,000 retained byte descriptors. Three isolated startup
  samples of ten LiveGame instances measured median heap 43,511,192 to 42,369,048
  bytes, ArrayBuffers unchanged at 4,404,382 bytes, construction 9.073 to 8.813 ms.
  The combined 567/568 reduction from 45,751,216 bytes is about 3.2 MiB.
  Five samples of twelve scene builds measured median 46.982 to 47.451 ms,
  CPU 47 to 47 ms; projection hash remains 1423092170. No whole-game CPU gain
  is established. Golden traces were not re-recorded. Line ceiling 72,724;
  address comments 1,380. Resource summary: .cache/batch-565-568-resources.json.
  Block check passed elevated: 746/746 tests in 141 seconds, no skips; ESLint
  passed. The browser batch completed in the same run. Temporary measurement
  scripts and isolated comparison sources were removed.
  Batch 565 to 568 shared incremental release passed: 1,341/1,341 tests in
  334 files, 51 unchanged, no failures or skips. This includes 1,302 regular
  tests and 39 browser tests; the test phase took 608 seconds. Both artifact
  passes ran 30 generators, left 3 unchanged and confirmed the same 98 artifacts.
  AC sources stayed unchanged; syntax parsed 1,335 modules. Format, diff, staged
  diff and LFS checks passed. Passing logs were removed; summary:
  .cache/release/last-summary.json.
- 2026-12-14, phase 5 step 569 (scene object and part flips): the platform translates
  object and part sign flags into tile flip bits, applies the pending tile flip and
  interprets the object row direction. Geometry, row traversal and depth remain in
  scene-load. Shared object, part and tile publications stay at the same sites;
  partFlip still aliases the position scratch. No buffers or per-cell allocations
  are added. Five samples of twelve scene builds with tile uploads give median
  elapsed 208.882 to 201.565 ms and CPU 235 to 218 ms; this small host workload
  establishes no whole-game gain. Retained fixture heap is approximately unchanged;
  asset loading and worker cloning are unchanged. Golden traces are not re-recorded.
  Line ceiling 72,721.
  Focused check passed 54/54 in 47 seconds; ESLint and hook scan passed.
- 2026-12-14, phase 5 step 570 (scene tile cache encoding): stream keys, quarter
  offsets, encoded bank selection, LRU initialization and lookup now belong to
  platform/scene-tile-cache.mjs. The game retains upload scheduling for the next
  step. The old game-side cache implementation is deleted; collision storage,
  live offset reads, key publication before unpacking and the damaged-list boundary
  are unchanged. Cache tests cover flip-independent hits, quarter selection and the
  published eviction prefix after a source failure. Five samples of twelve builds
  and uploads give median elapsed 201.565 to 198.925 ms; CPU 218 to 265 ms. This
  establishes no CPU gain. No buffers, copies or per-tile allocations are added;
  retained fixture heap, loading and worker-clone payload are unchanged in structure.
  Golden traces are not re-recorded. Line ceiling 72,652; address comments 1,377.
  Final focused check passed 25/25 in 36 seconds; ESLint and hook scan passed.
- 2026-12-14, phase 5 step 571 (scene stack upload encoding): scene-tiles.mjs moves
  from game to platform; room entry requests the upload with memory and video rather
  than a lifted runtime accessor. Only presentation work moves: cache resolution,
  planar composition, empty tile emission and the per-stack upload sequence. Room
  transition decisions remain game code. The old module is deleted and its callers
  and incoming link are updated. The sequence keeps its initial step and one step
  per stack; later members and the shared cursor are read after each composition.
  A callback-mutation regression pins these live reads and confirms no video writes
  occur while a step is prepared. Existing planar layout evidence in
  platform/scene-screen-video.mjs (Book I PDF 197/A-2 and 207/A-12) is unchanged;
  no transfer semantics change. Five samples of twelve builds/uploads give median
  elapsed 198.925 to 200.135 ms, CPU 265 to 250 ms; no whole-game gain is established.
  Removing sceneRuntime avoids one temporary runtime object and its sound/random
  closures per upload sequence; no retained buffer or worker-clone payload is added.
  Golden traces are not re-recorded. Line ceiling 72,596; address comments 1,376.
  Focused check passed 69/69 in 38 seconds; ESLint and hook scan passed.
- 2026-12-14, phase 5 step 572 (scene tile cache workspace): the cache adapter and
  its byte mapping over collision storage now live in platform/scene-tile-cache-state.
  The collision owner retains its single live arrays; its game module drops the
  cache-format accessors. The composed tile and quarter cursor move out of sceneRoom
  to the registered platform sceneTileWork owner, which also supplies the golden
  projection. Six cache/composition constants leave data/wram.mjs. The old state
  adapter is deleted; no second cache or compatibility wrapper remains. Registry,
  live byte edits, snapshot restoration and invalid final-word writes are checked;
  negative key offsets still alias the last cache link and the room-placement cursor
  remains shared. Five samples of twelve builds/uploads give median elapsed 200.135
  to 197.011 ms and CPU 250 to 250 ms. Field payload stays 34 bytes, with a small new
  owner registry entry; no per-tile allocations or content/worker-clone payload are
  added. Fixture retained heap varies by tens of KiB and establishes no memory gain.
  Golden traces are not re-recorded. Line ceiling 72,476; WRAM imports 43 and address
  comments 1,373. Resource samples: .cache/batch-569-572-resources.json. Temporary
  measurement script and per-step sample files were removed. The batch establishes
  no whole-game CPU or memory gain; loading, cloning and browser rendering were not
  measured separately.
  Focused check passed 948/948 in 144 seconds; ESLint and hook scan passed.
  Batch 569 to 572 shared incremental release passed: 1,344/1,344 tests in 334
  files, 51 unchanged, no failures or skips; test phase 603 seconds. Both artifact
  passes ran 30 generators, 3 unchanged, confirming 98 artifacts. AC source artifacts
  stayed unchanged; syntax parsed 1,337 modules. Format, diff, staged diff and LFS
  passed. Passing logs removed; summary: .cache/release/last-summary.json.

- 2026-12-14, phase 5 step 573 (object tile allocation reset): the platform owns
  the free-list encoding, slot count and empty draw/upload indices. Game code keeps
  object removal, palette clearing and the sprite transfer in their existing order.
  The full reset regression checks every link; a failed transfer preserves all tile
  allocation and draw-list fields after the earlier job/object/palette reset.
  No buffers, copies or per-slot allocations are added; content loading and worker
  cloning are unchanged. Golden references are unchanged. Line ceiling 72,464;
  address comments 1,372. Resource samples use five runs of 100 screen setups;
  batch measurements are recorded after step 576.
  Focused check passed 193/193 in 49 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 574 (window style and backdrop publication): the
  platform owns the style cache, shared source words and map decoding. Its existing
  state adapter moves out of state/; no second owner or compatibility module remains.
  Game code draws Jake's status after a completed backdrop. Cached styles have no
  effects. Transfer failures retain the published style and staged tiles while
  preserving the old map source; a cached retry does not upload again. The reverse
  carry and full bank-word regression remain binding. No content/clone changes or
  new buffers are introduced. Golden references are unchanged. Line ceiling 72,414;
  address comments 1,370. Resource samples are collected for the batch.
  Focused check passed 199/199 in 50 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 575 (game window initialization): the platform owns
  font/style uploads, window clearing, the first text tile and transfer requests.
  Game code supplies its existing status drawing function directly, without a new
  closure or a platform import of game logic. The callback runs after the backdrop
  and before tile/index/request reset; failures preserve that exact prefix. Tests
  check both failure and callback mutations followed by the remaining reset.
  Existing transfer implementations and hardware contracts are unchanged. No new
  buffers, copies, content loading or clone payload are added. Golden references
  are unchanged. Line ceiling 72,379; address comments 1,368.
  Transfer callbacks may replace the runtime memory context: the subsequent map
  load rereads that context, while style/source publications retain their original
  owner. A two-context regression pins this boundary.
  Final focused check passed 197/197 in 50 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 576 (object palette slot transport): allocation,
  encoded upload offsets and slot reset now share platform/object-palettes.mjs.
  Sprite construction and screen setup call it directly; the old game module and
  reset implementation are deleted and the incoming source link is updated.
  Existing allocation-before-upload-guard failures and overflowing upload aliases
  remain binding. A reset test checks all slots, retained upload records, unrelated
  scene/cycle state and the ninth upload word alias after clearing. Scene palette
  cycles and room decisions stay game code. Golden references are unchanged.
  Line ceiling 72,355; address comments 1,367. No new buffers, per-slot allocations,
  copies, content loading or clone payload are added.
  Five-sample median elapsed for 100 screen setups: baseline 25.951 ms, then
  26.662, 26.822, 26.819 and 26.146 ms after the four steps. Median host CPU: 47,
  31, 32, 31 and 31 ms; timer granularity and JIT/GC variance prevent a CPU claim.
  Retained heap samples vary by tens of KiB and establish no memory gain. These
  samples include model video transfers, not browser rendering; loading and cloning
  were not measured separately. The step 575 sample preceded the live-context
  correction; the final sample includes it. Resource summary:
  .cache/batch-573-576-resources.json. Temporary measurement files were removed.
  Focused check passed 210/210 in 49 seconds; edited-file ESLint passed.
  Batch 573 to 576 shared incremental release passed: 724/724 tests in 158 files,
  227 unchanged files, no failures or skips; test phase 588 seconds. Both artifact
  passes ran 2 generators, left 31 unchanged and confirmed the same 98 artifacts.
  AC source artifacts stayed unchanged; syntax parsed 1,339 modules. Format, diff,
  staged diff and LFS checks passed. Passing logs removed; summary:
  .cache/release/last-summary.json.

- 2026-12-14, phase 5 step 577 (scene palette reset): the complete slot/channel/
  request/cycle reset now belongs to platform/scene-palettes.mjs. Screen and scene
  setup call it directly; the old game implementation is deleted. Channel callbacks
  still observe freed slots before request/cycle clearing; failures retain that
  prefix. Parameterized success/failure tests also preserve inactive cycle fields.
  The existing no-video test pins the channel bytes aliasing object collision state;
  hardware semantics are unchanged. No buffers, copies, content loading or clone
  payloads are added. Golden references are unchanged. Line ceiling 72,336; address
  comments 1,365. Batch samples cover twelve scene builds and 2,400 cycle advances.
  Focused check passed 200/200 in 48 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 578 (scene palette assignment and cycle admission):
  the platform assigns the cached scene slot, publishes its upload entry and adds
  the first matching cycle to the two presentation cycle slots. The old scene-load
  implementation is deleted; scene geometry continues to ask for a palette slot.
  Tests pin cache hits without content reads, matched-record publication when both
  cycle slots are full, partial cycle-field failures and slot/count publication
  before an overflowing upload-list guard. Loaded/raw full-scene comparisons remain
  binding. No extra storage, per-cell allocations, content loading or clone payload
  is added. Golden references are unchanged. Line ceiling 72,298; address comments
  1,363. Batch resource samples retain the same workload.
  Focused check passed 77/77 in 47 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 579 (palette cycle progression and requests): the
  encoded cycle scheduler moves from game/ to platform/; the frame loop calls it
  at the same point. No second implementation remains and the incoming link is
  updated. Boundary tests cover forward/reverse wrap, empty reverse cycles, the
  shifted index carry, a zero request replacing a pending one, early zero-step
  exit and second-slot selection after first-slot accumulation. Per-frame work,
  allocations and storage are unchanged; content loading and cloning are unchanged.
  Golden references are unchanged. Line ceiling 72,260; address comments 1,362.
  Focused check passed 30/30 in 36 seconds; edited-file ESLint and link scan passed.

- 2026-12-14, phase 5 step 580 (palette storage and access): ten palette slot/
  cycle fields move from sceneRoom to the existing platform paletteBuffers owner.
  Its state adapter moves from state/ to platform/palette-state.mjs, and the frame
  cycle-length view points to the new owner. The old schema/layout fields, adapter
  and twelve WRAM constants are deleted. The same 318 payload bytes remain in ten
  typed arrays, with no second owner, duplicate buffers or per-entry allocations.
  Registry/disjoint-storage and snapshot tests cover every moved field; direct
  byte edits, fractional cycle-end words, odd writes across the frame-request
  boundary and the object upload overflow still share live storage. Colour effect
  requests and phase retain their game-state owner. Golden references are unchanged.
  Line ceiling 72,111; address comments 1,356. Resource summary:
  .cache/batch-577-580-resources.json. Five-sample median elapsed for twelve builds
  and 2,400 cycle advances/sends: baseline 47.788 ms, then 47.925, 47.966, 47.759
  and 47.845 ms. Median host CPU: 63, 47, 47, 47 and 47 ms; timing granularity and
  JIT/GC variance prevent a whole-game CPU claim. Retained fixture heap varies by
  tens of KiB and establishes no memory gain. Content loading and worker cloning
  are unchanged in structure, not measured separately. Temporary measurement
  script and per-step samples were removed.
  Focused check passed 883/883 in 98 seconds; edited-file ESLint and hook scans passed.
  Batch 577 to 580 shared incremental release passed: 1,359/1,359 tests in 335
  files, 52 unchanged files, no failures or skips; test phase 603 seconds. Both
  artifact passes ran 30 generators, left 3 unchanged and confirmed the same 98
  artifacts. AC sources stayed unchanged; syntax parsed 1,342 modules. Format, diff,
  staged diff and LFS passed. Passing logs removed; summary:
  .cache/release/last-summary.json.

- 2026-12-14, phase 5 step 581 (fixed-colour execution): the complete effect
  request/phase interpreter moves from game/ to platform/fixed-colour.mjs. Frame,
  new-game and room-entry callers keep their original sequence points; the old
  module is deleted and its incoming link is updated. Tests pin reset/flash/ramp
  priority, callback mutations and output failures before request acknowledgement,
  plus phase publication before a source failure. Hardware output helpers and their
  recorded manual contracts are unchanged. No buffers, copies, per-frame allocations
  or content/clone payloads are added. Golden references are unchanged. Line ceiling
  72,058; address comments 1,354. Resource samples use six million mixed effect
  requests/applications; the baseline loads the preceding committed implementation.
  Focused check passed 107/107 in 39 seconds; edited-file ESLint and link scan passed.

- 2026-12-14, phase 5 step 582 (named script effect requests): the decompiler
  emits flash, grey/red ramp, selection and reset calls through state.screen.
  Its platform prototype owns the request masks. The same screen object and live
  colourRequest accessor remain shared; one prototype and six functions are added
  globally, with no methods or closures per script state and no per-call allocation.
  Seven generated groups are regenerated, not edited by hand. Tests check every
  request word and read/write count, shared prototypes, source emission and the
  literal fallback for unknown expressions. The interpreter comparison fixture uses
  the same API over its instrumented byte boundary; full script comparisons remain
  binding. No content/clone payload change is introduced. Golden references are
  unchanged; the line ceiling stays 72,058. Resource samples use equivalent inline
  request methods for the earlier implementation and the shared prototype afterward;
  all samples use six million requests/applications. The shared-prototype sample
  is slower in this host workload; the batch summary records the cost without a
  whole-game performance claim.
  Focused check passed 52/52 in 49 seconds; edited-file ESLint and hook scans passed.

- 2026-12-14, phase 5 step 583 (colour-effect storage): request and phase move
  from sceneRoom to the existing platform paletteBuffers owner. The old schema/
  layout entries and two src/data/wram constants are removed; tools retain the
  constants for independent operand checks. Script field projection now names the
  palette owner, and fight-list overflow segments point to the same fields. The
  palette adapter no longer needs scene storage. Tests pin script method calls,
  fight overflow, odd writes between request/phase, and direct byte edits sharing
  one live store. Existing registry/snapshot storage contracts cover every byte.
  The four payload bytes stay in two typed arrays; no duplicate or per-call storage
  is added. Golden references are unchanged. Line ceiling 72,054; address comments
  1,352. Content loading and worker clone payloads are unchanged in structure.
  The initial block check passed 897/898 in 99 seconds and exposed an old explicit
  script-owner inventory that omitted the platform owner. Both affected storage
  lists are updated without changing assertions; the corrected file passed 13/13
  through test:block in one second. Other passing results remain valid. Edited-file
  ESLint and hook scans passed; the shared release covers the final batch state.

- 2026-12-14, phase 5 step 584 (Matrix white transitions): the two complete
  white-fade sequences move from matrix-scene to platform/matrix-fades.mjs. Game
  code keeps the decision and the scene work between the fades; the old loops are
  deleted. Tests check all 32 levels in both directions, one wait before every
  colour action, no preparation-time level writes, live video reads on the way to
  white, the captured video on the way back, final Matrix screen restoration and
  wait-failure prefixes. The per-step closures already existed; no buffers, copies
  or additional per-frame allocations are added. Hardware helpers and their manual
  contracts are unchanged. Golden references are unchanged. Line ceiling 72,034.
  Resource summary: .cache/batch-581-584-resources.json. Five-sample median elapsed
  for six million effect requests/applications: baseline 241.284 ms, then 246.730,
  278.895 and 247.902 ms after steps 581 to 583. Median host CPU: 265, 250, 281
  and 265 ms. The prototype sample in step 582 is slower; the final sample returns
  near baseline, so no whole-game CPU gain or bound is established. For 20,000
  Matrix white-fade pairs, median elapsed is 93.775 to 91.537 ms; CPU stays 94 ms.
  Retained fixture heap samples do not establish a memory gain. Loading, cloning
  and browser rendering were not measured separately; content/clone payloads stay
  unchanged in structure. Temporary measurement scripts, comparison modules and
  per-step samples were removed.
  Focused check passed 37/37 in 35 seconds; edited-file ESLint and hook scans passed.
  Batch 581 to 584 shared incremental release passed: 1,383/1,383 tests in 338
  files, 52 unchanged files, no failures or skips; test phase 604 seconds. Both
  artifact passes ran 30 generators, left 3 unchanged and confirmed the same 98
  artifacts. AC sources stayed unchanged; syntax parsed 1,347 modules. Format, diff,
  staged diff and LFS passed. Passing logs removed; summary:
  .cache/release/last-summary.json. This includes the corrected script-owner inventory.

- 2026-12-14, phase 5 step 585 (Matrix frame presentation): the complete frame
  colour, blink, scroll, row-clear and cursor output moves to platform/matrix-frame.
  Scene code retains the joypad read after presentation. Tests pin both blink
  cadences, palette output, per-cycle acknowledgement after successful output,
  transfer-time cursor changes and cursor publication before drawing failure.
  Existing hardware helpers and their manual contracts are unchanged. No buffers
  or per-frame allocations are added; the existing blink tuple loop is retained.
  Golden references are unchanged. Line ceiling 71,979.
  Focused check passed 36/36 in 36 seconds; edited-file ESLint and hook scans passed.

- 2026-12-14, phase 5 step 586 (Matrix presentation words): palette selection,
  blink phases and the shown cursor move from the game adapters to the platform's
  matrixPresentationState view. Their four layout constants leave data/wram and
  the object overlay catalog; the existing object arrays remain the sole storage.
  Byte writes, room-object aliases and golden projection still see the same words.
  The platform caches the resolved arrays lazily rather than looking up their
  owner on every access. Text reset preserves publication order. Tests pin odd
  byte overlaps, word narrowing, direct object edits, projection and reset/selection.
  No payload buffer or content/clone representation is added. Golden references
  are unchanged. Line ceiling 71,957; address comments 1,351.
  Initial focused check: 1,129/1,130 passed in 150 seconds; the remaining glyph
  assertion still named the removed game palette accessor. The assertion now reads
  the platform view and its file passed 3/3 through focused test:block. Other passing
  checks remain valid; edited-file ESLint and hook scans passed.

- 2026-12-14, phase 5 step 587 (menu title colour sequence): palette preparation,
  the travelling gradient light, tail restoration and the complete white fade move
  to platform/menu-title-colours. The menu retains music cue and object-show timing.
  Its two colour service words leave startMenuState; the platform retains the shared
  cursor word and the existing private base-colour bytes. Tests pin all fade colours,
  word-width shifts, both waits per light step, the tail, live video reads, source
  failure prefixes and interrupted waits. No colour buffer or per-frame allocation
  is added; one cached platform view replaces the two game-view descriptors.
  Golden references are unchanged. Line ceiling 71,894; ROM literals 891.
  The extracted sequence adds one generator per title entry, with the existing
  step closures retained. Focused check passed 60/60 in 39 seconds; edited-file
  ESLint and hook scans passed.

- 2026-12-14, phase 5 step 588 (shared frontend sprite output): every scene,
  Matrix, intro, menu and title sprite send uses the platform's single transfer
  source and the same live frontendSprites list. The legacy source constant leaves
  objects/frameControl/Matrix state and the menu/title resource records; the unused
  state sprite-write closure is deleted. Scene hiding writes the platform buffer
  directly with the same overlapping word order. Tests cover every send context,
  source identity and live callback edits; existing scene tests keep hidden entries,
  untouched object storage and the late clear-colour read. No list, copy or per-send
  allocation is added. Hardware helpers and their manual contracts are unchanged.
  Golden references are unchanged. Line ceiling 71,882.
  Focused check passed 1,156/1,156 in 151 seconds; edited-file ESLint and hook
  scans passed. The final source-note cleanup moves the retired sprite-source
  comment to the platform; the address-comment ceiling falls to 1,350.
  Final ratchet check passed 2/2; the current-work summary was shortened to its
  existing output budget before that check. Resource summary:
  .cache/batch-585-588-resources.json. Five-sample median elapsed/host CPU:
  100,000 Matrix callbacks before/after step 585: 43.734/63 to 44.928/62 ms;
  one million four-field access rounds before/after step 586: 155.249/156 to
  21.017/16 ms; 10,000 complete title fade steps before/after step 587:
  27.738/31 to 28.518/31 ms; 10,000 sprite-hide passes before/after step 588:
  30.808/31 to 29.818/31 ms. Field samples use the original unionWord getter
  bodies over the same object storage; other baselines load the preceding source.
  These workloads establish no overall game CPU or retained-memory gain. Retained
  fixture heap is noisy; loading, cloning and browser rendering were not measured
  separately. Content and worker-clone payloads are unchanged in structure.
  Temporary measurement scripts and baseline modules were removed.
  Batch 585 to 588 shared incremental release passed: 1,393/1,393 tests in 342
  files, 52 unchanged files, no failures or skips. Total duration: 706 seconds;
  test phase: 688 seconds. Both artifact passes ran 30 generators, left 3 unchanged
  and confirmed the same 98 artifacts. AC sources stayed unchanged; syntax parsed
  1,354 modules. Format, diff, staged diff and LFS passed. Passing logs removed;
  summary: .cache/release/last-summary.json. The corrected glyph assertion passed
  in this final batch state.

- 2026-12-14, phase 5 step 589 (intro and title sprite grids): the platform
  traverses both grids and advances the character sheet. Intro and title retain
  object ordering, animation, timers and joypad reads. Tests pin the early
  clipping reads, row stride, coordinate and character wrap, high-table alias
  and previous sprite writes at exhaustion. The same live sprite list is used
  with no new allocation. Existing hardware encoding and golden traces are
  unchanged. Line ceiling 71,843; address comments 1,349.
  Focused check passed 62/62 in 40 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 590 (title scroll palette): the platform owns the
  clear and the blend's colour fill. The mask and shift reads precede all 48
  descending word writes. The title still decides when to clear, fade and
  upload. One existing palette view serves the entire fill; no palette copy
  or allocation per colour is introduced. Golden traces are unchanged.
  Line ceiling 71,832. Focused check passed 61/61 in 37 seconds; edited-file
  ESLint passed.

- 2026-12-14, phase 5 step 591 (prologue row placement): the platform chooses
  the wrapped map row, centres the text and writes the glyphs and blanks.
  Playback supplies the live scroll, cursor and terminal delay. Cursor and
  delay publication precede the same trailing blanks, including interrupted
  writes. One cached view serves the text reads for the row. The existing
  write closure and live aliases remain. Golden traces are unchanged.
  Line ceiling 71,803. Focused check passed 63/63 in 36 seconds; edited-file
  ESLint passed.

- 2026-12-14, phase 5 step 592 (cutscene far-layer programs): pitch, per-line
  scroll and credits all build their far-layer program in the platform. Sound,
  screen shake and credits progression stay in the animation. The position and
  mirror are captured before transfer setup; the program head reads speed after
  setup. The pitch gap, reversed write order and credits send-before-clear
  remain. The existing map and line buffer alias is retained. The temporary
  scroll terms object is removed. Golden traces are unchanged.
  Line ceiling 71,734. Focused check passed 54/54 in 35 seconds; edited-file
  ESLint passed.
  Resource summary: .cache/batch-589-592-resources.json. Five alternating samples
  of 60,000 operations, baseline 7bfde5b, compared matching output bytes. Median
  elapsed/host CPU in milliseconds: intro grid 101.190/110 to 110.279/109;
  title blend 67.305/63 to 36.815/47; prologue row 253.368/266 to 168.421/171;
  cutscene line scroll 182.752/187 to 182.011/188. The sprite grid took longer
  in this fixture with similar CPU time. Heap deltas after GC do not establish
  a retained-memory gain. Content and worker-clone payload structure are unchanged.
  Loading, cloning, browser rendering and overall gameplay CPU were not measured.

- 2026-12-14, phase 5 step 593 (cutscene sprites): the platform composes scene
  parts and encodes the portrait position. The base and picture flip capture
  the scene sign before part reads; each offset samples it again. The portrait
  counter and far-layer update still precede the sprite during the entry phase.
  Golden traces are unchanged. Line ceiling 71,699; address comments 1,347.
  Focused check passed 68/68 in 36 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 594 (credits text placement): the platform centres the
  page and lays out each row using live text reads. Page progression still owns
  the header, timer and cursor publication. A two-row test covers the centred
  positions, wrapped glyph lookup and next-page cursor.
  Golden traces are unchanged. Line ceiling 71,663; address comments 1,344.
  Focused check passed 55/55 in 36 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 595 (credits layer fade): the platform clears and sets up
  the text layer at the same boundaries and applies the credits fade to its
  single-line program. Cutscene playback still advances the page timer before
  the writes. The regression checks both fade windows and ordered line writes.
  Golden traces are unchanged. Line ceiling 71,629; address comments 1,344.
  Focused check passed 71/71 in 36 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 596 (cutscene frame presentation): the platform sends
  sprites and publishes the near and far scroll positions. The frame job owns
  motion, fade and input. Regression coverage mutates scroll during the sprite
  upload and during the first scroll write, pinning the two sampling boundaries.
  Golden traces are unchanged. Line ceiling 71,623; address comments 1,344.
  Focused check passed 72/72 in 37 seconds; edited-file ESLint passed.
  Resource summary: .cache/batch-593-596-resources.json. Five alternating samples
  compared with b9da3e1, with matching output checksums and selected state.
  Median elapsed/CPU milliseconds for 600,000 operations: sprites including
  portrait 356.564/360 to 362.269/359, credits fade 209.238/218 to 209.786/203,
  frame presentation 128.763/125 to 108.020/109. For 40,000 new credits pages:
  425.767/437 to 188.298/203. Post-GC heap deltas describe these fixtures.
  The batch adds no presentation buffers and changes no worker payload fields.
  The samples use a stub video interface and do not measure loading, worker
  cloning, rendering, or overall gameplay CPU and retained heap.

- 2026-12-14, phase 5 step 597 (title parallax): the platform derives horizontal and
  vertical layer positions from the frame position. The vertical path sends
  the palette in place of the middle-layer write at the original threshold.
  Tests cover the scroll ratios and both sides of the transition.
  Golden traces are unchanged. Line ceiling 71,607; address comments 1,344.
  Focused check passed 62/62 in 36 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 598 (title map uploads): horizontal and vertical title map
  uploads use the platform scheduler. Tests pin signed termination, strict
  vertical time comparison, the odd cursor guard and cursor publication before
  the source and destination reads.
  Golden traces are unchanged. Line ceiling 71,590; address comments 1,344.
  Focused check passed 64/64 in 36 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 599 (start-menu row layout): the platform owns the label,
  arrow and copyright offsets and traverses the highlighted row through one
  live map view. The clear similarly reuses one view. Coverage pins the cursor
  carry, odd row alignment, full row extent and unchanged neighbouring bytes.
  Golden traces are unchanged. Line ceiling 71,571; address comments 1,344.
  Focused check passed 60/60 in 40 seconds; edited-file ESLint passed.

- 2026-12-14, phase 5 step 600 (start-menu frame output): the platform sends sprites,
  map, palette and optional title stripes. Its return value preserves the
  animation gate for playback even when writes change the live counter. One
  stripe view supplies the descending reads. Coverage changes that counter
  during upload and checks that later stripe reads still see live writes.
  Golden traces are unchanged. Line ceiling 71,558; address comments 1,344.
  Focused check passed 62/62 in 39 seconds; edited-file ESLint passed.
  Resource summary: .cache/batch-597-600-resources.json. Five alternating samples
  compared with e8d970c. All fixture output checksums and sampled state matched.
  Median elapsed and host CPU in milliseconds: 350,000 horizontal title frames
  1399.221/1407 to 1391.760/1375; 750,000 vertical title frames 111.335/109 to
  92.816/94; 50,000 menu clears plus one row highlight each 489.436/485 to
  127.677/125; 500,000 start-menu frames 161.913/156 to 106.765/110. The stub
  video interface isolates host code. Payload fields and presentation buffers
  stay the same. Loading, cloning, rendering, overall CPU and retained heap
  were not measured.

- 2026-12-14, phase 5 step 601 (start-menu label drawing): the platform traverses
  the label through live font and map views. Tests cover a source bank wrap, a
  translated destination wrap, and a write that changes the next character and
  the live text attribute. The current label keeps its original attribute word.
  Golden traces are unchanged. Line ceiling 71,547.
  Focused check passed 63/63 in 55 seconds. Edited-file ESLint passed.

- 2026-12-14, phase 5 step 602 (start-menu map and cursor): the platform
  rebuilds the menu map, draws or erases the arrow through the shared text
  argument and highlights the live cursor's row. The language shift stays
  pinned until the next rebuild. Playback still publishes the new cursor
  between erasing the old arrow and drawing the new one.
  Golden traces are unchanged. Line ceiling 71,518.
  Focused check passed 63/63 in 50 seconds. Edited-file ESLint passed.

- 2026-12-14, phase 5 step 603 (start-menu row labels): the platform places
  the ordinary labels, optional credits and the extra save slot digits. Menu
  playback supplies the text choices, availability and save validation. A
  regression changes the translation during the digit glyph read to pin the
  later slot lookup and the odd tile offsets.
  Golden traces are unchanged. Line ceiling 71,499.
  Focused check passed 64/64 in 55 seconds. Edited-file ESLint passed.

- 2026-12-14, phase 5 step 604 (title animation graphics preparation): the
  platform owns the packed graphics sources and reuses a single stripe view.
  The large stream still unpacks before the small stream. Each frame is read
  after the preceding stripe group has been written, keeping earlier writes
  visible if the next frame read fails.
  Golden traces are unchanged. Line ceiling 71,497. ROM literals 889.
  Focused check passed 59/59 in 52 seconds. Edited-file ESLint passed.
  Resource summary: .cache/batch-601-604-resources.json. Compared with addaa91,
  isolated samples produced the same output checksums and selected state.
  Median elapsed and host CPU in milliseconds changed from 311/312 to 182/187
  for 240,000 synthetic labels, 296/296 to 293/297 for 6,000 pairs of main and
  resume menus, and 220/235 to 193/188 for 200,000 stripe rebuilds. The arrow
  samples in a shared process were noisy. Five fresh-process samples per
  version for one million arrow moves had medians of 213/219 and 213/234.
  Three alternating 6,000-NMI live runs per version reached gameplay. Their
  median elapsed time was 6.29 and 6.20 seconds, host CPU 8.53 and 8.69 seconds,
  retained managed heap 50,546,000 and 50,471,384 bytes. ArrayBuffer and
  external memory medians matched. These samples cover the Node live workload.

- 2026-12-14, phase 5 step 605 (scene picture staging): the platform reads the
  packed picture arguments in list order and unpacks into the high scene
  layer before uploading. A regression checks the live list with a failing
  length byte, then verifies the staged bytes and transfer order on success.
  Golden traces are unchanged. Line ceiling 71,484. WRAM imports 42.
  Focused check passed 120/120 in 42 seconds. Edited-file ESLint passed.

- 2026-12-14, phase 5 step 606 (scene palette commands): the platform reads
  their arguments and copies the bytes in one loop. The video publishes the
  palette after the shadow copy completes. Coverage verifies a source that
  overlaps the shadow, partial failures and the wrapped full-bank copy.
  Golden traces are unchanged. Line ceiling 71,475.
  Focused check passed 85/85 in 51 seconds. Edited-file ESLint passed.

- 2026-12-14, phase 5 step 607 (scene screen video reset): the platform hides
  the frontend sprites directly in their live position and size arrays,
  resets the video and clears the fill colour after palette output. The
  interrupt path retains the setup and scratch reset. The test starts with
  high X bits, large sprites and a populated picture and priority, and changes
  the fill colour during sprite output.
  Golden traces are unchanged. Line ceiling 71,473.
  Focused check passed 106/106 in 43 seconds. Edited-file ESLint passed.

- 2026-12-14, phase 5 step 608 (game screen layer setup): the platform
  configures the hardware layers before clearing their shadows through one
  view and replacing the display shadow with forced blank. Game setup resets
  the fade afterwards. Room entry uses the same display shadow operation.
  Coverage checks the interrupt and hardware-write order against the original
  shadow and fade values.
  Golden traces are unchanged. Line ceiling 71,463. Address comments 1,343.
  Focused check passed 436/436 in 69 seconds. Edited-file ESLint passed.
  Resource summary: .cache/batch-605-608-resources.json. Five fresh processes
  per version reproduced the same checksums against 0824bdf. Median elapsed
  and host CPU in milliseconds changed from 26/31 to 25/32 for 100,000
  packed picture uploads, 277/281 to 244/234 for 40,000 palette copies,
  386/375 to 79/109 for 100,000 scene video resets, and 35/47 to 33/47 for
  200,000 game layer setups. These tests use a stub picture interface.
  Three alternating 6,000-NMI live runs per version reached gameplay. Their
  median elapsed time was 6.64 and 6.58 seconds, host CPU 8.94 and 8.69 seconds,
  retained managed heap 50,587,824 and 50,481,952 bytes. ArrayBuffer and
  external memory medians matched. These samples cover the Node live workload.

- 2026-12-14, phase 5 step 609 (final NMI screen settings): the platform
  publishes brightness, main and sub layers, main-window layers and H-DMA
  channels through one live shadow view. Each output samples the low byte
  after the preceding output. The frame test also updates brightness at
  joypad input and checks that the fade runs before the final display write.
  Golden traces are unchanged. Line ceiling 71,463.
  Focused check passed 331/331 in 64 seconds. Edited-file ESLint passed.

- 2026-12-14, phase 5 step 610 (display shadow during fades): the platform
  advances its own display word, preserving the high byte, forced-blank
  rules and terminal levels. The game frame and room transition views only
  carry the fade timing. Tests read the display word from the platform and
  still cover word wrapping and the ordering at room and screen setup.
  Golden traces are unchanged. Line ceiling 71,458.
  Focused check passed 235/235 in 71 seconds. Edited-file ESLint passed.

- 2026-12-14, phase 5 step 611 (camera edge uploads): the platform reads
  requests and positions from one live camera view. The column precedes the
  row, and each edge is acknowledged after both layer transfers. Both
  layers use the same sample on each axis, with vertical position sampled
  after horizontal output. A failed low-layer transfer leaves its edge
  pending for retry and preserves the earlier column acknowledgement.
  Golden traces are unchanged. Line ceiling 71,450. Address comments 1,341.
  Focused check passed 116/116 in 54 seconds. Edited-file ESLint passed.

- In phase 5 step 612 on 2026-12-14, the platform's portrait job restores
  the transfer channel if a palette cycle was sent and a portrait waits.
  The operation reads content and request operands after setup and
  acknowledges the portrait after tiles and colours. The frame regression
  changes the request during setup and the palette operands during tiles.
  Golden traces are unchanged. Line ceiling 71,440. Address comments 1,339.
  Focused check passed 84/84 in 53 seconds. Edited-file ESLint passed.
  In three isolated processes per version, all synthetic checksums matched
  1d2fd6e. Median elapsed time changed from 49 to 10 ms for 300,000 screen
  updates and from 94 to 75, 99 to 16, and 47 to 41 ms for 200,000 fade
  steps, map calls, and portrait requests respectively. Screen publication
  uses direct calls and the map path uses a shared traversal table. The
  map timing includes idle edges as well as transfers. All six 6,000-NMI
  live runs reached gameplay. Median elapsed
  time was 5.87 and 5.91 seconds, CPU time 8.11 and 7.84 seconds, and retained
  managed heap 50,618,280 and 50,582,360 bytes. The two versions had matching
  ArrayBuffer and external memory medians. These samples cover the Node
  live workload and are stored in .cache/batch-609-612-resources.json.

- In phase 5 step 613 on 2026-12-14, the platform copies both scene layers
  into wrapped camera edge buffers. Normal reads use the two live layer
  arrays. Overflow still follows the original overlap from the high layer
  to the low layer and into the first tile stack list. The camera keeps
  motion, scratch publication and the pending count. A right-edge fixture
  checks the exact 32-word output of both layers and the pending count.
  Golden traces are unchanged. Line ceiling 71,417.
  Focused check passed 60/60 in 52 seconds. Edited-file ESLint passed.

- In phase 5 step 614 on 2026-12-14, the scene palette job takes the count
  from the transfer mailbox and reads each descending entry from the
  same live list. Backdrop output follows the palettes and the request
  clears after the backdrop. A regression changes the next palette and
  the backdrop during output, then checks the stop for an invalid index.
  Golden traces are unchanged. Line ceiling 71,412.
  Focused check passed 102/102 in 53 seconds. Edited-file ESLint passed.

- In phase 5 step 615 on 2026-12-14, the object palette job reads even
  offsets directly from the upload list and the slots that follow it.
  The shared byte reader handles odd offsets and preserves the boundary
  stop. The test crosses the boundary in both alignments, modifies an
  upcoming entry during output and checks the stop at the last byte.
  Golden traces are unchanged. Line ceiling 71,410.
  Focused check passed 103/103 in 54 seconds. Edited-file ESLint passed.

- In phase 5 step 616 on 2026-12-14, text waits, window setup and frame
  service share the platform request arrays. Clear chunks advance the
  cursor and remaining count before output. The map, mask upload and
  readback acknowledge after output and read requests published by earlier
  transfers. Tests cover a failed clear across the word wrap and a pending
  readback after an instant-text failure.
  Golden traces are unchanged. Line ceiling 71,403.
  Focused check passed 174/174 in 52 seconds. Edited-file ESLint passed.
  Three fresh processes per version reproduced matching synthetic checksums
  against a6e7bc8. Median elapsed time changed from 557 to 107 ms for 60,000
  camera steps, 56 to 12 ms for 160,000 scene palette jobs, 95 to 42 ms for
  160,000 object palette jobs and 105 to 14 ms for 180,000 text jobs. The
  camera workload includes right-edge continuations. The picture interface
  in the upload workloads accumulates transfer arguments without rendering.
  All six 6,000-NMI live runs reached gameplay. Median elapsed time was
  6.17 and 6.20 seconds, host CPU time 8.22 and 8.56 seconds, and retained
  managed heap 50,580,240 and 50,547,272 bytes. ArrayBuffer and external
  memory medians matched. See .cache/batch-613-616-resources.json.

- In phase 5 step 617 on 2026-12-14, the picture and sprite jobs and the
  camera gate read the same frame mailbox. Picture uploads read the index
  from object work and follow the guarded source and slot lists in reverse
  order. The index is written after all picture output and the mailbox
  closes after sprite output. Tests cover a live source edit, an odd record
  and failed picture and sprite output. Golden traces are unchanged.
  Line ceiling 71,393. Focused check passed 116/116 in 58 seconds.
  Edited-file ESLint passed. In three fresh processes per version, 80,000
  jobs with eight picture records and one sprite publication each produced
  matching checksums against 897a9e1. Median elapsed time was 138 and 141 ms.
  The stub picture interface only accumulates transfer arguments.

- In phase 5 step 618 on 2026-12-14, palette cycle output reads the live
  request and palette buffers. The selected slot supplies the direction,
  and the first length word supplies the byte count for either slot.
  The pointer clears after output. The frame test covers the odd slot
  stop and a failed send leaving the request pending. Golden traces are
  unchanged. Line ceiling 71,384. Focused check passed 130/130 in 52 seconds.
  Edited-file ESLint passed.
  Three fresh processes per version reproduced matching checksums against
  238a181 for 500,000 palette cycle calls alternating the two slots.
  Median elapsed time was 24.5 and 23.3 ms with a stub transfer interface.

- In phase 5 step 619 on 2026-12-14, the portrait setup, wait and frame
  job use the same request arrays. The source index and fallback bank
  come from the service pointer owner. The tile channel is restored after
  a palette collision, the palette operands are sampled after tile output,
  and a failed palette leaves the request pending. The frame test also covers
  the destination changing during tile output and the palette word's high byte.
  Golden traces are unchanged. Line ceiling 71,379.
  Focused check passed 242/242 in 57 seconds. Edited-file ESLint passed.
  Three fresh processes per version reproduced matching checksums against
  d4649af for 500,000 portrait requests that restored the channel each time.
  Median elapsed time was 23.3 and 26.8 ms with a stub transfer interface.

- In phase 5 step 620 on 2026-12-14, the platform reads the glove's picture
  request and coordinates directly from combat state. It acknowledges the
  picture after output, then samples the current kind and the high bytes
  of the coordinates for sprite output. The camera reset uses the same
  hold word as the map upload gate. This removes the remaining frame-job
  view. The frame test covers a failed picture and live, hidden and visible
  sprite positions. Golden traces are unchanged. Line ceiling 71,348.
  Focused check passed 212/212 in 57 seconds. Edited-file ESLint passed.
  Three fresh processes per version reproduced matching checksums against
  230357d for 500,000 glove jobs alternating a
  crosshair upload and a hidden sprite. Median elapsed time was 25.1 and
  31.0 ms with a stub transfer interface.

  Three alternating 6,000-NMI Node live runs per version reached gameplay.
  Against 897a9e1, median elapsed time was 6.24 and 6.19 seconds, host CPU
  time was 8.67 and 8.41 seconds, and retained managed heap was 50,574,792
  and 50,513,256 bytes. ArrayBuffer and external memory medians matched.
  The picture, portrait and glove stub workloads took longer after the
  changes, while the palette cycle workload took less time. The live
  samples cover the full Node workload, with rendering and audio.
  See .cache/batch-617-620-resources.json and the four local workload
  reports in .cache/.

- On 2026-12-15 (block 623, user recording of the German Matrix intro in the
  docks office), typing reads one code at the text pointer instead of a code
  word. The original loads a word and keeps its low byte; at the last code of
  the last text the word's high byte lay at MATRIX_END (81:CDB2), which the
  product does not hold, so the session stopped with rom_byte_absent.
  matrixCursorCode replaces matrixCursorWord; tools/matrix-content.test.mjs
  now compares every code up to MATRIX_END - 1 without image reads. The
  recording replays past the former fault with all WRAM checks equal.
  Focused check passed 73/73 in 51 seconds; golden traces unchanged.

- On 2026-12-15 (block 624, user recording), learning a spell stopped with
  rom_byte_absent at 8E:B01F. Script 1F7 asks for the state property of actor
  FFFF, the no-actor value, and ORs the answer away; the original still reads
  the record word one entry past the actor table. tools/extract-original-bytes.mjs
  names that word as a contract range, so assets/vm-original-bytes.json holds
  two more bytes (106 in 22 runs); tools/original-bytes.test.mjs compares the
  read on the product view. The recording replays past the former fault with
  all WRAM checks equal.

- In phase 5 step 625 on 2026-12-15 (presentation-retirement), object tile
  uploads publish both halves through the guarded upload record interface
  (setUploadRecordWord): per half the character, then the slot; the slot list
  advances after the second half and the picture cursor after each half. The
  per-record job views of the animation state are deleted, with their cache.
  Tests now write real work memory and check that each half is published
  before the next cursor read and the slot advance; an odd record stops before
  the slot. Golden traces are unchanged. Line ceiling 71,291. Focused check
  passed 88/88 in 39 seconds. Edited-file ESLint passed. In three fresh
  processes per version, 200,000 tile uploads of a supplied pair produced the
  same result against e83432c; median elapsed time fell from 152 to 69 ms.

- In phase 5 step 626 on 2026-12-15 (presentation-retirement, user decision to
  move the occlusion and Matrix bank buffers before closing phase 5), the
  object sprite pass's occlusion masks and tiles leave the sceneRoom game owner
  for the platform owner spriteOcclusion (src/platform/sprite-occlusion-
  buffers.mjs), a word-buffer layout like the wall tiles. The entered object and
  its collected flags stay game state. Byte routing and golden projection come
  from the registry; tools/sprite-occlusion-buffers.test.mjs covers the storage
  contract and routing. Golden traces unchanged. Line ceiling 71,290. Focused
  check passed 803/803 in 154 seconds. Three fresh processes per version, one
  million mask and tile write/read rounds: same checksum against bdc6471,
  median 109.6 and 103.1 ms.

- 2026-12-15, phase 5 closed: presentation-retirement closes after an inventory
  following step 626. Outside src/platform/ and src/video/ the video terms left
  are comments, state-layout registry entries and neutral game flags (object on
  screen); the remaining register imports are system, reset, input or audio,
  which the 2026-12-11 decision keeps out of phase 5. The Matrix bank screen
  buffers (7F:0000 to 0215: character tiles, scroll table, text row, map edit
  ring, gauges) time-share the room's wall map and stay with its sceneRoom
  owner as an accepted exception (user decision 2026-12-15), like the shared
  upload record bytes of step 543; the Matrix maps from 7F:0216 on are game
  data that the node search reads. All seven phase 5 groups are complete; no
  code changed. Phase 6 (input) is next.

- In phase 6 step 628 on 2026-12-15 (buttons), src/constants/buttons.mjs names
  the twelve controller buttons by their physical names, the direction and
  action groups and the direction index (user decision 2026-12-15). Player
  control, glove movement, action and target, the menu choice and confirm key,
  the start, member, cutscene and Matrix rules and the soft reset use the names;
  the decompiler names the scripts' held-button mask ACTION_BUTTONS (0xf0f0).
  The PAD_ button bits leave src/data/wram.mjs; tests that build pad words take
  them from tools/original-wram.mjs. The button values are unchanged, so golden
  traces are unchanged and no hot path changes (glove movement drops a shift).
  WRAM imports fall from 42 to 35. The line ceiling rises by 22 to 71,312: the
  module replaces the constants and one decompiled import wraps. Focused check
  passed 921/921 in 100 seconds. Edited-file ESLint passed.

- In phase 6 step 629 on 2026-12-15 (pad-read), src/platform/controller.mjs
  owns the SNES controller: readHeldButtons waits for the automatic read
  (HVBJOY) and takes controller I (STDCNTRL1L) at the original sites, and
  controllerRead answers those two reads in the live device model, which
  LagFreeFrames now delegates to. The seven game callers (game NMI, title,
  start menu, intro, cutscene and Matrix) read through it;
  src/system/joypad.mjs keeps only the press derivation, the soft reset and
  invalid words, with CONTROLLER_BUTTONS from src/constants/buttons.mjs.
  NMITIMEN's auto-joypad bit and the HVBJOY VBlank poll are system timing and
  stay for the system group. Golden traces unchanged. ROM literals 889 to 885,
  hardware imports 20 to 19, address comments 1,339 to 1,337, line ceiling
  71,287. Focused check passed 721/721 in 129 seconds. Three fresh processes
  per version, two million NMIs with three controller reads each: same
  checksum, median 47.7 and 51.0 ms (noisy; about 2 ns per frame).

- In system group step 632 on 2026-12-16 (arithmetic), the game computes its
  products and quotients with plain functions: src/system/arithmetic.mjs (renamed
  from word-division.mjs) adds byteProduct beside wordQuotient and wordRemainder
  (Book I PDF 141, 2-28-2; the zero divisor result is the former model's). Line of
  sight, object velocity and sound panning drop the multiplier and divider writes
  and their 102 device sites; lineOfSight, soundLevels, setVelocityTowards,
  findNearestVisibleMember and canAttack lose their port argument. The arithmetic
  unit leaves src/vm/memory.mjs, and isArithmeticRegister and observeArithmetic
  leave the device model. The frozen window text form computes directly; tests that
  injected state changes at the divider or multiplier writes now set that state
  before the call, and the failed quotient test goes with the path. Golden traces
  unchanged. ROM literals 885 to 783, hardware imports 19 to 14, address comments
  1,332 to 1,331, line ceiling 71,526 to 71,355. Focused check passed 1,231/1,231
  in 154 seconds; ESLint passed. One million moves towards an object, three fresh
  processes per version: same checksum, median 329 instead of 347 ms.

- In system group step 633 on 2026-12-16 (interrupts), the interrupt mask is named
  game state: src/state/frame-control.mjs names its bits FRAME_INTERRUPT and
  AUTO_CONTROLLER_READ in the original's byte layout, so the projection is unchanged.
  src/platform/interrupts.mjs writes NMITIMEN (setInterrupts) and polls HVBJOY to the
  end of the vertical blank (waitForVblankEnd), Book I PDF 140 and 146. The NMI
  control, the game screen set-up, the frame wait and the instant text option use them
  and import no hardware register. LagFreeFrames holds the mask as interruptMask (the
  constructor option and fault reason renamed); only LiveDevices, the register side
  of the device model, turns NMITIMEN writes into it (interruptMaskAfterWrite). Golden
  traces unchanged; no hot path changes. ROM literals 783 to 782, hardware imports 14
  to 11, line ceiling unchanged at 71,355. Focused check passed 668/668 in 132
  seconds; ESLint passed.

- In system group step 634 on 2026-12-16 (reset), the power-on reset's register writes
  move as hardware translation from src/system/main-reset.mjs to src/platform/system.mjs:
  resetHardware(port, onBlank) keeps the original order and sites and calls onBlank
  after the forced blank, where the game writes its reset residue
  (publishResetResidue, src/state/boot.mjs), as before. enableFastRom writes MEMSEL for
  the game screen set-up (Book I PDF 144, 2-28-5), which now imports no hardware
  register. Golden traces unchanged; no hot path changes. Hardware imports 11 to 9,
  address comments 1,331 to 1,326, line ceiling 71,355 to 71,230 (the reset moved to the
  exempt platform layer). Focused check passed 387/387 in 109 seconds; ESLint passed.

- In system group step 635 on 2026-12-16 (devices), the device model is split as the
  plan decided. src/platform/devices.mjs takes LiveDevices, counterBytes, isApuPort,
  interruptMaskAfterWrite and the in-NMI answers (nmiRead, formerly LagFreeFrames.read);
  src/vm/frame-events.mjs keeps only the lag-free frame logic (blocking branches, NMI
  point, audio time) and imports no hardware register. The random draw reads its counter
  bytes through latchBeamCounters, horizontalCounter and verticalCounter in the original
  order, so seeds, read order and recordings stay unchanged. Open bus stays with the
  original-index contract as a table of register ranges. Outside src/platform/ and
  src/video/ only the five audio port users import hardware registers, which closes the
  system group. Golden traces unchanged; no hot path changes (no new allocations). ROM
  literals 782 to 773, hardware imports 9 to 6 (src/video/ included), address comments
  1,326 to 1,316, line ceiling 71,230 to 71,029. Focused check passed 767 of 768 in 131
  seconds; the one failure was the line ratchet, fixed by shortening a comment and passed
  on its own with the random tests (5/5). ESLint passed.
