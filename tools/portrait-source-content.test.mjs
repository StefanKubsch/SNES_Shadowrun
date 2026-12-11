import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridgeMemory, cartridge } from './cartridge-harness.mjs';
import { editedCartridge } from './edited-cartridge.mjs';
import { PictureVideo } from '../src/video/picture-video.mjs';
import { showDialogPortraits } from '../src/platform/portrait-tiles.mjs';
import { paletteRange } from '../src/content/palette-records.mjs';
import { toWram } from './to-wram.mjs';

const address = (label) => parseInt(label.replace(':', ''), 16);
function forbidImageReads(mem) {
  const read8 = mem.read8.bind(mem);
  mem.read8 = (at) => {
    assert.ok(at < 0x800000, 'portrait image read');
    return read8(at);
  };
}
function loadPrefix(mem, index) {
  const video = new PictureVideo(mem),
    sequence = showDialogPortraits({ a: { mem, video } }, [], index, index, false);
  for (let n = 0; n < 4; n++) sequence.next().value();
  sequence.return();
  return { state: toWram(mem), settings: video.settings() };
}

test('every portrait selects its loaded stream and colours with exact original output', () => {
  const raw = cartridgeMemory(),
    mem = cartridgeMemory();
  mem.gameContent = structuredClone(cartridge.gameContent);
  raw.gameContent = { ...cartridge.gameContent, packedStreams: null };
  const read8 = raw.read8.bind(raw);
  forbidImageReads(mem);
  for (const [index, row] of mem.gameContent.portraits.entries()) {
    const token = address(row.address),
      stream = read8(token) | (read8(token + 1) << 8) | (read8(token + 2) << 16);
    assert.equal(address(row.stream), stream);
    const colours = paletteRange(mem, token + 3);
    assert.equal(colours, row.colours);
    for (let n = 0; n < row.colours.values.length; n++)
      assert.equal(colours.values[n], raw.read16(token + 3 + n * 2));
    assert.deepEqual(loadPrefix(mem, index), loadPrefix(raw, index), `portrait ${index}`);
  }
});

// Portrait 1: portrait 0's stream pointer 81:FF7F is an original byte (a cutscene palette
// copy reads past its range into it), so the full image accepts it only unchanged.
test('validated portrait stream and colour edits survive cloning independently of their image', async () => {
  const mem = cartridgeMemory(),
    reference = cartridgeMemory();
  const edited = await editedCartridge({
    'vm-portraits.json': ({ portraits }) => {
      portraits[1].stream = portraits[2].stream;
      portraits[1].colors[0] = '7C1F';
    },
  });
  const content = structuredClone(edited.gameContent);
  assert.equal('colors' in content.portraits[1], false);
  mem.gameContent = content;
  reference.gameContent = { ...structuredClone(content), packedStreams: null };
  forbidImageReads(mem);
  assert.deepEqual(loadPrefix(mem, 1), loadPrefix(reference, 1));
  assert.equal(paletteRange(mem, address(content.portraits[1].address) + 3).values[0], 0x7c1f);
});
