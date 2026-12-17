# Strategy

The direction and the standing decisions of the port. Current work is in
[PROJECT-STATUS.json](PROJECT-STATUS.json) (`npm run status:next`), the work and
test process in [WORKFLOW.md](WORKFLOW.md). Applies to all models. Dated details
of past phases are in the Git history and in the phase documents linked below.

## Goal

Shadowrun (SNES) runs as a native browser port without CPU emulation in the
product. The aim is a 1:1 game in look, sound and behaviour, not a byte-exact
reconstruction (user decision 2026-11-14). Behaviour demonstrably follows the
original; nothing is invented (no made-up initial values, timings, scenes or
terminations). The product needs no ROM: all content is native and editable
([ROM-FREE.md](ROM-FREE.md)).

## Code goals

- **Readable and portable** (user decisions 2026-11-10 to 2026-11-27): `src`
  is code for humans, portable to other languages and systems (for example C or
  the Amiga), with attention to speed and memory. Resources are addressed by
  name and detached from the SNES layout; the game in `src` holds no WRAM, ROM
  or hardware references outside the platform layer. Apart from audio, `src`
  moves as far from the SNES as possible; the picture is described without PPU
  registers. Plan and status: [READABLE-GAME.md](READABLE-GAME.md),
  [STATE-MODEL-REBUILD.md](STATE-MODEL-REBUILD.md).
- **Lifted code:** lifted routines may give up instruction-level fidelity as
  long as the result stays the same. They compare game state (the typed state
  model's projection, picture and sound), not the stack, direct page scratch or
  leftover registers, unless a caller reads them as an interface.
- **Scripts** are decompiled into readable JS ([SCRIPT-LANGUAGE.md](SCRIPT-LANGUAGE.md),
  `src/scripts/`); the script VM and scheduler are plain JS state.
- **Replace, then delete:** a block deletes the path it replaces. The `src`
  line count outside `src/browser/`, `src/crt/` and `src/platform/` may only
  fall ([agnostic-ratchet.test.mjs](../tools/agnostic-ratchet.test.mjs)).
- **Original index contracts:** out-of-range indexes the original resolves
  through its data bank stay as isolated, permanent compatibility contracts
  (decision 2026-12-04).

## Verification

- **Golden traces** of the current game (`tools/golden-*.test.mjs`) guard every
  change in `src`; game state is compared through the typed state model's
  projection (user decision 2026-11-20). Register-level references and the
  proof inventory are retired; the historical proof record PORTIERUNGSSTAND.json
  was deleted on 2026-12-17 (user decision; Git history keeps it).
- **Emulator only as a test tool:** Mesen2 runs only in tools and tests
  (`MESEN_PATH`, outside the repository, GPL-3.0, never shipped or imported in
  `src`). Tests without Mesen are reported as skipped, never as passed. It
  serves targeted comparisons of a named question.
- **Delivery cadence** (user decision 2026-12-06): a block is a whole subsystem
  or rebuild step with `npm run test:block`, ESLint and its own commit; after
  four blocks one shared `npm run verify:release` and push; at a milestone
  boundary `verify:release:full` ([WORKFLOW.md](WORKFLOW.md)).
- **Generated data:** `analysis/` reports are not versioned and come from
  `npm run rebuild:artifacts` (decision 2026-10-31); `assets/` stays versioned
  so that a fresh checkout is playable (confirmed 2026-12-16).

## Live model

- **Frames:** lag-free. An NMI arises only at a blocking wait loop; lag frames
  of the original are not reproduced. Loads with the NMI disabled pass their
  measured time as audio time and idle pictures
  ([VIDEO-STANDARD.md](VIDEO-STANDARD.md)).
- **Slowdowns** arise on the SNES CPU. The native port does not have them and
  does not reproduce them.
- **Randomness:** the random routine C51F/C560 combines two H/V counter bytes
  (213C, 213D); the port takes them from a fixed substitute generator, not from
  a CPU timing model (user decision 2026-10-20).
- **Input delay** as small as possible in every screen (user rule 2026-10-30):
  the pad word is read where the game reads it, at most two pictures ahead of
  the display (40 ms).
- **Standing model assumptions** (reversible, where the lag-free model has no
  hardware answer): power-on WRAM is all zero; the VBlank poll 81:EEC2 with the
  NMI disabled reads "outside VBlank" (Book I PDF 146, 2-28-7); sound waits with
  the NMI disabled advance audio time only.
- **Sound:** the game's sound requests drive a neutral sequencer and mixer
  ([SOUND-DRIVER.md](SOUND-DRIVER.md), [AUDIO-OUTPUT.md](AUDIO-OUTPUT.md)); the
  original driver is a reference in tools.
- **Picture output:** the CRT filter models a Sony PVM-20M2E
  ([CRT-FILTER.md](CRT-FILTER.md)); the optional 50/60 Hz switch is in
  [VIDEO-STANDARD.md](VIDEO-STANDARD.md).

## Player features

Each change of original behaviour sits behind a visible option, with the
original behaviour selectable:

- **Controls:** WASD, mouse for the glove and menus, gamepad, rebindable keys
  ([CONTROLS.md](CONTROLS.md)); fluid, lag-free controls on by default
  (`fluidControls`, 2026-11-13).
- **Saving:** SRAM in the browser, `.srm` export and import, save anywhere and
  four slots ([SAVING.md](SAVING.md)).
- **Bug fixes** and gameplay options ([BUGFIXES.md](BUGFIXES.md)), object
  markers ([OBJECT-MARKERS.md](OBJECT-MARKERS.md)), cheats ([CHEATS.md](CHEATS.md)),
  languages ([LANGUAGES.md](LANGUAGES.md)), debug room hints
  ([TCRF-NOTES.md](TCRF-NOTES.md)).
- **Session recording:** inputs per pad read and regular state hashes, replayed
  natively, so every report becomes a regression test ([RECORDING.md](RECORDING.md)).
  The planned full test run at the project's end (decision 2026-11-01) is dropped
  (user decision 2026-12-17): the user has played the game through and used its
  features; further reports arrive as recordings.

## Hardware sources

The local Nintendo Development Manuals ([Book I](../Ressources/book1_text.pdf),
[Book II](../Ressources/book2_text.pdf)) are the primary SNES hardware sources.
Source contracts record the file, chapter, PDF page and printed page; hardware
effects from the manual stay separate from Shadowrun-specific ROM behaviour
(AGENTS.md).
