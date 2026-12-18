import { saveRoomName } from '../../src/browser/save-details.mjs';
import { PREVIEW_HEIGHT, PREVIEW_WIDTH } from '../../src/browser/save-preview.mjs';
import {
  LEGACY_SAVE_PREFIX,
  addLibrarySave,
  migrateLegacySaves,
  readLibrarySave,
  splitSave,
} from './save-library.mjs';

const COPY = {
  en: {
    import: 'Import .srm',
    export: 'Export .srm',
    save: 'Save game',
    create: 'Create a save',
    files: 'Save files',
    importHelp: 'Add each valid slot from an 8 or 16 KiB .srm file.',
    exportHelp: 'Choose a saved game to export in .srm format.',
    saveHelp: 'Save while Jake can move freely.',
    load: 'Load game',
    loadConfirm: 'Yes, load',
    loadWarning: 'Progress since your last save will be lost.',
    loadError: 'The selected game could not be loaded from disk.',
    empty: 'No saved games',
    previous: 'Previous page',
    next: 'Next page',
    pending: 'Saving...',
    loading: 'Loading...',
    saved: 'Game saved.',
    dialog: 'Waiting for file selection...',
    imported: (count, total) => 'Imported ' + count + ' of ' + total + ' games.',
    emptyImport: 'The file contains no valid saves.',
    exported: 'SRM exported.',
    invalid: 'An SRM file must be 8 or 16 KiB.',
    error: 'Could not access the save file or file dialog.',
    writeError: 'Could not write the save file.',
    migration: 'Some existing saves could not be copied. The original file is still available.',
  },
  de: {
    import: '.srm importieren',
    export: '.srm exportieren',
    save: 'Spiel speichern',
    create: 'Spielstand anlegen',
    files: 'Spielstanddateien',
    importHelp: 'Gültige Spielstände aus einer .srm-Datei mit 8 oder 16 KiB hinzufügen.',
    exportHelp: 'Wähle einen Spielstand zum Export als .srm-Datei.',
    saveHelp: 'Speichere, wenn Jake sich frei bewegen kann.',
    load: 'Spiel laden',
    loadConfirm: 'Ja, laden',
    loadWarning: 'Fortschritt seit dem letzten Speichern geht verloren.',
    loadError: 'Der gewählte Spielstand konnte nicht von der Festplatte geladen werden.',
    empty: 'Keine Spielstände',
    previous: 'Vorige Seite',
    next: 'Nächste Seite',
    pending: 'Wird gespeichert...',
    loading: 'Wird geladen...',
    saved: 'Spiel gespeichert.',
    dialog: 'Warte auf Dateiauswahl...',
    imported: (count, total) => count + ' von ' + total + ' Spielständen importiert.',
    emptyImport: 'Die Datei enthält keine gültigen Spielstände.',
    exported: 'SRM exportiert.',
    invalid: 'Eine SRM-Datei muss 8 oder 16 KiB groß sein.',
    error: 'Kein Zugriff auf die Spielstanddatei oder den Dateidialog.',
    writeError: 'Die Spielstanddatei konnte nicht geschrieben werden.',
    migration:
      'Einige Spielstände konnten nicht übernommen werden. Die Originaldatei ist noch vorhanden.',
  },
};

const PAGE_SIZE = 8;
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

export function createSaveMenu({ host, language, text, inGame, load, send }) {
  const copy = (key) => COPY[language()][key];
  let ids = [],
    offset = 0,
    selected = null,
    status = null,
    imported = null,
    pendingSave = false,
    pendingLoad = false,
    dialog = null;
  let migrationNeeded = true;
  const refresh = () => {
    if (migrationNeeded) migrationNeeded = !migrateLegacySaves(host);
    const files = host.listSaveFiles();
    if (!files) status = 'error';
    ids = files ?? [];
    offset = Math.min(offset, Math.max(0, Math.ceil(ids.length / PAGE_SIZE) - 1) * PAGE_SIZE);
    selected = null;
  };
  const lookup = (id) => {
    if (selected?.id !== id) selected = { id, record: readLibrarySave(host, id), image: undefined };
    return selected.record;
  };
  const figure = {
    width: PREVIEW_WIDTH,
    height: PREVIEW_HEIGHT,
    of(index) {
      const id = ids.slice(offset, offset + PAGE_SIZE)[index];
      if (!id) return null;
      const record = lookup(id);
      if (!record) return { placeholder: text('savePreviewMissing') };
      const { detail } = record;
      if (selected.image === undefined) {
        const pixels = detail.preview && host.decodePreview(detail.preview);
        selected.image =
          pixels?.[0] === PREVIEW_WIDTH && pixels[1] === PREVIEW_HEIGHT
            ? { width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT, pixels: pixels[2] }
            : null;
      }
      const { image } = selected;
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
  const footer = () => {
    if (dialog) return copy('dialog');
    if (pendingSave) return copy('pending');
    if (pendingLoad) return copy('loading');
    if (status === 'imported') return copy(status)(...imported);
    if (status === 'unavailable') return text('saveUnavailable');
    if (status) return copy(status);
    return migrationNeeded ? copy('migration') : '';
  };
  const openDialog = (bytes = null) => {
    dialog = { bytes };
    host.saveDialog(bytes !== null);
  };
  const chooseLoad = (menu, id, label) => {
    const start = () => {
      status = null;
      pendingLoad = true;
      menu.close();
      load(id);
    };
    if (!inGame()) return start();
    menu.enter({
      title: () => copy('load') + ' - ' + label(),
      items: () => [
        {
          label: () => text('importNo'),
          activate: () => menu.back(),
          help: () => copy('loadWarning'),
        },
        { label: () => copy('loadConfirm'), activate: start, help: () => copy('loadWarning') },
      ],
    });
  };
  const picker = (key, choose) => ({
    title: () => copy(key),
    figure,
    footer,
    items() {
      if (!ids.length) return [{ label: () => copy('empty'), disabled: () => true }];
      const rows = ids.slice(offset, offset + PAGE_SIZE).map((id, index) => {
        const label = () => text('saveSlotTitle', { slot: ids.length - offset - index });
        return {
          label,
          disabled: () => pendingLoad || pendingSave,
          activate: (menu) => choose(menu, id, label),
        };
      });
      const page = (key, step) => ({
        label: () => copy(key),
        activate(menu) {
          offset += step * PAGE_SIZE;
          menu.page.index = 0;
        },
      });
      if (offset > 0) rows.push(page('previous', -1));
      if (offset + PAGE_SIZE < ids.length) rows.push(page('next', 1));
      return rows;
    },
  });
  const loadPage = picker('load', chooseLoad);
  const exportPage = picker('export', (_, id) => {
    const record = lookup(id);
    if (record) openDialog(record.save);
    else status = 'loadError';
  });
  const savePage = {
    title: () => copy('save'),
    footer,
    items: () => [
      {
        label: () => copy('create'),
        help: () => copy('saveHelp'),
        disabled: () => !inGame() || pendingSave || pendingLoad,
        activate(menu) {
          status = null;
          pendingSave = true;
          send({ command: 'save-slot', slot: 0 });
          menu.close();
        },
      },
    ],
  };
  const filesPage = {
    title: () => copy('files'),
    footer,
    items: () => [
      { label: () => copy('import'), help: () => copy('importHelp'), activate: () => openDialog() },
      {
        label: () => copy('export'),
        disabled: () => !ids.length,
        help: () => copy('exportHelp'),
        activate(menu) {
          offset = 0;
          menu.enter(exportPage);
        },
      },
    ],
  };
  const showLoad = (menu) => {
    offset = 0;
    refresh();
    menu.show(loadPage);
  };
  const entry = (page) => ({
    label: page.title,
    activate(menu) {
      offset = 0;
      refresh();
      menu.enter(page);
    },
  });
  return {
    get dialogOpen() {
      return dialog !== null;
    },
    latest() {
      refresh();
      let legacyId, legacyTime;
      for (const id of ids) {
        const record = lookup(id);
        if (!record) continue;
        if (!id.startsWith(LEGACY_SAVE_PREFIX)) return id;
        const time = Date.parse(record.detail.savedAt) || 0;
        if (!legacyId || time > legacyTime) {
          legacyId = id;
          legacyTime = time;
        }
      }
      return legacyId;
    },
    save: entry(savePage),
    load: entry(loadPage),
    files: entry(filesPage),
    showLoad,
    poll(menu) {
      if (!dialog) return;
      const result = host.pollSaveDialog(dialog.bytes);
      if (result === undefined) return;
      dialog = null;
      if (result instanceof ArrayBuffer) {
        const games = splitSave(new Uint8Array(result));
        let count = 0;
        for (const { contents } of games) {
          if (addLibrarySave(host, contents)) count++;
        }
        imported = [count, games.length];
        status = count ? 'imported' : games.length ? 'writeError' : 'emptyImport';
        refresh();
      } else if (result !== 'cancelled') status = result;
      menu.dirty = true;
    },
    saved(result, menu) {
      const current = menu.page?.page;
      if (result === -4) pendingLoad = false;
      else if (result === -3) {
        pendingLoad = false;
        status = 'loadError';
        if (!menu.open) {
          if (inGame()) {
            menu.show();
            entry(loadPage).activate(menu);
          } else showLoad(menu);
        }
      } else {
        pendingSave = false;
        status = result === -1 ? 'unavailable' : result === -2 ? 'writeError' : 'saved';
        if (result >= 0 && current === loadPage) refresh();
      }
      if ([savePage, loadPage, filesPage, exportPage].includes(current)) menu.dirty = true;
    },
  };
}
