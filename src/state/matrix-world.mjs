import { ownedField } from './named-fields.mjs';
import { matrixState } from './matrix.mjs';
import { frontendState } from './frontend.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { frontendSpriteWord, matrixWorkWord, setFrontendSpriteWord } from './objects.mjs';
// Matrix world, persona and object state over the shared independent owners.
// Object/node offsets remain compatibility bridges; sprites use the front end's
// sprite buffer in the object owner.
import * as W from '../data/wram.mjs';
import { BYTE_MASK, BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';
export const MATRIX_RULES = Object.freeze({
  animating: W.MATRIX_OBJECT_ANIMATING,
  shown: W.MATRIX_OBJECT_SHOWN,
  objectEnd: W.MATRIX_OBJECT_END,
  control: W.MATRIX_STATE_CONTROL,
  track: W.MATRIX_STATE_TRACK,
  hit: W.MATRIX_STATE_HIT,
  turnLeft: W.MATRIX_STATE_TURN_LEFT,
  turnRight: W.MATRIX_STATE_TURN_RIGHT,
  buttonA: W.PAD_A,
  buttonB: W.PAD_B,
  directions: W.PAD_DIRECTIONS,
});
export const MATRIX_WORLD_CONTENT = Object.freeze({ countText: W.MATRIX_IC_TEXT_BUFFER });
// World fields in their owners: [owner, field].
const FIELDS = {
    scrollX: [matrixState, 'scrollX'],
    scrollY: [matrixState, 'scrollY'],
    blink: [matrixState, 'blink'],
    cpuBits: [matrixState, 'cpuBits'],
    dataBits: [matrixState, 'dataBits'],
    downloadBits: [matrixState, 'downloadBits'],
    foughtIc: [matrixState, 'foughtIc'],
    health: [matrixState, 'health'],
    icCounted: [matrixState, 'icCounted'],
    map: [matrixState, 'mapOffset'],
    mapEdit: [matrixState, 'mapEdit'],
    memory: [matrixState, 'memory'],
    memoryLimit: [matrixState, 'memoryLimit'],
    phase: [matrixState, 'state'],
    clock: [matrixState, 'clock'],
    frames: [matrixState, 'frames'],
    deckerRecord: [matrixState, 'deckerRecord'],
    held: [frontendState, 'padHeld'],
    pressed: [frontendState, 'padPressed'],
    random: [frontendState, 'randomState'],
    dmaRecords: [matrixState, 'dmaRecords'],
    computerSkill: [matrixState, 'computerSkill'],
  },
  OBJECT_FIELDS = {
    x: W.MATRIX_PERSONA_X,
    y: W.MATRIX_PERSONA_Y,
    speedX: W.MATRIX_SPEED_X,
    speedY: W.MATRIX_SPEED_Y,
    animation: W.MATRIX_ANIMATION,
    animationStep: W.MATRIX_ANIMATION_STEP,
    animationSpeed: W.MATRIX_ANIMATION_SPEED,
    animationClock: W.MATRIX_ANIMATION_CLOCK,
  },
  // Object lists of the Matrix work in the object owner.
  OBJECT_LISTS = {
    kind: 'objectKinds',
    flags: 'objectFlags',
    picture: 'objectPictures',
    direction: 'directions',
    turnTarget: 'turnTargets',
  };
const states = new WeakMap();
export function matrixWorldState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const objects = new Map(),
    nodes = new Map();
  const fields = (layout, offset = 0) =>
    Object.fromEntries(
      Object.entries(layout).map(([name, at]) => [name, workspaceWord(mem.wram, at + offset)]),
    );
  // A Matrix object list word, resolved at its first access: an odd or out-of-list
  // offset stops the task only when that list is used.
  const listWord = (list, offset) => {
    let word;
    const resolved = () => (word ??= matrixWorkWord(mem.wram, list, offset / 2));
    return {
      enumerable: true,
      get: () => resolved().get(),
      set: (value) => resolved().set(value),
    };
  };
  const object = (offset) => {
    let value = objects.get(offset);
    if (!value) {
      value = Object.defineProperties(
        {},
        {
          ...fields(OBJECT_FIELDS, offset),
          ...Object.fromEntries(
            Object.entries(OBJECT_LISTS).map(([n, list]) => [n, listWord(list, offset)]),
          ),
        },
      );
      objects.set(offset, value);
    }
    return value;
  };
  state = Object.defineProperties(
    {
      object,
      persona: object(0),
      node(offset) {
        let value = nodes.get(offset);
        if (!value) {
          value = Object.defineProperties(
            {},
            fields({ column: W.MATRIX_NODE_COLUMNS, row: W.MATRIX_NODE_ROWS }, offset),
          );
          nodes.set(offset, value);
        }
        return value;
      },
      sprites: {
        read: (offset) => frontendSpriteWord(mem.wram, 'entries', offset),
        write: (offset, value) => setFrontendSpriteWord(mem.wram, 'entries', offset, value),
      },
      sizes: {
        read: (offset) => frontendSpriteWord(mem.wram, 'sizes', offset),
        write: (offset, value) => setFrontendSpriteWord(mem.wram, 'sizes', offset, value),
      },
      writeIcCount(value) {
        mem.write8(W.MATRIX_IC_TEXT_COUNT & LONG_MASK, value & BYTE_MASK);
        mem.write8((W.MATRIX_IC_TEXT_COUNT + 1) & LONG_MASK, (value >>> BYTE_BITS) & BYTE_MASK);
      },
    },
    Object.fromEntries(
      Object.entries(FIELDS).map(([name, [owner, field]]) => [
        name,
        ownedField(mem.wram, owner, field),
      ]),
    ),
  );
  states.set(mem, state);
  return state;
}
