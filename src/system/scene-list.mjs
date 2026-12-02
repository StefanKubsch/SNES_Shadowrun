// Scene command lists and palette copies share the frame-control state.
// A list of command bytes with their arguments sets up a screen: the NMI
// callback, packed graphics into VRAM, palettes and single registers. The
// command table scene_list_commands (81:EC2F) names the handler of each byte;
// a handler not known here stops at the frontier, as in the register-level
// version.
//
// The lifted list runs with 16-bit registers (the matrix requires them): the
// callback command then stores its bank as a word.
import { taskStop } from './task-stop.mjs';
import {
  sceneListCommands,
  SCENE_COMMAND_CALLBACK,
  SCENE_COMMAND_PALETTE,
  SCENE_COMMAND_PACKED_VRAM,
  SCENE_COMMAND_REGISTER,
} from '../data/scene-commands.mjs';
import { unpackStream } from './unpack.mjs';
import { paletteSourceByte, sceneListByte } from '../content/scene-lists.mjs';
import { videoOf } from '../video/picture-video.mjs';
import { frameControlState, SCENE_LIST_BUFFER } from '../state/frame-control.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

// Single register writes address banks 80 (data bank of 81:ECB7).
const REGISTER_BANK = 0x800000,
  REGISTER_SITE = 0x81ecc7;
// Copy count colours from source (long address) to CGRAM from colour first and to
// the palette shadow in WRAM (81:ECF2). A count of 0 copies 64 KB of bytes.
export function copyPalette(mem, video, source, first, count) {
  const bytes = (count * 2) & WORD_MASK,
    state = frameControlState(mem.wram);
  let shadow = first * 2,
    offset = 0;
  const colours = [];
  do {
    const value = paletteSourceByte(mem, source, offset);
    state.writeSceneColourByte(mem, shadow & WORD_MASK, value);
    colours.push(value);
    shadow++;
    offset = (offset + 1) & WORD_MASK;
  } while (offset % 2 !== 0 || offset !== bytes);
  videoOf(video).setColourBytes(first, colours);
}

// Run the scene command list at list (long address).
export function runSceneList(mem, video, port, list) {
  const state = frameControlState(mem.wram),
    table = sceneListCommands(mem),
    v = videoOf(video);
  let at = 0;
  const byte = () => sceneListByte(mem, list, at++),
    word = () => byte() | (byte() << BYTE_BITS);
  for (;;) {
    const command = sceneListByte(mem, list, at);
    if (command === 0) return;
    at++;
    const handler = table[command];
    if (!handler?.operation)
      taskStop('main_scene_command_frontier', {
        target: handler?.target ?? null,
        commandIndex: command * 2,
      });
    if (handler.operation === SCENE_COMMAND_CALLBACK) {
      state.callbackOffset = word();
      state.callbackBankWord = word();
    } else if (handler.operation === SCENE_COMMAND_PALETTE) {
      const colours = word(),
        bank = word(),
        address = word();
      copyPalette(
        mem,
        video,
        ((bank & BYTE_MASK) << WORD_BITS) | address,
        colours >>> BYTE_BITS,
        colours & BYTE_MASK,
      );
    } else if (handler.operation === SCENE_COMMAND_PACKED_VRAM) {
      // Unpack into the scene buffer at 7E:46A8, then send it to VRAM by DMA.
      // The unpacking only fills WRAM, so it may precede the transfer's set-up.
      const address = word(),
        stream = word(),
        bank = word(),
        bytes = word();
      unpackStream(mem, ((bank & BYTE_MASK) << WORD_BITS) | stream, SCENE_LIST_BUFFER.offset);
      v.transfer(0, { to: 'vram', address, bytes, source: SCENE_LIST_BUFFER.source }, [
        'increment',
        'mode',
        'target',
        'address',
        'bytes',
        'source',
        'bank',
        'start',
      ]);
    } else if (handler.operation === SCENE_COMMAND_REGISTER) {
      const register = word();
      port.write(REGISTER_BANK | register, byte(), 1, REGISTER_SITE);
    }
  }
}
