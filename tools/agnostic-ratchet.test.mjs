// The references of src/ to the original system may only fall (docs/READABLE-GAME.md):
// ROM and WRAM addresses, direct page and hardware register names, and address notation
// in comments (the presentation layer src/platform/ apart). When a block removes
// references, lower the ceilings here to the new counts (node tools/agnostic-counts.mjs).
// The same applies to the line count below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { agnosticCounts } from './agnostic-counts.mjs';

const CEILINGS = Object.freeze({
  romLiterals: 1120,
  wramImports: 49,
  hardwareImports: 26,
  directPageNames: 127,
  addressComments: 1633,
});

// Code lines of src/ outside src/browser/ and src/crt/ (user decision 2026-12-05): a block
// that replaces a path deletes the old one in the same commit. Lower this ceiling to the
// new count after each block; raising it needs a stated reason in the commit message.
const LINE_CEILING = 77938;

test('src/ gains no new references to the original system', () => {
  const { totals } = agnosticCounts();
  for (const [name, ceiling] of Object.entries(CEILINGS))
    assert.ok(totals[name] <= ceiling, `${name}: ${totals[name]} > ${ceiling}`);
});

test('game, content and platform code in src/ does not grow', () => {
  const { lines } = agnosticCounts();
  assert.ok(lines <= LINE_CEILING, `code lines: ${lines} > ${LINE_CEILING}`);
});
