// Comparing many departures: sections are read on shared clock marks and blended between them (quiet roads far apart,
// changing roads closer), a chosen trip is still read exactly, and a blended answer is never stored as a real one.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),G=require('../assets/web/googletraffic'),T=require('../assets/web/trip');
const MI=1609.344,pts=[];for(let k=0;k<=300;k++)pts.push({lat:34.003+k*.5/69,lng:-92});
let mi=0;for(let i=1;i<pts.length;i++)mi+=T.hav(pts[i-1],pts[i]);
const route=T.buildRoute({distanceMeters:mi*MI,duration:Math.round(mi/62*3600)+'s',polyline:{encodedPolyline:T.encodePolyline(pts)},legs:[]},{city:30,hwy:40,comb:35});
const day=Date.UTC(2027,2,1),QUARTER=900000;
// Miles 60-75 are a city with a morning and an evening rush; the rest only drifts a little.
function mph(d,t){const h=(t/3600000)%24,rush=Math.max(Math.exp(-(((h-8)/1.2)**2)),Math.exp(-(((h-17)/1.5)**2)));return d>60&&d<75?62-34*rush:62+.6*Math.sin(t/9e6);}
function service(o={}){
 const stats={requests:0},store=new Map();
 const g=G.create({concurrency:()=>50,zone:async()=>'UTC',get:k=>store.get(k),put:(k,v)=>store.set(k,v),fetch:async q=>{stats.requests++;
  const c=[...q.matchAll(/!3m2!3d(-?[\d.]+)!4d(-?[\d.]+)/g)].map(m=>({lat:+m[1],lng:+m[2]})),clock=+(/!3j(\d+)/.exec(q)[1]);
  const a=T.project(route,c[0]).along,b=T.project(route,c[1]).along,line=[route.pointAt(a)],at=[a];route.cum.forEach((d,i)=>{if(d>a+1e-6&&d<b-1e-6){line.push(route.pts[i]);at.push(d);}});line.push(route.pointAt(b));at.push(b);
  const data=[[0,0]];let s=0;for(let i=1;i<at.length;i++){s+=(at[i]-at[i-1])/mph(at[i],clock*1000+s*1000)*3600;data.push([(at[i]-a)*MI,s]);}
  const r=[],root=[];r[0]=[];r[0][1]='Generic highway';r[0][2]=[(b-a)*MI];r[0][10]=[[s],null,3,null,[s,s]];r[3]=[data];root[1]=[r];root[11]='!8j'+clock+'!3e0';
  if(o.none&&o.none(clock,a))return {body:JSON.stringify([[null,null,,,,,,null,,,,root[11]]])};
  let la=0,ln=0;const dl=[],dg=[];line.forEach(p=>{const A=Math.round(p.lat*1e7),B=Math.round(p.lng*1e7);dl.push(A-la);dg.push(B-ln);la=A;ln=B;});root[7]=[[dl,dg]];
  await new Promise(r=>setTimeout(r,2));return {body:JSON.stringify([root])};}});
 return {g,stats,store};
}
const pol={ttl:86400000},run=(s,t,more)=>s.g.forecast(route,t,Object.assign({valid:()=>true,cachePolicy:pol},more));
(async()=>{
 const departs=Array.from({length:96},(_,i)=>day+i*QUARTER+420000),exact=service(),rough=service();
 const all=(s,more)=>Promise.all(departs.map(t=>run(s,t,more))),[want,got]=[await all(exact),await all(rough,{approximate:true})];
 assert(rough.stats.requests*2.5<exact.stats.requests,'a day of departures needs far fewer reads: '+rough.stats.requests+' vs '+exact.stats.requests);
 const off=got.map((p,i)=>Math.abs(p.seconds-want[i].seconds));assert(Math.max(...off)<=120,'every departure stays within 2 minutes: '+Math.max(...off));assert(off.reduce((a,b)=>a+b)/off.length<30,'and within 30 s on average');
 const peak=a=>a.indexOf(Math.max(...a)),slow=peak(want.map(p=>p.seconds)),guess=peak(got.map(p=>p.seconds));assert(Math.abs(slow-guess)<=2,'the rush hour is still found');
 for(const p of got){assert(p.approximate&&p.coverage>.99);assert(Math.abs(p.rows.reduce((n,r)=>n+r.seconds,0)-p.seconds)<.01);p.rows.forEach((r,i)=>assert(r.seconds>0&&(!i||Math.abs(r.from-p.rows[i-1].to)<1e-6)));}
 const n=rough.stats.requests,chosen=await run(rough,departs[33]);assert(rough.stats.requests>n,'the chosen departure is read itself');assert(!chosen.approximate);assert(Math.abs(chosen.seconds-want[33].seconds)<=60);
 const again=rough.stats.requests;await all(rough,{approximate:true});assert.equal(rough.stats.requests,again,'comparing again reads nothing');
 // No route from Google at one clock mark: that departure is read itself.
 const mark=day/1000,gap=service({none:(clock,a)=>clock===mark&&a<1}),p=await run(gap,day+2*3600000+420000,{approximate:true});assert(p.coverage>.99,'one empty mark does not lose the section: '+p.coverage);
 // Asking what is stored counts the gaps without reading.
 const cold=service(),missing=new Set();await run(cold,day+420000,{approximate:true,missing:k=>missing.add(k)}).catch(()=>{});assert(missing.size>1);assert.equal(cold.stats.requests,0);
 // Many routes sharing lookahead reads: one route dropping a read must not fail another that has just joined it.
 const busy=service();const each=await Promise.allSettled(Array.from({length:50},(_,i)=>new Promise(r=>setTimeout(r,i%7)).then(()=>run(busy,day+i*QUARTER*4,{approximate:true}))));assert.deepEqual(each.filter(x=>x.reason).map(x=>x.reason.message),[]);
 // Wiring: comparisons blend, finalists do not, and a blend never becomes the stored answer for its departure.
 const web=f=>fs.readFileSync(path.join(__dirname,'..','assets','web',f),'utf8'),ui=web('tripui.js'),flow=web('trafficflow.js');
 assert(ui.includes('windowModel(path,valid,optimize)')&&ui.includes('!(exact&&small.profile.approximate)')&&ui.includes('approximate:!exact'));assert(flow.includes('!p.approximate&&p.coverage')&&flow.includes("'|approximate'"));
 console.log('Approximate departures passed: '+rough.stats.requests+' reads incl. the exact one vs '+exact.stats.requests+', worst '+Math.round(Math.max(...off))+' s, average '+Math.round(off.reduce((a,b)=>a+b)/off.length)+' s');
})().catch(e=>{console.error(e);process.exitCode=1;});
