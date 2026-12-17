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
  const view = {};
  const menu = new Menu(font, options);
  const start = new StartScreen({ draw() {}, setOverlay() {} }, font, null, (key) => key, {
    start: () => assert.fail('Unexpected game start'),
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
