// The mixer (src/audio/mixer.mjs) against the register-level DSP model it replaced
// (tools/reference-dsp.mjs), sample for sample on the full request schedule of
// tools/sound-apu-schedule.mjs: the live boot (logo, intro, title, new game, first room)
// and the synthetic requests (all songs, sample sets, sounds and the requests the game
// makes). Both run the native driver with the same coupling (docs/READABLE-GAME.md,
// part B rule 3).
//
// The mixer's echo memory is its own and starts silent (user decision 2026-12-16). The
// reference keeps its echo buffer in the sound processor memory, where the driver sets
// the echo volumes once while the echo start and delay are still 0: the DSP then reads
// its four-byte echo from the driver's direct page ($0000-$0003). A reference variant
// whose echo reads only see its own echo writes must therefore match exactly, and the
// plain reference differs only after the echo starts of the set loads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Apu, coupled } from '../src/platform/audio/apu.mjs';
import { Dsp } from './reference-dsp.mjs';
import {
  bootRequests,
  syntheticRequests,
  playRequests,
  soundContent,
  syntheticLayout,
} from './sound-apu-schedule.mjs';

const ECHO_BYTES = 0x10000,
  BYTE = 8;
// The reference whose echo reads see only its own echo writes (else zero).
class OwnEchoDsp extends Dsp {
  constructor(ram) {
    super(ram);
    this.echoMemory = new Uint8Array(ECHO_BYTES);
  }
  echoRead(ch) {
    const a = this.echoPointer + ch * 2,
      m = this.echoMemory;
    this.history[this.historyPos * 2 + ch] =
      (((m[a & 0xffff] | (m[(a + 1) & 0xffff] << BYTE)) << 16) >> 16) >> 1; // magic-number-ok: 16-bit sign and halving as in echoRead
  }
  echoWrite(ch) {
    if (!(this.echoFlags & 0x20)) {
      // magic-number-ok: FLG echo writes off
      const a = this.echoPointer + ch * 2;
      this.echoMemory[a & 0xffff] = this.echoOut[ch] & 0xff;
      this.echoMemory[(a + 1) & 0xffff] = (this.echoOut[ch] >> BYTE) & 0xff;
    }
    super.echoWrite(ch);
  }
}
const OwnEcho = coupled(OwnEchoDsp),
  Reference = coupled(Dsp);

test('the mixer plays the full schedule sample for sample like the DSP model', () => {
  const apus = [
    new Apu(),
    new Apu({ dsp: (ram) => new OwnEcho(ram) }),
    new Apu({ dsp: (ram) => new Reference(ram) }),
  ];
  for (const apu of apus) apu.enableOutput(64);
  let frame = 0,
    samples = 0;
  const echoStart = [],
    content = soundContent([syntheticLayout()]);
  for (const schedule of [bootRequests(), syntheticRequests()])
    for (const event of schedule) {
      playRequests(apus, [event], content);
      if (event[0] !== 'f') continue;
      const [mixer, own, plain] = apus.map((apu) => apu.takeOutput());
      assert.deepEqual(mixer, own, `frame ${frame}`);
      if (mixer.some((v, k) => v !== plain[k])) echoStart.push(frame);
      samples += mixer.length / 2;
      frame++;
    }
  assert.equal(frame, 10132);
  assert.ok(samples > 6_000_000);
  // The plain reference differs only in frames after the echo starts of the title, game
  // and synthetic set loads.
  assert.deepEqual(
    echoStart,
    [
      394, 397, 400, 403, 406, 410, 413, 3200, 3202, 3203, 3205, 3206, 6000, 6001, 6002, 6003, 6004,
      6005, 6006, 6007, 6008, 6009,
    ],
  );
});
