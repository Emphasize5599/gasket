/* Flexible-time planning with per-route forecast previews and departure exclusions. */
(function(root){
 'use strict';
 function init(A,C){
  function owner(){return C.owner?C.owner():A.S.carId;}
  var sessions=new Map(),open=false,initialZone=WindowClock.device();
  function sessionKey(car,key){return JSON.stringify([car,key]);}
  function enabled(){return !!(A.S.trip.windowPlan&&A.S.trip.windowPlan.enabled);}
  function config(){var c=A.S.trip.windowPlan||(A.S.trip.windowPlan={enabled:false,mode:'depart',priority:'cost',destinations:[]});if(C.priority)c.priority=C.priority();if(A.S.earlyDepartOn==null){A.S.earlyDepartOn=c.earlyEnabled===true;if(c.delayMinutes!=null&&c.delayMinutes!=='')A.S.earlyDepartMin=+c.delayMinutes;}c.earlyEnabled=A.S.earlyDepartOn===true;c.delayMinutes=A.S.earlyDepartMin==null?20:A.S.earlyDepartMin;if(!c.clockVersion&&!c.timeZoneAnchored){c.legacyZone=c.legacyZone||initialZone;function anchor(obj,keys){keys.forEach(function(k){if(!obj[k])return;try{obj[k]=WindowClock.iso(obj[k],c.legacyZone);}catch(e){c.clockLegacyIssue=true;}});}anchor(c,['start','end','otherStart','otherEnd','earliestLeave']);(c.destinations||[]).forEach(function(d){anchor(d,['arriveStart','arriveEnd','leaveStart','leaveEnd']);});c.timeZoneAnchored=true;A.save();}return c;}
  function stamp(t){var d=new Date(t);return new Date(t-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
  function parse(s){try{return WindowClock.parse(s,config().legacyZone||initialZone);}catch(e){return NaN;}}
  function label(t,z){var o={month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:!A.S.clock24};if(WindowClock.zone(z)){o.timeZone=z;o.timeZoneName='short';}return new Date(t).toLocaleString([],o);}
  function rangeLabel(a,b){var x=new Date(a),y=new Date(b);return label(a)+' – '+(x.toDateString()===y.toDateString()?y.toLocaleTimeString([],{hour:'numeric',minute:'2-digit',hour12:!A.S.clock24}):label(b));}
  // A finished review stays valid until the trip, roads or vehicle change (its key): no clock expiry (0.0.438).
  function fresh(s){return !!s;}
  function exclusionKey(row){return row.routeKey+"|"+row.depart;}
  // trip.hazardExclusions holds your answers per time: its key = Don't leave, 'ok:' + its key = restored, so automatic
  // decline leaves it alone from then on. One list, so both are saved, copied and cleared with the trip.
  var RESTORED='ok:';
  function answers(){var keys=A.S.trip.hazardExclusions;return Array.isArray(keys)?keys:[];}
  function baseRow(row){return current().rows.find(function(r){return r.leg===row.leg&&r.routeKey===row.routeKey&&row.depart>=r.depart&&row.depart<r.depart+TimeWindows.slotWidth(r);});}
  function restored(row){var keys=answers();if(!keys.length)return false;if(keys.includes(RESTORED+exclusionKey(row)))return true;var base=baseRow(row);return !!base&&keys.includes(RESTORED+exclusionKey(base));}
  // "No working A/C" (hazarddecline.js) counts only when it is on and the trip's vehicle has none, asked each time: another
  // vehicle, or A/C marked broken or fixed, changes the answer without reading the weather again.
  function brokenAc(){return !!(C.noAc&&C.noAc());}
  function acOn(){return TimeWindows.noAcRules(A.S.hazardDecline).on&&brokenAc();}
  /** The temperature limit is on, and part of this road has no temperature: neither too hot nor clear. */
  function acGap(row){return acOn()&&TimeWindows.noAcGap(row.exactPreview||row.reading,A.S.hazardDecline,row.model&&row.model.totalMi);}
  /** The picked hazards a time meets. An exact forecast replaces the hourly one, unless it is incomplete: then both count. */
  function hazardHits(row,reading){
   var rules=A.S.hazardDecline,ac=acOn();if(!ac&&(!rules||!rules.kinds||!rules.kinds.length))return [];
   var total=row.model&&row.model.totalMi,find=function(r){var hits=TimeWindows.declinedHazards(r,rules,total,root.RouteWx&&RouteWx.KINDS);return ac?hits.concat(TimeWindows.noAcHits(r,rules,total)):hits;};
   if(reading)return find(reading);
   var exact=row.exactPreview,hits=exact?find(exact):[];
   return !exact||TimeWindows.coverageIssues(exact).length||ac&&TimeWindows.noAcGap(exact,rules,total)?hits.concat(find(row.reading)):hits;
  }
  /** What crosses this time out automatically: [] for a time you restored. */
  function declines(row,reading){var hits=hazardHits(row,reading);return hits.length&&restored(row)?[]:hits;}
  function declining(){var r=A.S.hazardDecline;return !!(acOn()||r&&r.kinds&&r.kinds.length);}
  // brief: for many times together, where each one's own temperature would be a long list.
  function hitNames(hits,brief){return Array.from(new Set(hits.map(function(h){var name=root.RouteWx&&RouteWx.KINDS[h.kind]?RouteWx.KINDS[h.kind][0]:h.kind;return brief&&h.kind==='noac'?'too hot without A/C':h.noAc?TimeWindows.noAcText(h,name):name;}))).join(', ');}
  // Asked for every row during a search, so it looks only at the row's own key; excluded() also finds its slot.
  function isExcluded(row){var keys=answers(),key=exclusionKey(row);return keys.includes(key)||hazardHits(row).length>0&&!keys.includes(RESTORED+key);}
  function excluded(row){return answers().includes(exclusionKey(row))||declines(row).length>0||current().rows.some(function(r){return r.leg===row.leg&&r.routeKey===row.routeKey&&row.depart>=r.depart&&row.depart<r.depart+TimeWindows.slotWidth(r)&&isExcluded(r);});}
  function current(){var key=C.key(),id=sessionKey(owner(),key),s=sessions.get(id);if(!fresh(s)){sessions.forEach(function(held,k){if(!fresh(held))sessions.delete(k);});s={key:key,createdAt:Date.now(),consent:TimeWindows.create(isExcluded),rows:[],reviewed:false,roads:[],groups:[]};sessions.set(id,s);}return s;}
  function ready(){return !enabled()||current().reviewed;}
  // 0.0.599 (owner): "Allow dates and times in the past" for a hypothetical trip: the earliest a trip may leave is then
  // its own earliest departure (if that is in the past), not now. A past trip needs that earliest departure.
  function departStart(c){var t=c.clockVersion===2?parse(((c.windowTimes||{}).depart||{}).start):parse(c.mode==='arrive'?(c.otherEnabled?c.otherStart:c.earliestLeave):c.start);return Number.isFinite(t)?t:null;}
  function floor(c,now){c=c||config();now=Number.isFinite(now)?now:Date.now();if(!c.allowPast)return now;var d=departStart(c);if(d!=null)return Math.min(now,d);if(c.clockVersion===2){var a=parse(((c.windowTimes||{}).arrival||{}).end);if(Number.isFinite(a)&&a<now)throw Error('For a trip in the past, enter its earliest departure in the Departure window.');}return now;}
  function allowPast(){return enabled()&&config().allowPast===true;}
  function dayHtml(d){d=DaytimeRest.defaults(d);return '<div class="card" id="twDaytime"><h3>Daytime rests '+A.qBtn('Breaks to stretch, eat or nap, planned inside your departure and arrival windows. Gasket estimates them; it looks for rest stops only when you tap Find rest stops on the Stops step. A rest is skipped near the end of a leg, or when it would make you arrive after your latest arrival.')+'</h3><div class="grid2"><label class="nf"><span>Drive between rests (hours)</span><input type="number" id="twDayEvery" min="1" max="12" step="0.5" value="'+(d.every/60)+'"></label><label class="nf"><span>Each rest (minutes)</span><input type="number" id="twDayMin" min="10" max="240" step="5" value="'+d.minutes+'"></label></div></div>';}
  function dayRead(b){var e=b.querySelector('#twDayEvery'),m=b.querySelector('#twDayMin');return {on:true,every:Math.round(+(e&&e.value)*60),minutes:Math.round(+(m&&m.value))};}
  function pastHtml(id,on){return '<label class="nf chk tw-past"><span>Allow dates and times in the past'+A.qBtn('For a hypothetical trip: plan with departure and arrival windows that have already passed. Live traffic and weather forecasts don\u2019t exist for past times, so those checks may come back incomplete.')+'</span><input type="checkbox" id="'+id+'"'+(on?' checked':'')+'></label>';}
  function bounds(ignoreSelected){
   var c=config();if(c.clockVersion===2){var b=WindowClock.span(c,c.allowPast?floor(c):(current().now||Date.now()));if(!ignoreSelected&&c.planningMode==='overnight'&&c.overnightSelection){b.depart.start=Math.max(b.depart.start,c.overnightSelection.depart);b.depart.end=Math.min(b.depart.end,c.overnightSelection.depart);}if(b.depart.end<b.depart.start)throw Error('The chosen departure has passed or no longer fits the deadline. Choose another departure.');return b;}var start=parse(c.start),end=parse(c.end);if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)throw Error('Enter the beginning and end of your time window');
   if(end-start>14*86400000)throw Error('Choose a window of at most 14 days');
   var lists=C.routes(),minutes=lists.filter(function(list){return list.length;}).reduce(function(n,list){return n+Math.min.apply(null,list.map(function(r){return r.model.durationSec/60;}));},0),now=floor(c);
   var depart=c.mode==='arrive'?{start:Math.max(now,parse(c.earliestLeave)||start-(minutes+1440+(c.planningMode==='overnight'?Math.ceil(minutes/720)*Overnight.defaults(c.overnight).preferred:0)+(root.DaytimeRest&&DaytimeRest.on(c)?DaytimeRest.points(minutes,c.daytime).length*DaytimeRest.defaults(c.daytime).minutes:0))*60000),end:end-minutes*.5*60000}:{start:start,end:end};
   if(c.mode==='arrive'&&c.otherEnabled){depart.start=Math.max(depart.start,parse(c.otherStart));depart.end=Math.min(depart.end,parse(c.otherEnd));}
   if(!ignoreSelected&&c.planningMode==='overnight'&&c.overnightSelection){depart.start=Math.max(depart.start,c.overnightSelection.depart);depart.end=Math.min(depart.end,c.overnightSelection.depart);}depart.start=Math.max(depart.start,Math.ceil(now/60000)*60000);if(depart.end<depart.start)throw Error('This window is in the past or leaves no departure time');
   return {depart:depart,arrival:c.mode==='arrive'?{start:start,end:end}:null};
  }
  function pair(a,b,title){var from=parse(a),to=parse(b);if(!Number.isFinite(from)||!Number.isFinite(to)||to<from)throw Error('Enter both ends of '+title+'.');if(to-from>14*86400000)throw Error('Choose windows of at most 14 days.');}
  function validate(draft){try{var c=draft||config();if(c.planningMode==='overnight'){var restError=Overnight.validate(c.overnight);if(restError)throw Error(restError);}if(root.DaytimeRest&&c.daytime){var dayError=DaytimeRest.validate(c.daytime);if(dayError)throw Error(dayError);}if(c.clockLegacyIssue)throw Error('Review the saved window times: a local time is invalid or occurs twice.');if(c.clockVersion!==2)pair(c.start,c.end,'your primary window');if(c.earlyEnabled&&(!Number.isFinite(+c.delayMinutes)||+c.delayMinutes<0||+c.delayMinutes>240||String(c.delayMinutes).trim()===''))throw Error('Traffic delay tolerance must be 0–240 minutes for the whole trip');if(c.clockVersion!==2&&c.otherEnabled)pair(c.otherStart,c.otherEnd,'your '+(c.mode==='arrive'?'departure':'arrival')+' window');if(draft)WindowClock.span(c,floor(c));else bounds();(c.destinations||[]).forEach(function(d){['arrive','leave'].forEach(function(k){if(d[k+'On']||d[k+'Start']||d[k+'End'])pair(d[k+'Start'],d[k+'End'],'each enabled destination window');});if(!(Number(d.wait||0)>=0&&Number(d.wait||0)<=1440))throw Error('Extra destination waits must be 0–1440 minutes');});return null;}catch(e){return e.message;}}
  function priorityConfirmed(c){return !C.priority||c.confirmedPriority===c.priority||c.confirmedPriority==null&&(c.clockVersion===2||!!c.start&&!!c.end);}
  function confirmPriority(){var c=config();c.confirmedPriority=c.priority;A.save();}
  // 0.0.646 (owner: "make a new dropdown option with [daytime rests] … then add another dropdown menu option that has all the
  // overnight rest and daytime rest stuff"). planningMode stays 'windows' / 'overnight'; daytime rests are windowPlan.daytime.on.
  var MODES=[['fixed','Use exact times'],['windows','Choose within time windows'],['daytime','Daytime rests'],['overnight','Overnight rests'],['both','Overnight + daytime rests']];function modeValue(c){return typeof DaytimeRest!=='undefined'?DaytimeRest.mode(enabled()?c:null):enabled()?(c.planningMode==='overnight'?'overnight':'windows'):'fixed';}function modeHtml(){var c=config(),value=modeValue(c);return '<div class="card ux-timing-mode"><h3>Timing</h3><label class="nf"><span>How should Gasket plan your departure and arrival times?</span><select id="twPlanningMode">'+MODES.map(function(m){return '<option value="'+m[0]+'"'+(value===m[0]?' selected':'')+'>'+m[1]+'</option>';}).join('')+'</select></label>'+(C.forecastHtml?C.forecastHtml():'')+(enabled()&&typeof earlyHtml==='function'?earlyHtml():'')+'</div>';}
  // 0.0.500: the earlier-departure allowance lives in the Timing tile (was the windows page's Trip preferences)
  function earlyHtml(){var on=A.S.earlyDepartOn===true,m=A.S.earlyDepartMin==null?20:A.S.earlyDepartMin;return '<label class="nf chk"><span>Leave earlier if traffic adds less than</span><input type="checkbox" id="tEarly"'+(on?' checked':'')+'></label><label class="nf'+(on?'':' hidden')+'" id="tEarlyMinField"><span>Extra traffic minutes (whole trip)'+A.qBtn('Earlier departures within your window come first if they fit this whole-trip traffic allowance. Fuel stops and planned rests do not count as traffic delay. Applies to every vehicle; also in Settings → Trip defaults.')+'</span><input id="tEarlyMin" type="number" min="0" max="240" step="1" value="'+A.esc(m)+'"></label>';}
  function bindEarly(){var e=document.getElementById('tEarly'),n=document.getElementById('tEarlyMin');if(!e||!n)return;e.onchange=function(){A.S.earlyDepartOn=e.checked;document.getElementById('tEarlyMinField').classList.toggle('hidden',!e.checked);config();A.save();if(C.invalidate)C.invalidate();};n.onchange=function(){var v=parseInt(n.value,10);A.S.earlyDepartMin=Number.isFinite(v)?Math.max(0,Math.min(240,v)):20;n.value=A.S.earlyDepartMin;config();A.save();if(C.invalidate)C.invalidate();};}
  function html(){var c=config();if(!enabled())return '';return '<div class="card"><h3>'+({overnight:'Nightly rest & windows',daytime:'Daytime rests & windows',both:'Nightly and daytime rests & windows'}[modeValue(c)]||'Time windows')+'</h3>'+pastHtml('tAllowPast',c.allowPast===true)+(root.UIKit?UIKit.animation('Reserved illustration: departure and arrival windows'):'')+'<button type="button" class="sub-ent" id="twConfigure"'+(priorityConfirmed(c)?'':' disabled')+'><span><b>Set time windows</b><small>'+A.esc(!priorityConfirmed(c)?'Confirm your trip planning priority above':c.clockVersion===2?'Arrive by '+label(parse(c.windowTimes.arrival.end),c.windowTimes.zones[c.windowTimes.zones.length-1]):(c.mode==='arrive'?'Arrival window':'Departure window')+' · '+(c.start?label(parse(c.start))+' – '+label(parse(c.end)):'Set a window'))+'</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z"/></svg></button></div>';}

  async function configure(onReturn,stillHere){
   if(typeof onReturn!=='function')onReturn=null;
   var retrying=false;
   if(C.scheduleLegs&&!priorityConfirmed(config())){A.toast('Confirm the trip planning priority first.');return;}
   // Windows are only checked against real roads: get the routes first, so impossible spacing can be caught here.
   var mins=C.legMinutes&&C.legMinutes();
   if(C.legMinutes&&!mins){A.toast('Get your routes first: the windows are checked against how long each leg takes.');if(C.needRoutes)C.needRoutes();return;}
   var previousConfig=JSON.parse(JSON.stringify(config())),c=JSON.parse(JSON.stringify(previousConfig)),names=C.destinations();if(!names.length)names=['Final destination'];var last=names.length-1,zones=[],task=root.Tasks&&Tasks.begin('window-zones',{text:'Reading destination time zones',estimateMs:2000,priority:20});try{zones=C.timeZones?await C.timeZones():Array.from({length:names.length+1},function(){return initialZone;});}catch(e){if(root.FLog)FLog.warn('timing','Window time zones unavailable',{reason:e.message});}finally{if(task)task();}if(stillHere&&!stillHere())return;c.destinations=c.destinations||[];
   var departure=c.clockVersion===2?c.windowTimes.depart:c.mode==='arrive'?{start:c.otherEnabled?c.otherStart:'',end:c.otherEnabled?c.otherEnd:''}:{start:c.start,end:c.end},final=c.clockVersion===2?c.windowTimes.arrival:c.mode==='arrive'?{start:c.start,end:c.end}:c.otherEnabled?{start:c.otherStart,end:c.otherEnd}:{start:c.destinations[last]&&c.destinations[last].arriveStart,end:c.destinations[last]&&c.destinations[last].arriveEnd};
   function input(id,title,value,z,required){var wall=value&&(/[zZ]$|[+-]\d\d:\d\d$/.test(value)?WindowClock.wall(Date.parse(value),z):value)||'',choices=WindowClock.candidates(wall,z),picked=value&&/[zZ]$|[+-]\d\d:\d\d$/.test(value)?choices.indexOf(Date.parse(value)):-1;return '<label class="nf"><span>'+title+'</span>'+(id==='twDepartStart'?'<div class="tw-now-wrap">':'')+'<input type="datetime-local"'+(required?' required':'')+' id="'+id+'" data-fold-wall="'+A.esc(wall)+'" data-time-zone="'+A.esc(z||'')+'" value="'+A.esc(wall)+'">'+(id==='twDepartStart'?'<span id="twNowDefault" class="tw-now-default" aria-hidden="true"></span></div>':'')+'</label><label class="nf hidden" id="'+id+'FoldField"><span>Clocks move back: which occurrence?</span><select id="'+id+'Fold"><option value="">Choose…</option><option value="earlier"'+(choices.length===2&&picked===0?' selected':'')+'>First occurrence</option><option value="later"'+(picked===choices.length-1&&picked>0?' selected':'')+'>Second occurrence</option></select></label>';}
   function check(id,title,on){return '<label class="nf chk"><span>'+title+'</span><input type="checkbox" id="'+id+'"'+(on?' checked':'')+'></label>';}
   function tile(prefix,title,w,z,required,extra){var active=required||prefix==='twDepart'||w.on;return '<details class="disclosure-tile tw-window" data-tw-window="'+prefix+'" data-zone="'+A.esc(z||'')+'"><summary>'+title+'<small data-tw-summary="'+prefix+'">'+(required?'Latest arrival required':prefix==='twDepart'?'Earliest defaults to now':w.on?'Set':'Optional')+'</small></summary><p class="lead small keep">'+A.esc(WindowClock.zone(z)?'Local time · '+z.replace(/_/g,' '):'Time zone unavailable')+'</p>'+(!required&&prefix!=='twDepart'?check(prefix+'On','Use this window',w.on):'')+'<div id="'+prefix+'Fields">'+input(prefix+'Start','Earliest (optional)',w.start,z,false)+input(prefix+'End',required?'Latest arrival':'Latest (optional)',w.end,z,required)+((prefix==='twDepart'||/^twLeave/.test(prefix))?'<p class="lead small keep tw-dusk" data-route-dusk="'+prefix+'" role="status"></p>':'')+'</div>'+(extra||'')+'</details>';}
   var h='<div class="card hidden" id="twGlobal"><h3>Trip preferences</h3><label class="nf'+(C.scheduleLegs?' hidden':'')+'"><span>Prioritize</span><select id="twPriority"><option value="cost"'+(c.priority!=='time'?' selected':'')+'>Lowest estimated cost</option><option value="time"'+(c.priority==='time'?' selected':'')+'>Shortest total elapsed time</option></select></label>'+check('twEarly','Leave earlier within my window if traffic adds no more than',c.earlyEnabled)+'<label class="nf" id="twDelayField"><span>Extra traffic minutes (whole trip)</span><input id="twDelay" type="number" min="0" max="240" step="1" value="'+A.esc(c.delayMinutes==null?20:c.delayMinutes)+'"></label><p class="lead small keep">Applies to every vehicle and trip; also in Settings → Trip defaults.</p>'+A.qBtn('With this enabled, earlier departures within your window come first if they fit your whole-trip traffic allowance. Fuel stops and planned rests do not count as traffic delay. Otherwise your cost/time preference comes first; clearer weather breaks ties. Forecasts remain estimates.')+'</div>';
   function nlRow(r){r=r||{from:'22:00',to:'08:00',night:''};return '<div class="tw-nl-row" data-tw-nl><div class="grid2"><label class="nf"><span>From</span><input type="time" data-nl-from value="'+A.esc(r.from||'')+'"></label><label class="nf"><span>Until</span><input type="time" data-nl-to value="'+A.esc(r.to||'')+'"></label></div><div class="grid2"><label class="nf"><span>Applies</span><select data-nl-when><option value="every"'+(r.night?'':' selected')+'>Every night</option><option value="one"'+(r.night?' selected':'')+'>One night only</option></select></label><label class="nf'+(r.night?'':' hidden')+'" data-nl-night-field><span>Night starting</span><input type="date" data-nl-night value="'+A.esc(r.night||'')+'"></label></div><button type="button" class="btn tonal sm caution" data-nl-remove>Remove</button></div>';}
   var nl=(c.noLeave||[]).length;
   var adv='<details class="disclosure-tile" id="twAdvanced"><summary>Advanced<small>'+(nl?'Hours I won’t leave · '+nl+' rule'+(nl===1?'':'s'):'Hours I won’t leave')+'</small></summary><div class="card" id="twNoLeave"><h3>Hours I won’t leave '+A.qBtn('Uses local time at your trip start and destinations with a departure window. Added rests use their own departure settings.')+'</h3><div id="twNlList">'+(c.noLeave||[]).map(nlRow).join('')+'</div><button type="button" class="btn tonal" id="twNlAdd">Add hours</button></div></details>';
   if(c.planningMode==='overnight')h+=OvernightUI.form(A,c.overnight);
   if(root.DaytimeRest&&DaytimeRest.on(c))h+=dayHtml(c.daytime);
   h+=adv;   // advanced, after the rest settings: same rules, same ids, kept in every windows and rest mode
   h+='<div class="card" id="twPastCard">'+pastHtml('twAllowPast',c.allowPast===true)+'</div>';
   if(C.scheduleLegs&&WindowClock.zone(zones[0]))h+='<div id="twPlannerTip" class="tipbox"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-1H9v1zm3-19a7 7 0 0 0-4 12.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.26A7 7 0 0 0 12 2z"/></svg><div><b>Tip:</b> Use the Visual itinerary for 15-minute adjustments and to spot conflicts. Use the Window planner tiles for finer changes.</div></div>';
   h+='<section class="card" id="twPlanner"><h3>Window planner '+A.qBtn('Only the final arrival deadline is required. Each stop uses its own local time zone.')+'</h3><ol class="nlist tw-journey" id="twJourney"><li><span class="nn">1</span><div class="nl-a"><b>'+A.esc(C.origin?C.origin():'Start')+'</b>'+tile('twDepart','Departure window',departure,zones[0],false)+'</div></li>';
   var destinationNumber=1;names.forEach(function(name,i){if(C.isRestDestination&&C.isRestDestination(i)){h+='<li class="route-rest"><span class="nn">'+(root.TripStops?TripStops.restTag(names.map(function(_,k){return !!C.isRestDestination(k);}),i):'R')+'</span><div class="nl-a"><b>'+A.esc(name)+'</b><small>Added rest · manage its stay and departure in Rest stops.</small></div></li>';return;}var d=c.destinations[i]||{};h+='<li><span class="nn">'+(++destinationNumber)+'</span><div class="nl-a"><b>'+A.esc(name)+'</b>';if(i===last)h+=tile('twFinal','Arrival window',final,zones[i+1],true);else{h+=tile('twArr'+i,'Arrival window',Object.assign({on:!!(d.arriveOn||d.arriveStart||d.arriveEnd)},d.arriveInput||{start:d.arriveStart,end:d.arriveEnd}),zones[i+1],false);h+=tile('twLeave'+i,'Departure window',Object.assign({on:!!(d.leaveOn||d.leaveStart||d.leaveEnd)},d.leaveInput||{start:d.leaveStart,end:d.leaveEnd}),zones[i+1],false,'<label class="nf"><span>Extra waiting allowed (minutes)</span><input id="twWait'+i+'" type="number" min="0" max="1440" step="1" value="'+(+d.wait||0)+'"></label>');}h+='</div></li>';});
   h+='</ol></section>';
   if(C.scheduleLegs&&WindowClock.zone(zones[0]))h+='<div class="card" id="twScheduleCard"><h3>Visual itinerary '+A.qBtn('Green handles above move legs. Blue handles below edit windows. Handles snap to 15-minute steps. Tap − on a gray wait to allow departure during that block.'+(c.planningMode==='overnight'?' Use − on an estimated rest to drive through that night. Tap the chevron to restore it.':'')+' Each day row shows the local time where you are then; times switch zones as you cross them. Exact fields use each location’s time. Uses saved traffic and vehicle estimates. Charger power, locations and detours are checked during planning.')+'</h3><div class="ws-legend"><span><i class="ws-drive"></i>Driving</span><span><i class="ws-rest"></i>Rest</span><span><i class="ws-charge"></i>Charging</span><span><i class="ws-fuel"></i>Fuel</span><span><i class="ws-wait"></i>Waiting to leave</span><span><i class="ws-blue"></i>Windows</span>'+['dawn','sunriseEnd','sunsetStart','dusk'].map(function(k){return '<span>'+WindowSchedule.sunIcon(k)+WindowSchedule.SUN_NAMES[k]+'</span>';}).join('')+'</div><div id="twSchedule"></div></div>';
   h+='<button class="btn tonal" id="twRetryZones">Retry time-zone lookup</button><div id="twError" class="warn" role="status"></div><button class="btn primary" id="twSave" aria-describedby="twError" disabled>Save windows</button>';
   var close=A.subPage('Trip time windows',h,function(b){
    if(c.planningMode==='overnight')OvernightUI.bindForm(A,b,c.overnight||{});
    function show(id,on){var el=b.querySelector('#'+id);el.classList.toggle('hidden',!on);el.querySelectorAll('input,select').forEach(function(x){x.disabled=!on;});}
    b.querySelector('#twEarly').onchange=function(){show('twDelayField',this.checked);};b.querySelector('#twEarly').onchange();
    function nlBind(row){var when=row.querySelector('[data-nl-when]');when.onchange=function(){var one=when.value==='one',f=row.querySelector('[data-nl-night-field]');f.classList.toggle('hidden',!one);};row.querySelector('[data-nl-remove]').onclick=function(){row.remove();};}
    b.querySelectorAll('[data-tw-nl]').forEach(nlBind);b.querySelector('#twNlAdd').onclick=function(){var box=b.querySelector('#twNlList');box.insertAdjacentHTML('beforeend',nlRow());var row=box.lastElementChild;nlBind(row);if(root.UIKit)UIKit.enhance(row);row.querySelector('[data-nl-from]').focus();};
    function nlRead(){return Array.from(b.querySelectorAll('[data-tw-nl]')).map(function(row){var from=row.querySelector('[data-nl-from]').value,to=row.querySelector('[data-nl-to]').value,one=row.querySelector('[data-nl-when]').value==='one',night=row.querySelector('[data-nl-night]').value;if(!from||!to){row.querySelector(from?'[data-nl-to]':'[data-nl-from]').focus();throw Error('Enter both times for each “Hours I won’t leave” range, or remove it.');}if(from===to)throw Error('“Hours I won’t leave” needs two different times.');if(one&&!night){row.querySelector('[data-nl-night]').focus();throw Error('Choose which night that range applies to.');}return {from:from,to:to,night:one?night:''};});}
    function nowPlaceholder(){var el=b.querySelector('#twDepartStart');el.placeholder='Defaults to now ('+((WindowClock.zone(zones[0])?label(Date.now(),zones[0]):'time zone unavailable'))+')';el.setAttribute('aria-description',el.placeholder);b.querySelector('#twNowDefault').textContent=el.placeholder;el.parentElement.classList.toggle('empty',!el.value);if(!el.value)b.querySelector('[data-tw-summary="twDepart"]').textContent=el.placeholder;}
    var duskTimer=null;function duskHints(){b.querySelectorAll('[data-route-dusk]').forEach(function(host){var id=host.dataset.routeDusk,tile=b.querySelector('[data-tw-window="'+id+'"]'),start=b.querySelector('#'+id+'Start'),end=b.querySelector('#'+id+'End'),zone=tile.dataset.zone,leg=id==='twDepart'?0:+id.replace('twLeave','')+1;if(!start.value&&!end.value){host.textContent='Enter a departure date to estimate when civil dusk ends along the next leg.';return;}try{var a=start.value?WindowClock.parse(start.value,zone,b.querySelector('#'+start.id+'Fold').value):Date.now(),z=end.value?WindowClock.parse(end.value,zone,b.querySelector('#'+end.id+'Fold').value):a,answer=RouteDusk.range({earliest:a,latest:z,zone:zone,routes:function(t){return C.duskRoutes?C.duskRoutes(leg,t):(C.routes()[leg]||[]);}});if(answer.state==='input'){host.textContent='Set a valid departure window to estimate civil dusk.';return;}if(answer.state!=='ready'){host.textContent='Civil dusk could not be estimated on these roads and dates, including places where twilight has no daily end.';return;}var sameDate=WindowClock.wall(answer.start,zone).slice(0,10)===WindowClock.wall(answer.end,zone).slice(0,10),format=function(t){return new Date(t).toLocaleString([],Object.assign({timeZone:zone,hour:'numeric',minute:'2-digit',timeZoneName:'short',hour12:!A.S.clock24},sameDate?{}:{month:'short',day:'numeric'}));},range=Math.abs(answer.end-answer.start)<60000?'around '+format(answer.start):'between '+format(answer.start)+' and '+format(answer.end);host.textContent=(answer.allPast?'Civil dusk ends '+range+' at this departure location; it has already ended at every departure in this window.':'Depending on when you leave, civil dusk is estimated '+range+' along the next leg or at its end.'+(answer.past?' For some later departures, dusk has already ended.':''))+' Times use '+zone.replace(/_/g,' ')+'. Based on cached route/traffic timing; approximate.'+(answer.missing?' Some routes or dates have no twilight-end estimate.':'');}catch(e){host.textContent='Choose a valid, unambiguous departure date and time to estimate civil dusk.';}});}
    function scheduleDusk(){clearTimeout(duskTimer);duskTimer=setTimeout(duskHints,200);}
    function summarize(tile){var id=tile.dataset.twWindow,on=b.querySelector('#'+id+'On'),a=b.querySelector('#'+id+'Start'),e=b.querySelector('#'+id+'End'),summary=b.querySelector('[data-tw-summary="'+id+'"]');summary.textContent=on&&!on.checked?'Optional':a.value&&e.value?a.value.replace('T',' ')+' – '+e.value.replace('T',' '):e.value?'By '+e.value.replace('T',' '):a.value?'From '+a.value.replace('T',' '):id==='twDepart'?'Defaults to now':id==='twFinal'?'Latest arrival required':'Add at least one time';}
    b.querySelectorAll('[data-tw-window]').forEach(function(tile){var id=tile.dataset.twWindow,on=b.querySelector('#'+id+'On'),start=b.querySelector('#'+id+'Start'),end=b.querySelector('#'+id+'End');if(on){on.onchange=function(){show(id+'Fields',this.checked);summarize(tile);};on.onchange();}function update(edited){var choices=WindowClock.candidates(edited.value,tile.dataset.zone),fold=b.querySelector('#'+edited.id+'FoldField');fold.classList.toggle('hidden',choices.length!==2);var pick=b.querySelector('#'+edited.id+'Fold');if(edited.dataset.foldWall!==edited.value&&choices.length===2)pick.value='';edited.dataset.foldWall=edited.value;if(choices.length===2){pick.options[1].textContent='First occurrence · '+WindowClock.name(choices[0],tile.dataset.zone).split(' · ')[0];pick.options[2].textContent='Second occurrence · '+WindowClock.name(choices[1],tile.dataset.zone).split(' · ')[0];}summarize(tile);if(id==='twDepart')nowPlaceholder();scheduleDusk();}start.addEventListener('input',function(){update(start,end);});start.addEventListener('change',function(){update(start,end);});end.addEventListener('input',function(){update(end,start);});end.addEventListener('change',function(){update(end,start);});start.addEventListener('windowadjust',function(){update(start,end);});end.addEventListener('windowadjust',function(){update(end,start);});update(start,end);update(end,start);});b.querySelectorAll('select[id$="Fold"]').forEach(function(el){el.addEventListener('change',scheduleDusk);});duskHints();nowPlaceholder();var timer=setInterval(nowPlaceholder,10000);root.addEventListener('devicezonechange',nowPlaceholder);
    b.querySelector('#twRetryZones').onclick=function(){retrying=true;close();configure(onReturn);};b.querySelector('#twRetryZones').classList.toggle('hidden',zones.length===names.length+1&&zones.every(WindowClock.zone));
    function value(prefix){var tile=b.querySelector('[data-tw-window="'+prefix+'"]'),on=b.querySelector('#'+prefix+'On'),result={on:!on||on.checked,start:'',end:''};if(!result.on)return result;['Start','End'].forEach(function(k){var el=b.querySelector('#'+prefix+k);if(el.value)result[k.toLowerCase()]=WindowClock.iso(el.value,tile.dataset.zone,b.querySelector('#'+el.id+'Fold').value);});return result;}
    var schedule=null,calendar=b.querySelector('#twSchedule'),legs=calendar?C.scheduleLegs(c):[],
        save=b.querySelector('#twSave'),pastBox=b.querySelector('#twAllowPast'),errors=b.querySelector('#twError'),visualIssues=[];
    if(calendar&&legs.length){
     var fields={ds:'Start',de:'End',as:'Start',ae:'End'};
     function prefix(i,id){var leg=legs[i];return id[0]==='d'?(leg.start?'twLeave'+(leg.start-1):'twDepart'):(leg.end-1===last?'twFinal':'twArr'+(leg.end-1));}
     function read(i){
      var w={};
      Object.keys(fields).forEach(function(id){
       var p=prefix(i,id),el=b.querySelector('#'+p+fields[id]),on=b.querySelector('#'+p+'On');
       if(!el||!el.value||on&&!on.checked)return;
       try{w[id]=WindowClock.parse(el.value,el.dataset.timeZone,b.querySelector('#'+el.id+'Fold').value);}
       catch(e){w.invalid=true;}
      });
      return w;
     }
     function write(i,id,t){
      var p=prefix(i,id),el=b.querySelector('#'+p+fields[id]),on=b.querySelector('#'+p+'On'),zone=el.dataset.timeZone;
      if(!WindowClock.zone(zone))return false;
      if(on&&!on.checked){on.checked=true;on.onchange();}
      el.value=WindowClock.wall(t,zone);
      el.dispatchEvent(new Event('windowadjust',{bubbles:true}));
      var choices=WindowClock.candidates(el.value,zone);
      if(choices.length===2)b.querySelector('#'+el.id+'Fold').value=choices[0]===t?'earlier':'later';
      return true;
     }
     function rules(){
      return Array.from(b.querySelectorAll('[data-tw-nl]')).map(function(row){return {from:row.querySelector('[data-nl-from]').value,to:row.querySelector('[data-nl-to]').value,night:row.querySelector('[data-nl-when]').value==='one'?row.querySelector('[data-nl-night]').value||'incomplete':''};});
     }
     var vehicle=C.scheduleVehicle(c.priority),sourceParts=legs.map(function(leg){return leg.parts;}),parts=[],estimateProblem='';
     function rebuildParts(){try{parts=WindowSchedule.sessions(sourceParts,vehicle);estimateProblem='';}catch(e){parts=[];estimateProblem=e.message;}}
     rebuildParts();
     function timedParts(i,t){if(legs[i].partsAt){var current=legs[i].partsAt(t);if(sourceParts[i]!==current){sourceParts[i]=current;rebuildParts();}}return parts[i]||[];}
     var nightlyCache='',nightlyValue=null;
     function scheduleNight(){
      if(c.planningMode!=='overnight')return null;
      try{var n=OvernightUI.readForm(b),key=JSON.stringify(n);if(key!==nightlyCache){nightlyCache=key;nightlyValue=n;}return nightlyValue;}
      catch(e){return null;}
     }
     function exclusions(field,i){return c[field]&&c[field][legs[i].nightKey]||[];}
     function setExclusions(field,i,keys,skip){
      var values=new Set(exclusions(field,i)),key=legs[i].nightKey;
      keys.forEach(function(k){if(skip)values.add(k);else values.delete(k);});
      var all=Object.assign({},c[field]);
      if(values.size)all[key]=Array.from(values).sort();else delete all[key];
      if(Object.keys(all).length)c[field]=all;else delete c[field];
     }
     function skippedNights(i){return c.planningMode==='overnight'?exclusions('driveThroughNights',i):[];}
     function skippedWaits(i){return exclusions('noLeaveSkips',i);}
     schedule=WindowSchedule.bind(calendar,{now:function(){var pc=Object.assign({},c,{allowPast:pastBox&&pastBox.checked,clockVersion:2,windowTimes:{depart:{start:value('twDepart').start}}});try{return floor(pc);}catch(e){return Date.now();}},clock24:A.S.clock24,zone:zones[0],endZone:zones[zones.length-1],starts:c.visualStarts||[],esc:A.esc,read:read,write:write,rules:rules,skippedNights:skippedNights,skippedWaits:skippedWaits,setNight:function(i,date,skip){setExclusions('driveThroughNights',i,[date],skip);},setWait:function(i,keys,skip){setExclusions('noLeaveSkips',i,keys,skip);},onIssues:function(issues){visualIssues=issues;updateGate();},legs:legs.map(function(leg,i){
      var location={zone:zones[leg.start],point:leg.point};
      return {zone:location.zone,point:leg.point,endPoint:leg.endPoint,skippedWaits:function(){return skippedWaits(i);},estimate:function(t){location.daytime=root.DaytimeRest&&DaytimeRest.on(c)?dayRead(b):null;return (location.hours=C.hours?C.hours(i):null,WindowSchedule).restParts(timedParts(i,t),t,location,scheduleNight(),read(i).ae||Infinity,skippedNights(i));}};
     })});
    }else if(calendar)b.querySelector('#twScheduleCard').hidden=true;
    function readDraft(){
     if(zones.length!==names.length+1||!zones.every(WindowClock.zone))throw Error('Choose your route locations and retry time-zone lookup before saving.');
     var dep=value('twDepart'),arr=value('twFinal'),next=Object.assign({},c);
     if(root.DaytimeRest&&DaytimeRest.on(c))next.daytime=dayRead(b);
     var points=names.map(function(_,i){
      if(i===last)return {};
      if(C.isRestDestination&&C.isRestDestination(i))return {rest:true,arrive:{on:false},leave:{on:false}};
      var arrive=value('twArr'+i),leave=value('twLeave'+i);
      [['arrival',arrive],['departure',leave]].forEach(function(entry){
       var w=entry[1];
       if(w.on&&!w.start&&!w.end)throw Error('Add at least one time to the '+entry[0]+' window at '+names[i]+', or turn it off.');
       if(w.start&&w.end&&Date.parse(w.start)>Date.parse(w.end))throw Error('Earliest '+entry[0]+' at '+names[i]+' must be before or at the latest '+entry[0]+'.');
      });
      if(leave.end&&arrive.start&&Date.parse(leave.end)<Date.parse(arrive.start))throw Error('Departure from '+names[i]+' cannot be before earliest arrival.');
      return {arrive:arrive,leave:leave};
     });
     // Check the fastest route separately from the editable visual estimate.
     if(mins){
      var t=dep.start?Date.parse(dep.start):Date.now();
      names.forEach(function(name,i){
       if(!Number.isFinite(mins[i]))return;
       var reach=t+mins[i]*.85*60000,a=i===last?arr:points[i].arrive,l=i===last?null:points[i].leave,
           m=Math.round(mins[i]),duration=m>=60?Math.floor(m/60)+' h '+(m%60)+' min':m+' min',prev=i?names[i-1]:'the start';
       if(a.end&&Date.parse(a.end)<reach)throw Error('You can’t reach '+name+' by '+label(Date.parse(a.end),zones[i+1])+': the fastest route from '+prev+' takes about '+duration+'.');
       if(l&&l.end&&Date.parse(l.end)<reach)throw Error('The departure window at '+name+' ends before you could get there (the fastest route from '+prev+' takes about '+duration+').');
       t=Math.max(reach,a.start?Date.parse(a.start):-Infinity,l&&l.start?Date.parse(l.start):-Infinity);
      });
     }
     if(next.planningMode==='overnight')next.overnight=OvernightUI.readForm(b);
     delete next.overnightSelection;delete next.overnightApproval;delete next.clockLegacyIssue;delete next.earliestLeave;
     next.clockVersion=2;next.windowTimes={depart:{start:dep.start,end:dep.end},arrival:{start:arr.start,end:arr.end},zones:zones};
     next.allowPast=!!(pastBox&&pastBox.checked);if(!next.allowPast)delete next.allowPast;
     var span=WindowClock.span(next,floor(next));
     next.mode='depart';next.start=new Date(span.depart.start).toISOString();next.end=new Date(span.depart.end).toISOString();
     next.otherEnabled=true;next.otherStart=new Date(span.arrival.start).toISOString();next.otherEnd=arr.end;
     next.noLeave=nlRead();if(!next.noLeave.length){delete next.noLeave;delete next.noLeaveSkips;}
     next.earlyEnabled=b.querySelector('#twEarly').checked;next.delayMinutes=b.querySelector('#twDelay').value;
     next.priority=b.querySelector('#twPriority').value;
     next.destinations=points.map(function(d,i){
      if(d.rest)return next.destinations[i]||{};
      if(i===last)return {wait:0};
      return {arriveOn:d.arrive.on,arriveInput:d.arrive,arriveStart:d.arrive.on?(d.arrive.start||next.start):'',arriveEnd:d.arrive.on?(d.arrive.end||arr.end):'',leaveOn:d.leave.on,leaveInput:d.leave,leaveStart:d.leave.on?(d.leave.start||next.start):'',leaveEnd:d.leave.on?(d.leave.end||arr.end):'',wait:+b.querySelector('#twWait'+i).value};
     });
     var error=validate(next);if(error)throw Error(error);
     return next;
    }
    function renderProblems(problems){
     save.disabled=problems.length>0;
     var html=problems.length>1?'<ul>'+problems.map(function(p){return '<li>'+A.esc(p)+'</li>';}).join('')+'</ul>':A.esc(problems[0]||'');
     if(errors.innerHTML!==html)errors.innerHTML=html;
    }
    function updateGate(){
     var problems=visualIssues.slice();if(estimateProblem)problems.unshift(estimateProblem);
     try{readDraft();}catch(e){problems.unshift(e.message);}
     renderProblems(problems);
    }
    function editChanged(){if(schedule)schedule.refresh();else updateGate();}
    if(pastBox)pastBox.addEventListener('change',editChanged);
    b.addEventListener('input',editChanged);
    b.addEventListener('change',editChanged);
    b.addEventListener('click',function(e){if(e.target.closest('#onAddNight,[data-on-remove],#twNlAdd,[data-nl-remove]'))editChanged();});
    updateGate();
    save.onclick=function(){
     if(visualIssues.length||estimateProblem)return;
     try{
      var next=readDraft();
      if(next.earlyEnabled&&C.enableForecast&&!C.enableForecast())throw Error('Enable a traffic forecast provider in Settings → Connections first.');
      if(schedule){delete next.exampleStarts;next.visualStarts=schedule.starts();if(root.FLog&&schedule.estimates)FLog.info('timing','Visual itinerary saved',{priority:c.priority,legs:schedule.estimates(),overnight:next.overnight,driveThroughNights:next.driveThroughNights||{}});}
      A.S.trip.windowPlan=next;
      A.S.earlyDepartOn=next.earlyEnabled;A.S.earlyDepartMin=next.delayMinutes===''?20:+next.delayMinutes;
      if(C.setPriority)C.setPriority(next.priority);
      A.save();close();C.changed({before:previousConfig,after:next});
     }catch(e){renderProblems([e.message]);}
    };
    return function(){if(onReturn&&!retrying)setTimeout(onReturn,0);if(schedule)schedule.close();clearTimeout(duskTimer);clearInterval(timer);root.removeEventListener('devicezonechange',nowPlaceholder);};
   });
  }
  function bindPast(){var e=document.getElementById('tAllowPast');if(!e)return;e.onchange=function(){var c=config();if(e.checked)c.allowPast=true;else delete c.allowPast;A.save();if(C.invalidate)C.invalidate();};}
  function bind(){bindEarly();bindPast();var mode=document.getElementById('twPlanningMode');if(mode)mode.onchange=function(){var value=mode.value,c=config(),was=!!c.enabled;if(!was&&value!=='fixed')c.fixedTimes={depart:A.S.trip.depart,departNow:A.S.trip.departNow,backAt:A.S.trip.backAt,backAuto:A.S.trip.backAuto};if(root.DaytimeRest)DaytimeRest.setMode(c,value);else{c.enabled=value!=='fixed';if(c.enabled)c.planningMode=value;}if(was&&!c.enabled&&c.fixedTimes)Object.assign(A.S.trip,c.fixedTimes);delete c.overnightSelection;delete c.overnightApproval;A.save();C.changed();if(c.enabled&&priorityConfirmed(c)&&C.routes().length)configure();};var button=document.getElementById('twConfigure');if(button)button.onclick=configure;}


  async function review(changedRows,requestedLeg) {
   if(open)return;
   if(C.prepareReview&&!changedRows)C.prepareReview();
   var error=validate();
   if(error){A.toast(error);configure();return;}
   var s=current(), lists=C.routes(), trip=A.S.trip;
   var exclusions=new Set(Array.isArray(trip.hazardExclusions)?trip.hazardExclusions:[]);
   var roads=lists.flatMap(function(list,leg){
    return list.filter(function(r){return !C.fixedRoad||!C.fixedRoad(leg)||r.index===(C.selected?C.selected(leg):0);})
     .map(function(r){return Object.assign({},r,{leg:leg,routeKey:r.key});});
   });
   if(!roads.length){A.toast('Get routes before reviewing the forecast.');return;}
   var excludedKey=function(row){if(!changedRows)return exclusionKey(row);var t=row.actualDepart||row.depart,base=s.rows.find(function(r){return r.routeKey===row.routeKey&&r.leg===row.leg&&t>=r.depart&&t<r.depart+TimeWindows.slotWidth(r);});return exclusionKey(base||row);};
   // Why a time is crossed out by the setting (names), '' when it isn't or you restored it.
   var declinedHits=function(row){var hits=hazardHits(row);return hits.length&&!exclusions.has(RESTORED+excludedKey(row))?hits:[];};
   var declinedFor=function(row){return hitNames(declinedHits(row));};
   var allowed=function(row){return !exclusions.has(excludedKey(row))&&!declinedFor(row);};
   var rows=changedRows||s.rows, legs=lists.map(function(_,i){return i;}).filter(function(i){return !changedRows||changedRows.some(function(row){return row.leg===i;});});
   var legIndex=Math.max(0,legs.indexOf(requestedLeg)), position=0, selected=new Set(), map=null;
   var disposed=false, loading=false, previewTimer=0, detailTimer=0, mapTimer=0, exactTimer=0, previewToken=0, stopDrag=function(){}, suppressClickUntil=0;
   open=true;
   return new Promise(function(resolve){
    var close=A.subPage('Summary map',
     '<div class="tw-head"><h3 id="twLeg"></h3></div><div id="twMap" class="time-review-map" aria-label="Forecast hazards on all routes for this leg"></div>'+
     '<div id="twLegend" class="hazard-timeline-legend" aria-label="Map legend"></div>'+
     '<div id="twReview"></div><div class="btn-row time-review-actions">'+
     '<button class="btn tonal" id="twBack">Back</button><button class="btn primary" id="twYes">Use these times</button></div>',bind);
    function bind(body){
     var page=body.parentElement;
     page.classList.add('time-review-page','hazard-timeline-page');
     if(body._hint)body._hint.classList.add('hazard-scroll-hint');
     if(!changedRows){
      var edit=document.createElement('button');edit.type='button';edit.className='btn tonal sm';edit.id='twEditWindows';edit.textContent='Edit time windows';
      body.querySelector('.tw-head').appendChild(edit);
      edit.onclick=async function(){
       edit.disabled=true;
       try{await configure(function(){review(null,legs[legIndex]);},function(){return !disposed;});}
       finally{if(!disposed)edit.disabled=false;}
      };
     }
     var panel=body.querySelector('#twReview'), yes=body.querySelector('#twYes'), end;
     var footer=body.querySelector('.time-review-actions'), back=footer.querySelector('#twBack');
     // The comprehensive map shows this leg's departure-time selector for its route (with Don't leave / Restore):
     // the live controls move into it while it's open and come back when it closes.
     var hosted=null,sandwichObs=new MutationObserver(function(){
      if(!body.isConnected){sandwichObs.disconnect();return;}
      var page=document.querySelector('.hazard-sandwich-page'),frame=panel.querySelector('.hazard-time-frame')||(hosted&&hosted.frame);
      if(hosted&&(!page||page!==hosted.page)){
       var conditions=panel.querySelector('#twConditions');
       hosted.nodes.forEach(function(n){if(conditions)panel.insertBefore(n,conditions);});
       hosted.frame.querySelectorAll('[data-tw-road]').forEach(function(r){r.hidden=false;});
       hosted=null;
      }
      if(page&&!hosted&&frame&&frame.isConnected){
       var tile=page.querySelector('.hazard-sandwich-tile[open]'),road=tile?tile.dataset.sandwichRoad:'0',status=panel.querySelector('#twSlotStatus');
       var nodes=[frame,frame.nextElementSibling,status].filter(function(n){return n&&n.parentNode===panel;});
       var anchor=page.querySelector('.hazard-sandwich-tile'),host=page.querySelector('.sub-body');
       var head=document.createElement('h3');head.textContent='Departure times';head.className='tw-sandwich-times';
       host.insertBefore(head,anchor);nodes.forEach(function(n){host.insertBefore(n,anchor);});
       frame.querySelectorAll('[data-tw-road]').forEach(function(r){r.hidden=r.dataset.twRoad!==road;});
       hosted={page:page,frame:frame,nodes:nodes};
      }
     });
     sandwichObs.observe(document.body,{childList:true});
     page.appendChild(footer);
     var valid=function(){return !disposed&&body.isConnected&&current()===s;};
     function stopTimers(){[previewTimer,detailTimer,mapTimer,exactTimer].forEach(clearTimeout);mapTimer=exactTimer=0;}
     function moveLeg(delta){
      legIndex+=delta;position=0;selected.clear();
      if(map){map.remove();map=null;}
      body.scrollTop=0;draw();
     }
     back.onclick=function(){if(legIndex)moveLeg(-1);else close();};
     function zone(leg){var z=C.pointZone&&C.pointZone(leg);return WindowClock.zone(z)?z:undefined;}
     function clock(row){return changedRows?(row.actualDepart||row.depart):row.depart;}
     function draw(){
      stopTimers();previewToken++;
      stopDrag();
      var leg=legs[legIndex], options=roads.filter(function(r){return r.leg===leg;}), localZone=zone(leg);
      body.querySelector('#twLeg').textContent=(C.legLabel?C.legLabel(leg):'Leg '+(leg+1))+' · '+(legIndex+1)+' of '+legs.length;
      back.textContent=legIndex?'Previous leg':'Back';
      body.querySelector('#twLegend').scrollLeft=0;
      if(loading){panel.innerHTML='<p role="status">Checking route forecasts…</p>';return;}
      yes.textContent=legIndex<legs.length-1?'Next leg':'Use these times';
      var section=rows.filter(function(row){return row.leg===leg;}), times=Array.from(new Set(section.map(clock))).sort(function(a,b){return a-b;});
      var timeLabels=times.map(function(t){return label(t,localZone);});
      var legendHtml=null;
      var byRoute=options.map(function(r){return new Map(section.filter(function(row){return row.routeKey===r.routeKey;}).map(function(row){return [clock(row),row];}));});
      if(!map&&C.map)map=C.map(body.querySelector('#twMap'),options);
      if(!times.length){panel.innerHTML='<p class="warn">No departure times fit this leg’s windows.</p>';return;}
      position=Math.min(position,times.length-1);
      panel.innerHTML='<h3>'+(changedRows?'Updated departure times':'Departure times')+'</h3><p id="twDeclined" class="lead small keep" hidden></p>'+
       (brokenAc()&&!acOn()?'<p id="twNoAc" class="lead small keep">This vehicle has no working A/C. To cross out hot times, see Settings → Trip defaults → Automatic hazard decline.</p>':'')+
       '<div class="hazard-time-frame"><div id="twSlots" class="hazard-time-grid" tabindex="0" aria-label="Scroll to preview departure times">'+options.map(function(r,i){
        return '<div class="hazard-time-row" data-tw-road="'+i+'"><div class="hazard-route-label"><h4>'+A.esc(r.name)+'</h4><button type="button" class="hazard-select-all" data-tw-all="'+i+'" aria-label="'+A.esc('Select all times for '+r.name)+'" aria-pressed="false" title="Select all times"><span>Select<br>all</span><span aria-hidden="true">☑</span></button></div>'+
         '<div class="hazard-time-slots" role="group" aria-label="'+A.esc(r.name+' departure times')+'">'+times.map(function(t,j){
          var row=byRoute[i].get(t);
          if(!row)return '<span class="hazard-time-slot unavailable" aria-hidden="true">—</span>';
          return '<button type="button" class="hazard-time-slot" role="checkbox" data-tw-slot="'+j+'" aria-checked="false">'+
           '<span class="hazard-time-check" aria-hidden="true"></span><span>'+A.esc(new Date(t).toLocaleTimeString([], {hour:'numeric',minute:'2-digit',hour12:!A.S.clock24,timeZone:localZone}))+
           '<small>'+A.esc(new Date(t).toLocaleDateString([],{month:'short',day:'numeric',timeZone:localZone}))+'</small></span></button>';
         }).join('')+'</div></div>';
       }).join('')+'</div></div>'+
       '<div class="btn-row"><button class="btn tonal" id="twExclude" disabled>⊘ Don’t leave at these times</button>'+
       '<button class="btn tonal" id="twRestore" disabled>Restore times</button></div>'+
       (!changedRows&&C.overnightPreview&&C.overnightPreview()?'<p id="twRestEstimate" class="lead small keep"></p>':'')+
       '<p id="twSlotStatus" role="status"></p><div id="twConditions"></div>';
      var grid=panel.querySelector('#twSlots'), buttons=Array.from(grid.querySelectorAll('[data-tw-slot]')),
          excludeButton=panel.querySelector('#twExclude'),restoreButton=panel.querySelector('#twRestore'),slotStatus=panel.querySelector('#twSlotStatus'),declinedNote=panel.querySelector('#twDeclined');
      var slotRows=buttons.map(rowAt),looks=[],tiles=[];
      var previewed=[],bulk=Array.from(grid.querySelectorAll('[data-tw-all]'));
      function rowAt(button){
       return byRoute[+button.closest('[data-tw-road]').dataset.twRoad].get(times[+button.dataset.twSlot]);
      }
      function clearTime(row){
       var reading=row.exactPreview||row.reading;
       return allowed(row)&&reading&&!(reading.hazards||[]).length&&!TimeWindows.coverageIssues(reading).length&&!acGap(row);
      }
      // Rest, sunset and sunrise markers stay off the map for a time you've checked or marked Don't leave.
      function quietMarks(){if(map&&map.quiet)map.quiet(byRoute.map(function(index){var row=index.get(times[position]);return !!row&&(selected.has(row)||!allowed(row));}));}
      function paintSelection(){
       var available=0,blocked=0,reasons=new Set();
       buttons.forEach(function(button,k){
        var row=slotRows[k],hits=declinedHits(row),why=hitNames(hits),excluded=!allowed(row),clear=!!clearTime(row);
        var marked=selected.has(row),look=[why,excluded,clear,marked].join('|');
        if(why)hitNames(hits,true).split(', ').forEach(function(n){reasons.add(n);});
        if(marked){if(excluded)blocked++;else available++;}
        if(looks[k]===look)return;
        looks[k]=look;
        // 0.0.601 (owner): a time with no hazards stays grayed out but can be checked (Don't leave works on it too)
        button.classList.toggle('clear',clear);
        button.classList.toggle('excluded',excluded);
        button.setAttribute('aria-checked',String(marked));
        button.setAttribute('aria-label',timeLabels[+button.dataset.twSlot]+(why?', crossed out for '+why:excluded?', excluded':clear?', no hazards found':''));
       });
       bulk.forEach(function(button,i){
        var eligible=Array.from(byRoute[i].values());
        button.disabled=!eligible.length;
        button.setAttribute('aria-pressed',String(!!eligible.length&&eligible.every(function(row){return selected.has(row);})));
       });
       excludeButton.disabled=!available;
       restoreButton.disabled=!blocked;
       quietMarks();
       declinedNote.hidden=!reasons.size;
       declinedNote.textContent=reasons.size?'Crossed out automatically: '+Array.from(reasons).join(', ')+'. If that leaves too few times, scroll through them, check the ones you’re okay with, and tap Restore times.':'';
       // Checked times need an answer before moving on: uncheck them, or choose Don't leave / Restore.
       yes.disabled=!!selected.size;
       slotStatus.textContent=section.some(allowed)?(selected.size?selected.size+' selected · '+(available&&blocked?'Choose Don’t leave or Restore':available?'Choose Don’t leave':'Choose Restore')+', or uncheck '+(selected.size>1?'them':'it')+', to continue.':''):'Every departure time on this leg is crossed out, on every route. Check the times you’re okay with and tap Restore times'+(changedRows?'.':', or edit your time windows.');
       slotStatus.classList.toggle('tw-pending-choice',!!selected.size);
      }
      function shown(){var t=times[position];return byRoute.map(function(index){return index.get(t);});}
      function waiting(row){return !!row&&row.hourlyEstimate&&!row.exactPreview;}
      // The map is the slow part with many routes and hazards. While times scroll past it repaints as often as it can
      // keep up with (its last paint's time decides), always for the time selected when it paints; the last scroll step
      // always leaves a paint waiting, so it ends on the selected time.
      var paintCost=0,paintedAt=0;
      function paintMap(scrolling){
       clearTimeout(mapTimer);mapTimer=0;
       if(!map)return;
       var began=performance.now(),readings=shown().map(function(row){return row&&(row.exactPreview||row.reading);});
       map.forecast(readings,scrolling);
       if(map.previewComprehensive)map.previewComprehensive(readings);
       var legend=body.querySelector('#twLegend'),html=map.legend(readings);
       if(legendHtml!==html){var scroll=legend.scrollLeft;legend.innerHTML=legendHtml=html;legend.scrollLeft=scroll;}
       paintedAt=performance.now();paintCost=paintedAt-began;
      }
      function paintForecast(scrolling){
       clearTimeout(detailTimer);
       // Dragging to select shows every time before it is checked, so it isn't thinned out.
       if(!scrolling||gesture&&gesture.dragged)paintMap(scrolling);
       else if(!mapTimer)mapTimer=setTimeout(function(){paintMap(true);},Math.max(0,paintedAt+Math.min(300,2*paintCost)-performance.now()));
       if(scrolling)detailTimer=setTimeout(paintDetails,70);else paintDetails();
      }
      function paintDetails(){
       if(mapTimer)paintMap(true);// the overlap notes below are about what the map shows
       var alternatives=shown(),readings=alternatives.map(function(row){return row&&(row.exactPreview||row.reading);});
       var restNote=panel.querySelector('#twRestEstimate');
       if(restNote){
        var hasRest=readings.some(function(r){return r&&r.restEstimates&&r.restEstimates.length;});
        restNote.textContent=hasRest?'😴 Weather after each stop includes the estimated rest.':'No overnight rest estimated for this departure.';
       }
       if(!tiles.length){
        var readingBox=panel.querySelector('#twConditions');
        tiles=options.map(function(){var tile=document.createElement('details');tile.className='card wx-card';readingBox.appendChild(tile);tile.addEventListener('toggle',function(e){if(e.target===tile&&tile.open)paintDetails();});return {el:tile,html:''};});
        readingBox.onclick=function(e){var b=e.target.closest('[data-tw-sandwich]');if(b&&map)map.openComprehensive(+b.dataset.twSandwich);};
       }
       options.forEach(function(r,i){
        var row=alternatives[i],reading=readings[i]||{},incomplete=row&&TimeWindows.coverageIssues(reading).length,why=row?declinedFor(row):'',noTemp=!!row&&acGap(row);
        var hazardNames=C.hazardNames?C.hazardNames(reading):[],others=hazardNames.filter(function(n){var w=why.split(', ');return w.indexOf(n)<0&&w.indexOf('No A/C: '+n)<0;});
        var summary=!row?(changedRows?'No updated forecast':'Outside departure window'):why?'Crossed out: '+why+(others.length?' · Also '+others.join(', '):''):!allowed(row)?'Departure excluded':hazardNames.length?hazardNames.join(', '):incomplete?'Incomplete forecast':noTemp?'Temperature not checked':'No hazards found';
        var overlap=!!(map&&map.overlaps&&map.overlaps(i)),tile=tiles[i];
        // The hazard list is built only for an open tile: it is long, and most stay closed.
        var html='<summary>'+A.esc(r.name)+' · '+A.esc(summary)+(overlap?'<span class="tw-overlap-mark" role="img" aria-label="Notice: overlapping hazards">!</span>':'')+'</summary>'+
          (overlap?'<div class="tw-overlap-note"><b aria-hidden="true">!</b><div><p>Some hazards overlap on this route. The summary map shows only the most serious one where they do.</p><button type="button" class="btn tonal sm" data-tw-sandwich="'+i+'">View comprehensive map</button></div></div>':'')+
          (why?'<p class="lead small keep">Your automatic hazard decline crossed this time out. To use it anyway, check it and tap Restore times.</p>':'')+
          (waiting(row)?'<p class="lead small keep">Checking this departure…</p>':'')+
          (incomplete?'<p class="warn tw-partial">Forecast coverage is incomplete for this departure.</p>':'')+
          (noTemp?'<p class="warn" data-tw-notemp>No A/C: part of this road has no full temperature forecast, so your limit couldn’t be checked there.</p>':'')+
          (row&&C.conditions&&tile.el.open?C.conditions(reading):'');
        tile.el.classList.toggle('tw-has-overlap',overlap);
        if(tile.html!==html)tile.el.innerHTML=tile.html=html;
       });
      }
      function preview(scrolling){
       var token=++previewToken;
       previewed.forEach(function(button){button.classList.remove('current');button.removeAttribute('aria-current');});
       previewed=Array.from(grid.querySelectorAll('[data-tw-slot="'+position+'"]'));
       previewed.forEach(function(button){button.classList.add('current');button.setAttribute('aria-current','time');});
       quietMarks();
       clearTimeout(previewTimer);clearTimeout(exactTimer);exactTimer=0;
       var pending=shown().filter(waiting);
       paintForecast(scrolling);
       if(pending.length)previewTimer=setTimeout(async function(){
        var active=function(){return valid()&&token===previewToken;};
        await Promise.all(pending.map(async function(row){
         try{var reading=await C.read(row,{valid:active,progress:function(){}});if(active()){row.exactPreview=reading;
          // Routes answer moments apart: show those that did together, not one repaint each.
          if(!exactTimer)exactTimer=setTimeout(function(){exactTimer=0;if(active()){paintSelection();paintForecast(true);}},250);}}
         catch(e){if(active())row.exactPreview={error:e.message};}
        }));
        if(active()){clearTimeout(exactTimer);exactTimer=0;paintSelection();paintForecast();}
       },65);
      }
      grid.style.setProperty('--hazard-grid-width',grid.clientWidth+'px');
      var columns=grid.querySelector('.hazard-time-slots').children, pitch=columns.length>1?columns[1].offsetLeft-columns[0].offsetLeft:0;
      function changePreview(index,scrolling){
       index=Math.max(0,Math.min(times.length-1,index));
       if(index===position)return;
       position=index;preview(scrolling);
      }
      var gesture=null;
      function previewScroll(){
       if(pitch)changePreview(Math.round(grid.scrollLeft/pitch),true);
       if(!gesture||!gesture.dragged)return;
       var row=byRoute[gesture.route].get(times[position]);
       if(row&&!clearTime(row)&&!selected.has(row)){selected.add(row);paintSelection();}
      }
      grid.onscroll=previewScroll;
      grid.onkeydown=function(event){
       if(event.target!==grid||!pitch||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
       event.preventDefault();
       var next=event.key==='Home'?0:event.key==='End'?times.length-1:position+(event.key==='ArrowLeft'?-1:1);
       changePreview(next);grid.scrollLeft=position*pitch;
      };
      grid.onclick=function(event){
       var selectAll=event.target.closest('[data-tw-all]');
       if(selectAll){
        if(selectAll.disabled)return;
        var clear=selectAll.getAttribute('aria-pressed')==='true';
        byRoute[+selectAll.dataset.twAll].forEach(function(row){
         if(clear)selected.delete(row);else selected.add(row);
        });
        paintSelection();return;
       }
       var button=event.target.closest('[data-tw-slot]');
       if(!button||button.disabled||event.detail&&Date.now()<suppressClickUntil)return;
       var index=+button.dataset.twSlot;
       if(index!==position){grid.scrollLeft=index*pitch;changePreview(index);}
       var row=rowAt(button);
       if(selected.has(row))selected.delete(row);else selected.add(row);
       paintSelection();
      };
      function scrollDrag(now){
       var drag=gesture;
       if(!drag||!valid())return;
       var elapsed=Math.min(now-(drag.lastFrame||now),32);
       drag.lastFrame=now;
       drag.target=Math.max(0,Math.min(drag.limit,drag.target+drag.edge*elapsed));
       // Render each crossed slot before it can be selected, even after a large pointer move.
       var step=Math.max(-pitch/2,Math.min(pitch/2,drag.target-grid.scrollLeft));
       if(step){grid.scrollLeft+=step;previewScroll();}
       drag.frame=grid.scrollLeft!==Math.round(drag.target)||drag.edge&&drag.target>0&&drag.target<drag.limit
        ? requestAnimationFrame(scrollDrag) : 0;
      }
      stopDrag=function(){
       var drag=gesture;
       if(!drag)return;
       gesture=null;
       clearTimeout(drag.timer);
       cancelAnimationFrame(drag.frame);
       if(drag.dragged){
        suppressClickUntil=Date.now()+300;
        grid.scrollLeft=position*pitch;
        grid.classList.remove('dragging');
       }
       if(grid.hasPointerCapture(drag.id))grid.releasePointerCapture(drag.id);
      };
      grid.onpointerdown=function(event){
       var slots=event.target.closest('.hazard-time-slots');
       if(!slots||!pitch||event.button!==0||!event.isPrimary)return;
       stopDrag();
       suppressClickUntil=0;
       var drag=gesture={x:event.clientX,y:event.clientY,route:+slots.parentElement.dataset.twRoad,
        armed:event.pointerType==='mouse',id:event.pointerId};
       if(!drag.armed)drag.timer=setTimeout(function(){drag.armed=true;},280);
      };
      grid.onpointermove=function(event){
       var drag=gesture;
       if(!drag||drag.id!==event.pointerId)return;
       var dx=event.clientX-drag.x,dy=event.clientY-drag.y;
       if(!drag.dragged&&Math.abs(dy)>9&&Math.abs(dy)>Math.abs(dx)){stopDrag();return;}
       if(!drag.armed){if(Math.abs(dx)>9)stopDrag();return;}
       if(!drag.dragged){
        if(Math.abs(dx)<5)return;
        grid.setPointerCapture(event.pointerId);
        grid.classList.add('dragging');
        drag.dragged=true;
        drag.target=grid.scrollLeft;
        drag.limit=Math.min((times.length-1)*pitch,grid.scrollWidth-grid.clientWidth);
        drag.edge=0;
        previewScroll();
       }
       drag.target=Math.max(0,Math.min(drag.limit,drag.target-dx));
       drag.x=event.clientX;
       var box=grid.getBoundingClientRect(),edge=38;
       drag.edge=dx<0&&event.clientX<box.left+edge ? .45 : dx>0&&event.clientX>box.right-edge ? -.45 : 0;
       if(!drag.frame){drag.lastFrame=0;drag.frame=requestAnimationFrame(scrollDrag);}
      };
      grid.onpointerup=grid.onpointercancel=function(event){
       if(gesture&&gesture.id===event.pointerId)stopDrag();
      };
      grid.onlostpointercapture=function(event){if(event.target===grid)grid.onpointercancel(event);};
      grid.addEventListener('touchmove',function(event){
       if(gesture&&gesture.armed&&event.cancelable)event.preventDefault();
      },{passive:false});
      function apply(restore){
       var marks=acOn()||TimeWindows.declineRules(A.S.hazardDecline).kinds.length>0;
       selected.forEach(function(row){var key=excludedKey(row);exclusions.delete(RESTORED+key);if(!restore)exclusions.add(key);else{exclusions.delete(key);if(marks)exclusions.add(RESTORED+key);}});
       trip.hazardExclusions=Array.from(exclusions);A.save();
       if(!changedRows)s.reviewed=false;
       selected.clear();paintSelection();preview();
      }
      excludeButton.onclick=function(){apply(false);};
      restoreButton.onclick=function(){apply(true);};
      paintSelection();preview();
     }
     async function load(){
      loading=true;yes.disabled=true;draw();
      end=root.Tasks&&Tasks.begin('time-window-weather',{text:'Checking route forecasts',priority:25,cancel:function(){close();}});
      try{
       if(config().clockVersion===2&&!s.now)s.now=Math.ceil(Date.now()/60000)*60000;
       s.roads=roads;
       roads.forEach(function(r){s.consent.road(r.leg,r.routeKey,true);});
       var slots=C.rows(roads,bounds()), hourly=new Map();
       slots.forEach(function(row,i){
        var key=row.routeKey+'|'+Math.floor(row.depart/TimeWindows.HOUR);
        if(!hourly.has(key))hourly.set(key,Object.assign({},row,{forecastKey:key}));
        row.forecastKey=key;
       });
       var forecasts=await TimeWindows.readings({rows:Array.from(hourly.values()),consent:s.consent,valid:valid,read:C.read,
        progress:function(done,total){if(root.Tasks)Tasks.upsert('time-window-weather',{text:'Checking route forecasts · '+done+' / '+total,frac:done/Math.max(1,total)});}});
       if(!valid()||!forecasts)return;
       var byKey=new Map(forecasts.map(function(r){return [r.forecastKey,r];}));
       s.rows=slots.map(function(row){
        var forecast=byKey.get(row.forecastKey);
        return Object.assign(row,{reading:forecast.reading,signature:forecast.signature,hourlyEstimate:forecast.depart!==row.depart});
       });
       rows=s.rows;loading=false;yes.disabled=false;
       if(lists.some(function(_,leg){return !rows.some(function(row){return row.leg===leg;});})){
        rows=s.rows=[];yes.textContent='Retry forecasts';panel.innerHTML='<p class="warn">No departure samples fit one or more leg windows.</p>';
       }else draw();
      }catch(e){if(valid()){loading=false;panel.textContent=e.message;yes.textContent='Retry forecasts';yes.disabled=false;}}
      finally{if(end){end();end=null;}}
     }
     yes.onclick=async function(){
      if(disposed||loading)return;
      if(selected.size)return;
      if(current()!==s){close();review(changedRows);return;}
      if(!rows.length&&!changedRows){yes.textContent='Use these times';await load();return;}
      if(!changedRows&&!rows.some(function(row){return row.leg===legs[legIndex]&&allowed(row);})){
       A.toast('Leave at least one departure time available for this leg.');return;
      }
      if(legIndex<legs.length-1){moveLeg(1);return;}
      yes.disabled=true;
      if(changedRows){
       if(changedRows.some(function(row){return !allowed(row);})&&!s.rows.length){close();return;}
       for(var changed of changedRows.filter(allowed)){
        if(C.confirm&&!await C.confirm(changed)){if(valid())yes.disabled=false;return;}
        if(!valid())return;
       }
      }
      // After planning, a time left crossed out stays out: its hourly forecast alone wouldn't say so.
      if(changedRows&&changedRows.some(function(row){return !allowed(row);})){changedRows.filter(function(row){return !allowed(row);}).forEach(function(row){exclusions.add(excludedKey(row));});trip.hazardExclusions=Array.from(exclusions);A.save();}
      if(!changedRows)s.rows.forEach(function(row){s.consent.answer({rows:[row],signature:row.signature},allowed(row));});
      if(changedRows)changedRows.forEach(function(row){s.consent.answer({rows:[row],signature:row.signature||TimeWindows.signature(row.reading)},allowed(row));});
      if(!changedRows)s.reviewed=true;
      resolve(true);close();
      if(!changedRows)C.reviewed(s);
     };
     if(rows.length)draw();else load();
     return function(){disposed=true;open=false;if(end){end();end=null;}stopTimers();stopDrag();if(map)map.remove();resolve(false);};
    }
   });
  }


  function acceptRest(timeline,reading){var s=current(),lists=C.routes();s.rows=timeline.map(function(t,i){var route=lists[i].find(function(r){return C.selected?C.selected(i)===r.index:r.index===0;})||lists[i][0],local=Object.assign({},reading,{temps:TimeWindows.legTemps(reading.temps,t.from,t.to),hazards:(reading.hazards||[]).filter(function(h){return h.toMi>=t.from&&h.fromMi<=t.to;}).map(function(h){return Object.assign({},h,{fromMi:Math.max(0,h.fromMi-t.from),toMi:Math.min(t.to-t.from,h.toMi-t.from)});})}),row=Object.assign({},route,{leg:i,routeKey:route.key,depart:t.depart,reading:local});row.signature=TimeWindows.signature(local);s.consent.road(i,row.routeKey,true);s.consent.answer({rows:[row],signature:row.signature},true);return row;});
   // You accepted these conditions, so automatic decline doesn't cross the planned times out afterwards.
   var kept=s.rows.filter(function(row){return declines(row).length;}).map(function(row){return RESTORED+exclusionKey(row);});if(kept.length){A.S.trip.hazardExclusions=answers().concat(kept);A.save();}
   s.groups=TimeWindows.group(s.rows);s.reviewed=true;s.createdAt=Date.now();s.phase='hours';s.groupIndex=0;}
  function arrivals(){var c=config(),out=(c.destinations||[]).map(function(d){return d.arriveStart&&d.arriveEnd?{start:parse(d.arriveStart),end:parse(d.arriveEnd)}:null;});if(c.clockVersion===2)out[C.routes().length-1]=bounds().arrival;else if(c.mode==='arrive')out[C.routes().length-1]=bounds().arrival;else if(c.otherEnabled)out[C.routes().length-1]={start:parse(c.otherStart),end:parse(c.otherEnd)};return out;}
  // 0.0.500: a plan that only ever arrives early can be fixed by widening a window by the time Gasket needs (rounded up
  // to 15 minutes): how = 'arrive' (earliest arrival at destination leg) or 'depart' (latest departure for that leg).
  // -> what changed (text) or null when that window can't be widened.
  function earlyFix(leg,minutes,how){var c=config(),ms=minutes*60000,last=C.routes().length-1,shift=function(v,d){var t=parse(v);return Number.isFinite(t)?new Date(t+d).toISOString():null;};if(c.clockVersion!==2)return null;var w=c.windowTimes||(c.windowTimes={});
   if(how==='arrive'){if(leg===last){if(!w.arrival||!w.arrival.start)return null;w.arrival.start=shift(w.arrival.start,-ms);if(w.arrivalInput)delete w.arrivalInput;}else{var d=c.destinations&&c.destinations[leg];if(!d||!d.arriveStart)return null;d.arriveStart=shift(d.arriveStart,-ms);delete d.arriveInput;}A.save();return 'Earliest arrival moved '+minutes+' min earlier';}
   if(how==='depart'){if(leg===0){if(!w.depart||!w.depart.end)return null;w.depart.end=shift(w.depart.end,ms);if(w.departInput)delete w.departInput;}else{var e=c.destinations&&c.destinations[leg-1];if(!e||!e.leaveEnd)return null;e.leaveEnd=shift(e.leaveEnd,ms);delete e.leaveInput;}A.save();return 'Latest departure moved '+minutes+' min later';}
   if(how==='rest'&&c.planningMode==='overnight'){c.overnight=Overnight.defaults(c.overnight);c.overnight.preferred=(+c.overnight.preferred||480)+minutes;A.save();return 'Longest nightly rest is now '+Math.round(c.overnight.preferred/6)/10+' h';}
   return null;}
  return {allowPast:allowPast,bindPast:bindPast,excluded:excluded,declines:declines,declining:declining,earlyFix:earlyFix,acceptRest:acceptRest,enabled:enabled,config:config,ready:ready,priorityConfirmed:function(){return priorityConfirmed(config());},confirmPriority:confirmPriority,current:current,bounds:bounds,validate:validate,modeHtml:modeHtml,html:html,bind:bind,configure:configure,review:review,arrivals:arrivals,reviewChanges:function(rows){return rows.length?review(rows):Promise.resolve(true);},readyFor:function(s){var found=s&&sessions.get(sessionKey(C.ownerFor?C.ownerFor(s):s.id,C.keyFor(s)));return fresh(found)&&found.reviewed;},clear:function(){sessions.clear();}};
 }
 // A new trip keeps how you plan (rest rules, hours you won't leave every night), never another trip's dates: its windows
 // used to stay, so a one-way trip was held to the arrival window of an older trip's last stop.
 function carry(c){
  if(!c)return null;var out={};['enabled','mode','priority','planningMode','earlyEnabled','delayMinutes'].forEach(function(k){if(c[k]!==undefined)out[k]=c[k];});
  if(c.daytime)out.daytime=JSON.parse(JSON.stringify(c.daytime));if(c.overnight){out.overnight=JSON.parse(JSON.stringify(c.overnight));if(out.overnight.overrides)out.overnight.overrides=[];}
  var hours=(c.noLeave||[]).filter(function(r){return !r.night;});if(hours.length)out.noLeave=JSON.parse(JSON.stringify(hours));
  out.destinations=[];return out;
 }
 root.WindowPlanning={init:init,carry:carry};
})(window);
