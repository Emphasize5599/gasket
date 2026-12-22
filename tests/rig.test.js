// The whole rig's size for truck routes (rig.js): unknown stays unknown, the parts combine safely, answers belong to the
// combination they were given for. Checked together with the truck route planner that reads it.
const assert=require('node:assert/strict'),R=require('../assets/web/rig.js'),T=require('../assets/web/truckroute.js');
const geo=(l,w)=>({lengthFt:l,leftFt:w/2,rightFt:w/2,symmetric:true});
const van=()=>({id:'van',hooked:true,axles:2,per:4,geometry:geo(53,8.5)}),camper=()=>({id:'camp',hooked:true,axles:2,per:2,geometry:geo(12,6)});
const car=(trailers,x)=>({id:'c',tires:Object.assign({towMode:true,trailers},x)});
const all=['height','vehicleHeight','width','length','weight','hazmat','propane'];
// nothing entered: nothing reported, not even the size the drawing starts at
let c=car([camper()]);assert.deepEqual(R.of(c),{heightIn:null,widthIn:null,lengthFt:null,weightLb:null,hazmat:null,propane:null,missing:all,estimated:[]});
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
assert.deepEqual(R.of(c),{heightIn:162,widthIn:102,lengthFt:70,weightLb:78000,hazmat:false,propane:false,missing:[],estimated:['width']});
const o=T.rig(R.of(c));assert(o.ok&&!o.assumed.length&&o.options.height>=162*.0254&&o.options.weight>=78000*.00045359237);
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
console.log('rig: unknown stays unknown, the tallest and widest part count, answers belong to their combination, contradictions are not believed; truck routes read it');
