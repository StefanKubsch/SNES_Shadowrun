// Original dialog, portrait, topic and runner extraction from the address image.
// Validated product placement remains in src/data/.
import { requireRomAddress, hex, label, wordReader } from '../src/data/rom-bytes.mjs';
import { textPointerLabel } from './read-tables.mjs';
import { VmFault } from '../src/vm/memory.mjs';
import {
  BANK_SIZE,
  BYTE_BITS,
  BYTE_HEX_DIGITS,
  BYTE_MASK,
  BYTE_VALUES,
  INT8_MAX,
  WORD_BITS,
  WORD_HEX_DIGITS,
  WORD_MASK,
} from '../src/constants/bits.mjs';
import { LOROM_OFFSET, WRAM_BANK } from '../src/constants/memory-map.mjs';
import {
  DIALOG_DATA,
  DIALOG_END,
  ENTRY_LENGTH,
  ENTRY_TOPICS,
  FLAG_SCRIPT,
  KEYS,
  MUSIC_MASK,
  RECORD_END,
  RECORD_FLAGS,
  TOPIC_COUNT_MASK,
} from '../src/data/dialogs.mjs';
import { DIALOGS, DIALOG_TABLE, PORTRAIT_COLOURS, PORTRAIT_SIZE } from '../src/data/portraits.mjs';
import {
  ATTRIBUTES,
  COLUMNS,
  EQUIPMENT,
  MAGIC_POINTS,
  RECORD_SIZE,
  RUNNERS,
  RUNNER_END,
  RUNNER_RECORDS,
  SKILLS,
  SKILLS_START,
  SPELLS,
  SPELLS_START,
  WEAPON_DAMAGE,
} from '../src/data/runners.mjs';
import { TOPICS, TOPIC_TABLE } from '../src/data/topics.mjs';
import {
  ENTRY_FLAG,
  FLAG_UNUSED,
  MIRROR_SHIFT,
  RECORD_ENTRIES,
  ARMOUR_RATING,
  EQUIPMENT_BYTES,
  WEAPON_KIND,
  WEAPON_OBJECT,
  WEAPON_RANGE,
  DIALOG_BANK_BASE,
  PORTRAIT_COLOURS_START,
} from './original-layout-constants.mjs';

export function readDialogs(read8) {
  const word = wordReader(read8);
  const numbers = new Map();
  for (let n = 0; n < DIALOGS; n++) numbers.set(DIALOG_BANK_BASE | word(DIALOG_TABLE + 2 * n), n);
  const records = [...numbers.keys()].sort((a, b) => a - b);
  let at = DIALOG_DATA;
  const dialogs = records.map((address) => {
    if (address !== at) throw new VmFault('dialog_layout_required', address);
    const portrait =
        read8(address) | (read8(address + 1) << BYTE_BITS) | (read8(address + 2) << WORD_BITS),
      flags = read8(address + RECORD_FLAGS);
    const entries = [];
    let y = address + RECORD_ENTRIES;
    while (read8(y) !== RECORD_END) {
      const key = read8(y),
        flag = read8(y + ENTRY_FLAG),
        count = flag & TOPIC_COUNT_MASK;
      if (flag & FLAG_UNUSED) throw new VmFault('dialog_flag_required', y);
      let k = y + ENTRY_TOPICS + count;
      const entry = {
        key: KEYS[key] ?? key,
        topics: Array.from({ length: count }, (_, i) => read8(y + ENTRY_TOPICS + i)),
      };
      if (flag & FLAG_SCRIPT) {
        entry.script = word(k);
        k += 2;
      }
      entry.text = textPointerLabel(word(k));
      k += 2;
      if (y + 1 + read8(y + ENTRY_LENGTH) !== k) throw new VmFault('dialog_length_required', y);
      entries.push(entry);
      y = k;
    }
    at = y + 1;
    return {
      dialog: numbers.get(address),
      portrait: label(portrait),
      music: flags & MUSIC_MASK,
      mirror: flags >> MIRROR_SHIFT === 1,
      entries,
    };
  });
  if (at !== DIALOG_END) throw new VmFault('dialog_layout_required', at);
  return dialogs;
}

export function readPortraits(read8) {
  const word = wordReader(read8),
    long = (cpu) => word(cpu) | (read8(cpu + 2) << WORD_BITS);
  const records = new Set();
  for (let n = 0; n < DIALOGS; n++) {
    const record = long(DIALOG_BANK_BASE | word(DIALOG_TABLE + 2 * n));
    if (
      records.has(record) ||
      (record & WORD_MASK) < LOROM_OFFSET ||
      (record & WORD_MASK) + PORTRAIT_SIZE > BANK_SIZE
    )
      throw new VmFault('portrait_record_required', record);
    records.add(record);
  }
  return [...records]
    .sort((a, b) => a - b)
    .map((address) => ({
      address: label(address),
      stream: label(long(address)),
      colors: Array.from({ length: PORTRAIT_COLOURS }, (_, k) =>
        hex(word(address + PORTRAIT_COLOURS_START + 2 * k), WORD_HEX_DIGITS),
      ),
    }));
}

export const readTopics = (read8) =>
  Array.from({ length: TOPICS }, (_, t) => {
    const w = read8(TOPIC_TABLE + 2 * t) | (read8(TOPIC_TABLE + 2 * t + 1) << BYTE_BITS);
    return textPointerLabel(w);
  });

const signedByte = (v) => (v > INT8_MAX ? v - BYTE_VALUES : v);
const decodeStats = (b) => ({
  ...Object.fromEntries(ATTRIBUTES.map((n, k) => [n, b[k]])),
  skills: Object.fromEntries(SKILLS.map((n, k) => [n, b[SKILLS_START + k]])),
  spells: Object.fromEntries(SPELLS.map((n, k) => [n, b[SPELLS_START + k]])),
});
export function readRunners(read8) {
  const word = wordReader(read8);
  return Array.from({ length: RUNNERS }, (_, n) => {
    const col = (name) => word(COLUMNS[name] + 2 * n),
      bank = col('bank');
    if (bank > BYTE_MASK) throw new VmFault('runner_bank_required', COLUMNS.bank + 2 * n);
    if (col('datajack') !== 0 && col('datajack') !== WORD_MASK)
      throw new VmFault('runner_value_required', COLUMNS.datajack + 2 * n);
    const record = (bank << WORD_BITS) | col('pointer'),
      e = Array.from({ length: EQUIPMENT_BYTES }, (_, k) =>
        read8(EQUIPMENT + EQUIPMENT_BYTES * n + k),
      );
    const word2 = (k) => e[k] | (e[k + 1] << BYTE_BITS);
    const row = {
      object: hex(col('object'), WORD_HEX_DIGITS),
      record: `${hex(bank, BYTE_HEX_DIGITS)}:${hex(record & WORD_MASK, WORD_HEX_DIGITS)}`,
      portrait: col('portrait'),
      datajack: col('datajack') !== 0,
      name: textPointerLabel(col('name')),
      magic_points: read8(MAGIC_POINTS + n),
      armour: { object: hex(word2(0), WORD_HEX_DIGITS), rating: e[ARMOUR_RATING] },
      weapon: {
        object: hex(word2(WEAPON_OBJECT), WORD_HEX_DIGITS),
        kind: e[WEAPON_KIND],
        damage: e[WEAPON_DAMAGE],
        range: signedByte(e[WEAPON_RANGE]),
      },
    };
    if (record >= RUNNER_RECORDS && record + RECORD_SIZE <= RUNNER_END)
      row.stats = decodeStats(Array.from({ length: RECORD_SIZE }, (_, k) => read8(record + k)));
    else if (bank !== WRAM_BANK) throw new VmFault('runner_record_required', record);
    return row;
  });
}

const parse = (text, at) => requireRomAddress(text, 'portrait_value_required', at);

export const portraitStreams = (read8) => [
  ...new Set(readPortraits(read8).map((p) => parse(p.stream))),
];

// Palette ranges (CGRAM probe) inside a record stay with the record.
export function outsidePortraits(read8, ranges) {
  const records = readPortraits(read8).map((p) => parse(p.address));
  return ranges.filter(([cpu, length]) => {
    const record = records.find((r) => cpu < r + PORTRAIT_SIZE && cpu + length > r);
    if (record === undefined) return true;
    if (cpu >= record + PORTRAIT_COLOURS_START && cpu + length <= record + PORTRAIT_SIZE)
      return false;
    throw new VmFault('portrait_palette_overlap', cpu);
  });
}
