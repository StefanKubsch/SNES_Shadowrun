// A list menu for the standalone host in the game font and the page's phosphor-green
// interface palette (index.html --ui-*, the loading animation's colours; user,
// 2026-12-17): a thin line around a dark card, phosphor text, a dim bar on the chosen
// entry. Pages hold entries
// with a label, an optional value, an adjustment (left and right) and an action.
// Adjustable values sit between fixed < and > arrows in a column as wide as the
// widest text the row's value can show (samples); an arrow is left out where
// the value cannot step further (canAdjust). An entry's help text appears below the
// entries while it is chosen, wrapped, in a space as tall as the page's longest help.
// Coordinates are menu pixels; the host scales the image to the window.
//
// The handbook uses its own view for layout, drawing and navigation.

// --ui-card, --ui-line-dim, --ui-active, --ui-phosphor, --ui-phosphor-bright and
// --ui-text-muted of index.html.
export const CARD = [0x08, 0x15, 0x0c],
  LINE = [0x09, 0xa8, 0x01],
  ACTIVE = [0x0c, 0x3a, 0x07],
  PHOSPHOR = [0x14, 0xe8, 0x00],
  BRIGHT = [0x24, 0xff, 0x04],
  MUTED = [0x8f, 0xb8, 0x87];
// The game picture behind the menu stays visible, darkened.
const DIM_ALPHA = 150;
export const FRAME = 1,
  PADDING = 6,
  ROW = 11;
const TITLE_GAP = 4,
  VALUE_GAP = 16,
  MIN_WIDTH = 160,
  // Pages with help texts are wider, so the help needs fewer lines.
  HELP_WIDTH = 400;

// Splits a text into lines no wider than width (words longer than a line stay whole).
export function wrap(font, text, width) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.measure(next) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export function fillRect({ width, height, pixels }, x, y, w, h, [r, g, b], alpha = 255) {
  for (let py = Math.max(0, y); py < Math.min(height, y + h); py++)
    for (let px = Math.max(0, x); px < Math.min(width, x + w); px++) {
      const at = (py * width + px) * 4;
      pixels[at] = r;
      pixels[at + 1] = g;
      pixels[at + 2] = b;
      pixels[at + 3] = alpha;
    }
}

// A window: a one-pixel line around the card.
export function drawWindow(image, x, y, w, h) {
  fillRect(image, x, y, w, h, LINE);
  fillRect(image, x + FRAME, y + FRAME, w - 2 * FRAME, h - 2 * FRAME, CARD);
}

export class Menu {
  // font: pixel-font.mjs; root: the first page; hint(): the footer line.
  constructor(font, root, { hint = () => '', onClose = () => {} } = {}) {
    this.font = font;
    this.root = root;
    this.hint = hint;
    this.onClose = onClose;
    this.open = false;
    this.stack = [];
    this.layout = null;
    this.dirty = true;
  }
  get page() {
    return this.stack.at(-1);
  }
  show(page = this.root) {
    this.open = true;
    this.stack = [{ page, index: 0 }];
    this.dirty = true;
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.stack = [];
    this.dirty = true;
    this.onClose();
  }
  // Opens a sub-page (an entry's action can call this).
  enter(page) {
    this.stack.push({ page, index: 0 });
    this.dirty = true;
  }
  back() {
    if (this.stack.length > 1) this.stack.pop();
    else this.close();
    this.dirty = true;
  }
  entries() {
    return this.page.page.items().filter((item) => !item.hidden?.());
  }
  // Actions: up, down, left, right, accept, back, and wheel-up and wheel-down.
  action(name) {
    if (!this.open) return;
    const view = this.page.page.view;
    if (view) {
      if (name === 'back') this.back();
      else if (view.action(name)) this.dirty = true;
      return;
    }
    if (name === 'wheel-up') name = 'up';
    if (name === 'wheel-down') name = 'down';
    const entries = this.entries(),
      state = this.page,
      chosen = entries[state.index],
      item = chosen?.disabled?.() ? null : chosen,
      step = (direction) => {
        if (item?.canAdjust?.(direction) !== false) item?.adjust?.(direction);
      };
    if (name === 'up') state.index = (state.index + entries.length - 1) % entries.length;
    else if (name === 'down') state.index = (state.index + 1) % entries.length;
    else if (name === 'left') step(-1);
    else if (name === 'right') step(1);
    else if (name === 'accept') {
      if (item?.activate) item.activate(this);
      else step(1);
    } else if (name === 'back') this.back();
    this.dirty = true;
  }
  // The mouse at (x, y): hover chooses; a click on the chosen value's < or > steps it
  // down or up, a click on the label accepts.
  pointer(x, y, click) {
    if (!this.open) return;
    const view = this.page.page.view;
    if (view) {
      const action = view.pointer(x, y, click);
      if (action === 'back') this.back();
      else if (action) this.dirty = true;
      return;
    }
    if (!this.layout) return;
    const { left, right, top, count, arrows } = this.layout;
    if (x < left || x >= right || y < top || y >= top + count * ROW) return;
    const index = Math.floor((y - top) / ROW);
    if (index !== this.page.index) {
      this.page.index = index;
      this.dirty = true;
      // The arrows belong to the row chosen before; a click on a new row accepts it
      // unless its value is stepped with the arrows.
      if (click && !this.entries()[index]?.adjust) this.action('accept');
      return;
    }
    if (!click) return;
    if (arrows && x >= arrows.up) this.action('right');
    else if (arrows && x >= arrows.value && x < arrows.down) this.action('left');
    else if (!arrows || x < arrows.value) this.action('accept');
  }
  // Draws the menu into a new RGBA image of the given size, or returns null when
  // nothing changed since the last call for the same size.
  render(width, height) {
    const size = `${width}x${height}`;
    if (!this.dirty && this.size === size) return null;
    this.dirty = false;
    this.size = size;
    const image = { width, height, pixels: new Uint8Array(width * height * 4) };
    if (!this.open) return image;
    fillRect(image, 0, 0, width, height, [0, 0, 0], DIM_ALPHA);
    const view = this.page.page.view;
    if (view) {
      view.render(image, this.font);
      return image;
    }
    const { font } = this,
      page = this.page.page,
      entries = this.entries(),
      labels = entries.map((item) => item.label()),
      values = entries.map((item) => item.value?.() ?? ''),
      labelWidth = Math.max(0, ...labels.map((text) => font.measure(text))),
      // Each adjustable row's value column: every text its value can show, so the
      // arrows stay put.
      slots = entries.map((item, i) =>
        item.adjust
          ? Math.max(...[values[i], ...(item.samples?.() ?? [])].map((t) => font.measure(t)))
          : 0,
      ),
      slot = Math.max(0, ...slots),
      left = font.measure('< '),
      right = font.measure(' >'),
      valueWidth = Math.max(
        slot ? left + slot + right : 0,
        ...values.map((text, i) => (entries[i].adjust ? 0 : font.measure(text))),
      ),
      title = page.title(),
      // Pages with help texts leave out the footer hint, so they fit the screen.
      hint = page.footer?.() ?? (entries.some((item) => item.help) ? '' : this.hint()),
      inner = Math.max(
        MIN_WIDTH,
        labelWidth + (valueWidth ? VALUE_GAP + valueWidth : 0),
        font.measure(title),
        font.measure(hint),
        entries.some((item) => item.help) ? HELP_WIDTH : 0,
      ),
      w = Math.min(width, inner + 2 * (FRAME + PADDING)),
      // Help lines of every entry, wrapped to the window, for a steady height.
      helps = entries.map((item) => wrap(font, item.help?.() ?? '', w - 2 * (FRAME + PADDING))),
      footer = wrap(font, hint, w - 2 * (FRAME + PADDING)),
      helpLines = Math.max(0, ...helps.map((lines) => lines.length)),
      h = Math.min(
        height,
        2 * (FRAME + PADDING) +
          (1 + Math.max(1, footer.length)) * ROW +
          TITLE_GAP * 2 +
          entries.length * ROW +
          (helpLines ? helpLines * ROW + TITLE_GAP : 0),
      ),
      x = Math.floor((width - w) / 2),
      y = Math.floor((height - h) / 2),
      textX = x + FRAME + PADDING,
      textRight = x + w - FRAME - PADDING;
    drawWindow(image, x, y, w, h);
    let rowY = y + FRAME + PADDING;
    font.draw(image, textX, rowY + 1, title, BRIGHT);
    rowY += ROW;
    fillRect(image, textX, rowY, textRight - textX, 1, LINE);
    rowY += TITLE_GAP;
    this.layout = {
      left: x + FRAME,
      right: x + w - FRAME,
      top: rowY,
      count: entries.length,
      arrows: null,
    };
    entries.forEach((item, i) => {
      const chosen = i === this.page.index,
        enabled = !item.disabled?.(),
        colour = !enabled ? LINE : chosen ? BRIGHT : PHOSPHOR;
      if (chosen) fillRect(image, x + FRAME, rowY, w - 2 * FRAME, ROW, ACTIVE);
      font.draw(image, textX, rowY + 2, labels[i], colour);
      if (item.adjust) {
        // Fixed arrows around the value column; the value is centred between them.
        const up = textRight - right,
          down = up - slots[i],
          arrowX = down - left;
        font.draw(
          image,
          down + Math.floor((slots[i] - font.measure(values[i])) / 2),
          rowY + 2,
          values[i],
          colour,
        );
        if (chosen) {
          if (item.canAdjust?.(-1) !== false) font.draw(image, arrowX, rowY + 2, '<', colour);
          if (item.canAdjust?.(1) !== false)
            font.draw(image, textRight - font.measure('>'), rowY + 2, '>', colour);
        }
        // The arrows' click areas (pointer); clicks on the value itself do nothing.
        if (chosen && enabled) this.layout.arrows = { value: arrowX, down, up };
      } else if (values[i])
        font.draw(image, textRight - font.measure(values[i]), rowY + 2, values[i], colour);
      rowY += ROW;
    });
    rowY += TITLE_GAP;
    helps[this.page.index]?.forEach((line, i) =>
      font.draw(image, textX, rowY + 1 + i * ROW, line, MUTED),
    );
    if (helpLines) rowY += helpLines * ROW + TITLE_GAP;
    footer.forEach((line, i) => font.draw(image, textX, rowY + 1 + i * ROW, line, MUTED));
    return image;
  }
}
