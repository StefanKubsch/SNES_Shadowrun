# State model and golden traces

User decisions of 2026-11-20 ([STRATEGY.md](STRATEGY.md)): game state is compared
through a projection of a typed state model plus golden traces of the game, not as
byte-identical WRAM; a block is a whole subsystem; the picture is described without
PPU registers. The rebuild that followed is complete; the readable, system-agnostic
game ([READABLE-GAME.md](READABLE-GAME.md)) builds on it. The phase-by-phase progress
log is in the Git history of this file.

## State model

- Game state lives in named state owners in `src/state/` and the subsystem modules
  (objects, party, rooms and camera, windows and text, combat, Matrix, front end,
  timers and flags). The scripts' own variables and the save block are named fields.
- [state-layout.mjs](../src/state/state-layout.mjs) is the compatibility layout: the
  original work RAM base of every owner field. Only the byte boundary, original-index
  contracts, stored pointer values, the recording hash and the diagnostic projection
  use it.
- `.srm` saves keep their byte format through one serializer between named fields and
  the file's bytes.
- `node tools/game-state-inventory.mjs` reports providers, consumers and the remaining
  classified boundaries; its test rejects new raw memory access in game consumers.

## Golden traces

The behaviour of the game on fixed scenarios is recorded once and is the reference for
every change ([tools/golden/](../tools/golden/), `tools/golden-*.test.mjs`):

- **Inputs** are layout free: the pad word per frame, the stream of random counter
  bytes and the writes a test plan makes itself (pokes, through the projection's named
  fields), each at its frame.
- **Per frame** five hashes: picture (rendered pixels), game state through the
  projection (work RAM without the CPU stacks and scratch), video memory, audio (the
  mixed 32 kHz sample pairs since the previous frame, before the analogue output model)
  and SRAM. Every 1000 frames a masked work RAM snapshot locates a failure by address.
- **Binding:** picture, game state, audio and SRAM. Video memory stays binding while
  the platform layer holds the original video memory.
- **Scenarios** (tools/golden/scenarios.mjs): attract, new-game, badge, alley, matrix,
  spell, bed, cutscenes, intro and game-over. `npm run golden:coverage` reports the
  `src` functions the traces reach.
- **Deliberate differences** (a bug found, a port correction, a format change) are
  recorded in [BUGFIXES.md](BUGFIXES.md) or the block's plan, and the traces are
  recorded again in the same block, with the reason in the commit.

## Play routes with product data

These tests run the native game with the same restricted cartridge data as
the shipped game. Both English and German are exercised for each route.

| Route                                                   | Observed result                                                                                                                                       |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Title and morgue](../tools/language.test.mjs)          | The title menu shows the selected language and the opening dialogue puts the expected text in the print buffer.                                       |
| [Apartment bed](../tools/live-save.test.mjs)            | The save label appears, slot 2 and its preview are written, and an export and import into a fresh session restores the apartment and returns control. |
| [Spell selection](../tools/live-spell.test.mjs)         | The spell menu prints the Heal label, selects the level 2 spell, and casting it with X at Jake preserves magic at full health.                        |
| [Cortex bomb notice](../tools/main-loop-state.test.mjs) | The notice caller prints the singular and plural time warnings and updates the timer.                                                                 |

These checks use fixed inputs and states. They exercise selected paths through
the game and run as part of the shared release check.

## Known risks

- Original behaviour that depends on the layout, such as the keyword overflow that
  overwrites flags ([BUGFIXES.md](BUGFIXES.md)) or reads of uninitialized memory, is
  modelled on purpose (original-index contracts) or documented as a port correction.
- Cheats, the debug room warp and `.srm` saves address original fields; they go through
  named fields.
- Scenario coverage is finite: a path no trace reaches needs its own test.
