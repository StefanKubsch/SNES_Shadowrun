// A list menu in the game's window style for the standalone host: a frame of one red,
// one white and one red pixel around a dark red field, as the game's dialog windows,
// white text in the game font and a red bar on the chosen entry. Pages hold entries
// with a label, an optional value, an adjustment (left and right) and an action.
// Coordinates are menu pixels; the host scales the image to the window.

export const FILL = [0x29, 0x00, 0x00],
  RED = [0xd6, 0x39, 0x39],
  WHITE = [0xff, 0xff, 0xff],
  GREY = [0xa0, 0x80, 0x80];
// The game picture behind the menu stays visible, darkened.
const DIM_ALPHA = 150;
export const FRAME = 3,
  PADDING = 6,
  ROW = 11;
const TITLE_GAP = 4,
  VALUE_GAP = 16,
  MIN_WIDTH = 160;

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

// The game's window: red, white, red, then the fill.
export function drawWindow(image, x, y, w, h) {
  fillRect(image, x, y, w, h, RED);
  fillRect(image, x + 1, y + 1, w - 2, h - 2, WHITE);
  fillRect(image, x + 2, y + 2, w - 4, h - 4, RED);
  fillRect(image, x + FRAME, y + FRAME, w - 2 * FRAME, h - 2 * FRAME, FILL);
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
  show() {
    this.open = true;
    this.stack = [{ page: this.root, index: 0 }];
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
  // Actions: up, down, left, right, accept, back.
  action(name) {
    if (!this.open) return;
    const entries = this.entries(),
      state = this.page,
      chosen = entries[state.index],
      item = chosen?.disabled?.() ? null : chosen;
    if (name === 'up') state.index = (state.index + entries.length - 1) % entries.length;
    else if (name === 'down') state.index = (state.index + 1) % entries.length;
    else if (name === 'left') item?.adjust?.(-1);
    else if (name === 'right') item?.adjust?.(1);
    else if (name === 'accept') {
      if (item?.activate) item.activate(this);
      else item?.adjust?.(1);
    } else if (name === 'back') this.back();
    this.dirty = true;
  }
  // The mouse at (x, y): hover chooses; a click on the chosen value's < or > steps it
  // down or up, a click on the label accepts.
  pointer(x, y, click) {
    if (!this.open || !this.layout) return;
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
    const { font } = this,
      page = this.page.page,
      entries = this.entries(),
      labels = entries.map((item) => item.label()),
      values = entries.map((item) => item.value?.() ?? ''),
      labelWidth = Math.max(0, ...labels.map((text) => font.measure(text))),
      valueWidth = Math.max(
        0,
        ...values.map((text, i) => font.measure(entries[i].adjust ? `< ${text} >` : text)),
      ),
      title = page.title(),
      hint = this.hint(),
      inner = Math.max(
        MIN_WIDTH,
        labelWidth + (valueWidth ? VALUE_GAP + valueWidth : 0),
        font.measure(title),
        font.measure(hint),
      ),
      w = Math.min(width, inner + 2 * (FRAME + PADDING)),
      h = Math.min(height, 2 * (FRAME + PADDING) + 2 * ROW + TITLE_GAP * 2 + entries.length * ROW),
      x = Math.floor((width - w) / 2),
      y = Math.floor((height - h) / 2),
      textX = x + FRAME + PADDING,
      textRight = x + w - FRAME - PADDING;
    drawWindow(image, x, y, w, h);
    let rowY = y + FRAME + PADDING;
    font.draw(image, textX, rowY + 1, title, WHITE);
    rowY += ROW;
    fillRect(image, textX, rowY, textRight - textX, 1, RED);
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
        colour = enabled ? WHITE : GREY;
      if (chosen) fillRect(image, x + FRAME, rowY, w - 2 * FRAME, ROW, RED);
      font.draw(image, textX, rowY + 2, labels[i], colour);
      if (values[i]) {
        const text = item.adjust && chosen ? `< ${values[i]} >` : values[i];
        // Unchosen values keep the place of the arrows, so nothing jumps.
        const arrow = item.adjust && !chosen ? font.measure(' >') : 0;
        const start = textRight - arrow - font.measure(text);
        font.draw(image, start, rowY + 2, text, colour);
        // The arrows' click areas: up to the value from the left, from its end on the
        // right (pointer); clicks on the value itself do nothing.
        if (item.adjust && chosen && enabled)
          this.layout.arrows = {
            value: start,
            down: start + font.measure('< '),
            up: textRight - font.measure(' >'),
          };
      }
      rowY += ROW;
    });
    rowY += TITLE_GAP;
    if (hint) font.draw(image, textX, rowY + 1, hint, GREY);
    return image;
  }
}
