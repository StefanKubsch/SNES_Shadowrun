// Sorted topic insertion retains live argument reads and the existing overflow.
import { topicState, TOPIC_END, TOPIC_MARK } from '../state/topics.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BANK_SIZE, WORD_MASK } from '../constants/bits.mjs';

const TRUE = WORD_MASK,
  SCAN_LIMIT = BANK_SIZE;

// The index of topic in the list, or -1 when FF comes first. A list with neither in all
// 65536 entries would keep the original scanning forever; it stops the task instead.
function findTopic(mem, topic) {
  const state = topicState(mem);
  for (let entry = 0, steps = 0; steps < SCAN_LIMIT; entry = (entry + 1) & WORD_MASK, steps++) {
    const known = state.read(entry);
    if (known === TOPIC_END) return -1;
    if (known === topic) return entry;
  }
  return taskStop('task_native_topic_list_unbounded');
}

// 80:9159: TRUE (FFFF) when the topic is known, else 0.
export const isTopicKnown = (mem, topic) => (findTopic(mem, topic) < 0 ? 0 : TRUE);
// 80:913C: mark the known topic (its flag FF); an unknown topic changes nothing.
export function markTopic(mem, topic) {
  const state = topicState(mem);
  const entry = findTopic(mem, topic);
  if (entry >= 0) state.writeFlag(entry, TOPIC_MARK);
}

// 80:90EB: add the topic (the low byte of the first argument word at 7E:0000, reread as
// the original does) unless it is known.
export function addTopic(mem) {
  const state = topicState(mem);
  let steps = 0;
  const step = () => {
    if (++steps > SCAN_LIMIT) taskStop('task_native_90eb_list_unbounded');
  };
  let entry = 0;
  for (; ; entry = (entry + 1) & WORD_MASK) {
    step();
    const known = state.read(entry);
    if (known === TOPIC_END) break;
    if (known === state.argument) return;
    if (known > state.argument) break;
  }
  let displaced = state.read(entry);
  state.shiftFlags = state.readFlag(entry);
  state.write(entry, state.argument);
  state.writeFlag(entry, 0);
  for (;;) {
    entry = (entry + 1) & WORD_MASK;
    step();
    const next = state.read(entry);
    state.write(entry, displaced);
    if (displaced === TOPIC_END) return;
    state.nextFlags = state.readFlag(entry);
    state.writeFlag(entry, state.shiftFlags);
    state.shiftFlags = state.nextFlags;
    displaced = next;
  }
}
