import test from 'node:test';
import assert from 'node:assert/strict';
import { soundState } from '../src/state/sound.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { sendApuCommand } from '../src/apu/apu-command.mjs';
import { sendSampleByte } from '../src/apu/byte-pairs.mjs';

for (const detached of [false, true]) {
  const fixture = () => {
    const wram = new Uint8Array(0x20000);
    if (detached) detachFrontend(wram);
    const state = soundState(wram),
      writes = [];
    state.commandToken = 0xff;
    state.pairFirstByte = 0x55;
    let polls = 0;
    const port = {
      read() {
        polls++;
        state.commandToken = 0x33;
        state.pairFirstByte = 0x66;
        return polls === 1 ? 0 : 0xff;
      },
      write(...args) {
        writes.push(args);
      },
    };
    return { wram, state, port, writes };
  };
  test('audio commands capture tokens, wrap and publish after output (' + detached + ')', () => {
    const { wram, state, port, writes } = fixture();
    sendApuCommand(wram, port, 0x1234, 0xabcd);
    assert.deepEqual(
      writes.map((v) => v.slice(0, 3)),
      [
        [0x2142, 0xabcd, 2],
        [0x2141, 0x34, 1],
        [0x2140, 0, 1],
      ],
    );
    assert.equal(state.commandToken, 0);
    state.commandToken = 0xff;
    port.write = () => {
      throw new Error('output');
    };
    assert.throws(() => sendApuCommand(wram, port, 1, 2), /output/);
    assert.equal(state.commandToken, 0x33);
  });
  test(
    'sample pairs reread the first byte after waiting and clear pending before failures (' +
      detached +
      ')',
    () => {
      const { wram, state, port, writes } = fixture();
      assert.equal(sendSampleByte(wram, port, 0x12), 0x12);
      assert.equal(state.pairPending, 0xff);
      assert.equal(sendSampleByte(wram, port, 0x34), 0);
      assert.deepEqual(
        writes.map((v) => v.slice(0, 3)),
        [
          [0x2141, 0x66, 1],
          [0x2142, 0x34, 1],
          [0x2140, 0, 1],
        ],
      );
      assert.equal(state.pairPending, 0);
      state.pairPending = 1;
      state.commandToken = 0xff;
      port.write = () => {
        throw new Error('output');
      };
      assert.throws(() => sendSampleByte(wram, port, 0x88), /output/);
      assert.equal(state.pairPending, 0);
      assert.equal(state.commandToken, 0x33);
    },
  );
}
