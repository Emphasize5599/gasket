// Plug-in hybrids (phev.js): real fueleconomy.gov records (the EPA's vehicles.csv, archived 2026-11-29; every value a
// string, as the web service and the saved list give them) mapped to car.phev; overrides through a refresh; no silent setup.
const assert=require('node:assert/strict');
require('../assets/web/phev.js');
const P=globalThis.PHEV;
const prime={id:'42814',year:'2021',make:'Toyota',model:'Prius Prime',atvType:'Plug-in Hybrid',fuelType1:'Regular Gasoline',fuelType2:'Electricity',city08:'55',highway08:'53',comb08:'54',combA08:'133',cityE:'23.0',highwayE:'28.0',combE:'25.0',rangeA:'25',phevBlended:'true',charge120:'0.0',charge240:'2.0',charge240b:'0.0',phevComb:'78'};
const rav4={id:'47230',year:'2023',make:'Toyota',model:'RAV4 Prime 4WD',atvType:'Plug-in Hybrid',fuelType1:'Regular Gasoline',city08:'40',highway08:'36',comb08:'38',combE:'36.0',rangeA:'42',phevBlended:'true',charge240:'4.5',charge240b:'0.0'};
const jeep={id:'46252',year:'2023',make:'Jeep',model:'Wrangler 4dr 4xe',atvType:'Plug-in Hybrid',fuelType1:'Regular Gasoline',city08:'20',highway08:'20',comb08:'20',combE:'68.0',rangeA:'22',phevBlended:'true',charge240:'2.4'};
const volt={id:'39190',year:'2018',make:'Chevrolet',model:'Volt',atvType:'Plug-in Hybrid',comb08:'42',combE:'31.0',rangeA:'53',phevBlended:'false',charge240:'4.5'};
const corolla={id:'41214',year:'2020',make:'Toyota',model:'Corolla Hybrid',atvType:'Hybrid',comb08:'52',rangeA:'',combE:'0'};
assert.deepEqual(P.fromEpa(prime),{evRangeMi:25,kwhPer100mi:25,usableKwh:null,blended:true,csMpg:54,charge240h:2});
assert.deepEqual(P.fromEpa(rav4),{evRangeMi:42,kwhPer100mi:36,usableKwh:null,blended:true,csMpg:38,charge240h:4.5});
assert.deepEqual(P.fromEpa(jeep),{evRangeMi:22,kwhPer100mi:68,usableKwh:null,blended:true,csMpg:20,charge240h:2.4});
assert.equal(P.fromEpa(volt).blended,false,'the Volt drives on electricity until the battery runs low');
assert.equal(P.fromEpa(corolla),null,'a plain hybrid is no plug-in');assert.equal(P.fromEpa(null),null);
// numbers from the web service as numbers, and missing ones = null (never 0)
assert.deepEqual(P.fromEpa({atvType:'Plug-in Hybrid',rangeA:14,combE:0,comb08:'',phevBlended:null,charge240:0}),{evRangeMi:14,kwhPer100mi:null,usableKwh:null,blended:null,csMpg:null,charge240h:null});
assert.deepEqual(P.FIELDS,['evRangeMi','kwhPer100mi','usableKwh','blended','csMpg','charge240h'],'the contract trips read');
// set up as a plug-in hybrid (the Plug-in hybrid type): car.phev is the EPA's numbers
const car={id:'c1',addMode:'phev',epaId:'42814'};
assert.equal(P.applyRecord(car,prime,{setUp:true}),'set');assert.deepEqual(car.phev,P.fromEpa(prime));
// overrides: an older battery
P.setUser(car,'usableKwh','5.6');P.setUser(car,'evRangeMi','19');
assert.deepEqual([car.phev.usableKwh,car.phev.evRangeMi,car.phev.kwhPer100mi],[5.6,19,25]);assert.deepEqual(car.phevEpa.evRangeMi,25,'the EPA number is kept apart');
// a VIN / EPA refresh of the same car keeps them, and takes the EPA's newer numbers for the rest
assert.equal(P.applyRecord(car,Object.assign({},prime,{combE:'26.0'}),{setUp:true,newIdentity:false}),'set');
assert.deepEqual([car.phev.usableKwh,car.phev.evRangeMi,car.phev.kwhPer100mi],[5.6,19,26]);
// already set up and refreshed without the type (an old car): still set, overrides still kept
car.addMode='fuel';assert.equal(P.applyRecord(car,prime,{setUp:false}),'set');assert.equal(car.phev.usableKwh,5.6);
// blank = back to the EPA's; nonsense dropped
P.setUser(car,'evRangeMi','');assert.equal(car.phev.evRangeMi,25);P.setUser(car,'usableKwh','-3');assert.equal(car.phev.usableKwh,null);assert.equal(car.phevUser,undefined);
P.setUser(car,'usableKwh','8.8');P.setUser(car,'csMpg','99');assert.deepEqual(car.phevUser,{usableKwh:8.8},'only the battery and range can be overridden');
// another car entirely: its overrides don't carry over
assert.equal(P.applyRecord(car,rav4,{setUp:true,newIdentity:true}),'set');assert.equal(car.phevUser,undefined);assert.equal(car.phev.usableKwh,null);assert.equal(car.phev.evRangeMi,42);
// a version that isn't a plug-in: the plug-in setup goes
assert.equal(P.applyRecord(car,corolla,{setUp:false,newIdentity:true}),'none');assert.equal(car.phev,undefined);assert.equal(car.phevEpa,undefined);
// no silent conversion: a saved gas car that matches an EPA plug-in hybrid is offered it, never set up
const old={id:'c2',addMode:'fuel',power:'phev',epaId:'46252'};
assert.equal(P.applyRecord(old,jeep,{setUp:false}),'offer');assert.equal(old.phev,undefined,'not converted');assert.equal(P.offerable(old),true);
P.decline(old);assert.equal(P.offerable(old),false,'Not now holds for this EPA version');assert.equal(old.phev,undefined);
old.epaId='46253';assert.equal(P.offerable(old),true,'another EPA version asks again');
assert.equal(P.accept(old),true);assert.deepEqual(old.phev,P.fromEpa(jeep));assert.equal(P.offerable(old),false);
// a new car with no EPA id yet is still offered
const fresh={id:'c3',addMode:'fuel'};assert.equal(P.applyRecord(fresh,volt,{setUp:false}),'offer');
// custom plug-in hybrid without an EPA record: your numbers only
const cus={id:'c4',addMode:'custom',power:'phev'};assert.equal(P.accept(cus),true);P.setUser(cus,'evRangeMi','30');
assert.deepEqual(cus.phev,{evRangeMi:30,kwhPer100mi:null,usableKwh:null,blended:null,csMpg:null,charge240h:null});
assert.equal(P.impliedKwh(P.fromEpa(prime)),6.3);
// which EPA vehicles plug in, for menus that don't say (phevlist-data.js, built from the EPA's list)
{const vm=require('node:vm');const box={};box.globalThis=box;vm.createContext(box);['phevlist-data.js','phev.js'].forEach(f=>vm.runInContext(require('node:fs').readFileSync(require('node:path').join(__dirname,'../assets/web',f),'utf8'),box));const K=box.PHEV;
 assert.equal(K.known(2025,'Toyota','RAV4 PHEV AWD'),'all');assert.equal(K.known('2025','Toyota','RAV4 Hybrid AWD'),'');assert.equal(K.known(2024,'Mazda','CX-90 4WD'),'some','gas and plug-in versions under one name');
 assert(K.knownId(49160)&&K.knownId('49030')&&!K.knownId('46607'));assert(K.makeKnown(2021,'Karma')&&!K.makeKnown(2021,'Subaru2'));
 assert(K.isPhev({atvType:'Hybrid',charge240:'0.5'})&&!K.isPhev({atvType:'Hybrid',charge240:'0.0'}),'the Lamborghini Revuelto plugs in; an ordinary hybrid does not');}
console.log('phev: Prius Prime, RAV4 Prime, Wrangler 4xe, Volt mapped; overrides kept through a refresh; offered, never converted silently');
