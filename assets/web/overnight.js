/* Overnight proposals are estimates. Normal traffic/fuel/hazard planning verifies approved stops. */
(function(root){'use strict';
 var SC=typeof module!=='undefined'&&module.exports?require('./stopclock'):root.StopClock,SUN=typeof module!=='undefined'&&module.exports?require('./vendor/suncalc'):root.SunCalc,H=3600000,DAY=24*H,formats=new Map(),locals=new Map(),windows=new WeakMap();
 var EVENTS=['clock','dawn','sunrise','sunriseEnd','sunsetStart','sunset','dusk'];
 function minute(s){var m=/^(\d{2}):(\d{2})$/.exec(s||'');return m&&+m[1]<24&&+m[2]<60?+m[1]*60+(+m[2]):NaN;}
 function clock(n){n=(n+1440)%1440;return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
 function defaults(c){var out=Object.assign({start:'22:00',end:'08:00',minimum:360,preferred:480,overrides:[]},c||{});return out;}
 function rules(r){var a=minute(r.start),b=minute(r.end),span=(b-a+1440)%1440||1440;return {arrivalStart:r.arrivalStart||{kind:'clock',time:r.start},arrivalEnd:r.arrivalEnd||{kind:'clock',time:clock(a+Math.max(0,span-r.minimum))},leaveStart:r.leaveStart||{kind:'clock',time:clock(a+ +r.minimum)},leaveEnd:r.leaveEnd||{kind:'clock',time:r.end}};}
 function validate(c){c=defaults(c);var all=[c].concat(c.overrides||[]),seen=new Set();for(var i=0;i<all.length;i++){var r=Object.assign({},c,all[i]),bounds=rules(r);for(var k of Object.keys(bounds)){var v=bounds[k];if(!v||!EVENTS.includes(v.kind)||v.kind==='clock'&&!Number.isFinite(minute(v.time)))return 'Choose a clock time or solar event for all four rest bounds.';}if(!Number.isFinite(+r.minimum)||!Number.isFinite(+r.preferred)||+r.minimum<30||+r.preferred<+r.minimum||+r.preferred>1440)return 'Rest must be at least 30 minutes; preferred must be at least the minimum and at most 24 hours.';
 if(Object.values(bounds).every(function(v){return v.kind==='clock';})){var a=minute(bounds.arrivalStart.time),b=minute(bounds.leaveEnd.time),span=(b-a+1440)%1440||1440;if(+r.minimum>span||+r.preferred>span)return 'Preferred rest must fit within the nightly hours.';if((minute(bounds.arrivalEnd.time)-a+1440)%1440>span||(minute(bounds.leaveStart.time)-a+1440)%1440>span)return 'Latest arrival and earliest departure must fall inside the nightly hours.';}
 if(i){if(!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date+'T00:00:00Z'))||new Date(r.date+'T00:00:00Z').toISOString().slice(0,10)!==r.date||seen.has(r.date))return 'Choose a different valid date for each nightly override.';seen.add(r.date);}}return null;}
 function local(t,z){if(!Number.isFinite(t)||typeof z!=='string'||!z)return null;var key=t+'|'+z,held=locals.get(key);if(held)return {date:held.date,minute:held.minute};try{var f=formats.get(z);if(!f){f=new Intl.DateTimeFormat('en-CA',{timeZone:z,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});formats.set(z,f);}var p={};f.formatToParts(t).forEach(function(x){p[x.type]=x.value;});var out={date:p.year+'-'+p.month+'-'+p.day,minute:+p.hour*60+(+p.minute)};if(locals.size>=8192)locals.delete(locals.keys().next().value);locals.set(key,out);return {date:out.date,minute:out.minute};}catch(e){return null;}}
 function shift(date,n){return new Date(Date.parse(date+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);}
 function epoch(date,m,z){var wanted=Date.parse(date+'T00:00:00Z')+m*60000,t=wanted;for(var i=0;i<5;i++){var p=local(t,z);if(!p)return NaN;var actual=Date.parse(p.date+'T00:00:00Z')+p.minute*60000,delta=wanted-actual;if(!delta)return t;t+=delta;}return NaN;}
 function event(date,z,rule,site){if(rule.kind==='clock')return epoch(date,minute(rule.time),z);if(!SUN||!site||!Number.isFinite(site.lat)||!Number.isFinite(site.lng))return NaN;var noon=epoch(date,720,z);if(!Number.isFinite(noon))return NaN;var times=SUN.getTimes(new Date(noon),site.lat,site.lng,Number.isFinite(site.elevationMeters)?site.elevationMeters:0),t=+times[rule.kind],p=local(t,z);return p&&p.date===date?t:NaN;}
 function after(date,z,rule,site,min){for(var n=0;n<3;n++){var t=event(shift(date,n),z,rule,site);if(Number.isFinite(t)&&t>=min)return t;}return NaN;}
 function windowFor(date,z,c,site){var memo=windows.get(c);if(!memo){memo=new Map();windows.set(c,memo);}var r=Object.assign({},c,(c.overrides||[]).find(function(x){return x.date===date;})||{}),v=rules(r),solar=Object.keys(v).some(function(k){return v[k].kind!=='clock';}),key=date+'|'+z+'|'+(solar&&site?site.lat+','+site.lng+','+(site.elevationMeters||0):'clock');if(memo.has(key))return memo.get(key);var start=event(date,z,v.arrivalStart,site),arrivalEnd=after(date,z,v.arrivalEnd,site,start),leaveStart=after(date,z,v.leaveStart,site,start),end=after(date,z,v.leaveEnd,site,Math.max(start+1,leaveStart));if(!r.arrivalEnd)arrivalEnd=end-r.minimum*60000;if(!r.leaveStart)leaveStart=start+r.minimum*60000;var out={date:date,start:start,end:end,arrivalEnd:arrivalEnd,leaveStart:leaveStart,minimum:+r.minimum,preferred:+r.preferred,derivedArrivalEnd:!r.arrivalEnd};if(!Number.isFinite(start)||!Number.isFinite(end)||!Number.isFinite(arrivalEnd)||!Number.isFinite(leaveStart)||end-start>25*H||arrivalEnd>end||end-start<r.minimum*60000)out.invalid=true;if(memo.size>=4096)memo.delete(memo.keys().next().value);memo.set(key,out);return out;}
 function nextWindow(t,z,c,site){var p=local(t,z);if(!p)return null;for(var n=-1;n<3;n++){var w=windowFor(shift(p.date,n),z,c,site);if(!w.invalid&&Number.isFinite(w.start)&&Number.isFinite(w.end)&&Math.min(w.arrivalEnd,w.end-w.minimum*60000)>=t)return w;}return null;}
 function fitWindow(site,arrival,w){
  var z=site.timeZone;
  if(w.invalid||arrival<w.start||arrival>w.arrivalEnd||arrival+w.minimum*60000>w.end)return null;
  var leave=Math.max(arrival+Math.min(w.preferred,(w.end-arrival)/60000)*60000,w.leaveStart),duration=(leave-arrival)/60000;
  if(duration<w.minimum||duration>(site.stayMinutes||Infinity)||leave>w.end||site.closed||site.carAccess===false||site.nonCommercialOvernight===false||site.access==='private'||SC.hours(site.parkingHours,arrival,z,leave).state==='closed'||SC.hours(site.gateHours||site.hours,arrival,z).state==='closed')return null;
  return {date:w.date,arrive:arrival,leave:leave,minimum:w.minimum,preferred:w.preferred,windowStart:w.start,windowEnd:w.end,arrivalLatest:w.arrivalEnd,leaveEarliest:w.leaveStart,duration:duration,unverified:SC.hours(site.parkingHours,arrival,z,leave).state==='unknown'};
 }
 function fit(site,arrival,target,c){
  var z=site.timeZone,p=local(arrival,z);if(!p)return null;
  for(var n=-1;n<=0;n++){
   var w=windowFor(shift(p.date,n),z,c,site);
   if(Math.abs(w.start-target.start)>12*H)continue;
   var result=fitWindow(site,arrival,w);if(result)return result;
  }
  return null;
 }
 function alternatives(site,arrival,w,deadline){
  if(w.invalid)return null;
  var room=Math.min(deadline,arrival+(site.stayMinutes||Infinity)*60000);
  function attempt(window,kind,reduction){
   var fit=fitWindow(site,arrival,window);
   return fit?{fit:fit,kind:kind,reduction:reduction||0}:null;
  }
  if(arrival>=w.start&&(arrival<=w.arrivalEnd||w.derivedArrivalEnd)){
   var end=Math.min(w.end,room),first=Math.max(30,Math.ceil((w.minimum-(end-arrival)/60000)/30)*30);
   for(var reduction=first;end>=w.leaveStart&&w.minimum-reduction>=30;reduction+=30){
    var minimum=w.minimum-reduction,arrivalEnd=w.derivedArrivalEnd?end-minimum*60000:w.arrivalEnd;
    var result=attempt(Object.assign({},w,{minimum:minimum,preferred:minimum,end:end,arrivalEnd:arrivalEnd}),'shorter',reduction);
    if(result)return result;
   }
  }
  if(arrival<w.start||arrival>w.arrivalEnd){
   var early=arrival<w.start,delta=early?w.start-arrival:arrival-w.arrivalEnd;
   if(delta>12*H)return null;
   // An arrival exception belongs only to this stop. Keep the minimum rest, access and trip deadline.
   var end=Math.min(room,Math.max(w.end,arrival+w.minimum*60000));
   return attempt(Object.assign({},w,{start:Math.min(w.start,arrival),arrivalEnd:Math.max(w.arrivalEnd,arrival),
    end:end,preferred:w.minimum}),early?'earlier':'later');
  }
  return null;
 }
 async function propose(m,sites,c,range,arrival,control){c=defaults(c);var err=validate(c);if(err)throw Error(err);if(!Number.isFinite(range.start)||!Number.isFinite(range.end)||range.end<range.start||range.end-range.start>14*DAY)throw Error('Choose a departure range of at most 14 days.');var rows=sites.filter(function(x){return x.d>0&&x.d<m.totalMi&&x.site.timeZone;}).sort(function(a,b){return a.d-b.d;}),options=[],seen=new Set(),total=Math.ceil((range.end-range.start)/H)+1;
  for(var depart=range.start,n=0;depart<=range.end;depart=Math.min(range.end,depart+H),n++){if(control&&control.valid&&!control.valid())throw Error('Overnight search cancelled');var now=depart,d=0,rests=[],complete=false;for(var night=0;night<14;night++){var remaining=rows.filter(function(x){return x.d>d+.01;}),z=(remaining[0]&&remaining[0].site.timeZone)||range.zone,target=nextWindow(now,z,c,remaining[0]&&remaining[0].site),end=now+(m.durationSec-m.timeTo(d))*1000;if(!target){break;}if(end<=target.end-target.minimum*60000){if(!arrival||end>=arrival.start&&end<=arrival.end){options.push({depart:depart,arrive:end,rests:rests,choices:rests.length?Math.min.apply(null,rests.map(function(r){return r.choices.length;})):0,totalChoices:rests.reduce(function(v,r){return v+r.choices.length;},0),shortfall:rests.reduce(function(v,r){return v+r.preferred-r.duration;},0)});}complete=true;break;}
    var choices=remaining.map(function(x){var at=now+(m.timeTo(x.d)-m.timeTo(d))*1000+(x.offset||0)*120000,slot=fit(x.site,at,target,c);return slot?Object.assign({},x,slot):null;}).filter(Boolean);if(!choices.length)break;choices.sort(function(a,b){return (a.preferred-a.duration)-(b.preferred-b.duration)||b.d-a.d;});var chosen=choices[0];rests.push(Object.assign({},chosen,{choices:choices}));now=chosen.leave+(chosen.offset||0)*120000;d=chosen.d;
   }if(control&&control.progress)control.progress(n+1,total);if(depart===range.end)break;await (typeof UiWork!=='undefined'?UiWork.pause():new Promise(function(resolve){setTimeout(resolve,0);}));
  }
  options.sort(function(a,b){return b.choices-a.choices||b.totalChoices-a.totalChoices||a.shortfall-b.shortfall||(c.priority==='time'?a.arrive-a.depart-(b.arrive-b.depart):a.rests.reduce(function(n,r){return n+(r.site.price||0);},0)-b.rests.reduce(function(n,r){return n+(r.site.price||0);},0))||a.depart-b.depart;});return options.filter(function(o){var k=JSON.stringify([o.depart,o.rests.map(function(r){return [r.site.id,r.date,r.d];})]);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,12);
 }
 // Estimate road hours without committing to a location or a later night's candidates.
 function trafficHorizon(c,options){
  var d=options.from,to=options.to,at=options.depart,clock=options.clock,deadline=options.deadline,rests=[],skipped=[],after=options.after||0;
  for(var n=0;n<14&&d<to;n++){
   var origin=options.location(d),w=nextWindow(Math.max(at,after),origin.zone,c,origin.point);
   var finish=at+clock(to)-clock(d);
   if(!w||finish<=Math.min(w.arrivalEnd,w.end-w.minimum*60000))break;
   after=Math.min(w.arrivalEnd,w.end-w.minimum*60000)+1;
   if(options.skips.includes(w.date))continue;
   var lo=d,hi=to;
   for(var k=0;k<20;k++){var mid=(lo+hi)/2;if(at+clock(mid)-clock(d)<=after-1)lo=mid;else hi=mid;}
   var stop=options.location(lo),localWindow=windowFor(w.date,stop.zone,c,stop.point);
   if(!localWindow.invalid){
    w=localWindow;
    var lastArrival=Math.min(w.arrivalEnd,w.end-w.minimum*60000);
    if(at+clock(lo)-clock(d)>lastArrival){
     hi=lo;lo=d;
     for(var k=0;k<20;k++){var mid=(lo+hi)/2;if(at+clock(mid)-clock(d)<=lastArrival)lo=mid;else hi=mid;}
    }
   }
   var arrive=at+clock(lo)-clock(d);
   var earliest=Math.max(arrive+w.minimum*60000,w.leaveStart);
   var latest=Math.min(w.end,deadline-(clock(to)-clock(lo)));
   if(lo<=d+.001||arrive<w.start||earliest>latest){skipped.push(w.date);continue;}
   rests.push({date:w.date,d:lo,arrive:arrive,at:latest});
   d=lo;at=latest;
  }
  return {rests:rests,skipped:skipped,arrival:at+clock(to)-clock(d)};
 }
 var api={alternatives:alternatives,trafficHorizon:trafficHorizon,rules:rules,events:EVENTS,windowFor:windowFor,event:event,defaults:defaults,validate:validate,minute:minute,local:local,epoch:epoch,nextWindow:nextWindow,fit:fit,propose:propose};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Overnight=api;
})(typeof window==='undefined'?globalThis:window);
