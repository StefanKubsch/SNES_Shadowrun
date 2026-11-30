// Weapon owner lookup and captured bonus-record access. Search limits and encoded
// records remain here while shooting uses named runner equipment and skills.
import { dataBankWord } from '../system/data-bank.mjs';
import { taskStop } from '../system/task-stop.mjs';
import {
  WEAPON_OWNERS,
  WEAPON_OWNERS_END,
  WEAPON_RECORDS,
  WEAPON_RECORD_BANKS,
  WEAPON_SEARCH_LIMIT,
  RECORD_BONUS_KIND_5,
  RECORD_BONUS_RANGED,
  RECORD_BONUS_CLOSE,
} from '../data/native-object-shoot.mjs';
import { BYTE_MASK, WORD_BITS, WORD_MASK, LONG_MASK } from '../constants/bits.mjs';

export function weaponOwner(mem, number) {
  let owner = WEAPON_OWNERS_END;
  for (let count = 0; ; count++) {
    if (count === WEAPON_SEARCH_LIMIT)
      taskStop('task_native_8860_weapon_search_unbounded', { object: number });
    owner = (owner - 2) & WORD_MASK;
    if (dataBankWord(mem, WEAPON_OWNERS, owner) === number) break;
  }
  const pointer = dataBankWord(mem, WEAPON_RECORDS, owner),
    bank = dataBankWord(mem, WEAPON_RECORD_BANKS, owner),
    byte = (offset) =>
      mem.read8(((pointer | ((bank & BYTE_MASK) << WORD_BITS)) + offset) & LONG_MASK);
  return {
    index: owner / 2,
    pointer,
    bank,
    get unarmedBonus() {
      return byte(RECORD_BONUS_KIND_5);
    },
    get rangedBonus() {
      return byte(RECORD_BONUS_RANGED);
    },
    get closeBonus() {
      return byte(RECORD_BONUS_CLOSE);
    },
  };
}
