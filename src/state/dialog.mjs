import { jakeState } from './jake.mjs';
import { dialogTopics } from './topics.mjs';
// Dialog fields resolve directly to their shared owners. Each returned view retains
// the storage selected at construction; Jake's alternate portrait keeps its existing
// live service lookup. Topic records retain their separate ownership.
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import {
  DIALOG_END,
  DIALOG_RECORD_FLAGS,
  GAME_OPTIONS,
  MEMBER_PORTRAIT,
  MUSIC,
  OPTION_MUSIC,
} from '../data/wram.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';

// Where the dialog keeps its windows and partner while it runs (the text natives and the
// topic scripts read them too).
const TEXT_WINDOW = 0x14,
  MENU_WINDOW = 0x17,
  PARTNER = 0x26;
// The end of the topic list; a topic with a set flag is hidden.
export const TOPIC_LIST_END = BYTE_MASK;
// "None", as a word.
export const NONE = 0xffff;

const layouts = {
  end: DIALOG_END,
  memberPortrait: MEMBER_PORTRAIT,
  recordFlags: DIALOG_RECORD_FLAGS,
  textWindow: TEXT_WINDOW,
  menuWindow: MENU_WINDOW,
  partner: PARTNER,
  music: MUSIC,
  options: GAME_OPTIONS,
};
const stores = new WeakMap();
function dialogFields(wram) {
  let fields = stores.get(wram);
  if (!fields) {
    const raw = workspaceMemory(wram);
    fields = Object.fromEntries(
      Object.entries(layouts).map(([name, at]) => [name, workspaceWord(raw, at)]),
    );
    stores.set(wram, fields);
  }
  return fields;
}

export function dialogState(mem) {
  const { wram } = mem,
    fields = dialogFields(wram);
  return {
    get ended() {
      return fields.end.get() !== 0;
    },
    // The end word: 0 runs on, any other value (FFFF from a cancel) ends the dialog.
    set endWord(value) {
      fields.end.set(value);
    },
    // The dialog whose portrait the status and spell menus show for the chosen member.
    get memberPortrait() {
      return fields.memberPortrait.get();
    },
    get recordFlags() {
      return fields.recordFlags.get();
    },
    set recordFlags(value) {
      fields.recordFlags.set(value);
    },
    get textWindow() {
      return fields.textWindow.get();
    },
    set textWindow(window) {
      fields.textWindow.set(window);
    },
    get menuWindow() {
      return fields.menuWindow.get();
    },
    set menuWindow(window) {
      fields.menuWindow.set(window);
    },
    get partner() {
      return fields.partner.get();
    },
    set partner(object) {
      fields.partner.set(object);
    },
    // Jake shows his alternate portrait.
    get jakeAlternate() {
      return jakeState(mem).alternatePortrait !== 0;
    },
    get music() {
      return fields.music.get();
    },
    get musicOption() {
      return (fields.options.get() & OPTION_MUSIC) !== 0;
    },
    // The known topics: the topic at a place of the list and its flag.
    topic: (place) => dialogTopics(wram).read(place),
    setTopic: (place, topic) => dialogTopics(wram).write(place, topic),
    topicFlag: (place) => dialogTopics(wram).readFlag(place),
    setTopicFlag: (place, flag) => dialogTopics(wram).writeFlag(place, flag),
  };
}
