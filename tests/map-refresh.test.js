const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  const p=await browser.newPage({viewport:{width:320,height:800}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const s={id:'ChIJTestStation001',brand:'exxon',name:'Exxon',address:'100 Main St, Testville',lat:34.745,lng:-92.29,google:true,prices:{regular:{price:3.99,updated:null},premium:{price:4.99,updated:null}}};
  await p.addInitScript(s=>{sessionStorage.setItem('standinRestored',JSON.stringify({s:JSON.stringify({apiKey:'TEST',setupDone:true,brands:{exxon:true}}),c:JSON.stringify({lastFetch:{lat:s.lat,lng:s.lng,ts:Date.now()-100000},g:[s],o:{}})}));},s);
  await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href+'#restored');
  await p.evaluate(()=>PriceHistory.seed());   // what opening the app records about a second later: the stored price, before the refresh
  await p.waitForSelector('#btnLocate.live'); // finish the stand-in startup location/status callback before scanning
  assert.equal(await p.evaluate(()=>document.querySelector('#btnMode').parentElement===document.querySelector('#grades').parentElement),true,'fuel controls share the same layer');
  await p.click('#btnSettings');
  assert.equal(await p.evaluate(()=>{const r=document.querySelector('#btnMode').getBoundingClientRect();return !!document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('#settings');}),true,'settings covers the fuel pill');
  await require('./onboarding-ui')(p);
  await p.evaluate(()=>{
    window.__paid=0;__app.N.search=()=>__paid++;__app.N.computeRoute=()=>__paid++;
    __app.N.siteRead=(id,key,json)=>{const s=__app.stations()[0];setTimeout(()=>onNativeResult(id,{stores:[{placeId:s.id,name:'Exxon',lat:s.lat,lng:s.lng,prices:{regular:{price:3.12}}}]}),10);};
  });
  await p.click('#btnRefresh');await p.waitForSelector('#refreshMenu');
  assert.equal(await p.isDisabled('[data-refresh="web"]'),false);
  await p.click('[data-refresh="web"]');
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('No API calls'));
  assert.equal(await p.evaluate(()=>__paid),0);
  assert.equal(await p.evaluate(()=>__app.stations()[0].prices.regular.price),3.12);
  assert.equal(await p.evaluate(()=>__app.stations()[0].prices.premium.price),4.99);
  const count=await p.evaluate(()=>PriceHistory.history(__app.stations()[0]).length);assert(count>=3);
  await p.evaluate(()=>{__app.KV.clear('gasweb');__app.N.siteRead=()=>{};});
  await p.click('#btnRefresh');await p.click('[data-refresh="web"]');await p.waitForSelector('#jobBar:not(.hidden) .jb-x');
  await p.click('#jobBar .jb-x');await p.waitForFunction(()=>!document.body.classList.contains('job-on'));
  assert.match(await p.innerText('#status'),/Cancelled/);
  assert.equal(await p.evaluate(()=>PriceHistory.history(__app.stations()[0]).length),count,'cancel without completed reads does not invent observations');
  await p.evaluate(()=>{__app.KV.clear('gasweb');__app.KV.clear('along');});
  assert.equal(await p.evaluate(()=>PriceHistory.history(__app.stations()[0]).length),count,'cache clear preserves price history');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await p.evaluate(()=>__app.S.grade='premium');await p.click('#btnRefresh');assert.equal(await p.isDisabled('[data-refresh="web"]'),false);
  // blue buttons, each with its (?) beside it; no Close: a tap elsewhere closes it
  const lay=await p.evaluate(()=>{const m=document.getElementById('refreshMenu'),bs=[...m.querySelectorAll('.btn.primary')],qs=[...m.querySelectorAll('.qi')];return {n:bs.length,q:qs.length,close:!!m.querySelector('[data-refresh="close"]'),fit:m.getBoundingClientRect().right<=innerWidth,beside:bs.every((b,i)=>{const a=b.getBoundingClientRect(),c=qs[i].getBoundingClientRect();return c.left>=a.right&&Math.abs((c.top+c.bottom)/2-(a.top+a.bottom)/2)<2;})};});
  assert.deepEqual(lay,{n:4,q:4,close:false,fit:true,beside:true});
  if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+'/menu.png'});
  await p.mouse.click(40,600);await p.waitForSelector('#refreshMenu',{state:'detached'});
  // too zoomed out to scan whole: both Rediscover buttons grayed with the note under the label
  await p.evaluate(()=>__app.map.setView([33,-95],3,{animate:false}));await p.click('#btnRefresh');await p.waitForSelector('#refreshMenu');
  const far=await p.evaluate(()=>['discover','api'].map(k=>{const b=document.querySelector('[data-refresh="'+k+'"]'),l=b.querySelector('.rf-l'),w=b.querySelector('.rf-why');return {off:b.disabled,why:w&&w.textContent,below:!!(w&&l&&w.getBoundingClientRect().top>=l.getBoundingClientRect().bottom-1)};}));
  assert.deepEqual(far,[{off:true,why:'Disabled - Zoom in to re-enable',below:true},{off:true,why:'Disabled - Zoom in to re-enable',below:true}]);
  assert.equal(await p.isDisabled('[data-refresh="web"]'),false,'price refresh stays available');
  await p.mouse.click(40,600);await p.waitForSelector('#refreshMenu',{state:'detached'});
  await p.evaluate(()=>__app.map.setView([33,-95],12,{animate:false}));await p.click('#btnRefresh');await p.waitForSelector('#refreshMenu');
  assert.equal(await p.isDisabled('[data-refresh="discover"]'),false);assert.equal(await p.locator('#refreshMenu .rf-why').count(),0,'zoomed in: no note');
  await p.mouse.click(40,600);await p.waitForSelector('#refreshMenu',{state:'detached'});
  // Rediscover scans the whole visible map, not the small circle around you
  await p.evaluate(()=>{__app.map.setView([33,-95],8,{animate:false});const f=KeylessGas.mapAreas;window.__planned=null;KeylessGas.mapAreas=function(b,P){const a=f(b,P);window.__planned={n:a.length,b};return a;};});
  await p.click('#btnRefresh');await p.click('[data-refresh="discover"]');await p.waitForFunction(()=>window.__planned);
  const plan=await p.evaluate(()=>{const b=__app.map.getBounds();return {n:__planned.n,same:Math.abs(__planned.b[0]-b.getSouth())<1e-6&&Math.abs(__planned.b[3]-b.getEast())<1e-6};});
  assert(plan.n>5&&plan.same,'rediscover plans the visible map: '+JSON.stringify(plan));
  await p.evaluate(()=>{const x=document.querySelector('#jobBar .jb-x');if(x)x.click();});await p.waitForFunction(()=>!__app.job||!__app.job(),null,{timeout:15000}).catch(()=>{});
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('320px map pill: explicit choices, zero paid refresh, other grades, cancel, history and cache-clear retention passed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
