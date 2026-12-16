// Music and sound-effect buses for presentation (docs/AUDIO-OUTPUT.md, "Volume
// controls"). The original DSP, driver and ARAM run unchanged, including music
// beats, voice allocation, ENVX/OUTX and echo writes, and the full output stays the
// original mix. A second output mix reuses the established DSP echo equations with
// its own RAM; only voices not owned by song notes enter it (driver $0717/$07A0).
// The page derives the music bus as the full mix minus this effects mix, so the
// volume controls and the Tribute soundtrack can weight music and effects apart.
import { Apu, CoupledDsp } from '../platform/audio/apu.mjs';
import { SoundDriver } from '../platform/audio/sound-driver.mjs';
import {
  SONG,
  SONG_TABLE,
  SONG_VOICES,
  PARAM_LOW,
  CHOSEN_VOICE_BIT,
} from '../platform/audio/sound-driver-memory.mjs';
import { FLG, FLG_ECHO_OFF, FLG_RESET } from '../platform/audio/dsp-registers.mjs';
import { ARAM_SIZE } from '../platform/audio/spc-io.mjs';
import {
  TITLE_SONG_TABLE,
  TITLE_MENU_SONG,
  TITLE_MUSIC_ACCENT_LAST,
} from '../constants/sound-commands.mjs';

export class BusDsp extends CoupledDsp {
  constructor(ram) {
    super(ram);
    this.menuMusicVoices = 0;
  }
  // The effects DSP has the same class and fields, so the shared steps see one shape.
  enableEffectsOutput(length) {
    this.effects = new BusDsp(new Uint8Array(ARAM_SIZE));
    this.effects.regs = this.regs;
    this.effects.out = new Int16Array(length);
  }
  voiceOutput(voice, channel) {
    super.voiceOutput(voice, channel);
    const effects = this.effects;
    if (!this.output || !effects || (this.ram[SONG_VOICES] | this.menuMusicVoices) & voice.bit)
      return;
    effects.output = this.output;
    effects.eon = this.eon;
    effects.voiceOutput(voice, channel);
  }
  write(address, value) {
    // The driver disables echo and clears its memory in $0366 before changing
    // headers. Clear only the private presentation buffer at the same boundary.
    if (this.effects && address === FLG && value & (FLG_ECHO_OFF | FLG_RESET)) {
      this.effects.ram.fill(0);
      this.effects.history.fill(0);
    }
    super.write(address, value);
  }
}

export class BusDriver extends SoundDriver {
  sound0717() {
    // The menu's animated pitched accents belong to the music bus.
    // UI move/choose sounds 09/08 and all gameplay effects remain in the effects mix.
    this.menuAccent =
      this.ptr(SONG_TABLE) === TITLE_SONG_TABLE &&
      this.ram[SONG] === TITLE_MENU_SONG &&
      this.ram[PARAM_LOW] <= TITLE_MUSIC_ACCENT_LAST;
    try {
      return super.sound0717();
    } finally {
      this.menuAccent = false;
    }
  }
  start07A0(x) {
    const result = super.start07A0(x),
      bit = this.ram[CHOSEN_VOICE_BIT],
      dsp = this.io.dsp;
    dsp.menuMusicVoices = this.menuAccent ? dsp.menuMusicVoices | bit : dsp.menuMusicVoices & ~bit;
    return result;
  }
}

export class BusApu extends Apu {
  constructor({ driver = (ram, io) => new BusDriver(ram, io).run() } = {}) {
    super({ dsp: (ram) => new BusDsp(ram), driver });
  }
  enableOutput(frames) {
    super.enableOutput(frames);
    this.dsp.enableEffectsOutput(this.dsp.out.length);
  }
  takeEffectsOutput() {
    const effects = this.dsp.effects,
      samples = effects.out.slice(0, effects.outCount);
    effects.outCount = 0;
    return samples;
  }
}
