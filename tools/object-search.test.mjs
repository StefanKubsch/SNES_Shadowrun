// The glove's object search reads regular slots through the object table and other
// draw list values through their bank words. Compare its hit, published search words
// and failures with the replaced per-field reader (block 407) over random draw lists,
// including odd and out-of-table values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridgeMemory } from './cartridge-harness.mjs';
import { objectSearch } from '../src/game/object-search.mjs';
import { gloveState } from '../src/state/glove.mjs';
import { objectTable, lowObjectWord, longObjectWord, OBJECT_SLOTS } from '../src/state/objects.mjs';
import { objectDrawList } from '../src/state/object-lists.mjs';
import { kindName } from '../src/content/kinds.mjs';
import { KIND_NO_NAME } from '../src/data/kinds.mjs';
import { GLOVE_KIND_SPELL } from '../src/script/native-glove-crosshair-limits.mjs';

const M = 0xffff,
  S = 0x8000;
const sub = (l, r) => (l - r) & M,
  shl = (v) => (v << 1) & M;
// The replaced search step: every field through lowObjectWord or longObjectWord.
function referenceSearch(mem) {
  const glove = gloveState(mem.wram),
    near = (n, s) => lowObjectWord(mem.wram, n, s),
    far = (n, s) => longObjectWord(mem, n, s);
  const holds = (slot, sx, sy) => {
    if (!near('actionDirections', slot)) return false;
    const kind = far('kind', slot);
    if (
      kind === 0x0b &&
      glove.kind !== GLOVE_KIND_SPELL &&
      !(glove.aimingSpell | glove.scriptChoice)
    )
      return false;
    glove.search.kindIndex = shl(kind);
    glove.search.kindIndex = slot;
    if (kindName(mem, kind) === KIND_NO_NAME) return false;
    let rise = glove.baseY;
    for (const r of [near('diagonal', slot), near('height', slot), glove.camera.y])
      rise = sub(rise, r);
    if (rise & S) return false;
    const oy = rise >>> 2;
    glove.search.objectY = oy;
    const top = sub(sub(shl(oy), far('boxX1', slot)), far('boxY1', slot));
    if (top & S || top >>> 1 < sy) return false;
    const bottom = sub(
      sub(shl(sub(oy, far('boxHeight', slot))), far('boxX2', slot)),
      far('boxY2', slot),
    );
    if (!(bottom & S) && bottom >>> 1 >= sy) return false;
    let across = (glove.baseX + near('y', slot)) & M;
    across = sub(sub(across, near('x', slot)), glove.camera.x);
    if (across & S) across = S | (S >>> 1) | (across >>> 2);
    const ox = across >>> 2;
    glove.search.objectX = ox;
    const left = (sub(ox, far('boxX1', slot)) + far('boxY2', slot)) & M;
    if (left & S || left < sx) return false;
    const right = sub((ox + far('boxY1', slot)) & M, far('boxX2', slot));
    return (right & S) !== 0 || right < sx;
  };
  let y = glove.drawIndex;
  if (y & S) return null;
  const sx = glove.x >>> 8,
    sy = glove.y >>> 8;
  glove.search.screenX = sx;
  glove.search.screenY = sy;
  for (;;) {
    const candidate = glove.drawObject(y);
    if (holds(candidate, sx, sy)) return candidate;
    y = (y - 2) & M;
    if (y & S) return null;
  }
}

// One scenario: a random table, draw list and glove, run once per implementation.
function scenario(seed, run) {
  let state = seed;
  const rnd = (n) => ((state = (state * 1103515245 + 12345) >>> 0) >>> 8) % n;
  const mem = cartridgeMemory(new Uint8Array(0x20000)),
    glove = gloveState(mem.wram),
    table = objectTable(mem.wram),
    list = objectDrawList(mem.wram);
  for (let i = 0; i < OBJECT_SLOTS; i++) {
    table.actionDirections[i] = rnd(4) ? 1 : 0;
    table.kind[i] = 1 + rnd(0x110);
    for (const name of ['diagonal', 'height', 'boxHeight']) table[name][i] = rnd(96);
    for (const name of ['boxX1', 'boxY1', 'boxX2', 'boxY2']) table[name][i] = rnd(64);
    table.x[i] = 0x400 + rnd(0x100);
    table.y[i] = 0x400 + rnd(0x100);
  }
  const count = 1 + rnd(24);
  for (let i = 0; i < count; i++) {
    const pick = rnd(8);
    // Mostly slots; else an odd value or one past the table.
    list.write(
      i * 2,
      pick < 6
        ? rnd(OBJECT_SLOTS) * 2
        : pick === 6
          ? rnd(OBJECT_SLOTS) * 2 + 1
          : 0x200 + rnd(0x100),
    );
  }
  glove.drawIndex = (count - 1) * 2;
  glove.targetTag = M;
  glove.baseX = rnd(0x400);
  glove.baseY = 0x100 + rnd(0x300);
  glove.x = rnd(0x10000);
  glove.y = rnd(0x10000);
  // Mostly aim at the top left corner of a listed regular slot's box (camera at 0).
  const target = list.read(rnd(count) * 2);
  if (rnd(4) && target % 2 === 0 && target < OBJECT_SLOTS * 2) {
    const i = target / 2,
      oy = sub(sub(glove.baseY, table.diagonal[i]), table.height[i]) >>> 2,
      ox = sub((glove.baseX + table.y[i]) & M, table.x[i]) >>> 2;
    glove.y = ((sub(sub(shl(oy), table.boxX1[i]), table.boxY1[i]) >>> 1) & 0xff) << 8;
    glove.x = (((sub(ox, table.boxX1[i]) + table.boxY2[i]) & 0xff) << 8) | rnd(0x100);
  }
  let result;
  try {
    result = { slot: run(mem) };
  } catch (error) {
    result = { error: error.message };
  }
  const { kindIndex, objectX, objectY, screenX, screenY } = glove.search;
  return { ...result, kindIndex, objectX, objectY, screenX, screenY };
}

test('object search matches the per-field reader over slots and other draw list values', () => {
  let hits = 0;
  for (let seed = 1; seed <= 3000; seed++) {
    // A hit leaves the glove's held slot in the search kind index; only a hit (with no
    // marked object) continues the search past its first step.
    const expected = scenario(seed, (mem) => referenceSearch(mem) !== null);
    const actual = scenario(seed, (mem) => {
      const search = objectSearch({ a: { mem } }, null);
      search.next().value();
      return !search.next().done;
    });
    assert.deepEqual(actual, expected, `seed ${seed}`);
    if (expected.slot) hits++;
  }
  assert.ok(hits > 100, `hits ${hits}`);
});
