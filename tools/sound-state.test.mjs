import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { soundState } from '../src/state/sound.mjs';
import { hitState } from '../src/state/hits.mjs';
import { fightState } from '../src/state/fight.mjs';
import { playSoundEffectCall } from '../src/system/sound-effects.mjs';
import {
  playSoundEffectNative,
  panSongLevelToObject,
} from '../src/script/native-script-leaves.mjs';
import * as W from './original-wram.mjs';
const fixture = () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachObjectStorage(mem.wram);
  detachCameraMaps(mem.wram);
  const state = soundState(mem.wram),
    commands = [];
  // The sound player lists each request after the hook saw it.
  const a = {
    mem,
    dataBank: 0x81,
    hook: () => {},
    busWrite: () => assert.fail('no port write'),
    busRead: () => assert.fail('no port read'),
  };
  a.sound = new Proxy(
    {},
    {
      get: (_, name) => (value) => {
        a.hook(name, value);
        commands.push([name, value]);
      },
    },
  );
  state.object = 0;
  state.effect = 2;
  state.level = 0x12ff;
  state.voices = 0x12;
  assert.equal(hitState(mem.wram).sound, state);
  assert.equal(fightState(mem).sound, state);
  return { mem, state, commands, a };
};
test('sound callers capture arguments but retain live camera and voice-cache reads', () => {
  for (const direct of [false, true])
    for (const sameVoice of [false, true]) {
      const { mem, state, commands, a } = fixture();
      const originalRead = mem.read8.bind(mem);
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
      state.camera.x = 0x200;
      a.hook = (name) => {
        if (name === 'soundLevels') state.voiceMask = sameVoice ? 0x12 : 0x13;
        if (name === 'soundVoices') {
          assert.equal(state.voiceMask, 0x12);
          state.voiceMask = 0x99;
        }
      };
      if (direct) playSoundEffectCall({ a });
      else assert.equal(playSoundEffectNative(a), 0xbeef);
      assert.deepEqual(
        commands,
        sameVoice
          ? [
              ['soundLevels', 0x7e00],
              ['sound', 0xff05],
            ]
          : [
              ['soundLevels', 0x7e00],
              ['soundVoices', 0x12],
              ['sound', 0xff05],
            ],
      );
      assert.equal(state.voiceMask, sameVoice ? 0x12 : 0x99);
      assert.equal(a.dataBank, direct ? 0x80 : 0x81);
    }
});
test('song panning captures its level and keeps the live return argument', () => {
  const { state, commands, a } = fixture();
  state.songLevel = 0x12ff;
  state.camera.x = 0x600;
  // The request follows the panned level: later changes reach only the returned argument.
  a.hook = () => {
    state.object = 0xbeef;
    state.songLevel = 0;
  };
  assert.equal(panSongLevelToObject(a), 0xbeef);
  assert.deepEqual(commands, [['songLevel', 0x007e]]);
});
test('sound load and zero-voice failures retain their published cache and command boundaries', () => {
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
  assert.throws(() => playSoundEffectCall({ a }), /sound_directory_required/);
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
    ['soundLevels'],
  );
  assert.equal(state.voiceMask, 0);
  assert.equal(a.dataBank, 0x81);
});
