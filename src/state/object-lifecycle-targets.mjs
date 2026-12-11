// Object records for lifecycle operations. Valid handles resolve the independent
// object arrays; unusual handles retain each field's original access path.
import {
  bankObjectWord,
  setBankObjectWord,
  longObjectWord,
  setLongObjectWord,
  isObjectSlot,
} from './objects.mjs';

const LONG_FIELDS = [
    'boxX1',
    'boxX2',
    'boxY1',
    'boxY2',
    'boxHeight',
    'motionActive',
    'picture',
    'animationClock',
    'frameRepeats',
    'kind',
  ],
  BANK_FIELDS = [
    'pictureChange',
    'actionDirections',
    'selection',
    'tileSlotCount',
    'tileSlotHead',
    'flags',
    'task',
  ];

// Accessors live on the prototype once. Each retained target holds only references
// and its handle, never copies of game fields or a captured caller bank.
class LifecycleTarget {
  constructor(mem, services, slot) {
    this.mem = mem;
    this.services = services;
    this.slot = slot;
  }
}
for (const name of LONG_FIELDS)
  Object.defineProperty(LifecycleTarget.prototype, name, {
    get() {
      return longObjectWord(this.mem, name, this.slot);
    },
    set(value) {
      setLongObjectWord(this.mem, name, this.slot, value);
    },
  });
for (const name of BANK_FIELDS)
  Object.defineProperty(LifecycleTarget.prototype, name, {
    get() {
      return bankObjectWord(this.services, name, this.slot);
    },
    set(value) {
      setBankObjectWord(this.services, name, this.slot, value);
    },
  });

const games = new WeakMap();
export function objectLifecycleTarget(mem, services, slot) {
  let accessors = games.get(mem);
  if (!accessors) games.set(mem, (accessors = new WeakMap()));
  let targets = accessors.get(services);
  if (!targets) accessors.set(services, (targets = []));
  // Only actual object slots are retained, bounding the cache by the object count.
  // Damaged handles pass through without introducing an additional frontier.
  if (!isObjectSlot(slot)) return new LifecycleTarget(mem, services, slot);
  return (targets[slot] ??= new LifecycleTarget(mem, services, slot));
}
