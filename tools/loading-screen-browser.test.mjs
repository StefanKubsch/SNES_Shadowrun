import test from 'node:test';
import assert from 'node:assert/strict';
import { findEdge, withStartPage } from './browser-frame.mjs';

const edge = findEdge();
const TIMEOUT_MS = 120000;
const POLL_MS = 25;
const READY_MS = 20000;

test(
  'wireframe startup waits for animation and parallel data; failures and reduced motion stay usable',
  { skip: edge ? false : 'Microsoft Edge not found', timeout: TIMEOUT_MS },
  async () => {
    await withStartPage({ exe: edge, duringLoading: true }, async ({ cdp, evalJs }) => {
      await cdp.call('Emulation.setDeviceMetricsOverride', {
        width: 1070,
        height: 680,
        deviceScaleFactor: 1,
        mobile: false,
      });
      const until = (condition) =>
        evalJs(`new Promise((resolve,reject)=>{
        const stop=Date.now()+${READY_MS};const poll=()=>{
          if(${condition})resolve(true);else if(Date.now()>stop)reject(Error('Loader condition timed out: '+${JSON.stringify(condition)}));
          else setTimeout(poll,${POLL_MS});};poll();})`);
      for (const mode of ['late', 'language', 'early', 'failure', 'reduced', 'graphics']) {
        const delayed = mode === 'late' || mode === 'language';
        await cdp.call('Emulation.setEmulatedMedia', {
          features: [
            {
              name: 'prefers-reduced-motion',
              value: mode === 'reduced' ? 'reduce' : 'no-preference',
            },
          ],
        });
        const { identifier } = await cdp.call('Page.addScriptToEvaluateOnNewDocument', {
          source: `{
            globalThis.loaderPositions=[];
            globalThis.labelFlashSeen=false;
            globalThis.labelFlashPixels=0;
            globalThis.tributeFetches=0;
            globalThis.motionMargin=Infinity;
            globalThis.motionSamples=0;
            let lastMotionSample=0;
            localStorage.setItem('shadowrun.language.1','${mode}'==='language'?'de':'en');
            const originalAnimate=Element.prototype.animate;
            Element.prototype.animate=function(...args){
              const animation=originalAnimate.apply(this,args);
              if(${delayed}&&this.id==='loading-animation')animation.pause();
              return animation;
            };
            const recordPosition=()=>{
              const box=document.querySelector('#loading-monitor')?.getBoundingClientRect();
              if(box&&loaderPositions.at(-1)!==box.left)loaderPositions.push(box.left);
              const canvas=document.querySelector('#loading-animation');
              if(${delayed}&&canvas&&performance.now()-lastMotionSample>200){
                lastMotionSample=performance.now();
                const gl=canvas.getContext('webgl'),w=canvas.width,h=canvas.height;
                const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                let margin=Infinity;
                for(let y=0;y<h;y++)for(let x=0;x<w;x++){
                  const i=(y*w+x)*4;
                  if(pixels[i]>20||pixels[i+1]>20)margin=Math.min(margin,x,w-1-x,y,h-1-y);
                }
                if(Number.isFinite(margin)){
                  motionSamples++;
                  motionMargin=Math.min(motionMargin,margin/(w/canvas.clientWidth));
                }
              }
              if(canvas?.dataset.labelFlash==='active'){
                labelFlashSeen=true;
                if(${delayed}){
                  const gl=canvas.getContext('webgl'),pixels=new Uint8Array(canvas.width*canvas.height*4);
                  gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                  let bright=0;for(let i=0;i<pixels.length;i+=4)
                    if(pixels[i]>100&&pixels[i]>pixels[i+1]*2)bright++;
                  labelFlashPixels=Math.max(labelFlashPixels,bright);
                }
              }
              if(!box&&document.readyState==='complete')return;
              requestAnimationFrame(recordPosition);
            };requestAnimationFrame(recordPosition);
            const original=globalThis.fetch;
            globalThis.fetch=async (...args)=>{
              if(String(args[0]).endsWith('.ogg'))tributeFetches++;
              if(String(args[0]).endsWith('${mode}'==='language'?'vm-texts-de.json':'vm-texts.json')) {
                await new Promise(resolve=>globalThis.releaseLoading=resolve);
                if('${mode}'==='failure')throw Error('Loading test failure');
              }
              return original(...args);
            };
            if('${mode}'==='graphics') {
              const getContext=HTMLCanvasElement.prototype.getContext;
              HTMLCanvasElement.prototype.getContext=function(...args){
                if(this.id==='loading-animation')throw Error('No loader graphics');
                return getContext.apply(this,args);
              };
            }
          }`,
        });
        await cdp.call('Page.reload', { ignoreCache: true });
        await until('globalThis.releaseLoading');
        assert.deepEqual(
          await evalJs(`({
          loader:!!document.querySelector('#loading-screen'),
          bezel:!!document.querySelector('#loading-wireframe'),
          inert:document.querySelector('main').inert,
          progress:!!document.querySelector('#loading-progress'),
          disabled:document.querySelector('#start').disabled
        })`),
          { loader: true, bezel: true, inert: true, progress: false, disabled: true },
        );
        const readRedPixels = () =>
          evalJs(`(()=>{
            const canvas=document.querySelector('#loading-animation'),gl=canvas.getContext('webgl');
            const pixels=new Uint8Array(canvas.width*canvas.height*4);
            gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            let red=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]>100&&pixels[i]>pixels[i+1]*2)red++;
            return red;})()`);
        const readFraming = () =>
          evalJs(`(()=>{
            const canvas=document.querySelector('#loading-animation'),gl=canvas.getContext('webgl');
            const w=canvas.width,h=canvas.height,pixels=new Uint8Array(w*h*4);
            gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            let minX=w,maxX=0,minY=h,maxY=0,front=0,hash=0;
            for(let y=0;y<h;y++)for(let x=0;x<w;x++){
              const i=(y*w+x)*4;
              if(pixels[i]>20||pixels[i+1]>20){
                minX=Math.min(minX,x);maxX=Math.max(maxX,x);
                minY=Math.min(minY,y);maxY=Math.max(maxY,y);
                if(y>h*.08&&y<h*.2)front++;
              }
              if(y>h*.08&&y<h*.2)for(let c=0;c<4;c++)hash=(hash*31+pixels[i+c])|0;
            }
            return {margin:Math.min(minX,w-1-maxX,minY,h-1-maxY)/(w/canvas.clientWidth),front,hash};
          })()`);
        let waitingFrame;
        if (delayed) {
          await until("document.querySelector('#loading-animation')?.width>0");
          assert.ok(
            (await readFraming()).margin >= 8,
            'the raised cartridge clears the screen edges',
          );
          await evalJs('window.loadingScreen.inserted');
          waitingFrame = await readFraming();
          assert.ok(waitingFrame.margin >= 8, 'the inserted console clears the screen edges');
          assert.ok(waitingFrame.front > 10, 'the front-case comparison contains visible geometry');
          assert.equal(
            await evalJs('tributeFetches'),
            0,
            'optional music downloads must not compete with required game content',
          );
          assert.equal(
            await readRedPixels(),
            0,
            'the console stays off while game content is held',
          );
          assert.equal(await evalJs('labelFlashSeen'), false);
          assert.equal(
            await evalJs("document.querySelector('#loading-animation').dataset.phase"),
            'waiting',
          );
          assert.equal(
            await evalJs(
              `Promise.race([window.loadingScreen.done.then(()=>false),new Promise(resolve=>setTimeout(()=>resolve(true),100))])`,
            ),
            true,
            'the animation cannot finish before content readiness',
          );
        }
        await evalJs('releaseLoading()');
        if (delayed) {
          await evalJs('window.loadingScreen.done');
          const poweredFrame = await readFraming();
          assert.notEqual(
            poweredFrame.hash,
            waitingFrame.hash,
            'the original camera turn continues during power-on',
          );
          assert.ok(poweredFrame.margin >= 8, 'power-on glow also clears the screen edges');
          assert.ok(
            (await evalJs('motionSamples')) > 5,
            'multiple rotation and insertion frames were inspected',
          );
          assert.ok(
            (await evalJs('motionMargin')) >= 8,
            'the complete turn and insertion stay clear of the screen edges',
          );
          assert.ok((await readRedPixels()) > 10, 'the ready console lights its red power LED');
          assert.equal(await evalJs('labelFlashSeen'), true, 'the label flashes during power-on');
          assert.ok(
            (await evalJs('labelFlashPixels')) > (await readRedPixels()) + 10,
            'the flash brightens actual label pixels',
          );
          await until("document.querySelector('#loading-animation').getAnimations().length>0");
          await evalJs("document.querySelector('#loading-animation').getAnimations()[0].finish()");
        }
        if (mode === 'early') {
          await until("document.querySelector('#loading-animation').getAnimations().length>0");
          const first = await evalJs(`(()=>{
            const canvas=document.querySelector('#loading-animation'),overlay=document.querySelector('#loading-screen');
            const fade=canvas.getAnimations()[0];fade.pause();fade.currentTime=325;
            return {consoleOpacity:Number(getComputedStyle(canvas).opacity),
              bezelOpacity:Number(getComputedStyle(overlay).opacity),bezelFades:overlay.getAnimations().length,
              inert:document.querySelector('main').inert};})()`);
          assert.ok(Math.abs(first.consoleOpacity - 0.5) < 0.01);
          assert.deepEqual([first.bezelOpacity, first.bezelFades, first.inert], [1, 0, true]);
          await evalJs("document.querySelector('#loading-animation').getAnimations()[0].finish()");
          await until("document.querySelector('#loading-screen').getAnimations().length>0");
          assert.equal(
            await evalJs("getComputedStyle(document.querySelector('#loading-animation')).opacity"),
            '0',
            'the console is fully gone before the bezel starts dissolving',
          );
          await evalJs("document.querySelector('#loading-screen').getAnimations()[0].finish()");
        }
        if (mode === 'failure') {
          await until("document.querySelector('#screen').dataset.error");
          assert.equal(
            await evalJs("document.querySelector('#status').textContent"),
            'Loading test failure',
          );
        } else {
          await until("document.querySelector('#screen').dataset.stage==='data'");
          assert.equal(await evalJs("document.querySelector('#start').disabled"), false);
        }
        assert.equal(await evalJs("!!document.querySelector('#loading-screen')"), false);
        assert.deepEqual(
          await evalJs('loaderPositions'),
          [215],
          'a disappearing page scrollbar must not shift the centred wireframe',
        );
        assert.equal(await evalJs("document.querySelector('main').inert"), false);
        await cdp.call('Page.removeScriptToEvaluateOnNewDocument', { identifier });
      }
    });
  },
);
