import assert from 'node:assert/strict';
import test from 'node:test';
import { Menu } from '../standalone/js/menu.mjs';
import { createRecordingMenu, recordingFileName } from '../standalone/js/recording.mjs';
import { menuText } from '../src/browser/ui-language.mjs';

test('recording file names follow the page download name', () => {
  assert.equal(
    recordingFileName(new Date('2026-12-17T20:05:01.250Z')),
    'Shadowrun-recording-2026-12-17T20-05-01-250Z.json',
  );
});

test('recording export opens the dialog, asks the worker and reports the result', () => {
  const calls = [];
  let inGame = false,
    result;
  const recording = createRecordingMenu({
    host: {
      recordingDialog: (name) => calls.push(['dialog', name]),
      requestRecording: () => calls.push(['request']),
      pollRecordingDialog: () => result,
    },
    language: () => 'en',
    text: (key, values) => menuText('en', key, values),
    inGame: () => inGame,
  });
  const menu = new Menu(null, { items: () => [] });
  menu.show(recording.page);
  const [entry] = menu.entries();
  assert.equal(entry.disabled(), true, 'nothing is recorded before a game runs');
  assert.match(entry.help(), /once a game is running/);
  inGame = true;
  assert.equal(entry.disabled(), false);
  menu.action('accept');
  assert.equal(recording.dialogOpen, true);
  assert.match(calls[0][1], /^Shadowrun-recording-.*\.json$/);
  assert.deepEqual(calls[1], ['request']);
  assert.equal(entry.disabled(), true, 'one export at a time');
  recording.poll(menu);
  assert.equal(recording.dialogOpen, true, 'waits for the path and the text');
  result = 'exported';
  recording.poll(menu);
  assert.equal(recording.dialogOpen, false);
  assert.equal(menu.page.page.footer(), 'Recording exported.');
  menu.action('accept');
  result = 'cancelled';
  recording.poll(menu);
  assert.equal(menu.page.page.footer(), '');
});
