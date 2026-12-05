// Loaded action records indexed by transitional cursor tokens. No cartridge bytes
// are reconstructed; only the loader's layout supplies compatibility identifiers.
import { ACTION_TABLE } from '../data/actions.mjs';
import { BYTE_BITS, BYTE_MASK, HEX_RADIX, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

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
      headers = new Map(),
      frames = new Map();
    const kindLists = kinds.map((index) =>
      index === null ? ACTION_TABLE & WORD_MASK : tokens[index],
    );
    kindLists.forEach((token, index) => lists.set((ACTION_TABLE & WORD_MASK) + index * 2, token));
    blocks.forEach((block, index) => {
      const token = tokens[index];
      if (block.actions)
        block.actions.forEach((record, n) => lists.set(token + 2 * n, tokens[record]));
      else {
        block.frames.forEach((picture, n) => {
          const [bank, offset] = picture.split(':'),
            word = parseInt(offset, HEX_RADIX);
          frames.set(token + DIRECTIONS * 2 + n * 2, bank === '9C' ? word : word & ~WORD_SIGN);
        });
        headers.set(token, block.speed);
        headers.set(token + 1, block.count | (block.loop ? LOOP_FLAG : 0));
        block.fields.forEach((value, n) => headers.set(token + 2 + n, value));
        block.directions.forEach((frame, n) =>
          headers.set(token + DIRECTIONS + n, frame === null ? 0 : DIRECTIONS + frame * 2),
        );
      }
    });
    records = { kindLists, lists, headers, frames };
    cache.set(content, records);
  }
  return records;
}

export function animationByte(mem, address) {
  const records = actionRecords(mem);
  if (!records) return undefined;
  const offset = address - (ACTION_TABLE & ~WORD_MASK),
    header = records.headers.get(offset);
  if (header !== undefined) return header;
  const frame = records.frames.get(offset);
  if (frame !== undefined) return frame & BYTE_MASK;
  const previous = records.frames.get(offset - 1);
  return previous === undefined ? undefined : previous >>> BYTE_BITS;
}
