// Select actions and turn an object without losing its animation phase.
import { objectActionState, ANIMATION_RESTART_CLOCK } from '../state/object-actions.mjs';
import { ACTION_BANK, selectedAction, actionEntry, actionRecord } from '../content/actions.mjs';
import { animationDirection } from '../content/animations.mjs';
import { BYTE_MASK, BYTE_SIGN, HIGH_BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { objectWord, objectWordIn, setObjectWord, setObjectWordIn } from '../state/objects.mjs';

const NONE = WORD_MASK;
const FRAME_LOOP_FLAG = 0x80;
// The object words of the four signed edge offsets, in the header box order.
const BOX_FIELDS = Object.freeze(['boxX1', 'boxX2', 'boxY1', 'boxY2']);

const signedByte = (value) => (value & BYTE_SIGN ? value | HIGH_BYTE_MASK : value);

// Select the requested action after callers handle the unchanged-selection guard.
function selectAnimation(mem, wram) {
  const state = objectActionState(wram),
    slot = state.actorArgument,
    selection = state.actionArgument;
  setObjectWord(mem, 'selection', slot, selection);
  // Publish the entry before a possibly failing exceptional record read.
  const selected = selectedAction(mem, objectWordIn(wram, 'kind', slot), selection);
  state.entry = actionEntry(selected);
  state.entryBank = state.recordBank = state.directionsBank = ACTION_BANK;
  const { token: record, directions, header } = actionRecord(mem, selected);
  state.record = record;
  setObjectWord(mem, 'actionDirections', slot, directions);
  state.directions = directions;
  setObjectWord(
    mem,
    'frameOffset',
    slot,
    animationDirection(mem, directions, objectWord(mem, 'direction', slot)),
  );
  setObjectWordIn(wram, 'animationSpeed', slot, header.speed);
  setObjectWord(mem, 'frameCount', slot, header.frameCount ^ FRAME_LOOP_FLAG);
  setObjectWordIn(wram, 'frameRepeats', slot, 1);
  setObjectWord(mem, 'palette', slot, header.palette);
  const box = header.box;
  for (let n = 0; n < BOX_FIELDS.length; n++)
    setObjectWordIn(wram, BOX_FIELDS[n], slot, signedByte(box[n]));
  setObjectWordIn(wram, 'boxHeight', slot, header.height);
  setObjectWordIn(wram, 'animationClock', slot, ANIMATION_RESTART_CLOCK);
  setObjectWord(mem, 'pictureChange', slot, NONE);
}

// Select the requested action unless it is already active.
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
    back = (frameOffset - animationDirection(mem, directions, before)) & BYTE_MASK,
    forward = animationDirection(mem, directions, direction);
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
export const turnObjectTo = (mem, object, direction) =>
  prepareObjectTurn(mem, object).to(direction);

// A direction observation can occur after object publication. The command keeps
// intervening caller changes live until to runs, as the native boundary does.
export const prepareObjectTurn = (mem, object) => prepareObjectFacing(mem, { object });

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
