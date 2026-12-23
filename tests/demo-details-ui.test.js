/* What a person sees of each demo: no blank tire box on any page (vehicle and every trailer), its own photo with its credit, and the
 * order photos win in. Commons saying "too busy" is asked again soon instead of tomorrow. */
const assert=require('node:assert/strict'),path=require('path'),{pathToFileURL}=require('url'),{chromium}=require('playwright');
(async()=>{const shots=process.argv[2],b=await chromium.launch({headless:true,executablePath:process.env.CHROME||undefined});try{
 const p=await b.newPage({viewport:{width:320,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(pathToFileURL(path.resolve(__dirname,'../assets/web/index.html')).href);
 await p.evaluate(()=>{window.asked=[];const px='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';window.__mocks=window.__mocks||{};__mocks.image=u=>{asked.push(u);return window.noImage?{error:'offline'}:{body:px};};__mocks.nhtsaPic=()=>({results:[]});__mocks.commons=u=>{asked.push(u);return window.commonsReply||{error:{code:'cirrussearch-too-busy-error'}};};});
 await require('./onboarding-ui')(p);await p.evaluate(()=>Garage.installDemo(DemoCars.create().map(c=>c.id)));await require('./onboarding-ui').openTrip(p);
 const blanks=()=>p.evaluate(()=>{const b=[...document.querySelectorAll('.sub-body')].pop(),r=[];b.querySelectorAll('input,select').forEach(e=>{if(e.type==='checkbox'||e.type==='radio'||/^tt(City|Mpg|Mph|MpgLb)$/.test(e.id))return;if(!e.value||e.getAttribute('aria-invalid'))r.push(e.id||e.dataset.dot||e.dataset.corner||e.dataset.trDot||e.dataset.trCorner||e.className);});b.querySelectorAll('.tz-tire').forEach(e=>{if(/Specify|Needs/.test(e.innerText))r.push(e.dataset.tire||e.dataset.trTire);});return r.concat(b.scrollWidth>b.clientWidth?['sideways scroll']:[]);});
 const shot=async n=>{if(!shots)return;const h=await p.evaluate(()=>{const b=[...document.querySelectorAll('.sub-body')].pop();return b?b.scrollHeight+170:900;});await p.setViewportSize({width:320,height:Math.min(h,4000)});await p.waitForTimeout(120);await p.screenshot({path:path.join(shots,n+'.png')});await p.setViewportSize({width:320,height:900});};
 const ids=await p.evaluate(()=>__app.S.cars.filter(Garage.isDemo).map(c=>c.id));assert.equal(ids.length,15);
 for(const id of ids){
  await p.evaluate(i=>{__app.S.carId=i;Garage.redraw();document.querySelector('#gTires').open=true;},id);
  const photo=await p.evaluate(()=>DemoCars.photo(Garage.car()));
  if(photo){await p.waitForFunction(()=>document.querySelector('.gc-pic img'),null,{timeout:8000}).catch(()=>assert.fail(id+' shows its photo'));assert.equal(await p.evaluate(()=>CarPics.which(Garage.car(),false)),'demo',id);
   const cr=await p.evaluate(()=>CarPics.credit(Garage.car()));assert(cr.text.includes(photo.artist)&&cr.text.includes(photo.license)&&cr.text.includes('Wikimedia Commons'),id+' credit');assert.equal(cr.url,photo.page);}
  await p.click('#tzDet');await p.waitForSelector('#tzMulti');assert.deepEqual(await blanks(),[],id+': nothing blank');assert.equal(await p.evaluate(()=>{const s=document.querySelector('.tz-car-tires'),t=Garage.car().tires;return !s||!!s.querySelector('[data-tire]')||s.innerText.includes(t.model);}),true,id+' names its tires');assert.doesNotMatch(await p.innerText('.sub-body'),/Fill in all four/);await shot(id);
  const one=await p.evaluate(()=>{const e=document.querySelector('[data-tire]');return e&&e.dataset.tire;});
  if(one){await p.click('[data-tire="'+one+'"]');await p.waitForSelector('#tpMiles');assert.deepEqual(await blanks(),[],id+': one tire');await shot(id+'-one');await p.evaluate(()=>window.onBack());await p.waitForSelector('#tzMulti');}
  await p.evaluate(()=>window.onBack());await p.waitForFunction(()=>!document.querySelector('#tzMulti'));
  for(const t of await p.evaluate(()=>(Garage.car().tires.trailers||[]).map(t=>t.id))){
   await p.evaluate(t=>{Garage.car().tires.trailers.forEach(x=>x.hooked=x.id===t);Garage.redraw();},t);await p.click('[id="tzTr_'+t+'"]');await p.waitForSelector('#ttBy');assert.deepEqual(await blanks(),[],id+' '+t);await shot(id+'-'+t);await p.evaluate(()=>window.onBack());await p.waitForFunction(()=>!document.querySelector('#ttBy'));}
 }
 // the two without an honest photo: Commons is busy, so it's asked again within the hour, not tomorrow
 const busy=await p.evaluate(()=>{const c=__app.S.cars.find(c=>c.id==='demo-classa');return c.pic&&c.pic.wiki;});assert.equal(busy&&busy.busy,true);assert.match(busy.err,/busy/);
 await p.evaluate(()=>{asked.length=0;const c=__app.S.cars.find(c=>c.id==='demo-classa');c.pic.wiki.fail=Date.now()-20*60e3;return CarPics.ensure(c);});assert(await p.evaluate(()=>asked.length>0),'asked again after a quarter of an hour');
 await p.evaluate(()=>{asked.length=0;window.commonsReply={query:{pages:{}}};const c=__app.S.cars.find(c=>c.id==='demo-classa');c.pic.wiki.fail=Date.now()-20*60e3;return CarPics.ensure(c);});
 await p.evaluate(()=>{asked.length=0;const c=__app.S.cars.find(c=>c.id==='demo-classa');c.pic.wiki.fail=Date.now()-20*60e3;return CarPics.ensure(c);});assert.equal(await p.evaluate(()=>asked.length),0,'a real "none" keeps for a day');
 // a photo you chose wins; a demo turned into another vehicle looks one up like any car
 assert.equal(await p.evaluate(async()=>{const c=__app.S.cars.find(c=>c.id==='demo-semi');c.pic.chosen={url:'x',sig:CarPicMath.sig(c),artist:'me'};return CarPics.which(c,false);}),'chosen');
 assert.equal(await p.evaluate(async()=>{const c=__app.S.cars.find(c=>c.id==='demo-coach');c.model='Other';await CarPics.ensure(c);return !!c.pic.demo;}),false);
 assert.deepEqual(errors,[]);console.log('demos: no blank tire box, own photos with credits, busy photo search retried');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
