// The 50/60 Hz switch in the real page (docs/VIDEO-STANDARD.md): 50 Hz PAL by
// default; the Graphics button switches a running game at once (CRT raster,
// picture pacing, the worker's audio time per picture) and the choice persists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withStartPage, findEdge } from './browser-frame.mjs';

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

test(
  'the 50/60 Hz switch changes a running game at once and persists',
  { skip: edge ? false : 'Microsoft Edge not found', timeout: 240000 },
  async () => {
    await withStartPage({ exe: edge, commandTimeout: 60000 }, async ({ cdp, evalJs }) => {
      await evalJs(waitFor("c.dataset.stage==='data'", 'Game data'));
      const before =
        await evalJs(`(()=>{const b=document.querySelector('#video-standard'),c=document.querySelector('#screen');
        return {pressed:b.getAttribute('aria-pressed'),standard:c.crt.profile.standard.name};})()`);
      assert.deepEqual(before, { pressed: 'false', standard: 'PAL 625/50' });
      await evalJs("document.querySelector('#start').click()");
      await evalJs(waitFor("c.dataset.stage==='live'&&Number(c.dataset.nmi)>=300", 'Live game'));
      const pal = await evalJs(sample);
      await evalJs("document.querySelector('#video-standard').click()");
      // Give the switch one second, then measure the new picture rate and audio time.
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const ntsc = await evalJs(sample);
      const after =
        await evalJs(`(()=>{const b=document.querySelector('#video-standard'),c=document.querySelector('#screen');
        return {pressed:b.getAttribute('aria-pressed'),standard:c.crt.profile.standard.name,
          stored:localStorage.getItem('shadowrun.video.1'),text:b.textContent.trim()};})()`);
      assert.deepEqual(after, {
        pressed: 'true',
        standard: 'NTSC 525/60',
        stored: 'ntsc',
        text: after.text,
      });
      assert.match(after.text, /60 Hz/);
      // 640 pairs per picture at 50 Hz, 532.46 on average at 60.1 Hz.
      assert.ok(Math.abs(pal.pairsPerPicture - 640) < 1, JSON.stringify(pal));
      assert.ok(Math.abs(ntsc.pairsPerPicture - 532.456) < 1.5, JSON.stringify(ntsc));
      // The picture rate rises by about 60.1/50 (wall-clock or display-locked pacing).
      assert.ok(ntsc.rate / pal.rate > 1.12, `${pal.rate} -> ${ntsc.rate} pictures/s`);
      await cdp.call('Page.reload');
      await evalJs(waitFor("c.dataset.stage==='data'", 'Reload'));
      assert.deepEqual(
        await evalJs(`(()=>{const c=document.querySelector('#screen');
          return [document.querySelector('#video-standard').getAttribute('aria-pressed'),c.crt.profile.standard.name];})()`),
        ['true', 'NTSC 525/60'],
      );
    });
  },
);
