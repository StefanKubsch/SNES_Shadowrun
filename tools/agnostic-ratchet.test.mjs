// The references of src/ to the original system may only fall (docs/READABLE-GAME.md):
// ROM and WRAM addresses, direct page and hardware register names, and address notation
// in comments (the presentation layer src/platform/ apart). When a block removes
// references, lower the ceilings here to the new counts (node tools/agnostic-counts.mjs).
// The same applies to the line count below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { agnosticCounts } from './agnostic-counts.mjs';

const CEILINGS = Object.freeze({
  romLiterals: 708,
  wramImports: 35,
  hardwareImports: 1,
  directPageNames: 18,
  addressComments: 1296,
});

// Code lines of src/ outside src/browser/, src/crt/ and src/platform/ (user decision
// 2026-12-05): a block that replaces a path deletes the old one in the same commit. Lower
// this ceiling to the
// new count after each block; raising it needs a stated reason in the commit message.
// Raised once to 75,756 by user decision 2026-12-09 for the shared reference codec and
// picture references (docs/READABLE-GAME.md, phase 4). Raised by 14 lines to 75,219 by user
// decision 2026-12-09 for the tileset references (step 456). Raised to 75,340 by user decision
// 2026-12-09 for the 60 Hz title (US end values, loading passes, idle pictures, US song).
// Raised by 24 lines to 75,324 by user decision 2026-12-09 for the Matrix text cursor (step 476).
// Raised by 69 lines to 75,393 for the text references (step 478, user permission 2026-12-09):
// each native text id is encoded where it reaches the printer.
// Raised by 30 lines to 75,415 for the frame callback references (step 480, user permission
// 2026-12-09): the named frame job table and its codec.
// Raised by 24 lines to 75,439 for reading Matrix text words through the cursor (step 481,
// user permission 2026-12-09): a quarter of the CPU work of the per-byte text search.
// Raised by 28 lines to 75,432 for the runner record references (step 483, user permission
// 2026-12-09).
// Raised by 13 lines to 75,445 for message lists by text cursor (step 484, user permission
// 2026-12-09).
// Raised by 10 lines to 75,455 for the named Matrix texts (step 485, user permission
// 2026-12-09); 21 ROM literals leave src/.
// Raised by 15 lines to 75,470 for the named native texts (step 486, user permission
// 2026-12-09): one table replaces 45 original text ids and their encoding calls.
// From 2026-12-11 (user decision) src/platform/ is outside the count, like src/browser/ and
// src/crt/: phase 5 moves the SNES encoding there. The ceiling fell from 75,253 to 74,253
// with that exemption (step 490).
// The presentation-only audio buses moved to src/browser/ (2026-12-15, block 621).
// Raised by 99 lines to 71,316 for the optional auto-open doors (block 622, feature requested
// by the user 2026-12-15): the door probe ahead of the player and the option.
// Raised by 22 lines to 71,312 for the named buttons (phase 6 step 628): the button module
// replaces the pad bit constants of src/data/wram.mjs, and a decompiled script's import wraps.
// Raised by 239 lines to 71,526 for the pointer control (phase 6 step 630, user permission
// 2026-12-15): the glove following and click meanings move from the exempt src/browser/ into
// src/game/pointer.mjs, as the accepted phase 6 plan requires.
// Raised by 665 lines to 67,146 for the mixer (phase 7 part B, b-mixer; READABLE-GAME.md part B
// rule 4): the portable mixer in src/audio/ replaces the DSP model of the exempt src/platform/,
// which falls by 492 lines (the model moves to tools/reference-dsp.mjs).
// Raised by 1,115 lines to 68,261 for the sequencer (phase 7 part B, b-sequencer; rule 4):
// src/audio/sequencer.mjs and src/audio/sound-content.mjs replace the native driver of the
// exempt src/platform/ (1,805 code lines), which leaves with the product switch.
// Lowered to 68,257 with the product switch (the game's requests call the sequencer).
// Raised by 155 lines to 68,412 for the sample records (phase 7 part B, b-retirement; rule 4):
// BRR encoding and the WAV reader move from the exempt src/platform/ to src/audio/brr.mjs;
// the SNES content forms (driver lists, driver bytes, SPC700 text) leave src/ for tools/.
// Lowered to 68,233 with the named frame waits (2026-12-17).
const LINE_CEILING = 68233;

test('src/ gains no new references to the original system', () => {
  const { totals } = agnosticCounts();
  for (const [name, ceiling] of Object.entries(CEILINGS))
    assert.ok(totals[name] <= ceiling, `${name}: ${totals[name]} > ${ceiling}`);
});

test('game, content and platform code in src/ does not grow', () => {
  const { lines } = agnosticCounts();
  assert.ok(lines <= LINE_CEILING, `code lines: ${lines} > ${LINE_CEILING}`);
});
