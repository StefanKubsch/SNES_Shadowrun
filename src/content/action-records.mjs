// Loaded action records indexed by transitional cursor tokens. No cartridge bytes
// are reconstructed; only the loader's layout supplies compatibility identifiers.
import { ACTION_TABLE } from '../data/actions.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

// Action format: src/data/actions.mjs, eight header bytes and eight directions.
const LOOP_FLAG = 0x80,
  DIRECTIONS = 8;
const cache = new WeakMap();
export function actionRecords(mem) {
  const content = mem.gameContent;
  if (!content?.actionLayout) return null;
  let records = cache.get(content);
  if (!records) {
    const { kinds, blocks } = content.actionData,
      tokens = content.actionLayout.map((at) => at & WORD_MASK),
      lists = new Map(),
      headers = new Map();
    const kindLists = kinds.map((index) =>
      index === null ? ACTION_TABLE & WORD_MASK : tokens[index],
    );
    kindLists.forEach((token, index) => lists.set((ACTION_TABLE & WORD_MASK) + index * 2, token));
    blocks.forEach((block, index) => {
      const token = tokens[index];
      if (block.actions)
        block.actions.forEach((record, n) => lists.set(token + 2 * n, tokens[record]));
      else {
        headers.set(token, block.speed);
        headers.set(token + 1, block.count | (block.loop ? LOOP_FLAG : 0));
        block.fields.forEach((value, n) => headers.set(token + 2 + n, value));
        block.directions.forEach((frame, n) =>
          headers.set(token + DIRECTIONS + n, frame === null ? 0 : DIRECTIONS + frame * 2),
        );
      }
    });
    records = { kindLists, lists, headers };
    cache.set(content, records);
  }
  return records;
}
