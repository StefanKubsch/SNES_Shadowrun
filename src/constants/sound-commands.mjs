// Shadowrun sound values shared by the game and the sound player (src/audio/sequencer.mjs).
// Sound sets of 81:F092 (assets/vm-sound.json): the game's, and the one of the title,
// start menu and intro.
export const SOUND_DIRECTORY_GAME = 0;
export const SOUND_DIRECTORY_TITLE = 3;
export const TITLE_MENU_SONG = 2;
// 81:E6AE/E775: the start-menu animation triggers these four pitched accents
// through the sound at volume request (table 81:E7B4), outside the note sequencer.
export const TITLE_MUSIC_ACCENT_LAST = 3;
// Full left (low byte) and right (high byte) level of the main volume requests.
export const FULL_VOLUME = 0x7f7f;
