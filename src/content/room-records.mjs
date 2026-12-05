// Resolve transitional room cursor tokens to decoded records. The loader owns
// their layout; room consumers only need these maps until their cursors migrate.
const cache = new WeakMap();
function indexes(mem) {
  const content = mem.gameContent;
  if (!content?.roomLayout) return null;
  let maps = cache.get(content);
  if (!maps) {
    const rooms = content.roomData.rooms;
    const lists = new Map();
    rooms.forEach((room, index) => {
      let token = content.roomLayout.headers[index] + 5 + room.actors.length * 6;
      for (const [name, bytes] of [
        ['boxes', 12],
        ['scripts', 14],
        ['exits', 14],
        ['points', 6],
        ['sight', 12],
      ]) {
        const entries = room[name],
          next = token + 1 + entries.length * bytes;
        lists.set(token, { name, entries, next });
        token = next;
      }
    });
    maps = {
      lists,
      headers: new Map(content.roomLayout.headers.map((token, index) => [token, rooms[index]])),
      cameras: new Map(content.roomLayout.cameras.map((token, index) => [token - 1, rooms[index]])),
    };
    cache.set(content, maps);
  }
  return maps;
}
export const roomRecord = (mem, header) => indexes(mem)?.headers.get(header);
export const cameraRoomRecord = (mem, token) => indexes(mem)?.cameras.get(token);
export const roomEntryRecord = (mem, index) =>
  Number.isInteger(index) && index >= 0 ? mem.gameContent?.roomData.entries[index] : undefined;

export const roomListRecord = (mem, token) => indexes(mem)?.lists.get(token);
