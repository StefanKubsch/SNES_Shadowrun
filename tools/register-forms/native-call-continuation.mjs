import { taskStop } from '../../src/system/task-stop.mjs';
import {
  SequenceRunner,
  NATIVE_CALL_CONTINUATIONS,
  drainNativeSequence,
  segmentSequence,
} from '../../src/system/sequence-runner.mjs';

export const JSR_RETURN_OFFSET = 2,
  JSL_RETURN_OFFSET = 3;

// The neutral sequence helpers live in sequence-runner.mjs; frozen callers import
// them from here.
export { NATIVE_CALL_CONTINUATIONS, drainNativeSequence, segmentSequence };

const registers = ['e', 'programBank', 'pc', 'a', 'x', 'y', 's', 'd', 'bank', 'status'];

// Compatibility guard for the remaining register-level native and oracle calls.
// The live outer loop uses SequenceRunner directly and owns no register snapshot.
export class NativeCallContinuation extends SequenceRunner {
  constructor(a, sequence, continuations = NATIVE_CALL_CONTINUATIONS) {
    super(sequence, continuations);
    this.a = a;
    this.context = a.ctx;
    this.saved = registers.map((key) => a.ctx[key]);
  }
  run(budget) {
    if (!Number.isSafeInteger(budget) || budget < 0) taskStop('native_call_budget_required');
    if (this.failed) taskStop('native_call_failed');
    if (
      this.a.ctx !== this.context ||
      registers.some((key, n) => this.context[key] !== this.saved[n])
    )
      taskStop('native_call_owner_required');
    try {
      return super.run(budget);
    } finally {
      for (let n = 0; n < registers.length; n++) this.saved[n] = this.context[registers[n]];
    }
  }
}
