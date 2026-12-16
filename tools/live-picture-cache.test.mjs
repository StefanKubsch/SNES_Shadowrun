// LiveGame keeps an unchanged picture instead of drawing it again (block 411). Every
// picture it hands out must equal a fresh drawing of the same moment. By default each
// is a new buffer; with sharedPictures (the worker, block 424) it is the kept picture,
// and changed tells whether it was drawn since the last frame, so that the worker
// sends only changed pictures to the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { renderFrame } from '../src/video/frame-renderer.mjs';
import { counterBytes } from '../src/platform/devices.mjs';

// Logo, intro and title without input: still and moving pictures.
const NMIS = 1200;
// Every this many steps the shared run also calls render() between two frames.
const RENDER_EVERY = 7;

test('cached pictures equal fresh drawings and are new buffers', () => {
  let unchanged = 0,
    changed = 0,
    previous = null;
  const game = new LiveGame(cartridge, {
    pad: () => 0,
    counter: counterBytes(12345),
    onFrame: ({ nmi, pixels }, picture) => {
      const fresh = renderFrame(picture.describe()),
        bytes = Buffer.from(pixels.buffer);
      assert.ok(bytes.equals(Buffer.from(fresh.buffer)), `NMI ${nmi}`);
      assert.notEqual(pixels.buffer, previous?.buffer, `NMI ${nmi}: buffer reused`);
      if (previous && bytes.equals(Buffer.from(previous.buffer))) unchanged++;
      else changed++;
      previous = pixels;
    },
  });
  while (game.nmis < NMIS) game.step();
  assert.ok(Buffer.from(game.render().buffer).equals(Buffer.from(previous.buffer)));
  assert.ok(unchanged > 500 && changed > 100, `${unchanged} unchanged, ${changed} changed`);
});

test('shared pictures report whether they changed since the last frame', () => {
  let kept = 0,
    sent = null;
  const game = new LiveGame(cartridge, {
    pad: () => 0,
    counter: counterBytes(12345),
    sharedPictures: true,
    onFrame: ({ nmi, pixels, changed }, picture) => {
      const fresh = Buffer.from(renderFrame(picture.describe()).buffer);
      assert.ok(Buffer.from(pixels.buffer).equals(fresh), `NMI ${nmi}`);
      // What the page shows: the last picture sent.
      if (changed) sent = Buffer.from(pixels);
      else kept++;
      assert.ok(sent?.equals(fresh), `NMI ${nmi}: the page would show a stale picture`);
    },
  });
  for (let n = 0; game.nmis < NMIS; n++) {
    game.step();
    if (n % RENDER_EVERY === 0) game.render();
  }
  assert.ok(kept > 500, `${kept} pictures kept`);
});
