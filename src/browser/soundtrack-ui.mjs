import { TributePlayer } from './tribute-player.mjs';
import { TributeCache } from './tribute-cache.mjs';
import {
  TRIBUTE_VOLUME_KEY,
  TRIBUTE_VOLUME_LEGACY_KEY,
  tributeVolumeDb,
  volumeGain,
  volumeText,
} from './audio-volume.mjs';

export const soundtrackCopy = {
  en: {
    tributeCredit: 'Tribute soundtrack arranged, performed and produced by Julian Daniels',
    soundtrackSettings: 'Soundtrack',
    soundtrackHelp:
      'Choose the original SNES music or the Tribute recordings. This slider adjusts Tribute music; original music and sound effects have their own volume controls.',
    soundtrack: 'Soundtrack: {name}',
    tribute: 'Tribute',
    original: 'Original',
    volume: 'Tribute volume:',
    off: 'off',
    musicPaused: 'Paused.',
    musicOriginal: 'Original music (no tribute version).',
    musicLoading: 'Loading tribute…',
    filterNote: ' Tribute music always bypasses this filter.',
    manualNote:
      ' The soundtrack selector and volume slider let you play and adjust the Tribute recordings.',
  },
  de: {
    tributeCredit: 'Tribute Soundtrack arrangiert, eingespielt und produziert von Julian Daniels',
    soundtrackSettings: 'Musik',
    soundtrackHelp:
      'Wähle die originale SNES-Musik oder die Tribute-Aufnahmen. Dieser Regler verändert die Tribute-Musik; Originalmusik und Soundeffekte haben eigene Lautstärkeregler.',
    soundtrack: 'Musik: {name}',
    tribute: 'Tribute',
    original: 'Original',
    volume: 'Tribute-Lautstärke:',
    off: 'aus',
    musicPaused: 'Pausiert.',
    musicOriginal: 'Originalmusik (keine Tribute-Version).',
    musicLoading: 'Tribute-Musik wird geladen…',
    filterNote: ' Die Tribute-Musik umgeht den Filter immer.',
    manualNote:
      ' Über die Musikauswahl und den Lautstärkeregler kannst du die Tribute-Aufnahmen abspielen und ihre Lautstärke einstellen.',
  },
};

export function createSoundtrack({ canvas, t, readStored, writeStored }) {
  const SOUNDTRACK_KEY = 'shadowrun.soundtrack.1',
    soundtrackButton = document.querySelector('#soundtrack'),
    tributeVolumeSlider = document.querySelector('#tribute-volume'),
    tributeVolumeControls = document.querySelector('#tribute-volume-controls'),
    tributeVolumeValue = document.querySelector('#tribute-volume-value'),
    soundtrackStatus = document.querySelector('#soundtrack-status');
  let player, trackState;
  let tributeEnabled = readStored(SOUNDTRACK_KEY) !== 'original';
  const tributeCache = new TributeCache();
  // The slider holds whole dB (audio-volume.mjs); the player takes the linear gain.
  let musicDb = tributeVolumeDb(
    readStored(TRIBUTE_VOLUME_KEY),
    readStored(TRIBUTE_VOLUME_LEGACY_KEY),
  );
  const musicVolume = () => volumeGain(musicDb);
  function refresh() {
    tributeVolumeControls.disabled = !tributeEnabled;
    soundtrackButton.setAttribute('aria-pressed', String(tributeEnabled));
    soundtrackButton.textContent = t('soundtrack', {
      name: t(tributeEnabled ? 'tribute' : 'original'),
    });
    showTributeVolume();
    showSoundtrackStatus();
  }
  function showSoundtrackStatus() {
    const state = trackState;
    soundtrackStatus.textContent =
      !tributeEnabled || !state
        ? ''
        : state.error ||
          (!state.playing
            ? ''
            : state.paused
              ? t('musicPaused')
              : !state.track
                ? t('musicOriginal')
                : state.active
                  ? state.track.name
                  : t('musicLoading'));
  }
  soundtrackButton.addEventListener('click', () => {
    tributeEnabled = !tributeEnabled;
    writeStored(SOUNDTRACK_KEY, tributeEnabled ? 'tribute' : 'original');
    if (tributeEnabled) tributeCache.preload();
    else tributeCache.cancel();
    player?.setEnabled(tributeEnabled);
    refresh();
  });
  refresh();
  function showTributeVolume() {
    tributeVolumeSlider.value = String(musicDb);
    tributeVolumeValue.value = volumeText(musicDb, t('off'));
  }
  tributeVolumeSlider.addEventListener('input', () => {
    if (!tributeEnabled) return;
    musicDb = tributeVolumeDb(tributeVolumeSlider.value);
    writeStored(TRIBUTE_VOLUME_KEY, String(musicDb));
    player?.setVolume(musicVolume());
    showTributeVolume();
  });
  showTributeVolume();
  addEventListener('pagehide', (event) => {
    if (!event.persisted) tributeCache.close();
  });
  return {
    controls: document.querySelector('#audio-soundtrack'),
    refresh,
    preload() {
      if (tributeEnabled) tributeCache.preload();
    },
    start(sound, isCurrent) {
      player = new TributePlayer(sound.context, {
        enabled: tributeEnabled,
        sourceFor: (file) => tributeCache.source(file),
        volume: musicVolume(),
        destination: sound.tributeInput,
        onChange: ({ active, replaceMusic, error, track, playing, paused }) => {
          if (!isCurrent()) return;
          sound.replaceMusic = replaceMusic;
          sound.node?.port.postMessage({ command: 'tribute-active', active: replaceMusic });
          canvas.dataset.soundtrack = active ? 'tribute' : 'original';
          canvas.dataset.tributeTrack = active ? track.name : '';
          trackState = { active, error, track, playing, paused };
          showSoundtrackStatus();
        },
      });
    },
    connect(sound) {
      sound.node.port.postMessage({
        command: 'tribute-active',
        active: sound.replaceMusic === true,
      });
    },
    report(data) {
      canvas.dataset.tributeActive = String(data.tributeActive);
    },
    pause(paused) {
      player?.setPaused(paused);
    },
    update(music) {
      player?.update(music);
    },
    stop() {
      player?.close();
      player = null;
      trackState = null;
      soundtrackStatus.textContent = '';
      for (const key of ['soundtrack', 'tributeTrack', 'tributeActive']) delete canvas.dataset[key];
    },
  };
}
