// Script queries read the kind of an actor or object, then its live metadata.
// Content decoding and the distinct source read widths belong to the providers.
import { actorKindReference } from '../content/actors.mjs';
import { kindValue, kindFlags } from '../content/kinds.mjs';
import { longObjectWord } from '../state/objects.mjs';

export const actorKind = (mem, actor) => actorKindReference(mem, actor);
export const actorKindValue = (mem, actor) => kindValue(mem, actorKind(mem, actor));
export const actorKindFlags = (mem, actor) => kindFlags(mem, actorKind(mem, actor));
export const objectKindValue = (mem, object) => kindValue(mem, longObjectWord(mem, 'kind', object));
