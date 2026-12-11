import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { taskAllocationState, TASK_ALLOCATION } from './task-oracle/task-allocation.mjs';
import { appendTask } from './task-oracle/task-append.mjs';
import * as V from './original-vm-layout.mjs';
function fixture(argumentBytes = 2) {
  const side = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map()),
    { mem, a } = side;
  a.dataBank = 0x81;
  const read8 = mem.read8.bind(mem),
    read16 = mem.read16.bind(mem);
  mem.read8 = (at) =>
    at === V.SCRIPT_ARGUMENT_BYTES
      ? argumentBytes
      : at === 0x828000
        ? 1
        : at === 0x828001
          ? 2
          : read8(at);
  mem.read16 = (at) =>
    at === V.SCRIPT_BANKS ? 0xab82 : at === V.SCRIPT_POINTERS ? 0x8000 : read16(at);
  mem.write16Bank0(V.HEAP_SIZE_WORD, 100);
  mem.write16Bank0(V.HEAP_NEXT_WORD, 0);
  mem.write16Bank0(V.TASK_FREE_LIST, 0);
  mem.write16Bank0(V.TASK_LIST_HEAD, 2);
  mem.write16Bank0(V.TASK_NEXT, 2);
  mem.write16Bank0(0, 0x1234);
  return side;
}
test('compatibility allocation retains live split requests, pointer overlap and argument carry', () => {
  const { mem, a } = fixture(),
    state = taskAllocationState(a),
    write = mem.write16.bind(mem);
  mem.write16 = (at, value) => {
    write(at, value);
    if (at === 0x810000 + V.HEAP_NEXT_WORD) write(0x810000 + V.HEAP_REQUEST, 28);
  };
  assert.deepEqual(appendTask(a, 0), { slot: 0, head: 2 });
  assert.equal(state.frameSize, 26);
  assert.equal(state.request, 28);
  assert.equal(state.heap(0).next, 30);
  assert.equal(state.heap(0).size, 0x801c);
  assert.equal(state.heap(30).size, 68);
  assert.equal(state.heap(30).next, 0);
  assert.equal(state.frame, V.HEAP_DATA);
  assert.equal(state.headerBank, 0xd682);
  assert.equal(mem.read16Bank0(V.HEAP_DATA + V.FRAME_RETURN), V.HEAP_DATA + V.FRAME_RETURN_BASE);
  assert.equal(mem.read16Bank0(V.HEAP_DATA + V.FRAME_OPERAND_STACK), 0x3ed);
  assert.equal(mem.read16Bank0(0x3ee), 0x1234);
  assert.equal(mem.read16Bank0(V.HEAP_DATA), 0x8002);
  assert.equal(mem.read8(V.HEAP_DATA + 2), 0x82);
  assert.equal(mem.read16Bank0(V.HEAP_DATA + 3), 0);
  assert.equal(state.task(0).next, 2);
  assert.equal(state.task(2).previous, 0);
  assert.equal(state.task(0).frame, V.HEAP_DATA);
  assert.equal(state.freeTask, 2);
  assert.equal(state.head, 0);
});
for (const [bytes, freeTask, reason] of [
  [1, 0, 'script_arguments_required'],
  [0, 0xffff, 'task_slot_required'],
])
  test(`compatibility allocation retains writes before ${reason}`, () => {
    const { a } = fixture(bytes),
      state = taskAllocationState(a);
    state.freeTask = freeTask;
    assert.throws(() => appendTask(a, 0), { reason, script: 0 });
    assert.equal(state.frame, V.HEAP_DATA);
    assert.equal(state.heap(0).size, TASK_ALLOCATION.heapUsed | 26);
    assert.equal(state.freeTask, freeTask);
    assert.equal(state.head, 2);
  });
