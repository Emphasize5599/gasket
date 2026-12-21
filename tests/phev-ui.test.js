// Plug-in hybrids in the Garage (phev.js): Add car → Plug-in hybrid fills car.phev from the EPA record; the electric
// range and usable battery can be overridden and stay through a second EPA match; a non-plug-in version is refused;
// a saved gas car the EPA calls a plug-in hybrid is offered the setup, never converted; Settings has the home rate.
// Waits on state (car fields, elements), never on animations.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const ui=require('./onboarding-ui');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){
 const p=await b.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.stack));await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await ui(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await p.evaluate(()=>{
  // real EPA records (vehicles.csv, archived 2026-11-29), values as strings like the web service
  const R={
   prime:{id:'42814',year:'2021',make:'Toyota',model:'Prius Prime',baseModel:'Prius Prime',atvType:'Plug-in Hybrid',fuelType:'Regular Gas and Electricity',fuelType1:'Regular Gasoline',city08:'55',highway08:'53',comb08:'54',cityE:'23.0',highwayE:'28.0',combE:'25.0',rangeA:'25',phevBlended:'true',charge240:'2.0',displ:'1.8',cylinders:'4',trany:'Automatic (variable gear ratios)',drive:'Front-Wheel Drive',VClass:'Midsize Cars',evMotor:'22 and 53 kW AC Induction'},
   gasPrius:{id:'42813',year:'2021',make:'Toyota',model:'Prius Prime',baseModel:'Prius Prime',atvType:'Hybrid',fuelType:'Regular',fuelType1:'Regular Gasoline',city08:'54',highway08:'50',comb08:'52',displ:'1.8',cylinders:'4',trany:'Automatic (variable gear ratios)',drive:'Front-Wheel Drive',VClass:'Midsize Cars'},
   jeep:{id:'46252',year:'2023',make:'Jeep',model:'Wrangler 4dr 4xe',baseModel:'Wrangler',atvType:'Plug-in Hybrid',fuelType1:'Regular Gasoline',city08:'20',highway08:'20',comb08:'20',combE:'68.0',rangeA:'22',phevBlended:'true',charge240:'2.4',displ:'2.0',cylinders:'4',trany:'Automatic 8-spd',drive:'4-Wheel Drive',VClass:'Small Sport Utility Vehicle 4WD'}};
  window.__epaReads=[];
  const menu=xs=>({menuItem:xs.map(x=>Array.isArray(x)?{text:x[0],value:x[1]}:{text:x,value:x})});
  __mocks.epa=url=>url.includes('menu/year')?menu(['2021']):url.includes('menu/make')?menu(['Toyota']):url.includes('menu/model')?menu(['Prius Prime']):url.includes('menu/options')?menu([['Auto (AV), 4 cyl, 1.8 L, PHEV','42814'],['Auto (AV), 4 cyl, 1.8 L','42813']]):{menuItem:[]};
  __mocks.siteRead=(k,a)=>k!=='brave'?{error:'none'}:a.kind==='trims'?{text:'Trims: LE, XLE, Limited',src:'ai'}:{gal:11.3,src:'ai'};
  const fetch=__app.N.fetchJson;__app.N.fetchJson=(id,url)=>{const m=url.match(/\/vehicle\/(\d+)$/),r=m&&Object.values(R).find(x=>x.id===m[1]);if(r){__epaReads.push(r.id);setTimeout(()=>onNativeResult(id,{body:JSON.stringify(r)}),0);return;}fetch(id,url);};
 });
 // Settings → Savings → Home charging: the home electricity rate (default 0.18 $/kWh)
 assert.equal(await p.evaluate(()=>__app.S.homeKwhPrice),0.18,'default');
 await require('./settings-ui')(p,'savings');await p.waitForSelector('#homeKwhPrice');
 assert.equal(await p.inputValue('#homeKwhPrice'),'0.18');assert.equal(await p.evaluate(()=>{const r=document.getElementById('homeKwhPrice').getBoundingClientRect();return r.width>0&&r.right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth;}),true,'the field fits');
 await p.fill('#homeKwhPrice','0.135');await p.click('#sDone');await p.waitForFunction(()=>__app.S.homeKwhPrice===0.135);
 assert.equal(await p.evaluate(()=>JSON.parse(__app.N.loadSettings()).homeKwhPrice),0.135,'saved');
 await ui.openTrip(p);await p.click('#tGarage [data-car="+"]');await p.waitForSelector('#gAddMode');
 assert.equal(await p.evaluate(()=>[...document.getElementById('gAddMode').options].some(o=>o.value==='phev'&&o.text==='Plug-in hybrid')),true,'the vehicle type is offered');
 await p.selectOption('#gAddMode','phev');await p.waitForFunction(()=>Garage.car().addMode==='phev'&&Garage.car().power==='phev');
 for(const [id,value] of [['eYear','2021'],['eMake','Toyota'],['eModel','Prius Prime']]){await p.waitForFunction(([id,value])=>[...document.getElementById(id).options].some(o=>o.value===value),[id,value]);await p.selectOption('#'+id,value);}
 // a version that isn't the plug-in is refused under this type
 await p.waitForFunction(()=>[...document.getElementById('eOpt').options].some(o=>o.value==='42813'));await p.selectOption('#eOpt','42813');
 await p.waitForFunction(()=>/isn.t a plug-in hybrid/.test((document.getElementById('eMsg')||{}).textContent||''));
 assert.equal(await p.evaluate(()=>!Garage.car().phev&&!Garage.car().epaId),true,'nothing set from the non-plug-in version');
 await p.selectOption('#eOpt','42814');await p.waitForFunction(()=>Garage.car().epaId==='42814'&&!!Garage.car().phev);
 assert.deepEqual(await p.evaluate(()=>Garage.car().phev),{evRangeMi:25,kwhPer100mi:25,usableKwh:null,blended:true,csMpg:54,charge240h:2},'car.phev from the EPA');
 assert.deepEqual(await p.evaluate(()=>[Garage.car().power,Garage.car().epa.comb]),['phev',54],'gas mileage stays the charge-sustaining number');
 await p.waitForSelector('#gPhev #gPhevUsable');
 assert.match(await p.textContent('#gPhev'),/25 mi[\s\S]*Electric range \(EPA\)[\s\S]*54 mpg[\s\S]*Blended/);
 // overrides: an older battery
 // a background redraw (trim / tank lookups) can replace a field between typing and leaving it: type again until it sticks
 const typeIn=async(sel,value,key,want)=>{for(let t=0;t<5;t++){await p.fill(sel,value);await p.press(sel,'Tab');try{await p.waitForFunction(([k,w])=>Garage.car().phev[k]===w,[key,want],{timeout:1500});return;}catch(e){}}throw new Error(sel+' never saved '+value);};
 await typeIn('#gPhevUsable','5.6','usableKwh',5.6);
 await typeIn('#gPhevRange','19','evRangeMi',19);
 assert.equal(await p.inputValue('#gPhevUsable'),'5.6','shown after the redraw');
 // the same car matched again (as a VIN refresh does): the overrides stay
 await p.evaluate(()=>{const c=Garage.car();c.epaId='';});await p.selectOption('#eOpt','42813').catch(()=>{});
 await p.waitForFunction(()=>/isn.t a plug-in hybrid/.test(document.getElementById('eMsg').textContent));
 await p.selectOption('#eOpt','42814');await p.waitForFunction(()=>Garage.car().epaId==='42814');
 assert.deepEqual(await p.evaluate(()=>[Garage.car().phev.usableKwh,Garage.car().phev.evRangeMi,Garage.car().phevEpa.evRangeMi]),[5.6,19,25],'overrides kept through a second match');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('#gPhev input,#gPhev .epa-tiles>div')].every(e=>e.getBoundingClientRect().right<=innerWidth+0.5)),true,'fits at '+width);
 await p.waitForSelector('#gTrimSel:not([disabled])');await p.selectOption('#gTrimSel','LE');await p.waitForFunction(()=>Garage.car().trim==='LE'&&+Garage.car().tank===11.3,null,{timeout:8000});
 await p.waitForFunction(()=>!document.getElementById('gSave').disabled,null,{timeout:8000});await p.click('#gSave');await p.waitForSelector('.car-edit',{state:'detached'});
 await p.waitForSelector('#gPhevLine');assert.match(await p.textContent('#gPhevLine'),/19 mi on the battery, 25 kWh per 100 mi, 5.6 kWh usable, 54 mpg/);
 // a saved car from before: matched as an EPA plug-in hybrid (power phev), no plug-in numbers yet: offered, not converted
 await p.evaluate(()=>{const S=__app.S;S.cars.push({id:'jeep23',name:'2023 Jeep Wrangler 4dr 4xe',year:2023,make:'Jeep',model:'Wrangler 4dr 4xe',epaBase:'Wrangler',trim:'Rubicon',epaId:'46252',addMode:'fuel',power:'phev',type:'suv',grade:'regular',tank:17.2,epa:{city:20,hwy:20,comb:20,fuel:'Regular Gasoline'},obs:{},entries:[],info:{}});S.carId='jeep23';__app.save();Garage.redraw();});

 await p.waitForSelector('#tGarage [data-phev-offer="tile"]');
 assert.deepEqual(await p.evaluate(()=>[__epaReads.filter(x=>x==='46252').length,!!Garage.car().phev,!!Garage.car().phevEpa]),[1,false,true],'read once, offered, not converted');
 await p.click('[data-phev-offer="tile"] [data-phev="no"]');await p.waitForSelector('[data-phev-offer]',{state:'detached'});
 assert.equal(await p.evaluate(()=>!Garage.car().phev&&Garage.car().phevDeclined==='46252'),true,'Not now keeps it a gas car');
 await p.evaluate(()=>{delete Garage.car().phevDeclined;Garage.redraw();});
 await p.waitForSelector('[data-phev-offer="tile"] [data-phev="yes"]');await p.click('[data-phev-offer="tile"] [data-phev="yes"]');
 await p.waitForSelector('#gPhevLine');assert.equal(await p.evaluate(()=>Garage.car().phev.evRangeMi),22,'set up when asked');
 assert.equal(await p.evaluate(()=>JSON.parse(__app.N.loadSettings()).cars.find(c=>c.id==='jeep23').phev.csMpg),20,'saved');
 assert.equal(await p.evaluate(()=>__app.S.cars.find(c=>c.id==='corolla20').phev),undefined,'other cars untouched');
 assert.deepEqual(errors,[]);await p.close();
}console.log('320/448px Plug-in hybrid type fills car.phev from the EPA, refuses a non-plug-in version, keeps battery / range overrides through a second match, offers (never converts) a saved EPA plug-in hybrid');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
