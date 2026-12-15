// Draw an area to update (0.0.581) at 320 and 448 px: the map stops moving, a line that would cross itself is refused,
// a new stroke must start at the line's end, near the start it snaps shut, and Update searches exactly the touched cells.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  for(const width of [320,448]){
   const p=await browser.newPage({viewport:{width,height:760}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
   const s={id:'ChIJTestStation001',brand:'exxon',name:'Exxon',address:'100 Main St, Testville',lat:34.745,lng:-92.29,google:true,prices:{regular:{price:3.99,updated:null}}};
   await p.addInitScript(s=>{sessionStorage.setItem('standinRestored',JSON.stringify({s:JSON.stringify({setupDone:true,brands:{exxon:true}}),c:JSON.stringify({lastFetch:{lat:s.lat,lng:s.lng,ts:Date.now()-100000},g:[s],o:{}})}));},s);
   await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href+'#restored');
   await p.waitForSelector('#btnLocate.live');
   await p.evaluate(()=>{window.__areas=null;KeylessGas.discover=function(areas){__areas=areas.map(a=>a.id);return new Promise(()=>{});};});
   await p.click('#btnRefresh');await p.waitForSelector('[data-refresh="draw"]');
   assert.equal(await p.evaluate(()=>{const b=document.querySelector('[data-refresh="draw"]');return b.getBoundingClientRect().height<=document.querySelector('[data-refresh="web"]').getBoundingClientRect().height+1;}),true,'the label fits on one line');
   // Escape cancels a drawing and gives the map back
   await p.click('[data-refresh="draw"]');await p.waitForSelector('#drawLayer');await p.keyboard.press('Escape');
   assert.equal(await p.evaluate(()=>!document.getElementById('drawLayer')&&__app.map.dragging.enabled()),true,'Escape cancels');
   // 0.0.587: drawing clears the screen, with only a back chevron top left (and the drawing's own bar)
   await p.click('#btnRefresh');await p.click('[data-refresh="draw"]');await p.waitForSelector('#drawBack');
   const clean=await p.evaluate(()=>{const vis=el=>!!el&&getComputedStyle(el).visibility==='visible'&&el.getBoundingClientRect().width>0;
     const back=document.getElementById('drawBack').getBoundingClientRect();
     return {back:vis(document.getElementById('drawBack')),topLeft:back.left<40&&back.top<80,bar:vis(document.getElementById('drawBar')),
       shown:['.top','#btnLocate','#btnTrip','#listSheet','#btnRefresh','#btnSettings','.leaflet-tooltip.mbub'].filter(s=>vis(document.querySelector(s))),
       cancel:!!document.querySelector('#drawBar [data-draw="cancel"]')};});
   assert.deepEqual(clean,{back:true,topLeft:true,bar:true,shown:[],cancel:false},'only the map, the drawing bar and the back chevron');
   await p.click('#drawBack');
   assert.equal(await p.evaluate(()=>!document.getElementById('drawLayer')&&!document.getElementById('drawBack')&&__app.map.dragging.enabled()&&getComputedStyle(document.querySelector('.top')).visibility),'visible','back leaves drawing and brings the buttons back');
   await p.click('#btnRefresh');await p.click('[data-refresh="draw"]');await p.waitForSelector('#drawLayer');
   assert.equal(await p.evaluate(()=>__app.map.dragging.enabled()),false,'the map holds still while drawing');
   const mouse=async(pts)=>{await p.mouse.move(pts[0][0],pts[0][1]);await p.mouse.down();for(const q of pts.slice(1))await p.mouse.move(q[0],q[1],{steps:4});await p.mouse.up();};
   // a Z whose last stroke runs back through the diagonal: the crossing part is refused
   await mouse([[40,200],[width-40,200],[40,420],[width-40,420],[width/2,120]]);
   let st=await p.evaluate(()=>__drawArea.state());
   assert.equal(st.err,true);assert.match(st.hint,/can't cross itself/);assert.equal(st.closed,false);
   // a new stroke away from the line's end doesn't draw
   const before=st.pts;await mouse([[20,520],[60,560]]);st=await p.evaluate(()=>__drawArea.state());
   assert.equal(st.pts,before);assert.match(st.hint,/Continue from the end/);
   await p.click('[data-draw="clear"]');
   // a corridor in two strokes (the second starts at the first's end), closed by coming back near the start
   const a=[30,150],b=[width-30,450],c=[width-70,480],d=[20,190];
   await mouse([a,b,c]);st=await p.evaluate(()=>__drawArea.state());assert.equal(st.closed,false);
   await mouse([c,d,[a[0]+3,a[1]+4]]);
   st=await p.evaluate(()=>__drawArea.state());
   assert.equal(st.closed,true,'snapped shut: '+JSON.stringify(st));assert(st.cells.length>=1);
   assert.match(await p.innerText('#drawBar'),new RegExp('Update prices · '+st.cells.length+' area'));
   const fit=await p.evaluate(()=>{const r=document.getElementById('drawBar').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth;});
   assert.equal(fit,true,'the bar fits, no sideways scroll');
   await p.click('[data-draw="go"]');await p.waitForFunction(()=>window.__areas);
   assert.deepEqual(await p.evaluate(()=>__areas),st.cells,'Update searches exactly the touched cells');
   assert.equal(await p.evaluate(()=>!document.getElementById('drawLayer')&&__app.map.dragging.enabled()),true,'drawing ends, the map moves again');
   assert.equal(errors.length,0,errors.join('\n'));
   await p.close();
  }
  console.log('Draw an area at 320/448: map holds still, crossing refused, strokes continue from the end, snaps shut, touched cells searched');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
