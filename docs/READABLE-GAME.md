# Readable, system-agnostic game

User decisions of 2026-11-27. This plan follows the state model rebuild
([STATE-MODEL-REBUILD.md](STATE-MODEL-REBUILD.md)) and the removal of the register-level
code.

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
block, with golden traces binding as before ([content-benchmark.mjs](../tools/content-benchmark.mjs)
measures the loaded-content workloads). Microbenchmarks describe their workload,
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

## Status

Phases 0 to 7 and the system group are complete (2026-12-16). The block-by-block
progress log of the phases (steps 1 to 646) is in the Git history of this file and in
the commit messages; the completion evidence per group is in
[PROJECT-STATUS.json](PROJECT-STATUS.json). What remains is listed there under
`porting_resume`.
