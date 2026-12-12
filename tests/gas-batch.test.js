// One command page for many regular-discovery areas (0.0.520): the worker's recentered request matches what a fresh
// page sends, a non-JSON answer is reported as throttling, the batch runner keeps 12 areas in flight, and discovery
// batches areas, slows down when throttled, reads rural cells on ordinary pages and falls back without the command.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const P=require('../assets/web/pricing.js');
const worker=fs.readFileSync(require.resolve('../assets/gasweb_worker.js'),'utf8');
const batchSrc=fs.readFileSync(require.resolve('../assets/gasbatch_worker.js'),'utf8');
const keyless=fs.readFileSync(require.resolve('../assets/web/keylessgas.js'),'utf8');
const flush=()=>new Promise(r=>setImmediate(r));

// --- the single-area reader, reusing a captured search for another area ---
async function reused(body){
  const urls=[];let reply;
  // Maps' own search for a page opened at URL zoom 12 (live 2026-12: 104,953 m wide at zoom 13.1).
  const template='https://www.google.com/search?tbm=map&q=gas+stations&pb='+encodeURIComponent('!1sgas stations!4m8!1m3!1d104953.7!2d-92.24!3d34.71!3m2!1i1024!2i768!4f13.1!7i20!10b1')+encodeURIComponent('!12m1!1b1');
  const window={__gasketGasTemplate:template,__gasketGasTemplateZoom:12};
  const ctx={window,document:{body:{innerText:''}},location:{href:'https://www.google.com/maps/search/gas+stations/@34.71,-92.24,12z'},performance:{getEntriesByType:()=>[]},
    GasketSite:{result:(id,s)=>{reply=JSON.parse(s);}},setTimeout,clearTimeout,AbortController,URL,Event:class{},
    fetch:async u=>{urls.push(u);return {status:200,ok:true,url:u,text:async()=>body};}};
  ctx.window.location=ctx.location;
  const fn=vm.runInNewContext('('+worker+')',ctx);
  await fn(1,{mode:'discover',grade:'regular',searchMethod:'commands100',reuseCommands:true,url:'https://www.google.com/maps/search/gas+stations/@35.20000,-92.00000,12z?hl=en',area:{lat:35.2,lng:-92,radius:8}});
  return {urls,reply};
}
async function zoomFix(){
  const {urls}=await reused(")]}'\n"+JSON.stringify([['gas stations']]));
  assert(urls.length>=1,'the captured search is sent for the new area');
  const pb=decodeURIComponent(new URL(urls[0]).searchParams.get('pb'));
  const span=+/!1d([\d.]+)/.exec(pb)[1],z=+/!4f([\d.]+)/.exec(pb)[1],want=104953.7*Math.cos(35.2*Math.PI/180)/Math.cos(34.71*Math.PI/180);
  assert(Math.abs(span-want)<1,'same zoom: same width at the new latitude, not doubled ('+span+' vs '+want+')');
  assert.equal(z,13.1,'Maps\' own zoom offset is kept');
  assert(/!2d-92!3d35\.2/.test(pb),'recentered on the new area');
  const {reply}=await reused('<!doctype html><html><body>Our systems have detected</body></html>');
  assert.equal(reply.code,'throttled','a page in place of search results is throttling, not a broken reader');
  assert(/doctype/i.test(reply.detail.sample));
}

// --- the batch runner on one page ---
async function runner(){
  let inFlight=0,peak=0,reads=[],template=null;const sent=[];
  const one=`async function(reqId,args){window.__calls.push(args);window.__in(1);await new Promise(r=>setTimeout(r,args.reuseCommands?5:1));window.__in(-1);
    if(!args.reuseCommands)window.__gasketGasTemplate='t';
    const i=+/@(-?[\\d.]+),/.exec(args.url)[1];
    GasketSite.result(reqId,JSON.stringify(i===7?{stores:[],code:'throttled',error:'x'}:{stores:[{id:'s'+i}],detail:{exhausted:true}}));}`;
  const src=batchSrc.replace('/*GASKET_ONE_AREA_READER*/',one);
  const window={__calls:reads,__in:d=>{inFlight+=d;peak=Math.max(peak,inFlight);},GasketSite:{result:(id,s)=>sent.push(JSON.parse(s)),progress:()=>{}}};
  window.__gasketGasTemplate=template;
  const ctx={window,location:{href:'https://www.google.com/maps/search/gas+stations/@0.00000,0.00000,12z?hl=en'},setTimeout,Promise,JSON,Math,Date,Array,Number};
  Object.defineProperty(ctx,'__gasketGasTemplate',{get:()=>window.__gasketGasTemplate});
  vm.createContext(ctx);vm.runInContext('var GasketSite=window.GasketSite;var __calls=window.__calls;',ctx);
  const fn=vm.runInContext('(function(){with(window){return ('+src+');}})()',ctx);
  const areas=Array.from({length:30},(_,i)=>({url:'https://www.google.com/maps/search/gas+stations/@'+i.toFixed(5)+',0.00000,12z?hl=en',area:{lat:i,lng:0,radius:8}}));
  await fn(9,{areas:areas.slice(0,6),concurrency:12,searchMethod:'commands100'});
  let r=sent.pop();
  assert.equal(reads[0].reuseCommands,false,'without a captured search the first area is read the ordinary way');
  assert(reads.slice(1).every(a=>a.reuseCommands),'the rest reuse it');
  assert.equal(r.cells.length,6);assert.equal(r.cells[3].stores[0].id,'s3');assert.equal(r.detail.commandReusable,true);
  reads.length=0;peak=0;
  await fn(10,{areas:areas.slice(8,30),concurrency:12,searchMethod:'commands100'});
  r=sent.pop();
  assert.equal(peak,12,'twelve areas in flight on one page');assert.equal(r.code,'batch');assert(r.cells.every(c=>c.stores&&!c.notStarted));
  reads.length=0;
  await fn(11,{areas:areas.slice(0,30),concurrency:4,searchMethod:'commands100'});
  r=sent.pop();
  assert.equal(r.code,'throttled','a throttled area stops new areas');assert(r.cells.some(c=>c.notStarted),'unstarted areas are handed back');
  window.__gasketGasTemplate=null;
  await fn(12,{areas:areas.slice(5,8),concurrency:12,searchMethod:'commands100'});
  assert.equal(sent.pop().code,'command_reload','no captured search on another area\'s page: native reloads the first area');
}

// --- discovery's batch lane ---
function harness(answer){
  const cache=new Map(),calls=[];let timers=0;
  const window={document:{},__app:{P,S:{keylessWorkers:4},siteOn:()=>false,showSiteCheck:()=>{},KV:{get:(n,k)=>cache.get(n+'|'+k),put:(n,k,v)=>cache.set(n+'|'+k,{v,t:Date.now()})},N:{gasBatch:()=>true}},
    __trip:{call:(fn,key,json)=>{const args=JSON.parse(json);calls.push({key,args});return Promise.resolve(answer(args,calls.length));}}};
  const quick=(f,ms)=>setTimeout(f,ms>=1000?(timers++,0):ms);
  vm.runInNewContext(keyless,{window,Date,setTimeout:quick,clearTimeout,setInterval,clearInterval});
  return {K:window.KeylessGas,calls,timers:()=>timers};
}
const store=i=>({placeId:'p'+i,name:'Exxon',brand:'exxon',lat:30+i*.25,lng:-92,prices:{regular:{price:3}}});
async function lane(){
  const areas=Array.from({length:60},(_,i)=>({lat:30+i*.25,lng:-92,radius:8}));
  const idx=url=>areas.findIndex(a=>url.includes('@'+a.lat.toFixed(5)+','));
  let throttledOnce=false;
  const h=harness(args=>{
    if(!args.areas){const i=idx(args.url);return {stores:[store(i)],detail:{exhausted:true,stopReason:'end'}};}
    return {code:'batch',cells:args.areas.map(a=>{const i=idx(a.url);
      if(i%10===3)return {stores:[],code:'command_reload',error:'Command reader needs a fresh page'};
      if(i===30&&!throttledOnce){throttledOnce=true;return {stores:[],code:'throttled',error:'Google sent a page instead of search results'};}
      return {stores:[store(i)],detail:{exhausted:true,stopReason:'command_end'}};})};
  });
  const r=await h.K.discover(areas,null,'regular',true);
  const batches=h.calls.filter(c=>c.args.areas),singles=h.calls.filter(c=>!c.args.areas);
  assert(batches.every(c=>c.key==='gasweb'&&c.args.areas.length<=24),'batches of at most 24 on the command page');
  assert.equal(batches[0].args.concurrency,12,'twelve at a time');
  assert(batches.some(c=>c.args.concurrency===6),'halved after Google throttled');
  assert(h.timers()>=1,'waited before going on');
  assert.deepEqual(singles.map(c=>idx(c.args.url)).sort((a,b)=>a-b),[3,13,23,33,43,53],'cells without command results read on ordinary pages');
  assert.equal(r.completedAreas,60);assert.equal(r.stations.length,60,'every area\'s station, the throttled one included');
  assert.equal(r.websiteLoads>0,true);
}
async function fallback(){
  const areas=Array.from({length:10},(_,i)=>({lat:30+i*.25,lng:-92,radius:8}));
  const idx=url=>areas.findIndex(a=>url.includes('@'+a.lat.toFixed(5)+','));
  const h=harness(args=>args.areas?{code:'no_template',error:'Google Maps page did not offer its search command',cells:[{stores:[store(idx(args.areas[0].url))],detail:{exhausted:true,stopReason:'end'}}].concat(args.areas.slice(1).map(()=>({notStarted:true})))}
    :{stores:[store(idx(args.url))],detail:{exhausted:true,stopReason:'end'}});
  const r=await h.K.discover(areas,null,'regular',true);
  assert.equal(h.calls.filter(c=>c.args.areas).length,1,'one batch, then ordinary readers');
  assert.equal(h.calls.filter(c=>!c.args.areas).length,9,'the first area\'s answer is kept, not read again');
  assert.equal(r.completedAreas,10);assert.equal(r.stations.length,10);
}
async function otherGrades(){
  const h=harness(args=>({stores:[],detail:{exhausted:true,stopReason:'end'}}));
  await h.K.discover([{lat:30,lng:-92,radius:8},{lat:31,lng:-92,radius:8}],null,'premium',true);
  assert(h.calls.every(c=>!c.args.areas),'other grades select the grade on the page: no batches');
}
(async()=>{await zoomFix();await runner();await lane();await fallback();await otherGrades();console.log('gas-batch ok');})().catch(e=>{console.error(e);process.exit(1);});
