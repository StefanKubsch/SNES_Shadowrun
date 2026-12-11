// Validate and place editable scene command lists. Original extraction and
// graphics-format inference live in tools/read-scene-lists.mjs.
import { VmFault } from '../vm/memory.mjs';
import {
  SCENE_COMMAND_CALLBACK,
  SCENE_COMMAND_PALETTE,
  SCENE_COMMAND_PACKED_PICTURE,
  SCENE_COMMAND_REGISTER,
  SCENE_COMMAND_NOOP,
} from './scene-commands.mjs';
import {
  BYTE_MASK,
  WORD_MASK,
  BYTE_BITS,
  HEX_RADIX,
  WORD_BITS,
  BYTE_HEX_DIGITS,
  WORD_HEX_DIGITS,
} from '../constants/bits.mjs';
const LIST_BANK = 0x81,
  CDF8_LIST_COUNT = 6,
  LIST_END = 0,
  LIST_POINTER = 2,
  LIST_UNPACK = 3,
  LIST_PALETTE = 4,
  LIST_PORT = 5,
  LIST_NOPS = [1, 6, 7, 8];
export const LIST_RUNS = [
  [0x81f48d, 0x81f5ce, true],
  [0x81f6df, 0x81f803],
  [0x81cdb2, 0x81cdf8],
  [0x8a8000, 0x8a8031],
  [0x89ec26, 0x89ec4d],
];
const parse = (text) =>
  /^[0-9A-F]{2}:[0-9A-F]{4}$/.test(text ?? '') ? parseInt(text.replace(':', ''), HEX_RADIX) : NaN;

function encodeSceneList({ commands, continues }, cpu) {
  const out = [],
    records = [],
    words = (...values) => values.forEach((v) => out.push(v & BYTE_MASK, v >> BYTE_BITS));
  const at = (text) => {
    const v = parse(text);
    if (Number.isNaN(v)) throw new VmFault('scene_list_address_required', cpu);
    return v;
  };
  const h = (text, digits) => {
    if (!new RegExp(`^[0-9A-F]{${digits}}$`).test(text ?? ''))
      throw new VmFault('scene_list_hex_required', cpu);
    return parseInt(text, HEX_RADIX);
  };
  if (!Array.isArray(commands)) throw new VmFault('scene_list_command_required', cpu);
  for (const c of commands) {
    let record;
    if ('pointer' in c) {
      const v = at(c.pointer);
      record = {
        operation: SCENE_COMMAND_CALLBACK,
        offset: v & WORD_MASK,
        bankWord: v >>> WORD_BITS,
      };
      out.push(LIST_POINTER);
      words(record.offset, record.bankWord);
    } else if ('unpack' in c) {
      const v = at(c.unpack);
      record = {
        operation: SCENE_COMMAND_PACKED_PICTURE,
        address: h(c.vram, WORD_HEX_DIGITS),
        sourceOffset: v & WORD_MASK,
        bankWord: v >>> WORD_BITS,
        bytes: h(c.length, WORD_HEX_DIGITS),
      };
      out.push(LIST_UNPACK);
      words(record.address, record.sourceOffset, record.bankWord, record.bytes);
    } else if ('palette' in c) {
      const v = at(c.palette);
      record = {
        operation: SCENE_COMMAND_PALETTE,
        colours: (h(c.first, BYTE_HEX_DIGITS) << BYTE_BITS) | h(c.count, BYTE_HEX_DIGITS),
        bankWord: v >>> WORD_BITS,
        sourceOffset: v & WORD_MASK,
      };
      out.push(LIST_PALETTE);
      words(record.colours, record.bankWord, record.sourceOffset);
    } else if ('port' in c) {
      record = {
        operation: SCENE_COMMAND_REGISTER,
        register: h(c.port, WORD_HEX_DIGITS),
        value: h(c.value, BYTE_HEX_DIGITS),
      };
      out.push(LIST_PORT);
      words(record.register);
      out.push(record.value);
    } else if (LIST_NOPS.includes(c.nop)) {
      record = { operation: SCENE_COMMAND_NOOP };
      out.push(c.nop);
    } else throw new VmFault('scene_list_command_required', cpu);
    records.push(record);
  }
  if (!continues) out.push(LIST_END);
  return { bytes: out, commands: records };
}

// Encodes the runs; each list must end exactly where the next begins (or at the end
// of its run), so no pointer to a list moves (scene_list_layout_changed). Only tools
// write each run's bytes through emit(start, bytes) (tools/image-world.mjs).
export function sceneListRecords({ runs }, emit = () => {}) {
  const lists = new Map();
  if (runs?.length !== LIST_RUNS.length) throw new VmFault('scene_list_runs_required');
  runs.forEach((run, r) => {
    const [start, end, table] = LIST_RUNS[r],
      bytes = [];
    if (
      parse(run.address) !== start ||
      !!table !== Array.isArray(run.table) ||
      (table && run.table.length !== CDF8_LIST_COUNT)
    )
      throw new VmFault('scene_list_layout_changed', start);
    for (const entry of run.table ?? []) {
      const v = parse(entry);
      if (v >>> WORD_BITS !== LIST_BANK) throw new VmFault('scene_list_layout_changed', start);
      bytes.push(v & BYTE_MASK, (v >> BYTE_BITS) & BYTE_MASK);
    }
    run.lists.forEach((list, i) => {
      const address = parse(list.address),
        next = i + 1 < run.lists.length ? parse(run.lists[i + 1].address) : end;
      if (address !== start + bytes.length) throw new VmFault('scene_list_layout_changed', address);
      const encoded = encodeSceneList(list, address);
      bytes.push(...encoded.bytes);
      lists.set(address, encoded.commands);
      if (start + bytes.length !== next) throw new VmFault('scene_list_layout_changed', address);
    });
    emit(start, bytes);
    let next;
    for (const list of [...run.lists].reverse()) {
      const token = parse(list.address),
        commands = lists.get(token);
      next = list.continues ? next && [...commands, ...next] : commands;
      lists.set(token, next);
    }
  });
  return { lists, table: runs[0].table.map(parse) };
}
