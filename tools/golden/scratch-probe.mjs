// Scratch probe (docs/READABLE-GAME.md, decision 2026-12-04 on direct page caller
// words): evidence that WRAM ranges hold no state across frames. Two games replay
// the same golden trace in lockstep. In the probe game every byte of the candidate
// ranges is overwritten with a seeded random value at each NMI entry, right after the
// frame was hashed (frames are lag-free, so NMI entry is always a frame wait). Picture,
// video memory, audio, SRAM and the game state outside STATE_SCRATCH and the candidate
// range must stay equal frame by frame. A range that passes is written before it is
// read within every frame of every trace; one that fails names the first frame and
// the first differing addresses.
//
// Usage: node tools/golden/scratch-probe.mjs <from>:<to>[,<from>:<to> ...] [scenario ...]
// (hexadecimal, half-open; all scenarios when none are named).
import { cartridge } from '../cartridge-harness.mjs';
import { SCENARIOS, scenario as scenarioNamed } from './scenarios.mjs';
import { attach, readTrace, SCRATCH } from './trace.mjs';
import { toWram } from '../to-wram.mjs';
import { LiveGame } from '../../src/video/live-game.mjs';
import { writeStateByte } from '../../src/state/objects.mjs';
import { fnv1a } from '../../src/data/fnv.mjs';
import { BYTE_MASK } from '../../src/constants/bits.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const HEX = 16,
  LISTED = 16,
  SEED = 0x9e3779b9,
  MS_PER_SECOND = 1000;
// The shifts of Marsaglia's xorshift32 generator.
const XORSHIFT = Object.freeze([13, 17, 5]);
// The trace categories other than the game state, in the collector's frame order.
const OTHER_CATEGORIES = Object.freeze([
  [0, 'picture'],
  [2, 'video'],
  [3, 'audio'],
  [4, 'sram'],
]);
const WIDTH = 5;

// xorshift32: a fixed, reproducible stream of perturbation bytes.
function randomBytes(seed) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << XORSHIFT[0];
    x >>>= 0;
    x ^= x >>> XORSHIFT[1];
    x ^= x << XORSHIFT[2];
    x >>>= 0;
    return x & BYTE_MASK;
  };
}

function maskedState(game, into, ranges) {
  toWram(game.memory, into);
  for (const [from, to] of ranges) into.fill(0, from, to);
  return into;
}

// Replays one scenario twice in lockstep; returns null when equal, else the first
// difference.
export function probeScenario(scenario, candidates, trace = readTrace(scenario.name)) {
  const reference = new LiveGame(cartridge, scenario.options()),
    probe = new LiveGame(cartridge, scenario.options());
  const referenceFrames = attach(reference, trace).frames,
    probeFrames = attach(probe, trace).frames;
  const ranges = [...SCRATCH, ...candidates],
    referenceStates = [],
    probeStates = [],
    size = reference.memory.wram.length,
    stateA = new Uint8Array(size),
    stateB = new Uint8Array(size),
    next = randomBytes(SEED ^ candidates[0][0]);
  // Hash the widened state at every NMI entry; the probe game then loses the range.
  const hookStates = (game, states, perturb) => {
    const onNmi = game.frames.onNmi,
      into = new Uint8Array(size);
    game.frames.onNmi = (k) => {
      onNmi?.(k);
      states.push(fnv1a(maskedState(game, into, ranges)));
      if (perturb)
        for (const [from, to] of candidates)
          for (let at = from; at < to; at++) writeStateByte(game.memory.wram, at, next());
    };
  };
  hookStates(reference, referenceStates, false);
  hookStates(probe, probeStates, true);
  let checked = 0;
  const compare = () => {
    const count = Math.min(referenceStates.length, probeStates.length);
    for (; checked < count; checked++) {
      const differing = OTHER_CATEGORIES.filter(
        ([c]) => referenceFrames[checked * WIDTH + c] !== probeFrames[checked * WIDTH + c],
      ).map(([, name]) => name);
      if (referenceStates[checked] !== probeStates[checked]) differing.push('state');
      if (differing.length) return { frame: checked, categories: differing };
    }
    return null;
  };
  try {
    while (reference.nmis < trace.nmis) {
      reference.step();
      while (probe.nmis < reference.nmis) probe.step();
      const difference = compare();
      if (difference) {
        difference.nmi = reference.nmis;
        if (difference.categories.includes('state')) {
          maskedState(reference, stateA, ranges);
          maskedState(probe, stateB, ranges);
          difference.addresses = [];
          for (let at = 0; at < size && difference.addresses.length < LISTED; at++)
            if (stateA[at] !== stateB[at]) difference.addresses.push(at.toString(HEX));
        }
        return difference;
      }
    }
  } catch (error) {
    return { nmi: probe.nmis, error: error?.message ?? JSON.stringify(error) };
  }
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [rangesText = '', ...names] = process.argv.slice(2),
    candidates = rangesText
      .split(',')
      .map((range) => range.split(':').map((n) => parseInt(n, HEX)));
  if (!candidates.every(([from, to]) => from < to))
    throw Error('usage: scratch-probe.mjs <from>:<to>[,<from>:<to> ...] [scenario ...]');
  const scenarios = names.length ? names.map(scenarioNamed) : SCENARIOS;
  let failed = 0;
  for (const scenario of scenarios) {
    const started = Date.now(),
      difference = probeScenario(scenario, candidates);
    if (difference) failed++;
    console.log(
      JSON.stringify({
        scenario: scenario.name,
        ranges: rangesText,
        seconds: Math.round((Date.now() - started) / MS_PER_SECOND),
        difference,
      }),
    );
  }
  process.exitCode = failed ? 1 : 0;
}
