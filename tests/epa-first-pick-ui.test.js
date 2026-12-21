// 0.0.655 (owner on 0.0.654, 2025 RAV4 PHEV): with fueleconomy.gov answering 503 and the EPA list on the phone, the first
// engine / transmission pick did nothing: the log stopped at "Using the saved EPA vehicle list", no "EPA lookup", no
// Brave / Tire Rack / recalls / photo, until the owner picked again. The car editor had been rebuilt while the record
// loaded (another page opened over it and closed): it came back from the car's saved identity (none yet for a new car)
// with blank menus, and the record that then arrived was dropped without a word. Now the editor keeps the picks not yet
// applied, the record applies, and its follow-on lookups start; a record that really has nowhere to go is logged.
// Real EPA rows (tests/epa-rows.json); the site's 503 takes a while, like the phone's. Waits on state.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const ui=require('./onboarding-ui'),epa=require('./epa-rows');
const menus=p=>p.evaluate(()=>['eYear','eMake','eModel','eOpt'].map(k=>(document.getElementById(k)||{}).value||''));
const logs=p=>p.evaluate(()=>FLog.entries().map(e=>e.m));
// another page over the editor, closed a moment later: the editor comes back rebuilt
const pageOver=p=>p.evaluate(()=>new Promise(r=>{const close=__app.subPage('Another page','<p>x</p>');setTimeout(()=>{close();r();},150);}));
const discard=async p=>{await p.click('#gDiscard');await p.waitForSelector('#cfm.on #cfmYes');await p.click('#cfmYes');await p.waitForSelector('.car-edit',{state:'detached'});await p.waitForSelector('#cfm',{state:'detached'});};
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){
 const p=await b.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.stack));await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await ui(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await epa.install(p,{downloaded:true,newest:'20261129155802'});
 await p.evaluate(()=>{__app.S.epaListChecked=Date.now();window.__site=0;
  __mocks.siteRead=(k,a)=>k!=='brave'?{error:'none'}:a.kind==='trims'?{text:'Trims: SE, XSE',src:'ai'}:{gal:14.5,src:'ai'};
  window.__rec=0;const N=__app.N,f=N.fetchJson,a=N.epaArchive;N.fetchJson=function(req,url){if(/fueleconomy/.test(url)){__site++;setTimeout(()=>onNativeResult(req,{error:'HTTP 503',status:503}),900);return;}return f.apply(this,arguments);};
  // a record (not a menu) read from the saved list: slow too, so the editor can be rebuilt while it loads
  N.epaArchive=function(req,pth){if(/^menu\//.test(pth))return a.apply(this,arguments);__rec++;const args=arguments,self=this;setTimeout(()=>a.apply(self,args),900);};});
 await ui.openTrip(p);await p.waitForSelector('#tGarage [data-car="+"]');
 const pick=async(id,v)=>{await p.waitForFunction(([id,v])=>{const e=document.getElementById(id);return e&&[...e.options].some(o=>o.value===v);},[id,v],{timeout:8000});await p.selectOption('#'+id,v);};
 for(const [mode,y,mk,md,op] of [['fuel','2021','Toyota','RAV4 AWD','42969'],['phev','2023','Jeep','Wrangler 4dr 4xe','46252']]){
  await p.click('#tGarage [data-car="+"]');if(mode==='phev'){await p.selectOption('#gAddMode','phev');await p.waitForFunction(()=>Garage.car().addMode==='phev');}
  const before=(await logs(p)).length;await p.evaluate(()=>{__rec=0;__site=0;});
  await pick('eYear',y);await pick('eMake',mk);await pick('eModel',md);
  if(mode==='fuel'){
   // rebuilt before the engine is picked: the year / make / model stay, and the engine menu is filled again
   await p.waitForFunction(()=>document.querySelectorAll('#eOpt option').length>2);await pageOver(p);
   await p.waitForSelector('.car-edit #eOpt');await p.waitForFunction(()=>document.querySelectorAll('#eOpt option').length>2,null,{timeout:8000});
   assert.deepEqual((await menus(p)).slice(0,3),[y,mk,md],'picks kept across a rebuild at '+width);
   await pick('eOpt',op);
  }
  // the record is loading (the site is slow to say 503): the editor is rebuilt meanwhile
  await p.waitForFunction(()=>__rec>0||__site>0,null,{timeout:8000});await pageOver(p);
  await p.waitForFunction(o=>Garage.car().epaId===o,op,{timeout:8000}).catch(async e=>{throw new Error(mode+' '+width+': record dropped: '+JSON.stringify({menus:await menus(p),log:(await logs(p)).slice(-6)}));});
  assert.deepEqual(await menus(p),[y,mk,md,op],'the menus show the car');
  const after=(await logs(p)).slice(before);
  assert(after.includes('EPA lookup'),'EPA lookup logged: '+JSON.stringify(after));
  await p.waitForFunction(b=>FLog.entries().slice(b).some(e=>/Asking Brave Search (about the spare tire|for the tank size)|Versions of /.test(e.m)),before,{timeout:8000});
  assert(!after.includes('EPA record dropped'));
  if(mode==='phev')assert.equal(await p.evaluate(()=>Garage.car().power),'phev');
  await discard(p);
 }
 // a record for a car that's no longer being edited: logged, not silent
 await p.evaluate(()=>{__rec=0;__site=0;});await p.click('#tGarage [data-car="+"]');await pick('eYear','2021');await pick('eMake','Toyota');await pick('eModel','RAV4 AWD');await pick('eOpt','42968');
 await p.waitForFunction(()=>__rec>0||__site>0,null,{timeout:8000});await discard(p);
 await p.waitForFunction(()=>FLog.entries().some(e=>e.m==='EPA record dropped'),null,{timeout:8000});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.equal(errors.length,0,errors.join('\n'));await p.close();
}console.log('320/448px site 503 + saved EPA list: the editor rebuilt while a pick loads keeps the picks; the record applies and its lookups start (Gas and Plug-in hybrid); a record with nowhere to go is logged');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
