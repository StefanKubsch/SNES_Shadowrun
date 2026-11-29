import { gameStartupState } from '../state/game-start.mjs';
import { jakeState } from '../state/jake.mjs';
import { runnerContent } from '../content/runners.mjs';
import { runnerState } from '../state/runners.mjs';
import { partyState } from '../state/party.mjs';
// Initialize a new or saved game, then compose screen and room setup.
import { tasksOf } from '../script/task-api.mjs';
import { unpackStream } from '../system/unpack.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { unlockBulletproofVest } from './bugfixes.mjs';
import { setUpGameScreen } from './game-screen.mjs';
import { resetFixedColour } from './fixed-colour.mjs';
import { enterRoomSequence } from './room-entry.mjs';
import { fourSaveSlots } from './bugfixes.mjs';
import { readSaveSlot } from '../storage/srm.mjs';
import { savedGameState } from '../state/saved-game.mjs';
import { TEXT_NONE } from '../data/native-member-spell-menu.mjs';
import { WORD_SIGN } from '../constants/bits.mjs';

// The main start and the room start.
export const GAME_START = 0x9688,
  ROOM_START = 0x9699;
// A new game: the packed new-game state 8B:FBD2 (into 7E:2E00, inside the save
// state), the first room, story stage 1, an empty topic list (FF ends it in both
// bytes) and an empty group (the last word index before Jake joins).
const NEW_GAME_STREAM = 0x8bfbd2,
  NEW_GAME_TARGET = 0x2e00,
  NEW_GAME_ROOM = 3,
  FIRST_STORY_STAGE = 1,
  NO_TOPICS = 0xffff,
  SCRIPT_WORDS = 32;
// Jake's new-game record (src/data/runners.mjs): Body, Strength and Charisma 3,
// state-count maximum 30, Firearms and Computer 1; the listed bytes 0.
const JAKE_START_ATTRIBUTE = 3,
  JAKE_START_COUNT_MAX = 0x1e,
  JAKE_START_SKILL = 1;

// 80:98E9: the new game's state: the packed state, cleared script words, every
// runner's starting equipment and magic points, and Jake's record.
export function setUpNewGameState(a) {
  const { mem } = a,
    { wram } = mem;
  unpackStream(mem, NEW_GAME_STREAM, NEW_GAME_TARGET);
  unlockBulletproofVest(a);
  gameStartupState(wram).clearScriptVariables(SCRIPT_WORDS);
  for (const [index, defaults] of runnerContent(mem).entries()) {
    const runner = runnerState(mem, index);
    Object.assign(runner.armour, defaults.armour);
    Object.assign(runner.weapon, defaults.weapon);
    runner.magicPoints = defaults.magic_points;
  }
  const jake = jakeState(mem);
  for (const field of ['body', 'strength', 'charisma']) jake[field] = JAKE_START_ATTRIBUTE;
  jake.maxHealth = JAKE_START_COUNT_MAX;
  jake.magic = 0;
  jake.alternatePortrait = jake.dermalArmour = jake.wiredReflexes = 0;
  for (const name of Object.keys(jake.skills)) jake.skills[name] = 0;
  for (const name of Object.keys(jake.spells)) jake.spells[name] = 0;
  jake.skills.firearms = jake.skills.computer = JAKE_START_SKILL;
  const state = gameStartupState(wram);
  state.resources.fundsLow = 0;
  state.resources.fundsHigh = 0;
  state.resources.karma = 0;
  state.selectedSpellScript = 0;
  state.clearFirstSpell();
  state.selectedSpellName = TEXT_NONE;
}

// 80:960D: a new game. Returns its first room.
export function startNewGame(a) {
  const { wram } = a.mem;
  setUpNewGameState(a);
  gameStartupState(wram).topicsStart = NO_TOPICS;
  gameStartupState(wram).room.storyStage = FIRST_STORY_STAGE;
  partyState(a.mem).lastMember = -1;
  return NEW_GAME_ROOM;
}

// Load the selected slot after the title has checked its checksum.
export function loadSavedGame(a, slot) {
  readSaveSlot(a.mem.sram, slot, savedGameState(a.mem), fourSaveSlots(a));
  unlockBulletproofVest(a);
}

// 80:9688: the main start. Ends before the main loop at 80:96AB; returns that
// program counter.
// The live game loop enters it right after the owner (src/script/game-loop.mjs); it
// receives the owner's choice as a value. Legacy callers may omit it and use
// direct page word 0. It checks no registers. The register-level entry check
// (direct page 0, data bank 80, 16-bit registers) belongs to the proof callers
// (requireGameStartEntry in proof/caller/game-start.mjs).
export function* gameStartSequence(h, events, choice = gameStartupState(h.a.mem.wram).choice) {
  let room;
  yield () => {
    const { wram } = h.a.mem;
    if (choice & WORD_SIGN) room = startNewGame(h.a);
    else {
      loadSavedGame(h.a, choice);
      room = gameStartupState(wram).room.room;
    }
  };
  return yield* roomStartSequence(h, events, room);
}

// 80:9699: the game screen, the room and the fixed colour; the main loop's reload
// and exit requests are cleared. Ends before the main loop at 80:96AB.
export function* roomStartSequence(h, events, room) {
  yield () => setUpGameScreen(sceneRuntime(h), tasksOf(h.a));
  yield* enterRoomSequence(h, events, room);
  yield () => {
    const m = sceneRuntime(h);
    gameStartupState(m.wram).room.reload = 0;
    gameStartupState(m.wram).room.exit = 0;
    resetFixedColour(m);
  };
}

// The title cycle's demo runs startNewGame (80:960D) without the frame; the RTS form
// for register-level harnesses is startNewGameJsr in tools/register-forms/jsr-forms.mjs.
