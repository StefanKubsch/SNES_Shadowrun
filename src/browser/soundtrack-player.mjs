// Presentation-only music replacement (preview edition). The music and effects buses
// come from mix-buses.mjs; this module adds the song state that the Tribute player
// follows. The sequencer and mixer still run unchanged.
import { BusSequencer } from './mix-buses.mjs';

const SIGNED_VOLUME_MAX = 0x7f;

export class SoundtrackPlayer extends BusSequencer {
  constructor(sets) {
    super(sets);
    this.music = { revision: 0, playing: false };
  }
  song(word) {
    super.song(word);
    this.music.revision++;
  }
  stopAll() {
    super.stopAll();
    this.music.playing = false;
  }
  startSong() {
    super.startSong();
    this.music.playing = !!this.songNumber;
  }
  musicState() {
    const m = this.mixer;
    return {
      revision: this.music.revision,
      // Album duration is independent of the original note list. Its natural end does
      // not stop a looping tribute; explicit stops still do.
      playing: this.started && this.music.playing,
      set: this.set?.number ?? null,
      song: this.songNumber,
      repeat: this.repeat,
      volume: m.mute
        ? 0
        : (Math.abs(m.mainVolume[0]) + Math.abs(m.mainVolume[1])) / 2 / SIGNED_VOLUME_MAX,
    };
  }
}
