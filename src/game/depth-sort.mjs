// Sort the draw list with its original two bubble passes and axis-based bias.
import { spritePassState } from '../state/sprite-pass.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { lowObjectWord } from '../state/objects.mjs';

const ENTRY_BYTES = 2,
  RULE_MASK = 0x7fff,
  // The pass back up runs only for more than two objects (last position not 2).
  TWO_OBJECTS = 2;
// The rules 1 to 4: the axis compared, and whether the first object's rule biases the
// first object when it lies at or past the second (else before it).
const RULES = new Map([
  [1, { axis: 'y', whenAhead: true }],
  [2, { axis: 'x', whenAhead: true }],
  [3, { axis: 'x', whenAhead: false }],
  [4, { axis: 'y', whenAhead: false }],
]);

// Sort the draw list (80:AFFC) on the access h of the sprite list (data bank 80, which
// reaches WRAM below 2000), without the JSR frame (its return word lies only in free
// stack bytes).
export function sortDrawListInPlace(h) {
  const { wram } = h.a.mem,
    state = spritePassState(wram);
  const object = (name, slot) => lowObjectWord(wram, name, slot);
  const last = state.lastIndex;
  if (last === 0 || last & WORD_SIGN) return;
  // One pair at list position: swap when the first key is below the second.
  const step = (position) => {
    const first = state.readObject(position),
      second = state.readObject(position, ENTRY_BYTES);
    let firstKey = object('diagonal', first),
      secondKey = object('diagonal', second);
    state.sort.firstObject = first;
    state.sort.firstKey = firstKey;
    const secondRule = object('depthRule', second);
    if (object('depthRule', first) | secondRule) {
      state.sort.secondKey = secondKey;
      state.sort.position = position;
      const bySecond = (secondRule & WORD_SIGN) !== 0,
        ruleWord = bySecond ? secondRule : object('depthRule', first),
        rule = RULES.get(ruleWord & RULE_MASK);
      // The comparison 80:B0A5 or 80:B0ED, without its JSR frame.
      if (!rule) taskStop('depth_rule_required', { rule: ruleWord });
      const ahead = object(rule.axis, first) >= object(rule.axis, second);
      if (ahead === (rule.whenAhead !== bySecond)) {
        const biased = bySecond ? second : first,
          key = bySecond ? secondKey : firstKey,
          bias = object('depthBias', biased),
          sum = (key + bias) & WORD_MASK;
        if (bySecond) secondKey = sum;
        else firstKey = sum;
        state.sort[bySecond ? 'secondKey' : 'firstKey'] = sum;
      }
    }
    if (firstKey < secondKey) {
      state.writeObject(ENTRY_BYTES + position, first);
      state.writeObject(position, second);
    }
  };
  // Down from the last pair; the first step runs even when the position is negative.
  let position = (last - ENTRY_BYTES) & WORD_MASK;
  do {
    step(position);
    position = (position - ENTRY_BYTES) & WORD_MASK;
  } while (!(position & WORD_SIGN));
  if (last === TWO_OBJECTS) return;
  position = ENTRY_BYTES;
  do {
    step(position);
    position = (position + ENTRY_BYTES) & WORD_MASK;
  } while (position < last);
}
