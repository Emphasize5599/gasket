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
 await p.evaluate(()=>Garage.redraw());assert.equal(await p.inputValue('#gTank'),'18.5');await p.click('#gName',{position:{x:30,y:15}});await p.waitForFunction(()=>Garage.car().tank===18.5&&Garage.car().tankSrc==='you entered it');assert.equal(await p.isDisabled('#gSave'),false,'Save is on without typing it again');
 await p.waitForTimeout(50);assert.equal(await p.evaluate(()=>document.activeElement.id),'gName','the next box keeps the cursor too');
 // text: the cursor stays where it was; a box that was left keeps nothing back
 await p.keyboard.type('Bg Blue');for(let i=0;i<6;i++)await p.keyboard.press('ArrowLeft');await p.evaluate(()=>Garage.redraw());await p.keyboard.type('i');assert.equal(await p.inputValue('#gName'),'Big Blue');await p.keyboard.press('Tab');await p.waitForFunction(()=>Garage.car().nick==='Big Blue');
 await p.fill('#gTank','-4');await p.press('#gTank','Tab');await p.waitForFunction(()=>document.querySelector('#gTank').value==='');assert.equal(await p.isDisabled('#gSave'),true,'a refused number isn\u2019t brought back');
 assert.deepEqual(errors,[]);console.log('car editor: a redraw while typing keeps the text, the cursor and the saving');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
