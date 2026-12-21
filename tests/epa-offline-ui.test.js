// garage/epa-offline (owner on 0.0.648): fueleconomy.gov answers 503. The Garage asks before downloading the EPA's
// vehicle list (Internet Archive), then fills the menus from it with only the vehicles the Add car type can be
// (plug-in hybrids only under Plug-in hybrid; no plug-in hybrids or battery EVs under Gas). Settings → Data downloads
// shows the list (date, size) with Update / Delete. A newer saved copy is offered at most once a day, never on mobile
// data. Edit car, Reorder cars and + Add car share one row. Real EPA rows (tests/epa-rows.json). Waits on state.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const ui=require('./onboarding-ui'),epa=require('./epa-rows');
const opts=(p,id)=>p.evaluate(id=>[...document.getElementById(id).options].map(o=>o.value).filter(Boolean),id);
const waitOpts=(p,id,want)=>p.waitForFunction(([id,w])=>{const e=document.getElementById(id);return e&&JSON.stringify([...e.options].map(o=>o.value).filter(Boolean))===JSON.stringify(w);},[id,want],{timeout:8000}).catch(async e=>{throw new Error(id+': '+JSON.stringify(await opts(p,id))+' wanted '+JSON.stringify(want));});
// Discard a new car: its confirmation always asks
const discard=async p=>{await p.click('#gDiscard');await p.waitForSelector('#cfm.on #cfmYes');await p.click('#cfmYes');await p.waitForSelector('.car-edit',{state:'detached'});await p.waitForSelector('#cfm',{state:'detached'});};
const dialog=async(p,title)=>{await p.waitForSelector('#cfm.on #cfmT');const t=await p.textContent('#cfmT');assert.equal(t,title);return p.textContent('#cfm .cfm-b');};
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){
 const p=await b.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.stack));await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await ui(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await epa.install(p,{downloaded:false,newest:'20261129155802'});
 await p.evaluate(()=>{window.__site=0;__mocks.epa=()=>{__site++;return {__error:'HTTP 503'};};__mocks.siteRead=(k,a)=>k!=='brave'?{error:'none'}:a.kind==='trims'?{text:'Trims: LE, XLE',src:'ai'}:{gal:11.3,src:'ai'};});
 // Settings → Data downloads: not downloaded yet
 await require('./settings-ui')(p,'downloads');await p.waitForSelector('#epaListSettings');
 assert.equal(await p.textContent('#epaListStatus'),'Not downloaded.');assert.equal(await p.isDisabled('#epaListDelete'),true);assert.equal(await p.textContent('#epaListDownload'),'Download');
 assert.match(await p.textContent('#epaListSettings'),/Internet Archive[\s\S]*2\.2 MB download/,'names the source and size');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await p.click('#sDone');
 // Garage: in the tile's heading row, Edit car, Reorder cars and + Add car
 await ui.openTrip(p);await p.waitForSelector('#tGarage #gOrder');await require('./edit-row-check').settled(p);
 const row=await p.evaluate(()=>{const r=id=>document.querySelector(id).getBoundingClientRect(),a=r('#gEdit'),o=r('#gOrder'),c=r('#tGarage .g-edit-row [data-car="+"]');return {same:Math.abs(a.top-o.top)<1&&Math.abs(a.top-c.top)<1,inside:c.right<=innerWidth,order:a.left<o.left&&o.left<c.left,header:!!document.querySelector('#tGarage .g-top [data-car="+"]')};});
 assert.deepEqual(row,{same:true,inside:true,order:true,header:true},'one row at '+width+': '+JSON.stringify(await require('./edit-row-check')(p)));
 // Add car: the site is down and the list isn't on the phone -> asked once (however many menus are loading)
 await p.click('#tGarage [data-car="+"]');
 const body=await dialog(p,'Download the EPA vehicle list?');
 assert.match(body,/fueleconomy\.gov isn.t answering/);assert.match(body,/Internet Archive/);assert.match(body,/2\.2 MB download/);
 assert.equal(await p.evaluate(()=>__epaList.downloads.length),0,'nothing downloaded before you say so');
 await p.click('#cfmYes');await p.waitForFunction(()=>__epaList.downloads.length===1&&__epaList.downloaded);
 // Gas / Diesel / E85 / Hydrogen / LNG: no plug-in hybrids, no battery EVs
 await waitOpts(p,'eYear',['2023','2021','2018']);
 await p.selectOption('#eYear','2021');await p.waitForFunction(()=>[...document.getElementById('eMake').options].some(o=>o.value==='Toyota'));
 await p.selectOption('#eMake','Toyota');await waitOpts(p,'eModel',['Mirai XLE','Prius','RAV4 AWD']);
 await p.selectOption('#eYear','2023');await waitOpts(p,'eMake',['Jeep']);
 await p.selectOption('#eMake','Jeep');await waitOpts(p,'eModel',['Wrangler 4dr 4WD']);
 assert(await p.evaluate(()=>__epaList.reads.some(x=>/gasketType=fuel/.test(x))),'menus asked for the Gas type');
 assert.equal(await p.locator('#cfm').count(),0,'no second popup');
 // Plug-in hybrid: only plug-in hybrids at every level
 await p.selectOption('#gAddMode','phev');await p.waitForFunction(()=>Garage.car().addMode==='phev');
 await waitOpts(p,'eYear',['2023','2021','2018']);
 await p.selectOption('#eYear','2023');await waitOpts(p,'eMake',['Jeep']);
 await p.selectOption('#eMake','Jeep');await waitOpts(p,'eModel',['Wrangler 4dr 4xe']);
 await p.selectOption('#eYear','2018');await waitOpts(p,'eMake',['Chevrolet']);await p.selectOption('#eMake','Chevrolet');await waitOpts(p,'eModel',['Volt']);
 await p.selectOption('#eYear','2021');await waitOpts(p,'eMake',['Toyota']);
 await p.selectOption('#eMake','Toyota');await waitOpts(p,'eModel',['Prius Prime','RAV4 Prime 4WD']);
 await p.selectOption('#eModel','Prius Prime');await waitOpts(p,'eOpt',['42814']);
 await p.selectOption('#eOpt','42814');await p.waitForFunction(()=>Garage.car().epaId==='42814'&&!!Garage.car().phev,null,{timeout:8000});
 assert.deepEqual(await p.evaluate(()=>[Garage.car().phev.evRangeMi,Garage.car().phev.csMpg,Garage.car().power]),[25,54,'phev'],'the record came from the saved list');
 assert.equal(await p.evaluate(()=>__epaList.newestAsks),1,'one update check');
 // battery EV type: menus from the saved list too (no plug-in hybrids)
 await p.selectOption('#gAddMode','evNone');await p.waitForFunction(()=>Garage.car().addMode==='evNone');
 await p.waitForFunction(()=>__epaList.reads.some(x=>/gasketType=ev/.test(x)));
 assert.equal((await opts(p,'eYear')).includes('2018'),false,'no 2018 battery EV in these rows (the Volt is a plug-in hybrid)');
 await discard(p);
 // a newer saved copy: offered once a day, never on mobile data
 await p.evaluate(()=>{__epaList.newest='20261218093000';__epaList.metered=true;__app.S.epaListChecked=0;});
 await p.click('#tGarage [data-car="+"]');await p.waitForFunction(()=>document.getElementById('eYear')&&document.getElementById('eYear').options.length>1);
 assert.equal(await p.evaluate(()=>[__epaList.newestAsks,__app.S.epaListChecked]).then(x=>x.join()),'1,0','metered: no check');
 await discard(p);
 await p.evaluate(()=>{__epaList.metered=false;});
 await p.click('#tGarage [data-car="+"]');
 const up=await dialog(p,'Update the EPA vehicle list?');assert.match(up,/Dec 18, 2026[\s\S]*Nov 29, 2026/,'names both dates: '+up);
 await p.click('#cfmYes');await p.waitForFunction(()=>__epaList.downloads.at(-1)==='20261218093000'&&__epaList.archived==='20261218093000');
 await discard(p);
 await p.evaluate(()=>{__epaList.newest='20261220000000';});
 await p.click('#tGarage [data-car="+"]');await p.waitForFunction(()=>document.getElementById('eYear')&&document.getElementById('eYear').options.length>1);
 assert.equal(await p.locator('#cfm').count(),0,'not again the same day');assert.equal(await p.evaluate(()=>__epaList.newestAsks),2);
 await discard(p);
 // Settings: downloaded, the date, Delete
 await p.click('#tClose');
 await require('./settings-ui')(p,'downloads');await p.waitForSelector('#epaListSettings');
 assert.match(await p.textContent('#epaListStatus'),/^Downloaded · saved by the Internet Archive on Dec 18, 2026 · 50,744 vehicles · 21 MB on this phone$/);
 assert.equal(await p.textContent('#epaListDownload'),'Update');
 await p.click('#epaListDelete');await dialog(p,'Delete the EPA vehicle list?');await p.click('#cfmYes');
 await p.waitForFunction(()=>document.getElementById('epaListStatus').textContent==='Not downloaded.');assert.equal(await p.evaluate(()=>__epaList.deleted),1);
 // Download from Settings: asks the Internet Archive for its newest copy first
 await p.evaluate(()=>{__epaList.newest='20261220000000';});await p.click('#epaListDownload');
 await p.waitForFunction(()=>/Dec 20, 2026/.test(document.getElementById('epaListStatus').textContent));assert.equal(await p.evaluate(()=>__epaList.downloads.at(-1)),'20261220000000');
 assert.deepEqual(errors,[]);await p.close();
}console.log('320/448px site 503: asks before downloading the EPA list; Gas and Plug-in hybrid menus list only their vehicles (real EPA rows); record from the list; newer copy offered once a day, not on mobile data; Data downloads status / Update / Delete; Edit car, Reorder cars, + Add car on one row');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
