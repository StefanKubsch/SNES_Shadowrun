// Independent window, text and menu storage for the normal live loop.
// Shared lists keep their status/karma/item/spell aliases. The mask storage span
// ends at the camera row buffers; this describes byte ownership, not a new text limit.
// Direct page workspace, saved topics/flags and frontend layer aliases stay with
// their existing owners. Out-of-span accesses use the shared byte boundary.
import { STATE_LAYOUT } from './state-layout.mjs';
import {
  DIALOG_RECORD_FLAGS,
  ITEM_MENU_ACTORS,
  ITEM_MENU_COUNTS,
  MEMBER_MENU_NAMES,
  SPELL_MENU_SPELL_NAMES,
  SPELL_CHOICE_HEADER,
  TIMER_FRAMES,
} from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';
import { indexedField } from './named-fields.mjs';

const field = (count = 1, bytes = 2) => Object.freeze({ count, bytes });
export const WINDOW_TEXT_FIELDS = Object.freeze({
  firstWindow: field(),
  lastWindow: field(),
  nextTile: field(),
  loadedStyle: field(),
  mapSource: field(),
  mapSourceBank: field(),
  bitsRemaining: field(),
  bitBuffer: field(),
  // The text style word (DP AE) and the decoder's character pair (DP D2) keep frame
  // state while a text is drawn over several frames (scratch probe, step 268); the
  // shot, velocity and window drawing services use them within a frame.
  textStyle: field(),
  textCharacter: field(),
  // The action menu's window (DP 68) stays open over frames (scratch probe, step 269);
  // the scene builder and the sprite pass use the word within a frame.
  actionWindow: field(),
  // The text drawing's line pixels (DP A8) and pending bytes (DP AB) keep frame state
  // while a text is drawn over several frames (step 270); the object services' sign
  // words use them within a frame (object-work.mjs, objectWorkField).
  textLinePixels: field(),
  textPendingBytes: field(),
  tileUpload: field(),
  mapUpload: field(),
  bufferUpload: field(),
  bufferReadback: field(),
  tileAddress: field(),
  tileBytes: field(),
  bufferAddress: field(),
  bufferBytes: field(),
  noticeEffectFrames: field(),
  gloveNameWindow: field(),
  mainWindow: field(),
  dialogWindow: field(),
  dialogEnd: field(),
  pageStart: field(),
  selection: field(),
  column: field(),
  row: field(),
  drawRow: field(),
  rowsRemaining: field(),
  repeatCounter: field(),
  navigationInput: field(),
  showNumbers: field(),
  hotkeys: field(),
  memberPortrait: field(),
  memberDatajack: field(),
  portraitRedraw: field(),
  memberNumber: field(),
  memberObject: field(),
  memberCount: field(),
  memberIndex: field(),
  memberActive: field(),
  itemsAtOnce: field(),
  itemClass: field(),
  spellRunsScript: field(),
  portraitRequest: field(),
  portraitPaletteStart: field(),
  dialogFlags: field(),
  active: field(16, 2),
  mapOffsets: field(16, 2),
  columns: field(16, 2),
  rows: field(16, 2),
  tileStarts: field(16, 2),
  tileInitial: field(16, 2),
  tileCounts: field(16, 2),
  cursorTiles: field(16, 2),
  cursorPixels: field(16, 2),
  leftPixels: field(16, 2),
  widthPixels: field(16, 2),
  styles: field(16, 2),
  reserved2160: field(16, 2),
  attributes: field(16, 2),
  text: field(0x200, 1),
  map: field(0x740 / 2, 2),
  mask: field(0x200, 1),
  noticeWindows: field(4, 2),
  noticeFrames: field(4, 2),
  listNames: field((ITEM_MENU_ACTORS - MEMBER_MENU_NAMES) / 2, 2),
  listIndices: field((ITEM_MENU_COUNTS - ITEM_MENU_ACTORS) / 2, 2),
  listValues: field((SPELL_MENU_SPELL_NAMES - ITEM_MENU_COUNTS) / 2, 2),
  spellNames: field(7, 2),
  portraitHdma: field(13, 1),
  menuWindows: field(4, 2),
  actionNames: field(12, 2),
  actionHotkeys: field(11, 2),
  actionFlags: field(8, 2),
  dialogHdma: field(16, 1),
  topicChoices: field((DIALOG_RECORD_FLAGS - 0x154) / 2),
  spellChoices: field((TIMER_FRAMES - SPELL_CHOICE_HEADER) / 2),
});
const owner = workOwner(WINDOW_TEXT_FIELDS, STATE_LAYOUT.windowsText);
export const windowsText = owner.table,
  detachWindowsText = owner.detach,
  windowTextByte = owner.byte,
  setWindowTextByte = owner.setByte;

// The window map word at a byte offset into the map, cached per store. An odd offset
// or one past the map stops the task.
const mapFields = new WeakMap();
export function windowMapField(wram, offset) {
  let cells = mapFields.get(wram);
  if (!cells) mapFields.set(wram, (cells = new Map()));
  let field = cells.get(offset);
  if (!field) {
    field = indexedField(wram, WINDOW_TEXT_FIELDS, windowsText, 'map', offset / 2);
    cells.set(offset, field);
  }
  return field;
}
