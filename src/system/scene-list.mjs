// Scene command lists and palette copies share the frame-control state.
// A list of command bytes with their arguments sets up a screen: the NMI
// callback, packed graphics into VRAM, palettes and single registers. The
// command table scene_list_commands (81:EC2F) names the handler of each byte;
// a handler not known here stops at the frontier, as in the register-level
// version.
//
// The lifted list runs with 16-bit registers (the matrix requires them): the
// callback command then stores its bank as a word.
import { frameCallback } from '../content/frame-callbacks.mjs';
import {
  SCENE_COMMAND_CALLBACK,
  SCENE_COMMAND_PALETTE,
  SCENE_COMMAND_PACKED_PICTURE,
  SCENE_COMMAND_REGISTER,
} from '../data/scene-commands.mjs';
import { unpackStream } from './unpack.mjs';
import { sceneCommands } from '../content/scene-commands.mjs';
import { copyPalette } from '../platform/scene-palette.mjs';
import { sendScenePicture, setSceneRegister } from '../platform/scene-screen-video.mjs';
import { frameControlState, SCENE_LIST_BUFFER } from '../state/frame-control.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

// Run the scene command list at list (long address).
export function runSceneList(mem, video, port, list) {
  const state = frameControlState(mem.wram);
  for (const command of sceneCommands(mem, list)) {
    if (command.operation === SCENE_COMMAND_CALLBACK) {
      // The callback publishes its frame job in the bank of the bank word. The fields are
      // read in list order; a failing bank read leaves the offset written.
      const offset = (state.callbackOffset = command.offset),
        bankWord = command.bankWord;
      state.callbackOffset =
        frameCallback(((bankWord & BYTE_MASK) << WORD_BITS) | offset) & WORD_MASK;
      state.callbackBankWord = bankWord;
    } else if (command.operation === SCENE_COMMAND_PALETTE) {
      const colours = command.colours,
        bank = command.bankWord,
        address = command.sourceOffset;
      copyPalette(
        mem,
        video,
        ((bank & BYTE_MASK) << WORD_BITS) | address,
        colours >>> BYTE_BITS,
        colours & BYTE_MASK,
      );
    } else if (command.operation === SCENE_COMMAND_PACKED_PICTURE) {
      // Unpack into the scene list buffer, then show the picture at its address. The
      // fields are read in list order.
      const address = command.address,
        stream = command.sourceOffset,
        bank = command.bankWord,
        bytes = command.bytes;
      unpackStream(mem, ((bank & BYTE_MASK) << WORD_BITS) | stream, SCENE_LIST_BUFFER.offset);
      sendScenePicture(video, address, bytes);
    } else if (command.operation === SCENE_COMMAND_REGISTER) {
      setSceneRegister(port, command.register, command.value);
    }
  }
}
