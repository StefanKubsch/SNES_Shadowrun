// A list menu for the standalone host in the game font and the page's phosphor-green
// interface palette (index.html --ui-*, the loading animation's colours; user,
// 2026-12-17): a thin line around a dark card, phosphor text, a dim bar on the chosen
// entry. Pages hold entries
// with a label, an optional value, an adjustment (left and right) and an action.
// Values share a centred column sized for the widest value on the page, including
// samples. Adjustable rows use fixed < and > arrows at its sides. An arrow is
// left out where the value cannot step further (canAdjust). Help appears below the
// entries while it is chosen, wrapped, in a space as tall as the page's longest help.
// A page can show a figure beside the entries (figure: the chosen entry's image with
// its caption lines, or placeholder text), such as the save page's slot previews.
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
const SLIDER_TRACK = [0x0b, 0x24, 0x13],
  SLIDER_FILL = [0x16, 0x58, 0x18],
  SLIDER_MIN_WIDTH = 96;
export const FRAME = 1,
  PADDING = 6,
  ROW = 11;
const TITLE_GAP = 4,
  VALUE_GAP = 16,
  MIN_WIDTH = 160,
  // Pages with help texts are wider, so the help needs fewer lines.
  HELP_WIDTH = 400,
  FIGURE_GAP = 10,
  FIGURE_CAPTION_LINES = 2;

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

// The chosen entry's figure: { image, placeholder, caption } with an RGBA image of
// the figure's size, or placeholder text without one, framed by a line, and caption
// lines below.
function drawFigure(image, font, shown, left, top, { width, height }) {
  fillRect(image, left - FRAME, top - FRAME, width + 2 * FRAME, height + 2 * FRAME, LINE);
  fillRect(image, left, top, width, height, [0, 0, 0]);
  if (shown?.image) {
    const { pixels } = shown.image;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const from = (y * width + x) * 4,
          to = ((top + y) * image.width + left + x) * 4;
        image.pixels.set(pixels.subarray(from, from + 3), to);
        image.pixels[to + 3] = 255;
      }
  } else if (shown?.placeholder) {
    const text = shown.placeholder;
    font.draw(
      image,
      left + Math.floor((width - font.measure(text)) / 2),
      top + Math.floor((height - ROW) / 2) + 2,
      text,
      MUTED,
    );
  }
  (shown?.caption ?? [])
    .slice(0, FIGURE_CAPTION_LINES)
    .forEach((line, i) =>
      font.draw(image, left, top + height + TITLE_GAP + 1 + i * ROW, line, MUTED),
    );
}

// The text cursor's half period: shown, then hidden, as long each.
const CURSOR_BLINK_MS = 530;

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
    // The text cursor of a page that takes text: shown, and since when it blinks.
    this.cursor = true;
    this.blinkFrom = 0;
  }
  get page() {
    return this.stack.at(-1);
  }
  show(page = this.root) {
    this.blinkFrom = performance.now();
    this.open = true;
    this.stack = [{ page, index: page.chosen ?? 0 }];
    this.dirty = true;
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.stack = [];
    this.dirty = true;
    this.onClose();
  }
  // Opens a sub-page (an entry's action can call this). A page's `chosen` names the
  // entry chosen first (the quit question chooses No).
  enter(page) {
    this.stack.push({ page, index: page.chosen ?? 0 });
    this.dirty = true;
  }
  back() {
    if (this.stack.length > 1) this.stack.pop();
    else this.close();
    this.dirty = true;
  }
  // Whether the open page takes typed text (a view with text(), the handbook search).
  get typing() {
    return this.open && typeof this.page.page.view?.text === 'function';
  }
  // Typed text for that page.
  text(chars) {
    if (this.typing && this.page.page.view.text(chars)) this.edited();
  }
  // A change in a page that takes text shows the cursor at once; it blinks from there.
  edited() {
    this.dirty = true;
    this.blinkFrom = performance.now();
  }
  // Milliseconds until the cursor blinks next (the host wakes then), or -1.
  wakeIn() {
    if (!this.typing) return -1;
    return CURSOR_BLINK_MS - ((performance.now() - this.blinkFrom) % CURSOR_BLINK_MS);
  }
  entries() {
    return this.page.page.items().filter((item) => !item.hidden?.());
  }
  // Actions: up, down, left, right, accept, back, and wheel-up and wheel-down.
  action(name) {
    if (!this.open) return;
    const view = this.page.page.view;
    if (view) {
      // A view may take back itself (the handbook clears its search first).
      if (view.action?.(name)) this.edited();
      else if (name === 'back') this.back();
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
  // down or up. A click inside a slider sets its position, a click on a label accepts.
  pointer(x, y, click) {
    if (!this.open) return;
    const view = this.page.page.view;
    if (view) {
      const action = view.pointer(x, y, click);
      if (action === 'back') this.back();
      else if (action) this.edited();
      return;
    }
    if (!this.layout) return;
    const { left, right, top, count, valueColumn } = this.layout;
    if (x < left || x >= right || y < top || y >= top + count * ROW) return;
    const index = Math.floor((y - top) / ROW);
    const changed = index !== this.page.index;
    if (changed) {
      this.page.index = index;
      this.dirty = true;
    }
    if (!click) return;
    const item = this.entries()[index];
    if (item?.slider && x >= valueColumn.left && x < valueColumn.right) {
      if (!item.disabled?.()) {
        item.slider.set((x - valueColumn.left) / (valueColumn.right - valueColumn.left - 1));
        this.dirty = true;
      }
    } else if (changed) {
      // The arrows belong to the row chosen before.
      if (!item?.adjust) this.action('accept');
    } else if (!item?.adjust || x < valueColumn.leftArrow) this.action('accept');
    else if (x < valueColumn.left) this.action('left');
    else if (x >= valueColumn.right) this.action('right');
  }
  // Draws the menu into a new RGBA image of the given size, or returns null when
  // nothing changed since the last call for the same size.
  render(width, height) {
    const size = `${width}x${height}`;
    if (this.typing) {
      const shown = Math.floor((performance.now() - this.blinkFrom) / CURSOR_BLINK_MS) % 2 === 0;
      if (shown !== this.cursor) this.dirty = true;
      this.cursor = shown;
    }
    if (!this.dirty && this.size === size) return null;
    this.dirty = false;
    this.size = size;
    const image = { width, height, pixels: new Uint8Array(width * height * 4) };
    if (!this.open) return image;
    fillRect(image, 0, 0, width, height, [0, 0, 0], DIM_ALPHA);
    const view = this.page.page.view;
    if (view) {
      view.render(image, this.font, { cursor: this.cursor });
      return image;
    }
    const { font } = this,
      page = this.page.page,
      entries = this.entries(),
      labels = entries.map((item) => item.label()),
      values = entries.map((item) => item.value?.() ?? ''),
      labelWidth = Math.max(0, ...labels.map((text) => font.measure(text))),
      valueWidths = values.map((value) => font.measure(value)),
      columnWidth = Math.max(
        entries.some((item) => item.slider) ? SLIDER_MIN_WIDTH : 0,
        ...valueWidths,
        ...entries.flatMap((item) => (item.samples?.() ?? []).map((text) => font.measure(text))),
      ),
      rightArrowWidth = font.measure('>'),
      arrowSpace = entries.some((item) => item.adjust)
        ? Math.max(font.measure('<'), rightArrowWidth) + font.measure(' ')
        : 0,
      valueWidth = columnWidth + 2 * arrowSpace,
      figure = page.figure,
      figureSpace = figure ? FIGURE_GAP + figure.width : 0,
      title = page.title(),
      // Pages with help texts leave out the footer hint, so they fit the screen.
      hint = page.footer?.() ?? (entries.some((item) => item.help) ? '' : this.hint()),
      inner = Math.max(
        MIN_WIDTH,
        labelWidth + (valueWidth ? VALUE_GAP + valueWidth : 0),
        font.measure(hint) - figureSpace,
        entries.some((item) => item.help) ? HELP_WIDTH - figureSpace : 0,
      ),
      w = Math.min(
        width,
        Math.max(inner + figureSpace, font.measure(title)) + 2 * (FRAME + PADDING),
      ),
      listWidth = w - 2 * (FRAME + PADDING) - figureSpace,
      // Help lines of every entry, wrapped to the list, for a steady height.
      helps = entries.map((item) => wrap(font, item.help?.() ?? '', listWidth)),
      footer = wrap(font, hint, w - 2 * (FRAME + PADDING)),
      helpLines = Math.max(0, ...helps.map((lines) => lines.length)),
      body = Math.max(
        entries.length * ROW + (helpLines ? helpLines * ROW + TITLE_GAP : 0),
        figure ? figure.height + TITLE_GAP + FIGURE_CAPTION_LINES * ROW + TITLE_GAP : 0,
      ),
      h = Math.min(
        height,
        2 * (FRAME + PADDING) + (1 + Math.max(1, footer.length)) * ROW + TITLE_GAP * 2 + body,
      ),
      x = Math.floor((width - w) / 2),
      y = Math.floor((height - h) / 2),
      textX = x + FRAME + PADDING,
      figureLeft = x + w - FRAME - PADDING - (figure?.width ?? 0),
      textRight = textX + listWidth,
      valueRight = textRight - arrowSpace,
      valueLeft = valueRight - columnWidth,
      leftArrow = valueLeft - arrowSpace;
    drawWindow(image, x, y, w, h);
    let rowY = y + FRAME + PADDING;
    font.draw(image, textX, rowY + 1, title, BRIGHT);
    rowY += ROW;
    fillRect(image, textX, rowY, textRight - textX, 1, LINE);
    rowY += TITLE_GAP;
    const rowRight = figure ? textRight + Math.floor(FIGURE_GAP / 2) : x + w - FRAME;
    if (figure) drawFigure(image, font, figure.of(this.page.index), figureLeft, rowY, figure);
    const bodyTop = rowY;
    this.layout = {
      left: x + FRAME,
      right: rowRight,
      top: rowY,
      count: entries.length,
      valueColumn: { leftArrow, left: valueLeft, right: valueRight },
    };
    entries.forEach((item, i) => {
      const chosen = i === this.page.index,
        enabled = !item.disabled?.(),
        colour = !enabled ? LINE : chosen ? BRIGHT : PHOSPHOR;
      if (chosen) fillRect(image, x + FRAME, rowY, rowRight - x - FRAME, ROW, ACTIVE);
      font.draw(image, textX, rowY + 2, labels[i], colour);
      if (item.slider) {
        fillRect(image, valueLeft, rowY + 1, columnWidth, ROW - 1, chosen ? PHOSPHOR : LINE);
        const trackWidth = columnWidth - 2 * FRAME,
          trackHeight = ROW - 1 - 2 * FRAME,
          trackX = valueLeft + FRAME,
          trackY = rowY + 1 + FRAME;
        fillRect(image, trackX, trackY, trackWidth, trackHeight, SLIDER_TRACK);
        fillRect(
          image,
          trackX,
          trackY,
          Math.round(trackWidth * item.slider.position()),
          trackHeight,
          SLIDER_FILL,
        );
      }
      if (values[i])
        font.draw(
          image,
          valueLeft + Math.floor((columnWidth - valueWidths[i]) / 2),
          rowY + 2,
          values[i],
          item.slider && enabled ? BRIGHT : colour,
        );
      if (chosen && item.adjust) {
        if (item.canAdjust?.(-1) !== false) font.draw(image, leftArrow, rowY + 2, '<', colour);
        if (item.canAdjust?.(1) !== false)
          font.draw(image, textRight - rightArrowWidth, rowY + 2, '>', colour);
      }
      rowY += ROW;
    });
    rowY += TITLE_GAP;
    helps[this.page.index]?.forEach((line, i) =>
      font.draw(image, textX, rowY + 1 + i * ROW, line, MUTED),
    );
    if (helpLines) rowY += helpLines * ROW + TITLE_GAP;
    rowY = Math.max(rowY, bodyTop + body);
    footer.forEach((line, i) => font.draw(image, textX, rowY + 1 + i * ROW, line, MUTED));
    return image;
  }
}
