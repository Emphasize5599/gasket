// The cheapest current price in view is green (0.0.619). An out-of-date price is never green, and an older, cheaper
// price no longer keeps the cheapest current one from turning green (panning into an area scanned long ago left none).
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  const p=await browser.newPage({viewport:{width:412,height:860}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const now=new Date().toISOString(),old=new Date(Date.now()-5*86400000).toISOString();
  const mk=(i,brand,lat,lng,price,updated)=>({id:'ChIJBestGreen00'+i,brand,name:brand,address:i+' Main St, Testville',lat,lng,google:true,prices:{regular:{price,updated}}});
  const g=[mk(1,'exxon',34.745,-92.29,3.19,now),mk(2,'murphy',34.75,-92.30,2.89,now),mk(3,'exxon',34.742,-92.28,2.49,old)];
  await p.addInitScript(g=>{sessionStorage.setItem('standinRestored',JSON.stringify({s:JSON.stringify({setupDone:true,brands:{exxon:true,murphy:true}}),c:JSON.stringify({lastFetch:{lat:34.745,lng:-92.29,ts:Date.now()-100000},g,o:{}})}));},g);
  await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href+'#restored');
  await p.waitForSelector('#btnLocate.live');
  await p.waitForFunction(()=>document.querySelectorAll('.leaflet-tooltip.mbub').length===3);
  const bubs=await p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.leaflet-tooltip.mbub')].map(e=>[e.dataset.id.slice(-1),{best:e.classList.contains('best'),stale:e.classList.contains('stale')}])));
  assert.deepEqual(bubs,{1:{best:false,stale:false},2:{best:true,stale:false},3:{best:false,stale:true}},'the cheapest current price is green; the older, cheaper one is faded and not green');
  assert.equal(await p.evaluate(()=>document.querySelectorAll('#rows .f.best').length),1,'the list marks the same one');
  assert.deepEqual(errors,[]);
  console.log('Best price green: cheapest current price, not blocked by an older cheaper one');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
