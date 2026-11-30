import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { soundState } from '../src/state/sound.mjs';
import { hitState } from '../src/state/hits.mjs';
import { fightState } from '../src/state/fight.mjs';
import { playSoundEffectCall } from '../src/apu/sound-effect.mjs';
import {
  playSoundEffectNative,
  panSongLevelToObject,
} from '../src/script/native-script-leaves.mjs';
import * as W from '../src/data/wram.mjs';
for (const detached of [false, true]) {
  const fixture = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectStorage(mem.wram);
      detachCameraMaps(mem.wram);
    }
    const state = soundState(mem.wram),
      commands = [],
      writes = [];
    let level = 0,
      weight = 0,
      parameter = 0;
    const a = {
      mem,
      dataBank: 0x81,
      busWrite(address, value, width, site) {
        writes.push([address, value, width, site]);
        if (address === 0x4202) level = value & 0xff;
        if (address === 0x4203) weight = value;
        if (address === 0x2142) parameter = value;
        if (address === 0x2141) commands.push([value, parameter]);
      },
      busRead(address) {
        return address === 0x2140 ? mem.wram[W.APU_COMMAND_TOKEN] : (level * weight) >>> 8;
      },
    };
    state.object = 0;
    state.effect = 2;
    state.level = 0x12ff;
    state.voices = 0x12;
    assert.equal(hitState(mem).sound, state);
    assert.equal(fightState(mem).sound, state);
    return { mem, state, commands, writes, a };
  };
  test(
    'sound callers capture arguments but retain live camera and voice-cache reads (' +
      detached +
      ')',
    () => {
      for (const direct of [false, true])
        for (const sameVoice of [false, true]) {
          const { mem, state, commands, writes, a } = fixture();
          const originalRead = mem.read8.bind(mem),
            originalWrite = a.busWrite;
          mem.read8 = (address) => {
            if (address === 0x80c4b5) {
              state.object = 0xbeef;
              state.effect = 0xffff;
              state.level = 0;
              state.voices = 1;
              return 5;
            }
            return address === 0x80c4b6 ? 0 : originalRead(address);
          };
          a.busWrite = (...args) => {
            if (args[0] === 0x4202) state.camera.x = 0x200;
            if (args[0] === 0x2141 && args[1] === 6) state.voiceMask = sameVoice ? 0x12 : 0x13;
            if (args[0] === 0x2141 && args[1] === 15) {
              assert.equal(state.voiceMask, 0x12);
              state.voiceMask = 0x99;
            }
            originalWrite(...args);
          };
          if (direct) playSoundEffectCall({ a });
          else assert.equal(playSoundEffectNative(a), 0xbeef);
          assert.deepEqual(
            commands,
            sameVoice
              ? [
                  [6, 0x7e00],
                  [5, 0xff05],
                ]
              : [
                  [6, 0x7e00],
                  [15, 0x12],
                  [5, 0xff05],
                ],
          );
          assert.equal(state.voiceMask, sameVoice ? 0x12 : 0x99);
          assert.equal(a.dataBank, direct ? 0x80 : 0x81);
          assert.deepEqual(writes[0].slice(0, 3), [0x4202, 0x12ff, 2]);
        }
    },
  );
  test(
    'song panning captures its level and keeps the live return argument (' + detached + ')',
    () => {
      const { state, commands, a } = fixture(),
        originalWrite = a.busWrite;
      state.songLevel = 0x12ff;
      a.busWrite = (...args) => {
        if (args[0] === 0x4202) {
          state.object = 0xbeef;
          state.songLevel = 0;
          state.camera.x = 0x600;
        }
        originalWrite(...args);
      };
      assert.equal(panSongLevelToObject(a), 0xbeef);
      assert.deepEqual(commands, [[13, 0x007e]]);
    },
  );
  test(
    'sound load and zero-voice failures retain their published cache and command boundaries (' +
      detached +
      ')',
    () => {
      const { mem, state, commands, a } = fixture(),
        originalRead = mem.read8.bind(mem);
      mem.write16(W.WRAM + W.AUDIO_DIRECTORY_POINTER, 0x7000);
      mem.write8(W.WRAM + W.AUDIO_DIRECTORY_POINTER + 2, 0x7e);
      mem.read8 = (address) => {
        if (address === 0x80c4b5) return 5;
        if (address === 0x80c4b6) return 0x80;
        if (address === 0x7e7005) {
          assert.equal(state.loadedSet, 0x8005);
          throw new Error('directory absent');
        }
        return originalRead(address);
      };
      assert.throws(() => playSoundEffectCall({ a }), /directory absent/);
      assert.equal(state.loadedSet, 0x8005);
      assert.deepEqual(commands, []);
      assert.equal(a.dataBank, 0x81);
      // The cached set avoids a second directory read; level output precedes zero-voice failure.
      state.voices = 0;
      assert.throws(
        () => playSoundEffectCall({ a }),
        (error) => error.reason === 'task_audio_return_required',
      );
      assert.deepEqual(
        commands.map(([command]) => command),
        [6],
      );
      assert.equal(state.voiceMask, 0);
      assert.equal(a.dataBank, 0x81);
    },
  );
}
