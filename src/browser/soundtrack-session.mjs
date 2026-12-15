import { SoundtrackApu } from '../apu/soundtrack-apu.mjs';

export const createSessionApu = () => new SoundtrackApu();

export const sessionMusic = (apu) => ({ music: apu.musicState() });
