import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { findEdge, withStartPage } from './browser-frame.mjs';
import { AUDIO_PROFILES, DEFAULT_AUDIO_PROFILE } from '../src/browser/audio-profiles.mjs';
import { buildWeb } from './build-web.mjs';
import { testTempDir } from './temp-dir.mjs';

const edge = findEdge();
test(
  'production plays original audio and serves no preview soundtrack resources',
  { skip: edge ? false : 'Microsoft Edge not found', timeout: 120000 },
  async (t) => {
    const root = await testTempDir(t, 'snes-production-browser-');
    await buildWeb(process.cwd(), root);
    await withStartPage({ root, exe: edge, commandTimeout: 30000 }, async ({ evalJs }) => {
      assert.deepEqual(
        await evalJs(`Promise.all([
          '/assets/tribute/01-main-theme.ogg',
          '/src/browser/tribute-player.mjs',
          '/src/browser/tribute.css',
          '/src/browser/soundtrack-player.mjs'
        ].map(async path => (await fetch(path)).status))`),
        [404, 404, 404, 404],
      );
      await evalJs(`
        localStorage.setItem('shadowrun.soundtrack.1', 'tribute');
        document.querySelector('#menu-toggle').click();
        document.querySelector('#audio-settings-open').click();
      `);
      assert.deepEqual(
        await evalJs(`[
          !!document.querySelector('#audio-frequency-chart'),
          !!document.querySelector('#audio-soundtrack'),
          !!document.querySelector('[data-menu-text="tributeCredit"]'),
          !!document.querySelector('[data-menu-text="originalSoundtrackCredit"]'),
          !!document.querySelector('hr'),
        ]`),
        [true, false, false, false, false],
      );
      await evalJs(
        "document.querySelector('#audio-settings-close').click(); document.querySelector('#start').click()",
      );
      const state = await evalJs(`new Promise((resolve, reject) => {
        const deadline = Date.now() + 20000;
        const check = () => {
          const data = document.querySelector('#screen').dataset;
          if (data.error || data.audioError || Date.now() > deadline)
            reject(Error(JSON.stringify({...data})));
          else if (Number(data.audioPlayed) > 0) resolve({...data});
          else setTimeout(check, 25);
        };
        check();
      })`);
      assert.equal(state.audioState, 'running');
      assert.equal(state.audioProfile, DEFAULT_AUDIO_PROFILE);
      assert.equal(state.tributeActive, undefined);
      assert.equal(state.soundtrack, undefined);
    });
  },
);

test(
  'audio chart keeps Standard as its fixed reference across selection, bypass, language and narrow screens',
  {
    skip: edge ? false : 'Microsoft Edge not found',
    timeout: 120000,
  },
  async () => {
    await withStartPage({ exe: edge, commandTimeout: 30000 }, async ({ evalJs, cdp, logDir }) => {
      await evalJs(
        `document.querySelector('#menu-toggle').click(); document.querySelector('#audio-settings-open').click()`,
      );
      const inspect = () =>
        evalJs(`(() => {
      const chart = document.querySelector('#audio-frequency-chart');
      const paths = [...chart.querySelectorAll('path')].filter(p => getComputedStyle(p).display !== 'none');
      return {profile:chart.dataset.profile, enabled:chart.dataset.enabled,
        shown:chart.checkVisibility(), profilesShown:document.querySelector('.audio-profile-list').checkVisibility(),
        profilesDisabled:document.querySelector('.audio-profile-list').disabled,
        allRadiosDisabled:[...document.querySelectorAll('.audio-profile-list input')].every(input=>input.matches(':disabled')),
        checked:document.querySelector('.audio-profile-list input:checked').value,
        chartDisabled:chart.getAttribute('aria-disabled'),
        chartOpacity:getComputedStyle(chart).opacity,
        profileOpacity:getComputedStyle(document.querySelector('.audio-profile-list')).opacity,
        chartFilter:getComputedStyle(chart).filter,
        profileFilter:getComputedStyle(document.querySelector('.audio-profile-list')).filter,
        descriptions:[...document.querySelectorAll('.audio-profile-list .overlay-card p')].filter(p=>p.checkVisibility()).length,
        borderless:[...document.querySelectorAll('.audio-profile-list .overlay-card')].every(p=>getComputedStyle(p).borderTopWidth==='0px'),
        labelOutline:getComputedStyle(document.querySelector('.audio-profile-list input:checked').parentElement).outlineStyle,
        noScroll:chart.closest('.overlay-body').scrollHeight <= chart.closest('.overlay-body').clientHeight + 1,
        visible:paths.map(p => p.dataset.profile),
        baseline:chart.querySelector('.audio-response-line.is-baseline').getAttribute('d'),
        colors:paths.map(p=>getComputedStyle(p).stroke),
        readout:chart.querySelector('.audio-response-readout').textContent,
        readoutShown:chart.querySelector('.audio-response-readout').checkVisibility(),
        title:chart.querySelector('h3').textContent,
        fits:chart.getBoundingClientRect().right <= innerWidth && chart.querySelector('svg').getBoundingClientRect().width <= chart.clientWidth,
        description:chart.querySelector('desc').textContent};
    })()`);
      const initial = await inspect();
      assert.deepEqual(initial.visible, [DEFAULT_AUDIO_PROFILE]);
      assert.equal(initial.title, 'Frequency response');
      assert.equal(initial.readoutShown, false);
      assert.equal(initial.shown, true);
      assert.equal(initial.profilesShown, true);
      assert.equal(initial.profilesDisabled, false);
      assert.equal(initial.chartOpacity, '1');
      assert.equal(initial.profileOpacity, '1');
      await evalJs(`(() => {
        const volume=document.querySelector('#tribute-volume');
        volume.value='-9'; volume.dispatchEvent(new Event('input'));
        document.querySelector('#soundtrack').click();
      })()`);
      const volumeState = () =>
        evalJs(`(() => {
        const volume=document.querySelector('#tribute-volume'), group=document.querySelector('#tribute-volume-controls');
        return {disabled:volume.matches(':disabled'),visible:group.checkVisibility(),value:volume.value,
          opacity:getComputedStyle(group).opacity,filter:getComputedStyle(group).filter};
      })()`);
      assert.deepEqual(await volumeState(), {
        disabled: true,
        visible: true,
        value: '-9',
        opacity: '0.4',
        filter: 'grayscale(1)',
      });
      for (const id of Object.keys(AUDIO_PROFILES).slice(1)) {
        await evalJs(`document.querySelector('input[value="${id}"]').click()`);
        const chart = await inspect();
        assert.equal(chart.profile, id);
        assert.equal(chart.readoutShown, true);
        assert.deepEqual(chart.visible, [DEFAULT_AUDIO_PROFILE, id]);
        assert.equal(chart.baseline, initial.baseline);
        assert.notEqual(chart.colors[0], chart.colors[1]);
        assert.match(chart.description, /Difference from Standard/);
        assert.equal(chart.fits, true);
        assert.equal(chart.descriptions, Object.keys(AUDIO_PROFILES).length);
        assert.equal(chart.borderless, true);
        assert.equal(chart.labelOutline, 'none');
      }
      await evalJs(`document.querySelector('#analog-audio').click()`);
      const bypass = await inspect();
      assert.equal(bypass.enabled, 'false');
      assert.equal(bypass.shown, true);
      assert.equal(bypass.profilesShown, true);
      assert.equal(bypass.profilesDisabled, true);
      assert.equal(bypass.allRadiosDisabled, true);
      assert.equal(bypass.chartDisabled, 'true');
      assert.equal(bypass.chartOpacity, '0.4');
      assert.equal(bypass.profileOpacity, bypass.chartOpacity);
      assert.equal(bypass.chartFilter, 'grayscale(1)');
      assert.equal(bypass.profileFilter, bypass.chartFilter);
      await evalJs(`document.querySelector('input[value="${DEFAULT_AUDIO_PROFILE}"]').click()`);
      assert.equal((await inspect()).profile, bypass.profile);
      assert.equal((await inspect()).checked, bypass.profile);
      assert.equal(bypass.baseline, initial.baseline);
      await evalJs(
        `document.querySelector('#audio-settings-close').click(); document.querySelector('#menu-toggle').click(); document.querySelector('#language').click();
        new Promise((resolve,reject)=>{const end=Date.now()+15000;const check=()=>{
          if(document.querySelector('#language').textContent==='Sprache: Deutsch') {
            document.querySelector('#audio-settings-open').click(); resolve(true);
          } else if(Date.now()>end) reject(Error('German language did not finish loading'));
          else setTimeout(check,25);
        };check();})`,
      );
      const german = await inspect();
      assert.equal(german.title, 'Frequenzkurve');
      assert.equal(german.shown, true);
      assert.equal(german.profilesShown, true);
      assert.equal(german.profilesDisabled, true);
      assert.equal(german.profile, bypass.profile);
      assert.deepEqual(await volumeState(), {
        disabled: true,
        visible: true,
        value: '-9',
        opacity: '0.4',
        filter: 'grayscale(1)',
      });
      await evalJs(`document.querySelector('#soundtrack').click()`);
      assert.deepEqual(await volumeState(), {
        disabled: false,
        visible: true,
        value: '-9',
        opacity: '1',
        filter: 'none',
      });
      await evalJs(`document.querySelector('#analog-audio').click()`);
      const restored = await inspect();
      assert.equal(restored.shown, true);
      assert.equal(restored.profilesShown, true);
      assert.equal(restored.profilesDisabled, false);
      assert.equal(restored.chartDisabled, 'false');
      assert.equal(restored.chartOpacity, '1');
      assert.equal(restored.profileOpacity, '1');
      assert.equal(restored.profile, bypass.profile);
      for (const [width, height] of [
        [1280, 720],
        [1366, 768],
        [1920, 1080],
      ]) {
        await cdp.call('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        });
        const chart = await inspect();
        assert.equal(chart.noScroll, true, `${width} × ${height}: audio overlay should not scroll`);
      }
      await cdp.call('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: false,
      });
      assert.equal((await inspect()).fits, true);
      if (process.env.SNES_KEEP_BROWSER_LOGS === '1') {
        await cdp.call('Emulation.setDeviceMetricsOverride', {
          width: 1100,
          height: 900,
          deviceScaleFactor: 1,
          mobile: false,
        });
        const shot = await cdp.call('Page.captureScreenshot', { format: 'png' });
        await writeFile(join(logDir, 'audio-settings.png'), Buffer.from(shot.data, 'base64'));
        console.log(`Audio chart screenshot: ${join(logDir, 'audio-settings.png')}`);
      }
    });
  },
);
