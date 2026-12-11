import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { findEdge, withStartPage } from './browser-frame.mjs';

const edge = findEdge();
test(
  'monitor fits browser resizing with bezel, CRT and plain output independently of old zoom',
  { skip: edge ? false : 'Microsoft Edge not found', timeout: 120000 },
  async () => {
    await withStartPage({ exe: edge, commandTimeout: 30000 }, async ({ cdp, evalJs }) => {
      await evalJs("localStorage.setItem('shadowrun.window.zoom.1','2')");
      const snapshot = () =>
        evalJs(`(async()=>{
        const canvas=document.querySelector('#screen'),crt=canvas.crt;
        await document.querySelector('#pvm-bezel').decode();
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const box=canvas.getBoundingClientRect(),front=document.querySelector('#monitor').getBoundingClientRect();
        const {sourceToOutput}=await import('/src/crt/geometry.mjs');
        const {SNES_PAL_RGB}=await import('/src/crt/profiles.mjs');
        let mouseError=0;
        for(const [x,y] of [[0.5,0.5],[64.5,160.5],[255.5,223.5]]){
          const p=sourceToOutput(crt.layout,SNES_PAL_RGB,x,y);
          const source=crt.toSource(box.left+p.x*box.width,box.top+p.y*box.height);
          mouseError=Math.max(mouseError,Math.abs(source.x-x),Math.abs(source.y-y));
        }
        const menu=document.querySelector('#menu-toggle'),m=menu.getBoundingClientRect();
        return {width:front.width,height:front.height,left:front.left,top:front.top,
          view:[innerWidth,innerHeight],aspect:document.querySelector('#monitor').dataset.bezel==='on'?1162/920:crt.layout.aspect,
          mouseError,device:[canvas.width,canvas.height],canvas:[box.width,box.height],dpr:devicePixelRatio,
          scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],
          menu:menu.contains(document.elementFromPoint(m.left+m.width/2,m.top+m.height/2)),
          zoom:!!document.querySelector('#window-zoom')};
      })()`);
      function check(actual) {
        const width = Math.min(actual.view[0], actual.view[1] * actual.aspect);
        assert.ok(Math.abs(actual.width - width) < 0.1, JSON.stringify(actual));
        assert.ok(Math.abs(actual.height - width / actual.aspect) < 0.1, JSON.stringify(actual));
        assert.ok(Math.abs(actual.left - (actual.view[0] - actual.width) / 2) < 0.1);
        assert.ok(Math.abs(actual.top - (actual.view[1] - actual.height) / 2) < 0.1);
        assert.ok(actual.mouseError < 1e-6, JSON.stringify(actual));
        assert.ok(actual.menu, 'Options remains clickable');
        assert.equal(actual.zoom, false);
        assert.ok(
          actual.scroll[0] <= actual.view[0] && actual.scroll[1] <= actual.view[1],
          'no scrolling needed',
        );
        for (let axis = 0; axis < 2; axis++)
          assert.ok(Math.abs(actual.device[axis] - actual.canvas[axis] * actual.dpr) <= 1);
      }
      for (const [width, height] of [
        [1440, 900],
        [400, 600],
        [1200, 400],
      ]) {
        await cdp.call('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        });
        check(await snapshot());
        await evalJs("document.querySelector('#bezel').click()");
        check(await snapshot());
        await evalJs("document.querySelector('#crt').click()");
        check(await snapshot());
        await evalJs(
          "document.querySelector('#crt').click();document.querySelector('#bezel').click()",
        );
      }
      await cdp.call('Runtime.evaluate', {
        expression: "document.querySelector('#fullscreen').click()",
        userGesture: true,
      });
      await evalJs('new Promise(resolve=>setTimeout(resolve,500))');
      assert.equal(await evalJs('document.fullscreenElement?.id'), 'frame');
      check(await snapshot());
      await evalJs('document.exitFullscreen()');
      check(await snapshot());
    });
  },
);

test(
  'the photographic bezel follows CRT, preserves input geometry, persists its preference and fits fullscreen',
  { skip: edge ? false : 'Microsoft Edge not found', timeout: 120000 },
  async () => {
    await withStartPage({ exe: edge, commandTimeout: 30000 }, async ({ cdp, evalJs, logDir }) => {
      const shown = await evalJs(`(async()=>{
      const canvas=document.querySelector('#screen'),crt=canvas.crt,image=document.querySelector('#pvm-bezel');
      await image.decode();
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if(!crt.available)throw Error('Float-target CRT required for bezel test');
      const pixels=new Uint8ClampedArray(256*224*4);
      for(let y=0;y<224;y++)for(let x=0;x<256;x++)pixels.set([x,y,(x+y)&255,255],(y*256+x)*4);
      crt.setOverlay(null);crt.draw(pixels);
      const screen=canvas.getBoundingClientRect(),surface=document.querySelector('#monitor').getBoundingClientRect();
      const art=image.getBoundingClientRect();
      const {sourceToOutput,outputToSource}=await import('/src/crt/geometry.mjs');
      const {SNES_PAL_RGB}=await import('/src/crt/profiles.mjs');
      const p=crt.layout.bounds??crt.layout.picture,mask=document.createElement('canvas');mask.width=image.naturalWidth;mask.height=image.naturalHeight;
      const context=mask.getContext('2d');context.drawImage(image,0,0);const alpha=context.getImageData(0,0,mask.width,mask.height).data;
      const at=(x,y)=>alpha[(Math.floor(y)*mask.width+Math.floor(x))*4+3];
      let maxMouseError=0,maxPictureAlpha=0;
      for(const sx of [0.5,64.5,128.5,255.5])for(const sy of [0.5,80.5,160.5,223.5]){
        const projected=sourceToOutput(crt.layout,SNES_PAL_RGB,sx,sy);
        const x=screen.left+projected.x*screen.width,y=screen.top+projected.y*screen.height;
        const source=crt.toSource(x,y);maxMouseError=Math.max(maxMouseError,Math.abs(source.x-sx),Math.abs(source.y-sy));
        maxPictureAlpha=Math.max(maxPictureAlpha,at((x-art.left)/art.width*mask.width,(y-art.top)/art.height*mask.height));
      }
      const firstX=Math.ceil((screen.left+p.x*screen.width-art.left)/art.width*mask.width);
      const lastX=Math.floor((screen.left+(p.x+p.width)*screen.width-art.left)/art.width*mask.width);
      const firstY=Math.ceil((screen.top+p.y*screen.height-art.top)/art.height*mask.height);
      const lastY=Math.floor((screen.top+(p.y+p.height)*screen.height-art.top)/art.height*mask.height);
      // The curved picture does not occupy the corners of its enclosing box.
      // Check every matte pixel whose centre actually projects into the source.
      for(let y=firstY;y<=lastY;y++)for(let x=firstX;x<=lastX;x++){
        const u=(art.left+(x+0.5)/mask.width*art.width-screen.left)/screen.width;
        const v=(art.top+(y+0.5)/mask.height*art.height-screen.top)/screen.height;
        const source=outputToSource(crt.layout,SNES_PAL_RGB,u,v);
        if(source.x>=0&&source.x<=256&&source.y>=0&&source.y<=224)maxPictureAlpha=Math.max(maxPictureAlpha,at(x,y));
      }
      const middleY=Math.floor(mask.height*0.4825),middleX=Math.floor(mask.width/2);
      let holeLeft=middleX,holeRight=middleX;
      while(holeLeft>0&&at(holeLeft-1,middleY)<16)holeLeft--;
      while(holeRight+1<mask.width&&at(holeRight+1,middleY)<16)holeRight++;
      let holeTop=middleY,holeBottom=middleY;
      while(holeTop>0&&at(middleX,holeTop-1)<16)holeTop--;
      while(holeBottom+1<mask.height&&at(middleX,holeBottom+1)<16)holeBottom++;
      // The factory-raster picture fills the opening along its limiting axis.
      const g=crt.layout.reference,toArtX=u=>(screen.left+u*screen.width-art.left)/art.width*mask.width,toArtY=v=>(screen.top+v*screen.height-art.top)/art.height*mask.height;
      const openingCoverage=Math.max((toArtX(g.x+g.width)-toArtX(g.x))/(holeRight-holeLeft+1),(toArtY(g.y+g.height)-toArtY(g.y))/(holeBottom-holeTop+1));
      const pictureHit=document.elementFromPoint(screen.left+screen.width/2,screen.top+screen.height/2)===canvas;
      // Canvas edge points that lie under the opaque cabinet must not take clicks.
      // With the surround fitted to the screen, edges may all lie inside the opening.
      const edges=[[screen.left+screen.width/2,screen.top+1],[screen.left+1,screen.top+screen.height/2],[screen.right-1,screen.top+screen.height/2]]
        .filter(([x,y])=>at((x-art.left)/art.width*mask.width,(y-art.top)/art.height*mask.height)>=250);
      const cabinetHit=edges.some(([x,y])=>document.elementFromPoint(x,y)===canvas);
      const baseline={visible:document.querySelector('#monitor').dataset.bezel,pressed:document.querySelector('#bezel').getAttribute('aria-pressed'),
        pointer:getComputedStyle(image).pointerEvents,ratio:screen.width/screen.height,maxMouseError,maxPictureAlpha,openingCoverage,pictureHit,cabinetHit,
        frontAspect:surface.width/surface.height,imageAspect:art.width/art.height,
        cleared:[at(600,80),at(600,1140),at(145,600),at(1110,600),at(627,959)],
        alpha:[at(0,0),at(mask.width/2,mask.height/2),at(mask.width/2,mask.height*0.15)]};
      // Top-minus-bottom margins inside the curved hole at the picture's corner
      // and centre columns (artwork pixels): equal at the corners.
      baseline.asymmetry=[2,128,254].map(sx=>{
        const top=sourceToOutput(crt.layout,SNES_PAL_RGB,sx,0),bottom=sourceToOutput(crt.layout,SNES_PAL_RGB,sx,224);
        const column=Math.round(toArtX(top.x));let holeTop=Math.floor(toArtY(top.y)),holeBottom=Math.ceil(toArtY(bottom.y));
        while(holeTop>0&&at(column,holeTop-1)<16)holeTop--;while(holeBottom+1<mask.height&&at(column,holeBottom+1)<16)holeBottom++;
        return (toArtY(top.y)-holeTop)-(holeBottom+1-toArtY(bottom.y));});
      // H.SIZE/V.SIZE move the picture inside the fixed surround, never the zoom.
      const monitor=document.querySelector('#monitor'),fit=()=>['--bezel-canvas-width','--bezel-canvas-x','--bezel-canvas-y'].map(name=>monitor.style.getPropertyValue(name));
      const fitted=fit();
      for(const id of ['#crt-horizontal-size','#crt-vertical-size']){const slider=document.querySelector(id);slider.value=slider.max;slider.dispatchEvent(new Event('input',{bubbles:true}));}
      baseline.fixedSurround=JSON.stringify(fit())===JSON.stringify(fitted);const b=crt.layout.bounds;
      baseline.reach=[(toArtX(b.x+b.width)-toArtX(b.x))/(holeRight-holeLeft+1),(toArtY(b.y+b.height)-toArtY(b.y))/(holeBottom-holeTop+1)];
      document.querySelector('#crt-reset').click();
      document.querySelector('#bezel').click();
      const off={visible:document.querySelector('#monitor').dataset.bezel,stored:localStorage.getItem('shadowrun.crt.bezel.1')};
      window.bezelBeforeReload=true;
      return {baseline,off};})()`);
      assert.equal(shown.baseline.visible, 'on');
      assert.equal(shown.baseline.pressed, 'true');
      assert.equal(shown.baseline.pointer, 'none');
      const [left, centre, right] = shown.baseline.asymmetry,
        margins = 'margins: ' + JSON.stringify(shown.baseline.asymmetry);
      assert.ok(Math.abs(left) <= 2 && Math.abs(right) <= 2, 'equal corner ' + margins);
      // The lower lip curves 22 pixels deeper at the centre than at the corners.
      assert.ok(centre <= -15 && centre >= -20, 'centre ' + margins);
      assert.equal(
        shown.baseline.fixedSurround,
        true,
        'deflection controls keep the surround fixed',
      );
      // At the slider ends the picture reaches the opening on both axes, but no further.
      // Height stops at the lower lip's corners (947), above its centre (969).
      for (const reach of shown.baseline.reach)
        assert.ok(
          reach > 0.93 && reach <= 1,
          'largest sizes reach the opening: ' + shown.baseline.reach,
        );
      assert.equal(shown.baseline.pictureHit, true, 'the picture receives pointer input');
      assert.equal(
        shown.baseline.cabinetHit,
        false,
        'the canvas padding under the cabinet cannot receive clicks',
      );
      assert.ok(Math.abs(shown.baseline.ratio - 4 / 3) < 0.0001);
      assert.ok(
        Math.abs(shown.baseline.frontAspect - 1162 / 920) < 0.0001,
        'tight front view retains its original proportions',
      );
      assert.ok(
        Math.abs(shown.baseline.imageAspect - 1) < 0.0001,
        'the square source artwork is never stretched',
      );
      assert.ok(
        shown.baseline.cleared.every((alpha) => alpha <= 1),
        'the lid, control deck and inner grey strips are clear to the existing one-alpha-unit matte tolerance',
      );
      assert.ok(shown.baseline.maxMouseError < 1e-6, JSON.stringify(shown.baseline));
      // The generated matte has one-alpha-unit fringes near the glass edge.
      // Permit that <0.4% opacity, while rejecting cabinet coverage or cropping.
      assert.ok(
        shown.baseline.maxPictureAlpha <= 1,
        'the complete active picture remains visible through the opening: ' +
          JSON.stringify(shown.baseline),
      );
      assert.ok(
        shown.baseline.openingCoverage > 0.97 && shown.baseline.openingCoverage < 1,
        'the active game picture nearly fills the photographic opening: ' +
          shown.baseline.openingCoverage,
      );
      assert.deepEqual(shown.baseline.alpha.slice(0, 2), [0, 0]);
      assert.ok(shown.baseline.alpha[2] > 240, 'the cabinet stays opaque');
      assert.deepEqual(shown.off, { visible: 'off', stored: 'off' });

      await cdp.call('Page.reload');
      let reloaded = false;
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        try {
          reloaded = await evalJs(
            `!window.bezelBeforeReload&&!!document.querySelector('#screen')?.crt&&document.querySelector('#pvm-bezel')?.complete`,
          );
        } catch (error) {
          if (!/context|navigat/i.test(error.message)) throw error;
        }
        if (reloaded) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.ok(reloaded, 'the bezel preference page reloaded');
      const toggled = await evalJs(`(async()=>{
      const surface=document.querySelector('#monitor'),button=document.querySelector('#bezel');
      const restored={visible:surface.dataset.bezel,pressed:button.getAttribute('aria-pressed')};
      button.click();
      dispatchEvent(new KeyboardEvent('keydown',{code:'F9'}));
      const crtOff={visible:surface.dataset.bezel,disabled:button.disabled,pressed:button.getAttribute('aria-pressed')};
      dispatchEvent(new KeyboardEvent('keydown',{code:'F9'}));
      const crtOn={visible:surface.dataset.bezel,disabled:button.disabled,stored:localStorage.getItem('shadowrun.crt.bezel.1')};
      const image=document.querySelector('#pvm-bezel'),original=image.src;
      image.src='/assets/missing-bezel.png';await new Promise(resolve=>image.addEventListener('error',resolve,{once:true}));
      const failed={visible:surface.dataset.bezel,crt:document.querySelector('#screen').crt.available,disabled:button.disabled};
      image.src=original;await image.decode();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const {createBezel}=await import('/src/browser/bezel.mjs');
      const detached=document.createElement('div'),control=document.createElement('button'),copy=new Image();copy.src=original;await copy.decode();
      const unavailable=createBezel(detached,copy,control);unavailable.sync({available:false,enabled:false});
      return {restored,crtOff,crtOn,failed,unavailable:{visible:detached.dataset.bezel,hidden:control.hidden}};})()`);
      assert.deepEqual(toggled.restored, { visible: 'off', pressed: 'false' });
      assert.deepEqual(toggled.crtOff, { visible: 'off', disabled: true, pressed: 'true' });
      assert.deepEqual(toggled.crtOn, { visible: 'on', disabled: false, stored: 'on' });
      assert.deepEqual(toggled.failed, { visible: 'off', crt: true, disabled: true });
      assert.deepEqual(toggled.unavailable, { visible: 'off', hidden: true });

      // Without the bezel the picture takes the largest sizes and the size sliders are
      // fixed; the chosen sizes return with the bezel. The heading greys out with the
      // controls when the CRT picture is off (user, 2026-12-03).
      const sizing = await evalJs(`(async()=>{
      const crt=document.querySelector('#screen').crt,button=document.querySelector('#bezel'),
        heading=document.querySelector('#crt-settings h3'),
        height=document.querySelector('#crt-vertical-size'),width=document.querySelector('#crt-horizontal-size');
      const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
      height.value=height.min;height.dispatchEvent(new Event('input',{bubbles:true}));
      const chosen=crt.controls.verticalSize;
      button.click();await settle();
      const off={height:crt.controls.verticalSize,width:crt.controls.horizontalSize,
        largest:[crt.limits.verticalSize[1],crt.limits.horizontalSize[1]],
        disabled:[height.disabled,width.disabled],marked:height.closest('label').hasAttribute('data-disabled')};
      button.click();await settle();
      const on={height:crt.controls.verticalSize,disabled:height.disabled,
        stored:JSON.parse(localStorage.getItem('shadowrun.crt.controls.1')).verticalSize};
      dispatchEvent(new KeyboardEvent('keydown',{code:'F9'}));
      const crtOff=heading.hasAttribute('data-disabled');
      dispatchEvent(new KeyboardEvent('keydown',{code:'F9'}));
      const crtOn=heading.hasAttribute('data-disabled');
      document.querySelector('#crt-reset').click();
      return {chosen,off,on,crtOff,crtOn};})()`);
      assert.deepEqual([sizing.off.height, sizing.off.width], sizing.off.largest);
      assert.deepEqual(sizing.off.disabled, [true, true]);
      assert.equal(sizing.off.marked, true);
      assert.ok(sizing.chosen < sizing.off.largest[0], JSON.stringify(sizing));
      assert.deepEqual(sizing.on, {
        height: sizing.chosen,
        disabled: false,
        stored: sizing.chosen,
      });
      assert.equal(sizing.crtOff, true);
      assert.equal(sizing.crtOn, false);

      await cdp.call('Runtime.evaluate', {
        expression: "document.querySelector('#fullscreen').click()",
        userGesture: true,
      });
      const full = await evalJs(`new Promise(resolve=>setTimeout(()=>{
      const canvas=document.querySelector('#screen'),surface=document.querySelector('#monitor').getBoundingClientRect(),box=canvas.getBoundingClientRect();
      const screen=canvas.crt.toSource(box.left+box.width/2,box.top+box.height/2);
      const aspect=1162/920;
      resolve({full:document.fullscreenElement?.id,width:surface.width,height:surface.height,limit:Math.min(innerWidth/aspect,innerHeight),
        canvasRatio:box.width/box.height,canvasHeight:box.height,picture:screen});},500))`);
      assert.equal(full.full, 'frame');
      assert.ok(
        Math.abs(full.width - (full.limit * 1162) / 920) < 0.1,
        'the front fills the limiting viewport dimension',
      );
      assert.ok(Math.abs(full.height - full.limit) < 0.1);
      assert.ok(Math.abs(full.canvasRatio - 4 / 3) < 0.0001);
      assert.ok(full.canvasHeight < full.limit, 'the complete cabinet has its own space');
      assert.ok(Math.abs(full.picture.x - 128) < 1e-6 && Math.abs(full.picture.y - 112) < 1e-6);
      const pixels = await evalJs(
        `(()=>{const c=document.querySelector('#screen'),p=new Uint8ClampedArray(256*224*4);for(let y=0;y<224;y++)for(let x=0;x<256;x++)p.set([x,y,(x+y)&255,255],(y*256+x)*4);c.crt.setOverlay(null);c.crt.draw(p);return true;})()`,
      );
      assert.equal(pixels, true);
      const shot = await cdp.call('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: false,
      });
      await writeFile(join(logDir, 'bezel-fullscreen.png'), Buffer.from(shot.data, 'base64'));
      await evalJs(
        `dispatchEvent(new KeyboardEvent('keydown',{code:'F9'}));new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`,
      );
      const plain = await evalJs(
        `(()=>{const c=document.querySelector('#screen');return {visible:document.querySelector('#monitor').dataset.bezel,height:c.clientHeight,screen:innerHeight,ratio:c.getBoundingClientRect().width/c.getBoundingClientRect().height};})()`,
      );
      assert.equal(plain.visible, 'off');
      assert.equal(plain.height, plain.screen);
      assert.ok(Math.abs(plain.ratio - 256 / 224) < 0.0001);
      console.log(JSON.stringify({ baseline: shown.baseline, fullscreen: full, logDir }));
    });
  },
);
