// Volume controls (docs/AUDIO-OUTPUT.md, "Volume controls"): an ideal amplifier per
// bus and for the whole output. Each control is a plain gain in whole decibels; the
// lowest position mutes. Music and effects may rise above the original level (user
// decision 2026-12-15: up to +12 dB, sized by tools/audio-peak-survey.mjs), the
// master control only lowers. 0 dB everywhere reproduces the original mix exactly.
const MASTER_MAX_DB = 0;
export const VOLUME_MIN_DB = -40,
  BUS_MAX_DB = 12;
const DB_PER_DECADE = 20,
  DECIMAL_BASE = 10;

export const VOLUME_CONTROLS = Object.freeze({
  master: Object.freeze({ max: MASTER_MAX_DB, key: 'shadowrun.audio.volume.master.1' }),
  music: Object.freeze({ max: BUS_MAX_DB, key: 'shadowrun.audio.volume.music.1' }),
  effects: Object.freeze({ max: BUS_MAX_DB, key: 'shadowrun.audio.volume.effects.1' }),
});

// A stored or chosen level in whole dB, clamped to [VOLUME_MIN_DB, max]; fallback
// when missing or invalid.
function levelDb(value, max, fallback) {
  const n = value === null || value === undefined || value === '' ? fallback : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(VOLUME_MIN_DB, Math.round(n)));
}
// The level of a named control; 0 dB by default.
export const volumeDb = (name, value) => levelDb(value, VOLUME_CONTROLS[name].max, 0);

// The Tribute recordings (preview edition) have their own control from -40 to 0 dB.
// The album is mastered much louder than the game's effects, so it starts at -12 dB
// (the former default of 25 %). A level stored before 2026-12-15 as a linear factor
// from 0 to 1 (legacy) is taken over in whole dB.
export const TRIBUTE_VOLUME_DEFAULT_DB = -12,
  TRIBUTE_VOLUME_KEY = 'shadowrun.soundtrack.volume.2',
  TRIBUTE_VOLUME_LEGACY_KEY = 'shadowrun.soundtrack.volume.1';
export function tributeVolumeDb(stored, legacy = null) {
  if (stored === null || stored === undefined || stored === '') {
    const factor = legacy === null || legacy === undefined || legacy === '' ? NaN : Number(legacy);
    if (!(factor >= 0 && factor <= 1)) return TRIBUTE_VOLUME_DEFAULT_DB;
    return factor === 0
      ? VOLUME_MIN_DB
      : levelDb(DB_PER_DECADE * Math.log10(factor), 0, TRIBUTE_VOLUME_DEFAULT_DB);
  }
  return levelDb(stored, 0, TRIBUTE_VOLUME_DEFAULT_DB);
}

// A level as shown beside its slider: "+6 dB", "0 dB", "−12 dB" or the mute text.
export const volumeText = (db, off) =>
  db <= VOLUME_MIN_DB ? off : `${db > 0 ? '+' : db < 0 ? '−' : ''}${Math.abs(db)} dB`;

// The linear gain of a level: the lowest position mutes, 0 dB is exactly 1.
export const volumeGain = (db) =>
  db <= VOLUME_MIN_DB ? 0 : db === 0 ? 1 : DECIMAL_BASE ** (db / DB_PER_DECADE);

// The levels of all controls as linear gains for the audio worklet.
export const volumeGains = (levels) =>
  Object.fromEntries(Object.keys(VOLUME_CONTROLS).map((name) => [name, volumeGain(levels[name])]));
