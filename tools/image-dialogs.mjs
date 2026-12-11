// Dialog content bytes of the full image for tools (docs/READABLE-GAME.md, step 446): the
// product keeps the validated dialog, portrait, topic and runner records; these
// placements write their bytes and tables into the image (tools/full-cartridge.mjs).
import { romWriter } from './image-content.mjs';
import { sharedWriter } from './image-content.mjs';
import {
  DIALOG_DATA,
  DIALOG_END,
  dialogRecords,
  encodeDialogRecord,
} from '../src/data/dialogs.mjs';
import { DIALOG_TABLE, portraitRecords } from '../src/data/portraits.mjs';
import { TOPIC_TABLE, topicWords } from '../src/data/topics.mjs';
import {
  COLUMNS,
  EQUIPMENT,
  MAGIC_POINTS,
  WEAPON_DAMAGE,
  encodeStats,
  runnerRecords,
} from '../src/data/runners.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK } from '../src/constants/bits.mjs';
import {
  ARMOUR_RATING,
  EQUIPMENT_BYTES,
  WEAPON_KIND,
  WEAPON_OBJECT,
  WEAPON_RANGE,
  PORTRAIT_COLOURS_START,
} from './original-layout-constants.mjs';

// The shared writer (tools/image-content.mjs) accepts the loader's original bytes (runner
// record 80:9811, portrait bytes behind packed streams) only with the same value.
export const wordWriter = (put) => (cpu, v) => {
  put(cpu, v & BYTE_MASK);
  put(cpu + 1, (v >> BYTE_BITS) & BYTE_MASK);
};

// The dialog records back to back from 8D:80C0, their table and the zero fill. The asset
// is encoded again as dialogRecords validated it.
export function placeDialogBytes(rom, present, { dialogs }) {
  const put = sharedWriter(rom, present, 'dialog_layout_changed'),
    word = wordWriter(put);
  let at = DIALOG_DATA;
  for (const d of dialogs) {
    const { bytes } = encodeDialogRecord(d, at, new Map());
    word(DIALOG_TABLE + 2 * d.dialog, at & WORD_MASK);
    bytes.forEach((v, i) => put(at + i, v));
    at += bytes.length;
  }
  for (; at < DIALOG_END; at++) put(at, 0);
}
export const placeDialogs = (rom, present, asset) => {
  const records = dialogRecords(asset);
  placeDialogBytes(rom, present, asset);
  return records;
};

// Each portrait: the long stream pointer, then its colour words.
export function placePortraitBytes(rom, present, records) {
  const put = sharedWriter(rom, present, 'portrait_layout_changed'),
    word = wordWriter(put);
  for (const { colours, streamToken } of records) {
    const at = colours.token - PORTRAIT_COLOURS_START;
    word(at, streamToken);
    put(at + 2, streamToken >> WORD_BITS);
    colours.values.forEach((c, k) => word(colours.token + 2 * k, c));
  }
  return records;
}
export const placePortraits = (rom, present, asset) =>
  placePortraitBytes(rom, present, portraitRecords(asset));

// The topic text words from 8D:8000.
export function placeTopicBytes(rom, present, words) {
  const word = wordWriter(romWriter(rom, present, 'topic_layout_changed'));
  words.forEach((w, n) => word(TOPIC_TABLE + 2 * n, w));
  return words;
}
export const placeTopics = (rom, present, asset) =>
  placeTopicBytes(rom, present, topicWords(asset));

// The runner columns, magic points, equipment rows and the attribute records of the
// asset's runners with statistics.
export function placeRunnerBytes(rom, present, records, { runners }) {
  const put = sharedWriter(rom, present, 'runner_layout_changed'),
    word = wordWriter(put);
  records.forEach((r, n) => {
    word(COLUMNS.object + 2 * n, r.object);
    word(COLUMNS.pointer + 2 * n, r.record & WORD_MASK);
    word(COLUMNS.bank + 2 * n, r.record >> WORD_BITS);
    word(COLUMNS.portrait + 2 * n, r.portrait);
    word(COLUMNS.datajack + 2 * n, r.datajack ? WORD_MASK : 0);
    word(COLUMNS.name + 2 * n, r.name);
    put(MAGIC_POINTS + n, r.magic_points);
    const e = EQUIPMENT + EQUIPMENT_BYTES * n;
    word(e, r.armour.object);
    put(e + ARMOUR_RATING, r.armour.rating);
    word(e + WEAPON_OBJECT, r.weapon.object);
    put(e + WEAPON_KIND, r.weapon.kind);
    put(e + WEAPON_DAMAGE, r.weapon.damage);
    put(e + WEAPON_RANGE, r.weapon.range);
    if (runners[n].stats) encodeStats(runners[n].stats).forEach((v, k) => put(r.record + k, v));
  });
  return records;
}
export const placeRunners = (rom, present, asset) =>
  placeRunnerBytes(rom, present, runnerRecords(asset), asset);
