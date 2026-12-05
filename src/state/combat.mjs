// Combat, targeting, party formation and runner equipment storage.
// Equipment rows keep their odd weapon words and byte ratings. Saved fields are
// serialized through the shared byte boundary; no second WRAM copy is maintained.
// Fight/party indices outside these storage spans retain their original aliases.
import { STATE_LAYOUT } from './state-layout.mjs';
import * as W from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';
const field = (count = 1, bytes = 2, stride = bytes) => Object.freeze({ count, bytes, stride });
export const COMBAT_FIELDS = Object.freeze({
  playerIdle: field(),
  aimingWeapon: field(),
  aimingSpell: field(),
  aimTarget: field(),
  aimAction: field(),
  leaderOnly: field(),
  scriptGloveChoice: field(),
  spellTarget: field(),
  fightIndex: field(),
  fightMusic: field(),
  fightKarma: field(),
  firstRemoval: field(),
  harmlessHits: field(),
  fightUnread: field(),
  hitFrames: field(),
  groupIndex: field(),
  formationIndex: field(),
  formationUnmoved: field(),
  spellScript: field(),
  spellName: field(),
  spellLevelPointer: field(),
  gloveSpeedX: field(),
  gloveSpeedY: field(),
  gloveX: field(),
  gloveY: field(),
  gloveKind: field(),
  gloveTarget: field(),
  gloveObject: field(),
  gloveSnapX: field(),
  gloveSnapY: field(),
  gloveBaseX: field(),
  gloveBaseY: field(),
  gloveLimitKind: field(),
  fightObjects: field((W.FIGHT_MUSIC - W.FIGHT_LIST) / 2),
  groupObjects: field(4),
  groupNumbers: field(4),
  groupPositions: field(4),
  groupSlots: field(4),
  formationX: field((W.FORMATION_LAST + 2) / 2),
  formationY: field((W.FORMATION_LAST + 2) / 2),
  formationHeight: field((W.FORMATION_LAST + 2) / 2),
  formationDirection: field((W.FORMATION_LAST + 2) / 2),
  armour: field(13, 2, 8),
  armourRating: field(13, 1, 8),
  weapon: field(13, 2, 8),
  weaponKind: field(13, 1, 8),
  weaponDamage: field(13, 1, 8),
  weaponRange: field(13, 1, 8),
  magic: field(13, 1),
});
const owner = workOwner(COMBAT_FIELDS, STATE_LAYOUT.combat);
export const combatState = owner.table,
  detachCombat = owner.detach,
  combatByte = owner.byte,
  setCombatByte = owner.setByte;
