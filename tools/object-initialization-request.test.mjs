import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeObject } from '../src/game/object-initialize.mjs';
import { LAST_CREATION_SLOT } from '../src/state/object-creation.mjs';
import { setObjectWord, objectWord, detachObjectStorage } from '../src/state/objects.mjs';
import { blankMemory } from './state-storage-contract.mjs';

for (const detached of [false, true]) {
  test(`initialization accepts immutable inputs and publishes before content (${detached})`, () => {
    const mem = blankMemory();
    if (detached) detachObjectStorage(mem.wram);
    setObjectWord(mem, 'kind', LAST_CREATION_SLOT, 0xffff);
    const request = Object.freeze({ kind: 0x8001, x: 0x4001, y: 2, height: 3 }),
      publications = [],
      failure = new Error('content unavailable');
    mem.read8 = () => {
      assert.deepEqual(publications, [[LAST_CREATION_SLOT, 2]]);
      throw failure;
    };
    assert.throws(
      () =>
        initializeObject(mem, request, (slot, twice) => {
          assert.equal(objectWord(mem, 'kind', slot), 0x8001);
          assert.equal(objectWord(mem, 'x', slot), 4);
          assert.equal(objectWord(mem, 'height', slot), 12);
          publications.push([slot, twice]);
        }),
      (error) => error === failure,
    );
    assert.equal(request.kind, 0x8001);
    assert.equal(request.x, 0x4001);
  });
  test(`a full object table neither reads inputs nor publishes completion (${detached})`, () => {
    const mem = blankMemory();
    if (detached) detachObjectStorage(mem.wram);
    const request = {
      get kind() {
        return assert.fail('input read before allocation');
      },
    };
    assert.equal(
      initializeObject(mem, request, () => assert.fail('publication without allocation')),
      undefined,
    );
  });
}
