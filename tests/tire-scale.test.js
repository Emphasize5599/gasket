/* The tires tile draws a vehicle and its trailers at one scale: feet in, drawing units out. Typical sizes are for the drawing only:
 * never saved, never in truck routes. Every wheel's tag is readable and clear of the others at 320 and 448 px. */
const assert=require('node:assert/strict'),path=require('path'),{pathToFileURL}=require('url'),{chromium}=require('playwright');
require('../assets/web/rig.js');const Rig=globalThis.Rig||require('../assets/web/rig.js');globalThis.Rig=Rig;
const V=require('../assets/web/vehiclesize.js'),M=require('../assets/web/tires.js'),near=(a,b,d,w)=>assert(Math.abs(a-b)<=d,(w||'')+' '+a+' ~ '+b);
// ---- which kind, and its size ----
const k=(o,t)=>V.kind(Object.assign({tires:t||{}},o));
assert.equal(k({epa:{vclass:'Subcompact Cars'}}),'small');assert.equal(k({epa:{vclass:'Compact Cars'}}),'compact');assert.equal(k({epa:{vclass:'Midsize Cars'}}),'midsize');assert.equal(k({}),'midsize');
assert.equal(k({epa:{vclass:'Small Sport Utility Vehicle 4WD'}}),'suvSmall');assert.equal(k({epa:{vclass:'Standard Sport Utility Vehicle 4WD'}}),'suvLarge');assert.equal(k({info:{body:'Sport Utility Vehicle (SUV)/Multi-Purpose Vehicle (MPV)'}}),'suv');
assert.equal(k({epa:{vclass:'Minivan - 2WD'}}),'minivan');assert.equal(k({info:{body:'Cargo Van'}}),'van');assert.equal(k({epa:{vclass:'Small Pickup Trucks 2WD'}}),'pickupSmall');assert.equal(k({info:{body:'Pickup'}}),'pickup');assert.equal(k({info:{body:'Pickup',drw:'yes'}}),'dually');
assert.equal(k({largeVehicle:'semi'}),'sleeper');assert.equal(k({largeVehicle:'semi'},{rigs:{'':{lengthFt:23}}}),'daycab');assert.equal(k({largeVehicle:'motorhome'},{size:'225/75R16'}),'classc');assert.equal(k({largeVehicle:'motorhome'},{size:'235/80R22.5'}),'classa');
assert.equal(k({largeVehicle:'straight'},{size:'225/70R19.5'}),'box');assert.equal(k({largeVehicle:'straight',useKind:'bus'},{rigs:{'':{lengthFt:60}}}),'artic');assert.equal(k({largeVehicle:'straight',useKind:'bus'}),'bus');
for(const [n,z] of Object.entries(V.TYPICAL)){assert(z[2]>0&&z[2]<z[3]&&z[3]<z[0]&&z[1]>5&&z[1]<=8.5,n);}
{ // what you entered wins; a measured rig gives a believable length only; nothing is written back
  const semi={largeVehicle:'semi',tires:{size:'295/75R22.5',corners:{dually:true,axles:[{dual:true}]},rigs:{'':{lengthFt:30,widthIn:96}}}};assert.deepEqual([V.of(semi).lengthFt,V.of(semi).widthFt,V.of(semi).from],[30,8,'yours']);
  const tr=[{id:'a',lengthFt:24,shape:'cargo'}],truck=L=>({info:{body:'Pickup'},tires:{rigs:{a:{lengthFt:L}}}}),was=JSON.stringify(truck(47.5)),c=truck(47.5);assert.deepEqual([V.of(c,tr).lengthFt,V.of(c,tr).from],[20.5,'trailer']);assert.equal(JSON.stringify(c),was,'nothing is saved');
  assert.equal(V.of(truck(90),tr).from,'typical');near(V.place(truck(47.5),tr).trailers[0].top,23.5,.01);
  for(const x of [{info:{body:'Pickup'},tires:{}},{largeVehicle:'semi',tires:{}}]){V.place(x,tr);const r=Rig.of(x,[]);assert.equal(r.lengthFt,null);assert.equal(r.widthIn,null);assert(r.missing.includes('length'));}
  const p=V.place({largeVehicle:'semi',tires:{rigs:{'':{lengthFt:28},v:{lengthFt:72}}}},[{id:'v',lengthFt:53,shape:'van'}]);assert.equal(p.trailers[0].over,true);near(p.trailers[0].top,19,.01);near(p.totalFt,72,.01,'as long as it was measured');
  near(V.place({largeVehicle:'semi',tires:{}},[{id:'v',lengthFt:53}]).totalFt,72,4,'typical');const two=V.place({info:{body:'Pickup'},tires:{}},[{id:'a',lengthFt:20},{id:'b',lengthFt:15}]);assert(two.trailers[1].top>two.trailers[0].top+20);
}
{ // a body as wide as the road allows has its tires under it; a narrow one beside it
  const g=(w,o)=>M.trailerGeometry(Object.assign({id:'x',axles:2,per:2,size:'225/75R15',geometry:{lengthFt:20,leftFt:w/2,rightFt:w/2,symmetric:true}},o));near(g(8.5).leftReach,0,1e-9);assert(g(5).leftReach>.7);near(8+2*g(8).leftReach,8.5,1e-9);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){
 const p=await b.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:/,r=>r.abort());await p.goto(pathToFileURL(path.resolve(__dirname,'../assets/web/index.html')).href);await require('./onboarding-ui')(p);
 await p.evaluate(()=>Garage.installDemo(DemoCars.create().map(c=>c.id)));await require('./onboarding-ui').openTrip(p);
 const look=(id,trailer)=>p.evaluate(([id,trailer])=>{__app.S.carId=id;const t=Garage.car().tires;(t.trailers||[]).forEach(x=>x.hooked=x.id===trailer);Garage.redraw();document.querySelector('#gTires').open=true;const svg=document.querySelector('#gTires .tz-overview svg'),bb=e=>{const r=e.getBBox();return {x:r.x,y:r.y,w:r.width,h:r.height};},vb=svg.viewBox.baseVal,px=svg.getScreenCTM().a;
  const veh=svg.querySelector('[data-rig-body="vehicle"]'),body=bb(veh),tags=[...svg.querySelectorAll('.tz-tag rect')].map(bb),tr=trailer&&bb(svg.querySelector('[data-rig-body="'+trailer+'"]')),wheels=Object.fromEntries([...svg.querySelectorAll('[data-car-wheel] rect')].map(e=>[e.parentNode.dataset.carWheel,bb(e)]));
  return {per:+svg.dataset.perFoot,kind:svg.dataset.kind,feet:+veh.dataset.feet,body,tr,tags,wheels,vb:{x:vb.x,w:vb.width,h:vb.height},px,font:px*parseFloat(getComputedStyle(svg.querySelector('.tz-tag text')).fontSize),numbers:[...svg.querySelectorAll('.tz-tag text')].flatMap(e=>e.textContent.split(' ').map(Number)).sort((a,b)=>a-b),count:TireMath.positions(t).length+(/full|compact/.test(t.spare.kind)?1:0),spares:svg.querySelectorAll('.tz-spare').length,wide:document.documentElement.scrollWidth>innerWidth};},[id,trailer]);
 const D=await p.evaluate(()=>DemoCars.create().map(c=>[c.id,(c.tires.trailers||[]).map(t=>[t.id,t.geometry.lengthFt,t.geometry.leftFt*2,t.size])])),drawn={};
 for(const [id,trailers] of D)for(const tr of [null,...trailers]){
  const d=await look(id,tr&&tr[0]),at=id+(tr?' + '+tr[0]:'')+' '+width;if(!tr)drawn[id]=d.body.h;
  near(d.body.h,d.feet*d.per+9,3,at+': the vehicle is to scale');                                    // 9: the arrow at its nose
  if(tr){near(d.tr.h,tr[1]*d.per,1.5,at+': its trailer at the same scale');near(d.tr.w,tr[2]*d.per,.6,at+': and its width');}
  const f=M.tireFootprint(tr?tr[3]:null);if(tr){const w=d.wheels[tr[0]+':a1l']||d.wheels[tr[0]+':a1lo'];near(w.h,f.diameter*d.per,.1,at+': and its tires');}
  d.tags.forEach((a,i)=>{assert(a.x>=d.vb.x&&a.x+a.w<=d.vb.x+d.vb.w&&a.y>=0&&a.y+a.h<=d.vb.h+.01,at+': tag inside');d.tags.slice(i+1).forEach(c=>assert(a.x+a.w<=c.x||c.x+c.w<=a.x||a.y+a.h<=c.y||c.y+c.h<=a.y,at+': tags apart'));Object.values(d.wheels).forEach(w=>assert(a.x+a.w<=w.x||w.x+w.w<=a.x||a.y+a.h<=w.y||w.y+w.h<=a.y,at+': no tag on a wheel'));});
  const W=Object.entries(d.wheels);W.forEach(([n,a],i)=>W.slice(i+1).forEach(([q,c])=>assert(a.x+a.w<=c.x+.01||c.x+c.w<=a.x+.01||a.y+a.h<=c.y+.01||c.y+c.h<=a.y+.01,at+': '+n+' and '+q+' apart')));
  assert.deepEqual(d.numbers,Array.from({length:d.count},(_,i)=>i+1),at+': every tire and the spare numbered');assert(d.font>=12,at+' '+d.font);assert(d.vb.h*d.px<=470,at+': not too tall '+d.vb.h*d.px);assert.equal(d.wide,false);
 }
 const order=['demo-prime','demo-silverado','demo-ram3500','demo-semi','demo-classa','demo-coach','demo-artic'];order.slice(1).forEach((id,i)=>assert(drawn[id]>drawn[order[i]],id+' is drawn longer than '+order[i]));near(drawn['demo-semi']/drawn['demo-prime'],28/15.24,.12,'a semi is as much longer as it really is');
 // two trailers, spares by the dozen, a rig nobody measured
 await p.evaluate(()=>{__app.S.carId='demo-silverado';const t=Garage.car().tires;t.trailers.push({id:'second',name:'Boat',hooked:true,axles:1,per:2,size:'205/75R14',geometry:{lengthFt:16,leftFt:3,rightFt:3,symmetric:true},extraSparesEnabled:true,extraSpares:Array(12).fill('all')});t.trailers[0].hooked=true;Garage.redraw();});
 const both=await p.evaluate(()=>{const s=document.querySelector('#gTires .tz-overview svg'),r=e=>e.getBBox(),a=r(s.querySelector('[data-rig-body="demo-enclosed"]')),b=r(s.querySelector('[data-rig-body="second"]'));return {ratio:a.height/b.height,behind:b.y>a.y+a.height,inside:[...s.querySelectorAll('.tz-spare title')].filter(e=>/Additional/.test(e.textContent)).every(e=>{const q=r(e.parentNode);return q.x>=b.x-.1&&q.x+q.width<=b.x+b.width+.1&&q.y>=b.y-.1&&q.y+q.height<=b.y+b.height+.1;})};});near(both.ratio,24/16,.02);assert(both.behind&&both.inside,'twelve spares fit in the boat trailer');
 // the vehicle's own page draws it alone, with the same shapes
 await p.click('#tzDet');await p.waitForSelector('.tz-car-visual svg');assert.equal(await p.locator('.tz-car-visual [data-rig-body]').count(),1);assert.equal(await p.locator('.tz-car-visual svg').getAttribute('data-kind'),'pickup');
 assert.deepEqual(errors,[]);await p.close();
}console.log('tires tile: one scale for vehicle, trailers and tires; longer is longer; tags readable and apart at 320/448px');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
