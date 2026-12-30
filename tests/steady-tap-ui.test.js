// A tap must reach the button under the finger. The status bar coming or going moves the page 54 px, more than a button's
// height: when that happened between press and release, the press and the release hit different elements and the tap did
// nothing (Garage "+ Add car" now and then in CI, 0.0.657). The bar now waits for the finger to lift. The same for the
// line in the car editor that says what's loading. Real mouse and touch input; what happens mid-press is forced.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const ui=require('./onboarding-ui'),epa=require('./epa-rows'),extra=JSON.parse(fs.readFileSync(path.join(__dirname,'epa-rows-phev.json'),'utf8'));
const frames=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
const shown=p=>p.evaluate(()=>document.body.classList.contains('tasks-visible'));
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined}),lost=[];try{for(const width of [320,448])for(const touch of [false,true]){
 const p=await b.newPage({viewport:{width,height:900},hasTouch:touch,isMobile:touch}),errors=[],by=(touch?'touch':'mouse')+' '+width;p.on('pageerror',e=>errors.push(e.stack));await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await ui(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));await epa.install(p,{downloaded:false,rows:extra});await require('./tap-notes')(p);
 // the app stops waiting for a finger after 1.5 s; a busy test machine can take longer than that between press and release
 await p.evaluate(()=>{window.__tapMax=20000;__app.S.epaListChecked=Date.now();window.__hold=false;__mocks.siteRead=(k,a)=>k!=='brave'?{error:'none'}:a.kind==='trims'?{text:'Trims: SE, XSE',src:'ai'}:{gal:14.5,text:'14.5 gallons',src:'ai'};
  // fueleconomy.gov answers; the versions only once the test lets them go
  const N=__app.N,f=N.fetchJson;N.fetchJson=function(req,url){const m=/ws\/rest\/vehicle\/(.*)$/.exec(url);if(!m)return f.apply(this,arguments);const t=setInterval(()=>{if(!/^menu\/options/.test(m[1])||!__hold){clearInterval(t);const body=__epaList.answer(m[1]);onNativeResult(req,body==null?{error:'HTTP 404',status:404}:{body});}},15);};});
 const cdp=await p.context().newCDPSession(p);
 // press, let `during` happen and the page draw, release
 const press=async(sel,during)=>{const r=await p.locator(sel).boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
  if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});else{await p.mouse.move(x,y);await p.mouse.down();}
  await during();await frames(p);
  if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await p.mouse.up();await frames(p);};
 const discard=async()=>{await p.click('#gDiscard');await p.waitForSelector('#cfm.on #cfmYes');await p.click('#cfmYes');await p.waitForSelector('.car-edit',{state:'detached'});await p.waitForSelector('#cfm',{state:'detached'});};
 const idle=()=>p.waitForFunction(()=>!Garage.trimBusy()&&!Tasks.list().length&&!document.body.classList.contains('tasks-visible'));
 await ui.openTrip(p);
 for(const how of ['goes away','appears']){
  await idle();await frames(p);
  const start=()=>p.evaluate(()=>{window.__end=Tasks.begin('car-photo',{text:'Looking for a photo of your car',quiet:true});}),end=()=>p.evaluate(()=>__end());
  if(how==='goes away'){await start();await p.waitForFunction(()=>document.body.classList.contains('tasks-visible'));await frames(p);}
  await press('.g-add',how==='goes away'?end:start);
  // the tap opened the editor, and the bar caught up once the finger was up
  if(!await p.locator('#gSave').count()){lost.push(by+': + Add car, the bar '+how+' ['+await require('./tap-notes').last(p)+']');}else await discard();
  if(how==='appears'){await p.waitForFunction(()=>document.body.classList.contains('tasks-visible'));await end();}
  await p.waitForFunction(()=>!Tasks.list().length&&!document.body.classList.contains('tasks-visible'));
 }
 // a finger held still doesn't stop the bar's text from changing, only its coming and going
 await p.evaluate(()=>{window.__end=Tasks.begin('car-photo',{text:'First',quiet:true});});await p.waitForFunction(()=>/First/.test(document.getElementById('jobBar').textContent));
 await press('.g-top h3',async()=>{await p.evaluate(()=>Tasks.upsert('car-photo',{text:'Second'}));await p.waitForFunction(()=>/Second/.test(document.getElementById('jobBar').textContent),null,{timeout:3000});});await p.evaluate(()=>__end());
 await p.waitForFunction(()=>!document.body.classList.contains('tasks-visible'));
 // the editor: the versions arrive (their loading line goes away, 54 px) while the box below it is pressed
 await idle();await p.click('.g-add');const pick=async(id,v)=>{await p.waitForFunction(([id,v])=>[...document.getElementById(id).options].some(o=>o.value===v),[id,v]);await p.selectOption('#'+id,v);};
 await pick('eYear','2024');await pick('eMake','Mazda');await p.evaluate(()=>{__hold=true;});await pick('eModel','CX-90 4WD');
 await p.waitForFunction(()=>/Loading the versions/.test(document.getElementById('epaLoading').textContent));await p.waitForSelector('#gNoTrim');await frames(p);
 await press('#gNoTrim',async()=>{await p.evaluate(()=>{__hold=false;});await p.waitForFunction(()=>document.querySelectorAll('#eOpt option').length>2);});
 if(!await p.evaluate(()=>Garage.car().noTrim===true))lost.push(by+': This car has no trim, the versions arrived ['+await require('./tap-notes').last(p)+']');
 await p.waitForFunction(()=>!document.getElementById('epaLoading').textContent);
 // the versions arrive after the finger has lifted but before the touch's click (it failed so on GitHub, 0.0.693): the same wait
 if(touch){await discard();await idle();await p.click('.g-add');await pick('eYear','2025');await pick('eMake','Toyota');await p.evaluate(()=>{__hold=true;__tapGap=20000;});await pick('eModel','RAV4 AWD');
  await p.waitForFunction(()=>/Loading the versions/.test(document.getElementById('epaLoading').textContent));await p.waitForSelector('#gNoTrim');await frames(p);
  const moved=await p.evaluate(async()=>{const el=document.getElementById('gNoTrim'),y=el.getBoundingClientRect().top,ev=k=>el.dispatchEvent(new PointerEvent(k,{bubbles:true,pointerType:'touch',pointerId:9}));
   ev('pointerdown');ev('pointerup');__hold=false;while(document.querySelectorAll('#eOpt option').length<=2&&Garage.trimBusy())await new Promise(r=>setTimeout(r,20));await new Promise(r=>setTimeout(r,300));
   const same=el.isConnected&&Math.abs(el.getBoundingClientRect().top-y)<1;el.click();return !same;});
  if(moved)lost.push(by+': the versions arrived between the lift and the click, and moved the box');
  else await p.waitForFunction(()=>Garage.car().noTrim===true&&!document.getElementById('epaLoading').textContent);}
 assert.deepEqual(errors,[]);await p.close();
}assert.deepEqual(lost,[],'taps that did nothing');console.log('320/448px mouse and touch: the status bar coming or going, or the versions arriving, mid-press never loses the tap; the bar catches up after it');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
