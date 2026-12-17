// The picture output of the standalone host: the unchanged CRT filter
// (src/crt/crt.mjs) on the WebGL 2 subset of js/webgl2.mjs, set up as the page does
// (start.mjs): PAL source, Sony PVM-20M2E monitor, the tube on by default with the
// page's preset. There is no bezel yet, so the tube shows the largest picture, as the
// page does without its bezel (showCrt). F9 toggles the tube (host).
import { createCrt } from '../../src/crt/crt.mjs';
import { DEFAULT_CONTROLS } from '../../src/crt/controls.mjs';
import { SNES_PAL_RGB, SONY_PVM_20M2E } from '../../src/crt/profiles.mjs';
import { createCanvas, resizeCanvas } from './webgl2.mjs';

// Preset of start.mjs: V.SIZE 110 % narrows the PAL borders above and below.
const PRESET_VERTICAL_SIZE = 1.1;
const SIZE_CONTROLS = ['horizontalSize', 'verticalSize'];

const canvas = createCanvas();
const crt = createCrt(canvas, {
  source: SNES_PAL_RGB,
  reference: SNES_PAL_RGB,
  monitor: SONY_PVM_20M2E,
  enabled: true,
  controls: { ...DEFAULT_CONTROLS, verticalSize: PRESET_VERTICAL_SIZE },
});
const preferred = { ...crt.controls };

// start.mjs showCrt without a bezel: the tube takes the largest sizes.
function showCrt() {
  const sizes = {};
  for (const name of SIZE_CONTROLS) {
    const size = crt.enabled ? crt.limits[name][1] : preferred[name];
    if (crt.controls[name] !== size) sizes[name] = size;
  }
  if (Object.keys(sizes).length) crt.setControls(sizes);
}
showCrt();

globalThis.__display = {
  available: crt.available,
  // One game picture (RGBA, 256 x 224); unchanged pictures cost nothing.
  draw(pixels) {
    crt.draw(pixels);
  },
  // Width over height of the output, which the host fits into the window.
  aspect: () => crt.layout.aspect,
  // The canvas box in window pixels from the window's top left.
  resize(left, top, width, height) {
    resizeCanvas(canvas, left, top, width, height);
  },
  toggle() {
    crt.setEnabled(!crt.enabled);
    showCrt();
  },
  // The source pixel under a window pixel, packed as y * 65536 + x, or -1 outside.
  toSource(x, y) {
    const point = crt.toSource(x, y),
      px = Math.floor(point.x),
      py = Math.floor(point.y);
    if (!(px >= 0 && py >= 0 && px < SNES_PAL_RGB.width && py < SNES_PAL_RGB.height)) return -1;
    return py * 65536 + px;
  },
};
