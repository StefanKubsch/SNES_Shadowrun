import test from 'node:test';
import assert from 'node:assert/strict';
import { fitListWindow, translatedListWindow, listTextIds } from '../src/data/menu-layout.mjs';
import { windowManagerState } from '../src/state/windows.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';

for (const detached of [false, true]) {
  const fixture = () => {
    const wram = new Uint8Array(0x20000);
    if (detached) detachWindowsText(wram);
    const raw = workspaceMemory(wram),
      opening = windowManagerState(raw).opening;
    Object.assign(opening, { left: 20, top: 3, columns: 8, rows: 4, attributes: 0xabcd });
    const mem = {
      wram,
      language: new Map([[1, new Uint8Array(20).fill(65)]]),
      read8() {
        return 8;
      },
    };
    return { mem, opening, raw };
  };
  test(
    'menu fitting captures shape before label reads and retains unrelated live fields (' +
      detached +
      ')',
    () => {
      const { mem, opening } = fixture();
      let reads = 0;
      mem.read8 = () => {
        reads++;
        Object.assign(opening, { left: 29, top: 9, columns: 1, rows: 10 });
        return 8;
      };
      fitListWindow(mem, [1], { column: 1, valueColumns: 2 });
      assert.equal(reads, 20);
      assert.deepEqual(
        [opening.left, opening.columns, opening.top, opening.rows, opening.attributes],
        [2, 26, 9, 10, 0xabcd],
      );
    },
  );
  test(
    'menu fitting clamps widths, preserves empty labels and leaves failed measurement unpublished (' +
      detached +
      ')',
    () => {
      const { mem, opening } = fixture();
      mem.language.set(2, new Uint8Array(100).fill(65));
      fitListWindow(mem, [2]);
      assert.deepEqual([opening.left, opening.columns], [1, 30]);
      Object.assign(opening, { left: 20, columns: 8 });
      fitListWindow(mem, [99]);
      assert.deepEqual([opening.left, opening.columns], [20, 8]);
      mem.read8 = () => {
        opening.top = 7;
        throw new Error('glyph');
      };
      assert.throws(() => fitListWindow(mem, [1]), /glyph/);
      assert.deepEqual([opening.left, opening.columns, opening.top], [20, 8, 7]);
      const shape = { left: 20, top: 3, columns: 8, rows: 4 };
      assert.deepEqual(translatedListWindow({}, shape, []), shape);
      assert.deepEqual(shape, { left: 20, top: 3, columns: 8, rows: 4 });
    },
  );
}
test('menu fitting gates all state access without a language and text lists keep word reads', () => {
  fitListWindow(
    {
      get wram() {
        throw new Error('unexpected state access');
      },
    },
    [1],
  );
  const reads = [],
    mem = {
      read16(at) {
        reads.push(at);
        return at === 0x1236 ? 0 : 0xabcd;
      },
    };
  assert.deepEqual(listTextIds(mem, 0x1234, 10), [0xabcd]);
  assert.deepEqual(reads, [0x1234, 0x1236]);
});
