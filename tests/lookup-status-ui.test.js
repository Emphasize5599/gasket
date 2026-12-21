// Owner on 0.0.655 (2025 RAV4 PHEV): "lookups took a long time to start and seemed to run in the background", with no
// "looking up" messages. The first read of the saved EPA list and the picked version's record now show in the status bar and
// in the Year / make / model tile (also after the editor is rebuilt), a hanging fueleconomy.gov doesn't hold the record up,
// and Brave is asked about the tank before the spare, once, with the trim. Real EPA rows. Waits on state.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const ui=require('./onboarding-ui'),epa=require('./epa-rows'),extra=JSON.parse(fs.readFileSync(path.join(__dirname,'epa-rows-phev.json'),'utf8'));
const has=(p,id,v)=>p.waitForFunction(([id,v])=>{const e=document.getElementById(id);return e&&[...e.options].some(o=>o.value===v);},[id,v],{timeout:8000});
const pick=async(p,id,v)=>{await has(p,id,v);await p.selectOption('#'+id,v);};
const status=p=>p.evaluate(()=>({bar:(document.getElementById('taskHub')&&!document.getElementById('taskHub').classList.contains('hidden')?document.getElementById('jobBar').dataset.fullText:'')||'',tile:(document.getElementById('epaLoading')||{}).textContent||''}));
const until=(p,fn,arg,what)=>p.waitForFunction(fn,arg,{timeout:6000}).catch(async()=>{throw new Error(what+': '+JSON.stringify(await status(p)));});
const both=re=>[([a])=>{const h=document.getElementById('taskHub'),t=document.getElementById('epaLoading'),r=new RegExp(a);return h&&!h.classList.contains('hidden')&&r.test(h.textContent)&&t&&r.test(t.textContent)&&!!t.querySelector('.pbar,.ind-load,.parse-load');},[re]];
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){
 const p=await b.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.stack));await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await ui(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await epa.install(p,{downloaded:true,rows:extra});
 await p.evaluate(()=>{__app.S.epaListChecked=Date.now();window.__asked=[];window.__hold={first:true};window.__site=[];
  // answers wait until the test lets them go, so what's on screen meanwhile can be read
  __mocks.siteRead=(k,a)=>{if(k!=='brave')return {error:'none'};const kind=a.kind||'tank';__asked.push(kind+' '+decodeURIComponent(a.url).replace(/^.*?q=/,''));return kind==='trims'?{text:'Trims: SE, XSE',src:'ai'}:kind==='spare'?{text:'Compact spare. Under the cargo floor.',src:'ai'}:{gal:14.5,text:'14.5 gallons',src:'ai'};};
  const N=__app.N,f=N.fetchJson,a=N.epaArchive,gate=(k,go)=>{const t=setInterval(()=>{if(!__hold[k]){clearInterval(t);go();}},15);};
  N.fetchJson=function(req,url){if(/fueleconomy/.test(url)){__site.push(url);return;}return f.apply(this,arguments);};   // hangs: never answers
  N.epaArchive=function(req,pth){gate(/^menu\//.test(pth)?'first':'record',()=>a.call(N,req,pth));};});
 await ui.openTrip(p);await p.waitForSelector('#tGarage [data-car="+"]');await p.evaluate(()=>{__asked.length=0;});
 await p.click('#tGarage [data-car="+"]');
 // the first read of the list (seconds on a phone)
 await until(p,...both('Reading the EPA.s saved vehicle list'),'first read of the list has no status');
 await p.evaluate(()=>{__hold.first=false;});await has(p,'eYear','2025');
 await until(p,()=>!document.getElementById('epaLoading').textContent,null,'status goes away when the menu is filled');
 await p.selectOption('#gAddMode','phev');await p.waitForFunction(()=>Garage.car().addMode==='phev');
 await pick(p,'eYear','2025');await pick(p,'eMake','Toyota');await p.evaluate(()=>{__hold.record=true;});
 await pick(p,'eModel','RAV4 PHEV AWD');   // its one version picks itself
 await until(p,...both('Looking up the 2025 Toyota RAV4 PHEV.*EPA'),'picked version has no status');
 // the editor rebuilt while it loads: the status is still there
 await p.evaluate(()=>new Promise(r=>{const close=__app.subPage('Another page','<p>x</p>');setTimeout(()=>{close();r();},150);}));await p.waitForSelector('.car-edit #eOpt');
 await until(p,...both('Looking up the 2025 Toyota RAV4 PHEV.*EPA'),'no status after the editor was rebuilt');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 // the site still hasn't answered: the saved list's record is used
 await p.evaluate(()=>{__hold.record=false;});
 await until(p,()=>Garage.car().epaId==='49160',null,'a hanging fueleconomy.gov holds the record up');
 await until(p,()=>!document.getElementById('epaLoading').textContent&&!/Looking up the 2025/.test((document.getElementById('taskHub')||{}).textContent||''),null,'status left behind');
 // the spare's question names the trim: it waits for the trim, then the tank goes first; each asked once
 await p.waitForFunction(()=>{const s=document.getElementById('gTrimSel');return s&&!s.disabled&&s.options.length>2;},null,{timeout:8000});await p.waitForTimeout(600);
 assert.deepEqual((await p.evaluate(()=>__asked)).filter(x=>!/^trims/.test(x)&&/RAV4/.test(x)),[],'nothing that names the trim is asked before you pick it');
 await p.selectOption('#gTrimSel','SE');await until(p,()=>__asked.filter(x=>/^(tank|spare)/.test(x)&&/RAV4/.test(x)).length>=2,null,'tank and spare asked');
 const order=(await p.evaluate(()=>__asked)).filter(x=>/^(tank|spare)/.test(x)&&/RAV4/.test(x));
 assert.deepEqual(order.map(x=>x.split(' ')[0]),['tank','spare'],'the tank before the spare, once each: '+JSON.stringify(order));assert(order.every(x=>/PHEV SE/.test(x)),'both name the trim');
 await p.waitForFunction(()=>+Garage.car().tank===14.5);
 assert.deepEqual(errors,[]);await p.close();
}console.log('320/448px lookup status: first list read and the picked version show in the status bar and the tile, also after a rebuild; a hanging site is passed over; the tank is asked before the spare, once, with the trim');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
