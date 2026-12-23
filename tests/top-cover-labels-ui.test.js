// Owner (0.0.633): the green best-price bubble went missing when the cheapest station sat under the top bar. It now
// comes out just below the bar with a line back to the station. A station under the bottom sheet isn't in view: not
// listed and never green. Moving the sheet re-measures what's in view.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  let p;const errors=[];
  const url=pathToFileURL(path.resolve('assets/web/index.html')).href+'#restored';
  const seed=g=>({s:JSON.stringify({setupDone:true,brands:{exxon:true}}),c:JSON.stringify({lastFetch:{lat:34.745,lng:-92.29,ts:Date.now()-100000},g,o:{}})});
  // 0.0.652: the stations are placed against the sheet as it is WITH them listed (0.0.649-0.0.651 CI timed out waiting
  // for 3 bubbles, 2 of 5 runs, not reproduced locally): the sheet's height follows its content (empty list vs three
  // rows, fonts), and the first version measured it once, on the empty first load. Now: wait for the sheet to hold still,
  // open with stations, measure the listed sheet, open again with stations placed by that; each wait names its stage.
  const settled=async(stage)=>{await p.waitForSelector('#btnLocate.live',{timeout:30000});
   await p.waitForFunction(()=>{const t=Math.round(document.getElementById('listSheet').getBoundingClientRect().top),w=window.__shWatch;
    if(!w||w.t!==t){window.__shWatch={t,at:Date.now()};return false;}return Date.now()-w.at>=500;},null,{timeout:20000,polling:100})
    .catch(e=>{throw Error('['+stage+'] the sheet never held still: '+e.message);});};
  // stations at screen spots: under the price chips, under the sheet (cheapest), mid map, and lower mid map
  const place=()=>p.evaluate(()=>{
   const m=__app.map,now=new Date().toISOString(),sh=document.getElementById('listSheet').getBoundingClientRect().top-m.getContainer().getBoundingClientRect().top;
   const mk=(i,x,y,price)=>{const q=m.containerPointToLatLng([x,y]);return {id:'ChIJTopCover0'+i,brand:'exxon',name:'Exxon',address:i+' Main St',lat:q.lat,lng:q.lng,google:true,prices:{regular:{price,updated:now}}};};
   return [mk(1,140,30,2.59),mk(2,180,sh+50,2.19),mk(3,120,300,2.99),mk(4,240,sh-120,3.09)];
  });
  // Each set of stations gets its own page, seeded before the app starts. Passing them to a reloaded page in
  // sessionStorage was the flake (0.0.662 CI: "0 stations"): CI's headless Chromium often gives a reloaded file:// page
  // blank sessionStorage (32 of 102 set-ups, 89 of 98 on a busy runner). Only this browser stand-in keeps stations there.
  const open=async(g,stage)=>{if(p)await p.close();p=await browser.newPage({viewport:{width:360,height:740}});p.on('pageerror',e=>errors.push(e.message));
   await p.addInitScript(v=>sessionStorage.setItem('standinRestored',v),JSON.stringify(seed(g)));await p.goto(url);await settled(stage);
   assert.equal(await p.evaluate(()=>__app.stations().length),g.length,'['+stage+'] the app starts with the stations it was given');};
  await open([],'first load');
  await open(await place(),'stations listed');
  await open(await place(),'stations placed');
  await p.waitForFunction(()=>document.querySelectorAll('.leaflet-tooltip.mbub').length===3,null,{timeout:20000}).catch(async e=>{
   const d=await p.evaluate(()=>{const m=__app.map,sh=document.getElementById('listSheet').getBoundingClientRect().top;
    return {bubbles:[...document.querySelectorAll('.leaflet-tooltip.mbub')].map(b=>b.dataset.id),sheetTop:Math.round(sh),
     stations:(__app.stations?__app.stations():[]).map(s=>{const q=m.latLngToContainerPoint([s.lat,s.lng]);return s.id.slice(-1)+'@'+Math.round(q.x)+','+Math.round(q.y);}),
     status:document.getElementById('status').textContent};});
   throw Error('[bubbles] expected 3 (station 2 under the sheet): '+JSON.stringify(d)+' '+e.message);});
  await p.waitForTimeout(400);
  const look=()=>p.evaluate(()=>{
   const st=document.getElementById('status').getBoundingClientRect(),bar=document.querySelector('.top .bar').getBoundingClientRect();
   const bubs=Object.fromEntries([...document.querySelectorAll('.leaflet-tooltip.mbub')].map(e=>{const r=e.getBoundingClientRect();return [e.dataset.id.slice(-1),{best:e.classList.contains('best'),shown:getComputedStyle(e).visibility!=='hidden',top:r.top,left:r.left,right:r.right}];}));
   return {bubs,coverBottom:Math.max(st.bottom,bar.bottom),leads:document.querySelectorAll('.leaflet-tleaders-pane path').length,
    rows:document.querySelectorAll('#rows .f').length,best:[...document.querySelectorAll('#rows .f.best')].length};
  });
  let v=await look();
  assert.ok(!v.bubs[2],'the station under the sheet gets no bubble: '+JSON.stringify(v));
  assert.equal(v.rows,3,'and is not listed');
  assert.ok(v.bubs[1]&&v.bubs[1].best&&v.bubs[1].shown,'the cheapest in view (under the bar) is green and shown: '+JSON.stringify(v.bubs));
  assert.ok(v.bubs[1].top>=v.coverBottom,'below the bar and status: '+v.bubs[1].top+' vs '+v.coverBottom);
  assert.ok(v.bubs[1].top<v.coverBottom+60,'right below them');
  assert.ok(v.bubs[1].left<=140&&v.bubs[1].right>=140,'under its station');
  assert.ok(v.leads>=1,'with a line back to the station');
  assert.equal(v.best,1,'the list marks the same one');
  // raise the sheet over station 4: it leaves the list; lower it again: back

  const drag=async(dy)=>{const grab=await p.locator('#listGrab').boundingBox();await p.mouse.move(grab.x+grab.width/2,grab.y+grab.height/2);await p.mouse.down();for(let i=1;i<=8;i++)await p.mouse.move(grab.x+grab.width/2,grab.y+grab.height/2+dy*i/8);await p.mouse.up();await p.waitForTimeout(700);};
  await drag(-320);
  v=await look();assert.ok(!v.bubs[4]||!v.bubs[4].shown,'station 4 under the raised sheet has no bubble: '+JSON.stringify(v.bubs));assert.equal(v.rows,2,'and left the list');
  await drag(400);
  v=await look();assert.equal(v.rows,3,'lowering the sheet brings it back');
  assert.ok(v.bubs[1]&&v.bubs[1].best&&v.bubs[1].shown&&v.bubs[1].top>=v.coverBottom,'the green bubble is still below the bar');
  assert.deepEqual(errors,[]);
  console.log('Top cover labels UI: green bubble below the bar with a line; sheet area not in view and re-measured on drag');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
