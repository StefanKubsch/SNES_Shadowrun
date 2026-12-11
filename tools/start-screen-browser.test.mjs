import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { findEdge, withStartPage } from './browser-frame.mjs';

const edge = findEdge();
const options = { skip: edge ? false : 'Microsoft Edge not found', timeout: 120000 };
const waitForStart = `new Promise((resolve,reject)=>{const stop=Date.now()+15000;const check=()=>{
  const c=document.querySelector('#screen'),logo=document.querySelector('#start-logo'),button=document.querySelector('#start');
  if(c?.dataset.stage==='data'&&!button.disabled&&logo.complete&&logo.naturalWidth)resolve(true);
  else if(Date.now()>stop)reject(Error('Start screen did not become ready'));else setTimeout(check,25);
};check();})`;

test(
  'the monitor start screen filters the logo, subtitle, button and status and accepts curved mouse input',
  options,
  async () => {
    await withStartPage({ exe: edge, commandTimeout: 30000 }, async ({ cdp, evalJs, logDir }) => {
      await evalJs(waitForStart);
      const initial = await evalJs(`(async()=>{
      const c=document.querySelector('#screen'),crt=c.crt,status=document.querySelector('#status'),button=document.querySelector('#start');
      const {tubeReference}=await import('/src/crt/beam.mjs');
      const {SNES_PAL_RGB,SONY_PVM_20M2E}=await import('/src/crt/profiles.mjs');
      const {srgbEncode,outputByte}=await import('/src/crt/signal.mjs');
      const {SRGB,DISPLAY_P3}=await import('/src/crt/colour.mjs');
      const original=crt.setOverlay;let overlay;
      crt.setOverlay=function(pixels){overlay=pixels?.slice();return original.call(this,pixels);};
      status.textContent='Ready to start';await new Promise(resolve=>queueMicrotask(resolve));
      const frame=crt.source(),sourceBlack=frame.every((value,i)=>i%4===3?value===255:value===0);
      const shown=crt.snapshot(),W=c.width,H=c.height;
      const ref=tubeReference(overlay,SNES_PAL_RGB,SONY_PVM_20M2E,crt.output==='display-p3'?DISPLAY_P3:SRGB,crt.controls);
      let difference=0;
      for(let y=0;y<H;y+=31)for(let x=0;x<W;x+=11){const light=ref.pixel(crt.layout,W,H,x,y),at=(y*W+x)*4;
        for(let channel=0;channel<3;channel++)difference=Math.max(difference,Math.abs(shown[at+channel]-outputByte(srgbEncode(light[channel]),x,y,channel)));}
      const {START_BUTTON}=await import('/src/browser/start-screen.mjs');
      const {sourceToOutput}=await import('/src/crt/geometry.mjs');
      const point=sourceToOutput(crt.layout,SNES_PAL_RGB,START_BUTTON.x+START_BUTTON.width/2,START_BUTTON.y+START_BUTTON.height/2);
      const outside=sourceToOutput(crt.layout,SNES_PAL_RGB,16,190),box=c.getBoundingClientRect();
      const client=p=>({x:box.left+p.x*box.width,y:box.top+p.y*box.height});
      // Distinct raster regions must contain the actual logo, subtitle, button
      // and status, rather than relying on unfiltered HTML above the canvas.
      const energy=(first,last,left=16,right=240)=>{let sum=0;for(let y=first;y<last;y++)for(let x=left;x<right;x++)for(let k=0;k<3;k++)sum+=overlay[(y*256+x)*4+k];return sum;};
      return {sourceBlack,difference,presentation:c.dataset.presentation,logo:[document.querySelector('#start-logo').naturalWidth,document.querySelector('#start-logo').naturalHeight],
        regions:[energy(18,112),energy(112,125,160,240),energy(164,188),energy(193,220)],
        accessible:[document.querySelector('h1').textContent,button.textContent,status.getAttribute('role')],
        onScreenDom:button.getBoundingClientRect().width,button:client(point),outside:client(outside)};
    })()`);
      assert.equal(
        initial.sourceBlack,
        true,
        'the startup UI leaves the retained input frame unchanged',
      );
      assert.equal(initial.presentation, 'start');
      // The runtime copy is twice the largest drawn size (docs/START-SCREEN.md).
      assert.deepEqual(initial.logo, [432, 210]);
      assert.deepEqual(initial.accessible, ['Shadowrun Enhanced', 'Start Game', 'status']);
      assert.equal(
        initial.onScreenDom,
        1,
        'the semantic button is visually represented in the raster',
      );
      assert.ok(
        initial.regions.every((sum) => sum > 10000),
        JSON.stringify(initial.regions),
      );
      assert.ok(
        initial.difference <= 2,
        `start UI differs from the full CRT reference by ${initial.difference}`,
      );
      const screenshot = await cdp.call('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: false,
      });
      await writeFile(
        join(logDir, 'monitor-start-screen.png'),
        Buffer.from(screenshot.data, 'base64'),
      );

      const click = async ({ x, y }) => {
        await cdp.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await cdp.call('Input.dispatchMouseEvent', {
          type: 'mousePressed',
          x,
          y,
          button: 'left',
          clickCount: 1,
        });
        await cdp.call('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x,
          y,
          button: 'left',
          clickCount: 1,
        });
      };
      await click(initial.outside);
      assert.equal(
        await evalJs("document.querySelector('#start').disabled"),
        false,
        'clicking status/background does not start the game',
      );
      await click(initial.button);
      const live =
        await evalJs(`new Promise((resolve,reject)=>{const stop=Date.now()+15000;const check=()=>{
      const c=document.querySelector('#screen');if(c.dataset.error)reject(Error(c.dataset.error));
      else if(c.dataset.ready==='true'&&c.dataset.presentation==='game')resolve({hidden:document.querySelector('#start').hidden,pad:Number(c.dataset.pad??0)});
      else if(Date.now()>stop)reject(Error('Mouse start did not reach the first game frame'));else setTimeout(check,25);
    };check();})`);
      assert.deepEqual(
        live,
        { hidden: true, pad: 0 },
        'the start click never becomes a game mouse button',
      );
      const paused = await evalJs(`(async()=>{
      const c=document.querySelector('#screen'),crt=c.crt;
      dispatchEvent(new KeyboardEvent('keydown',{code:'KeyP'}));
      const original=crt.source(),copy=original.slice(),before=crt.snapshot();
      await new Promise(resolve=>queueMicrotask(resolve));const after=crt.snapshot();
      return {same:crt.source()===original&&copy.every((v,i)=>original[i]===v),changed:before.some((v,i)=>v!==after[i]),status:document.querySelector('#status').textContent};
    })()`);
      assert.equal(paused.same, true, 'status compositing does not mutate recorded game pixels');
      assert.equal(paused.changed, true, 'the pause status is also sent through CRT');
      assert.equal(paused.status, 'Paused (P resumes).');
      console.log(
        JSON.stringify({ difference: initial.difference, regions: initial.regions, logDir }),
      );
    });
  },
);

test(
  'the semantic start button supports keyboard activation and startup UI survives plain output',
  options,
  async () => {
    await withStartPage({ exe: edge, commandTimeout: 30000 }, async ({ cdp, evalJs }) => {
      await evalJs(waitForStart);
      const plain = await evalJs(`(async()=>{
      const c=document.querySelector('#screen');dispatchEvent(new KeyboardEvent('keydown',{code:'F9'}));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const shown=c.crt.snapshot();document.querySelector('#start').focus();
      return {on:c.crt.enabled,visible:shown.some((v,i)=>i%4!==3&&v>80),sourceBlack:c.crt.source().every((v,i)=>i%4===3||v===0),focused:document.activeElement.id};
    })()`);
      assert.deepEqual(plain, { on: false, visible: true, sourceBlack: true, focused: 'start' });
      const recovered = await evalJs(`(async()=>{
        // The page's prepared worker (game-worker.mjs) receives no start; the test answers for it.
        const post=Worker.prototype.postMessage;let stub;
        Worker.prototype.postMessage=function(data,...rest){
          if(this===stub)return;
          if(data?.command==='start'){stub=this;this.gameplay=data.gameplay;return;}
          return post.call(this,data,...rest);};
        document.querySelector('#start').click();
        while(!stub)await new Promise(resolve=>setTimeout(resolve,0));
        // Exercise failure after ready has already hidden the native button.
        stub.onmessage({data:{ready:true,gameplay:stub.gameplay,save:false}});
        stub.onmessage({data:{error:'Unable to start the game'}});
        Worker.prototype.postMessage=post;
        await new Promise(resolve=>queueMicrotask(resolve));
        const c=document.querySelector('#screen'),button=document.querySelector('#start');
        button.focus();
        return {presentation:c.dataset.presentation,hidden:button.hidden,disabled:button.disabled,status:document.querySelector('#status').textContent,gameplayLocked:document.querySelector('#bugfixes').disabled};
      })()`);
      assert.deepEqual(recovered, {
        presentation: 'start',
        hidden: false,
        disabled: false,
        // The session was ready, so its recording exists and the page asks for the export.
        status:
          'Unable to start the game. Please export the recording (menu, Recording) before starting again.',
        gameplayLocked: false,
      });
      for (const type of ['keyDown', 'keyUp'])
        await cdp.call('Input.dispatchKeyEvent', {
          type,
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          nativeVirtualKeyCode: 13,
          ...(type === 'keyDown' ? { text: '\r', unmodifiedText: '\r' } : {}),
        });
      const started =
        await evalJs(`new Promise((resolve,reject)=>{const stop=Date.now()+15000;const check=()=>{
      const c=document.querySelector('#screen');if(c.dataset.ready==='true')resolve({presentation:c.dataset.presentation,pad:Number(c.dataset.pad??0)});
      else if(c.dataset.error||Date.now()>stop)reject(Error('Keyboard start failed: '+JSON.stringify({dataset:{...c.dataset},status:document.querySelector('#status').textContent,focused:document.activeElement.id,disabled:document.querySelector('#start').disabled})));else setTimeout(check,25);
    };check();})`);
      assert.deepEqual(started, { presentation: 'game', pad: 0 });
    });
  },
);

test(
  'a successful debug room request clears the status overlay and leaves subsequent gameplay unobscured',
  options,
  async () => {
    await withStartPage({ exe: edge, commandTimeout: 30000 }, async ({ evalJs }) => {
      await evalJs(waitForStart);
      assert.deepEqual(
        await evalJs(`(()=>{const b=document.querySelector('#debug-room');return {
        parent:b.parentElement.id,disabled:b.getAttribute('aria-disabled'),
        hidden:b.hidden,hint:b.title.includes('Start a game first')&&b.title.includes('Jake is playable')};})()`),
        { parent: 'menu-actions', disabled: 'true', hidden: false, hint: true },
      );
      await evalJs(`(async()=>{
      const c=document.querySelector('#screen'),original=c.crt.setOverlay;
      c.crt.setOverlay=function(pixels){globalThis.debugOverlay=pixels;return original.call(this,pixels);};
      globalThis.debugRequests=0;
      // The page's prepared worker receives no start; the test answers for it.
      const post=Worker.prototype.postMessage;
      Worker.prototype.postMessage=function(data,...rest){
        if(data?.command==='start'){globalThis.debugWorker=this;this.gameplay=data.gameplay;return;}
        if(this!==globalThis.debugWorker)return post.call(this,data,...rest);
        if(data?.command==='debug-room')debugRequests++;
      };
      document.querySelector('#start').click();
      while(!globalThis.debugWorker)await new Promise(resolve=>setTimeout(resolve,0));
      debugWorker.onmessage({data:{ready:true,gameplay:debugWorker.gameplay,save:false}});
      globalThis.debugFrame=new Uint8Array(256*224*4);
      for(let i=0;i<debugFrame.length;i+=4)debugFrame.set([24,48,72,255],i);
      debugWorker.onmessage({data:{frame:true,nmi:6000,pixels:debugFrame}});
    })()`);
      await evalJs(`new Promise((resolve,reject)=>{const end=Date.now()+15000;const check=()=>{
      if(document.querySelector('#screen').dataset.ready==='true')resolve(true);
      else if(Date.now()>end)reject(Error('Stub frame was not shown'));else setTimeout(check,25);
    };check();})`);
      assert.deepEqual(
        await evalJs(`(()=>{const b=document.querySelector('#debug-room');b.click();
        return {disabled:b.getAttribute('aria-disabled'),requests:debugRequests,
          hint:b.title.includes('only reachable')&&b.title.includes('Jake is playable')};})()`),
        { disabled: 'true', requests: 0, hint: true },
      );
      await evalJs(
        `debugWorker.onmessage({data:{frame:true,nmi:6001,pixels:debugFrame,debugRoomAvailable:true}})`,
      );
      await evalJs(`new Promise((resolve,reject)=>{const end=Date.now()+15000;const check=()=>{
        if(document.querySelector('#debug-room').getAttribute('aria-disabled')==='false')resolve(true);
        else if(Date.now()>end)reject(Error('Debug room did not become available'));else setTimeout(check,25);
      };check();})`);
      assert.deepEqual(
        await evalJs(`(()=>{const b=document.querySelector('#debug-room');
        const hint=b.title.includes('bottom centre')&&b.title.includes('Jake is playable');b.click();b.click();
        return {hint,requests:debugRequests,disabled:b.getAttribute('aria-disabled')};})()`),
        { hint: true, requests: 1, disabled: 'true' },
      );
      const results = await evalJs(`(async()=>{
      const c=document.querySelector('#screen'),status=document.querySelector('#status'),results=[];
      const source=debugFrame.slice();
      const difference=(actual,base)=>{
        let rgb=0,alpha=0;
        for(let i=0;i<actual.length;i++){
          const delta=Math.abs(actual[i]-base[i]);
          if(i%4===3)alpha=Math.max(alpha,delta);else rgb=Math.max(rgb,delta);
        }
        return {sameSize:actual.length===base.length,rgb,alpha};
      };
      for(const enabled of [false,true]){
        c.crt.setEnabled(enabled);
        // Let the canvas resize and output colour-space tag settle. The raw
        // frame and plain output stay exact; filtered float passes can round
        // this flat fixture by one RGB code when the same bytes are uploaded.
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const base=c.crt.snapshot();
        debugWorker.onmessage({data:{debugRoom:false}});
        await new Promise(resolve=>queueMicrotask(resolve));
        const refused=status.textContent.includes('only reachable')&&debugOverlay!==null;
        debugWorker.onmessage({data:{debugRoom:true}});
        await new Promise(resolve=>queueMicrotask(resolve));
        const clear=status.textContent===''&&debugOverlay===null;
        const restored=difference(c.crt.snapshot(),base);
        c.crt.draw(debugFrame);
        results.push({enabled:c.crt.enabled,refused,clear,restored,
          nextFrame:difference(c.crt.snapshot(),base),
          sourceUnchanged:c.crt.source()===debugFrame&&source.every((v,i)=>debugFrame[i]===v),
          hint:document.querySelector('#debug-room').title.includes('only reachable')});
      }
      return results;
    })()`);
      for (const result of results) {
        const { enabled, restored, nextFrame, ...state } = result;
        assert.deepEqual(state, {
          refused: true,
          clear: true,
          sourceUnchanged: true,
          hint: true,
        });
        for (const comparison of [restored, nextFrame]) {
          assert.equal(comparison.sameSize, true, JSON.stringify(result));
          assert.equal(comparison.alpha, 0, JSON.stringify(result));
          assert.ok(comparison.rgb <= (enabled ? 1 : 0), JSON.stringify(result));
        }
      }
    });
  },
);

test(
  'RGBA overlays blend over opaque frames without changing source data and clear exactly in WebGL and 2D',
  options,
  async () => {
    await withStartPage({ exe: edge, commandTimeout: 30000 }, async ({ evalJs }) => {
      const results = await evalJs(`(async()=>{
      const {createCrt}=await import('/src/crt/crt.mjs'),results=[];
      for(const fallback of [false,true]){
        const canvas=document.createElement('canvas');canvas.style.width='4px';document.body.append(canvas);
        if(fallback){const get=canvas.getContext.bind(canvas);canvas.getContext=(type,...args)=>type==='webgl2'?null:get(type,...args);}
        const crt=createCrt(canvas,{source:{width:2,height:2},monitor:null});
        const base=new Uint8Array(Array.from({length:4},()=>[20,40,60,255]).flat());
        const overlay=new Uint8Array([220,140,60,0,220,140,60,128,220,140,60,255,220,140,60,64]);
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        crt.draw(base);crt.setOverlay(overlay);
        const sample=()=>{const bytes=crt.snapshot(),out=[];for(let y=0;y<2;y++)for(let x=0;x<2;x++){
          const at=(Math.floor(y*canvas.height/2)*canvas.width+Math.floor(x*canvas.width/2))*4;out.push([...bytes.slice(at,at+4)]); }return out;};
        const blended=sample();let rejected=false;try{crt.setOverlay(new Uint8Array(4));}catch{rejected=true;}
        const unchanged=JSON.stringify(sample())===JSON.stringify(blended);
        const same=crt.source()===base&&base.every((v,i)=>v===[20,40,60,255][i%4]);
        const next=new Uint8Array(Array.from({length:4},()=>[100,120,140,255]).flat());
        crt.draw(next);const updated=sample(),rawUpdated=crt.source()===next;
        crt.setOverlay(null);const restored=sample();
        crt.destroy();canvas.remove();results.push({fallback,blended,rejected,unchanged,same,updated,rawUpdated,restored});
      }
      return results;
    })()`);
      for (const result of results) {
        assert.deepEqual(
          result.blended,
          [
            [20, 40, 60, 255],
            [120, 90, 60, 255],
            [220, 140, 60, 255],
            [70, 65, 60, 255],
          ],
          JSON.stringify(result),
        );
        assert.equal(result.same, true);
        assert.equal(result.rejected, true);
        assert.equal(result.unchanged, true);
        assert.equal(result.rawUpdated, true);
        assert.deepEqual(result.updated, [
          [100, 120, 140, 255],
          [160, 130, 100, 255],
          [220, 140, 60, 255],
          [130, 125, 120, 255],
        ]);
        assert.deepEqual(
          result.restored,
          Array.from({ length: 4 }, () => [100, 120, 140, 255]),
        );
      }
    });
  },
);
