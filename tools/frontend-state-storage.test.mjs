import { sceneMaps } from '../src/platform/scene-map-buffers.mjs';
import { PALETTE_BUFFER_FIELDS } from '../src/platform/palette-buffers.mjs';
import {
  DISPLAY_SHADOW,
  SCREEN_SHADOW_FIELDS,
  detachScreenShadows,
  screenShadow,
} from '../src/platform/screen-shadows.mjs';
import { withBases } from './state-layout-fields.mjs';
import { STATE_LAYOUT } from '../src/state/state-layout.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FRONTEND_FIELDS, frontendState, detachFrontend } from '../src/state/frontend.mjs';
import { MATRIX_FIELDS } from '../src/state/matrix.mjs';
import { COMBAT_FIELDS } from '../src/state/combat.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from '../src/state/scene-room.mjs';
import { CAMERA_MAP_FIELDS } from '../src/state/camera-maps.mjs';
import { COLLISION_FIELDS } from '../src/state/collision.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from '../src/state/windows-text.mjs';
import { OBJECT_FIELDS, OBJECT_SLOTS, objectTable } from '../src/state/objects.mjs';
import { storageContract, blankMemory, WRAM } from './state-storage-contract.mjs';
import { takePadPresses } from '../src/system/joypad.mjs';
import { stepBrightnessFade } from '../src/game/game-nmi.mjs';
import { scriptStateAddresses } from './script-state-addresses.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import * as W from './original-wram.mjs';

import { cartridgeImage } from './cartridge-image.mjs';
test('screen shadows import, project and restore independently of frontend state', () => {
  storageContract(SCREEN_SHADOW_FIELDS, detachScreenShadows, [FRONTEND_FIELDS]);
});

test('frontend and shared script fields own independent disjoint bytes and restore every entry', () => {
  storageContract(FRONTEND_FIELDS, detachFrontend, [
    COMBAT_FIELDS,
    SCENE_ROOM_FIELDS,
    PALETTE_BUFFER_FIELDS,
    MATRIX_FIELDS,
  ]);
});

test('intro, title and cutscene buffers keep their existing object, map and wall aliases', () => {
  const game = new LiveGame({ rom: cartridgeImage() }),
    mem = game.memory;
  mem.write16(WRAM + W.INTRO_NEAR_ANIMATIONS, 0x1234);
  assert.equal(objectTable(mem.wram).frameCount.at(-1), 0x1234);
  mem.write16(WRAM + W.SCENE_ARGUMENT, 0x5678);
  assert.equal(
    objectTable(mem.wram).pictureChange[(W.SCENE_ARGUMENT - W.OBJECT_PICTURE_CHANGE) / 2],
    0x5678,
  );
  mem.write16(WRAM + W.FRONTEND_FRAME_COUNTER, 0x9abc);
  assert.equal(
    objectTable(mem.wram).direction[(W.FRONTEND_FRAME_COUNTER - W.OBJECT_DIRECTION) / 2],
    0x9abc,
  );
  mem.write16(W.TITLE_PALETTE, 0x1357);
  assert.equal(
    sceneMaps(mem.wram).layerLow[(W.TITLE_PALETTE - WRAM - W.SCENE_LAYER_LOW) / 2],
    0x1357,
  );
  mem.write16(W.FRONTEND_RANDOM, 0x2468);
  assert.equal(sceneRoomState(mem.wram).wallMap[0], 0x2468);
  mem.write16(WRAM + W.RANDOM_STATE, 0xabcd);
  assert.equal(frontendState(mem.wram).randomState[0], 0xabcd);
  assert.equal(sceneRoomState(mem.wram).wallMap[0], 0x2468);
  assert.equal(mem.wram[W.FRONTEND_FRAME_COUNTER], 0);
  assert.equal(mem.wram[W.FRONTEND_RANDOM - WRAM], 0);
});

for (const [held, previous] of [
  [0x0400, 0x0800],
  [0, 0xffff],
  [0x8000, 0x8000],
])
  test('pad edge computation keeps its words in the frontend owner for input ' + held, () => {
    const live = blankMemory();
    live.write16(W.PAD_HELD, held);
    live.write16(W.PAD_PREVIOUS, previous);
    const before = live.wram.slice();
    takePadPresses(live.wram);
    const state = frontendState(live.wram);
    assert.deepEqual(
      [state.padHeld[0], state.padPrevious[0], state.padPressed[0]],
      [held, held, (held ^ previous) & held],
    );
    assert.deepEqual(live.wram, before);
  });

for (const [fade, brightness] of [
  [2, 14],
  [0xfffe, 1],
  [2, 15],
  [0xfffe, 0],
])
  test(
    'display fade reads detached shadows and preserves their high byte at ' + [fade, brightness],
    () => {
      const live = blankMemory();
      for (const [at, value] of [
        [W.BRIGHTNESS_FADE, fade],
        [W.BRIGHTNESS_FADE_FRAMES, 1],
        [DISPLAY_SHADOW, 0xab00 | brightness],
      ])
        live.write16(at, value);
      const before = live.wram.slice();
      stepBrightnessFade(live.wram);
      assert.deepEqual(live.wram, before);
      // Fading in raises the level to 15, fading out lowers it to 0; at the limit the
      // fade ends. The frame count restarts at the fade's magnitude either way.
      const out = fade & 0x8000,
        limit = out ? brightness === 0 : brightness === 15,
        state = frontendState(live.wram);
      assert.equal(
        screenShadow(live.wram, 'brightness'),
        0xab00 | (limit ? brightness : brightness + (out ? -1 : 1)),
      );
      assert.equal(state.fade[0], limit ? 0 : fade);
      assert.equal(state.fadeFrames[0], 2);
    },
  );

test('scripted path, wave and circle state shares its odd word workspace', () => {
  const game = new LiveGame({ rom: cartridgeImage() }),
    mem = game.memory,
    state = frontendState(mem.wram);
  mem.write16(W.PATH_PHASE_XY, 0x1234);
  assert.equal(mem.read16(W.WAVE_MEMBER_SECOND_PHASE), 0x1234);
  assert.equal(
    state.scriptedMotion[(W.PATH_PHASE_XY - STATE_LAYOUT.frontend.scriptedMotion) / 2],
    0x1234,
  );
  mem.write16(W.SCRIPT_GLOVE_CHOICE + 3, 0xabcd);
  assert.deepEqual([...state.sharedScriptBytes], [0, 0xcd, 0xab, 0]);
  mem.write16(W.SPELL_CHOICE_HEADER - 1, 0x5678);
  assert.equal(state.sharedScriptBytes[3], 0x78);
  assert.equal(windowsText(mem.wram).spellChoices[0], 0x56);
  mem.write16(W.RANDOM_BYTE, 0x9abc);
  assert.equal(state.randomByte[0], 0xbc);
  assert.equal(sceneRoomState(mem.wram).request[0], 0x9a);
  assert.equal(mem.wram[W.PATH_PHASE_XY], 0);
});

test('all direct script operands and every saved byte have an independent owner', () => {
  const owned = new Set();
  for (const base of Object.values(OBJECT_FIELDS))
    for (let i = 0; i < OBJECT_SLOTS * 2; i++) owned.add(base + i);
  for (const schema of [
    COLLISION_FIELDS,
    CAMERA_MAP_FIELDS,
    WINDOW_TEXT_FIELDS,
    COMBAT_FIELDS,
    SCENE_ROOM_FIELDS,
    PALETTE_BUFFER_FIELDS,
    MATRIX_FIELDS,
    FRONTEND_FIELDS,
  ])
    for (const { base, count, bytes = 2, stride = bytes } of Object.values(withBases(schema)))
      for (let i = 0; i < count; i++)
        for (let n = 0; n < bytes; n++) owned.add(base + i * stride + n);
  const { scripts } = JSON.parse(
    readFileSync(new URL('../assets/scripts.json', import.meta.url), 'utf8'),
  );
  const addresses = scriptStateAddresses(scripts);
  assert.equal(addresses.length, 41);
  for (const { address, bytes } of addresses)
    for (let n = 0; n < bytes; n++)
      assert.ok(owned.has(address + n), 'script ' + (address + n).toString(16));
  for (let at = W.SAVE_STATE_START; at < W.SPRITE_BUFFER; at++)
    assert.ok(owned.has(at), 'saved ' + at.toString(16));
});

test('frontend state is resident in fixtures and in the live loop', () => {
  const mem = blankMemory();
  mem.write16(W.PAD_HELD, 0x1234);
  assert.equal(frontendState(mem.wram).padHeld[0], 0x1234);
  assert.equal(mem.wram[W.PAD_HELD], 0);
  const game = new LiveGame({ rom: cartridgeImage() });
  frontendState(game.memory.wram).padHeld[0] = 0x5678;
  assert.equal(game.memory.read16(W.PAD_HELD), 0x5678);
  assert.equal(game.memory.wram[W.PAD_HELD], 0);
});
