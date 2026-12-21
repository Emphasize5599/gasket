// Garage → Reorder cars (garage/car-order; was Edit car order): drag a car by its handle (mouse and touch) or use the arrows; Cancel
// leaves the order alone, Done saves it. The order outlasts a reload and is the order the car picker (the carousel dots)
// and Compare's vehicle list use. Reordering never changes the selected car.
// Waits on state (the page's data-order, S.cars), never on the rows' slide animation.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const ui=require('./onboarding-ui'),rowCheck=require('./edit-row-check');
const ids=p=>p.evaluate(()=>__app.S.cars.map(c=>c.id));
const pageOrder=p=>p.evaluate(()=>(document.querySelector('.car-order')||{dataset:{}}).dataset.order);
const dots=p=>p.evaluate(()=>[...document.querySelectorAll('#tGarage .gc-dot')].map(b=>b.dataset.car));
// press a row's handle, move in small steps to the middle of row `to`, let go
async function drag(p,from,to,touch){
 const box=async i=>(await p.locator('.co-row').nth(i).locator('[data-co-grip]').boundingBox());
 const a=await box(from),b=await box(to),x=a.x+a.width/2,y0=a.y+a.height/2,y1=b.y+b.height/2+(to>from?6:-6);
 if(touch){const cdp=await p.context().newCDPSession(p),t=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
  await t('touchStart',y0);for(let i=1;i<=12;i++)await t('touchMove',y0+(y1-y0)*i/12);await t('touchEnd');await cdp.detach();return;}
 await p.mouse.move(x,y0);await p.mouse.down();for(let i=1;i<=12;i++)await p.mouse.move(x,y0+(y1-y0)*i/12);await p.mouse.up();
}
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const width of [320,360,411,448]){
 const ctx=await b.newContext({viewport:{width,height:860},hasTouch:true}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.stack));
 await p.route(/^https?:\/\//,r=>r.abort());await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await ui(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await p.evaluate(()=>{const S=__app.S;S.cars.push({id:'prius21',name:'2021 Toyota Prius',year:2021,make:'Toyota',model:'Prius',trim:'LE',nick:'Blue car',epa:{city:54,hwy:50,comb:52,fuel:'Regular Gasoline'},type:'hybrid',power:'hybrid',grade:'regular',tank:11.3,obs:{},entries:[],info:{}});S.carId='venza12';__app.save();});
 await ui.openTrip(p);await p.waitForSelector('#tGarage #gOrder');
 assert.deepEqual(await ids(p),['corolla20','venza12','prius21']);
 // Owner: the buttons sit in the tile's heading row, at its right, each as wide as its words. Narrow phones (320, and
 // 360 with a wide font) can't fit them beside "Your car": one line of their own under it, still at the right.
 const header=(r,why)=>{assert.deepEqual([r.inHeader,r.heading,r.headingLeft,r.headingLines],[true,'Your car',true,1],why+JSON.stringify(r));assert(r.below||r.beside,why+'level with the heading: '+JSON.stringify(r));if(width>=411)assert(r.beside,why+'beside the heading at '+width+': '+JSON.stringify(r));};
 let row=await rowCheck.settled(p);
 assert.deepEqual({text:row.text,lines:row.lines,fit:row.fit,lineRight:row.lineRight,inside:row.inside,noScroll:row.noScroll},{text:['Edit car','Reorder cars','+ Add car'],lines:1,fit:true,lineRight:true,inside:true,noScroll:true},JSON.stringify(row));
 assert(row.spare>=7,'room to spare: '+JSON.stringify(row));header(row,'');
 // a much wider font (Verdana, wider than DejaVu Sans): still one line, the words smaller only as needed
 const wide=await p.addStyleTag({content:'#tGarage .g-top *{font-family:Verdana,"DejaVu Sans",sans-serif!important}'});
 row=await rowCheck.settled(p);assert.deepEqual([row.lines,row.fit,row.lineRight,row.inside],[1,true,true,true],'wide font: '+JSON.stringify(row));assert(row.fs>=11.5&&row.spare>=7,'wide font: '+JSON.stringify(row));header(row,'wide font: ');
 // a large text size that can't fit even at 11.5 px: wraps, every line still right-aligned, nothing off screen
 const big=await p.addStyleTag({content:'#tGarage .g-edit-row .btn{letter-spacing:9px}'});
 row=await rowCheck.settled(p);assert.deepEqual([row.lines>1,row.fs,row.fit,row.lineRight,row.inside,row.noScroll],[true,11.5,true,true,true,true],'large text: '+JSON.stringify(row));
 await big.evaluate(e=>e.remove());await wide.evaluate(e=>e.remove());
 row=await rowCheck.settled(p);assert.equal(row.lines,1,'back to one line: '+JSON.stringify(row));
 // Cancel restores (after moving with the arrows and dragging)
 await p.click('#gOrder');await p.waitForSelector('.car-order .co-row');
 assert.deepEqual(await p.locator('.co-row .co-name b').allTextContents(),['2020 Corolla Hybrid LE','2012 Venza XLE','Blue car']);
 assert.equal(await p.isDisabled('.co-row:first-child [data-co-up]'),true);assert.equal(await p.isDisabled('.co-row:last-child [data-co-down]'),true);
 await p.click('.co-row:first-child [data-co-down]');await p.waitForFunction(()=>document.querySelector('.car-order').dataset.order==='venza12,corolla20,prius21');
 await p.click('#coCancel');await p.waitForSelector('.car-order',{state:'detached'});
 assert.deepEqual(await ids(p),['corolla20','venza12','prius21'],'Cancel keeps the old order');
 // the phone's Back is a cancel too
 await p.click('#gOrder');await p.waitForSelector('.car-order .co-row');await p.click('.co-row:nth-child(2) [data-co-up]');await p.waitForFunction(()=>document.querySelector('.car-order').dataset.order.startsWith('venza12'));
 await p.click('.car-order .sub-back');await p.waitForSelector('.car-order',{state:'detached'});assert.deepEqual(await ids(p),['corolla20','venza12','prius21'],'Back keeps the old order');
 // the arrows: focus stays on the moved car's button, Done saves
 await p.click('#gOrder');await p.waitForSelector('.car-order .co-row');
 await p.click('.co-row:last-child [data-co-up]');await p.waitForFunction(()=>document.querySelector('.car-order').dataset.order==='corolla20,prius21,venza12');
 assert.equal(await p.evaluate(()=>document.activeElement.closest('.co-row').dataset.co),'prius21','focus follows the moved car');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.co-row')].every(r=>r.getBoundingClientRect().right<=innerWidth)),true,'order page fits');
 // drag with the mouse: Corolla (first) to the end
 await drag(p,0,2,false);await p.waitForFunction(()=>document.querySelector('.car-order').dataset.order==='prius21,venza12,corolla20');
 // drag by touch: Venza (middle) to the top
 await drag(p,1,0,true);await p.waitForFunction(()=>document.querySelector('.car-order').dataset.order==='venza12,prius21,corolla20');
 await p.click('#coDone');await p.waitForSelector('.car-order',{state:'detached'});
 assert.deepEqual(await ids(p),['venza12','prius21','corolla20'],'Done saves the order');
 assert.equal(await p.evaluate(()=>__app.S.carId),'venza12','the selected car is unchanged');
 await p.waitForFunction(()=>[...document.querySelectorAll('#tGarage .gc-dot')].map(b=>b.dataset.car).join()==='venza12,prius21,corolla20');
 assert.equal(await p.evaluate(()=>JSON.parse(__app.N.loadSettings()).cars.map(c=>c.id).join()),'venza12,prius21,corolla20','saved');
 // a reload keeps the order (handed over by an init script, as map-scan-merge does)
 const snap=await p.evaluate(()=>({s:__app.N.loadSettings(),c:__app.N.loadCache(),kv:window.__kv||{}}));
 await p.addInitScript(d=>{try{sessionStorage.setItem('standinRestored',JSON.stringify({s:d.s,c:d.c}));}catch(e){}window.__kv=JSON.parse(JSON.stringify(d.kv));},snap);
 await p.reload();await p.waitForFunction(()=>window.__app&&__app.S.cars&&__app.S.cars.length===3);
 assert.deepEqual(await ids(p),['venza12','prius21','corolla20'],'kept after a reload');assert.equal(await p.evaluate(()=>__app.S.carId),'venza12');
 if(await p.locator('#onboarding').count())await ui(p);
 await ui.openTrip(p);await p.waitForSelector('#tGarage .gc-dot');
 assert.deepEqual(await dots(p),['venza12','prius21','corolla20'],'the car picker uses the order');
 assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('#tGarage .gc-dot')].map(b=>b.getAttribute('aria-label'))),['2012 Venza XLE','Blue car','2020 Corolla Hybrid LE']);
 assert.deepEqual(errors,[]);await ctx.close();
}console.log('320-448px Edit car, Reorder cars and + Add car sit at the right of the Your car heading (under it when they do not fit), buttons as wide as their words; arrows, mouse and touch drag; Cancel / Back keep the order; Done saves it, keeps the selected car, outlasts a reload and orders the car picker');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
