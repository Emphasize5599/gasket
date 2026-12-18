(function(root){
  'use strict';
  var A=root.__app,V=root.VehicleCompare,maps=[],tap=null,pendingRender=null,renderTimer=null,boundHosts=new WeakSet();
  function dispose(){clearTimeout(renderTimer);renderTimer=null;tap=null;pendingRender=null;maps.forEach(function(m){m.remove();});maps=[];}
  function flushTap(){clearTimeout(renderTimer);renderTimer=null;tap=null;var next=pendingRender;pendingRender=null;if(next&&next.el.isConnected)render(next.el,next.config);}
  function finishTap(e){if(!tap||e&&e.pointerId!=null&&e.pointerId!==tap.pointerId)return;if(e&&e.type==='pointerup'){tap.released=true;clearTimeout(renderTimer);renderTimer=setTimeout(flushTap,500);return;}flushTap();}
  root.addEventListener('pointerup',finishTap,true);root.addEventListener('pointercancel',finishTap,true);root.addEventListener('blur',function(){finishTap();});
  root.addEventListener('click',function(){if(tap&&tap.released)flushTap();});
  function bindTap(el){if(boundHosts.has(el))return;boundHosts.add(el);el.addEventListener('pointerdown',function(e){if(e.button===0&&e.target.closest('button,input,select'))tap={el:el,pointerId:e.pointerId};},true);}
  function duration(n){if(!Number.isFinite(n))return '—';if(n>0&&n<1)return '&lt;1 min';n=Math.round(n);return n>=60?Math.floor(n/60)+' h '+n%60+' min':n+' min';}
  function money(n){return Number.isFinite(n)?'$'+n.toFixed(2):'—';}
  function queueVehicle(car,queue){
    var jobs=queue.state.jobs.filter(function(j){return j.id.split('#')[0]===car.id;});
    var statuses=jobs.map(function(j){
      var plan=(queue.plans||[]).find(function(p){return p.id===j.id;});
      return '<div class="vc-queue-status"><small>'+A.esc((jobs.length>1&&plan&&plan.mode?plan.mode+': ':'')+j.status)+'</small>'+
        (j.error?'<details><summary>Planning details</summary><p>'+A.esc(j.error)+'</p></details>':'')+'</div>';
    }).join('');
    return '<div class="vc-queue-row"><label class="vc-queue-car"><input type="checkbox" data-vc-queue="'+A.esc(car.id)+'"'+(jobs.length?' checked':'')+(queue.state.running?' disabled':'')+'><span>'+A.esc(Garage.shortName(car))+'</span></label>'+
      (statuses||'')+'</div>';
  }
  /** 0.0.424: each card is a plan, with its own Trip planning box (priority, automatic buffer/detour, tolls). 0.0.433: the
   *  same car can be compared with the other priority (one extra plan); a card's ✕ takes it out of the comparison. */
  function planBox(c,row){
    var id=A.esc(row.id),off=c.locked()?' disabled':'',p=c.priority?c.priority(row.id):'cost',t=c.tolls?c.tolls(row.id):{},h='<div class="vc-plan" data-vc-plan-box="'+id+'"><h4>Trip planning</h4>';
    h+='<label class="nf vc-priority"><span>Priority</span><select data-vc-priority="'+id+'"'+off+'>'+c.priorityOptions(row.id)+'</select></label>';
    var req=c.autoRequired&&c.autoRequired(row.id);h+='<label class="nf chk"><span>Adjust buffer and detour automatically'+(req&&window.__app?__app.qBtn('Time-window planning always adjusts buffer and detour automatically.'):'')+'</span><input type="checkbox" data-vc-auto="'+id+'"'+(c.autoEnabled(row.id)?' checked':'')+(off||(req?' disabled':''))+'></label>';
    if(p==='time'&&c.setTolls){
      h+='<label class="nf chk"><span>I don’t mind paying tolls</span><input type="checkbox" data-vc-toll="allowPaid"'+(t.allowPaid?' checked':'')+off+'></label>';
      if(t.allowPaid){h+='<label class="nf chk"><span>Set a maximum toll</span><input type="checkbox" data-vc-toll="limited"'+(t.limited?' checked':'')+off+'></label>';
        if(t.limited)h+='<label class="nf"><span>Toll budget applies to</span><select data-vc-toll="scope"'+off+'><option value="leg"'+(t.scope!=='trip'?' selected':'')+'>Each leg</option><option value="trip"'+(t.scope==='trip'?' selected':'')+'>Whole trip / round trip total</option></select></label><label class="nf"><span>Maximum toll '+(t.scope==='trip'?'for the whole trip':'per leg')+' ($) <span class="req">*</span></span><input type="number" min="0" step="0.01" data-vc-toll="max" value="'+A.esc(t.max==null?'':t.max)+'"'+off+'></label>';}
    }
    var other=c.addMode&&c.otherPriority&&c.otherPriority(row.id);
    if(other)h+='<div class="vc-plan-actions"><button class="btn tonal sm" data-vc-mode-add="'+id+'"'+off+'>+ Also compare with '+A.esc(other)+' as the priority</button></div>';
    return h+'</div>';
  }
  function render(el,c){
    // Keep the pressed control alive until its click is delivered; background completion may redraw the menu.
    if(tap&&tap.el===el){pendingRender={el:el,config:c};return;}
    dispose();bindTap(el);
    if(c.restPending){el.innerHTML='<div class="card" id="vcRestPending"><h3>Finish rest departure times</h3><p>Your added rest stops still need departure times. Set them in Stops before comparing or planning vehicles.</p><button class="btn primary" data-vc-start>Go to Stops</button></div>';el.querySelector('[data-vc-start]').onclick=c.start;return;}
    var view=c.view,rows=V.sorted(c.rows(),view.sort),base=rows.find(function(x){return x.id===c.selected();}),complete=rows.filter(function(x){return x.metrics.ready&&Number.isFinite(x.metrics.cost);}).sort(function(a,b){return a.metrics.cost-b.metrics.cost;}),fast=rows.filter(function(x){return x.metrics.ready&&Number.isFinite(x.metrics.minutes);}).sort(function(a,b){return a.metrics.minutes-b.metrics.minutes;});
    var h='<div class="card vc-controls"><h3>Compare vehicles</h3><div class="seg" aria-label="Comparison summary"><button data-vc-scope="trip" class="'+(view.scope==='trip'?'on':'')+'">Whole trip</button><button data-vc-scope="leg" class="'+(view.scope==='leg'?'on':'')+'"'+(c.legs().length<2?' disabled':'')+'>Per leg</button></div>';
    if(view.scope==='leg')h+='<label>Leg<select id="vcLeg">'+c.legs().map(function(n,i){return '<option value="'+i+'"'+(i===view.leg?' selected':'')+'>'+A.esc(n)+'</option>';}).join('')+'</select></label>';
    h+='<label><span class="vc-lbl">Order by'+A.qBtn('Trip cost is energy consumed plus known tolls, not just purchases. Time includes driving, detours, setup and refueling/charging, without counting charging twice during a scheduled stay. Parking/session fees need a supported source. Missing prices or tolls are not $0.')+'</span><select id="vcSort"><option value="cost"'+(view.sort==='cost'?' selected':'')+'>Lowest estimated trip cost</option><option value="time"'+(view.sort==='time'?' selected':'')+'>Shortest travel time</option></select></label></div>';
    if(!rows.length)h+='<div class="card"><p>Plan a trip to compare your vehicles.</p><button class="btn primary" data-vc-start>Plan this trip</button></div>';
    var queue=c.queue&&c.queue(),qs=queue&&queue.state;
    if(queue){h+='<div class="card vc-batch"><h3 class="vc-batch-h">Vehicles to compare <small>Tick to add, then review setup</small></h3>'+queue.cars.map(function(car){return queueVehicle(car,queue);}).join('')+(qs.jobs.length>1?'<div class="field vc-batch-prices"><div class="lbl">Update prices first<small>On: prices older than your price-age settings are read again before each vehicle plans. Off: vehicles plan with the stations and prices already saved with this trip (they keep their original times); stations never searched are still found once. Tap ✕ during an update to skip the rest of it.</small></div><label class="switch"><input type="checkbox" id="vcBatchPrices"'+(queue.prices?' checked':'')+(qs.running?' disabled':'')+'><span></span></label></div>':'')+(qs.jobs.length>1?'<div class="vc-batch-estimate" id="vcBatchEstimate"><strong>'+A.esc(queue.estimate||'Estimating total time…')+'</strong><p class="lead small keep">Total planning time · includes discovery, price updates and optimization. Website checks can add time. Gasket will notify you when input is needed or results are ready; allow Android notifications.</p></div>':'')+(qs.running?'<p id="vcQueueTime" class="lead keep">Elapsed '+duration(queue.elapsed/60)+' · Preparing the next stage…</p>':'')+'</div>';}
    rows.forEach(function(row){
      var m=row.metrics,car=row.car,name=row.name||Garage.shortName(car),selected=row.id===c.selected(),src=root.CarPics&&CarPics.src(car);
      h+='<article class="card vc-card'+(selected?' selected':'')+'" data-vc-card="'+A.esc(row.id)+'"><div class="vc-title">'+(src?'<img class="vc-photo" src="'+A.esc(src)+'" alt="'+A.esc(name)+'">':'')+'<div><h3>'+A.esc(name)+'</h3><span class="vc-state">'+A.esc(row.status)+(selected?' · Selected':'')+'</span></div>'+(c.drop?'<button class="x vc-drop" data-vc-drop="'+A.esc(row.id)+'" aria-label="Remove '+A.esc(name)+' from the comparison"'+(c.locked()?' disabled':'')+'>✕</button>':'')+'</div>';
      if(m.ready&&complete.length===rows.length&&complete.length>1&&Math.abs(m.cost-complete[0].metrics.cost)<.005)h+='<span class="vc-badge">Lowest estimated cost</span>';
      if(m.ready&&fast.length===rows.length&&fast.length>1&&Math.abs(m.minutes-fast[0].metrics.minutes)<.5)h+='<span class="vc-badge">Shortest travel time</span>';
      h+='<div class="vc-main"><div><b>'+money(m.cost==null?m.energy:m.cost)+(m.cost==null&&Number.isFinite(m.energy)?' + ?':'')+'</b><span>'+(m.cost==null&&Number.isFinite(m.energy)?'energy cost · total unknown':'estimated '+(view.scope==='leg'?'leg':'trip')+' cost')+'</span></div><div><b>'+duration(m.minutes)+'</b><span>estimated time</span></div></div>';
      if(base&&base.id!==row.id&&m.ready&&base.metrics.ready){var ds=Number.isFinite(m.cost)&&Number.isFinite(base.metrics.cost)?m.cost-base.metrics.cost:null,dt=m.minutes-base.metrics.minutes;h+='<p class="vc-difference">'+(ds==null?'':money(Math.abs(ds))+(ds<-.005?' less':ds>.005?' more':' difference')+' · ')+(Number.isFinite(dt)?Math.abs(dt)<.5?'Same travel time':Math.abs(Math.round(dt))+' min '+(dt<0?'shorter':'longer'):'')+'</p>';}
      h+='<div class="vc-facts"><span>'+(Number.isFinite(m.miles)?Math.round(m.miles)+' mi':'Distance pending')+'</span><span>'+(m.stops==null?'Stops pending':m.stops+' stop'+(m.stops===1?'':'s'))+'</span><span>'+duration(m.service)+' '+(row.kind==='ev'?'charging':'refueling')+'</span></div>';
      if(row.message)h+='<p class="warn-line">'+A.esc(row.message)+'</p>';
      h+='<details data-vc-details="'+A.esc(row.id)+'"'+(view.open[row.id]?' open':'')+'><summary>Route, costs &amp; assumptions</summary><div class="vc-breakdown"><p>Energy used: '+money(m.energy)+' · Purchases: '+money(m.spend)+' · Tolls: '+money(m.tolls)+'</p><p>Driving '+duration(m.driving)+' · Detours '+duration(m.detour)+' · Setup '+duration(m.setup)+(m.rest?' · Rest stops '+duration(m.rest):'')+'</p><p class="lead small">Time spent at your destinations isn’t counted.</p>'+(m.overlap?'<p>'+duration(m.overlap)+' of destination charging fits your scheduled stay.</p>':'')+'<p>'+A.esc(row.hazardsText)+'</p><p class="lead small">'+(m.estimated?'Estimated energy prices. ':'')+'Charging/refueling times are estimates; queues and breaks are not predicted.</p></div>'+(row.session.model?'<div class="vc-map" data-vc-map="'+A.esc(row.id)+'" aria-label="Route and hazards for '+A.esc(name)+'"></div>':'')+'</details>';
      h+='<div class="vc-actions"><button class="btn tonal" data-vc-edit="'+A.esc(row.id)+'"'+(c.locked()?' disabled':'')+'>Edit vehicle</button><button class="btn tonal" data-vc-plan="'+A.esc(row.id)+'"'+(c.locked()?' disabled':'')+'>'+(row.reviewed?'Adjust trip':'Review setup')+'</button>'+(row.reviewed&&row.kind==='ev'&&row.session.result&&!row.session.result.plan.ok?'<button class="btn tonal" data-vc-recover="'+A.esc(row.id)+'"'+(c.locked()?' disabled':'')+'>Routes that would work</button>':'')+'<button class="btn primary" data-vc-use="'+A.esc(row.id)+'"'+(!row.canUse||c.locked()?' disabled':'')+'>Review this trip</button></div>'+planBox(c,row)+'</article>';
    });
    h+='<div class="card vc-add"><button class="btn primary" id="vcCompare"'+(c.locked()?' disabled':'')+'>Compare another vehicle</button><button class="btn tonal" id="vcAdd"'+(c.locked()?' disabled':'')+'>Add vehicle</button></div><div id="vcEditorHost" class="hidden"></div>';
    el.innerHTML=h;el.querySelectorAll('[data-vc-scope]').forEach(function(b){b.onclick=function(){view.scope=b.dataset.vcScope;c.redraw();};});
    if(el.querySelector('#vcLeg'))el.querySelector('#vcLeg').onchange=function(){view.leg=+this.value;c.redraw();};el.querySelector('#vcSort').onchange=function(){view.sort=this.value;c.redraw();};
    ['edit','plan','recover','use'].forEach(function(action){el.querySelectorAll('[data-vc-'+action+']').forEach(function(b){b.onclick=function(){c[action](b.getAttribute('data-vc-'+action));};});});
    el.querySelectorAll('[data-vc-auto]').forEach(function(s){s.onchange=function(){c.setAuto(s.dataset.vcAuto,s.checked);};});
    el.querySelectorAll('[data-vc-priority]').forEach(function(s){s.onchange=function(){c.setPriority(s.dataset.vcPriority,s.value);};});
    el.querySelectorAll('[data-vc-plan-box]').forEach(function(box){var id=box.dataset.vcPlanBox;box.querySelectorAll('[data-vc-toll]').forEach(function(inp){inp.onchange=function(){var t=Object.assign({},c.tolls(id));box.querySelectorAll('[data-vc-toll]').forEach(function(x){var k=x.dataset.vcToll;t[k]=x.type==='checkbox'?x.checked:x.value;});c.setTolls(id,t);c.redraw();};});});
    el.querySelectorAll('[data-vc-mode-add]').forEach(function(b){b.onclick=function(){c.addMode(b.dataset.vcModeAdd);};});
    el.querySelectorAll('[data-vc-drop]').forEach(function(b){b.onclick=function(){c.drop(b.dataset.vcDrop);};});
    el.querySelector('#vcCompare').onclick=c.pick;el.querySelector('#vcAdd').onclick=c.add;if(el.querySelector('[data-vc-start]'))el.querySelector('[data-vc-start]').onclick=c.start;
    if(queue)el.querySelectorAll('[data-vc-queue]').forEach(function(b){b.onchange=function(){queue.select(b.dataset.vcQueue,b.checked);};});var bp=el.querySelector('#vcBatchPrices');if(queue&&bp&&queue.setPrices)bp.onchange=function(){queue.setPrices(bp.checked);};
    el.querySelectorAll('[data-vc-details]').forEach(function(d){function draw(){view.open[d.dataset.vcDetails]=d.open;if(!d.open||d._mapDrawn)return;d._mapDrawn=true;var row=rows.find(function(x){return x.id===d.dataset.vcDetails;}),host=d.querySelector('.vc-map');if(!host||!row)return;
      var model=row.session.model,ends=model.legEnds&&model.legEnds.length?model.legEnds:[model.totalMi],leg=Math.min(view.leg,ends.length-1),from=view.scope==='leg'&&leg?ends[leg-1]:0,to=view.scope==='leg'?ends[leg]:model.totalMi,points=[];for(var mi=from;mi<to;mi+=Math.max(.2,(to-from)/800)){var pt=model.pointAt(mi);points.push([pt.lat,pt.lng]);}var end=model.pointAt(to);points.push([end.lat,end.lng]);if(points.length<2)return;
      var map=L.map(host,{zoomControl:false,scrollWheelZoom:false,tap:false});maps.push(map);map.attributionControl.setPrefix(false);(root.GSnap?GSnap.base(map,L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{className:'osm-tiles',maxZoom:19,attribution:'© OpenStreetMap'})):L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{className:'osm-tiles',maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map));L.polyline(points,{color:'#4285f4',weight:5,interactive:false}).addTo(map);
      (row.session.hazards||[]).forEach(function(x){var a=Math.max(from,x.fromMi),b=Math.min(to,x.toMi),ps=[];if(b<a)return;for(var m=a;m<=b;m+=Math.max(.2,(b-a)/100)){var p=model.pointAt(m);ps.push([p.lat,p.lng]);}if(ps.length>1)L.polyline(ps,{color:RouteWx.COLORS[x.kind]||'#e9b047',weight:6,interactive:false}).addTo(map);});map.fitBounds(L.latLngBounds(points),{padding:[12,12]});}
      d.addEventListener('toggle',draw);if(d.open)draw();});
  }
  root.VehicleCompareUI={render:render,dispose:dispose};
})(window);
