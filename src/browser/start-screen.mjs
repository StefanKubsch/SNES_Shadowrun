// Browser UI is rasterized at the game resolution and composited before CRT
// processing. Semantic HTML remains available to keyboard and screen readers.
import { pixelAspect } from '../crt/geometry.mjs';
import { OPAQUE, RGBA_BYTES, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants/ppu.mjs';
import { DOWNLOADS, DOWNLOAD_NOTE, checksumUrl, downloadUrl } from './downloads.mjs';

// Start Game and Download side by side below the logo (Download: user decision
// 2026-12-18); Download opens the platform choice in the same picture.
export const START_BUTTON = { x: 24, y: 164, width: 100, height: 24 };
export const DOWNLOAD_BUTTON = { x: 132, y: 164, width: 100, height: 24 };
// The platform choice: heading, one entry per platform, the note and Back.
// Each platform's entry has its SHA-256 checksum beside it (user request 2026-12-18).
const CHOICE_HEADING_Y = 36,
  CHOICE_LEFT = 32,
  CHOICE_TOP = 60,
  CHOICE_STEP = 28,
  CHOICE_WIDTH = 136,
  CHOICE_HEIGHT = 22,
  CHECKSUM_GAP = 8,
  CHECKSUM_WIDTH = 48;
export const choiceButton = (index) => ({
  x: CHOICE_LEFT,
  y: CHOICE_TOP + index * CHOICE_STEP,
  width: CHOICE_WIDTH,
  height: CHOICE_HEIGHT,
});
export const checksumButton = (index) => ({
  ...choiceButton(index),
  x: CHOICE_LEFT + CHOICE_WIDTH + CHECKSUM_GAP,
  width: CHECKSUM_WIDTH,
});
export const BACK_BUTTON = { x: 76, y: 182, width: 104, height: 22 };
const NOTE_TOP = 134,
  NOTE_LINES = 4;

// Layout of the start screen in game pixels (256 x 224).
const CENTRE_X = SCREEN_WIDTH / 2;
// Logo: at most LOGO_MAX_HEIGHT high and LOGO_MAX_WIDTH wide, from LOGO_TOP.
const LOGO_MAX_HEIGHT = 106,
  LOGO_MAX_WIDTH = 216,
  LOGO_TOP = 18,
  // Text title when the logo is missing, and the "Enhanced" subtitle.
  TITLE_Y = 80,
  SUBTITLE_Y = 134;
// Half a pixel puts a one-pixel stroke on the pixel grid.
const STROKE_ALIGN = 0.5;
// Status message: wrap width, lines and line height; while the game runs it
// sits on a dark box above the bottom edge, before that below the button.
const MESSAGE_WIDTH = 224,
  MESSAGE_LINES_RUNNING = 4,
  MESSAGE_LINES_START = 3,
  MESSAGE_LINE_HEIGHT = 10,
  MESSAGE_BOTTOM_RUNNING = 218,
  MESSAGE_TOP_START = 198,
  MESSAGE_BOX_MARGIN = 8,
  MESSAGE_BOX_TOP = 7;
// Glow radius of the lit start button in game pixels (artwork value).
const BUTTON_GLOW_BLUR = 6;
// RGBA byte offset of the alpha channel.
const ALPHA = 3;
export function createStartScreen({ canvas, crt, logo, title, start, download, choices, status }) {
  const raster = document.createElement('canvas');
  raster.width = SCREEN_WIDTH;
  raster.height = SCREEN_HEIGHT;
  const context = raster.getContext('2d', { willReadFrequently: true });
  // The start button shares the interface palette that index.html takes from
  // the loading animation; the fallbacks repeat those values.
  const style = getComputedStyle(document.documentElement),
    ui = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
  const PALETTE = {
    phosphor: ui('--ui-phosphor', '#14e800'),
    bright: ui('--ui-phosphor-bright', '#24ff04'),
    line: ui('--ui-line-dim', '#09a801'),
    faint: ui('--ui-line-faint', '#055901'),
    card: ui('--ui-card', '#08150c'),
    active: ui('--ui-active', '#0c3a07'),
    muted: ui('--ui-text-muted', '#8fb887'),
    glow: ui('--ui-glow', 'rgb(20 232 0 / 45%)'),
  };
  // The platform choice's semantic elements: per download a link to the archive and one
  // to its checksum (shown in a new tab), then Back.
  const links = DOWNLOADS.map((entry) => {
    const link = document.createElement('a');
    link.href = downloadUrl(entry);
    link.textContent = entry.label;
    link.dataset.platform = entry.platform;
    return link;
  });
  const checksums = DOWNLOADS.map((entry) => {
    const link = document.createElement('a');
    link.href = checksumUrl(entry);
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'SHA-256';
    link.setAttribute('aria-label', `SHA-256 checksum, ${entry.label}`);
    return link;
  });
  const note = document.createElement('p');
  note.textContent = DOWNLOAD_NOTE;
  const back = document.createElement('button');
  back.type = 'button';
  back.textContent = 'Back';
  choices.replaceChildren(...links.flatMap((link, i) => [link, checksums[i]]), note, back);
  let running = false,
    view = 'start',
    hovered = null,
    pressed = null,
    armed = null;

  // The buttons of the current view: their rectangles and semantic elements.
  const buttons = () =>
    running
      ? []
      : view === 'start'
        ? [
            { rect: START_BUTTON, element: start },
            { rect: DOWNLOAD_BUTTON, element: download },
          ].filter((b) => !b.element.hidden)
        : [
            ...links.flatMap((element, i) => [
              { rect: choiceButton(i), element },
              { rect: checksumButton(i), element: checksums[i] },
            ]),
            { rect: BACK_BUTTON, element: back },
          ];

  function lines(text, width, maxLines) {
    const result = [];
    let line = '';
    for (const word of text.trim().split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (context.measureText(next).width <= width) line = next;
      else {
        if (line) result.push(line);
        line = word;
        // Long error paths also have to fit within the screen.
        while (context.measureText(line).width > width) {
          let end = line.length - 1;
          while (end > 1 && context.measureText(line.slice(0, end)).width > width) end--;
          result.push(line.slice(0, end));
          line = line.slice(end);
        }
      }
    }
    if (line) result.push(line);
    if (result.length > maxLines) {
      result.length = maxLines;
      result[maxLines - 1] = result[maxLines - 1].slice(0, -1) + '…';
    }
    return result;
  }

  function drawButton({ rect: b, element }) {
    const disabled = element.disabled === true,
      lit = hovered === element && !disabled;
    context.fillStyle = lit ? PALETTE.active : PALETTE.card;
    context.fillRect(b.x, b.y, b.width, b.height);
    // A lit button glows like the console's wireframe lines.
    if (lit) {
      context.shadowColor = PALETTE.glow;
      context.shadowBlur = BUTTON_GLOW_BLUR;
    }
    context.strokeStyle = disabled ? PALETTE.faint : lit ? PALETTE.phosphor : PALETTE.line;
    context.lineWidth = document.activeElement === element ? 2 : 1;
    context.strokeRect(b.x + STROKE_ALIGN, b.y + STROKE_ALIGN, b.width - 1, b.height - 1);
    context.shadowBlur = 0;
    context.font = '10px monospace';
    context.fillStyle = disabled ? PALETTE.muted : lit ? PALETTE.bright : PALETTE.phosphor;
    context.fillText(
      element.textContent,
      b.x + b.width / 2,
      b.y + b.height / 2 + (pressed === element ? 1 : 0),
    );
  }

  function drawLogo() {
    if (logo.complete && logo.naturalWidth) {
      // Compensate the raster's nonsquare pixels (PAL, or 60 Hz with the
      // 50/60 Hz switch) so the supplied logo keeps its physical aspect.
      const source = crt.profile,
        par = crt.enabled ? pixelAspect(source, source.standard) : 1;
      const ratio = logo.naturalWidth / logo.naturalHeight;
      const height = Math.min(LOGO_MAX_HEIGHT, (LOGO_MAX_WIDTH * par) / ratio),
        width = (height * ratio) / par;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      const left = (SCREEN_WIDTH - width) / 2;
      context.drawImage(logo, left, LOGO_TOP, width, height);
      // The subtitle sits flush in the logo's empty bottom-right corner.
      context.font = '9px monospace';
      context.fillStyle = PALETTE.phosphor;
      context.textAlign = 'right';
      context.textBaseline = 'bottom';
      context.fillText('Enhanced', left + width, LOGO_TOP + height);
      context.textAlign = 'center';
      context.textBaseline = 'middle';
    } else {
      context.font = 'bold 21px monospace';
      context.fillStyle = '#d8cda5';
      context.fillText(title.textContent.replace(/\s+Enhanced$/, ''), CENTRE_X, TITLE_Y);
      context.font = '9px monospace';
      context.fillStyle = PALETTE.phosphor;
      context.fillText('Enhanced', CENTRE_X, SUBTITLE_Y);
    }
  }

  function drawChoice() {
    context.font = '12px monospace';
    context.fillStyle = PALETTE.phosphor;
    context.fillText(download.textContent, CENTRE_X, CHOICE_HEADING_Y);
    context.font = '8px monospace';
    context.fillStyle = PALETTE.muted;
    lines(note.textContent, MESSAGE_WIDTH, NOTE_LINES).forEach((line, i) =>
      context.fillText(line, CENTRE_X, NOTE_TOP + i * MESSAGE_LINE_HEIGHT),
    );
  }

  function draw() {
    context.clearRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    if (!running) {
      context.fillStyle = '#050909';
      context.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
      if (view === 'start') drawLogo();
      else drawChoice();
      buttons().forEach(drawButton);
    }
    const message = view === 'start' ? status.textContent.trim() : '';
    if (running && !message) {
      crt.setOverlay(null);
      return;
    }
    if (message) {
      context.font = '8px monospace';
      const text = lines(
        message,
        MESSAGE_WIDTH,
        running ? MESSAGE_LINES_RUNNING : MESSAGE_LINES_START,
      );
      const top = running
        ? MESSAGE_BOTTOM_RUNNING - text.length * MESSAGE_LINE_HEIGHT
        : MESSAGE_TOP_START;
      if (running) {
        context.fillStyle = 'rgba(3,9,7,0.9)';
        context.fillRect(
          MESSAGE_BOX_MARGIN,
          top - MESSAGE_BOX_TOP,
          SCREEN_WIDTH - 2 * MESSAGE_BOX_MARGIN,
          text.length * MESSAGE_LINE_HEIGHT + MESSAGE_BOX_MARGIN,
        );
      }
      context.fillStyle = '#b3c7bd';
      text.forEach((line, i) => context.fillText(line, CENTRE_X, top + i * MESSAGE_LINE_HEIGHT));
    }
    crt.setOverlay(context.getImageData(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT).data);
  }

  function setView(next) {
    if (view === next) return;
    view = next;
    choices.hidden = view !== 'choice';
    hovered = pressed = armed = null;
    canvas.style.cursor = '';
    const focus = view === 'choice' ? (links[0] ?? back) : download;
    focus.focus({ preventScroll: true });
    draw();
  }

  // The enabled element under the pointer, or null.
  const hit = (event) => {
    const { x, y } = crt.toSource(event.clientX, event.clientY);
    const b = buttons().find(
      ({ rect: r, element }) =>
        element.disabled !== true &&
        x >= r.x &&
        x < r.x + r.width &&
        y >= r.y &&
        y < r.y + r.height,
    );
    return b?.element ?? null;
  };
  canvas.addEventListener('pointermove', (event) => {
    const next = hit(event);
    if (next === hovered) return;
    hovered = next;
    canvas.style.cursor = hovered ? 'pointer' : '';
    draw();
  });
  canvas.addEventListener('pointerleave', () => {
    if (!hovered && !pressed) return;
    hovered = pressed = armed = null;
    canvas.style.cursor = '';
    draw();
  });
  canvas.addEventListener('pointerdown', (event) => {
    armed = event.button === 0 ? hit(event) : null;
    if (!armed) return;
    event.preventDefault();
    pressed = armed;
    armed.focus({ preventScroll: true });
    draw();
  });
  canvas.addEventListener('click', (event) => {
    const target = event.button === 0 ? hit(event) : null,
      activate = armed && target === armed;
    armed = null;
    if (!activate) return;
    pressed = null;
    target.click();
  });
  addEventListener('pointerup', (event) => {
    if (hit(event) !== armed) armed = null;
    if (!pressed) return;
    pressed = null;
    draw();
  });
  canvas.addEventListener('pointercancel', () => {
    armed = pressed = null;
    draw();
  });
  download.addEventListener('click', () => setView('choice'));
  back.addEventListener('click', () => setView('start'));
  choices.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    setView('start');
  });
  for (const element of [start, download, ...links, ...checksums, back])
    for (const type of ['focus', 'blur']) element.addEventListener(type, draw);
  for (const type of ['load', 'error']) logo.addEventListener(type, draw);
  const changed = new MutationObserver(draw);
  changed.observe(start, { attributes: true, attributeFilter: ['hidden', 'disabled'] });
  changed.observe(status, { childList: true, characterData: true, subtree: true });
  const black = new Uint8ClampedArray(SCREEN_WIDTH * SCREEN_HEIGHT * RGBA_BYTES);
  for (let i = ALPHA; i < black.length; i += RGBA_BYTES) black[i] = OPAQUE;
  crt.draw(black);
  canvas.dataset.presentation = 'start';
  draw();
  return {
    refresh: draw,
    get running() {
      return running;
    },
    setRunning(value) {
      if (running === value) return;
      running = value;
      if (running) {
        view = 'start';
        choices.hidden = true;
      }
      download.hidden = running;
      hovered = pressed = armed = null;
      canvas.style.cursor = '';
      canvas.dataset.presentation = running ? 'game' : 'start';
      draw();
    },
  };
}
