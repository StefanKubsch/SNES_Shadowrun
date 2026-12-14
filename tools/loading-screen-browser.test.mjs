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
            globalThis.loaderContextRequests=0;
            globalThis.loaderContextOptions=null;
            const originalContext=HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext=function(type,options){
              if(this.id==='loading-animation'){
                if(!loaderContextRequests)loaderContextOptions=options??null;
                loaderContextRequests++;
              }
              return originalContext.apply(this,arguments);
            };
            globalThis.loaderPositions=[];
            globalThis.loaderFadeSamples=[];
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
              const box=document.querySelector('#loading-animation')?.getBoundingClientRect();
              if(box&&loaderPositions.at(-1)!==box.left)loaderPositions.push(box.left);
              const canvas=document.querySelector('#loading-animation');
              if(canvas?.width&&canvas.style.opacity)loaderFadeSamples.push(Number(canvas.style.opacity));
              if(${delayed}&&canvas?.dataset.shaders==='ready'&&performance.now()-lastMotionSample>200){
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
              if('${mode}'==='language'&&String(args[0]).endsWith('vm-texts-de.json'))
                await new Promise(resolve=>globalThis.releaseLoading=resolve);
              return original(...args);
            };
            // The game worker loads the game data (start.mjs); hold its readiness report.
            if('${mode}'!=='language'){
              const onmessage=Object.getOwnPropertyDescriptor(Worker.prototype,'onmessage');
              Object.defineProperty(Worker.prototype,'onmessage',{configurable:true,
                get(){return onmessage.get.call(this);},
                set(handler){onmessage.set.call(this,handler&&(async(event)=>{
                  if(event.data?.content!==true)return handler(event);
                  await new Promise(resolve=>globalThis.releaseLoading=resolve);
                  handler('${mode}'==='failure'?{data:{contentError:'Loading test failure'}}:event);
                }));}});
            }
            if('${mode}'==='graphics') {
              const getContext=HTMLCanvasElement.prototype.getContext;
              HTMLCanvasElement.prototype.getContext=function(...args){
                if(this.id==='loading-animation')throw Error('No loader graphics');
                return getContext.apply(this,args);
              };
            }
          }`,
        });
        if (mode === 'late') {
          // Hold the renderer absent long enough for the motion observer to run.
          await cdp.call('Network.enable');
          await cdp.call('Network.setBlockedURLs', { urls: ['*/src/browser/boot.mjs'] });
          await cdp.call('Page.reload', { ignoreCache: true });
          await evalJs('new Promise(resolve=>setTimeout(resolve,350))');
          assert.equal(
            await evalJs('loaderContextRequests'),
            0,
            'pixel observers must not create the renderer context before its options are set',
          );
          await cdp.call('Network.setBlockedURLs', { urls: [] });
        }
        await cdp.call('Page.reload', { ignoreCache: true });
        await until('globalThis.releaseLoading');
        // The caption shows only while game data is still loading.
        await until(
          "document.querySelector('#loading-caption')?.dataset.state==='loading'&&!document.querySelector('#loading-caption').hidden",
        );
        assert.deepEqual(
          await evalJs(`({
          loader:!!document.querySelector('#loading-screen'),
          bezel:!!document.querySelector('#loading-wireframe'),
          inert:document.querySelector('main').inert,
          progress:!!document.querySelector('#loading-progress'),
          disabled:document.querySelector('#start').disabled
        })`),
          { loader: true, bezel: false, inert: true, progress: false, disabled: true },
        );
        const readRedPixels = () =>
          evalJs(`(()=>{
            const canvas=document.querySelector('#loading-animation'),gl=canvas.getContext('webgl');
            const pixels=new Uint8Array(canvas.width*canvas.height*4);
            gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            let red=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]>100&&pixels[i]>pixels[i+1]*2)red++;
            return red;})()`);
        // Observe only the renderer-created context; creating one first would lock in
        // default attributes and discard its drawing buffer after compositing.
        const readFraming = () =>
          evalJs(`new Promise(resolve=>requestAnimationFrame(()=>{
            const canvas=document.querySelector('#loading-animation'),gl=canvas.getContext('webgl');
            const w=canvas.width,h=canvas.height,pixels=new Uint8Array(w*h*4);
            gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            let minX=w,maxX=0,minY=h,maxY=0,front=0,hash=0;
            for(let y=0;y<h;y++)for(let x=0;x<w;x++){
              const i=(y*w+x)*4;
              if(pixels[i]>20||pixels[i+1]>20){
                minX=Math.min(minX,x);maxX=Math.max(maxX,x);
                minY=Math.min(minY,y);maxY=Math.max(maxY,y);
                if(y>h*.2&&y<h*.8)front++;
              }
              if(y>h*.2&&y<h*.8)for(let c=0;c<4;c++)hash=(hash*31+pixels[i+c])|0;
            }
            resolve({margin:Math.min(minX,w-1-maxX,minY,h-1-maxY)/(w/canvas.clientWidth),front,hash,
              width:w,height:h,contextLost:gl.isContextLost(),error:gl.getError(),
              phase:canvas.dataset.phase,shaders:canvas.dataset.shaders,visibility:document.visibilityState});
          }))`);
        let waitingFrame;
        if (delayed) {
          await until("document.querySelector('#loading-animation')?.dataset.shaders==='ready'");
          assert.ok(
            (await readFraming()).margin >= 8,
            'the raised cartridge clears the screen edges',
          );
          await evalJs('window.loadingScreen.inserted');
          assert.deepEqual(
            await evalJs(
              '({preserve:loaderContextOptions?.preserveDrawingBuffer,alpha:loaderContextOptions?.alpha})',
            ),
            { preserve: true, alpha: false },
            'the renderer creates its own configured context first',
          );
          assert.ok(
            await evalJs('loaderFadeSamples.some(value=>value>0&&value<1)'),
            'console and cartridge fade in at the beginning',
          );
          assert.equal(
            await evalJs("getComputedStyle(document.querySelector('#loading-animation')).opacity"),
            '1',
          );
          waitingFrame = await readFraming();
          assert.ok(waitingFrame.margin >= 8, 'the inserted console clears the screen edges');
          assert.ok(
            waitingFrame.front > 10,
            'the central model comparison contains visible geometry: ' +
              JSON.stringify(waitingFrame),
          );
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
          await until(
            "document.querySelector('#loading-caption').dataset.state==='done'&&document.querySelector('#loading-caption').hidden",
          );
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
              backdropOpacity:Number(getComputedStyle(overlay).opacity),backdropFades:overlay.getAnimations().length,
              inert:document.querySelector('main').inert};})()`);
          assert.ok(Math.abs(first.consoleOpacity - 0.5) < 0.01);
          assert.deepEqual([first.backdropOpacity, first.backdropFades, first.inert], [1, 0, true]);
          await evalJs("document.querySelector('#loading-animation').getAnimations()[0].finish()");
          await until("document.querySelector('#loading-screen').getAnimations().length>0");
          assert.equal(
            await evalJs("getComputedStyle(document.querySelector('#loading-animation')).opacity"),
            '0',
            'the console is fully gone before the start screen is revealed',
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
          [133.75],
          'viewport fitting keeps the loading animation centred',
        );
        assert.equal(await evalJs("document.querySelector('main').inert"), false);
        await cdp.call('Page.removeScriptToEvaluateOnNewDocument', { identifier });
      }
    });
  },
);
