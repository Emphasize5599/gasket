/* Automatic hazard decline: the setting's controls. Picked kinds cross departure times out on the Summary map
 * (TimeWindows.declinedHazards). S.hazardDecline = {version:1, kinds:[], endMiles:0}; the older setting that let hazards
 * through means the opposite and is never read here. */
(function(root){'use strict';
 function html(value,kinds,esc,prefix){var r=TimeWindows.declineRules(value);
  return '<p class="lead small keep">Pick hazards you don’t want to drive in. A departure time that meets one on a route starts crossed out on the Summary map. You can still look at it, see why, and restore it. Other hazards are reviewed as usual.</p>'+
   Object.keys(kinds).map(function(k){return '<label class="nf chk"><span>'+esc(kinds[k][0])+'</span><input type="checkbox" data-'+prefix+'-hazard="'+esc(k)+'"'+(r.kinds.includes(k)?' checked':'')+'></label>';}).join('')+
   '<label class="nf"><span>Ignore within this many miles of a leg’s start or end</span><input type="number" min="0" step="0.1" inputmode="decimal" data-'+prefix+'-end-miles value="'+esc(r.endMiles)+'"></label><p class="lead small keep">0 counts picked hazards anywhere. Otherwise one is ignored only if all of it stays that close to the start or end.</p>';
 }
 function read(host,prefix){return TimeWindows.declineRules({version:1,kinds:Array.from(host.querySelectorAll('[data-'+prefix+'-hazard]:checked')).map(function(e){return e.getAttribute('data-'+prefix+'-hazard');}),endMiles:host.querySelector('[data-'+prefix+'-end-miles]').value});}
 root.HazardDecline={html:html,read:read};
})(window);
