// Consumer / Commercial (vehicleuse.js) on NHTSA's real answers for 2022: no empty category, only fuels that exist, consumer
// vehicles left to the EPA's side, and what the app fills in from the kind of vehicle.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const U=require('../assets/web/vehicleuse.js'),R=require('../assets/web/rig.js'),F=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/nhtsa-commercial.json'),'utf8'));
const mk=(k,t)=>U.makes(k,t,U.KINDS[k].types.flatMap(x=>F.makes[x].map(([i,n])=>({value:String(i),text:n})))),md=(k,t,name)=>{const m=mk(k,t).find(x=>x.name===name);assert(m,k+' '+t+' has '+name);return U.models(k,t,name,U.KINDS[k].types.flatMap(x=>(F.models[m.value+'|'+x]||[]).map(n=>({value:x+n,text:n})))).map(x=>x.text);};
// category names: only the fuels in them; the EPA's natural gas is CNG, never LNG
assert.equal(U.MODES.commercial['c-fuel'],'Gas / Diesel');assert.equal(U.MODES.consumer.fuel,'Gas / Diesel / E85 / CNG / Hydrogen');
for(const s of ['consumer','commercial'])for(const l of Object.values(U.MODES[s]))assert.doesNotMatch(l,/LNG/);
// every kind offered in a category has makes with models in it
for(const t of ['fuel','ev'])for(const k of U.kindsFor(t))assert(mk(k,t).some(m=>md(k,t,m.name).length),t+' '+k+' is empty');
assert(!U.kindsFor('ev').includes('motorhome'));
// consumer makes and EPA-rated models aren't here; heavy ones are
const s=mk('straight','fuel').map(x=>x.name);for(const n of ['TOYOTA','HONDA','TESLA','NIKOLA','BYD'])assert(!s.includes(n),n);
assert(md('straight','fuel','FORD').includes('F-650'));for(const n of ['F-150','Ranger','Maverick','Motorhome Chassis'])assert(!md('straight','fuel','FORD').includes(n),n);
assert(!md('light','fuel','RAM').includes('1500')&&md('light','fuel','RAM').includes('3500'));assert.deepEqual(md('light','fuel','FREIGHTLINER'),['Sprinter']);
assert(md('semi','fuel','FREIGHTLINER').includes('Cascadia'));assert(!md('semi','fuel','FREIGHTLINER').some(n=>/Sprinter|Electric|Motor Home/.test(n)));
assert(md('motorhome','fuel','FREIGHTLINER').every(n=>/Motor Home/.test(n)));assert.deepEqual(md('motorhome','fuel','FORD'),['Motorhome Chassis']);
// electric: what NHTSA names so; a diesel hybrid isn't
assert.deepEqual(md('semi','ev','FREIGHTLINER'),['Electric 106" Day cab','Electric 126" Day cab']);assert.deepEqual(md('bus','ev','MOTOR COACH INDUSTRIES'),['Battery Electric']);assert(md('bus','fuel','MOTOR COACH INDUSTRIES').includes('Diesel / Electric Hybrid'));
assert(md('semi','ev','BYD').includes('Electric Truck Tractor')&&!md('semi','ev','BYD').some(n=>/Fuel Cell/.test(n)));
assert.equal(U.nice('FREIGHTLINER'),'Freightliner');assert.equal(U.nice('GMC'),'GMC');assert.equal(U.nice('VOLVO TRUCK'),'Volvo Truck');
// what follows from the kind, and what you changed stays
const c={use:'commercial'};U.setKind(c,'semi');assert.deepEqual([c.largeVehicle,c.commercialTruck,R.vehicleClass(c)],['semi',true,'semi']);
U.setKind(c,'motorhome');assert.deepEqual([c.largeVehicle,c.commercialTruck],['motorhome',undefined]);U.setKind(c,'light');assert.deepEqual([c.largeVehicle,c.commercialTruck],[undefined,true]);
delete c.commercialTruck;U.setKind(c,'straight');assert.equal(c.commercialTruck,undefined,'you turned weigh stations off');U.setKind(c,'bus');c.commercialTruck=true;U.setKind(c,'motorhome');assert.equal(c.commercialTruck,true,'you turned them on');
c.useKind='semi';R.newVehicle(c);U.keepKind(c);assert.equal(c.largeVehicle,'semi');
for(const [b,k] of [['Truck-Tractor','semi'],['Motorhome','motorhome'],['Incomplete - Motor Home Chassis','motorhome'],['Incomplete - Bus Chassis','bus'],['School Bus','bus'],['Incomplete - Cutaway','straight'],['Truck','straight'],['Pickup',''],['Sedan/Saloon',''],['','']])assert.equal(U.kindOf(b),k,b);
assert.deepEqual(U.missing({}),[]);assert.deepEqual(U.missing({use:'commercial'}),['kind','fuel','city','hwy']);assert.deepEqual(U.missing({use:'commercial',useKind:'semi',power:'diesel',obs:{city:6,hwy:9}}),[]);
console.log('consumer and commercial categories on real NHTSA data: no empty one, only the fuels they have, the kind fills in size class and weigh stations without undoing yours');
