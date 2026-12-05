// Locate a decoded record by its transitional token. This index stores records,
// not a cartridge byte image; section readers select named fields themselves.
export function contentRecordAt(records, address) {
  if (!records) return undefined;
  let low = 0,
    high = records.length - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1,
      record = records[middle];
    if (address < record.token) high = middle - 1;
    else if (address >= record.end) low = middle + 1;
    else return record;
  }
  return undefined;
}
