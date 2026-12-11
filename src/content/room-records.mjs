// Validated room records and list successors share their loader-owned indexes.
// Compatibility tokens stay at this boundary until their consumers migrate.
export const roomEntryRecord = (mem, index) =>
  Number.isInteger(index) && index >= 0 ? mem.gameContent?.roomData.entries[index] : undefined;
export const roomListRecord = (mem, token) => mem.gameContent?.roomLayout?.lists.get(token);
