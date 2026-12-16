// The sound requests of the game as commands of the SNES sound driver (81:F007). The
// driver echoes the last token on port 0; the CPU waits for that echo, then sends the
// parameter word on ports 2 and 3, the command on port 1 and the next token on port 0.
// The driver dispatches the command through its tables at $02C8/$02E2
// (src/platform/audio/sound-driver.mjs, docs/SOUND-DRIVER.md). The token is the audio work
// owner's commandToken (src/state/audio-work.mjs), projected unchanged.
//
// Game code calls the named requests below with the levels and sound words of its own
// data; only this module knows the command numbers and the port handshake.
import { soundState } from '../../state/sound.mjs';
import { APUIO0, APUIO1, APUIO2 } from '../../constants/hardware-registers.mjs';
import { BYTE_MASK } from '../../constants/bits.mjs';

// The driver's command numbers that the game uses.
export const DRIVER_COMMAND = Object.freeze({
  // A block list upload (driver $0635): byte count, destination word, then the bytes.
  upload: 0x01,
  // Main volume target, left low and right high byte; the driver moves towards it.
  volumeTarget: 0x02,
  // Step per tick towards the volume target, left low and right high byte ($068D).
  fadeStep: 0x03,
  song: 0x04,
  sound: 0x05,
  soundLevels: 0x06,
  // The sound of the low byte; the high byte's nibbles set its left/right volume ($0916).
  soundAtVolume: 0x07,
  // Main volume at once: left from the low, right from the high byte ($0692).
  volume: 0x08,
  songLevel: 0x0d,
  soundVoices: 0x0f,
  // A transfer of raw bytes to a destination (driver $097F).
  transfer: 0x10,
  // Output mode from the low byte ($060D; bit 7 stereo).
  outputMode: 0x14,
  // Pitch of the voices chosen by soundVoices ($09E3).
  voicePitch: 0x18,
});

// Original instructions, the sites of the device model.
const ECHO_SITE = 0x81f00e,
  PARAMETER_SITE = 0x81f013,
  COMMAND_SITE = 0x81f018,
  TOKEN_SITE = 0x81f01c;

// Send command with its parameter word through the port handshake.
export function sendDriverCommand(wram, port, command, parameter) {
  const state = soundState(wram),
    token = state.commandToken;
  while (port.read(APUIO0, 1, ECHO_SITE) !== token);
  const next = (token + 1) & BYTE_MASK;
  port.write(APUIO2, parameter, 2, PARAMETER_SITE);
  port.write(APUIO1, command & BYTE_MASK, 1, COMMAND_SITE);
  port.write(APUIO0, next, 1, TOKEN_SITE);
  state.commandToken = next;
}

const request = (command) => (wram, port, parameter) =>
  sendDriverCommand(wram, port, command, parameter);

// Set the main volume (left low, right high byte) at once.
export const setVolume = request(DRIVER_COMMAND.volume);
// Move the main volume towards levels (left low, right high byte).
export const setVolumeTarget = request(DRIVER_COMMAND.volumeTarget);
// The step per tick of that move (left low, right high byte).
export const setFadeStep = request(DRIVER_COMMAND.fadeStep);
// Play the song of the low byte (0 stops the song; 01xx repeats it).
export const playSongRequest = request(DRIVER_COMMAND.song);
// Play the sound word (the sound in the low byte) at the sound levels.
export const playSound = request(DRIVER_COMMAND.sound);
// The left (low byte) and right (high byte) levels of the next sounds.
export const setSoundLevels = request(DRIVER_COMMAND.soundLevels);
// Play the sound of the low byte at the left/right volume nibbles of the high byte.
export const playSoundAtVolume = request(DRIVER_COMMAND.soundAtVolume);
// The left (low byte) and right (high byte) level of the songs.
export const setSongLevel = request(DRIVER_COMMAND.songLevel);
// The voice mask the next sounds may use.
export const setSoundVoices = request(DRIVER_COMMAND.soundVoices);
// The output mode (bit 7 of the low byte: stereo).
export const setOutputMode = request(DRIVER_COMMAND.outputMode);
// The pitch word of the voices chosen by setSoundVoices.
export const setVoicePitch = request(DRIVER_COMMAND.voicePitch);

// The requests bound to one game memory and port, for scene runtimes.
export function soundRequests(wram, port) {
  const bind = (send) => (parameter) => send(wram, port, parameter);
  return Object.freeze({
    volume: bind(setVolume),
    volumeTarget: bind(setVolumeTarget),
    fadeStep: bind(setFadeStep),
    sound: bind(playSound),
    soundLevels: bind(setSoundLevels),
    soundAtVolume: bind(playSoundAtVolume),
    songLevel: bind(setSongLevel),
    soundVoices: bind(setSoundVoices),
    outputMode: bind(setOutputMode),
    voicePitch: bind(setVoicePitch),
  });
}

// The music beat the sound driver shows on port 2 ($0256), read at the caller's
// original instruction site (recorded runs answer with their observed values).
export const readMusicBeat = (port, site) => port.read(APUIO2, 1, site);
