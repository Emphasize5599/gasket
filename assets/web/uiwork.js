/* Bounded main-thread work. Yield between chunks so input and paint can run;
 * callers retain ownership/cancellation checks and never publish partial answers. */
(function(root){'use strict';
 var pointers=new Set(),until=0;function mark(){until=Date.now()+120;}if(root.document){root.addEventListener('pointerdown',function(e){pointers.add(e.pointerId);mark();},{capture:true,passive:true});['pointerup','pointercancel'].forEach(function(n){root.addEventListener(n,function(e){pointers.delete(e.pointerId);mark();},{capture:true,passive:true});});['wheel','scroll','keydown'].forEach(function(n){root.addEventListener(n,mark,{capture:true,passive:true});});root.addEventListener('blur',function(){pointers.clear();});}
 function interacting(){return pointers.size>0||Date.now()<until;}
 // While the page is hidden (screen off, another app in front) the browser runs timers about once a second, so a pause between
 // chunks took a second instead of nothing and planning crawled. A posted message isn't held back (0.0.683).
 var channel=null,waiting=[];
 function post(resolve){if(!channel){channel=new MessageChannel();channel.port1.onmessage=function(){var next=waiting.shift();if(next)next();};}waiting.push(resolve);channel.port2.postMessage(0);}
 function hidden(){return !!(root.document&&root.document.hidden&&root.MessageChannel);}
 function pause(){return new Promise(function(resolve){if(hidden())post(resolve);else setTimeout(resolve,0);});}
 /** After the next picture; a hidden page draws none, so it doesn't wait for one. */
 function paint(){return hidden()?pause():new Promise(function(resolve){var done=false;function go(){if(!done){done=true;setTimeout(resolve,0);}}root.requestAnimationFrame(go);setTimeout(go,1000);});}
 async function each(rows,read,valid){var at=0,clock=root.performance&&root.performance.now?function(){return root.performance.now();}:Date.now;
  if(rows.length>64)await pause();
  while(at<rows.length){if(valid&&!valid())throw Error('Work cancelled');var began=clock(),end=Math.min(rows.length,at+64);for(;at<end;at++){read(rows[at],at);if(clock()-began>=6){at++;break;}}if(at<rows.length)await pause();}
  if(valid&&!valid())throw Error('Work cancelled');
 }
 var api={pause:pause,paint:paint,each:each,interacting:interacting};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.UiWork=api;
})(typeof window==='undefined'?globalThis:window);
