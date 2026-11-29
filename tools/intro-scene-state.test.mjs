import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { introSceneState, INTRO_RESOURCES } from '../src/state/intro-scene.mjs';
import { setUpIntroWindow } from '../src/intro/intro-scene.mjs';
for (const detached of [false, true])
  test(`intro window retains source/copy/mode order and shared title fields (${detached})`, () => {
    const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map()),
      { mem } = side;
    if (detached) {
      detachObjectStorage(mem.wram);
      detachFrontend(mem.wram);
      detachSceneRoom(mem.wram);
    }
    const state = introSceneState(mem.wram),
      expected = Array.from({ length: 14 }, (_, n) => mem.read8(0x81d687 + n));
    mem.write8(INTRO_RESOURCES.window, 0x99);
    const order = [],
      m = {
        mem,
        wram: mem.wram,
        video: {
          transfer(channel, record, fields) {
            order.push(fields.join(','));
            assert.equal(channel, 7);
            assert.equal(record.source, INTRO_RESOURCES.window);
            if (order.length === 1) assert.equal(mem.read8(record.source), 0x99);
            else
              assert.deepEqual(
                Array.from({ length: 14 }, (_, n) => mem.read8(record.source + n)),
                expected,
              );
          },
          enableHdma: () => order.push('enable'),
          setWindowAreas: () => order.push('areas'),
          setMainWindowLayers: () => order.push('layers'),
          setWindowLogicBytes: () => order.push('logic'),
        },
      };
    setUpIntroWindow(m);
    assert.deepEqual(order, ['source', 'mode,target,bank', 'enable', 'areas', 'layers', 'logic']);
    state.title.position = 0xabcd;
    assert.equal(state.title.prologueScroll, 0xabcd);
    state.objects.near.slot(8).animation = 0x1234;
    assert.equal(state.objects.far.slot(0).animation, 0x1234);
  });
