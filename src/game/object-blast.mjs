// Apply an explosion to hittable objects within range on all three axes.
import { objectActionState, LAST_BLAST_SLOT, BLAST_HITTABLE } from '../state/object-actions.mjs';
import { hitObject } from './object-hit.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { objectWord, objectWordIn } from '../state/objects.mjs';

const BLAST_REACH = 0x60,
  // The hit gets no shooter.
  NO_SHOOTER = WORD_MASK;

// Whether the blast reaches the slot: an object that can be hit within reach on each
// axis.
function blastReaches(mem, centre, slot) {
  if (objectWordIn(mem.wram, 'kind', slot) & WORD_SIGN) return false;
  if (!(objectWord(mem, 'flags', slot) & BLAST_HITTABLE)) return false;
  for (const field of ['x', 'y', 'height']) {
    const difference = (objectWord(mem, field, slot) - objectWord(mem, field, centre)) & WORD_MASK,
      distance = difference & WORD_SIGN ? -difference & WORD_MASK : difference;
    if (distance >= BLAST_REACH) return false;
  }
  return true;
}

// Visit slots in reverse order. Each hit may wait and change the shared damage.
export function* hitObjectsInBlastSequence(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    state = objectActionState(mem.wram),
    centre = state.actorArgument;
  yield () => {
    state.blastCentre = centre;
    state.blastDamage = state.actionArgument;
  };
  for (let slot = LAST_BLAST_SLOT; slot >= 0; slot -= 2) {
    let reached, damage;
    yield () => {
      reached = blastReaches(mem, centre, slot);
      damage = state.blastDamage;
    };
    if (reached) yield* hitObject(h, events, renderBuffer, damage, slot, NO_SHOOTER);
  }
}
