// A lookup's answer that lands while you're typing in the car editor: the text and the cursor stay, and leaving the box saves it.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{
 const p=await b.newPage({viewport:{width:320,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.stack));await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await require('./onboarding-ui')(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await p.evaluate(()=>{CarPics.ensure=()=>Promise.resolve();window.__late=[];const N=__app.N;const f=N.siteRead;N.siteRead=function(id,k,u,a){if(k==='brave'){__late.push(id);return;}return f.apply(this,arguments);};
  __mocks.epa=u=>{const m=x=>({menuItem:x.map(v=>({value:v,text:v}))});return u.includes('menu/year')?m(['2024']):u.includes('menu/make')?m(['Ford']):u.includes('menu/model')?m(['Edge']):u.includes('menu/options')?{menuItem:[{value:'1',text:'Auto'}]}:{id:1,year:2024,make:'Ford',model:'Edge',city08:21,highway08:28,comb08:23,fuelType1:'Regular Gasoline'};};});
 await require('./onboarding-ui').openTrip(p);await p.click('#tGarage [data-car="+"]');for(const [id,v] of [['eYear','2024'],['eMake','Ford'],['eModel','Edge'],['eOpt','1']]){await p.waitForFunction(([i,v])=>[...document.getElementById(i).options].some(o=>o.value===v),[id,v]);await p.selectOption('#'+id,v);}
 await p.waitForFunction(()=>Garage.car().epaId==='1');await p.click('#gNoTrim');await p.waitForFunction(()=>!document.querySelector('#gTank').disabled&&__late.length>0);
 // typed as a person does, with the answer ("nothing found") landing after the first digit
 await p.focus('#gTank');await p.keyboard.type('1');await p.evaluate(()=>{const n=document.querySelector('#gTank');n.__old=1;Garage.redraw();});assert.equal(await p.evaluate(()=>!!document.querySelector('#gTank').__old),false,'the box was really replaced');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'gTank','the cursor stays');await p.keyboard.type('8.5');assert.equal(await p.inputValue('#gTank'),'18.5');
 await p.evaluate(()=>Garage.redraw());assert.equal(await p.inputValue('#gTank'),'18.5');await p.click('#gName',{position:{x:30,y:15}});await p.waitForFunction(()=>Garage.car().tank===18.5&&Garage.car().tankSrc==='you entered it');await p.waitForFunction(()=>!document.querySelector('#gSave').disabled,null,{timeout:10000}).catch(()=>{throw Error('Save stays off without typing it again');});   // the redraw that turns it on waits for the tap to end
 await p.waitForTimeout(50);assert.equal(await p.evaluate(()=>document.activeElement.id),'gName','the next box keeps the cursor too');
 // text: the cursor stays where it was; a box that was left keeps nothing back
 await p.keyboard.type('Bg Blue');for(let i=0;i<6;i++)await p.keyboard.press('ArrowLeft');await p.evaluate(()=>Garage.redraw());await p.keyboard.type('i');assert.equal(await p.inputValue('#gName'),'Big Blue');await p.keyboard.press('Tab');await p.waitForFunction(()=>Garage.car().nick==='Big Blue');
 await p.fill('#gTank','-4');await p.press('#gTank','Tab');await p.waitForFunction(()=>document.querySelector('#gTank').value==='');await p.waitForFunction(()=>document.querySelector('#gSave').disabled&&!document.querySelector('#gTank').value,null,{timeout:5000});   // a refused number isn't brought back
 // a redraw during a tap waits for the tap to end: go on once the box has really been replaced
 const replaced=async sel=>{await p.evaluate(s=>{document.querySelector(s).__old=1;Garage.redraw();},sel);await p.waitForFunction(s=>{const e=document.querySelector(s);return e&&!e.__old;},sel);};
 // a mileage log entry is saved by its button: boxes you've left are kept too, then cleared once it's added
 await p.fill('#gTank','18.5');await p.press('#gTank','Tab');await p.waitForFunction(()=>!document.querySelector('#gSave').disabled);await p.click('#gSave');await p.waitForFunction(()=>!document.querySelector('.car-edit'));
 await p.evaluate(()=>{document.querySelector('#gObs').open=true;document.querySelector('#oAdd').open=true;});await p.waitForTimeout(50);
 await p.fill('#lMpg','31.5');await p.selectOption('#lKind','city');await p.evaluate(()=>{const d=document.querySelector('#lDate');d.value='2026-01-02';d.dispatchEvent(new Event('change',{bubbles:true}));});await p.focus('#lSpeed');await p.keyboard.type('6');
 await replaced('#lMpg');await p.keyboard.type('5');
 assert.deepEqual(await p.evaluate(()=>['lMpg','lKind','lDate','lSpeed'].map(k=>document.getElementById(k).value)),['31.5','city','2026-01-02','65'],'the whole entry is kept');
 await p.click('#lAdd');await p.waitForFunction(()=>Garage.car().entries.length===1);assert.deepEqual(await p.evaluate(()=>{const e=Garage.car().entries[0];return [e.mpg,e.kind,e.date,e.speed];}),[31.5,'city','2026-01-02',65]);
 await replaced('#lMpg');assert.deepEqual(await p.evaluate(()=>['lMpg','lKind','lSpeed'].map(k=>document.getElementById(k).value)),['','highway',''],'the next entry starts empty');
 // the charging curve's boxes
 await p.evaluate(()=>{const S=__app.S;S.cars=[{id:'ev',year:2024,make:'Test',model:'Car',name:'EV',trim:'A',addMode:'custom',entryMode:'custom',type:'car',power:'ev',grade:'electric',tank:70,obs:{city:3.5,hwy:3},entries:[],info:{},dcPack:'manual',dcPackName:'Mine'}];S.carId='ev';Garage.redraw();});
 await p.click('#gEdit');await p.waitForSelector('#gEnergy');await p.evaluate(()=>{document.querySelector('#gEnergy').open=true;});await p.focus('[data-dc-pct="50"]');await p.keyboard.type('1');await replaced('[data-dc-pct="50"]');
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.dcPct),'50','the cursor stays in the curve');await p.keyboard.type('20');assert.equal(await p.inputValue('[data-dc-pct="50"]'),'120');
 await p.keyboard.press('Tab');await replaced('[data-dc-pct="50"]');assert.equal(await p.inputValue('[data-dc-pct="50"]'),'120','and is saved on leaving');
 // climate: the first tap after typing a temperature counts
 await p.click('#gDiscard');if(await p.waitForSelector('#cfmYes',{timeout:500}).catch(()=>null))await p.click('#cfmYes');await p.waitForFunction(()=>!document.querySelector('.car-edit'));
 await p.evaluate(()=>{document.querySelector('#gClimate').open=true;});await p.click('#clS_winter');await p.waitForSelector('#cpTemp');await p.focus('#cpTemp');await p.keyboard.press('Control+A');await p.keyboard.type('99');
 const air=p.locator('.cl-ch[data-k="air"] [data-v="recirc"]');await air.scrollIntoViewIfNeeded();const bx=await air.boundingBox();await p.mouse.move(bx.x+bx.width/2,bx.y+bx.height/2);await p.mouse.down();await p.waitForTimeout(40);await p.mouse.up();
 await p.waitForFunction(()=>document.querySelector('.cl-ch[data-k="air"] [data-v="recirc"]').classList.contains('on'),null,{timeout:3000});assert.equal(await p.inputValue('#cpTemp'),'90','saved, within the limits');
 assert.deepEqual(errors,[]);console.log('car editor: a redraw while typing keeps the text, the cursor and the saving');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
