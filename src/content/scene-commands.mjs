// Loaded scene commands by purpose. Nonstandard command-table aliases and unknown
// list starts retain the lazy byte parser and its partial-failure ordering.
import {
  SCENE_COMMAND_CALLBACK,
  SCENE_COMMAND_PALETTE,
  SCENE_COMMAND_PACKED_PICTURE,
  SCENE_COMMAND_REGISTER,
} from '../data/scene-commands.mjs';
import { sceneListByte } from './scene-lists.mjs';
import { BYTE_BITS } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';

const FIELDS = {
  [SCENE_COMMAND_CALLBACK]: ['offset', 'bankWord'],
  [SCENE_COMMAND_PALETTE]: ['colours', 'bankWord', 'sourceOffset'],
  [SCENE_COMMAND_PACKED_PICTURE]: ['address', 'sourceOffset', 'bankWord', 'bytes'],
  [SCENE_COMMAND_REGISTER]: ['register', 'value'],
};
export function* sceneCommands(mem, list) {
  const { sceneDispatch, scenePrograms } = mem.gameContent,
    table = sceneDispatch.entries,
    loaded = sceneDispatch.standard ? scenePrograms?.lists.get(list) : undefined;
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
  const table = mem.gameContent?.scenePrograms?.table;
  return Number.isInteger(index) && index >= 0 && table?.[index] !== undefined
    ? table[index]
    : undefined;
};
