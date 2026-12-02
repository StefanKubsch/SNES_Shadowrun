import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { noticeState } from '../src/state/notices.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { noticeText, noticeEffectSound } from '../src/content/notices.mjs';
import { noticeTimeoutSequence } from '../src/game/notice-timeout.mjs';
import { SequenceRunner } from '../src/system/sequence-runner.mjs';
import { memberMenuState } from '../src/state/member-menu.mjs';
import { soundState } from '../src/state/sound.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true]) {
  test(`notice slots preserve free/replacement order and duration widths (${detached ? 'live' : 'fixture'})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
      state = noticeState(mem);
    state.slots[1].frames = 37;
    if (detached) {
      detachObjectWork(mem.wram);
      detachScratchSlots(mem.wram);
      detachWindowsText(mem.wram);
    }
    state.resetWindows();
    assert.equal(state.slots[1].frames, 37);
    assert.equal(state.chooseSlot(), 3);
    assert.equal(memberMenuState(mem).hasNotices, false);
    for (const [index, frames] of [20, 10, 10, 20].entries()) {
      state.slots[index].window = index * 2;
      state.slots[index].frames = frames;
    }
    assert.equal(state.chooseSlot(), 1);
    for (const slot of state.slots) slot.frames = 5;
    assert.equal(state.chooseSlot(), 0);
    assert.equal(memberMenuState(mem).hasNotices, true);
    state.slots[2].window = -1;
    assert.equal(state.chooseSlot(), 2);
    state.effectFrames = 0x10001;
    assert.equal(mem.read16(W.WRAM + W.NOTICE_EFFECT_FRAMES), 1);
  });
  test(`zero notice duration wraps and inactive slots do not count down (${detached ? 'live' : 'fixture'})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectWork(mem.wram);
      detachScratchSlots(mem.wram);
      detachWindowsText(mem.wram);
    }
    const state = noticeState(mem);
    state.resetWindows();
    state.slots[0].window = 0;
    state.slots[0].frames = 0;
    state.slots[1].window = 2;
    state.slots[1].frames = 2;
    state.slots[3].frames = 10;
    const runner = new SequenceRunner(noticeTimeoutSequence({ a: { mem } }, {}));
    runner.run(20);
    assert.equal(runner.done, true);
    assert.equal(state.slots[0].frames, 0xffff);
    assert.equal(state.slots[1].frames, 1);
    assert.equal(state.slots[3].frames, 10);
  });
  test(`notice effect failure retains elapsed time before publishing sound (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectWork(mem.wram);
      detachScratchSlots(mem.wram);
      detachWindowsText(mem.wram);
    }
    const state = noticeState(mem),
      sound = soundState(mem.wram);
    state.resetWindows();
    state.effectFrames = 2;
    sound.object = 0x1234;
    sound.effect = 0x5678;
    sound.level = 0x9abc;
    sound.voices = 0xdef0;
    const failure = new Error('random observation failed'),
      h = {
        a: {
          mem,
          busRead: () => {
            throw failure;
          },
        },
      },
      runner = new SequenceRunner(noticeTimeoutSequence(h, {}));
    assert.throws(
      () => runner.run(20),
      (error) => error === failure,
    );
    assert.equal(state.effectFrames, 1);
    assert.deepEqual(
      [sound.object, sound.effect, sound.level, sound.voices],
      [0x1234, 0x5678, 0x9abc, 0xdef0],
    );
  });
  test(`notice fitting captures shape and publishes only size after measurement (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectWork(mem.wram);
      detachScratchSlots(mem.wram);
      detachWindowsText(mem.wram);
    }
    const state = noticeState(mem),
      opening = state.opening,
      id = noticeText(mem, 64),
      codes = new TextEncoder().encode('word '.repeat(20));
    mem.language = new Map([[id, codes]]);
    state.frames = 240;
    state.textNumber = 64;
    Object.assign(opening, { left: 2, top: 17, columns: 15, rows: 3, attributes: 2048 });
    state.windows.nextTile = 0x2027;
    const read = mem.read8.bind(mem),
      failure = new Error('glyph unavailable');
    let fail = true;
    mem.read8 = (at) => {
      if (at >= 0x81ac0c && at < 0x81ac8c) {
        if (fail) throw failure;
        opening.left = 5;
        opening.top = 7;
        opening.attributes = 0x1234;
        state.textNumber = 65;
      }
      return read(at);
    };
    assert.throws(
      () => state.fitWindow(),
      (error) => error === failure,
    );
    assert.deepEqual([opening.rows, opening.columns], [3, 15]);
    fail = false;
    state.fitWindow();
    assert.ok(opening.rows > 3 || opening.columns > 15);
    assert.deepEqual(
      [opening.left, opening.top, state.attributes, state.textNumber],
      [5, 7, 0x1234, 65],
    );
    assert.equal(state.text, 7, 'notice text retains its shared opening-top argument');
  });
}

test('notice text retains its bank limit and effect arguments match the source table', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  assert.equal(noticeText(mem, 0x8000), noticeText(mem, 0));
  assert.throws(
    () => noticeText(mem, 0x7fff),
    (error) =>
      error.taskBoundary === true &&
      error.reason === 'notice_text_required' &&
      error.text === 0x7fff,
  );
  for (let index = 0; index < 3; index++)
    assert.equal(noticeEffectSound(mem, index), mem.read16(0x80ff73 + 2 * index));
});
