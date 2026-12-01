// Paint the independent loader before fetching the game's module graph.
const overlay = document.querySelector('#loading-screen');
const TRANSITION_MS = 1000;
const CONSOLE_FADE_MS = 650;
let animation;
let disposed = false;
let dataReady = false;
const initialized = import('./loading-animation.mjs')
  .then(({ createLoadingAnimation }) => {
    if (disposed) return;
    animation = createLoadingAnimation(document.querySelector('#loading-animation'));
    if (dataReady) animation.allowPowerOn();
    return animation;
  })
  .catch(() => {
    // A graphics failure must not prevent the game from becoming available.
  });
// The caption only shows while game data is actually loading.
let caption;
import('./loading-caption.mjs')
  .then(({ createLoadingCaption }) => {
    if (disposed || dataReady) return;
    caption = createLoadingCaption(document.querySelector('#loading-caption'));
  })
  .catch(() => {
    // The caption is decoration; loading continues without it.
  });
const done = initialized.then((animation) => animation?.done);
window.loadingScreen = {
  done,
  inserted: initialized.then((animation) => animation?.inserted),
  ready() {
    dataReady = true;
    caption?.complete();
    animation?.allowPowerOn();
    return done;
  },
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
    caption?.dispose();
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
