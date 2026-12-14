import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { windowScreenState } from '../src/platform/window-screen-state.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { unpackWindowMap } from '../src/game/game-screen.mjs';
import { showWindowScreenStyle } from '../src/platform/window-screen.mjs';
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
  assert.equal(showWindowScreenStyle({ mem, wram }, 0), false);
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
  assert.equal(showWindowScreenStyle({ mem, wram, video }, 0), true);
  assert.equal(windows.manager.loadedStyle, 0);
  assert.equal(raw.read16Bank0(0xe3) >>> 8, 0);
});

test('a failed style transfer publishes the style but preserves the previous map source', () => {
  const { mem, wram, windows, raw } = fixture(),
    failure = new Error('style transfer failed');
  windows.manager.loadedStyle = 0xffff;
  windows.styleArgument = 9;
  windows.source = 0x1234;
  windows.sourceBank = 0xab00;
  raw.write16Bank0(WINDOW_MAP_BUFFER, 0x4321);
  const video = {
    transfer() {
      throw failure;
    },
    setColourBytes() {
      assert.fail('colours must follow a successful tile transfer');
    },
  };
  assert.throws(
    () => showWindowScreenStyle({ mem, wram, video }, 0),
    (error) => error === failure,
  );
  assert.deepEqual(
    [windows.manager.loadedStyle, windows.styleArgument, windows.source, windows.sourceBank],
    [0, 0, 0x1234, 0xab00],
  );
  // Tile unpacking uses the map as staging before attempting the transfer. A cached
  // retry must preserve that staging prefix and must not try the transfer again.
  const staged = raw.read16Bank0(WINDOW_MAP_BUFFER);
  assert.equal(showWindowScreenStyle({ mem, wram, video }, 0), false);
  assert.equal(raw.read16Bank0(WINDOW_MAP_BUFFER), staged);
});

test('style transfer callbacks can replace the context used for the following map load', () => {
  const first = fixture(),
    second = fixture();
  second.raw.write16Bank0(0x6000, 1);
  second.raw.write16Bank0(0x6002, 4);
  second.raw.write16Bank0(0x6006, 0x0080);
  second.windows.source = 0x6000;
  second.windows.sourceBank = 0xab7e;
  second.raw.write16Bank0(WINDOW_MAP_BUFFER + 0x73e, 0xffff);
  first.windows.manager.loadedStyle = 0xffff;
  const context = {
    mem: first.mem,
    wram: first.wram,
    video: {
      transfer() {
        context.mem = second.mem;
        context.wram = second.wram;
      },
      setColourBytes() {},
    },
  };
  assert.equal(showWindowScreenStyle(context, 0), true);
  assert.equal(first.windows.manager.loadedStyle, 0);
  assert.equal(second.windows.source, 0x6000);
  assert.equal(second.windows.sourceBank, 0xab7e);
  assert.equal(second.raw.read16Bank0(WINDOW_MAP_BUFFER + 0x73e), 0x2016);
  assert.equal(second.raw.read16Bank0(0xe3), 0xab7e);
});
