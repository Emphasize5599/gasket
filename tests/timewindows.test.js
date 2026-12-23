const assert=require('node:assert/strict'),W=require('../assets/web/timewindows'),T=require('../assets/web/trip'),P=require('../assets/web/propulsion');
const h=W.HOUR,start=Date.UTC(2026,9,27,12),clear={hazards:[],stats:{errors:0}},rain={hazards:[{kind:'rain',level:2,fromMi:2,toMi:8,event:'Rain'}],stats:{errors:0}};
const dwell=W.ranges({start,end:start+h},[{minMinutes:60,maxMinutes:120,delayMin:540,delayMax:720},{minMinutes:60,maxMinutes:120}]);assert.equal(dwell[1].start,start+10*h,'minimum rest carries into onward hourly coverage');assert.equal(dwell[1].end,start+15*h,'maximum dwell remains in onward coverage');
assert.deepEqual(W.hours(start,start+2*h+15*60000),[start,start+h,start+2*h]);assert.throws(()=>W.hours(start,start-1));
const rows=[0,1,2,4].map(i=>({leg:0,routeKey:'road',depart:start+i*h,arrive:start+i*h+20*60000,reading:i<2?clear:rain})).map(r=>({...r,signature:W.signature(r.reading)}));
const groups=W.group(rows);assert.equal(groups.length,3);assert.equal(groups[0].rows.length,2,'only consecutive identical conditions group');const partial={hazards:[],stats:{points:10,weather:6,beyondWeather:4,errors:1}};assert.equal(W.screeningIssues(partial).length,0,'missing forecast data alone does not ask for a manual review');assert.match(W.dataNotices([{reading:partial}])[0],/don’t cover all of leg 1/,'it becomes a notice on the plan');assert.deepEqual(W.screeningIssues({hazards:[{kind:'alert',aiPending:true}],stats:{points:1,weather:1,aiPending:1}}).map(x=>x.code),['rating'],'an unrated warning still blocks approval');
const consent=W.create();consent.answer(groups[0],true);assert(!consent.allowed(rows[0]),'time approval cannot substitute for road approval');consent.road(0,'road',true);assert(consent.allowed(rows[0]));assert(!consent.allowed(rows[2]));consent.answer(groups[1],false);assert(!consent.allowed(rows[2]));
const raw={distanceMeters:120*1609.344,duration:'7200s',polyline:{encodedPolyline:T.encodePolyline([{lat:35,lng:-92},{lat:36,lng:-92}])},legs:[]},m=T.buildRoute(raw,{city:30,hwy:40,comb:35});m.legEnds=[60,120];
const o={model:m,rewardDepartAt:start,stopMinutes:3,fuelKind:'gas',legDepartures:[start,start+3*h]},p={stops:[],destinationCharges:[]};const timeline=T.scheduleTimeline(o,p);assert.equal(timeline[0].arrive,start+h);assert.equal(timeline[1].depart,start+3*h);assert.equal(timeline[1].waitMinutes,120);assert.equal(timeline[1].arrive,start+4*h);assert.equal(m.durationSec,7200,'waiting never becomes driving time');
assert.equal(T.travelClock(m,90,start,[],[{d:60,at:start+3*h}],o),start+3.5*h);
const evTimeline=T.scheduleTimeline({...o,fuelKind:'ev',legDepartures:[start]}, {
 stops:[{c:{d:30,detourMin:4},curveMin:25}],destinationCharges:[{index:0,minutes:45},{index:1,minutes:30}]
});
assert.equal(evTimeline[0].arrive,start+92*60000,'curve, detour and stop overhead count against arrival');
assert.equal(evTimeline[1].depart,start+137*60000,'destination charge counts against the next departure');
assert.equal(evTimeline[1].ready-evTimeline[1].arrive,30*60000,'final destination charging follows physical arrival');
const projected=P.project(m,{kind:'ev',capacity:60},{startGal:60,waits:[{d:60,at:start+3*h}],departAt:start});assert(projected.stopMinutes>=119,'destination waits advance the EV thermal/weather clock');
(async()=>{
 let reads=0;const state=W.create();assert.deepEqual(await W.readings({rows,consent:state,read:async()=>{reads++;return clear;}}),[]);assert.equal(reads,0,'declined roads never trigger hourly hazard work');state.road(0,'road',true);const loaded=await W.readings({rows,consent:state,read:async r=>{reads++;return r.reading;}});W.group(loaded).forEach(g=>state.answer(g,true));assert.equal(reads,4);
 const evaluate=async path=>({cost:path[0].depart===start?20:10,minutes:path[0].depart===start?60:90,depart:path[0].depart,legs:path.map(r=>({routeKey:r.routeKey,depart:r.depart,arrive:r.arrive,signature:r.signature}))});
 const cheap=await W.search({legs:[loaded],consent:state,evaluate,priority:'cost'}),fast=await W.search({legs:[loaded],consent:state,evaluate,priority:'time'});assert.equal(cheap.best.cost,10);assert.equal(fast.best.minutes,60);
 const changed=await W.search({legs:[[loaded[0]]],consent:state,evaluate:async path=>({...await evaluate(path),legs:[{routeKey:'road',depart:start,arrive:start+20*60000,signature:W.signature(rain),reading:rain}]})});assert.equal(changed.best,null);assert.equal(changed.review.length,1,'new hazards need another explicit decision');state.answer(W.group(changed.review)[0],false);const refused=await W.search({legs:[[loaded[0]]],consent:state,evaluate:async path=>({...await evaluate(path),legs:[{routeKey:'road',depart:start,arrive:start+20*60000,signature:W.signature(rain)}]})});assert.equal(refused.best,null);assert.equal(refused.review.length,0,'declined changed conditions cannot reappear as repeated questions');
 const wrongWindow=await W.search({legs:[[loaded[0]]],consent:state,arrivals:[{start:start+h,end:start+2*h}],evaluate});assert.equal(wrongWindow.best,null,'actual arrival must fit destination window');
 let alive=true;assert.equal(await W.search({legs:[[loaded[0]]],consent:state,valid:()=>alive,evaluate:async path=>{alive=false;return evaluate(path);}}),null);
 // Cached answers must still let input/cancel timers run between hourly jobs.
 let responsive=true,cachedReads=0,timerRan=false;const cancelTimer=setTimeout(()=>{timerRan=true;responsive=false;},0);
 const interrupted=await W.readings({rows:Array.from({length:100},(_,i)=>({...loaded[0],depart:start+i*h})),consent:state,valid:()=>responsive,read:async()=>{cachedReads++;return clear;}});
 clearTimeout(cancelTimer);assert(timerRan,'cached hourly reads yield to input events');assert.equal(interrupted,null);assert(cachedReads<100,'cancellation stops queued hours');
 // One rule for planning and a traffic refresh: any departure inside the reviewed slot, none outside it.
{const W=require('../assets/web/timewindows.js'),slot={depart:1e6,slotMs:900000};
 for(const [t,ok] of [[1e6-1,false],[1e6,true],[1e6+225000,true],[1e6+899999,true],[1e6+900000,false]]){assert.equal(W.inSlot(t,slot),ok);assert.equal(W.keepsDeparture(t,slot,1e6,1e6+225000),ok);}
 assert.equal(W.inSlot(1e6+3599999,{depart:1e6}),true,'an hourly slot');
 // no slot kept: what was asked, or what was already accepted
 assert.equal(W.keepsDeparture(1e6+1000,null,1e6),true);assert.equal(W.keepsDeparture(1e6+1001,null,1e6),false);assert.equal(W.keepsDeparture(1e6+225000,null,1e6,1e6+225000),true);assert.equal(W.keepsDeparture(1e6+300000,undefined,1e6,1e6+225000),false);}
console.log('Hourly consent, grouped hazards, missing data, changed-condition screening, actual timing/arrival constraints, cost/time choice, destination waits and cancellation.');
})().catch(e=>{console.error(e);process.exitCode=1;});

// Which readings need a look: only an unrated or unplaced warning; missing forecast data is a notice (hazard-decline.test
// covers the kinds that cross a time out).
{
 const complete=hazards=>({hazards,stats:{points:2,weather:2,errors:0}});
 for(const flag of ['errors','beyondWeather']){const r=complete([]);r.stats[flag]=1;assert.equal(W.screeningIssues(r).length,0,'missing forecast data ('+flag+') is a notice, not a review');assert(W.coverageIssues(r).length,'but not a clear time');}
 {const r=complete([]);r.stats.aiPending=1;assert(W.screeningIssues(r).length,'an unrated warning needs review');}
 for(const r of [complete([{kind:'rain',aiPending:true}]),complete([{kind:'rain',areaUncertain:true}])])assert(W.screeningIssues(r).length);for(const r of [null,{hazards:[]},Object.assign(complete([]),{error:'unavailable'}),{hazards:[],stats:{points:2,weather:1}}]){assert.equal(W.screeningIssues(r).length,0);assert(W.coverageIssues(r).length);}
}

{
 const path=[{depart:0},{depart:2*W.HOUR}],end=[null,{start:3*W.HOUR,end:4*W.HOUR}];
 assert(W.canFit([{depart:0,arrive:W.HOUR},{depart:2*W.HOUR,arrive:2.5*W.HOUR}],path,end),'early arrival can become valid after stops; do not prune');
 assert(!W.canFit([{depart:0,arrive:4*W.HOUR},{depart:4*W.HOUR,arrive:5*W.HOUR}],path,end),'cannot reach the selected next hour even without stops');
 assert(!W.canFit([{depart:0,arrive:W.HOUR},{depart:2*W.HOUR,arrive:5*W.HOUR}],path,end),'already misses arrival deadline before adding stops');
 assert(W.canFit([{depart:0,arrive:W.HOUR},{depart:2*W.HOUR,arrive:4*W.HOUR}],path,end),'inclusive arrival deadline');
}

{
 const fog={kind:'fog',level:1,fromMi:0,toMi:20},make=extra=>({hazards:[fog],stats:{points:2,weather:2,errors:0,...extra}}),rows=[make({}),make({beyondAir:1}),make({aiPending:1}),make({errors:1}),make({weather:1}),make({})].map((reading,i)=>({leg:0,routeKey:'fog',depart:start+i*h,reading}));
 assert.equal(W.group(rows).length,3,'air and weather gaps do not create new screening questions; rating changes still do');
 assert.equal(W.screeningIssues(rows[1].reading).length,0);assert.match(W.dataNotices([{reading:rows[1].reading}])[0],/Air-quality/);assert.equal(W.screeningIssues(rows[2].reading)[0].code,'rating');
 assert.equal(W.screeningIssues(rows[3].reading).length,0);assert.equal(W.screeningIssues(rows[4].reading).length,0);assert.match(W.dataNotices([{reading:rows[4].reading}])[0],/Weather forecasts don’t cover/);
}

// Missing air-quality requests are reported after planning, not treated as a weather approval.
{const r={hazards:[],stats:{points:2,weather:2,air:0,errors:1,airErrors:1}};assert.equal(W.screeningIssues(r).length,0);assert.equal(W.dataNotices([{reading:r}]).length,1);}

// "Hours I won't leave": every night across midnight, one night only, a daytime range, bad rules ignored
{const every=[{from:'22:00',to:'08:00',night:''}],one=[{from:'22:00',to:'08:00',night:'2026-11-12'}],day=[{from:'10:00',to:'14:00',night:''}];
 const skip=W.noLeaveOccurrences('2026-11-13T03:00',every).map(x=>x.key);
 assert.equal(skip[0],'2026-11-12|22:00|08:00');
 assert(!W.noLeave('2026-11-12T23:30',every,skip)&&!W.noLeave('2026-11-13T03:00',every,skip)&&W.noLeave('2026-11-13T23:30',every,skip),'an exclusion applies to one overnight occurrence across midnight');
 assert(!W.noLeave('2026-11-12T21:59',every)&&W.noLeave('2026-11-12T22:00',every)&&W.noLeave('2026-11-13T07:59',every)&&!W.noLeave('2026-11-13T08:00',every));
 assert(W.noLeave('2026-11-12T23:30',one)&&W.noLeave('2026-11-13T03:00',one)&&!W.noLeave('2026-11-13T23:30',one)&&!W.noLeave('2026-11-12T03:00',one),'one night: that evening and the next morning only');
 assert(W.noLeave('2026-11-12T12:00',day)&&!W.noLeave('2026-11-12T14:00',day));
 assert.equal(W.noLeaveRules([{from:'22:00',to:'22:00'},{from:'25:00',to:'08:00'},{from:'22:00',to:'08:00',night:'Nov 12'}]).length,0,'invalid rules are dropped');assert.equal(W.noLeave('',every),null);}
