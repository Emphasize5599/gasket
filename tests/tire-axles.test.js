/* Vehicles with more than one rear axle, truck tire sizes, and measured trailer tires. Tires saved before this read the same. */
const assert=require('node:assert/strict'),path=require('path'),{pathToFileURL}=require('url'),TM=require('../assets/web/tires.js'),TP=require('../assets/web/tirepolicy.js');
const keys=t=>TM.positions(t).map(p=>p.k).join(' '),names=t=>TM.positions(t).map(p=>p.name);
// sizes
[['295/75 R22.5','295/75R22.5'],['225/70r19.5','225/70R19.5'],['11R24.5','11R24.5'],['11 r 22.5','11R22.5'],['10.00-20','10.00R20'],['195/65-15','195/65R15'],['P195/65R15','195/65R15'],['LT245/75R17','245/75R17'],['hello',''],['','']].forEach(x=>assert.equal(TM.normSize(x[0]),x[1],x[0]));
assert.equal(TM.catalogSize('295/75R22.5'),false);assert.equal(TM.catalogSize('195/65R15'),true);
const inch=s=>TM.tireFootprint(s).diameter*12;assert.ok(Math.abs(inch('11R24.5')-43.4)<.5&&TM.tireFootprint('11R24.5').known);assert.ok(Math.abs(inch('295/75R22.5')-39.9)<.3);
// old saves: same keys, same names
assert.equal(keys({}),'lf rf lr rr');assert.equal(keys({corners:{dually:true}}),'lf rf lr lri rri rr');assert.equal(names({corners:{dually:true}})[2],'Driver rear, outer');assert.equal(names({})[2],'Driver rear');
// semi, coach with a tag axle
const semi={corners:{dually:true,axles:[{dual:true}]}},coach={corners:{dually:true,axles:[{dual:false}]}};
assert.equal(keys(semi),'lf rf lr lri rri rr r2lo r2li r2ri r2ro');assert.equal(names(semi)[2],'Driver rear axle 1, outer');assert.equal(names(semi)[9],'Passenger rear axle 2, outer');
assert.equal(keys(coach),'lf rf lr lri rri rr r2l r2r');assert.equal(names(coach)[7],'Passenger rear axle 2');assert.equal(TM.dualPairs(semi).length,4);assert.equal(TM.dualPairs(coach).length,2);
assert.equal(TM.extraAxles({corners:{axles:[{},{},{},{}]}}).length,2,'at most three rear axles');
// truck tires: no mileage warranty to ask for; a car's still is
const one=type=>({type,corners:{split:true,mode:'miles',lf:{miles:50000,rotated:'yes',dot:'2224'}}});
const lf=t=>TM.needs(t,TM.positions(t)[0]);assert.deepEqual(lf(one('Commercial Steer')),[]);assert.deepEqual(lf(one('Touring All-Season')),['warranty']);
assert.ok(TM.depthAt(one('Commercial Drive'),TM.positions(one('Commercial Drive'))[0])>20,'a truck drive tire starts deep');
// a trailer measured by depth, on a vehicle that goes by miles
const T={towMode:true,corners:{split:true,mode:'miles'},trailers:[{id:'x',name:'Van',hooked:true,axles:1,per:2,split:true,mode:'depth'}]};T.corners['x:a1l']={depth:7,dot:'2224'};
const xp=TM.positions(T).filter(p=>p.trailer);assert.equal(TM.depthAt(T,xp[0]),7);assert.deepEqual(TM.needs(T,xp[1]),['depth']);
// findings: whole axles by name, a mismatched pair, and none of the car's "better pair on the rear" advice
const S={size:'295/75R22.5',type:'Commercial Drive',corners:Object.assign({split:true,mode:'depth'},semi.corners)};TM.positions(S).forEach((p,i)=>{S.corners[p.k]={depth:i<2?16:14,dot:'2224'};});S.corners.r2li.depth=22;
const facts=TP.evaluate(TP.snapshot({year:2024,largeVehicle:'semi',info:{drive:'rwd'},tires:S},TM),TM);const said=(facts.facts||facts).map(f=>f.id+' '+f.text).join('\n');
assert.match(said,/Front tires: measured 16/);assert.match(said,/driver-side duals on rear axle 2 differ by 8\/32/);assert.doesNotMatch(said,/better pair belongs|drive tires don/i);
(async()=>{const {chromium}=require('playwright'),b=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){const p=await b.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(pathToFileURL(path.resolve(__dirname,'../assets/web/index.html')).href);await require('./onboarding-ui')(p);
 await p.evaluate(()=>{const S=__app.S;S.cars=[{id:'big',year:2024,make:'Test',model:'Tractor',name:'Tractor',addMode:'custom',entryMode:'custom',use:'commercial',useKind:'semi',largeVehicle:'semi',type:'truck',power:'diesel',grade:'diesel',tank:120,obs:{city:6,hwy:8},entries:[],info:{drive:'rwd'},tires:{size:'',towMode:true,spare:{kind:'none'},corners:{dually:true},trailers:[{id:'v',name:'Van',hooked:true,axles:2,per:4,type:'Commercial Trailer',size:'295/75R22.5',split:true}]}},{id:'small',year:2024,make:'Test',model:'Car',name:'Car',addMode:'custom',entryMode:'custom',type:'car',power:'gas',grade:'regular',tank:12,obs:{city:20,hwy:30},entries:[],info:{},tires:{size:'195/65R15',spare:{kind:'none'}}}];S.carId='big';Garage.redraw();});
 await require('./onboarding-ui').openTrip(p);await p.evaluate(()=>{document.querySelector('#gTires').open=true;});await p.click('#tzDet');await p.waitForSelector('#tzAxles');
 await p.fill('#tzSize','295/75 r22.5');await p.press('#tzSize','Tab');await p.waitForFunction(()=>document.querySelector('#tzSize').value==='295/75R22.5');
 await p.click('[data-axn="2"]');await p.waitForSelector('[data-axd="1"]');assert.equal(await p.locator('[data-axd="1"].on').innerText(),'4 (dual)','a second axle starts like the first');
 assert.equal(await p.locator('#tzModelT').count(),1,'a truck tire\u2019s model is typed: there\u2019s no catalog for it');
 await p.click('[data-same="0"]');await p.waitForSelector('[data-tire="r2lo"]');await p.click('[data-by="depth"]');await p.waitForSelector('[data-corner="r2ro"]');assert.equal(await p.locator('[data-corner]').count(),10);assert.equal(await p.locator('#tzDually').count(),0,'one place to say it');
 await p.selectOption('[data-corner="r2lo"]','26');await p.fill('[data-dot="r2lo"]','2224');await p.press('[data-dot="r2lo"]','Tab');await p.waitForFunction(()=>document.querySelector('[data-dot="r2lo"]').value==='2224');
 assert.equal(await p.locator('[data-car-wheel^="r2"]').count(),4,'drawn too');
 assert.ok(await p.evaluate(()=>{const s=document.querySelector('[data-corner="r2lo"]'),c=document.createElement('canvas').getContext('2d'),q=getComputedStyle(s);c.font=q.font;return c.measureText('26/32').width+parseFloat(q.paddingLeft)+parseFloat(q.paddingRight)+20<=s.clientWidth;}),'the depth isn\u2019t cut off');
 await p.click('[data-axd="1"][data-dual="0"]');await p.waitForFunction(()=>document.querySelectorAll('[data-corner]').length===8);
 assert.ok(await p.evaluate(()=>{const b=document.querySelector('.sub-body');return b.scrollWidth<=b.clientWidth;}),'no sideways scroll');
 await p.evaluate(()=>window.onBack());const dis=await p.waitForSelector('#cfmYes',{timeout:700}).catch(()=>null);if(dis)await dis.click();await p.waitForFunction(()=>!document.querySelector('#tzAxles'));
 // the trailer, measured
 await p.click('#tzTr_v');await p.waitForSelector('#ttBy');await p.click('[data-tr-by="depth"]');await p.waitForSelector('[data-tr-corner="v:a2ro"]');assert.equal(await p.locator('[data-tr-corner]').count(),8);
 await p.selectOption('[data-tr-corner="v:a1lo"]','9');await p.waitForFunction(()=>Garage.car().tires.corners['v:a1lo'].depth===9);assert.ok(await p.evaluate(()=>{const b=document.querySelector('.sub-body');return b.scrollWidth<=b.clientWidth;}));
 await p.evaluate(()=>window.onBack());await p.waitForFunction(()=>!document.querySelector('#ttBy'));
 // each rear tire's own page: a truck tire asks for no warranty
 await p.evaluate(()=>{const t=Garage.car().tires;t.type='Commercial Drive';t.corners.split=true;t.corners.mode='miles';t.corners.axles=[{dual:true}];Garage.redraw();});await p.click('#tzDet');await p.click('[data-tire="r2li"]');await p.waitForSelector('#tpMiles');assert.equal(await p.locator('#tpWarranty').count(),0);await p.fill('#tpMiles','50000');await p.press('#tpMiles','Tab');await p.waitForFunction(()=>document.querySelector('#tpMiles').value==='50000');
 await p.evaluate(()=>window.onBack());await p.waitForSelector('#tzAxles');await p.evaluate(()=>window.onBack());{const d=await p.waitForSelector('#cfmYes',{timeout:700}).catch(()=>null);if(d)await d.click();}await p.waitForFunction(()=>!document.querySelector('#tzAxles'));
 // a car sees none of this
 await p.evaluate(()=>{__app.S.carId='small';Garage.redraw();document.querySelector('#gTires').open=true;});await p.click('#tzDet');await p.waitForSelector('#tzSame');assert.equal(await p.locator('#tzAxles').count(),0);
 assert.deepEqual(errors,[]);await p.close();}console.log('tires: rear axles, truck sizes, measured trailers; older saves unchanged');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
