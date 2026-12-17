// Session recording export for the standalone host (docs/RECORDING.md), as the page's
// Options > Recording: the worker's recording of every input since the start, saved
// as a .json file for a native replay (tools/replay-recording.mjs). The host opens a
// save dialog and writes the file once the worker's answer has arrived
// (src/recording.rs).

const COPY = {
  en: {
    locked: 'Available once a game is running.',
    dialog: 'Waiting for file selection...',
    exported: 'Recording exported.',
    error: 'Could not write the recording or open the file dialog.',
  },
  de: {
    locked: 'Verfügbar, sobald ein Spiel läuft.',
    dialog: 'Warte auf Dateiauswahl...',
    exported: 'Aufzeichnung exportiert.',
    error: 'Die Aufzeichnung konnte nicht geschrieben werden.',
  },
};

// The page's file name (start.mjs downloadRecording).
export const recordingFileName = (date = new Date()) =>
  `Shadowrun-recording-${date.toISOString().replace(/[:.]/g, '-')}.json`;

// host: recordingDialog, requestRecording and pollRecordingDialog; text: the page's texts.
export function createRecordingMenu({ host, language, text, inGame }) {
  const copy = (key) => COPY[language()][key];
  let status = null,
    dialog = false;
  const page = {
    title: () => text('recording'),
    footer: () => (dialog ? copy('dialog') : status ? copy(status) : ''),
    items: () => [
      {
        label: () => text('recordingExport'),
        disabled: () => !inGame() || dialog,
        help: () => (inGame() ? text('recordingHelp') : copy('locked')),
        activate() {
          status = null;
          dialog = true;
          host.recordingDialog(recordingFileName());
          host.requestRecording();
        },
      },
    ],
  };
  return {
    page,
    get dialogOpen() {
      return dialog;
    },
    poll(menu) {
      if (!dialog) return;
      const result = host.pollRecordingDialog();
      if (result === undefined) return;
      dialog = false;
      status = result === 'cancelled' ? null : result;
      menu.dirty = true;
    },
  };
}
