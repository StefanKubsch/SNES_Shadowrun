// The start screen of the standalone host, as the page's (src/browser/start-screen.mjs,
// docs/START-SCREEN.md) shows it inside the monitor: a 256 x 224 overlay drawn before
// the game's first picture and processed by the CRT filter (crt.setOverlay). User
// decision 2026-12-17: in the game's original pixel style, so the supplied logo with
// the "Enhanced" subtitle sits above a game window (js/menu.mjs) with the entries in
// the game font. The game session starts when Start is chosen; until its first picture
// a loading line replaces the entries.
import { pixelAspect } from '../../src/crt/geometry.mjs';
import { RGBA_BYTES, SCREEN_HEIGHT, SCREEN_WIDTH } from '../../src/constants/ppu.mjs';
import {
  ACTIVE,
  BRIGHT,
  FRAME,
  MUTED,
  PADDING,
  PHOSPHOR,
  ROW,
  drawWindow,
  fillRect,
} from './menu.mjs';

// The page's logo area in game pixels: at most LOGO_MAX_WIDTH x LOGO_MAX_HEIGHT from
// LOGO_TOP (start-screen.mjs).
const LOGO_MAX_HEIGHT = 106,
  LOGO_MAX_WIDTH = 216,
  LOGO_TOP = 18,
  // Text title without the logo.
  TITLE_Y = 70;
// The window's top and its smallest inner width.
const WINDOW_TOP = 142,
  MIN_INNER = 96;
const OPAQUE = 255;

// Scales straight-alpha RGBA down to a fractional size by area averaging
// (premultiplied, so transparent edges keep no dark fringe) and lays it over black.
function scaleOverBlack(image, width, height) {
  const out = new Float64Array(width * height * 3);
  const sx = image.width / width,
    sy = image.height / height;
  for (let y = 0; y < height; y++) {
    const y0 = y * sy,
      y1 = y0 + sy;
    for (let x = 0; x < width; x++) {
      const x0 = x * sx,
        x1 = x0 + sx;
      let r = 0,
        g = 0,
        b = 0;
      for (let py = Math.floor(y0); py < Math.min(Math.ceil(y1), image.height); py++) {
        const wy = Math.min(py + 1, y1) - Math.max(py, y0);
        for (let px = Math.floor(x0); px < Math.min(Math.ceil(x1), image.width); px++) {
          const w = wy * (Math.min(px + 1, x1) - Math.max(px, x0)),
            at = (py * image.width + px) * RGBA_BYTES,
            a = (image.pixels[at + 3] / OPAQUE) * w;
          r += image.pixels[at] * a;
          g += image.pixels[at + 1] * a;
          b += image.pixels[at + 2] * a;
        }
      }
      const area = sx * sy,
        at = (y * width + x) * 3;
      out[at] = r / area;
      out[at + 1] = g / area;
      out[at + 2] = b / area;
    }
  }
  return out;
}

export class StartScreen {
  // crt: the CRT filter; font: pixel-font.mjs; logo: { width, height, pixels } or
  // null; text(key) supplies the labels, and actions supplies the entry callbacks.
  constructor(crt, font, logo, text, actions) {
    this.crt = crt;
    this.font = font;
    this.logo = logo;
    this.text = text;
    this.continueEntry = { key: 'resume', activate: actions.resume };
    this.entries = [
      { key: 'start', activate: actions.start },
      { key: 'load', activate: actions.load },
      { key: 'menu', activate: actions.menu },
      { key: 'handbook', activate: actions.handbook },
      { key: 'about', activate: actions.about },
      { key: 'quit', activate: actions.quit },
    ];
    this.index = 0;
    // idle (takes the input), starting (waits for the first picture), running.
    this.state = 'idle';
    this.rows = null;
    this.scaled = null;
    // The overlay draws over a black source until the game's first picture.
    const black = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT * RGBA_BYTES);
    for (let i = 3; i < black.length; i += RGBA_BYTES) black[i] = OPAQUE;
    crt.draw(black);
    this.refresh();
  }
  get active() {
    return this.state === 'idle';
  }
  setContinue(available) {
    if (available === (this.entries[0] === this.continueEntry)) return;
    if (available) {
      this.entries.unshift(this.continueEntry);
      this.index = 0;
    } else {
      this.entries.shift();
      this.index = Math.max(0, this.index - 1);
    }
    this.refresh();
  }
  // The game's first picture ends the start screen.
  picture() {
    if (this.state === 'running') return;
    this.state = 'running';
    this.crt.setOverlay(null);
  }
  // Actions of js/menu.mjs: up, down, accept; back does nothing here (user, 2026-12-17).
  action(name) {
    if (!this.active) return;
    const count = this.entries.length;
    if (name === 'up') this.index = (this.index + count - 1) % count;
    else if (name === 'down') this.index = (this.index + 1) % count;
    else if (name === 'accept') this.entries[this.index].activate();
    this.refresh();
  }
  // The mouse at a source pixel (fractional): hover chooses, a click accepts.
  pointer(x, y, click) {
    if (!this.active || !this.rows) return;
    const { left, right, top } = this.rows;
    if (!(x >= left && x < right && y >= top && y < top + this.entries.length * ROW)) return;
    const index = Math.floor((y - top) / ROW);
    if (index !== this.index) {
      this.index = index;
      this.refresh();
    }
    if (click) this.action('accept');
  }
  // Begins the start: the entries give way to the loading line.
  starting() {
    this.state = 'starting';
    this.refresh();
  }
  loadFailed() {
    this.state = 'idle';
    this.refresh();
  }
  // Redraws the overlay (also after the CRT or the picture rate changed, which
  // changes the pixel aspect the logo compensates).
  refresh() {
    if (this.state === 'running') return;
    const image = {
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT,
      pixels: new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT * RGBA_BYTES),
    };
    fillRect(image, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, [0, 0, 0]);
    const { font } = this;
    const centre = (text, y, colour) =>
      font.draw(image, Math.floor((SCREEN_WIDTH - font.measure(text)) / 2), y, text, colour);
    const subtitle = 'Enhanced';
    if (this.logo) {
      // The page's rule: keep the logo's physical aspect on the raster's pixels.
      const source = this.crt.profile,
        par = this.crt.enabled ? pixelAspect(source, source.standard) : 1;
      const ratio = this.logo.width / this.logo.height;
      const height = Math.round(Math.min(LOGO_MAX_HEIGHT, (LOGO_MAX_WIDTH * par) / ratio)),
        width = Math.round((height * ratio) / par),
        left = Math.floor((SCREEN_WIDTH - width) / 2);
      const key = `${width}x${height}`;
      if (this.scaled?.key !== key)
        this.scaled = { key, rgb: scaleOverBlack(this.logo, width, height) };
      const { rgb } = this.scaled;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const from = (y * width + x) * 3,
            to = ((LOGO_TOP + y) * SCREEN_WIDTH + left + x) * RGBA_BYTES;
          image.pixels[to] = Math.round(rgb[from]);
          image.pixels[to + 1] = Math.round(rgb[from + 1]);
          image.pixels[to + 2] = Math.round(rgb[from + 2]);
        }
      // The subtitle sits flush in the logo's empty bottom-right corner.
      font.draw(
        image,
        left + width - font.measure(subtitle),
        LOGO_TOP + height - font.height,
        subtitle,
        PHOSPHOR,
      );
    } else {
      centre(this.text('title'), TITLE_Y, BRIGHT);
      centre(subtitle, TITLE_Y + 2 * font.height, PHOSPHOR);
    }

    const labels = this.entries.map((entry) => this.text(entry.key)),
      inner = Math.max(MIN_INNER, ...labels.map((label) => font.measure(label))),
      w = inner + 2 * (FRAME + PADDING),
      h = 2 * (FRAME + PADDING) + labels.length * ROW,
      x = Math.floor((SCREEN_WIDTH - w) / 2),
      y = Math.min(WINDOW_TOP, SCREEN_HEIGHT - h - FRAME);
    drawWindow(image, x, y, w, h);
    const top = y + FRAME + PADDING;
    this.rows = { left: x + FRAME, right: x + w - FRAME, top };
    if (this.state === 'idle')
      labels.forEach((label, i) => {
        const rowY = top + i * ROW;
        if (i === this.index) fillRect(image, x + FRAME, rowY, w - 2 * FRAME, ROW, ACTIVE);
        centre(label, rowY + 2, i === this.index ? BRIGHT : PHOSPHOR);
      });
    else centre(this.text('loading'), top + ROW + 2, MUTED);
    this.crt.setOverlay(image.pixels);
  }
}
