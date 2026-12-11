// The 50/60 Hz switch in the real page (docs/VIDEO-STANDARD.md): automatic by default,
// from the measured display refresh (60 Hz unless only 50 Hz locks); the Graphics
// button cycles automatic, 50 Hz and 60 Hz, switches a running game at once (CRT
// raster, picture pacing, the worker's audio time per picture) and persists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withStartPage, findEdge } from './browser-frame.mjs';
import { detectedStandard } from '../src/browser/frame-pacing.mjs';
import { NTSC } from '../src/constants/video-standard.mjs';

const edge = findEdge();
const waitFor = (condition, what, ms = 60000) =>
  `new Promise((resolve,reject)=>{const end=Date.now()+${ms};const check=()=>{const c=document.querySelector('#screen');
    if(c.dataset.error)reject(Error(c.dataset.error));else if(${condition})resolve(true);
    else if(Date.now()>end)reject(Error('${what} timed out'));else setTimeout(check,25);};check();})`;
// Pictures and audio pairs the page received over two seconds.
const sample = `(async()=>{const d=document.querySelector('#screen').dataset;
  const read=()=>({t:performance.now(),nmi:Number(d.nmi),pairs:Number(d.audioPairs)});
  const a=read();await new Promise(r=>setTimeout(r,2000));const b=read();
  return {rate:(b.nmi-a.nmi)/((b.t-a.t)/1000),pairsPerPicture:(b.pairs-a.pairs)/(b.nmi-a.nmi)};})()`;
const state = `(()=>{const b=document.querySelector('#video-standard'),c=document.querySelector('#screen');
  return {choice:c.dataset.videoChoice,video:c.dataset.video,standard:c.crt.profile.standard.name,
    stored:localStorage.getItem('shadowrun.video.2'),text:b.textContent.trim()};})()`;
const STANDARD = { pal: 'PAL 625/50', ntsc: 'NTSC 525/60' };
const click = "document.querySelector('#video-standard').click()";
const settle = () => new Promise((resolve) => setTimeout(resolve, 1000));

test(
  'the 50/60 Hz switch detects the display, changes a running game at once and persists',
  { skip: edge ? false : 'Microsoft Edge not found', timeout: 300000 },
  async () => {
    await withStartPage({ exe: edge, commandTimeout: 60000 }, async ({ cdp, evalJs }) => {
      await evalJs(
        waitFor("c.dataset.stage==='data'&&c.dataset.detectedHz", 'Game data and detection'),
      );
      const detectedHz = Number(
        await evalJs("document.querySelector('#screen').dataset.detectedHz"),
      );
      const expected = detectedStandard(1000 / detectedHz, NTSC.pictureMs, 20);
      const automatic = await evalJs(state);
      assert.equal(automatic.choice, 'auto');
      assert.equal(automatic.video, expected, `${detectedHz} Hz`);
      assert.equal(automatic.standard, STANDARD[expected]);
      assert.match(automatic.text, /auto/i);
      await evalJs("document.querySelector('#start').click()");
      // Past the black pause before the prologue (pictures without an NMI); the samples
      // below end long before the next one after the prologue.
      await evalJs(waitFor("c.dataset.stage==='live'&&Number(c.dataset.nmi)>=600", 'Live game'));
      await evalJs(click);
      await settle();
      const pal = await evalJs(sample);
      assert.deepEqual(
        { ...(await evalJs(state)), text: undefined },
        { choice: 'pal', video: 'pal', standard: STANDARD.pal, stored: 'pal', text: undefined },
      );
      await evalJs(click);
      await settle();
      const ntsc = await evalJs(sample);
      const fixed = await evalJs(state);
      assert.deepEqual(
        { ...fixed, text: undefined },
        { choice: 'ntsc', video: 'ntsc', standard: STANDARD.ntsc, stored: 'ntsc', text: undefined },
      );
      assert.match(fixed.text, /60 Hz/);
      // 640 pairs per picture at 50 Hz, 532.46 on average at 60.1 Hz.
      assert.ok(Math.abs(pal.pairsPerPicture - 640) < 1, JSON.stringify(pal));
      assert.ok(Math.abs(ntsc.pairsPerPicture - 532.456) < 1.5, JSON.stringify(ntsc));
      // The picture rate rises by about 60.1/50 (wall-clock or display-locked pacing).
      assert.ok(ntsc.rate / pal.rate > 1.12, `${pal.rate} -> ${ntsc.rate} pictures/s`);
      await cdp.call('Page.reload');
      await evalJs(waitFor("c.dataset.stage==='data'", 'Reload'));
      assert.deepEqual(
        await evalJs(`(()=>{const c=document.querySelector('#screen');
          return [c.dataset.videoChoice,c.crt.profile.standard.name];})()`),
        ['ntsc', STANDARD.ntsc],
      );
      // A further click returns to automatic, which applies the detected standard.
      await evalJs(click);
      await evalJs(waitFor('c.dataset.detectedHz', 'Detection after reload'));
      const back = await evalJs(state);
      assert.equal(back.choice, 'auto');
      assert.equal(back.stored, 'auto');
    });
  },
);
