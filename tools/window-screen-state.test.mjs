import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { windowScreenState } from '../src/state/window-screen.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { loadWindowStyle, unpackWindowMap } from '../src/game/game-screen.mjs';
import { WINDOW_MAP_BUFFER } from '../src/data/wram.mjs';
const fixture = () => {
  const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
  detachWindowsText(side.mem.wram);
  return {
    ...side,
    wram: side.mem.wram,
    windows: windowScreenState(side.mem.wram),
    raw: workspaceMemory(side.mem.wram),
  };
};
test('window map retains reverse carry and full source bank word', () => {
  const { mem, wram, windows, raw } = fixture(),
    readMap = (offset) => raw.read16Bank0(WINDOW_MAP_BUFFER + offset),
    writeMap = (offset, value) => raw.write16Bank0(WINDOW_MAP_BUFFER + offset, value);
  // One literal zero: a valid stream that leaves the first map byte unchanged.
  raw.write16Bank0(0x6000, 1);
  raw.write16Bank0(0x6002, 4);
  raw.write16Bank0(0x6006, 0x0080);
  windows.source = 0x6000;
  windows.sourceBank = 0xab7e;
  writeMap(-2, 0x4321);
  writeMap(0x740, 0x1234);
  writeMap(0x73e, 0xffff);
  writeMap(0x73a, 0xffff);
  unpackWindowMap({ mem, wram });
  assert.deepEqual([0x73e, 0x73c, 0x73a, 0x738].map(readMap), [0x2016, 0x2018, 0x2016, 0x2018]);
  assert.deepEqual([-2, 0x740].map(readMap), [0x4321, 0x1234]);
  assert.equal(raw.read16Bank0(0xe3), 0xab7e);
});
test('window style keeps early cache exit and records the map source after the style', () => {
  const { mem, wram, windows, raw } = fixture();
  windows.manager.loadedStyle = 0;
  windows.styleArgument = 0x1234;
  loadWindowStyle({ mem, wram }, 0);
  assert.equal(windows.styleArgument, 0x1234);
  windows.manager.loadedStyle = 0xffff;
  windows.sourceBank = 0xab00;
  let transferred = false;
  const video = {
    transfer() {
      transferred = true;
      assert.equal(windows.manager.loadedStyle, 0);
      assert.equal(windows.styleArgument, 0);
    },
    setColourBytes(first, colours) {
      assert.equal(transferred, true);
      assert.equal(first, 13);
      assert.equal(colours.length, 6);
      // The map source is recorded only after the platform showed the style.
      assert.equal(windows.sourceBank, 0xab00);
    },
  };
  loadWindowStyle({ mem, wram, video }, 0);
  assert.equal(windows.manager.loadedStyle, 0);
  assert.equal(raw.read16Bank0(0xe3) >>> 8, 0);
});
