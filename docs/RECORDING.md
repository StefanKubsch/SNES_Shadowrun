# Session recording

Recording for the user's reports ([STRATEGY.md](STRATEGY.md), "Player features"): every
browser session can be exported and replayed natively, so a reported fault can
be reproduced and kept as a regression test.

## What is recorded

The live game ([src/video/live-game.mjs](../src/video/live-game.mjs)) is
deterministic for a given start. The recording
([src/browser/recording.mjs](../src/browser/recording.mjs)) therefore holds:

- the seed of the H/V counter substitute (drawn per session in
  [game-worker.mjs](../src/browser/game-worker.mjs)),
- the start SRAM (the save game the page passed in, or none),
- the versioned gameplay settings (`gameplay`: `version`, `bugfixes`,
  `preventExploits`, `fourSaveSlots`, `instantText`, `fluidControls` and `autoOpenDoors`; [BUGFIXES.md](BUGFIXES.md),
  [SAVING.md](SAVING.md), [INSTANT-TEXT.md](INSTANT-TEXT.md) and [CONTROLS.md](CONTROLS.md)), fixed at session start,
- the raw input of every pad read as a change list `[read, nmi, word, keys,
mouse, buttons, wheel]`, packed like the worker's shared memory. The game's pointer
  control ([pointer.mjs](../src/game/pointer.mjs)) derives its
  glove state changes (glove position 01D0 to 01D6, offsets 01E0/01E2) from these
  inputs and the game state, so they need no own record,
- page events that write the WRAM themselves as `[read, name]`, applied just
  before that pad read: `debug-room-warp` (the menu entry "Debug room",
  [debug-room.mjs](../src/browser/debug-room.mjs)), `save-slot-N`
  ([SAVING.md](SAVING.md)), `credits`, `language-en`/`language-de` and
  `cheats-N` ([CHEATS.md](CHEATS.md), the four-switch mask, including off).
  Older `debug-room` events unlock the matchbox only. Recordings without
  the field stay valid; cheats remain off without a cheat event,
- an FNV-1a hash of the game state every 1000 NMIs, so a replay finds the
  first point where it differs.

Format `shadowrun-recording-7` (user decisions 2026-12-04, 2026-12-05, 2026-12-08 and
2026-12-16) hashes the projected 128 KiB WRAM image with the scratch ranges zeroed that the golden
traces leave out as well (STATE_SCRATCH in
[recording-image.mjs](../src/storage/recording-image.mjs)): the direct page bytes
and the text decoder's bit words at 0206 to 0209 that tools/golden/scratch-probe.mjs
proved free of frame state, loader state and the stacks. This lets caller arguments
move into service owners of their own and the printer read decoded texts.
Published content cursors may hold record indices instead of cartridge addresses
(the object words actionDirections since step 433 and picture and pictureChange
since step 435 of [READABLE-GAME.md](READABLE-GAME.md)). Since b-sequencer the sound
player takes the game's requests directly, and the port transport's command token, buffered
byte pair and directory bank (7E:1CE4, 1CE6, 1CE7 and 8E) are left out as well. Files of
format `shadowrun-recording-6` (the transport bytes hashed), `shadowrun-recording-5`
(content cursor addresses hashed), `shadowrun-recording-4` (the decoder's bit
words hashed), `shadowrun-recording-3` (the whole low direct page left out,
including bytes that keep frame state), `shadowrun-recording-2` (fewer scratch
bytes) and `shadowrun-recording-1` (every byte hashed) still load and replay
their inputs and events, and the first pad
read off the recorded path is still found, but their checks are not compared
(`checksCompared` false; tools/replay-recording.mjs says so).

The worker feeds every pad read through the recorder before the mouse control.
On the page, **Options → Recording** opens a compact modal overlay.
**Export recording (.json)** asks the worker for the recording and downloads it.
The worker can answer while the overlay pauses gameplay and audio. Closing
restores the previous P pause. The recording format and replay are unchanged.
After a fault (for example `rom_byte_absent` with its address) the session
stops, the worker's game stops with it, and the page asks for the export
before a new start; the stopped worker still answers the request with the
recording up to the fault (tools/gameplay-options-browser.test.mjs).
The standalone host exports the same file from Options > Recording and, after a
fault, keeps it in the data folder before it reports the fault
([standalone/README.md](../standalone/README.md)).
Loading from the standalone save library starts a new recording with the selected
game as its initial SRAM and its internal slot index as `startSlot`.
Replay uses the same direct route into the saved room. Earlier recordings and
ordinary game starts omit `startSlot`.
Standalone recordings set `standaloneMenus` to `true` so replay uses the same
title menu and default cartridge settings as the recorded session.
A task stop of the lifted code (such as `object_slot_required`) has no message
of its own; the worker names its reason and hexadecimal details instead
([fault-text.mjs](../src/browser/fault-text.mjs), tools/fault-text.test.mjs).
Before 2026-11-18 such a stop froze picture and controls without a notice.

## Replay

`node tools/replay-recording.mjs <file.json> [--until n]` replays from the
reset on the data package and reports the NMIs reached, the first WRAM check
that differs, the first pad read off the recorded path and a fault of the
native run with its NMI. `replayRecording` in recording.mjs does the same for
tests (option `stop` ends at the first difference).

Replay uses the recorded gameplay settings, independently of browser
preferences. Older recordings without `gameplay` keep the original behaviour
with both corrections and exploit prevention disabled. Unsupported gameplay
versions and non-boolean settings are rejected.

Test: [tools/recording.test.mjs](../tools/recording.test.mjs)
records a session as the worker does (title, new game, a pseudo-random run of
pad words, mouse moves and buttons up to NMI 6200), replays the JSON text to the
same WRAM at every check and at the end, and finds the difference when the
inputs after NMI 5200 are replaced. A debug room warp at the first free pad
read from NMI 5600 is replayed; without it the replay differs at the check at
NMI 6000.
It also replays a cold new game with fixes enabled to the same WRAM and
detects the difference if the original settings are substituted.

## Limits

- A recording starts at the session start; a long session grows by one entry
  per input change (a few bytes each) and one check per 20 s.
- The recording is kept only while the page runs; it is not stored in the
  browser.
- Replaying in Mesen needs the same inputs per frame; the original takes lag
  frames the lag-free live game does not, so a Mesen replay must follow the
  closed live plan rules (tools/live-plan-driver.mjs), not the raw frame list.
