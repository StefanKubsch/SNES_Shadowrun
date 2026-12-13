// Intro and cutscene views share validated arrays before worker cloning.
import { prepareTableGroup } from './table-groups.mjs';
const INTRO = {
  characters: 'intro_sprite_tiles',
  columns: 'intro_sprite_columns',
  rows: 'intro_sprite_rows',
  left: 'intro_sprite_x',
  top: 'intro_sprite_y',
  frames: 'intro_frames_df77',
  panFrames: 'intro_frames',
  nearEvents: 'intro_events_e900',
  farEvents: 'intro_events_e971',
  spawns: 'intro_spawns',
  spawnX: 'intro_e900_x',
  spawnY: 'intro_e900_y',
  soundLevels: 'intro_sound_voices',
  soundPans: 'intro_sound_pans',
  spriteXBits: 'intro_sprite_x_bits',
  unpacks: 'intro_unpacks',
  windowEdges: 'intro_window_edges',
};
const CUTSCENE = {
  audioModes: 'scene_audio_modes',
  sounds: 'scene_sounds',
  targets: 'scene_targets',
  steps: 'scene_steps',
  endSteps: 'scene_end_steps',
  frames: 'scene_frames',
  endFrames: 'scene_end_frames',
  spriteBases: 'scene_sprite_bases',
  animationCalls: 'scene_animation_calls',
  windowEdges: 'scene_window_edges',
  engineDisplacements: 'scene_displacements_d022',
  pitchDisplacements: 'scene_displacements_d0fd',
  spriteParts: 'scene_sprite_parts',
};
export const prepareCinematicTables = (records) => ({
  intro: prepareTableGroup(records, INTRO, 'intro_table_index_frontier'),
  cutscene: prepareTableGroup(records, CUTSCENE, 'cutscene_table_index_frontier'),
});
