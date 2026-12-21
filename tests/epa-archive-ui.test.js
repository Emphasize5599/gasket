// 0.0.612 (owner): fueleconomy.gov was down for maintenance for days. The add-a-car menus say so, fill from the EPA list the
// Internet Archive saved (native epaArchive), and when that fails too offer NHTSA's vehicle list instead.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{
  const p=require('./editor_guard')(await b.newPage({viewport:{width:320,height:900}})),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await p.evaluate(()=>__app.S.setupDone=true);await require('./onboarding-ui')(p);
  await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));await require('./onboarding-ui').openTrip(p);
  await p.evaluate(()=>{window.__site=0;window.__archive=[];
    window.__mocks.epa=()=>{window.__site++;return {__error:'HTTP 503'};};
    const menu=xs=>JSON.stringify({menuItem:xs.map(x=>Array.isArray(x)?{text:x[0],value:x[1]}:{text:x,value:x})});
    window.__mocks.epaArchive=pth=>{window.__archive.push(pth);const u=new URL(pth,'https://x/');
      const body=u.pathname.endsWith('/menu/year')?menu(['2021','2020']):u.pathname.endsWith('/menu/make')?menu(['Toyota']):u.pathname.endsWith('/menu/model')?menu(['Prius']):
        u.pathname.endsWith('/menu/options')?menu([['Auto (variable gear ratios), 4 cyl, 1.8 L','41915']]):JSON.stringify({id:'41915',year:'2020',make:'Toyota',model:'Prius',city08:'54',highway08:'50',comb08:'52',fuelType:'Regular',fuelType1:'Regular Gasoline',atvType:'Hybrid',VClass:'Midsize Cars',trany:'Automatic (variable gear ratios)',cylinders:'4',displ:'1.8'});
      return {body,archived:'20261129155802'};};});
  await p.click('[data-car="+"]');
  await p.waitForFunction(()=>document.querySelector('#eYear').options.length===3);
  const note=await p.textContent('#eMsg');
  assert.match(note,/down for maintenance/i,'says the site is down: '+note);assert.match(note,/Internet Archive/,'says where the list came from');assert.match(note,/2026/,'and its date');
  assert.equal(await p.evaluate(()=>document.querySelector('#eMsg').classList.contains('err')),false,'not an error: the menus work');
  await p.selectOption('#eYear','2020');await p.waitForFunction(()=>document.querySelector('#eMake').options.length===2);
  await p.selectOption('#eMake','Toyota');await p.waitForFunction(()=>document.querySelector('#eModel').options.length===2);
  await p.selectOption('#eModel','Prius');await p.waitForFunction(()=>Garage.car().epaId==='41915');
  assert.equal(await p.evaluate(()=>Garage.car().year),2020);
  assert.equal(await p.evaluate(()=>window.__site),1,'after one failed request the next ones go straight to the saved list');
  assert(await p.evaluate(()=>window.__archive.some(x=>/^menu\/year(\?gasketType=fuel)?$/.test(x))&&window.__archive.includes('41915')),'menus and the record came from the saved list');
  // site and saved list both fail: the message says why and offers NHTSA's list
  await p.click('#gDiscard');await p.click('#cfmYes');
  await p.evaluate(()=>{window.__mocks.epaArchive=()=>({error:'the Internet Archive answered HTTP 503'});});
  await p.waitForSelector('[data-car="+"]');await p.click('[data-car="+"]');
  await p.waitForSelector('#gEpaNhtsa');
  const why=await p.textContent('#eMsg');assert.match(why,/fueleconomy\.gov/);assert.match(why,/couldn.t get the EPA.s saved list \(the Internet Archive answered HTTP 503\)/);assert.match(why,/NHTSA/);
  await p.click('#gEpaNhtsa');await p.waitForSelector('text=More vehicles (NHTSA)');
  assert.equal(await p.evaluate(()=>Garage.car().addMode),'custom','switched to a custom (non-EPA) vehicle');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('EPA outage: saved list fills the menus with a clear note; both down offers NHTSA');await p.close();
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
