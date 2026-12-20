// Google build (0.0.587): the main map's labels, dots and lines are sent to the native map as pictures and shapes
// (assets/web/gmirror.js) so they move with Google's map. A stand-in Native.gmapOverlay records what is sent.
// Checks: nothing happens without native support; pictures match the labels' size and anchor; the page's copies
// are hidden but still take taps; an unchanged map sends nothing (a pan doesn't resend dots); a drawn area goes as
// native shapes; draw mode removes the labels; stopping clears the native copies and shows the page's again.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  const p=await browser.newPage({viewport:{width:412,height:760},deviceScaleFactor:2}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const st=[['ChIJTestStation001','exxon',34.745,-92.29,3.99],['ChIJTestStation002','murphy',34.752,-92.30,2.89],['ChIJTestStation003','walmart',34.738,-92.275,2.95],['ChIJTestStation004','citgo',34.76,-92.283,null]]
    .map(([id,brand,lat,lng,pr])=>({id,brand,name:brand,address:'1 Main St',lat,lng,google:true,prices:pr?{regular:{price:pr,updated:null}}:{}}));
  await p.addInitScript(g=>{sessionStorage.setItem('standinRestored',JSON.stringify({s:JSON.stringify({setupDone:true,brands:{exxon:true,murphy:true,walmart:true,citgo:true}}),c:JSON.stringify({lastFetch:{lat:34.745,lng:-92.29,ts:Date.now()-100000},g,o:{}})}));},st);
  await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href+'#restored');
  await p.waitForSelector('#btnLocate.live');
  await p.evaluate(()=>__app.map.setView([34.749,-92.287],14,{animate:false}));
  await p.waitForFunction(()=>document.querySelectorAll('.leaflet-tooltip.mbub').length===4);
  // The stand-in (and the Libre build) has no native overlay: nothing mirrored, nothing hidden.
  assert.equal(await p.evaluate(()=>GMirror.active()||document.querySelectorAll('.gm-mirror').length),0,'no native map, no mirroring');

  await p.evaluate(()=>{
    window.__msgs=[];const N=window.Native||(window.Native={});
    N.gmapAvailable=()=>true;N.gmapShow=()=>{};N.gmapCamera=()=>{};N.gmapPadding=()=>{};N.gmapDark=()=>{};
    N.gmapOverlay=j=>__msgs.push(JSON.parse(j));
    window.__motion=[];N.gmapMotion=on=>__motion.push(on);   // must exist when GMap attaches (gmap.js motion())
    // 0.0.641: bubbles may still be gliding (labelanim.js slide: a translate on top of Leaflet's, after the second
    // placement re-points them) when the Google map attaches. A picture taken mid-glide shows the bubble away from its
    // dot, and the glide's end changes nothing in the DOM, so nothing redrew it (CI 0.0.589 dx -50, 0.0.599 dx -14.9,
    // 0.0.640). Here one bubble is held mid-glide and the page's own animations are held too, all finished after
    // 500 ms: gmirror must wait them out. (Scaled / rotated bubbles were already refused by the raster.)
    const el=document.querySelector('.leaflet-tooltip.mbub');
    el.animate([{transform:'translate(-15px,-5px)'},{transform:'translate(0px,0px)'}],{duration:280,composite:'add'});
    window.__bubAnims=__app.map.getContainer().getAnimations({subtree:true}).filter(a=>a.playState==='running'&&a.effect&&a.effect.target&&a.effect.target.classList.contains('mbub'));
    __bubAnims.forEach(a=>a.pause());
    GMap._reset();GMap.attach(__app.map,true);
  });
  assert(await p.evaluate(()=>__bubAnims.length)>0,'[attach] bubbles still animating when the Google map attaches (else the picture check proves nothing)');
  await new Promise(r=>setTimeout(r,500));
  await p.evaluate(()=>__bubAnims.forEach(a=>{try{a.finish();}catch(e){}}));
  await p.waitForFunction(()=>{const m={};__msgs.forEach(x=>(x.set||[]).forEach(s=>m[s.i]=s));return Object.values(m).filter(s=>s.t==='m').length>=9;},null,{timeout:10000})
    .catch(e=>{throw Error('[first pictures] fewer than 9 markers sent in 10 s: '+e.message);});
  const first=await p.evaluate(()=>__msgs[0]);
  assert.equal(first.reset,true,'starts by clearing anything left natively');

  const settle=()=>p.evaluate(async()=>{await document.fonts.ready;const t0=Date.now();let n=__msgs.length,at=Date.now();
    while(Date.now()-at<600&&Date.now()-t0<10000){await new Promise(r=>setTimeout(r,50));if(__msgs.length!==n){n=__msgs.length;at=Date.now();}}});
  // Each bubble is a picture of itself: same size (plus room for its shadow and tail), anchored at the station.
  // 0.0.590: compared once sending has gone quiet. 589's CI measured right after the first pictures, while a bubble the
  // page had just turned from "right" to "top" (picture u 0.008, page centred) was still waiting for its new picture.
  await settle();
  const pics=await p.evaluate(async()=>{
    const all={},icons={};__msgs.forEach(x=>{(x.set||[]).forEach(s=>all[s.i]=s);Object.assign(icons,x.icons||{});(x.del||[]).forEach(i=>delete all[i]);});
    const out=[];
    for(const id of Object.keys(all)){const s=all[id];if(s.t!=='m')continue;const lay=__app.map._layers[id];if(!(lay instanceof L.Tooltip))continue;
      const im=new Image();im.src='data:image/png;base64,'+icons[s.k];await im.decode();
      const r=lay._container.getBoundingClientRect(),mr=__app.map.getContainer().getBoundingClientRect(),a=__app.map.latLngToContainerPoint(lay._latlng);
      // where the native map would put the picture's top-left, vs the label's own box
      const left=mr.left+a.x-s.u*im.naturalWidth/2,top=mr.top+a.y-s.v*im.naturalHeight/2;
      out.push({w:im.naturalWidth,h:im.naturalHeight,rw:r.width,rh:r.height,dx:r.left-left,dy:r.top-top,u:s.u,v:s.v});}
    return out;});
  assert.equal(pics.length,4,'four bubbles drawn natively');
  for(const q of pics){
    assert(q.w>=q.rw*2&&q.h>=q.rh*2&&q.w<=4096&&q.h<=4096,'picture at least the size of the bubble '+JSON.stringify(q));
    assert(q.dx>=0&&q.dy>=0&&q.dx+q.rw<=q.w/2+1&&q.dy+q.rh<=q.h/2+1,'[pictures] the bubble sits inside its picture where the page shows it '+JSON.stringify(q));
    assert(q.u>=0&&q.u<=1&&q.v>=0&&q.v<=1,'anchor inside the picture');
  }
  const shapes=await p.evaluate(()=>{const all={};__msgs.forEach(x=>(x.set||[]).forEach(s=>all[s.i]=s));return Object.values(all).filter(s=>s.t!=='m').map(s=>s.t);});
  assert(shapes.includes('c'),'the location accuracy circle is a native circle');

  // The page's copies are invisible but still answer taps.
  await p.waitForFunction(()=>[...document.querySelectorAll('.leaflet-tooltip.mbub')].every(e=>e.classList.contains('gm-mirror')&&getComputedStyle(e).filter.includes('opacity(0)')));
  assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.leaflet-tooltip.mbub')).opacity!=='0'),true,'hidden by filter, not opacity (its picture keeps its look)');
  await p.click('.leaflet-tooltip.mbub');
  await p.waitForFunction(()=>!document.getElementById('detail').classList.contains('hidden'));
  await p.evaluate(()=>__app.map.fire('click'));await p.waitForFunction(()=>document.getElementById('detail').classList.contains('hidden'));

  // Unchanged: nothing sent. A pan re-places labels once; a second identical redraw sends nothing (dots keep their ids).
  // Quiet = 600 ms with nothing sent (after web fonts finish: a font arriving late changes a bubble's size, which is a real change).
  await settle();
  let n=await p.evaluate(()=>__msgs.length);await settle();
  assert.equal(await p.evaluate(()=>__msgs.length),n,'idle map sends nothing: '+await p.evaluate(n=>JSON.stringify(__msgs.slice(n).map(m=>({set:(m.set||[]).map(s=>s.i+':'+(s.k||s.t).slice(0,60)),del:m.del,icons:Object.keys(m.icons||{}).length}))).slice(0,600),n));
  await p.evaluate(()=>__app.map.panBy([120,-80],{animate:false}));await settle();
  await p.evaluate(()=>__app.map.panBy([-60,40],{animate:false}));await settle();
  n=await p.evaluate(()=>__msgs.length);
  await p.evaluate(()=>__app.map.panBy([0,0],{animate:false}));await p.evaluate(()=>__app.map.fire('moveend'));await settle();
  const again=await p.evaluate(n=>__msgs.slice(n),n);
  assert(again.every(m=>!(m.set||[]).some(s=>/^d/.test(s.i))&&!(m.del||[]).some(i=>/^d/.test(i))),'redrawn station dots are not re-sent');

  // 0.0.589: a pinch (zoom and move every frame, dots resized every frame) sends nothing until it ends; the camera
  // goes out once per frame; the app is asked for the fast refresh rate meanwhile and let go after.
  // No re-attach here: GMap._reset doesn't remove the first attach's listeners, so a second attach sends every camera
  // message twice (590's CI: 58 for 30 frames). The app attaches once; re-attach on a theme change skips it.
  // The earlier pans hold the fast refresh until 1.5 s after they end (settle waits only 0.6 s): wait for that release
  // first, or the pinch finds it still on and sends no new "true" (591's CI).
  await p.waitForFunction(()=>!__motion.length||__motion[__motion.length-1]===false,null,{timeout:4000});
  await p.evaluate(()=>{window.__cam=0;window.__motion=[];const N=window.Native,cam=N.gmapCamera;N.gmapCamera=function(){__cam++;return cam&&cam.apply(this,arguments);};});
  await settle();
  n=await p.evaluate(()=>__msgs.length);
  const pinch=await p.evaluate(async()=>{const map=__app.map,c0=map.getCenter(),z0=map.getZoom(),cam0=__cam,n0=__msgs.length;map.fire('movestart');map.fire('zoomstart');
    // pinch OUT (14 → 13.13): dots shrink every frame; pinching in from 14 hits mapvisuals' 1.15× size cap, so the end
    // size can equal one already sent and nothing needs resending (seen in the browser pane)
    for(let i=0;i<30;i++){map._move(c0,z0-i*0.03,{pinch:true,round:false});await new Promise(r=>requestAnimationFrame(r));}
    const r={sent:__msgs.length-n0,cam:__cam-cam0};map._moveEnd(true);return r;});
  assert.equal(pinch.sent,0,'nothing sent while pinching');
  assert(pinch.cam<=30,'one camera message per pinch frame, got '+pinch.cam);
  await settle();
  assert(await p.evaluate(n=>__msgs.length>n,n),'the new dot sizes are sent once the pinch ends');
  await p.waitForFunction(()=>__motion.join()==='true,false',null,{timeout:4000});
  // A drawn area: polygon and dashed cell rectangle as native shapes with their colors and dash.
  n=await p.evaluate(()=>__msgs.length);
  await p.evaluate(()=>{const g=L.layerGroup();L.rectangle([[34.735,-92.30],[34.75,-92.28]],{className:'draw-cell',weight:1,dashArray:'6 5',color:'#1f6fb2',opacity:.6,fillOpacity:.06,interactive:false}).addTo(g);
    L.polygon([[34.737,-92.297],[34.748,-92.296],[34.746,-92.283]],{className:'draw-shape',weight:3,color:'#1f6fb2',fillOpacity:.12,interactive:false}).addTo(g);g.addTo(__app.map);window.__g=g;});
  await settle();
  const polys=await p.evaluate(n=>__msgs.slice(n).flatMap(m=>(m.set||[]).filter(s=>s.t==='g')),n);
  assert.equal(polys.length,2,'two native polygons');
  const dashed=polys.find(s=>Array.isArray(s.d)),solid=polys.find(s=>!s.d);
  assert(dashed&&solid,'one dashed, one solid');
  assert.deepEqual(dashed.d,[6,5]);assert.equal(solid.w,3);
  assert.equal(solid.c%16777216,0x1f6fb2,'stroke color');assert.equal(Math.floor(solid.c/16777216),255,'opaque stroke');
  assert.equal(Math.round(Math.floor(dashed.c/16777216)/255*100),60,'stroke opacity .6');
  assert.equal(solid.p[0][0].length,6,'three corners');
  await p.evaluate(()=>__app.map.removeLayer(__g));await settle();

  // Drawing an area hides the labels: their native copies go too.
  n=await p.evaluate(()=>__msgs.length);
  const bubIds=await p.evaluate(()=>{const all={};__msgs.forEach(x=>{(x.set||[]).forEach(s=>all[s.i]=1);(x.del||[]).forEach(i=>delete all[i]);});
    return Object.keys(all).filter(id=>__app.map._layers[id] instanceof L.Tooltip);});
  assert(bubIds.length>0,'some labels were shown natively before drawing');
  await p.click('#btnRefresh');await p.click('[data-refresh="draw"]');await p.waitForSelector('#drawBack');await settle();
  const gone=await p.evaluate(n=>__msgs.slice(n).flatMap(m=>m.del||[]),n);
  assert(bubIds.every(id=>gone.includes(id)),'labels removed natively while drawing');
  await p.click('#drawBack');await settle();

  // Stopping clears the native copies and shows the page's own again.
  await p.evaluate(()=>GMirror._stop('test'));
  assert.equal(await p.evaluate(()=>__msgs[__msgs.length-1].reset===true&&document.querySelectorAll('.gm-mirror').length===0),true,'stop = native cleared, page shown');
  assert.deepEqual(errors,[]);
  console.log('Native map labels: pictures match the page, hidden copies still tap, nothing resent, shapes, draw mode, stop');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
