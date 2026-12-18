// Keep the most recent unobstructed game picture in the current room. The
// worker samples before markers and transfers; no game or device state changes.
import { roomTransitionState } from '../state/room-transition.mjs';
import { windowManagerState } from '../state/windows.mjs';
import { gloveState } from '../state/glove.mjs';
import { WORD_SIGN } from '../constants/bits.mjs';
import { SCREEN_WIDTH, SCREEN_HEIGHT, RGBA_BYTES } from '../constants/ppu.mjs';
import { saveAnywhereReachable } from '../game/save-anywhere.mjs';

const PREVIEW_SCALE = 2;
// The bed briefly enters another room before restoring the saved room. Retain
// both recent views by room header. Multiple entrance entries share one header.
const CACHED_ROOMS = 2;
export const PREVIEW_WIDTH = SCREEN_WIDTH / PREVIEW_SCALE,
  PREVIEW_HEIGHT = SCREEN_HEIGHT / PREVIEW_SCALE;
export const previewRoomKeys = (content) => content.roomData.entries.map((entry) => entry.room);

export class SavePreview {
  constructor(roomKeys = null) {
    this.room = null;
    this.rooms = new Map();
    this.roomKeys = roomKeys;
    // The room key sampled from the current picture (undefined after a change).
    this.sampled = undefined;
  }

  key(room) {
    return this.roomKeys ? (this.roomKeys[room] ?? null) : room;
  }

  // changed: the picture differs from the one observed before. An unchanged picture is
  // not sampled again for the room it was last sampled for.
  observe(game, pixels, changed = true) {
    const wram = game.memory.wram,
      room = roomTransitionState(wram).room,
      key = this.key(room);
    this.room = room;
    if (changed) this.sampled = undefined;
    // Window release leaves a negative last index when no windows remain.
    // Keep the earlier room view throughout bed menus and dialogs.
    if (
      key === null ||
      !saveAnywhereReachable(game) ||
      !(windowManagerState(wram).lastIndex & WORD_SIGN) ||
      gloveState(wram).kind
    )
      return;
    if (key === this.sampled) return;
    this.sampled = key;
    let sample = this.rooms.get(key);
    if (!sample) sample = new Uint8ClampedArray(PREVIEW_WIDTH * PREVIEW_HEIGHT * RGBA_BYTES);
    this.rooms.delete(key);
    this.rooms.set(key, sample);
    if (this.rooms.size > CACHED_ROOMS) this.rooms.delete(this.rooms.keys().next().value);
    for (let y = 0; y < PREVIEW_HEIGHT; y++)
      for (let x = 0; x < PREVIEW_WIDTH; x++) {
        const from = (y * PREVIEW_SCALE * SCREEN_WIDTH + x * PREVIEW_SCALE) * RGBA_BYTES,
          to = (y * PREVIEW_WIDTH + x) * RGBA_BYTES;
        for (let channel = 0; channel < RGBA_BYTES; channel++)
          sample[to + channel] = pixels[from + channel];
      }
  }

  take(room = this.room) {
    const sample = this.rooms.get(this.key(room));
    return sample ? { room, pixels: sample.slice() } : null;
  }
}

// Called only on save notifications, outside the frame rendering path.
export function encodeSavePreview(preview, document) {
  if (
    !preview ||
    !(preview.pixels instanceof Uint8ClampedArray) ||
    preview.pixels.length !== PREVIEW_WIDTH * PREVIEW_HEIGHT * RGBA_BYTES
  )
    return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = PREVIEW_WIDTH;
    canvas.height = PREVIEW_HEIGHT;
    canvas
      .getContext('2d')
      .putImageData(new ImageData(preview.pixels, PREVIEW_WIDTH, PREVIEW_HEIGHT), 0, 0);
    return { room: preview.room, image: canvas.toDataURL('image/png') };
  } catch {
    return null;
  }
}
