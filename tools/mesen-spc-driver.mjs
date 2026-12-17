// Mesen oracle of the sound processor (tools and tests only): reads the lines of
// tools/mesen/trace-spc-driver.lua. The result in compact fields:
//   events  Int32Array sequence [kind, pc, address, value, extra, cycle]
//           kind 1 = read, 2 = write, 3 = snapshot (value = snapshot index)
//   snapshots [{frame, cycle, aram, dsp}], voices [{cycle, voices:[[mode,env,hidden,delay]], counter, everyOther}]
//   inner [{cycle, voices:[[brrAddress, brrOffset, bufferPos, interpolationPos, envOut,
//          sampleBuffer0-11]], global:[...GLOBAL_FIELDS, echoHistory0-15]}]
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { prepareScript, runMesen } from './mesen.mjs';
import { decodeSpc700 } from './spc700-decode.mjs';
import { SpcIo as SpcIoBase } from './spc-io.mjs';

const ROM_PATH = fileURLToPath(new URL('../Shadowrun (E).smc', import.meta.url));
const SNAPSHOT = 3;
export const READ = 1,
  WRITE = 2;
export const GLOBAL_FIELDS = [
  'outSamples0',
  'outSamples1',
  'echoIn0',
  'echoIn1',
  'echoOut0',
  'echoOut1',
  'echoHistoryPos',
  'echoOffset',
  'echoLength',
  'echoPointer',
  'echoRingBufferAddress',
  'noiseLfsr',
  'voiceOutput',
  'outRegBuffer',
  'envRegBuffer',
  'voiceEndBuffer',
  'looped',
  'pitch',
  'brrData',
  'brrHeader',
  'brrNextAddress',
  'sourceNumber',
  'sampleAddress',
  'dirSampleTableAddress',
  'echoOn',
  'noiseOn',
  'pitchModulationOn',
  'keyOn',
  'keyOff',
  'newKeyOn',
  'adsr1',
  'step',
  'echoEnabled',
];
export async function recordSpcDriver(exe, { frames = 2400, snap = 200, timeoutMs = 900000 } = {}) {
  const script = prepareScript('trace-spc-driver.lua', { FRAMES: frames, SNAP: snap });
  let events = new Int32Array(1 << 20),
    used = 0,
    received = 0,
    announced = null,
    damage = null,
    aram = null,
    dspFrame = null,
    dspCycle = null;
  const snapshots = [],
    voices = [],
    inner = [];
  const push = (kind, pc, address, value, extra, cycle, count) => {
    for (let k = 0; k < count; k++) {
      if (used + 6 > events.length) {
        const grown = new Int32Array(events.length * 2);
        grown.set(events);
        events = grown;
      }
      events.set([kind, pc, address, value, extra, cycle], used);
      used += 6;
    }
  };
  const result = await runMesen(
    exe,
    ROM_PATH,
    script,
    (raw) => {
      if (damage || announced !== null) return;
      if (raw.startsWith('N ')) {
        announced = Number(raw.slice(2));
        return;
      }
      if (!/^[RWDAGVX] /.test(raw)) return;
      try {
        const match = / #(\d+)$/.exec(raw);
        assert.ok(match, 'unsequenced SPC record');
        assert.equal(Number(match[1]), ++received, 'damaged SPC record sequence');
        let body = raw.slice(0, match.index),
          count = 1;
        const rep = / \*(\d+)$/.exec(body);
        if (rep) {
          count = Number(rep[1]);
          body = body.slice(0, rep.index);
        }
        const [tag, ...t] = body.split(' ');
        if (tag === 'R') {
          const v = t.map((x) => parseInt(x, 16));
          push(READ, v[0], v[1], v[2], 0, v[3] ?? -1, count);
        } else if (tag === 'W') {
          const v = t.map((x) => parseInt(x, 16));
          push(WRITE, v[0], v[1], v[2], v[3] ?? -1, v[4] ?? -1, count);
        } else if (tag === 'D') {
          dspFrame = Number(t[0]);
          dspCycle = parseInt(t[1], 16);
          aram = new Uint8Array(65536);
        } else if (tag === 'A')
          aram.set(
            Uint8Array.from(t[1].match(/../g), (h) => parseInt(h, 16)),
            Number(t[0]),
          );
        else if (tag === 'G') {
          snapshots.push({
            frame: dspFrame,
            cycle: dspCycle,
            aram,
            dsp: Uint8Array.from(t[0].match(/../g), (h) => parseInt(h, 16)),
          });
          push(SNAPSHOT, 0, 0, snapshots.length - 1, 0, -1, 1);
          aram = null;
        } else if (tag === 'V')
          voices.push({
            cycle: parseInt(t[0], 16),
            voices: t.slice(1, 9).map((x) => x.split('/').map(Number)),
            counter: Number(t[9]),
            everyOther: Number(t[10]),
          });
        else if (tag === 'X')
          inner.push({
            cycle: parseInt(t[0], 16),
            voices: t.slice(1, 9).map((x) => x.split('/').map(Number)),
            global: t[9].split('/').map(Number),
          });
      } catch (error) {
        damage = error;
      }
    },
    { timeoutMs, keep: () => !damage && announced !== null && announced === received },
  );
  if (damage) throw damage;
  assert.equal(result.code, 0, 'Mesen SPC run');
  assert.equal(announced, received, 'complete SPC record');
  return { events: events.subarray(0, used), snapshots, voices, inner };
}
// Mesen reads the target of some write instructions first (a dummy read without
// effect on $F3-$F7). The native driver does not read there.
const STORES = new Set([0x8f, 0xc4, 0xc5, 0xc9, 0xcb, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xda]);
function dummyRead(aram, pc, address) {
  const d = decodeSpc700(aram, 0, pc),
    op = d.op;
  if (op === 0xfa) return d.bytes[2] === address && d.bytes[1] !== address;
  if (!STORES.has(op)) return false;
  return op === 0x8f ? d.bytes[2] === address : true;
}

// Observation device for the native sound processor: reads arrive in the original's
// order (same instruction and address); skipped idle reads return the last seen port
// value or counter 0. Every write must equal the original's next one. Snapshots are
// compared at the start of each pass (the $FD read at 0244).
const IPL_STORES = new Map([
  [0xffc9, 0xf4],
  [0xffcc, 0xf5],
  [0xffe0, 0xf4],
  [0xfff5, 0xf4],
]);
export function observedEvents(events, driver) {
  const aram = new Uint8Array(65536);
  aram.set(driver, 0x0200);
  const out = [];
  for (let n = 0; n < events.length; n += 6) {
    const kind = events[n],
      pc = events[n + 1],
      address = events[n + 2];
    if (
      kind === READ &&
      (pc >= 0xffc0 ? IPL_STORES.get(pc) === address : pc >= 0x0200 && dummyRead(aram, pc, address))
    )
      continue;
    out.push(n);
  }
  return out;
}
export class ObservedSpcIo extends SpcIoBase {
  constructor(dsp, events, order, { onSnapshot }) {
    super(dsp);
    this.events = events;
    this.order = order;
    this.at = 0;
    this.onSnapshot = onSnapshot;
    this.reads = 0;
    this.writes = 0;
  }
  get done() {
    return this.at >= this.order.length;
  }
  peek() {
    return this.done ? -1 : this.order[this.at];
  }
  read(address, pc) {
    if (address === 0xfd && pc === 0x0244)
      for (let e = this.peek(); e >= 0 && this.events[e] === SNAPSHOT; e = this.peek()) {
        this.at++;
        this.onSnapshot(this.events[e + 3]);
      }
    const e = this.peek();
    if (
      e >= 0 &&
      this.events[e] === READ &&
      this.events[e + 1] === pc &&
      this.events[e + 2] === address
    ) {
      this.at++;
      this.reads++;
      const value = this.events[e + 3];
      if (address >= 0xf4 && address <= 0xf7) this.cpuIn[address - 0xf4] = value;
      if (address >= 0xfd) {
        this.counters[address - 0xfd] = 0;
        if (value) this.counterTicks++;
      }
      return value;
    }
    if (address === 0xf4) return this.cpuIn[0];
    if ((address === 0xfd && pc === 0x0244) || (address === 0xfe && pc === 0x025f)) return 0;
    throw new SpcObservationMismatch('read', { address, pc, next: this.describe(e) });
  }
  write(address, value, pc) {
    const e = this.peek();
    const ok =
      e >= 0 &&
      this.events[e] === WRITE &&
      this.events[e + 2] === address &&
      this.events[e + 3] === value &&
      (address !== 0xf3 || this.events[e + 4] === this.dspAddress);
    if (!ok)
      throw new SpcObservationMismatch('write', {
        address,
        value,
        dsp: this.dspAddress,
        pc,
        next: this.describe(e),
      });
    this.at++;
    this.writes++;
    super.write(address, value, pc);
  }
  describe(e) {
    return e < 0
      ? 'end'
      : Array.from(this.events.subarray(e, e + 6), (v) => v.toString(16)).join(' ');
  }
}
class SpcObservationMismatch extends Error {
  constructor(kind, details) {
    super(`spc_observation_${kind}_mismatch ${JSON.stringify(details)}`);
    this.details = details;
  }
}
