// Turn an object while retaining its animation phase, or select its new action.
// Encoded action records and caller argument aliases remain compatibility bridges.
import { objectActionState, ANIMATION_RESTART_CLOCK } from '../state/object-actions.mjs';
import { isOpenBus } from '../system/open-bus.mjs';
import { ACTION_TABLE } from '../data/actions.mjs';
import {
  BYTE_BITS,
  BYTE_MASK,
  BYTE_SIGN,
  HIGH_BYTE_MASK,
  LONG_MASK,
  WORD_BITS,
  WORD_MASK,
  WORD_SIGN,
} from '../constants/bits.mjs';
import { objectWord, objectWordIn, setObjectWord, setObjectWordIn } from '../state/objects.mjs';

const NONE = WORD_MASK;
// The record: speed, frame count, palette, the box (four signed bytes), its height,
// then the direction offsets.
const ACTION_BANK = ACTION_TABLE >>> WORD_BITS,
  RECORD_FRAME_COUNT = 1,
  RECORD_PALETTE = 2,
  RECORD_BOX = 3,
  RECORD_BOX_HEIGHT = 7,
  RECORD_DIRECTIONS = 8,
  FRAME_LOOP_FLAG = 0x80;

// A byte of bank 8C at pointer + offset (which may cross into the next bank).
function actionByte(mem, pointer, offset) {
  const address = ((ACTION_BANK << WORD_BITS) + pointer + offset) & LONG_MASK;
  return isOpenBus(address) ? ACTION_BANK : mem.read8(address);
}
const actionWord = (mem, pointer, offset) =>
  actionByte(mem, pointer, offset) | (actionByte(mem, pointer, offset + 1) << BYTE_BITS);
const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
const signedByte = (value) => (value & BYTE_SIGN ? value | HIGH_BYTE_MASK : value);

// Select the animation in word 02 for the object in word 00 (80:A985) after the
// original's check for an unchanged selection (selectObjectAnimation), or as the turn
// calls it (the turn has set the object's selection to none).
function selectAnimation(mem, wram) {
  const state = objectActionState(wram),
    slot = state.actorArgument,
    selection = state.actionArgument;
  setObjectWord(mem, 'selection', slot, selection);
  // The entry of the kind's list: the selection doubled (ASL, its bit 15 to the carry)
  // plus the list word with that carry; the record's direction offsets take the carry
  // of that sum.
  const kindOffset = (objectWordIn(wram, 'kind', slot) << 1) & WORD_MASK,
    sum =
      ((selection << 1) & WORD_MASK) +
      readWord(mem, ACTION_TABLE + kindOffset) +
      (selection >>> (WORD_BITS - 1)),
    entry = sum & WORD_MASK;
  state.entry = entry;
  state.entryBank = ACTION_BANK;
  state.recordBank = ACTION_BANK;
  state.directionsBank = ACTION_BANK;
  const record = actionWord(mem, entry, 0),
    directions = (record + RECORD_DIRECTIONS + (sum >>> WORD_BITS)) & WORD_MASK;
  state.record = record;
  setObjectWord(mem, 'actionDirections', slot, directions);
  state.directions = directions;
  const byte = (offset) => actionByte(mem, record, offset);
  setObjectWord(
    mem,
    'frameOffset',
    slot,
    actionByte(mem, directions, objectWord(mem, 'direction', slot)),
  );
  setObjectWordIn(wram, 'animationSpeed', slot, byte(0));
  setObjectWord(mem, 'frameCount', slot, byte(RECORD_FRAME_COUNT) ^ FRAME_LOOP_FLAG);
  setObjectWordIn(wram, 'frameRepeats', slot, 1);
  setObjectWord(mem, 'palette', slot, byte(RECORD_PALETTE));
  ['boxX1', 'boxX2', 'boxY1', 'boxY2'].forEach((name, n) =>
    setObjectWordIn(wram, name, slot, signedByte(byte(RECORD_BOX + n))),
  );
  setObjectWordIn(wram, 'boxHeight', slot, byte(RECORD_BOX_HEIGHT));
  setObjectWordIn(wram, 'animationClock', slot, ANIMATION_RESTART_CLOCK);
  setObjectWord(mem, 'pictureChange', slot, NONE);
}

// Select the animation in word 02 for the object in word 00 unless it is already
// selected (80:A985 as 80:D15C calls it).
export function selectObjectAnimation(mem, wram) {
  const state = objectActionState(wram),
    slot = state.actorArgument;
  if (state.actionArgument === objectWord(mem, 'selection', slot)) return;
  selectAnimation(mem, wram);
}

// Turn using captured service arguments, repeating the last selection when needed.
function turnWithArguments(mem, wram, slot, direction) {
  const state = objectActionState(wram);
  const before = objectWord(mem, 'direction', slot);
  // An unchanged direction or no selection to repeat.
  if (before === direction) return;
  setObjectWord(mem, 'direction', slot, direction);
  const frames = objectWord(mem, 'frameCount', slot);
  if (frames === 0 || frames >= FRAME_LOOP_FLAG) {
    const selection = objectWord(mem, 'selection', slot);
    if (selection === NONE) return;
    // The original sets the object's selection to none first, which the selection
    // then replaces (for a slot far out of range the word may alias another).
    state.actionArgument = selection & ~WORD_SIGN;
    setObjectWord(mem, 'selection', slot, NONE);
    // The selection's check for an unchanged selection: it holds only where that word
    // did not take the write (ROM above the WRAM mirror).
    if (state.actionArgument !== objectWord(mem, 'selection', slot)) selectAnimation(mem, wram);
    return;
  }
  const directions = objectWord(mem, 'actionDirections', slot);
  state.directions = directions;
  state.directionsBank = ACTION_BANK;
  // The frame offset's byte keeps its phase: the 8-bit SBC and ADC of the two offsets.
  const frameOffset = objectWord(mem, 'frameOffset', slot),
    back = (frameOffset - actionByte(mem, directions, before)) & BYTE_MASK,
    forward = actionByte(mem, directions, direction);
  setObjectWord(
    mem,
    'frameOffset',
    slot,
    (frameOffset & ~BYTE_MASK) | ((back + forward) & BYTE_MASK),
  );
  setObjectWordIn(wram, 'animationClock', slot, ANIMATION_RESTART_CLOCK);
  setObjectWord(mem, 'pictureChange', slot, NONE);
}

// Compatibility callers retain the original capture order and late selection reads.
export function turnObject(mem, wram) {
  const state = objectActionState(wram),
    slot = state.actorArgument,
    direction = state.actionArgument;
  turnWithArguments(mem, wram, slot, direction);
}

// Named service calls publish only at the compatibility boundary. Their return is
// the live caller result; selecting a record can replace it with an entry cursor.
export function turnObjectTo(mem, object, direction) {
  return prepareObjectTurn(mem, object).to(direction);
}

// A direction observation can occur after object publication. The command keeps
// intervening caller changes live until to runs, as the native boundary does.
export function prepareObjectTurn(mem, object) {
  return prepareObjectFacing(mem, { object });
}

const FACING_ARGUMENTS = { object: 'actorArgument', direction: 'actionArgument' };
// Room setup publishes a direction in one step and executes the turn in another.
// Partial requests retain the live object until execution and expose the result
// for later steps, including selection paths that publish a content cursor.
export function prepareObjectFacing(mem, request) {
  const state = objectActionState(mem.wram);
  for (const name of Object.keys(request)) state[FACING_ARGUMENTS[name]] = request[name];
  return {
    to(direction) {
      state.actionArgument = direction;
      return this.turn();
    },
    turn() {
      turnObject(mem, mem.wram);
      return state.actorArgument;
    },
    get result() {
      return state.actorArgument;
    },
  };
}

export function selectObjectAnimationFor(mem, object, selection) {
  const state = objectActionState(mem.wram);
  state.actionArgument = selection;
  state.actorArgument = object;
  selectObjectAnimation(mem, mem.wram);
  return state.actorArgument;
}

// Capture the direction and object before selection replaces their caller words.
// Native callers already published all three arguments at this boundary.
export function applyObjectActionAndDirection(mem) {
  const state = objectActionState(mem.wram),
    direction = state.directionArgument,
    object = state.actorArgument;
  selectObjectAnimation(mem, mem.wram);
  return turnObjectTo(mem, object, direction);
}

// Room-facing setup publishes the intended direction before velocity reads.
// Those reads can still change the live recipient/direction before selection.
export function prepareObjectAction(mem, direction) {
  const state = objectActionState(mem.wram);
  state.directionArgument = direction;
  return {
    select(selection) {
      state.actionArgument = selection;
      return applyObjectActionAndDirection(mem);
    },
  };
}
