// 0.0.594: the main map's price bubbles pop out of their dot, glide around it, sway about it and shrink back into it
// (labelanim.js; the Google build animates Google's own markers instead, GoogleMapHost).
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const STATIONS=[['ChIJTestStation001','exxon',34.745,-92.29,3.99],['ChIJTestStation002','murphy',34.752,-92.30,2.89],['ChIJTestStation003','walmart',34.738,-92.275,2.95],['ChIJTestStation004','citgo',34.76,-92.283,null]];
async function open(b,opts){
  const p=await b.newPage(Object.assign({viewport:{width:412,height:860}},opts||{})),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(st=>{const g=st.map(([id,brand,lat,lng,pr])=>({id,brand,name:brand,address:'1 Main St',lat,lng,google:true,prices:pr?{regular:{price:pr,updated:null}}:{}}));
    sessionStorage.setItem('standinRestored',JSON.stringify({s:JSON.stringify({setupDone:true,autoRefresh:false,brands:{exxon:true,murphy:true,walmart:true,citgo:true}}),c:JSON.stringify({lastFetch:{lat:34.745,lng:-92.29,ts:Date.now()},g,o:{}})}));},STATIONS);
  await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href+'?m=12#restored');
  await p.waitForFunction(()=>window.__app&&__app.map&&document.querySelectorAll('.leaflet-tooltip.mbub').length===4,null,{timeout:15000});
  await p.evaluate(()=>__app.map.setView([34.749,-92.287],14,{animate:false}));
  await p.waitForTimeout(1500);
  return {p,errors};
}
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{
  const {p,errors}=await open(b);
  assert.equal(await p.evaluate(()=>LabelAnim.on()),true,'on for the page map');
  // Pop: halfway through, every bubble is smaller and its dot is the same point of it (scaled about the dot), for
  // bubbles above, below and beside their dots (side ones carry Leaflet's margin).
  const pops=await p.evaluate(()=>{const map=__app.map,out=[];
    for(const el of document.querySelectorAll('.leaflet-tooltip.mbub')){
      if(el.style.visibility==='hidden')continue;
      const tip=Object.values(map._layers).find(l=>l instanceof L.Tooltip&&l._container===el);
      const mr=map.getContainer().getBoundingClientRect(),q=map.latLngToContainerPoint(tip.getLatLng()),A={x:mr.left+q.x,y:mr.top+q.y};
      const fin=el.getBoundingClientRect();
      LabelAnim.after(map,tip,el,{shown:false});
      const an=el.getAnimations();an.forEach(a=>a.pause());an[0].currentTime=an[0].effect.getTiming().delay+60;
      const mid=el.getBoundingClientRect();
      an.forEach(a=>a.finish&&a.cancel());
      out.push({dir:[...el.classList].find(c=>/tooltip-(top|right|left|bottom)$/.test(c)),scale:mid.width/fin.width,
        fx:(A.x-fin.left)/fin.width,mx:(A.x-mid.left)/mid.width,fy:(A.y-fin.top)/fin.height,my:(A.y-mid.top)/mid.height,runs:an.length});}
    return out;});
  assert(pops.length>=3,'bubbles shown: '+JSON.stringify(pops));
  for(const x of pops){
    assert(x.scale>0.2&&x.scale<0.95,'smaller halfway: '+JSON.stringify(x));
    assert(Math.abs(x.fx-x.mx)<0.02&&Math.abs(x.fy-x.my)<0.02,'scaled about its dot: '+JSON.stringify(x));
    assert.equal(x.runs,2,'a pop, then a sway');
  }
  // Sway: rotating about the dot keeps the bubble's center the same distance from it.
  const sway=await p.evaluate(()=>{const map=__app.map,el=[...document.querySelectorAll('.leaflet-tooltip.mbub')].find(e=>e.style.visibility!=='hidden');
    const tip=Object.values(map._layers).find(l=>l instanceof L.Tooltip&&l._container===el);
    const mr=map.getContainer().getBoundingClientRect(),q=map.latLngToContainerPoint(tip.getLatLng()),A={x:mr.left+q.x,y:mr.top+q.y};
    const dist=r=>Math.hypot(r.left+r.width/2-A.x,r.top+r.height/2-A.y);
    const d0=dist(el.getBoundingClientRect());
    LabelAnim.after(map,tip,el,{shown:false});const an=el.getAnimations();an.forEach(a=>a.pause());
    an[0].currentTime=100000;an[1].currentTime=an[1].effect.getTiming().delay+75;
    const tr=getComputedStyle(el).transform,d1=dist(el.getBoundingClientRect());an.forEach(a=>a.cancel());return {d0,d1,tr};});
  assert(Math.abs(sway.d0-sway.d1)<3,'sways about its dot: '+JSON.stringify(sway));
  // Shrink: stays visible while shrinking, then hidden.
  const hide=await p.evaluate(async()=>{const map=__app.map,el=[...document.querySelectorAll('.leaflet-tooltip.mbub')].find(e=>e.style.visibility!=='hidden');
    const tip=Object.values(map._layers).find(l=>l instanceof L.Tooltip&&l._container===el);
    let done=0;LabelAnim.hide(map,tip,el,()=>{done++;el.style.visibility='hidden';});
    const during={vis:el.style.visibility,done,anims:el.getAnimations().length};
    await new Promise(r=>setTimeout(r,LabelAnim.SHRINK_MS+250));
    const after={vis:el.style.visibility,done};
    // shown again (Labels.place: snapshot, show, place): pops
    const pr=LabelAnim.before(map,tip,el);el.style.visibility='';const kind=LabelAnim.after(map,tip,el,pr);
    // a shrink that a new placement cancels never hides it
    let done2=0;LabelAnim.hide(map,tip,el,()=>{done2++;});
    const pr2=LabelAnim.before(map,tip,el);const kind2=LabelAnim.after(map,tip,el,pr2);
    await new Promise(r=>setTimeout(r,LabelAnim.SHRINK_MS+250));
    return {during,after,kind,kind2,done2};});
  assert.deepEqual(hide,{during:{vis:'',done:0,anims:1},after:{vis:'hidden',done:1},kind:'pop',kind2:'pop',done2:0});
  // Real placements while zooming: bubbles that change side glide; once everything settles no animation is left
  // and each bubble sits where Leaflet put it.
  const flow=await p.evaluate(async()=>{const map=__app.map,kinds=[],oa=LabelAnim.after,oh=LabelAnim.hide;
    LabelAnim.after=function(){const r=oa.apply(this,arguments);if(r)kinds.push(r);return r;};LabelAnim.hide=function(){kinds.push('hide');return oh.apply(this,arguments);};
    for(const z of [10,12,14]){map.setZoom(z,{animate:false});await new Promise(r=>setTimeout(r,700));}
    await new Promise(r=>setTimeout(r,1200));LabelAnim.after=oa;LabelAnim.hide=oh;
    const left=[...document.querySelectorAll('.leaflet-tooltip.mbub')].reduce((n,e)=>n+e.getAnimations().length,0);
    const off=[...document.querySelectorAll('.leaflet-tooltip.mbub')].filter(e=>e.style.visibility!=='hidden').map(e=>{const pos=L.DomUtil.getPosition(e),pr=e.parentNode.getBoundingClientRect(),r=e.getBoundingClientRect(),cs=getComputedStyle(e);
      return Math.abs(r.left-(pr.left+pos.x+parseFloat(cs.marginLeft)))+Math.abs(r.top-(pr.top+pos.y+parseFloat(cs.marginTop)));});
    return {kinds,left,off};});
  assert(flow.kinds.includes('slide'),'a bubble that changes side glides: '+flow.kinds);
  assert.equal(flow.left,0,'nothing still animating');
  assert(flow.off.every(d=>d<1),'bubbles end exactly where Leaflet put them: '+flow.off);
  // Google's map draws the bubbles: the page's copies hold still (they are pictured from their layout).
  assert.equal(await p.evaluate(()=>{document.documentElement.classList.add('gmap-on');const r=LabelAnim.on();document.documentElement.classList.remove('gmap-on');return r;}),false);
  assert.deepEqual(errors,[]);
  await p.close();
  // Reduced motion (Android: Remove animations): none.
  const r=await open(b,{reducedMotion:'reduce'});
  assert.equal(await r.p.evaluate(()=>LabelAnim.on()),false,'off with reduced motion');
  assert.equal(await r.p.evaluate(()=>[...document.querySelectorAll('.leaflet-tooltip.mbub')].reduce((n,e)=>n+e.getAnimations().length,0)),0);
  console.log('Label animations: pop and sway about the dot ('+pops.map(x=>x.dir.slice(16)).join(', ')+'), shrink then hide, glides while zooming, off on Google\'s map and with reduced motion');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
