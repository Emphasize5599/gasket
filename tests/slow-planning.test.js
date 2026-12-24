// 0.0.683 (owner's 2026-12-24 log): planning a 2,788-mile truck trip took hours and never finished. Big tanks were planned in
// 0.1 gal steps over every station, pauses took a second each while the phone's screen was off, and every trip crossed by a
// hazard you decline automatically stopped the search with a question.
const assert=require('node:assert/strict'),T=require('../assets/web/trip.js'),W=require('../assets/web/timewindows.js'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
let seed=7;const R=()=>(seed=(seed*16807)%2147483647)/2147483647;
function trip(n,cap,rewards){seed=7;const pts=[];for(let i=0;i<=400;i++)pts.push({lat:34.8+i*.0001,lng:-92+i*1500/400/57});
 const model=T.buildRoute({distanceMeters:1500*1609.344,duration:1500/62*3600+'s',polyline:{encodedPolyline:T.encodePolyline(pts)},legs:[]},{city:6,hwy:7.5,comb:7}),cands=[];
 for(let i=0;i<n;i++){const d=R()*model.totalMi,price=3.2+.5*Math.sin(d/300)+R()*.7,c={id:'s'+i,d,price,detourMi:R()*4,detourMin:R()*8};if(rewards&&i%12===0)c.citgo={ordinary:.05,extra:.1,bit:1+(i%24?1:0),cap:30,price:price+.05,bonus:{steps:[]},normal:{steps:[]},none:{steps:[]},kind:i%24?'fri':'tue',period:'2026-12'};cands.push(c);}
 return {model,cands:cands.sort((a,b)=>a.d-b.d),startGal:cap*.4,capGal:cap,bufferGal:6,arriveGal:6,stopPenalty:3,detourPenalty:3,maxDetourMin:10,timeValue:0,fuelKind:'gas',stopMinutes:3,step:.1,lite:true};}
const score=(p,o)=>p.totals.net+p.stops.length*o.stopPenalty+p.stops.filter(s=>s.c.detourMin>1.5).length*o.detourPenalty;
// Processor time added up over the cases, so other tests running at the same time don't decide the result.
const cpu=()=>{const u=process.cpuUsage();return (u.user+u.system)/1000;};let slowAll=0,fastAll=0;
for(const [cap,rewards] of [[120,false],[120,true],[183,true]])for(const extra of [{},{fillUp:true},{lastFull:true,fillNearMi:20}]){
 const o=Object.assign(trip(500,cap,rewards),extra);let t=cpu();const all=T.plan({...o,exact:true}),slow=cpu()-t;t=cpu();const quick=T.plan({...o}),fast=cpu()-t;
 assert(all.ok&&quick.ok);assert(score(quick,o)<=score(all,o)+.5,'the quick plan costs at most 50 cents more: '+(score(quick,o)-score(all,o)));
 assert(quick.stops.every(s=>s.arriveGal>=o.bufferGal-1e-6),'the reserve is kept at every stop');
 if(rewards&&!extra.fillUp){slowAll+=slow;fastAll+=fast;}}
assert(fastAll<slowAll*.75,'big tanks are planned faster ('+Math.round(fastAll)+' of '+Math.round(slowAll)+' ms)');console.log('big tanks: '+Math.round(fastAll)+' of '+Math.round(slowAll)+' ms');
{const o=trip(500,20,false);assert.deepEqual(T.plan({...o}).stops.map(s=>[s.c.id,s.buyGal]),T.plan({...o,exact:true}).stops.map(s=>[s.c.id,s.buyGal]),'a car is planned exactly as before');}
// No plan on the short list: every station is tried before saying a trip can't be made.
{const o=trip(500,120,false);o.cands=o.cands.filter(c=>c.d<300||c.d>1290);const a=T.plan({...o,exact:true}),b=T.plan({...o});assert.equal(a.ok,b.ok);}

(async()=>{
 // Pauses: a hidden page's timers run about once a second, so there a posted message is used.
 const src=fs.readFileSync(path.join(__dirname,'../assets/web/uiwork.js'),'utf8');let timers=0;
 function page(hidden){const w={document:{hidden,addEventListener(){}},addEventListener(){},MessageChannel,setTimeout:(f,ms)=>{timers++;return setTimeout(f,ms);},requestAnimationFrame:f=>{if(!hidden)setTimeout(f,1);},Date,Promise,Set,performance};w.window=w;vm.runInNewContext(src,w);return w.UiWork;}
 const off=page(true);for(let i=0;i<50;i++)await off.pause();await Promise.all([off.pause(),off.pause(),off.paint()]);assert.equal(timers,0,'no timer while hidden');
 const on=page(false);await on.pause();assert.equal(timers,1);await on.paint();
 // Declined hazards: passed over without a question while another trip works.
 const at=Date.parse('2030-01-01T06:00:00Z'),rows=Array.from({length:20},(_,i)=>({leg:0,routeKey:'r',depart:at+i*W.HOUR,reading:{hazards:[]}})),consent=W.create();consent.road(0,'r',true);rows.forEach(r=>consent.answer({rows:[r],signature:W.signature(r.reading)},true));
 const hour=p=>(p[0].depart-at)/W.HOUR,base=(plan,refine)=>({legs:[rows],consent,priority:'cost',initial:3,width:1,estimate:()=>({minutes:60,cost:1}),plan,refine}),value=(p,x)=>Object.assign({path:p,cost:100+hour(p),minutes:60,weather:0,waitMinutes:0,depart:p[0].depart},x);
 let refined=[];
 let out=await W.recommend(base(async p=>value(p,hour(p)<7?{crossed:[{leg:0,hour:hour(p)}]}:{}),async p=>{refined.push(hour(p));return value(p);}));
 assert.equal(hour(out.best.path),7,'the first trip clear of declined hazards wins');assert.deepEqual(out.review,[],'and nothing is asked');assert(refined.every(h=>h>=7),'crossed trips never get the long planning');
 refined=[];out=await W.recommend(base(async p=>value(p),async p=>{refined.push(hour(p));return hour(p)<5?{crossed:[{leg:0,hour:hour(p)}]}:value(p);}));
 assert.equal(hour(out.best.path),5,'found out only by the full plan: the next trips are tried');assert.deepEqual(out.review,[]);
 refined=[];out=await W.recommend(base(async p=>value(p,{crossed:[{leg:0,hour:hour(p)}]}),async p=>{refined.push(1);return value(p);}));
 assert.equal(out.best,null);assert.equal(out.review.length,8,'all crossed out: several are shown together');assert.equal(refined.length,0);
 refined=[];out=await W.recommend(base(async p=>value(p),async p=>{refined.push(hour(p));return {review:[{leg:0}]};}));
 assert.equal(out.review.length,1,'a change that needs your answer still asks at once');assert.equal(refined.length,1);
 console.log('Slow planning: big tanks, hidden pauses and declined hazards passed');process.exit(0);   // the page's message channel would keep Node running
})().catch(e=>{console.error(e);process.exitCode=1;});
