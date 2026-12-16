// Presentation-only music replacement (preview edition). The music and effects
// buses come from mix-buses.mjs; this module adds the song state that the Tribute
// player follows. The original DSP, driver and ARAM still run unchanged.
import { BusApu, BusDriver } from './mix-buses.mjs';
import { SONG, SONG_FLAGS, SONG_TABLE } from '../platform/audio/sound-driver-memory.mjs';
import { FLG, FLG_MUTE, MVOL_L, MVOL_R } from '../platform/audio/dsp-registers.mjs';
import { BYTE_BITS } from '../constants/bits.mjs';

const SIGNED_VOLUME_MAX = 0x7f,
  BYTE_SIGN_SHIFT = 24;
const volume = (v) => Math.abs((v << BYTE_SIGN_SHIFT) >> BYTE_SIGN_SHIFT) / SIGNED_VOLUME_MAX;

class SoundtrackDriver extends BusDriver {
  constructor(ram, io, music) {
    super(ram, io);
    this.music = music;
  }
  song06A3() {
    super.song06A3();
    this.music.revision++;
  }
  stopAll05A0() {
    super.stopAll05A0();
    this.music.playing = false;
  }
  start06AC() {
    super.start06AC();
    this.music.playing = !!this.ram[SONG];
  }
}

export class SoundtrackApu extends BusApu {
  constructor() {
    const music = { revision: 0, playing: false };
    super({ driver: (ram, io) => new SoundtrackDriver(ram, io, music).run() });
    this.music = music;
  }
  musicState() {
    const r = this.ram,
      regs = this.dsp.regs;
    return {
      revision: this.music.revision,
      // Album duration is independent of the original note list. Its natural
      // end does not stop a looping tribute; explicit driver stops still do.
      playing: this.state === 'driver' && this.music.playing,
      table: r[SONG_TABLE] | (r[SONG_TABLE + 1] << BYTE_BITS),
      song: r[SONG],
      repeat: !!(r[SONG_FLAGS] & 1),
      volume: regs[FLG] & FLG_MUTE ? 0 : (volume(regs[MVOL_L]) + volume(regs[MVOL_R])) / 2,
    };
  }
}
