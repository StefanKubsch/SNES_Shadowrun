// Paint the independent loader before fetching the game's module graph.
const overlay = document.querySelector('#loading-screen');
const TRANSITION_MS = 1000;
const CONSOLE_FADE_MS = 650;
// Match the saved game surround size before drawing the lightweight preview.
try {
  document.documentElement.style.setProperty(
    '--window-zoom',
    localStorage.getItem('shadowrun.window.zoom.1') === '2' ? '2' : '1',
  );
} catch {
  // The default size also works when browser storage is unavailable.
}
let animation;
let disposed = false;
const done = import('./loading-animation.mjs')
  .then(({ createLoadingAnimation }) => {
    if (disposed) return;
    animation = createLoadingAnimation(document.querySelector('#loading-animation'));
    return animation.done;
  })
  .catch(() => {
    // A graphics failure must not prevent the game from becoming available.
  });
window.loadingScreen = {
  done,
  async dispose({ immediate = false } = {}) {
    if (disposed) return;
    disposed = true;
    if (!immediate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      await document.querySelector('#loading-animation').animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: CONSOLE_FADE_MS,
        easing: 'ease-in-out',
        fill: 'forwards',
      }).finished;
      await overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: TRANSITION_MS,
        easing: 'ease-in-out',
        fill: 'forwards',
      }).finished;
    }
    animation?.dispose();
    overlay.remove();
    document.querySelector('main').inert = false;
  },
};
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    import('./start.mjs').catch((error) => {
      window.loadingScreen.dispose({ immediate: true });
      const status = document.querySelector('#status');
      status.classList.remove('screen-reader-only');
      status.textContent = error.message;
    });
  }),
);
