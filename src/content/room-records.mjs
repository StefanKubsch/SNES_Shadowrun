// Resolve transitional room cursor tokens to decoded records. The loader owns
// their layout; room consumers only need these maps until their cursors migrate.
const cache = new WeakMap();
function indexes(mem) {
  const content = mem.gameContent;
  if (!content?.roomLayout) return null;
  let maps = cache.get(content);
  if (!maps) {
    const rooms = content.roomData.rooms;
    maps = {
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
