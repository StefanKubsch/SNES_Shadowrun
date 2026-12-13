// Frontend lookup views prepared once before worker cloning.
import { prepareTableGroup } from './table-groups.mjs';
const TITLE = {
  panUploads: 'frontend_pan_copies',
  scrollUploads: 'frontend_scroll_copies',
  fadeShifts: 'frontend_menu_fade_shifts',
  fadeMasks: 'frontend_menu_fade_masks',
};
const MENU = {
  stripePositions: 'frontend_text_positions',
  sounds: 'frontend_sound_words',
  fadeShifts: 'frontend_text_fade_shifts',
  fadeMasks: 'frontend_text_fade_masks',
  objects: 'frontend_sprites',
};
export const prepareFrontendTables = (records) => ({
  title: prepareTableGroup(records, TITLE, 'title_table_index_frontier'),
  menu: prepareTableGroup(records, MENU, 'menu_table_index_frontier'),
});
