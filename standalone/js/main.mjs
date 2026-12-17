// The page's role toward the unchanged game worker (src/browser/game-worker.mjs) in the
// standalone host: load the game data, start a session with shared input words, and
// hand pictures, sound and saves to the host (src/game.rs). The host's display thread
// writes the pad and the pictures shown into the shared words, as start.mjs does.
import '../../src/browser/game-worker.mjs';
import { SHARED_CHEATS, SHARED_WORDS } from '../../src/browser/shared-input.mjs';
import { mergeSave } from '../../src/browser/save-file.mjs';
import { parseSaveDetails, updateSaveDetails } from '../../src/browser/save-details.mjs';
import { PREVIEW_HEIGHT, PREVIEW_WIDTH } from '../../src/browser/save-preview.mjs';
import { ENGLISH, LANGUAGES, loadLanguageAsset } from '../../src/data/language.mjs';
import { cheatMask } from '../../src/game/cheat-settings.mjs';

const host = globalThis.__host;
const words = new SharedArrayBuffer(SHARED_WORDS * Int32Array.BYTES_PER_ELEMENT);
globalThis.__sharedWords = words;
host.bindShared(words);

// A message to the worker, delivered later as the browser would.
const send = (data) => setTimeout(() => self.onmessage({ data }), 0);

// Page commands from the display thread (js/display.mjs), such as the 50/60 Hz switch.
// Before the session starts, the picture rate is kept for the start message. The
// session starts once the data has loaded and the start screen's Start was chosen
// (begin, with the gameplay choices), as the page's Start Game button does.
// The text language (display.mjs) and its asset (null for English, the cartridge's own).
const readAsset = async (name) => {
  const response = await fetch(new URL(`../../assets/${name}`, import.meta.url));
  if (!response.ok) throw Error(`Game data missing: ${name}`);
  return new Uint8Array(await response.arrayBuffer());
};
let language = ENGLISH,
  languageAsset = Promise.resolve(null);
let started = false,
  loaded = false,
  begun = false,
  gameplay,
  video = 'pal',
  save = null,
  saveWritable = true;
async function startSession() {
  if (started || !loaded || !begun) return;
  started = true;
  const code = language;
  const stored = host.readSave();
  saveWritable = typeof stored !== 'string';
  save = stored instanceof ArrayBuffer ? new Uint8Array(stored) : null;
  send({
    command: 'start',
    shared: words,
    sram: save,
    language: code,
    languageAsset: await languageAsset,
    video,
    gameplay,
  });
}
// A language switch: before the start it is kept for the start message; in a running
// game the worker switches at its next pad read, as on the page.
function switchLanguage(code) {
  if (!LANGUAGES.includes(code)) return;
  language = code;
  languageAsset = code === ENGLISH ? Promise.resolve(null) : loadLanguageAsset(readAsset, code);
  if (started)
    languageAsset.then(
      (asset) => language === code && send({ command: 'language', language: code, asset }),
      (error) => host.log(`Language ${code} failed: ${error.message}`),
    );
}
globalThis.__game = {
  command(json) {
    const data = JSON.parse(json);
    if (data.command === 'cheats') {
      Atomics.store(new Int32Array(words), SHARED_CHEATS, cheatMask(data.mask));
      return;
    }
    if (data.command === 'language') {
      switchLanguage(data.language);
      return;
    }
    if (data.command === 'begin') {
      begun = true;
      gameplay = data.gameplay;
      startSession();
      return;
    }
    if (data.command === 'video') video = data.video;
    if (started || data.command !== 'video') send(data);
  },
};

// The page's slot details beside the save (save-details.mjs, as start.mjs keeps
// them): each saved slot's time and preview, bound to its exact slot bytes.
// The previews are PNG data URLs, encoded by the host.
function keepSaveDetails(previous, { savePreviews, savedSlots }) {
  const previews = (savePreviews ?? []).map((preview) => {
    const image = preview && host.encodePreview(PREVIEW_WIDTH, PREVIEW_HEIGHT, preview.pixels);
    return image ? { room: preview.room, image } : null;
  });
  const details = updateSaveDetails(
    previous,
    save,
    parseSaveDetails(host.readSaveDetails() ?? '[]'),
    new Date().toISOString(),
    previews,
    savedSlots ?? [],
  );
  host.writeSaveDetails(JSON.stringify(details));
}

globalThis.__onPost = (message) => {
  if (message.frame) {
    host.frame(
      message.pixels ?? null,
      message.audio,
      message.effects,
      message.glove === true,
      message.music ? JSON.stringify(message.music) : undefined,
    );
    return;
  }
  if (message.content) {
    loaded = true;
    startSession();
    return;
  }
  if (message.ready) {
    host.log('Game started.');
    return;
  }
  // The new SRAM after a save (the ready message's save is only its hash).
  if (message.save instanceof Uint8Array) {
    const previous = save;
    save = mergeSave(save, message.save);
    const kept = saveWritable && host.writeSave(save);
    if (kept) keepSaveDetails(previous, message);
    host.saveResult(kept ? (message.savedSlots[0] ?? 4) : -2);
    return;
  }
  if (message.savedSlot === -1) {
    host.saveResult(-1);
    return;
  }
  if (message.contentError !== undefined || message.error !== undefined)
    host.fatal(String(message.contentError ?? message.error));
};

send({ command: 'load', gzipBmp: false });
