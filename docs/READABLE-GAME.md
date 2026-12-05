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
  memory (phase 5); the audio hash stays binding until the audio phase decides its
  replacement (see open decisions).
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
7. **Audio.** See the open decision.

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

## Open decisions

- None.

## Progress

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
  pointer to src/content/state-bar.mjs. Ratchet: 1,130 ROM literals.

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
  compatibility contracts or phase 3 work.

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
