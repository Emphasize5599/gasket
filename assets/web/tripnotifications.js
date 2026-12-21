(function(root){'use strict';var A=root.__app,lastChecks={},pendingSite=null,posted=null,opened=false;
 function send(action,data){if(!A.N.tripQueue)return Promise.resolve({unavailable:true});return root.__trip.call('tripQueue',action,JSON.stringify(data||{}));}
 // The "Website check needed" notification follows the in-app check (#wmCheck): it's cancelled once the check passes
 // (onSiteVerified for that site), is skipped (×) or the scan ends (each hides the banner); then nothing is pending.
 function clear(key){
  if(key!=null&&key!==pendingSite&&key!==posted)return Promise.resolve({ok:true,none:true}); // another site's check
  pendingSite=null;opened=false;if(posted==null)return Promise.resolve({ok:true,none:true});
  var site=posted;posted=null;return send('clear',{site:site}).catch(function(){});
 }
 root.TripNotify={send:send,clear:clear,pendingSite:function(){return pendingSite;}};
 root.addEventListener('sitecheckneeded',function(e){var d=e.detail||{},now=Date.now();pendingSite=d.key;opened=false;if(now-(lastChecks[d.key]||0)<60000)return;lastChecks[d.key]=now;posted=d.key;
  send('check',{title:d.title||'Website check needed',text:d.text||(d.label||'A station website')+' needs you to confirm you are human. The scan is paused; progress is kept.',site:d.key}).catch(function(){});
 });
 // Open hides the banner while the user does the check in the app's own view: the notification stays until it's done.
 root.addEventListener('sitecheckopened',function(){opened=true;});
 root.addEventListener('sitecheckdone',function(e){clear((e&&e.detail||{}).key);});
 // The scan that asked for a gas reader's check ended (finished, cancelled, failed): nothing is waiting on it any more.
 root.addEventListener('keylessscanchange',function(){var K=root.KeylessGas;if(pendingSite!=null&&/^(gasweb\d*|walmart|murphy)$/.test(pendingSite)&&K&&K.isBusy&&!K.isBusy())clear();});
 var doc=root.document,banner=doc&&doc.getElementById&&doc.getElementById('wmCheck');
 if(banner&&root.MutationObserver)new root.MutationObserver(function(){if(pendingSite!=null&&!opened&&banner.classList.contains('hidden'))clear();}).observe(banner,{attributes:true,attributeFilter:['class']});
})(window);
