// Dialog records (docs/ROM-FREE.md, step 2). 80:936C (proof/replay/
// native-dialog.mjs) takes the word at 80:94F7 + 2 n for dialog n, the record
// address in bank 8D ([11]); 80:9178 (proof/replay/native-dialog-text.mjs)
// looks up the text for a key. A record:
// - +0 the long pointer of the portrait record (src/data/portraits.mjs);
// - +3 a flag byte to $01BA: bits 0-6 the music (index into 80:94E8, 0
//   keeps the music), bit 7 mirrors the second portrait (80:905E);
// - from +4 entries up to the byte F8: key (FF greeting, FE talk, FD the
//   fallback 9178 takes when no entry matches, else the topic number), a
//   length byte (9178 skips key + 1 + length), a flag byte (bits 0-3 the
//   count of topic numbers 80:908C adds to the list 7E:3CA3, bit 7 an
//   action), the topic numbers, with bit 7 the action word (the script
//   80:91CA appends through C34A and visits) and the text word (bit 15
//   selects bank 9E, src/data/texts.mjs).
// The table has 139 words (src/data/portraits.mjs). The 139 records lie back
// to back from 8D:80C0 to the room table 8D:929D; every length byte equals
// the entry's size and all texts are text starts. Only the table names the
// records, so the loader lays them out again in the stored order and
// writes the table; a layout past 8D:929D is refused
// (dialog_layout_changed), a shorter one is filled with 00.
// Native form assets/vm-dialogs.json: per record in address order the
// dialog number, portrait, music, mirror and the entries.
import { VmFault } from '../vm/memory.mjs';
import { DIALOG_TABLE, DIALOGS } from './portraits.mjs';
import { romAddress, textPointerWord } from './rom-bytes.mjs';
import { BYTE_MASK, BYTE_BITS, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

export const DIALOG_DATA = 0x8d80c0,
  DIALOG_END = 0x8d929d;
export const KEYS = { 0xff: 'greeting', 0xfe: 'talk', 0xfd: 'fallback' };
// Record: long portrait pointer, flags (music in bits 0-6, bit 7 mirror),
// entries up to an F8 byte. Entry: key, length, flag (topic count in bits 0-3,
// bit 7 script word present), topics, the script word, the text pointer.
export const RECORD_FLAGS = 3,
  RECORD_END = 0xf8,
  MUSIC_MASK = 0x7f,
  MIRROR = 0x80,
  ENTRY_LENGTH = 1,
  ENTRY_TOPICS = 3,
  TOPIC_COUNT_MASK = 0x0f,
  FLAG_SCRIPT = 0x80;
// Number keys below the record end byte; F8 and up are the end and named keys.
const KEY_MAX = RECORD_END - 1;

const KEY_BYTES = Object.fromEntries(Object.entries(KEYS).map(([b, name]) => [name, +b]));
const byte = (v, max, at) => {
  if (!Number.isInteger(v) || v < 0 || v > max) throw new VmFault('dialog_value_required', at);
  return v;
};
export function encodeDialogRecord(d, at, portraitIndex) {
  const portrait = romAddress(d?.portrait);
  if (portrait === null || !Array.isArray(d.entries) || typeof d.mirror !== 'boolean')
    throw new VmFault('dialog_value_required', at);
  const out = [
    portrait & BYTE_MASK,
    (portrait >> BYTE_BITS) & BYTE_MASK,
    portrait >> WORD_BITS,
    byte(d.music, MUSIC_MASK, at) | (d.mirror ? MIRROR : 0),
  ];
  const entries = [];
  for (const e of d.entries) {
    const key = typeof e?.key === 'string' ? KEY_BYTES[e.key] : byte(e?.key, KEY_MAX, at);
    const t = /^(9D|9E):([89A-F][0-9A-F]{3})$/.exec(e?.text ?? '');
    if (key === undefined || !t || !Array.isArray(e.topics) || e.topics.length > TOPIC_COUNT_MASK)
      throw new VmFault('dialog_value_required', at);
    const text = textPointerWord(t[1], t[2]);
    const body = [...e.topics.map((v) => byte(v, BYTE_MASK, at))];
    if (e.script !== undefined)
      body.push(byte(e.script, WORD_MASK, at) & BYTE_MASK, e.script >> BYTE_BITS);
    body.push(text & BYTE_MASK, text >> BYTE_BITS);
    entries.push({ key: e.key, topics: e.topics, script: e.script ?? null, text });
    // The length byte counts from itself: length and flag bytes plus the body.
    out.push(
      key,
      body.length + ENTRY_TOPICS - ENTRY_LENGTH,
      e.topics.length | (e.script !== undefined ? FLAG_SCRIPT : 0),
      ...body,
    );
  }
  out.push(RECORD_END);
  return {
    bytes: out,
    record: { portrait: portraitIndex.get(d.portrait), music: d.music, mirror: d.mirror, entries },
  };
}

// Validates the layout from 8D:80C0 and returns the records by dialog number; only
// tools write the table and the bytes (tools/image-dialogs.mjs).
export function dialogRecords({ dialogs }, portraits = []) {
  if (
    dialogs?.length !== DIALOGS ||
    new Set(dialogs.map((d) => d?.dialog)).size !== DIALOGS ||
    dialogs.some((d) => !Number.isInteger(d?.dialog) || d.dialog < 0 || d.dialog >= DIALOGS)
  )
    throw new VmFault('dialog_layout_changed', DIALOG_TABLE);
  const portraitIndex = new Map(portraits.map((row, index) => [row.address, index])),
    records = [];
  let at = DIALOG_DATA;
  for (const d of dialogs) {
    const { bytes, record } = encodeDialogRecord(d, at, portraitIndex);
    records[d.dialog] = record;
    if (at + bytes.length > DIALOG_END) throw new VmFault('dialog_layout_changed', at);
    at += bytes.length;
  }
  return records;
}
