import { SoundtrackPlayer } from './soundtrack-player.mjs';

export const createSessionSound = (sets) => new SoundtrackPlayer(sets);

export const sessionMusic = (sound) => ({ music: sound.musicState() });
