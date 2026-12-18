// The standalone program's downloads (user decision 2026-12-18): one archive per
// platform in the repository's release folder, linked from the start screen's Download
// choice. tools/build-standalone.mjs writes the archives under these names.
export const RELEASE_FOLDER = 'release';
const REPOSITORY_FILES = 'https://github.com/StefanKubsch/SNES_Shadowrun/raw/main/';

export const DOWNLOADS = Object.freeze([
  Object.freeze({
    platform: 'win32',
    label: 'Windows (64-bit)',
    file: 'Shadowrun-Enhanced-Windows-x64.zip',
  }),
]);

// The program is not signed: Windows warns on its first start.
export const DOWNLOAD_NOTE =
  'Unzip and start Shadowrun Enhanced.exe. Windows may warn on the first start: choose More info, then Run anyway.';

export const downloadUrl = (download) => `${REPOSITORY_FILES}${RELEASE_FOLDER}/${download.file}`;
// The archive's SHA-256 checksum beside it (sha256sum -c form, tools/build-standalone.mjs).
export const checksumUrl = (download) => `${downloadUrl(download)}.sha256`;
