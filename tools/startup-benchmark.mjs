// Read-only startup measurements in hardware-rendered Edge. --network adds
// a 100 ms RTT / 10 Mbit/s scenario; --url measures a hosted version.
import { withStartPage } from './browser-frame.mjs';
const RESOURCE_BUFFER = 2000;
const READY_TIMEOUT_MS = 90000,
  POLL_MS = 50;
const NETWORK_LATENCY_MS = 100,
  NETWORK_BYTES_PER_SECOND = 1250000;
const COMMAND_TIMEOUT_MS = 120000;
const TOP_CPU_ENTRIES = 12,
  MICROSECONDS_PER_MILLISECOND = 1000;
const PATH_COMPONENTS = 2;
const options = process.argv.slice(2);
const urlIndex = options.indexOf('--url');
const remoteUrl = urlIndex < 0 ? null : options[urlIndex + 1];
if (urlIndex >= 0 && !remoteUrl) throw Error('--url requires a URL');
const modes = options.includes('--network')
  ? ['local-1', 'local-2', 'network']
  : ['local-1', 'local-2'];
const script = `{
  performance.setResourceTimingBufferSize(${RESOURCE_BUFFER});
  globalThis.bootProfile={frames:[],longTasks:[],marks:{},parseMs:0};
  const p=bootProfile;
  new PerformanceObserver(list=>{for(const e of list.getEntries())p.longTasks.push({start:e.startTime,duration:e.duration})}).observe({type:'longtask',buffered:true});
  const originalParse=JSON.parse;JSON.parse=function(...args){const start=performance.now();try{return originalParse(...args)}finally{p.parseMs+=performance.now()-start}};
  const context=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(...args){const c=context.apply(this,args);
    if(this.id==='loading-animation'&&c&&args[0]==='webgl'){
      const draw=c.drawArrays;c.drawArrays=function(...args){p.marks.firstConsoleDraw=performance.now();c.drawArrays=draw;return draw.apply(this,args)};
    }
    return c;
  };
  let controller;Object.defineProperty(window,'loadingScreen',{configurable:true,get(){return controller},set(v){
    controller=v;const ready=v.ready;v.ready=function(...args){p.marks.contentReady=performance.now();return ready.apply(this,args)};
  }});
  let last=0;function frame(now){if(last)p.frames.push({at:now,ms:now-last});last=now;
    const phase=document.querySelector('#loading-animation')?.dataset.phase;
    if(phase&&!p.marks[phase])p.marks[phase]=now;
    if(document.querySelector('#screen')?.dataset.stage==='data'){p.marks.interactive=now;return}
    requestAnimationFrame(frame);
  }requestAnimationFrame(frame);
}`;
await withStartPage(
  { duringLoading: true, commandTimeout: COMMAND_TIMEOUT_MS },
  async ({ cdp, evalJs }) => {
    await cdp.call('Network.enable');
    await cdp.call('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.call('Page.addScriptToEvaluateOnNewDocument', { source: script });
    for (const mode of modes) {
      await cdp.call('Network.emulateNetworkConditions', {
        offline: false,
        latency: mode === 'network' ? NETWORK_LATENCY_MS : 0,
        downloadThroughput: mode === 'network' ? NETWORK_BYTES_PER_SECOND : -1,
        uploadThroughput: -1,
      });
      await cdp.call('Profiler.enable');
      await cdp.call('Profiler.start');
      if (remoteUrl) await cdp.call('Page.navigate', { url: remoteUrl });
      else await cdp.call('Page.reload', { ignoreCache: true });
      await evalJs(`new Promise((resolve,reject)=>{const end=Date.now()+${READY_TIMEOUT_MS};const poll=()=>{
      if(globalThis.bootProfile?.marks.interactive)resolve(true);
      else if(Date.now()>end)reject(Error('Startup timed out'));else setTimeout(poll,${POLL_MS});
    };poll();})`);
      const { profile } = await cdp.call('Profiler.stop');
      const summary = await evalJs(`(()=>{
      const p=bootProfile;const values=p.frames.filter(f=>f.at<=(p.marks.finished??p.marks.interactive)).map(f=>f.ms).sort((a,b)=>a-b);
      const resources=performance.getEntriesByType('resource');
      return {...p,frames:undefined,frame:{count:values.length,p50:values[Math.floor(values.length*.5)],p95:values[Math.floor(values.length*.95)],max:Math.max(...values),over50:values.filter(x=>x>50).length},
        paint:performance.getEntriesByType('paint').map(p=>({name:p.name,ms:p.startTime})),
        resources:{count:resources.length,bytes:resources.reduce((sum,r)=>sum+r.encodedBodySize,0),
          assets:resources.filter(r=>r.name.includes('/assets/')).length,
          last:resources.filter(r=>r.name.includes('/assets/')).sort((a,b)=>b.responseEnd-a.responseEnd).slice(0,5).map(r=>({name:r.name.split('/').pop(),start:r.startTime,end:r.responseEnd}))}};
    })()`);
      const byId = new Map(profile.nodes.map((n) => [n.id, n]));
      const counts = new Map();
      for (let i = 0; i < profile.samples.length; i++) {
        const n = byId.get(profile.samples[i]);
        const key =
          (n.callFrame.url.split('/').slice(-PATH_COMPONENTS).join('/') || 'runtime') +
          ' ' +
          n.callFrame.functionName;
        counts.set(
          key,
          (counts.get(key) || 0) + (profile.timeDeltas?.[i] ?? MICROSECONDS_PER_MILLISECOND),
        );
      }
      const top = [...counts]
        .sort((a, b) => b[1] - a[1])
        .slice(0, TOP_CPU_ENTRIES)
        .map(([name, us]) => ({ name, ms: Math.round(us / MICROSECONDS_PER_MILLISECOND) }));
      const row = { mode, ...summary, cpu: top };
      console.log(JSON.stringify(row));
    }
  },
);
