import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, inflateRawSync } from 'node:zlib';
import { PRODUCT_NAME, checksumLine, programNames, zipFile } from './build-standalone.mjs';
import { DOWNLOADS, checksumUrl, downloadUrl, windowsArchive } from '../src/browser/downloads.mjs';

test('the standalone program takes its product name on every platform', () => {
  assert.equal(PRODUCT_NAME, 'Shadowrun Enhanced');
  assert.deepEqual(programNames('win32'), {
    built: 'shadowrun.exe',
    product: 'Shadowrun Enhanced.exe',
  });
  assert.deepEqual(programNames('linux'), {
    built: 'shadowrun',
    product: 'Shadowrun Enhanced',
  });
});

test('the download archive holds the program under its name, deflated with a checked CRC', () => {
  const bytes = Buffer.from('MZ program bytes '.repeat(200)),
    zip = zipFile('Shadowrun Enhanced.exe', bytes, new Date(2026, 11, 18, 10, 30, 42));
  // Local header: method, CRC, sizes and the name; the data follows it.
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.equal(zip.readUInt16LE(8), 8);
  const nameLength = zip.readUInt16LE(26),
    packed = zip.readUInt32LE(18),
    start = 30 + nameLength;
  assert.equal(zip.toString('utf8', 30, start), 'Shadowrun Enhanced.exe');
  const data = inflateRawSync(zip.subarray(start, start + packed));
  assert.deepEqual(data, bytes);
  assert.equal(zip.readUInt32LE(14), crc32(bytes));
  assert.equal(zip.readUInt32LE(22), bytes.length);
  // End record: one entry, its central record right after the data.
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), 1);
  assert.equal(zip.readUInt32LE(end + 16), start + packed);
  assert.equal(zip.readUInt32LE(start + packed), 0x02014b50);
});

test('every download names an archive in the release folder on GitHub', () => {
  assert.equal(windowsArchive('0.2.0'), 'Shadowrun-Enhanced-0.2.0-Windows-x64.zip');
  for (const entry of DOWNLOADS) {
    assert.equal(checksumUrl(entry), `${downloadUrl(entry)}.sha256`);
    assert.match(
      downloadUrl(entry),
      /^https:\/\/github\.com\/StefanKubsch\/SNES_Shadowrun\/raw\/main\/release\/Shadowrun-Enhanced-\d+\.\d+\.\d+(?:-[\w.-]+)?-Windows-x64\.zip$/,
    );
  }
});

test('the checksum line is the form sha256sum -c reads', () => {
  assert.equal(
    checksumLine(Buffer.from('abc'), 'Shadowrun-Enhanced-Windows-x64.zip'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  Shadowrun-Enhanced-Windows-x64.zip\n',
  );
});
