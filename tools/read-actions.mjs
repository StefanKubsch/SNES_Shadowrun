// Original action extraction belongs to tools; the product consumes named records.
import { VmFault } from '../src/vm/memory.mjs';
import { ACTION_TABLE, ACTION_DATA } from '../src/data/actions.mjs';
import { KINDS } from '../src/data/kinds.mjs';
import { BYTE_BITS, WORD_MASK, WORD_SIGN, WORD_HEX_DIGITS } from '../src/constants/bits.mjs';
import { LOROM_OFFSET } from '../src/constants/memory-map.mjs';
import { hex } from '../src/data/rom-bytes.mjs';
import { ACTION_BANK_BASE } from './original-layout-constants.mjs';
const RECORD_COUNT = 1,
  RECORD_FIELDS = 2,
  RECORD_DIRECTIONS = 8,
  RECORD_FRAMES = 16,
  FRAME_COUNT_MASK = 0x7f,
  FRAME_LOOP = 0x80,
  FRAME_HIGH_BANK = WORD_SIGN;
export function readActions(read8) {
  const word = (p) =>
      read8(ACTION_BANK_BASE | p) | (read8(ACTION_BANK_BASE | (p + 1)) << BYTE_BITS),
    table = ACTION_TABLE & WORD_MASK;
  const pointers = Array.from({ length: KINDS }, (_, k) => word(table + 2 * k));
  const lists = new Map(),
    records = new Set();
  for (const start of new Set(pointers)) {
    if (start === table) continue;
    const actions = [];
    for (let p = start, min = WORD_MASK; p < min && p < table; p += 2) {
      const w = word(p);
      actions.push(w);
      records.add(w);
      min = Math.min(min, w);
    }
    lists.set(start, actions);
  }
  const starts = [...new Set([...lists.keys(), ...records])].sort((a, b) => a - b);
  if (
    starts[0] !== (ACTION_DATA & WORD_MASK) ||
    [...lists.keys()].some((l) => records.has(l)) ||
    starts.at(-1) >= table
  )
    throw new VmFault('action_layout_required', ACTION_DATA);
  const index = new Map(starts.map((s, n) => [s, n]));
  const blocks = starts.map((start, n) => {
    const end = starts[n + 1] ?? table;
    if (lists.has(start)) {
      const actions = lists.get(start);
      if (start + 2 * actions.length !== end)
        throw new VmFault('action_layout_required', ACTION_BANK_BASE | start);
      return { actions: actions.map((r) => index.get(r)) };
    }
    const all = Array.from({ length: end - start }, (_, k) =>
      read8(ACTION_BANK_BASE | (start + k)),
    );
    const record = decodeRecord(all);
    if (!record) throw new VmFault('action_layout_required', ACTION_BANK_BASE | start);
    return record;
  });
  return { kinds: pointers.map((p) => (p === table ? null : index.get(p))), blocks };
}

// A record: 8 header bytes, 8 direction offsets from R + 8, frame words.
function decodeRecord(all) {
  if (all.length < RECORD_FRAMES || all.length & 1) return null;
  const count = all[RECORD_COUNT] & FRAME_COUNT_MASK,
    frames = [];
  for (let k = RECORD_FRAMES; k < all.length; k += 2) {
    const w = all[k] | (all[k + 1] << BYTE_BITS);
    frames.push(`${w & FRAME_HIGH_BANK ? '9C' : '9B'}:${hex(w | LOROM_OFFSET, WORD_HEX_DIGITS)}`);
  }
  const directions = all
    .slice(RECORD_DIRECTIONS, RECORD_FRAMES)
    .map((o) =>
      o === 0
        ? null
        : o & 1 || o < RECORD_DIRECTIONS || (o - RECORD_DIRECTIONS) / 2 + count > frames.length
          ? undefined
          : (o - RECORD_DIRECTIONS) / 2,
    );
  if (directions.includes(undefined)) return null;
  return {
    speed: all[0],
    count,
    loop: !!(all[RECORD_COUNT] & FRAME_LOOP),
    fields: all.slice(RECORD_FIELDS, RECORD_DIRECTIONS),
    directions,
    frames,
  };
}
