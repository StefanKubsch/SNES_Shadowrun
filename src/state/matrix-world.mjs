import { frameRequests } from '../platform/frame-requests.mjs';
import { STATE_LAYOUT } from './state-layout.mjs';
import { ownedField } from './named-fields.mjs';
import { MATRIX_FIELDS, matrixState } from './matrix.mjs';
import { continuedWord } from './continued-fields.mjs';
import { frontendState } from './frontend.mjs';
import { MATRIX_COUNT_TEXT, setMatrixCountTextWord } from './scene-room.mjs';
import { OBJECT_SCHEMA, matrixWorkWord, objectTable } from './objects.mjs';
import { frontendSpriteWord, setFrontendSpriteWord } from '../platform/sprite-buffer.mjs';
// Matrix world, persona and object state over the shared independent owners.
// Object/node offsets remain compatibility bridges; sprites use the front end's
// sprite buffer in the object owner.
import * as W from '../data/wram.mjs';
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
    copiesPending: [frameRequests, 'copiesPending'],
    computerSkill: [matrixState, 'computerSkill'],
  },
  // Object lists of the Matrix work in the object owner.
  OBJECT_LISTS = {
    kind: 'objectKinds',
    flags: 'objectFlags',
    picture: 'objectPictures',
    direction: 'directions',
    turnTarget: 'turnTargets',
  };
// The Matrix object lists by object offset (33 words each). Three run on across
// owners in the order the original lays them out: x from the object numbers into
// the Matrix owner, x speed from the object flags into it, and y speed from it into
// the object numbers. An odd offset joins two bytes of the list.
const objectSegment = (name) => [objectTable, OBJECT_SCHEMA, name],
  matrixSegment = (name) => [matrixState, MATRIX_FIELDS, name],
  list = (segments, start = 0) => Object.freeze({ segments, start });
const OBJECT_LIST_SEGMENTS = Object.freeze({
  x: list(
    [objectSegment('number'), matrixSegment('personaXTail')],
    W.MATRIX_PERSONA_X - STATE_LAYOUT.objects.number,
  ),
  y: list([matrixSegment('personaY')]),
  speedX: list(
    [objectSegment('flags'), matrixSegment('speedXTail')],
    W.MATRIX_SPEED_X - STATE_LAYOUT.objects.flags,
  ),
  speedY: list([matrixSegment('speedYHead'), objectSegment('number')]),
  animation: list([matrixSegment('animation')]),
  animationStep: list([matrixSegment('animationStep')]),
  animationSpeed: list([matrixSegment('animationSpeed')]),
  animationClock: list([matrixSegment('animationClock')]),
});
export function matrixObjectListWord(wram, name, offset) {
  const { segments, start } = OBJECT_LIST_SEGMENTS[name];
  return continuedWord(wram, segments, start + offset);
}
// Node columns and rows by node offset; a column past its list runs on into the rows,
// which the original lays out after it.
const NODE_SEGMENTS = Object.freeze({
  column: [matrixSegment('nodeColumns'), matrixSegment('nodeRows')],
  row: [matrixSegment('nodeRows')],
});
const states = new WeakMap();
export function matrixWorldState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const objects = new Map(),
    nodes = new Map();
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
          ...Object.fromEntries(
            Object.keys(OBJECT_LIST_SEGMENTS).map((n) => [
              n,
              matrixObjectListWord(mem.wram, n, offset),
            ]),
          ),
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
            Object.fromEntries(
              Object.entries(NODE_SEGMENTS).map(([name, segments]) => [
                name,
                continuedWord(mem.wram, segments, offset),
              ]),
            ),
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
        setMatrixCountTextWord(mem.wram, MATRIX_COUNT_TEXT.countByte, value);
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
