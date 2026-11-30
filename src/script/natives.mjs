// Script natives on the JS scheduler (docs/SCRIPT-VM-LIFT.md, phase 3). The bridge
// 80:F4F6 and the resumption 80:F509 of the register-level interpreter, over a JS task:
//
//   F4CB  the argument words go to the direct page words 00.. (args[0] at 00), as the
//         call_native prefix leaves them for the native
//   F4F6  admitted synchronous natives receive ordinary game services and bank 80.
//         Waiting live natives use the same services, with one per nesting depth.
//   F509  the result is the word at 7E:0000 (the scheduler pushes it only
//         when the table 82:D970 says the native has one)
//
// The natives are the lifted modules of the register-level bridge (proof/vm/native-call.mjs):
// the admitted natives and the special natives with live devices (src/vm/devices.mjs).
// A native's JSR 80:C1CA (the dialog's topic action, the spell menu) visits the head task
// of the JS scheduler as a nested visit. With a finite work budget the special natives
// with a resumable sequence pause; the scheduler keeps the pending call as the task's
// continuation, and a nested visit inside it pauses with it.
import { taskStop } from '../system/task-stop.mjs';
import { DeviceAccess } from '../vm/device-access.mjs';
import { JsTasks } from './task-api.mjs';
import { interruptEventsOf } from '../vm/devices.mjs';
import {
  DEVICE_NATIVE_LEAVES,
  SPECIAL_NATIVES,
  SPECIAL_NATIVE_CONTINUATIONS,
} from '../vm/special-natives.mjs';
import { WAIT_PAUSED, WAIT_RETURNED } from '../system/native-wait-continuation.mjs';
import { NATIVE_POINTERS } from '../vm/layout.mjs';
import { CODE_BANK, CODE_BANK_BASE } from '../constants/memory-map.mjs';
import { scriptCallState } from '../state/script-calls.mjs';

// Work units of one resumption of a nested visit (the budget belongs to its natives).
const VISIT_WORK = 1;

export const nativeTarget = (mem, id) => CODE_BANK_BASE | mem.read16(NATIVE_POINTERS + 2 * id);

export class ScriptNatives {
  // admitted and implementation: the lifted natives without devices (target -> run);
  // devices: the observation source of the special natives (LiveDevices); host: the
  // game's settings as the natives' accessors see them (a.vm: gameplay, cheats).
  constructor(mem, { admitted, implementation, devices = null, host = { mem } }) {
    this.mem = mem;
    this.caller = scriptCallState(mem);
    this.host = host;
    this.admitted = new Set(admitted);
    this.implementation = implementation;
    this.devices = devices;
    // Finite: special natives with a resumable sequence pause at their own limits.
    this.workBudget = Infinity;
    // One set of game services per nesting depth of native calls (a nested visit's
    // natives).
    this.services = [];
    this.depth = 0;
    // Synchronous lifted leaves need only game services, never CPU registers.
    this.leaf = new DeviceAccess(host);
    Object.assign(this.leaf, { dataBank: CODE_BANK, valueReturn: true, devices });
    this.calls = 0;
    // The scheduler callback: native(id, args, scheduler).
    this.native = (id, args, scheduler) => this.call(id, args, scheduler);
  }

  // Rounds and head visits as resumable continuations (work budget units); they use no
  // CPU workspace.
  roundContinuation(scheduler) {
    return this.continuation(scheduler.rounds());
  }
  headContinuation(scheduler) {
    return this.continuation(scheduler.headVisit());
  }

  continuation(steps) {
    let running = false,
      done = false,
      failed = false;
    return {
      work: 0,
      result: undefined,
      run(budget) {
        if (!Number.isSafeInteger(budget) || budget < 0) taskStop('script_visit_budget_required');
        if (running) taskStop('script_visit_reentry');
        if (failed) taskStop('script_visit_failed');
        if (done) return WAIT_RETURNED;
        if (budget === 0) return WAIT_PAUSED;
        running = true;
        try {
          this.work += VISIT_WORK;
          const next = steps.next();
          if (!next.done) return WAIT_PAUSED;
          this.result = next.value ?? { wait: [], input: [] };
          done = true;
          return WAIT_RETURNED;
        } catch (error) {
          failed = true;
          throw error;
        } finally {
          running = false;
        }
      },
    };
  }
  // A waiting live native owns only game services, reused at its nesting depth.
  service() {
    const depth = this.depth++;
    if (depth === this.services.length) {
      const a = new DeviceAccess(this.host);
      Object.assign(a, { dataBank: CODE_BANK, valueReturn: true, devices: this.devices });
      this.services.push(a);
    }
    return this.services[depth];
  }

  // F4F6 to F509 for script native `id` with its argument words.
  call(id, args, scheduler) {
    const mem = this.mem,
      target = nativeTarget(mem, id);
    this.caller.publish(args);
    if (this.admitted.has(target)) {
      this.leaf.tasks = scheduler.tasks ??= new JsTasks(scheduler);
      this.calls++;
      this.implementation(target)(this.leaf, false);
      return this.caller.result;
    }
    const deviceLeaf = DEVICE_NATIVE_LEAVES.get(target);
    if (deviceLeaf) {
      const a = this.leaf;
      this.observations(a, target);
      this.calls++;
      try {
        deviceLeaf(a, false);
        this.closeObservations(a, target);
        return this.caller.result;
      } finally {
        a.io = null;
      }
    }
    const a = this.service();
    // Game code inside the native reaches the tasks through the task API.
    a.tasks = scheduler.tasks ??= new JsTasks(scheduler);
    a.resetAccessBudget?.(target);
    this.calls++;
    const resumable =
      this.workBudget !== Infinity && !this.admitted.has(target)
        ? SPECIAL_NATIVE_CONTINUATIONS.get(target)
        : undefined;
    try {
      if (resumable) return this.pending(a, target, scheduler, resumable);
      this.callSpecial(a, target, scheduler);
      return this.finish();
    } catch (error) {
      a.io = null;
      this.depth--;
      throw error;
    }
  }

  // The caller consumes only the shared result word.
  finish() {
    const result = this.caller.result;
    this.depth--;
    return result;
  }

  options(a, target, scheduler, set, interruptEvents) {
    return {
      valueReturn: true,
      valueRounds: true,
      waitMode: 'record-observations',
      waitObservations: set.wait,
      inputMode: 'record-observations',
      inputObservations: set.input,
      interruptEvents,
      headVisit: () => {
        scheduler.visitHead();
        return { wait: [], input: [] };
      },
      nestedHeadVisit: () => this.headContinuation(scheduler),
    };
  }

  observations(a, target) {
    if (this.devices === null || !SPECIAL_NATIVES.has(target))
      taskStop('script_native_unimplemented', { target });
    const set = this.devices.take(target);
    a.io = set.io;
    a.ioIndex = 0;
    return set;
  }
  // The end-of-native checks of the observation set.
  closeObservations(a, target) {
    if (a.ioIndex !== a.io.length)
      taskStop('device_observation_unused', { target, observationIndex: a.ioIndex });
    a.io = null;
  }

  callSpecial(a, target, scheduler) {
    const set = this.observations(a, target),
      interruptEvents = interruptEventsOf(set, target);
    SPECIAL_NATIVES.get(target)(a, this.options(a, target, scheduler, set, interruptEvents));
    this.closeObservations(a, target);
  }

  // A special native with a resumable sequence: the first resume() starts it.
  pending(a, target, scheduler, create) {
    const set = this.observations(a, target),
      interruptEvents = interruptEventsOf(set, target),
      made = create(a, this.options(a, target, scheduler, set, interruptEvents)),
      natives = this;
    let ioIndex = 0,
      running = false,
      done = false,
      failed = false;
    a.io = null;
    return {
      target,
      result: null,
      resume() {
        if (running) taskStop('script_native_reentry', { target });
        if (failed) taskStop('script_native_failed', { target });
        if (done) return true;
        running = true;
        a.io = set.io;
        a.ioIndex = ioIndex;
        try {
          const paused = made.continuation.run(natives.workBudget) === WAIT_PAUSED;
          ioIndex = a.ioIndex;
          if (paused) return false;
          made.finish();
          natives.closeObservations(a, target);
          this.result = natives.finish();
          done = true;
          return true;
        } catch (error) {
          failed = true;
          natives.depth--;
          throw error;
        } finally {
          running = false;
          a.io = null;
        }
      },
    };
  }
}
