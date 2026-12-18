import { gameplayRecordState } from '../state/saved-services.mjs';
import { jakeState } from '../state/jake.mjs';
import { partyState } from '../state/party.mjs';
// Optional departures from the European original. Source contracts and
// regression cases: docs/BUGFIXES.md. Oracle callers keep ORIGINAL_GAMEPLAY.
import { VmFault } from '../vm/memory.mjs';
import { BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
import { tasksOf } from '../script/task-api.mjs';

// Script 162: Charisma limits and the last word index including Jake.
const CHARISMA_ONE_FOLLOWER_MAX = 3,
  CHARISMA_TWO_FOLLOWERS_MAX = 5,
  GROUP_ONE_FOLLOWER_LAST_INDEX = 2,
  GROUP_TWO_FOLLOWERS_LAST_INDEX = 4,
  GROUP_THREE_FOLLOWERS_LAST_INDEX = 6;
// Arrival proxy 38C and the reservation/arrival bits (docs/BUGFIXES.md).
const AKIMI_OBJECT = 0x1b6d,
  AKIMI_RESERVED = 0x80,
  AKIMI_ARRIVED = 0x40,
  AKIMI_ARRIVAL_SCRIPT = 0x38c;
// Original state record layout (src/data/lz-streams.mjs).
const UNOWNED_HOLDER = WORD_MASK;
// Exact initial state of actor 18A3; script 28D tests its unavailable bit.
const VEST_UNAVAILABLE_STATE = 0x0100;
// Dialog and topic IDs from assets/vm-dialogs.json (docs/BUGFIXES.md).
const PUSHKIN_DIALOG = 67,
  HEAD_COMPUTER_TOPIC = 20,
  ED_BEFORE_EXAM_DIALOG = 0x19,
  EXAMINATION_TOPIC = 0x0f,
  TOPIC_LIST_END = BYTE_MASK;
// Script 386 sets the defeat bit; 80:9D7A uses the removed holder value.
const VAMPIRE_OBJECT = 0x0188,
  VAMPIRE_DEFEATED = 0x40,
  REMOVED_HOLDER = 0x1538;

// fourSaveSlots (quality of life, docs/SAVING.md): 16 KiB SRAM and four slots
// in the title and bed menus. Settings and recordings without the key keep
// the original two slots.
// instantText (quality of life, docs/INSTANT-TEXT.md): window and dialog text
// transfers run without waiting for frames. Recordings without the key keep
// the original timing; stored browser settings without it get the default.
// fluidControls (controls, docs/CONTROLS.md): the mouse keeps moving the crosshair and
// the spell pointer while the original's player control pauses (after a shot).
// Recordings without the key keep the original handling; stored browser settings
// without it get the default.
// autoOpenDoors (controls, docs/CONTROLS.md, 2026-12-15): walking against a closed door
// for a few frames opens it (src/game/auto-open-doors.mjs). Off by default; recordings and
// stored settings without the key keep it off.
// skipIntro (quality of life, docs/INTRO-SKIP.md, 2026-12-01): the cold start runs the
// boot screens' settings and sound driver work without showing the two copyright
// screens, and the first title cycle opens the start menu without the prologue and
// title. Recordings and stored settings without the key keep the original start.
// aimReleaseFix (part of the bug fixes, docs/BUGFIXES.md, 2026-11-17): ending an aim
// in the frame of a turn returns the leader to the idle action. It has no switch of
// its own and applies only with bugfixes; recordings without the key keep the
// earlier handling, stored browser settings without it get the default.
export const DEFAULT_GAMEPLAY = Object.freeze({
  version: 1,
  bugfixes: true,
  preventExploits: false,
  fourSaveSlots: false,
  instantText: true,
  fluidControls: true,
  autoOpenDoors: false,
  skipIntro: false,
  aimReleaseFix: true,
});
export const ORIGINAL_GAMEPLAY = Object.freeze({
  version: 1,
  bugfixes: false,
  preventExploits: false,
  fourSaveSlots: false,
  instantText: false,
  fluidControls: false,
  autoOpenDoors: false,
  skipIntro: false,
  aimReleaseFix: false,
});

export function gameplaySettings(value = DEFAULT_GAMEPLAY) {
  if (
    !value ||
    value.version !== 1 ||
    typeof value.bugfixes !== 'boolean' ||
    typeof value.preventExploits !== 'boolean' ||
    !['boolean', 'undefined'].includes(typeof value.fourSaveSlots) ||
    !['boolean', 'undefined'].includes(typeof value.instantText) ||
    !['boolean', 'undefined'].includes(typeof value.fluidControls) ||
    !['boolean', 'undefined'].includes(typeof value.autoOpenDoors) ||
    !['boolean', 'undefined'].includes(typeof value.skipIntro) ||
    !['boolean', 'undefined'].includes(typeof value.aimReleaseFix)
  )
    throw new VmFault('gameplay_settings_required');
  return Object.freeze({
    version: 1,
    bugfixes: value.bugfixes,
    preventExploits: value.preventExploits,
    fourSaveSlots: value.fourSaveSlots === true,
    instantText: value.instantText === true,
    fluidControls: value.fluidControls === true,
    autoOpenDoors: value.autoOpenDoors === true,
    skipIntro: value.skipIntro === true,
    aimReleaseFix: value.aimReleaseFix === true,
  });
}

export function storedGameplay(text) {
  try {
    const value = JSON.parse(text);
    return gameplaySettings({
      ...value,
      instantText: value?.instantText ?? DEFAULT_GAMEPLAY.instantText,
      fluidControls: value?.fluidControls ?? DEFAULT_GAMEPLAY.fluidControls,
      aimReleaseFix: value?.aimReleaseFix ?? DEFAULT_GAMEPLAY.aimReleaseFix,
    });
  } catch {
    return DEFAULT_GAMEPLAY;
  }
}

export const fixesEnabled = (a) => a.vm?.gameplay?.bugfixes === true;
export const fourSaveSlots = (a) => a.vm?.gameplay?.fourSaveSlots === true;
export const introSkipped = (a) => a.vm?.gameplay?.skipIntro === true;
export const aimReleaseFixed = (a) => fixesEnabled(a) && a.vm?.gameplay?.aimReleaseFix === true;

// 2DE6 is the last WORD index, including Jake. Four WORDs fit in each
// roster column. Script 162 uses the same Charisma thresholds at hire time.
function canAkimiJoin(a) {
  const last = partyState(a.mem).lastIndex,
    charisma = jakeState(a.mem).charisma;
  const limit =
    charisma <= CHARISMA_ONE_FOLLOWER_MAX
      ? GROUP_ONE_FOLLOWER_LAST_INDEX
      : charisma <= CHARISMA_TWO_FOLLOWERS_MAX
        ? GROUP_TWO_FOLLOWERS_LAST_INDEX
        : GROUP_THREE_FOLLOWERS_LAST_INDEX;
  return last >= 0 && !(last & 1) && last < limit;
}

// Only the arrival proxy (script 38C) may defer a paid reservation. Other
// readers, notably the video phone menu, must still see the hired flag.
export function akimiArrivalFlags(a, object, flags) {
  if (
    !fixesEnabled(a) ||
    object !== AKIMI_OBJECT ||
    !(flags & AKIMI_RESERVED) ||
    flags & AKIMI_ARRIVED
  )
    return flags;
  const tasks = tasksOf(a);
  if (tasks.script(tasks.current()) !== AKIMI_ARRIVAL_SCRIPT || canAkimiJoin(a)) return flags;
  // The proxy leaves without consuming the reservation. Revisiting Daley
  // Station after making room retries the original arrival sequence.
  return flags & (BYTE_MASK ^ AKIMI_RESERVED);
}

// Only the original unavailable, unowned shop record is eligible. Purchases
// move its holder; importing or loading them must never restock the item.
export function unlockBulletproofVest(a) {
  if (!fixesEnabled(a)) return;
  const vest = gameplayRecordState(a).vest;
  if (
    vest.tagAndFlags === VEST_UNAVAILABLE_STATE &&
    vest.count === 0 &&
    vest.holder === UNOWNED_HOLDER
  )
    vest.flags = 0;
}

// 3CA3 holds a sorted, FF-terminated list; 3CD6 holds its parallel flags.
// Teach Head Computer at Pushkin, preserving the existing Raitsov route.
export function preparePushkinTopics(a, dialog) {
  if (!fixesEnabled(a) || dialog !== PUSHKIN_DIALOG) return;
  const topics = gameplayRecordState(a).topics,
    capacity = topics.capacity;
  let end = 0;
  while (end < capacity && topics.read(end) !== TOPIC_LIST_END) end++;
  if (end === capacity) throw new VmFault('gameplay_topic_list_required');
  let at = 0;
  while (at < end && topics.read(at) < HEAD_COMPUTER_TOPIC) at++;
  if (at < end && topics.read(at) === HEAD_COMPUTER_TOPIC) {
    topics.writeFlag(at, 0);
    return;
  }
  if (end + 1 >= capacity) throw new VmFault('gameplay_topic_list_full');
  for (let i = end; i > at; i--) {
    topics.write(i, topics.read(i - 1));
    topics.writeFlag(i, topics.readFlag(i - 1));
  }
  topics.write(end + 1, TOPIC_LIST_END);
  topics.write(at, HEAD_COMPUTER_TOPIC);
  topics.writeFlag(at, 0);
}

// The monorail retires this topic even if Ed has yet to examine Jake.
export function prepareEdTopics(a, dialog) {
  if (!fixesEnabled(a) || dialog !== ED_BEFORE_EXAM_DIALOG) return;
  const topics = gameplayRecordState(a).topics;
  for (let at = 0; at < topics.capacity; at++) {
    const topic = topics.read(at);
    if (topic > EXAMINATION_TOPIC) return;
    if (topic === EXAMINATION_TOPIC) {
      if (topics.readFlag(at)) topics.writeFlag(at, 0);
      return;
    }
  }
}

// Script 06C resets the Vampire's state while setting up the Jester fight.
// Preserve an actual defeat (bit 40) and use the original removed-holder
// sentinel (9D7A) so A3B6 cannot instantiate him again after the portal.
export function keepVampireDefeated(a, object, value, record) {
  if (!a.vm?.gameplay?.preventExploits || object !== VAMPIRE_OBJECT || value !== 0) return false;
  const saved = gameplayRecordState(a).record(record);
  if (!(saved.flags & VAMPIRE_DEFEATED)) return false;
  saved.holder = REMOVED_HOLDER;
  return true;
}
