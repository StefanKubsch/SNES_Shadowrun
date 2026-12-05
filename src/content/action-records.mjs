// Loaded actions retain named headers, direction starts and picture words.
// Tokens only connect the remaining published state to these records.
import { ACTION_TABLE } from '../data/actions.mjs';
import { HEX_RADIX, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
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
      directions = new Map();
    const kindLists = kinds.map((index) =>
      index === null ? ACTION_TABLE & WORD_MASK : tokens[index],
    );
    kindLists.forEach((token, index) => lists.set((ACTION_TABLE & WORD_MASK) + index * 2, token));
    blocks.forEach((block, index) => {
      const token = tokens[index];
      if (block.actions)
        block.actions.forEach((record, n) => lists.set(token + 2 * n, tokens[record]));
      else {
        const record = {
          speed: block.speed,
          frameCount: block.count | (block.loop ? 0x80 : 0),
          palette: block.fields[0],
          box: block.fields.slice(1, 5),
          height: block.fields[5],
          offsets: block.directions.map((frame) => (frame === null ? 0 : 8 + frame * 2)),
          frames: block.frames.map((picture) => {
            const [bank, offset] = picture.split(':'),
              word = parseInt(offset, HEX_RADIX);
            return bank === '9C' ? word : word & ~WORD_SIGN;
          }),
        };
        headers.set(token, record);
        directions.set(token + 8, record);
      }
    });
    records = { kindLists, lists, headers, directions };
    cache.set(content, records);
  }
  return records;
}
