// Loaded actions retain named headers, direction starts and picture words.
// Tokens only connect the remaining published state to these records.
import { ACTION_TABLE } from '../data/actions.mjs';
import { HEX_RADIX, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
const FRAME_LOOP = 0x80,
  BOX_END = 5,
  DIRECTION_START = 8;
const cache = new WeakMap();
export function actionRecords(mem) {
  const content = mem.gameContent;
  if (!content?.actionLayout) return null;
  let records = cache.get(content);
  if (!records) {
    const { kinds, blocks } = content.actionData,
      tokens = content.actionLayout.map((at) => at & WORD_MASK),
      selections = [],
      headers = new Map(),
      directions = new Map();
    const kindLists = kinds.map((index) =>
      index === null ? ACTION_TABLE & WORD_MASK : tokens[index],
    );
    blocks.forEach((block, index) => {
      const token = tokens[index];
      if (!block.actions) {
        const record = {
          speed: block.speed,
          frameCount: block.count | (block.loop ? FRAME_LOOP : 0),
          palette: block.fields[0],
          box: block.fields.slice(1, BOX_END),
          height: block.fields[BOX_END],
          offsets: block.directions.map((frame) =>
            frame === null ? 0 : DIRECTION_START + frame * 2,
          ),
          frames: block.frames.map((picture) => {
            const [bank, offset] = picture.split(':'),
              word = parseInt(offset, HEX_RADIX);
            return bank === '9C' ? word : word & ~WORD_SIGN;
          }),
        };
        headers.set(token, record);
        selections[index] = { token, header: record };
        directions.set(token + DIRECTION_START, record);
      }
    });
    const actions = kinds.map((index) => blocks[index]?.actions.map((n) => selections[n]));
    records = { kindLists, actions, headers, directions };
    cache.set(content, records);
  }
  return records;
}
