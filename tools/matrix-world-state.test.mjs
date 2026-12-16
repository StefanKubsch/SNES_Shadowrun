import { frontendSpriteWord } from '../src/platform/sprite-buffer.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { matrixWorldState, MATRIX_RULES } from '../src/state/matrix-world.mjs';
import {
  openNodeGates,
  resetObjects,
  drawObjects,
  placePersonaAtStart,
} from '../src/matrix/matrix-world.mjs';
function fixture() {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachObjectStorage(mem.wram);
  detachMatrix(mem.wram);
  detachSceneRoom(mem.wram);
  return { mem, wram: mem.wram, audio: new Proxy({}, { get: () => () => {} }) };
}
test(`matrix gates retain no-side displacement and late node reads`, () => {
  const m = fixture(),
    state = matrixWorldState(m.mem);
  state.node(2).column = 0xffff;
  m.tables = {
    bits: { values: [0, 2] },
    sideOffsets: { values: [0, 0, 0, 0] },
    sideValues: { values: [99, 99, 99, 99] },
    cellRows: {
      values: {
        get 0() {
          state.node(0).column = 5;
          return 1;
        },
      },
    },
  };
  assert.equal(openNodeGates(m, 2), 0);
  assert.equal(state.node(0).column, 6);
  assert.equal(state.node(0).row, 0x1464);
  assert.equal(state.cpuBits, 2);
});
test(`matrix objects retain stale fields and animation-stop order`, () => {
  const m = fixture(),
    state = matrixWorldState(m.mem),
    persona = state.persona;
  persona.picture = 0x1234;
  persona.x = 0xffff;
  resetObjects(m);
  assert.equal(persona.picture, 0x1234);
  assert.equal(persona.x, 0xffff);
  assert.equal(persona.flags, MATRIX_RULES.shown);
  persona.kind = 1;
  persona.animationClock = 1;
  persona.speedX = 1;
  persona.animation = 0xbe69;
  persona.animationStep = 0;
  m.tables = { animation: { values: [0xfffe] } };
  drawObjects(m);
  assert.equal(persona.x, 0);
  assert.equal(persona.flags, MATRIX_RULES.shown);
  assert.equal(persona.picture, 0x1234);
  assert.equal(frontendSpriteWord(m.mem.wram, 'entries', 0), 0xf0ff);
  state.map = 0;
  placePersonaAtStart(m);
  assert.equal(persona.x, 0);
  assert.equal(persona.y, 512);
});
