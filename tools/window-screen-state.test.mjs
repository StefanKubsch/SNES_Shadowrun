import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { windowScreenState } from '../src/state/window-screen.mjs';
import { frameJobsState } from '../src/state/frame-jobs.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { loadWindowStyle, unpackWindowMap, runTextUploads } from '../src/game/game-screen.mjs';
for (const detached of [false, true]) {
  const fixture = () => {
    const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
    if (detached) detachWindowsText(side.mem.wram);
    return {
      ...side,
      wram: side.mem.wram,
      windows: windowScreenState(side.mem.wram),
      raw: workspaceMemory(side.mem.wram),
    };
  };
  test('window map retains reverse carry and full source bank word (' + detached + ')', () => {
    const { mem, wram, windows, raw } = fixture();
    // One literal zero: a valid stream that leaves the first map byte unchanged.
    raw.write16Bank0(0x6000, 1);
    raw.write16Bank0(0x6002, 4);
    raw.write16Bank0(0x6006, 0x0080);
    windows.source = 0x6000;
    windows.sourceBank = 0xab7e;
    windows.writeMap(-2, 0x4321);
    windows.writeMap(0x740, 0x1234);
    windows.writeMap(0x73e, 0xffff);
    windows.writeMap(0x73a, 0xffff);
    unpackWindowMap({ mem, wram });
    assert.deepEqual(
      [0x73e, 0x73c, 0x73a, 0x738].map(windows.readMap),
      [0x2016, 0x2018, 0x2016, 0x2018],
    );
    assert.deepEqual([-2, 0x740].map(windows.readMap), [0x4321, 0x1234]);
    assert.equal(raw.read16Bank0(0xe3), 0xab7e);
  });
  test('window style keeps early cache exit and late map bank reads (' + detached + ')', () => {
    const { mem, wram, windows, raw } = fixture();
    windows.manager.loadedStyle = 0;
    windows.styleArgument = 0x1234;
    loadWindowStyle({ mem, wram }, 0);
    assert.equal(windows.styleArgument, 0x1234);
    windows.manager.loadedStyle = 0xffff;
    let transferred = false,
      colourBank;
    const video = {
      transfer() {
        transferred = true;
        assert.equal(windows.manager.loadedStyle, 0);
        assert.equal(windows.styleArgument, 0);
        windows.styleArgument = 0x5678;
      },
      setColourBytes(first, colours) {
        assert.equal(transferred, true);
        assert.equal(first, 13);
        assert.equal(colours.length, 6);
        colourBank = windows.sourceBank;
        windows.sourceBank |= 0xab00;
        windows.manager.loadedStyle = 7;
      },
    };
    loadWindowStyle({ mem, wram, video }, 0);
    assert.equal(windows.styleArgument, 0x5678);
    assert.equal(windows.manager.loadedStyle, 7);
    assert.equal(raw.read16Bank0(0xe3), 0xab00 | colourBank);
  });
  test(
    'screen text uploads retain chunk remainder, latch order and failure acknowledgement (' +
      detached +
      ')',
    () => {
      const { wram } = fixture(),
        state = frameJobsState(wram),
        sent = [];
      state.tileUpload = 1;
      state.tileBytes = 0x1401;
      state.tileAddress = 0xfffe;
      state.bufferReadback = 1;
      state.bufferAddress = 0x1234;
      const video = {
          clearVramChunk(source, bytes, address) {
            sent.push(['clear', bytes, address]);
          },
          transfer(channel, data, order) {
            sent.push(order[0]);
            if (order[0] === 'address') {
              assert.equal(data.address, 0x1234);
              state.bufferAddress = 0x4567;
            }
            if (order[0] === 'start') throw new Error('transfer failed');
          },
        },
        port = {
          read() {
            sent.push('latch');
            return 0;
          },
        };
      assert.throws(() => runTextUploads({ wram, video, port }), /transfer failed/);
      assert.deepEqual(sent, [['clear', 0x1400, 0xfffe], 'address', 'latch', 'start']);
      assert.deepEqual(
        [state.tileUpload, state.tileBytes, state.tileAddress, state.bufferReadback],
        [1, 1, 0x9fe, 1],
      );
      video.transfer = (channel, data, order) => {
        if (order[0] === 'address') assert.equal(data.address, 0x4567);
      };
      runTextUploads({ wram, video, port });
      assert.equal(state.tileUpload, 0);
      assert.equal(state.bufferReadback, 0);
      assert.equal(state.tileBytes, 1);
      assert.equal(state.tileAddress, 0x13fe);
    },
  );
}
