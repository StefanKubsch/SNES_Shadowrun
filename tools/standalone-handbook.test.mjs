import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_BINDINGS } from '../src/browser/controls.mjs';
import { createHandbook } from '../standalone/js/handbook.mjs';
import { Menu } from '../standalone/js/menu.mjs';
import { StartScreen } from '../standalone/js/start-screen.mjs';

function openHandbook(width, height, inputText = (name) => name) {
  const view = createHandbook({
    language: 'de',
    bindings: DEFAULT_BINDINGS,
    inputText,
    arrowNames: { '↑': 'Pfeil hoch', '↓': 'Pfeil runter', '←': 'Pfeil links', '→': 'Pfeil rechts' },
  });
  const draws = [];
  const font = {
    measure: (text) => text.length * 5,
    draw: (_, x, y, text) => draws.push({ x, y, text, end: x + font.measure(text) }),
  };
  const menu = new Menu(font, {});
  menu.show({ view });
  const render = () => {
    draws.length = 0;
    menu.render(width, height);
    return draws.map(({ text }) => text);
  };
  return { menu, render, draws };
}

test('handbook keeps chapters available while reading and supports returning by mouse', () => {
  const { menu, render, draws } = openHandbook(640, 480);
  assert.ok(render().includes('Spielbeginn'));
  const sidebar = draws.find(({ text }) => text === 'Waffen & Rüstungen');
  menu.pointer(sidebar.x, sidebar.y, true);
  const firstPage = render();
  assert.ok(firstPage.includes('Benötigte Stärke'));
  assert.ok(firstPage.some((text) => text.includes('Die Maus positioniert')));
  menu.action('page-down');
  const secondPage = render();
  assert.ok(secondPage.includes('Benötigte Stärke'));
  assert.notDeepEqual(firstPage, secondPage);
  assert.ok(secondPage.includes('Matrix'));
  menu.action('right');
  assert.ok(render().includes('Kampf & Begleiter'));
  const back = draws.find(({ text }) => text === 'Zurück');
  menu.pointer(back.x, back.y, true);
  assert.equal(menu.open, false);
});

test('the start screen opens the handbook directly without starting the game', () => {
  const draws = [];
  const font = {
    height: 8,
    measure: (text) => text.length * 5,
    draw: (_, x, y, text) => draws.push({ x, y, text }),
  };
  const options = { items: () => [] };
  const load = { items: () => [] };
  const view = {};
  const menu = new Menu(font, options);
  const start = new StartScreen({ draw() {}, setOverlay() {} }, font, null, (key) => key, {
    start: () => assert.fail('Unexpected game start'),
    load: () => menu.show(load),
    menu: () => menu.show(),
    handbook: () => menu.show({ view }),
    quit: () => assert.fail('Unexpected quit'),
  });
  const handbook = draws.find(({ text }) => text === 'handbook');
  start.pointer(handbook.x, handbook.y, true);
  assert.equal(menu.page.page.view, view);
  assert.equal(start.active, true);
  menu.action('back');
  assert.equal(menu.open, false);
  start.action('accept');
  assert.equal(menu.page.page.view, view);
  menu.action('back');
  start.action('up');
  start.action('accept');
  assert.equal(menu.page.page, options);
  menu.close();
  start.action('up');
  start.action('accept');
  assert.equal(menu.page.page, load);
});

test('Continue is the default when available and all seven entries fit the start screen', () => {
  const draws = [];
  const font = {
    height: 8,
    measure: (text) => text.length * 5,
    draw: (_, x, y, text) => draws.push({ x, y, text }),
  };
  const activated = [];
  const start = new StartScreen({ draw() {}, setOverlay() {} }, font, null, (key) => key, {
    start: () => activated.push('start'),
    resume: () => activated.push('resume'),
    quit: () => activated.push('quit'),
  });
  assert.ok(!draws.some(({ text }) => text === 'resume'));
  start.action('accept');
  draws.length = 0;
  start.setContinue(true);
  start.action('accept');
  const quit = draws.find(({ text }) => text === 'quit');
  assert.ok(quit.y + font.height <= 224);
  start.pointer(quit.x, quit.y, true);
  start.setContinue(false);
  start.action('down');
  start.action('accept');
  assert.deepEqual(activated, ['start', 'resume', 'quit', 'start']);
});

test('handbook wraps long bindings in a narrow window without colliding with descriptions', () => {
  const { menu, render, draws } = openHandbook(320, 240, () => 'A'.repeat(43));
  menu.action('right');
  const bindingFragments = new Set();
  for (let i = 0; i < 30 && menu.dirty; i++) {
    render();
    for (const { y, x, end, text } of draws.filter(({ text }) => /^A{2,}$/.test(text))) {
      bindingFragments.add(text);
      assert.ok(end < 320);
      const description = draws.find((draw) => draw.y === y && draw.x < x && draw.x > 120);
      if (description) assert.ok(description.end < x);
    }
    menu.action('page-down');
  }
  assert.ok(bindingFragments.size > 1);
});

test('typing searches the handbook in both languages and back clears the search first', () => {
  const { menu, render } = openHandbook(640, 480);
  assert.equal(menu.typing, true);
  // An English original item name finds its equipment row; the heading counts results.
  menu.text('ares');
  let page = render();
  assert.ok(page.includes('ares'));
  assert.ok(page.some((text) => /^Treffer: [1-9]/.test(text)));
  assert.ok(page.includes('Waffen & Rüstungen'));
  // An original English spell name finds its German article.
  menu.action('erase');
  menu.action('erase');
  menu.action('erase');
  menu.action('erase');
  assert.ok(render().includes('Waffe, Zauber oder Thema …'));
  menu.text('freeze');
  page = render();
  assert.ok(page.some((text) => text.startsWith('Freeze')));
  menu.text('zzzz');
  page = render();
  assert.ok(page.includes('Treffer: 0'));
  assert.ok(page.some((text) => text.startsWith('Keine Treffer.')));
  // Back clears the search, a second back closes the handbook.
  menu.action('back');
  assert.equal(menu.open, true);
  assert.ok(render().includes('Spielbeginn'));
  menu.action('back');
  assert.equal(menu.open, false);
});

test('choosing a chapter ends the search, as returning to a chapter does on the page', () => {
  const { menu, render, draws } = openHandbook(640, 480);
  menu.text('karma');
  assert.ok(render().some((text) => text.startsWith('Treffer: ')));
  const chapter = draws.find(({ text }) => text === 'Matrix');
  menu.pointer(chapter.x, chapter.y, true);
  const page = render();
  assert.ok(!page.some((text) => text.startsWith('Treffer: ')));
  assert.ok(page.includes('Waffe, Zauber oder Thema …'));
});

test('the search field shows its input: a blinking cursor that a click or typing shows at once', () => {
  const { menu, render, draws } = openHandbook(640, 480);
  render();
  // The cursor blinks while the handbook is open; the host wakes for the next change.
  const wait = menu.wakeIn();
  assert.ok(wait > 0 && wait <= 530);
  const placeholder = draws.find(({ text }) => text === 'Waffe, Zauber oder Thema …');
  menu.pointer(placeholder.x, placeholder.y, true);
  assert.equal(menu.cursor, true);
  assert.ok(render().includes('Waffe, Zauber oder Thema …'));
  menu.close();
  assert.equal(menu.wakeIn(), -1);
});
