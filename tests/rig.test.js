// The whole rig's size for truck routes (rig.js): unknown stays unknown, the parts combine safely, answers belong to the
// combination they were given for. Checked together with the truck route planner that reads it.
const assert=require('node:assert/strict'),R=require('../assets/web/rig.js'),T=require('../assets/web/truckroute.js');
const geo=(l,w)=>({lengthFt:l,leftFt:w/2,rightFt:w/2,symmetric:true});
const van=()=>({id:'van',hooked:true,axles:2,per:4,geometry:geo(53,8.5)}),camper=()=>({id:'camp',hooked:true,axles:2,per:2,geometry:geo(12,6)});
const car=(trailers,x)=>({id:'c',tires:Object.assign({towMode:true,trailers},x)});
const all=['height','vehicleHeight','width','length','weight','hazmat','propane'];
// nothing entered: nothing reported, not even the size the drawing starts at
let c=car([camper()]);assert.deepEqual(R.of(c),{heightIn:null,widthIn:null,lengthFt:null,weightLb:null,hazmat:null,propane:null,missing:all,estimated:[],towing:true,trailerAxles:[2],axlesSure:true});
assert.deepEqual(R.of(c,c.tires.trailers),R.of(c));assert.equal(T.rig(R.of(c)).ok,false,'no height, no truck route');
assert.deepEqual(R.of({id:'x'},[]).missing,['vehicleHeight','width','length','weight','hazmat','propane'],'a car with no trailer and no sizes');
// a semi: the trailer's height alone isn't the rig's until the tractor is answered
const v=van();c=car([v]);v.heightIn=162;assert.equal(R.of(c).heightIn,null);assert(R.of(c).missing.includes('vehicleHeight')&&!R.of(c).missing.includes('height'));
R.setCombo(c,[v],'vehicleUnderIn',162);assert.equal(R.of(c).heightIn,162);
v.heightIn=150;assert.equal(R.of(c).heightIn,null,'"not taller than 13 ft 6 in" says nothing about a 12 ft 6 in trailer');
v.heightIn=163;assert.equal(R.of(c).heightIn,163);
c.tires.vehicleHeightIn=164;assert.equal(R.of(c).heightIn,164,'a taller tractor sets the height');delete c.tires.vehicleHeightIn;v.heightIn=162;
// width: a full-width body is the rig's (estimated); a narrower one isn't, the towing vehicle may be wider
assert.deepEqual([R.of(c).widthIn,R.of(c).estimated],[102,['width']]);assert.equal(R.of(car([camper()])).widthIn,null);
R.setCombo(c,[v],'widthIn',103);assert.deepEqual([R.of(c).widthIn,R.of(c).estimated],[103,[]]);
R.setCombo(c,[v],'widthIn',90);assert.equal(R.of(c).widthIn,null,'narrower than its own body');R.setCombo(c,[v],'widthIn',null);
// length and weight are the whole combination's
R.setCombo(c,[v],'lengthFt',70);v.weightLb=45000;R.setCombo(c,[v],'weightLb',78000);R.setCombo(c,[v],'hazmat',false);R.setCombo(c,[v],'propane',false);
assert.deepEqual(R.of(c),{heightIn:162,widthIn:102,lengthFt:70,weightLb:78000,hazmat:false,propane:false,missing:[],estimated:["width"],towing:true,trailerAxles:[2],axlesSure:true,trailerFt:53});
const o=T.rig(R.of(c));assert(o.ok&&!o.assumed.length&&o.options.height===4.11&&o.options.weight>=78000*.000453);
R.setCombo(c,[v],'lengthFt',50);R.setCombo(c,[v],'weightLb',44000);assert.deepEqual([R.of(c).lengthFt,R.of(c).weightLb],[null,null],'shorter or lighter than its trailer: not believed');
// out of range or not a number: not entered
for(const bad of ['162',NaN,0,-5,5000])assert.equal(R.of(car([Object.assign(van(),{heightIn:bad})],{vehicleHeightIn:100})).heightIn,null,String(bad));
// each combination has its own answers, whatever order the trailers come in; deleting a trailer takes its combinations
const a=van(),b=Object.assign(van(),{id:'pup',geometry:geo(28,8.5)});c=car([a,b],{vehicleHeightIn:150});a.heightIn=160;b.heightIn=162;
R.setCombo(c,[a,b],'lengthFt',100);assert.equal(R.of(c,[b,a]).lengthFt,100);assert.equal(R.of(c,[a]).lengthFt,null);assert.equal(R.of(c).heightIn,162);
delete a.heightIn;assert.equal(R.of(c).heightIn,null,'one trailer unknown');assert.deepEqual(R.of(c,[a]).missing.includes('height'),true);
R.setCombo(c,[a],'hazmat',true);R.forget(c.tires,'pup');assert.deepEqual(Object.keys(c.tires.rigs),['van']);R.forget(c.tires,'van');assert.equal(c.tires.rigs,undefined);
// not in tow mode: no trailers count
assert.equal(R.hooked({tires:{towMode:false,trailers:[van()]}}).length,0);
const before=JSON.stringify(c);R.of(c);assert.equal(JSON.stringify(c),before,'reading changes nothing');
// typing
assert.deepEqual(R.parse('13','6'),{'in':162});assert.deepEqual(R.parse('13','5.5'),{'in':162},'rounded up');assert.deepEqual(R.parse(' ',''),{empty:true});
for(const x of [['13',''],['','6'],['13.5','0'],['13','12'],['0','6'],['17','0'],['13','-1'],['a','1']])assert(R.parse(...x).error,x.join(','));
assert.equal(R.feet(162),'13 ft 6 in');assert.equal(R.feet(null),'');
// ---- a large vehicle on its own (T3): its own height is the rig's; nothing guessed, and trailers keep their own answers
{const m={id:'rv',largeVehicle:'motorhome',tires:{}};assert.deepEqual(R.of(m).missing,['vehicleHeight','width','length','weight','hazmat','propane']);assert.equal(T.rig(R.of(m)).ok,false);
 m.tires.vehicleHeightIn=150;for(const [k,v] of [['lengthFt',38],['weightLb',26000],['widthIn',101],['hazmat',false],['propane',true]])R.setCombo(m,[],k,v);
 const alone={heightIn:150,widthIn:101,lengthFt:38,weightLb:26000,hazmat:false,propane:true,missing:[],estimated:[]};assert.deepEqual(R.of(m),alone);assert(T.rig(R.of(m)).ok);
 const toad=camper();toad.heightIn=60;m.tires.trailers=[toad];m.tires.towMode=true;assert.equal(R.of(m).heightIn,150);assert.equal(R.of(m).lengthFt,null,'with a trailer it is another combination');
 R.forget(m.tires,'camp');m.tires.trailers=[];assert.deepEqual(R.of(m),alone,'deleting a trailer leaves the vehicle its own size');}
// who needs a truck route: a hooked trailer or a large vehicle; a VIN that says so counts until you say no; a commercial pickup doesn't
assert.deepEqual([{},{commercialTruck:true},{largeVehicle:'semi'},{largeVehicle:'no',info:{body:'Truck-Tractor'}},{info:{body:'Truck-Tractor'}},{info:{body:'Motorhome'}},{largeVehicle:'spaceship'},car([camper()]),{tires:{towMode:false,trailers:[camper()]}},null].map(R.needsTruckRoute),[false,false,true,false,true,true,false,true,false,false]);
assert.deepEqual([{},{type:'truck'},{info:{body:'Pickup'}},{info:{body:'Pickup',drw:'yes'}},{tires:{corners:{dually:true}}},{info:{drw:'no'},tires:{corners:{dually:true}}},{epa:{vclass:'Standard Pickup Trucks 2WD'}},{type:'truck',info:{body:'Sport Utility Vehicle (SUV)'}},{largeVehicle:'straight',info:{drw:'yes'}},null].map(R.vehicleClass),['car','pickup','pickup','dually','dually','car','pickup','car','straight',null]);
// ---- towing mileage (T4)
{const none={towing:false,hwyMpg:null,hwyMph:null,cityMpg:null,mpgWeightLb:null,weightLb:null,emptyLb:null,shape:null,heightIn:null,widthIn:null,vehicleClass:'car',missing:[]};assert.deepEqual(R.fuel({id:'x'}),none);
 const x=camper(),c=car([x],{vehicleEmptyLb:5200});c.type='truck';
 assert.deepEqual(R.fuel(c),Object.assign({},none,{towing:true,emptyLb:5200,vehicleClass:'pickup',missing:['hwyMpg','hwyMph','weight','shape','height','width']}),'the drawing\'s 6 ft is not a width');
 x.shape='camper';x.heightIn=132;x.geometry=geo(26,8);for(const [k,v] of [['towMpg',9.6],['towMph',63],['towCityMpg',7.5],['towMpgWeightLb',11000],['weightLb',12500]])R.setCombo(c,[x],k,v);
 assert.deepEqual(R.fuel(c),{towing:true,hwyMpg:9.6,hwyMph:63,cityMpg:7.5,mpgWeightLb:11000,weightLb:12500,emptyLb:5200,shape:'camper',heightIn:132,widthIn:96,vehicleClass:'pickup',missing:[]},'the trailer\'s height counts for air though the pickup\'s isn\'t answered');
 assert.equal(R.of(c).heightIn,null,'a bridge still needs that answer');assert.equal(R.fuel(c,[]).towing,false);assert.equal(R.fuel(c,[]).hwyMpg,null,'towing mileage never leaks into driving without the trailer');
 // a loaded semi's low mileage is fine; impossible numbers aren't
 for(const [k,f,v,ok] of [['towMpg','hwyMpg',3.4,1],['towMpg','hwyMpg',1.5,0],['towMpg','hwyMpg',55,0],['towMpg','hwyMpg','9',0],['towMph','hwyMph',20,0],['towMph','hwyMph',120,0],['towCityMpg','cityMpg',0,0]]){R.setCombo(c,[x],k,v);assert.equal(R.fuel(c)[f],ok?v:null,k+' '+v);}
 // two trailers: same shape, or the taller one's; unknown while a height is
 const v1=Object.assign(van(),{shape:'van',heightIn:162}),b=Object.assign(camper(),{id:'boat',shape:'boat'});assert.equal(R.fuel(c,[v1,Object.assign(van(),{id:'v2',shape:'van'})]).shape,'van');assert.equal(R.fuel(c,[b,v1]).shape,null);b.heightIn=90;assert.equal(R.fuel(c,[b,v1]).shape,'van');b.shape='ufo';assert.equal(R.fuel(c,[b,v1]).shape,null);
 const was=JSON.stringify(c);R.fuel(c);assert.equal(JSON.stringify(c),was);}
// another vehicle, or another fuel in the same one
{const c={largeVehicle:'semi',tires:{vehicleHeightIn:150,vehicleEmptyLb:9000,trailers:[{id:'t',heightIn:160}],rigs:{'':{lengthFt:30,hazmat:true},t:{lengthFt:70,towMpg:6,hazmat:true,propane:false},u:{towMpg:7}}}},d=JSON.parse(JSON.stringify(c));
 R.newVehicle(c);assert.deepEqual(c,{tires:{trailers:[{id:'t',heightIn:160}],rigs:{t:{hazmat:true,propane:false}}}});R.forgetMileage(d);assert.deepEqual(d.tires.rigs,{'':{lengthFt:30,hazmat:true},t:{lengthFt:70,hazmat:true,propane:false}});R.newVehicle({});R.forgetMileage({});}
console.log('rig: unknown stays unknown, the tallest and widest part count, answers belong to their combination, contradictions are not believed; truck routes read it; a large vehicle on its own; towing mileage');
