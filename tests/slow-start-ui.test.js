// Opening Gasket reads only the known stations in view. Reading every one of them (a file each, 15,000 on the owner's
// phone) held the first draw, and the loading screen with it, for about ten seconds at every start (0.0.669 log).
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{
 const errors=[],open=async(placed,trip)=>{const p=await b.newPage({viewport:{width:411,height:918}});p.setDefaultTimeout(20000);p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:\/\//,r=>r.abort());
  await p.addInitScript(({placed,trip})=>{const kv={},put=(ns,k,v)=>kv[ns+'|'+k]=JSON.stringify({t:1,v}),ids=[],where={};
   for(let i=0;i<3000;i++){const near=i<40,s={id:'S'+i,brand:'exxon',name:'Exxon',address:i+' Main St',lat:near?34.735+(i%8)*.003:31+(i%50)*.05,lng:near?-92.3+Math.floor(i/8)*.004:-100-Math.floor(i/50)*.05,google:true},key='exxon|S'+i,
     r={schema:1,stationKey:key,grade:'regular',price:3,source:'Google Maps web',observedAt:Date.now()-864e5};ids.push(key);where[key]=[+s.lat.toFixed(4),+s.lng.toFixed(4)];put('pricehistory','station|'+key,{schema:1,key,count:1,last:{},lastSeenAt:1,snapshot:s,latest:{regular:r},...s});}
   put('pricehistory','index',ids);if(placed)put('pricehistory','where',where);
   if(trip){put('trips','index',[{id:'t1',t:500,pts:[]}]);put('trips','trip|t1',{savedT:500,stations:{official:[],google:[{list:[{id:'T1',brand:'exxon',lat:40,lng:-90,prices:{regular:{price:3.3,observedAt:400}}}]}]}});if(trip==='recorded')put('pricehistory','seed|t1|500',true);}
   window.__reads=[];window.__kv=new Proxy(kv,{get(t,k){if(typeof k==='string'&&k.includes('|'))window.__reads.push(k);return t[k];}});
   sessionStorage.setItem('standinRestored',JSON.stringify({s:JSON.stringify({setupDone:true,brands:{exxon:true},autoRefresh:false})}));},{placed,trip});
  await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await p.waitForSelector('#btnLocate.live');return p;};
 const stations=p=>p.evaluate(()=>__reads.filter(k=>k.startsWith('pricehistory|station|')).length),rows=(p,n)=>p.waitForFunction(n=>document.querySelectorAll('#rows .row').length===n,n);
 // a start with the saved list of places: the stations around you, straight away, and nothing else read
 let p=await open(true,'recorded');await rows(p,40);assert((await stations(p))<=60,'only the stations in view are read: '+await stations(p));
 await p.waitForTimeout(2000);assert((await stations(p))<=60,'nor later, in the background');
 assert.equal(await p.evaluate(()=>__reads.includes('trips|trip|t1')),false,'a saved trip already recorded is not opened again');
 // what held the page is in the startup log
 assert.match(await p.evaluate(()=>FLog.text()),/Interface ready[^\n]*\n[^\n]*"storage":\[\[[^\n]*"stalls":\[/);
 await p.close();
 // the first start after updating has no such list: it is made in the background, then the map draws them
 p=await open(false,'new');await rows(p,40);assert.equal(await p.evaluate(()=>Object.keys(JSON.parse(__kv['pricehistory|where']).v).length),3000);
 await p.waitForFunction(()=>__kv['pricehistory|seed|t1|500']);assert.equal(await p.evaluate(()=>PriceHistory.history('exxon|T1').length),1,'a newly saved trip is still recorded');await p.close();
 // stations forgotten while that work runs stay forgotten
 p=await open(false,'new');await p.evaluate(async()=>{const slow=PriceHistory.seed();__kv['pricehistory|index']='';Object.keys(__kv).filter(k=>k.startsWith('pricehistory|')).forEach(k=>delete __kv[k]);PriceHistory.reset();await slow;});
 assert.equal(await p.evaluate(()=>Object.keys(__kv).filter(k=>k.startsWith('pricehistory|station|')).length),0);await p.close();
 // the map's stored prices are recorded after opening, but not on top of newer ones a refresh has just recorded
 for(const refreshed of [false,true]){p=await b.newPage();p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:\/\//,r=>r.abort());
  await p.addInitScript(()=>sessionStorage.setItem('standinRestored',JSON.stringify({s:JSON.stringify({setupDone:true,brands:{exxon:true},autoRefresh:false}),c:JSON.stringify({lastFetch:{lat:34.745,lng:-92.29,ts:Date.now()},g:Array.from({length:400},(_,i)=>({id:'M'+i,brand:'exxon',name:'Exxon',lat:34.5+i*.001,lng:-92.3,google:true,prices:{regular:{price:3.99,updated:null}}})),o:{}})})));
  await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);
  const n=await p.evaluate(async refreshed=>{PriceHistory.reset();Object.keys(__kv).filter(k=>k.startsWith('pricehistory|')).forEach(k=>delete __kv[k]);const list=__app.stations(),work=PriceHistory.seed();
   if(refreshed){const wait=()=>new Promise(r=>setTimeout(r,0));while(!__kv['pricehistory|index'])await wait();PriceHistory.observe([{...list[399],prices:{regular:{price:3.1,source:'Google Maps web',observedAt:Date.now()}}}]);}
   await work;return {all:list.filter(s=>PriceHistory.history(s).length).length,last:PriceHistory.history(list[399]).map(r=>r.price)};},refreshed);
  if(refreshed)assert.deepEqual(n.last,[3.1],'no outdated price after a new one');else assert.equal(n.all,400);await p.close();}
 assert.deepEqual(errors,[]);console.log('Slow start: only stations in view are read, places are saved once in the background, recorded trips stay closed.');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
