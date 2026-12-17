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
