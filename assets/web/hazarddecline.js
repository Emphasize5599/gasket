/* Automatic hazard decline: the setting's controls. Picked kinds cross departure times out on the Summary map
 * (TimeWindows.declinedHazards). S.hazardDecline = {version:1, kinds:[], endMiles:0, noAc:{on, maxF, kinds}}; the older
 * setting that let hazards through means the opposite and is never read here. noAc is missing until it is touched (off). */
(function(root){'use strict';
 function html(value,kinds,esc,prefix,car){var r=TimeWindows.declineRules(value);
  return '<p class="lead small keep">Pick hazards you don’t want to drive in. A departure time that meets one on a route starts crossed out on the Summary map. You can still look at it, see why, and restore it. Other hazards are reviewed as usual.</p>'+
   Object.keys(kinds).map(function(k){return '<label class="nf chk"><span>'+esc(kinds[k][0])+'</span><input type="checkbox" data-'+prefix+'-hazard="'+esc(k)+'"'+(r.kinds.includes(k)?' checked':'')+'></label>';}).join('')+
   '<label class="nf"><span>Ignore within this many miles of a leg’s start or end</span><input type="number" min="0" step="0.1" inputmode="decimal" data-'+prefix+'-end-miles value="'+esc(r.endMiles)+'"></label><p class="lead small keep">0 counts picked hazards anywhere. Otherwise one is ignored only if all of it stays that close to the start or end.</p>'+
   noAcHtml(TimeWindows.noAcRules(value),esc,prefix,car);
 }
 function noAcHtml(ac,esc,prefix,car){
  var broken=!!car&&!!root.ClimateMath&&!ClimateMath.acAvailable(car),name=car&&(car.nick||car.name)||'',at='data-'+prefix+'-noac';
  return '<div '+at+'><h4>No working A/C</h4><p class="lead small keep">Only for a vehicle whose A/C is broken or missing (Garage → Climate control). It changes nothing for one with working A/C.'+(car?' '+esc(name?name+(broken?' has no working A/C.':' has working A/C.'):broken?'Your vehicle has no working A/C.':'Your vehicle has working A/C.'):'')+'</p>'+
   '<label class="nf chk"><span>Cross out times when there’s no A/C</span><input type="checkbox" '+at+'-on'+(ac.on?' checked':'')+'></label>'+
   '<div '+at+'-more'+(ac.on?'':' hidden')+'><label class="nf"><span>When it feels hotter than (°F)</span><input type="number" min="50" max="120" step="1" inputmode="numeric" '+at+'-max value="'+(ac.maxF==null?'':ac.maxF)+'"></label>'+
   '<p class="lead small keep">Heat and humidity together, in the shade. In full sun it can feel up to 15°F hotter, and a closed car hotter still. Leave it empty for no limit.</p>'+
   '<label class="nf chk"><span>Wet weather (rain, storms, flooding)</span><input type="checkbox" '+at+'-kind="wet"'+(ac.kinds.includes('wet')?' checked':'')+'></label>'+
   '<label class="nf chk"><span>Fog</span><input type="checkbox" '+at+'-kind="fog"'+(ac.kinds.includes('fog')?' checked':'')+'></label>'+
   '<p class="lead small keep">Without A/C to dry the air, the windows can fog up in wet weather and fog.</p></div></div>';
 }
 function read(host,prefix){
  var at='[data-'+prefix+'-noac',max=host.querySelector(at+'-max]').value.trim();
  return TimeWindows.declineRules({version:1,kinds:Array.from(host.querySelectorAll('[data-'+prefix+'-hazard]:checked')).map(function(e){return e.getAttribute('data-'+prefix+'-hazard');}),endMiles:host.querySelector('[data-'+prefix+'-end-miles]').value,
   noAc:{on:host.querySelector(at+'-on]').checked,maxF:max===''?null:max,kinds:Array.from(host.querySelectorAll(at+'-kind]:checked')).map(function(e){return e.getAttribute('data-'+prefix+'-noac-kind');})}});
 }
 /** After a change: the details show only while the part is on, and the limit shows as it was kept. */
 function sync(host,prefix){var at='[data-'+prefix+'-noac',ac=TimeWindows.noAcRules(read(host,prefix));host.querySelector(at+'-more]').hidden=!ac.on;host.querySelector(at+'-max]').value=ac.maxF==null?'':ac.maxF;}
 root.HazardDecline={html:html,read:read,sync:sync};
})(window);
