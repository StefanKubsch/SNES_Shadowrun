// Object bobbing and orbit movement over the shared wave phases.
import { swarmState } from '../state/swarm.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';
import { setObjectWord } from '../state/objects.mjs';

// Wave table 80:D3D1 of the bobbing, swarm and orbit natives (also the colour ramp of 80:8877):
// one byte per phase 0 to 1FF; 80 is a quarter and 100 half of the table.
export const WAVE_TABLE = 0xd3d1,
  PHASE_MASK = 0x1ff,
  WAVE_WORD_INDEX_MASK = 0x1fe,
  QUARTER_PHASE = 0x80,
  HALF_PHASE = 0x100;

const BOB_PHASE_STEP = 0x20,
  BOB_HEIGHT_SHIFT = 3,
  BOB_BASE_HEIGHT = 0x160,
  ORBIT_PHASE_STEP = 8,
  ORBIT_LOW_LIMIT = 0x28,
  ORBIT_BASE_HEIGHT = 0x174,
  ORBIT_BASE_X = 0x648;

const waveByte = (mem, phase) => dataBankWord(mem, WAVE_TABLE, phase) & BYTE_MASK;

// 80:D714 (second false) and 80:D73B (second true): one bob step of the object.
export function bobObject(mem, object, second) {
  const objectWord = second ? 'bobSecondObject' : 'bobObject',
    phaseWord = second ? 'bobSecondPhase' : 'bobPhase';
  swarmState(mem)[objectWord] = object;
  const phase = (swarmState(mem)[phaseWord] + BOB_PHASE_STEP) & PHASE_MASK;
  swarmState(mem)[phaseWord] = phase;
  const wave = waveByte(mem, second ? (phase + HALF_PHASE) & PHASE_MASK : phase);
  setObjectWord(
    mem,
    'height',
    swarmState(mem)[objectWord],
    (wave >>> BOB_HEIGHT_SHIFT) + BOB_BASE_HEIGHT,
  );
}
// 80:D769 to 80:D793 (slot 0 to 14): one orbit step of the object.
export function advanceOrbit(mem, object, slot) {
  const phase = (swarmState(mem).readMember(slot) + ORBIT_PHASE_STEP) & PHASE_MASK;
  swarmState(mem).writeMember(slot, phase);
  let rise = 2 * waveByte(mem, phase);
  if (rise < ORBIT_LOW_LIMIT) rise = ((ORBIT_LOW_LIMIT - rise) >>> 1) + ORBIT_LOW_LIMIT;
  setObjectWord(mem, 'height', object, rise + ORBIT_BASE_HEIGHT);
  setObjectWord(
    mem,
    'x',
    object,
    waveByte(mem, (phase + QUARTER_PHASE) & PHASE_MASK) + ORBIT_BASE_X,
  );
}
