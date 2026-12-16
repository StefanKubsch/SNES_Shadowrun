import test from 'node:test';
import assert from 'node:assert/strict';
import { AUDIO_WORK_FIELDS, audioWork, detachAudioWork } from '../src/state/audio-work.mjs';
import { OBJECT_WORK_FIELDS } from '../src/state/object-work.mjs';
import { FRONTEND_FIELDS } from '../src/state/frontend.mjs';
import { MATRIX_FIELDS } from '../src/state/matrix.mjs';
import { SCENE_ROOM_FIELDS } from '../src/state/scene-room.mjs';
import { COMBAT_FIELDS } from '../src/state/combat.mjs';
import { SPRITE_BUFFER_FIELDS } from '../src/platform/sprite-buffer.mjs';
import { SCRATCH_SLOT_FIELDS } from '../src/state/scratch-slots.mjs';
import { UNPACKING_FIELDS } from '../src/state/unpacking-work.mjs';
import { soundState } from '../src/state/sound.mjs';
import { cutsceneState } from '../src/state/cutscene.mjs';
import { introSceneState } from '../src/state/intro-scene.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { storageContract, blankMemory, WRAM } from './state-storage-contract.mjs';
import * as W from './original-wram.mjs';

test('audio work imports once and owns bytes no other owner holds', () => {
  storageContract(AUDIO_WORK_FIELDS, detachAudioWork, [
    OBJECT_WORK_FIELDS,
    FRONTEND_FIELDS,
    MATRIX_FIELDS,
    SCENE_ROOM_FIELDS,
    COMBAT_FIELDS,
    SPRITE_BUFFER_FIELDS,
    SCRATCH_SLOT_FIELDS,
    UNPACKING_FIELDS,
  ]);
});

test('sound, cutscene, intro and room views share the detached audio fields', () => {
  const mem = blankMemory(),
    { wram } = mem;
  const sound = soundState(wram),
    cutscene = cutsceneState(wram),
    intro = introSceneState(wram),
    room = roomTransitionState(wram);
  sound.music = 0x1111;
  detachAudioWork(wram);
  wram.fill(0xee, W.MUSIC, W.APU_PAIR_FIRST_BYTE + 1);
  assert.equal(sound.music, 0x1111);
  cutscene.music = 0x0203;
  assert.equal(intro.music, 0x0203);
  assert.equal(room.currentMusic, 0x0203);
  intro.loadedSoundSet = 0x4455;
  assert.equal(sound.loadedSet, 0x4455);
  sound.voiceMask = 0x0f0f;
  assert.equal(cutscene.soundVoices, 0x0f0f);
  sound.modeByte = 0x34;
  sound.directory.offset = 0xfffa;
  // The port transport's token, byte pair and directory bank left with the port
  // (docs/READABLE-GAME.md, part B rule 2): their bytes are plain memory again.
  assert.equal(mem.read8(WRAM + W.APU_COMMAND_TOKEN + 1), 0x34);
  assert.equal(mem.read8(WRAM + W.APU_COMMAND_TOKEN), 0xee);
  assert.deepEqual(
    Object.keys(AUDIO_WORK_FIELDS).map((name) => audioWork(wram)[name][0]),
    [0xfffa, 0x0203, 0x4455, 0x0f0f, 0x34],
  );
  for (let at = W.MUSIC; at <= W.APU_PAIR_FIRST_BYTE; at++) assert.equal(wram[at], 0xee);
  for (let at = W.AUDIO_DIRECTORY_POINTER; at < W.AUDIO_RAW_SOURCE_POINTER; at++)
    assert.equal(wram[at], 0);
});
