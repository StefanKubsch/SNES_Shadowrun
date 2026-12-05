// Loaded scene commands by purpose. Nonstandard command-table aliases and unknown
// list starts retain the lazy byte parser and its partial-failure ordering.
import { decodeOnce } from '../data/named-tables.mjs';
import {
  sceneListCommands,
  SCENE_COMMAND_CALLBACK,
  SCENE_COMMAND_PALETTE,
  SCENE_COMMAND_PACKED_VRAM,
  SCENE_COMMAND_REGISTER,
  SCENE_COMMAND_NOOP,
} from '../data/scene-commands.mjs';
import { sceneListByte } from './scene-lists.mjs';
import { BYTE_BITS, HEX_RADIX, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';

const ORIGINAL = [
  null,
  SCENE_COMMAND_NOOP,
  SCENE_COMMAND_CALLBACK,
  SCENE_COMMAND_PACKED_VRAM,
  SCENE_COMMAND_PALETTE,
  SCENE_COMMAND_REGISTER,
  SCENE_COMMAND_NOOP,
  SCENE_COMMAND_NOOP,
  SCENE_COMMAND_NOOP,
];
const FIELDS = {
  [SCENE_COMMAND_CALLBACK]: ['offset', 'bankWord'],
  [SCENE_COMMAND_PALETTE]: ['colours', 'bankWord', 'sourceOffset'],
  [SCENE_COMMAND_PACKED_VRAM]: ['address', 'sourceOffset', 'bankWord', 'bytes'],
  [SCENE_COMMAND_REGISTER]: ['register', 'value'],
};
const number = (label) => parseInt(label.replace(':', ''), HEX_RADIX);
function normalized(command) {
  if ('pointer' in command) {
    const pointer = number(command.pointer);
    return {
      operation: SCENE_COMMAND_CALLBACK,
      offset: pointer & WORD_MASK,
      bankWord: pointer >>> WORD_BITS,
    };
  }
  if ('palette' in command) {
    const source = number(command.palette);
    return {
      operation: SCENE_COMMAND_PALETTE,
      colours: (number(command.first) << BYTE_BITS) | number(command.count),
      bankWord: source >>> WORD_BITS,
      sourceOffset: source & WORD_MASK,
    };
  }
  if ('unpack' in command) {
    const source = number(command.unpack);
    return {
      operation: SCENE_COMMAND_PACKED_VRAM,
      address: number(command.vram),
      sourceOffset: source & WORD_MASK,
      bankWord: source >>> WORD_BITS,
      bytes: number(command.length),
    };
  }
  if ('port' in command)
    return {
      operation: SCENE_COMMAND_REGISTER,
      register: number(command.port),
      value: number(command.value),
    };
  return { operation: SCENE_COMMAND_NOOP };
}
function loadedLists(mem) {
  return decodeOnce(mem, 'scene_lists', ({ gameContent }) => {
    const lists = new Map();
    for (const run of gameContent.sceneListRuns) {
      let next;
      for (const list of [...run.lists].reverse()) {
        const commands = list.commands.map(normalized);
        next = list.continues ? next && [...commands, ...next] : commands;
        lists.set(number(list.address), next);
      }
    }
    return lists;
  });
}

export function* sceneCommands(mem, list) {
  const table = sceneListCommands(mem);
  const loaded =
    mem.gameContent?.sceneListRuns &&
    ORIGINAL.every((operation, index) => !index || table[index]?.operation === operation)
      ? loadedLists(mem).get(list)
      : undefined;
  if (loaded) return yield* loaded;
  let at = 0;
  const byte = () => sceneListByte(mem, list, at++),
    word = () => byte() | (byte() << BYTE_BITS);
  for (;;) {
    const index = byte();
    if (!index) return;
    const { operation, target } = table[index] ?? {};
    if (!operation)
      taskStop('main_scene_command_frontier', { target: target ?? null, commandIndex: index * 2 });
    const command = { operation };
    for (const name of FIELDS[operation] ?? [])
      Object.defineProperty(command, name, {
        enumerable: true,
        get: name === 'value' ? byte : word,
      });
    yield command;
  }
}

export const cutsceneListReference = (mem, index) => {
  const table = mem.gameContent?.sceneListRuns?.find((run) => run.table)?.table;
  return Number.isInteger(index) && index >= 0 && table?.[index] !== undefined
    ? number(table[index])
    : undefined;
};
