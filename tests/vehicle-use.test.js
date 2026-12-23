// Consumer / Commercial (vehicleuse.js) on the shipped NHTSA data (commercial-data.js): no empty menu, no trailer or car in it,
// a fuel only when there is exactly one, recalls asked by NHTSA's own names, and what the app fills in from the kind.
const assert=require('node:assert/strict');
const U=require('../assets/web/vehicleuse.js'),R=require('../assets/web/rig.js'),D=require('../assets/web/commercial-data.js');
const mk=(k,t,y=2022)=>U.makes(k,t,y).map(x=>x.text),md=(k,t,m,y=2022)=>U.models(k,t,m,y).map(x=>x.text),one=(k,t,m,n,y=2022)=>U.models(k,t,m,y).find(x=>x.text===n);
// category names: only the fuels in them; the EPA's natural gas is CNG, never LNG
assert.equal(U.MODES.commercial['c-fuel'],'Gas / Diesel');assert.equal(U.MODES.consumer.fuel,'Gas / Diesel / E85 / CNG / Hydrogen');
for(const s of ['consumer','commercial'])for(const l of Object.values(U.MODES[s]))assert.doesNotMatch(l,/LNG/);
// the data says where it's from, and every line can be read
assert.match(D.vpic,/^20\d\d-\d\d$/);assert.match(D.recalls,/^20\d{6}$/);
for(const k of Object.keys(U.KINDS))for(const r of U.rows(k)){assert(r.make&&r.models.length,k+' '+r.make);for(const m of r.models)assert(m.name&&m.years.every(([a,b])=>a>=1996&&b<=D.through&&a<=b)&&/^[GDECLPHF]*$/.test(m.fuels),k+' '+r.make+' '+JSON.stringify(m));}
// every kind offered in a category has makes, no make is empty, and the ones shown first exist
for(const y of [1998,2008,2015,2022,2027,2031])for(const t of ['fuel','ev'])for(const k of U.kindsFor(t)){const all=mk(k,t,y);if(t==='fuel'||y>=2015)assert(all.length,[y,t,k]+' is empty');assert.equal(new Set(all).size,all.length);for(const m of all)assert(md(k,t,m,y).length,[y,t,k,m]+' is empty');}
for(const k in U.KINDS)for(const m of U.KINDS[k].common)assert(U.rows(k).some(r=>r.make===m),k+' has '+m);
assert(!U.kindsFor('ev').includes('motorhome'));
// a body decides the kind: tractors and straight trucks of one make differ; car makers and EPA-rated models stay on the other side
assert.deepEqual(md('semi','fuel','Ford'),['F-650','F-750']);assert(md('semi','fuel','Freightliner').includes('Cascadia'));assert(!md('semi','fuel','Freightliner').some(n=>/sprinter|MT ?\d|chassis/i.test(n)&&n!=='Sport Chassis'));
for(const n of ['F-150','Ranger','Maverick','Motorhome Chassis'])assert(!md('straight','fuel','Ford').includes(n),n);assert(md('straight','fuel','Ford').includes('F-650'));
for(const k of ['semi','straight','bus','light'])for(const n of ['Toyota','Honda','Buick','Saturn','Jeep'])assert(!U.rows(k).some(r=>r.make===n),k+' '+n);
assert(!md('light','fuel','Ram').includes('1500')&&md('light','fuel','Ram').includes('3500'));assert(md('light','fuel','GMC',2015).includes('Savana'));
// years: Tesla's Semi began in 2023
assert(!mk('semi','ev',2022).includes('Tesla')&&mk('semi','ev',2023).includes('Tesla'));
// motorhomes by the names their owners know; a trailer of the same maker, or a trailer that later took the name, isn't one
for(const [m,n,y] of [['Winnebago','Vista',2022],['Winnebago','Access',2010],['Winnebago','Voyage',2007],['Thor Motor Coach','Four Winds',2015],['Entegra','Cornerstone',2022],['Coachmen','Galleria',2022],['Jayco','Greyhawk',2022],['Forest River','Sunseeker',2020],['Forest River','Georgetown',2020],['Airstream','Interstate',2015],['Tiffin','Phaeton',2022],['Newmar','Dutch Star',2022],['Fleetwood RV','Bounder',2022],['Roadtrek','Zion',2018]])assert(one('motorhome','fuel',m,n,y),[m,n,y].join(' '));
for(const [m,n] of [['Forest River','Cedar Creek'],['Forest River','Flagstaff'],['Forest River','Cherokee'],['Forest River','Salem'],['Forest River','Sandpiper'],['Airstream','Basecamp'],['Airstream','Classic'],['Airstream','Flying Cloud'],['Winnebago','Micro Minnie'],['Winnebago','Hike'],['Coachmen','Catalina'],['Coachmen','Apex'],['Coachmen','Clipper'],['Jayco','Eagle'],['Jayco','Jay Flight']])for(let y=1996;y<=2027;y++)assert(!one('motorhome','fuel',m,n,y),[m,n,y].join(' ')+' is a trailer');
for(const n of ['Access','Voyage'])assert(!one('motorhome','fuel','Winnebago',n,2025),n+' is a trailer by 2025');
assert(!U.rows('motorhome').some(r=>/^(ford|lincoln|mercury)$/i.test(r.make)&&r.models.some(m=>/crown|town car|marquis/i.test(m.name))));
for(const r of U.rows('motorhome'))for(const m of r.models)assert.doesNotMatch(m.name,/trailer|fifth wheel|toy hauler|^class [abc]$/i,r.make+' '+m.name);
// a fuel is filled in only when NHTSA has exactly one
assert.equal(one('semi','fuel','Ford','F-650').fuel,undefined);assert.equal(one('motorhome','fuel','Winnebago','Vista').fuel,undefined,'recalls don\u2019t say');assert.equal(one('straight','fuel','Hino','S41').fuel,'diesel');assert.equal(one('motorhome','fuel','Newell','Motorhome').fuel,'diesel');assert.equal(one('straight','fuel','Ford','Commercial Chassis').fuel,'gas');
// electric: the ones that are only electric first, then the ones that can be; fuel cells and hybrids in neither
assert.deepEqual(U.models('semi','ev','Freightliner',2025).filter(x=>x.common).map(x=>x.text),['eCascadia','eM2 106']);assert.equal(one('semi','ev','Freightliner','Cascadia',2025).common,false);assert(!md('semi','fuel','Freightliner',2025).includes('eCascadia'));
assert(!md('semi','ev','BYD').some(n=>/Fuel Cell/.test(n))&&!mk('semi','fuel').includes('BYD')&&!mk('bus','fuel').includes('Proterra'));assert.deepEqual(U.models('bus','ev','Motor Coach Industries',2022).filter(x=>x.common).map(x=>x.text),['Battery Electric']);assert(!md('bus','ev','Motor Coach Industries').some(n=>/hybrid/i.test(n)));
// recalls are asked by NHTSA's names there
const as=(k,m,n)=>{const r=U.recallAs({use:'commercial',useKind:k,make:m,model:n});return [r.make,r.exact];};
assert.deepEqual(as('motorhome','Fleetwood RV','Bounder'),['FLEETWOOD',true]);assert.deepEqual(as('semi','Volvo Truck','VNL'),['VOLVO',false]);assert.deepEqual(as('motorhome','Winnebago','Vista'),['Winnebago',true]);assert.deepEqual(as('motorhome','Some Builder','X'),['Some Builder',false]);assert.deepEqual(U.recallAs({make:'Volvo',model:'XC90'}),{make:'Volvo',exact:false});
assert.equal(U.nice('FREIGHTLINER'),'Freightliner');assert.equal(U.nice('GMC'),'GMC');assert.equal(U.nice('VOLVO TRUCK'),'Volvo Truck');assert.equal(U.nice('IC BUS'),'IC Bus');assert.equal(U.nice('ACME COACH, INC.'),'Acme Coach');
// what follows from the kind, and what you changed stays
const c={use:'commercial'};U.setKind(c,'semi');assert.deepEqual([c.largeVehicle,c.commercialTruck,R.vehicleClass(c)],['semi',true,'semi']);
U.setKind(c,'motorhome');assert.deepEqual([c.largeVehicle,c.commercialTruck],['motorhome',undefined]);U.setKind(c,'light');assert.deepEqual([c.largeVehicle,c.commercialTruck],[undefined,true]);
delete c.commercialTruck;U.setKind(c,'straight');assert.equal(c.commercialTruck,undefined,'you turned weigh stations off');U.setKind(c,'bus');c.commercialTruck=true;U.setKind(c,'motorhome');assert.equal(c.commercialTruck,true,'you turned them on');
c.useKind='semi';R.newVehicle(c);U.keepKind(c);assert.equal(c.largeVehicle,'semi');
for(const [b,k] of [['Truck-Tractor','semi'],['Motorhome','motorhome'],['Incomplete - Motor Home Chassis','motorhome'],['Incomplete - Bus Chassis','bus'],['School Bus','bus'],['Incomplete - Cutaway','straight'],['Truck','straight'],['Pickup',''],['Sedan/Saloon',''],['','']])assert.equal(U.kindOf(b),k,b);
assert.deepEqual(U.missing({}),[]);assert.deepEqual(U.missing({use:'commercial'}),['kind','fuel','city','hwy']);assert.deepEqual(U.missing({use:'commercial',useKind:'semi',power:'diesel',obs:{city:6,hwy:9}}),[]);
console.log('commercial menus on the shipped NHTSA data: no empty one, no trailers or cars, one fuel or none, recall names, the kind fills in size class and weigh stations without undoing yours');
