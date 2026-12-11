// Dialog topics (docs/ROM-FREE.md, step 2). 80:9215 (src/task/
// native-dialog-text.mjs, proof/render/selection-9215.mjs) lists the topics
// of the sorted list 7E:3CA3 whose flag in 7E:3CD6 is 0: for topic t it
// copies the word at 8D:8000 + 2 t to 0154, the text pointers of the topic
// menu (bit 15 selects bank 9E instead of 9D; src/data/texts.mjs).
// The 64 words from 8D:8000 are all text starts and the word at 8D:8080 is
// none; no code bound for t is known, so the count rests on the data.
// The table keeps its count (topic_layout_changed).
// Native form assets/vm-topics.json: the text address per topic.
import { VmFault } from '../vm/memory.mjs';
import { textPointerWord } from './rom-bytes.mjs';

export const TOPIC_TABLE = 0x8d8000,
  TOPICS = 64,
  TOPIC_END = TOPIC_TABLE + 2 * TOPICS;

// The topic text words; only tools write the table (tools/image-dialogs.mjs).
export function topicWords({ topics }) {
  if (topics?.length !== TOPICS) throw new VmFault('topic_layout_changed', TOPIC_TABLE);
  return topics.map((t, n) => {
    const m = /^(9D|9E):([89A-F][0-9A-F]{3})$/.exec(t ?? '');
    if (!m) throw new VmFault('topic_value_required', TOPIC_TABLE + 2 * n);
    return textPointerWord(m[1], m[2]);
  });
}
