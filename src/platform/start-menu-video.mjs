// The start menu's frame uploads on the SNES picture (its frame job in
// src/frontend/start-menu.mjs): the menu sprites, the menu map, the menu colours and the
// animated title stripes, all by DMA on channel 0.
import { tableAt } from '../content/table-value.mjs';
import { menuBuffer, START_MENU_RESOURCES } from './start-menu-buffers.mjs';
import {
  sendFrontendSprites,
  setFrontendSpriteByte,
  setFrontendSpriteWord,
} from './sprite-buffer.mjs';

import { WORD_BITS } from '../constants/bits.mjs';
import { LAYER_BG1, LAYER_BG2, LAYER_BG3, LAYER_OBJ } from '../constants/ppu.mjs';

// The menu map goes to VRAM word 800. The ten title stripes (80 bytes each) come from
// bank 7F to the VRAM words of the menu table's stripe list.
const MENU_MAP_VRAM = 0x800,
  STRIPE_SOURCE_BANK = 0x7f << WORD_BITS,
  TITLE_STRIPES = 10,
  TITLE_STRIPE_BYTES = 0x80;

// OBJSEL of the menu: object size 1 (small 8, large 32 pixels) with name base 3 (81:E57E;
// Book I PDF 115, 2-27-1, register 2101).
const MENU_OBJSEL = 0x23;

// The title objects (81:E57E): four large objects, whose OAM entries come from the menu
// table (frontend_sprites), into the menu sprite buffer, with high table bits 10 each
// (Book I PDF 198, A-3).
const TITLE_OBJECT_BYTES = 16,
  TITLE_SPRITES_HIGH = 0xaa;
export function setTitleSprites(mem) {
  const t = mem.gameContent.frontendTables.menu;
  for (let n = 0; n < TITLE_OBJECT_BYTES; n++)
    setFrontendSpriteByte(mem.wram, 'entries', n, tableAt(t.objects, n));
  setFrontendSpriteWord(mem.wram, 'sizes', 0, TITLE_SPRITES_HIGH);
}

// The menu's object sizes and character base.
export function setMenuObjectSizes(video) {
  video.setObjectSelectByte(MENU_OBJSEL);
}
// The title layers BG1, BG2 and BG3 on the main screen, with the sprites if sprites.
const TITLE_LAYERS = LAYER_BG1 | LAYER_BG2 | LAYER_BG3;
export function showMenuTitleLayers(video, sprites) {
  video.setMainLayers(sprites ? TITLE_LAYERS | LAYER_OBJ : TITLE_LAYERS);
}
// The menu map.
function sendMenuMap(video) {
  video.transfer(
    0,
    {
      to: 'vram',
      source: START_MENU_RESOURCES.map,
      bytes: START_MENU_RESOURCES.mapBytes,
      address: MENU_MAP_VRAM,
    },
    ['increment', 'mode', 'target', 'source', 'bank', 'bytes', 'address', 'start'],
  );
}
// The menu colours: the title palette buffer holds a colour word per CGRAM colour from
// colour 0.
export const menuColour = (mem, colour) => menuBuffer(mem, 'palette').word(colour * 2);
export function setMenuColour(mem, colour, value) {
  menuBuffer(mem, 'palette').setWord(colour * 2, value);
}
// The menu palette from colour 0.
function sendMenuColours(video) {
  video.transfer(
    0,
    {
      to: 'cgram',
      address: 0,
      source: START_MENU_RESOURCES.palette,
      bytes: START_MENU_RESOURCES.paletteBytes,
    },
    ['address', 'mode', 'target', 'source', 'bank', 'bytes', 'start'],
  );
}
// The title stripes at their current animation sources, from the last one down.
function sendTitleStripes(mem, video) {
  const t = mem.gameContent.frontendTables.menu;
  video.transfer(0, { to: 'vram', source: STRIPE_SOURCE_BANK }, [
    'increment',
    'mode',
    'bank',
    'target',
  ]);
  const stripes = menuBuffer(mem, 'stripes');
  for (let n = TITLE_STRIPES - 1; n >= 0; n--)
    video.transfer(
      0,
      {
        to: 'vram',
        source: stripes.word(n * 2),
        bytes: TITLE_STRIPE_BYTES,
        address: tableAt(t.stripePositions, n),
      },
      ['source', 'bytes', 'address', 'start'],
    );
}

// The counter is live after the base uploads. Report whether the animation
// stripes were sent so playback can advance the frame under the same gate.
export function sendStartMenuFrame(mem, video, state) {
  sendFrontendSprites(video, mem.wram);
  sendMenuMap(video);
  sendMenuColours(video);
  if (state.frameCounter === 0) return false;
  sendTitleStripes(mem, video);
  return true;
}
