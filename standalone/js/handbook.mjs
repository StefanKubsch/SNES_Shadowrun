import { BINDABLE } from '../../src/browser/controls.mjs';
import { CONTROL_ACTIONS, resolveControlText } from '../../src/browser/control-help.mjs';
import {
  MANUAL_ARTICLES,
  MANUAL_CHAPTERS,
  MANUAL_COPY,
  MANUAL_EQUIPMENT,
  MANUAL_SPELLS,
  manualMatches,
} from '../../src/browser/manual-data.mjs';
import { ACTIVE, BRIGHT, LINE, MUTED, drawWindow, fillRect, wrap } from './menu.mjs';

const COPY = {
  en: {
    back: 'Back',
    keys: 'Type to search   Left/Right chapters   Up/Down read   PgUp/PgDn page',
    controls: 'Mouse and gamepad',
    saves: 'Save and load',
    wording: [
      ['In this browser version, the mouse', 'The mouse'],
      ['In the browser the mouse', 'The mouse'],
      ['Browser options can enable', 'Game options can enable'],
      ['in the browser options', 'in the standalone options'],
    ],
    saveHelp: [
      'Save at a bed or through Options > Save/load game while Jake can move freely. Loading starts at the current room entrance.',
      'Export an .srm backup after saving. Import from Options on the standalone start screen. An import replaces all stored games.',
      'To load a game, choose Start game, then Start saved game at the title. Choose Four save slots before starting to use games 3 and 4.',
    ],
  },
  de: {
    back: 'Zurück',
    keys: 'Tippen sucht   Links/Rechts Kapitel   Hoch/Runter lesen   Bildtasten blättern',
    controls: 'Maus und Gamepad',
    saves: 'Speichern und laden',
    wording: [
      ['In dieser Browserversion positioniert die Maus', 'Die Maus positioniert'],
      ['Im Browser positioniert die Maus', 'Die Maus positioniert'],
      ['Über die Browseroptionen', 'Über die Spieloptionen'],
      ['in den Browseroptionen', 'in den Standalone-Optionen'],
    ],
    saveHelp: [
      'Speichere an einem Bett oder unter Optionen > Spiel speichern/laden, solange Jake sich frei bewegen kann. Beim Laden beginnt er am Eingang des aktuellen Raums.',
      'Exportiere nach dem Speichern eine .srm-Sicherung. Importiere über die Optionen im Standalone-Startbildschirm. Der Import ersetzt alle gespeicherten Spiele.',
      'Wähle zum Laden Spiel starten und dann Gesichertes Spiel starten im Titelmenü. Aktiviere vor dem Start Vier Speicherplätze, um Spiel 3 und 4 zu verwenden.',
    ],
  },
};

const BODY = [0xce, 0xe7, 0xc7],
  PANEL = [0x0c, 0x20, 0x13],
  HEADING = [0x15, 0x36, 0x1d],
  STRIPE = [0x10, 0x29, 0x18],
  RULE = [0x29, 0x56, 0x30];
// The search field's text cursor width in menu pixels.
const CURSOR_WIDTH = 2;
const ROW = 14,
  INSET = 8,
  GUTTER = 12,
  COLUMN_GAP = 12;

// Long names and custom bindings still fit their column at small window sizes.
function fitLines(font, text, width) {
  return wrap(font, text, width).flatMap((line) => {
    if (font.measure(line) <= width) return [line];
    const parts = [];
    let part = '';
    for (const char of line) {
      if (part && font.measure(part + char) > width) {
        parts.push(part);
        part = '';
      }
      part += char;
    }
    return [...parts, part];
  });
}

// The rows of one chapter, or of its entries that match (search); count is the number
// of entries shown, as the page counts its results.
function chapterRows(id, font, width, { language, inputText, readingText }, matches = null) {
  const copy = MANUAL_COPY[language],
    labels = COPY[language],
    rows = [],
    shown = (entry) => !matches || matches(entry);
  let count = 0;
  const chunk = (text, colour, background, marker = false) => {
    for (const left of fitLines(font, text, width)) rows.push({ left, colour, background, marker });
  };
  const card = (title) => {
    if (rows.length) rows.push({});
    chunk(title, BRIGHT, HEADING, true);
  };
  const table = (headings, entries, valueWidth) => {
    rows.push({ background: PANEL });
    const leftWidth = width - COLUMN_GAP - valueWidth;
    const addRow = ([label, value], background) => {
      const left = fitLines(font, label, leftWidth);
      const right = fitLines(font, String(value), valueWidth);
      for (let i = 0; i < Math.max(left.length, right.length); i++)
        rows.push({
          left: left[i],
          right: right[i],
          rightWidth: valueWidth,
          colour: BODY,
          background,
        });
    };
    addRow(headings, HEADING);
    entries.forEach((entry, i) => addRow(entry, i % 2 ? STRIPE : PANEL));
  };
  const article = (entry) => {
    count++;
    const saveOptions = entry.id === SAVE_ARTICLE;
    const title = saveOptions
      ? labels.saves
      : entry.id === 'browser-controls'
        ? labels.controls
        : readingText(
            entry.name ? `${entry.name} - ${entry.title[language]}` : entry.title[language],
          );
    card(title);
    const paragraphs = saveOptions ? labels.saveHelp : [readingText(entry.text[language])];
    paragraphs.forEach((text, i) => {
      if (i) rows.push({ background: PANEL });
      chunk(text, BODY, PANEL);
    });
    if (entry.bindings) {
      const keys = BINDABLE.map((name) => [CONTROL_ACTIONS[name][language], inputText(name)]);
      keys.push([copy.pauseAction, 'P']);
      table([copy.action, copy.binding], keys, Math.floor(width * 0.35));
    }
  };
  for (const entry of MANUAL_ARTICLES.filter((entry) => entry.chapter === id && shown(entry)))
    article(entry);
  if (id === 'equipment') {
    for (const category of ['weapon', 'armor']) {
      const items = MANUAL_EQUIPMENT.filter((item) => item.category === category && shown(item));
      if (!items.length) continue;
      count += items.length;
      card(copy[category]);
      chunk(copy.tableNote, MUTED, PANEL);
      table(
        [copy.name, copy.strength],
        items.map((item) => [item.name, item.requiredStrength]),
        Math.min(font.measure(copy.strength), Math.floor(width * 0.45)),
      );
    }
  }
  if (id === 'magic') {
    const spells = MANUAL_SPELLS.filter(shown);
    if (spells.length) {
      if (rows.length) rows.push({});
      chunk(copy.spell, BRIGHT);
    }
    for (const spell of spells) article(spell);
  }
  return { rows, count };
}

// The standalone's own save article replaces the page's (COPY.saveHelp).
const SAVE_ARTICLE = 'browser-save-options';
// Search as on the page (manual.mjs): both languages, the original names and the
// resolved current bindings; the standalone's own save texts count for its article.
function searchMatcher(query, bindings) {
  return (entry) =>
    manualMatches(
      entry,
      query,
      ['en', 'de']
        .map((code) =>
          [
            resolveControlText(
              `${entry.title?.[code] ?? ''} ${entry.text?.[code] ?? ''}`,
              bindings,
              code,
            ),
            ...(entry.id === SAVE_ARTICLE ? COPY[code].saveHelp : []),
          ].join(' '),
        )
        .join(' '),
    );
}
// The rows of every chapter with results, each under its chapter title; every row
// names its chapter (the sidebar follows the visible result).
function searchRows(font, width, context, matches) {
  const rows = [];
  let count = 0;
  MANUAL_CHAPTERS.forEach((chapter, index) => {
    const found = chapterRows(chapter.id, font, width, context, matches);
    if (!found.count) return;
    count += found.count;
    const title = fitLines(font, chapter.title[context.language], width).map((left) => ({
      left,
      colour: BRIGHT,
    }));
    for (const row of [...(rows.length ? [{}] : []), ...title, ...found.rows])
      rows.push({ ...row, chapter: index });
  });
  return { rows, count };
}

export function createHandbook({ language, bindings, inputText, arrowNames }) {
  const copy = MANUAL_COPY[language],
    labels = COPY[language];
  const readingText = (text) => {
    const standalone = labels.wording.reduce(
      (copy, [browser, native]) => copy.replaceAll(browser, native),
      text,
    );
    return resolveControlText(standalone.replaceAll('→', '>'), bindings, language).replace(
      /[↑↓←→]/g,
      (arrow) => arrowNames[arrow],
    );
  };
  let chapter = 0,
    top = 0,
    navTop = 0,
    pageRows = 1,
    lastTop = 0,
    // The search text; while it is not empty the body shows the results, and
    // active is the chapter of the first visible result (null without results).
    query = '',
    active = 0,
    hit;
  const scrollTo = (next) => {
    next = Math.max(0, Math.min(lastTop, next));
    if (next === top) return false;
    top = next;
    return true;
  };
  function search(text) {
    if (text === query) return false;
    query = text;
    top = 0;
    lastTop = 0;
    return true;
  }
  // Choosing a chapter ends the search, as returning to a chapter does on the page.
  function choose(index) {
    if (index < 0 || index >= MANUAL_CHAPTERS.length) return false;
    const searching = query !== '';
    search('');
    if (index === chapter && !searching) return false;
    chapter = index;
    top = 0;
    lastTop = 0;
    return true;
  }
  return {
    // Typed text (the host's text input while the handbook is open).
    text(chars) {
      const printable = [...chars].filter((char) => char >= ' ').join('');
      return printable ? search(query + printable) : false;
    },
    action(name) {
      if (name === 'erase') return search([...query].slice(0, -1).join(''));
      // Back first clears the search; without one the menu closes the handbook.
      if (name === 'back') return search('');
      if (name === 'left' || name === 'right') {
        const step = name === 'left' ? -1 : 1;
        return choose((query ? (active ?? chapter) : chapter) + step);
      }
      const page = Math.max(1, pageRows - 1);
      const step = {
        up: -1,
        down: 1,
        'wheel-up': -3,
        'wheel-down': 3,
        'page-up': -page,
        'page-down': page,
      }[name];
      return step ? scrollTo(top + step) : false;
    },
    pointer(x, y, click) {
      if (!click || !hit) return false;
      const { navX, navRight, navY, navRows, backX, right, headerY, field } = hit;
      if (x >= backX && x < right && y >= headerY && y < headerY + ROW) return 'back';
      // The search field always has the input; a click on it shows the cursor at once.
      if (field && x >= field.left && x < field.right && y >= headerY && y < headerY + ROW)
        return true;
      if (x < navX || x >= navRight || y < navY) return false;
      const line = navRows[Math.floor((y - navY) / ROW)];
      return line ? choose(line.index) : false;
    },
    // cursor: whether the blinking text cursor is shown now (menu.mjs).
    render(image, font, { cursor = true } = {}) {
      const w = Math.min(620, image.width - 8),
        h = Math.min(460, image.height - 8),
        x = Math.floor((image.width - w) / 2),
        y = Math.floor((image.height - h) / 2),
        right = x + w - INSET,
        headerY = y + INSET,
        footerY = y + h - INSET - ROW,
        navX = x + INSET,
        navW = Math.min(138, Math.floor(w * 0.36)),
        bodyX = navX + navW + GUTTER,
        bodyW = right - bodyX - INSET,
        titleY = headerY + ROW + INSET,
        navY = titleY + ROW + 2;
      if (bodyW < 64 || footerY <= navY) {
        hit = null;
        return;
      }
      drawWindow(image, x, y, w, h);
      font.draw(image, navX, headerY + 3, copy.title, BRIGHT);
      const backX = right - font.measure(labels.back) - 2 * INSET;
      fillRect(image, backX, headerY, right - backX, ROW, HEADING);
      font.draw(image, backX + INSET, headerY + 3, labels.back, BODY);
      // The search field between the title and Back. It has the input whenever the
      // handbook is open: a bright frame and a blinking cursor at the end of the text,
      // before the page's placeholder while the field is empty.
      const fieldX = navX + font.measure(copy.title) + 2 * INSET,
        fieldRight = backX - INSET,
        field = fieldRight - fieldX >= 4 * INSET ? { left: fieldX, right: fieldRight } : null;
      if (field) {
        const fieldW = fieldRight - fieldX;
        fillRect(image, fieldX, headerY, fieldW, ROW, LINE);
        fillRect(image, fieldX + 1, headerY + 1, fieldW - 2, ROW - 2, PANEL);
        const room = fieldW - 2 * INSET - CURSOR_WIDTH;
        let shownText = query;
        // The end of a long search text stays visible.
        while (font.measure(shownText) > room && shownText.length) shownText = shownText.slice(1);
        const textX = fieldX + INSET,
          cursorX = textX + font.measure(shownText);
        if (query) font.draw(image, textX, headerY + 3, shownText, BODY);
        else font.draw(image, cursorX + CURSOR_WIDTH + 2, headerY + 3, copy.placeholder, MUTED);
        if (cursor) fillRect(image, cursorX, headerY + 2, CURSOR_WIDTH, ROW - 4, BRIGHT);
      }
      fillRect(image, navX, titleY - 5, right - navX, 1, RULE);
      font.draw(image, navX + INSET, titleY + 2, copy.chapters, MUTED);
      const context = { language, inputText, readingText };
      const found = query
        ? searchRows(font, bodyW - 2 * INSET, context, searchMatcher(query, bindings))
        : chapterRows(MANUAL_CHAPTERS[chapter].id, font, bodyW - 2 * INSET, context);
      const heading = query
        ? `${copy.results}: ${found.count}`
        : MANUAL_CHAPTERS[chapter].title[language];
      const titleLines = fitLines(font, heading, bodyW);
      titleLines.forEach((text, i) => font.draw(image, bodyX, titleY + i * ROW + 2, text, BRIGHT));
      const bodyY = navY + (titleLines.length - 1) * ROW;
      pageRows = Math.max(0, Math.floor((footerY - bodyY - 4) / ROW));
      const rows = found.rows.length
        ? found.rows
        : fitLines(font, copy.empty, bodyW - 2 * INSET).map((left) => ({ left, colour: MUTED }));
      lastTop = Math.max(0, rows.length - pageRows);
      top = Math.min(top, lastTop);
      active = query
        ? (rows.slice(top).find((row) => row.chapter !== undefined)?.chapter ?? null)
        : chapter;
      const sections = MANUAL_CHAPTERS.flatMap((entry, index) =>
        fitLines(font, entry.title[language], navW - 2 * INSET).map((text) => ({ index, text })),
      );
      const navCount = Math.max(0, Math.floor((footerY - navY - 4) / ROW));
      const first = Math.max(
        0,
        sections.findIndex(({ index }) => index === active),
      );
      const end = sections.findLastIndex(({ index }) => index === active) + 1;
      navTop = Math.min(first, Math.max(0, end - navCount, navTop));
      const navRows = sections.slice(navTop, navTop + navCount);
      navRows.forEach(({ index, text }, i) => {
        const rowY = navY + i * ROW;
        const selected = index === active;
        fillRect(image, navX, rowY, navW, ROW, selected ? ACTIVE : PANEL);
        if (selected) fillRect(image, navX, rowY, 2, ROW, LINE);
        font.draw(image, navX + INSET, rowY + 3, text, selected ? BRIGHT : BODY);
      });
      hit = { navX, navRight: navX + navW, navY, navRows, backX, right, headerY, field };

      rows
        .slice(top, top + pageRows)
        .forEach(({ left, right, rightWidth, colour, background, marker }, i) => {
          const rowY = bodyY + i * ROW;
          if (background) fillRect(image, bodyX, rowY, bodyW, ROW, background);
          if (marker) fillRect(image, bodyX, rowY, 2, ROW, LINE);
          if (left) font.draw(image, bodyX + INSET, rowY + 3, left, colour);
          if (right) font.draw(image, bodyX + bodyW - INSET - rightWidth, rowY + 3, right, colour);
        });
      if (lastTop && pageRows) {
        const track = pageRows * ROW;
        const thumb = Math.max(6, Math.floor((track * pageRows) / rows.length));
        fillRect(image, right - 2, bodyY, 2, track, RULE);
        fillRect(
          image,
          right - 2,
          bodyY + Math.floor(((track - thumb) * top) / lastTop),
          2,
          thumb,
          MUTED,
        );
      }
      fillRect(image, navX, footerY - 2, right - navX, 1, RULE);
      const footer =
        font.measure(labels.keys) <= right - navX
          ? labels.keys
          : labels.keys.split('   ').slice(0, 2).join('   ');
      font.draw(image, navX, footerY + 3, footer, MUTED);
    },
  };
}
