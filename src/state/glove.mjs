// Shared glove movement, targeting and name-window state over the existing owners.
// Search scratch remains an explicit compatibility bridge; the draw list has its owner
// in object-lists.mjs.
import { serviceWords } from './service-words.mjs';
import { ACTION_OVERRIDE_ROW } from './action-menu.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { noticeState } from './notices.mjs';
import { frontendState } from './frontend.mjs';
import { argumentWords, objectWork } from './object-work.mjs';
import { cameraState } from './camera.mjs';
import { windowManagerState } from './windows.mjs';
import { textDecodingState } from './text-decoding.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { objectDrawList, drawEntryInLowMirror, drawIndexField } from './object-lists.mjs';
const SEARCH_SCRATCH = {
  screenX: 0x0e,
  screenY: 0x11,
  objectX: 0x14,
  objectY: 0x17,
  kindIndex: 0x1a,
};
const searchWords = serviceWords(SEARCH_SCRATCH);
// The action local at 6B is the glove interaction's own word (service-words.mjs).
// The interaction result is the first caller argument (by position).
const INTERACTION_ARGUMENTS = { result: 0 },
  interactionWords = serviceWords({ actionScratch: 0x6b });
// The place's pixel x lies on the text line pixels word (windows-text.mjs, step 270).
// The place's half pixel x and pixel y are the object work words at A2 and A5.
const PLACE_WORDS = { halfPixelX: 'blastCentre', pixelY: 'blastDamage' };
import { combatState } from './combat.mjs';
import { windowsText } from './windows-text.mjs';
import { ownedField, ownedByte } from './named-fields.mjs';
const states = new WeakMap();
export function gloveState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const field = (name) => ownedField(wram, combatState, name);
  state = Object.defineProperties(
    {
      camera: cameraState(wram),
      notices: noticeState(wram),
      place: Object.defineProperties(
        {},
        {
          pixelX: ownedField(wram, windowsText, 'textLinePixels'),
          ...Object.fromEntries(
            Object.entries(PLACE_WORDS).map(([name, field]) => [
              name,
              ownedField(wram, objectWork, field),
            ]),
          ),
        },
      ),
      windows: windowManagerState(wram),
      decoding: textDecodingState(wram),
      search: Object.defineProperties({}, searchWords(wram)),
      drawObject(offset) {
        if (!drawEntryInLowMirror(offset)) taskStop('draw_list_required', { index: offset });
        return objectDrawList(wram).read(offset);
      },
    },
    {
      ...argumentWords(wram, INTERACTION_ARGUMENTS),
      ...interactionWords(wram),
      player: ownedField(wram, sceneRoomState, 'playerObject'),
      memberMenuActive: ownedField(wram, windowsText, 'memberActive'),
      dialogWindow: ownedField(wram, windowsText, 'dialogWindow'),
      actionOverride: ownedField(wram, windowsText, 'actionFlags', ACTION_OVERRIDE_ROW),
      aimingWeapon: field('aimingWeapon'),
      spellTarget: field('spellTarget'),
      kind: field('gloveKind'),
      x: field('gloveX'),
      y: field('gloveY'),
      pixelX: ownedByte(wram, combatState, 'gloveX', 0, 1),
      pixelY: ownedByte(wram, combatState, 'gloveY', 0, 1),
      speedX: field('gloveSpeedX'),
      speedY: field('gloveSpeedY'),
      snapX: field('gloveSnapX'),
      snapY: field('gloveSnapY'),
      baseX: field('gloveBaseX'),
      baseY: field('gloveBaseY'),
      limitKind: field('gloveLimitKind'),
      aimingSpell: field('aimingSpell'),
      scriptChoice: field('scriptGloveChoice'),
      held: ownedField(wram, frontendState, 'padHeld'),
      pressed: ownedField(wram, frontendState, 'padPressed'),
      drawIndex: drawIndexField(wram),
      targetTag: field('gloveTarget'),
      targetObject: field('gloveObject'),
      nameWindow: ownedField(wram, windowsText, 'gloveNameWindow'),
    },
  );
  states.set(wram, state);
  return state;
}
