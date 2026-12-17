// The page's role toward the unchanged game worker (src/browser/game-worker.mjs) in the
// standalone host: load the game data, start a session with shared input words, and
// hand pictures, sound and saves to the host (src/game.rs). The host's display thread
// writes the pad and the pictures shown into the shared words, as start.mjs does.
import '../../src/browser/game-worker.mjs';
import { SHARED_WORDS } from '../../src/browser/shared-input.mjs';
import { ENGLISH } from '../../src/data/language.mjs';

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
let started = false,
  loaded = false,
  begun = false,
  gameplay,
  video = 'pal';
function startSession() {
  if (started || !loaded || !begun) return;
  started = true;
  send({
    command: 'start',
    shared: words,
    sram: host.readSave() ?? null,
    language: ENGLISH,
    video,
    gameplay,
  });
}
globalThis.__game = {
  command(json) {
    const data = JSON.parse(json);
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
    host.writeSave(message.save);
    return;
  }
  if (message.contentError !== undefined || message.error !== undefined)
    host.fatal(String(message.contentError ?? message.error));
};

send({ command: 'load', gzipBmp: false });
