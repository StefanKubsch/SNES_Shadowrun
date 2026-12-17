import {
  FOUR_SAVE_SLOTS,
  ORIGINAL_SAVE_SLOTS,
  SRAM_SIZE_FOUR_SLOTS,
  occupiedSlots,
} from '../../src/storage/srm.mjs';
import {
  describeSaveSlots,
  parseSaveDetails,
  saveRoomName,
} from '../../src/browser/save-details.mjs';
import { PREVIEW_HEIGHT, PREVIEW_WIDTH } from '../../src/browser/save-preview.mjs';

const COPY = {
  en: {
    import: 'Import .srm',
    export: 'Export .srm',
    used: 'Used',
    importLocked: 'Import from Options on the standalone start screen.',
    importHelp: 'Choose an 8 or 16 KiB .srm file.',
    exportHelp: 'Export the stored slots as a raw .srm file.',
    saveHelp: 'Save while Jake can move freely. Load from the title menu.',
    overwrite: 'This replaces all stored games.',
    extra: 'Enable Four save slots in Game options to load games 3 and 4.',
    pending: 'Saving...',
    dialog: 'Waiting for file selection...',
    imported: 'Imported. Choose Start saved game at the title.',
    exported: 'SRM exported.',
    invalid: 'An SRM file must be 8 or 16 KiB.',
    error: 'Could not access the SRM file or file dialog.',
    writeError: 'Could not write the stored SRM file.',
  },
  de: {
    import: '.srm importieren',
    export: '.srm exportieren',
    used: 'Belegt',
    importLocked: 'Importiere über die Optionen im Standalone-Startbildschirm.',
    importHelp: 'Wähle eine .srm-Datei mit 8 oder 16 KiB.',
    exportHelp: 'Exportiere die gespeicherten Plätze als .srm-Datei.',
    saveHelp: 'Speichere, wenn Jake sich frei bewegen kann. Lade über das Titelmenü.',
    overwrite: 'Dies ersetzt alle gespeicherten Spiele.',
    extra: 'Aktiviere Vier Speicherplätze unter Spiel, um Spiel 3 und 4 zu laden.',
    pending: 'Wird gespeichert...',
    dialog: 'Warte auf Dateiauswahl...',
    imported: 'Importiert. Wähle im Titelmenü Gesichertes Spiel starten.',
    exported: 'SRM exportiert.',
    invalid: 'Eine SRM-Datei muss 8 oder 16 KiB groß sein.',
    error: 'Kein Zugriff auf die SRM-Datei oder den Dateidialog.',
    writeError: 'Die lokale SRM-Datei konnte nicht geschrieben werden.',
  },
};

// The time of a save in the menu language, as the page's slot cards show it.
function formatDate(iso, language) {
  const date = new Date(iso);
  try {
    return new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }).format(
      date,
    );
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function createSaveMenu({ host, language, text, atStart, inGame, fourSlots, send }) {
  const copy = (key) => COPY[language()][key];
  let stored = null,
    details = [],
    // The decoded preview of the last data URL shown.
    decoded = { url: null, image: null },
    status = null,
    savedSlot = null,
    pendingSave = false,
    dialog = null;
  const refresh = () => {
    const result = host.readSave();
    stored = result instanceof ArrayBuffer ? new Uint8Array(result) : null;
    if (typeof result === 'string') status = result;
    details = describeSaveSlots(stored, parseSaveDetails(host.readSaveDetails() ?? '[]'));
  };
  const slotCount = () => (fourSlots() ? FOUR_SAVE_SLOTS : ORIGINAL_SAVE_SLOTS);
  const previewImage = (url) => {
    if (decoded.url !== url) {
      const result = host.decodePreview(url);
      decoded = {
        url,
        image:
          result && result[0] === PREVIEW_WIDTH && result[1] === PREVIEW_HEIGHT
            ? { width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT, pixels: result[2] }
            : null,
      };
    }
    return decoded.image;
  };
  // The slot cards of the page: preview, room and time of each stored game.
  const figure = {
    width: PREVIEW_WIDTH,
    height: PREVIEW_HEIGHT,
    of(index) {
      if (index >= slotCount()) return null;
      const detail = details[index];
      if (!detail) return { placeholder: text('saveSlotEmpty') };
      const image = detail.preview && previewImage(detail.preview);
      return {
        image,
        placeholder: image ? null : text('savePreviewMissing'),
        caption: [
          saveRoomName(detail.room, language()) ?? text('saveRoom', { room: detail.room }),
          detail.savedAt ? text('saveDate', { date: formatDate(detail.savedAt, language()) }) : '',
        ],
      };
    },
  };
  const choices = () => {
    const used = occupiedSlots(stored);
    return Array.from({ length: slotCount() }, (_, slot) => ({
      label: () =>
        inGame() ? text('saveNow', { slot: slot + 1 }) : text('saveSlotTitle', { slot: slot + 1 }),
      value: () => (used[slot] ? copy('used') : text('saveSlotEmpty')),
      disabled: () => !inGame() || pendingSave,
      help: () => (inGame() && used[slot] ? text('slotUsed') : copy('saveHelp')),
      activate(menu) {
        status = null;
        pendingSave = true;
        send({ command: 'save-slot', slot });
        menu.close();
      },
    }));
  };
  const startDialog = (type) => {
    dialog = type;
    host.saveDialog(type === 'export');
  };
  const page = {
    title: () => text('saves'),
    figure,
    footer: () => {
      if (dialog) return copy('dialog');
      if (pendingSave) return copy('pending');
      if (status === 'saved') return text('savedSlot', { slot: savedSlot + 1 });
      if (status === 'unavailable') return text('saveUnavailable');
      if (status) return copy(status);
      return !fourSlots() && occupiedSlots(stored).slice(ORIGINAL_SAVE_SLOTS).some(Boolean)
        ? copy('extra')
        : '';
    },
    items: () => [
      ...choices(),
      {
        label: () => copy('import'),
        disabled: () => !atStart(),
        help: () => copy(atStart() ? 'importHelp' : 'importLocked'),
        activate: () => startDialog('import'),
      },
      {
        label: () => copy('export'),
        disabled: () => !stored,
        help: () => copy('exportHelp'),
        activate: () => startDialog('export'),
      },
    ],
  };
  function confirm(bytes, menu) {
    menu.enter({
      title: () => text('importConfirmTitle'),
      items: () => [
        {
          label: () => text('importNo'),
          activate: () => menu.back(),
          help: () => copy('overwrite'),
        },
        {
          label: () => text('importYes'),
          activate() {
            status = host.writeSave(bytes) ? 'imported' : 'writeError';
            refresh();
            menu.back();
          },
          help: () =>
            bytes.length === SRAM_SIZE_FOUR_SLOTS && !fourSlots()
              ? `${copy('overwrite')} ${copy('extra')}`
              : copy('overwrite'),
        },
      ],
    });
  }
  return {
    get dialogOpen() {
      return dialog !== null;
    },
    open(menu) {
      refresh();
      menu.enter(page);
    },
    poll(menu) {
      if (!dialog) return;
      const result = host.pollSaveDialog(dialog === 'export');
      if (result === undefined) return;
      dialog = null;
      if (result instanceof ArrayBuffer) confirm(new Uint8Array(result), menu);
      else if (result !== 'cancelled') status = result;
      menu.dirty = true;
    },
    saved(result, menu) {
      if (result === -1) {
        pendingSave = false;
        status = 'unavailable';
      } else if (result === -2) {
        pendingSave = false;
        status = 'writeError';
      } else {
        if (result < FOUR_SAVE_SLOTS) {
          pendingSave = false;
          savedSlot = result;
          status = 'saved';
        }
        if (menu.page?.page === page) refresh();
      }
      if (menu.page?.page === page) menu.dirty = true;
    },
  };
}
