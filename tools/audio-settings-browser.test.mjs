import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { findEdge, withStartPage } from './browser-frame.mjs';
import { AUDIO_PROFILES, DEFAULT_AUDIO_PROFILE } from '../src/browser/audio-profiles.mjs';

const edge = findEdge();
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
      assert.equal(bypass.shown, false);
      assert.equal(bypass.profilesShown, false);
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
      assert.equal(german.shown, false);
      assert.equal(german.profilesShown, false);
      assert.equal(german.profile, bypass.profile);
      await evalJs(`document.querySelector('#analog-audio').click()`);
      const restored = await inspect();
      assert.equal(restored.shown, true);
      assert.equal(restored.profilesShown, true);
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
