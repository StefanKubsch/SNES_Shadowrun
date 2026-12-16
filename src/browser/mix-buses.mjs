// Music and sound-effect buses for presentation (docs/AUDIO-OUTPUT.md, "Volume
// controls"). The sequencer and mixer run unchanged, including music beats, voice
// allocation and echo, and the full output stays the original mix. The mixer's effects
// bus (src/audio/mixer.mjs) reuses the echo equations with its own memory; only voices
// not owned by song notes enter it (the sequencer's song voices). The page derives the
// music bus as the full mix minus this effects mix, so the volume controls and the
// Tribute soundtrack can weight music and effects apart.
import { Sequencer } from '../audio/sequencer.mjs';
import {
  SOUND_DIRECTORY_TITLE,
  TITLE_MENU_SONG,
  TITLE_MUSIC_ACCENT_LAST,
} from '../constants/sound-commands.mjs';

// Echo flags that stop the echo (writes off, reset): the effects echo memory clears.
const ECHO_STOP = 0xa0;

export class BusSequencer extends Sequencer {
  constructor(sets) {
    super(sets);
    this.menuMusicVoices = 0;
    this.menuAccent = false;
  }
  enableOutput(frames) {
    super.enableOutput(frames);
    this.mixer.enableEffects(this.mixer.bus.out.length);
  }
  takeEffectsOutput() {
    const effects = this.mixer.effects,
      samples = effects.out.slice(0, effects.outCount);
    effects.outCount = 0;
    return samples;
  }
  // The song's voices and the menu's music accents stay out of the effects bus.
  musicVoices() {
    return super.musicVoices() | this.menuMusicVoices;
  }
  // The sequencer stops the echo before a new set's echo setting; the private
  // presentation echo clears at the same moment.
  flagsWritten(value) {
    const effects = this.mixer.effects;
    if (effects && value & ECHO_STOP) {
      effects.memory.fill(0);
      effects.history.fill(0);
    }
  }
  // The menu's animated pitched accents belong to the music bus. UI move/choose sounds
  // 09/08 and all gameplay effects remain in the effects mix.
  playRequested(id, note, volume) {
    this.menuAccent =
      this.set?.number === SOUND_DIRECTORY_TITLE &&
      this.songNumber === TITLE_MENU_SONG &&
      id <= TITLE_MUSIC_ACCENT_LAST;
    try {
      return super.playRequested(id, note, volume);
    } finally {
      this.menuAccent = false;
    }
  }
  startSound(v, s, note, volume) {
    super.startSound(v, s, note, volume);
    this.menuMusicVoices = this.menuAccent
      ? this.menuMusicVoices | v.bit
      : this.menuMusicVoices & ~v.bit;
  }
}
