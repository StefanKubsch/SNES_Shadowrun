// The page's role toward the unchanged game worker (src/browser/game-worker.mjs) in the
// standalone host: load the game data, start a session with shared input words, and
// hand pictures, sound and saves to the host (src/game.rs). The host's display thread
// writes the pad and the pictures shown into the shared words, as start.mjs does.
import '../../src/browser/game-worker.mjs';
import { SHARED_CHEATS, SHARED_WORDS } from '../../src/browser/shared-input.mjs';
import { updateSaveDetails } from '../../src/browser/save-details.mjs';
import { PREVIEW_HEIGHT, PREVIEW_WIDTH } from '../../src/browser/save-preview.mjs';
import { recordingFileName } from './recording.mjs';
import { addLibrarySave, readLibrarySave, splitSave } from './save-library.mjs';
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
  request = null,
  starting = false,
  gameplay,
  markers = false,
  video = 'pal',
  startingFromSave = false;
async function startSession() {
  if (!loaded || !request || starting) return;
  const { id } = request;
  request = null;
  starting = true;
  startingFromSave = id !== undefined;
  try {
    let assetRequest, asset;
    do {
      assetRequest = languageAsset;
      asset = await assetRequest;
    } while (assetRequest !== languageAsset);
    const saved = startingFromSave ? readLibrarySave(host, id) : null;
    if (startingFromSave && !saved) {
      host.saveResult(-3);
      return;
    }
    started = true;
    self.onmessage({
      data: {
        command: 'start',
        shared: words,
        sram: saved?.save ?? null,
        language,
        languageAsset: asset,
        video,
        gameplay,
        markers,
        startSlot: saved ? 0 : null,
        standaloneMenus: true,
      },
    });
  } catch (error) {
    if (startingFromSave) {
      host.log(`Load game failed: ${error.message}`);
      host.saveResult(-3);
    } else host.fatal(error.message);
  } finally {
    starting = startingFromSave = false;
  }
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
      request = data;
      gameplay = { ...data.gameplay, fourSaveSlots: false };
      markers = data.markers === true;
      startSession();
      return;
    }
    if (data.command === 'load-save' && started) {
      request = data;
      startSession();
      return;
    }
    if (data.command === 'markers') markers = data.on === true;
    if (data.command === 'video') video = data.video;
    if (started || data.command !== 'video') send(data);
  },
};

// A completed in-game slot becomes its own library file, with its time and preview.
function keepSaves({ save, savePreviews, savedSlots }) {
  if (!savedSlots.length) return;
  const previews = (savePreviews ?? []).map((preview) => {
    const image = preview && host.encodePreview(PREVIEW_WIDTH, PREVIEW_HEIGHT, preview.pixels);
    return image ? { room: preview.room, image } : null;
  });
  const details = updateSaveDetails(null, save, [], new Date().toISOString(), previews, savedSlots);
  const games = splitSave(save, details, savedSlots);
  const kept = games.length > 0 && games.every(({ contents }) => addLibrarySave(host, contents));
  host.saveResult(kept ? 0 : -2);
}

// A recording export (Options > Recording). The menu holds the pictures, so the worker
// waits for them in Atomics.wait and takes no messages: the request is a host flag,
// served after each wait slice (prelude.js) and on a timer while the game runs, by the
// worker's own synchronous handler.
const RECORDING_POLL_MS = 100;
function serveRecordingRequest() {
  if (host.takeRecordingRequest()) self.onmessage({ data: { command: 'recording' } });
}
globalThis.__afterSharedWait = serveRecordingRequest;
(function pollRecordingRequest() {
  serveRecordingRequest();
  setTimeout(pollRecordingRequest, RECORDING_POLL_MS);
})();

// A game fault, reported once its recording is kept (or could not be).
const FAULT_RECORDING_WAIT_MS = 3000;
let fault = null,
  faultReported = false;
function reportFault(path) {
  if (faultReported) return;
  faultReported = true;
  host.fatal(path ? `${fault}\n\nThe session recording was saved to ${path}` : fault);
}

globalThis.__onPost = (message) => {
  if (message.frame) {
    host.frame(
      message.pixels ?? null,
      message.audio,
      message.effects,
      message.glove === true,
      message.music ? JSON.stringify(message.music) : undefined,
      message.debugRoomAvailable === true,
    );
    return;
  }
  if (message.content) {
    loaded = true;
    startSession();
    return;
  }
  if (message.ready) {
    if (startingFromSave) host.saveResult(-4);
    host.log('Game started.');
    return;
  }
  // The new SRAM after a save (the ready message's save is only its hash).
  if (message.save instanceof Uint8Array) {
    keepSaves(message);
    return;
  }
  // The recording, for the export dialog (Options > Recording) or, after a fault,
  // kept in the data folder before the program reports the fault.
  if (typeof message.recording === 'string') {
    if (fault === null) host.recordingReady(message.recording);
    else reportFault(host.keepRecording(recordingFileName(), message.recording));
    return;
  }
  if (message.savedSlot === -1) {
    host.saveResult(-1);
    return;
  }
  if (typeof message.debugRoom === 'boolean') {
    host.debugRoomResult(message.debugRoom);
    return;
  }
  if (message.contentError !== undefined) host.fatal(String(message.contentError));
  else if (message.error !== undefined && fault === null) {
    // The stopped worker still holds the recording up to the fault (as on the page).
    fault = String(message.error);
    if (!started) reportFault(null);
    else {
      send({ command: 'recording' });
      setTimeout(() => reportFault(null), FAULT_RECORDING_WAIT_MS);
    }
  }
};

send({ command: 'load', gzipBmp: false });
