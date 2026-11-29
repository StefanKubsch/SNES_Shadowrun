import test from 'node:test';
import assert from 'node:assert/strict';
import { findEdge, withStartPage } from './browser-frame.mjs';

const edge = findEdge();
const TIMEOUT_MS = 60000;

test(
  'saved monitor zoom is present on the first frame even before the boot module arrives',
  { skip: edge ? false : 'Microsoft Edge not found', timeout: TIMEOUT_MS },
  async () => {
    await withStartPage({ exe: edge, duringLoading: true }, async ({ cdp, evalJs }) => {
      await cdp.call('Emulation.setDeviceMetricsOverride', {
        width: 1070,
        height: 680,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await cdp.call('Network.enable');
      await cdp.call('Network.setBlockedURLs', { urls: ['*/src/browser/boot.mjs'] });
      for (const mode of ['double', 'default', 'unavailable']) {
        const { identifier } = await cdp.call('Page.addScriptToEvaluateOnNewDocument', {
          source: `{
            localStorage.removeItem('shadowrun.window.zoom.1');
            if('${mode}'==='double')localStorage.setItem('shadowrun.window.zoom.1','2');
            if('${mode}'==='unavailable')Object.defineProperty(window,'localStorage',{
              get(){throw Error('Storage unavailable');}
            });
            const capture=()=>{
              const monitor=document.querySelector('#loading-monitor');
              if(monitor)globalThis.firstMonitorWidth=monitor.getBoundingClientRect().width;
              else requestAnimationFrame(capture);
            };requestAnimationFrame(capture);
          }`,
        });
        await cdp.call('Page.reload', { ignoreCache: true });
        const actual = await evalJs(`new Promise((resolve,reject)=>{
          const stop=Date.now()+10000;const check=()=>{
            if(globalThis.firstMonitorWidth)resolve({width:firstMonitorWidth,boot:!!window.loadingScreen});
            else if(Date.now()>stop)reject(Error('First monitor frame missing'));
            else setTimeout(check,25);
          };check();
        })`);
        assert.deepEqual(actual, { width: mode === 'double' ? 1280 : 640, boot: false }, mode);
        await cdp.call('Page.removeScriptToEvaluateOnNewDocument', { identifier });
      }
    });
  },
);
