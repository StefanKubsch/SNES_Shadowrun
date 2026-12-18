import { downloadUrl, windowsArchive } from '../../src/browser/downloads.mjs';

const COPY = {
  en: {
    check: 'Check for updates',
    checking: 'Checking GitHub...',
    current: (version) => `Version ${version} is up to date.`,
    available: (version) => `Version ${version} is available.`,
    error: 'Could not check for updates. Try again.',
    unpublished: 'No versioned Windows download has been published.',
    download: (version) => `Download ${version}`,
  },
  de: {
    check: 'Nach Updates suchen',
    checking: 'Suche auf GitHub...',
    current: (version) => `Version ${version} ist aktuell.`,
    available: (version) => `Version ${version} ist verfügbar.`,
    error: 'Updates konnten nicht geprüft werden. Versuche es erneut.',
    unpublished: 'Es wurde noch kein versionierter Windows-Download veröffentlicht.',
    download: (version) => `Version ${version} herunterladen`,
  },
};

const numeric = /^\d+$/;
function versionParts(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(version);
  if (!match) return null;
  const core = match.slice(1, 4),
    prerelease = match[4]?.split('.') ?? [];
  return [...core, ...prerelease].some((part) => /^0\d+$/.test(part)) ? null : { core, prerelease };
}

function compareParts(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] === b[i]) continue;
    const aNumeric = numeric.test(a[i]),
      bNumeric = numeric.test(b[i]);
    if (aNumeric !== bNumeric) return aNumeric ? -1 : 1;
    if (aNumeric && a[i].length !== b[i].length) return a[i].length - b[i].length;
    return a[i] < b[i] ? -1 : 1;
  }
  return a.length - b.length;
}

function versionOrder(remote, installed) {
  const a = versionParts(remote),
    b = versionParts(installed);
  if (!a || !b) return null;
  const core = compareParts(a.core, b.core);
  if (core) return core;
  if (!a.prerelease.length || !b.prerelease.length)
    return Number(!a.prerelease.length) - Number(!b.prerelease.length);
  return compareParts(a.prerelease, b.prerelease);
}

export function createUpdateMenu(host, language) {
  const copy = () => COPY[language()];
  let state = null,
    version = null;
  const check = () => {
    state = 'checking';
    version = null;
    host.checkForUpdate();
  };
  const page = {
    title: () => copy().check,
    footer() {
      if (state === 'available') return copy().available(version);
      if (state === 'current') return copy().current(host.version);
      return copy()[state] ?? '';
    },
    items: () => [
      { label: () => copy().check, disabled: () => state === 'checking', activate: check },
      {
        label: () => copy().download(version),
        hidden: () => state !== 'available',
        activate: () => host.openUrl(downloadUrl({ file: windowsArchive(version) })),
      },
    ],
  };
  return {
    entry: {
      label: page.title,
      hidden: () => typeof host.checkForUpdate !== 'function',
      activate(menu) {
        menu.enter(page);
        if (state !== 'checking') check();
      },
    },
    poll(menu) {
      if (state !== 'checking') return;
      const result = host.pollUpdate();
      if (result === undefined) return;
      version =
        typeof result === 'string'
          ? /^export const STANDALONE_VERSION = '([^'\r\n]+)';\r?$/m.exec(result)?.[1]
          : null;
      const order = version ? versionOrder(version, host.version) : null;
      if (result === false) state = 'unpublished';
      else if (order === null) state = 'error';
      else state = order > 0 ? 'available' : 'current';
      if (menu.page?.page === page) menu.dirty = true;
    },
  };
}
