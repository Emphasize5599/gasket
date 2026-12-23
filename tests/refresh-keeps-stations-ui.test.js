// A refresh that fails, is cancelled or can't finish, and finds nothing, keeps the stations already on the map and their
// age. It used to save the empty list as fresh, so the map was still empty after restarting Gasket.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{
 const p=await b.newPage({viewport:{width:360,height:740}}),errors=[];p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:\/\//,r=>r.abort());
 const g=[1,2,3].map(i=>({id:'ChIJKeep0'+i,brand:'exxon',name:'Exxon',address:i+' Main St',lat:34.74+i*.004,lng:-92.29,google:true,prices:{regular:{price:3,updated:new Date().toISOString()}}}));
 const murphy={id:'m1',brand:'murphy',name:'Murphy USA',address:'9 Side St',lat:34.75,lng:-92.3,prices:{regular:{price:2.9,updated:new Date().toISOString()}}};
 await p.addInitScript(v=>sessionStorage.setItem('standinRestored',v),JSON.stringify({s:JSON.stringify({setupDone:true,apiKey:'',brands:{exxon:true,murphy:true},autoRefresh:false}),c:JSON.stringify({lastFetch:{lat:34.745,lng:-92.29,ts:Date.now()-3600000},g,o:{murphy:[murphy]}})}));
 const open=async()=>{await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await p.waitForSelector('#btnLocate.live');};
 const look=()=>p.evaluate(()=>{const c=JSON.parse(__app.N.loadCache());return {shown:__app.stations().length,saved:c.g.length+(c.o.murphy||[]).length,hoursOld:Math.round((Date.now()-c.lastFetch.ts)/3600000)};});
 const search=async answer=>{await p.evaluate(a=>{window.__asked=0;if(a)KeylessGas.discover=async()=>{__asked++;if(a.throws)throw Error(a.throws);return a;};document.getElementById('btnArea').onclick();},answer);await p.waitForFunction(()=>!document.getElementById('btnRefresh').classList.contains('spin'));};
 const kept={shown:4,saved:4,hoursOld:1},none={stations:[],errors:[],details:[{exhausted:true}]};
 for(const [name,answer] of [['the real reader, offline',null],['an error',{throws:'offline'}],['cancelled',{...none,cancelled:true}],['a website error',{...none,errors:['Website could not be read']}],['blocked',{...none,blocked:true}],['unfinished',{...none,details:[{exhausted:false}]}]]){
  await open();assert.deepEqual(await look(),kept);await search(answer);assert.deepEqual(await look(),kept,name+' keeps the stations and their age');}
 assert.match(await p.innerText('#status'),/Website discovery is partial/,'and still says what went wrong');
 // a finished search is believed, also when there is nothing there; one that found something replaces the list
 await open();await search(none);assert.deepEqual(await look(),{shown:0,saved:0,hoursOld:0},'a finished search with no stations is an answer');
 await open();await search({...none,stations:[g[0]],errors:['One area failed']});assert.deepEqual(await look(),{shown:1,saved:1,hoursOld:0});
 assert.deepEqual(errors,[]);console.log('Refresh keeps stations: failed, cancelled, blocked and unfinished searches that find nothing leave the list and its age alone.');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
