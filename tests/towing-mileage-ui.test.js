// The screens behind rig.js (rigui.js): a large vehicle's own size in the car editor, hidden from ordinary cars; the driver's
// own mileage while towing on the trailer page, never required, impossible numbers refused, what's missing said in words;
// both saved, exported, imported, discarded and deleted like the other rig answers.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const ui=require('./onboarding-ui'),out=process.env.SHOTS;
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{const todo=[[320,'light'],[412,'dark'],[448,'light'],[320,'dark'],[412,'light'],[448,'dark']];await Promise.all([0,1,2].map(async()=>{for(let next;next=todo.shift();){const [width,theme]=next;   // three pages at a time
 const p=await b.newPage({viewport:{width,height:900},deviceScaleFactor:out?2:1}),errors=[],at=`${width}-${theme}`;p.on('pageerror',e=>errors.push(e.stack));await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await p.evaluate(()=>__app.S.setupDone=true);await ui(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));await ui.openTrip(p);
 await p.evaluate(th=>{document.documentElement.dataset.theme=th;const c=Garage.car();c.obs={};c.epa={city:30,hwy:33,comb:31};c.tires={size:'195/65R15',sizeSrc:'user',towMode:true,corners:{},spare:{kind:'none'},trailers:[{id:'camp',name:'Camper',hooked:true,axles:2,per:2,size:'205/75R15',warrantyMi:1}]};__app.save();Garage.redraw();},theme);
 const put=async(id,v)=>{await p.fill('#'+id,String(v));await p.press('#'+id,'Tab');},text=id=>p.textContent('#'+id),rig=()=>p.evaluate(()=>Rig.of(Garage.car(),[])),fuel=()=>p.evaluate(()=>Rig.fuel(Garage.car())),need=()=>p.evaluate(()=>Rig.needsTruckRoute(Garage.car()));
 const fits=async why=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.sub-page .sub-body')].every(e=>e.scrollWidth<=e.clientWidth)),true,why+' fits');
 const shot=async(sel,name)=>{if(!out)return;await p.setViewportSize({width,height:2600});await p.locator(sel).scrollIntoViewIfNeeded();await p.locator(sel).screenshot({path:path.join(out,`${name}-${at}.png`)});await p.setViewportSize({width,height:900});};
 const confirm=async()=>{await p.waitForSelector('#cfm.on #cfmYes');await p.click('#cfmYes');};
 // ---- the car editor: an ordinary car has one question and no size section
 const edit=async()=>{await p.click('#gEdit');await p.waitForSelector('.car-edit #gLarge');await p.waitForFunction(()=>!Garage.trimBusy());},shut=async()=>{await p.click('.car-edit .sub-back');await p.waitForSelector('.car-edit',{state:'detached'});};
 await p.evaluate(()=>{Garage.car().tires.towMode=false;});assert.equal(await need(),false);await edit();assert.equal(await p.inputValue('#gLarge'),'no');assert.equal(await p.locator('#gSize').count(),0,'ordinary cars don\'t see it');
 await p.selectOption('#gLarge','motorhome');await p.waitForSelector('#gSize[open]');assert.equal(await need(),true);assert.match(await text('gSizeLeft'),/^4 not entered yet/);assert.equal((await rig()).heightIn,null,'no height is guessed');
 await put('gHighFt',12);assert.match(await text('gHighErr'),/Add the inches/);assert.equal((await rig()).heightIn,null);await put('gHighIn',6);assert.equal((await rig()).heightIn,150);
 await put('gLong',38);await put('gHeavy',999999);assert.match(await text('gHeavyErr'),/between 100 and 200,000.*Not saved/);
 await p.evaluate(()=>Garage.redraw());assert.equal(await p.inputValue('#gHeavy'),'999999','a redraw keeps the entry and the reason');assert.match(await text('gHeavyErr'),/Not saved/);assert.equal(await p.locator('#gSize[open]').count(),1);
 await put('gHeavy',26000);await p.click('#gSize [data-rig-yn="hazmat"][data-v="false"]');await p.click('#gSize [data-rig-yn="propane"][data-v="true"]');await put('gWide',101);
 const alone={heightIn:150,widthIn:101,lengthFt:38,weightLb:26000,hazmat:false,propane:true,missing:[],estimated:[]};assert.deepEqual(await rig(),alone);assert.match(await text('gSizeLeft'),/12 ft 6 in tall, 38 ft, 26,000 lb/);await fits('the size section');await shot('#gSize','size');
 await p.click('#gSave');await p.waitForSelector('.car-edit',{state:'detached'});assert.deepEqual(await rig(),alone,'saved');
 // Discard puts it back; "No" hides it and stops truck routes without losing the size
 await edit();await p.evaluate(()=>{document.getElementById('gSize').open=true;});await put('gLong',50);await p.click('#gDiscard');await confirm();await p.waitForSelector('.car-edit',{state:'detached'});assert.deepEqual(await rig(),alone);
 await edit();await p.selectOption('#gLarge','no');await p.waitForSelector('#gSize',{state:'detached'});assert.equal(await need(),false);assert.equal(await p.evaluate(()=>'largeVehicle' in Garage.car()),false);await p.selectOption('#gLarge','motorhome');await shut();assert.deepEqual(await rig(),alone);
 // a VIN that says so outright counts until you say no
 await p.evaluate(()=>{const c=Garage.car();delete c.largeVehicle;(c.info=c.info||{}).body='Truck-Tractor';});await edit();assert.equal(await p.inputValue('#gLarge'),'semi');await p.selectOption('#gLarge','no');assert.equal(await p.evaluate(()=>Garage.car().largeVehicle),'no');assert.equal(await need(),false);await p.selectOption('#gLarge','motorhome');await shut();
 // ---- the trailer page
 await p.evaluate(()=>{const c=Garage.car();c.info.body='';c.tires.towMode=true;Garage.redraw();});
 const open=async()=>{if(!await p.evaluate(()=>document.getElementById('gTires').open))await p.click('#gTires summary');await p.click('[data-sub="tr:camp"]');await p.waitForSelector('#ttTow');},back=async()=>{await p.click('.trailer-page .sub-back');await p.waitForSelector('.trailer-page',{state:'detached'});};
 await open();assert.equal(await text('ttTowLine'),'Not entered. To estimate it, Gasket needs the total loaded weight, the vehicle’s empty weight, the trailer’s shape, the trailer’s height and the trailer’s width.');
 // nothing is required: the page closes, and the trailer stays
 await back();assert.equal(await p.evaluate(()=>Garage.car().tires.trailers.length),1);await open();
 await p.click('#ttTow>summary');await p.waitForSelector('#ttMpg');
 for(const [id,v,re] of [['ttMpg','55',/between 2 and 40.*Not saved/],['ttMpg','1',/Not saved/],['ttMph','120',/between 35 and 85/],['ttCity','0',/Not saved/],['ttEmpty','200',/between 1,000 and 60,000/]]){await put(id,v);assert.match(await text(id+'Err'),re,id+' '+v);}
 assert.equal((await fuel()).hwyMpg,null);assert.equal((await fuel()).emptyLb,null);for(const id of ['ttMph','ttCity'])await put(id,'');
 await put('ttMpg','3.4');assert.equal((await fuel()).hwyMpg,3.4,'a loaded semi');assert.equal(await text('ttTowLine'),'3.4 mpg. Add the speed you got it at.');
 await put('ttMpg',38);assert.match(await text('ttMpgNote'),/more than the 33 mpg.*without a trailer/);await put('ttMpg',9.6);assert.equal(await text('ttMpgNote'),'');await put('ttMph',63);await put('ttCity',7.5);await put('ttMpgLb',11000);await put('ttEmpty',5200);
 assert.equal(await text('ttTowLine'),'9.6 mpg at 63 mph');
 await p.click('[data-shape="boat"]');await p.click('[data-shape="boat"]');assert.equal((await fuel()).shape,null,'the same shape again takes it back');await p.click('[data-shape="camper"]');assert.equal(await p.getAttribute('[data-shape="camper"]','aria-pressed'),'true');assert.equal(await p.locator('[data-shape]').count(),8);
 await fits('the mileage section');await shot('#ttTow','towing');
 const full=await fuel();assert.deepEqual([full.hwyMpg,full.hwyMph,full.cityMpg,full.mpgWeightLb,full.emptyLb,full.shape],[9.6,63,7.5,11000,5200,'camper']);
 // the size above it and the mileage tell each other: weight and height entered there are no longer missing here
 await put('ttMpg','');assert.match(await text('ttTowLine'),/^Not entered. To estimate it, Gasket needs the total loaded weight, the trailer’s height and the trailer’s width\.$/);await put('ttHeightFt',11);await put('ttHeightIn',0);assert.match(await text('ttTowLine'),/needs the total loaded weight and the trailer’s width\.$/);await put('ttMpg',9.6);
 // a motorhome's own height isn't dropped by "No, it isn't taller" when it is
 await p.click('#ttRig>summary');await p.click('[data-rig-veh="no"]');assert.match(await text('ttVehErr'),/You entered 12 ft 6 in/);assert.equal(await p.evaluate(()=>Garage.car().tires.vehicleHeightIn),150);assert.equal(await p.evaluate(()=>Rig.of(Garage.car()).heightIn),150);
 const done=await fuel();await back();await open();assert.equal(await p.inputValue('#ttMpg'),'9.6');assert.equal(await p.inputValue('#ttEmpty'),'5200');
 // Discard
 await p.click('#ttTow>summary');await put('ttMpg',12);await put('ttEmpty',6000);await p.click('[data-shape="van"]');await p.click('#ttDiscard');await confirm();await p.waitForSelector('.trailer-page',{state:'detached'});assert.deepEqual(await fuel(),done);
 // the app's own export, imported where the car isn't in the garage
 assert.deepEqual(await p.evaluate(()=>{const N=__app.N,S=__app.S,save=N.saveDownload,share=N.shareText;let t='';N.saveDownload=(n,m,x)=>{t=x;return 'x';};N.shareText=()=>{};__data.exportData('all');N.saveDownload=save;N.shareText=share;const id=S.carId,keep=S.cars;S.cars=[];__data.mergeData(JSON.parse(t),'all');const c=S.cars.find(x=>x.id===id),r=[Rig.fuel(c),Rig.of(c,[]),c.largeVehicle];S.cars=keep;return r;}),[done,alone,'motorhome']);
 // no EPA rating and nothing logged: it says it can't; electric: says it doesn't yet
 await p.evaluate(()=>{const c=Garage.car();c.epa=null;Rig.setCombo(c,Rig.hooked(c),'towMpg',null);});await open();assert.match(await text('ttTowLine'),/can’t estimate it: this vehicle has no EPA rating/);await back();
 await p.evaluate(()=>{Garage.car().power='ev';});await open();assert.match(await text('ttTowLine'),/^Not for electric/);await p.click('#ttTow>summary');assert.equal(await p.locator('#ttMpg').count(),0);
 // Delete takes the combination's mileage; the vehicle keeps its own size and empty weight
 await p.click('#ttDel');await confirm();await p.waitForSelector('.trailer-page',{state:'detached'});assert.deepEqual(await p.evaluate(()=>[Object.keys(Garage.car().tires.rigs),Garage.car().tires.vehicleEmptyLb]),[[''],5200]);assert.deepEqual(await rig(),alone);
 assert.deepEqual(errors,[]);await p.close();
}}));console.log('320/412/448px, light and dark: large vehicle size in the editor only when it is one; towing mileage optional, checked, explained; saved, discarded, exported and deleted');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
