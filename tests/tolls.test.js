// Tolls on route options (tolls.js): Google's estimate, Maps' "has tolls", your amounts, toll-free merging, trip sums.
const assert=require('node:assert/strict'),T=require('../assets/web/tolls.js');
const r=(desc,mi,o)=>Object.assign({description:desc,distanceMeters:mi*1609.344,duration:mi*60+'s'},o);
// Routes API: an estimate, tolls of unknown amount, none at all on a route that was asked about
const toll=r('I-44 E',103,{tollsAsked:true,travelAdvisory:{tollInfo:{estimatedPrice:[{currencyCode:'USD',units:'7',nanos:250000000},{currencyCode:'USD',units:'2'}]}}});
assert.deepEqual(T.ofRoute(toll),{has:true,cost:9.25,src:'google'});
assert.deepEqual(T.ofRoute(r('x',5,{travelAdvisory:{tollInfo:{}}})),{has:true,cost:null,src:'google'},'tolls, amount not given');
assert.deepEqual(T.ofRoute(r('x',5,{tollsAsked:true})),{has:false,cost:0,src:'google'},'asked and no tollInfo = no tolls');
assert.deepEqual(T.ofRoute(r('x',5,{})),{has:null,cost:null,src:null},'never asked: unknown, not free');
// Maps website: yes/no only; your amount wins
const web=r('I-44 E',103,{websiteTolls:true});
assert.deepEqual(T.ofRoute(web),{has:true,cost:null,src:'maps'});
assert.deepEqual(T.ofRoute(web,{[T.sig(web)]:6.5}),{has:true,cost:6.5,src:'you'});
assert.deepEqual(T.ofRoute(r('x',5,{websiteTolls:false})),{has:false,cost:0,src:'maps'});
// toll-free routes: a new road joins as "· no tolls"; the same road already listed is marked; a toll road is never "the same"
const free=r('US-66 E',118,{}),overlap=(a,b)=>a.description.replace(/ · no tolls$/,'')===b.description?1:0;
let list=T.addTollFree([web],[free],overlap);
assert.equal(list.length,2);assert.equal(list[1].description,'US-66 E · no tolls');assert.equal(T.ofRoute(list[1]).has,false);
assert.equal(T.sig(list[1]),T.sig(free),'the signature ignores the label suffix');
const plain=r('US-66 E',118,{});list=T.addTollFree([web,plain],[free],overlap);assert.equal(list.length,2);assert.equal(list[1].tollFree,true,'Google\'s own toll-free option is marked, not listed twice');
list=T.addTollFree([r('I-44 E',103,{websiteTolls:true})],[r('I-44 E',103,{})],()=>1);assert.equal(list.length,2,'overlapping but tolled: both stay');
// whole trips and comparisons: unknown stays unknown
assert.deepEqual(T.ofTrip([toll,r('b',4,{tollFree:true})]).cost,9.25);
assert.equal(T.ofTrip([toll,web]).cost,null,'a leg with tolls of unknown amount = the trip\'s tolls unknown');
assert.equal(T.ofTrip([toll,r('never asked',3,{})]).cost,9.25,'a leg nobody asked about counts as none');
assert.equal(T.diff(T.ofTrip([r('a',1,{})]),T.ofTrip([r('b',2,{})])),0,'tolls not compared: no difference (as before tolls were counted)');
assert.equal(T.diff(T.ofTrip([toll]),T.ofTrip([r('f',1,{tollFree:true})])),9.25);
assert.equal(T.diff(T.ofTrip([web]),T.ofTrip([r('f',1,{tollFree:true})])),null,'unknown amount vs none: no comparison');
assert.equal(T.diff(T.ofTrip([r('a',1,{tollFree:true})]),T.ofTrip([r('f',1,{tollFree:true})])),0);
assert.equal(T.text({has:true,cost:9.25}),'Tolls about $9.25');assert.equal(T.text({has:false,cost:0}),'No tolls');
// HERE: the query holds the road (ends + 8 pass-through points), no key; a trailer adds axles; brackets encoded for the native allowlist
const line=Array.from({length:100},(_,i)=>({lat:35+i*.01,lng:-97-i*.01}));
let q=T.hereQuery(line);
assert.match(q,/^transportMode=car&origin=35\.00000,-97\.00000&destination=35\.99000,-97\.99000/);
assert.equal((q.match(/via=[^&]+!passThrough=true/g)||[]).length,8);assert.match(q,/return=summary,tolls&tolls%5Bsummaries%5D=total&currency=USD/);
assert(!/apiKey|\[|\]/.test(q),'no key and no raw brackets in the page-built query');assert(/^[A-Za-z0-9=&%,._!\-]+$/.test(q),'only the characters MainActivity.fetchHere accepts');
q=T.hereQuery(line,{axles:2,trailers:1,trailerAxles:3});assert.match(q,/vehicle%5BaxleCount%5D=5&vehicle%5BtrailerCount%5D=1&vehicle%5BtrailerAxleCount%5D=3/);
// HERE answers: section totals, fares when no total, length must match, other currencies refused
const sec=(km,tolls,extra)=>Object.assign({summary:Object.assign({length:km*1000},tolls!=null?{tolls:{total:{type:'value',currency:'USD',value:tolls}}}:{})},extra||{});
assert.deepEqual(T.hereRead({routes:[{sections:[sec(100,4.5),sec(65.8,1.25)]}]},103.07),{ok:true,cost:5.75,mi:165.8*1000/1609.344});
assert.equal(T.hereRead({routes:[{sections:[sec(165.8,null,{tolls:[{fares:[{price:{currency:'USD',value:6.85}},{price:{currency:'USD',value:5.97}}]}]})]}]},103.07).cost,5.97,'no total: the cheapest fare');
assert.equal(T.hereRead({routes:[{sections:[sec(165.8)]}]},103.07).cost,0,'no tolls listed = none');
assert.equal(T.hereRead({routes:[{sections:[sec(190,3)]}]},103.07).why,'different route','another road is not priced');
assert.equal(T.hereRead({routes:[{sections:[{summary:{length:165800,tolls:{total:{currency:'EUR',value:3}}}}]}]},103.07).ok,false);
assert.equal(T.hereRead({},10).ok,false);
// a truck is asked as that truck: kilograms, centimeters, all its axles, more points to hold it, HERE's own line back
{const veh={axles:3,trailers:1,trailerAxles:2,truck:{weightLb:80000,heightIn:162,semi:true}},long=Array.from({length:900},(_,i)=>({lat:35+i*.01,lng:-97}));let q=T.hereQuery(long,veh);
 assert.match(q,/^transportMode=truck&/);assert.match(q,/return=polyline,summary,tolls&/);assert.match(q,/vehicle%5BgrossWeight%5D=36287&vehicle%5Bheight%5D=411&vehicle%5Btype%5D=tractor/);assert.match(q,/vehicle%5BaxleCount%5D=5&vehicle%5BtrailerCount%5D=1&vehicle%5BtrailerAxleCount%5D=2/);
 assert.equal((q.match(/passThrough/g)||[]).length,12,'a point about every 50 miles');assert(q.length<4000&&/^[A-Za-z0-9=&%,._!\-]+$/.test(q),'accepted by MainActivity.fetchHere');
 q=T.hereQuery(long,{axles:3,trailers:0,trailerAxles:0,truck:{weightLb:null,heightIn:150,semi:false}});assert.match(q,/vehicle%5BaxleCount%5D=3/);assert(!/grossWeight|tractor|trailer/.test(q),'nothing made up');
 // the same length on another road is another road; HERE's sparse line along ours is ours
 const mi=899*.69,sec1=(line,v)=>({routes:[{sections:[{polyline:line,summary:{length:mi*1609.344,tolls:{total:{currency:'USD',value:v}}}}]}]}),dec=x=>x,near=[long[0],long[899]],off=long.map((p,i)=>({lat:p.lat,lng:p.lng+(i>400&&i<460?.05:0)}));
 assert.equal(T.hereRead(sec1(near,61),mi,long,dec).cost,61);assert.equal(T.hereRead(sec1(off,61),mi,long,dec).why,'different route');assert.equal(T.hereRead(sec1(null,61),mi,long,dec).ok,false,'no line to check: not used');
 const t={hasToll:true},a=(o)=>T.ofRoute({truck:t,hereTolls:o});assert.deepEqual(a({ok:true,cost:61,truck:true}),{has:true,cost:61,src:'here'});assert.equal(a({ok:true,cost:61}).cost,null,'a car price is never used for a truck');assert.equal(a({ok:true,cost:0,truck:true}).cost,null,'$0 on a toll road means no price');}
const priced=r('I-44 E',103,{websiteTolls:true,hereTolls:{ok:true,cost:5.75}});assert.deepEqual(T.ofRoute(priced),{has:true,cost:5.75,src:'here'});
assert.equal(T.ofRoute(priced,{[T.sig(priced)]:3}).cost,3,'your amount still wins');
assert.deepEqual(T.ofRoute(r('x',5,{websiteTolls:true,hereTolls:{ok:false,why:'different route'}})),{has:true,cost:null,src:'maps'},'a failed HERE answer leaves it unknown');
console.log('Toll estimates, Maps toll flags, your amounts, toll-free merging and trip comparisons, HERE queries and answers passed');
