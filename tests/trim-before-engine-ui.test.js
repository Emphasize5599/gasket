// 0.0.653 (owner, 2025 RAV4 PHEV): Add car's trim menu didn't appear until "This car has no trim" was ticked and
// unticked. The log: the trims were asked as soon as the model was picked ("2025 Toyota RAV4 PHEV"), but the menu only
// drew once the engine / transmission was picked, and by then the EPA record had made the car "…PHEV Hybrid", so the
// answer was filed under another name. Now the trim menu shows from the picked model, before the engine, and one
// Brave question serves the car before and after its EPA record. Real EPA rows (tests/epa-rows.json); waits on state.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const ui=require('./onboarding-ui'),epa=require('./epa-rows');
const trimOpts=p=>p.evaluate(()=>{const s=document.getElementById('gTrimSel');return s&&!s.disabled?[...s.options].map(o=>o.value).filter(v=>v&&v!=='__other'):null;});
const asks=p=>p.evaluate(()=>__trimAsks.slice());
const discard=async p=>{await p.click('#gDiscard');await p.waitForSelector('#cfm.on #cfmYes');await p.click('#cfmYes');await p.waitForSelector('.car-edit',{state:'detached'});await p.waitForSelector('#cfm',{state:'detached'});};
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){
 const p=await b.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.stack));await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await ui(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await epa.install(p,{downloaded:true,newest:'20261129155802'});
 await p.evaluate(()=>{window.__trimAsks=[];__mocks.epa=()=>({__error:'HTTP 503'});
  __mocks.siteRead=(k,a)=>{if(k!=='brave')return {error:'none'};if(a.kind==='trims'){__trimAsks.push(decodeURIComponent(a.url).replace(/.*levels of the (.*)\? Answer.*/,'$1'));return /RAV4 Prime/.test(decodeURIComponent(a.url))?{text:'Trims: SE, XSE',src:'ai'}:{text:'Trims: LE, XLE, Limited',src:'ai'};}return {gal:14.5,src:'ai'};};});
 await ui.openTrip(p);await p.waitForSelector('#tGarage [data-car="+"]');
 // Gas: the model has two engines; the trim menu is there before either is picked
 await p.click('#tGarage [data-car="+"]');await p.waitForFunction(()=>document.querySelectorAll('#eYear option').length>1,null,{timeout:8000});
 await p.selectOption('#eYear','2021');await p.waitForFunction(()=>[...document.getElementById('eMake').options].some(o=>o.value==='Toyota'));
 await p.selectOption('#eMake','Toyota');await p.waitForFunction(()=>[...document.getElementById('eModel').options].some(o=>o.value==='RAV4 AWD'));
 await p.selectOption('#eModel','RAV4 AWD');await p.waitForFunction(()=>document.querySelectorAll('#eOpt option').length>2);
 await p.waitForFunction(()=>{const s=document.getElementById('gTrimSel');return s&&!s.disabled&&s.options.length>2;},null,{timeout:8000}).catch(async e=>{throw new Error('no trim menu before the engine: '+JSON.stringify({asks:await asks(p),html:await p.evaluate(()=>(document.getElementById('gTrimSel')||{}).outerHTML||'none')}));});
 assert.deepEqual(await trimOpts(p),['LE','XLE','Limited'],'trims from the picked model, engine not picked yet');
 assert.equal(await p.evaluate(()=>Garage.car().model||''),'','the car has no model until its engine / transmission is picked');
 await p.selectOption('#gTrimSel','XLE');
 await p.selectOption('#eOpt','42968');await p.waitForFunction(()=>Garage.car().epaId==='42968',null,{timeout:8000});
 assert.equal(await p.evaluate(()=>Garage.car().trim),'XLE','the trim picked first stays with the car');
 assert.deepEqual(await asks(p),['2021 Toyota RAV4'],'one question for the model');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await discard(p);
 // Plug-in hybrid: its EPA record makes the car a hybrid; the trims asked for the model still fill the menu
 await p.evaluate(()=>{__trimAsks.length=0;});
 await p.click('#tGarage [data-car="+"]');await p.selectOption('#gAddMode','phev');await p.waitForFunction(()=>Garage.car().addMode==='phev');
 await p.waitForFunction(()=>[...document.getElementById('eYear').options].some(o=>o.value==='2021'),null,{timeout:8000});
 await p.selectOption('#eYear','2021');await p.waitForFunction(()=>[...document.getElementById('eMake').options].some(o=>o.value==='Toyota'));
 await p.selectOption('#eMake','Toyota');await p.waitForFunction(()=>[...document.getElementById('eModel').options].some(o=>o.value==='RAV4 Prime 4WD'));
 await p.selectOption('#eModel','RAV4 Prime 4WD');await p.waitForFunction(()=>Garage.car().epaId==='42793',null,{timeout:8000});   // its only version is picked by itself
 await p.waitForFunction(()=>{const s=document.getElementById('gTrimSel');return s&&!s.disabled&&s.options.length>2;},null,{timeout:8000});
 assert.deepEqual(await trimOpts(p),['SE','XSE']);assert.equal(await p.evaluate(()=>Garage.car().noTrim||false),false);
 assert.equal(await p.evaluate(()=>Garage.car().power),'phev');
 assert.deepEqual(await asks(p),['2021 Toyota RAV4 Prime'],'the record didn\'t send a second question under another name');
 await discard(p);
 assert.equal(errors.length,0,errors.join('\n'));await p.close();
}console.log('320/448px Add car: the trim menu shows from the picked model before the engine; a trim picked first stays; one Brave trims question per model, also for a plug-in hybrid whose record makes it a hybrid');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
