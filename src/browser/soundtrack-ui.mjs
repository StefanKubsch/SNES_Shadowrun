import { TributePlayer, tributeVolume } from './tribute-player.mjs';
import { TributeCache } from './tribute-cache.mjs';

export const soundtrackCopy = {
  en: {
    tributeCredit: 'Tribute soundtrack arranged, performed and produced by Julian Daniels',
    soundtrackSettings: 'Soundtrack',
    soundtrackHelp:
      'Choose the original SNES music or the Tribute recordings. The volume slider adjusts Tribute music only; original music and sound effects keep their level.',
    soundtrack: 'Soundtrack: {name}',
    tribute: 'Tribute',
    original: 'Original',
    volume: 'Tribute volume:',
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
      'Wähle die originale SNES-Musik oder die Tribute-Aufnahmen. Der Lautstärkeregler verändert nur die Tribute-Musik; Originalmusik und Spieleffekte behalten ihre Lautstärke.',
    soundtrack: 'Musik: {name}',
    tribute: 'Tribute',
    original: 'Original',
    volume: 'Tribute-Lautstärke:',
    musicPaused: 'Pausiert.',
    musicOriginal: 'Originalmusik (keine Tribute-Version).',
    musicLoading: 'Tribute-Musik wird geladen…',
    filterNote: ' Die Tribute-Musik umgeht den Filter immer.',
    manualNote:
      ' Über die Musikauswahl und den Lautstärkeregler kannst du die Tribute-Aufnahmen abspielen und ihre Lautstärke einstellen.',
  },
};

export function createSoundtrack({ canvas, t, readStored, writeStored }) {
  const PERCENT = 100;
  const SOUNDTRACK_KEY = 'shadowrun.soundtrack.1',
    TRIBUTE_VOLUME_KEY = 'shadowrun.soundtrack.volume.1',
    soundtrackButton = document.querySelector('#soundtrack'),
    tributeVolumeSlider = document.querySelector('#tribute-volume'),
    tributeVolumeControls = document.querySelector('#tribute-volume-controls'),
    tributeVolumeValue = document.querySelector('#tribute-volume-value'),
    soundtrackStatus = document.querySelector('#soundtrack-status');
  let player, trackState;
  let tributeEnabled = readStored(SOUNDTRACK_KEY) !== 'original';
  const tributeCache = new TributeCache();
  let musicVolume = tributeVolume(readStored(TRIBUTE_VOLUME_KEY));
  function refresh() {
    tributeVolumeControls.disabled = !tributeEnabled;
    soundtrackButton.setAttribute('aria-pressed', String(tributeEnabled));
    soundtrackButton.textContent = t('soundtrack', {
      name: t(tributeEnabled ? 'tribute' : 'original'),
    });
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
    tributeVolumeSlider.value = String(Math.round(musicVolume * PERCENT));
    tributeVolumeValue.value = tributeVolumeSlider.value + '%';
  }
  tributeVolumeSlider.addEventListener('input', () => {
    if (!tributeEnabled) return;
    musicVolume = Number(tributeVolumeSlider.value) / PERCENT;
    writeStored(TRIBUTE_VOLUME_KEY, String(musicVolume));
    player?.setVolume(musicVolume);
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
        volume: musicVolume,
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
    send(sound, { audio, effects, music }) {
      player?.update(music);
      if (!effects) return false;
      sound.node?.port.postMessage({ original: audio, effects }, [audio.buffer, effects.buffer]);
      return true;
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
