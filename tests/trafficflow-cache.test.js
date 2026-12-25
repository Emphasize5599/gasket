// Persistent Google forecast cache: answers survive a restart (new TrafficFlow over the same storage), the larger index keeps
// earlier routes rather than evicting them during a large departure-window scan, the hot layer stays bounded, and one timezone lookup is shared.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=path.join(__dirname,'..','assets','web');
function load(store,at,speed=50,hold){
  const clock=()=>at==null?Date.now():at;class Clock extends Date{static now(){return clock();}}
  const listeners={},ctx={console,Intl,Date:Clock,Math,JSON,Promise,setTimeout,clearTimeout,setInterval,clearInterval,Map,Set,WeakMap,Error,Number,String,Array,Object,BigInt};
  ctx.window=ctx;ctx.root=ctx;ctx.document={hidden:false};ctx.addEventListener=(n,f)=>{(listeners[n]=listeners[n]||[]).push(f);};ctx.dispatch=n=>(listeners[n]||[]).forEach(f=>f({}));
  vm.createContext(ctx);['trip.js','trafficpolicy.js','traffic.js','googletraffic.js','trafficcache.js','restaccess.js','trafficflow.js'].forEach(f=>vm.runInContext(fs.readFileSync(path.join(web,f),'utf8'),ctx,{filename:f}));
  // This suite tests cache identity and reuse, not elapsed pacing; the limiter has separate fake-clock coverage.
  const limiter=ctx.RestAccess.limiter;ctx.RestAccess.limiter=o=>limiter({...o,intervalMs:0});
  ctx.WorkerSettings={trafficCount:()=>4};
  const calls={google:0,zone:0,cacheReads:0,queries:[]};
  const KV={get:(ns,k,ttl)=>{if(k.startsWith('google-slot|'))calls.cacheReads++;const r=store.get(ns+'|'+k);return r&&(!ttl||clock()-r.t<ttl)?r:null;},put:(ns,k,v)=>store.set(ns+'|'+k,{v,t:clock()})};
  const A={KV,S:{trip:{trafficForecast:true,trafficPreset:'weekend',avoid:{}},googleTraffic:true},esc:String,showSiteCheck(){throw Error('no check expected');}};
  async function call(name,q){
    if(name==='fetchJson'){calls.zone++;await new Promise(r=>setTimeout(r,5));const n=new URL(q).searchParams.get('latitude').split(',').length;return {body:JSON.stringify(n>1?Array.from({length:n},()=>({timezone:'America/Chicago'})):{timezone:'America/Chicago'})};}
    if(name!=='fetchGoogleTraffic')throw Error('unexpected '+name);calls.google++;calls.queries.push(q);if(hold)await hold;
    const m=[...q.matchAll(/!3m2!3d(-?[\d.]+)!4d(-?[\d.]+)/g)],a={lat:+m[0][1],lng:+m[0][2]},b={lat:+m[1][1],lng:+m[1][2]},meters=ctx.Trip.hav(a,b)*1609.344,seconds=meters/1609.344/speed*3600,clock=+(/!3j(\d+)/.exec(q)[1]),r=[],root=[];
    r[0]=[];r[0][1]='Generic road';r[0][2]=[meters];r[0][10]=[[seconds],null,3,null,[seconds*.9,seconds*1.2]];r[3]=[[[0,0],[meters,seconds]]];root[1]=[r];
    root[7]=[[[Math.round(a.lat*1e7),Math.round((b.lat-a.lat)*1e7)],[Math.round(a.lng*1e7),Math.round((b.lng-a.lng)*1e7)]]];root[11]='!8j'+clock+'!3e0';return {body:JSON.stringify([root])};
  }
  const flow=ctx.TrafficFlow.init(A,call,{invalidate(){}});return {flow,calls,ctx,settings:A.S,KV,A};
}
(async()=>{
  const store=new Map(),T=require('../assets/web/trip.js'),pts=[{lat:34.01,lng:-92.01},{lat:34.06,lng:-92.01}],mi=T.hav(pts[0],pts[1]);
  const m=T.buildRoute({distanceMeters:mi*1609.344,duration:'300s',polyline:{encodedPolyline:T.encodePolyline(pts)},legs:[]},{city:30,hwy:40,comb:35});
  const t0=Date.UTC(2027,0,4,15); // a span with no daylight-saving change
  let x=load(store);const first=await Promise.all([x.flow.forecast(m,t0),x.flow.forecast(m,t0+600000)]);assert(first.every(p=>p.coverage>.99));assert.equal(x.calls.zone,1,'concurrent forecasts share one timezone lookup');
  const g1=x.calls.google;await x.flow.forecast(m,t0);assert.equal(x.calls.google,g1,'same departure reuses the answer');
  await new Promise(r=>setTimeout(r,350));assert(store.get('traffic|google-index').v.length>=2,'index written after a short delay');
  x=load(store);await x.flow.forecast(m,t0);assert.equal(x.calls.google,0,'a restart reuses stored forecasts');assert.equal(x.calls.zone,0,'and the stored timezone');
  for(let i=2;i<1030;i++)await x.flow.forecast(m,t0+i*600000);x.ctx.dispatch('pagehide');
  const index=store.get('traffic|google-index').v;assert.equal(index.length,1030,'more than 1,024 forecasts survive a large window scan');assert.equal(new Set(index.map(e=>e.slot)).size,1030,'all slots are distinct');
  assert(![...store.keys()].some(k=>/google-slot\|(\d+)$/.test(k)&&+/google-slot\|(\d+)$/.exec(k)[1]>=8192),'no slot beyond the cap');
  const g2=x.calls.google;await x.flow.forecast(m,t0);assert.equal(x.calls.google,g2,'earlier routes still reuse stored forecasts');
  x=load(store);await x.flow.forecast(m,t0+1029*600000);assert.equal(x.calls.google,0,'the newest survive a restart');
  // Future forecasts last across days, but tighten as departure approaches.
  const days=new Map(),D=86400000,H=3600000,depart=Date.UTC(2027,1,8,15),initial=depart-10*D;
  let y=load(days,initial);await y.flow.forecast(m,depart);y.ctx.dispatch('pagehide');
  y=load(days,initial+2*D);const reused=await y.flow.forecast(m,depart);assert(reused.cachedPieces>0&&reused.fetchedPieces===0);assert.equal(y.calls.google,0,'two-day-old distant-future forecast remains reusable');
  const raw={description:'same roads'},second=T.restoreModel(Object.assign({},m,{cityGpm:1/15,hwyGpm:1/20}));const a=await y.flow.prepare(raw,m,depart),b=await y.flow.prepare(raw,second,depart);assert.equal(y.calls.google,0,'different vehicle/energy setup needs no new traffic read');assert.equal(a.durationSec,b.durationSec);assert(b.segs[0].gpm>a.segs[0].gpm,'energy is recalculated from current vehicle, not cached fuel use');
  const isolated=new Map([...days].map(([k,v])=>[k,JSON.parse(JSON.stringify(v))]));let short=load(isolated,initial+2*D);short.settings.trip.trafficPreset='commute';await short.flow.forecast(m,depart);assert(short.calls.google>0,'commute retention is honored');short.ctx.dispatch('pagehide');
  y.settings.trip.avoid={tolls:true};await y.flow.forecast(m,depart);assert(y.calls.google>0,'changed avoid settings do not borrow incompatible shared observations');y.ctx.dispatch('pagehide');
  y=load(days,initial+8*D);await y.flow.forecast(m,depart);assert(y.calls.google>0,'future forecast refreshes after seven days');y.ctx.dispatch('pagehide');
  y=load(days,depart-12*H);await y.flow.forecast(m,depart);assert.equal(y.calls.google,0,'weekend retention does not shorten as departure approaches');y.ctx.dispatch('pagehide');
  y=load(days,depart-30*60000);await y.flow.forecast(m,depart);assert.equal(y.calls.google,0,'near-term pieces retain the same weekend policy');y.ctx.dispatch('pagehide');
  y=load(days,depart-25*60000);await y.flow.forecast(m,depart);assert.equal(y.calls.google,0,'the same planning snapshot is reused');
  await y.flow.forecast(m,depart+600000);assert(y.calls.google>0,'different planned time cannot borrow another hour/date');y.ctx.dispatch('pagehide');
  {// the status total is the caller's queue (time-window screening), not a count that grows as routes start
   const q=load(new Map());const texts=[];q.ctx.Tasks={upsert:(id,o)=>{if(id==='traffic-work')texts.push(o.text);},begin:()=>()=>{}};const raw=i=>({description:'Route '+i,polyline:{encodedPolyline:T.encodePolyline(pts)}});
   const t0=Date.UTC(2027,1,1,15),jobs=[];for(let i=0;i<4;i++)jobs.push(q.flow.prepare(raw(i),m,t0+i*3600000,{queue:{index:i,total:10},label:'Route '+i}));await Promise.all(jobs);
   const totals=texts.map(t=>+(/ \/ (\d+) routes checked/.exec(t)||[])[1]).filter(Number.isFinite);assert(totals.length&&totals.every(n=>n===10),'every status names the queue total of 10: '+totals.join(','));}
  {// New stop/leg boundaries can require several old profiles, with only an expired/missing middle fetched again.
   const origin=Date.UTC(2027,0,4,12),when=origin+86400000,ps=[{lat:34.01,lng:-92.01},{lat:34.31,lng:-92.01}],distance=T.hav(ps[0],ps[1]);
   const whole=T.buildRoute({distanceMeters:distance*1609.344,duration:'1500s',polyline:{encodedPolyline:T.encodePolyline(ps)},legs:[]},{city:30,hwy:40,comb:35});
   const split=T.restoreModel({...whole,legEnds:[distance/3,distance*2/3,distance]}),data=new Map();let a=load(data,origin);
   const original=await a.flow.forecast(split,when);a.ctx.dispatch('pagehide');assert.equal(a.calls.google,3);
   let b=load(data,origin+3*3600000);const joined=await b.flow.forecast(whole,when);b.ctx.dispatch('pagehide');
   assert.equal(b.calls.google,0,'all three persisted sections join after a restart and window/leg changes');assert.equal(joined.cachedSections,3);assert.equal(joined.fetchedSections,0);assert(Math.abs(joined.seconds-original.seconds)<.05);assert.equal(joined.at,origin,'stitching does not renew forecast age');
   const notices=[],logs=[];b.ctx.Tasks={upsert:(_id,o)=>notices.push(o.text),begin:()=>()=>{}};b.ctx.FLog={debug:(_a,_m,d)=>logs.push(d),info:(_a,_m,d)=>logs.push(d),warn(){}};
   await b.flow.prepare({description:'Reassembled roads'},whole,when);assert.equal(notices.length,0,'completed analysis reuse starts no traffic work task');assert(logs.some(d=>d.cachedSections===3&&d.fetchedSections===0),'logs report actual reused/new sections');b.ctx.dispatch('pagehide');
   const missing=new Map([...data].filter(([k])=>!/^traffic\|analysis-/.test(k)).map(([k,v])=>[k,JSON.parse(JSON.stringify(v))])),index=missing.get('traffic|google-index').v;
   const mid=index.slice().sort((a,b)=>a.start-b.start)[1];assert(mid,'middle section indexed');
   missing.delete('traffic|google-slot|'+mid.slot);missing.get('traffic|google-index').v=index.filter(e=>e!==mid);
   const delayed=new Map([...missing].map(([k,v])=>[k,JSON.parse(JSON.stringify(v))]));
   b=load(missing,origin+4*3600000);const partial=await b.flow.forecast(whole,when);b.ctx.dispatch('pagehide');
   assert.equal(b.calls.google,1,'only the missing middle section is requested');assert.equal(partial.cachedSections,2);assert.equal(partial.fetchedSections,1);assert(Math.abs(partial.seconds-original.seconds)<.05);
   const requested=[...b.calls.queries[0].matchAll(/!3m2!3d(-?[\d.]+)!4d(-?[\d.]+)/g)];assert(Math.abs(+requested[0][1]-whole.pointAt(distance/3).lat)<.00002);assert(Math.abs(+requested[1][1]-whole.pointAt(distance*2/3).lat)<.00002,'request stops where stored traffic resumes');
   b=load(delayed,origin+4*3600000,25);const slower=await b.flow.forecast(whole,when);b.ctx.dispatch('pagehide');assert.equal(b.calls.google,2,'a slower new middle invalidates the old tail arrival time');assert.equal(slower.cachedSections,1);assert.equal(slower.fetchedSections,2);
   const expired=new Map([...data].filter(([k])=>!/^traffic\|analysis-/.test(k)).map(([k,v])=>[k,JSON.parse(JSON.stringify(v))])),slot=expired.get('traffic|google-slot|'+mid.slot);slot.v.profile.at=origin-8*86400000;expired.get('traffic|google-index').v.find(e=>e.slot===mid.slot).observedAt=slot.v.profile.at;
   b=load(expired,origin+4*3600000);await b.flow.forecast(whole,when);b.ctx.dispatch('pagehide');assert.equal(b.calls.google,1,'only an expired section is refreshed');
   b=load(data,origin+4*3600000);await b.flow.forecast(whole,when+3600000);b.ctx.dispatch('pagehide');assert(b.calls.google>0,'another hour is not silently served the old forecast');
   b=load(data,origin+4*3600000);await b.flow.forecast(whole,when,{force:true});b.ctx.dispatch('pagehide');assert(b.calls.google>0,'explicit refresh still bypasses all stored sections');
  }
  {// Four newer incompatible legacy observations used to hide a valid older shared-road record.
   const data=new Map(),origin=Date.UTC(2027,0,4,12),when=origin+86400000;let a=load(data,origin);await a.flow.forecast(m,when);a.ctx.dispatch('pagehide');
   const cache=a.ctx.TrafficCache.create(a.KV),e=cache.entries()[0],record=JSON.parse(JSON.stringify(cache.get(e.key).v));record.observation.avoidKey='false|true|false';
   for(let i=0;i<6;i++)cache.put('decoy'+i,record);cache.flush();data.get('traffic|google-index').v.forEach(e=>{delete e.avoidKey;delete e.observedAt;});
   a=load(data,origin+3*3600000);const short=require('../assets/web/traffic').slice(m,m.totalMi*.2,m.totalMi*.8);
   // Use the actual forecast's 50 mph clock rather than the original route's normal time.
   const result=await a.flow.forecast(short,when+m.totalMi*.2/50*3600000);a.ctx.dispatch('pagehide');assert.equal(a.calls.google,0,'valid older section found beyond the former four-entry cutoff');assert(result.cachedSections>0);
  }
  {// Turning off immediate return changes only the return's road/time forecasts, not the outward leg.
   const data=new Map(),origin=Date.UTC(2027,0,4,12),when=origin+86400000;
   const round=T.buildRoute({distanceMeters:mi*2*1609.344,duration:'600s',polyline:{encodedPolyline:T.encodePolyline([pts[0],pts[1],pts[0]])},legs:[{distanceMeters:mi*1609.344,duration:'300s',steps:[]},{distanceMeters:mi*1609.344,duration:'300s',steps:[]}]},{city:30,hwy:40,comb:35});
   let a=load(data,origin);await a.flow.forecast(round,when);a.ctx.dispatch('pagehide');
   a=load(data,origin+3*3600000);const moved=await a.flow.forecast(round,when,{waitAt:{d:mi,at:when+4*3600000}});a.ctx.dispatch('pagehide');
   assert.equal(a.calls.google,1,'only the return leg at its new departure needs a forecast');assert.equal(moved.legs.length,2,'almost-identical wait/leg boundaries do not create a zero-length request');assert.equal(moved.cachedSections,1);assert.equal(moved.fetchedSections,1);
   const q=[...a.calls.queries[0].matchAll(/!3m2!3d(-?[\d.]+)!4d(-?[\d.]+)/g)];assert(Math.abs(+q[0][1]-pts[1].lat)<.00002&&Math.abs(+q[1][1]-pts[0].lat)<.00002,'outward and return direction are not interchanged');
  }
  {// Equivalent omitted/empty waits must not start another traversal/status task for the same prepared route.
   const a=load(new Map()),logs=[],texts=[];a.ctx.FLog={debug:(_a,m,d)=>logs.push({m,d}),info:(_a,m,d)=>logs.push({m,d}),warn(){}};a.ctx.Tasks={upsert:(_id,o)=>texts.push(o.text),begin:()=>()=>{}};
   const raw={description:'Saved route'};await a.flow.prepare(raw,m,t0);const count=logs.length,notices=texts.length;
   await a.flow.prepare(raw,m,t0,{stops:[],waits:[],waitAt:null});assert.equal(logs.length,count,'no duplicate forecast completion for equivalent waits');assert.equal(texts.length,notices,'no duplicate progress pass');
   await a.flow.prepare(raw,m,t0,{stops:[{d:m.totalMi/2,seconds:300}],phase:'fuel-stops'});assert(texts.some(t=>t.startsWith('Updating traffic for fuel-stop timing')),'genuine stop-aware update explains its purpose');
   const summary=logs.findLast(x=>x.m==='Forecast ready').d;assert(JSON.stringify(summary).indexOf('cachedSections')<JSON.stringify(summary).indexOf('legs'),'cache counters precede potentially truncated road details');assert(summary.legCount>=1&&summary.legs.length<=6);a.ctx.dispatch('pagehide');
  }
  {// A wide time-window cache must not read every future-hour payload before allowing an uncached hour to start.
   const data=new Map(),origin=Date.UTC(2027,0,4,12),when=origin+86400000;let a=load(data,origin),c=a.ctx.TrafficCache.create(a.KV);
   for(let i=0;i<2000;i++){const start=when+86400000+i*60000,rows=[{from:0,to:m.totalMi,seconds:300,baseSeconds:300,forecast:true}];c.put('future-'+i,{identity:'future-'+i,profile:{at:origin,seconds:300,rows},observation:{pts:m.pts,cum:m.cum,rows,depart:start,avoidKey:'false|false|false'}});}c.flush();
   a=load(data,origin+3600000);await a.flow.forecast(m,when);a.ctx.dispatch('pagehide');assert.equal(a.calls.google,1);assert.equal(a.calls.cacheReads,0,'2000 future profiles are considered through metadata, not 2000 synchronous payload reads');
  }
  {// Future-day profiles beginning inside this road must not carve today's request into tiny fetches.
   const data=new Map(),origin=Date.UTC(2027,0,4,12),when=origin+86400000;let a=load(data,origin),c=a.ctx.TrafficCache.create(a.KV);const F=require('../assets/web/traffic');
   for(let i=0;i<24;i++){const part=F.slice(m,m.totalMi*(i+1)/30,m.totalMi*(i+3)/30),seconds=part.totalMi/50*3600,rows=[{from:0,to:part.totalMi,seconds,baseSeconds:seconds,forecast:true}];c.put('future-part-'+i,{identity:'future-part-'+i,profile:{at:origin,seconds,rows},observation:{pts:part.pts,cum:part.cum,rows,depart:when+86400000+i*60000,avoidKey:'false|false|false'}});}c.flush();
   a=load(data,origin+3600000);const result=await a.flow.forecast(m,when);a.ctx.dispatch('pagehide');console.log('Future partial profile regression:',JSON.stringify({requests:a.calls.google,miles:m.totalMi,seconds:result.seconds,coverage:result.coverage}));assert.equal(a.calls.google,1,'unusable future profiles must not fragment one whole-road request');assert(result.coverage>.999,'the whole road still has verified coverage');assert(Math.abs(result.seconds-m.totalMi/50*3600)<.1,'all remaining miles are evaluated, with no shorter horizon');
  }
  {// A profile at the current clock but far down-road is also wrong for our later arrival there.
   const data=new Map(),origin=Date.UTC(2027,0,4,12),when=origin+86400000;let a=load(data,origin),c=a.ctx.TrafficCache.create(a.KV);const F=require('../assets/web/traffic');
   for(let i=0;i<20;i++){const part=F.slice(m,m.totalMi*(.8+i*.005),m.totalMi*(.82+i*.005)),seconds=part.totalMi/50*3600,rows=[{from:0,to:part.totalMi,seconds,baseSeconds:seconds,forecast:true}];c.put('wrong-arrival-'+i,{identity:'wrong-arrival-'+i,profile:{at:origin,seconds,rows},observation:{pts:part.pts,cum:part.cum,rows,depart:when,avoidKey:'false|false|false'}});}c.flush();
   a=load(data,origin+3600000);const result=await a.flow.forecast(m,when);a.ctx.dispatch('pagehide');assert.equal(a.calls.google,1,'loaded observations must not cause incompatible arrival-time fragments either');assert(result.coverage>.999);assert(Math.abs(result.seconds-m.totalMi/50*3600)<.1);
  }
  {// A long-running request emits enough state to distinguish network waits from cache work or verification.
   let release;const held=new Promise(r=>release=r),origin=Date.UTC(2027,0,4,12),a=load(new Map(),origin,50,held),ticks=[],logs=[];
   a.ctx.setInterval=fn=>{ticks.push(fn);return ticks.length;};a.ctx.clearInterval=()=>{};a.ctx.FLog={info:(_a,m,d)=>logs.push({m,d}),debug(){},warn(){}};
   const pending=a.flow.prepare({description:'Held traffic'},m,t0);for(let i=0;i<100&&!a.calls.google;i++)await new Promise(r=>setTimeout(r,1));assert.equal(a.calls.google,1);
   a.ctx.Date.now=()=>origin+16000;ticks.forEach(fn=>fn());const progress=logs.find(x=>x.m==='Forecast progress');assert(progress,'long request has a periodic diagnostic');assert.equal(progress.d.activeRoutes,1);assert.equal(progress.d.nativeActive,1);assert.equal(progress.d.reader.active,1);assert.equal(progress.d.waitingVerification,false);assert(progress.d.quietSeconds>=16);assert.equal(typeof progress.d.storageReads,'number');
   release();await pending;a.ctx.dispatch('pagehide');
  }
  {
   const store=new Map(),a={lat:34.01,lng:-92.01,timeZone:'America/Chicago'},b={lat:34.06,lng:-92.01};let x=load(store);
   const p=await x.flow.between(a,b,t0,()=>true);assert(p.seconds>0);assert.equal(x.calls.zone,0,'provider-supplied timezone needs no network request');x.ctx.dispatch('pagehide');
   x=load(store);await x.flow.between(a,b,t0,()=>true);assert.equal(x.calls.google,0,'direct access survives a restart');await x.flow.between(a,b,t0+3*86400000,()=>true);assert.equal(x.calls.google,0,'same roads at another trip date reuse stored access');x.KV.put('traffic','google-index',[]);x=load(store);await x.flow.between(a,b,t0+86400000,()=>true);assert.equal(x.calls.google,0,'traffic eviction does not evict durable rest access');assert.equal(x.calls.zone,0);
   await x.flow.between(b,a,t0,()=>true);assert.equal(x.calls.google,1,'direction is part of access identity');
   x.settings.trip.avoid={tolls:true};await x.flow.between(a,b,t0,()=>true);assert.equal(x.calls.google,2,'avoid changes require a compatible access result');
   x.KV.put('restplaces','timezone|34.07000|-92.01000',{zone:'America/Chicago'});const before=x.calls.zone;await x.flow.between({lat:34.07,lng:-92.01},a,t0,()=>true);assert.equal(x.calls.zone,before,'rest discovery timezone storage is shared');
   x=load(new Map());await Promise.all(Array.from({length:20},(_,i)=>x.flow.between({lat:34.2+i*.001,lng:-92},b,t0,()=>true)));assert.equal(x.calls.zone,1,'twenty concurrent origin lookups become one timezone request');
  }
  {const data=new Map(),origin=Date.UTC(2027,0,1),a={lat:34.01,lng:-92.01},b={lat:34.06,lng:-92.01};let x=load(data,origin),cache=x.ctx.TrafficCache.create(x.KV);const old=x.ctx.RestAccess.identity('google',a,b,t0,{});cache.put('rest-access-v1|'+old,{at:origin,value:{seconds:60,meters:1000,pts:[a,b]}});cache.flush();x=load(data,origin+86400000);assert.equal(await x.flow.warmAccess(),1,'legacy minute-keyed access migrates without a provider read');assert(x.flow.cachedBetween(a,b));await x.flow.between(a,b,t0+86400000,()=>true);assert.equal(x.calls.google,0);x.settings.restRefreshDays=1;assert.equal(x.flow.cachedBetween(a,b),null,'migration preserves the old observation time');await x.flow.between(a,b,t0+2*86400000,()=>true);assert.equal(x.calls.google,1,'expired access is refreshed at the configured age');x.ctx.dispatch('pagehide');}
  {const data=new Map(),origin=Date.UTC(2027,0,1),when=origin+86400000;let x=load(data,origin);await x.flow.forecast(m,when);x.ctx.dispatch('pagehide');x=load(data,origin+3600000);const tasks=[];x.ctx.Tasks={begin:(_id,o)=>{tasks.push(o.text);return ()=>{};},upsert:()=>{}};let r=await x.flow.prepare({description:'Same roads on another trip'},m,when);assert(r.traffic.analysisCached);assert.equal(x.flow.analysisStats().analyzed,0,'unchanged route/time uses a completed analysis after a restart');assert.equal(x.calls.google,0);assert.equal(tasks.length,0,'unchanged analysis creates no traffic-work UI');await x.flow.forecast(m,when+3600000);const count=x.flow.analysisStats().analyzed;assert.equal(count,1,'new window hour is the only combination analyzed');await x.flow.forecast(m,when);assert.equal(x.flow.analysisStats().analyzed,count,'the overlapping old hour stays reusable');const speedChanged=T.restoreModel({...m,segs:m.segs.map(s=>({...s,t0:s.t0*2,t1:s.t1*2})),durationSec:m.durationSec*2});assert.equal(x.flow.cachedForecast(speedChanged,when),null,'changed road timing cannot borrow an incompatible completed analysis');assert.equal(x.flow.cachedForecast(m,when,{force:true}),null,'manual refresh bypasses completed analysis');await assert.rejects(x.flow.forecast(m,when,{valid:()=>false}),/cancel/);x.ctx.dispatch('pagehide');}
  {
   const data=new Map(),when=Date.UTC(2027,0,2);let x=load(data),gaps=new Set();
   await x.flow.probeForecast(m,when,key=>gaps.add(key));
   assert(gaps.size>0,'cold probe counts missing sections');
   assert.equal(x.calls.google,0,'preflight does not query traffic');
   assert.equal(x.calls.zone,0,'preflight does not query timezones');
   await x.flow.forecast(m,when);x.ctx.dispatch('pagehide');x=load(data);gaps.clear();
   const profile=await x.flow.probeForecast(m,when,key=>gaps.add(key));
   assert.equal(profile.coverage,1);
   assert.equal(gaps.size,0,'stored sections satisfy the probe');
   assert.equal(x.calls.google,0);
  }
  {// owner's 0.0.689 log: the check for gaps went through a long truck route's stored hours without ever stepping aside, so the
   // screen stood still for minutes. It must yield, and it must not make a clock formatter or rewrite the index for each lookup.
   const data=new Map(),when=Date.UTC(2027,0,2),long=[];for(let i=0;i<=6000;i++)long.push({lat:+(34+Math.sin(i/40)*.05).toFixed(5),lng:+(-92+i*.0015).toFixed(5)});
   let miles=0;long.forEach((p,i)=>{if(i)miles+=T.hav(long[i-1],p);});const road=T.buildRoute({distanceMeters:miles*1609.344,duration:Math.round(miles*60)+'s',polyline:{encodedPolyline:T.encodePolyline(long)},legs:[]},{city:6,hwy:9,comb:8});
   const pieces=x=>{const io=x.KV,G=x.ctx.GoogleTraffic;return G.create({concurrency:()=>4,zone:async()=>'America/Chicago',get:(k)=>io.get('traffic',k),put:(k,v)=>io.put('traffic',k,v),fetch:async()=>{throw Error('no read expected');}});};
   let x=load(data),made=0;const DTF=Intl.DateTimeFormat;x.ctx.Intl={DateTimeFormat:function(...a){made++;return new DTF(...a);}};let at=0;x.ctx.performance={now:()=>at+=4};let pauses=0;x.ctx.UiWork={pause:()=>{pauses++;return new Promise(r=>setTimeout(r,0));}};
   for(let k=0;k<6;k++)await pieces(x).forecast(road,when+k*900000,{missing(){},approximate:true});
   assert(pauses>=20,'a search over stored hours steps aside regularly: '+pauses);assert(made<=2,'one clock formatter per zone: '+made);
   const store=new Map();x=load(store);await x.flow.forecast(m,when);x.ctx.dispatch('pagehide');x=load(store);let writes=0;const put=x.KV.put;x.KV.put=(ns,k,v)=>{if(k==='google-index')writes++;return put(ns,k,v);};
   for(let k=0;k<4;k++){await x.flow.probeForecast(m,when,()=>{});await new Promise(r=>setTimeout(r,120));}
   assert.equal(writes,0,'reading stored traffic does not rewrite the whole index several times a second');x.ctx.dispatch('pagehide');assert.equal(writes,1,'it is still written when the app goes away');
  }
  for(const allow of [true,false]){const c=load(new Map());let prompts=0,answer;const pending={days:3};c.settings.trip.trafficDateShiftPending=pending;c.settings.trip.windowPlan={earlyEnabled:true};c.A.save=()=>{};c.A.confirmDel=()=>{prompts++;return new Promise(r=>answer=r);};const waits=[c.flow.authorizeNewDates(),c.flow.authorizeNewDates()];assert.equal(prompts,1,'date consent is shared');assert.equal(c.calls.google,0);answer(allow);await Promise.all(waits);assert.equal(c.settings.trip.trafficForecast,allow);assert.equal(c.settings.trip.windowPlan.earlyEnabled,allow,'normal times disable an incompatible traffic allowance');assert.equal(c.settings.trip.trafficDateShiftPending,undefined);await c.flow.authorizeNewDates();assert.equal(prompts,1,'answered choice is not repeated');}
  {const c=load(new Map());let answer;c.settings.trip.trafficDateShiftPending={days:3};c.A.save=()=>{};c.A.confirmDel=()=>new Promise(r=>answer=r);const p=c.flow.authorizeNewDates();c.settings.trip={trafficForecast:true};answer(false);await assert.rejects(p,/trip changed/);assert.equal(c.settings.trip.trafficForecast,true,'late answers cannot change another trip');}
  console.log('Traffic forecast/access cache: restart, direction/settings identity, shared/batched timezones, bounded cache and diagnostics passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
