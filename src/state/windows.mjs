import { argumentWord } from './object-work.mjs';
import { BYTE_BITS } from '../constants/bits.mjs';
// Named window records over the independent window owner. Handles remain opaque
// even byte offsets of the sixteen window rows; another handle stops the task.
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { ownedField, indexedField } from './named-fields.mjs';
const games = new WeakMap();
export function windowState(wram, handle) {
  let windows = games.get(wram);
  if (!windows) games.set(wram, (windows = new Map()));
  let window = windows.get(handle);
  if (window) return window;
  const fields = {
    active: 'active',
    mapOffset: 'mapOffsets',
    columns: 'columns',
    rows: 'rows',
    firstTile: 'tileStarts',
    initialTile: 'tileInitial',
    tileCount: 'tileCounts',
    cursorTile: 'cursorTiles',
    cursorPixel: 'cursorPixels',
    leftPixel: 'leftPixels',
    widthPixels: 'widthPixels',
    style: 'styles',
    attributes: 'attributes',
    unidentified: 'reserved2160',
  };
  window = Object.defineProperties(
    { handle },
    Object.fromEntries(
      Object.entries(fields).map(([name, field]) => [
        name,
        indexedField(wram, WINDOW_TEXT_FIELDS, windowsText, field, handle / 2),
      ]),
    ),
  );
  windows.set(handle, window);
  return window;
}

const managers = new WeakMap();
export function windowManagerState(wram) {
  let state = managers.get(wram);
  if (state) return state;
  const field = (name) => ownedField(wram, windowsText, name),
    // The caller arguments by position (window and menu views keep them non-enumerable).
    argument = (position) => ({ ...argumentWord(wram, position), enumerable: false }),
    fields = {
      firstIndex: 'firstWindow',
      lastIndex: 'lastWindow',
      nextTile: 'nextTile',
      loadedStyle: 'loadedStyle',
      tileUploadAddress: 'tileAddress',
      tileUploadBytes: 'tileBytes',
      tileUploadRequest: 'tileUpload',
      mapUploadRequest: 'mapUpload',
    };
  state = Object.defineProperties(
    {
      opening: Object.defineProperties(
        {},
        {
          left: argument(0),
          top: argument(1),
          columns: argument(2),
          rows: argument(3),
          attributes: argument(4),
        },
      ),
    },
    Object.fromEntries(Object.entries(fields).map(([name, owner]) => [name, field(owner)])),
  );
  Object.defineProperties(state, {
    windowArgument: argument(0),
    valueArgument: argument(1),
    cursorRowArgument: argument(2),
  });
  const bytes = new Map(),
    byte = (index) => {
      let access = bytes.get(index);
      if (!access) {
        access = indexedField(wram, WINDOW_TEXT_FIELDS, windowsText, 'text', index);
        bytes.set(index, access);
      }
      return access;
    };
  state.readTextByte = (index) => byte(index).get();
  state.writeTextByte = (index, value) => byte(index).set(value);
  state.writeTextWord = (index, value) => {
    byte(index).set(value);
    byte(index + 1).set(value >>> BYTE_BITS);
  };
  managers.set(wram, state);
  return state;
}
