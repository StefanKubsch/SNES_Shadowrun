import { inputLabel } from './controls.mjs';

// Menu prose and changing labels share the player's game-language choice.
export const MENU_COPY = {
  en: {
    options: 'Options',
    close: 'Close',
    tributeCredit: 'Tribute soundtrack arranged, performed and produced by Julian Daniels',
    originalSoundtrackCredit: 'Original soundtrack by Marshall Parker',
    projectGithub: 'This project on GitHub:',
    on: 'on',
    off: 'off',
    language: 'Language: English',
    crt: 'CRT picture: {state} (F9)',
    bezel: 'Monitor bezel: {state}',
    videoStandard: 'Picture rate: {rate}',
    videoPal: '50 Hz (PAL)',
    videoNtsc: '60 Hz (50/60 Hz switch)',
    videoAuto: 'automatic, {rate}',
    videoStandardHelp:
      'At 60 Hz the PAL console has a 50/60 Hz switch with a second oscillator: the game runs about 20% faster, as fast as the US version, and moves evenly on 60 Hz screens. Automatic chooses 60 Hz unless your display runs at 50 Hz or a multiple of it. It switches at once.',
    soundtrackSettings: 'Soundtrack',
    soundtrackHelp:
      'Choose the original SNES music or the Tribute recordings. The volume slider adjusts Tribute music only; original music and sound effects keep their level.',
    soundtrack: 'Soundtrack: {name}',
    tribute: 'Tribute',
    original: 'Original',
    volume: 'Tribute volume:',
    bugfixes: 'Original bug fixes',
    bugfixesHelp:
      'Corrects returned companion weapons, Akimi’s arrival, Pushkin’s required conversation topic, Bulletproof Vest availability and the stance after ending an aim.',
    preventExploits: 'Prevent vampire farming',
    preventExploitsHelp:
      'Keeps the defeated vampire from respawning after talking to Jester, preventing repeated payouts from the same fight.',
    markers: 'Highlight objects: {state}',
    markersHelp:
      'Periodically marks usable items and devices with a small pulsing ring. People and ordinary doors stay unmarked.',
    fourSaveSlots: 'Four save slots',
    instantText: 'Instant menus and dialogs',
    instantTextHelp:
      'Draws menus and dialog windows at once instead of line by line at the speed of the original console.',
    fluidControls: 'Fluid controls',
    fluidControlsHelp:
      'The mouse keeps moving the crosshair and the spell pointer while Jake recovers from a shot, instead of the original pause.',
    skipIntro: 'Skip intro',
    skipIntroHelp:
      'Start Game leads straight to the main menu, without the two copyright screens, the prologue and the title.',
    fullscreen: 'Fullscreen',
    exitFullscreen: 'Exit fullscreen',
    debugRoom: 'Debug room',
    debugNotStarted:
      'Start a game first. The debug room is only reachable when Jake is playable and you can control him.',
    debugHelp:
      'Warps Jake into the hidden debug room. Only reachable when Jake is playable and you can control him; the invisible exit at the bottom centre leads back.',
    gameplayHelp:
      'Choose gameplay fixes before starting. Reload the page to change them during a game.',
    crtSettings: 'CRT settings',
    crtControls: 'CRT picture controls',
    brightness: 'Brightness',
    contrast: 'Contrast',
    brightnessHelp: 'Sets the black level.',
    contrastHelp: 'Sets the picture intensity.',
    horizontalSize: 'Horizontal size',
    horizontalSizeHelp: 'Sets the horizontal deflection (H.SIZE).',
    verticalSize: 'Vertical size',
    verticalSizeHelp: 'Sets the vertical deflection (V.SIZE).',
    defaults: 'Restore defaults',
    controls: 'Controls',
    controlExplanations: 'Explanations',
    controlsHelp:
      'Find the function you want to change, choose “change”, then press the new key or mouse button. Assigning an input removes it from its previous function. Letters count by their label. P pauses or resumes the game and cannot be reassigned.',
    change: 'change',
    unbound: 'Not bound',
    pressKey: 'Press a key …',
    saves: 'Save/load game',
    savesHelp:
      'Save at a bed or here while Jake can move freely. Load through “Start saved game” on the title screen. Export a backup before clearing browser data.',
    saveExportHelp: 'Export: bundle with pictures; .srm without. Save first.',
    saveImportHelp: 'Bundle or .srm replaces slots and ends the game. Unsaved progress is lost.',
    saveNow: 'Save now: game {slot}',
    slotUsed: 'used, will be overwritten',
    slotFree: 'free',
    saveSlotTitle: 'Game {slot}',
    saveSlotAction: 'Save',
    saveSlotEmpty: 'Empty',
    saveRoom: 'Room {room}',
    saveDate: '{date}',
    saveSlotDisabled: 'Requires four slots',
    savePreviewMissing: 'No image',
    savePreviewAlt: 'Game scene for save slot {slot}',
    savePreviewHelp: 'Preview: last unobstructed room view. Loading starts at the room entrance.',
    saveDetailsFailed: 'The game data were stored, but the slot details could not be stored.',
    saveExport: '.srm',
    saveBundleExport: 'Bundle',
    saveBundleExportLabel: 'Export all slots with pictures and dates',
    saveExportLabel: 'Export game data as .srm',
    saveImport: 'Import',
    saveBundleInvalid: 'This save bundle is damaged or does not match its slot details.',
    saveBundleVersion: 'This save bundle version is not supported.',
    saveImportFormat: 'Choose an .srm or .shadowrun file.',
    recording: 'Recording',
    recordingHelp:
      'The game records all input since the start. If something goes wrong, export the recording and send it along: it replays the session exactly.',
    recordingExport: 'Export recording (.json)',
    saveEmpty: 'No saved games yet.',
    saveStored: 'Saved in this browser.',
    saveFailed: 'The browser could not keep the save game. Please export it as .srm.',
    savedSlot: 'Saved as game {slot}.',
    saved: 'Game saved in the browser.',
    saveImported: '“{file}” imported. “Start game”, then “Start saved game”.',
    importConfirmTitle: 'Import save game?',
    importConfirm: '“{file}” replaces all save games stored in this browser.',
    importLost: 'This file has only games 1 and 2; the stored game {games} will be removed.',
    importRunning: 'The running game ends and unsaved progress is lost.',
    importYes: 'Yes, import',
    importNo: 'No',
    saveUnavailable:
      'Saving is only possible while Jake can move freely (no menu, dialogue, matrix or countdown).',
    debugUnavailable:
      'The debug room is only reachable when Jake is playable and you can control him (no menu or dialogue open).',
    musicPaused: 'Paused.',
    musicOriginal: 'Original music (no tribute version).',
    musicLoading: 'Loading tribute…',
    and: ' and ',
  },
  de: {
    options: 'Optionen',
    close: 'Schließen',
    tributeCredit: 'Tribute Soundtrack arrangiert, eingespielt und produziert von Julian Daniels',
    originalSoundtrackCredit: 'Originaler Soundtrack von Marshall Parker',
    projectGithub: 'Dieses Projekt auf GitHub:',
    on: 'ein',
    off: 'aus',
    language: 'Sprache: Deutsch',
    crt: 'Röhrenbild: {state} (F9)',
    bezel: 'Monitorrahmen: {state}',
    videoStandard: 'Bildfrequenz: {rate}',
    videoPal: '50 Hz (PAL)',
    videoNtsc: '60 Hz (50/60-Hz-Umbau)',
    videoAuto: 'automatisch, {rate}',
    videoStandardHelp:
      'Bei 60 Hz hat die PAL-Konsole einen 50/60-Hz-Umbau mit zweitem Quarz: Das Spiel läuft rund 20 % schneller, im Tempo der US-Fassung, und bewegt sich auf 60-Hz-Bildschirmen gleichmäßig. Automatisch wählt 60 Hz, außer dein Bildschirm läuft mit 50 Hz oder einem Vielfachen davon. Der Wechsel wirkt sofort.',
    soundtrackSettings: 'Musik',
    soundtrackHelp:
      'Wähle die originale SNES-Musik oder die Tribute-Aufnahmen. Der Lautstärkeregler verändert nur die Tribute-Musik; Originalmusik und Spieleffekte behalten ihre Lautstärke.',
    soundtrack: 'Musik: {name}',
    tribute: 'Tribute',
    original: 'Original',
    volume: 'Tribute-Lautstärke:',
    bugfixes: 'Originalfehler beheben',
    bugfixesHelp:
      'Korrigiert zurückgegebene Begleiterwaffen, Akimis Ankunft, Pushkins nötiges Gesprächsthema, die Verfügbarkeit der Bulletproof Vest und die Haltung nach dem Beenden des Zielens.',
    preventExploits: 'Vampir-Farming verhindern',
    preventExploitsHelp:
      'Verhindert, dass der besiegte Vampir nach einem Gespräch mit Jester erneut erscheint und derselbe Kampf wiederholt Geld einbringt.',
    markers: 'Objekte hervorheben: {state}',
    markersHelp:
      'Markiert benutzbare Gegenstände und Geräte regelmäßig mit einem kleinen pulsierenden Ring. Personen und normale Türen bleiben unmarkiert.',
    fourSaveSlots: 'Vier Speicherplätze',
    instantText: 'Menüs und Dialoge sofort',
    instantTextHelp:
      'Zeichnet Menüs und Dialogfenster auf einen Schlag statt Zeile für Zeile im Tempo der Originalkonsole.',
    fluidControls: 'Flüssige Steuerung',
    fluidControlsHelp:
      'Die Maus bewegt Fadenkreuz und Zauberzeiger weiter, während Jake sich von einem Schuss erholt, statt wie im Original kurz zu stocken.',
    skipIntro: 'Intro überspringen',
    skipIntroHelp:
      'Start Game führt direkt ins Hauptmenü, ohne die beiden Copyright-Bildschirme, den Prolog und den Titel.',
    fullscreen: 'Vollbild',
    exitFullscreen: 'Vollbild verlassen',
    debugRoom: 'Debugraum',
    debugNotStarted:
      'Starte zuerst ein Spiel. Der Debugraum ist nur erreichbar, wenn Jake spielbar ist und du ihn gerade steuern kannst.',
    debugHelp:
      'Versetzt Jake in den versteckten Debugraum. Nur erreichbar, wenn Jake spielbar ist und du ihn gerade steuern kannst; der unsichtbare Ausgang unten in der Mitte führt zurück.',
    gameplayHelp:
      'Wähle Spielkorrekturen vor dem Start. Lade die Seite neu, um sie während einer Partie zu ändern.',
    crtSettings: 'Röhrenbild-Einstellungen',
    crtControls: 'Röhrenbild anpassen',
    brightness: 'Helligkeit',
    contrast: 'Kontrast',
    brightnessHelp: 'Stellt den Schwarzwert ein.',
    contrastHelp: 'Stellt die Bildintensität ein.',
    horizontalSize: 'Bildbreite',
    horizontalSizeHelp: 'Stellt die horizontale Ablenkung ein (H.SIZE).',
    verticalSize: 'Bildhöhe',
    verticalSizeHelp: 'Stellt die vertikale Ablenkung ein (V.SIZE).',
    defaults: 'Standard wiederherstellen',
    controls: 'Steuerung',
    controlExplanations: 'Erklärungen',
    controlsHelp:
      'Suche die gewünschte Funktion, wähle „ändern“ und drücke die neue Taste oder Maustaste. Die Taste wird dabei von ihrer bisherigen Funktion entfernt. Buchstaben gelten nach ihrer Beschriftung. P pausiert oder setzt das Spiel fort und kann nicht neu belegt werden.',
    change: 'ändern',
    unbound: 'Nicht belegt',
    pressKey: 'Taste drücken …',
    saves: 'Spiel speichern/laden',
    savesHelp:
      'Speichere am Bett oder hier, solange Jake sich frei bewegen kann. Laden: „Gesichertes Spiel starten“ im Titelmenü. Vor dem Löschen der Browserdaten eine Sicherung exportieren.',
    saveExportHelp: 'Export: Paket mit Bildern; .srm ohne. Vorher speichern.',
    saveImportHelp:
      'Paket oder .srm ersetzt Plätze und beendet die Partie. Ungespeichertes geht verloren.',
    saveNow: 'Jetzt speichern: Spiel {slot}',
    slotUsed: 'belegt, wird überschrieben',
    slotFree: 'frei',
    saveSlotTitle: 'Spielstand {slot}',
    saveSlotAction: 'Speichern',
    saveSlotEmpty: 'Leer',
    saveRoom: 'Raum {room}',
    saveDate: '{date}',
    saveSlotDisabled: 'Benötigt vier Plätze',
    savePreviewMissing: 'Kein Bild',
    savePreviewAlt: 'Spielszene zu Spielstand {slot}',
    savePreviewHelp: 'Vorschau: letzte freie Raumansicht. Laden startet am Raumeingang.',
    saveDetailsFailed:
      'Die Spieldaten wurden gespeichert, die Angaben zum Speicherplatz konnten jedoch nicht gespeichert werden.',
    saveExport: '.srm',
    saveBundleExport: 'Paket',
    saveBundleExportLabel: 'Alle Speicherplätze mit Bildern und Datum exportieren',
    saveExportLabel: 'Spieldaten als .srm exportieren',
    saveImport: 'Importieren',
    saveBundleInvalid:
      'Dieses Sicherungspaket ist beschädigt oder passt nicht zu seinen Speicherplatzangaben.',
    saveBundleVersion: 'Diese Version des Sicherungspakets wird nicht unterstützt.',
    saveImportFormat: 'Wähle eine .srm- oder .shadowrun-Datei.',
    recording: 'Aufzeichnung',
    recordingHelp:
      'Das Spiel zeichnet alle Eingaben seit dem Start auf. Wenn etwas schiefgeht, exportiere die Aufzeichnung und schicke sie mit: Sie gibt die Sitzung genau wieder.',
    recordingExport: 'Aufzeichnung exportieren (.json)',
    saveEmpty: 'Noch keine Spielstände.',
    saveStored: 'In diesem Browser gespeichert.',
    saveFailed:
      'Der Browser konnte den Spielstand nicht behalten. Bitte exportiere ihn als .srm-Datei.',
    savedSlot: 'Als Spiel {slot} gespeichert.',
    saved: 'Spielstand im Browser gespeichert.',
    saveImported:
      '„{file}“ importiert. Wähle „Spiel starten“, dann im Titelmenü „Gesichertes Spiel starten“ und den Speicherplatz.',
    importConfirmTitle: 'Spielstand importieren?',
    importConfirm: '„{file}“ ersetzt alle in diesem Browser gespeicherten Spielstände.',
    importLost:
      'Diese Datei enthält nur Spiel 1 und 2; das gespeicherte Spiel {games} wird entfernt.',
    importRunning: 'Die laufende Partie endet und ungespeicherter Fortschritt geht verloren.',
    importYes: 'Ja, importieren',
    importNo: 'Nein',
    saveUnavailable:
      'Speichern ist nur möglich, solange Jake sich frei bewegen kann (ohne Menü, Dialog, Matrix oder Countdown).',
    debugUnavailable:
      'Der Debugraum ist nur erreichbar, wenn Jake spielbar ist und du ihn gerade steuern kannst (kein Menü oder Dialog geöffnet).',
    musicPaused: 'Pausiert.',
    musicOriginal: 'Originalmusik (keine Tribute-Version).',
    musicLoading: 'Tribute-Musik wird geladen…',
    and: ' und ',
  },
};

export function menuText(language, key, values = {}) {
  const copy = MENU_COPY[language] ?? MENU_COPY.en;
  return copy[key].replace(/\{(\w+)\}/g, (token, name) =>
    values[name] === undefined ? token : String(values[name]),
  );
}

export function translateMenu(root, language) {
  for (const node of root.querySelectorAll('[data-menu-text]'))
    node.textContent = menuText(language, node.dataset.menuText);
  for (const node of root.querySelectorAll('[data-menu-title]'))
    node.title = menuText(language, node.dataset.menuTitle);
  for (const node of root.querySelectorAll('[data-menu-label]'))
    node.setAttribute('aria-label', menuText(language, node.dataset.menuLabel));
}

const ACTION_NAMES = {
  en: {
    B: 'Action glove / Confirm',
    Y: 'Items',
    Select: 'Party status / Back',
    Start: 'Character status',
    Up: 'Move up',
    Down: 'Move down',
    Left: 'Move left',
    Right: 'Move right',
    A: 'Aim / Shoot',
    X: 'Cast spells',
    L: 'Examine',
    R: 'Open / Use',
    Back: 'Cancel / Back',
  },
  de: {
    B: 'Aktionshand / Bestätigen',
    Y: 'Gegenstände',
    Select: 'Gruppenstatus / Zurück',
    Start: 'Charakterstatus',
    Up: 'Nach oben',
    Down: 'Nach unten',
    Left: 'Nach links',
    Right: 'Nach rechts',
    A: 'Zielen / Schießen',
    X: 'Zaubern',
    L: 'Untersuchen',
    R: 'Öffnen / Benutzen',
    Back: 'Abbrechen / Zurück',
  },
};
const INPUT_NAMES = {
  'mouse:0': 'Linke Maustaste',
  'mouse:1': 'Mittlere Maustaste',
  'mouse:2': 'Rechte Maustaste',
  'mouse:3': 'Maustaste 4',
  'mouse:4': 'Maustaste 5',
  'code:Space': 'Leertaste',
  'code:ShiftLeft': 'Linke Umschalttaste',
  'code:ShiftRight': 'Rechte Umschalttaste',
  'code:ControlLeft': 'Linke Strg-Taste',
  'code:ControlRight': 'Rechte Strg-Taste',
  'code:Backspace': 'Rücktaste',
};
export const controlName = (language, name) => (ACTION_NAMES[language] ?? ACTION_NAMES.en)[name];
export const controlInputLabel = (language, input) =>
  language === 'de' ? (INPUT_NAMES[input] ?? inputLabel(input)) : inputLabel(input);
