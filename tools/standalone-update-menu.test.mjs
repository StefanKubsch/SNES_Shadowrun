import assert from 'node:assert/strict';
import test from 'node:test';
import { Menu } from '../standalone/js/menu.mjs';
import { createUpdateMenu } from '../standalone/js/update-menu.mjs';
import { downloadUrl, windowsArchive } from '../src/browser/downloads.mjs';

const manifest = (version) => `export const STANDALONE_VERSION = '${version}';\n`;

function openUpdates(installed) {
  const menu = new Menu(null, { items: () => [] });
  const opened = [];
  let result,
    checks = 0;
  const update = createUpdateMenu(
    {
      version: installed,
      checkForUpdate() {
        checks++;
      },
      pollUpdate: () => result,
      openUrl: (url) => opened.push(url),
    },
    () => 'en',
  );
  menu.show();
  update.entry.activate(menu);
  return {
    menu,
    opened,
    checks: () => checks,
    complete(response) {
      result = response;
      update.poll(menu);
    },
  };
}

test('update check offers the versioned download and only opens it on selection', () => {
  const { menu, checks, opened, complete } = openUpdates('0.2.9');
  assert.equal(checks(), 1);
  menu.action('accept');
  assert.equal(checks(), 1);
  assert.match(menu.page.page.footer(), /Checking GitHub/);
  complete(manifest('0.2.10'));
  assert.equal(menu.page.page.footer(), 'Version 0.2.10 is available.');
  assert.deepEqual(opened, []);
  menu.action('down');
  menu.action('accept');
  assert.deepEqual(opened, [downloadUrl({ file: windowsArchive('0.2.10') })]);
});

test('update check handles current, unpublished and invalid metadata', () => {
  for (const [result, message] of [
    [manifest('0.2.0'), /up to date/],
    [manifest('0.1.9'), /up to date/],
    [manifest('0.2.0-rc.2'), /up to date/],
    [manifest('0.02.1'), /Could not check/],
    [manifest('0.2.1/../../../example'), /Could not check/],
    [null, /Could not check/],
    [false, /No versioned Windows download/],
  ]) {
    const { menu, opened, complete } = openUpdates('0.2.0');
    complete(result);
    assert.match(menu.page.page.footer(), message);
    assert.equal(menu.entries().length, 1);
    assert.deepEqual(opened, []);
  }
});

test('an installed prerelease can update to the stable version', () => {
  const { menu, complete } = openUpdates('0.2.0-rc.1');
  complete(manifest('0.2.0'));
  assert.equal(menu.entries().length, 2);
});
