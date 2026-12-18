import {
  SAVED_BYTES,
  SLOT_OFFSETS_FOUR,
  SRAM_SIZE,
  readSaveSettings,
  settingsValid,
  storeSettingsChecksum,
  writeSaveSettings,
} from '../../src/storage/srm.mjs';
import { describeSaveSlots, parseSaveDetails } from '../../src/browser/save-details.mjs';
import { parseSaveBundle, stringifySaveBundle } from '../../src/browser/save-bundle.mjs';

export const LEGACY_SAVE_PREFIX = '0000000000000-';

// Each library file is a portable bundle with one save in the first SRAM slot.
export function splitSave(sram, details = [], selectedSlots = null) {
  return describeSaveSlots(sram, details).flatMap((detail, slot) => {
    if (!detail || (selectedSlots && !selectedSlots.includes(slot))) return [];
    const save = new Uint8Array(SRAM_SIZE);
    const offset = SLOT_OFFSETS_FOUR[slot];
    save.set(sram.subarray(offset, offset + SAVED_BYTES));
    if (settingsValid(sram)) {
      writeSaveSettings(save, readSaveSettings(sram));
      storeSettingsChecksum(save);
    }
    return [{ slot, contents: stringifySaveBundle(save, [detail]) }];
  });
}

export function readLibrarySave(host, id) {
  const contents = host.readSaveFile(id);
  if (typeof contents !== 'string') return null;
  try {
    const { save, details } = parseSaveBundle(contents);
    const [detail, ...others] = describeSaveSlots(save, details);
    return detail && save.length === SRAM_SIZE && others.every((slot) => !slot)
      ? { save, detail }
      : null;
  } catch {
    return null;
  }
}

let lastStamp = 0;
export function addLibrarySave(host, contents) {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  const suffix = Array.from(crypto.getRandomValues(new Uint32Array(2)), (word) =>
    word.toString(16).padStart(8, '0'),
  ).join('');
  return host.writeSaveFile(`${lastStamp}-${suffix}`, contents);
}

export function migrateLegacySaves(host) {
  const stored = host.readSave();
  if (!(stored instanceof ArrayBuffer)) return stored == null;
  const files = host.listSaveFiles();
  if (!files) return false;
  const existing = new Set(files);
  const details = parseSaveDetails(host.readSaveDetails() ?? '[]');
  let ok = true;
  for (const { slot, contents } of splitSave(new Uint8Array(stored), details)) {
    const id = LEGACY_SAVE_PREFIX + (slot + 1);
    if (!existing.has(id) && !host.writeSaveFile(id, contents)) ok = false;
  }
  return ok;
}
