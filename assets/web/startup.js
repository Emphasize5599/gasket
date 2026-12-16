/* First-paint readiness: waits for the first location result (0.0.595), never for map tiles, downloads or AI. */
(function(root){
 'use strict';var at=performance.now(),steps=[],done=false,failed=false,loaded=false,holds={},waiting=false,scripts=[],lastScript=at;
 // 0.0.595: each script's load-to-run time (from the previous script's end), so the startup log names the slow ones
 document.addEventListener('load',function(e){var t=e.target;if(!t||t.tagName!=='SCRIPT'||done)return;var now=performance.now();scripts.push([String(t.getAttribute('src')||'').replace(/^.*\//,''),Math.round(now-lastScript)]);lastScript=now;},true);
 document.documentElement.dataset.theme=root.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
 function native(fn,value){try{if(root.Native&&typeof Native[fn]==='function')Native[fn](value);}catch(e){}}
 function stage(text){if(done)return;steps.push({stage:text,ms:Math.round(performance.now()-at)});var el=document.getElementById('startupStatus');if(el)el.textContent=text;native('startupStage',text);}
 function fail(){if(done||failed)return;failed=true;stage('Gasket could not finish starting. Tap Reload to try again.');var b=document.getElementById('startupReload');if(b){b.hidden=false;b.classList.remove('hidden');b.onclick=function(){location.reload();};}native('startupReady',JSON.stringify({failed:true,ms:Math.round(performance.now()-at)}));}
 /** 0.0.595: the loading screen stays until every hold is released (or its time limit passes): 'location' = the first
  * location result (a fix, an error, or app.js's own time-out), so the map opens on you with your stations drawn. */
 function hold(name,maxMs){if(done||failed)return;holds[name]=performance.now();setTimeout(function(){if(holds[name]){if(root.FLog)FLog.warn('startup','Loading screen stopped waiting',{for:name,ms:maxMs});release(name);}},maxMs||8000);}
 function release(name){if(!holds[name])return;var held=Math.round(performance.now()-holds[name]);delete holds[name];steps.push({stage:'released '+name,ms:Math.round(performance.now()-at),held:held});if(waiting&&!Object.keys(holds).length){waiting=false;ready();}}
 function ready(){if(done||failed)return;if(Object.keys(holds).length){if(!waiting){waiting=true;stage(holds.location?'Finding you…':'Getting ready…');}return;}requestAnimationFrame(function(){requestAnimationFrame(function(){if(failed)return;done=true;var el=document.getElementById('startupScreen');if(el)el.remove();var report={ms:Math.round(performance.now()-at),stages:steps,slowScripts:scripts.slice().sort(function(a,b){return b[1]-a[1];}).slice(0,8)};if(root.FLog)FLog.info('startup','Interface ready',report);native('startupReady',JSON.stringify(report));root.dispatchEvent(new Event('gasketready'));});});}
 root.GasketStartup={stage:stage,ready:ready,hold:hold,release:release,state:function(){return {ready:done,failed:failed,waiting:Object.keys(holds),stages:steps.slice(),scripts:scripts.slice()};}};
 root.addEventListener('error',function(e){if(!loaded&&(e instanceof ErrorEvent||e.target&&e.target.tagName==='SCRIPT'))fail();},true);
 document.addEventListener('DOMContentLoaded',function(){loaded=true;if(!root.__app){fail();return;}stage('Opening Gasket…');ready();});
 stage('Loading Gasket…');
})(window);
