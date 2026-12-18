import assert from 'node:assert/strict';
import test from 'node:test';
import { Menu } from '../standalone/js/menu.mjs';

test('menu values share one centre and the same arrow targets across rows', () => {
  const draws = [];
  const font = {
    measure: (text) => [...text].reduce((width, char) => width + (char === '<' ? 4 : 5), 0),
    draw: (_, x, y, text) => draws.push({ x, y, text }),
  };
  const rates = ['50 Hz', 'Automatic, 60 Hz'];
  let rate = 0;
  let brightness = 0;
  let activated = false;
  const menu = new Menu(font, {
    title: () => 'Video',
    items: () => [
      {
        label: () => 'Rate',
        value: () => rates[rate],
        samples: () => rates,
        adjust: (step) => (rate += step),
        canAdjust: (step) => rate + step >= 0 && rate + step < rates.length,
      },
      {
        label: () => 'Brightness',
        value: () => `${brightness}%`,
        samples: () => ['-50%', '50%'],
        adjust: (step) => (brightness += step),
      },
      { label: () => 'Display', value: () => 'Window', activate: () => (activated = true) },
    ],
  });
  const render = () => {
    draws.length = 0;
    menu.render(640, 480);
  };
  const at = (text) => draws.find((draw) => draw.text === text);
  const centre = (text) => at(text).x + font.measure(text) / 2;
  const click = ({ x, y }) => menu.pointer(x, y, true);

  menu.show();
  render();
  const rateCentre = centre('50 Hz');
  const rightArrow = at('>').x;
  assert.ok(Math.abs(centre('0%') - rateCentre) <= 0.5);
  assert.ok(Math.abs(centre('Window') - rateCentre) <= 0.5);
  assert.equal(at('<'), undefined);

  click({ x: Math.floor(rateCentre), y: at('50 Hz').y });
  assert.equal(rate, 0);
  click(at('>'));
  render();
  assert.ok(Math.abs(centre(rates[1]) - rateCentre) <= 0.5);
  assert.equal(at('>'), undefined);
  const leftArrow = at('<').x;

  menu.action('down');
  render();
  assert.equal(at('<').x, leftArrow);
  assert.equal(at('>').x, rightArrow);
  click(at('<'));
  assert.equal(brightness, -1);
  click(at('>'));
  assert.equal(brightness, 0);

  click(at('Window'));
  assert.equal(activated, true);
});

test('a volume slider draws its reading over the fill and accepts mouse and step input', () => {
  const draws = [];
  const font = {
    measure: (text) => text.length * 5,
    draw: (_, x, y, text) => draws.push({ x, y, text }),
  };
  let level = -20;
  const menu = new Menu(font, {
    title: () => 'Audio',
    items: () => [
      { label: () => 'Other setting' },
      {
        label: () => 'Volume',
        value: () => (level === -40 ? 'Off' : `${level} dB`),
        slider: {
          position: () => (level + 40) / 40,
          set: (position) => (level = Math.round(position * 40) - 40),
        },
        adjust: (step) => (level += step),
        canAdjust: (step) => level + step >= -40 && level + step <= 0,
      },
    ],
  });
  menu.show();
  const middle = menu.render(320, 240);
  const { left, right } = menu.layout.valueColumn;
  const reading = draws.find(({ text }) => text === '-20 dB');
  assert.equal(reading.x + font.measure(reading.text) / 2, (left + right) / 2);
  const pixel = (image, x) => {
    const offset = (reading.y * image.width + x) * 4;
    return [...image.pixels.subarray(offset, offset + 4)];
  };
  const full = pixel(middle, left + 1);
  const empty = pixel(middle, right - 2);
  assert.notDeepEqual(full, empty);

  menu.pointer(left, reading.y, true);
  assert.equal(menu.page.index, 1);
  assert.equal(level, -40);
  draws.length = 0;
  assert.deepEqual(pixel(menu.render(320, 240), left + 1), empty);
  assert.ok(draws.some(({ text }) => text === 'Off'));
  menu.action('left');
  assert.equal(level, -40);
  menu.action('right');
  assert.equal(level, -39);

  menu.pointer(right - 1, reading.y, true);
  assert.equal(level, 0);
  assert.deepEqual(pixel(menu.render(320, 240), right - 2), full);
});

test('a page chooses its first entry itself: the quit question starts on No', () => {
  const font = { measure: (text) => text.length * 5, draw() {} };
  let quit = false;
  const question = {
    title: () => 'Quit the game?',
    chosen: 1,
    items: () => [
      { label: () => 'Yes', activate: () => (quit = true) },
      { label: () => 'No', activate: (menu) => menu.back() },
    ],
  };
  const menu = new Menu(font, { title: () => 'Options', items: () => [] });
  menu.show(question);
  assert.equal(menu.page.index, 1);
  menu.action('accept');
  assert.equal(quit, false);
  assert.equal(menu.open, false);
  menu.show();
  menu.enter(question);
  assert.equal(menu.page.index, 1);
  menu.action('up');
  menu.action('accept');
  assert.equal(quit, true);
});
