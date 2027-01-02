// The trailer's side view (tires.js sideView / bindSize): the height is the owner's own number, set by dragging the roof,
// typing or stepping; never assumed; both drawings keep the same scale, length and axles; the rig's size for truck routes
// (rig.js) is filled from here and saved, exported, imported, discarded and deleted with the trailer.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const ui=require('./onboarding-ui'),out=process.env.SHOTS;
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const [width,theme] of [[320,'light'],[320,'dark'],[448,'light'],[448,'dark']]){
 const p=await b.newPage({viewport:{width,height:900},isMobile:true,hasTouch:true,deviceScaleFactor:2}),errors=[];p.on('pageerror',e=>errors.push(e.stack));await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await p.evaluate(()=>__app.S.setupDone=true);await ui(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));await ui.openTrip(p);
 // an old save: no height, weight or rig anywhere
 await p.evaluate(th=>{document.documentElement.dataset.theme=th;const c=Garage.car();c.tires={size:'195/65R15',sizeSrc:'user',towMode:true,corners:{},spare:{kind:'none'},trailers:[{id:'van',name:'Dry van',hooked:true,axles:2,per:4,size:'295/75R22',warrantyMi:1,geometry:{lengthFt:53,leftFt:4.25,rightFt:4.25,symmetric:true},axlePositions:[.85,.95]},{id:'util',name:'Utility',hooked:false,axles:1,per:2,size:'205/75R15'}]};__app.save();Garage.redraw();},theme);
 const open=async()=>{if(!await p.evaluate(()=>document.getElementById('gTires').open))await p.click('#gTires summary');await p.click('[data-sub="tr:van"]');await require('./spare-settled')(p);await p.waitForSelector('#ttHeightHandle');},tr=()=>p.evaluate(()=>Garage.car().tires.trailers[0]),rig=()=>p.evaluate(()=>Rig.of(Garage.car()));
 const state=()=>p.evaluate(()=>{const q=x=>document.getElementById(x),h=q('ttHeightHandle');return {now:q('ttHeightNow').textContent,ft:q('ttHeightFt').value,inch:q('ttHeightIn').value,value:h.getAttribute('aria-valuenow'),text:h.getAttribute('aria-valuetext'),dashed:!!document.querySelector('[data-side-body].tz-unset'),steps:[q('ttHeightDown').disabled,q('ttHeightUp').disabled]};});
 // the handle's own lock: what it says, what the handle is, and that the length and width lock isn't it
 const locks=()=>p.evaluate(()=>{const q=x=>document.getElementById(x),h=q('ttHeightHandle'),l=q('ttHeightLock'),d=q('ttLengthLock');return [h.disabled,l.getAttribute('aria-label'),l.getAttribute('aria-pressed'),getComputedStyle(h).touchAction,d.getAttribute('aria-pressed'),/^Unlock to drag/.test(q('ttHeightHelp').textContent)];}),shut=[true,'Unlock trailer height handle','false','auto','false',true],opened=[false,'Lock trailer height handle','true','none','false',false];
 // both drawings: same body length, same axle places, same scale (px); the body sits on the wheels, the wheels on the ground
 const inStep=async why=>{const d=await p.evaluate(()=>{const r=e=>e.getBoundingClientRect(),top=r(document.querySelector('[data-tr-body]')),side=r(document.querySelector('[data-side-body]')),ground=r(document.querySelector('[data-side-ground]')).bottom,t=Garage.car().tires,g=Tires.math?Tires.math.trailerGeometry(t.trailers[0],t.corners):TireMath.trailerGeometry(t.trailers[0],t.corners);
   return {len:[top.height,side.width],ax:[...document.querySelectorAll('[data-tr-axle]')].map(e=>{const x=r(e);return (x.top+x.bottom)/2-top.top;}),wh:[...document.querySelectorAll('[data-side-wheel]')].map(e=>{const x=r(e);return (x.left+x.right)/2-side.left;}),tall:ground-side.top,scale:side.width/g.geometry.lengthFt,ground:[...document.querySelectorAll('[data-side-wheel]')].map(e=>Math.abs(r(e).bottom-ground))};});
  assert(Math.abs(d.len[0]-d.len[1])<1.5,why+' length '+JSON.stringify(d));assert.equal(d.ax.length,d.wh.length);d.ax.forEach((a,i)=>assert(Math.abs(a-d.wh[i])<1.5,why+' axle '+JSON.stringify(d)));assert(d.ground.every(x=>x<4),why+' wheels on the ground '+JSON.stringify(d));return d;};
 await open();
 assert.deepEqual(await state(),{now:'Height not entered',ft:'',inch:'',value:null,text:'Not entered',dashed:true,steps:[true,true]});
 assert.equal('heightIn' in await tr(),false,'opening the page stores no height');assert.equal((await rig()).heightIn,null);await inStep('old trailer');
 if(out)await p.locator('.tz-side').screenshot({path:path.join(out,`side-${width}-${theme}-not-entered.png`)});
 assert.deepEqual(await locks(),shut,'locked when the page opens');
 {const [a,z]=await p.evaluate(()=>['ttHeightLock','ttLengthLock'].map(x=>{const e=document.getElementById(x),r=e.getBoundingClientRect(),o=e.parentElement.getBoundingClientRect();return [r.width,r.height,Math.round(o.right-r.right),Math.round(r.top-o.top),getComputedStyle(e).borderRadius,e.querySelector('path').getAttribute('d').replace(/\s/g,'')];}));assert.deepEqual(a,z,'same lock, same corner');}
 // typing (locked): feet alone aren't a height yet; both are; the inches box keeps the focus while tabbing
 await p.fill('#ttHeightFt','13');await p.press('#ttHeightFt','Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'ttHeightIn');
 assert.match(await p.textContent('#ttHeightErr'),/Add the inches/);assert.equal('heightIn' in await tr(),false,'13 on its own is not 13 ft 0 in');
 await p.fill('#ttHeightIn','5.5');await p.press('#ttHeightIn','Tab');assert.equal((await tr()).heightIn,162,'a part inch rounds up');
 assert.deepEqual(await state(),{now:'13 ft 6 in to the highest point',ft:'13',inch:'6',value:'162',text:'13 ft 6 in',dashed:false,steps:[false,false]});
 let d=await inStep('13 ft 6 in');assert(Math.abs(d.tall-13.5*d.scale)<2.5,'drawn at 13.5 ft on the same scale '+JSON.stringify(d));
 await p.fill('#ttHeightIn','14');await p.evaluate(()=>Tires.replyRedraw());await p.press('#ttHeightIn','Tab');await p.waitForTimeout(80);   // a lookup's reply redraws the page as you leave the box: the reason and what you typed stay
 assert.equal(await p.inputValue('#ttHeightIn'),'14');assert.match(await p.textContent('#ttHeightErr'),/0 to 11.*Not saved/);assert.equal((await tr()).heightIn,162);await p.fill('#ttHeightIn','6');await p.press('#ttHeightIn','Tab');assert.equal(await p.textContent('#ttHeightErr'),'');
 assert.deepEqual(await locks(),shut,'typing leaves it locked');
 // steps (locked), then keyboard (unlocked)
 await p.click('#ttHeightUp');assert.equal((await tr()).heightIn,163);await p.click('#ttHeightDown');await p.click('#ttHeightDown');assert.equal((await tr()).heightIn,161);assert.deepEqual(await locks(),shut);
 await p.evaluate(()=>{const h=document.getElementById('ttHeightHandle');h.focus();h.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}));});assert.equal((await tr()).heightIn,161,'arrow keys do nothing while locked');
 await p.click('#ttHeightLock');assert.deepEqual(await locks(),opened);if(out)await p.locator('.tz-side').screenshot({path:path.join(out,`side-${width}-${theme}-unlocked.png`)});
 await p.focus('#ttHeightHandle');await p.keyboard.press('ArrowUp');assert.equal((await tr()).heightIn,162);assert.equal((await state()).text,'13 ft 6 in');assert.equal(await p.evaluate(()=>document.activeElement.id),'ttHeightHandle');
 // dragging: follows the finger, no scroll, nothing saved until it lifts, and a page redraw in the middle doesn't drop it
 await p.locator('.tz-side-diagram').evaluate(e=>e.scrollIntoView({block:'center'}));const cdp=await p.context().newCDPSession(p),frame=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await frame();
 const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:/End|Cancel/.test(type)?[]:[{x,y,id:1}]});
 const roof=()=>p.evaluate(()=>document.querySelector('[data-side-body]').getBoundingClientRect().top),scroll=()=>p.evaluate(()=>document.querySelector('.trailer-page .sub-body').scrollTop);
 const grab=async()=>{const r=await p.locator('#ttHeightHandle').boundingBox();return [r.x+r.width/2,r.y+r.height/2];};
 let [x,y]=await grab(),y0,s0;
 // locked: a finger across the handle scrolls the page and leaves the height alone
 await p.click('#ttHeightLock');assert.deepEqual(await locks(),shut);await p.locator('.tz-side-diagram').evaluate(e=>e.scrollIntoView({block:'center'}));await frame();[x,y]=await grab();s0=await scroll();
 await touch('touchStart',x,y);for(const dy of [-15,-30,-45,-60,-75,-90]){await touch('touchMove',x,y+dy);await frame();}await touch('touchEnd');await p.waitForFunction(s=>document.querySelector('.trailer-page .sub-body').scrollTop>s+30,s0,{timeout:3000});
 assert.equal((await tr()).heightIn,162,'locked: the height stays');assert.equal((await state()).value,'162');assert.equal(await p.isVisible('#ttHeightUndo'),false);
 // unlocked again: a redraw keeps it so
 await p.click('#ttHeightLock');await p.evaluate(()=>Tires.replyRedraw());await frame();assert.deepEqual(await locks(),opened,'a redraw keeps it unlocked');
 let at=-1;for(let i=0;i<40;i++){const n=await scroll();if(n===at)break;at=n;await p.waitForTimeout(60);}   // the swipe's own glide is over
 await p.locator('.tz-side-diagram').evaluate(e=>e.scrollIntoView({block:'center'}));await frame();[x,y]=await grab();y0=await roof();s0=await scroll();await touch('touchStart',x,y);
 for(const dy of [6,12,18,24]){await touch('touchMove',x,y+dy);await frame();assert(Math.abs(await roof()-(y0+dy))<=d.scale/12+1.2,'the roof follows the finger');assert.equal(await scroll(),s0);assert.equal((await tr()).heightIn,162,'not saved mid-drag');if(dy===12){await p.evaluate(()=>{const t=Garage.car().tires;Tires.replyRedraw();});await frame();assert.equal(await p.locator('#ttHeightHandle[data-dragging]').count(),1,'a redraw waits for the finger');}}
 await touch('touchEnd');await frame();const want=162-Math.round(24/d.scale*12),got=(await tr()).heightIn;assert(Math.abs(got-want)<=1,`dragged to ${got}, wanted ${want}`);assert.equal((await state()).value,String(got));await inStep('after the drag');
 // undo puts the measured number back
 assert.equal(await p.isVisible('#ttHeightUndo'),true);await p.click('#ttHeightUndo');assert.equal((await tr()).heightIn,162);assert.equal(await p.isVisible('#ttHeightUndo'),false);
 // a tap on the handle, a tiny wobble or a cancelled drag changes nothing
 await p.locator('.tz-side-diagram').evaluate(e=>e.scrollIntoView({block:'center'}));await frame();[x,y]=await grab();await touch('touchStart',x,y);await touch('touchMove',x,y+2);await touch('touchEnd');await frame();assert.equal((await tr()).heightIn,162);
 await touch('touchStart',x,y);await touch('touchMove',x,y+30);await frame();await touch('touchCancel');await frame();assert.equal((await tr()).heightIn,162);assert.equal((await state()).now,'13 ft 6 in to the highest point');
 // changing the length or an axle above changes the side view too, and keeps the height
 await p.click('#ttHeightLock');await p.click('#ttLengthLock');assert.deepEqual((await locks()).slice(0,5),[...shut.slice(0,4),'true'],'unlocking length leaves height locked');await p.fill('#ttLength','40');await p.press('#ttLength','Tab');await frame();assert.equal(await p.inputValue('#ttLength'),'40');
 assert.equal(await p.evaluate(()=>/body 40\.0 ft/.test(document.querySelector('.tz-side-diagram>svg').getAttribute('aria-label'))),true,'the unlocked draft shows in both');await p.click('#ttLengthLock');await inStep('40 ft');assert.equal((await tr()).geometry.lengthFt,40);assert.equal((await tr()).heightIn,162);
 await p.focus('[data-tr-axle="0"]');await p.keyboard.press('ArrowUp');await p.keyboard.press('ArrowUp');await inStep('moved axle');await p.click('[data-axles="3"]');await inStep('three axles');assert.equal(await p.locator('[data-side-wheel]').count(),3);
 if(out)await p.locator('.tz-side').screenshot({path:path.join(out,`side-${width}-${theme}-13ft6.png`)});
 // the rest of the rig
 await p.click('#ttRig>summary');assert.match(await p.textContent('#ttRigLeft'),/^4 not entered yet/);assert.equal((await rig()).heightIn,null,'the towing vehicle isn\'t answered');
 await p.click('[data-rig-veh="no"]');assert.equal((await rig()).heightIn,162);
 await p.click('[data-rig-veh="yes"]');assert.equal((await rig()).heightIn,null);await p.fill('#ttVehFt','13');await p.press('#ttVehFt','Tab');await p.fill('#ttVehIn','8');await p.press('#ttVehIn','Tab');assert.equal((await rig()).heightIn,164,'a taller tractor counts');
 for(const [id,v] of [['ttWeight','45000'],['ttRigLength','65'],['ttRigWeight','44000']]){await p.fill('#'+id,v);await p.press('#'+id,'Tab');}
 assert.match(await p.textContent('#ttRigWeightErr'),/Check both/);assert.equal((await rig()).weightLb,null);await p.fill('#ttRigWeight','79500');await p.press('#ttRigWeight','Tab');assert.equal(await p.textContent('#ttRigWeightErr'),'');
 await p.click('[data-rig-yn="hazmat"][data-v="false"]');await p.click('[data-rig-yn="propane"][data-v="true"]');await p.click('[data-rig-yn="propane"][data-v="true"]');assert.equal((await rig()).propane,null,'the same answer again takes it back');await p.click('[data-rig-yn="propane"][data-v="false"]');
 assert.deepEqual(await rig(),{heightIn:164,widthIn:102,lengthFt:65,weightLb:79500,hazmat:false,propane:false,missing:[],estimated:['width'],towing:true,trailerAxles:[3],axlesSure:true,trailerFt:40});assert.match(await p.textContent('#ttRigLeft'),/13 ft 8 in tall, 65 ft, 79,500 lb/);
 assert.equal(await p.evaluate(()=>document.querySelector('.trailer-page .sub-body').scrollWidth<=document.querySelector('.trailer-page .sub-body').clientWidth&&document.documentElement.scrollWidth<=innerWidth),true,'no sideways scroll');
 // kingpin and wheelbase: as typed, never more than the trailer, and only when entered
 await p.fill('#ttKing','56');await p.press('#ttKing','Tab');assert.match(await p.textContent('#ttKingErr'),/too long for this trailer/);assert.equal((await rig()).kpraFt,undefined);
 await p.fill('#ttKing','30.5');await p.press('#ttKing','Tab');await p.fill('#ttBase','233.5');await p.press('#ttBase','Tab');assert.equal(await p.textContent('#ttKingErr'),'');assert.deepEqual(await rig().then(r=>[r.kpraFt,r.wheelbaseIn]),[30.5,233.5]);assert.match(await p.textContent('#ttRig'),/Hitch to center of last axle/);
 if(out)await p.locator('#ttRig').screenshot({path:path.join(out,`rig-${width}-${theme}.png`)});
 // saved: closed and opened again; saved to the phone's settings
 const full=await rig();await p.click('.trailer-page .sub-back');await p.waitForSelector('.trailer-page',{state:'detached'});assert.match(await p.textContent('[data-sub="tr:van"]'),/13 ft 6 in tall/);await open();assert.deepEqual(await locks(),shut);await p.click('#ttHeightLock');await p.click('.trailer-page .sub-back');await p.waitForSelector('.trailer-page',{state:'detached'});await open();assert.deepEqual(await locks(),shut,'left unlocked: locked again when it opens');await p.evaluate(()=>Tires.replyRedraw());assert.deepEqual(await locks(),shut,'a redraw keeps it locked');assert.equal((await state()).now,'13 ft 6 in to the highest point');assert.equal(await p.inputValue('#ttVehIn'),'8');
 // Discard puts everything back as it was when the page opened
 await p.click('#ttHeightUp');await p.click('#ttRig>summary');await p.fill('#ttRigLength','80');await p.press('#ttRigLength','Tab');await p.fill('#ttVehIn','0');await p.press('#ttVehIn','Tab');await p.click('#ttDiscard');await p.waitForSelector('#cfm.on #cfmYes');await p.click('#cfmYes');await p.waitForSelector('.trailer-page',{state:'detached'});assert.deepEqual(await rig(),full);
 // the app's own export, imported where the car isn't in the garage
 assert.deepEqual(await p.evaluate(()=>{const N=__app.N,S=__app.S,save=N.saveDownload,share=N.shareText;let text='';N.saveDownload=(n,m,t)=>{text=t;return 'x';};N.shareText=()=>{};__data.exportData('all');N.saveDownload=save;N.shareText=share;const id=S.carId,keep=S.cars;S.cars=[];__data.mergeData(JSON.parse(text),'all');const c=S.cars.find(x=>x.id===id),r=Rig.of(c),h=c.tires.trailers[0].heightIn;S.cars=keep;return [h,r];}),[162,full]);
 // delete takes the trailer and its rig answers
 await open();await p.click('#ttDel');await p.waitForSelector('#cfm.on #cfmYes');await p.click('#cfmYes');await p.waitForSelector('.trailer-page',{state:'detached'});assert.deepEqual(await p.evaluate(()=>{const t=Garage.car().tires;return [t.trailers.map(x=>x.id),'rigs' in t];}),[['util'],false]);
 assert.deepEqual(errors,[]);await p.close();
}console.log('320/448px light and dark: side view in step with the one above; height by drag (behind its own lock), typing, steps and keys, never assumed; rig size filled, saved, discarded, exported and deleted with the trailer');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
