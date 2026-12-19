const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const SRC=fs.readFileSync('assets/web/tripnotifications.js','utf8');
// A page with the check banner (#wmCheck) and a MutationObserver that reports class changes synchronously.
function page(){
 const handlers={},sent=[],c={Date,Promise,JSON};c.window=c;c.__app={N:{tripQueue:true}};
 c.__trip={call:async(fn,a,p)=>{sent.push({fn,a,p:JSON.parse(p)});return {ok:true};}};
 c.addEventListener=(n,f)=>(handlers[n]=handlers[n]||[]).push(f);
 const fire=(n,detail)=>(handlers[n]||[]).forEach(f=>f({detail}));
 const watchers=[],cls=new Set(['banner','hidden']);
 const banner={classList:{contains:k=>cls.has(k),add:k=>{cls.add(k);watchers.forEach(w=>w());},remove:k=>{cls.delete(k);watchers.forEach(w=>w());}}};
 c.document={getElementById:id=>id==='wmCheck'?banner:null};
 c.MutationObserver=function(cb){this.observe=()=>watchers.push(()=>cb([]));};
 vm.runInNewContext(SRC,c);
 // what app.js's showSiteCheck does: the event, then the banner shows
 const need=(key)=>{fire('sitecheckneeded',{key,label:key});banner.classList.remove('hidden');};
 const clears=()=>sent.filter(n=>n.a==='clear');
 return {c,sent,fire,banner,need,clears};
}
const tick=()=>new Promise(r=>setTimeout(r,0));
(async()=>{
 {const handlers={},sent=[],c={Date,Promise,JSON};c.window=c;c.__app={N:{tripQueue:true}};c.__trip={call:async(fn,a,p)=>{sent.push({fn,a,p:JSON.parse(p)});return {ok:true};}};c.addEventListener=(n,f)=>handlers[n]=f;vm.runInNewContext(SRC,c);for(const key of ['gasweb','walmart','murphy','tesla','chargepoint']){handlers.sitecheckneeded({detail:{key,label:key}});handlers.sitecheckneeded({detail:{key,label:key}});}await Promise.resolve();assert.equal(sent.length,5);assert(sent.every(n=>n.a==='check'&&n.p.site&&/paused/.test(n.p.text)));assert.equal(c.TripNotify.pendingSite(),'chargepoint');delete c.__app.N.tripQueue;assert((await c.TripNotify.send('ready',{})).unavailable);}

 // Done after the check (native endVerify → onSiteVerified → 'sitecheckdone'): cancelled even though Open hid the banner first.
 {const t=page();t.need('gasweb');await tick();assert.equal(t.sent[0].a,'check');
  t.fire('sitecheckopened');t.banner.classList.add('hidden');await tick();
  assert.equal(t.clears().length,0,'opening the check keeps the notification until the check is done');
  assert.equal(t.c.TripNotify.pendingSite(),'gasweb');
  t.fire('sitecheckdone',{key:'brave'});await tick();assert.equal(t.clears().length,0,'another site\'s check leaves it');
  t.fire('sitecheckdone',{key:'gasweb'});await tick();
  assert.equal(t.clears().length,1);assert.equal(t.clears()[0].p.site,'gasweb');assert.equal(t.c.TripNotify.pendingSite(),null);
  t.fire('sitecheckdone',{key:'gasweb'});await tick();assert.equal(t.clears().length,1,'nothing to clear twice');}

 // × (skip) or a scan cancel hides the banner: cancelled.
 {const t=page();t.need('tesla');t.banner.classList.add('hidden');await tick();
  assert.equal(t.clears().length,1);assert.equal(t.c.TripNotify.pendingSite(),null);}

 // The keyless scan ends while its check is pending: cancelled; a scan still running (paused) keeps it.
 {const t=page();let busy=true;t.c.KeylessGas={isBusy:()=>busy};t.need('walmart');
  t.fire('keylessscanchange');await tick();assert.equal(t.clears().length,0);
  busy=false;t.fire('keylessscanchange');await tick();assert.equal(t.clears().length,1);assert.equal(t.c.TripNotify.pendingSite(),null);}

 // An EV network's check isn't tied to the gas scan ending.
 {const t=page();t.c.KeylessGas={isBusy:()=>false};t.need('chargepoint');t.fire('keylessscanchange');await tick();assert.equal(t.clears().length,0);}

 // A check whose notification was throttled (same site within a minute) still clears pendingSite but sends nothing.
 {const t=page();t.need('gasweb');t.fire('sitecheckdone',{key:'gasweb'});await tick();t.need('gasweb');await tick();
  assert.equal(t.sent.filter(n=>n.a==='check').length,1);t.banner.classList.add('hidden');await tick();
  assert.equal(t.clears().length,1);assert.equal(t.c.TripNotify.pendingSite(),null);}

 // Wiring: app.js says when a check is opened and done; native knows the clear action and cancels the check notification.
 const app=fs.readFileSync('assets/web/app.js','utf8'),main=fs.readFileSync('src/com/bensanzone/fuelmap/MainActivity.java','utf8'),svc=fs.readFileSync('src/com/bensanzone/fuelmap/TripQueueService.java','utf8');
 assert.match(app,/window\.onSiteVerified = function \(key\) \{\s*window\.dispatchEvent\(new CustomEvent\('sitecheckdone',\{detail:\{key:key\}\}\)\)/);
 assert.match(app,/dispatchEvent\(new Event\('sitecheckopened'\)\)[^\n]*\r?\n\s*\$\('wmCheck'\)\.classList\.add\('hidden'\); if \(checkKey && N\.siteVerify\) N\.siteVerify/);
 assert.match(main,/"check","clear","finish"/);assert.match(main,/"clear"\.equals\(action\)[\s\S]{0,300}TripQueueService\.clearCheck\(/);
 assert.match(svc,/static void clearCheck\(Context context\)\{[^}]*cancel\(CHECK\)/);
 console.log('Website check notifications: deduplication, browser fallback, cleared when the check is done, skipped or its scan ends');
})().catch(e=>{console.error(e);process.exitCode=1;});
