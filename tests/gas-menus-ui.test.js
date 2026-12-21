// Owner: "make sure plug-in hybrids don't appear in the year/make/model dropdowns in gas vehicle mode." Checked wherever
// the menus can come from: the saved EPA list (fueleconomy.gov up or down), fueleconomy.gov itself (no list on the phone,
// or a list that can't be read: its menus don't say what plugs in, phevlist-data.js does), a slow answer for the type
// picked before, and the versions of a name both kinds share (2024 Mazda CX-90 4WD). Real EPA rows. Waits on state.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const ui=require('./onboarding-ui'),epa=require('./epa-rows'),extra=JSON.parse(fs.readFileSync(path.join(__dirname,'epa-rows-phev.json'),'utf8'));
const opts=(p,id)=>p.evaluate(id=>[...document.getElementById(id).options].map(o=>o.value).filter(Boolean),id);
const has=(p,id,v)=>p.waitForFunction(([id,v])=>{const e=document.getElementById(id);return e&&[...e.options].some(o=>o.value===v);},[id,v],{timeout:8000});
const pick=async(p,id,v)=>{await has(p,id,v);await p.selectOption('#'+id,v);};
const discard=async p=>{await p.click('#gDiscard');await p.waitForSelector('#cfm.on #cfmYes');await p.click('#cfmYes');await p.waitForSelector('.car-edit',{state:'detached'});await p.waitForSelector('#cfm',{state:'detached'});};
async function open(b,width,o){
 const p=await b.newPage({viewport:{width,height:900}});p.errors=[];p.on('pageerror',e=>p.errors.push(e.stack));await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await ui(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await epa.install(p,{downloaded:o.list!==false,rows:extra});
 await p.evaluate(o=>{__app.S.epaListChecked=Date.now();__mocks.siteRead=(k,a)=>k!=='brave'?{error:'none'}:a.kind==='trims'?{text:'Trims: SE, XSE',src:'ai'}:{gal:14.5,src:'ai'};
  const N=__app.N,f=N.fetchJson,a=N.epaArchive;window.__slow=0;
  N.fetchJson=function(req,url){const m=/ws\/rest\/vehicle\/(.*)$/.exec(url);if(!m)return f.apply(this,arguments);setTimeout(()=>{const body=o.site?__epaList.answer(m[1]):null;onNativeResult(req,body==null?{error:'HTTP 503',status:503}:{body});},30);};
  N.epaArchive=function(req,pth){if(o.broken)return setTimeout(()=>onNativeResult(req,{error:'Empty EPA list'}),20);const go=()=>a.call(N,req,pth);__slow&&/gasketType=phev/.test(pth)&&/menu\/make/.test(pth)?setTimeout(go,__slow):go();};
 },o);
 await ui.openTrip(p);await p.waitForSelector('#tGarage [data-car="+"]');return p;
}
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{
 const leaks=[];
 for(const [name,o,width] of [['list on the phone, site down',{site:false},320],['list on the phone, site up',{site:true},448],['no list, site up',{site:true,list:false},320],['unreadable list, site up',{site:true,broken:true},448]]){
  const p=await open(b,width,o),check=(what,got,bad)=>{const x=got.filter(v=>bad.test(v));if(x.length)leaks.push(name+' · '+what+': '+x.join(', '));};
  await p.click('#tGarage [data-car="+"]');assert.equal(await p.evaluate(()=>Garage.car().addMode),'fuel');
  await has(p,'eYear','2025');check('years',await opts(p,'eYear'),/^$/);
  await pick(p,'eYear','2021');await has(p,'eMake','Toyota');check('makes 2021',await opts(p,'eMake'),/^Karma$/);   // Karma: only plug-in hybrids
  await pick(p,'eYear','2025');await pick(p,'eMake','Toyota');await has(p,'eModel','RAV4 AWD');
  check('models 2025 Toyota',await opts(p,'eModel'),/PHEV|Prime/);assert((await opts(p,'eModel')).includes('RAV4 Hybrid AWD'),name+': ordinary hybrids stay');
  await pick(p,'eYear','2024');await has(p,'eMake','Mazda');check('makes 2024',await opts(p,'eMake'),/^Lamborghini$/);   // the Revuelto plugs in; the EPA calls it "Hybrid"
  await pick(p,'eMake','Mazda');await pick(p,'eModel','CX-90 4WD');await has(p,'eOpt','46607');check('versions CX-90 4WD',await opts(p,'eOpt'),/^49030$/);
  assert((await opts(p,'eOpt')).includes('46608'));
  // the car's own versions list (Details): the plug-in CX-90 isn't a version of the gas one
  await p.selectOption('#eOpt','46607');await p.waitForFunction(()=>Garage.car().epaId==='46607'&&Garage.car().variants,null,{timeout:8000});
  assert.equal(await p.evaluate(()=>Garage.car().power==='phev'),false);
  await p.evaluate(()=>{document.getElementById('gDetails').open=true;});await p.waitForTimeout(150);
  // (the two gas ones differ only in power, which the list doesn't say: no menu to open unless something else is in it)
  if(await p.locator('.car-edit [data-ver]').count()){await p.evaluate(()=>document.querySelector('.car-edit [data-ver]').click());await p.waitForSelector('.car-edit [data-vid]');}
  const vers=await p.evaluate(()=>[...document.querySelectorAll('.car-edit [data-vid]')].map(x=>x.dataset.vid));check('Details versions',vers,/^49030$/);
  await discard(p);
  // the plug-in type still lists them when the list can say so
  if(o.list!==false&&!o.broken){await p.click('#tGarage [data-car="+"]');await p.selectOption('#gAddMode','phev');await pick(p,'eYear','2025');await pick(p,'eMake','Toyota');await has(p,'eModel','RAV4 PHEV AWD');assert.deepEqual(await opts(p,'eModel'),['RAV4 PHEV AWD']);await discard(p);}
  assert.deepEqual(p.errors,[]);await p.close();
 }
 // a slow answer for the type picked before: never put in the gas menu, not even for a moment
 {const p=await open(b,320,{site:false});
  await p.click('#tGarage [data-car="+"]');await p.selectOption('#gAddMode','phev');await p.evaluate(()=>{__slow=700;});await pick(p,'eYear','2021');
  await p.selectOption('#gAddMode','fuel');await p.waitForFunction(()=>Garage.car().addMode==='fuel');
  await p.evaluate(()=>{window.__seen=[];const read=()=>{const e=document.getElementById('eMake');if(e)[...e.options].forEach(o=>o.value&&!__seen.includes(o.value)&&__seen.push(o.value));requestAnimationFrame(read);};read();});
  await pick(p,'eYear','2021');await has(p,'eMake','Toyota');await p.waitForTimeout(900);
  const seen=await p.evaluate(()=>__seen);if(seen.includes('Karma'))leaks.push('after switching from Plug-in hybrid · makes 2021: '+seen.join(', '));
  assert.deepEqual(p.errors,[]);await p.close();}
 assert.deepEqual(leaks,[],'plug-in hybrids in the gas menus:\n'+leaks.join('\n'));
 console.log('Gas menus: no plug-in hybrids in Year / Make / Model / versions with the saved list (site up or down), without it, with an unreadable one, or after switching types');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
