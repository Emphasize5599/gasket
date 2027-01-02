/* Gasket — trip planner screens. Import a Google Maps route, find priced stations along it,
 * pick the stops that actually save money, and send the route (with stops) back to Google Maps. */
(function () {
  'use strict';
  var A = window.__app, T = window.Trip, P = A.P, S = A.S, N = A.N, map = A.map, $ = A.$;
  var esc = A.esc, priceHtml = A.priceHtml;

  // ---------- persistent inputs ----------
  S.trip = Object.assign({ link: '', from: '', to: '', milesLeft: '', bufferMi: 40, bufferFloor: 10, fillUp: false, minSave: 1,
    arrive: 'buffer', topUpMi: 20, returnTrip: false, tankPrice: '', maxDetourMin: 10, altCompare: false, altMinSave: 5,
    avoid: { tolls: false, highways: false, ferries: false } }, S.trip || {});
  ['linkSliders','slowMode','maxUnder','timeValue','leaveFrom'].forEach(function(k){delete S.trip[k];});
  // Owner (0.0.625): the optional top-up near the destination looks 20 mi out by default (was 1 mi). Every trip from
  // before (settings and saved trips) moves to 20 once; topUpMi20 marks it, so a distance you set later stays.
  function topUpDefault(t){if(t&&t.topUpMi20!==true){t.topUpMi=20;t.topUpMi20=true;return true;}return false;}
  topUpDefault(S.trip);
  // Per-trip preferences (tripprefs.js): S.tripDefaults is your default template. Outside a trip S has a copy of its settings,
  // and nothing but your own change goes back into it. The first run makes it from what S has; later starts put its settings
  // back (the app may have been closed with a trip open) and keep the vehicle you picked last.
  if(window.TripPrefs){if(S.tripDefaults&&S.tripDefaults.version)defaultsKeepCar();else S.tripDefaults=TripPrefs.read(S);TripPrefs.upgrade(S);window.__tripPrefsReady=true;}
  // window.__tripPrefsHeld: a trip owns S until closeTrip puts the defaults back.
  function holdDefaults(){if(!window.TripPrefs||window.__tripPrefsHeld)return;window.__tripPrefsHeld=true;}
  function releaseDefaults(){if(!window.TripPrefs||!window.__tripPrefsHeld)return;window.__tripPrefsHeld=false;if(S.tripDefaults)defaultsKeepCar();}
  // Your settings come back, but the vehicle stays the one picked last (0.0.629): the Garage lives only in the trip
  // planner, so putting the car back too meant a car picked there could never become yours. Saved trips still reopen
  // with their own vehicle.
  function defaultsKeepCar(){var car=S.carId;TripPrefs.apply(S,S.tripDefaults);if((S.cars||[]).some(function(c){return c.id===car;}))S.carId=car;}
  // Leaving a saved trip (close, or opening another one) keeps its settings and vehicle as they are now (0.0.629): a change
  // with no new plan (another vehicle picked, a setting changed) saved nothing, so the trip reopened on the last planned car.
  // A trip with no route yet is still a trip: what changed there stays with it and is dropped when you leave it unsaved
  // (owner, 0.0.630: "Keep with the trip"; your defaults change only in Settings → Trip defaults). The Garage car you
  // picked last stays your car (defaultsKeepCar). The trip you leave is kept in memory too, for Continue.
  var parkedPrefs=null;
  // A search left running in the background keeps planning with this trip's settings: your defaults come back when it
  // ends (Settings, refresh and other trips are locked meanwhile). 0.0.629 put them back at once, so a cancelled
  // background search no longer matched the plan it should keep (background-search, 0.0.629 CI).
  var releaseAfterJob=false;
  function releaseIfIdle(){if(!releaseAfterJob||busy)return;releaseAfterJob=false;if(!$('trip').classList.contains('hidden'))return;keepTripPrefs();releaseDefaults();A.save();}
  // A search that finishes after you closed the trip saves it while S holds your defaults: it saves the trip's own.
  function tripPrefsNow(){return !window.__tripPrefsHeld&&parkedPrefs&&parkedPrefs.route===route?parkedPrefs.prefs:TripPrefs.read(S);}
  function keepTripPrefs(){if(!window.TripPrefs||!window.__tripPrefsHeld||queueWorking||queueSwitching)return;
    if(!route){parkedPrefs=null;return;}
    parkedPrefs={route:route,prefs:TripPrefs.read(S)};if(!route.histId)return;
    var o=A.KV.get('trips','trip|'+route.histId);if(!o||!o.v)return;o.v.prefs=parkedPrefs.prefs;A.KV.put('trips','trip|'+route.histId,o.v);}
  /** A trip's own preferences: a saved trip's snapshot, else (saved before 0.0.627) your defaults with the trip's car. */
  function savedPrefs(v){if(v&&v.prefs&&v.prefs.version)return v.prefs;var d=TripPrefs.prefsFor(S,S.tripTemplateId);return Object.assign(d,{carId:v&&v.ownerVehicle||d.carId});}
  // Consent is session state, never a global default or inferred from a matching route link.
  Object.defineProperty(S.trip,'routeChoices',{value:{},writable:true,configurable:true,enumerable:false});

  // ---------- native calls as promises ----------
  var nid = 900000, waiting = {};
  window.onNativeResult = function (id, res) { var f = waiting[id]; if (f) { delete waiting[id]; try { f(res); } catch (e) { if (window.FLog) FLog.error('app', 'Native reply handler failed: ' + (e && e.message), String(e && e.stack || '').slice(0, 1500)); setTimeout(function () { throw e; }, 0); } } };
  function call(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    return new Promise(function (resolve) {
      var id = ++nid, timer;
      waiting[id] = function (res) { clearTimeout(timer); resolve(res); };
      // A native WebView can fail before its page reader starts. Bound Tire Rack calls here too, and remove the waiter.
      var discovery=fn==='siteRead'&&/^gasweb(?:[2-9]|[1-4]\d|50)?$/.test(args[0])&&/"mode"\s*:\s*"discover"/.test(args[1]||'');
      var timeout = fn === 'siteRead' && args[0] === 'tirerack' ? 80000 : fn === 'siteRead' && /^gasweb(?:[2-9]|[1-4]\d|50)?$/.test(args[0]) ? (discovery?215000:45000) : fn === 'siteRead' && /^(walmart|murphy)$/.test(args[0]) ? 95000 : fn === 'fetchJson' && /^https:\/\/overpass-api\.de\//.test(args[0] || '') ? 80000 : 0;
      if (fn === 'aiGenerate') timeout = 610000;   // native ends a run itself (GPU 120 s, CPU 600 s) and the GPU can fall back to the CPU mid-request
      if(fn==='siteRead'&&/^brave(?:feature[1-3])?$/.test(args[0]))timeout=160000;if(fn==='siteRead'&&args[0]==='tesla')timeout=100000;if(fn==='siteRead'&&args[0]==='chargepoint')timeout=40000;if(fn==='siteRead'&&args[0]==='xom')timeout=95000;if(fn==='fetchFrancis')timeout=45000;
      if(fn==='siteShow'&&args[0]==='brave')timeout=195000;
      if(fn==='fetchEvGuest')timeout=120000;if(fn==='evGuestConfig')timeout=15000;
      if(fn==='fetchJson'&&/^https:\/\/www\.recreation\.gov\//.test(args[0]||''))timeout=33000;
      if (fn === 'aiCommand') timeout = 15000;
      if (fn === 'visualSnapshot') timeout = 5000;
      if (fn === 'fetchHere' || fn === 'fetchGoogleTraffic') timeout = 45000;
      if (fn === 'restImagery') timeout = 30000;
      if (fn === 'restWeatherRequest') timeout = 40000;
      if (fn === 'epaArchive' || fn === 'epaListDownload') timeout = 150000;   // reading the saved EPA list the first time; downloading it (~2 MB)
      if (fn === 'siteRead' && args[0] === 'traffic') timeout = 60000;if(fn==='siteRead'&&args[0]==='restmaps')timeout=40000;if(fn==='siteRead'&&args[0]==='campendium')timeout=65000;
      if (fn === 'tripQueue') timeout = 15000;
      if (timeout) timer = setTimeout(function () {
        if (fn === 'aiGenerate') try { N.aiCommand(++nid, 'cancelAdvice'); } catch (e) { }
        window.onNativeResult(id, { error: (/^ai/.test(fn) ? 'Local AI' : fn === 'fetchHere' ? 'HERE' : args[0] === 'tirerack' ? 'Tire Rack' : args[0] === 'brave' ? 'Brave' : 'Keyless') + ' lookup timed out', code: 'timeout' });
      }, timeout);
      try { N[fn].apply(N, [id].concat(args)); }
      catch (e) { window.onNativeResult(id, { error: String(e && e.message || e), code: 'bridge' }); }
    });
  }
  var progH = {};
  window.onNativeProgress = function (id, done, total) { var f = progH[id]; if (f) f(done, total); };
  window.onSiteProgress = function (key, id, done, total) { var f = progH[key + ':' + id]; if (f) f(done, total); };
  /** like call(), with a progress callback (done, total) */
  function callP(onProg, fn) {
    var args = Array.prototype.slice.call(arguments, 2);
    return new Promise(function (resolve) {
      var id = ++nid; waiting[id] = function (r) { delete progH[id]; resolve(r); }; progH[id] = onProg;
      N[fn].apply(N, [id].concat(args));
    });
  }
  var LG = window.FLog || { error: function () {}, warn: function () {}, info: function () {}, debug: function () {}, trace: function () {} };
  if(window.PlannedTrip)PlannedTrip.onTooLarge=function(d){LG.warn("history","Completed plan too large to save; it will be rebuilt when the trip opens",d);};
  var trafficRefreshing=false,trafficRefreshError='',trafficRecoveryPending=null,trafficRecoverySignal=0,trafficRecoveryAt=0,trafficRecoveryAttempts=new WeakMap();
  function trafficJourneySeconds(){if(!route||!rawRoute)return 0;var key=JSON.stringify([!!S.trip.returnTrip,route.stops.filter(function(p){return !p.rest&&!p.ret;}).map(function(p){return [p.lat,p.lng,p.address||p.label||''];})]),held=S.trip.trafficJourney;if(held&&held.key===key&&held.seconds>0)return held.seconds;var seconds=TrafficPolicy.journey(T.buildRoute(rawRoute,carModel()),route.stops,!!S.trip.returnTrip);S.trip.trafficJourney={key:key,seconds:seconds};A.save();return seconds;}
  var traffic=window.TrafficFlow&&TrafficFlow.init(A,call,{journeySeconds:trafficJourneySeconds,timezoneFetch:timezoneFetch,restForecastChanged:function(){if(restUI)restUI.forecastModeChanged();},
    snapshot:function(){
      if(!rawRoute||!model||busy)return null;
      var depart=departAt().getTime(),ends=model.legEnds||[],manual=!!S.trip.returnTrip&&!backAuto(),wait=trafficWait(model);
      if(S.trip.returnTrip&&ends.length<2)return null;
      if(manual&&!wait)wait={d:ends[ends.length-2],at:depart+model.timeTo(ends[ends.length-2])*1000+2*3600000};
      return {key:[S.carId,rawRoute.polyline,S.trip.depart,S.trip.departNow,S.trip.avoid,S.trip.backAt,S.trip.returnTrip,backAuto()],model:T.buildRoute(rawRoute,carModel()),depart:depart,stops:trafficStops(result&&result.plan,result&&result.opts),waitAt:wait,manualReturn:manual};
    },
    invalidate:trafficInvalidate,
    available:function(){trafficRecoverySignal++;trafficRecoveryAt=Date.now();scheduleTrafficRecovery();},
    accept:function(value,back){if(back)S.trip.backAt=back;S.trip.depart=value;S.trip.departNow=false;S.trip.trafficForecast=true;trafficInvalidate();}
  });
  async function restChargerInventory(m,plugs,corridor,types,notice){
    var pool=choicePool&&choicePool.kind==='ev'?choicePool:null;
    var stored=pool?(pool.official||[]).concat((pool.google||[]).flatMap(function(rows){return Array.isArray(rows)?rows:rows.list||[];})):[];
    var found=[];
    try{found=await AltFuel.alongRoute(m,'ev',plugs,corridor,null,types);}
    catch(e){found=e.stations||[];notice.push('Charger coverage is incomplete. '+e.message);}
    var candidates=stored.concat(found),ids=new Set(candidates.map(function(st){return st.id;}));
    var saved=window.StationStore?StationStore.routeRows([m],T,corridor,'ev',StationStore.priceScope(Garage.car())).filter(function(st){return ids.has(st.id);}):[];
    return mergeRouteStations(saved.concat(candidates)).filter(function(st){return !stationHidden(st);});
  }
  var restForecastVersion=0;
  var restWeather=RestWeather.create({get:function(k,ttl){var r=A.KV.get('wx',k,ttl);return r&&r.v;},put:function(k,v){A.KV.put('wx',k,v);},fetch:wxGet,country:function(p){return window.Limits&&Limits.stateAt(p.lat,p.lng)?'US':'';},request:function(provider,p,key){return call('restWeatherRequest',JSON.stringify({provider:provider,lat:p.lat,lng:p.lng,key:key||''}));}});
  var restWeatherUI=RestWeatherUI.init(A,{load:restWeather.load});
  window.addEventListener('cacheclear',function(){restWeather.clear();});
  var siteViews=window.SiteViews&&SiteViews.create(A,{call:call});   // pictures and links shared by rest stops and station scouting
  var restUI=window.RestUI&&RestUI.init(A,{views:siteViews,hoursOn:function(){return !!(hoursUI&&hoursUI.on());},
    dormant:function(){return savedPlanCurrent()&&!savedRestBrowsing;},activate:function(){savedRestBrowsing=true;},trafficEnabled:function(){return !!(traffic&&traffic.enabled()&&(!savedPlanCurrent()||savedRestBrowsing));},addDraft:restAddDraft,setTime:restSetTime,timingSaved:navRender,commit:restCommit,departLate:function(){var e=departWindowPassed();return e?{at:e,note:departWindowNote(e)}:null;},tolerance:function(d){return restTolerance(d);},trafficSegments:function(){return restSegments();},restTraffic:function(){return restTrafficCfg();},setRestTraffic:function(c){S.trip.restTraffic=Object.assign({},c,{sig:restSegSig()});A.save();},
    weather:function(stay){restWeatherUI.open(stay);},
    prepareForecasts:function(){if(!S.trip.trafficForecast&&(S.googleTraffic!==false||S.hereTraffic===true&&S.hereKey)){S.trip.trafficForecast=true;A.save();}},
    waitForPlan:restPrepareTiming,call:call,timezoneFetch:timezoneFetch,snapshot:restSnapshot,
    restChargers:async function(s,sites,filter){
      var car=Garage.car(),plugs=AltFuel.compatiblePlugs(car,Garage.plugs(car)),radiusMi=filter.radius/1609.344;
      var widest=sites.reduce(function(max,row){return Math.max(max,row.offset||0);},0)+radiusMi;
      var corridor=Math.min(20,Math.max(1,Math.ceil(widest))),notice=[];
      if(widest>20)notice.push('Charger discovery covers up to 20 miles from the route.');
      var stations=await restChargerInventory(s.model,plugs,corridor,filter.types,notice);
      var matches=RestPlaces.matchChargers(sites,stations,filter.radius,function(st){
        var charge=AltFuel.charging(st,car,filter.types,plugs);
        return charge&&(filter.allowComplimentary||!ChargerData.potentiallyComplimentary(st,charge.stationKw))?charge:null;
      });
      notice.push(matches.length?'Nearby charger matches are based on coordinates. Check driving access and parking before planning to charge.':'No compatible nearby chargers matched the rest stops found.');
      return {sites:matches,notice:notice.join(' ')};
    },
    chargerRestSites:async function(s,group,types){
      var car=Garage.car(),plugs=AltFuel.compatiblePlugs(car,Garage.plugs(car)),ends=s.model.legEnds;
      var from=group.from?ends[group.from-1]:0,to=ends[group.to],part=Traffic.slice(s.model,from,to),notice=[];
      var corridor=Math.min(20,Math.max(1,Math.ceil(s.maxDetourMin*130/120)));
      var stations=await restChargerInventory(part,plugs,corridor,types,notice);
      var selected=new Set(s.route.stops.filter(function(p){return p.rest&&p.rest.site;}).map(function(p){return p.rest.site.id;}));
      var rows=[];
      stations.forEach(function(st){
        if(st.status!=='E'||st.restricted||!Number.isFinite(st.lat)||!Number.isFinite(st.lng))return;
        var id='charger-rest:'+st.id;if(selected.has(id))return;
        var charge=AltFuel.charging(st,car,types,plugs);if(!charge||!types.allowComplimentary&&ChargerData.potentiallyComplimentary(st,charge.stationKw))return;
        var projection=T.project(part,st);
        if(projection.offset>corridor||projection.along<=.001||projection.along>=part.totalMi-.001)return;
        var d=from+projection.along,leg=ends.findIndex(function(end){return d<=end;});
        if(leg<0||d-(leg?ends[leg-1]:0)<=.001||ends[leg]-d<=.001)return;
        var site={id:id,name:st.name,lat:st.lat,lng:st.lng,kind:'charging_station',source:st.source||'Charger inventory',sourceUrl:st.sourceUrl||'',hours:st.hours||null,permission:'unknown',amenities:{},restChargeLevel:charge.level,restChargeKw:charge.stationKw,restChargeEstimated:charge.estimated,restChargeTariff:{country:st.country,source:st.source,pricing:st.pricing,pricingSource:st.pricingSource,pricingUpdated:st.pricingUpdated,netPrice:st.netPrice,tariffV2:st.tariffV2}};
        rows.push({site:site,d:d,leg:leg,offset:projection.offset});
      });
      return {sites:rows,notice:notice.join(' ')};
    },
    recommendationRoad:function(i){var raw=hzAlts(i)[hzSel(i)];return raw?JSON.stringify([raw.polyline&&raw.polyline.encodedPolyline,raw.duration,raw.distanceMeters]):null;},
    arrival:restUIArrival,forecastTtl:function(){return TrafficPolicy.resolve(S.trip.trafficPreset,trafficJourneySeconds()).ttl;},departure:function(i){var clock=restClockState(),row=clock&&clock.schedule&&clock.schedule[i];return row&&Number.isFinite(row.depart)?row.depart:hzDepart(i);},forecastContext:restForecastContext,
    arrivalDeadline:function(i){
      if(!windows||!windows.enabled())return Infinity;
      var arrivals=windows.arrivals(),anchors=restDepartureAnchors(),ends=model.legEnds,at=restUIArrival(ends[i]),deadline=Infinity;
      for(var j=i;j<ends.length;j++){
       var bound=arrivals[j],anchor=anchors[j+1],elapsed=j===i?0:restUIArrival(ends[j])-at;
       if(bound&&Number.isFinite(bound.end))deadline=Math.min(deadline,bound.end-elapsed);
       if(Number.isFinite(anchor)){deadline=Math.min(deadline,anchor-elapsed);break;}
      }
      return deadline;
    },
    prefetchNightTraffic:async function(s,i,depart,rests,valid){
      var clock=restClockState(),from=i?s.model.legEnds[i-1]:0,to=s.model.legEnds[i];
      var base=T.buildRoute(rawRoute,carModel()),part=Traffic.slice(base,from,to);
      var stops=trafficStops(clock&&clock.plan,clock&&clock.opts).filter(function(st){return st.d>from&&st.d<to;}).map(function(st){return {d:st.d-from,seconds:st.seconds};});
      var waits=rests.map(function(r){return {d:r.d-from,at:r.at};});
      var profile=await traffic.forecast(part,depart,{stops:stops,waits:waits,valid:valid});
      return profile.coverage>=.999999;
    },
    arrivalBounds:function(){if(!windows||!windows.enabled())return null;var a=windows.arrivals();return a[a.length-1]||null;},
    accessStats:function(){return traffic&&traffic.accessStats?traffic.accessStats():{};},
    prepareAccessCache:function(){return traffic&&traffic.warmAccess?traffic.warmAccess():Promise.resolve();},
    cachedAccess:function(site,d){if(!traffic||!traffic.cachedBetween)return null;var point=model.pointAt(d),out=traffic.cachedBetween(point,site);if(!out)return null;if(RestAccess.returnTooLong(out.seconds,T.hav(point,site),RestSettings.limit(A))){var e=Error('Road access exceeds your rest-stop extra driving limit (outbound route and minimum return).');e.code='rest_detour_limit';throw e;}var back=traffic.cachedBetween(site,point);if(!back)return null;if((out.seconds+back.seconds)/60>RestSettings.limit(A)){var e=Error('Road access exceeds your rest-stop extra driving limit.');e.code='rest_detour_limit';throw e;}return {outSeconds:out.seconds,backSeconds:back.seconds,outPts:out.pts,backPts:back.pts,outMeters:out.meters,backMeters:back.meters,observedAt:Math.min(out.cachedAt,back.cachedAt)};},
    access:async function(site,d,t,valid){if(!S.trip.trafficForecast&&(S.googleTraffic!==false||S.hereTraffic===true&&S.hereKey)){S.trip.trafficForecast=true;A.save();}var point=model.pointAt(d),out,back;if(!traffic||!traffic.enabled()){// no traffic provider allowed: estimate the side trip (road ≈ 1.4 × straight line at 30 mph) so rest stops can still be added; adding one routes its legs for real
      var miles=T.hav(point,site)*1.4+.2,sec=miles/30*3600;out={seconds:sec,meters:miles*1609.344,pts:null};back={seconds:sec,meters:miles*1609.344,pts:null};}else{out=await traffic.between(point,site,t,valid);if(RestAccess.returnTooLong(out.seconds,T.hav(point,site),RestSettings.limit(A))){var early=Error('Road access exceeds your rest-stop extra driving limit (outbound route and minimum return).');early.code='rest_detour_limit';throw early;}back=await traffic.between(site,point,t+out.seconds*1000,valid);}if((out.seconds+back.seconds)/60>RestSettings.limit(A)){var e=Error('Road access exceeds your rest-stop extra driving limit. Adjust it in Settings → Rest stops or choose a closer site.');e.code='rest_detour_limit';throw e;}return {outSeconds:out.seconds,backSeconds:back.seconds,outPts:out.pts,backPts:back.pts,outMeters:out.meters,backMeters:back.meters};},
    // 0.0.347: a rest's departure is compared over the rest of its own leg only (to the next destination or rest).
    horizon:function(d){return restHorizon(d);},
    timingMap:restTimingMap,
    forecast:async function(d,t,valid,shared,restSite,extra){
      var road=restRoadTiming(d,shared||{}),hz=road.horizon;
      var p=await readRestRoad(road.model,t,Object.assign({},road.options,{valid:valid,retryPartial:!!(extra&&extra.retryPartial)}));
      if(windows&&windows.enabled()){var arrivals=windows.arrivals();(model.legEnds||[]).forEach(function(end,i){if(end<=d||end>hz.to+.001)return;var leg=p.legs.find(function(l){return Math.abs(l.to-(end-d))<.001;});if(!leg)throw Error('A destination arrival could not be checked');var at=leg.arrival||(leg.departure||leg.depart)+leg.seconds*1000;var moreRests=restUI&&restUI.laterNight(restSnapshot(),i,t,at,restSite);if(arrivals[i]&&(!moreRests&&at<arrivals[i].start||at>arrivals[i].end))throw Error('This departure misses a destination time window');var stop=route.stops[i+1],chosen=(S.trip.legDepartures||[])[i+1];if(stop&&!stop.rest&&Number.isFinite(chosen)&&at>chosen+1000)throw Error('This departure misses the time window for your original later-leg departure');});}p.horizon=hz;return p;
    },
    confirm:async function(index){var p=route&&route.stops[index];if(!p||!p.rest||busy||queueWorking)return;var ok=await A.confirmDel({always:true,title:'Confirm parking permission?',body:p.label+': confirm this vehicle is allowed for the selected date and duration.',action:'I confirmed permission'});if(ok){p.rest.permissionCar=S.carId;p.rest.permissionAt=Date.now();p.rest.confirmedProfile=VehicleCompare.profile(Garage.car());p.rest=RestPlaces.acknowledge(p.rest,S.carId,p.rest.confirmedProfile,Date.now());A.save();trafficInvalidate();}},
    remove:async function(index){var p=route&&route.stops[index];if(!p||!p.rest||busy||queueWorking)return;if(!await A.confirmDel({title:'Remove rest stop?',body:p.label,action:'Remove stop'}))return;try{await restRemoveDraft(index);}catch(e){A.toast(e.message);}}
  });
  function restRoadTiming(d,shared){
    if(shared.raw!==rawRoute||shared.model!==model){
      shared.raw=rawRoute;shared.model=model;shared.base=T.buildRoute(rawRoute,carModel());shared.parts=new Map();
    }
    var hz=restHorizon(d),partKey=d+'|'+hz.to,m=shared.parts.get(partKey);
    if(!m){
      m=Traffic.slice(shared.base,d,Math.min(shared.base.totalMi,hz.to));
      m.legEnds=(model.legEnds||[model.totalMi]).filter(function(x){return x>d&&x<hz.to-.001;}).map(function(x){return x-d;}).concat([m.totalMi]);
      shared.parts.set(partKey,m);
    }
    var clock=restClockState(),wait=trafficWait(model);
    var stops=trafficStops(clock&&clock.plan,clock&&clock.opts).filter(function(x){return x.d>d&&x.d<hz.to-.001;}).map(function(x){return {d:x.d-d,seconds:x.seconds};});
    var waits=restClockWaits(model).filter(function(w){return w.d>d&&w.d<hz.to-.001;}).map(function(w){return {d:w.d-d,at:w.at};});
    return {model:m,horizon:hz,options:{stops:stops,waits:waits,waitAt:wait&&wait.d>d&&wait.d<hz.to-.001?{d:wait.d-d,at:wait.at}:null,avoid:S.trip.avoid}};
  }
  function restTimingMap(el,index,shared){
    var owner=route,g=TripStops.group(owner,index-1),ends=model.legEnds,d=ends[index-1];
    if(!g)return null;
    var from=g.from?ends[g.from-1]:0,to=ends[g.to];
    if(!(to>from))return null;
    var road=restRoadTiming(d,shared),leg=Traffic.slice(model,from,to),clock=restClockState(),row=clock&&clock.schedule&&clock.schedule[g.from];
    var rests=owner.stops.slice(g.start+1,g.end).map(function(point,i){
      var at=g.start+1+i;
      return {mi:ends[at-1]-from,name:stopName(point),editing:at===index,rest:point.rest};
    });
    var times=trafficStops(clock&&clock.plan,clock&&clock.opts).filter(function(st){
      return st.d>from&&st.d<to&&!rests.some(function(rest){return Math.abs(rest.mi-(st.d-from))<.001;});
    }).map(function(st){return {mi:st.d-from,min:st.seconds/60};}).concat(rests).sort(function(a,b){return a.mi-b.mi;});
    var first=row&&Number.isFinite(row.depart)?row.depart:hzDepart(g.from);
    var map=hazardMap(el,[{name:stopName(owner.stops[g.start])+' → '+stopName(owner.stops[g.end]),model:leg,rests:rests}]);
    map.read=async function(depart,valid){
      var p=traffic&&traffic.cachedForecast(road.model,depart,road.options),offset=d-from;
      var m=p?Traffic.overlay(leg,{rows:p.rows.map(function(r){return Object.assign({},r,{from:r.from+offset,to:r.to+offset});})}):leg;
      var start=first,wait=0,stops=times.map(function(stop){
        var minutes=stop.min;
        if(stop.rest){
          var r=stop.rest,arrive=start+m.timeTo(stop.mi)*1000+wait*60000;
          if(stop.editing){
            // If the approach estimate runs late, keep the chosen departure as the anchor.
            if(arrive>depart){start-=arrive-depart;arrive=depart;}
            minutes=(depart-arrive)/60000;
          }else{
            var rest=+r.minimumRest||0,charge=+r.chargeMinutes||0,minimum=r.overlap===false?rest+charge:Math.max(rest,charge);
            minutes=Math.max(minimum,((r.leaveAt||0)-arrive)/60000);
          }
        }
        wait+=minutes;
        return {mi:stop.mi,min:minutes};
      });
      var reading=await windowRead({depart:start,model:m,actual:true},stops,{
        valid:function(){return route===owner&&valid();},geometryModel:leg,preview:true
      });
      return Object.assign(reading,{normalRoadTimes:!p});
    };
    return map;
  }
  var restRoadKeys=new WeakMap(),restRoadForecasts=new Map();
  async function readRestRoad(m,t,opts){
    if(opts.valid&&!opts.valid())throw Error('Traffic lookup cancelled');
    var shape=restRoadKeys.get(m);
    if(!shape){
      // Route geometry plus the normal time profile define the section analysis.
      var identity=JSON.stringify([T.encodePolyline(m.pts),m.totalMi,m.durationSec,m.legEnds,m.segs.map(function(s){return [s.from,s.to,s.t0,s.t1];})]);
      shape={key:GoogleTraffic.hash(identity),identity:identity};
      restRoadKeys.set(m,shape);
    }
    var round=function(d){return Math.round(d*1e6);};
    var key=JSON.stringify([shape.key,t,S.googleTraffic,S.hereTraffic,S.trip.trafficPreset,!!S.hereKey,opts.avoid,
      opts.stops.map(function(st){return [round(st.d),st.seconds];}),opts.waits,opts.waitAt]),held=restRoadForecasts.get(key);
    if(!opts.retryPartial&&held&&held.identity===shape.identity&&traffic.enabled()&&traffic.freshForecast(held.profile,m))return Object.assign({},held.profile);
    var p=await traffic.forecast(m,t,opts);
    if(p.coverage>=.999999&&Number.isFinite(p.at)){
      restRoadForecasts.set(key,{identity:shape.identity,profile:{at:p.at,seconds:p.seconds,baseSeconds:p.baseSeconds,coverage:p.coverage,arrival:p.arrival,legs:p.legs.map(function(l){return {to:l.to,arrival:l.arrival,departure:l.departure,depart:l.depart,seconds:l.seconds};})}});
      if(restRoadForecasts.size>12000)restRoadForecasts.delete(restRoadForecasts.keys().next().value);
    }
    return p;
  }
  function restSnapshot(){return model&&route&&!busy&&!queueWorking&&document.body.classList.contains('trip-on')?{model:result&&result.opts&&result.opts.model||model,route:route,depart:departAt().getTime(),rollingDepart:!futureDepart(),kind:KIND(),maxDetourMin:RestSettings.limit(A)}:null;}
  var savedRestBrowsing=false,savedAdjustments=false;
  var restGeneration=0,restPlanPromise=null,restSession=null,restDraft=null,restSaveTimer=null;
  function restRows(){return route?(route.stops||[]).map(function(p,i){return p.rest?{index:i,point:p,rest:p.rest}:null;}).filter(Boolean):[];}
  function restTimingAction(){return restRows().some(function(x){return x.rest.pendingTiming;})?'Calculate rest timing':'Review rest timing';}
  function restPending(){return !!(route&&route.restEditing)||restRows().some(function(x){return TripStops.needsTiming(x.rest);});}
  // the same plan, saved stations and road give the same merged list: rest add / timing / commit each asked for it
  var seedMemo=null;
  function restSeedRows(previous){var stamp=[previous,replay,model,KIND()];if(seedMemo&&seedMemo.stamp.every(function(v,i){return v===stamp[i];}))return seedMemo.rows.map(function(s){return Object.assign({},s);});var out=restSeedRows0(previous);seedMemo={stamp:stamp,rows:out};return out.map(function(s){return Object.assign({},s);});}
  function restSeedRows0(previous){var rows=previous?(previous.cands||[]).map(function(c){return c.station;}):[];if(replay&&replay.stations){rows=rows.concat(replay.stations.official||[]);(replay.stations.google||[]).forEach(function(g){rows=rows.concat(g.list||[]);});}if(!rows.length&&window.StationStore&&model)rows=rows.concat(StationStore.routeRows([model],T,8,KIND(),KIND()==='ev'?StationStore.priceScope(Garage.car()):undefined));return mergeRouteStations(rows.filter(Boolean).map(function(s){var copy=Object.assign({},s);['detourExact','detourMi','detourMin','detourRange'].forEach(function(k){delete copy[k];});return copy;}));}
  function restBaseline(){if(restSession&&restSession.owner===route)return restSession;var m=model,raw=rawRoute,t=departAt().getTime(),known=[],verified=result&&result.schedule&&result.schedule.every(function(t){return !!t.reading;});if(verified)result.schedule.forEach(function(t){(t.reading.hazards||[]).forEach(function(h){known.push(Object.assign({},h,{fromMi:(t.from||0)+h.fromMi,toMi:(t.from||0)+h.toMi}));});});if(!verified)choiceLists().forEach(function(list,i){var e=hzCache.get(list[hzSel(i)]);if(e&&e.st==='done')(e.hz||[]).forEach(function(h){var offset=i?(m.legEnds||[])[i-1]||0:0;known.push(Object.assign({},h,{fromMi:offset+h.fromMi,toMi:offset+h.toMi}));});});var holder=restSession={owner:route,baseModel:m,baseRaw:raw,baseDepart:t,fuel:result,inventory:replay&&replay.stations,major:false,previous:known,baseline:null};holder.baseline=verified?Promise.resolve(known):RouteWx.forRoute(m,wxGet,{depart:t,stateAt:window.Limits&&Limits.stateAt,counties:loadCounties,countyOf:function(f){return window.US_COUNTIES&&US_COUNTIES[f];}}).then(function(r){holder.previous=r.hazards||known;return holder.previous;}).catch(function(){return known;});return holder;}
  // Adding or removing a rest splits or joins a leg, so later legs change number: their road answers (keyed by leg)
  // must move with them, or every reviewed alternative looks unanswered and the trip stops at Hazards (owner report).
  // Let the screen paint before heavy work starts (saving a big trip record, replanning, searching): the tap's result
  // shows first instead of a frozen page (owner: the UI froze when adding rest stops).
  var searchSoon=false;
  function afterPaint(fn){return new Promise(function(resolve){requestAnimationFrame(function(){setTimeout(function(){try{resolve(fn&&fn());}catch(e){LG.warn('trip','Deferred work failed',String(e&&e.message||e));resolve();}},0);});});}
  function shiftChoices(from,delta){var a=S.trip.routeChoices;if(!a)return;var moved={};Object.keys(a).forEach(function(k){var m=/^(\d+)\|(.*)$/.exec(k);if(!m){moved[k]=a[k];return;}var leg=+m[1];if(leg<from)moved[k]=a[k];else if(leg+delta>=0&&!(delta<0&&leg<from-delta))moved[(leg+delta)+'|'+m[2]]=a[k];});Object.keys(a).forEach(function(k){delete a[k];});Object.assign(a,moved);}
  function fitRestStart(opts,plan,stops,departures,arrivals){if(stops===route.stops)departures=restDepartureAnchors();if(!windows||!windows.enabled()||!Array.isArray(departures)||!stops.some(function(p,i){return i>0&&!p.rest&&Number.isFinite(departures[i]);}))return null;return RestPlan.fitStart(opts,plan,stops,departures,Math.max(windows.bounds(true).depart.start,nowFloor()),arrivals||windows.arrivals(),function(i,row){return restUI&&restUI.laterNight({route:{stops:stops}},i,row.depart,row.arrive);});}
  /** 0.0.604: the earliest a window departure may be: now, or no limit on a hypothetical trip (the windows set the bounds).
   *  Kept beside fitRestStart and reading `windows` itself: rest-departure-anchors runs this slice on its own. */
  function nowFloor(){var past=windows&&windows.allowPast&&windows.allowPast()||!(windows&&windows.enabled&&windows.enabled())&&typeof S!=='undefined'&&S.trip&&S.trip.allowPast===true;return past?-Infinity:Math.ceil(Date.now()/60000)*60000;}
  function applyRestStart(at){if(!(at<departAt().getTime()-1000))return;var old=departAt().getTime(),wp=S.trip.windowPlan,meta=route.restStartAdjustment||(route.restStartAdjustment={originalDepart:S.trip.depart,originalDepartNow:S.trip.departNow,originalFirst:S.trip.legDepartures&&S.trip.legDepartures[0],originalOvernightDepart:wp&&wp.overnightSelection&&wp.overnightSelection.depart});S.trip.depart=windowLocal(at);S.trip.departNow=false;if(Array.isArray(S.trip.legDepartures))S.trip.legDepartures[0]=at;if(wp&&wp.overnightSelection)wp.overnightSelection=Object.assign({},wp.overnightSelection,{depart:at});meta.adjustedDepart=S.trip.depart;LG.info('rest','Earlier first-leg start preserves original destination departures',{earlierMinutes:Math.round((old-at)/60000)});}
  function restoreRestStart(){var meta=route&&route.restStartAdjustment;if(!meta||route.stops.some(function(p){return p.rest;}))return;if(S.trip.depart===meta.adjustedDepart){S.trip.depart=meta.originalDepart;S.trip.departNow=meta.originalDepartNow;if(Array.isArray(S.trip.legDepartures))S.trip.legDepartures[0]=meta.originalFirst;var wp=S.trip.windowPlan;if(wp&&wp.overnightSelection&&Number.isFinite(meta.originalOvernightDepart))wp.overnightSelection=Object.assign({},wp.overnightSelection,{depart:meta.originalOvernightDepart});}delete route.restStartAdjustment;}
  async function previewRestStart(change,leg,d,previous){var departures=restDepartureAnchors();departures.splice(change.index,0,null);if(!windows||!windows.enabled())return null;var nextModel=buildModel(change.raw,carModel()),delta=nextModel.totalMi-model.totalMi,prior=previous&&previous.plan||{},plan={stops:(prior.stops||[]).map(function(stop){return Object.assign({},stop,{c:Object.assign({},stop.c,{d:stop.c.d>d?stop.c.d+delta:stop.c.d})});}),destinationCharges:(prior.destinationCharges||[]).map(function(c){return Object.assign({},c,{index:c.index>=leg?c.index+1:c.index,d:c.d>d?c.d+delta:c.d});})};var arrivals=(windows.arrivals()||[]).slice();arrivals.splice(leg,0,null);var owner=route,original=departAt().getTime(),options={model:nextModel,rewardDepartAt:original,fuelKind:KIND(),stopMinutes:KIND()==='ev'?5:3},fit=null,error=null;try{fit=fitRestStart(options,plan,change.route.stops,departures,arrivals);}catch(e){error=e;}if((!fit||!fit.shiftMs)&&!error)return fit;if(!traffic||!traffic.enabled||!traffic.enabled()){if(error)throw error;return fit;}for(var pass=0;pass<2;pass++){var target=fit?fit.depart:Math.max(windows.bounds(true).depart.start,nowFloor()),waits=RestPlan.anchoredTiming(Object.assign({},options,{rewardDepartAt:target}),plan,change.route.stops,departures).waits,updated=await trafficPrepare(change.raw,T.buildRoute(change.raw,carModel()),target,{valid:function(){return route===owner;},waits:waits,waitAt:null,stops:plan.stops.map(function(s){return {d:s.c.d,seconds:T.stopDelay(options,s)*60};}),phase:'rest-departure-fit'});if(route!==owner)throw Error('Trip changed while checking the earlier rest departure');options.model=updated;fit=fitRestStart(options,plan,change.route.stops,departures,arrivals);if(Math.abs(fit.depart-target)<60000)return fit;}return fit;}
  async function restAddDraft(site,leg,d,settings,access){if(busy||queueWorking||!route||!model)throw Error('Wait for current planning to finish');var owner=route,original=route.priceOriginal||(!restRows().length?originalPriceRoute():null),previous=restClockState(),holder=restBaseline(),oldModel=model,arrive=restUIArrival(d);settings=Object.assign({},settings,{site:site,leaveAt:settings.leaveAt||arrive+access.outSeconds*1000+settings.minimumRest*60000,confirmedProfile:VehicleCompare.profile(Garage.car()),permissionCar:S.carId,permissionAt:Date.now()});var change;
    try{if(truckWant())throw Error('Truck roads to the rest stop needs routing');change=RestPlan.insert(route,rawRoute,carModel(),leg,d,site,access,settings,previous&&previous.opts&&previous.opts.model||model);}catch(e){if(!/needs routing|geometry unavailable/.test(e.message))throw e;var point={lat:site.lat,lng:site.lng,fromLink:true,address:site.lat+','+site.lng,label:'Rest: '+site.name,short:site.name,stopRole:'rest',rest:Object.assign({},settings,{pendingTiming:true,roughDrivingMinutes:(access.outSeconds+access.backSeconds)/60})},next=Object.assign({},route,{stops:route.stops.slice(),legs:route.legs?route.legs.slice():[{alts:[rawRoute],sel:0}],restEditing:true});next.stops.splice(leg+1,0,point);next.legs.splice(leg,1,null,null);var paths=await Promise.all([routeLeg(next,leg),routeLeg(next,leg+1)]);if(route!==owner)throw Error('Trip changed while routing the rest stop');next.legs[leg]=paths[0];next.legs[leg+1]=paths[1];change={route:next,index:leg+1,raw:T.joinRoutes(next.legs.map(function(l){return l.alts[l.sel||0];})),addedMinutes:(access.outSeconds+access.backSeconds)/60+settings.minimumRest};holder.major=true;}
    if(route!==owner)throw Error('Trip changed while adding the rest stop');var startFit=await previewRestStart(change,leg,d,previous);if(route!==owner)throw Error('Trip changed while checking rest departure times');var oldStops=owner.stops.slice(),ed=window.EVCharging&&EVCharging.state(S.trip,oldStops);route=change.route;route.priceOriginal=original;route.priceRestReview=false;if(priceAsk.owner===owner)priceAsk.owner=route;holder.owner=route;holder.major=holder.major||change.accessMiles>2;shiftChoices(leg+1,1);var point=route.stops[change.index];point.rest=RestPlaces.acknowledge(point.rest,S.carId,point.rest.confirmedProfile,Date.now());route.legs.forEach(function(l,i){l.key=legKey(route,i);});if(S.trip.windowPlan&&S.trip.windowPlan.destinations)S.trip.windowPlan.destinations.splice(leg,0,{arriveOn:false,leaveOn:false,wait:0});if(ed){var items={};Object.keys(ed.items).forEach(function(k){items[+k>=leg?+k+1:k]=ed.items[k];});if(KIND()==='ev'&&settings.chargeMinutes>0){items[leg]={enabled:true,mode:'time',minutes:settings.chargeMinutes,level:settings.chargeLevel,kw:settings.chargeKw,price:settings.chargePrice,limitOn:false};S.trip.arrive='destination';S.trip.arriveSet=true;}S.trip.evDestinations={signature:EVCharging.signature(route.stops),items:items};}if(Array.isArray(S.trip.legDepartures))S.trip.legDepartures.splice(leg+1,0,null);if(startFit)applyRestStart(startFit.depart);adjustError='';rawRoute=change.raw;model=buildModel(rawRoute,carModel());ensureLimits(model);alts=[rawRoute];altSel=0;choiceComplete=true;choicePool=null;result=null;built={};routeBounds=null;drawn={};A.save();step=ST_STOPS;renderStep();refreshRestDraft(previous,d,model.totalMi-oldModel.totalMi);queueRestSave();LG.info('rest','Rest inserted without restarting trip',{site:site.name,leg:leg+1,estimatedAddedMinutes:Math.round(change.addedMinutes),major:holder.major,cachedStations:previous&&previous.cands?previous.cands.length:null});return {addedMinutes:change.addedMinutes};}
  // Removing a rest is as casual as adding one: its two legs go back to the road it replaced (or that one leg is routed),
  // saved stations and the reviewed roads stay; fuel optimization waits for final timing.
  async function restRemoveDraft(index){if(busy||queueWorking||!route||!model)throw Error('Wait for current planning to finish');var owner=route,previous=restClockState(),holder=restBaseline(),oldModel=model,cut=model.legEnds[index-1],ch=RestPlan.remove(route,index),next=ch.route;
    if(!ch.restored){var leg=await routeLeg(next,ch.leg);if(route!==owner)throw Error('Trip changed while removing the rest stop');next.legs[ch.leg]=leg;holder.major=true;}
    var ed=window.EVCharging&&EVCharging.state(S.trip,owner.stops.slice());route=next;holder.owner=route;shiftChoices(ch.leg+1,-1);route.legs.forEach(function(l,i){if(l)l.key=legKey(route,i);});if(S.trip.windowPlan&&S.trip.windowPlan.destinations)S.trip.windowPlan.destinations.splice(index-1,1);
    if(ed){var items={};Object.keys(ed.items).forEach(function(k){if(+k!==index-1)items[+k>=index?+k-1:k]=ed.items[k];});S.trip.evDestinations={signature:EVCharging.signature(route.stops),items:items};}
    if(Array.isArray(S.trip.legDepartures))S.trip.legDepartures.splice(index,1);restoreRestStart();adjustError='';rawRoute=T.joinRoutes(route.legs.map(function(l){return l.alts[l.sel||0];}));model=buildModel(rawRoute,carModel());ensureLimits(model);alts=[rawRoute];altSel=0;choiceComplete=true;choicePool=null;result=null;built={};routeBounds=null;drawn={};A.save();step=ST_STOPS;renderStep();refreshRestDraft(previous,cut,model.totalMi-oldModel.totalMi);queueRestSave();LG.info('rest','Rest removed without restarting trip',{leg:ch.leg+1,restoredRoad:ch.restored,cachedStations:previous&&previous.cands?previous.cands.length:null});}
  // Added rests still waiting for their departure times: the trip continues in Stops (Calculate rest timing), not in
  // Compare (which only records finished trips) or the start of the trip steps.
  function restClockState(){return restPending()&&restDraft&&restDraft.owner===route?restDraft:result;}
  function refreshRestDraft(previous,cut,delta,recover){if(!route||!model)return;previous=previous||restClockState();var old=previous&&previous.plan||{},shift=function(d){return Number.isFinite(cut)&&d>cut?Math.max(0,d+(delta||0)):d;},plan={ok:true,stops:(old.stops||[]).map(function(st){return Object.assign({},st,{c:Object.assign({},st.c,{d:shift(st.c.d)})});}).filter(function(st){return st.c.d>=0&&st.c.d<=model.totalMi;}),destinationCharges:KIND()==='ev'&&window.EVCharging?EVCharging.policies(S.trip,route.stops,Garage.car(),model,Garage.tank(),ChargerData.referencePrice('ev')):[]},opts=Object.assign({},previous&&previous.opts||{},{model:model,rewardDepartAt:departAt().getTime(),fuelKind:KIND(),stopMinutes:KIND()==='ev'?5:3,legDepartures:null,waits:restClockWaits(model)}),fit;if(recover)route.restPlanError='';try{fit=fitRestStart(opts,plan,route.stops,S.trip.legDepartures);}catch(e){if(!recover)throw e;route.restPlanError=String(e.message||e);LG.warn('rest','Saved rest timing needs correction',{reason:route.restPlanError});}if(fit){applyRestStart(fit.depart);opts.rewardDepartAt=fit.depart;opts.waits=withBackWait(fit.waits,opts.model);}else opts.waits=withBackWait(RestPlan.anchoredTiming(opts,plan,route.stops,restDepartureAnchors()).waits,opts.model);restDraft={owner:route,opts:opts,plan:plan,schedule:T.scheduleTimeline(opts,plan)};}
  function queueRestSave(){clearTimeout(restSaveTimer);var owner=route;restSaveTimer=setTimeout(function(){restSaveTimer=null;if(route!==owner||!restPending())return;var inventory=replay&&replay.stations||restSession&&restSession.inventory||{official:[],google:[],kind:KIND()};afterPaint(function(){if(route===owner&&restPending())saveTrip({official:inventory.official||[],google:(inventory.google||[]).map(function(g){return g.list||[];}),kind:inventory.kind||KIND()},(inventory.google||[]).map(function(g){return g.k||0;}));});},750);}
  function restResume(){if(!route||!model)return;restRows().forEach(function(x){if(TripStops.needsTiming(x.rest))x.rest.pendingTiming=true;});if(restRows().some(function(x){return TripStops.needsTiming(x.rest);}))route.restEditing=true;refreshRestDraft(null,null,null,true);step=ST_STOPS;renderStep();}
  function restUIArrival(d){
    var q=restClockState(),opts=q&&q.opts||{},waits=(opts.waits||restClockWaits(model)).filter(function(w){return w.d<d;}),
        ends=model.legEnds||[],schedule=q&&q.schedule||[];
    // Rest browsing must use the same later-leg starts as the displayed itinerary, including restored trips.
    for(var i=1;i<ends.length&&ends[i-1]<d;i++){
      var from=ends[i-1],row=schedule[i],at=row&&row.depart;
      if(!Number.isFinite(at))at=(S.trip.legDepartures||[])[i];
      if(Number.isFinite(at)&&!waits.some(function(w){return w.d===from&&w.at>=at;}))waits.push({d:from,at:at});
    }
    return T.travelClock(model,d,departAt().getTime(),q&&q.plan.stops||[],waits,opts,q&&q.plan.destinationCharges||[]);
  }
  function restReplan(seed,previous,quick,recover){var generation=++restGeneration,owner=route,m=model,valid=function(){return route===owner&&generation===restGeneration;},end=window.Tasks&&Tasks.begin('rest-plan',{text:recover?'Finding missing station coverage for added rests':'Updating fuel stops from remembered stations',estimateMs:Math.max(1000,eta.rate('kernel|'+KIND(),60)*Math.pow(seed.length+1,2)*Math.ceil(Garage.tank()/.1)/1e6),priority:15});restPlanPromise=(async function(){var cache={localOnly:true,skipNetworkPrices:true,official:KIND()==='gas'?seed:[],google:[{k:0,list:seed}]},g=await gatherAll([m],function(){},{},false,recover?null:cache,[0]);if(!valid())return;if(recover){seed=mergeRouteStations(seed.concat(g.raw&&g.raw.official||[],g.raw&&g.raw.google&&g.raw.google[0]||[]));g=await gatherAll([m],function(){},{},false,{localOnly:true,skipNetworkPrices:true,official:KIND()==='gas'?seed:[],google:[{k:0,list:seed}]},[0]);if(!valid())return;LG.info('rest','Missing coverage recovery finished',{candidates:g.per[0].cands.length,stations:seed.length});}m=restSpeedModel(await waitRestLimits(m,valid));var rows=g.per[0],opts=makeBaseOpts(m,rows.cands,previous?previous.startGal:startFuel(m),rawRoute);opts.lite=quick;var plan=await planAsync(opts,valid,1),passes=0;while(plan.ok&&valid()&&passes++<3){var fitted=fitRestStart(opts,plan,route.stops,S.trip.legDepartures),moved=fitted&&fitted.depart<opts.rewardDepartAt-1000;if(moved){applyRestStart(fitted.depart);opts.rewardDepartAt=fitted.depart;if(opts.propulsionContext)opts.propulsionContext.departAt=fitted.depart;}var aligned=withBackWait(fitted?fitted.waits:RestPlan.alignWaits(opts,plan,route.stops),opts.model);if(!moved&&JSON.stringify(aligned)===JSON.stringify(opts.waits))break;opts.waits=aligned;if(opts.propulsionContext)opts.propulsionContext.waits=aligned;plan=await planAsync(opts,valid,1);}if(!valid())return;route.restPlanError='';result={plan:plan,opts:opts,cands:rows.cands,notes:rows.notes,unpriced:rows.unpriced,stale:rows.stale,grade:rows.grade,startGal:opts.startGal,topMi:S.trip.topUpMi,topSel:-1,bufMi:tripBuf(),cachedAgeMs:g.cachedAgeMs,fromHistory:true};model=opts.model;result.schedule=T.scheduleTimeline(opts,plan);recompute();compareCapture();saveTrip({official:seed,google:[[]],kind:KIND()},[0]);showResult();navRender();LG.info('rest','Cached fuel plan updated',{ok:plan.ok,candidates:rows.cands.length,stations:seed.length,quick:!!quick,reason:plan.propulsionReason||null,restTimingInvalid:!!plan.restTimingInvalid,timingPasses:passes});return result;})().catch(function(e){if(valid()){LG.warn('rest','Rest fuel plan unavailable',{reason:e.message,stack:String(e.stack||'').slice(0,1800),legs:(m.legEnds||[]).length,cachedStations:seed.length,quick:!!quick});if(route)route.restPlanError=e.message;if(e.code==='rest_departure_anchor'){result=null;renderResults();}else A.toast('Rest stop kept. Fuel planning needs attention: '+e.message);}return null;}).finally(function(){if(end)end();});return restPlanPromise;}
  async function restPrepareTiming(index){if(!restPending()||!route||!model)return;if(index==null){var pending=restRows().find(function(x){return x.rest.pendingTiming;});if(!pending)return;index=pending.index;}var owner=route,raw=rawRoute,to=model.legEnds[index-1];if(!(to>0))return;var end=window.Tasks?Tasks.begin('rest-approach',{text:'Checking traffic to this rest stop',priority:20}):function(){};try{for(var attempt=0;attempt<3;attempt++){var before=model,depart=departAt().getTime(),clock=restClockState();if(traffic&&traffic.enabled()){var base=T.buildRoute(raw,carModel()),part=Traffic.slice(base,0,to);part.legEnds=(before.legEnds||[]).filter(function(d){return d<=to+.001;});var profile=await traffic.forecast(part,depart,{valid:function(){return route===owner;},stops:trafficStops(clock&&clock.plan,clock&&clock.opts).filter(function(x){return x.d<to-.001;}),waits:(clock&&clock.opts.waits||restClockWaits(before)).filter(function(w){return w.d<to-.001;}),phase:'rest-arrivals'});if(route!==owner)return;var m=Traffic.overlay(base,profile);if(before._lim)m._lim=before._lim;model=m;}refreshRestDraft(clock);if(Math.abs(departAt().getTime()-depart)<1000){queueRestSave();return;}}throw Error('Traffic changed the earlier start repeatedly. Retry rest timing before confirming this trip.');}finally{end();}}

  /* 0.0.347 (owner: traffic was compared over the whole rest of the trip, e.g. "over the next 2012 mi"; compare per leg):
   * a rest's departure is judged only on the rest of its own leg, up to the next stop (destination or another rest).
   * The old horizon ran 300 mi and was stretched to every later destination with an arrival window, so with time
   * windows on it covered the whole trip. */
  /* 0.0.348 (owner: a traffic tolerance per leg or for the whole trip): S.trip.restTraffic {mode 'trip' | 'leg', minutes,
   * legs: {segment: minutes}, sig}. A segment = the stretch between two of your own stops (start / destinations), so it stays
   * put when rests are added inside it. Per-leg minutes only apply while the trip's stops match `sig`; unset = the old
   * default (the flexible-timing traffic allowance when windows are on, else 30 min). */
  function restSegments(){var stops=(route&&route.stops||[]).filter(function(p,i){return i===0||!p.rest;});return stops.slice(1).map(function(b,i){var a=stops[i];return {index:i,from:a.short||a.label||'Start',to:b.short||b.label||'Destination'};});}
  function restSegSig(){return (route&&route.stops||[]).filter(function(p,i){return i===0||!p.rest;}).map(function(p){return [p.lat,p.lng].map(function(v){return Number.isFinite(+v)?(+v).toFixed(4):'';}).join(',')+'|'+(p.short||p.label||'');}).join(';');}
  function restSegmentAt(d){var ends=model&&model.legEnds&&model.legEnds.length?model.legEnds:[model?model.totalMi:0],stops=route&&route.stops||[],seg=0;for(var i=0;i<ends.length-1;i++)if(ends[i]<=d+.001&&!(stops[i+1]&&stops[i+1].rest))seg++;return Math.min(seg,Math.max(0,restSegments().length-1));}
  function restTrafficCfg(){var c=S.trip.restTraffic||{},fallback=windows&&windows.enabled()?+windows.config().delayMinutes||0:30,ok=function(v){return v!==''&&v!=null&&Number.isFinite(+v)&&+v>=0;};return {mode:'leg',minutes:ok(c.minutes)?+c.minutes:fallback,legs:c.sig===restSegSig()&&c.legs?c.legs:{},fallback:fallback};}
  function restTolerance(d){var c=restTrafficCfg(),v=c.mode==='leg'?c.legs[restSegmentAt(+d||0)]:null;return v!==''&&v!=null&&Number.isFinite(+v)&&+v>=0?+v:c.minutes;}
  function restForecastContext(i){var cfg=windows&&windows.enabled()?windows.config():{},d=cfg.destinations&&cfg.destinations[i]||{},final=route&&i===route.stops.length-2,arrival=final?(cfg.clockVersion===2?cfg.windowTimes.arrival:cfg.mode==='arrive'?{start:cfg.start,end:cfg.end}:cfg.otherEnabled?{start:cfg.otherStart,end:cfg.otherEnd}:null):null,next=route&&route.stops[i+1],chosen=next&&!next.rest&&!final?restDepartureAnchors()[i+1]:null;return JSON.stringify([d.arriveStart,d.arriveEnd,d.leaveStart,d.leaveEnd,arrival,chosen,typeof restForecastVersion==='number'?restForecastVersion:0]);}
  function restHorizon(d){var ends=model&&model.legEnds&&model.legEnds.length?model.legEnds:[model?model.totalMi:d],i=ends.findIndex(function(e){return e>d+.001;});if(i<0)i=ends.length-1;var to=ends[i];return {from:d,to:to,mi:Math.max(0,to-d),stop:i+1,leg:i};}
  async function restSetTime(index,option,settings,samples){var p=route&&route.stops[index];if(!p||!p.rest)throw Error('Rest stop is no longer in the trip');var proposed=Object.assign({},p.rest,settings,{leaveAt:option.depart,pendingTiming:false,timingRefresh:false,samples:samples||p.rest.samples||[]}),trial=route.stops.slice();trial[index]=Object.assign({},p,{rest:proposed});var clock=restClockState(),fit=fitRestStart(Object.assign({},clock&&clock.opts||{},{model:model,rewardDepartAt:departAt().getTime()}),clock&&clock.plan||{stops:[],destinationCharges:[]},trial,restDepartureAnchors());restGeneration++;p.rest=proposed;if(fit)applyRestStart(fit.depart);p.rest=RestPlaces.acknowledge(p.rest,S.carId,VehicleCompare.profile(Garage.car()),Date.now());if(S.trip.windowPlan&&S.trip.windowPlan.destinations){var wd=S.trip.windowPlan.destinations[index-1]||(S.trip.windowPlan.destinations[index-1]={});wd.leaveOn=true;wd.leaveStart=wd.leaveEnd=new Date(option.depart).toISOString();wd.leaveInput={start:wd.leaveStart,end:wd.leaveEnd};}route.restEditing=true;refreshRestDraft(restClockState());A.save();queueRestSave();}
  /** Legs of a retimed trip over your No-A/C temperature limit, as hazards in trip miles; none where you restored that time. */
  function tooHotLegs(timeline,reading){if(!windows||!windows.enabled())return [];var lists=choiceLists();return (timeline||[]).flatMap(function(t,i){var a=lists[i]&&lists[i][hzSel(i)];return windows.declines({leg:i,routeKey:a&&RouteChoices.key(i,a),depart:t.depart,model:{totalMi:t.to-t.from}},{hazards:[],stats:reading.stats,temps:TimeWindows.legTemps(reading.temps,t.from,t.to)}).filter(function(h){return h.kind==='noac';}).map(function(h){return Object.assign({},h,{leg:i,event:TimeWindows.noAcText(h),fromMi:h.fromMi+t.from,toMi:h.toMi+t.from});});});}
  async function restCommit(){if(restRows().some(function(x){return x.rest.pendingTiming;}))throw Error('Choose a departure time for each rest stop');await afterPaint();await planningPreflight('rest');if(restPlanPromise)await restPlanPromise;var prior=result||restSession&&restSession.owner===route&&restSession.fuel,seed=restSeedRows(prior),planned=await restReplan(seed,prior,false);if(planned&&!planned.plan.ok&&!planned.plan.restTimingInvalid&&!restPlanIssues(planned.opts,planned.plan).length){LG.info('rest','Checking missing station coverage before rejecting rest plan',{candidates:planned.cands.length});planned=await restReplan(seed,planned,false,true);}if(!planned||!planned.plan.ok)throw Error(planned&&planned.plan.propulsionReason||route.restPlanError||'Rest stops are kept. No feasible fuel plan was found after checking remembered stations and missing coverage. Review the range, buffer and stop limits.');var issues=restPlanIssues(planned.opts,planned.plan);if(issues.length)throw Error(issues.join(' '));if(windows&&windows.enabled()){var bounds=windows.arrivals(),timeline=planned.schedule||[],destinations=windows.config().destinations||[];bounds.forEach(function(b,i){if(b&&timeline[i]&&(timeline[i].arrive<b.start||timeline[i].arrive>b.end))throw Error('Arrival at destination '+(i+1)+' misses its time window. Adjust rest times.');});destinations.forEach(function(d,i){if(d.leaveStart&&d.leaveEnd&&timeline[i+1]&&(timeline[i+1].depart<+new Date(d.leaveStart)||timeline[i+1].depart>+new Date(d.leaveEnd)))throw Error('Departure from destination '+(i+1)+' misses its time window. Adjust rest times.');});}var holder=restSession,prior=holder?await holder.baseline:[],baseModel=holder&&holder.baseModel||model,timeline=planned.schedule||T.scheduleTimeline(planned.opts,planned.plan),ends=model.legEnds||[],
      // fuel / charging stops and every rest's wait, so later hazards are read at the hours you'll actually be there
      wxStops=trafficStops(planned.plan,planned.opts).map(function(x){return {mi:x.d,min:x.seconds/60};}).concat(timeline.map(function(t,i){return i&&t.waitMinutes>0&&ends[i-1]!=null?{mi:ends[i-1],min:t.waitMinutes}:null;}).filter(Boolean)),
      reading=await windowRerate(await wxRoute('departure check',model,wxGet,{depart:departAt().getTime(),stops:wxStops,stateAt:window.Limits&&Limits.stateAt,counties:loadCounties,countyOf:function(f){return window.US_COUNTIES&&US_COUNTIES[f];},compare:aiCan()&&Severity.state()==='ready'?Severity.compare:null})),
      firstRest=route.stops.findIndex(function(p,i){return i>0&&p.rest;}),afterMi=holder&&Math.abs(departAt().getTime()-holder.baseDepart)>1000?0:firstRest>0&&ends[firstRest-1]!=null?ends[firstRest-1]:Infinity,
      // From the first rest on, the trip runs at new hours: a hazard there is only already reviewed if it was met at about the same time.
      changed=RestPlan.changedHazards(prior,baseModel,reading.hazards||[],model,5,{after:afterMi}).concat(tooHotLegs(timeline,reading));
    LG.info('rest','Rest timing hazard check',{hazards:(reading.hazards||[]).length,alreadyReviewed:(reading.hazards||[]).length-changed.length,changed:changed.length,errors:reading.stats&&reading.stats.errors||0});
    // Missing forecast data can't be judged in a dialog: say so on the plan instead.
    if(TimeWindows.dataNotices([{reading:reading}]).length&&planned.notes){var note='Weather forecasts don’t cover all of the trip at its new times (past the forecast range, or a source didn’t answer). Look again closer to departure.';if(planned.notes.indexOf(note)<0)planned.notes.push(note);}
    var unseen=RouteWx.pendingHazards(S.carId,RouteWx.hazardTypes(changed));if(unseen.length){var tires=window.TirePolicy&&RouteWx.tireRisk?RouteWx.tireRisk(TirePolicy.snapshot(Garage.car(),TireMath),changed).tires.length:0,clock=function(t){return Number.isFinite(t)?new Date(t).toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit'}):'';};
      var body='<p>Only new or worse conditions since your earlier review are listed.</p>'+changed.map(function(h){var name=h.event||RouteWx.KINDS[h.kind]&&RouteWx.KINDS[h.kind][0]||h.kind;return '<p><b>'+esc(name)+'</b>'+(h.toMi>h.fromMi?' · mi '+Math.round(h.fromMi)+'–'+Math.round(h.toMi):'')+(h.from?' · '+esc(clock(h.from)):'')+'</p>';}).join('')+(tires?'<p class="warn">Some of your tires are worn for these conditions.</p>':'');
      if(!await A.confirmDel({always:true,title:'Changed conditions after your rests',body:body,no:'Adjust rests',action:'I understand',goClass:'primary'}))return false;RouteWx.acknowledgeHazards(S.carId,unseen);}
    if(holder){holder.previous=reading.hazards||[];holder.baseModel=model;holder.baseline=Promise.resolve(holder.previous);}
    if(windows&&windows.enabled())windows.acceptRest(timeline,reading);S.trip.legDepartures=timeline.map(function(t){return t.depart;});compareJourney=null;compareEntries.clear();
    route.restEditing=false;restDraft=null;clearTimeout(restSaveTimer);restSaveTimer=null;route.restPlanError='';compareReviewed=Date.now();compareReviewKey=compareSafetyKey();compareReviewProof={context:compareReviewContext(),routes:choiceLists().map(function(list,i){return [RouteChoices.key(i,list[hzSel(i)])];})};choiceComplete=true;compareCapture();A.save();saveTrip({official:seed,google:[[]],kind:KIND()},[0]);renderStep();return true;}
  function localStamp(t){var d=new Date(t);return new Date(t-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
  function restWaits(m){if(!route||!m)return [];var waits=[],all=destinationWaits(m),depart=departAt().getTime();route.stops.slice(1).forEach(function(p,i){if(!p.rest||!m.legEnds||m.legEnds[i]==null)return;var d=m.legEnds[i],arrive=T.travelClock(m,d,depart,[],all,{},[]),at=p.rest.pendingTiming?Math.max(arrive+(p.rest.overlap===false?p.rest.minimumRest+(+p.rest.chargeMinutes||0):Math.max(p.rest.minimumRest,+p.rest.chargeMinutes||0))*60000,p.rest.leaveEarliest||0,p.rest.overnight?(p.rest.nightStart||0)+p.rest.minimumRest*60000:0):p.rest.leaveAt,w={d:d,at:at,index:i,rest:p.rest};waits.push(w);all.push(w);});return waits;}
  // Departures from your own destinations that the flexible-time plan fixed (inside a departure window, or the hour it
  // chose after a waiting allowance). Rests on later legs are timed after them: without this, a rest on the way back
  // from a multi-day stay was timed as if you drove home right after arriving, and its overnight stay never fit.
  function restDepartureAnchors(){var ds=windows&&windows.enabled()?windows.config().destinations||[]:[];return RestPlan.departures(route.stops,S.trip.legDepartures||[],ds);}
  function destinationWaits(m){if(!route||!m||!m.legEnds||!windows||!windows.enabled())return [];var ds=windows.config().destinations||[],ld=restDepartureAnchors(),out=[];route.stops.slice(1,-1).forEach(function(p,i){if(p.rest||m.legEnds[i]==null||!(m.legEnds[i]<m.totalMi))return;var w=ds[i]||{},chosen=ld[i+1],at=null;if(w.leaveStart&&w.leaveEnd){var a=+new Date(w.leaveStart),b=+new Date(w.leaveEnd);at=Number.isFinite(chosen)&&chosen>=a&&chosen<=b?chosen:a;}else if(Number.isFinite(chosen))at=chosen;if(Number.isFinite(at))out.push({d:m.legEnds[i],at:at});});return out;}
  /** Every wait the trip's clock needs once rests are added: rest departures and fixed destination departures. */
  // 0.0.642 (owner: the itinerary "did not consider my specified times for heading back"): a round trip's Head back time
  // reached only the traffic forecast (trafficWait); plan clocks and the itinerary (T.scheduleTimeline) read opts.waits,
  // which held rest-stop times only. Every plan's waits now include it (leave no earlier than; a repeat is harmless).
  function withBackWait(waits,m){var b=trafficWait(m),w=(waits||[]).slice();if(b&&!w.some(function(x){return x&&Math.abs(x.d-b.d)<.001&&x.at>=b.at;}))w.push({d:b.d,at:b.at});return w;}
  function restClockWaits(m){var w=restWaits(m).map(function(x){return {d:x.d,at:x.at};});return w.length?w.concat(destinationWaits(m)):w;}
  function restPlanIssues(opts,p){if(!route)return [];var timeline=T.scheduleTimeline(opts,p),issues=[];route.stops.slice(1).forEach(function(site,i){var r=site.rest;if(!r)return;var vehicle=RestPlaces.vehicleCheck(r.site,{commercialTruck:Garage.car().commercialTruck===true,overnight:r.overnight});if(!vehicle.ok)issues.push(vehicle.reason);var mapsClosed=restUI&&restUI.closure&&r.site&&restUI.closure(r.site);if(mapsClosed)issues.push(mapsClosed+'. Remove this rest stop or verify a fresh status.');var at=timeline[i]&&timeline[i].arrive,leave=timeline[i+1]&&timeline[i+1].depart,charge=(p.destinationCharges||[]).filter(function(c){return c.index===i;}).reduce(function(n,c){return n+c.minutes;},0),minimum=(r.overlap?Math.max(r.minimumRest,charge):r.minimumRest+charge)*60000;if(r.overnight){if(at<r.nightStart||r.nightArrivalEnd!=null&&at>r.nightArrivalEnd||leave>r.nightEnd||leave<Math.max(r.leaveEarliest||0,Math.max(at,r.nightStart)+minimum))issues.push('The overnight stay no longer fits your nighttime hours and minimum rest. Find another rest plan or adjust its times.');}if(r.pendingTiming)leave=at+minimum;if(r.site&&r.site.recreation&&window.Recreation){var rc=Recreation.evaluate(r.site.recreation,r.site,at,leave,RestPlaces.sourceFilter('ridb',{sources:S.restSources||{},deferPrices:r.site.userVerifiedRate!=null}));if(!rc.ok)issues.push(rc.reason);}if(r.site&&StopClock.hours(RestPlaces.stayHours(r.site),at,r.site.timeZone,leave).state==='closed')issues.push('The rest stop is closed during the planned stay. Choose another site or time.');if(!RestPlaces.hasPermission(r,S.carId,VehicleCompare.profile(Garage.car())))issues.push('Confirm rest-site permission for this vehicle in Rest stops.');if(!(leave>=at+minimum)||leave-at>r.maximumStay*60000||r.parkingCloses&&leave>r.parkingCloses)issues.push('The chosen rest departure no longer fits arrival, charging or parking limits. Choose a new rest time.');});issues=issues.concat(restWindowIssues(timeline));var late=departWindowPassed();if(issues.length&&late)issues.unshift(departWindowNote(late));return Array.from(new Set(issues));}
  // Added rests make later stops later: a destination's arrival or departure window can now be missed (leaving it hours
  // after its window ended). Window slots shift with the points, including inserted rests.
  function restWindowIssues(timeline){if(!route||!windows||!windows.enabled()||!route.stops.some(function(x){return x.rest;}))return [];var arr=[];try{arr=windows.arrivals()||[];}catch(e){}
    var out=[],when=function(t,st){try{return new Date(t).toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit',timeZone:st&&st.timeZone||undefined});}catch(e){return new Date(t).toLocaleString();}};
    route.stops.forEach(function(st,k){if(!k||st.rest)return;var name=stopName(st),inRow=timeline[k-1],outRow=timeline[k],a=arr[k-1],d=windowDestination(k-1);
      if(inRow&&a&&Number.isFinite(a.end)&&inRow.arrive>a.end+60000)out.push('With your added rests you would reach '+name+' about '+when(inRow.arrive,st)+', after your arrival window ends ('+when(a.end,st)+'). Choose a shorter or different rest, or change the window in Timing.');
      var chosen=restDepartureAnchors()[k];if(outRow&&Number.isFinite(chosen)&&outRow.depart>chosen+1000)out.push('The rest cannot keep your chosen departure from '+name+'. Try another rest or adjust the first-leg window; your original later departure is kept.');if(outRow&&d.leaveStart&&d.leaveEnd){var ls=+new Date(d.leaveStart);if(Number.isFinite(ls)&&outRow.depart<ls-1000)out.push('Departure from '+name+' is before your departure window begins. Check rest timing again.');var le=+new Date(d.leaveEnd);if(Number.isFinite(le)&&outRow.depart>le+60000)out.push('With your added rests you would leave '+name+' about '+when(outRow.depart,st)+', after your departure window ends ('+when(le,st)+'). Choose a shorter or different rest, or change the window in Timing.');}
    });return out;}
  // The flexible-time departure window has closed: the trip is timed from now, which can push rests past their nights.
  function departWindowPassed(){if(!windows||!windows.enabled()||pastTrip()||futureDepart())return null;var ld=S.trip.legDepartures,t=ld&&Number.isFinite(ld[0])?ld[0]:S.trip.depart?+new Date(S.trip.depart):NaN;return Number.isFinite(t)&&t<Date.now()?t:null;}
  function departWindowNote(at){return 'Your planned departure ('+new Date(at).toLocaleString([],{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+') has passed, so the trip is timed from leaving now. Plan the time windows again in Timing, or choose other rests.';}
  function trafficWait(m){var ends=m&&m.legEnds||[];return S.trip.returnTrip&&(!windows||!windows.enabled())&&!backAuto()&&S.trip.backAt&&ends.length>1?{d:ends[ends.length-2],at:new Date(S.trip.backAt).getTime()}:null;}
  function trafficStops(plan,opts){if(!plan||(!plan.ok&&!plan.restTimingInvalid)||!opts)return [];return (plan.stops||[]).map(function(s){return {d:s.c.d,seconds:Math.max(0,T.stopDelay(opts,s)*60)};}).concat((plan.destinationCharges||[]).map(function(c){return {d:(opts.model.legEnds||[])[c.index],seconds:Math.max(0,c.minutes*60)};})).filter(function(s){return Number.isFinite(s.d)&&Number.isFinite(s.seconds)&&s.seconds>0;});}
  function trafficInvalidate(){restForecastVersion++;result=null;compareReviewed=0;hzCache=new WeakMap();hzModels=new WeakMap();hzRiskAcks=new WeakMap();resetChoices(choiceSavedId);if(rawRoute)model=T.buildRoute(rawRoute,carModel());A.save();if(!$('trip').classList.contains('hidden'))renderStep();}
  function buildModel(raw,car,depart){var m=T.buildRoute(raw,car);return traffic?traffic.model(raw,m,depart==null?departAt().getTime():depart):m;}
  async function trafficPrepare(raw,base,depart,options){
    if(!traffic||!traffic.enabled())return base;
    try{options=Object.assign({valid:function(){return !jobCancel;},waitAt:trafficWait(base),waits:raw===rawRoute?restClockWaits(base):[]},options||{});return await traffic.prepare(raw,base,depart,options);}
    catch(e){if(options&&(options.force||options.freshAfter)||/cancelled/i.test(e.message))throw e;var fallback=T.buildRoute(raw,carModel());if(base._lim)fallback._lim=base._lim;fallback.trafficUnavailable={reason:String(e.message||e),at:Date.now()};return fallback;}
  }
  var scheduleCollecting=false,schedulePlanning=null;
  var duskBaseMemo=new WeakMap();
  var windowStopClocks=StopClock.create({get:function(k){var r=A.KV.get('restplaces',k,180*86400000);return r&&r.v;},put:function(k,v){A.KV.put('restplaces',k,v);},fetch:async function(u){var r=await call('fetchJson',u);if(r.error)throw Error(r.error);return typeof r.body==='string'?JSON.parse(r.body):r;}});
  var windows=window.WindowPlanning&&WindowPlanning.init(A,{
    key:function(){return windowStateKey({id:activeKey(),trip:S.trip,speed:S.speed,route:route,alts:alts});},keyFor:windowStateKey,owner:function(){return S.carId;},ownerFor:function(s){return baseId(s.id);},pointZone:windowPointZone,timeZones:async function(){var owner=route,points=owner&&owner.stops||[];await windowStopClocks.load(points.filter(function(p){return Number.isFinite(p.lat)&&Number.isFinite(p.lng);}),function(){return route===owner;});if(route!==owner)throw Error('Trip locations changed while reading time zones.');return points.map(function(p){var z=p.timeZone||p.rest&&p.rest.site&&p.rest.site.timeZone||windowStopClocks.get(p);if(z)p.timeZone=z;return z;});},routes:windowRoutes,duskRoutes:function(i,t){return (choiceLists()[i]||[]).slice(0,3).map(function(a){var car=carModel(),key=JSON.stringify(car),held=duskBaseMemo.get(a);if(!held||held.key!==key){held={key:key,model:T.buildRoute(a,car)};duskBaseMemo.set(a,held);}var p=traffic&&traffic.profile(a,t);return {model:p?Traffic.overlay(held.model,p):held.model,trafficKnown:!!p};});},selected:function(i){return hzSel(i);},
    hours:function(i){return hoursUI?hoursUI.windowHours(!i):null;},
    scheduleLegs:function(draft){
      var lists=choiceLists(),car=carModel(),vehicle=makeBaseOpts(model,[],hasFuel()?startFuel(model):Garage.tank(),rawRoute);
      return TripStops.groups(route).map(function(g){
        var cache=new Map();function calculate(at){var key=Math.floor(at/3600000),held=cache.get(key);if(held)return held;var parts=[];
        for(var i=g.from;i<=g.to;i++){
          var road=(lists[i]||[])[hzSel(i)]||(lists[i]||[])[0],p=route.stops[i+1],r=p&&p.rest;
          if(!road)continue;
          var m=T.buildRoute(road,car),lm=choiceLimitModel(road),sf=speedFn(),saved=0,temperature=null;
          var forecast=traffic&&traffic.cachedForecast&&traffic.cachedForecast(m,at);if(forecast)m=Traffic.overlay(m,forecast);
          if(lm&&lm._lim&&lm._lim!=='loading')m._lim=lm._lim;
          if(vehicle.propulsion&&window.Propulsion){
            var ctx=Object.assign({},propulsionContext(m,road),{departAt:at,waitAt:null,waits:[],startGal:vehicle.startGal}),
                projection=Propulsion.project(m,vehicle.propulsion,ctx,null);
            m=T.restoreModel(projection.model);temperature=projection.temperature;
          }else if(lm&&!speedOff(lm)){
            if(!lm._lim)ensureLimits(lm);var secs=flatSecs(lm);
            saved=ruleMinutes(secs,sf);
            if(sf)m=T.withSpeeds(m,T.speedRates(secs,secs.map(function(sc){return Garage.ruleOff(sc.limit);}),sf.f,sf.lo,sf.hi));
          }
          parts.push({minutes:Math.max(0,m.durationSec/60-saved),energy:m.galTo(m.totalMi),chargeTemperature:temperature,rest:r?Math.max(r.minimumRest||0,r.preferredRest||0,r.overlap===false?(r.minimumRest||0)+(r.chargeMinutes||0):r.chargeMinutes||0):0,restNight:r&&r.overnight?r.nightDate:null});
          at+=(parts[parts.length-1].minutes+parts[parts.length-1].rest)*60000;
        }
        if(cache.size>=32)cache.delete(cache.keys().next().value);cache.set(key,parts);return parts;}
        var cfg=draft||windows.config(),d=g.start&&cfg.destinations&&cfg.destinations[g.start-1],at=cfg.visualStarts&&cfg.visualStarts[g.index]||Date.parse(d&&d.leaveStart||cfg.windowTimes&&cfg.windowTimes.depart.start||cfg.start)||departAt().getTime();
        return {partsAt:calculate,start:g.start,end:g.end,point:route.stops[g.start],endPoint:route.stops[g.end],nightKey:TripStops.nightKey(route,g),parts:calculate(at)};
      });
    },
    scheduleVehicle:function(priority){
      var kind=KIND(),car=Garage.car(),curve=kind==='ev'?ChargeCurve.selected(car):null,types=AltFuel.tripTypes(S.trip.evChargers),
          kw=curve&&(types.dc?curve.peak:types.l2?Math.min(+car.acKw||7.2,7.2):1.44);
      var opts=makeBaseOpts(model,[],hasFuel()?startFuel(model):Garage.tank(),rawRoute);
      return {kind:kind,priority:priority,profile:opts.propulsion,fillCap:opts.fillCap,capacity:Garage.tank(),reserve:tripBuf()*model.combGpm,start:hasFuel()?startFuel(model):Garage.tank(),curve:curve&&curve.points,maxKw:kw,chargeLevel:types.dc?'dc_fast':types.l2?'2':'1',stopMinutes:kind==='ev'?5:3};
    },
    immediateAfter:function(i){return !!(S.trip.returnTrip&&backAuto()&&i===choiceLists().length-2);},
    prepareReview:refreshSavedRestClocks,restTiming:function(){step=ST_STOPS;renderStep();restUI.review();},isRestDestination:function(i){return !!(route&&route.stops[i+1]&&route.stops[i+1].rest);},fixedRoad:function(i){return restLegSolo(route,i);},legLabel:function(i){var g=TripStops.group(route,i);return 'Leg '+(g?g.index+1:i+1)+(restLegSolo(route,i)?' · added rest access':'');},origin:function(){var p=route&&route.stops[0];return p&&(p.label||p.address)||'Start';},destinations:function(){return route?route.stops.slice(1).map(function(s){return s.label||s.address||'Destination';}):[];},
    changed:function(change){var shift=change&&route&&TripDates.apply(route,S.trip,change.before,change.after);if(change&&restRows().length&&S.trip.trafficForecast)S.trip.trafficDateShiftPending={days:shift?shift/86400000:null};if(shift){LG.info('timing','Whole-trip date shift kept selected rests',{days:shift/86400000,rests:restRows().length});}else delete S.trip.legDepartures;restDraft=null;restSession=null;result=null;compareReviewed=0;compareReviewProof=null;resetChoices(choiceSavedId);if(windows.enabled()&&!shift)try{S.trip.depart=windowLocal(windows.bounds().depart.start);S.trip.departNow=false;}catch(e){}A.save();built[ST_ROUTE]=null;built[ST_TIMING]=null;renderStep();},
    priority:function(){return planningPriority(Garage.car());},setPriority:function(p){var c=planTarget(activeKey()),old=planningPriority(Garage.car());if(old==='cost')S.trip.costAvoidTolls=!!S.trip.avoid.tolls;var on=AutoTrip.enabled(planView(activeKey()),S.autoTripPriority);c.planningPriority=p;c.autoTripPriority=on?p:'manual';S.trip.avoid.tolls=p==='time'?!tollPreference().allowPaid:!!S.trip.costAvoidTolls;},
    enableForecast:function(){if(S.googleTraffic===false&&!(S.hereTraffic===true&&S.hereKey))return false;S.trip.trafficForecast=true;return true;},rows:windowRows,rerate:windowRerate,legMinutes:function(){if(!route||!model||roadsShort())return null;var n=hzLegs();if(!n)return null;var out=[];for(var i=0;i<n;i++){var secs=hzAlts(i).map(function(a){return parseInt(a&&a.duration,10);}).filter(function(x){return x>0;});if(!secs.length)return null;out.push(Math.min.apply(null,secs)/60);}return out;},needRoutes:function(){if(roadsShort())roadsDrop();if(step!==ST_ROUTE){collectSafe();step=ST_ROUTE;renderStep();}var b=$('tGetRoutes');if(b)flag(b,'pick');},read:function(row,control){return windowRead(row,null,control);},weatherStats:function(){return weatherTransport.counts();},forecastHtml:function(){return traffic?traffic.html():'';},
    noAc:function(){var c=Garage.car();return !!c&&!!window.ClimateMath&&!ClimateMath.acAvailable(c);},
    canAuto:function(row){return !RouteWx.tireRisk(TirePolicy.snapshot(Garage.car(),TireMath),row.reading.hazards||[]).tires.length;},
    reviewed:function(s){windowReviewComplete(s);if(restPending()){restResume();return;}step=ST_COMPARE;renderStep();},
    confirm:async function(row){var car=S.carId,risk=RouteWx.tireRisk(TirePolicy.snapshot(Garage.car(),TireMath),row.reading.hazards||[]);if(!risk.tires.length||!RouteWx.pendingHazards(car,risk.kinds).length)return true;var ok=await A.confirmDel({always:true,title:'Low tread in these conditions',body:hzRiskHtml({risk:risk},row.raw,row.leg),no:'Choose another time',action:'I understand',goClass:'primary'});if(ok&&S.carId===car)RouteWx.acknowledgeHazards(car,risk.kinds);return ok&&S.carId===car;},
    hazardNames:function(reading){return Array.from(new Set((reading.hazards||[]).map(function(h){return RouteWx.KINDS[h.kind]?RouteWx.KINDS[h.kind][0]:'Weather warning';})));},
    conditions:function(reading){return hzListHtml(reading.hazards||[],reading.stats||{})+'<p class="wx-src">Weather and warnings: National Weather Service · Weather and air: Open-Meteo / Copernicus</p>';},
    overnightPreview:function(){return windows.config().planningMode==='overnight';},
    map:hazardMap
  });
  // Google build: the trip's small maps show Google's map (gsnap.js); elsewhere the OpenStreetMap layer as before
  function baseMap(m,osm){return window.GSnap?GSnap.base(m,osm):osm.addTo(m);}
  function hazardMap(el,roads){
    var mini=L.map(el,{zoomControl:false,attributionControl:true,scrollWheelZoom:false}), bounds=L.latLngBounds([]);
    var patterns=[null,'9 5','3 5','12 4 3 4'], neutral='#6697cf', overlay=L.layerGroup();
    mini.attributionControl.setPosition('topright');
    baseMap(mini,L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,className:'osm-tiles',attribution:'© OpenStreetMap'}));
    roads.forEach(function(r,i){
      var points=r.model.pts.map(function(p){return [p.lat,p.lng];});
      bounds.extend(points);
      L.polyline(points,{color:neutral,weight:5,opacity:.64,dashArray:patterns[i%patterns.length],interactive:false,className:'tw-road-line'}).addTo(mini);
    });
    overlay.addTo(mini);
    mini.createPane('tw-endpoint-leaders').style.zIndex=650;
    mini.createPane('tw-endpoints').style.zIndex=660;
    var primary=roads[0]&&roads[0].model.pts;
    var endpointMarks=[];
    if(primary&&primary.length)[primary[0],primary[primary.length-1]].forEach(function(p,i){
      var mark=L.marker(p,{icon:L.divIcon({className:'pin tw-endpoint',html:'<div class="tend">'+(i?'B':'A')+'</div>',iconSize:null}),pane:'tw-endpoints',interactive:false,keyboard:false}).addTo(mini),
          leader=L.polyline([p,p],{pane:'tw-endpoint-leaders',color:'#e8edf5',weight:2,opacity:.85,interactive:false}).addTo(mini);
      endpointMarks.push({point:p,mark:mark,leader:leader,index:i});
    });
    function placeEndpointMarks(){placeRouteEndpoints(mini,endpointMarks,roads);}
    mini.on('zoomend moveend',placeEndpointMarks);
    var routeLines=roads.map(function(road){return {pts:road.model.pts};});
    var labels=L.layerGroup().addTo(mini),lineIndex,moving=false,lastReadings=[],lastHazards=[],quietRoads=[],hazardPoints=new WeakMap();
    var labelTimer=0,labelsOld=false;
    // Finding clear spots for the labels is slow, so while times scroll past they wait for a pause.
    function labelsLater(ms){labelsOld=true;clearTimeout(labelTimer);labelTimer=setTimeout(function(){if(labelsOld)paintLabels();},ms);}
    function paintLabels(){
      clearTimeout(labelTimer);labelsOld=false;
      labels.clearLayers();
      if(moving)return;
      var size=mini.getSize(),occupied=Labels.rectsOf(mini,Array.from(el.querySelectorAll('.tw-endpoint .tend,.leaflet-control-attribution')),5);
      if(!lineIndex)lineIndex=Labels.lineGrid(mini,routeLines,size);
      function marker(point,name,icon,kind,editing){
        var anchor=mini.latLngToContainerPoint(point);
        if(anchor.x<0||anchor.x>size.x||anchor.y<0||anchor.y>size.y)return;
        var width=editing?93:34;
      for(var distance of [34,49,68,90]){
          for(var angle of [-Math.PI/2,0,Math.PI,Math.PI/2,-Math.PI/4,-3*Math.PI/4,Math.PI/4,3*Math.PI/4]){
            var dx=Math.round(Math.cos(angle)*distance),dy=Math.round(Math.sin(angle)*distance);
            var box={x:anchor.x+dx-width/2,y:anchor.y+dy-16,w:width,h:32};
            if(box.x<0||box.y<0||box.x+box.w>size.x||box.y+box.h>size.y||lineIndex.cover(box,7,1))continue;
            if(occupied.some(function(other){return box.x<other.x+other.w&&box.x+box.w>other.x&&box.y<other.y+other.h&&box.y+box.h>other.y;}))continue;
            occupied.push(box);
            var end=mini.containerPointToLatLng([anchor.x+dx,anchor.y+dy]);
            L.polyline([point,end],{pane:'tw-event-leaders',color:editing?'var(--save)':kind==='rest'?'var(--tw-rest-leader)':'#875322',weight:2,interactive:false}).addTo(labels);
            L.marker(end,{interactive:false,keyboard:false,icon:L.divIcon({className:'tw-route-event tw-'+kind+'-marker'+(editing?' tw-rest-editing':''),iconSize:[0,0],iconAnchor:[0,0],
              html:'<span class="tw-event-bubble" role="img" aria-label="'+esc(name)+'">'+icon+'</span>'})}).addTo(labels);
            return;
          }
        }
      }
      // Kept clear of the route lines like the other labels: tries points along the overlapping stretch, a wide then a
      // compact label, and farther spots; with no clear spot there is no label (the route tile's ! still opens the map).
      function overlapLabel(points,i,name){
        var sizes=[[Math.min(176,size.x-8),38],[Math.min(124,size.x-8),52]];
        for(var sz of sizes)for(var point of points){
          var anchor=mini.latLngToContainerPoint(point),w=sz[0],h=sz[1];
          if(anchor.x<0||anchor.x>size.x||anchor.y<0||anchor.y>size.y)continue;
          for(var distance of [40,58,80,104,132]){
            for(var angle of [-Math.PI/2,Math.PI/2,0,Math.PI,-Math.PI/4,-3*Math.PI/4,Math.PI/4,3*Math.PI/4]){
              var dx=Math.round(Math.cos(angle)*distance),dy=Math.round(Math.sin(angle)*distance);
              var box={x:anchor.x+dx-w/2,y:anchor.y+dy-h/2,w:w,h:h};
              if(box.x<0||box.y<0||box.x+box.w>size.x||box.y+box.h>size.y||lineIndex.cover(box,7,1))continue;
              if(occupied.some(function(other){return box.x<other.x+other.w&&box.x+box.w>other.x&&box.y<other.y+other.h&&box.y+box.h>other.y;}))continue;
              occupied.push(box);
              var end=mini.containerPointToLatLng([anchor.x+dx,anchor.y+dy]);
              L.polyline([point,end],{pane:'tw-event-leaders',color:'#8a6a00',weight:2,interactive:false}).addTo(labels);
              L.marker(end,{keyboard:false,icon:L.divIcon({className:'tw-overlap-marker',iconSize:[0,0],iconAnchor:[0,0],
                html:'<button type="button" class="tw-overlap-label" style="width:'+w+'px" data-overlap-road="'+i+'" aria-label="'+esc('Overlapping hazards on '+name+'. View comprehensive map')+'"><b aria-hidden="true">!</b><span>Overlapping hazards<small>View comprehensive map ›</small></span></button>'})})
                .on('click',function(){openSandwich(i);}).addTo(labels);
              return true;
            }
          }
        }
        return false;
      }
      // One tappable label per route where hazards of different kinds overlap: opens that route's comprehensive map.
      var overlapAt=[];
      lastReadings.forEach(function(reading,i){
        var o=hazardOverlap(reading&&reading.hazards);if(!o||!roads[i])return;
        var m=roads[i].model,at=m.pointAt((o.from+o.to)/2),px=mini.latLngToContainerPoint(at);
        // routes sharing the road there share one label (the comprehensive map switches between routes)
        if(overlapAt.some(function(q){return Math.abs(q.x-px.x)+Math.abs(q.y-px.y)<60;}))return;
        overlapAt.push(px);overlapLabel([.5,.25,.75,0,1].map(function(f){return m.pointAt(o.from+(o.to-o.from)*f);}),i,roads[i].name);
      });
      roads.forEach(function(road){
      var rests=road.rests||[],edited=rests.find(function(rest){return rest.editing;});
      if(edited)marker(road.model.pointAt(edited.mi),'Editing '+edited.name,'😴 <b>Editing</b>','rest',true);
      rests.forEach(function(rest){if(!rest.editing)marker(road.model.pointAt(rest.mi),rest.name,'😴','rest');});
    });
    lastReadings.forEach(function(reading,i){
        var road=roads[i];
        if(quietRoads[i])return;// a checked or excluded time: no rest or sun markers for it
        (reading&&reading.restEstimates||[]).forEach(function(rest){
          marker(road.model.pointAt(rest.mi),'Estimated rest on '+road.name+' · '+fmtDur(rest.min*60),'😴','rest');
        });
        (reading&&reading.sunsets||[]).forEach(function(sunset){
          var zone=window.PointZone&&PointZone.resolve(sunset);
          var time=new Date(sunset.at).toLocaleString([],{hour:'numeric',minute:'2-digit',timeZone:zone||undefined,timeZoneName:'short'});
          marker(sunset,'Estimated sunset on '+road.name+' · '+time,WindowSchedule.sunIcon('sunsetStart'),'sunset');
        });
      });
    }
    // Hazard lines need only the road's points you can tell apart at this zoom, kept per hazard; one line per kind.
    var roadShapes=[],shapeZoom=null,hazardShapes=new WeakMap(),kindLines={};
    function roadShape(i){
      if(roadShapes[i])return roadShapes[i];
      var m=roads[i].model,q=m.pts.map(function(p,k){var at=mini.project([p.lat,p.lng],shapeZoom);at.k=k;return at;});
      return roadShapes[i]=L.LineUtil.simplify(q,.7).map(function(at){return {d:m.cum[at.k],ll:[m.pts[at.k].lat,m.pts[at.k].lng]};});
    }
    function hazardShape(i,h){
      var kept=hazardShapes.get(h);if(kept)return kept;
      var m=roads[i].model;if(!m.cum){kept=hzPoints(m,h.fromMi,h.toMi);hazardShapes.set(h,kept);return kept;}
      var from=Math.max(0,Math.min(m.totalMi,Number.isFinite(h.fromMi)?h.fromMi:0)),to=Math.max(from,Math.min(m.totalMi,Number.isFinite(h.toMi)?h.toMi:m.totalMi)),a=m.pointAt(from),b=m.pointAt(to);
      kept=[[a.lat,a.lng]];roadShape(i).forEach(function(p){if(p.d>from&&p.d<to)kept.push(p.ll);});kept.push([b.lat,b.lng]);
      hazardShapes.set(h,kept);return kept;
    }
    function paintHazards(){
      var zoom=mini.getZoom();if(zoom!==shapeZoom){shapeZoom=zoom;roadShapes=[];hazardShapes=new WeakMap();}
      var byKind={};
      lastHazards.forEach(function(list,i){(list||[]).forEach(function(h){var kind=RouteWx.KINDS[h.kind]?h.kind:'alert';(byKind[kind]=byKind[kind]||[]).push(hazardShape(i,h));});});
      // Draw the most serious overlapping hazards on top.
      RouteWx.ORDER.slice().reverse().forEach(function(kind){
        var line=kindLines[kind],segments=byKind[kind];
        if(!segments){if(line)overlay.removeLayer(line);return;}
        if(!line)line=kindLines[kind]=L.polyline([],{color:RouteWx.COLORS[kind],weight:6,opacity:.9,lineCap:'butt',interactive:false,className:'tw-hazard-line'});
        line.setLatLngs(segments);
        if(overlay.hasLayer(line))line.bringToFront();else line.addTo(overlay);
      });
    }
    mini.createPane('tw-event-leaders').style.zIndex=350;
    mini.on('movestart zoomstart',function(){moving=true;labels.clearLayers();lineIndex=null;});
    mini.on('moveend',function(){moving=false;lineIndex=null;if(shapeZoom!==null&&mini.getZoom()!==shapeZoom)paintHazards();paintLabels();});
    if(bounds.isValid())mini.fitBounds(bounds,{padding:[48,48],animate:false});
    placeEndpointMarks();
    paintLabels();
    function swatch(color,pattern){
      return '<svg viewBox="0 0 28 8" aria-hidden="true"><path d="M0 4h28" stroke="'+color+'" stroke-width="4"'+(pattern?' stroke-dasharray="'+pattern+'"':'')+' /></svg>';
    }
    // Comprehensive map: one route, every hazard visible. Overlapping hazards are drawn as nested bands (a "sandwich"):
    // the least serious is widest underneath and each more serious one sits narrower on top, so every color shows.
    var sandwichClose=null,sandwichRefresh=null,sandwichRoad=-1;
    function openSandwich(i){
      var road=roads[i],reading=lastReadings[i];if(!road||!reading)return;
      if(sandwichClose)sandwichClose(true);
      sandwichRoad=i;
      var hazardItems=function(rd){return (rd&&rd.hazards||[]).map(function(h){return {h:h,kind:RouteWx.KINDS[h.kind]?h.kind:'alert'};})
        .sort(function(a,b){return RouteWx.ORDER.indexOf(b.kind)-RouteWx.ORDER.indexOf(a.kind)||(a.h.fromMi-b.h.fromMi);});};
      var list=hazardItems(reading);
      var prev=window.__subClose,pg=document.createElement('section');
      pg.className='page sub-page hazard-sandwich-page time-review-page hazard-timeline-page';
      var legendHtml=function(items){return items.slice().reverse().map(function(x){return '<span>'+swatch(RouteWx.COLORS[x.kind])+esc(RouteWx.KINDS[x.kind][0])+' · mi '+Math.round(x.h.fromMi)+'–'+Math.round(x.h.toMi)+'</span>';}).join('')||'<span>No hazards found for this departure</span>';};
      var hazardNames=function(items){var names=[];items.forEach(function(x){var n=RouteWx.KINDS[x.kind][0];if(names.indexOf(n)<0)names.push(n);});return names;};
      pg.innerHTML='<div class="sub-bar"><button type="button" class="sub-back" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z"/></svg></button><h2>Comprehensive map</h2></div>'+
        '<div class="sub-body"><div class="tw-head"><h3>'+roadWrap(road.name)+'</h3></div>'+
        '<div class="time-review-map hazard-sandwich-map" aria-label="'+esc('All hazards on '+road.name+'. The longest hazards stay on the road; overlapping ones stack beside it, longest first.')+'"></div>'+
        '<div class="hazard-timeline-legend"><div class="hazard-key hazard-sandwich-key">'+legendHtml(list)+'</div></div>'+
        '<details class="card wx-card hazard-sandwich-tile" data-sandwich-road="'+i+'" open><summary>'+roadWrap(road.name)+' · '+esc(hazardNames(list).join(', ')||'No hazards found')+'</summary><div class="hazard-sandwich-details">'+hzListHtml(reading.hazards||[],reading.stats||{})+'</div></details></div>'+
        '<div class="btn-row time-review-actions"><button type="button" class="btn primary" data-sandwich-save>Save</button></div>';
      document.body.appendChild(pg);
      var host=pg.querySelector('.hazard-sandwich-map'),big=L.map(host,{zoomControl:false,attributionControl:true}),b=L.latLngBounds([]),pts=road.model.pts.map(function(p){return [p.lat,p.lng];});
      big.attributionControl.setPosition('topright');
      baseMap(big,L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,className:'osm-tiles',attribution:'© OpenStreetMap'}));
      b.extend(pts);L.polyline(pts,{color:neutral,weight:5,opacity:.64,interactive:false,className:'tw-road-line'}).addTo(big);
      // A/B badges sit beside the true endpoints, joined by short leaders so the route ends remain visible.
      big.createPane('tw-endpoint-leaders').style.zIndex=650;big.createPane('tw-endpoints').style.zIndex=660;
      var endpointMarks=[];[road.model.pts[0],road.model.pts[road.model.pts.length-1]].forEach(function(p,j){
        var ll=[p.lat,p.lng],mark=L.marker(ll,{icon:L.divIcon({className:'pin tw-endpoint',html:'<div class="tend">'+(j?'B':'A')+'</div>',iconSize:null}),pane:'tw-endpoints',interactive:false,keyboard:false}).addTo(big),
            leader=L.polyline([ll,ll],{pane:'tw-endpoint-leaders',color:'#e8edf5',weight:2,opacity:.85,interactive:false}).addTo(big);
        endpointMarks.push({point:ll,mark:mark,leader:leader,index:j});
      });
      function placeEndpointMarks(){placeRouteEndpoints(big,endpointMarks,[road]);}
      // Lane 0 is the road; overlapping hazard sections take lanes just outside it.
      var LANE=9,lines=[],side=0;
      // Stack on the outside of the route's bend (the side it bulges toward), where there's room; straight: the right.
      function pickSide(){
        var q=pts.map(function(ll){return big.latLngToLayerPoint(ll);}),a=q[0],z=q[q.length-1],cx=z.x-a.x,cy=z.y-a.y,sum=0;
        q.forEach(function(p){sum+=cx*(p.y-a.y)-cy*(p.x-a.x);});
        return sum<0?-1:1;
      }
      function shift(latlngs,px){
        if(!px)return latlngs;
        var q=latlngs.map(function(ll){return big.latLngToLayerPoint(ll);});
        return q.map(function(p,j){
          var a=q[Math.max(0,j-1)],c=q[Math.min(q.length-1,j+1)],dx=c.x-a.x,dy=c.y-a.y,len=Math.hypot(dx,dy)||1;
          return big.layerPointToLatLng(L.point(p.x-dy/len*px,p.y+dx/len*px));
        });
      }
      function relane(){if(!side)side=pickSide();lines.forEach(function(l){if(l.lane)l.line.setLatLngs(shift(l.seg,side*l.lane*LANE));});}
      function drawHazards(){
        lines.forEach(function(l){big.removeLayer(l.line);});lines=[];var placed=[];
        list.slice().sort(function(x,y){return (y.h.toMi-y.h.fromMi)-(x.h.toMi-x.h.fromMi)||RouteWx.ORDER.indexOf(x.kind)-RouteWx.ORDER.indexOf(y.kind);}).forEach(function(x){
          var used=new Set(placed.filter(function(y){return y.h.fromMi<x.h.toMi&&x.h.fromMi<y.h.toMi;}).map(function(y){return y.lane;}));
          for(var k=0;used.has(k);k++);x.lane=k;placed.push(x);
        });
        list.forEach(function(x){var seg=hazardPoints.get(x.h)||hzPoints(road.model,x.h.fromMi,x.h.toMi);hazardPoints.set(x.h,seg);if(seg.length<2)return;lines.push({seg:seg,lane:x.lane,line:L.polyline(seg,{color:RouteWx.COLORS[x.kind],weight:LANE-1,opacity:1,lineCap:'butt',interactive:false,className:'tw-hazard-line tw-sandwich-line'}).addTo(big)});});
        relane();
      }
      function refreshComprehensive(next){
        reading=next||{hazards:[],stats:{}};list=hazardItems(reading);
        var tile=pg.querySelector('.hazard-sandwich-tile'),summary=tile.querySelector('summary');
        summary.innerHTML=roadWrap(road.name)+' · '+esc(hazardNames(list).join(', ')||'No hazards found');
        tile.querySelector('.hazard-sandwich-details').innerHTML=hzListHtml(reading.hazards||[],reading.stats||{});
        pg.querySelector('.hazard-sandwich-key').innerHTML=legendHtml(list);
        drawHazards();
      }
      if(b.isValid())big.fitBounds(b,{padding:[48,48],animate:false});
      big.on('zoomend viewreset',relane);big.on('zoomend moveend',placeEndpointMarks);placeEndpointMarks();drawHazards();sandwichRefresh=refreshComprehensive;
      var close=function(force){if(!pg.isConnected)return true;big.remove();var hint=pg.querySelector('.sub-body')._hint;if(hint)hint._dispose();pg.remove();sandwichClose=null;sandwichRefresh=null;sandwichRoad=-1;window.__subClose=prev;if(force===true&&prev)prev(true);return true;};
      sandwichClose=function(){if(!pg.isConnected)return;big.remove();pg.remove();sandwichClose=null;sandwichRefresh=null;sandwichRoad=-1;window.__subClose=prev;};
      window.__subClose=close;pg.querySelector('.sub-back').onclick=function(){close();};
      pg.querySelector('[data-sandwich-save]').onclick=function(){close();};
      if(A.scrollHint)A.scrollHint(pg.querySelector('.sub-body'));
    }
    return {
      quiet:function(flags){flags=(flags||[]).map(Boolean);if(flags.length===quietRoads.length&&flags.every(function(f,i){return f===quietRoads[i];}))return;quietRoads=flags;labelsLater(0);},
      overlaps:function(i){return !!hazardOverlap(lastReadings[i]&&lastReadings[i].hazards);},
      openComprehensive:openSandwich,
      previewComprehensive:function(readings){if(sandwichRefresh&&sandwichRoad>=0)sandwichRefresh(readings&&readings[sandwichRoad]);},
      remove:function(){clearTimeout(labelTimer);if(sandwichClose)sandwichClose();mini.remove();},
      // scrolling: departure times are moving past; labels follow once they pause.
      forecast:function(readings,scrolling){
        if(readings.every(function(reading,i){return reading===lastReadings[i];})&&readings.length===lastReadings.length)return;
        lastReadings=readings;
        if(scrolling)labelsLater(140);else paintLabels();
        var hazards=readings.map(function(r){return r&&r.hazards;});
        if(hazards.length===lastHazards.length&&hazards.every(function(h,i){return h===lastHazards[i];}))return;
        lastHazards=hazards;
        paintHazards();
      },
      legend:function(readings,emptyMessage){
        var kinds=new Set();
        readings.forEach(function(reading){(reading&&reading.hazards||[]).forEach(function(h){kinds.add(RouteWx.KINDS[h.kind]?h.kind:'alert');});});
        return '<div class="hazard-key">'+(RouteWx.ORDER.filter(function(k){return kinds.has(k);}).map(function(k){
          return '<span>'+swatch(RouteWx.COLORS[k])+esc(RouteWx.KINDS[k][0])+'</span>';
        }).join('')||'<span>'+esc(emptyMessage||'No hazard lines for this time')+'</span>')+'</div><div class="hazard-key">'+roads.map(function(r,i){
          return '<span>'+swatch(neutral,patterns[i%patterns.length])+'<span class="hazard-key-name" title="'+esc(r.name)+'">'+esc(r.name)+'</span></span>';
        }).join('')+(readings.some(function(r){return r&&r.sunsets&&r.sunsets.length;})?'<span>'+WindowSchedule.sunIcon('sunsetStart')+' Estimated sunset</span>':'')+'</div>';
      }
    };
  }
  // Keep endpoint badges legible and on the outside of the route. The closest candidate is chosen
  // against every displayed route line, not a fixed left/right offset that can land on another road.
  // avoid (0.0.615): container-pixel rects the badges must stay out of (the trip sheet, the top bar on the main map).
  function placeRouteEndpoints(map,marks,roads,avoid){
    var lines=(roads||[]).map(function(r){return r.model&&r.model.pts||[];}).filter(function(p){return p.length>1;}).map(function(line){return line.map(function(p){return map.latLngToLayerPoint([p.lat,p.lng]);});});
    marks.forEach(function(m){var pts=lines[0]||[],idx=m.index||0,ref=pts.length>1?(idx?pts.length-2:1):0,anchor=map.latLngToLayerPoint(m.point),neighbor=pts[ref],dx=neighbor?anchor.x-neighbor.x:(idx?-1:1),dy=neighbor?anchor.y-neighbor.y:0,len=Math.hypot(dx,dy)||1,base=Math.atan2(dy,dx),best=null,bestScore=-Infinity,size=map.getSize();
      for(var radius of [34,42,52])for(var turn of [0,-30,30,-60,60,-90,90,-120,120,180]){var angle=base+turn*Math.PI/180,x=anchor.x+Math.cos(angle)*radius,y=anchor.y+Math.sin(angle)*radius;var at0=map.layerPointToContainerPoint([x,y]);if(at0.x<17||at0.y<17||at0.x>size.x-17||at0.y>size.y-17)continue;if((avoid||[]).some(function(r){return at0.x+17>r.x&&at0.x-17<r.x+r.w&&at0.y+17>r.y&&at0.y-17<r.y+r.h;}))continue;var nearest=Infinity;
        lines.forEach(function(route){for(var i=1;i<route.length;i++){var a=route[i-1],b=route[i],vx=b.x-a.x,vy=b.y-a.y,t=Math.max(0,Math.min(1,((x-a.x)*vx+(y-a.y)*vy)/(vx*vx+vy*vy||1)));nearest=Math.min(nearest,Math.hypot(x-(a.x+t*vx),y-(a.y+t*vy)));}});
        var outward=(Math.cos(angle)*dx+Math.sin(angle)*dy)/len,score=Math.min(nearest,80)*2+outward*24-radius*.08;if(score>bestScore){bestScore=score;best=L.point(x,y);}}
      if(!best)best=L.point(anchor.x+dx/len*34,anchor.y+dy/len*34);var at=map.layerPointToLatLng(best);m.mark.setLatLng(at);m.leader.setLatLngs([m.point,at]);
    });
  }
  // A route name like "I-25 S, US-87 S and US-287 S" shows as "I-25 S, US-87 S, and US-287 S" and wraps only after a road
  // name or its comma, never inside a road's name.
function roadWrap(name){return String(name||'').split(/,\s+|\s+(?=and\s)/).map(function(part,k,all){return '<span class="nw">'+esc(part)+(k<all.length-1&&(all.length>2||!/^and\s/.test(all[k+1]))?',':'')+'</span>';}).join(' ');}
  // First stretch where two hazards of different kinds overlap on one route (null: none).
function hazardOverlap(list){
    list=(list||[]).filter(function(h){return Number.isFinite(h.fromMi)&&Number.isFinite(h.toMi);});
    for(var a=0;a<list.length;a++)for(var b=a+1;b<list.length;b++){
      var x=list[a],y=list[b],ka=RouteWx.KINDS[x.kind]?x.kind:'alert',kb=RouteWx.KINDS[y.kind]?y.kind:'alert';
      if(ka===kb)continue;var from=Math.max(x.fromMi,y.fromMi),to=Math.min(x.toMi,y.toMi);
      if(to>from)return {from:from,to:to};
    }
    return null;
  }
  function windowPointZone(i){var p=route&&route.stops[i];return p&&(p.timeZone||p.rest&&p.rest.site&&p.rest.site.timeZone||windowStopClocks.get(p));}
  function windowLocal(t){return new Date(t).toISOString();}
  // The cruising-speed panel's own view state (open, sort, hidden roads) isn't a planning setting: keep it out of review keys.
  function speedKey(sp){if(!sp||typeof sp!=='object')return sp;var o=Object.assign({},sp);delete o.view;return o;}
  function compareTimingKey(r,trip){
    var t=Object.assign({},trip,{returnTrip:!!trip.returnTrip});
    t.backAuto=t.returnTrip&&(trip.backAuto==null?!trip.backAt:!!trip.backAuto);
    if(!t.returnTrip||t.backAuto)t.backAt='';
    if(t.windowPlan&&t.windowPlan.enabled){
      t.windowPlan=Object.assign({},t.windowPlan);
      delete t.windowPlan.earlyEnabled;delete t.windowPlan.delayMinutes;
    }
    return VehicleCompare.journey(r,t);
  }
  function windowStateKey(s){
    var c=carOf(s.id),lists=s.route&&s.route.legs?s.route.legs.map(function(l){return l.alts;}):[s.alts||[]];
    return VehicleCompare.key([VehicleCompare.profile(c),speedKey(s.speed),reviewTimingKey(s.route,s.trip),lists.map(function(list,i){return list.map(function(a){return RouteChoices.key(i,a);});})].concat(window.DrivingHours&&s.trip&&s.trip.hoursLeft&&DrivingHours.rule(c)==='freight'?[[s.trip.hoursLeft,DrivingHours.settings(c)]]:[]));
  }
  // Rest sliders used to copy absolute departures into destination windows. Those
  // copies can survive a later trip start; they are not original destination windows.
  function refreshSavedRestClocks(){
    if(!route||!windows||!windows.enabled())return;
    var cfg=windows.config(),at;try{at=windows.bounds().depart.start;}catch(e){return;}
    cfg.destinations=cfg.destinations||[];var lists=choiceLists(),changed=[],repaired=[];
    route.stops.slice(0,-1).forEach(function(point,i){
      var d=i&&cfg.destinations&&cfg.destinations[i-1],r=point.rest;
      if(i&&!r&&d&&Number.isFinite(Date.parse(d.leaveStart)))at=Math.max(at,Date.parse(d.leaveStart));
      if(r){
        var minimum=(r.overlap===false?(+r.minimumRest||0)+(+r.chargeMinutes||0):Math.max(+r.minimumRest||0,+r.chargeMinutes||0))*60000;
        if(Number.isFinite(r.leaveAt)&&r.leaveAt+1000<at+minimum){
          var site=r.site||point,z=site.timeZone||point.timeZone||windowPointZone(i),night=r.overnight&&z&&cfg.overnight&&Overnight.nextWindow(at,z,Overnight.defaults(cfg.overnight),site);
          point.rest=r=Object.assign({},r,{pendingTiming:true,samples:[],timingRefresh:true});
          if(r.overnight&&night&&!night.invalid){r.nightDate=night.date;r.nightStart=night.start;r.nightArrivalEnd=night.arrivalEnd;r.nightEnd=night.end;r.leaveEarliest=night.leaveStart;r.parkingCloses=night.end;}
          if(d)cfg.destinations[i-1]={arriveOn:false,leaveOn:false,wait:0};
          changed.push(i);
        }
        {var generated=r.pendingTiming||!Number.isFinite(r.leaveAt)?{arriveOn:false,leaveOn:false,wait:0}:{arriveOn:false,leaveOn:true,leaveStart:new Date(r.leaveAt).toISOString(),leaveEnd:new Date(r.leaveAt).toISOString(),wait:0};if(JSON.stringify(d)!==JSON.stringify(generated)){cfg.destinations[i-1]=generated;repaired.push(i);}}
        at=Math.max(at+minimum,r.pendingTiming?(r.leaveEarliest||0):r.leaveAt||0);
      }
      // A deliberately generous lower bound avoids invalidating a feasible saved choice.
      var seconds=(lists[i]||[]).map(function(a){return parseFloat(a.duration);}).filter(Number.isFinite);
      if(seconds.length)at+=Math.min.apply(null,seconds)*500;
    });
    if(repaired.length)LG.info('timing','Generated rest windows reconciled with rest records',{sections:repaired.map(function(i){return i+1;})});
    if(changed.length){route.restEditing=true;restDraft=null;result=null;compareReviewed=0;A.save();LG.info('timing','Old rest clocks need new departure choices',{sections:changed.map(function(i){return i+1;}),keptSites:true,keptDestinationWindows:true});}
  }
  // ---------- Truck drivers' hours (drivinghours.js, drivinghoursui.js; docs/DRIVING_HOURS.md) ----------
  var hoursLines=new WeakMap();
  var hoursUI=window.DrivingHoursUI&&DrivingHoursUI.init(A,{allowed:function(){return !tmpl&&KIND()!=='ev';},car:function(){return Garage.car();},trip:function(){return S.trip;},route:function(){return route;},model:function(){return model;},result:function(){return result;},state:restClockState,
    ends:function(){var p=route&&route.stops;return p&&p.length?[p[0],p[p.length-1]]:[{address:S.trip.from},{address:S.trip.to}];},
    day:function(){var t=NaN;if(windows&&windows.enabled())try{t=windows.bounds(true).depart.start;}catch(e){}return new Date(Number.isFinite(t)?t:departAt().getTime()).toDateString();},
    departAt:function(){return departAt().getTime();},deadlines:function(){return windows&&windows.enabled()?windows.arrivals():[];},save:function(){A.save();},gate:function(){gateTabs();},
    changed:function(){if(!result)return;if(windows&&windows.enabled())result=null;else if(result.plan.ok&&!result.plan.lite)recompute();},refresh:function(){if(result&&result.plan.ok)recompute();if(result)keepScroll(showResult);navRender();},openTiming:function(){step=ST_TIMING;renderStep();},
    search:function(m,f,control){return restUI.corridor(m,f,control);},add:restAddDraft,remove:restRemoveDraft,setTime:restSetTime,commit:restCommit,prepare:function(i){if(result&&result.plan&&result.plan.stops)restDraft=null;route.restEditing=true;return restPrepareTiming(i);},roadSeconds:function(){return parseFloat(rawRoute&&rawRoute.duration)||0;},
    truckStop:function(c){return DrivingHours.truckStop(c.station.name,c.chain||window.Restrooms&&Restrooms.chainOf(c.station.name,c.station.website))&&!scoutSkip([c]).length;},
    at:function(m,d){var line=hoursLines.get(m);if(!line){line=TruckRoute.measure(m.pts.map(function(x){return Array.isArray(x)?x:[x.lat,x.lng];}));hoursLines.set(m,line);}var p=TruckRoute.at(line,d/m.totalMi*line.length);return {lat:p[0],lng:p[1]};},
    traffic:async function(stops){if(!traffic||!traffic.enabled())return null;var owner=route,m=await trafficPrepare(rawRoute,T.buildRoute(rawRoute,carModel()),departAt().getTime(),{stops:stops,waits:[],waitAt:null,phase:'driving-hours',valid:function(){return route===owner;}});if(m.trafficUnavailable)throw Error(m.trafficUnavailable.reason);return m;},
    when:function(t,d){var ends=model&&model.legEnds||[],i=ends.findIndex(function(x){return d<=x;}),z=windowPointZone(Math.max(0,i)),o={weekday:'short',hour:'numeric',minute:'2-digit',timeZoneName:'short'};if(window.WindowClock&&WindowClock.zone(z))o.timeZone=z;return new Date(t).toLocaleString([],o);},endName:function(){return stopName(route.stops[route.stops.length-1]);}});
  function windowDaytime(c){return window.DaytimeRest&&DaytimeRest.on(c)?DaytimeRest.defaults(c.daytime):null;}
  // Stops: the daytime rests the plan made room for, when you could reach each (from your windows) and a way to look for
  // places to take them (the rest finder, only when you ask: TODO 75). Nothing is searched for this card itself.
  function daytimeTile(){
    if(!windows||!windows.enabled()||!result||!result.plan||!result.plan.ok||!route)return '';
    var c=windows.config(),day=windowDaytime(c);if(!day)return '';
    var timeline;try{timeline=windowTimeline(result.opts,result.plan);}catch(e){LG.warn('rest','Daytime rests could not be estimated',{reason:String(e.message||e)});return '';}
    var arrivals=windows.arrivals(),bounds=windows.bounds(true),rows=[],skipped=0;
    var fmt=function(t,i){var z=windowPointZone(i),o={weekday:'short',hour:'numeric',minute:'2-digit',timeZoneName:'short'};if(window.WindowClock&&WindowClock.zone(z))o.timeZone=z;return new Date(t).toLocaleString([],o);};
    timeline.forEach(function(t,i){
      var parts=t.restParts||[],driving=parts.reduce(function(n,p){return p.kind==='drive'?n+p.minutes:n;},0),other=parts.reduce(function(n,p){return p.kind==='fuel'||p.kind==='charge'?n+p.minutes:n;},0),d=windowDestination(i-1);
      var dep=i===0?bounds.depart:d.leaveStart&&d.leaveEnd?{start:Date.parse(d.leaveStart),end:Date.parse(d.leaveEnd)}:{start:t.depart,end:t.depart},
        span=DaytimeRest.windowsFor(driving,other,dep,arrivals[i],day),planned=(t.estimatedRestStops||[]).filter(function(r){return r.daytime;});
      span.forEach(function(w){var r=planned.find(function(x){return x.after===w.after;});if(!r){skipped++;return;}
        rows.push('<li data-day-rest><b>About mile '+Math.round(r.d)+'</b> · '+r.minutes+' min<br><small>Arrive about '+esc(fmt(r.at,i))+(w.fits?' · your windows allow '+esc(fmt(w.earliest,i))+' to '+esc(fmt(w.latest,i)):'')+'</small></li>');});
    });
    if(!rows.length&&!skipped)return '';
    return '<div class="card" id="tDaytimeRests"><h3>Daytime rests</h3>'+(rows.length?'<ol class="day-rests">'+rows.join('')+'</ol>':'')+(skipped?'<p class="lead small keep warn">'+skipped+' rest'+(skipped===1?'':'s')+' left out: no time for '+(skipped===1?'it':'them')+' before your latest arrival.</p>':'')+
      '<p class="lead small keep">Estimates within your time windows. Traffic and arrival forecasts for each place show once you look for rest stops.</p>'+(rows.length?'<button type="button" class="btn tonal" id="tDayFind">Find rest stops near these</button>':'')+'</div>';
  }
  function windowDestination(i){return windows.config().destinations&&windows.config().destinations[i]||{};}
  function windowRoutes(){return choiceLists().map(function(list,i){return list.map(function(a,k){var m=T.buildRoute(a,carModel());return {key:RouteChoices.key(i,a),index:k,raw:a,name:a.description||'Route '+(k+1),model:m};});});}
  function windowRows(roads,bounds){
    var lists=windowRoutes(),out=[],policies=[];if(KIND()==='ev'&&window.EVCharging&&model)try{policies=EVCharging.policies(S.trip,route.stops,Garage.car(),model,Garage.tank(),ChargerData.referencePrice('ev'));}catch(e){}
    var specs=lists.map(function(list,i){var d=windowDestination(i-1),next=windowDestination(i),charge=policies.find(function(p){return p.index===i;}),delay=charge?T.destinationCharge(charge,0,Garage.tank()).minutes:0,rest=route&&route.stops[i+1]&&route.stops[i+1].rest,minimum=rest?(rest.overlap===false?(+rest.minimumRest||0)+delay:Math.max(+rest.minimumRest||0,delay)):0,originRest=i&&route.stops[i].rest;return {window:i&&d.leaveStart&&d.leaveEnd?{start:+new Date(d.leaveStart),end:+new Date(d.leaveEnd)}:originRest&&originRest.pendingTiming&&originRest.overnight&&Number.isFinite(originRest.leaveEarliest)&&Number.isFinite(originRest.nightEnd)?{start:originRest.leaveEarliest,end:originRest.nightEnd}:null,delayMin:minimum,minMinutes:Math.min.apply(null,list.map(function(r){return r.model.durationSec/120;})),maxMinutes:Math.max.apply(null,list.map(function(r){return r.model.durationSec/60*3;})),delayMax:Math.max(KIND()==='ev'?240:60,delay||0,minimum,rest&&+rest.maximumStay||0)+(+next.wait||0)};}),ranges=TimeWindows.ranges(bounds.depart,specs);
    lists.forEach(function(list,i){var span=Object.assign({},ranges[i]);if(bounds.arrival)span.end=Math.min(span.end,bounds.arrival.end);if(span.end<span.start)return;roads.filter(function(r){return r.leg===i;}).forEach(function(r){TimeWindows.hours(span.start,span.end,TimeWindows.QUARTER).forEach(function(t){if(windowNoLeave(i,t))return;out.push(Object.assign({},r,{depart:t,slotMs:TimeWindows.QUARTER,arrive:t+r.model.durationSec*1000}));});});});return out;
  }
  // Warnings the AI hasn't rated yet: wait for the model (it loads in the background) and rate them; unique warnings only
  // reach it once (RouteWx keeps one verdict per warning). With no usable model, the warning's own words are final.
  function settledWords(reading){var hz=(reading.hazards||[]).map(function(h){return h.aiPending?Object.assign({},h,{aiPending:false}):h;});return Object.assign({},reading,{hazards:hz,stats:Object.assign({},reading.stats,{aiPending:0}),alerts:(reading.alerts||[]).map(function(a){return a.aiPending?Object.assign({},a,{aiPending:false}):a;})});}
  async function windowRerate(reading,valid){if(!reading||!reading.stats||!reading.stats.aiPending)return reading;if(!aiCan())return settledWords(reading);hzWarm();for(var t0=Date.now();Severity.state()!=='ready';){if(!aiCan())return settledWords(reading);if(valid&&!valid())throw Error('Weather reading cancelled');if(Date.now()-t0>180000)return reading;await new Promise(function(r){setTimeout(r,500);});}
    var r=await RouteWx.rerate(reading,Severity.compare,function(f){return window.US_COUNTIES&&US_COUNTIES[f];},90000);return Object.assign({},reading,r,{alerts:reading.alerts,dense:reading.dense,forecast:reading.forecast});}
  async function windowRead(row,stops,control){
    control=control||{};hzWarm();var m=row.model||T.buildRoute(row.raw,carModel()),p=traffic&&traffic.profile(row.raw,row.depart);if(p&&!row.actual)m=Traffic.overlay(m,p);
    // A changed-condition acknowledgement reruns recommendation selection. Reuse
    // only this run's exact route, clocks, traffic sections and stop durations;
    // never infer that a different departure has the same forecast.
    var run=schedulePlanning,memo=run&&row.actual&&!control.preview&&(run.readings||(run.readings=new Map())),memoKey=memo&&JSON.stringify([row.routeKey,row.depart,m.totalMi,m.segs.map(function(s){return [s.from,s.to,s.t0,s.t1];}),stops||[]]),prior=memo&&memo.get(memoKey);
    if(prior&&Date.now()-prior.at<600000)return prior.value;
    var session=windows.current();if(!session.wx)session.wx=new Map();function get(url,note){var hit=session.wx.get(url);if(hit&&Date.now()-hit.at<=600000){if(note)note('saved');}else{var mine={at:Date.now(),value:wxGet(url,note)};hit=mine;session.wx.set(url,mine);mine.value.then(function(r){if((!(r&&r.body)||r.partialError)&&session.wx.get(url)===mine)session.wx.delete(url);},function(){if(session.wx.get(url)===mine)session.wx.delete(url);});}return hit.value;}
    var sourceValid=control.valid||function(){return windows.current()===session;},validatedAt=0,stillValid=true;
    function valid(){var now=Date.now();if(!validatedAt||now-validatedAt>=50){validatedAt=now;stillValid=sourceValid();}return stillValid;}
    if(!session.geometry)session.geometry=new WeakMap();var shape=control.geometryModel||m,geometry=session.geometry.get(shape);
    if(!geometry){geometry=RouteWx.prepare(shape,{stateAt:window.Limits&&Limits.stateAt,valid:valid});session.geometry.set(shape,geometry);geometry.catch(function(){session.geometry.delete(shape);});}
    var prepared=await geometry;
    var estimates=stops==null&&!row.actual?windowRestPreview(row,m,session):null;
    if(!session.parsed)session.parsed=new Map();
    async function checkedGet(url,note){if(!valid())throw Error('Weather reading cancelled');var r=await get(url,note);if(!valid())throw Error('Weather reading cancelled');return r;}
    var r=await RouteWx.forRoute(m,checkedGet,{depart:row.depart,stops:stops||estimates||[],prepared:prepared,parsed:session.parsed,valid:valid,onProg:control.progress,stateAt:window.Limits&&Limits.stateAt,counties:loadCounties,countyOf:function(f){return window.US_COUNTIES&&US_COUNTIES[f];},compare:aiCan()&&Severity.state()==='ready'?Severity.compare:null});
    if(!control.preview&&r.temperatures){if(!session.climate)session.climate=new Map();session.climate.set(row.routeKey,r.temperatures);}var reading={hazards:r.hazards,stats:r.stats,temps:r.temps,error:r.error,restEstimates:estimates,sunsets:RouteDusk.sunsets(m,row.depart,stops||estimates)};if(memo&&!r.error&&!(r.stats&&r.stats.errors)&&!(r.stats&&r.stats.aiPending)){if(memo.size>=16)memo.delete(memo.keys().next().value);memo.set(memoKey,{at:Date.now(),value:reading});}return reading;
  }
  function approvedWindowHours(s){return JSON.stringify(s.rows.filter(function(r){return s.consent.allowed(r);}).map(function(r){return [r.routeKey,r.depart];}).sort());}
  function windowReviewComplete(s){
    var reviewedCheckpoint=reviewCheckpoint&&reviewCheckpoint.owner===route;
    if(resumeStopsCheckpoint(s)){
      compareReviewed=Date.now();compareReviewKey=compareSafetyKey();compareReviewProof={context:compareReviewContext(),routes:choiceLists().map(function(list,i){return list.filter(function(a){return s.consent.roadAllowed(i,RouteChoices.key(i,a));}).map(function(a){return RouteChoices.key(i,a);});})};compareCapture();A.save();return;
    }
    if(reviewedCheckpoint)result=null;
    S.trip.altCompare=true;var lists=choiceLists();S.trip.routeChoices={};lists.forEach(function(list,i){var allowed=s.rows.filter(function(r){return r.leg===i&&s.consent.allowed(r);});list.forEach(function(a){var key=RouteChoices.key(i,a);S.trip.routeChoices[key]={consider:allowed.some(function(r){return r.routeKey===key;}),goal:windows.config().priority};});if(legsMode())route.legs[i].sel=allowed[0].index;else altSel=allowed[0].index;});
    if(legsMode()){rebuildAlts();altSel=0;}rawRoute=alts[altSel];model=buildModel(rawRoute,carModel());S.trip.depart=windowLocal(s.rows.filter(function(r){return r.leg===0&&s.consent.allowed(r);})[0].depart);S.trip.departNow=false;
    compareReviewed=Date.now();compareReviewKey=compareSafetyKey();compareReviewProof={context:compareReviewContext(),routes:lists.map(function(list,i){return list.filter(function(a){return S.trip.routeChoices[RouteChoices.key(i,a)].consider;}).map(function(a){return RouteChoices.key(i,a);});})};choiceComplete=true;compareCapture();A.save();
  }
  // exact: finalists read their own departure; previews may use forecasts blended between nearby departures.
  async function windowModel(path,valid,exact){
    var sel=path.map(function(r){return r.index;}),run=schedulePlanning,cache=run&&(run.geometry||(run.geometry=new Map())),key=sel.join('|'),saved=cache&&cache.get(key),raw=saved?saved.raw:recommendationRaw(sel),base=saved?saved.base:T.buildRoute(raw,carModel()),rows=[],missing=false,from=0;if(cache&&!saved)cache.set(key,{raw:raw,base:base});
    function legModel(i){
      var row=path[i],session=windows.current(),timings=session.legTimings||(session.legTimings=new Map()),smallKey=row.routeKey+'|'+row.depart,timingKey=(exact?'':'~')+smallKey,hit=timings.get(timingKey),small=session.delayForecasts&&session.delayForecasts.get(smallKey),leg;
      if(small&&!(exact&&small.profile.approximate)&&(traffic.freshForecast?traffic.freshForecast(small.profile,row.model):(run?small.at>=run.started-600000:Date.now()-small.at<600000)))leg=Promise.resolve(Traffic.overlay(row.model,small.profile));
      else {if(!hit||(run?hit.at<run.started-600000:Date.now()-hit.at>600000)){hit={at:Date.now(),value:trafficPrepare(row.raw,row.model||T.buildRoute(row.raw,carModel()),row.depart,{valid:valid,approximate:!exact}).catch(function(e){timings.delete(timingKey);throw e;})};timings.set(timingKey,hit);}leg=hit.value;}
      leg.catch(function(){});return {leg:leg,row:row,session:session,timings:timings,timingKey:timingKey};
    }
    // The legs' departures are known, so their traffic is read together (one after the other took twice as long).
    var parts=path.map(function(_,i){return legModel(i);});
    for(var i=0;i<path.length;i++){
      var part=parts[i],row=part.row,session=part.session,timings=part.timings,timingKey=part.timingKey,leg=await part.leg;
      if(windows.config().earlyEnabled&&session.trafficBaselines){var baseMinutes=session.trafficBaselines.get(row.routeKey);row.trafficDelay=leg.traffic&&!leg.trafficUnavailable&&Number.isFinite(baseMinutes)?Math.max(0,leg.durationSec/60-baseMinutes):null;}if(leg.trafficUnavailable)timings.delete(timingKey);var to=base.legEnds[i]||base.totalMi,scale=(to-from)/leg.totalMi,profile=leg.traffic;
      if(!profile)missing=missing||!!(traffic&&traffic.enabled());
      (profile?profile.rows:leg.segs.map(function(s){return {from:s.from,to:s.to,seconds:s.t1-s.t0,trafficMph:null,forecast:false};})).forEach(function(r){rows.push(Object.assign({},r,{from:from+r.from*scale,to:from+r.to*scale}));});from=to;
    }
    var m=Traffic.overlay(base,{source:missing?'Mixed traffic and route estimates':'Hourly route timing',rows:rows,depart:path[0].depart,at:Date.now()});if(missing)m.trafficUnavailable={reason:'Some selected roads lack a verified traffic forecast'};applyChoiceLimits(m,sel);return {model:m,raw:raw,sel:sel};
  }
  function windowOptions(bundle,g,path,start){
    var m=bundle.model,o=makeBaseOpts(m,g.cands,startFuel(m),bundle.raw),from=0,temps=[],climate=windows.current().climate;
    o.rewardDepartAt=start||path[0].depart;o.legDepartures=path.map(function(r,i){var d=windowDestination(i-1);return !i?o.rewardDepartAt:d.leaveStart&&d.leaveEnd||(+d.wait||0)>0?r.depart:null;});o.waits=path.slice(1).map(function(r,i){return o.legDepartures[i+1]==null?null:{d:m.legEnds[i],at:o.legDepartures[i+1]};}).filter(Boolean);
    o.legSlots=path.map(function(r){return {depart:r.depart,slotMs:TimeWindows.slotWidth(r)};});   // kept with the plan: a traffic refresh accepts what planning accepted
    path.forEach(function(row,i){var to=m.legEnds[i]||m.totalMi,scale=(to-from)/row.model.totalMi;((climate&&climate.get(row.routeKey))||[]).forEach(function(p){temps.push({mi:from+p.mi*scale,hours:p.hours});});from=to;});
    if(o.propulsionContext){o.propulsionContext=Object.assign({},o.propulsionContext,{departAt:o.rewardDepartAt,waitAt:null,waits:o.waits,weather:temps});}
    else{var sf=speedFn(),secs=flatSecs(m);if(sf&&secs.length){var offsets=secs.map(function(sc){return Garage.ruleOff(sc.limit);});o.model=T.withSpeeds(m,T.speedRates(secs,offsets,sf.f,sf.lo,sf.hi));o.drivingRates=T.speedRates(secs,offsets,function(v){return v;},sf.lo,sf.hi);}}
    o.rewardPriceAt=function(c,model,stops){var arrival=new Date(T.travelClock(model,c.d,o.rewardDepartAt,stops,o.waits,o));if(c.est||!c.station||c.station.brand!=='citgo')return Object.assign({},c,{rewardMonth:P.monthKey(arrival)});return P.tripPrice(c.station,gradeOf(),S,new Date(),arrival)||c;};return o;
  }
  async function windowConditions(path,o,p,changed,valid){
var timeline=windowTimeline(o,p),cfg=windows.config(),conditions=[];
        for(var i=0;i<timeline.length;i++){
          var t=timeline[i],row=path[i],dest=windowDestination(i-1),leave=i&&dest.leaveStart&&dest.leaveEnd?{start:+new Date(dest.leaveStart),end:+new Date(dest.leaveEnd)}:null,previous=i?timeline[i-1]:null;
          if(!TimeWindows.inSlot(t.depart,row)||previous&&(leave?(t.depart<leave.start||t.depart>leave.end):t.waitMinutes>(+dest.wait||0)+1e-7))return null;
          var arrival=windows.arrivals()[i];if(arrival&&(t.arrive<arrival.start||t.arrive>arrival.end))return null;
          var lm=Traffic.slice(o.model,t.from,t.to),stops=windowStopsOf(o,p,t,i),reading=await windowRead(Object.assign({},row,{depart:t.depart,model:lm,actual:true}),stops),sig=TimeWindows.signature(reading),decision=windows.current().consent.decision(row,sig);
          conditions.push(Object.assign({},t,{routeKey:row.routeKey,signature:sig,reading:reading,raw:row.raw,model:row.model,index:row.index}));
          // An hour you already approved whose forecast moved on asks again only for something extreme (tornado, flooding, tropical storm, a severe warning).
          // A hazard you picked for automatic decline is never accepted here: it is shown again, crossed out, unless you restored that time.
          // Its signature holds hazards, not temperatures: an approved hour that turns out over your No-A/C limit is asked again too.
          var hits=windows.declines(row,reading),crossed=hits.length>0&&(decision==null||decision===true&&hits.some(function(h){return h.kind==='noac';}));if(crossed)decision=null;
          if(decision==null&&!crossed&&windows.current().consent.allowed(row)&&!windowExtreme(reading)&&!RouteWx.tireRisk(TirePolicy.snapshot(Garage.car(),TireMath),reading.hazards||[]).tires.length){windows.current().consent.answer({rows:[row],signature:sig},true);decision=true;LG.debug('timing','Forecast changed on an approved hour: accepted (nothing extreme)',{leg:i});}
          if(decision==null&&!crossed&&!(reading.hazards||[]).length&&!TimeWindows.screeningIssues(reading).length&&!RouteWx.tireRisk(TirePolicy.snapshot(Garage.car(),TireMath),reading.hazards||[]).tires.length){windows.current().consent.answer({rows:[row],signature:sig},true);decision=true;}
          if(decision!==true){if(decision==null)changed.set(TimeWindows.signature({hazards:[]})+'|'+i+'|'+row.routeKey+'|'+row.depart+'|'+sig,Object.assign({},conditions[conditions.length-1],{leg:i,depart:row.depart,actualDepart:t.depart,crossedOut:crossed}));return null;}
        }
return conditions;
  }
  /** The first leg of a quickly planned trip that meets a hazard you decline automatically, at the hour you'd be there; null when none does. */
  async function windowCrossed(path,o,p,valid){
    if(!windows.declining())return null;var timeline=windowTimeline(o,p);
    for(var i=0;i<timeline.length;i++){
      var t=timeline[i],row=path[i],reading=await windowRead(Object.assign({},row,{depart:t.depart,model:Traffic.slice(o.model,t.from,t.to),actual:true}),windowStopsOf(o,p,t,i));if(!valid())return null;
      var hits=windows.declines(row,reading),decision=windows.current().consent.decision(row,TimeWindows.signature(reading));
      if(hits.length&&(decision!==true||hits.some(function(h){return h.kind==='noac';})))return windowChanged(row,t,i,reading);
    }return null;
  }
  function windowStopsOf(o,p,t,i){return p.stops.filter(function(s){return (s.c.leg||0)===i;}).map(function(s){return {mi:s.c.d-t.from,min:T.stopDelay(o,s)};}).concat((t.estimatedRestStops||[]).map(function(r){return {mi:r.d-t.from,min:r.minutes};}));}
  function windowChanged(row,t,i,reading){return Object.assign({},t,{routeKey:row.routeKey,signature:TimeWindows.signature(reading),reading:reading,raw:row.raw,model:row.model,index:row.index,leg:i,depart:row.depart,actualDepart:t.depart});}
  function windowExtreme(reading){return (reading&&reading.hazards||[]).some(function(h){return /^(tornado|flood|tropical)$/.test(h.kind)||h.kind==='alert'&&h.level===2;});}
  function windowTimelineFits(timeline){return !windowMiss(timeline);}
  /** The first way a planned timeline misses the windows: {why: early | late | leave | wait, leg, ms}; null when it fits. */
  // "Don't leave between" hours (Trip time windows): leaving the start, or a destination whose departure you choose
  // (a departure window). Local time at that place; an immediate onward departure isn't a choice, so it isn't held.
  function windowNoLeave(i,t){var point=route&&route.stops[i],cfg=windows.config(),rules=cfg.noLeave;if(!point||TripStops.isRest(point)||!rules||!rules.length||i&&!windowDestination(i-1).leaveStart)return null;var z=windowPointZone(i),g=cfg.noLeaveSkips&&TripStops.group(route,i),excluded=g&&cfg.noLeaveSkips[TripStops.nightKey(route,g)];return z&&window.WindowClock?TimeWindows.noLeave(WindowClock.wall(t,z),rules,excluded):null;}
  function windowMiss(timeline){var arrivals=windows.arrivals();for(var i=0;i<timeline.length;i++){var t=timeline[i],a=arrivals[i],d=windowDestination(i-1);
    if(windowNoLeave(i,t.depart))return {why:'noLeave',leg:i};
    if(i&&d.leaveStart&&d.leaveEnd){var ls=+new Date(d.leaveStart),le=+new Date(d.leaveEnd);if(t.depart>le)return {why:'leave',leg:i};}else if(i&&t.waitMinutes>(+d.wait||0)+1e-7)return {why:'wait',leg:i};
    if(t.missedRests&&t.missedRests.length)return {why:'rest',leg:i};var lo=t.arrive,hi=t.arrive;
    if(a&&hi<a.start)return {why:'early',leg:i,ms:a.start-hi};if(a&&lo>a.end)return {why:'late',leg:i};}return null;}
  function windowTimeline(o,p){
    // 0.0.646: daytime rests (windowPlan.daytime) are planned through the same rest timeline as nightly rests.
    var c=windows.config(),day=windowDaytime(c),hrs=hoursUI&&hoursUI.windowHours(true);if(c.planningMode!=='overnight'&&!day&&!hrs)return T.scheduleTimeline(o,p);
    var arrivals=windows.arrivals(),nightly=c.planningMode==='overnight'&&!hrs?Overnight.defaults(c.overnight):null,ends=o.model.legEnds;
    return WindowSchedule.plannedTimeline(o,p,(ends&&ends.length?ends:[o.model.totalMi]).map(function(_,i){
      var group=TripStops.group(route,i),key=group&&TripStops.nightKey(route,group),skips=(c.driveThroughNights&&c.driveThroughNights[key]||[]).slice();
      // A selected rest already contributes its real stay to this group.
      if(group)route.stops.slice(group.start+1,group.end+1).forEach(function(p){if(p.rest&&p.rest.nightDate)skips.push(p.rest.nightDate);});
      return {zone:windowPointZone(i),point:route.stops[i],nightly:nightly,daytime:day,deadline:arrivals[i]&&arrivals[i].end,hours:hrs,skips:skips};
    }));
  }
  function windowRestPreview(row,m,session){
    var c=windows.config(),day=windowDaytime(c),night=c.planningMode==='overnight';
    var i=row.leg,hrs=hoursUI&&hoursUI.windowHours(!i);if(!night&&!day&&!hrs||!route||!(m.durationSec>0))return null;
    var context=(session.restPreviews||(session.restPreviews=[]))[i];
    if(!context){
      var g=TripStops.group(route,i),key=g&&TripStops.nightKey(route,g),skips=(c.driveThroughNights&&c.driveThroughNights[key]||[]).slice();
      if(g)route.stops.slice(g.start+1,g.end+1).forEach(function(p){if(p.rest&&p.rest.nightDate)skips.push(p.rest.nightDate);});
      var zone=windowPointZone(i)||c.windowTimes&&c.windowTimes.zones&&c.windowTimes.zones[i],arrival=windows.arrivals()[i];
      context=session.restPreviews[i]={zone:zone,point:route.stops[i],midpointRest:true,daytime:day,nightly:night?session.previewNightly||(session.previewNightly=Overnight.defaults(c.overnight)):null,deadline:arrival&&arrival.end,skips:skips};
    }
    context.hours=hrs;var parts=WindowSchedule.restParts([{kind:'drive',minutes:m.durationSec/60}],row.depart,context,context.nightly,context.deadline==null?Infinity:context.deadline,context.skips);
    var drive=0,out=[];
    parts.forEach(function(part){
      if(part.kind==='drive'){drive+=part.minutes;return;}
      if(part.kind!=='rest')return;
      var lo=0,hi=m.totalMi;
      for(var k=0;k<24;k++){var mid=(lo+hi)/2;if(m.timeTo(mid)<drive*60)lo=mid;else hi=mid;}
      out.push({mi:(lo+hi)/2,min:part.minutes});
    });
    return out;
  }
  function windowRestRange(i,t){
    var c=windows.config(),day=windowDaytime(c),hrs=hoursUI&&hoursUI.windowHours(!i);
    // hours used on earlier legs, and fuel stops that count as breaks, can move this either way
    if(hrs){var hr=DrivingHours.insert([{kind:'drive',minutes:Math.max(0,(t.arrive-t.depart)/60000)}],hrs).reduce(function(n,p){return p.kind==='rest'?n+p.minutes:n;},0),dr=day?DaytimeRest.points(Math.max(0,(t.arrive-t.depart)/60000),day).length*day.minutes:0;return {min:Math.max(0,hr-30),max:hr+dr+(i?DrivingHours.RULES.freight.off+hrs.check+30:0)};}
    if(c.planningMode!=='overnight'){if(!day)return {min:0,max:0};var n=DaytimeRest.points(Math.max(0,(t.arrive-t.depart)/60000),day).length*day.minutes;return {min:0,max:n};}
    var g=TripStops.group(route,i),skips=g&&c.driveThroughNights&&c.driveThroughNights[TripStops.nightKey(route,g)]||[],
      parts=WindowSchedule.restParts([{kind:'drive',minutes:Math.max(0,(t.arrive-t.depart)/60000)}],t.depart,{zone:windowPointZone(i),point:route.stops[i]},Overnight.defaults(c.overnight),Infinity,skips),
      rest=parts.filter(function(p){return p.kind==='rest';}).reduce(function(n,p){return n+p.minutes;},0);
    return {min:rest,max:rest};
  }
  function windowAlign(path,timeline){var session=windows.current(),rows=session.rows;return path.map(function(r,i){return rows.find(function(x){return x.leg===i&&x.routeKey===r.routeKey&&TimeWindows.inSlot(timeline[i].depart,x)&&session.consent.allowed(x);});});}
  // Why checked trips were set aside, so a failed search can say which constraint stopped it (and the log can too).
  var windowRejects={},windowMissSeen={};
  // The first trip set aside for each reason, with its times (UTC) and the nights' rest estimate, for the log.
  function windowMissSample(miss,timeline){if(windowMissSeen[miss.why])return;var i=miss.leg,t=timeline[i],a=windows.arrivals()[i],iso=function(x){return Number.isFinite(+x)&&+x?new Date(+x).toISOString():null;};windowMissSeen[miss.why]={leg:i,depart:iso(t&&t.depart),arrive:iso(t&&t.arrive),restMinutes:t&&t.restMinutes||0,missedRests:t&&t.missedRests||[],windowStart:iso(a&&a.start),windowEnd:iso(a&&a.end),startAt:iso(timeline[0]&&timeline[0].depart)};}
function windowReject(why){windowRejects[why]=(windowRejects[why]||0)+1;return null;}
  var WINDOW_WHY={declined:'they meet a hazard you decline automatically',rest:'a nightly rest could not fit its arrival, departure and minimum-stay bounds',passed:'its departure hour had already passed',tolls:'it used paid tolls your toll setting does not allow',stations:'station coverage for that road was missing',limits:'speed limits did not load',plan:'no fuel plan worked',reserve:'it started below your reserve',windows:'arrival or departure fell outside your time windows',noLeave:'it left during hours you chose not to leave',early:'it reached a destination before its arrival window even when leaving as late as allowed',late:'it reached a destination after its arrival window',leave:'it reached a stop after the time you need to leave it',wait:'it waited longer than you allow at a destination',hours:'stops or waits moved it out of the approved hours',trafficDelay:'traffic exceeded the delay allowance',trafficForecast:'a traffic forecast was unavailable',conditions:'conditions changed and need your review'};
  function windowRejectText(){var keys=Object.keys(windowRejects).sort(function(a,b){return windowRejects[b]-windowRejects[a];}).slice(0,2);return keys.length?' Most checked trips were set aside because '+keys.map(function(k){return (WINDOW_WHY[k]||k)+' ('+windowRejects[k]+')';}).join('; ')+'.':'';}
  async function windowEvaluate(originalPath,valid,changed,optimize,attempt){
    var began=performance.now(),phase={modelMs:0,optionsMs:0,skippedReserve:0,kernelMs:0,kernelWaitMs:0,conditionsMs:0,plans:0,previewStations:0,stations:0},path=originalPath.slice();if(!valid())return null;
    // The first approved hour may have begun while screening ran: plan from now (next minute) inside that hour, not from its start.
    var now=nowFloor(),start=Math.max(path[0].depart,now);if(start>=path[0].depart+TimeWindows.slotWidth(path[0]))return windowReject('passed');
    var run=schedulePlanning,finals=run&&(run.finalPlans||(run.finalPlans=new Map())),finalKey=JSON.stringify([start,path.map(function(r){return [r.routeKey,r.depart];})]),prior=optimize&&finals&&finals.get(finalKey);
    if(prior&&Date.now()-prior.at<2700000){var reused=prior.value,checked=await windowConditions(reused.path,reused.opts,reused.plan,changed,valid);if(!valid()||!checked)return null;reused.legs=checked;reused.weather=checked.reduce(function(n,r){return n+TimeWindows.weatherScore(r.reading);},0);LG.debug('timing','Finalist fuel plan reused',{stations:reused.opts.cands.length});return reused;}
    if(!tollPolicyCheck(recommendationRaw(path.map(function(r){return r.index;}))).ok)return windowReject('tolls');
    var bundle=await windowModel(path,valid,optimize),m=bundle.model,cache=schedulePlanning&&(schedulePlanning.candidates||(schedulePlanning.candidates=new Map())),geometryKey=bundle.sel.join('|'),g=cache&&cache.get(geometryKey);if(!g){g=cachedChoiceCandidates(bundle.raw,m);if(cache&&g)cache.set(geometryKey,g);}phase.modelMs=Math.round(performance.now()-began);if(!g||g.guessed){LG.debug('timing','Candidate lacks verified station coverage',{selected:bundle.sel,missing:!g,guessed:!!(g&&g.guessed),knownLegs:choiceCandidates.size});return windowReject('stations');}
    if(!m._lim||m._lim==='loading'){
      var limits=choiceLimitModels(bundle.sel);
      startChoiceLimits(limits);
      await waitChoiceLimits(limits,valid);
      if(!valid())return null;
      if(!applyChoiceLimits(m,bundle.sel,limits))return windowReject('limits');
    }
    if(KIND()!=='gas'){var pool=choicePool,stations=(pool.official||[]).concat.apply(pool.official||[],pool.google||[]),exact=await gatherAlt([m],function(){},{},{localOnly:true,skipNetworkPrices:true,google:[{list:mergeRouteStations(stations)}]},[bundle.raw]);g=exact.per[0];}
    if(!tollPolicyCheck(bundle.raw).ok)return windowReject('tolls');var priority=planningPriority(Garage.car()),toll=tripTolls(bundle.raw);
    var templateAt=performance.now(),template=windowOptions(bundle,g,path,start);phase.optionsMs=Math.round(performance.now()-templateAt);
    async function params(x){
      var o=Object.assign({},template,{legDepartures:template.legDepartures.slice(),waits:template.waits.map(function(w){return Object.assign({},w);}),propulsionContext:template.propulsionContext&&Object.assign({},template.propulsionContext)});
      if(o.propulsionContext)o.propulsionContext.waits=o.waits;
      o.rewardPriceAt=function(c,model,stops){var arrival=new Date(T.travelClock(model,c.d,o.rewardDepartAt,stops,o.waits,o));if(c.est||!c.station||c.station.brand!=='citgo')return Object.assign({},c,{rewardMonth:P.monthKey(arrival)});return P.tripPrice(c.station,gradeOf(),S,new Date(),arrival)||c;};
setReserve(o,x.buffer*m.combGpm);o.maxDetourMin=x.detour;o.objective=priority==='time'?'time':null;o.lite=true;if(o.startGal+1e-7<o.bufferGal){phase.skippedReserve++;return windowReject('reserve');} // Screening and parameter sweeps do not need alternative-stop explanations.
      var full=o.cands,selected=T.previewCandidates(o);o.cands=selected;phase.stations=Math.max(phase.stations,full.length);phase.previewStations=Math.max(phase.previewStations,selected.length);
      async function runPlan(){var p=await planAsync(o,valid,10),tm=o._plannerTiming;phase.plans++;if(tm){phase.kernelMs+=tm.runMs;phase.kernelWaitMs+=tm.waitMs;}return p;}
      var p=await runPlan();if(!valid())return null;
      // A sampled pool may miss a bridge or an eligibility tier. Never declare
      // an infeasible trip on that evidence alone.
      if((!p.ok||p.firstDip)&&selected.length<full.length){o.cands=full;p=await runPlan();if(!valid())return null;}
      if(!p.ok){LG.debug('timing','Candidate fuel plan rejected',{reason:p.propulsionReason||'Fuel reserve or station reachability',restTimingInvalid:!!p.restTimingInvalid,candidates:o.cands.length});return windowReject(p.restTimingInvalid?'rest':'plan');}if(p.firstDip)return windowReject('reserve');var timeline=windowTimeline(o,p),miss=windowMiss(timeline);
      // Arriving before a destination window: move its nearest independently adjustable departure. Traffic,
      // reserves and stops come from this approved hour; a start pushed into another hour is re-planned on that hour's
      // forecast by the alignment below. Never past the trip's latest departure.
      // A later start can cross one more night (one more rest), so a full shift may overshoot into "late": then try
      // starts between the last early one and that one (the timeline is cheap to rebuild; the plan isn't redone).
      var brackets={};
      for(var shift=0;miss&&shift<24;shift++){
        var anchor=miss.leg;
        while(anchor>0){var destination=windowDestination(anchor-1);if(destination.leaveStart&&destination.leaveEnd)break;anchor--;}
        var bounds=anchor?{start:+new Date(destination.leaveStart),end:+new Date(destination.leaveEnd)}:windows.bounds().depart,
            at=timeline[anchor].depart,bracket=brackets[anchor]||(brackets[anchor]={}),next;
        if(miss.why==='early'){bracket.early=at;next=bracket.late!=null?Math.round((at+bracket.late)/120000)*60000:Math.min(bounds.end,at+Math.ceil(miss.ms/60000)*60000);}
        else if((miss.why==='late'||miss.why==='rest')&&bracket.early!=null){bracket.late=at;next=Math.round((bracket.early+at)/120000)*60000;}else break;
        if(!(next>(bracket.early||0))||next===at||next>bounds.end||next<bounds.start||bracket.late!=null&&next>=bracket.late)break;
        if(anchor===0){o.rewardDepartAt=next;if(o.propulsionContext)o.propulsionContext.departAt=next;}
        o.legDepartures[anchor]=next;
        var distance=anchor?o.model.legEnds[anchor-1]:0;
        o.waits=o.waits.filter(function(w){return Math.abs(w.d-distance)>.001;});
        if(anchor)o.waits.push({d:distance,at:next});
        if(o.propulsionContext)o.propulsionContext.waits=o.waits;
        timeline=windowTimeline(o,p);miss=windowMiss(timeline);
      }
      if(miss){windowMissSample(miss,timeline);return windowReject(miss.why);}var leave=o.rewardDepartAt;
      var finish=timeline[timeline.length-1].ready,cost=choiceCost({plan:p,startGal:o.startGal});return {cost:cost==null?null:cost+(toll.cost||0),tollUnknown:toll.cost==null,minutes:(finish-leave)/60000,weather:path.reduce(function(n,r){return n+TimeWindows.weatherScore(r.reading);},0),waitMinutes:timeline.reduce(function(n,t){return n+t.waitMinutes;},0),depart:leave,legs:timeline,plan:p,opts:o,bundle:bundle,candidates:g,buffer:x.buffer,detour:x.detour};
    }
    var best=optimize?await AutoTrip.search({floor:bufFloor(),buffer:tripBuf(),detour:Math.max(1,Math.min(30,+S.trip.maxDetourMin||10)),detours:DET_STEPS,priority:priority,width:Planner.size(),valid:valid,evaluate:params}):await params({buffer:bufFloor(),detour:30});
    if(!best||!valid())return null;
    if(optimize){best.opts.cands=g.cands;best.opts.lite=false;best.plan=await planAsync(best.opts,valid,10);var tm=best.opts._plannerTiming;phase.plans++;if(tm){phase.kernelMs+=tm.runMs;phase.kernelWaitMs+=tm.waitMs;}if(!valid()||!best.plan.ok||best.plan.firstDip)return null;}
    var timeline=windowTimeline(best.opts,best.plan),finalMiss=windowMiss(timeline);if(finalMiss){windowMissSample(finalMiss,timeline);return windowReject(finalMiss.why);}var aligned=windowAlign(path,timeline);if(aligned.some(function(r){return !r;}))return windowReject('hours');
    if(aligned.some(function(r,i){return r.depart!==path[i].depart;})){if((attempt||0)>=3)return windowReject('hours');return windowEvaluate(aligned,valid,changed,optimize,(attempt||0)+1);}
    best.trafficDelay=path.reduce(function(n,r){return n+(Number.isFinite(r.trafficDelay)?r.trafficDelay:trafficLocalRun?0:Infinity);},0);
    if(run&&run.trafficLimit!=null){
      if(!Number.isFinite(best.trafficDelay))return windowReject('trafficForecast');
      if(best.trafficDelay>run.trafficLimit+1e-7)return windowReject('trafficDelay');
    }
    best.path=path;best.phase=phase;
    if(!optimize){LG.debug('timing','Candidate planning phases',phase);return best;}
    best.minutes=(timeline[timeline.length-1].ready-best.depart)/60000;var energy=choiceCost({plan:best.plan,startGal:best.opts.startGal});best.cost=energy==null?null:energy+(toll.cost||0);best.tollUnknown=toll.cost==null;
    if(finals){if(finals.size>=4)finals.delete(finals.keys().next().value);finals.set(finalKey,{at:Date.now(),value:best});}
    var verifying=performance.now(),verified=await windowConditions(path,best.opts,best.plan,changed,valid);phase.conditionsMs=Math.round(performance.now()-verifying);LG.debug('timing','Finalist planning phases',phase);if(!verified)return valid()?windowReject('conditions'):null;best.legs=verified;best.weather=verified.reduce(function(n,r){return n+TimeWindows.weatherScore(r.reading);},0);return best;
  }
  function windowEstimate(row){
    var session=schedulePlanning&&schedulePlanning.session||windows.current(),cache=session.estimateCache||(session.estimateCache=new Map()),proxy=cache.get(row.routeKey),m=row.model;
    if(!proxy){var kind=KIND(),capacity=Garage.tank(),energy=m.totalMi*m.combGpm,stops=Math.max(0,Math.ceil(Math.max(0,energy-startFuel(m)+bufFloor()*m.combGpm)/Math.max(.001,capacity-bufFloor()*m.combGpm))),g=choiceCandidates.get(row.routeKey),prices=(g&&g.cands||[]).map(function(c){return c.price;}).filter(function(p){return Number.isFinite(p)&&p>=0;}),rate=prices.length?prices.reduce(function(n,p){return n+p;},0)/prices.length:Number(kind==='gas'?S.trip.tankPrice:ChargerData.referencePrice(kind)),toll=tripTolls(row.raw).cost;
      if(!Number.isFinite(rate)||rate<0)rate=kind==='ev'?.4:kind==='h2'?30:4;
      proxy={cost:energy*rate+(Number.isFinite(toll)?toll:0),tollUnknown:toll==null,service:stops*(kind==='ev'?35:kind==='h2'?12:10)};cache.set(row.routeKey,proxy);}
    var profile=traffic&&traffic.profile(row.raw,row.depart);return {cost:proxy.cost,tollUnknown:proxy.tollUnknown,minutes:(Number.isFinite(row.forecastMinutes)?row.forecastMinutes:(profile?profile.seconds:m.durationSec)/60)+proxy.service};
  }
  // Prompt only for a substantial amount of missing traffic. A changed route can still reuse its stored road sections.
  async function windowStoredTraffic(legs,session,valid){if(!traffic||!traffic.cachedForecast)return;var forecasts=session.delayForecasts||(session.delayForecasts=new Map());var rows=[].concat.apply([],legs).filter(function(r){return session.consent.allowed(r);}),began=Date.now();for(var row of rows){if(Date.now()-began>12){await breathe();if(valid&&!valid())return;began=Date.now();}var m=row.model||T.buildRoute(row.raw,carModel()),p=traffic.cachedForecast(m,row.depart);if(p)forecasts.set(row.routeKey+'|'+row.depart,{at:p.at,minutes:p.seconds/60,profile:p});}}
  var trafficLocalRun=false;
  /** 0.0.500: every plan arrived early. Offer the fix that needs the least change: lengthen the nightly rest, or widen the
   *  arrival / departure window by the time Gasket needs, rounded up to 15 minutes. -> applied change text or null. */
  function windowEarlyAsk(m){
    var zone=windowPointZone(m.leg+1),gap=Date.parse(m.windowStart)-Date.parse(m.arrive);if(!(gap>0))return Promise.resolve(null);var minutes=Math.ceil(gap/900000)*15,leg=m.leg,overnight=windows.config().planningMode==='overnight'&&!(hoursUI&&hoursUI.windowHours(true)),stop=route&&route.stops[leg+1],name=stop?stop.short||stop.label||'your destination':'your destination',at=function(t){return new Date(t).toLocaleString([],Object.assign({weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short',hour12:!S.clock24},zone?{timeZone:zone}:{}));},rest=Math.round(m.restMinutes||0),dur=minutes>=60?Math.floor(minutes/60)+' h'+(minutes%60?' '+minutes%60+' min':''):minutes+' min';
    return new Promise(function(resolve){
      var old=$('earlyAsk');if(old)old.remove();var bg=document.createElement('div');bg.className='cfm-bg';bg.id='earlyAsk';
      bg.innerHTML='<div class="cfm early-ask" role="alertdialog" aria-modal="true" aria-labelledby="earlyAskT"><div class="cfm-t" id="earlyAskT">Arriving '+esc(dur)+' early</div><div class="cfm-b"><p>Every trip Gasket checked reaches '+esc(name)+' about '+esc(dur)+' before its arrival window, even leaving as late as allowed.</p><p>It would arrive '+esc(at(Date.parse(m.arrive)))+(rest?', with '+esc(rest>=60?Math.floor(rest/60)+' h'+(rest%60?' '+rest%60+' min':''):rest+' min')+' of rest included':'')+'. The window opens '+esc(at(Date.parse(m.windowStart)))+'.</p>'+(minutes>720?'<p>If that isn’t the day you meant, choose Not now and change the arrival window.</p>':'')+'</div><div class="early-btns">'+(overnight&&minutes<=480?'<button class="btn tonal" data-early="rest">Rest '+esc(dur)+' longer each night</button>':'')+'<button class="btn tonal" data-early="arrive">Allow arriving '+esc(dur)+' earlier</button><button class="btn tonal" data-early="depart">Allow leaving '+esc(dur)+' later</button><button class="btn" data-early="">Not now</button></div></div>';
      document.body.appendChild(bg);requestAnimationFrame(function(){bg.classList.add('on');});
      var done=function(v){window.__cfmClose=null;bg.classList.remove('on');setTimeout(function(){bg.remove();},160);resolve(v);};
      window.__cfmClose=function(){done(null);};bg.onclick=function(e){if(e.target===bg)done(null);};
      bg.querySelectorAll('[data-early]').forEach(function(b){b.onclick=function(){var how=b.dataset.early;if(!how)return done(null);var text=windows.earlyFix(leg,minutes,how);LG.info('timing','Early-arrival fix chosen',{how:how,minutes:minutes,leg:leg,applied:!!text});if(!text){b.disabled=true;b.textContent='That window isn\u2019t set';return;}done(text);};});
    });
  }
  async function windowTrafficAsk(legs,session,valid,progress){
    if(queueWorking)return true;
    await windowStoredTraffic(legs,session,valid);if(valid&&!valid())return false;
    var forecasts=session.delayForecasts||(session.delayForecasts=new Map()),rows=[].concat.apply([],legs).filter(function(r){return session.consent.allowed(r);});
    var todo=rows.filter(function(r){var hit=forecasts.get(r.routeKey+'|'+r.depart);return !hit||!(traffic&&traffic.freshForecast?traffic.freshForecast(hit.profile,r.model):Date.now()-hit.at<=600000);});
    if(!todo.length||!traffic||!traffic.enabled()||!traffic.probeForecast)return true;
    var gaps=new Set(),limit=20,large={},looked=0;
    try{
     for(var row of todo){
      if(valid&&!valid())return false;if(progress)progress('Checking saved traffic · '+(++looked)+' / '+todo.length,looked/todo.length);
      try{
       var m=row.model||T.buildRoute(row.raw,carModel());
       var profile=await traffic.probeForecast(m,row.depart,function(key){gaps.add(key);if(gaps.size>limit)throw large;},valid);
       if(profile.coverage>=.999999&&Number.isFinite(profile.at)&&profile.seconds>0)forecasts.set(row.routeKey+'|'+row.depart,{at:profile.at,minutes:profile.seconds/60,profile:profile});
      }catch(e){if(e===large)throw e;if(valid&&!valid())return false;}
     }
    }catch(e){if(e!==large)throw e;}
    if(gaps.size<=limit||valid&&!valid())return true;
    // 0.0.497: declining no longer turns the allowance off; it compares with the forecasts already on the phone. Hours with
    // no stored forecast can't be compared, so the button says the data is incomplete (this question only shows with gaps).
    var ok=!!await A.confirmDel({always:true,title:'Fill gaps in traffic forecasts?',body:'More than '+limit+' traffic sections need checking for the approved roads and hours. Saved coverage is reused. This can take several minutes.',no:gaps.size?'Use local incomplete data':'Use on-device data',action:'Fill traffic gaps',goClass:'primary'});
    LG.info('timing','Traffic allowance choice',{rows:rows.length,missingAtLeast:gaps.size,read:ok});return ok?true:'local';
  }
  async function windowTrafficAllowance(legs,session,valid,progress,local){
    var allowance=+windows.config().delayMinutes;if(!Number.isFinite(allowance)||allowance<0||allowance>240)throw Error('Set a traffic delay allowance of 0–240 minutes');if(!traffic||!traffic.enabled())throw Error('Enable Forecast traffic to use the earlier-departure allowance');
    var queue=[].concat.apply([],legs).filter(function(r){return session.consent.allowed(r);}),next=0,done=0,baseline=new Map();
    await windowStoredTraffic(legs,session,valid);var forecasts=session.delayForecasts||(session.delayForecasts=new Map());
    async function lane(){while(next<queue.length&&valid()){var at=next,row=queue[next++],key=row.routeKey+'|'+row.depart,hit=forecasts.get(key);try{if(local&&!hit){row.forecastMinutes=null;}else if(!hit||!(traffic.freshForecast?traffic.freshForecast(hit.profile,row.model):Date.now()-hit.at<=600000)){var m=await trafficPrepare(row.raw,row.model||T.buildRoute(row.raw,carModel()),row.depart,{valid:valid,approximate:true,queue:{index:at,total:queue.length},label:row.raw.description||'Route '+(at+1)});hit=m.traffic&&!m.trafficUnavailable?{at:Date.now(),minutes:m.durationSec/60,profile:{rows:m.traffic.rows,source:m.traffic.source,coverage:m.traffic.coverage,seconds:m.traffic.seconds,at:m.traffic.at,approximate:!!m.traffic.approximate,depart:row.depart}}:null;if(hit)forecasts.set(key,hit);}row.forecastMinutes=hit?hit.minutes:null;}catch(e){if(!valid())return;if(/cancelled/i.test(e.message||''))throw e;row.forecastMinutes=null;forecasts.delete(key);}if(Number.isFinite(row.forecastMinutes))baseline.set(row.routeKey,Math.min(baseline.has(row.routeKey)?baseline.get(row.routeKey):Infinity,row.forecastMinutes));progress('Comparing traffic delay · '+(++done)+' / '+queue.length);}}

    await Promise.all(Array.from({length:Math.min(queue.length,WorkerSettings.trafficCount(A))},function(){return lane();}));session.trafficBaselines=baseline;queue.forEach(function(r){r.trafficDelay=Number.isFinite(r.forecastMinutes)?Math.max(0,r.forecastMinutes-baseline.get(r.routeKey)):local?0:null;});session.trafficUnchecked=local?queue.filter(function(r){return !Number.isFinite(r.forecastMinutes);}).length:0;
    LG.info('timing','Traffic allowance screened',{hours:queue.length,verified:queue.filter(function(r){return Number.isFinite(r.trafficDelay);}).length,allowance:+windows.config().delayMinutes,roads:baseline.size});if(valid()&&!local&&!queue.some(function(r){return Number.isFinite(r.trafficDelay);}))throw Error('Traffic forecasts were unavailable for the approved hours. Retry or turn off the earlier-departure allowance.');
  }
  function cancelWindowPlanning(){if(schedulePlanning){schedulePlanning.cancelled=true;if(busy)cancelSearch();}}
  async function windowRun(){
    if(schedulePlanning)return;if(roadsShort()){LG.warn('timing','A stop has no road of its own: routes needed again',{stops:route.stops.length,legs:hzLegs()});roadsDrop();step=ST_ROUTE;renderStep();A.toast('A stop on this trip has no route of its own. Get your routes again, then check your time windows.');return;}var consentRoute=route,consentCar=activeKey();try{if(S.trip.trafficDateShiftPending&&traffic&&traffic.enabled()&&traffic.authorizeNewDates)await traffic.authorizeNewDates();}catch(e){A.toast(e.message);return;}if(schedulePlanning||route!==consentRoute||activeKey()!==consentCar)return;if(!windows.ready()){step=ST_HAZ;renderStep();windows.review();return;}
    var session=windows.current(),owner=route,car=activeKey(),state=schedulePlanning={cancelled:false,session:session,started:Date.now(),previews:new Map()},oldResult=result,oldModel=model,oldRaw=rawRoute,best=null,checked=0;
    var validatedAt=0,sameSession=true;function valid(){if(schedulePlanning!==state||state.cancelled||route!==owner||activeKey()!==car)return false;if(Date.now()-validatedAt>50){validatedAt=Date.now();sameSession=windows.current()===session;if(!sameSession)state.lost=true;}return sameSession;}
    function progress(text,frac){var stage=text.split(' · ')[0],at=Date.now();if(state.stage!==stage){state.stage=stage;state.stageStarted=at;}if(window.Tasks)Tasks.upsert('window-trip',{text:text,frac:frac==null?null:frac,started:state.stageStarted,etaKey:'window-trip-v2|'+stage,priority:30,cancel:cancelWindowPlanning});}
    try{
      // Stops, its Cancel and the progress come first: these checks used to run behind a Compare screen that looked stuck (0.0.690).
      adjustError='';step=ST_STOPS;renderStep();progress('Checking saved prices and traffic');await UiWork.paint();if(!valid())return;
      if(S.hereKey){await hereTolls();if(!valid())return;}
      await planningPreflight();if(!valid())return;var preLegs=choiceLists().map(function(_,i){return session.rows.filter(function(r){return r.leg===i&&(!route.priceRestReview||r.index===hzSel(i));});});var fillTraffic=!windows.config().earlyEnabled||await windowTrafficAsk(preLegs,session,valid,progress);if(!valid())return;
      if(!queueWorking)await queueNotify('start','Planning approved routes and hours',car);progress('Preparing shared station coverage');
      scheduleCollecting=true;try{await findStops();}finally{scheduleCollecting=false;}if(!valid())return;if(!choicePool)throw Error('Station coverage did not finish. Retry planning from your saved data.');
      session.planning=true;session.estimateCache=new Map();windowRejects={};windowMissSeen={};var legs=choiceLists().map(function(_,i){return session.rows.filter(function(r){return r.leg===i&&(!route.priceRestReview||r.index===hzSel(i));});}),cfg=windows.config(),waits=choiceLists().map(function(_,i){return +windowDestination(i).wait||0;}),depWindows=[null].concat(choiceLists().map(function(_,i){var d=windowDestination(i);return d.leaveStart&&d.leaveEnd?{start:+new Date(d.leaveStart),end:+new Date(d.leaveEnd)}:null;})),pass=0;
      var localAllowance=cfg.earlyEnabled&&fillTraffic==='local';trafficLocalRun=localAllowance;
      if(!valid())return;
      if(cfg.earlyEnabled){progress(localAllowance?'Comparing traffic with on-device forecasts':'Checking traffic for approved roads and hours');await windowTrafficAllowance(legs,session,valid,progress,localAllowance);}if(!valid())return;
      var minimumTraffic=false,autoRaise=cfg.earlyEnabled&&S.earlyDepartAutoRaise===true&&+cfg.delayMinutes<240;
      while(valid()){
        state.trafficLimit=cfg.earlyEnabled?(minimumTraffic?240:+cfg.delayMinutes):null;
        var changed=new Map(),longTrip=model.totalMi>=500,previewLimit=longTrip?6:12;progress('Screening approved hourly routes');
        var found=await TimeWindows.recommend({restRange:function(i,t){try{return windowRestRange(i,t);}catch(e){return null;}},legs:legs,consent:session.consent,priority:cfg.priority,earlyEnabled:!!cfg.earlyEnabled,delayMinutes:state.trafficLimit,minimumTraffic:minimumTraffic,departures:windows.bounds().depart,arrivals:windows.arrivals(),waits:waits,departWindows:depWindows,valid:valid,estimate:windowEstimate,initial:previewLimit,width:Math.min(2,Planner.size()),
          progress:function(done,total){progress('Screening hourly routes · '+done+' / '+total,done/Math.max(1,total));},
          planProgress:function(n,best,total){checked=n;progress('Planning promising trips · '+n+' / '+Math.min(best?previewLimit:48,total),n/Math.max(1,Math.min(best?previewLimit:48,total)));},
          planKey:function(path){return JSON.stringify(path.map(function(r,i){var d=windowDestination(i-1);return [r.routeKey,!i||d.leaveStart&&d.leaveEnd||(+d.wait||0)>0?r.depart:null];}));},
          plan:async function(path){if(state.stage!=='Planning promising trips')progress('Planning promising trips');var key=path.map(function(r){return r.routeKey+'|'+r.depart;}).join(';'),saved=state.previews.get(key);async function screened(r){var hit=r&&await windowCrossed(path,r.opts,r.plan,valid);if(!hit)return r;windowReject('declined');return Object.assign({},r,{crossed:[hit]});}if(saved){LG.debug('timing','Candidate preview reused',{legs:path.length});return screened(saved);}var began=Date.now(),local=new Map(),r=await windowEvaluate(path,valid,local,false);if(r)state.previews.set(key,r);LG.debug("timing","Candidate screened",{ms:Date.now()-began,ok:!!r,changed:local.size,legs:path.length,phase:r&&r.phase});return r?screened(r):local.size?{review:Array.from(local.values())}:null;},
          refine:async function(path){progress('Optimizing and verifying finalist trips');var changes=new Map(),r=await windowEvaluate(path,valid,changes,true);if(r||!changes.size)return r;var rows=Array.from(changes.values());return rows.every(function(x){return x.crossedOut;})?{crossed:rows}:{review:rows};}});
        if(!found||!valid())return;LG.info('timing','Hourly recommendations finished',{screened:found.screened,shortlisted:found.shortlisted,planned:found.checked,found:!!found.best,changedConditions:found.review.length,setAside:windowRejects,firstMiss:windowMissSeen,screeningRejected:found.screening.rejected,blockedLeg:found.screening.blockedLeg});var why=found.screening.rejected||{};
        if(autoRaise&&!minimumTraffic&&!found.best&&!found.review.length&&(why.trafficDelay||windowRejects.trafficDelay)){
          minimumTraffic=true;windowRejects={};windowMissSeen={};progress('Finding the smallest traffic increase');continue;
        }
        if(!found.shortlisted){var leg=found.screening.blockedLeg;throw Error("No approved hourly trip could be screened"+(leg?" through leg "+leg:"")+". "+(why.forecast?"Some approved roads have no matched traffic forecast. Retry Forecast traffic, choose another approved road, or turn off the earlier-departure traffic allowance. ":"")+(why.trafficDelay?"Some combinations exceed the "+state.trafficLimit+" min whole-trip traffic allowance. Choose different roads or hours, or review your allowance in Trip defaults. ":"")+(!why.forecast&&!why.trafficDelay?"Check that every leg has an approved route and compatible hours. ":"")+"Fuel reserve and toll eligibility were not evaluated.");}best=found.best;var reviews=Array.from(changed.values()).concat(found.review);if(reviews.length){progress('Review changed conditions after planned stops');if(!await windows.reviewChanges(reviews)){state.cancelled=true;return;}pass++;windowRejects={};windowMissSeen={};continue;}break;
      }
      if(!valid())return;if(!best&&windowRejects.early&&windowMissSeen.early&&windowRejects.early*2>=Object.keys(windowRejects).reduce(function(n,k){return n+windowRejects[k];},0)){var fixed=await windowEarlyAsk(windowMissSeen.early);if(fixed)throw Error(fixed+'. Review hazards for the new times, then plan again.');}
      if(!best)throw Error('No checked recommendation fits your windows, reserve, charging and toll constraints.'+(cfg.earlyEnabled?(minimumTraffic?' The expanded search found no compatible plan within the 240 min traffic ceiling.':' Traffic must also fit your '+cfg.delayMinutes+' min allowance. You can enable automatic increases in Trip defaults.') : '')+windowRejectText()+' Adjust Parameters or widen your time windows.');
      var full=best.plan;if(!valid())return;
      var effectiveDelay=cfg.earlyEnabled?Math.max(+cfg.delayMinutes,Math.ceil(best.trafficDelay-1e-7)):null;
      var raisedDelay=cfg.earlyEnabled&&effectiveDelay>+cfg.delayMinutes;
      if(raisedDelay)LG.info('timing','Traffic allowance raised for this plan',{requested:+cfg.delayMinutes,used:effectiveDelay});
      if(legsMode()){route.legs.forEach(function(l,i){l.sel=best.bundle.sel[i];});rebuildAlts();altSel=0;}else altSel=best.bundle.sel[0];rawRoute=alts[altSel];model=best.opts.model;S.trip.depart=windowLocal(best.depart);S.trip.departNow=false;S.trip.legDepartures=best.legs.map(function(t){return t.depart;});S.trip.bufferMi=best.buffer;S.trip.maxDetourMin=best.detour;
      result={plan:full,opts:best.opts,cands:best.candidates.cands,notes:best.candidates.notes.concat(best.tollUnknown?[tollUnknownNote()]:[],TimeWindows.dataNotices(best.legs),[cfg.earlyEnabled?(raisedDelay?'Traffic allowance raised from '+cfg.delayMinutes+' to '+effectiveDelay+' min to keep your windows. ':'')+'Earlier departure within the '+effectiveDelay+' min whole-trip traffic allowance · about '+Math.round(best.trafficDelay)+' min extra traffic among checked options. Later departures may use less fuel.':'Recommended trips prioritize '+(cfg.priority==='time'?'total elapsed time':'estimated cost')+', then clearer weather. Other combinations may be '+(cfg.priority==='time'?'faster.':'cheaper.')],localAllowance&&session.trafficUnchecked?['Earlier-departure traffic check used on-device forecasts only: '+session.trafficUnchecked+' approved hour'+(session.trafficUnchecked===1?' had':'s had')+' none and weren\'t compared for traffic delay.']:[]),unpriced:best.candidates.unpriced,stale:best.candidates.stale,grade:best.candidates.grade,startGal:best.opts.startGal,bufMi:best.buffer,topMi:S.trip.topUpMi,topSel:-1,planOffs:'',schedule:best.legs,approvedHours:approvedWindowHours(session)};
      compareReviewed=Date.now();compareReviewKey=compareSafetyKey();compareReviewProof={context:compareReviewContext(),routes:choiceLists().map(function(list,i){return list.filter(function(a){return session.consent.roadAllowed(i,RouteChoices.key(i,a));}).map(function(a){return RouteChoices.key(i,a);});})};choiceComplete=true;recompute();compareCapture();A.save();if(choicePool){var savedRows=(choicePool.official||[]).concat.apply(choicePool.official||[],choicePool.google||[]);saveTrip({official:mergeRouteStations(savedRows).map(function(st){var c=Object.assign({},st);delete c.detourExact;delete c.detourMi;delete c.detourRange;return c;}),google:[[]],kind:choicePool.kind||KIND()},[altSel]);}step=ST_STOPS;state.completed=true;session.createdAt=Date.now();
      LG.info('schedule','Verified flexible-time trip ready',{checked:checked,priority:cfg.priority,cost:best.cost,minutes:best.minutes,legs:best.legs.map(function(t){return {depart:t.depart,arrive:t.arrive,waitMinutes:t.waitMinutes};})});
    }catch(e){result=oldResult;model=oldModel;rawRoute=oldRaw;A.toast(e.message);LG.warn('schedule','Flexible-time planning stopped',{reason:e.message,checked:checked});adjustError=e.message;step=ST_STOPS;renderStep();}
    finally{if(!state.completed&&restUI&&restUI.clearQueued)restUI.clearQueued();if(state.lost&&!state.cancelled&&!state.completed&&schedulePlanning===state){adjustError='Trip settings changed while planning, so the approved roads and hours need another look. Review hazards again.';LG.warn('schedule','Flexible-time planning stopped: approved hours no longer match the trip',{car:car});}scheduleCollecting=false;session.planning=false;if(state.cancelled){result=oldResult;model=oldModel;rawRoute=oldRaw;step=ST_COMPARE;}if(schedulePlanning===state)schedulePlanning=null;if(window.Tasks)Tasks.remove('window-trip');if(!queueWorking)queueNotify('finish',state.cancelled?'Flexible-time planning cancelled.':state.completed?'Flexible-time trip ready.':'Flexible-time planning needs input.',car);if(document.body.classList.contains('trip-on'))renderStep();else navRender();}
  }
  // what happened on the last trip, for the troubleshooting report
  var dbg = {};
  var etaData=A.KV.get('tripmeta','eta-v1'),eta=TripETA.create(etaData&&etaData.v,function(rates){A.KV.put('tripmeta','eta-v1',rates);});
  window.__tripETA=eta;
  var siteWait = {};
  window.__tripSite = function (key, id, res) {
    var f = siteWait[key + ':' + id]; if (!f) return false;
    delete siteWait[key + ':' + id]; f(res); return true;
  };
  function site(key, args, timeoutMs, onProg) {
    var endTask=window.Tasks&&A.job&&A.job()&&/^(walmart|murphy)$/.test(key)?Tasks.begin('station-source:'+key,{parent:'stations',text:'Checking '+(key==='walmart'?'Walmart':'Murphy')+' website prices',parentLabels:key==='walmart'?['Checking Walmart website prices','Reading Walmart prices']:['Checking Murphy website prices','Reading Murphy prices'],pendingId:'trip-pending:'+key}):null;
    return new Promise(function (resolve) {
      var id = ++nid, k = key + ':' + id;
      siteWait[k] = function (r) { delete progH[k]; resolve(r); };
      if (onProg) progH[k] = onProg;
      setTimeout(function () { if (siteWait[k]) { delete siteWait[k]; delete progH[k]; LG.warn('site', key + ' timed out'); resolve({ error: 'timed out' }); } }, timeoutMs || 90000);
      N.siteSearch(key, id, JSON.stringify(args));
    }).finally(function(){if(endTask)endTask();});
  }

  // ---------- state ----------
  var route = null;      // parsed link {stops, avoid, mode}
  var model = null;      // T.buildRoute result
  var rawRoute = null;   // Routes API route
  var result = null;     // plan + candidates
  var alts = [], altSel = 0, altSure = false;   // Google's route options for this trip
  var routeReview=null,choiceComplete=false,choicePool=null,choicePlanning=false,choiceCandidates=new Map();
  function routeFlow(){return !basicMode()&&!!S.trip.altCompare&&hzLegs()>0;}
  var choiceOwner=S.carId,choiceSavedId=null,choiceChecked=false,choiceReviewedAt=0,choiceEpoch=0;
  function choiceOwnerSync(){
    if(choiceSavedId&&route&&route.histId!==choiceSavedId)resetChoices();
    if(choiceOwner===activeKey())return;
    choiceOwner=activeKey();S.trip.routeChoices={};choiceChecked=false;choiceReviewedAt=0;choiceEpoch++;
    routeReview=null;choiceComplete=false;choicePool=null;result=null;stopRecommendations();
    if($('tRememberRoutes'))$('tRememberRoutes').checked=Garage.car().rememberRouteChoices===true;
  }
  function choiceAnswers(){choiceOwnerSync();var a=S.trip.routeChoices||(S.trip.routeChoices={}),goal=planningPriority(Garage.car())==='time'?'time':'cost';Object.keys(a).forEach(function(k){if((a[k].goal||'cost')!==goal)delete a[k];});return a;}
  function resetChoices(savedId){S.trip.routeChoices={};choiceOwner=activeKey();choiceSavedId=savedId||null;choiceChecked=false;choiceReviewedAt=0;choiceEpoch++;routeReview=null;choiceComplete=false;choicePool=null;}
  function rememberedChoices(previous){
    var records=Object.assign({},previous||{}),c=Garage.car();
    if(c.rememberRouteChoices===true&&choiceReviewedAt&&Object.keys(choiceAnswers()).length)
      records[c.id]={answers:JSON.parse(JSON.stringify(choiceAnswers())),reviewedAt:choiceReviewedAt};
    else if(c.rememberRouteChoices!==true)delete records[c.id];
    return records;
  }
  function saveChoices(clear){
    if(!choiceSavedId)return;
    var o=A.KV.get('trips','trip|'+choiceSavedId);if(!o||!o.v)return;
    o.v.routeChoicesByVehicle=rememberedChoices(o.v.routeChoicesByVehicle);
    if(clear===true)delete o.v.routeChoicesByVehicle[S.carId];
    if(o.v.trip)delete o.v.trip.routeChoices;
    A.KV.put('trips','trip|'+choiceSavedId,o.v);
  }
  async function restoreChoices(){
    choiceOwnerSync();if(choiceChecked)return;choiceChecked=true;
    var c=Garage.car(),o=choiceSavedId&&A.KV.get('trips','trip|'+choiceSavedId),record=o&&o.v&&o.v.routeChoicesByVehicle&&o.v.routeChoicesByVehicle[c.id];
    if(c.rememberRouteChoices!==true||!record||!record.answers||!Number.isFinite(record.reviewedAt)||record.reviewedAt<=0||!Object.keys(record.answers).length)return;
    var epoch=choiceEpoch,age=Math.max(0,Date.now()-record.reviewedAt),old=age>=3600000;
    var ok=await A.confirmDel({always:true,title:'Remembered alternative routes',body:'Your alternative-route selections were remembered for this saved trip and this vehicle only.<br><br>'+(old?'<strong>These selections are over an hour old. Review them: forecasts have likely changed.</strong>':'Review these selections if it has been more than an hour; forecasts have likely changed.')+'<br><br>Fresh hazard checks still run. Remembered choices are not a safety approval.',action:'Use remembered',no:'Review again',goClass:'primary'});
    if(epoch!==choiceEpoch||c.id!==S.carId)return;
    if(ok){S.trip.routeChoices=JSON.parse(JSON.stringify(record.answers));choiceReviewedAt=record.reviewedAt;}
    else {S.trip.routeChoices={};choiceReviewedAt=0;saveChoices(true);}
    gateTabs();
  }
  function choiceLists(){return Array.from({length:hzLegs()},function(_,i){return hzAlts(i);});}
  function choiceSelections(){return choiceLists().map(function(_,i){return hzSel(i);});}
  function choiceEntries(){return RouteChoices.entries(choiceLists(),choiceSelections(),choiceAnswers());}
  function choicePending(){return routeFlow()?RouteChoices.pending(choiceLists(),choiceSelections(),choiceAnswers()).filter(function(x){return !restLegSolo(route,x.leg);}):[];}
  function reviewShow(item){routeReview=item||null;if(item)hzLeg=item.leg;hzFitKey=null;renderHz();drawHaz();hzPill();navRender();tpBody().scrollTop=0;hzLoadLeg(hzLeg);return !!item;}
  function reviewStart(){return reviewShow(choicePending()[0]);}
  function reviewOrder(){return RouteChoices.pending(choiceLists(),choiceSelections(),{}).filter(function(x){return !restLegSolo(route,x.leg);});}
  function reviewBack(){if(!routeReview)return;var order=reviewOrder(),at=order.findIndex(function(x){return x.key===routeReview.key;});if(at>0)reviewShow(order[at-1]);else{hzLeg=Math.max(0,hzLegs()-1);reviewShow(null);}}
  async function reviewAnswer(yes){if(!routeReview)return;var current=routeReview;if(yes&&!await hzConfirmRisk(hzAlts(current.leg)[current.k],current.leg,function(){return routeReview===current;}))return;if(routeReview!==current)return;var id=current.key,order=reviewOrder(),at=order.findIndex(function(x){return x.key===id;});choiceAnswers()[id]=Object.assign({},choiceAnswers()[id],{consider:yes,goal:planningPriority(Garage.car())==='time'?'time':'cost'});if(!choiceReviewedAt)choiceReviewedAt=Date.now();saveChoices();routeReview=null;choiceComplete=false;result=null;A.save();if(!reviewShow(order[at+1]))advance(ST_COMPARE);}
  // Trip-wide, optional recommendations. Planning reuses the unique approved legs' station projections.
  var recommendationMissing={speed:0,stations:0,routes:[]},recommendationTollGaps=0, recommendations=[], recommendationBase=null, recommendationPlan=null, recommendationEpoch=0, recommendationState='idle', recommendationPage=0, recommendationDeclined=0, recommendationMaps=[], recommendationObserver=null, recommendationSpeeds=new Map();
  function choiceCost(r){var p=r&&r.plan;if(!p||!p.ok)return null;return T.account(r.startGal,startRate(p),T.likely([{stops:T.purchases(p),arriveGal:p.arriveGal}],r.startGal,r.opts&&r.opts.model&&r.opts.model.load)).legs[0].cost;}
  function recommendationRaw(sel){if(!legsMode())return alts[sel[0]];return Object.assign(T.joinRoutes(route.legs.map(function(l,i){return l.alts[sel[i]];})),{_sel:sel.slice(),description:sel.map(function(k,i){return route.legs[i].alts[k].description||'Leg '+(i+1);}).join(' / ')});}
  function clearRecommendationMaps(){if(recommendationObserver)recommendationObserver.disconnect();recommendationObserver=null;recommendationMaps.forEach(function(m){m.remove();});recommendationMaps=[];}
  function stopRecommendations(){recommendationEpoch++;choicePlanning=false;if(recommendationState==='running')recommendationState='cancelled';if(window.Tasks)Tasks.remove('route-comparison');}
  function recommendationActive(){return !autoPlanning&&step===ST_STOPS&&routeFlow()&&!choiceComplete;}
  var autoPlanning=null;
  var recommendationTimeSaved=new Map();
  function ruleMinutes(secs,sf){return !sf?0:-T.speedRates(secs,secs.map(function(s){return Garage.ruleOff(s.limit);}),function(v){return v;},sf.lo,sf.hi).reduce(function(n,r){return n+(r.to-r.from)*r.rate*60;},0);}
  // 0.0.424 planning modes: a comparison entry is a plan, keyed by the car's id (its own planning settings, on the car) or
  // 'carId#n' (another mode for the same car: its priority, automatic buffer/detour and toll settings live in entry.mode).
  // planKey = the selected car's extra mode, null = its own. Garage.car() is always the real car; planView(key) is the car
  // with that plan's settings (a copy marked __plan), and pv(c) maps the selected car to the plan being worked on.
  var planKey=null;
  function baseId(id){return String(id==null?'':id).split('#')[0];}
  function carOf(id){var b=baseId(id);return S.cars.find(function(c){return c.id===b;});}
  function activeKey(){return planKey&&baseId(planKey)===S.carId&&compareEntries.has(planKey)?planKey:S.carId;}
  function planMode(key){var s=compareEntries.get(key);if(!s)return null;if(!s.mode)s.mode={planningPriority:'time',autoTripEnabled:true,tollPreference:{allowPaid:false,limited:false,scope:'leg',max:''}};return s.mode;}
  function planTarget(key){return key===baseId(key)?carOf(key):planMode(key)||{};}
  function planView(key){var c=carOf(key);if(!c)return null;if(key===c.id)return Object.assign({},c,{__plan:key});var m=planMode(key)||{},p=m.planningPriority==='cost'?'cost':'time',on=m.autoTripEnabled!==false;return Object.assign({},c,{planningPriority:p,autoTripEnabled:on,autoTripPriority:on?p:'manual',tollPreference:m.tollPreference||{allowPaid:false,limited:false,scope:'leg',max:''},__plan:key});}
  function pv(c){return c&&c.__plan?c:c&&c.id===S.carId?planView(activeKey())||c:c;}
  function planKeyOf(c){return c&&(c.__plan||(c.id===S.carId?activeKey():c.id));}
  function modeLabel(key){var p=planningPriority(planView(key));return (p==='time'?'Shortest time':'Lowest cost')+(vehiclePriority(planView(key))==='manual'?' · manual':'');}
  function planName(key){var c=carOf(key),n=c?Garage.shortName(c):'';return Array.from(compareEntries.keys()).some(function(k){return k!==key&&baseId(k)===baseId(key);})?n+' · '+modeLabel(key):n;}
  function planningPriority(c){if(basicMode())return basicDefaults(c).priority;var key=planKeyOf(c),v=pv(c),entry=key&&compareEntries&&compareEntries.get(key),cfg=key&&key===activeKey()?S.trip.windowPlan:entry&&entry.trip.windowPlan;return AutoTrip.objective(v,S.autoTripPriority,cfg&&cfg.enabled?cfg.priority:null);}
  function vehiclePriority(c){return AutoTrip.enabled(pv(c),S.autoTripPriority)?planningPriority(c):'manual';}
  function autoPriority(){if(basicMode())return null;return windows&&windows.enabled()?planningPriority(Garage.car()):vehiclePriority(Garage.car())==='manual'?null:planningPriority(Garage.car());}
  function priorityOptions(p){return [['cost','Lowest cost'],['time','Shortest total time']].map(function(x){return '<option value="'+x[0]+'"'+(p===x[0]?' selected':'')+'>'+x[1]+'</option>';}).join('');}
  function tollPreference(){if(basicMode())return {allowPaid:basicDefaults(Garage.car()).tolls};return pv(Garage.car()).tollPreference||{allowPaid:false,limited:false,scope:'leg',max:''};}
  function tollPolicyCheck(raw){var parts=raw&&raw._sel&&route&&route.legs?route.legs.map(function(l,i){return l.alts[raw._sel[i]];}):[raw];return AutoTrip.checkTolls(tollPreference(),parts.map(tollsOf),planningPriority(Garage.car()));}
  function tollRoutesReady(){if(planningPriority(Garage.car())!=='time'||!route)return true;var lists=choiceLists(),parts=lists.map(function(list){return list.map(tollsOf).filter(function(t){return t.has===false||Number.isFinite(t.cost);}).sort(function(a,b){return (a.cost||0)-(b.cost||0);})[0];});return AutoTrip.checkTolls(tollPreference(),parts,planningPriority(Garage.car())).ok;}
  function planningCard(){var c=Garage.car(),p=planningPriority(c),t=tollPreference(),required=windows&&windows.enabled();return '<h3>Trip planning</h3>'+(activeKey()!==S.carId?'<p class="lead small keep">These settings belong to this vehicle’s extra comparison plan; its other plans keep their own.</p>':'')+'<label class="nf"><span>Priority for this vehicle</span><select id="tAutoTripPriority">'+priorityOptions(p)+'</select></label>'+(windows&&windows.enabled()&&!windows.priorityConfirmed()?'<button class="btn tonal" id="tConfirmPriority">Confirm planning priority</button>':'')+'<label class="nf chk"><span>Adjust buffer and detour automatically'+(required?A.qBtn('Time-window planning always adjusts buffer and detour automatically and uses this priority.'):'')+'</span><input type="checkbox" id="tAutoTripEnabled"'+(required||AutoTrip.enabled(c,S.autoTripPriority)?' checked':'')+(required?' disabled':'')+'></label>'+(p==='time'&&model&&!tollRoutesReady()?'<p class="warn">Current routes do not have verified toll prices within your preference.</p><button class="btn tonal" id="tUpdateTollRoutes">Update routes for toll preferences</button>':'')+(p==='time'?'<label class="nf chk"><span>I don’t mind paying tolls</span><input type="checkbox" id="tAllowPaidTolls"'+(t.allowPaid?' checked':'')+'></label>'+(t.allowPaid?'<label class="nf chk"><span>Set a maximum toll</span><input type="checkbox" id="tLimitTolls"'+(t.limited?' checked':'')+'></label>'+(t.limited?'<label class="nf">Toll budget applies to<select id="tTollScope"><option value="leg"'+(t.scope!=='trip'?' selected':'')+'>Each leg</option><option value="trip"'+(t.scope==='trip'?' selected':'')+'>Whole trip / round trip total</option></select></label><label class="nf"><span>Maximum toll '+(t.scope==='trip'?'for the whole trip':'per leg')+' ($) <span class="req">*</span></span><input id="tTollMax" type="number" min="0" step="0.01" required value="'+esc(t.max==null?'':t.max)+'"></label>':''):''):'');}
  function refreshPlanningCard(){built[ST_ROUTE]=null;if(step===ST_TIMING||step===ST_ROUTE){var y=tpBody().scrollTop;built[step]=null;renderStep();tpBody().scrollTop=y;return;}var box=$('tAutoTrip');if(!box)return;box.innerHTML=planningCard();bindPlanningCard();A.qify(box);var chip=document.querySelector('#tAvoid [data-av="tolls"]');if(chip){chip.classList.toggle('hidden',planningPriority(Garage.car())==='time');chip.classList.toggle('on',!!S.trip.avoid.tolls);}}
  function bindPlanningCard(){
    if($('tConfirmPriority'))$('tConfirmPriority').onclick=function(){windows.confirmPriority();refreshPlanningCard();if(model)windows.configure();};
    $('tAutoTripPriority').onchange=function(){changeVehiclePriority(activeKey(),this.value);};$('tAutoTripEnabled').onchange=function(){changeVehiclePriority(activeKey(),planningPriority(Garage.car()),this.checked);};
    if($('tUpdateTollRoutes'))$('tUpdateTollRoutes').onclick=function(){var error=AutoTrip.tollInputError(tollPreference(),planningPriority(Garage.car()));if(error){flag($('tTollMax'),'box',error);return;}collectSafe();model=null;replay=null;autoRoute=false;getRoutes();};
    ['tAllowPaidTolls','tLimitTolls','tTollScope','tTollMax'].forEach(function(id){var e=$(id);if(!e)return;e.onchange=function(){var p=Object.assign({},tollPreference());p.allowPaid=!!$('tAllowPaidTolls').checked;if($('tLimitTolls'))p.limited=$('tLimitTolls').checked;if($('tTollScope'))p.scope=$('tTollScope').value;if($('tTollMax'))p.max=$('tTollMax').value;planTarget(activeKey()).tollPreference=p;S.trip.avoid.tolls=!p.allowPaid;invalidatePlanning(Garage.car(),false);refreshPlanningCard();};});
  }
  function invalidatePlanning(c,changedGoal){var id=planKeyOf(c),s=compareEntries&&compareEntries.get(id);if(s){s.result=null;s.evRecovery=null;s.adjustError='';if(s.trip.windowPlan)s.trip.windowPlan.priority=planningPriority(c);if(changedGoal&&s.trip.altCompare){delete s.trip.routeChoices;s.reviewedAt=0;s.needsReview=true;}}
    if(id===activeKey()){if(S.trip.windowPlan){if(changedGoal)S.trip.windowPlan.confirmedPriority='';S.trip.windowPlan.priority=planningPriority(c);}result=null;evRecovery=null;adjustError='';choiceComplete=false;stopRecommendations();if(changedGoal&&S.trip.altCompare){S.trip.routeChoices={};compareReviewed=0;routeReview=null;}}
    queueEstimateMemo=null;built[ST_ROUTE]=null;A.save();comparePersist();if(step===ST_COMPARE)compareRender();gateTabs();}
  function changeVehiclePriority(id,value,automatic){
    if(compareLocked()||!/^(manual|cost|time)$/.test(value))return;var view=planView(id);if(!view)return;var c=planTarget(id),old=planningPriority(view),on=AutoTrip.enabled(view,S.autoTripPriority);if(id===activeKey()&&old==='cost')S.trip.costAvoidTolls=!!S.trip.avoid.tolls;c.planningPriority=value==='manual'?old:value;c.autoTripEnabled=value==='manual'?false:automatic==null?on:!!automatic;c.autoTripPriority=c.autoTripEnabled?c.planningPriority:'manual';
    if(id===activeKey())S.trip.avoid.tolls=c.planningPriority==='time'?!tollPreference().allowPaid:!!S.trip.costAvoidTolls;invalidatePlanning(planView(id),old!==c.planningPriority);refreshPlanningCard();}
  /** A comparison card's toll settings (its own plan's). */
  function setPlanTolls(id,p){if(compareLocked())return;var view=planView(id);if(!view)return;planTarget(id).tollPreference=Object.assign({allowPaid:false,limited:false,scope:'leg',max:''},p);if(id===activeKey())S.trip.avoid.tolls=planningPriority(view)==='time'?!p.allowPaid:!!S.trip.costAvoidTolls;invalidatePlanning(planView(id),false);}
  async function autoChoose(){
    if(windows&&windows.enabled())return windowRun();
    if(autoPlanning)return;
    var state=autoPlanning={cancelled:false},owner=route,car=activeKey(),priority=autoPriority(),optEta=null,optDone=0;choiceComplete=true;step=ST_STOPS;
    function valid(){return autoPlanning===state&&!state.cancelled&&route===owner&&activeKey()===car&&step===ST_STOPS&&document.body.classList.contains('trip-on')&&autoPriority()===priority;}
    function progress(text){if(optEta)text+=' · '+eta.text(false);if(window.Tasks)Tasks.upsert('auto-trip',{text:text,frac:null,cancel:function(){state.cancelled=true;}});}
    try{
      renderStep();progress('Preparing automatic trip planning');if(S.hereKey)await hereTolls();await findStops();if(!valid())return;if(!result)throw Error(adjustError||'Station discovery did not finish.');
      var base=result,lists=choiceLists(),selected=choiceSelections(),it=RouteChoices.combinations(lists,selected,route.priceRestReview?{}:routeFlow()?choiceAnswers():{}),best=null,checked=0,missing=0,review=compareReviewContext(),speeds=JSON.stringify([S.speed,S.trip.propulsionOffset,S.trip.propulsionRoads]);
      await prepareRecommendationSpeeds(valid,function(i,n){progress('Checking approved routes’ speed limits '+i+' / '+n);});if(!valid())return;
      var pool=choicePool,rows=pool?(pool.official||[]).concat.apply(pool.official||[],pool.google||[]):[],snapshot={localOnly:true,skipNetworkPrices:true,google:[{list:mergeRouteStations(rows)}]};
      var optPer=AutoTrip.budget({floor:bufFloor(),buffer:tripBuf(),detour:Math.max(1,Math.min(30,+S.trip.maxDetourMin||10)),detours:DET_STEPS});
      for(var next=it.next();!next.done&&valid();next=it.next()){
        var sel=next.value,raw=recommendationRaw(sel),m=buildModel(raw,carModel()),g=cachedChoiceCandidates(raw,m);
        if(!g||g.guessed||sel.some(function(k,i){return !recommendationSpeeds.has(RouteChoices.key(i,lists[i][k]));})){missing++;continue;}
        if(KIND()!=='gas'){var exact=await gatherAlt([m],function(){},{},snapshot,[raw]);g=exact.per[0];if(!valid())return;}
        var toll=tripTolls(raw);if(!tollPolicyCheck(raw).ok){missing++;continue;}
        if(!optEta){var sample=recommendationOpts(m,g,sel,raw),ms=eta.rate('kernel|'+KIND(),KIND()==='gas'?60:120)*TripETA.work(sample)/Math.max(1,Planner.size());optEta=eta.begin('optimize','optimize|'+KIND()+'|'+Math.round(sample.cands.length/250),it.total*optPer,Math.max(100,ms),'Route optimization ('+it.total+' combinations)');}
        var routeBest=await AutoTrip.search({floor:bufFloor(),buffer:tripBuf(),detour:Math.max(1,Math.min(30,+S.trip.maxDetourMin||10)),detours:DET_STEPS,priority:priority,width:Planner.size(),valid:valid,
          evaluate:async function(x){var o=recommendationOpts(m,g,sel,raw);setReserve(o,x.buffer*m.combGpm);o.maxDetourMin=x.detour;o.objective=priority==='time'?'time':null;o.lite=true;
            // Settings sweeps plan on a sampled station pool (as flexible-time planning does); the winner is re-planned on every
            // station when it's applied. A sampled pool that can't make the trip retries with all of them (0.0.439).
            var full=o.cands,sample=T.previewCandidates(o);o.cands=sample;o._full=full;var p=await planAsync(o,valid,10);if((!p.ok||p.firstDip)&&sample.length<full.length&&valid()){o.cands=full;p=await planAsync(o,valid,10);}if(!p.ok||p.firstDip)return null;var saved=KIND()==='gas'?sel.reduce(function(n,k,i){return n+(recommendationTimeSaved.get(RouteChoices.key(i,lists[i][k]))||0);},0):0;return {cost:choiceCost({plan:p,startGal:base.startGal})+(toll.cost||0),minutes:routeMin({model:m,res:{plan:p,opts:o}})-saved,opts:o,plan:p};},
          progress:function(n){if(optEta)optEta.progress(optDone+n);progress('Optimizing approved trip '+(checked+1)+' / '+it.total+' · '+n+' settings checked');}});
        if(!valid())return;checked++;optDone+=optPer;if(optEta)optEta.progress(optDone);var backs=window.TruckRoads?TruckRoads.backs(sel.map(function(k,i){return lists[i][k];})):0;var noToll=toll.cost==null,known=best&&priority==='cost'&&noToll!==best.tollUnknown;if(routeBest&&(!best||(known?!noToll:backs<best.backs||backs===best.backs&&AutoTrip.better(routeBest,best,priority))))best=Object.assign(routeBest,{tollUnknown:noToll,sel:sel.slice(),candidates:g,backs:backs});await breathe();
      }
      if(!valid())return;
      if(!best){var noPlan=Error('No approved route meets your reserve floor and toll preferences.');noPlan.noPlan=true;throw noPlan;}
      if(compareReviewContext()!==review||JSON.stringify([S.speed,S.trip.propulsionOffset,S.trip.propulsionRoads])!==speeds)throw Error('Your vehicle or trip settings changed. Review hazards and try again.');
      // Acceptance revalidates a full (not preview) plan and saves before leaving this stage.
      best.autoOpts=Object.assign({},best.opts,{lite:false,cands:best.opts._full||best.opts.cands});delete best.autoOpts._full;
      // 0.0.615: _trafficRaw isn't enumerable, so the copy lost it and the applied plan skipped traffic: its stops were chosen
      // on a traffic-free model. With it, planAsync forecasts the route, plans, then re-forecasts around the stops and re-plans.
      keepTrafficRaw(best.autoOpts,best.opts);
      best.autoBuffer=best.buffer;best.autoValid=function(){return valid()&&compareReviewContext()===review&&JSON.stringify([S.speed,S.trip.propulsionOffset,S.trip.propulsionRoads])===speeds;};
      if(!await replaceRecommendation(best))throw Error('The selected automatic trip could not be applied.');
      if(missing)result.notes.push('Automatic planning could not compare '+missing+' route combinations with missing speed, station or toll data. Best of the checked options shown.');
      if(best.tollUnknown)result.notes.push(tollUnknownNote());
      result.notes.push('Automatically prioritized '+(priority==='time'?'shortest estimated total time':'lowest estimated cost')+'. Speed unchanged; buffer '+best.buffer+' mi, detour '+best.detour+' min.');
      LG.info('routes','Automatic trip selected',{priority:priority,checked:checked,missing:missing,bufferMi:best.buffer,maxDetourMin:best.detour,cost:best.cost,minutes:best.minutes});
      choiceComplete=true;step=ST_STOPS;
    }catch(e){if(queueWorking)throw e;if(valid()){if(e.noPlan)await A.confirmDel({always:true,singleAction:true,title:'No automatic trip works',body:'No approved route can meet your current vehicle, charging, minimum-reserve and toll settings.',action:'Return to Parameters',goClass:'primary'});else A.toast(e.message);if(valid())step=ST_PARAMS;}}
    finally{if(optEta)optEta.finish(false);if(autoPlanning===state){autoPlanning=null;if(window.Tasks)Tasks.remove('auto-trip');if(state.cancelled&&step===ST_STOPS)step=ST_ADJ;choiceComplete=true;if(route===owner&&activeKey()===car&&document.body.classList.contains('trip-on'))renderStep();}}
  }
  var SPEED_TRIES=3;   // automatic tries per route before the comparison says it couldn't read them (and offers Try again)
  // The other routes' speed limits, one route at a time (all at once they took 30-40 s each with errors, past the old
  // 15 s wait, and every combination was skipped); each is quick alone and kept 90 days. A failed lookup is asked again by itself (SPEED_TRIES in all, 2 s / 4 s apart).
  async function prepareRecommendationSpeeds(valid,onProg,override){
    if(!valid())return;
    recommendationSpeeds.clear();recommendationTimeSaved.clear();var entries=override||choiceEntries(),sf=speedFn(),todo=[];
    entries.forEach(function(item){
      if(item.primary&&KIND()==='gas'){var from=item.leg?(model.legEnds[item.leg-1]||0):0,to=model.legEnds[item.leg]||model.totalMi;recommendationTimeSaved.set(item.key,speedOff(model)?0:ruleMinutes(flatSecs(model).filter(function(s){return s.to>from&&s.from<to;}).map(function(s){return Object.assign({},s,{from:Math.max(from,s.from),to:Math.min(to,s.to)});}),sf));recommendationSpeeds.set(item.key,(result.opts.model.speedRates||[]).filter(function(r){return r.to>from&&r.from<to;}).map(function(r){return {from:Math.max(from,r.from)-from,to:Math.min(to,r.to)-from,rate:r.rate};}));return;}
      var m=choiceLimitModel(item.route);if(KIND()==='gas'&&(!sf||speedOff(m))){recommendationSpeeds.set(item.key,[]);return;}
      todo.push({item:item,m:m});
    });
    for(var i=0;i<todo.length&&valid();i++){
      var m=todo[i].m;if(onProg)onProg(i,todo.length);
      if(KIND()!=='gas')await hzLoad(todo[i].item.route,todo[i].item.leg);
      for(var attempt=0;attempt<SPEED_TRIES&&valid();attempt++){
        if(m._lim&&m._lim.error){m._lim=null;await new Promise(function(r){setTimeout(r,2000*attempt);});if(!valid())return;}
        ensureLimits(m);var until=Date.now()+120000;
        while(valid()&&m._lim==='loading'&&Date.now()<until)await new Promise(function(r){setTimeout(r,100);});
        if(m._lim&&m._lim!=='loading'&&!m._lim.error)break;
      }
      if(!valid())return;
      if(!m._lim||m._lim==='loading'||m._lim.error)continue; // Do not advertise savings by dropping unknown cruising-speed costs.
      var timed=hzModel(todo[i].item.route);timed._lim=m._lim;
      var secs=flatSecs(timed);recommendationTimeSaved.set(todo[i].item.key,ruleMinutes(secs,sf));recommendationSpeeds.set(todo[i].item.key,sf?T.speedRates(secs,secs.map(function(sc){return Garage.ruleOff(sc.limit);}),sf.f,sf.lo,sf.hi):[]);
    }
  }
  // Use the same per-leg limits and hourly forecasts for preview, acceptance and subsequent planning.
  function applyChoiceLimits(m,sel,models){
    models=models||choiceLimitModels(sel);
    var roads=[],complete=models.length>0;models.forEach(function(lm,i){var lim=lm&&lm._lim;if(!lim||lim==='loading'||lim.error){complete=false;return;}var from=i?(m.legEnds[i-1]||0):0,to=m.legEnds[i]||m.totalMi,scale=(to-from)/lm.totalMi;
      function shift(s){return Object.assign({},s,{from:from+s.from*scale,to:from+s.to*scale,mi:(s.to-s.from)*scale});}
      (lim.roads||[]).forEach(function(r){roads.push(Object.assign(shift(r),{sections:(r.sections||[]).map(shift),pieces:(r.pieces||[]).map(shift)}));});
    });if(complete)m._lim={roads:roads,stats:{composed:true}};return complete;
  }
  function recommendationOpts(m,g,sel,raw){if(KIND()!=='gas')applyChoiceLimits(m,sel);var o=makeBaseOpts(m,g.cands,result.startGal,raw),rates=[];choiceLists().forEach(function(list,i){var from=i?(m.legEnds[i-1]||0):0;rates=rates.concat((recommendationSpeeds.get(RouteChoices.key(i,list[sel[i]]))||[]).map(function(r){return {from:from+r.from,to:from+r.to,rate:r.rate};}));});o.model=T.withSpeeds(m,rates);setReserve(o,result.bufMi*m.combGpm);o.maxDetourMin=result.opts.maxDetourMin;o.refPrice=result.plan.refPrice;return o;}
  async function startRecommendations(){
    if(!recommendationActive()||!result||!result.plan.ok)return;
    if(recommendationBase===result&&recommendationPlan===result.plan&&recommendationState!=='idle')return;
    stopRecommendations();var epoch=recommendationEpoch,base=result,basePlan=result.plan,owner=route,cm=carModel(),current=choiceSelections(),iterator=RouteChoices.combinations(choiceLists(),current,choiceAnswers());
    recommendations=[];recommendationPage=0;recommendationDeclined=0;recommendationBase=base;recommendationPlan=basePlan;recommendationState='running';choicePlanning=true;
    var miss={speed:0,stations:0,routes:[]};recommendationMissing=miss;
    var total=iterator.total-1,done=0,missing=0,tollGaps=0,baseCost=choiceCost(base),baseTime=routeMin({model:model,res:base}),baseTolls=tripTolls(recommendationRaw(current));
    function valid(){return epoch===recommendationEpoch&&route===owner&&result===base&&result.plan===basePlan;}
    function progress(){if(window.Tasks)Tasks.upsert('route-comparison',{text:'Comparing trips '+done+' / '+total,frac:total?done/total:1,cancel:function(){stopRecommendations();recommendationState='cancelled';renderResults();}});}
    progress();
    try{
      await breathe();
      await prepareRecommendationSpeeds(valid,function(i,n){if(window.Tasks)Tasks.upsert('route-comparison',{text:'Getting speed limits for the other routes '+i+' / '+n,frac:n?i/n:1,cancel:function(){stopRecommendations();recommendationState='cancelled';renderResults();}});});
      progress();
      // a few combinations in flight at once, one per planner worker (lazily: the product can be huge)
      var flight=[],width=window.Planner&&Planner.size?Planner.size():1;
      async function settle(job){var p=await job.p;if(!valid())return false;var sel=job.sel,m=job.m,opts=job.opts,raw=job.raw;
        // tolls count: the trip's fuel plus its tolls against yours; an unknown toll amount can't be compared
        if(!tollPolicyCheck(raw).ok){done++;progress();return true;}var td=window.Tolls?Tolls.diff(tripTolls(raw),baseTolls):0;if(td==null&&p.ok){tollGaps++;done++;progress();return true;}
        if(p.ok&&!p.firstDip){var res={plan:p,startGal:base.startGal,opts:opts},saves=baseCost-choiceCost(res)-(td||0);
          if(saves>0.005&&saves+1e-8>=Math.max(0,Number(S.trip.altMinSave)||0))recommendations.push({sel:sel.slice(),saves:saves,tollDiff:td||0,extraMin:routeMin({model:m,res:res})-baseTime,delays:evDelays(p,m,opts,sel),description:raw.description||'Alternative trip'});
        }
        done++;progress();return true;}
      for(var next=iterator.next();!next.done;next=iterator.next()){
        var sel=next.value;if(sel.every(function(k,i){return k===current[i];}))continue;
        if(!valid())return;
        await breathe();var raw=recommendationRaw(sel),m=buildModel(raw,cm),g=cachedChoiceCandidates(raw,m);
        if(!g||g.guessed||sel.some(function(k,i){return !recommendationSpeeds.has(RouteChoices.key(i,choiceLists()[i][k]));})){
          missing++;done++;
          // what was missing, per leg route: its stations (search them again) or its speed limits (try again)
          sel.forEach(function(k,i){var a=choiceLists()[i][k],key=RouteChoices.key(i,a),why=!choiceCandidates.has(key)||choiceCandidates.get(key).guessed?'stations':!recommendationSpeeds.has(key)?'speed':null;if(!why)return;miss[why]++;var name=(a.description||'Route')+(choiceLists().length>1?' on leg '+(i+1):'');if(why==='stations'&&miss.routes.indexOf(name)<0)miss.routes.push(name);});
          progress();continue;}
        var opts=recommendationOpts(m,g,sel,raw);flight.push({sel:sel.slice(),m:m,opts:opts,raw:raw,p:planAsync(opts)});
        if(flight.length>=width&&!await settle(flight.shift()))return;
      }
      while(flight.length)if(!await settle(flight.shift()))return;
      if(!valid())return;
      recommendations.sort(function(a,b){return b.saves-a.saves;});recommendationState=missing?'incomplete':'done';recommendationTollGaps=tollGaps;
      LG.info('routes','Whole-trip comparison complete',{checked:done,missing:missing,tollsUnknown:tollGaps,qualifying:recommendations.length});
    }catch(e){if(valid()){recommendationState='error';LG.warn('routes','Trip comparison failed',String(e&&e.message||e));}}
    finally{if(epoch===recommendationEpoch){choicePlanning=false;if(window.Tasks)Tasks.remove('route-comparison');if(recommendationActive())renderResults();}}
  }
  function recommendationsHtml(){
    var h='<div class="card"><h3>Cheaper trips</h3><p class="lead small keep">Your buffer and maximum detour apply to the entire trip. Next keeps your current trip; choosing an alternative is optional.</p></div>';
    if(recommendationState==='running')h+=A.ldBar('Comparing approved route combinations… You can continue without waiting.');
    if(recommendationTollGaps&&recommendationState!=='running')h+='<div class="note">'+recommendationTollGaps+' trip'+(recommendationTollGaps===1?' wasn\'t':'s weren\'t')+' compared: their tolls aren\'t known. Type the amounts in Route\'s Tolls card.</div>';
    var rm=recommendationMissing;
    if(recommendationState==='incomplete'){
      if(rm.stations)h+='<div class="note">Some trips weren\'t compared: no stations were searched along '+esc(rm.routes.join(', '))+'.<div class="proposal-buttons"><button class="btn tonal" data-rec-scan>Search '+(rm.routes.length===1?'that route':'those routes')+'</button></div></div>';
      if(rm.speed)h+='<div class="note">Some trips weren\'t compared: the speed limits along '+(rm.speed===1?'one route':'some routes')+' couldn\'t be read after '+SPEED_TRIES+' tries.<div class="proposal-buttons"><button class="btn tonal" data-rec-retry>Try again</button></div></div>';
      h+='<div class="note">Your current trip is unchanged.</div>';
    }
    if(recommendationState==='error'||recommendationState==='cancelled')h+='<div class="note">Comparison '+(recommendationState==='cancelled'?'cancelled':'could not finish')+'. Your current trip is unchanged.</div>';
    if(!recommendations.length&&recommendationState==='done')h+='<div class="msg">'+(recommendationDeclined?'All recommendations declined. Next keeps your current trip.':'No approved alternative saves your requested '+money(S.trip.altMinSave||0)+'.')+'</div>';
    recommendations.slice(recommendationPage*5,recommendationPage*5+5).forEach(function(r,j){var i=recommendationPage*5+j;
      h+='<div class="card trip-proposal" data-proposal="'+i+'"><div class="proposal-delta"><span>'+(Math.round(r.extraMin)>0?'+':'')+Math.round(r.extraMin)+' min</span><b class="good">−'+money(r.saves)+'</b></div><p class="lead small keep">'+esc(r.description)+(r.tollDiff?' · '+(r.tollDiff>0?money(r.tollDiff)+' more':money(-r.tollDiff)+' less')+' in tolls, counted':'')+'</p><div class="proposal-map" id="proposalMap'+i+'" aria-label="Proposed route and hazards"></div><p class="lead small keep proposal-weather">Checking forecast timing…</p><div class="proposal-buttons"><button class="btn proposal-decline" data-decline="'+i+'">Decline</button><button class="btn tonal" data-replace="'+i+'">Replace trip</button></div></div>';
    });
    if(recommendations.length>5)h+='<div class="proposal-buttons"><button class="btn tonal" id="proposalPrev"'+(!recommendationPage?' disabled':'')+'>Previous</button><span>'+ (recommendationPage+1)+' / '+Math.ceil(recommendations.length/5)+'</span><button class="btn tonal" id="proposalNext"'+((recommendationPage+1)*5>=recommendations.length?' disabled':'')+'>More trips</button></div>';
    return h;
  }
  function bindRecommendations(){
    document.querySelectorAll('[data-rec-retry]').forEach(function(b){b.onclick=function(){recommendationState='idle';recommendationBase=null;renderResults();startRecommendations();};});
    // the routes the saved trip never searched: searched now (the others keep their saved stations); the comparison runs again after
    document.querySelectorAll('[data-rec-scan]').forEach(function(b){b.onclick=function(){b.disabled=true;LG.info('routes','Search the routes the comparison lacked',{routes:recommendationMissing.routes});stopRecommendations();recommendationState='idle';findStops('missing').then(function(){if(recommendationActive()){renderResults();startRecommendations();}});};});
    if($('proposalPrev'))$('proposalPrev').onclick=function(){recommendationPage--;renderResults();};
    if($('proposalNext'))$('proposalNext').onclick=function(){recommendationPage++;renderResults();};
    document.querySelectorAll('[data-decline]').forEach(function(b){b.onclick=function(){recommendationDeclined++;recommendations.splice(+b.dataset.decline,1);recommendationPage=Math.min(recommendationPage,Math.max(0,Math.ceil(recommendations.length/5)-1));renderResults();};});
    document.querySelectorAll('[data-replace]').forEach(function(b){b.onclick=function(){replaceRecommendation(recommendations[+b.dataset.replace]);};});
    recommendationObserver=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(!entry.isIntersecting)return;recommendationObserver.unobserve(entry.target);drawRecommendation(entry.target,+entry.target.closest('[data-proposal]').dataset.proposal);});},{root:tpBody(),rootMargin:'100px'});
    document.querySelectorAll('.proposal-map').forEach(function(el){recommendationObserver.observe(el);});
  }
  async function drawRecommendation(el,i,override){
    var proposal=override||recommendations[i],epoch=recommendationEpoch;if(!proposal||!el.isConnected)return;
    var raw=recommendationRaw(proposal.sel),m=buildModel(raw,carModel()),points=m.pts.map(function(p){return [p.lat,p.lng];});
    var mini=L.map(el,{zoomControl:false,scrollWheelZoom:false,tap:false,attributionControl:true});
    recommendationMaps.push(mini);mini.attributionControl.setPrefix(false);
    baseMap(mini,L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,className:'osm-tiles',attribution:'© OpenStreetMap'}));
    L.polyline(points,{color:'#4285f4',weight:5,interactive:false}).addTo(mini);mini.fitBounds(L.latLngBounds(points),{padding:[16,16]});
    var label=el.parentElement.querySelector('.proposal-weather');
    try{
      // Forecasts use this combination's arrival times, not the original primary legs' times.
      var at=departAt().getTime(),warnings=0;
      for(var leg=0;leg<proposal.sel.length;leg++){
        if(epoch!==recommendationEpoch||!el.isConnected)return;
        var a=choiceLists()[leg][proposal.sel[leg]];
        if(leg&&S.trip.returnTrip&&!backAuto()&&leg===proposal.sel.length-1&&S.trip.backAt)at=Math.max(at,new Date(S.trip.backAt).getTime());
        var reading=await wxRoute('rest stop',hzModel(a),wxGet,{depart:at,stops:proposal.delays[leg],stateAt:window.Limits&&Limits.stateAt,counties:loadCounties,countyOf:function(f){return window.US_COUNTIES&&US_COUNTIES[f];}});
        if(epoch!==recommendationEpoch||!el.isConnected)return;
        var stats=reading.stats||{};warnings+=(stats.errors||0)+(stats.beyondWeather||0)+(stats.beyondAir||0);
        reading.hazards.forEach(function(x){var seg=hzSlice(a,x.fromMi,x.toMi);if(seg.length>1)L.polyline(seg,{color:RouteWx.COLORS[x.kind],weight:7,interactive:false}).addTo(mini);});
        at+=parseFloat(a.duration||0)*1000+proposal.delays[leg].reduce(function(sum,s){return sum+s.min;},0)*60000;
      }
      label.textContent=warnings?'Forecast coverage is incomplete; review Hazards before departure.':'Estimated forecast hazards · includes planned stop time. Fuel stops not shown.';
    }catch(e){if(el.isConnected)label.textContent='Some forecast hazards could not be checked. Review Hazards before departure.';}
  }
  async function replaceRecommendation(proposal){
    if(!proposal||busy)return;
    stopRecommendations();var epoch=recommendationEpoch,base=result,owner=route,previous={alts:alts,sel:altSel,raw:rawRoute,model:model,selections:choiceSelections()};choicePlanning=true;
    document.querySelectorAll('[data-replace],[data-decline]').forEach(function(b){b.disabled=true;});
    if(window.Tasks)Tasks.upsert('route-comparison',{text:'Updating selected trip…',frac:null});
    try{
      var raw=recommendationRaw(proposal.sel),m=buildModel(raw,carModel()),g=proposal.candidates||cachedChoiceCandidates(raw,m);
      var tollAllowed=tollPolicyCheck(raw);if(!tollAllowed.ok)throw Error(tollAllowed.reason);
      if(!g)throw Error('Missing saved station coverage');
      if(KIND()!=='gas')await energyLimits(m,raw);
      if(epoch!==recommendationEpoch||route!==owner||result!==base)return;
      var opts=proposal.autoOpts||recommendationOpts(m,g,proposal.sel,raw),p=await planAsync(opts);
      if(epoch!==recommendationEpoch||route!==owner||result!==base)return;
      if(proposal.autoValid&&!proposal.autoValid())return false;
      if(!p.ok||p.firstDip)throw Error(p.propulsionReason||'No plan meets your limits');
      // Commit only after the replacement has a valid plan; failures never change the current selection.
      // The routes it replaces were your picks, so they stay approved alternatives: without an answer Hazards asked
      // about them again (and the saved stations left them out, so the next search started over).
      var lists=choiceLists(),answers=choiceAnswers();
      previous.selections.forEach(function(k,i){if(k===proposal.sel[i]||!lists[i]||!lists[i][k])return;var id=RouteChoices.key(i,lists[i][k]);answers[id]=Object.assign({},answers[id],{consider:true,goal:planningPriority(Garage.car())==='time'?'time':'cost'});});
      saveChoices();
      if(legsMode()){route.legs.forEach(function(l,i){l.sel=proposal.sel[i];});rebuildAlts();raw=alts[0];}else altSel=proposal.sel[0];
      rawRoute=raw;model=m;result={plan:p,opts:opts,cands:g.cands,notes:(g.notes||[]).concat(p.fillNearSkipped?[FILL_FAR_NOTE]:[]),unpriced:g.unpriced,stale:g.stale,grade:g.grade,startGal:base.startGal,bufMi:proposal.autoBuffer==null?base.bufMi:proposal.autoBuffer,topMi:base.topMi,topSel:-1,planOffs:''};
      choiceComplete=true;recompute();if(choicePool){var poolRows=(choicePool.official||[]).concat.apply(choicePool.official||[],choicePool.google||[]),stations=KIND()==='ev'?mergeRouteStations(poolRows):Array.from(new Map(poolRows.map(function(s){return [P.stationKey(s),s];})).values()),ks=[altSel].concat(altCompareList());saveTrip({official:stations.map(function(s){var c=Object.assign({},s);delete c.detourExact;delete c.detourMi;delete c.detourRange;return c;}),google:ks.map(function(){return [];}),kind:choicePool.kind||'gas'},ks);}else rememberSel();startSweep();hzPreload();
      // back to Adjustments for the new trip; its Next compares the trips once more (another replacement loops again)
      choiceComplete=!!autoPlanning;recommendationState='idle';closeLegs();step=autoPlanning?ST_STOPS:ST_ADJ;renderStep();return true;
    }catch(e){if(route===owner){if(legsMode())route.legs.forEach(function(l,i){l.sel=previous.selections[i];});alts=previous.alts;altSel=previous.sel;rawRoute=previous.raw;model=previous.model;result=base;choiceComplete=false;}toastMsg('Could not replace this trip. Your original trip is unchanged.');LG.warn('routes','Trip replacement failed',String(e&&e.message||e));}
    finally{if(epoch===recommendationEpoch){choicePlanning=false;if(window.Tasks)Tasks.remove('route-comparison');if(recommendationActive())renderResults();navRender();}}
  }
  function cacheChoiceCandidates(raw,m,g){
    if(!routeFlow()&&!(windows&&windows.enabled())&&!autoPriority()&&KIND()!=='ev')return;choiceLists().forEach(function(list,i){var k=legsMode()?(raw&&raw._sel?raw._sel[i]:hzSel(i)):alts.indexOf(raw),a=list[k];if(!a)return;var from=i?(m.legEnds[i-1]||0):0,to=m.legEnds[i]||m.totalMi;
      var take=function(cs){return (cs||[]).filter(function(c){return (c.leg||0)===i;}).map(function(c){return Object.assign({},c,{d:c.d-from});});};
      var key=RouteChoices.key(i,a),had=choiceCandidates.get(key);if(g.guessed&&had&&!had.guessed)return;   // another route's guess never replaces this leg's searched stations
      var cands=take(g.cands),unpriced=take(g.unpricedCands);choiceCandidates.set(key,{cands:cands,unpricedCands:unpriced,notes:g.notes.slice(),stale:cands.filter(function(c){return c.calc&&c.calc.stale;}).length,unpriced:unpriced.length,grade:g.grade,miles:to-from,guessed:!!g.guessed,incomplete:!!g.incomplete});
    });
  }
  function cachedChoiceCandidates(raw,m){
    var result={cands:[],unpricedCands:[],notes:[],stale:0,unpriced:0,grade:gradeOf()},ok=true;
    choiceLists().forEach(function(list,i){var k=legsMode()?(raw&&raw._sel?raw._sel[i]:hzSel(i)):alts.indexOf(raw),g=choiceCandidates.get(RouteChoices.key(i,list[k]));if(!g){ok=false;return;}var from=i?(m.legEnds[i-1]||0):0;['cands','unpricedCands'].forEach(function(field){result[field]=result[field].concat(g[field].map(function(c){var copy=Object.assign({},c,{d:from+c.d,leg:i,id:c.station.id+(i?'@'+i:'')});delete copy.detourExact;return copy;}));});result.notes=result.notes.concat(g.notes);result.stale+=g.stale;result.unpriced+=g.unpriced;});
    result.notes=Array.from(new Set(result.notes));result.guessed=choiceLists().some(function(list,i){var k=legsMode()?(raw&&raw._sel?raw._sel[i]:hzSel(i)):alts.indexOf(raw),g=choiceCandidates.get(RouteChoices.key(i,list[k]));return g&&g.guessed;});return ok?result:null;
  }
  var layer = L.layerGroup();
  var evRecovery=null,adjustError='',acceptedRecoveryReview=false;
  function evFailureNotice(){
    var r=evRecovery;if(!r||r.base!==result||r.notified||r.options.length||!onPlan(step)||!document.body.classList.contains('trip-on')||['done','error'].indexOf(r.state)<0)return;
    r.notified=true;
    A.confirmDel({always:true,singleAction:true,title:'No checked route works',body:'No checked route can meet your current charging, range, buffer and detour settings.'+(r.errors.length?' Some route data could not be verified.':'')+' Return to Parameters to adjust them.',action:'Return to Parameters',goClass:'primary'}).then(function(){if(evRecovery!==r||result!==r.base||!onPlan(step))return;step=ST_PARAMS;renderStep();});
  }
  function failedPlan(){return !busy&&(!!adjustError||!!(result&&result.plan&&!result.plan.ok));}
  function evDelays(p,m,opts,sel){return sel.map(function(_,i){var from=i?(m.legEnds[i-1]||0):0;return p.stops.filter(function(s){return (s.c.leg||0)===i;}).map(function(s){return {mi:s.c.d-from,min:T.stopDelay(opts,s)};}).concat((p.destinationCharges||[]).filter(function(c){return c.index===i;}).map(function(c){return {mi:c.d-from,min:c.minutes};}));});}
  async function startEVRecovery(jobValid){
    if(KIND()!=='ev'||busy||jobCancel||searchCancelled||!result||result.plan.ok||evRecovery&&evRecovery.base===result&&evRecovery.state!=='suspended')return;
    var r=evRecovery={base:result,state:'running',options:[],errors:[],checked:0},owner=route,carId=activeKey(),selected=choiceSelections(),lists=choiceLists(),all=[];choicePlanning=true;
    lists.forEach(function(list,i){list.forEach(function(a,k){all.push({leg:i,k:k,route:a,key:RouteChoices.key(i,a),primary:k===selected[i]});});});
    function valid(){return (!jobValid||jobValid())&&evRecovery===r&&result===r.base&&route===owner&&activeKey()===carId&&r.state==='running'&&(onPlan(step)||queueWorking&&step===ST_COMPARE);}
    function progress(text,frac){if(window.Tasks)Tasks.upsert('ev-recovery',{text:text,frac:frac,cancel:function(){r.state='cancelled';choicePlanning=false;Tasks.remove('ev-recovery');renderResults();navRender();}});}
    try{
      progress('Checking other EV routes',0);
      for(var i=0;i<all.length&&valid();i++){
        var item=all[i],g=choiceCandidates.get(item.key);
        if(!g){
          var m=hzModel(item.route),ga=await gatherAlt([m],function(f){progress('Finding chargers on other routes',(i+f)/all.length*.6);},{},null,[item.route]);
          if(!valid())return;g=ga.per[0];
          // Recovery may discover a previously unapproved leg. Keep its raw sites
          // for the other combinations and for saving an accepted replacement.
          if(!choicePool)choicePool={official:[],google:[],kind:'ev'};
          choicePool.google=(choicePool.google||[]).concat(ga.raw.google);
          choiceCandidates.set(item.key,{cands:g.cands.map(function(c){return Object.assign({},c,{leg:item.leg});}),unpricedCands:[],notes:g.notes,stale:g.stale,unpriced:g.unpriced,grade:g.grade,miles:m.totalMi,incomplete:!!g.incomplete});
        }
        if(g.incomplete&&r.errors.indexOf('Charger discovery was incomplete.')<0)r.errors.push('Charger discovery was incomplete.');
      }
      if(!valid())return;
      // Earlier candidate snapshots predate prices learned on other legs. Rebuild
      // each leg from the complete, freshly enriched union, without more web reads.
      var rows=(choicePool&&choicePool.official||[]).concat.apply(choicePool&&choicePool.official||[],choicePool&&choicePool.google||[]);
      var priceSnapshot={localOnly:true,skipNetworkPrices:true,google:[{list:mergeRouteStations(rows)}]};
      for(var ci=0;ci<all.length&&valid();ci++){
        var entry=all[ci],legModel=hzModel(entry.route),fresh=await gatherAlt([legModel],function(){},{},priceSnapshot,[entry.route]);if(!valid())return;
        var cg=fresh.per[0],old=choiceCandidates.get(entry.key);
        choiceCandidates.set(entry.key,{cands:cg.cands.map(function(c){return Object.assign({},c,{leg:entry.leg});}),unpricedCands:[],notes:Array.from(new Set(cg.notes.concat(old&&old.notes||[]))),stale:cg.stale,unpriced:cg.unpriced,grade:cg.grade,miles:legModel.totalMi,incomplete:!!(old&&old.incomplete)});
      }
      if(!valid())return;
      await prepareRecommendationSpeeds(valid,function(i,n){progress('Checking other routes’ speed limits',.6+.15*i/Math.max(1,n));},all);if(!valid())return;
      var answers={};all.forEach(function(item){answers[item.key]={consider:true};});var iterator=RouteChoices.combinations(lists,selected,answers),total=iterator.total-1;
      for(var next=iterator.next();!next.done&&valid();next=iterator.next()){
        var sel=next.value;if(sel.every(function(k,i){return k===selected[i];}))continue;var raw=recommendationRaw(sel),m=buildModel(raw,carModel()),g=cachedChoiceCandidates(raw,m);r.checked++;var tollAllowed=tollPolicyCheck(raw);if(!tollAllowed.ok){r.errors.push(tollAllowed.reason);continue;}
        if(!g||sel.some(function(k,i){return !recommendationSpeeds.has(RouteChoices.key(i,lists[i][k]));})){r.errors.push('Some route data could not be checked.');continue;}
        // Match manual selection exactly: a joined route's distance scale can
        // differ slightly from separately cached legs. Reproject, never rescan.
        var exact=await gatherAlt([m],function(){},{},priceSnapshot,[raw]);if(!valid())return;exact.per[0].notes=Array.from(new Set(exact.per[0].notes.concat(g.notes)));g=exact.per[0];
        var opts=recommendationOpts(m,g,sel,raw),p=await planAsync(opts);if(!valid())return;
        LG.info('ev','Feasible route evaluated',{selection:sel,candidates:g.cands.length,ok:!!p.ok,firstDip:!!p.firstDip,reachMi:p.reachMi,stops:p.ok?p.stops.length:0,bufferMi:r.base.bufMi,maxDetourMin:opts.maxDetourMin});
        if(p.ok&&!p.firstDip)r.options.push({sel:sel.slice(),candidates:g,description:raw.description||'Alternative route',minutes:routeMin({model:m,res:{plan:p,opts:opts}}),stops:p.stops.length,delays:evDelays(p,m,opts,sel),saves:0,extraMin:0});
        progress('Checking usable EV trips '+r.checked+' / '+total,.75+.25*r.checked/Math.max(1,total));await breathe();
      }
      if(valid()){r.options.sort(function(a,b){return a.minutes-b.minutes;});r.state='done';LG.info('ev','Usable alternative routes checked',{checked:r.checked,usable:r.options.length});}
    }catch(e){if(valid()){r.errors.push(String(e.message||e));r.state='error';LG.warn('ev','Alternative route check failed',String(e.message||e));}}
    finally{if(evRecovery===r){if(r.state==='running')r.state='suspended';choicePlanning=false;if(window.Tasks)Tasks.remove('ev-recovery');if(onPlan(step)){renderResults();navRender();evFailureNotice();}}}
  }
  function evRecoveryHtml(){var r=evRecovery,h='<div class="card"><h3>Routes that would work</h3><p class="lead small keep">These trips meet your charging, buffer and detour settings. Review their hazards before accepting.</p></div>';if(!r||!r.options.length)return h+'<div class="msg err">No checked route works yet. Adjust your parameters, or retry if discovery was incomplete.</div>';r.options.slice(r.page*5||0,(r.page*5||0)+5).forEach(function(p,i){var at=(r.page||0)*5+i;h+='<div class="card trip-proposal" data-ev-proposal="'+at+'"><div class="proposal-delta"><span>'+fmtDur(p.minutes*60)+'</span><b>'+p.stops+' charging stops</b></div><p>'+esc(p.description)+'</p><div class="proposal-map" data-ev-map="'+at+'" aria-label="Alternative route and hazards"></div><p class="lead small keep proposal-weather">Checking forecast timing…</p><div class="proposal-buttons"><button class="btn proposal-decline" data-ev-decline="'+at+'">Decline</button><button class="btn tonal" data-ev-replace="'+at+'">Accept route</button></div></div>';});if(r.options.length>5)h+='<div class="proposal-buttons"><button class="btn tonal" id="evRecoveryPrev"'+(!r.page?' disabled':'')+'>Previous</button><button class="btn tonal" id="evRecoveryMore"'+(((r.page||0)+1)*5>=r.options.length?' disabled':'')+'>More routes</button></div>';return h;}
  function bindEVRecovery(){var r=evRecovery;if(!r)return;document.querySelectorAll('[data-ev-decline]').forEach(function(b){b.onclick=function(){r.options.splice(+b.dataset.evDecline,1);r.page=Math.min(r.page||0,Math.max(0,Math.ceil(r.options.length/5)-1));renderResults();navRender();};});if($('evRecoveryMore'))$('evRecoveryMore').onclick=function(){r.page=(r.page||0)+1;renderResults();};if($('evRecoveryPrev'))$('evRecoveryPrev').onclick=function(){r.page--;renderResults();};document.querySelectorAll('[data-ev-replace]').forEach(function(b){b.onclick=async function(){var p=r.options[+b.dataset.evReplace];b.disabled=true;var owner=route;for(var i=0;i<p.sel.length;i++)if(p.sel[i]!==hzSel(i)&&!await hzConfirmRisk(hzAlts(i)[p.sel[i]],i,function(){return route===owner&&evRecovery===r;})){b.disabled=false;return;}await replaceRecommendation(p);if(result&&result.plan.ok){evRecovery=null;hzLeg=0;step=ST_HAZ;acceptedRecoveryReview=true;renderStep();}else b.disabled=false;};});recommendationObserver=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(!entry.isIntersecting)return;recommendationObserver.unobserve(entry.target);drawRecommendation(entry.target,0,r.options[+entry.target.dataset.evMap]);});},{root:tpBody(),rootMargin:'100px'});document.querySelectorAll('[data-ev-map]').forEach(function(el){recommendationObserver.observe(el);});}
  var busy = false;
  var priceRefreshActive=false;
  var priceCancelRequested=false;
  var cpRetryPool=new Map(),cpRetryRoute=null,cpRetryBusy=false;
  function cpRetryCard(){var n=window.EVPrices&&EVPrices.failedChargePoints?EVPrices.failedChargePoints().length:0;if(!n)return '';return '<div class="card price-refresh-card"><h3>ChargePoint lookups</h3><p class="lead small keep">'+n+' station page'+(n===1?' did':'s did')+' not load. Successful cached prices are kept.</p><button class="btn tonal" data-retry-cp'+(busy||cpRetryBusy?' disabled':'')+'>Retry failed ChargePoint lookups</button></div>';}
  async function retryCpPages(){if(busy||queueWorking||cpRetryBusy||!window.EVPrices)return;var owner=route,car=activeKey(),r=result,retryCancelled=false;cpRetryBusy=true;busy=true;stopRecommendations();evRecovery=null;if(window.Tasks)Tasks.remove('ev-recovery');renderResults();
    var task=function(f,text){if(window.Tasks)Tasks.upsert('cp-retry',{text:text||'Retrying failed ChargePoint pages',frac:f,cancel:function(){retryCancelled=true;EVPrices.cancel();}});};task(0);
    try{var ret=await EVPrices.retryFailedChargePoints(function(f,done,total){task(f,'ChargePoint retry · '+done+' / '+total);});if(route!==owner||S.carId!==car||result!==r||ret.cancelled)return;
      var changes=new Map(ret.updated.map(function(x){return [x.key,x.price];})),update=function(st){if(!st||!st.netIds)return;var p=changes.get('cp-v2|'+EVPrices.chargePointIds(st).join(','));if(p){st.netPrice=p;delete st.tariffV2;}};
      cpRetryPool.forEach(update);altPricePasses.forEach(function(pass){(pass.rows||[]).forEach(update);});
      if(ret.updated.length){var record=A.KV.get('trips','trip|'+histId(route));if(record&&record.v){var patch=function(s){if(!s)return;(s.official||[]).forEach(update);(s.google||[]).forEach(function(g){(g.list||[]).forEach(update);});};patch(record.v.stations);(record.v.comparison||[]).forEach(function(c){patch(c.replay&&c.replay.stations);});if(!A.KV.put('trips','trip|'+histId(route),record.v))A.toast('Prices read, but could not update the saved trip.');}
        if(r&&cpRetryPool.size){task(null,'Rebuilding stops with updated ChargePoint prices');var projected={localOnly:true,skipNetworkPrices:true,google:[{list:Array.from(cpRetryPool.values())}]},found=await gatherAlt([r.opts.model],function(){},{},projected,[rawRoute],false);
          if(route!==owner||activeKey()!==car||result!==r||retryCancelled)return;var updatedCands=found.per[0].cands,updatedOpts=keepTrafficRaw(Object.assign({},r.opts,{cands:updatedCands}),r.opts),rebuilt=await planAsync(updatedOpts);if(route!==owner||S.carId!==car||result!==r||retryCancelled)return;r.cands=updatedCands;r.opts=updatedOpts;r.plan=rebuilt;recompute();}
      }A.toast(ret.updated.length+' ChargePoint price'+(ret.updated.length===1?'':'s')+' updated'+(ret.failed?' · '+ret.failed+' still need attention.':'.'));
    }catch(e){LG.warn('stations','Targeted ChargePoint retry failed',{error:String(e&&e.message||e).slice(0,160)});A.toast('ChargePoint retry could not complete. Cached prices are kept.');}
    finally{cpRetryBusy=false;if(window.Tasks)Tasks.remove('cp-retry');if(route===owner&&activeKey()===car){busy=false;renderResults();navRender();}}
  }
  function savedPriceReplay(){
    if(replay)return replay;
    if(!result||!model||!alts[altSel])return null;
    var id=histId(route),o=A.KV.get('trips','trip|'+id),v=o&&o.v;
    if(!v||!v.stations||!(v.stations.google||[]).some(function(g){return (g.sig||v.alts&&v.alts[g.k]&&altSig(v.alts[g.k]))===altSig(alts[altSel]);}))return null;
    return {id:id,t:v.savedT||o.t,stations:v.stations,alts:v.alts,partial:true};
  }
  document.addEventListener('click',function(e){
    if(e.target.closest('[data-retry-cp]')){retryCpPages();return;}
    var retryXom=e.target.closest('[data-retry-xom]');if(retryXom){if(busy||queueWorking)return;retryXom.disabled=true;retryXom.textContent='Retrying…';xomFailed.clear();xomBlocked=false;xomUnavailable=false;var stations=[];[result].concat(result&&result.routes?result.routes.map(function(r){return r.res;}):[]).forEach(function(r){if(r)(r.cands||[]).forEach(function(c){if(c.station)stations.push(c.station);});});xomCheck(stations).then(function(){if(xomFailed.size)A.toast('The discount website is still unavailable. Your station results are kept.');repriceRewards();renderResults();}).finally(function(){retryXom.disabled=false;});return;}
    var cancel=e.target.closest('[data-cancel-prices]');
    if(cancel){priceCancelRequested=true;KeylessGas.cancel();cancel.disabled=true;cancel.textContent='Cancelling…';return;}
    var cx=e.target.closest('[data-cancel-search]');
    if(cx){cancelSearch();document.querySelectorAll('[data-cancel-search]').forEach(function(b){b.disabled=true;});document.querySelectorAll('.prog-load .pl').forEach(function(l){l.textContent='Cancelling…';});return;}
    var dd=e.target.closest('[data-split]');
    if(dd){var menu=dd.closest('.price-refresh-card').querySelector('.split-menu'),open=menu.classList.toggle('hidden')===false;dd.setAttribute('aria-expanded',String(open));return;}
    if(!e.target.closest('.split-menu'))document.querySelectorAll('.split-menu:not(.hidden)').forEach(function(m){m.classList.add('hidden');});
    var button=e.target.closest('[data-trip-refresh]');if(!button||busy)return;
    if(button.dataset.tripRefresh==='alt-prices')refreshTripPrices('prices');
    else if(button.dataset.tripRefresh==='retry')refreshTripPrices('retry');
    else if(button.dataset.tripRefresh==='web')refreshTripPrices('web');
    else if(button.dataset.tripRefresh==='discover')refreshTripPrices('discover');
    else refreshTripPrices(true);
  });
  var RF_ICON='<svg class="rf-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>';
  var priceTileOpen=false,priceReplanning=null,priceRefreshNote='',stopsWarningsOpen=false;
  document.addEventListener('toggle',function(e){if(e.target.matches&&e.target.matches('[data-stops-warnings]')&&e.target.isConnected)stopsWarningsOpen=e.target.open;},true);
  document.addEventListener('toggle',function(e){if(e.target.matches&&e.target.matches('[data-price-tile]'))priceTileOpen=e.target.open;},true);
  document.addEventListener('change',function(e){if(e.target.matches('[data-price-reroute]')){S.trip.priceReroute=e.target.checked;A.save();rememberSel();}});
  function restHelp(text){return '<button type="button" class="qi" aria-label="More info" data-q="'+encodeURIComponent(text)+'">?</button>';}
  function automaticRefreshTile(){return '<details class="card price-refresh-tile" data-price-tile'+(priceTileOpen?' open':'')+'><summary>Refresh station prices '+restHelp('Buffer and maximum detour adjust automatically after a refresh. Your speed settings stay unchanged.')+'</summary><label class="nf chk"><span>Automatically switch to a cheaper route and choose rest stops again '+restHelp('Compares routes between your original destinations without added rests. A cheaper route removes added rests and requires new stop selection and hazard review. Otherwise your rests stay.')+'</span><input type="checkbox" data-price-reroute'+(S.trip.priceReroute!==false?' checked':'')+(priceReplanning||busy?' disabled':'')+'></label>'+(restPending()?'<p class="lead keep">Finish rest timing before refreshing prices.</p>':refreshCard())+(priceRefreshNote?'<p class="lead keep" role="status">'+esc(priceRefreshNote)+'</p>':'')+'</details>';}
  function originalPriceRoute(){
    if(route.priceOriginal)return route.priceOriginal;
    if(!restRows().length){var saved={stops:route.stops.slice(),legs:legsMode()?route.legs.map(function(l){return {alts:l.alts.slice(),sel:l.sel};}):[{alts:alts.slice(),sel:altSel}],answers:JSON.parse(JSON.stringify(choiceAnswers()))};if(windows&&windows.enabled()){var session=windows.current();saved.hours=(session.rows||[]).filter(function(r){return session.consent.allowed(r);}).map(function(r){saved.answers[r.routeKey]={consider:true};return {leg:r.leg,key:r.routeKey,depart:r.depart,slotMs:r.slotMs};});}return saved;}
    var plain=route;while(plain.stops.some(function(p){return p.rest;})){var index=plain.stops.map(function(p){return !!p.rest;}).lastIndexOf(true);plain=RestPlan.remove(plain,index).route;}
    if(!plain.legs||plain.legs.some(function(l,i){if(!l||!l.alts||!l.alts.length)return true;var pts=T.decodePolyline(l.alts[l.sel||0].polyline.encodedPolyline);return T.hav(pts[0],plain.stops[i])>.05||T.hav(pts[pts.length-1],plain.stops[i+1])>.05;}))throw Error('The original road could not be recovered from this older saved trip. Rest stops were kept.');
    return {stops:plain.stops,legs:plain.legs,answers:{},legacy:true};
  }
  function priceWindowsFit(o,p,indices){
    var timeline=T.scheduleTimeline(o,p);if(o._priceHours&&o._priceHours.some(function(hours,i){return !timeline[i]||!hours.some(function(h){return TimeWindows.inSlot(timeline[i].depart,h);});}))return false;
    if(!windows||!windows.enabled())return true;var bounds=windows.arrivals(),ds=windows.config().destinations||[];
    return indices.slice(1).every(function(old,i){var row=timeline[i],b=bounds[old-1],d=ds[old-1]||{},next=timeline[i+1];return row&&(!b||row.arrive>=b.start-1000&&row.arrive<=b.end+1000)&&(!next||!d.leaveStart||!d.leaveEnd||next.depart>=Date.parse(d.leaveStart)-1000&&next.depart<=Date.parse(d.leaveEnd)+1000);});
  }
  async function refreshCheaperOriginalRoute(valid){
    try{
      var base=originalPriceRoute();base=Object.assign({},base,{legs:base.legs.map(function(l){return {alts:l.alts.slice(),sel:l.sel};})});var indices=route.stops.map(function(p,i){return p.rest?-1:i;}).filter(function(i){return i>=0;}),lists=base.legs.map(function(l){return l.alts;}),selected=base.legs.map(function(l){return l.sel||0;}),answers=base.answers||{},current=null,best=null,known=restSeedRows(result),incomplete=0;
      if(!base.legacy&&lists.some(function(l){return l.some(function(a){return !roadsFit(a);});}))return false;   // never compared with another rig's roads
      // Older saved rests retained only their selected road. Discover alternatives for those original endpoints,
      // preserving the exact original as the comparison baseline; never compare against the rest detour itself.
      if(base.legacy){for(var i=0;i<lists.length&&valid();i++){var found={alts:truckWant()?await truckAlts({stops:[base.stops[i],base.stops[i+1]],avoid:route.avoid},i):await websiteRoutes({stops:[base.stops[i],base.stops[i+1]],avoid:route.avoid})},seen=new Set(lists[i].map(altSig));found.alts.forEach(function(a){if(!seen.has(altSig(a))){seen.add(altSig(a));lists[i].push(a);answers[RouteChoices.key(i,a)]={consider:true};}});}}
      var it=RouteChoices.combinations(lists,selected,S.trip.altCompare?answers:{}),n=0;
      for(var next=it.next();!next.done&&valid();next=it.next()){
        if(window.Tasks)Tasks.upsert('price-optimization',{text:'Comparing routes without added rests · '+(++n)+' / '+it.total,frac:n/it.total});
        var sel=next.value,parts=sel.map(function(k,i){return lists[i][k];}),raw=T.joinRoutes(parts),m=T.buildRoute(raw,carModel()),toll=Tolls.ofTrip(parts,S.trip.tollAmounts);
        if(toll.cost==null||!AutoTrip.checkTolls(tollPreference(),parts.map(tollsOf),planningPriority(Garage.car())).ok){incomplete++;continue;}
        var start=route.restStartAdjustment?Date.parse(route.restStartAdjustment.originalDepart):departAt().getTime();if(!Number.isFinite(start))start=departAt().getTime();
        var anchors=restDepartureAnchors(),waits=indices.slice(1,-1).map(function(old,i){return {d:m.legEnds[i],at:anchors[old]};}).filter(function(w){return Number.isFinite(w.at);});
        if(traffic&&traffic.enabled())m=await trafficPrepare(raw,m,start,{valid:valid,waits:waits,phase:'price-route-comparison'});if(!valid())return false;
        ensureLimits(m);var until=Date.now()+120000;while(valid()&&m._lim==='loading'&&Date.now()<until)await new Promise(function(r){setTimeout(r,100);});if(!valid())return false;
        if(!m._lim||m._lim==='loading'||m._lim.error){incomplete++;continue;}
        var sf=speedFn();if(KIND()==='gas'&&sf&&!speedOff(m)){var secs=flatSecs(m);m=T.withSpeeds(m,T.speedRates(secs,secs.map(function(sc){return Garage.ruleOff(sc.limit);}),sf.f,sf.lo,sf.hi));}
        var inventory={localOnly:true,skipNetworkPrices:true,official:KIND()==='gas'?known:[],google:[{k:altSel,list:known}]},g=KIND()==='gas'?await gatherAll([m],function(){},{},false,inventory,[altSel]):await gatherAlt([m],function(){},{},inventory,[raw]);if(!valid())return false;
        var row=g.per[0],o=makeBaseOpts(m,row.cands,result.startGal,raw);o._priceOriginal=true;o._priceIndices=indices;o._priceHours=base.hours?sel.map(function(k,i){return base.hours.filter(function(h){return h.leg===i&&h.key===RouteChoices.key(i,lists[i][k]);});}):null;o.rewardDepartAt=start;o.waits=waits;o.legDepartures=null;
        if(KIND()==='ev'&&window.EVCharging){var ed=EVCharging.state(S.trip,route.stops),items={};indices.slice(1).forEach(function(old,i){if(ed.items[old-1])items[i]=ed.items[old-1];});var trip=Object.assign({},S.trip,{evDestinations:{signature:EVCharging.signature(base.stops),items:items}});o.destinationCharges=EVCharging.policies(trip,base.stops,Garage.car(),m,Garage.tank(),ChargerData.referencePrice('ev'));}
        if(o.propulsionContext){o.propulsionContext=Object.assign({},o.propulsionContext,{departAt:start,waits:waits,weather:[]});var wx=await wxRoute('energy use',m,wxGet,{depart:start});if(!valid())return false;o.propulsionContext.weather=wx.temperatures||[];}
        var optimum=await optimizeRefreshedOptions(o,valid,false,'cost');if(!valid())return false;if(!optimum||!priceWindowsFit(optimum.opts,optimum.plan,indices)){incomplete++;continue;}
        optimum=Object.assign(optimum,{cost:optimum.cost+toll.cost,sel:sel,raw:raw,candidates:row,baseline:sel.every(function(k,i){return k===selected[i];})});if(optimum.baseline)current=optimum;if(!best||optimum.cost<best.cost-.005)best=optimum;
      }
      if(!valid())return false;
      if(!current||!best||best.baseline||!(best.cost<current.cost-.005)){priceRefreshNote+=incomplete?' Some original routes could not be compared; current route kept.':' No cheaper route found without added rest stops.';return false;}
      var currentOpts=Object.assign({},current.opts,{lite:false}),currentFull=await planAsync(currentOpts,valid,1);if(!valid())return false;
      var fullOpts=Object.assign({},best.opts,{lite:false}),full=await planAsync(fullOpts,valid,1);if(!valid())return false;if(!full.ok||full.firstDip||!currentFull.ok||currentFull.firstDip||!priceWindowsFit(fullOpts,full,indices)||!priceWindowsFit(currentOpts,currentFull,indices))throw Error('The cheaper route failed its final timing check.');
      var finalCurrentCost=choiceCost({plan:currentFull,startGal:currentOpts.startGal})+Tolls.ofTrip(selected.map(function(k,i){return lists[i][k];}),S.trip.tollAmounts).cost,finalBestCost=choiceCost({plan:full,startGal:fullOpts.startGal})+Tolls.ofTrip(best.sel.map(function(k,i){return lists[i][k];}),S.trip.tollAmounts).cost;if(!(finalBestCost<finalCurrentCost-.005)){priceRefreshNote+=' No cheaper route remained after final traffic checks.';return false;}current.cost=finalCurrentCost;best.cost=finalBestCost;
      var nextRoute=Object.assign({},route,{stops:base.stops,legs:lists.map(function(list,i){return {alts:list,sel:best.sel[i]};}),restEditing:false,restRecords:null,priceRestReview:indices.length<route.stops.length,priceOriginal:null,restStartAdjustment:null,mapsRoutes:null,routeIndex:null});
      if(S.trip.windowPlan&&S.trip.windowPlan.destinations){var ds=S.trip.windowPlan.destinations;S.trip.windowPlan.destinations=indices.slice(1).map(function(old){return ds[old-1]||{};});}if(Array.isArray(S.trip.legDepartures))S.trip.legDepartures=indices.slice(0,-1).map(function(old){return S.trip.legDepartures[old];});
      if(KIND()==='ev'&&typeof trip!=='undefined')S.trip.evDestinations=trip.evDestinations;
      delete fullOpts._priceOriginal;delete fullOpts._priceHours;delete fullOpts._priceIndices;route=nextRoute;restGeneration++;restSession=null;restDraft=null;clearTimeout(restSaveTimer);S.trip.depart=windowLocal(fullOpts.rewardDepartAt);S.trip.departNow=false;S.trip.bufferMi=best.buffer;S.trip.maxDetourMin=best.detour;
      route.legs.forEach(function(l,i){l.key=legKey(route,i);});rebuildAlts();altSel=0;rawRoute=alts[0];model=fullOpts.model;result={plan:full,opts:fullOpts,cands:best.candidates.cands,notes:(best.candidates.notes||[]).concat(['Prices made another original route '+money(current.cost-best.cost)+' cheaper. Choose rest stops again.']),unpriced:best.candidates.unpriced,stale:best.candidates.stale,grade:best.candidates.grade,startGal:fullOpts.startGal,bufMi:best.buffer,topMi:S.trip.topUpMi,topSel:-1};
      resetChoices(route.histId);choiceComplete=true;choicePool=null;choiceCandidates.clear();recompute();compareReviewed=0;compareReviewKey=null;compareReviewProof=null;built={};routeBounds=null;drawn={};step=ST_HAZ;hzLeg=0;priceRefreshNote='Cheaper route selected; review hazards and choose rest stops again.';
      LG.info('routes','Price refresh selected cheaper original route',{oldCost:current.cost,newCost:best.cost,savings:current.cost-best.cost,removedRests:indices[indices.length-1]+1-indices.length});return true;
    }catch(e){if(valid()){priceRefreshNote+=' Route comparison unavailable: '+e.message;LG.warn('routes','Price refresh kept route after comparison failure',{reason:e.message});}return false;}
  }
  async function optimizeRefreshedOptions(template,valid,keepRests,priority){
    return AutoTrip.search({floor:bufFloor(),buffer:tripBuf(),detour:Math.max(1,Math.min(30,+S.trip.maxDetourMin||10)),detours:DET_STEPS,priority:priority,width:Planner.size(),valid:valid,
      evaluate:async function(x){var o=Object.assign({},template,{_trafficRaw:template._trafficRaw,bufferGal:x.buffer*template.model.combGpm,arriveGal:x.buffer*template.model.combGpm,maxDetourMin:x.detour,objective:priority==='time'?'time':null,lite:true});o.rewardPriceAt=function(c,m,stops){var at=new Date(T.travelClock(m,c.d,o.rewardDepartAt,stops,o.waits,o,o.destinationCharges));if(c.est||!c.station||c.station.brand!=='citgo')return Object.assign({},c,{rewardMonth:P.monthKey(at)});var q=P.tripPrice(c.station,gradeOf(),S,new Date(),at);return q?Object.assign({},c,q):c;};var p=await planAsync(o,valid,10);if(!valid()||!p.ok||p.firstDip)return null;
        if(keepRests&&restRows().length){var fit;try{fit=fitRestStart(o,p,route.stops,restDepartureAnchors());}catch(e){if(e.code==='rest_departure_anchor')return null;throw e;}if(fit&&(fit.shiftMs>1000||JSON.stringify(fit.waits)!==JSON.stringify(o.waits))){o=Object.assign({},o,{rewardDepartAt:fit.depart,waits:fit.waits});p=await planAsync(o,valid,10);}if(!p.ok||restPlanIssues(o,p).length)return null;}
        if(o._priceIndices&&!priceWindowsFit(o,p,o._priceIndices))return null;return {opts:o,plan:p,cost:choiceCost({plan:p,startGal:o.startGal}),minutes:routeMin({model:o.model,res:{plan:p,opts:o}})};},
      progress:function(n){if(window.Tasks)Tasks.upsert('price-optimization',{text:'Adjusting buffer and detour · '+n+' settings checked',frac:null});}});
  }
  async function refreshTripPrices(force){
    if(!autoPriority())return findStops(force);
    if(priceReplanning||busy||restPending()||!result)return;
    var owner=route,car=activeKey(),previous=result,state=priceReplanning={cancelled:false},valid=function(){return priceReplanning===state&&!state.cancelled&&route===owner&&activeKey()===car;};priceRefreshNote='';stopRecommendations();choiceComplete=true;gateTabs();
    try{await findStops(force);if(!valid())return;if(!result||jobCancel)throw Error('Price refresh did not finish. Your previous plan is retained.');var refreshed=result;
      var template=Object.assign({},refreshed.opts,{_trafficRaw:refreshed.opts._trafficRaw,waits:restRows().length?restClockWaits(refreshed.opts.model):destinationWaits(refreshed.opts.model),_priceIndices:route.stops.map(function(_,i){return i;})}),best=await optimizeRefreshedOptions(template,valid,true,autoPriority());if(!valid())return;if(!best)throw Error('Updated prices could not produce an automatic plan that keeps your rest timing and reserve floor.');
      var fullOpts=Object.assign({},best.opts,{lite:false}),full=await planAsync(fullOpts,valid,1);if(!valid())return;if(!full.ok||restPlanIssues(fullOpts,full).length||!priceWindowsFit(fullOpts,full,fullOpts._priceIndices))throw Error('The refreshed plan could not keep your stop timing.');delete fullOpts._priceIndices;
      result=Object.assign({},refreshed,{opts:fullOpts,plan:full,bufMi:best.buffer,sweep:null,dsweep:null,routes:null,topSel:-1});model=fullOpts.model;S.trip.bufferMi=best.buffer;S.trip.maxDetourMin=best.detour;applyRestStart(fullOpts.rewardDepartAt);recompute();
      previous=result;priceRefreshNote='Prices refreshed. Buffer '+best.buffer+' mi; maximum detour '+best.detour+' min. Current route retained.';
      if(S.trip.priceReroute!==false){var changed=await refreshCheaperOriginalRoute(valid);if(changed){owner=route;priceRefreshNote='A cheaper route was selected. Review its hazards, then choose your rest stops again.';}}
      if(valid()){var inventory=restSeedRows(result);compareCapture();saveTrip({official:KIND()==='gas'?inventory:[],google:KIND()==='gas'?[[]]:[inventory],kind:KIND()},[altSel]);A.save();LG.info('plan','Automatic price refresh completed',{bufferMi:result.bufMi,maxDetourMin:result.opts.maxDetourMin,reroute:S.trip.priceReroute!==false,rests:restRows().length});}
    }catch(e){if(valid()){result=previous;model=previous.opts.model;priceRefreshNote='Refresh could not finish: '+e.message;LG.warn('plan','Automatic price refresh failed; previous plan retained',{reason:e.message});}}
    finally{if(priceReplanning===state){priceReplanning=null;if(window.Tasks)Tasks.remove('price-optimization');if(document.body.classList.contains('trip-on'))renderStep();}}
  }
  function refreshCard(){
    if(KIND()==='ev'&&model)return '<div class="card price-refresh-card"><h3>Remembered charging stations</h3>'+(busy?'<div class="scan-pending" aria-busy="true"><span></span><span></span></div>':'<div class="scan-launches"><button class="btn primary" data-trip-refresh="alt-prices">Update prices</button>'+A.qBtn('Requests updated prices at known chargers without discovering locations. Website restrictions still apply; completed observations are retained.')+'<button class="btn tonal" data-trip-refresh="api">Rediscover stations</button>'+A.qBtn('Checks this route again for new or changed chargers through enabled providers. Uses their request budgets. Known locations and observations stay in app storage across trips.')+'</div>')+'</div>'+cpRetryCard();
    if(KIND()!=='gas'||!model)return '';
    var saved=savedPriceReplay(),web=!!saved;
    var capped=Number(S.monthlyCap)>0&&N.callsThisMonth()>=Number(S.monthlyCap),apiUnavailable=capped||!S.apiKey;
    var known=saved?(saved.stations.official||[]).slice():[];if(saved)(saved.stations.google||[]).forEach(function(g){known=known.concat(g.list||[]);});
    web=web&&known.length>0;
    var estimate=KeylessGas.estimate(known,gradeOf()),minutes=Math.max(1,Math.ceil(estimate.seconds/60));
    var webHelp='Best for price refreshes at stations already saved with this trip. No Places or Routes calls. '+(web?'Estimated '+(estimate.seconds<60?'under a minute':'about '+minutes+' minutes')+' for '+estimate.areas+' areas with '+estimate.readers+' readers'+(estimate.measured?', based on recent scans':'; initial estimate, refined while scanning')+'. Cache reuse and website restrictions affect timing. ':'Find stations first or open a saved trip to estimate the refresh time. ')+'Only explicitly published fuel-grade prices are used; missing prices remain unchanged.';
    var apiHelp='Best for station discovery along a new route. It can also refresh prices very quickly, but uses your Places API budget. Saved route geometry is reused.'+(capped?' Your monthly Places cap is reached.':'')+(!S.apiKey?' Add the recommended API key in Settings to use this option.':'');
    return '<div class="card price-refresh-card"><h3>Refresh station prices</h3>'+
      (busy?'<div class="scan-pending" aria-busy="true"><span></span><span></span></div>':
      '<div class="scan-launches"><span class="split-btn"><button class="btn primary" data-trip-refresh="web"'+(!web?' disabled':'')+'>'+RF_ICON+'No API</button>'+
        '<button type="button" class="btn primary split-dd" data-split aria-haspopup="true" aria-expanded="false" aria-label="More No API options">▾</button></span>'+A.qBtn(webHelp)+
        '<button class="btn primary" data-trip-refresh="api"'+(apiUnavailable?' disabled':'')+'>'+RF_ICON+'API</button>'+A.qBtn(apiHelp)+
        // finding stations already ran when the trip was planned: doing it again is a "force" option, tucked under No API
        '<div class="split-menu hidden"><button type="button" class="btn primary" data-trip-refresh="discover">'+RF_ICON+'Rediscover stations</button>'+
        A.qBtn('Searches the whole route again for stations, without the API (it already ran when you planned the trip). Slower: overlapping website searches, '+KeylessGas.readerCount(A)+' readers (Settings), with progress and Cancel. No paid fallback; your brand filters still apply.')+'</div></div>')+'</div>';
  }
  var replay = null;     // a trip opened from history: {id, t, stations} — its saved stations are used instead of new lookups
  var loadingTrip = false;   // a saved trip is being opened (its route is read just after the panel is up)

  /** Shared top-dock progress; navigation never doubles as a loading bar. */
  function prog(frac, label) {
    if (busy && A.job && A.job() && A.job().kind === 'trip') { A.jobProg(frac, label);mapLoaded(); }
    else if(routing&&window.Tasks){Tasks.upsert('route-fetch',{text:label,frac:frac});mapLoaded();}
    else if(mapLd&&mapLd.live)mapLd.set(frac,label);
    var b=$('tGetRoutes');if(routing&&b)b.disabled=true;
    routeGate();
  }
  /**
   * While stops are worked out, keep the normal tile layout as CSS placeholders.
   */
  function skelCard(title, body) { return '<div class="card skel"><div class="sk-h">' + esc(title) + '</div>' + (body || '') + '</div>'; }
  function skelRows(n) { var h = ''; for (var i = 0; i < n; i++) h += '<div class="sk-row"><span class="sk-dot"></span><span class="sk-lines"><span></span><span></span></span><span class="sk-price"></span></div>'; return h; }
  function skelStops(label) {
    return skelCard(KIND() === 'ev' ? 'Charging stops' : 'Fuel stops', skelRows(2)) +
      '<div class="gas-tiles skel-tiles">' + skelCard(KIND() === 'ev' ? 'Charge to leave with' : 'Gas to leave with', '<div class="sk-big"></div>') +
      skelCard(KIND() === 'ev' ? 'Charge when you arrive' : 'Gas when you arrive', '<div class="sk-big"></div>') + '</div>';
  }
  function skelAdjust(label) {
    return refreshCard()+tipBox() + skelCard('Buffer for this trip', '<div class="sk-slider"></div>') +
      skelCard('Max. detour per stop', '<div class="sk-slider"></div>') + skelCard('Cruising speed', '<div class="sk-slider"></div>');
  }
  function progEnd() { if(window.Tasks)Tasks.remove('route-fetch');var b=$('tNext');if(b){b.classList.remove('busy');b._sub=null;}navRender(); }
  /** Let the screen draw (a progress bar, a tapped button) before a stretch of heavy work. */
  function paint() { return UiWork.paint(); }
  // the big map, grayed out with a progress bar while the route and stops are drawn (shows only past 0.75 s)
  var mapLd = null;
  function mapLoading(label, frac) {
    if(routing||A.job&&A.job()||$('trip')&&$('trip').classList.contains('hidden')){mapLoaded();return;}
    if(!mapLd||!mapLd.live)mapLd={live:true,set:function(f,t){if(window.Tasks)Tasks.upsert('trip-draw',{text:t||label,frac:f});},done:function(){this.live=false;if(window.Tasks)Tasks.remove('trip-draw');}};
    mapLd.set(frac==null?null:frac,label);
  }
  function mapLoaded(){if(mapLd){mapLd.done();mapLd=null;}if(window.Tasks)Tasks.remove('trip-draw');}
  var routing = false, freshRoutes = false;
  function show(el, on) { el.classList.toggle('hidden', !on); }
  function fmtDur(sec) { var m = Math.round(sec / 60), h = Math.floor(m / 60); return h ? h + ' h ' + (m % 60) + ' min' : m + ' min'; }
  function money(v) { return (v < 0 ? '−$' : '$') + Math.abs(v).toFixed(2); }
  function gradeOf() { return window.Garage ? Garage.grade() : (S.grade || 'regular'); }
  // units of the car you're planning with: gal, kWh (EV) or kg (hydrogen)
  function UN() { return window.Garage && Garage.unit ? Garage.unit() : 'gal'; }
  function KIND() { return window.Garage && Garage.kind ? Garage.kind() : 'gas'; }
  function FW() { return { gas: 'Gas', ev: 'Charge', h2: 'Hydrogen' }[KIND()]; }
  function gradeLabel(g) { return P.GRADES[g] ? P.GRADES[g].label : g === 'electric' ? 'Electric' : g === 'hydrogen' ? 'Hydrogen' : String(g || ''); }

  // ---------- the trip planner: Garage → Route → Stops → Departure ----------
  // One panel over the map, in four steps, with Back / Next pinned at the bottom. Next checks the step's required
  // fields first and points at the first one missing (red outline for a box, a pulse for something to pick).
  var STEPS = ['Garage', 'Advisory', 'Route', 'Parameters', 'Hazards', 'Adjustments', 'Stops', 'Compare', 'Departure', 'Timing', 'Stations'], step = 1;
  var ST_GARAGE = 1, ST_ADVISORY = 2, ST_ROUTE = 3, ST_HAZ = 5, ST_PARAMS = 4, ST_ADJ = 6, ST_STOPS = 7, ST_COMPARE = 8, ST_DEPART = 9, ST_TIMING = 10, ST_SCOUT = 11;
  // 0.0.454: Timing (id 10) sits between Route and Parameters. ord() gives it a place in the old numeric checks.
  // Stations (id 11) sits between Stops and Departure, on trips that check station layouts (scoutOn).
  var STEP_ORDER=[1,2,3,4,10,5,8,6,7,11,9];
  function ord(k){return k===ST_TIMING?4.5:k===ST_SCOUT?8.5:k;}
  function rank(k){return STEP_ORDER.indexOf(k);}
  function basicMode(){return !tmpl&&S.trip.plannerMode==='basic';}
  // ---------- your trip template (0.0.639) ----------
  // Owner: "a way for the user to make a default trip template … convert [Settings → Trip defaults] to a template
  // walkthrough. like obviously they won't put a route in but they can configure most things without it". Settings opens
  // these same steps (Garage, Route's options, Parameters, Timing) with no trip: whatever needs a route is hidden
  // (body.trip-template in app.css), Next walks the steps without the route checks, and the last step saves S.tripDefaults
  // (tripprefs.js), which every new trip starts from. A trip you had open (Continue) is set aside and comes back as it was.
  var tmpl=null,TPL_STEPS=[ST_GARAGE,ST_ROUTE,ST_PARAMS,ST_TIMING];
  function tplHead(){var many=TripPrefs.templates(S).length>1,def=tmpl.id===S.tripTemplateId;return '<div class="tpl-banner" role="note"><b>Trip template'+(many&&tmpl.name?': '+esc(tmpl.name):'')+'</b><span>'+(def?'New trips start with these settings.':'Trips you start with this template use these settings.')+' Your saved trips keep their own.</span></div>';}
  function openTemplate(o){
    o=o||{};
    if(tmpl||!window.TripPrefs)return false;
    if(busy||queueWorking||document.body.classList.contains('trip-on')){A.toast('Close the trip (and let its search finish) first.');return false;}
    var t0=S.trip;
    TripPrefs.templates(S);   // (makes your first template from your defaults)
    var tp=TripPrefs.template(S,o.id)||TripPrefs.template(S,S.tripTemplateId);
    tmpl={id:tp.id,name:tp.name,done:o.done||null,held:!!window.__tripPrefsHeld,trip:JSON.parse(JSON.stringify(t0)),choices:t0.routeChoices,route:route,model:model,rawRoute:rawRoute,result:result,step:step,car:S.carId};
    TripPrefs.apply(S,TripPrefs.prefsFor(S,tp.id));
    window.__tripPrefsHeld=true;   // S is the template being edited, not Settings
    S.trip=Object.assign({},S.trip,{link:'',from:'',to:'',via:[],arrivals:{},returnTo:null,returnTrip:false});
    Object.defineProperty(S.trip,'routeChoices',{value:{},writable:true,configurable:true,enumerable:false});
    route=null;model=null;rawRoute=null;result=null;
    resetSteps();step=ST_GARAGE;document.body.classList.add('trip-template');
    LG.info('trip','Trip template opened',{default:tp.id===S.tripTemplateId,templates:S.tripTemplates.length});
    openTrip(ST_GARAGE);return true;
  }
  /** Leaves the template: save = write it to your defaults; else they stay as they were. */
  function closeTemplate(save){
    if(!tmpl)return;var t0=tmpl;
    collectSafe();
    var edited=TripPrefs.read(S);if(save)TripPrefs.store(S,t0.id,edited);   // the default's go to S.tripDefaults
    closePage();mapLoaded();document.body.classList.remove('trip-on','trip-full','trip-template');
    tmpl=null;resetSteps();
    route=t0.route;model=t0.model;rawRoute=t0.rawRoute;result=t0.result;step=t0.step;
    S.trip=t0.trip;Object.defineProperty(S.trip,'routeChoices',{value:t0.choices||{},writable:true,configurable:true,enumerable:false});
    window.__tripPrefsHeld=t0.held;
    if((S.cars||[]).some(function(c){return c.id===t0.car;})&&!(save&&t0.id===S.tripTemplateId))S.carId=t0.car;   // your vehicle, unless you just gave your default template another
    defaultsKeepCar();   // the default template's settings: as saved, or as before
    A.save();A.syncMain();
    if(save){LG.info('trip','Trip template saved',{default:t0.id===S.tripTemplateId,trip:Object.keys(edited.trip||{}).length,top:Object.keys(edited.top||{}).length});A.toast(t0.id===S.tripTemplateId?'Template saved. New trips start with it.':'Template \u201c'+t0.name+'\u201d saved.');}
    if(t0.done)t0.done(!!save);
  }
  function tplTimingHtml(){var m=S.earlyDepartMin==null?20:S.earlyDepartMin;return '<div class="card" id="tTplTiming"><h3>Timing and energy</h3>'+
    '<div class="field"><div class="lbl">Leave earlier when traffic allows<small>Trips with time windows: leave as early as your window allows when traffic adds no more than the minutes below over the whole trip.</small></div>'+sw('tTplEarly',S.earlyDepartOn===true)+'</div>'+
    '<div class="grid2">'+num('tTplEarlyMin','Extra traffic allowed (min)',m,1,'whole trip, 0–240',0,240)+'<span></span></div>'+
    '<div class="field"><div class="lbl">Raise traffic allowance to fit my windows<small>If your usual allowance blocks a plan, try the smallest increase that works. Applies only to that plan.</small></div>'+sw('tTplRaise',S.earlyDepartAutoRaise===true)+'</div>'+
    '<div class="field"><div class="lbl">Estimate traffic energy (experimental)<small>Stop-and-go fuel use and EV cabin energy from a traffic forecast. Estimates, not measured.</small></div>'+sw('tTplEnergy',S.trafficEnergy===true)+'</div>'+
    '<div class="field"><div class="lbl">Look up posted speed limits<small>Free, from the Federal Highway Administration (sends points along your route to geo.dot.gov). Off = state maximums only.</small></div>'+sw('tTplLimits',S.limitLookup!==false)+'</div></div>';}
  function bindTplTiming(){
    var on=function(id,k){var e=$(id);if(e)e.onchange=function(){S[k]=e.checked;if(k==='trafficEnergy')window.dispatchEvent(new Event('trafficsettingschange'));};};
    on('tTplEarly','earlyDepartOn');on('tTplRaise','earlyDepartAutoRaise');on('tTplEnergy','trafficEnergy');
    var lim=$('tTplLimits');if(lim)lim.onchange=function(){S.limitLookup=lim.checked;};
    var n=$('tTplEarlyMin');if(n)n.onchange=function(){var v=parseInt(n.value,10);S.earlyDepartMin=Number.isFinite(v)?Math.max(0,Math.min(240,v)):20;n.value=S.earlyDepartMin;};
  }
  function visibleSteps(){if(tmpl)return TPL_STEPS;var scout=scoutOn(),basic=basicMode(),auto=autoPriority();return STEP_ORDER.filter(function(k){return !(k===ST_SCOUT&&!scout||k===ST_ADJ&&(basic||auto)||k===ST_COMPARE&&basic);});}
  function nextStep(k){var order=visibleSteps();return order.find(function(n){return rank(n)>rank(k);})||order[order.length-1];}
  function prevStep(k){var order=visibleSteps();return order.filter(function(n){return rank(n)<rank(k);}).pop()||order[0];}
  var queueEngine=null,queueWorking=false,queueSwitching=false,queueViewCar=null;
  var compareEntries=new Map(),compareOwner=null,compareReviewed=0,compareReviewKey=null,compareEditing=false,compareSwitching=false,compareCalculating=null;
  var compareView={sort:'cost',scope:'trip',leg:0,open:{}},compareJourney=null;
  var compareReviewProof=null;
  var fixedHazardReviews=new Map();
  /** Adjustments and Stops both show the plan (and the map). */
  function onPlan(k) { return k === ST_ADJ || k === ST_STOPS; }
  function tpBody() { return $('tpBody'); }
  function showAdvanced(){
    if(jobBlocks()||compareLocked())return;
    collectSafe();
    S.trip.plannerMode='advanced';A.save();
    resetSteps();renderStep();
  }
  function basicDefaults(car){
    var ev=Garage.kind(car)==='ev', saved=car.basicTripDefaults;
    return Object.assign({reserve:ev?15:40,detour:ev?20:10,priority:'cost',tolls:false,types:AltFuel.tripTypes(),chargeLimit:80},saved||{});
  }
  function applyBasicDefaults(car){
    var d=basicDefaults(car), t=S.trip;
    t.bufferMi=Garage.kind(car)==='ev'?d.reserve/100*Garage.tank()*Garage.carModel(car).comb:d.reserve;
    t.maxDetourMin=d.detour;
    t.avoid={tolls:!d.tolls,highways:false,ferries:false};
    t.costAvoidTolls=!d.tolls;
    t.evChargers=Object.assign({},d.types);
    t.evNetworksOff={};t.evDestinations=null;
    t.fillUp=false;t.minSave=0;t.arrive='buffer';t.tankPrice='';
  }
  function editBasicDefaults(car,done){
    var d=basicDefaults(car),ev=Garage.kind(car)==='ev';
    var close=A.subPage('Basic trip defaults',
      '<h3>'+esc(Garage.shortName(car))+'</h3>'+
      '<form id="basicDefaultsForm">'+num('basicReserve',ev?'Minimum arrival charge (%)':'Distance in reserve (mi)',d.reserve,1,'',1,ev?95:500)+
      num('basicDetour','Maximum extra driving per stop (min)',d.detour,1,'',1,30)+
      '<label class="nf"><span>Prefer</span><select id="basicPriority"><option value="cost">Save money</option><option value="time"'+(d.priority==='time'?' selected':'')+'>Save time</option></select></label>'+
      '<label class="nf chk"><span>Allow toll roads</span><input type="checkbox" id="basicTolls"'+(d.tolls?' checked':'')+'></label>'+
      (ev?num('basicChargeLimit','Maximum charge at a stop (%)',d.chargeLimit,1,'',5,100)+
       '<fieldset><legend>Compatible charging options</legend>'+[['dc','DC fast'],['l2','Level 2'],['l1','Level 1']].map(function(x){
        return '<label class="nf chk"><span>'+x[1]+'</span><input type="checkbox" name="chargerType" value="'+x[0]+'"'+(d.types[x[0]]?' checked':'')+'></label>';
       }).join('')+'</fieldset>':'')+
      '<p class="warn" id="basicDefaultsError" role="alert"></p><button type="submit" class="btn primary">Save defaults</button></form>',
      function(body){
       body.querySelector('form').onsubmit=function(event){
        event.preventDefault();
        var next={reserve:+$('basicReserve').value,detour:+$('basicDetour').value,priority:$('basicPriority').value,tolls:$('basicTolls').checked,
         types:AltFuel.tripTypes(),chargeLimit:ev?+$('basicChargeLimit').value:80};
        if(!next.reserve||!next.detour){$('basicDefaultsError').textContent='Enter your reserve and detour limit.';return;}
        if(ev){
         body.querySelectorAll('[name="chargerType"]').forEach(function(control){next.types[control.value]=control.checked;});
         if(!Object.values(next.types).some(Boolean)||next.chargeLimit<=next.reserve){$('basicDefaultsError').textContent='Choose a charger type and a charge limit above your reserve.';return;}
        }
        car.basicTripDefaults=next;
        if(basicMode()&&Garage.car()===car){applyBasicDefaults(car);result=null;built[ST_ROUTE]=null;}
        A.save();close();if(done)done();
       };
      });
  }
  function openTrip(st) {
    releaseAfterJob=false;   // back in the trip before its search ended: it still holds S
    var resumed=window.TripPrefs&&!window.__tripPrefsHeld;holdDefaults();
    if(resumed&&parkedPrefs&&route&&parkedPrefs.route===route)TripPrefs.apply(S,parkedPrefs.prefs);   // Continue: that trip's settings again
    A.closeDetail();
    if (st) step = st;
    document.body.classList.add('trip-on'); A.syncMain(); A.syncMapGAttr();
    if (window.Advisory) Advisory.init(call);
    renderStep();
  }
  function initPanel(pg) {
    pg.className = 'page tpanel hidden';
    pg.innerHTML = '<div class="tp-grab" id="tpGrab"><span></span></div>' +
      '<div class="tp-head"><div class="tp-steps" id="tpSteps"></div><button class="x" id="tClose" aria-label="Close">✕</button></div>' +
      '<div class="tp-body" id="tpBody"></div><div class="tp-nav" id="tpNav"></div>';
    $('tClose').onclick = function () { leaveAsk(closeTrip); };
    A.scrollHint(tpBody());
    $('tpSteps').onclick = function (e) {
      var b = e.target.closest('[data-step]'); if (!b) return;
      var k = +b.dataset.step; if (k === step || jobLocked(k)) return;
      if(tmpl){collectSafe();step=k;renderStep();return;}   // the template has no route checks between steps
      if(k===ST_COMPARE){collectSafe();compareCapture();step=k;renderStep();return;}
      if(k===ST_ADJ&&savedPlanCurrent())savedAdjustments=true;
      if (rank(k) < rank(step)) { collectSafe(); step = k; renderStep(); } else advance(k);
    };
    panelDrag(pg);
  }
  // Each step stays in the page once built (hidden while you're on another), so moving between steps is instant.
  // Garage and Route are only rebuilt for a new trip; Stops when the route or plan changed; Departure every time (cheap).
  var built = {}, scrolls = {}, shown = 0;
  function stepEl(k) {
    var e = $('tpS' + k);
    if (!e) { e = document.createElement('div'); e.id = 'tpS' + k; e.className = 'tp-step hidden'; tpBody().appendChild(e); }
    return e;
  }
  /** Forget the built steps (a new or reopened trip). */
  function resetSteps() {
    if(queueWorking)return;
    STEPS.forEach(function (n, i) { var e = $('tpS' + (i + 1)); if (e) e.remove(); });
    built = {}; scrolls = {}; shown = 0;
  }
  /** Something on Advice still to tick (the spare's air, recirculate): no step past it shows until it is, however you got there. */
  function adviceDue() { return !!((window.Tires && Tires.airDue && Tires.airDue(Garage.car())) || (window.Climate && Climate.ackDue())); }
  function renderStep() {
    if(step>=ST_ROUTE)setTimeout(truckLive,0);
    if(autoPriority()&&step===ST_ADJ)step=ST_STOPS;
    if(queueWorking){compareRender();return;}
    if(step>=ST_ROUTE&&KIND()==='ev'&&window.ChargerData)ChargerData.firstTrip().catch(function(e){LG.warn('chargers','First-trip inventory check failed',e.name||'Error');});
    if(step===ST_GARAGE&&shown>ST_GARAGE)compareCapture();
    if(step===ST_COMPARE)compareCapture();else if(window.VehicleCompareUI)VehicleCompareUI.dispose();
    if(window.VisualDiagnostics)VisualDiagnostics.redraw('trip_step');
    // Going back is a new review, not implicit consent to reuse this session's answers.
    if(step===ST_HAZ&&ord(shown)>ST_HAZ)holdStopsCheckpoint();
    if(step===ST_HAZ&&ord(shown)>ST_HAZ&&Garage.car().rememberRouteChoices!==true&&!acceptedRecoveryReview&&!(result&&result.trafficReviewPending)){
      compareReviewed=0;compareReviewKey=null;
      compareReviewProof=null;
      S.trip.routeChoices={};choiceReviewedAt=0;routeReview=null;choiceComplete=false;result=null;
    }
    acceptedRecoveryReview=false;
    if(!recommendationActive()){stopRecommendations();clearRecommendationMaps();}
    freshModel();
    setTimeout(function () { if (A.jobDraw && A.job && A.job()) A.jobDraw(); }, 0);   // its status bar shows unless this step shows the search itself
    var held = !tmpl && step > ST_ADVISORY && step!==ST_COMPARE && !loadingTrip && adviceDue();
    if (held) { LG.info('trip', 'Held at Advice: ' + STEPS[step - 1] + ' waits for its tick boxes'); step = ST_ADVISORY; setTimeout(function () { ready(ST_ADVISORY); }, 350); }
    if (window.__apiCount) window.__apiCount();
    var pg = $('trip');
    if (!pg.classList.contains('tpanel')) initPanel(pg);
    show(pg, true);
    var full = ord(step) < ST_HAZ || step===ST_COMPARE || recommendationActive();
    // coming down to the map: Hazards keeps the map big (the panel at 25%); the plan's list starts at 75% (drag it
    // anywhere from there) — straight away, not as a slide a busy screen could freeze halfway
    if (step === ST_HAZ && shown !== ST_HAZ) { pg.style.setProperty('--panel-h', '25vh'); hzFitKey = null; hzLeg = ord(shown) > ST_HAZ ? Math.max(0, hzLegs() - 1) : 0; }   // from Route: the first leg; back from later: the last
    else if (!full && (!shown || ord(shown) < ST_ADJ)) pg.style.setProperty('--panel-h', '75vh');
    if(step===ST_HAZ&&routeReview){if(!reviewOrder().some(function(x){return x.key===routeReview.key;}))routeReview=null;else hzLeg=routeReview.leg;}
    if (step !== ST_DEPART && preDepartH != null) { if (!full && shown === ST_DEPART) pg.style.setProperty('--panel-h', preDepartH); preDepartH = null; }   // back from Departure: your height again
    if (!full && (pg.classList.contains('full') || !shown)) {
      pg.classList.add('snap'); requestAnimationFrame(function () { requestAnimationFrame(function () { pg.classList.remove('snap'); }); });
    }
    pg.classList.toggle('full', full); document.body.classList.toggle('trip-full', full);
    if (!full && step !== ST_HAZ && (loadingTrip || (model && !(map.hasLayer(layer) && drawn.model === model)))) mapLoading(loadingTrip ? 'Opening your trip' : 'Drawing the route');
    if (full) mapLoaded();
    pg.classList.toggle('basic-trip',basicMode());
    $('tpSteps').innerHTML = visibleSteps().map(function (k, i) {
      var n=basicMode()&&k===ST_HAZ?'Routes':basicMode()&&k===ST_PARAMS?'Fuel or charge':STEPS[k-1],sh = { Advisory: 'Advice', Hazards: 'Hazards', Parameters: 'Params', Adjustments: 'Adjust', Departure: 'Depart', Timing: 'Times' }[n] || n;
      var attn = k === ST_ADVISORY && window.Advisory && Advisory.attention() > 0;   // something worth a look
      return '<button data-step="' + k + '" aria-label="Step '+(i+1)+': '+n+'" title="'+n+'" class="' + (k === step ? 'on' : rank(k) < rank(step) ? 'done' : '') + (rank(k) > rank(reach()) ? ' dim' : '') + (attn ? ' attn' : '') + '"><b>' + (i+1) + '</b><span class="lf">' + n + '</span><span class="ls">' + sh + '</span></button>';
    }).join('');
    requestAnimationFrame(function(){var rail=$('tpSteps'),active=rail&&rail.querySelector('.on');if(active)rail.scrollLeft+=active.getBoundingClientRect().left-rail.getBoundingClientRect().left-(rail.clientWidth-active.offsetWidth)/2;});
    navRender();
    var b = tpBody(), keepY = shown === step && (step === ST_ROUTE || step === ST_TIMING) ? b.scrollTop : null;   // 0.0.424: a setting that redraws Route keeps your place
    if (shown) { scrolls[shown] = b.scrollTop; var old = $('tpS' + shown); if (old) old.classList.add('hidden'); }
    var e = stepEl(step), c = built[step];
    var fresh = !c || step === ST_COMPARE || step === ST_TIMING || step === ST_DEPART || step === ST_HAZ || step === ST_STOPS || step === ST_SCOUT || step===ST_PARAMS&&KIND()==='ev' || c.off !== speedOff() || (onPlan(step) && (c.model !== model || c.result !== result));
    e.classList.remove('hidden'); shown = step;
    if(step===ST_PARAMS&&$('tRuleCap')&&(!S.speed.rule||S.speed.rule.capAuto||S.speed.rule.cap==null))$('tRuleCap').value=Garage.ruleCap();
    if (fresh) {
      e.innerHTML = stepHtml(step);
      built[step] = { model: model, result: result, off: speedOff() };
      bindStep(step);
      b.scrollTop = keepY == null ? 0 : keepY;
      if (keepY != null && Math.abs(b.scrollTop - keepY) > 1) { var keepStep = step; requestAnimationFrame(function () { if (shown === keepStep && tpBody() === b) b.scrollTop = keepY; }); }   // new content not laid out to full height yet: the browser clamped it
    } else {
      b.scrollTop = scrolls[step] || 0;
      if (step === ST_ADVISORY && window.Advisory && Advisory.wake) Advisory.wake();   // a car switch while it was hidden
      if(onPlan(step))renderTripSpeed();
    }
    // the big map: drawn after this frame paints, and only when its route or stops changed
    var k0 = step;
    roadSelSoon();
    requestAnimationFrame(function () { setTimeout(function () {
      if (step !== k0) return;
      if($('trip').classList.contains('hidden'))return;
      if (model && ord(step) >= ST_ADJ && step!==ST_COMPARE) { if(!recommendationActive())drawRoute();else{layer.clearLayers();drawn={};} if (!userMoved) fitRoute(false); }
      hzSync();
      fitBtn(); sheetSize();
      if (step === ST_DEPART) fitDepart();
      if (model && (ord(step) >= ST_ADJ || step === ST_HAZ) && !busy&&!choicePlanning) mapLoaded();
    }, 0); });
    scheduleTrafficRecovery();
    scoutCheck();
  }
  /** Departure: the panel only as tall as its content, and the whole route centered above it again. */
  var preDepartH = null;
  function fitDepart() {
    var pg = $('trip'), body = tpBody(), e = $('tpS' + ST_DEPART); if (!pg || !e || !body || pg.classList.contains('full')) return;
    var cs = getComputedStyle(body), pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    var need = pg.getBoundingClientRect().height - body.clientHeight + e.offsetHeight + pad + 4;
    var h = Math.max(innerHeight * 0.25, Math.min(need, innerHeight * 0.94));
    if (preDepartH == null) preDepartH = pg.style.getPropertyValue('--panel-h') || '75vh';
    pg.style.setProperty('--panel-h', (h / innerHeight * 100).toFixed(2) + 'vh');
    userMoved = false;
    setTimeout(function () { if (step !== ST_DEPART) return; fitRoute(true); fitBtn(); placePinsSoon(); }, 260);
  }
  function navRender() {
    var nav = $('tpNav');nav.classList.toggle('route-review',step===ST_HAZ&&!!routeReview);
    if(queueWorking){nav.innerHTML='<button class="btn tonal" id="tBack">Cancel queue</button><button class="btn primary" id="tNext"'+(queueWorking||compareLocked()?' disabled':'')+'>Plan queued vehicles</button>';$('tBack').onclick=queueCancel;$('tNext').onclick=queueStart;return;}
    if(tmpl){
      var first=step===TPL_STEPS[0],last=step===TPL_STEPS[TPL_STEPS.length-1];
      nav.innerHTML='<button class="btn tonal" id="tBack">'+(first?'Cancel':'Back')+'</button><button class="btn primary" id="tNext">'+(last?'Save template':'Next')+'</button>';
      $('tBack').onclick=function(){if(first){closeTemplate(false);return;}collectSafe();step=prevStep(step);renderStep();};
      $('tNext').onclick=function(){if(last){closeTemplate(true);return;}collectSafe();step=nextStep(step);renderStep();};
      return;
    }
    if(schedulePlanning){nav.innerHTML='<button class="btn tonal" id="tBack">Cancel</button><button class="btn primary" id="tNext" disabled>Next</button>';$('tBack').onclick=cancelWindowPlanning;return;}
    if(autoPlanning){nav.innerHTML='<button class="btn tonal" id="tBack">Cancel</button><button class="btn primary" id="tNext" disabled>Next</button>';$('tBack').onclick=function(){autoPlanning.cancelled=true;};return;}
    if (loadingTrip) {   // a saved trip opening: say so where Next will be, and nothing else can be pressed yet
      nav.innerHTML = '<span></span><button class="btn primary" disabled>Next</button>';if(window.Tasks)Tasks.upsert('trip-draw',{text:'Opening your trip',frac:null});
      gateTabs(); return;
    }
    nav.innerHTML = (step > 1 ? '<button class="btn tonal" id="tBack">Back</button>' : '<span></span>') +
      (ord(step) < ST_DEPART ? '<button class="btn primary" id="tNext">Next</button>' : '<button class="btn primary" id="tOpen">' + MAPS_ICON + 'Open in Google Maps</button>');
    if(step===ST_HAZ&&routeReview){nav.insertAdjacentHTML('afterbegin','<button type="button" class="btn tonal route-review-back" id="tReviewBack" aria-label="Back to previous route"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z"/></svg></button>');$('tReviewBack').onclick=reviewBack;$('tBack').textContent='Skip route';$('tNext').textContent='Include route';$('tBack').onclick=function(){reviewAnswer(false);};$('tNext').onclick=function(){reviewAnswer(true);};routeGate();return;}
    if ($('tBack')) $('tBack').onclick = function () { if (speedMode()) { discardSpeedMode(); return; } if (step === ST_HAZ && hzLeg > 0) { hzGoLeg(hzLeg - 1); return; } var previous=prevStep(step);while(rank(previous)>rank(ST_ADVISORY)&&jobLocked(previous))previous=prevStep(previous);if (jobLocked(previous)) return; leaveAsk(function () { closeLegs(); collectSafe(); step=previous; renderStep(); }); };
    if(step===ST_COMPARE&&restPending()&&$('tNext'))$('tNext').textContent='Set rest departure times';
    else if(step===ST_STOPS&&restPending()&&$('tNext'))$('tNext').textContent=restTimingAction();
    else if(step===ST_STOPS&&route&&route.priceRestReview&&$('tNext'))$('tNext').textContent='Choose rest stops';
    if ($('tNext')) $('tNext').onclick = async function () {if(!speedMode()&&hoursNext()){hoursUI.add(false);return;}if(step===ST_STOPS&&restPending()){restUI.calculate();return;}if(onPlan(step)&&failedPlan()){if(basicMode()){editBasicDefaults(Garage.car(),function(){renderStep();});return;}if(step===ST_ADJ&&evRecovery&&evRecovery.base===result&&evRecovery.options.length)step=ST_STOPS;else step=ST_PARAMS;renderStep();return;} if (speedMode()) { leaveSpeedMode(); return; }if(recommendationActive()){stopRecommendations();choiceComplete=true;renderStep();return;} if(step===ST_HAZ&&windows&&windows.enabled()){if(windows.ready())advance(ST_COMPARE);else windows.review();return;} if (step === ST_HAZ && hzLeg < hzLegs() - 1) { var i=hzLeg,a=hzAlts(i)[hzSel(i)];if(await hzConfirmRisk(a,i,function(){return step===ST_HAZ&&hzLeg===i&&hzAlts(i)[hzSel(i)]===a;}))hzGoLeg(i + 1); return; } advance(nextStep(step)); };
    // Two or more ticked vehicles (or plans): Next plans them all; Back is the usual Back (untick or ✕ to drop one).
    if(step===ST_COMPARE&&!restPending()&&queueEngine&&queueEngine.state().jobs.length>1&&$('tNext')){$('tNext').textContent='Plan queued vehicles';$('tNext').disabled=compareLocked();$('tNext').onclick=queueStart;}
    if(basicMode()&&step!==ST_GARAGE){
      var mode=document.createElement('button');mode.type='button';mode.className='btn tonal sm basic-advanced';mode.textContent='Open in Advanced';
      mode.onclick=showAdvanced;nav.prepend(mode);
    }
    if ($('tOpen')) $('tOpen').onclick = openMaps;
    backMode(); routeGate();
  }
  /** Go forward to step `to`, one step at a time, stopping at the first requirement that isn't met. */
  var jumpTo = 0;   // a step tab pressed while a saved trip was opening: gone to once it's open
  async function advance(to) {
    if(autoPriority()&&to===ST_ADJ)to=ST_STOPS;
    if(autoPlanning||schedulePlanning)return;   // taps that waited while it started aren't a second go
    if(step===ST_COMPARE&&savedPlanCurrent()&&(to===ST_ADJ||to===ST_STOPS)){step=ST_STOPS;renderStep();return;}
    if(step===ST_COMPARE&&restPending()&&(to===ST_ADJ||to===ST_STOPS)){restResume();return;}
    if (busy && loadingTrip) { jumpTo = to; return; }
    if (busy) {
      // a search runs: Advisory → Parameters (or Adjustments) still go, checking the steps between without opening them
      if (jobLocked(to) || rank(to) > rank(ST_ADJ)) return;
      collectSafe();
      for (var s0 = step; rank(s0) < rank(to); s0=nextStep(s0)) {
        if (s0 === ST_ADVISORY || s0 === ST_PARAMS) { if (!(await ready(s0))) return; }
        else if(s0===ST_HAZ){if(!(await ready(s0)))return;} // A background scan must not skip route-consideration questions.
        else if (s0 === ST_ROUTE && !model) return;
        else if (s0 === ST_TIMING && timesNeed()) return;
      }
      step = to; renderStep(); return;
    }
    if(restPending()&&(to===ST_ADJ||to===ST_STOPS)){collectSafe();if(step===ST_COMPARE){restResume();return;}step=to;renderStep();return;}
    collectSafe(); freshModel();
    while (rank(step) < rank(to)) {
      var ok = await ready(step);
      if (!ok) { LG.info('trip', 'Stopped at ' + STEPS[step - 1] + ' on the way to ' + STEPS[to - 1]); return; }
      step=nextStep(step);
      renderStep();
    }
  }
  /** Is this step done? If not, point at the first thing missing (top to bottom) and say what's needed. */
  function batteryStart(){
    var t=S.trip.batteryStart;
    return t&&t.carId===S.carId?t:{carId:S.carId,temperature:(Garage.car().propulsion||{}).initialTempC};
  }
  function syncBatteryStart(){
    var t=batteryStart(),box=$('tBatteryTemp');
    if(!box)return;
    box.disabled=t.ambient===true;
    box.value=!box.disabled&&Number.isFinite(t.temperature)?t.temperature:'';
    box.placeholder=box.disabled?'Forecast at departure':'Enter °C';
    $('tBatterySoak').textContent=t.ambient===true?'Use forecast temperature':t.ambient===false?'Use entered temperature':'Set battery temperature source';
  }
  async function askBatteryStart(){
    if($('cfm'))return false;
    var owner=S.trip,carId=S.carId,answer=await A.confirmDel({always:true,three:true,title:'Will the battery be at outdoor temperature?',body:'At your planned departure, will the car have been parked outdoors for about '+Propulsion.SOAK_HOURS+' hours without driving, charging, or preconditioning?',action:'Yes, use forecast',no:'No, enter temperature',goClass:'primary'});
    if(answer==null||S.trip!==owner||S.carId!==carId)return false;
    S.trip.batteryStart=Object.assign({},batteryStart(),{ambient:answer});
    result=null;A.save();syncBatteryStart();
    return true;
  }
  async function ready(k) {
    if (k === ST_GARAGE) {
      var g = Garage.need && Garage.need();
      if (g) { flag(g.el, g.kind, g.msg); return false; }
      if(basicMode()){
        var car=Garage.car();
        if(!car.basicTripDefaults){editBasicDefaults(car,function(){if(step===ST_GARAGE)advance(nextStep(step));});return false;}
        applyBasicDefaults(car);
      }
      return true;
    }
    if (k === ST_ADVISORY) {
      // a spare to air up: tick it in Advisory first (it stays ticked for 30 days, saved trips included)
      if (window.Tires && Tires.tiresDue && Tires.tiresDue(Garage.car())) { flag(document.querySelector('#advTires [data-tchk="tires"]') ? document.querySelector('#advTires [data-tchk="tires"]').closest('.adv-chk') : $('advTires'), 'pick', 'Set your tires to their cold pressure, then tick it.'); return false; }
      if (window.Tires && Tires.spareDue && Tires.spareDue(Garage.car())) { flag(document.querySelector('#advTires .adv-chk') || $('advTires'), 'pick', 'Check your spare\'s air, then tick it.'); return false; }
      // recirculate's downsides: acknowledged once
      if (window.Climate && Climate.ackDue()) { flag(document.querySelector('#advClimate .adv-chk') || $('advClimate'), 'pick', 'Read about recirculate, then tick it.'); return false; }
      return true;
    }
    if (k === ST_ROUTE) {
      if (srcOf() === 'link') { if (!S.trip.link) { flag($('tLink'), 'box', 'Paste a Google Maps directions link.'); return false; } }
      else {
        if (!S.trip.from) { flag($('tFrom'), 'box', 'Where are you starting?'); return false; }
        if (!S.trip.to) { flag($('tTo'), 'box', 'Where are you going?'); return false; }
      }
      var pick = document.querySelector('#tParsed .pick button');
      if (pick) { flag(document.querySelector('#tParsed .pick'), 'pick', 'Pick the right address.'); return false; }
      if (!model) { flag($('tGetRoutes'), 'pick'); return false; }   // the flashing button says it
      return true;
    }
    if (k === ST_TIMING) {
      var tollError=AutoTrip.tollInputError(tollPreference(),planningPriority(Garage.car()));if(tollError){flag($('tTollMax'),'box',tollError);return false;}
      var tm = timesNeed(); if (tm) { if(tm.id==='tHours')hoursUI.redraw(); flag($(tm.id), 'box', tm.msg); return false; }
      if(!basicMode()&&model&&planningPriority(Garage.car())==='time'&&!tollRoutesReady()){flag($('tUpdateTollRoutes')||$('tTolls'),'pick','Check toll prices or update routes for your toll preference.');return false;}
      return true;
    }
    if (k === ST_PARAMS) {
      var tow = tmpl ? [] : towNeed(); if (tow.length) { flag(document.querySelector('[data-tow-need]'), 'pick', TowRange.needText(tow)); return false; }
      if (FuelGauge.math.empty(fuel(), Garage.tank(), Garage.carModel().comb)) { flag($('tEmpty') || $('tFuel'), 'pick', KIND() === 'ev' ? 'Charge enough to reach a station first.' : 'Put in enough gas to reach a station first.'); return false; }
      if (!hasFuel()) { flag($('tMiles') || $('tFuelPct') || $('tGauge'), 'box', KIND() === 'ev' ? 'How charged is your battery?' : 'How much gas do you have?'); return false; }
      if(KIND()==='ev'){
        if(batteryStart().ambient==null&&!await askBatteryStart())return false;
        var battery=batteryStart();
        if(!battery.ambient&&!Number.isFinite(battery.temperature)){
          if(step!==ST_PARAMS){step=ST_PARAMS;renderStep();}
          flag($('tBatteryTemp'),'box','Enter the starting battery temperature, or choose forecast temperature.');
          return false;
        }
      }
      if(KIND()==='ev'&&window.EVCharging){var errs=EVCharging.errors(S.trip,route&&route.stops||[],Garage.car(),ChargerData.referencePrice('ev'));if(errs.length){flag($('evDestinations'),'pick',errs.join(' '));return false;}}
      return true;
    }
    if(k===ST_HAZ){
      if(result&&result.trafficReviewPending&&!await reviewTrafficPending())return false;
      if(windows&&windows.enabled()){if(!windows.ready()){windows.review();return false;}windowReviewComplete(windows.current());if(result){delete result.trafficReviewPending;delete result.trafficReviewData;}return true;}
      await restoreChoices();
      var owner=route;
      // A warning the on-phone AI hasn't rated yet can't be approved: wait for it (the note on the Hazards step says so).
      if(aiCan())for(var ai=0;ai<hzLegs();ai++){var aa=hzAlts(ai)[hzSel(ai)],ae=aa&&hzCache.get(aa);if(ae&&ae.stats&&ae.stats.aiPending){hzAiWatch(aa,ai);var note=document.querySelector('#tpS'+ST_HAZ+' .hz-ai')||document.querySelector('.hz-ai');if(note)flag(note,'pick');else A.toast('The on-phone AI is still rating a weather warning on this route.');return false;}}
      for(var i=0;i<hzLegs();i++){var a=hzAlts(i)[hzSel(i)];if(!await hzConfirmRisk(a,i,function(){return route===owner&&step===ST_HAZ&&hzAlts(i)[hzSel(i)]===a;}))return false;}
      if(choicePending().length){reviewStart();return false;}
      if(result){delete result.trafficReviewPending;delete result.trafficReviewData;}
      compareReviewed=Date.now();
      compareReviewKey=compareSafetyKey();
      compareReviewProof={context:compareReviewContext(),routes:choiceLists().map(function(list,i){return list.filter(function(a,k){return k===hzSel(i)||(choiceAnswers()[RouteChoices.key(i,a)]||{}).consider===true;}).map(function(a){return RouteChoices.key(i,a);});})};
      fixedHazardReviews.set(S.carId,{at:compareReviewed,proof:compareReviewProof,cache:hzCache,acks:hzRiskAcks});
      var reviewedCheckpoint=reviewCheckpoint&&reviewCheckpoint.owner===route;
      if(!resumeStopsCheckpoint()&&reviewedCheckpoint)result=null;
      compareCapture();
    }
    if(k===ST_COMPARE){if(savedPlanCurrent())return true;if(restPending()){restResume();return false;}if(queueEngine&&queueEngine.state().jobs.length>1){await queueStart();return false;}compareCapture();var selected=compareEntries.get(activeKey());if(!comparePrepared(selected)){A.toast('Review this vehicle’s setup and hazards first.');return false;}if(autoPriority()){await autoChoose();return false;}if(restUI&&restUI.nightly&&restUI.nightly()&&!restRows().length){step=ST_STOPS;renderStep();restUI.waitFirstLeg();LG.info('rest','Waiting in leg 1 rest stops after Compare',{});return false;}return true;}
    if(k===ST_STOPS){var closedRest=restRows().find(function(x){return restUI&&restUI.closure&&x.rest.site&&restUI.closure(x.rest.site);});if(closedRest){A.toast(restUI.closure(closedRest.rest.site)+'. Manage added rest stops to remove it or recheck its status.');return false;}if(savedPlanCurrent())return true;if(route&&route.priceRestReview&&!restRows().length){restUI.waitFirstLeg();return false;}if(restPending()){restUI.calculate();return false;}if(restUI&&restUI.openUnresolved())return false;var allowed=tollPolicyCheck(rawRoute);if(!allowed.ok){A.toast(allowed.reason);return false;}compareCapture();if(!comparePrepared(compareEntries.get(activeKey()))){A.toast('Your setup or hazard approval changed or is over an hour old. Please review it again.');step=ST_HAZ;renderStep();return false;}}
    if(k===ST_SCOUT)return scoutReady();
    if(k===ST_STOPS&&scoutBusy)await scoutBusy.job;
    if (onPlan(k)) {
      if (!result) { await findStops(); if (!result) return false; }
      if(result.trafficReviewPending){step=ST_HAZ;renderStep();return false;}
      if (!result.plan.ok) { flag($('tsBufBox') || $('tsResults'), 'pick', 'No plan works with this buffer — try a smaller one.'); return false; }
      if(k===ST_ADJ){stopRecommendations();choiceComplete=false;recommendationState='idle';}
      return true;
    }
    return true;
  }
  /**
   * Routes come from one button under "Leaving": until they're in, Next and the later steps are grayed out. After,
   * it becomes "Refresh routes" (asks Google again — for a saved trip, whose routes are reused as they were).
   */
  function routeGate() {
    if(queueWorking){if($('tNext'))$('tNext').disabled=true;gateTabs();return;}
    drawTruckRoads();
    var el = $('tRouteGo');
    if (el && !(routing && $('tGetRoutes'))) {
      var html = model ? '<div class="rt-ready"><span class="okc">✓</span><span>' + (multiLeg(route) ? 'Routes ready' : alts.length > 1 ? alts.length + ' routes ready' : 'Route ready') +
        (route && route.reused ? '<small class="rt-saved">from your saved trip · no lookups</small>' : '') + '</span><button type="button" class="btn tonal sm" id="tRefreshRoutes">Refresh routes</button></div>'
        : truckFail && truckOn() ? '' : '<button type="button" class="btn primary" id="tGetRoutes">Get routes</button>';   // the Roads card has Try again
      if (el.dataset.routeGate !== html) { el.dataset.routeGate = html; el.innerHTML = html; }
      var get=$('tGetRoutes');if(get){get.onclick=getRoutes;get.disabled=!!routing;}
      if ($('tRefreshRoutes')) $('tRefreshRoutes').onclick = refreshRoutes;
    }
    var n = $('tNext'); if (n){n.classList.toggle('dim', step === ST_ROUTE && !model);n.disabled=loadingTrip||busy&&onPlan(step)||routing&&step===ST_ROUTE;}
    if(n&&step===ST_STOPS&&restPending()){n.textContent=restTimingAction();n.disabled=loadingTrip;}
    else if(n&&onPlan(step)&&failedPlan()){var checking=evRecovery&&evRecovery.base===result&&evRecovery.state==='running';n.textContent=checking?'Checking other routes…':step===ST_ADJ&&evRecovery&&evRecovery.base===result&&evRecovery.options.length?'Routes that would work':'Adjust parameters';n.disabled=!!checking;}
    if($('tOpen'))$('tOpen').disabled=busy||loadingTrip||trafficRefreshing||!!(result&&result.trafficReviewPending);
    gateTabs();
  }
  /** The last step you can go straight to: every step before it is done (what Next checks, without pointing at
   * anything). While a saved trip opens, only the Garage. */
  function reach() {
    if (tmpl) return TPL_STEPS[TPL_STEPS.length - 1];
    if (loadingTrip) return ST_GARAGE;
    if(result&&result.trafficReviewPending)return ST_HAZ;
    if (window.Garage && Garage.ok && !Garage.ok()) return ST_GARAGE;
    if (window.Tires && Tires.airDue && Tires.airDue(Garage.car())) return ST_ADVISORY;
    if (window.Climate && Climate.ackDue()) return ST_ADVISORY;
    if (!model || document.querySelector('#tParsed .pick button')) return ST_ROUTE;
    if (rawRoute && !(result && result.plan && result.plan.ok) && !roadsFit(rawRoute)) return ST_ROUTE;   // car roads for a rig that needs truck roads
    if (!hasFuel() || towNeed().length) return ST_PARAMS;
    if (timesNeed()) return ST_TIMING;
    if(choicePending().length)return ST_HAZ;

    return ST_DEPART;
  }
  window.addEventListener('defchange',function(){if(step===ST_DEPART&&result&&$('trip')&&!$('trip').classList.contains('hidden'))renderStep();});
  window.addEventListener('advisorychange', function () { gateTabs(); }); window.addEventListener('garagechange', function () { choiceOwnerSync();roadsSync();drawTruckRoads();towSync();gateTabs();drawTow();if(step===ST_HAZ&&document.body.classList.contains('trip-on'))renderHz(); });
  /** Step tabs past what you can reach are grayed out (pressing one still goes as far as it can and points at what's missing). */
  function gateTabs() {
    var r = reach();
    document.querySelectorAll('#tpSteps [data-step]').forEach(function (b) { b.classList.toggle('dim', rank(+b.dataset.step) > rank(r)); b.classList.toggle('job-lock', jobLocked(+b.dataset.step)); b.disabled = jobLocked(+b.dataset.step); });
    if(queueWorking||step===ST_COMPARE&&queueEngine&&queueEngine.state().jobs.length>1){var cancel=$('tBack');if(cancel){cancel.disabled=false;cancel.classList.remove('job-lock');}return;}
    var bk = $('tBack'); if (bk) { var previous=prevStep(step);while(rank(previous)>rank(ST_ADVISORY)&&jobLocked(previous))previous=prevStep(previous);var lockBack = jobLocked(previous) && !speedMode() && !(step === ST_HAZ && hzLeg > 0); bk.disabled = lockBack; bk.classList.toggle('job-lock', lockBack); }
  }
  /**
   * Routes are fetched by themselves whenever the Route step has a link or both addresses and every stop is settled.
   * Changing avoid tolls / highways / ferries or round trip brings the Get routes button back (until the link or the
   * addresses change). The first start after a restore never looks anything up by itself.
   */
  var autoRoute = !A.justRestored;
  function autoRoutes() {
    if (!autoRoute || model || busy || step !== ST_ROUTE) return;
    collectSafe();
    if (srcOf() === 'link' ? !(route && S.trip.link) || parsing : !(S.trip.from && S.trip.to)) return;
    if (document.querySelector('#tParsed .pick button')) return;
    getRoutes();
  }
  async function getRoutes() {
    if (busy) return;
    hzWarm();
    collectSafe();
    if (srcOf() === 'link') { if (!S.trip.link) { flag($('tLink'), 'box', 'Paste a Google Maps directions link.'); return; } }
    else {
      if (!S.trip.from) { flag($('tFrom'), 'box', 'Where are you starting?'); return; }
      if (!S.trip.to) { flag($('tTo'), 'box', 'Where are you going?'); return; }
    }
    var pick = document.querySelector('#tParsed .pick button');
    if (pick) { flag(document.querySelector('#tParsed .pick'), 'pick', 'Pick the right address.'); return; }
    await go();
    if (!model) { var p2 = document.querySelector('#tParsed .pick'); if (p2) flag(p2, 'pick', 'Pick the right address.'); return; }
  }
  function refreshRoutes() {
    if (busy || !route) return;
    LG.info('route', 'Refreshing every route from Google');
    // truck roads are asked for again beside rests too
    route.legs = route.legs&&!truckOn()?route.legs.map(function(l,i){return restLegSolo(route,i)?l:null;}):null; alts = []; altSel = 0; model = null; rawRoute = null; result = null; replay = null; freshRoutes = true;
    renderInfo(); layer.clearLayers(); drawn = {};
    getRoutes();
  }
  /** Show the user what's missing: red outline on a box, a soft pulse on something to pick. */
  function flag(el, kind, msg) {   // msg: what's missing, for the log; the outline or pulse says it on screen (no popup)
    if (msg) LG.info('trip', 'Needs: ' + msg);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (kind === 'box') {
      var box = el.closest('.in-q, .in-btn') || el;
      el.classList.add('need'); box.classList.add('need');
      var clear = function () { el.classList.remove('need'); box.classList.remove('need'); el.removeEventListener('input', clear); };
      el.addEventListener('input', clear);
      setTimeout(function () { try { el.focus({ preventScroll: true }); } catch (e) { } }, 350);
    } else {
      el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
      setTimeout(function () { el.classList.remove('pulse'); }, 1900);
    }
  }
  function stepHtml(k) { var h = stepHtml0(k); return tmpl ? tplHead() + h : h; }
  function stepHtml0(k) {
    var t = S.trip;
    if (k === ST_GARAGE) return '<div id="tGarage"></div><button type="button" class="btn tonal" id="basicEditDefaults">Basic trip defaults</button>';
    if (k === ST_ADVISORY) return '<div id="tAdvisory"></div>';
    if (k === ST_ROUTE) {
      var src = srcOf();
      return '<div class="card">' +
      '<div class="seg2" id="tSrc"><button data-src="link" class="' + (src === 'link' ? 'on' : '') + '">Maps link</button><button data-src="typed" class="' + (src === 'typed' ? 'on' : '') + '">Addresses</button></div>' +
      '<div id="tSrcLink"' + (src === 'link' ? '' : ' class="hidden"') + '><div class="field col"><div class="lbl">Google Maps directions link<span class="req" aria-label="required">*</span><small>In Google Maps: get directions → ⋮ → <b>Share directions</b> → Gasket. Or paste the link here.</small></div>' +
      '<textarea id="tLink" rows="2" placeholder="https://maps.app.goo.gl/…" spellcheck="false">' + esc(t.link) + '</textarea></div></div>' +
      '<div id="tSrcTyped"' + (src === 'typed' ? '' : ' class="hidden"') + '>' +
      '<div class="field col"><div class="lbl">From<span class="req" aria-label="required">*</span></div><span class="in-btn"><input type="text" id="tFrom" placeholder="Address or place" value="' + esc(t.from) + '"><button type="button" id="tHere" aria-label="Use my location"><svg viewBox="0 0 24 24"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm8.94 3A8.994 8.994 0 0 0 13 3.06V1h-2v2.06A8.994 8.994 0 0 0 3.06 11H1v2h2.06A8.994 8.994 0 0 0 11 20.94V23h2v-2.06A8.994 8.994 0 0 0 20.94 13H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z"/></svg></button></span></div>' +
      '<div id="tVia">' + viaHtml() + '</div>' +
      '<div class="field col"><div class="lbl">To<span class="req" aria-label="required">*</span></div><input type="text" id="tTo" placeholder="Address or place" value="' + esc(t.to) + '"></div></div>' +
      '<div id="tParsed"></div>' + (tmpl ? '<h3>Avoid</h3>' : '') +
      '<div class="chips" id="tAvoid">' + ['tolls', 'highways', 'ferries'].map(function (k) {
        return '<button data-av="' + k + '" class="' + (t.avoid[k] ? 'on' : '') + '">Avoid ' + k + '</button>'; }).join('') + '</div><div id="tBackRoads"></div>' +
      '<div class="field"><div class="lbl">Round trip'+(t.returnTo?' back to '+esc(stopName(t.returnTo)):'')+'<small>Comes back to '+(t.returnTo?'where you first started':'the start')+'. The way back is its own leg, so you pick its roads too.</small></div>' + sw('tRound', !!t.returnTrip) + '</div>' +
      '</div><div id="tTruckRoads"></div><div id="tRouteGo"></div>' + (KIND()==='ev'?routeChargingHtml(t):'') +
        '<div class="card trip-other-routes"><h3>Other routes</h3><div class="field"><div class="lbl">Check Google\'s other routes too<small>After choosing your routes in Hazards, decide Yes or No for every remaining option. Only approved alternatives are searched, after your primary choices.</small></div>'+sw('tAltCmp',t.altCompare)+'</div><div class="field"><div class="lbl">Compare roads to and from added rest stops<small>Off by default: legs to and from a rest stop you add keep the road you were on, with no other routes to review. Turn on, then Get routes, to review Google\'s other roads there too.</small></div>'+sw('tRestRoutes',!!t.restRoutes)+'</div><div class="field"><div class="lbl">Remember alternative-route answers for this vehicle<small>Off by default. Saved trips only; a new trip always asks again. Forecasts change—review answers after an hour.</small></div>'+sw('tRememberRoutes',Garage.car().rememberRouteChoices===true)+'</div><div class="grid2'+(t.altCompare?'':' hidden')+'" id="tAltBox">'+num('tAltSave','Worth switching if it saves at least ($)',t.altMinSave,0.01,'for the whole trip')+'<span></span></div></div>'+
        '<div id="tRouteInfo"></div>';
    }
    if (k === ST_TIMING && tmpl) return '<div class="card" id="tAutoTrip">'+planningCard()+'</div>'+tplTimingHtml();
    if (k === ST_TIMING) {
      // 0.0.454: when you travel, kept off Route so reviewing a vehicle can't change the places
      return '<div class="card" id="tAutoTrip">'+planningCard()+'</div>'+(windows?'<div class="trip-time-mode">'+windows.modeHtml()+'</div>':'')+'<div class="card'+(windows&&windows.enabled()&&!t.returnTrip?' hidden':'')+'" id="tExactTiming">'+exactPastHtml()+'<div class="field col'+(windows&&windows.enabled()?' hidden':'')+'" id="tLeaveBox"><div class="lbl">Leaving<span class="req" aria-label="required">*</span><small>Discounts that only apply on certain days (like Club CITGO\'s Tuesday and Friday bonuses) are counted for the day you\'ll reach each station. Now fills in this minute. Prices can change before you go.</small></div>' +
        '<div class="dt-row"><input type="datetime-local" id="tDepart" value="' + esc(S.trip.departNow ? localNow() : futureDepart() ? localStamp(+futureDepart()) : '') + '"><button type="button" class="btn tonal sm" id="tNow">Now</button></div></div>' +
        '<div class="field' + (t.returnTrip ? '' : ' hidden') + '" id="tBackAutoBox"><div class="lbl">Head back right away<small>Starts the way back as soon as you arrive; the weather on that leg is worked out for then. Off: pick when you\'ll head back.</small></div>' + sw('tBackAuto', backAuto()) + '</div>' +
        '<div class="field col' + (t.returnTrip && !backAuto() ? '' : ' hidden') + '" id="tBackBox"><div class="lbl">Head back<span class="req" aria-label="required">*</span><small>When you\'ll start the way back, for the weather on that leg.</small></div>' +
        '<input type="datetime-local" id="tBackAt" value="' + esc(t.backAt || '') + '"></div>' + '</div>' + (hoursUI?hoursUI.timingHtml():'') + (windows?windows.html():'');
    }
    if (k === ST_PARAMS) {
      fuel(); // apply a newly selected demo car's fuel before rendering inputs
      var kd = KIND();
      return (tmpl ? '' : '<div id="tTowHost"></div>') + '<div class="card"><h3>' + (tmpl ? 'Reserve' : kd === 'ev' ? 'How charged is it?' : 'How much gas do you have?') + '</h3><div id="tFuel"'+(tmpl?' class="hidden"':'')+'></div><div id="tEmpty"'+(tmpl?' class="hidden"':'')+'></div>' +
        (kd==='ev'&&!tmpl?'<label class="nf"><span>Starting battery temperature (°C)</span><input id="tBatteryTemp" type="number" min="-40" max="65" step="1"></label><button type="button" class="btn tonal sm" id="tBatterySoak"></button>':'')+
        '<div class="grid2">' + num('tBuffer', 'Buffer (miles)', t.bufferMi, 5, 'never go below') +
        (kd==='gas'?num('tTankPrice',"Your tank’s gas ($/gal)",t.tankPrice||'',.01,'Blank uses typical prices on the route'):'')+'</div></div>' +
        '<div class="card trip-stop-options"><h3>' + (kd === 'ev' ? 'Charging stops' : 'Fuel stops') + '</h3>' +
      (kd==='ev'?'<button type="button" class="btn tonal" id="tRouteChargers">Charger types on Route</button>'+netListHtml():'')+
      '<div class="seg2" id="tMode"><button data-m="cheap" class="' + (!t.fillUp ? 'on' : '') + '">Cheapest overall</button><button data-m="fill" class="' + (t.fillUp ? 'on' : '') + '">' + (kd === 'ev' ? 'Charge to 80% each stop' : 'Fill up at each stop') + '</button></div>' +
      '<h4 class="card-h4">Is a stop or detour worth it?</h4>' +
      '<div class="grid2">' + num('tMinSave', 'Min. savings ($)', t.minSave, 0.25, 'per stop or detour') + num('tMaxMin', 'Max. extra time (1.0–30.0 min)', t.maxDetourMin, 0.1, 'extra driving per stop',1,30) + '</div>' +
      (kd==='gas'&&window.Restrooms?Restrooms.html(t,esc,'tRr'):'')+
      (kd==='gas'&&window.MinFill?MinFill.html(t,esc,'tMf'):'')+
      (kd==='gas'?StationScoutUI.settingHtml(t,tmpl?null:scoutRig(),sw,esc):'')+
      '<div class="sub-h">When you get there <button type="button" class="qi" id="tArriveQ" aria-label="More info">?</button></div>' +
      // After 0.0.619 (owner): each destination along the way and the final one (the start again on a round trip) gets
      // Fill up near the end / Extra to drive around there / Keep what I have (Arrivals, arrivals.js). EVs keep the charger choice.
      (kd==='ev'?'<div class="field"><div class="lbl">At least one of my destinations will have a charger<small>Tell Gasket where you can charge and how much, so the next leg starts with that charge.</small></div>'+sw('tArriveCharger',arriveNow()==='destination')+'</div>':'')+
      '<div id="tFullBox"'+(arriveNow()==='destination'?' class="hidden"':'')+'>'+arrivalRowsHtml(kd)+'</div>'+
      (kd==='ev'&&window.EVCharging?EVCharging.html(t,route&&route.stops||[],Garage.car(),ChargerData.referencePrice('ev'),esc):'')+

      '<div class="grid2' + (fullEndOn() && arriveNow() !== 'destination' ? '' : ' hidden') + '" id="tTopBox">' + num('tTopMi', 'Top-up within (mi)', t.topUpMi, 0.1, 'for an optional last top-up') + '<span></span></div>' +
      '</div>' + (kd === 'gas' ? phevCardHtml(t) : '') + '<div class="card trip-cruise-options"><h3>Cruising speed</h3>' +
      '<div class="field"><div class="lbl">Go over the speed limit by default<small>Off: every road starts at its limit. On: +N over the limit, but never above a top speed — roads already at that limit or higher stay at the limit.</small></div>' + sw('tRule', !!(S.speed.rule && S.speed.rule.on)) + '</div>' +
      '<div class="grid2' + (S.speed.rule && S.speed.rule.on ? '' : ' hidden') + '" id="tRuleBox">' + num('tRuleOver', 'Over the limit by (mph)', S.speed.rule&&S.speed.rule.over!=null?S.speed.rule.over:0, 1) + num('tRuleCap', '…but no faster than (mph)', Garage.ruleCap(), 1) + '</div>' +
      '<div class="field"><div class="lbl">Keep me as slow as the trucks<small>Uses the large-truck limit where a state sets one lower than for cars — e.g. 70 on Arkansas Interstates (like I-57) posted 75. From state law as compiled by IIHS; no road database lists truck limits. Not covered: Illinois\' county truck limits.</small></div>' + sw('tTruck', !!S.speed.truck) + '</div>' +
      '</div>' + (!tmpl && window.TripPrefs ? '<button type="button" class="btn tonal tpl-save" id="tSaveTemplate">Save these settings as my template</button>' : '');
    }
    if (k === ST_HAZ) return (route&&route.priceRestReview?'<div class="card" role="status"><h3>Cheaper route selected</h3><p>Updated prices made another route cheaper between your original destinations. Added rest stops were removed. Review hazards, then choose your rest stops again.</p></div>':'')+'<div id="tHz"></div>';
    if (k === ST_ADJ) return '<div id="taResults"></div>';
    if (k === ST_STOPS) return '<div id="tsResults"></div>';
    if (k === ST_SCOUT) return '<div id="tsScout"></div>';
    if (k === ST_COMPARE) return '<div id="tCompare"></div>';
    return departureHtml();
  }
  // another car: the route's fuel use is worked out again a moment later (a long trip takes a while), or right away
  // when a step needs it
  var modelStale = false, staleT = 0;
  function freshModel() {
    clearTimeout(staleT); if (!modelStale) return; modelStale = false; roadsSync();
    if (model && rawRoute) { model = buildModel(rawRoute, carModel()); renderInfo(); }
  }
  function bindStep(k) {
    if (k === ST_ADVISORY) { Advisory.render($('tAdvisory'), call); return; }
    if (k === ST_SCOUT) { renderScout(); return; }
    if (k === ST_GARAGE) {
      $('basicEditDefaults').onclick=function(){if(!Garage.car().id){A.toast('Add a vehicle first.');return;}editBasicDefaults(Garage.car());};
      Garage.render($('tGarage'), null, function () {
        if(compareGarageChanged())return;if(savedPlanCurrent()){gateTabs();return;}
        if(compareReviewProof&&compareReviewProof.context===compareReviewContext()){gateTabs();return;}
        compareReviewed=0;
        if (model) { modelStale = true; clearTimeout(staleT); staleT = setTimeout(freshModel, 400); }   // after the Garage has redrawn
        result = null; gateTabs();
        var e3 = $('tpS' + ST_PARAMS); if (e3 && step !== ST_PARAMS) { e3.remove(); delete built[ST_PARAMS]; }   // its labels follow the car (gal / kWh / kg)
      }, call);
      return;
    }
    if (k === ST_ROUTE) { bindRoute(); return; }
    if (k === ST_TIMING && tmpl) { bindPlanningCard(); bindTplTiming(); return; }
    if (k === ST_TIMING) { bindTiming(); return; }
    if (k === ST_HAZ) { renderHz();if(windows&&windows.enabled()){if(!windows.ready())setTimeout(function(){windows.review();},0);}else hzPreload();return; }
    if (k === ST_PARAMS) { bindSettings(); return; }
    if (k === ST_COMPARE) { compareRender(); return; }
    if (onPlan(k)) {
      renderResults();
      built[k].result = result;
      // the step paints first; the search (which reads the saved trip and every station) starts right after
      if (model && !result && !busy && !schedulePlanning && !scheduleCollecting && !restPending() && hasFuel() && !(adjustError && windows && windows.enabled())){var want=route;searchSoon=true;afterPaint(function(){searchSoon=false;if(route===want&&model&&!result&&!busy&&!schedulePlanning&&!scheduleCollecting&&!restPending()&&onPlan(step))findStops();});}
      return;
    }
    bindDeparture();
  }
  /** This minute, as a date box wants it (local time). */
  function localNow() { var d = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4); return d.toISOString().slice(0, 16); }
  /** Head back right away (no time picked): on unless a time was picked and the switch turned off. */
  function backAuto() { var t = S.trip; return t.backAuto != null ? !!t.backAuto : !t.backAt; }
  function routeChargingHtml(t){
    return '<div class="card" id="tRouteCharging"><h3>Charging stops</h3><div class="sub-h">While driving</div>'+'<div id="tChargerTypes">'+[['dc','DC fast (including compatible Superchargers)'],['l2','Level 2 · slower charging'],['l1','Level 1 · very slow charging']].map(function(x){return '<label class="nf chk"><span>'+x[1]+'</span><input type="checkbox" data-charge-type="'+x[0]+'"'+(AltFuel.tripTypes(t.evChargers)[x[0]]?' checked':'')+'></label>';}).join('')+'</div><label class="nf chk"><span>'+((Garage.car().plug||'CCS')==='NACS'?'Use J1772 chargers with my AC adapter':'Use Tesla AC chargers with my AC adapter')+'</span><input type="checkbox" id="tACAdapter"'+(Garage.car().acAdapter===true?' checked':'')+'></label><p class="lead small keep">Only compatible plugs are included. Slower stops can take hours; verify access, adapters and availability before travel.</p>'+RestSettings.chargingHtml(A)+'</div>';
  }
  function bindRouteCharging(){
    var card=$('tRouteCharging');if(!card)return;
    RestSettings.bindCharging(A,card);
    if($('tACAdapter'))$('tACAdapter').onchange=function(){Garage.car().acAdapter=this.checked;result=null;choiceCandidates.clear();A.save();gateTabs();};
    if($('tChargerTypes')){
      var help={dc:'DC fast chargers send power directly to the battery. They are usually fastest for road trips; Tesla Superchargers are one DC fast-charging network, not the only one. Compatibility and actual charging speed depend on the car and charger.',l2:'Level 2 uses 208–240 V AC, usually at homes, hotels or public parking. It is faster than an ordinary outlet but can still take hours. Power is limited by the car’s onboard charger.',l1:'Level 1 usually means an ordinary 120 V outlet: only a few miles of range per hour. A compatible portable charging cable is required. It is not a substitute for a fast charger on a short stop.'};
      $('tChargerTypes').querySelectorAll('input').forEach(function(el){el.closest('label').querySelector('span').insertAdjacentHTML('beforeend',' '+A.qBtn(help[el.dataset.chargeType]));});
      $('tACAdapter').closest('label').querySelector('span').insertAdjacentHTML('beforeend',' '+A.qBtn('J1772 is the common North American plug for Level 1/2 AC charging. NACS is the Tesla-shaped connector, used for both AC and DC charging. CCS combines AC contacts with larger DC contacts for fast charging. A DC fast-charge adapter does not automatically work for AC charging; only select this if you own the correct AC adapter.'));
      $('tChargerTypes').insertAdjacentHTML('beforeend','<label class="nf chk"><span>Tesla Superchargers only '+A.qBtn('Only Tesla-network DC fast chargers with a compatible connector. Tesla Destination chargers are slower AC chargers and are not Superchargers. This preference can make some routes impossible; it will never silently include another network.')+'</span><input id="tSuperchargers" type="checkbox"'+(S.trip.evChargers&&S.trip.evChargers.superchargers?' checked':'')+'></label>');
      var saveTypes=function(){var flags={superchargers:$('tSuperchargers').checked};$('tChargerTypes').querySelectorAll('[data-charge-type]').forEach(function(x){flags[x.dataset.chargeType]=x.checked;});S.trip.evChargers=flags;result=null;adjustError='';choiceCandidates.clear();A.save();gateTabs();};
      $('tSuperchargers').onchange=function(){if(this.checked)$('tChargerTypes').querySelectorAll('[data-charge-type]').forEach(function(x){x.checked=x.dataset.chargeType==='dc';});saveTypes();};
      $('tChargerTypes').querySelectorAll('[data-charge-type]').forEach(function(el){el.onchange=function(){var all=Array.from($('tChargerTypes').querySelectorAll('[data-charge-type]'));if(!all.some(function(x){return x.checked;})){this.checked=true;A.toast('Keep at least one charger type selected.');return;}if(this.dataset.chargeType!=='dc'&&this.checked)$('tSuperchargers').checked=false;saveTypes();};});
    }
  }
  function bindRoute() {
    bindRouteCharging();
    var tollChip=document.querySelector('#tAvoid [data-av="tolls"]');if(tollChip)tollChip.classList.toggle('hidden',planningPriority(Garage.car())==='time');

    $('tRestRoutes').onchange=function(){S.trip.restRoutes=this.checked;if(!this.checked&&route&&route.legs&&trimRestLegs(route)){rebuildAlts();rawRoute=alts[0];}model=null;replay=null;result=null;routeReview=null;choiceComplete=false;autoRoute=false;A.save();renderInfo();gateTabs();};
    $('tAltCmp').onchange=function(){$('tAltBox').classList.toggle('hidden',!this.checked);S.trip.altCompare=this.checked;routeReview=null;choiceComplete=false;result=null;A.save();gateTabs();};
    $('tRememberRoutes').onchange=function(){choiceOwnerSync();Garage.car().rememberRouteChoices=this.checked;saveChoices();A.save();};
    $('tAltSave').onchange=function(){S.trip.altMinSave=Math.max(0,Number(this.value)||0);A.save();};
    var t = S.trip;
    $('tLink').addEventListener('input', debounce(function () { route = null; model = null; replay = null; result = null; autoRoute = true; renderInfo(); readLink().then(autoRoutes); }, 400));
    bindVia();
    ['tFrom', 'tTo'].forEach(function (id) {
      $(id).addEventListener('input', function () { route = null; model = null; replay = null; result = null; autoRoute = true; renderInfo(); renderStops(); });
      $(id).addEventListener('change', function () { autoRoutes(); });   // done typing (left the box): fetch once both are in
    });
    $('tHere').onclick = function () { $('tFrom').value = 'My location'; $('tFrom').dispatchEvent(new Event('input')); };
    $('tSrc').onclick = function (e) {
      var b = e.target.closest('button'); if (!b || b.classList.contains('on')) return;
      Array.prototype.forEach.call($('tSrc').children, function (x) { x.classList.toggle('on', x === b); });
      S.trip.src = b.dataset.src; A.save();
      $('tSrcLink').classList.toggle('hidden', S.trip.src !== 'link'); $('tSrcTyped').classList.toggle('hidden', S.trip.src !== 'typed');
      route = null; model = null; replay = null; result = null; parsing = null; parsedEl().innerHTML = ''; renderInfo(); layer.clearLayers();
      if (S.trip.src === 'link' && $('tLink').value.trim()) readLink().then(autoRoutes);
    };
    $('tRound').onchange = function () {
      collectSafe(); if ($('tpS' + ST_TIMING)) { $('tpS' + ST_TIMING).remove(); delete built[ST_TIMING]; }   // Timing's head-back fields follow round trip
      if (route && syncReturn(route)) { model = null; replay = null; result = null; autoRoute = false; LG.info('route', S.trip.returnTrip ? 'Round trip: added the way back' : 'Round trip off'); }
      renderStops(); renderInfo();
    };
    $('tAvoid').onclick = async function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.av === 'tolls' && !b.classList.contains('on') && !await tollAvoidAsk()) return;
      b.classList.toggle('on'); collectSafe(); model = null; replay = null; result = null; autoRoute = false; renderInfo();   // changed options: Get routes again by hand
    };
    drawBackRoads();
    if (tmpl) return;   // the template has no route to read or fetch
    renderStops(); renderInfo();
    if (srcOf() === 'link' && t.link && !route) readLink().then(autoRoutes); else autoRoutes();
  }
  /** 0.0.499: before avoiding tolls, say why toll roads are often worth it and offer the HERE key that prices them.
   *  -> Promise<true = avoid tolls>. */
  function tollAvoidAsk() {
    return new Promise(function (resolve) {
      var old = $('tollAsk'); if (old) old.remove();
      var bg = document.createElement('div'); bg.className = 'cfm-bg'; bg.id = 'tollAsk';
      bg.innerHTML = '<div class="cfm toll-ask" role="alertdialog" aria-modal="true" aria-labelledby="tollAskT"><div class="cfm-t" id="tollAskT">Avoid toll roads?</div><div class="cfm-b">' +
        '<p>A toll road is often the cheaper trip overall:</p><ul><li>Sitting in traffic on a free road can cost more fuel than the toll.</li><li>Toll roads are usually built for steady speeds, so you use less fuel.</li><li>Gas along a no-toll route can cost more per gallon.</li><li>The drive is often just more comfortable.</li></ul>' +
        (S.hereKey ? '<p>Gasket prices the tolls with your HERE key and can compare both for you, so you don\'t have to avoid them.</p>' :
          '<p>Gasket can easily work out whether the tolls are worth it if you add a HERE key.</p><label class="field col"><span class="lbl">HERE routing key</span><span class="in-btn"><input type="password" id="tollAskKey" autocomplete="off" spellcheck="false" placeholder="Paste your key"><button type="button" class="btn tonal sm" id="tollAskSave">Save</button></span></label><p class="small"><a href="#" id="tollAskHow">Get a free HERE key</a></p>') +
        '</div><div class="cfm-btns"><button class="btn tonal" id="tollAskNo">Consider tolls</button><button class="btn cfm-go" id="tollAskYes">Avoid tolls</button></div></div>';
      document.body.appendChild(bg);requestAnimationFrame(function () { bg.classList.add('on'); });
      var done = function (v) { window.__cfmClose = null; bg.classList.remove('on'); setTimeout(function () { bg.remove(); }, 160); resolve(v); };
      window.__cfmClose = function () { done(false); };
      bg.onclick = function (e) { if (e.target === bg) done(false); };
      var save = function () { var k = $('tollAskKey'); if (!k || !k.value.trim()) return false; S.hereKey = k.value.trim(); A.save(); if (A.apiCount) A.apiCount(); LG.info('route', 'HERE key added from the toll question'); return true; };
      if ($('tollAskSave')) $('tollAskSave').onclick = function () { if (save()) { this.closest('.field').outerHTML = '<p class="toll-ask-ok">HERE key saved. Gasket will price the tolls.</p>'; } else $('tollAskKey').focus(); };
      if ($('tollAskHow')) $('tollAskHow').onclick = function (e) { e.preventDefault(); N.openUrl('https://platform.here.com/'); };
      $('tollAskNo').onclick = function () { save(); done(false); };
      $('tollAskYes').onclick = function () { save(); done(true); };
    });
  }
  /** 0.0.454: Timing (priority, timing mode, leaving / head back, time windows). */
  function bindTiming() {
    bindPlanningCard();if(hoursUI)hoursUI.bindTiming($('tpS'+ST_TIMING)||tpBody());
    var dEl = $('tDepart'), bEl = $('tBackAt'), minNow = function () { dEl.min = bEl.min = pastTrip() ? '' : localNow(); };
    minNow(); dEl.addEventListener('focus', minNow); bEl.addEventListener('focus', minNow);
    if(traffic)traffic.bind();if(windows){windows.bind();if(windows.enabled())$('tBackBox').classList.add('hidden');}
    dEl.addEventListener('change', function () {
      // sanity check: you can't leave in the past (a few minutes' slack for the time it took to pick)
      if (dEl.value && !pastTrip() && new Date(dEl.value).getTime() < Date.now() - 5 * 6e4) dEl.value = '';
      S.trip.timesPastAsk = false;
      S.trip.departNow = false;      // a time you picked: it stays put
      collectSafe(); result = null;if(traffic&&traffic.enabled())trafficInvalidate();gateTabs();if(model&&futureDepart())hzPreload();
    });
    bEl.addEventListener('change', function () { collectSafe(); gateTabs();if(model&&futureDepart())hzPreload(); });
    $('tNow').onclick = function () {
      dEl.value = localNow(); dEl.classList.remove('need'); dEl.dispatchEvent(new Event('input')); collectSafe(); S.trip.departNow = true; A.save(); result = null;if(traffic&&traffic.enabled())trafficInvalidate();gateTabs();if(model)hzPreload();
    };
    var pEl = $('tExactPast'); if (pEl) pEl.onchange = function () { if (pEl.checked) S.trip.allowPast = true; else delete S.trip.allowPast; minNow(); if (pEl.checked && S.trip.depart) dEl.value = S.trip.depart; else if (!futureDepart()) dEl.value = ''; A.save(); result = null; if (traffic && traffic.enabled()) trafficInvalidate(); gateTabs(); };
    $('tBackAuto').onchange = function () { collectSafe(); $('tBackBox').classList.toggle('hidden', !S.trip.returnTrip || backAuto() || !!(windows&&windows.enabled())); gateTabs(); };
  }
  function bindSettings() {
    if($('tSaveTemplate'))$('tSaveTemplate').onclick=function(){
      tplAsk({title:'Save as a trip template?',text:'The template you pick gets this trip\u2019s settings and vehicle; a new one is added to your templates. Your saved trips keep their own.',pick:true,newOption:true,go:'Save template'}).then(function(r){
        if(!r)return;collectSafe();var p=TripPrefs.read(S),id=r.id;
        if(id)TripPrefs.store(S,id,p);else id=TripPrefs.add(S,r.name,p);
        // inside a trip S.tripDefaults is what closing the trip puts back: storing the default's there is all it takes
        A.save();LG.info('trip','Trip settings saved as a template',{default:id===S.tripTemplateId,added:!r.id});
        A.toast(id===S.tripTemplateId?'Saved as your default trip template.':'Saved as template \u201c'+TripPrefs.template(S,id).name+'\u201d.');
      });
    };
    if($('tBatteryTemp')){
      syncBatteryStart();
      $('tBatterySoak').onclick=askBatteryStart;
      $('tBatteryTemp').onchange=function(){
        if(this.value!==''&&!this.checkValidity()){syncBatteryStart();return;}
        S.trip.batteryStart=Object.assign({},batteryStart(),{ambient:false,temperature:this.value===''?null:Number(this.value)});
        result=null;A.save();syncBatteryStart();
      };
    }
    var again = function () { collectSafe(); result = null;adjustError=''; };
    var arriveHelp = function () {
      var endOn = $('tFullBox') && $('tFullBox').querySelector('[data-arr="end"] [data-am].on'), charger = !!($('tArriveCharger') && $('tArriveCharger').checked), full = !charger && !!endOn && endOn.dataset.am === 'fill', ev = KIND() === 'ev';
      $('tArriveQ').dataset.q = encodeURIComponent((ev ? 'A destination has a charger: tell Gasket where you can charge (and how much) when you get there, so the next leg starts with that charge. ' : '') +
        'Choose for each destination. ' + Arrivals.label('fill', KIND()) + ': the last stop before it ' + (ev ? 'charges up' : 'fills the tank') + ', late and as cheaply as possible (the “must save” amount drops to $0.25 so that stop isn\'t skipped; at the final destination you can add a top-up close to the end afterward). ' +
        'Extra to drive around there: you arrive with your buffer plus the extra miles you set, for driving around once you\'re there; Gasket counts them as used up before you leave. ' +
        'Keep what I have: you arrive with at least your buffer, and what\'s left over is counted at the typical price.');
      show($('tTopBox'), full);
      if($('evDestinations'))show($('evDestinations'),charger);if($('tFullBox'))show($('tFullBox'),!charger);
    };
    var seg = function (id, after) {
      $(id).onclick = function (e) {
        var b = e.target.closest('button'); if (!b) return;
        Array.prototype.forEach.call($(id).children, function (x) { x.classList.toggle('on', x === b); });
        if (after) after(); collectSafe(); again();
      };
    };
    seg('tMode');
    if($('tFullBox'))$('tFullBox').querySelectorAll('[data-arr]').forEach(function(row){
      row.querySelectorAll('[data-am]').forEach(function(b){b.onclick=function(){row.querySelectorAll('[data-am]').forEach(function(x){x.classList.toggle('on',x===b);});show(row.querySelector('[data-arr-extra]'),b.dataset.am==='extra');collectSafe();arriveHelp();again();};});
      var mi=row.querySelector('[data-arr-mi]');if(mi)mi.addEventListener('input',function(){collectSafe();again();});
    });
    ['tArriveCharger'].forEach(function(id){var e=$(id);if(e)e.onchange=function(){if(id==='tArriveCharger')S.trip.arriveSet=true;collectSafe();arriveHelp();again();};});
    if($('tNetworks'))$('tNetworks').querySelectorAll('[data-net]').forEach(function(el){el.onchange=function(){var all=Array.from($('tNetworks').querySelectorAll('[data-net]'));if(!all.some(function(x){return x.checked;})){this.checked=true;A.toast('Keep at least one charging network selected.');return;}var o={};all.forEach(function(x){o[x.dataset.net]=!x.checked;});S.trip.evNetworksOff=o;result=null;choiceCandidates.clear();A.save();gateTabs();};});
    if($('tRouteChargers'))$('tRouteChargers').onclick=function(){step=ST_ROUTE;renderStep();var card=$('tRouteCharging');if(card)card.scrollIntoView({block:'start'});};
    if($('evDestinations'))EVCharging.bind($('evDestinations'),S.trip,route&&route.stops||[],Garage.car(),Garage.tank(),carModel().comb?1/carModel().comb:model?model.combGpm:0,ChargerData.referencePrice('ev'),function(){result=null;stopRecommendations();A.save();gateTabs();},function(i){var charges=result&&result.plan&&result.plan.destinationCharges||[],c=charges.find(function(c){return c.index===i;});return c?c.arriveGal:NaN;});
    var ruleSave = function () {
      var previous=S.speed.rule||{},autoCap=previous.capAuto===true||previous.cap==null;if(this.id==='tRuleCap')autoCap=false;
      S.speed.rule = { on: $('tRule').checked, over: Math.max(-10, Math.min(15, parseInt($('tRuleOver').value, 10) || 0)), cap: Math.max(40, Math.min(90, parseInt($('tRuleCap').value, 10) || Garage.ruleCap())),capAuto:autoCap };
      delete S.trip.propulsionOffset;delete S.trip.propulsionRoads;
      $('tRuleBox').classList.toggle('hidden', !S.speed.rule.on); A.save();
      if (result) result.speedState = null;
      again();
    };
    $('tRule').onchange = ruleSave; $('tRuleOver').onchange = ruleSave; $('tRuleCap').onchange = ruleSave;bindPhev();
    if (speedOff()) grayOut($('tRule').closest('.card'));
    $('tTruck').onchange = function () { S.speed.truck = this.checked; A.save(); LG.info('speed', 'Truck limits ' + (this.checked ? 'on' : 'off')); again(); };
    if($('tScout'))$('tScout').onchange=function(){if(this.checked)S.trip.stationScout=true;else delete S.trip.stationScout;A.save();LG.info('trip','Station layout step',{on:this.checked});if(!tmpl)renderStep();};
    if(window.Restrooms&&$('tRrPrefer'))Restrooms.bind($('tRrPrefer').closest('.card'),S.trip,function(){A.save();LG.info('trip','Restroom brand preference',{on:!!S.trip.restroomPrefer,off:Object.keys(S.trip.restroomChains||{})});again();},'tRr');
    // "Only stop when it's worth filling" (minfill.js): turning it on asks first, every time it goes from off to on
    if(window.MinFill&&$('tMfOn'))MinFill.bind($('tMfOn').closest('.card'),S.trip,function(){A.save();LG.info('trip','Minimum fill',{on:!!S.trip.minFillOn,mode:MinFill.mode(S.trip),value:MinFill.value(S.trip)});again();},'tMf',function(title,body){return A.confirmDel({always:true,title:title,body:esc(body),no:'Keep off',action:'Turn on',goClass:'primary'});});
    ['tBuffer', 'tMinSave', 'tMaxMin', 'tTopMi', 'tTankPrice', 'tMaxUnder', 'tAltSave'].forEach(function (id) {
      if ($(id)) $(id).addEventListener('input', function () { collectSafe(); again(); });
    });
    arriveHelp();
    renderFuel();
    drawTow();
  }
  function renderFuel() {
    FuelGauge.render($('tFuel'), { kind: KIND(), tank: Garage.tank(), mpu: Garage.carModel().comb, unit: UN(), fuel: fuel(),
      onChange: function (f) { S.trip.fuel = f;var tm=document.querySelector('[data-tow-miles]');if(tm)tm.hidden=f.mode!=='miles';if(Garage.car().demoFuel)Garage.car().demoFuel=Object.assign({},f);syncMilesLeft(); A.save(); result = null; emptyHelp(); gateTabs(); } });
    emptyHelp();
    setTimeout(function () { try { emptyPlan(); } catch (e) { } }, 300);   // ready before the needle gets to E
  }
  /** How much is in the tank: S.trip.fuel ({mode: gauge / pct / miles, …}, see fuelgauge.js), filled in for this car. */
  function fuel() {var c=Garage.car();if(c.demoFuel&&c.power==='ev'&&!(c.demoFuelV>=2)){c.demoFuelV=2;if(c.demoFuel.mode==='pct'&&String(c.demoFuel.pct)==='100'){c.demoFuel.pct='80';if(S.trip.demoFuelCar===c.id)delete S.trip.demoFuelCar;}}   // 0.0.209: demo EVs start at 80%
    if(c.demoFuel&&S.trip.demoFuelCar!==c.id){S.trip.fuel=Object.assign({},c.demoFuel);S.trip.milesLeft='';S.trip.demoFuelCar=c.id;}else if(!c.demoFuel)delete S.trip.demoFuelCar;return (S.trip.fuel = FuelGauge.math.norm(S.trip.fuel, KIND(), S.trip.milesLeft)); }
  function fuelMiles() { return FuelGauge.math.miles(fuel(), Garage.tank(), Garage.carModel().comb); }
  function hasFuel() { var m = fuelMiles(); return m != null && m > 0; }   // an empty tank isn't an answer (see emptyHelp)
  /** Roads wind: a straight line times this is a fair guess at the miles to a station off the route. */
  var ROAD = 1.25;
  /** Stations Gasket already knows (the map's, plus this route's saved Google answers) — nothing is looked up. */
  function knownStations() {
    var out = (A.stations ? A.stations() : []).slice();
    if (model && KIND() === 'gas') try {
      googleBrands().forEach(function (b) {
        T.chunks(model, 125).forEach(function (ch) {
          var o = A.KV.get('along', P.BRANDS[b].query + '|' + ch.polyline, 30 * 864e5);
          ((o && o.v && o.v.places) || []).forEach(function (pl) { var st = P.normalize(pl); if (st && S.brands[st.brand]) out.push(st); });
        });
      });
    } catch (e) { LG.warn('plan', 'Couldn\'t read saved stations', String(e)); }
    return dedupe(out.filter(function (s) { return s && s.lat != null && s.lng != null; }));
  }
  /**
   * An empty tank: the nearest known station from the start (straight line x ROAD), and the nearest one along the route
   * (miles along it, plus the way off it). -> { near: {st, mi}, along: {st, mi} } (either may be null).
   */
  var emptyMemo = null;   // the answer for this route and these stations, worked out ahead (dragging to E must not wait on it)
  function emptyPlan() {
    var n = A.stations ? A.stations().length : 0, key = [KIND(), n, Object.keys(S.brands).filter(function (b) { return S.brands[b]; }).join()].join('|');
    if (emptyMemo && emptyMemo.model === model && emptyMemo.key === key) return emptyMemo.v;
    var v = emptyPlan0(); emptyMemo = { model: model, key: key, v: v };
    return v;
  }
  function emptyPlan0() {
    var start = model && model.pts.length ? model.pts[0] : A.me && A.me(), near = null, along = null;
    if (!start) return { near: null, along: null };
    knownStations().forEach(function (st) {
      var mi = P.haversineMi(start.lat, start.lng, st.lat, st.lng) * ROAD;
      if (!near || mi < near.mi) near = { st: st, mi: mi };
      if (model) {
        var pj = T.project(model, { lat: st.lat, lng: st.lng });
        if (pj.offset <= 1) { var am = pj.along + pj.offset * ROAD; if (!along || am < along.mi) along = { st: st, mi: am }; }
      }
    });
    return { near: near, along: along };
  }
  /** Under the gauge when it says empty: how much to put in to reach a station first (Adjustments on wait for a real amount). */
  function emptyHelp() {
    var host = $('tEmpty'); if (!host) return;
    if (!FuelGauge.math.empty(fuel(), Garage.tank(), Garage.carModel().comb)) { host.innerHTML = ''; return; }
    var ev = KIND() === 'ev', u = UN(), own = Garage.carModel().comb, tow = carModel().load, mpu = tow && !tow.missing ? Math.min(own, TowRange.highway(tow).high * 0.9) : own, p = emptyPlan();   // a short local hop: city miles use more than the highway figure
    var opt = function (o, how, id) {
      var amt = FuelGauge.math.toReach(o.mi, mpu);
      return '<div class="fe-opt"><p><b>' + amt.toFixed(2) + ' ' + esc(u) + '</b> ' + how + ' <b>' + esc(o.st.name || 'a station') + '</b>' + (o.st.address ? ', ' + esc(o.st.address) : '') + ' (about ' + o.mi.toFixed(1) + ' mi).</p>' +
        '<button type="button" class="btn tonal sm" id="' + id + '" data-mi="' + ((o.mi + 0.1) * own / mpu).toFixed(2) + '">I\'ll put in ' + amt.toFixed(2) + ' ' + esc(u) + '</button></div>';
    };
    var h = '<div class="fg-empty" role="alert"><b>' + (ev ? 'Your battery is empty.' : 'Your tank is empty.') + '</b><p>' +
      (ev ? 'Charge' : 'Put in') + ' at least enough to reach a station first (0.1 mile extra is included), then set the ' + (ev ? 'charge' : 'gauge') + ' to what you have.</p>';
    if (p.near) h += opt(p.near, 'to reach the nearest station Gasket knows,', 'tEmptyNear');
    if (p.along && (!p.near || p.along.st.id !== p.near.st.id)) h += opt(p.along, 'to reach the first station along your route,', 'tEmptyAlong');
    else if (p.near && p.along) h += '<p class="fe-same">It\'s also the first station along your route.</p>';
    if (!p.near) h += '<p>Gasket doesn\'t know any stations near your start yet. Search the map there, or ' + (ev ? 'charge' : 'fill up') + ' at the closest station you know.</p>';
    host.innerHTML = h + '</div>';
    host.querySelectorAll('[data-mi]').forEach(function (b) {
      b.onclick = function () {
        S.trip.fuel = { mode: 'miles', miles: String(Math.ceil(+b.dataset.mi * 10) / 10) }; syncMilesLeft(); A.save(); result = null;
        LG.info('plan', 'Empty tank: putting in enough for ' + S.trip.fuel.miles + ' mi');
        renderFuel(); gateTabs();
      };
    });
  }
  /** Fuel in the tank at the start: a gauge or percentage is a share of the tank; dash miles use the route's mileage. */
  function startFuel(m) { var f = fuel(); return f.mode === 'miles' ? (parseFloat(f.miles) || 0) * (m.load ? 1 / ownMpg() : m.combGpm) : FuelGauge.math.amount(f, Garage.tank(), 1) || 0; }
  /** S.trip.milesLeft follows the fuel choice (saved trips and old exports read it). */
  function syncMilesLeft() { var m = fuelMiles(); S.trip.milesLeft = m == null ? '' : String(Math.round(m)); }
  /** Where the route comes from: a Google Maps link, or addresses you type. */
  function srcOf() { var t = S.trip; return t.src === 'typed' || t.src === 'link' ? t.src : (!t.link && (t.from || t.to) ? 'typed' : 'link'); }
  /** When you're leaving: the saved time if it's still ahead, else now. */
  /** Leaving (and, on a round trip without "right away", Head back) must be filled in, in the future, in order. */
  function timesNeed() {
    var hrs=hoursUI&&hoursUI.need();if(windows&&windows.enabled()){var error=windows.validate();return error?{id:'twConfigure',msg:error}:hrs||null;}
    if (!futureDepart()) return { id: 'tDepart', msg: 'When are you leaving? (Now fills in this minute.)' };
    if (S.trip.returnTrip && !backAuto()) {
      var b = S.trip.backAt ? new Date(S.trip.backAt).getTime() : NaN;
      if (isNaN(b)) return { id: 'tBackAt', msg: 'When will you head back?' };
      if (b <= futureDepart().getTime()) return { id: 'tBackAt', msg: 'Head back after you leave.' };
    }
    return hrs || null;
  }
  // "Now" means leaving now, however long you look around first: kept at this minute until you pick a time yourself
  setInterval(function () {
    if (!S.trip.departNow) return;
    S.trip.depart = localNow();
    var d = $('tDepart'); if (d && document.activeElement !== d) d.value = S.trip.depart;
  }, 20000);
  // "Now" during a batch: one clock for every vehicle (renewed every 30 minutes), so each vehicle's traffic forecasts
  // and hazard timing reuse the previous vehicle's instead of reading the road again a few minutes later (0.0.439).
  var queueClock=0;
  function nowClock(){if(!queueWorking)return new Date();if(!queueClock||Date.now()-queueClock>1800e3)queueClock=Math.floor(Date.now()/60000)*60000;return new Date(queueClock);}
  function futureDepart() {
    if (S.trip.departNow) return nowClock(); var d = S.trip.depart ? new Date(S.trip.depart) : null; return d && !isNaN(d) && (d.getTime() > Date.now() - 600e3 || pastTrip()) ? d : null; }
  /** 0.0.599: a hypothetical trip with time windows may leave in the past ("Allow dates and times in the past"). */
  // 0.0.643 (owner: "have the past times option for choosing exact times"): exact times get the same switch (S.trip.allowPast).
  function pastTrip() { return windows && windows.enabled() ? !!(windows.allowPast && windows.allowPast()) : S.trip.allowPast === true; }
  var PAST_HELP = 'For a hypothetical trip: plan with times that have already passed. Live traffic and weather forecasts don\u2019t exist for past times, so those checks may come back incomplete.';
  function exactPastHtml() { return '<div class="field' + (windows && windows.enabled() ? ' hidden' : '') + '" id="tPastBox"><label class="nf chk tw-past"><span>Allow dates and times in the past' + A.qBtn(PAST_HELP) + '</span><input type="checkbox" id="tExactPast"' + (S.trip.allowPast === true ? ' checked' : '') + '></label></div>'; }
  function departAt() { return futureDepart() || new Date(); }
  function isHere(x) { return /^(my|your) (current )?location$/i.test(String(x || '').trim()); }
  function sw(id, on) { return '<label class="switch"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><span></span></label>'; }
  function num(id, label, v, step, hint,min,max) {
    return '<label class="nf"><span>' + label + (hint ? '<small>' + hint + '</small>' : '') + '</span><input type="number" inputmode="decimal" id="' + id + '" step="' + step + '"'+(min==null?'':' min="'+min+'" max="'+max+'"')+' value="' + esc(v) + '"></label>';
  }
  function debounce(f, ms) { var t; return function () { clearTimeout(t); t = setTimeout(f, ms); }; }
  /** Save whatever fields the current step shows (each one only if it's on screen). */
  function collectSafe() {
    var t = S.trip, v = function (id) { var e = $(id); return e ? e.value : null; }, on = function (id) { var e = $(id); return e ? e.checked : null; };
    var segOn = function (id, attr) { var e = $(id); var b = e && e.querySelector('.on'); return b ? b.dataset[attr] : null; };
    if (v('tLink') != null) t.link = v('tLink').trim();
    if (v('tFrom') != null) { t.from = v('tFrom').trim(); t.to = v('tTo').trim(); t.via = viaList(); }
    if ($('tAvoid')) Array.prototype.forEach.call($('tAvoid').children, function (b) { t.avoid[b.dataset.av] = b.classList.contains('on'); });if(planningPriority(Garage.car())==='time')t.avoid.tolls=!tollPreference().allowPaid;else t.costAvoidTolls=!!t.avoid.tolls;
    if (segOn('tMode', 'm')) t.fillUp = segOn('tMode', 'm') === 'fill';
    if (on('tArriveCharger') != null) t.arrive = on('tArriveCharger') ? 'destination' : 'buffer'; else if (t.arrive === 'full') { t.arrive = 'buffer'; t.fullEnd = true; }
    if ($('tFullBox')) $('tFullBox').querySelectorAll('[data-arr]').forEach(function (row) { var b = row.querySelector('[data-am].on'), mi = parseFloat((row.querySelector('[data-arr-mi]') || {}).value); var val = { mode: b ? b.dataset.am : 'keep', extraMi: mi > 0 ? Math.min(500, Math.round(mi * 10) / 10) : Arrivals.DEFAULT_EXTRA_MI }; if (tmpl) { var ad = Object.assign({}, t.arrivalDefaults); ad[row.dataset.arr === 'end' ? 'end' : 'leg'] = val; t.arrivalDefaults = ad; } else Arrivals.set(t, row.dataset.arr, val); });
    if($('evDestinations')&&window.EVCharging)EVCharging.collect($('evDestinations'),t,route&&route.stops||[]);
    if (v('tTopMi') != null) t.topUpMi = Math.max(0, Math.round((parseFloat(v('tTopMi')) || 0) * 10) / 10);
    if (on('tRound') != null) t.returnTrip = on('tRound');
    if (on('tBackAuto') != null) t.backAuto = on('tBackAuto');
    if (v('tBackAt') != null) t.backAt = v('tBackAt') || '';
    if (segOn('tSrc', 'src')) t.src = segOn('tSrc', 'src');
    if ((!windows||!windows.enabled())&&v('tDepart') != null) t.depart = v('tDepart') || '';
    
    if (on('tRestRoutes') != null) t.restRoutes = on('tRestRoutes');
    if (on('tAltCmp') != null) { t.altCompare = on('tAltCmp'); t.altMinSave = Math.max(0, parseFloat(v('tAltSave')) || 0); }
    if (v('tTankPrice') != null) t[tankPriceKey()] = v('tTankPrice').trim();
    if (v('tBuffer') != null) t.bufferMi = Math.max(0, parseFloat(v('tBuffer')) || 0);
    if (v('tMinSave') != null) { t.minSave = Math.max(0, parseFloat(v('tMinSave')) || 0); var mm = parseFloat(v('tMaxMin')); t.maxDetourMin = Number.isFinite(mm)?Math.round(Math.max(1,Math.min(30,mm))*10)/10:10; }
    A.save();
  }
  function collect() { collectSafe(); }
  function parsedEl() { return $('tParsed') || document.createElement('div'); }

  // ---------- reading the link ----------
  function readLink() {
    var text = ($('tLink') ? $('tLink').value : S.trip.link || '').trim();
    if (!text) { parsing = null; route = null; parsedEl().innerHTML = ''; return Promise.resolve(null); }
    if (parsing && parsing.text === text) return parsing.p;
    var job = parsing = { text: text, frac: 0 };
    parseBar(0.03);
    job.p = readLink0(text, job).then(function (r) {
      if (parsing === job) { parsing = null; if (r) { route = r; rememberReturn(r); renderStops(); } }
      return parsing === null || parsing === job ? r : null;
    }, function (e) {
      if (parsing === job) { parsing = null; parsedEl().innerHTML = '<div class="msg err">' + esc(e.message || String(e)) + '</div>'; }
      LG.error('link', e.message || String(e)); return null;
    });
    return job.p;
  }
  async function readLink0(text, job) {
    var shared = importTrip(text);
    if (shared) { if (shared.prefs && window.TripPrefs) TripPrefs.apply(S, shared.prefs, true); if (shared.stops.some(function (s) { return s.ret; })) S.trip.returnTrip = true; if (shared.times) await applySharedTimes(shared.times, shared.stops); /* the Route step was drawn before the file was read: its switch would set it back */ if ($('tRound')) $('tRound').checked = !!S.trip.returnTrip; LG.info('link', 'Imported a shared trip', { stops: shared.stops.length, prefs: !!shared.prefs }); previewCities(shared); return shared; }
    dbg = { linkText: text.slice(0, 2000), at: new Date().toISOString() };
    var url = T.extractUrl(text);
    LG.info('link', 'Reading link', url);
    if (!url) throw new Error('That doesn\'t look like a link.');
    if (T.isShortLink(url)) {
      parseBar(0.06);
      var r = await call('resolveLink', url);
      if (r.error || !r.url) { LG.error('link', 'Short link failed', r.error); dbg.linkError = r.error; throw new Error(r.error || 'Couldn\'t open the link.'); }
      url = r.url;
      LG.debug('link', 'Short link opened to', url);
    }
    dbg.resolvedUrl = url;
    var mapsUrl = url;
    var parsed = T.parseMapsUrl(url);
    dbg.parsed = parsed && JSON.parse(JSON.stringify(parsed));
    LG.debug('link', 'Parsed link', parsed);
    if (!parsed) throw new Error('That link isn\'t a Google Maps directions link. Open directions first, then share.');
    parseBar(0.15);
    // Phone share links name stops loosely ("100 Main St") and identify them only by Google's internal place ID.
    // Let Google Maps itself (in a hidden page) turn them into full addresses + exact coordinates and list the routes.
    if (parsed.stops.some(function (st) { return !st.current && st.lat == null; }) || parsed.routeIndex != null) {
      var stopCreep = creep(0.15, 0.5, 8);
      var g = await openInGoogleMaps(url);
      stopCreep();
      dbg.googleMapsPage = g;
      LG.debug('link', 'Hidden Google Maps page answered', g);
      if (g && g.href) {
        var exact = T.parseMapsUrl(g.href);
        if (exact && exact.stops.length === parsed.stops.length) {
          // per stop: keep whichever has coordinates, and the fuller address text
          parsed.stops.forEach(function (a, i) {
            var b = exact.stops[i];
            if (a.current || b.current) return;
            if (a.lat == null && b.lat != null) { a.lat = b.lat; a.lng = b.lng; a.fromLink = true; }
            if (b.address && (T.fullAddress(b.address) || !T.fullAddress(a.address))) { a.address = b.address; a.label = b.label; a.short = b.short; }
          });
          if (parsed.routeIndex == null && exact.routeIndex != null) parsed.routeIndex = exact.routeIndex;
          if (!parsed.avoidDetected && exact.avoidDetected) { parsed.avoid = exact.avoid; parsed.avoidDetected = true; }
        }
        if (g.routes && g.routes.length) parsed.mapsRoutes = g.routes;
      } else if (parsed.stops.some(function (st) { return !st.current && st.lat == null; })) {
        parsed.note = 'Couldn\'t open the link in Google Maps' + (g && g.error ? ' (' + g.error + ')' : '') + ', so the addresses are checked by name instead.';
      }
    }
    parsed.mapsUrl = mapsUrl;
    if (parsed.avoidDetected) {
      S.trip.avoid = Object.assign({}, S.trip.avoid, parsed.avoid);
      if ($('tAvoid')) Array.prototype.forEach.call($('tAvoid').children, function (b) { b.classList.toggle('on', !!parsed.avoid[b.dataset.av]); });
    }
    // now, at the same time: full addresses for every stop (Google) and the route options Google Maps shows
    parseBar(0.5);
    var addrF = 0, scanF = 0, both = function () { parseBar(0.5 + 0.5 * (addrF * 0.4 + scanF * 0.6)); };
    var scanCreep = setInterval(function () { scanF = Math.min(0.9, scanF + 0.04); both(); }, 400);
    await Promise.all([
      resolveStops(parsed, function (f) { addrF = f; both(); }, true).catch(function (e) { LG.warn('address', String(e)); }),
      mapsOptions(parsed).catch(function (e) { LG.warn('route', 'Route options scan failed', String(e)); })
    ]);
    clearInterval(scanCreep);
    parseBar(1);
    previewCities(parsed);
    scanLegs(parsed);
    return parsed;
  }

  // ---------- making sure every stop is the right place ----------
  // ---------- shared trips (import) ----------
  var TRIP_START = '-----GASKET TRIP-----', TRIP_END = '-----END GASKET TRIP-----';
  // markers trips are read with: ours, then the ones Fuel+ Map shared trips used
  var TRIP_MARKS = [[TRIP_START, TRIP_END], ['-----FUEL+ TRIP-----', '-----END FUEL+ TRIP-----']];
  function importTrip(text) {
    var m = TRIP_MARKS.filter(function (k) { return text.indexOf(k[0]) >= 0; })[0];
    if (!m) return null;
    var a = text.indexOf(m[0]), b = text.indexOf(m[1]);
    if (b < a) return null;
    try {
      var j = JSON.parse(text.slice(a + m[0].length, b).trim());
      if (!j || !j.stops || j.stops.length < 2) return null;
      var r = { stops: j.stops.map(function (s) { return Object.assign({}, s, { short: s.short || T.shortLabel(s.address || s.label || '') }); }),
        avoid: j.avoid || { tolls: false, highways: false, ferries: false }, avoidDetected: !!j.avoidDetected, mode: 'drive',
        routeIndex: j.routeIndex, mapsRoutes: j.mapsRoutes, note: null, imported: true, prefs: window.TripPrefs ? TripPrefs.fromShared(j.prefs) : null, times: j.times && typeof j.times === 'object' ? j.times : null };
      return r;
    } catch (e) { LG.warn('link', 'Shared trip block unreadable', String(e)); return null; }
  }
  /** The trip as shared (text block and .gasket file): stops, avoid and the route choice. Your location is never included. */
  function tripData() {
    if (!route) return null;
    return { v: 1, stops: route.stops.map(function (s) {
      return s.current ? { current: true, label: 'Your location' } : { address: s.address, label: s.label, lat: s.lat, lng: s.lng, placeId: s.placeId, fromLink: s.fromLink,rest:s.rest,ret:s.ret||undefined };   // ret: the way back of a round trip (0.0.642: was lost)
    }), avoid: S.trip.avoid, avoidDetected: !!route.avoidDetected, routeIndex: route.routeIndex, mapsRoutes: route.mapsRoutes,
      prefs: window.TripPrefs ? TripPrefs.share(TripPrefs.read(S)) : undefined, times: shareTimes() };
  }
  // 0.0.643 (owner: "include times"): when you leave, when you head back, each destination's leave/stay times (windowPlan)
  // and the planned departures; rest stops carry their own leave times in stops[].rest. Absolute (ISO / epoch ms), so a
  // phone in another time zone reads the same moments.
  function isoTime(v) { var x = v ? Date.parse(v) : NaN; return Number.isFinite(x) ? new Date(x).toISOString() : ''; }
  function shareTimes() {
    var t = S.trip;
    return { departNow: !!t.departNow, depart: t.departNow ? '' : isoTime(t.depart), returnTrip: !!t.returnTrip, backAuto: backAuto(), backAt: isoTime(t.backAt),
      legDepartures: Array.isArray(t.legDepartures) ? t.legDepartures.slice() : null, windowPlan: t.windowPlan ? JSON.parse(JSON.stringify(t.windowPlan)) : null, allowPast: t.allowPast === true };
  }
  /** The earliest shared moment that has passed (ms), or null. */
  function timesPassed(x) {
    var now = Date.now() - 5 * 6e4, all = [];
    if (!x.departNow && x.depart) all.push(Date.parse(x.depart));
    if (x.returnTrip && !x.backAuto && x.backAt) all.push(Date.parse(x.backAt));
    (x.legDepartures || []).forEach(function (v) { if (Number.isFinite(v)) all.push(v); });
    var w = x.windowPlan && x.windowPlan.enabled && x.windowPlan.windowTimes;
    if (w) ['depart', 'arrival'].forEach(function (k) { if (w[k] && w[k].start) all.push(Date.parse(w[k].start)); });
    all = all.filter(function (v) { return Number.isFinite(v) && v < now; }).sort(function (a, b) { return a - b; });
    return all.length ? all[0] : null;
  }
  async function applySharedTimes(x, stops) {
    if (!x || typeof x !== 'object') return;
    var t = S.trip, local = function (v) { var ms = Date.parse(v); return Number.isFinite(ms) ? localStamp(ms) : ''; };
    t.departNow = !!x.departNow; t.depart = x.departNow ? localNow() : local(x.depart);
    t.returnTrip = !!x.returnTrip || stops.some(function (s) { return s.ret; });
    t.backAuto = t.returnTrip ? !!x.backAuto : true; t.backAt = t.returnTrip && !t.backAuto ? local(x.backAt) : '';
    t.legDepartures = Array.isArray(x.legDepartures) ? x.legDepartures.slice() : null;
    t.windowPlan = x.windowPlan && typeof x.windowPlan === 'object' ? JSON.parse(JSON.stringify(x.windowPlan)) : null;
    if (x.allowPast === true) t.allowPast = true; else delete t.allowPast;
    if (windows && windows.clear) windows.clear();
    var passed = timesPassed(x), past = x.allowPast === true || !!(x.windowPlan && x.windowPlan.allowPast === true);
    LG.info('share', 'Shared trip times', { departNow: t.departNow, roundTrip: t.returnTrip, headBack: !!t.backAt, windows: !!(t.windowPlan && t.windowPlan.enabled), rests: stops.filter(function (s) { return s.rest; }).length, passed: passed != null, allowPast: past });
    if (passed == null || past) return;
    // times that have passed: never applied (or dropped) silently. The same choice Timing offers: Allow dates and times in the past.
    var when = new Date(passed).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    var keep = await A.confirmDel({ always: true, title: 'This trip\u2019s times have passed', body: '<p class="lead small keep">The shared trip starts ' + esc(when) + '. Plan it with those times anyway (Allow dates and times in the past, for a hypothetical trip), or choose new times in Timing.</p>', action: 'Keep past times', no: 'Choose new times', goClass: 'primary' });
    LG.info('share', 'Shared trip times have passed', { kept: !!keep });
    if (keep) { if (t.windowPlan && t.windowPlan.enabled) t.windowPlan.allowPast = true; else t.allowPast = true; }
    else { if (!t.departNow) t.depart = ''; t.backAt = t.returnTrip && !t.backAuto ? '' : t.backAt; t.legDepartures = null; stops.forEach(function (s) { if (s.rest) { s.rest = Object.assign({}, s.rest, { leaveAt: null, pendingTiming: true }); } }); if (t.windowPlan) t.windowPlan.enabled = false; }
  }
  function tripBlock(j) {
    j = j || tripData(); if (!j) return '';
    return TRIP_START + '\n' + JSON.stringify(j) + '\n' + TRIP_END;
  }

  // ---------- cities right after import (free, OpenStreetMap) ----------
  var osmLast = 0;
  async function previewCities(r) {
    if (S.osmPreview === false || !r) return;
    for (var i = 0; i < r.stops.length; i++) {
      var st = r.stops[i];
      if (st.current || st.lat == null || T.fullAddress(st.address) || st.osmPlace) continue;
      var wait = 1100 - (Date.now() - osmLast);              // OpenStreetMap asks for at most 1 lookup per second
      if (wait > 0) await new Promise(function (res) { setTimeout(res, wait); });
      osmLast = Date.now();
      var url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=' + st.lat.toFixed(6) + '&lon=' + st.lng.toFixed(6);
      var res = await call('fetchJson', url);
      if (res.error) { LG.warn('osm', 'City lookup failed', res.error); continue; }
      try {
        var a = (JSON.parse(res.body).address) || {};
        var city = a.city || a.town || a.village || a.hamlet || a.municipality || a.county || '';
        var iso = a['ISO3166-2-lvl4'] || '', state = /^US-/.test(iso) ? iso.slice(3) : (a.state || '');
        var tail = [city, [state, a.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
        if (tail) { st.osmPlace = tail; LG.debug('osm', 'City for stop ' + (i + 1), tail); }
      } catch (e) { LG.warn('osm', 'City lookup unreadable', String(e)); }
      if (route === r) renderStops();
    }
  }

  // ---------- sharing ----------
  function money2(v) { return '$' + v.toFixed(2); }
  // Owner (0.0.626): the shared text (summary + the trip block) was a wall of text. Sharing now sends a small .gasket file
  // (TripFile: a zip with the trip) with the readable summary as the message; an older app (no saveAndShareBytes) still
  // shares the text. Receiving: Android hands the file to window.onSharedFile (below), which asks before opening it.
  async function shareTrip() {
    var lines = tripSummary();
    if (N.saveAndShareBytes && window.TripFile) {
      try {
        var o = route.stops[0], d = route.stops[route.stops.length - 1], name = TripFile.fileName(o.short || o.label, d.short || d.label);
        var bytes = await TripFile.make(tripData(), lines.join('\n'), { app: N.appVersion ? N.appVersion() : '', title: stopLine(o) + ' → ' + stopLine(d) });
        var msg = lines.concat(['', 'To plan this trip in Gasket, open the attached ' + TripFile.EXT + ' file.']).join('\n');
        var res = await call('saveAndShareBytes', name, 'application/octet-stream', TripFile.toBase64(bytes), 'Gasket trip', msg);
        if (res && res.error) throw Error(res.error);
        LG.info('share', 'Shared trip file', { bytes: bytes.length, stops: route.stops.length });
        return;
      } catch (e) { LG.warn('share', 'Trip file share failed; sharing text', String(e && e.message || e)); }
    }
    N.shareText('Gasket trip', lines.concat(['', 'To plan this trip in Gasket, paste this whole message into the trip link box:', tripBlock()]).join('\n'));
    LG.info('share', 'Shared trip summary');
  }
  function tripSummary() {
    var r = result, p = r && r.plan;
    var o = route.stops[0], d = route.stops[route.stops.length - 1];
    var L = ['Gasket trip: ' + stopLine(o) + ' → ' + stopLine(d), Math.round(model.totalMi) + ' mi · ' + fmtDur(model.durationSec) + ' · ' + gradeLabel(r.grade).toLowerCase()];
    var at = function (v) { var ms = Date.parse(v); return Number.isFinite(ms) ? new Date(ms).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }) : ''; }, tm = shareTimes();
    var when = [tm.departNow ? 'Leaving now' : tm.depart ? 'Leaving ' + at(tm.depart) : '', tm.returnTrip && !tm.backAuto && tm.backAt ? 'heading back ' + at(tm.backAt) : ''].filter(Boolean).join(' · ');
    if (tm.windowPlan && tm.windowPlan.enabled) when = 'Planned within time windows';
    if (when) L.push(when);
    if (p && p.ok) {
      p.stops.forEach(function (s, i) {
        L.push((i + 1) + '. ' + s.c.station.name + ' — ' + (s.c.station.address || '') + ' — mile ' + Math.round(s.c.d) + ' — ' + priceText(s.c.price) + '/' + UN() + ' — buy ' + s.buyGal.toFixed(1) + ' ' + UN() + ' (' + money2(s.cost) + ')' + (scoutOpen(s.c.station) ? ' — station layout not reviewed' : ''));
      });
      if (r.top) L.push('Top-up: ' + r.top.c.station.name + ' — ' + priceText(r.top.c.price) + ' — ' + r.top.buyGal.toFixed(1) + ' ' + UN());
      if (r.acc) L.push('Trip cost ' + money2(r.acc.legs[0].cost) + ' · at the pump ' + money2(r.acc.legs[0].spend) + (p.savings > 0.005 ? ' · saves ' + money2(p.savings) + ' vs. easiest stops' : ''));
      var phs = r.acc ? phevCost(r, r.acc.legs[0]) : null;
      if (phs) L.push('Plug-in hybrid: gas ' + money2(phs.c.gas) + ' + electricity ' + money2(phs.c.electricity) + ' · ' + Math.round(phs.sp.evMi) + ' mi on the battery · ' + (phs.c.saved < -.005 ? 'costs ' + money2(-phs.c.saved) + ' more than gas only at ' + money2(phs.c.kwhPrice) + '/kWh (electricity pays below ' + money2(phs.c.breakEven) + '/kWh)' : 'saves ' + money2(Math.max(0, phs.c.saved)) + ' vs. gas only'));
      if (r.acc && r.acc.legs[1]) L.push('Round trip estimate ' + money2(r.acc.legs[0].cost + r.acc.legs[1].cost));
      var ex = exports();
      var big=truckTrip();if(big)L.push('', (big.towing?'Towing: the':'Large vehicle: the')+' Google Maps directions here are for a car. They weren’t checked for the rig’s height, low bridges or '+(truckUI.isBus(Garage.car())?'bus':'truck')+' bans.');
      if(!ex.one.tooMany)L.push('', 'Open in Google Maps: ' + ex.one.url);
      else ex.legs.forEach(function(x){L.push('', 'Leg '+(x.leg+1)+(x.parts>1?' · Part '+(x.part+1)+' of '+x.parts:'')+': '+stopLine(x.from)+' → '+stopLine(x.to),x.url);});
    }
    return L;
  }
  function report() {
    var safeSettings = JSON.parse(JSON.stringify(S));
    ['apiKey', 'nrelKey', 'ocmKey', 'fuelKey', 'hereKey', 'companionToken'].forEach(function (k) { delete safeSettings[k]; }); safeSettings.hasApiKey = !!S.apiKey;
    var r = result;
    var rep = {
      gasketReport: 1, app: N.appVersion ? N.appVersion() : '', time: new Date().toString(), userAgent: navigator.userAgent,
      settings: safeSettings, lookups: { placesThisMonth: N.callsThisMonth(), routesThisMonth: N.routeCallsThisMonth ? N.routeCallsThisMonth() : null },
      link: dbg,
      stops: route && route.stops, routeOptionsFromGoogleMaps: route && route.mapsRoutes, routeIndex: route && route.routeIndex,
      routeRequest: dbg.routeBody, routeOptions: alts.map(function (a, k) { return { k: k, via: a.description, miles: Math.round((a.distanceMeters || 0) / 160.9344) / 10, duration: a.duration, picked: k === altSel }; }),
      route: model ? { miles: Math.round(model.totalMi * 10) / 10, minutes: Math.round(model.durationSec / 60), points: model.pts.length, gallons: Math.round(model.galTo(model.totalMi) * 100) / 100 } : null,
      search: dbg.search,
      candidates: r ? r.cands.map(function (c) {
        return { id: c.id, brand: c.station.brand, name: c.station.name, address: c.station.address, source: c.station.source, mile: Math.round(c.d * 10) / 10,
          offRoute: Math.round(c.offset * 100) / 100, detourMi: Math.round(c.detourMi * 100) / 100, detourMin: Math.round(c.detourMin * 10) / 10, exact: c.detourExact,
          price: c.price, posted: c.calc.base, stale: c.calc.stale };
      }) : null,
      plan: r && r.plan ? { ok: r.plan.ok, reachMi: r.plan.reachMi, tooFar: r.plan.tooFar, refPrice: r.plan.refPrice, totals: r.plan.totals, savings: r.plan.savings,
        stops: (r.plan.stops || []).map(function (s) { return { id: s.c.id, name: s.c.station.name, mile: Math.round(s.c.d * 10) / 10, price: s.c.price, buyGal: s.buyGal, arriveGal: s.arriveGal, departGal: s.departGal, why: s.why }; }),
        notes: r.notes, bufferMi: r.bufMi } : null,
      otherRoutes: r && r.routes ? compareRoutes() : null,
      speed: model && model._lim && model._lim.roads ? { stats: model._lim.stats, offsets: r && r.speedState && r.speedState.offsets, cost: r && r.speedState && r.speedState.cost,
        roads: model._lim.roads.map(function (x) { return { name: x.name, cls: x.cls, from: Math.round(x.from), to: Math.round(x.to), pieces: x.pieces.map(function (p) { return [Math.round(p.from), p.st || '', p.limit, p.src, Math.round(p.googleMph)]; }) }; }),
        instructions: model.segs.filter(function (sg) { return sg.to - sg.from > 0.5; }).slice(0, 200).map(function (sg) { return [Math.round(sg.from * 10) / 10, Math.round((sg.to - sg.from) * 10) / 10, sg.instr]; }) } : null,
      bufferSweep: r && r.sweep ? r.sweep.map(function (x) { return { mi: x.mi, ok: x.ok, net: x.net && Math.round(x.net * 100) / 100, mark: x.mark, stops: x.ok ? x.plan.stops.map(function (s) { return s.c.station.name + ' @' + Math.round(s.c.d); }) : null }; }) : null,
      log: window.FLog ? FLog.entries().slice(-300) : []
    };
    return JSON.stringify(rep, null, 1);
  }
  /** The troubleshooting report: built after the button shows it's working, then saved and shared as a file in the background. */
  async function shareReport(e) {
    var btn = e && e.target && e.target.closest ? e.target.closest('a, button') : null;
    if (btn && btn.dataset.busy) return;
    if (btn) { btn.dataset.busy = 1; btn.dataset.lbl0 = btn.textContent; btn.textContent = 'Preparing the report…'; }
    await paint();
    try {
      var text = report();
      if (text.length > 1500000) text = text.slice(0, 1500000) + '\n…(trimmed)';
      LG.info('share', 'Troubleshooting report shared', { chars: text.length });
      await window.__shareFile('gasket-report-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json', 'application/json', text, 'Gasket troubleshooting report');
    } catch (x) { toastMsg('Couldn\'t make the report: ' + (x.message || x)); }
    if (btn) { delete btn.dataset.busy; btn.textContent = btn.dataset.lbl0; }
  }
  window.__tripReport = report;

  async function openInGoogleMaps(url) {
    var u = url.replace(/^https?:\/\/(maps\.google\.com|google\.com|www\.google\.com)\/maps\//, 'https://www.google.com/maps/');
    if (!/^https:\/\/www\.google\.com\/maps\/dir\//.test(u)) return null;
    var run = gmapsChain.then(function () { return site('gmaps', { url: u }, 40000); });
    gmapsChain = run.catch(function () { });
    return run;
  }
  var gmapsChain = Promise.resolve();
  var parsing = null;      // {text, p, frac}
  function parseBar(f) {
    var el = $('tParsed'); if (!el || !parsing) return;
    parsing.frac = Math.max(parsing.frac || 0, Math.min(1, f));
    var pct = Math.round(parsing.frac * 100), bar = el.querySelector('.parse-load i');
    if (bar) { bar.style.width = pct + '%'; el.querySelector('.parse-load .pct').textContent = pct + '%'; return; }
    el.innerHTML = '<div class="parse-load"><span>Loading…</span><span class="pbar"><i style="width:' + pct + '%"></i></span><span class="pct">' + pct + '%</span></div>';
  }
  /** Creep the bar toward `to` while waiting on something that reports no progress (the hidden Google Maps page). */
  function creep(from, to, sec) {
    var t0 = Date.now(), id = setInterval(function () {
      if (!parsing) return clearInterval(id);
      var x = (Date.now() - t0) / 1000 / sec; parseBar(from + (to - from) * (1 - Math.exp(-3 * x)));
    }, 250);
    return function () { clearInterval(id); };
  }
  function stopLine(s) {
    if (s.current) return 'Your location';
    if(s.rest)return s.rest.site&&s.rest.site.name||s.short||s.label||'Rest stop';
    if (!T.fullAddress(s.address) && s.osmPlace) return (s.address || s.label) + ', ' + s.osmPlace;
    return s.address || s.label;
  }
  function renderStops() {
    var el = $('tParsed'); if (!el || parsing) return;
    if (!route) { el.innerHTML = ''; return; }
    var r = route;
    if (syncReturn(r) && model) { model = null; renderInfo(); }
    var h = numList(r.stops, function (s, i) {
      var x = '';
      if (s.err) x += '<div class="msg err">' + esc(s.err) + '</div>';
      if (s.choices) {
        x += '<div class="pick"><div class="pick-h">Which one?</div>' + s.choices.map(function (c, k) {
          return '<button data-stop="' + i + '" data-choice="' + k + '">' + esc(c.formattedAddress) + (c.displayName && c.displayName.text && !norm(c.displayName.text).split(' ').every(function (w) { return norm(c.formattedAddress).split(' ').indexOf(w) >= 0; }) ? '<small>' + esc(c.displayName.text) + '</small>' : '') + '</button>';
        }).join('') + '</div>';
      }
      return x;
    });
    if (r.mode && r.mode !== 'drive') h += '<div class="msg err">This link is for ' + esc(r.mode) + ' directions; fuel stops will use driving directions.</div>';
    // route options are picked after Get routes (one picker, with Google's own routes) — none before it
    var withPts = false;
    if (withPts && !model) {
      var selK = r.routeIndex != null ? Math.min(r.routeIndex, r.mapsRoutes.length - 1) : 0;
      h += '<div class="maps-opts"><div class="sub-h">Pick a route</div><div class="rmap" id="tOptMap"></div>' +
        '<div class="opt-sel">via <b>' + esc(r.mapsRoutes[selK].via) + '</b> · ' + Math.round(r.mapsRoutes[selK].miles || 0).toLocaleString() + ' mi · ' + fmtDur((r.mapsRoutes[selK].minutes || 0) * 60) + '</div></div>';
    }
    if (r.note) h += '<div class="msg err">' + esc(r.note) + '</div>';
    el.innerHTML = h;
    if ($('tOptMap')) optionsMap($('tOptMap'), r.mapsRoutes.map(function (m) {
      return { pts: m.pts, time: fmtDur((m.minutes || 0) * 60), miles: Math.round(m.miles || 0).toLocaleString() + ' mi' };
    }), r.routeIndex != null ? Math.min(r.routeIndex, r.mapsRoutes.length - 1) : 0, function (k) { r.routeIndex = k; LG.info('route', 'Picked route option ' + (k + 1) + ' on the map', r.mapsRoutes[k].via); renderStops(); });
    el.querySelectorAll('[data-choice]').forEach(function (b) {
      b.onclick = function () {
        var st = r.stops[+b.dataset.stop], c = st.choices[+b.dataset.choice];
        setPlace(st, c); st.choices = null; model = null; renderStops(); renderInfo(); autoRoutes();
      };
    });
  }
  /** The trip's places as a numbered list (1, 2, 3 …); extra(stop, i) adds anything under a place (an error, a "which one?"). */
  function numList(stops, extra) {
    return '<ol class="nlist">' + stops.map(function (st, i) {
      return '<li'+(st.rest?' class="route-rest"':'')+' data-route-stop="'+i+'"><span class="nn">' + (st.rest?TripStops.restTag(stops.map(function(p){return !!p.rest;}),i):TripStops.number({stops:stops},i)) + '</span><div class="nl-a">' + esc(stopLine(st)) + (extra ? extra(st, i) : '') + '</div></li>';
    }).join('') + '</ol>';
  }
  function pickedRoute(r) {
    if (!r || !r.mapsRoutes || !r.mapsRoutes.length) return null;
    return r.mapsRoutes[Math.min(r.routeIndex || 0, r.mapsRoutes.length - 1)];
  }
  function words(x) { return norm(String(x || '').replace(/^via\s+/i, '')).split(' ').filter(Boolean); }
  /** Which of Google's route options is the one you picked in Maps: same "via" roads, about the same length. */
  function matchRoute(list, picked) {
    var best = -1, bestScore = -1;
    var pw = words(picked.via);
    list.forEach(function (a, k) {
      var aw = words(a.description), common = pw.filter(function (w) { return aw.indexOf(w) >= 0; }).length;
      var name = pw.length + aw.length ? 2 * common / (pw.length + aw.length) : 0;
      var mi = (a.distanceMeters || 0) / 1609.344;
      var len = picked.miles ? Math.max(0, 1 - Math.abs(mi - picked.miles) / Math.max(1, picked.miles * 0.06)) : 0;
      var sc = name * 2 + len;
      if (sc > bestScore) { bestScore = sc; best = k; }
    });
    return { index: best, sure: bestScore >= 2.2 };
  }
  function setPlace(st, c) {
    st.placeId = c.id; st.address = c.formattedAddress; st.label = c.formattedAddress; st.short = T.shortLabel(c.formattedAddress);
    st.lat = c.location.latitude; st.lng = c.location.longitude; st.err = null;
  }
  function norm(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  /** Does Google's top answer clearly match what was written (same ZIP, or same city/state)? */
  function clearMatch(query, results) {
    if (results.length === 1) return true;
    var zip = /\b(\d{5})\b/.exec(query);
    if (zip) { var z = results.filter(function (c) { return c.formattedAddress.indexOf(zip[1]) >= 0; }); return z.length === 1 && z[0] === results[0]; }
    var parts = query.split(',').map(norm).filter(Boolean);
    if (parts.length < 2) return false;                         // "100 Main St" alone is ambiguous
    var tail = parts.slice(1).join(' ');
    var hits = results.filter(function (c) { return norm(c.formattedAddress).indexOf(tail) >= 0 || tail.split(' ').every(function (w) { return norm(c.formattedAddress).split(' ').indexOf(w) >= 0; }); });
    return hits.length === 1 && hits[0] === results[0];
  }
  /** A stop whose exact spot we know but whose name is just a street ("500 Woodlane St"): ask Google for the place
   *  at that spot (tight 300 m circle) to get its full address. The link's coordinates are always kept. */
  /** Google place lookup, saved for a month (an address doesn't move). */
  async function findPlace(q, lat, lng, bias, radius) {
    var key = [q, (+lat).toFixed(4), (+lng).toFixed(4), bias ? 1 : 0, radius].join('|'), o = A.KV.get('find', key, 30 * 24 * 3600e3);
    if (o) return o.v;
    var res = await call('placesFind', S.apiKey, q, lat, lng, bias, radius);
    if (!res.error) A.KV.put('find', key, res);
    return res;
  }
  async function completeAddress(st) {
    try {
      var res = await findPlace(st.address, st.lat, st.lng, true, 300);
      if (res.error) return;
      var list = (JSON.parse(res.body).places || []).filter(function (c) { return c.location && c.formattedAddress; });
      var best = null, bestD = 0.25;
      list.forEach(function (c) {
        var d = T.hav({ lat: st.lat, lng: st.lng }, { lat: c.location.latitude, lng: c.location.longitude });
        if (d < bestD) { bestD = d; best = c; }
      });
      if (best) {
        var lat = st.lat, lng = st.lng;
        setPlace(st, best); st.lat = lat; st.lng = lng; st.fromLink = true;
        LG.debug('address', 'Full address near the link\'s spot', best.formattedAddress);
      } else LG.warn('address', 'No Google place within 0.25 mi of ' + st.address);
    } catch (e) { /* keep the exact spot; the street name stays as the label */ }
  }
  /** Look up every stop that has only text (typed, or a link without exact coordinates). Returns false if you need to pick. */
  async function resolveStops(r, onProg, quiet) {
    if(!S.apiKey)return true; // Maps' ordinary directions page resolves typed addresses without Places calls
    var me = A.me(), need = false, done = 0, n = r.stops.length;
    var tick = function () { done++; if (onProg) onProg(done / n); };
    // stops with an exact spot: fill in the full address, all at once
    await Promise.all(r.stops.map(function (st) {
      if (st.current || st.rest || st.lat == null) return Promise.resolve();
      return (!st.placeId && !T.fullAddress(st.address) && st.address && S.apiKey ? completeAddress(st) : Promise.resolve()).then(tick);
    }));
    // text-only stops: look each one up near the stop before it (also all at once)
    await Promise.all(r.stops.map(async function (st, i) {
      if (st.current || st.lat != null) return;
      if (st.choices) { need = true; return; }
      var prev = null;
      for (var k = i - 1; k >= 0 && !prev; k--) if (r.stops[k].lat != null) prev = { lat: r.stops[k].lat, lng: r.stops[k].lng };
      var near = prev || (me ? { lat: me.lat, lng: me.lng } : null);
      var res = await findPlace(st.address, near ? near.lat : 0, near ? near.lng : 0, !!near, 50000);
      tick();
      if (res.error) { st.err = res.error; need = true; return; }
      var list = (JSON.parse(res.body).places || []).filter(function (c) { return c.location && c.formattedAddress; });
      if (!list.length) { st.err = 'Google couldn\'t find this address. Add the city and state.'; need = true; return; }
      if (clearMatch(st.address, list)) { setPlace(st, list[0]); LG.debug('address', 'Found ' + st.address); }
      else { st.choices = list.slice(0, 5); need = true; LG.info('address', 'Several matches for “' + st.address + '”', list.map(function (c) { return c.formattedAddress; })); }
    }));
    if (!quiet) renderStops();
    return !need;
  }

  function typedRoute() {
    var from = $('tFrom').value.trim(), to = $('tTo').value.trim();
    if (!to) return null;
    if (!from) return null;
    var mk = function (t) { return { address: t, label: t, short: T.shortLabel(t) }; };
    var via = viaList().filter(Boolean).map(mk);      // stops in between, in order (each its own leg, like a link's)
    return { stops: [isHere(from) ? { current: true, label: 'Your location' } : mk(from)].concat(via, [mk(to)]), avoid: {}, mode: 'drive', typed: true };
  }
  // ---------- stops in between, for typed addresses ----------
  var MAX_VIA = 8;
  function viaList() { var ins = document.querySelectorAll('#tVia .via-in'); return ins.length ? Array.prototype.map.call(ins, function (e) { return e.value.trim(); }) : (S.trip.via || []).slice(); }
  function viaHtml() {
    var v = S.trip.via || [];
    return v.map(function (x, i) {
      return '<div class="field col via-row"><div class="lbl">Stop ' + (i + 1) + '</div><span class="in-btn"><input type="text" class="via-in" data-via="' + i + '" placeholder="Address or place" value="' + esc(x) + '">' +
        '<button type="button" class="via-x" data-via-x="' + i + '" aria-label="Remove stop ' + (i + 1) + '">✕</button></span></div>';
    }).join('') + (v.length < MAX_VIA ? '<button type="button" class="btn tonal sm via-add" id="tViaAdd">+ Add a stop</button>' : '');
  }
  /** A stop added, removed or retyped: the route is looked up again (once you've left the box). */
  function viaChanged() { route = null; model = null; replay = null; result = null; autoRoute = true; renderInfo(); renderStops(); }
  function bindVia() {
    var box = $('tVia'); if (!box) return;
    box.querySelectorAll('.via-in').forEach(function (inp) {
      inp.addEventListener('input', function () { S.trip.via = viaList(); A.save(); viaChanged(); });
      inp.addEventListener('change', function () { autoRoutes(); });
    });
    box.querySelectorAll('[data-via-x]').forEach(function (b) {
      b.onclick = function () { var v = viaList(); v.splice(+b.dataset.viaX, 1); S.trip.via = v; A.save(); box.innerHTML = viaHtml(); bindVia(); viaChanged(); autoRoutes(); };
    });
    if ($('tViaAdd')) $('tViaAdd').onclick = function () {
      var v = viaList(); v.push(''); S.trip.via = v; box.innerHTML = viaHtml(); bindVia();
      var ins = box.querySelectorAll('.via-in'); if (ins.length) ins[ins.length - 1].focus();
    };
  }
  function wp(s) {
    if (s.current) {
      var me = A.me();
      if (!me) throw new Error('Your location isn\'t known yet. Turn on location, or type a starting point.');
      return { location: { latLng: { latitude: me.lat, longitude: me.lng } } };
    }
    // the exact spot from your Google Maps link wins; a place ID is used for stops you typed or picked
    if (s.fromLink && s.lat != null) return { location: { latLng: { latitude: s.lat, longitude: s.lng } } };
    if (s.placeId) return { placeId: s.placeId };
    if (s.lat != null) return { location: { latLng: { latitude: s.lat, longitude: s.lng } } };
    return { address: s.address };
  }

  // ---------- trips with stops in between ----------
  // Google Maps (and the Routes API) only offer route options for a trip from A to B. So with stops in between, each
  // leg is routed on its own — with all of its options — and the picks are joined into one trip for the fuel plan.
  /** Ends where it started (a round trip planned as legs): the "drive back" estimate would count the way home twice. */
  function loopTrip(r) {
    r = r || route;
    var a = r && r.stops[0], b = r && r.stops[r.stops.length - 1];
    if (!a || !b || a === b) return false;
    if (a.current || b.current) return !!(a.current && b.current);
    return a.lat != null && b.lat != null && T.hav(a, b) < 0.5;
  }
  /** Remembers a way back that ends somewhere other than this trip's start, so changing the places can't lose it. */
  function rememberReturn(r) {
    var a = r && r.stops && r.stops[0], b = a && r.stops[r.stops.length - 1];
    if (!b || !b.ret || a.current || a.lat == null || b.lat == null || T.hav(a, b) < 0.5) { delete S.trip.returnTo; return; }
    var home = {}; ['address', 'label', 'short', 'lat', 'lng', 'placeId', 'fromLink', 'timeZone'].forEach(function (k) { if (b[k] !== undefined) home[k] = b[k]; }); S.trip.returnTo = home;
  }
  /**
   * The "Round trip" switch: adds the way back to the start as a last stop (marked ret), or takes it off. Not added when
   * the trip already ends where it starts. Returns true when the stops changed.
   */
  function syncReturn(r) {
    if (!r || !r.stops || r.stops.length < 2) return false;
    var home = S.trip.returnTrip && S.trip.returnTo;   // a trip made from a stop: back to where you first started, not to this start
    if (home) {
      var end = r.stops[r.stops.length - 1]; if (end.ret && r.stops.filter(function (x) { return x.ret; }).length === 1) return false;
      r.stops = r.stops.filter(function (x) { return !x.ret; }).concat(Object.assign({}, home, { ret: true, choices: null })); return true;
    }
    // a way back that's already there stays as it is (a saved trip's; "your location" moves a little every time
    // you look, and that's no reason to throw its routes away)
    // (is it a loop without the way back? the way back itself always ends where it started)
    if (S.trip.returnTrip && !loopTrip({ stops: r.stops.filter(function (x) { return !x.ret; }) }) && r.stops.filter(function (x) { return x.ret; }).length === 1 && r.stops[r.stops.length - 1].ret) return false;
    var before = JSON.stringify(r.stops.filter(function (x) { return x.ret; }));
    r.stops = r.stops.filter(function (x) { return !x.ret; });
    if (S.trip.returnTrip && r.stops.length >= 2 && !loopTrip(r)) {
      var a = r.stops[0], back = Object.assign({}, a, { ret: true, choices: null });
      if (a.current) {
        var me = A.me();
        if (me) back = { ret: true, lat: me.lat, lng: me.lng, fromLink: true, address: me.lat.toFixed(6) + ',' + me.lng.toFixed(6), label: 'Your location', short: 'Your location' };
      }
      r.stops.push(back);
    }
    return JSON.stringify(r.stops.filter(function (x) { return x.ret; })) !== before;
  }
  function multiLeg(r) { return !!(r && r.stops && r.stops.length > 2); }
  /** "North Little Rock → Dallas" as pieces that wrap as a whole: "North Little Rock →" then "Dallas" on the next line if it doesn't fit. */
  function arrowHtml(text) {
    var parts = String(text).split(' → ');
    return '<span class="arws">' + parts.map(function (x, i) { return '<span class="arw">' + esc(x) + (i < parts.length - 1 ? ' →' : '') + '</span>'; }).join(' ') + '</span>';
  }
  function legName(r, i) { var g=TripStops.group(r,i);if(!g)return stopName(r.stops[i])+' → '+stopName(r.stops[i+1]);return stopName(r.stops[g.start])+' → '+stopName(r.stops[g.end])+(g.from!==g.to?' · '+(r.stops[i+1].rest?'to rest: '+stopName(r.stops[i+1]):r.stops[i].rest?'from rest: '+stopName(r.stops[i]):''):''); }
  function legBody(a, b) {
    var avoid = S.trip.avoid;
    return Object.assign({ origin: wp(a), destination: wp(b), travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE', polylineQuality: 'HIGH_QUALITY', units: 'IMPERIAL',
      computeAlternativeRoutes: true, routeModifiers: { avoidTolls: !!avoid.tolls, avoidHighways: !!avoid.highways, avoidFerries: !!avoid.ferries } }, tollPricing() ? { extraComputations: ['TOLLS'] } : {});
  }
  function legKey(r, i) { return [r.stops[i], r.stops[i + 1]].map(function (st) { return st.current ? 'here' : st.lat != null ? st.lat.toFixed(4) + ',' + st.lng.toFixed(4) : st.address; }).join('>') + '|' + JSON.stringify(S.trip.avoid) + (tollPricing() ? '|tolls' : '') + (truckWant() ? '|truck ' + truckWant().sig : ''); }
  // A leg to or from an added rest stop keeps one road unless the trip opts in to comparing others there.
  function restLegSolo(r, i) { return !S.trip.restRoutes && !!(r && r.stops && (TripStops.isRest(r.stops[i]) || TripStops.isRest(r.stops[i + 1]))); }
  function trimRestLegs(r) { var changed = false; if (r && r.legs) r.legs.forEach(function (L, i) { if (L && L.alts && L.alts.length > 1 && restLegSolo(r, i)) { L.alts = [L.alts[L.sel || 0] || L.alts[0]]; L.sel = 0; changed = true; } }); return changed; }
  async function routeLeg(r, i) {
    var prev = r.legs && r.legs[i];
    if (prev && prev.key && prev.key !== legKey(r, i)) prev = null;
    if (restLegSolo(r, i) && prev && prev.alts && prev.alts.length) return { key: prev.key, alts: [prev.alts[prev.sel || 0] || prev.alts[0]], sel: 0, mapsRoutes: prev.mapsRoutes || null };
    var solo = restLegSolo(r, i), want0 = prev && prev.alts && prev.alts[prev.sel] && prev.alts[prev.sel].description;
    var only = function (list) { if (!solo || list.length < 2) return list; var k = want0 ? list.findIndex(function (a) { return a.description === want0; }) : -1; return [list[k >= 0 ? k : 0]]; };
    var sub = { stops: [r.stops[i], r.stops[i + 1]], avoid: r.avoid, mapsRoutes: prev && prev.mapsRoutes || null };
    if(truckWant()){var ta=only(await truckAlts(sub,i)),was=want0?ta.findIndex(function(a){return a.description===want0;}):0;return {key:legKey(r,i),alts:ta,sel:Math.max(0,was),mapsRoutes:null};}
    if(!S.apiKey){var wa=solo?only(await websiteRoutes(sub)):await withTollFree(sub,await websiteRoutes(sub));return {key:legKey(r,i),alts:wa,sel:Math.min(prev&&prev.sel||0,wa.length-1),mapsRoutes:sub.mapsRoutes};}
    var body = legBody(sub.stops[0], sub.stops[1]);
    var res = await routesCall(body);
    if (res.error) throw new Error('Leg ' + (i + 1) + ' (' + legName(r, i) + '): ' + res.error);
    var j = JSON.parse(res.body);
    if (!j.routes || !j.routes.length) throw new Error('Google found no driving route for leg ' + (i + 1) + ' (' + legName(r, i) + ').');
    var cx = { alts: j.routes };
    if (solo) cx.alts = only(cx.alts);
    else { await allMapsRoutes(sub, body, cx); cx.alts = await withTollFree(sub, cx.alts, body); }
    // same pick as before when this leg was routed already
    var sel = 0, want = prev && prev.alts && prev.alts[prev.sel] && prev.alts[prev.sel].description;
    if (want) cx.alts.forEach(function (a, k) { if (a.description === want) sel = k; });
    // the way out of a Google Maps link made into a round trip: start on the route option picked in Maps
    else if (i === 0 && r.mapsRoutes && r.routeIndex != null && r.stops.filter(function (x) { return !x.ret; }).length === 2) sel = Math.max(0, matchRoute(cx.alts, r.mapsRoutes[Math.min(r.routeIndex, r.mapsRoutes.length - 1)]).index);
    return { key: legKey(r, i), alts: cx.alts, sel: sel, mapsRoutes: sub.mapsRoutes };
  }
  /** Prefetch each leg's route options from Google Maps while you look over the trip (free; saved for 2 hours). */
  function scanLegs(r) {
    if (!multiLeg(r) || truckWant()) return;
    r.stops.slice(0, -1).forEach(function (_, i) {
      var sub = { stops: [r.stops[i], r.stops[i + 1]] };
      if (sub.stops.some(function (s) { return s.current || s.lat == null; })) return;
      mapsOptions(sub).then(function (mr) { r.legs = r.legs || []; r.legs[i] = Object.assign(r.legs[i] || {}, { key: legKey(r, i), mapsRoutes: mr }); }).catch(function () { });
    });
  }
  /** The trip as picked (alts[0]) plus each single-leg swap, closest in time first (those are what "other routes" checks). */
  function rebuildAlts() {
    trimRestLegs(route);
    var cur = route.legs.map(function (L) { return L.sel; });
    var combo = function (sel, desc, leg) {
      var o = { _sel: sel, description: desc, distanceMeters: 0, duration: '0s' }, sec = 0, built = null;
      route.legs.forEach(function (L, i) { var a = L.alts[sel[i]]; o.distanceMeters += a.distanceMeters || 0; sec += parseFloat(String(a.duration || '0')); });
      o.duration = Math.round(sec) + 's';
      if (leg != null) o._leg = leg;
      var get = function () { return built || (built = T.joinRoutes(route.legs.map(function (L, i) { return L.alts[sel[i]]; }))); };
      var truck = T.joinTruck(route.legs.map(function (L, i) { return L.alts[sel[i]]; })); if (truck) o.truck = truck;
      Object.defineProperty(o, 'polyline', { get: function () { return get().polyline; }, enumerable: true });
      Object.defineProperty(o, 'legs', { get: function () { return get().legs; }, enumerable: true });
      return o;
    };
    var main = combo(cur, route.legs.map(function (L) { return L.alts[L.sel].description || ''; }).filter(Boolean).join(' / '));
    var others = [];
    route.legs.forEach(function (L, i) {
      L.alts.forEach(function (a, k) {
        if (k === L.sel) return;
        var s2 = cur.slice(); s2[i] = k;
        others.push(combo(s2, (a.description || 'route ' + (k + 1)) + ' on leg ' + (i + 1), i));
      });
    });
    var t0 = parseFloat(main.duration);
    others.sort(function (x, y) { return Math.abs(parseFloat(x.duration) - t0) - Math.abs(parseFloat(y.duration) - t0); });
    alts = [main].concat(others); altSel = 0; altSure = true;
  }
  async function pickLeg(i, k) {
    var L = route.legs[i]; if (!L || k === L.sel || picking || busy) return;
    routeReview=null;choiceComplete=false;choicePool=null;
    L.sel = k;
    document.querySelectorAll('#tRouteInfo [data-leg="' + i + '"]').forEach(function (b) { b.classList.toggle('on', +b.dataset.lk === k); });
    var rm = rmaps['tRmap' + i], ld = rm && rm._setSel ? (rm._setSel(k), A.loader(rm.getContainer(), 'Joining the legs')) : null;
    picking = true;
    await paint();
    try { rebuildAlts(); rawRoute = alts[0]; model = buildModel(rawRoute, carModel()); ensureLimits(model); result = null; } finally { picking = false; if (ld) ld.done(); }
    LG.info('route', 'Leg ' + (i + 1) + ': picked via ' + (L.alts[k].description || k));
    rememberSel();
    renderInfo(true);
  }

  // ---------- step 1: route ----------
  var routeError = '';   // why the last route failed
  async function go(quiet) {   // quiet: the caller says what went wrong
    if (busy) return;
    routeError = '';
    collect();
    if (model) return;
    routeReview=null;choiceComplete=false;choicePool=null;
    truckFail = null; busy = true; routing = true; prog(0.03, 'Reading the link');
    LG.info('route', 'Get route pressed', { miles: S.trip.milesLeft, buffer: S.trip.bufferMi, car: Garage.car() });
    try {
      if (parsing) prog(0.05, 'Reading the link');
      var r = srcOf() === 'typed' ? (route || typedRoute())
        : (parsing ? await parsing.p : route) || (S.trip.link && !route ? await readLink() : null) || route;
      if (!r) throw new Error(srcOf() === 'typed' ? 'Enter where you\'re starting and where you\'re going.' : 'Paste a Google Maps directions link.');
      route = r;
      prog(0.15, 'Checking addresses');
      if (!(await resolveStops(r, function (f) { prog(0.15 + f * 0.4, 'Checking addresses'); }))) {
        LG.warn('route', 'Waiting for you to pick addresses', r.stops.map(function (x) { return x.address; }));
        busy = false; renderInfo();
        throw new Error('Pick the right address for each stop marked “Which one?”.');
      }
      syncReturn(r);
      // the same places as a trip you saved (even from another link): its routes and stations, no lookups
      var mt = !freshRoutes && similarTrip(r);
      if (mt) {
        var v = mt.v;
        if (!r.mapsRoutes && v.route.mapsRoutes) r.mapsRoutes = v.route.mapsRoutes;
        if (multiLeg(r)) {
          if (v.route.legs && v.route.legs.length === r.stops.length - 1 && v.route.legs.every(function (L) { return L.alts && L.alts.length; })) {
            r.legs = v.route.legs.map(function (L, i) { return { key: legKey(r, i), alts: L.alts, sel: Math.min(L.sel || 0, L.alts.length - 1), mapsRoutes: null }; });
            rebuildAlts();
          } else mt = null;
        } else {
          alts = v.alts; altSure = false;
          var picked0 = pickedRoute(r);
          if (picked0 && alts.length > 1) { var m0 = matchRoute(alts, picked0); altSel = m0.index; altSure = m0.sure; }
          else altSel = r.routeIndex != null && r.routeIndex < alts.length ? r.routeIndex : Math.min(v.altSel || 0, alts.length - 1);
        }
        // a trip saved before tolls were compared (or with the switch off): its options get their toll-free ones now
        if (mt && tollPair()) { prog(0.7, 'Getting the toll-free routes'); await tollFreeForSaved(); }
        if (mt) {
          prog(0.9, 'Reading your saved trip');
          await paint();
          r.reused = mt.t; // Reuse station/route data, never the saved trip's consent identity.
          rawRoute = alts[altSel]; model = buildModel(rawRoute, carModel()); ensureLimits(model);
          replay = { id: mt.id, t: mt.t, stations: v.stations, alts: v.alts, partial: true };
          LG.info('history', 'Same places as a saved trip — using its routes (no lookups)', { id: mt.id, saved: new Date(mt.t).toISOString(), options: alts.map(function (a) { return a.description; }), picked: altSel });
        }
      }
      if (model) { /* reused */ } else if (multiLeg(r)) {
        // a stop in between: Google only offers route options trip by trip, so route each leg on its own and join them
        var nL = r.stops.length - 1, doneL = 0;
        prog(0.6, 'Routing each leg (0 of ' + nL + ')');
        var legs = await Promise.all(r.stops.slice(0, -1).map(function (_, i) {
          return routeLeg(r, i).then(function (x) { doneL++; prog(0.6 + 0.3 * doneL / nL, 'Routing each leg (' + doneL + ' of ' + nL + ')'); return x; });
        }));
        if(route!==r)throw Error('Route changed while loading. Get the updated route again.');
        r.legs = legs;
        rebuildAlts();
        rawRoute = alts[0];
        model = buildModel(rawRoute, carModel());
        ensureLimits(model);
        LG.info('route', 'Route ready (' + nL + ' legs, each routed on its own)', { legs: legs.map(function (L) { return { options: L.alts.map(function (a) { return a.description; }), picked: L.sel }; }), miles: Math.round(model.totalMi) });
      } else {
        prog(0.6, truckWant()?busSay('Asking your Umbrel for truck routes'):'Asking Google for the route');
        if(truckWant()){
          alts=await truckAlts({stops:[r.stops[0],r.stops[r.stops.length-1]],avoid:r.avoid},0);if(route!==r)throw Error('Route changed while loading. Get the updated route again.');altSel=0;altSure=false;
          rawRoute=alts[0];model=buildModel(rawRoute,carModel());ensureLimits(model);
        }else if(!S.apiKey){
          alts=await withTollFree(r,await websiteRoutes(r));altSel=r.routeIndex==null?0:alts.findIndex(function(a){return a.websiteOptionIndex===r.routeIndex;});altSure=false;
          if(altSel<0)throw new Error('The selected website route has no usable geometry. Choose another route, retry, or add the recommended API key.');
          rawRoute=alts[altSel];model=buildModel(rawRoute,carModel());ensureLimits(model);
        }else{
        var avoid = S.trip.avoid;
        var body = {
          origin: wp(r.stops[0]), destination: wp(r.stops[r.stops.length - 1]),
          intermediates: r.stops.slice(1, -1).map(wp), travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE',
          polylineQuality: 'HIGH_QUALITY', units: 'IMPERIAL',
          routeModifiers: { avoidTolls: !!avoid.tolls, avoidHighways: !!avoid.highways, avoidFerries: !!avoid.ferries }
        };
        if (body.intermediates.length > 10) throw new Error('Google routes allow up to 10 stops in between.');
        if (!body.intermediates.length) body.computeAlternativeRoutes = true;   // so you can pick the same one as in Google Maps
        if (tollPricing()) body.extraComputations = ['TOLLS'];
        dbg.routeBody = body;
        LG.debug('route', 'Routes request', body);
        var res = await routesCall(body);
        if (res.error) { LG.error('route', 'Routes failed', res.error); throw new Error(res.error); }
        prog(0.9, 'Reading the route');
        LG.trace('route', 'Routes answer', res.body);
        var j = JSON.parse(res.body);
        if (!j.routes || !j.routes.length) throw new Error('Google found no driving route for that trip.');
        alts = j.routes;
        if (!body.intermediates.length) await allMapsRoutes(r, body);
        alts = await withTollFree(r, alts, body);
        var picked = pickedRoute(r);
        altSure = false;
        if (picked && alts.length > 1) { var mt = matchRoute(alts, picked); altSel = mt.index; altSure = mt.sure; }
        else altSel = r.routeIndex != null && r.routeIndex < alts.length ? r.routeIndex : 0;
        rawRoute = alts[altSel];
        model = buildModel(rawRoute, carModel());
        ensureLimits(model);
        LG.info('route', 'Route ready', { options: alts.map(function (a) { return a.description; }), picked: altSel, sure: altSure, miles: Math.round(model.totalMi) });
        }
      }
    } catch (e) {
      LG.error('route', e.message || String(e)); routeError = e.message || String(e);
      if (e.truck) truckFail = e.truck; else if (!quiet) toastMsg(e.message || String(e));   // the Roads card says it, with what you can do
    }
    truckAt = null; busy = false; routing = false; freshRoutes = false;
    progEnd();
    renderInfo();
    if (model) hzPreload();
  }
  // Traffic energy (experimental, S.trafficEnergy): engine facts for idle / restart fuel in congestion (Traffic.overlay).
  // A/C share comes from this season's climate preset (on = half load: a fill-in); start-stop isn't known yet (off).
  function engineFacts(c){if(!window.IdleFuel)return null;var info=c.info||{},kd=Garage.carModel(c).kind;if(kd==='ev'||kd==='h2')return {kind:kd};
    var e=IdleFuel.fromText(info.engine,{kind:kd,hybrid:/hybrid/i.test(String(c.power||c.type||''))&&!/plug/i.test(String(c.power||'')),fuel:c.grade==='diesel'||/diesel/i.test(String(c.epa&&c.epa.fuel||''))?'diesel':'gas'}),pre=window.Climate&&Climate.current?Climate.current(c):null;e.acFrac=pre&&pre.ac==='on'?.5:0;e.defrost=!!(pre&&(pre.frontDef||pre.flow==='defrost'));e.startStop=(info.features||[]).indexOf('Start-stop')>=0;return e;}
  // ---------- plug-in hybrids (phevtrip.js, TODO 3, 0.0.647) ----------
  // The fuel plan is the gas tank alone, as if the battery were empty, at the car's charge-sustaining mpg (owner's
  // rule: electric miles lower the cost, never stretch the gap between stops). The battery split, cost and Hold tip
  // are worked out on the finished plan and never feed back into it.
  function phevCfg(){return window.PhevTrip&&window.Garage&&Garage.car?PhevTrip.cfg(Garage.car()):null;}
  function phevKey(p){var k=String(p&&(p.address||p.label)||'').trim().toLowerCase();return k||(p&&p.lat!=null?(+p.lat).toFixed(4)+','+(+p.lng).toFixed(4):'?');}
  function phevPlugStops(){var st=route&&route.stops||[];return st.map(function(p,i){return {p:p,i:i};}).filter(function(x){return x.i>0&&x.i<st.length-1;});}
  function phevCardHtml(t){var c=phevCfg();if(!c)return '';var s=t.phevStart==='part'||t.phevStart==='empty'?t.phevStart:'full',plugs=t.phevPlugs||{},rows=phevPlugStops(),pct=Number.isFinite(+t.phevStartPct)&&t.phevStartPct!==''&&t.phevStartPct!=null?+t.phevStartPct:50;
    return '<div class="card trip-phev" id="tPhev"><h3>Plug-in hybrid '+A.qBtn('Your car drives on the battery first, then as a hybrid. Gasket plans fuel stops on the gas tank alone, as if the battery were empty, so a cold morning or a battery you forgot to charge never strands you. Battery miles only lower the cost. You can charge only where you stay: no charging stops along the way.')+'</h3>'+
      '<div class="sub-h">Battery when you leave</div><div class="seg2 seg3" id="tPhevStart">'+[['full','Full'],['part','Part'],['empty','Empty']].map(function(x){return '<button type="button" data-ps="'+x[0]+'" class="'+(s===x[0]?'on':'')+'">'+x[1]+'</button>';}).join('')+'</div>'+
      '<p class="phev-miles" id="tPhevStartNote">'+(s==='full'?'Charged overnight.':s==='empty'?'Hybrid from the start.':'Set how full it is.')+' About '+Math.round(PhevTrip.range(c,65,null,Garage.car()))+' mi on the battery at 65 mph in mild weather'+(c.evRangeMi?' (EPA '+Math.round(c.evRangeMi)+' mi)':'')+'.</p>'+
      '<div class="grid2'+(s==='part'?'':' hidden')+'" id="tPhevPctBox">'+num('tPhevPct','Battery (%)',pct,1,'',0,100)+'<span></span></div>'+
      '<div class="sub-h">Can plug in here</div>'+
      (rows.length?rows.map(function(x){var k=phevKey(x.p);return '<div class="field" data-plug-row><div class="lbl">'+esc(stopLine(x.p))+'<small>'+(x.p.rest||x.p.stopRole==='rest'?'Rest stop':'Destination')+' · a full charge takes about '+fmtDur(c.charge240h*3600)+' on 240 V</small></div><label class="switch"><input type="checkbox" data-plug="'+esc(k)+'" aria-label="Can plug in at '+esc(stopLine(x.p))+'"'+(plugs[k]===true?' checked':'')+'><span></span></label></div>';}).join(''):'<p class="lead small" id="tPhevNoStops">Add a destination or an overnight rest to say where you can plug in.</p>')+
      '</div>';}
  function bindPhev(){var card=$('tPhev');if(!card)return;
    card.querySelectorAll('[data-ps]').forEach(function(b){b.onclick=function(){card.querySelectorAll('[data-ps]').forEach(function(x){x.classList.toggle('on',x===b);});S.trip.phevStart=b.dataset.ps;show($('tPhevPctBox'),b.dataset.ps==='part');var n=$('tPhevStartNote');if(n)n.firstChild&&(n.textContent=n.textContent.replace(/^[^.]*\./,b.dataset.ps==='full'?'Charged overnight.':b.dataset.ps==='empty'?'Hybrid from the start.':'Set how full it is.'));A.save();};});
    var pct=$('tPhevPct');if(pct)pct.addEventListener('input',function(){var v=parseFloat(pct.value);if(Number.isFinite(v)){S.trip.phevStartPct=Math.max(0,Math.min(100,v));A.save();}});
    card.querySelectorAll('[data-plug]').forEach(function(el){el.onchange=function(){var p=Object.assign({},S.trip.phevPlugs||{});if(el.checked)p[el.dataset.plug]=true;else delete p[el.dataset.plug];S.trip.phevPlugs=p;A.save();};});}
  /** The finished plan's battery and gas miles (PhevTrip.split): stays from the plan's waits; weather from Hazards. */
  function phevSplit(r){var c=phevCfg();if(!c||carModel().load||!r||!r.plan||!r.plan.ok||!r.opts)return null;var m=r.opts.model||model;if(!m||!m.segs)return null;
    var st=route&&route.stops||[],ends=m.legEnds||[],depart=departAt().getTime(),waits=r.opts.waits||[],plugs=S.trip.phevPlugs||{},stops=[],ps=r.plan.stops||[];
    st.forEach(function(p,i){if(i===0||i>=st.length-1||ends[i-1]==null)return;var d=ends[i-1],w=waits.filter(function(x){return Math.abs(x.d-d)<.01;}),stay=null;
      if(w.length){var arrive=T.travelClock(m,d,depart,ps,waits.filter(function(x){return x.d<d-.01;}),r.opts),leave=Math.max.apply(null,w.map(function(x){return x.at;}));if(Number.isFinite(arrive)&&Number.isFinite(leave))stay=Math.max(0,(leave-arrive)/3600000);}
      stops.push({mi:d,plug:plugs[phevKey(p)]===true,stayH:stay,label:stopLine(p)});});
    var wx=[];try{wx=propulsionContext(m).weather||[];}catch(e){wx=[];}
    return PhevTrip.split(c,{segs:m.segs,stops:stops,start:PhevTrip.startShare(S.trip),car:Garage.car(),temp:function(mi){return PhevTrip.tempAt(wx,mi,T.travelClock(m,mi,depart,ps,waits,r.opts));}});}
  function phevCost(r,out){var sp=phevSplit(r);if(!sp)return null;var price=out&&out.burnGal>0?out.cost/out.burnGal:+r.startPrice||0;return {sp:sp,price:price,c:PhevTrip.cost(sp,price,+S.homeKwhPrice),tips:PhevTrip.holdTips(sp,price,+S.homeKwhPrice)};}
  function phevHtml(x){if(!x)return '';var sp=x.sp,c=x.c,st=route&&route.stops||[];
    var q='Gas: the gallons left after the battery runs out, at '+priceText(x.price)+'/gal. Electricity: the battery\u2019s kWh at '+priceText(c.kwhPrice)+'/kWh (your home rate in Settings), the charge you leave with too. Saved: against driving the whole way as a hybrid. Range shrinks at highway speed, in cold or hot weather and on blended plug-ins.';
    var refills=sp.refills.map(function(f){return '<li>'+esc(f.label||('mile '+Math.round(f.mi)))+': +'+f.kwh.toFixed(1)+' kWh'+(f.share>=.999?' (full)':' ('+Math.round(f.share*100)+'% of a charge)')+(f.assumed?' · stay length unknown, counted as overnight':'')+'</li>';}).join('');
    var tips=x.tips.map(function(t){var p=st[t.leg+1],where=p?stopLine(p):'your destination';return '<div class="note phev-hold" data-phev-hold>Tip: Hold mode on the highway would save about '+money(t.save)+' in the city near '+esc(where)+' ('+Math.round(t.miles)+' mi on the battery there instead).</div>';}).join('');
    // phev-savings: the battery can cost more than the gas it saves (home rate, highway speed, a cold cabin): say so and
    // why, never a bare negative saving
    var dear=c.saved<-.005,rate=function(v){return '$'+v.toFixed(2);},cents=function(v){return (v*100).toFixed(1)+'\u00a2';};
    var why=dear&&c.elecPerMi!=null?'<div class="note phev-dear" id="tPhevDear">At your home rate ('+rate(c.kwhPrice)+'/kWh) the battery costs more per mile than gas on this trip: '+cents(c.elecPerMi)+' a mile on electricity, '+cents(c.gasPerMi)+' on gas. Electricity pays below '+rate(c.breakEven)+'/kWh.'+(x.tips.length?'':' Hold mode the whole way would cost '+money(-c.saved)+' less and keep the charge.')+'</div>':'';
    var start=sp.startKwh>.05?' Electricity counts the '+sp.startKwh.toFixed(1)+' kWh you leave with, charged at home before the trip.':'';
    return '<div class="card trip-phev-cost" id="tPhevCost"><h3>Plug-in hybrid '+A.qBtn(q)+'</h3><div class="kpis"><div><b>'+money(c.gas)+'</b><span>gas</span></div><div><b>'+money(c.electricity)+'</b><span>electricity</span></div><div><b class="'+(c.saved>.005?'good':dear?'dear':'')+'">'+money(Math.abs(c.saved))+'</b><span>'+(dear?'more than gas only':'saved vs. gas only')+'</span></div></div>'+
      '<p class="phev-miles" id="tPhevMiles">'+Math.round(sp.evMi)+' mi on the battery ('+sp.kwh.toFixed(1)+' kWh), '+Math.round(sp.gasMi)+' mi on gas. Fuel stops are planned as if the battery were empty.'+start+'</p>'+
      why+(refills?'<ul class="phev-refills">'+refills+'</ul>':'')+tips+'</div>';}
  /** The towing mileage a car's trips use (towrange.js): null without a trailer, {missing} when something is needed first. */
  function towLoad(c,m){if(!window.TowRange||!window.Rig||!Rig.fuel||Garage.kind(c)!=='gas'||!StationScout.hooked(c).length)return null;var o=c.obs||{},e=c.epa||{};return TowRange.load({fuel:c.power==='diesel'||c.grade==='diesel'?'diesel':'gas',model:m,known:+o.hwy>0||+e.hwy>0,rig:Rig.fuel(c)});}
  function towNeed(c){c=c||Garage.car();var l=towLoad(c,Garage.carModel(c));return l&&l.missing||[];}
  /** The car's own miles per gallon without the trailer: what the dash's miles left and DEF use go by. */
  function ownMpg(){var m=carModel();return m.comb*(m.adjustPct||100)/100;}
  function towFacts(){var c=Garage.car(),f=Rig.fuel(c),m=carModel();return {name:StationScout.rig(c).name,ownMpg:f.hwyMpg,ownMph:f.hwyMph,alone:+(c.obs||{}).hwy>0||+(c.epa||{}).hwy>0?m.hwy*(m.adjustPct||100)/100:null,tankGal:Garage.tank(),miles:fuel().mode==='miles'};}
  function towCardHtml(){var l=carModel().load;return l?TowRange.carHtml(l,towFacts(),esc):'';}
  function towTripHtml(r){var m=r&&r.opts&&r.opts.model;return m&&m.load?TowRange.tripHtml(m.load,m,towFacts(),esc):'';}
  /** Garage, with the hooked trailer's page open at its towing mileage. */
  function editTow(){step=ST_GARAGE;renderStep();setTimeout(function(){var t=StationScout.hooked(Garage.car())[0],b=t&&Array.from(document.querySelectorAll('#tGarage [data-sub]')).find(function(x){return x.dataset.sub==='tr:'+t.id;});if(!b)return;b.click();setTimeout(function(){var d=$('ttTow');if(d){d.open=true;d.scrollIntoView({block:'start'});}},60);},0);}
  /** The trip's model carries the towing mileage it was built with. After any other change to the car or trailer (another page,
   *  an import) it's built again and the plan dropped, whoever made the change. A restored plan's model has .load but no .rig. */
  function towStale(m){var l=carModel().load;l=l&&!l.missing?l:null;return !!m&&(!!l!==!!m.load||!!(l&&m.rig&&m.rig.key!==l.key));}
  function towSync(){if(!model||!rawRoute||busy||loadingTrip||queueWorking||!window.Garage||!towStale(model))return;clearTimeout(staleT);modelStale=true;result=null;freshModel();}
  /** The towing card on the fuel step: drawn again whenever the car changes. */
  function drawTow(){var h=$('tTowHost');if(h){h.innerHTML=towCardHtml();bindTow(h);}}
  function bindTow(el){(el||document).querySelectorAll('[data-tow-edit]').forEach(function(b){b.onclick=editTow;});}
  /** Garage's mpg-by-speed curve, with the trailer in it while towing. */
  function speedFn(){var sf=Garage.speedFn&&Garage.speedFn(),l=sf&&carModel().load;return sf&&l&&!l.missing?Object.assign({},sf,{f:TowRange.speedFn(l)}):sf||null;}
  function defStation(c){var s=c.station;return {mi:c.d,name:s.name||'Fuel stop',detourMi:c.detourMi,chain:c.chain||window.Restrooms&&Restrooms.chainOf(s.name,s.website)||'',truck:s.truck===true,def:s.def||null};}
  /** The DEF card (deftrip.js; the rule is in docs/DEF.md). Nearby = the plan's stations within the detour limit, without the ones ruled out for this rig. */
  function defTripHtml(r){
    var c=Garage.car();if(!window.DefTrip||!window.DefCar||KIND()!=='gas'||!DefCar.applies(c)||!r.plan.ok)return '';
    var stops=scoutStops(r).map(function(x){return x.c;}),off={},near=r.plan.cands||[];stops.forEach(function(x){off[x.station.id]=1;});scoutSkip(near).forEach(function(id){off[id]=1;});
    return DefTrip.html({settings:c.def,dieselMpg:ownMpg(),model:r.opts.model,stops:stops.map(defStation),nearby:near.filter(function(x){return x&&x.station&&!off[x.station.id];}).map(defStation)},esc);
  }
  function carModel() { var m=Garage.carModel();var pc=phevCfg();if(pc)m=PhevTrip.gasModel(m,pc);if(S.trafficEnergy){var e=engineFacts(Garage.car());if(e)m=Object.assign({},m,{engine:e});}var tow=towLoad(Garage.car(),m);if(tow)m=Object.assign({},m,{load:tow});return m; }

  // ---------- every route option Google Maps shows ----------
  // The Routes API often returns fewer alternatives than the Maps app. So: read the options from Google Maps itself
  // (the hidden Maps page, no lookup), and for any option the Routes API didn't return, ask for it again with a
  // pass-through point pushed off to one side of the main route until the answer matches that option's length/roads.
  function roadTokens(x) {
    var out = [], re = /\b(I|US|SR|[A-Z]{2})[-\s]?(\d{1,3}[A-Z]?)\b/gi, m;
    while ((m = re.exec(String(x || '')))) out.push(m[1].toUpperCase().replace(/^SR$/, 'ST') + m[2].toUpperCase());
    return out;
  }
  function nameSim(a, b) {
    var ta = roadTokens(a), tb = roadTokens(b);
    if (!ta.length || !tb.length) return null;
    var common = ta.filter(function (t) { return tb.indexOf(t) >= 0; }).length;
    return common / Math.max(ta.length, tb.length);
  }
  function altMiles(a) { return (a.distanceMeters || 0) / 1609.344; }
  function altMinutes(a) { return parseFloat(String(a.duration || '0')) / 60; }
  function sameAsMaps(a, m) {
    if (!m.miles) return false;
    var dmi = Math.abs(altMiles(a) - m.miles) / m.miles, ns = nameSim(a.description, m.via);
    // Maps and the Routes API sometimes name the same road differently ("via I-71 N" vs "I-64 E"): a near-identical
    // length and time means the same route even when the names disagree
    if (dmi <= 0.004 && (!m.minutes || Math.abs(altMinutes(a) - m.minutes) / m.minutes <= 0.08)) return true;
    if (ns != null) return ns >= 0.99 && dmi <= 0.03;
    return dmi <= 0.02 && (!m.minutes || Math.abs(altMinutes(a) - m.minutes) / m.minutes <= 0.06);
  }
  /** Share of route b's points that lie within 2 miles of route a (1 = same road all the way). */
  function overlap(a, b) {
    var pa = decoded(a), pb = decoded(b);
    var stepA = Math.max(1, Math.floor(pa.length / 400)), stepB = Math.max(1, Math.floor(pb.length / 60)), near = 0, n = 0;
    for (var i = 0; i < pb.length; i += stepB) {
      n++;
      for (var k = 0; k < pa.length; k += stepA) if (T.hav(pb[i], pa[k]) < 2) { near++; break; }
    }
    return n ? near / n : 0;
  }
  var scanning = {};     // Google Maps route scans in progress, by address (so a leg is never scanned twice at once)
  async function mapsOptions(r, avoidOver) {
    var avoid=avoidOver||S.trip.avoid||{};
    if (r.mapsRoutes && r.mapsRoutes.length && r.mapsRoutes[0].pts&&(S.apiKey||r.websiteAvoid===JSON.stringify(avoid))) return r.mapsRoutes;
    if (r.stops.length !== 2 || r.stops.some(function (s) { return s.current&&!A.me(); })) return r.mapsRoutes || null;
    // exact spots when known: Google Maps on a desktop page sometimes "can't find" a street-only name from a phone link
    var place = function (s) { var p=s.current?A.me():s;return p.lat != null ? p.lat.toFixed(7) + ',' + p.lng.toFixed(7) : (s.address || s.label); };
    var url = 'https://www.google.com/maps/dir/' + encodeURIComponent(place(r.stops[0])) + '/' + encodeURIComponent(place(r.stops[1])) + '/';
    var avoidNames=['tolls','highways','ferries'].filter(function(k){return avoid[k];});
    if(avoidNames.length)url='https://www.google.com/maps/dir/?api=1&travelmode=driving&origin='+encodeURIComponent(place(r.stops[0]))+'&destination='+encodeURIComponent(place(r.stops[1]))+'&avoid='+encodeURIComponent(avoidNames.join('|'));
    // 0.0.598: only answers with route lines are kept or reused. 596 saved a short leg's answer without points for 2 h,
    // so 597's fixed reader never ran again on that leg (owner: "still didn't work").
    var lined = function (x) { return !!(x && x.routes && x.routes.some(function (m) { return m && m.pts && m.pts.length > 5; })); };
    var o = A.KV.get('mapsopts', url, 2 * 3600e3), g, saved = false;
    if (o && lined(o.v)) { g = o.v; saved = true; }
    else {
      if (!scanning[url]) scanning[url] = openInGoogleMaps(url).then(function (x) { if (lined(x)) A.KV.put('mapsopts', url, x); delete scanning[url]; return x; });
      g = await scanning[url];
    }
    dbg.mapsOptionsPage = g && { href: g.href, title: g.title, error: g.error, answer: g.answer || undefined, saved: saved || undefined, routes: (g.routes || []).map(function (x) { return { via: x.via, miles: x.miles, minutes: x.minutes, pts: x.pts ? x.pts.length : 0 }; }) };
    if(g&&g.blocked)A.showSiteCheck('gmaps','Google Maps');
    LG.info('route', 'Google Maps route options', dbg.mapsOptionsPage);
    if (g && g.routes && g.routes.length){r.mapsRoutes = g.routes;r.websiteAvoid=JSON.stringify(avoid);}
    return r.mapsRoutes || null;
  }
  async function websiteRoutes(r,avoidOver){
    var options=await mapsOptions(r,avoidOver),out=[];
    (options||[]).forEach(function(m,optionIndex){
      if(!Number.isFinite(m.miles)||m.miles<=0||!Number.isFinite(m.minutes)||m.minutes<=0||!Array.isArray(m.pts)||m.pts.length<6)return;
      var pts=m.pts.filter(function(p){return Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=85&&Math.abs(p[1])<=180;}).map(function(p){return {lat:p[0],lng:p[1]};});
      var distance=0;for(var i=1;i<pts.length;i++)distance+=T.hav(pts[i-1],pts[i]);
      if(pts.length!==m.pts.length||distance/m.miles<0.8||distance/m.miles>1.2)return;
      if(r.stops.some(function(s,i){var expected=s.current?A.me():s;return expected&&expected.lat!=null&&T.hav(expected,i?pts[pts.length-1]:pts[0])>3;}))return;
      // its turn-by-turn steps (road names, each stretch's length and time), when Maps sent all of them
      var steps=Array.isArray(m.steps)?m.steps.filter(function(x){return Array.isArray(x)&&Number.isFinite(x[0])&&x[0]>=0&&Number.isFinite(x[1]);}).map(function(x){return {distanceMeters:x[0],staticDuration:Math.round(x[1])+'s',navigationInstruction:{instructions:String(x[2]||'')}};}):[];
      var legs=steps.length?[{distanceMeters:m.miles*1609.344,duration:Math.round(m.minutes*60)+'s',steps:steps}]:[];
      out.push({description:m.via||'Website route',distanceMeters:m.miles*1609.344,duration:Math.round(m.minutes*60)+'s',polyline:{encodedPolyline:T.encodePolyline(pts)},legs:legs,websiteApproximate:true,websiteSteps:steps.length>0,websiteOptionIndex:optionIndex,websiteTolls:typeof m.tolls==='boolean'?m.tolls:undefined});
    });
    if(!out.length)throw new Error('The Maps website did not provide usable route geometry. Retry, paste a full Google Maps directions link, or add the recommended API key in Settings.');
    var endpoints=T.decodePolyline(out[0].polyline.encodedPolyline);r.stops.forEach(function(s,i){if(s.lat==null){var p=i?endpoints[endpoints.length-1]:endpoints[0];s.lat=p.lat;s.lng=p.lng;}});
    return out;
  }
  /**
   * "Compare with and without tolls": with tolls allowed, each leg's options also come with tolls avoided, so the
   * toll-free roads join the alternatives (Hazards asks about them like any other) and the comparisons count each
   * option's tolls (tolls.js). With the key, Google estimates the amounts (TOLLS); without it, Maps only says a route
   * has tolls and you type the amount on Route. One more Maps page (or Routes call) per leg.
   */
  /** A whole trip option's tolls: its legs' (a joined multi-leg option keeps which option each leg is, _sel). */
  function tollUnknownNote(){return 'This route has tolls Gasket couldn’t price, so they aren’t in the cost.'+(planningPriority(Garage.car())==='cost'?' No checked route with known tolls worked.':'')+' You can type the amount under Tolls on the Route step.';}
  function tripTolls(raw) {
    if (!window.Tolls || !raw) return { has: null, cost: null };
    var parts = raw._sel && route && route.legs ? route.legs.map(function (l, i) { return l.alts[raw._sel[i]]; }) : [raw];
    return Tolls.ofTrip(parts, S.trip.tollAmounts);
  }
  /** Short toll text for a route tile ("no tolls", "$12.50 tolls", "tolls"), only when tolls are being compared or known. */
  function tollTag(a) {
    if (!window.Tolls) return ''; var t = tollsOf(a);
    if (!tollPair() && !t.has) return '';
    return t.has === false ? 'no tolls' : t.cost != null ? '$' + t.cost.toFixed(2) + ' tolls' : t.has ? 'tolls' : '';
  }
  /**
   * HERE toll prices (optional key in Settings → Connections), as few calls as possible: only options Maps or Google
   * say have tolls of no known amount (not ones you typed, toll-free ones or Google's own estimates), only while tolls
   * are compared, one request per distinct option (a leg's option, never per whole-trip combination), one at a time,
   * each answer kept 30 days in KV `tolls` (by the option, its ends and the vehicle) and on the saved route option;
   * a failure or a different route HERE found is kept too, so it is never asked again on its own. The monthly cap is
   * enforced natively (`fetchHere`).
   */
  var hereBusy = false, hereJob = null, hereSeen = new WeakSet();
  function hereVehicle() {
    var t = (Garage.car() || {}).tires || {}, hooked = t.towMode ? (t.trailers || []).filter(function (x) { return x.hooked; }) : [];
    return { axles: 2 + (window.TireMath ? TireMath.extraAxles(t).length : 0), trailers: hooked.length, trailerAxles: hooked.reduce(function (n, x) { return n + Math.max(1, Math.min(3, +x.axles || 1)); }, 0) };
  }
  // Truck routes are priced as this truck: its axles, weight and height (rig.js). What HERE is asked with goes into the key.
  function hereTruckVehicle() { var rig = Rig.of(Garage.car()); return Object.assign(hereVehicle(), { truck: { weightLb: rig.weightLb, heightIn: rig.heightIn, semi: !!rig.semi } }); }
  function hereKeyOf(veh) { return (veh.truck ? 'truck' + [veh.axles, veh.truck.weightLb || 0, veh.truck.heightIn || 0, veh.truck.semi ? 1 : 0].join('/') + '|' : '') + veh.trailers + 't' + veh.trailerAxles + (veh.trailers && veh.axles > 2 ? 'a' + veh.axles : ''); }
  function herePricing() { return tollPricing() || truckOn() && !(S.trip.avoid || {}).tolls; }
  // tolls of no known amount, or an option nobody has said anything about (a route saved before tolls were checked:
  // HERE answers $0 for a toll-free road, so that's still one request, kept like any other)
  function hereWanted(a) {
    if (a.truck) { if (!truckOn() || !window.Rig || !a.truck.hasToll || a.truck.bus) return false; if (a.hereTolls && a.hereTolls.veh !== hereKeyOf(hereTruckVehicle())) { delete a.hereTolls; hereSeen.delete(a); } }   // another trailer, weight or height: another price
    var t = tollsOf(a); return (a.truck || !truckOn()) && (t.has === true && t.cost == null || t.has === null) && !a.tollFree && (!a.hereTolls||!a.hereTolls.ok) && !hereSeen.has(a); }
  var hereSkip = null;
  /** Asks for what is missing; a second call while one runs waits for that one. */
  function hereTolls() { if (!hereJob) hereJob = hereTolls0().catch(function (e) { LG.warn('route', 'HERE toll prices failed', String(e && e.message || e)); }).finally(function () { hereJob = null; }); return hereJob; }
  async function hereTolls0() {
    if (S.hereKey && window.Tolls && model && !herePricing()) {
      var why = (S.trip.avoid || {}).tolls ? 'avoiding tolls' : 'Compare with and without tolls (Route → Other routes) is off';
      if (hereSkip !== why) { hereSkip = why; LG.info('route', 'HERE toll prices not asked: ' + why); }
      return;
    }
    hereSkip = null;
    if (hereBusy || !S.hereKey || !herePricing() || !window.Tolls || !model) return;
    var todo = []; choiceLists().forEach(function (l) { l.forEach(function (a) { if (hereWanted(a) && todo.indexOf(a) < 0) todo.push(a); }); });
    if (!todo.length) return;
    hereBusy = true; var owner = route, veh = truckOn() ? hereTruckVehicle() : hereVehicle(), vk = hereKeyOf(veh), asTruck = veh.truck ? { truck: true, veh: vk } : {}, cached = 0, asked = 0;
    var end = window.Tasks ? Tasks.begin('here-tolls', { text: 'Getting toll prices from HERE' }) : function () { };
    try {
      for (var i = 0; i < todo.length && route === owner; i++) {
        var a = todo[i], pts = decoded(a), mi = (a.distanceMeters || 0) / 1609.344;
        hereSeen.add(a);
        if (pts.length < 2) continue;
        var key = 'v1|' + Tolls.sig(a) + '|' + [pts[0], pts[pts.length - 1]].map(function (p) { return p.lat.toFixed(3) + ',' + p.lng.toFixed(3); }).join('>') + '|' + vk;
        var o = A.KV.get('tolls', key, 30 * 24 * 3600e3);
        if (o&&o.v&&o.v.ok) { a.hereTolls = o.v; cached++; continue; }
        if(o)A.KV.put('tolls',key,null);
        asked++;
        var res = await call('fetchHere', S.hereKey, Tolls.hereQuery(pts, veh), S.hereMonthlyCap == null ? 2000 : Math.max(0, parseInt(S.hereMonthlyCap, 10) || 0));
        if(res.error&&res.code!=='here_cap'&&!/\b(?:401|403|429)\b|key|quota|limit|credential/i.test(res.error)&&route===owner){LG.info('route','Retrying transient HERE toll failure');asked++;res=await call('fetchHere', S.hereKey,Tolls.hereQuery(pts,veh),S.hereMonthlyCap==null?2000:Math.max(0,parseInt(S.hereMonthlyCap,10)||0));}
        if (window.__apiCount) window.__apiCount();
        if (res.code === 'here_cap') { LG.warn('route', res.error); toastMsg(res.error); break; }
        var j = null; try { j = res.body ? JSON.parse(res.body) : null; } catch (e) { }
        if (res.error || !j) { a.hereTolls = Object.assign({ ok: false, why: res.error || 'unreadable', at: Date.now() }, asTruck); LG.warn('route', 'HERE toll price failed', { via: a.description, error: res.error || 'unreadable', detail: j && (j.title || j.cause) }); continue; }
        a.hereTolls = Object.assign(veh.truck ? Tolls.hereRead(j, mi, pts, Traffic.decode) : Tolls.hereRead(j, mi), { at: Date.now() }, asTruck);
        A.KV.put('tolls', key, a.hereTolls.ok?a.hereTolls:null);
      }
    } finally { hereBusy = false; end(); }
    LG.info('route', 'HERE toll prices', { options: todo.length, fromCache: cached, asked: asked, month: N.hereCallsThisMonth ? N.hereCallsThisMonth() : null,
      results: todo.map(function (a) { var h = a.hereTolls || {}; return { via: a.description, ok: !!h.ok, cost: h.cost, mi: h.mi && Math.round(h.mi), why: h.why }; }) });
    if (route !== owner) return;
    if ($('tTolls')) { var y = tpBody().scrollTop; renderInfo(); tpBody().scrollTop = y; }
    if (step === ST_HAZ) renderHz();
  }
  /**
   * Saved routes that were never compared with their toll-free ones (saved before 0.0.190, or with the switch off):
   * fetched now, once, while tolls are compared. New options are only appended, so a pick made meanwhile stays.
   */
  async function tollFreeForSaved() {
    var r = route; if (!r || !tollPair() || !window.Tolls || truckOn() || rawRoute && rawRoute.truck) return false;
    // 0.0.499: comparison is built in now, so an opened saved trip never spends paid Routes calls on it by itself
    if (S.apiKey && S.trip.tollCompare !== true) return false;
    var multi = !!(r.legs && r.legs.length && multiLeg(r)), lists = multi ? r.legs.map(function (L, i) { return r.stops[i].rest || r.stops[i + 1].rest ? null : L.alts; }).filter(Boolean) : [alts];
    if (!lists.length) return false;
    if (tollFreeChecked([].concat.apply([], lists))||lists.every(function(list){return list.some(function(a){return tollsOf(a).has===false;});})) return false;
    LG.info('route', 'Saved routes were never compared with toll-free ones: getting those', { legs: lists.length });
    if (multi) {
      for (var i = 0; i < r.legs.length && route === r; i++) {
        // a leg to or from an added rest stop is the kept road spliced to the stop: no other routes for it
        if (r.stops[i].rest || r.stops[i + 1].rest) continue;
        var sub = { stops: [r.stops[i], r.stops[i + 1]], avoid: r.avoid };
        r.legs[i].alts = await withTollFree(sub, r.legs[i].alts, S.apiKey ? plainBody(legBody(sub.stops[0], sub.stops[1])) : null);
      }
      if (route !== r) return false;
      rebuildAlts(); rawRoute = alts[0];
    } else {
      var lb = plainBody(legBody(r.stops[0], r.stops[r.stops.length - 1]));
      lb.intermediates = r.stops.slice(1, -1).map(wp); if (lb.intermediates.length) delete lb.computeAlternativeRoutes;
      var got = await withTollFree(r, alts, S.apiKey ? lb : null);
      if (route !== r) return false;
      alts = got; rawRoute = alts[altSel];
    }
    return true;
  }
  /** Whether a list of options was compared with its toll-free routes (saved with the trip). */
  function tollFreeChecked(list) { return (list || []).some(function (a) { return a.tollFreeAsked; }); }
  function plainBody(b) { b = Object.assign({}, b); delete b.extraComputations; return b; }
  // 0.0.499: toll comparison is built in whenever other routes are compared (the Avoid tolls chip is the off switch).
  function tollPair() { return (!!S.trip.altCompare||planningPriority(Garage.car())==='time'&&tollPreference().allowPaid&&tollPreference().limited) && !(S.trip.avoid || {}).tolls; }
  function tollPricing(){return tollPair()||planningPriority(Garage.car())==='time';}
  function tollsOf(a) { return window.Tolls ? Tolls.ofRoute(a, S.trip.tollAmounts) : { has: null, cost: null }; }
  async function withTollFree(r, list, body) {
    if (body && body.extraComputations) list.forEach(function (a) { a.tollsAsked = true; });
    if (!tollPair() || !window.Tolls || !list.length||list.some(function(a){return tollsOf(a).has===false;})) return list;
    var free = [];
    try {
      if (!S.apiKey) free = await websiteRoutes({ stops: r.stops }, Object.assign({}, S.trip.avoid, { tolls: true }));
      else if (body) {
        var b2 = Object.assign({}, body, { routeModifiers: Object.assign({}, body.routeModifiers, { avoidTolls: true }) }); delete b2.extraComputations;
        var res = await routesCall(b2);
        if (res.error) throw new Error(res.error);
        free = JSON.parse(res.body).routes || [];
      }
    } catch (e) { LG.warn('route', 'Toll-free routes not found', { error: e.message || String(e) }); return list; }
    var out = Tolls.addTollFree(list, free, function (a, b) { return overlap(a, b); });
    out.forEach(function (a) { a.tollFreeAsked = true; });
    LG.info('route', 'Toll and toll-free routes', out.map(function (a) { var t = tollsOf(a); return { via: a.description, tolls: t.has, cost: t.cost, src: t.src }; }));
    return out;
  }
  /** A route's points, decoded once (long trips have 100,000+). */
  function decoded(a) {
    if (!a._pts) try { Object.defineProperty(a, '_pts', { value: T.decodePolyline(a.polyline.encodedPolyline), enumerable: false }); } catch (e) { a._pts = T.decodePolyline(a.polyline.encodedPolyline); }
    return a._pts;
  }
  /** Share of Maps' turn points that lie within 1.5 miles of a Routes API route (1 = the same route). */
  function onRoute(a, pts) {
    var pa = decoded(a), step = Math.max(1, Math.floor(pa.length / 1500)), near = 0;
    pts.forEach(function (p) {
      var q = { lat: p[0], lng: p[1] };
      for (var k = 0; k < pa.length; k += step) if (T.hav(q, pa[k]) < 1.5) { near++; break; }
    });
    return pts.length ? near / pts.length : 0;
  }
  async function allMapsRoutes(r, body, cx) {
    cx = cx || { get alts() { return alts; }, set alts(v) { alts = v; } };
    var mr = await mapsOptions(r);
    if (!mr || !mr.length) return;
    var same = function (a, m) { return m.pts && m.pts.length > 5 ? onRoute(a, m.pts) >= 0.9 : sameAsMaps(a, m); };
    var missing = mr.filter(function (m) { return !cx.alts.some(function (a) { return same(a, m); }); });
    dbg.mapsMissing = missing.map(function (m) { return m.via; });
    if (missing.length) {
      LG.info('route', 'Google Maps shows ' + mr.length + ' routes; the Routes API returned ' + cx.alts.length + '. Rebuilding: ' + missing.map(function (m) { return m.via; }).join(' / '));
      prog(0.8, 'Getting the other Google Maps routes');
      var found = await Promise.all(missing.map(async function (m) {
        if (m.pts && m.pts.length > 5) {
          // pass through 8 of Maps' own turn points, spread along the route -> Google returns that same route
          var pts = m.pts.slice(2, -2), via = [];
          for (var k = 1; k <= 8; k++) { var p = pts[Math.round(k * (pts.length - 1) / 9)]; if (p) via.push({ via: true, location: { latLng: { latitude: p[0], longitude: p[1] } } }); }
          var b2 = Object.assign({}, body, { intermediates: via }); delete b2.computeAlternativeRoutes;
          var res = await routesCall(b2);
          var cand = !res.error && (JSON.parse(res.body).routes || [])[0];
          var ok = cand && onRoute(cand, m.pts) >= 0.85 && (!m.miles || Math.abs(altMiles(cand) - m.miles) / m.miles <= 0.04);
          LG.debug('route', 'Rebuilt via ' + m.via, { ok: !!ok, error: res.error, miles: cand && Math.round(altMiles(cand)), mapsMiles: m.miles, onRoute: cand && Math.round(onRoute(cand, m.pts) * 100) / 100 });
          if (ok) return { m: m, a: cand };
        }
        var c2 = await searchVia(m, body, cx);
        return c2 ? { m: m, a: c2 } : null;
      }));
      found.forEach(function (f) { if (f) { f.a.description = f.m.via.replace(/^via\s+/i, ''); f.a.fromMaps = true; cx.alts.push(f.a); } });
      LG.info('route', 'Rebuilt ' + found.filter(Boolean).length + ' of ' + missing.length + ' missing Google Maps route(s)');
    }
    orderLikeMaps(mr, same, cx);
  }
  /** Fallback when Maps' turn points aren't available: nudge a pass-through point to either side of the main route. */
  async function searchVia(m, body, cx) {
    var base = buildModel(cx.alts[0], carModel()), L = base.totalMi, tries = 0, found = null;
    var plan = [[0.5, 60], [0.5, -60], [0.5, 130], [0.5, -130], [0.35, 90], [0.35, -90], [0.65, 90], [0.65, -90], [0.5, 220], [0.5, -220]];
    for (var t = 0; t < plan.length && !found; t++) {
      var f = plan[t][0], off = plan[t][1], d = f * L;
      var p = base.pointAt(d), a = base.pointAt(Math.max(0, d - 15)), b = base.pointAt(Math.min(L, d + 15));
      var dx = (b.lng - a.lng) * Math.cos(p.lat * Math.PI / 180), dy = b.lat - a.lat, len = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / len, ny = dx / len;
      var via = { latitude: p.lat + ny * off / 69, longitude: p.lng + nx * off / (69 * Math.cos(p.lat * Math.PI / 180)) };
      var b2 = Object.assign({}, body, { intermediates: [{ via: true, location: { latLng: via } }] });
      delete b2.computeAlternativeRoutes;
      tries++;
      var res = await routesCall(b2);
      if (res.error) { LG.warn('route', 'Pass-through route failed', res.error); continue; }
      var cand = (JSON.parse(res.body).routes || [])[0];
      if (!cand) continue;
      var dup = cx.alts.some(function (x) { return overlap(x, cand) > 0.9; });
      LG.debug('route', 'Pass-through try ' + tries, { miles: Math.round(altMiles(cand)), dup: dup, target: m.via });
      if (!dup && sameAsMaps(cand, m)) found = cand;
    }
    dbg.passThroughLookups = (dbg.passThroughLookups || 0) + tries;
    return found;
  }
  /** Routes API call, saved for a day (same request -> same route). */
  async function routesCall(body) {
    if(!S.apiKey)return {error:'API routing needs the optional Google key.',code:'no_key'};
    var key = JSON.stringify(body), o = !freshRoutes && A.KV.get('routes2', key, 24 * 3600e3);
    if (o) return o.v;
    var cap=Number(S.routesMonthlyCap)||0,used=N.routeCallsThisMonth?N.routeCallsThisMonth():0;
    if(cap>0&&used>=cap)return {error:'Monthly Routes API cap reached ('+used+'/'+cap+'). Saved routes still work.',code:'route_cap'};
    var res = await call('computeRoute', S.apiKey, key, cap);
    if (!res.error) A.KV.put('routes2', key, res);
    return res;
  }
  /** Put the options in the same order as Google Maps (so “route option 2” means the same thing). */
  function orderLikeMaps(mr, same, cx) {
    same = same || sameAsMaps;
    var left = cx.alts.slice(), out = [];
    mr.forEach(function (m) {
      var k = -1; left.forEach(function (a, i) { if (k < 0 && same(a, m)) k = i; });
      if (k >= 0) { var a = left.splice(k, 1)[0]; a.description = m.via.replace(/^via\s+/i, ''); out.push(a); }   // name it the way Maps does
    });
    cx.alts = out.concat(left);
  }
  function official(k) { return (k === 'walmart' || k === 'murphy') && A.siteOn(k); }
  function googleBrands() {
    return Object.keys(P.BRANDS).filter(function (k) { return S.brands[k] && !official(k); });
  }
  function renderInfo(keepMaps) {
    routeGate();
    var el = $('tRouteInfo'); if (!el) return;
    if (!model) { el.innerHTML = ''; alts = []; return; }
    el.innerHTML = tollsHtml();   // the routes, their weather and the lookup notes are on Hazards and Adjustments
    bindTolls(); hereTolls();
  }
  /** Route: each option's tolls, when you compare with and without them (or any route has tolls): Google's estimate,
   *  or a box for the amount (Google Maps' website doesn't give one). Saved by the route, in S.trip.tollAmounts. */
  function tollsHtml() {
    if (!model || !window.Tolls) return '';
    var lists = choiceLists(), rows = '';
    var any = lists.some(function (l) { return l.some(function (a) { return tollsOf(a).has; }); });
    if (!tollPricing() && !any) return '';
    lists.forEach(function (list, i) {
      if (lists.length > 1) rows += '<div class="sub-h">Leg ' + (i + 1) + ' · ' + esc(legName(route, i)) + '</div>';
      list.forEach(function (a) {
        var t = tollsOf(a), sg = Tolls.sig(a), mine = (S.trip.tollAmounts || {})[sg];
        rows += '<div class="field toll-row"><div class="lbl">via ' + esc(a.description || 'route') + '<small class="keep">' + esc(Tolls.text(t) || 'Tolls not known') + (t.src === 'google' && t.cost != null ? ' (Google\'s estimate)' : t.src === 'here' ? ' (HERE\'s price' + (a.truck ? ' for your truck, without a toll pass' : hereVehicle().trailers ? ', with your trailer' : '') + ')' : a.hereTolls && !a.hereTolls.ok ? ' · HERE couldn\'t price it' + (a.hereTolls.why === 'different route' ? ' (it found another road)' : '') : a.truck && a.hereTolls && !(a.hereTolls.cost > 0) ? ' · HERE lists no price for this toll road' : S.hereKey && (a.truck ? herePricing() : tollPair()) && t.has && t.cost == null && !a.hereTolls ? ' · asking HERE…' : '') + '</small></div>' +
          (t.has === false && t.src !== 'you' ? '' : '<input type="number" inputmode="decimal" min="0" step="0.01" class="toll-in" data-toll="' + esc(sg) + '" aria-label="Tolls on this route ($)" placeholder="' + (t.cost != null ? t.cost.toFixed(2) : '$') + '" value="' + (Number.isFinite(mine) ? mine : '') + '">') + '</div>';
      });
    });
    var hereUsed = lists.some(function (l) { return l.some(function (a) { return tollsOf(a).src === 'here'; }); });
    if (hereUsed) rows += '<div class="lead small keep here-attr">Toll prices © HERE</div>';
    var failed=lists.some(function(l){return l.some(function(a){return a.hereTolls&&!a.hereTolls.ok;});});
    return '<details class="card" id="tTolls"'+(tollsOpen?' open':'')+'><summary>Tolls</summary><p class="lead small keep">Counted in the route comparisons. Type an amount to use your own (a toll pass, or no price found); leave it blank for the one shown.</p>' + rows + (failed&&S.hereKey?'<button class="btn tonal" id="tTollRetry">Retry missing HERE toll prices</button>':'') + '</details>';
  }
  var tollsOpen=false;   // 0.0.424: the Tolls card starts folded; a redraw keeps it the way you left it
  function bindTolls() {
    var card=$('tTolls');if(card)card.addEventListener('toggle',function(){tollsOpen=card.open;});
    var retry=$('tTollRetry');if(retry)retry.onclick=function(){if(hereBusy)return;choiceLists().forEach(function(list){list.forEach(function(a){if(a.hereTolls&&!a.hereTolls.ok){delete a.hereTolls;hereSeen.delete(a);}});});hereTolls();};
    document.querySelectorAll('#tTolls .toll-in').forEach(function (inp) {
      inp.onchange = function () {
        var v = parseFloat(inp.value), all = S.trip.tollAmounts = Object.assign({}, S.trip.tollAmounts), was = all[inp.dataset.toll];
        if (Number.isFinite(v) && v >= 0) all[inp.dataset.toll] = Math.round(v * 100) / 100; else delete all[inp.dataset.toll];
        if (all[inp.dataset.toll] === was) return;
        A.save(); stopRecommendations(); recommendationBase = null;
        // redrawn a moment later: replacing the box from inside its own change (and the blur that follows) throws
        setTimeout(function () { if (!$('tTolls')) return; var y = tpBody().scrollTop; renderInfo(); tpBody().scrollTop = y; }, 0);
      };
    });
  }
  /** A tap on a route option: highlighted at once; its route (long ones take a moment) is read right after. */
  var picking = false;
  async function pickAlt(k) {
    if (k === altSel || picking || busy) return;
    routeReview=null;choiceComplete=false;choicePool=null;
    altSel = k; rawRoute = alts[altSel];
    document.querySelectorAll('#tRouteInfo [data-alt]').forEach(function (b) { b.classList.toggle('on', +b.dataset.alt === k); });
    var rm = rmaps.tRmap, ld = rm && rm._setSel ? (rm._setSel(k), A.loader(rm.getContainer(), 'Loading this route')) : null;
    picking = true;
    await paint();
    try { model = buildModel(rawRoute, carModel()); ensureLimits(model); result = null; } finally { picking = false; if (ld) ld.done(); }
    rememberSel();
    renderInfo(true);
  }
  /** A saved trip keeps the route(s) you picked last, so reopening it comes back to them. */
  function rememberSel() {
    try {
      if (!route) return;
      var id = histId(route), o = A.KV.get('trips', 'trip|' + id); if (!o || !o.v || !o.v.alts) return;
      var v = o.v; v.savedT = v.savedT || o.t;
      if(v.trip)v.trip.priceReroute=S.trip.priceReroute!==false;
      if (route.legs && v.route && v.route.legs) v.route.legs = route.legs.map(function (L) { return { alts: L.alts, sel: L.sel }; });
      if (alts.length === v.alts.length) { v.altSel = altSel; v.altSure = altSure; }
      if (route.legs) v.alts = alts;
      A.KV.put('trips', 'trip|' + id, v);
    } catch (e) { LG.warn('history', 'Couldn\'t remember the route pick', String(e)); }
  }
  // ---------- route options on a small map (like Google Maps) ----------
  var rmaps = {};        // one small map per element (a trip with stops in between has one per leg)
  var ROUTE_GRAY = '#8a94a6';
  /** lines: [{pts: [[lat,lng],...], time, miles, via}]; sel: index; onPick(k). */
  function optionsMap(el, lines, sel, onPick) {
    var mid0 = el && el.id || '';
    Object.keys(rmaps).forEach(function (k) {
      var m0 = rmaps[k];
      if (k === mid0 || !document.body.contains(m0.getContainer())) { try { m0.remove(); } catch (e) { } delete rmaps[k]; }
    });
    if (!el || !lines.length) return;
    var rmap = rmaps[mid0] = L.map(el, { zoomControl: false, attributionControl: true, tap: false, scrollWheelZoom: false, zoomSnap: 0.25 });
    baseMap(rmap, L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'osm-tiles', attribution: '© OpenStreetMap' }));
    var all = [], tips = [], segs = {}, order = lines.map(function (_, k) { return k; }).filter(function (k) { return k !== sel; }).concat([sel]);   // chosen one drawn on top
    rmap._onPick = onPick;
    order.forEach(function (k) {
      var ln = lines[k]; if (!ln || !ln.pts || ln.pts.length < 2) return;
      var on = k === sel;
      var halo = L.polyline(ln.pts, { color: '#ffffff', weight: on ? 9 : 7, opacity: 0.95, interactive: false }).addTo(rmap);
      var line = L.polyline(ln.pts, { color: on ? '#1a73e8' : ROUTE_GRAY, weight: on ? 6 : 5, opacity: 1 }).addTo(rmap);
      var hit = L.polyline(ln.pts, { color: '#000', weight: 22, opacity: 0.001 }).addTo(rmap).on('click', function () { rmap._onPick(k); });   // easier to tap
      line.on('click', function () { rmap._onPick(k); });
      segs[k] = { halo: halo, line: line, hit: hit };
      var cands = labelSpots(lines, k), mid = cands[0];
      tips.push({ k: k, cands: cands, tip: null, color: on ? '#1a73e8' : ROUTE_GRAY });
      var tip = tips[tips.length - 1].tip = L.tooltip({ permanent: true, direction: 'top', offset: [0, -9], className: 'rlabel' + (on ? ' on' : ''), interactive: true })
        .setLatLng(mid).setContent('<div class="rl" data-opt="' + k + '"><b>' + esc(ln.time) + '</b><span>' + esc(ln.miles) + '</span></div>').addTo(rmap);
      all = all.concat(ln.pts);
    });
    rmap._nLines = lines.length;
    /** Highlight another option in place (no redraw): blue and on top, the rest gray. */
    rmap._setSel = function (k2) {
      sel = k2;
      Object.keys(segs).forEach(function (k) {
        var on = +k === sel, sg = segs[k];
        MapVisuals.style(sg.halo,{ weight: on ? 9 : 7 }); MapVisuals.style(sg.line,{ color: on ? '#1a73e8' : ROUTE_GRAY, weight: on ? 6 : 5 });
      });
      if (segs[sel]) { segs[sel].halo.bringToFront(); segs[sel].line.bringToFront(); }
      Object.keys(segs).forEach(function (k) { segs[k].hit.bringToFront(); });
      tips.forEach(function (t) { var e = t.tip.getElement(); if (e) e.classList.toggle('on', t.k === sel); t.color = t.k === sel ? '#1a73e8' : ROUTE_GRAY; });
      placeLabels(rmap, tips, sel, lines, null, { leaders: rmap._leaders, maxCands: 12, angles: 16, dists: [10, 24, 44, 70] });
    };
    rmap.attributionControl.setPrefix(false);
    // tapping a time/miles label picks that route too
    el.onclick = null; el.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-opt]'); if (t) { e.stopPropagation(); rmap._onPick(+t.dataset.opt); } }, true);
    var a = lines[0].pts[0], b = lines[0].pts[lines[0].pts.length - 1];
    var mk = function (p, t) { L.marker(p, { icon: L.divIcon({ className: 'pin', html: '<div class="tend">' + t + '</div>', iconSize: null }), interactive: false }).addTo(rmap); };
    mk(a, 'A'); mk(b, 'B');
    rmap.fitBounds(L.latLngBounds(all), { paddingTopLeft: [36, 58], paddingBottomRight: [36, 30] });
    rmap._leaders = L.layerGroup().addTo(rmap);
    setTimeout(function () { if (rmaps[mid0] === rmap) { rmap.invalidateSize(); rmap._refit(); placeLabels(rmap, tips, sel, lines, null, { leaders: rmap._leaders, maxCands: 12, angles: 16, dists: [10, 24, 44, 70] }); } }, 60);
    rmap.on('zoomend moveend', function () { placeLabels(rmap, tips, sel, lines, null, { leaders: rmap._leaders, maxCands: 12, angles: 16, dists: [10, 24, 44, 70] }); });
    var fb = document.createElement('button'); fb.className = 'fab-fit rmap-fit'; fb.type = 'button'; fb.setAttribute('aria-label', 'Show every route');
    fb.innerHTML = FIT_ICON + '<span>Route</span>'; fb.classList.add('hidden');
    // like the big map: the button shows once you move this map yourself, and goes away when it has re-centered
    var auto = false;
    rmap._refit = function () { auto = true; rmap.fitBounds(L.latLngBounds(all), { paddingTopLeft: [36, 58], paddingBottomRight: [36, 30] }); setTimeout(function () { auto = false; }, 400); fb.classList.add('hidden'); };
    rmap.on('dragstart', function () { fb.classList.remove('hidden'); });
    rmap.on('zoomstart', function () { if (!auto) fb.classList.remove('hidden'); });
    L.DomEvent.disableClickPropagation(fb);
    fb.onclick = function (e) { e.preventDefault(); e.stopPropagation(); rmap._refit(); };
    el.appendChild(fb);
    return rmap;
  }
  /** Candidate label spots on a route, best first: points far from the other routes (where it splits off), like Google Maps. */
  function labelSpots(lines, k) {
    var me = lines[k].pts, n = me.length, out = [], others = [];
    lines.forEach(function (ln, j) { if (j !== k && ln.pts) { var st = Math.max(1, Math.floor(ln.pts.length / 120)); for (var i = 0; i < ln.pts.length; i += st) others.push(ln.pts[i]); } });
    var st2 = Math.max(1, Math.floor(n / 60));
    for (var i = Math.floor(n * 0.12); i < n * 0.88; i += st2) {
      var p = me[i], d = Infinity;
      for (var o = 0; o < others.length; o++) { var dd = T.hav({ lat: p[0], lng: p[1] }, { lat: others[o][0], lng: others[o][1] }); if (dd < d) d = dd; }
      out.push({ p: p, d: d });
    }
    out.sort(function (a, b) { return b.d - a.d; });
    return out.length ? out.map(function (x) { return x.p; }) : [me[Math.floor(n / 2)]];
  }
  /**
   * Route labels as speech bubbles beside their route (like Google Maps): the tail points at the route, and each bubble
   * goes where it covers the least of any route line and no other bubble — so every option stays visible.
   */
  function placeLabels(m, tips, sel, lines, obst, extra) {
    var size = m.getSize(), o = (obst || []).slice();
    // keep labels out from under the Route button (top right) and the map credits
    var fbEl = m.getContainer().querySelector('.rmap-fit');
    if (fbEl && fbEl.offsetWidth) o.push({ x: size.x - fbEl.offsetWidth - 14, y: 0, w: fbEl.offsetWidth + 14, h: fbEl.offsetHeight + 12 });
    o = o.concat(Labels.rectsOf(m, [m.getContainer().querySelector('.leaflet-control-attribution')], 4));
    var list = tips.slice().sort(function (a, b) { return (b.k === sel) - (a.k === sel); });
    Labels.place(m, list, Object.assign({ lines: lines, obst: o, hide: !!obst }, extra || {}));
  }
  function thinAlt(a) {
    var pts = decoded(a), out = [], step = Math.max(1, Math.floor(pts.length / 1500));
    for (var i = 0; i < pts.length; i += step) out.push([pts[i].lat, pts[i].lng]);
    var l = pts[pts.length - 1]; out.push([l.lat, l.lng]);
    return out;
  }
  function toastMsg(m) { if (window.toast) window.toast(m); }
  /** A light tick for each step of the buffer and detour sliders (and the fuel gauge): the app's only haptics for now. */
  function tick() { if (N.tick) N.tick(); }

  // ---------- step 2: stations along the route ----------
  /**
   * Stations along one or more routes with your price at each — everything at once: Google's along-route lookups
   * (run in parallel natively), Murphy USA and Walmart's own sites (a few requests at a time), all started together.
   * Answers already found for the same stretch are reused (saved searches) unless force, or older than staleHours.
   * pg(frac 0..1, label). Returns { per: [{cands, notes, unpriced, stale, grade}] per model, cachedAgeMs }.
   */
  // ---------- which Exxon / Mobil stations take Walmart+ ----------
  // ExxonMobil's own station finder tags each participating station "Walmart+" (free; no Google lookups). Stations
  // are checked a half-degree square at a time (busy squares are split so nothing is cut off), and each square's
  // answer is saved for a week. A station it lists without the tag loses the Walmart+ discount; one it can't match
  // keeps it. CITGO has no such public list, so CITGO prices say the discount isn't confirmed.
  var XOM_CELL = 0.5, XOM_DAYS = 7;
  function xomUrl(b) {
    return 'https://www.exxonmobilfuels.com/en/api/locator/Locations?Latitude1=' + b[0].toFixed(3) + '&Latitude2=' + b[1].toFixed(3) +
      '&Longitude1=' + b[2].toFixed(3) + '&Longitude2=' + b[3].toFixed(3) + '&DataSource=RetailGasStations&Country=US&Customsort=False';
  }
  function xomRows(j) {
    return (j.Locations || []).map(function (x) {
      var tags = (x.StoreAmenities || []).concat(x.FeaturedItems || []);
      return [+x.Latitude, +x.Longitude, tags.some(function (a) { return a && /walmart/i.test(a.Name || a.Title || ''); }) ? 1 : 0, String(x.DisplayName || x.LocationName || '').slice(0, 60)];
    });
  }
  // Without the app (desktop stand-in): ask the locator directly.
  async function xomDirect(b) {
    var res = await call('fetchJson', xomUrl(b));
    if (res.error || !res.body) throw new Error(res.error || 'no answer');
    return xomRows(JSON.parse(String(res.body).replace(/[\u0000-\u001f]/g, ' ')));
  }
  // On the phone: ExxonMobil's edge refuses the locator asked from outside its pages ("Access Denied", HTTP 403 on
  // 130 of 131 squares in the 0.0.269 log), so the hidden exxon.com page asks it (xom_worker.js), one square at a time.
  // Squares are batched (40 a read) and shared by every caller waiting on them; a refusal stops the batch.
  var xomQueue = [], xomRunning = null, xomBlocked = false, xomUnavailable = false;
  function xomBox(b) {
    if (!window.Native) return xomDirect(b);
    return new Promise(function (ok, fail) { xomQueue.push({ b: b, ok: ok, fail: fail }); xomKick(); });
  }
  // a tick later, so every square asked at once is in the batch; squares queued as a drain ends start another
  function xomKick() {
    if (xomRunning) return;
    xomRunning = new Promise(function (r) { setTimeout(r, 0); }).then(xomDrain).finally(function () { xomRunning = null; if (xomQueue.length) xomKick(); });
  }
  async function xomDrain() {
    while (xomQueue.length) {
      var batch = xomQueue.splice(0, 40);
      if (xomBlocked || xomUnavailable) { batch.forEach(function (q) { q.fail(new Error(xomBlocked?'ExxonMobil asked for a check':'ExxonMobil unavailable; retry discount check')); }); continue; }
      var r; try { r = await call('siteRead', 'xom', JSON.stringify({ url: XOM_PAGE, boxes: batch.map(function (q) { return q.b; }) })); } catch (e) { r = { error: e.message }; }
      var got = (r && r.boxes) || [];
      if(r&&r.error)xomUnavailable=true;
      LG.debug('stations','ExxonMobil locator batch',{requested:batch.length,read:got.filter(Array.isArray).length,error:r&&r.error||null,detail:r&&r.detail||null});
      batch.forEach(function (q, i) { if (Array.isArray(got[i])) q.ok(got[i]); else if(r&&r.more&&got.length>0&&!r.error&&!r.blocked)xomQueue.push(q); else q.fail(new Error(r && r.blocked ? 'ExxonMobil asked for a check' : r && r.error || 'no answer')); });
      if (r && r.blocked && !xomBlocked) { xomBlocked = true; LG.warn('stations', 'ExxonMobil station finder wants a check', { status: r.status || null, squaresRead: got.length }); if (A.showSiteCheck) A.showSiteCheck('xom', 'ExxonMobil'); }
    }
  }
  var XOM_PAGE = 'https://www.exxonmobilfuels.com/en';
  // the finder caps its answer at 100: split the square (up to 3 times) and ask again, so nothing is cut off
  async function xomSquare(b, depth) {
    var list = await xomBox(b);
    if (list.length >= 100 && depth < 3) {
      var mLat = (b[0] + b[1]) / 2, mLng = (b[2] + b[3]) / 2, out = [];
      var parts = await Promise.all([[b[0], mLat, b[2], mLng], [b[0], mLat, mLng, b[3]], [mLat, b[1], b[2], mLng], [mLat, b[1], mLng, b[3]]].map(function (q) { return xomSquare(q, depth + 1); }));
      parts.forEach(function (p) { out = out.concat(p); });
      return out;
    }
    return list;
  }
  var xomPending = {},xomFailed=new Set();
  function xomCell(k) {
    var o = A.KV.get('xom', k, XOM_DAYS * 24 * 3600e3); if (o) return Promise.resolve(o.v);
    if(xomFailed.has(k))return Promise.resolve(null);
    if (xomPending[k]) return xomPending[k];
    var ij = k.split(':').map(Number), m = 0.01;
    var b = [ij[0] * XOM_CELL - m, (ij[0] + 1) * XOM_CELL + m, ij[1] * XOM_CELL - m, (ij[1] + 1) * XOM_CELL + m];
    return (xomPending[k] = xomSquare(b, 0).then(function (list) { A.KV.put('xom', k, list); delete xomPending[k]; return list; },
      function (e) { delete xomPending[k]; xomFailed.add(k);xomWarn(String(e)); return null; }));
  }
  // one line per failure kind a minute (a 403 on every square was 242 identical lines in a phone log)
  var xomLast = { e: '', t: 0, n: 0 };
  function xomWarn(e) {
    if (e === xomLast.e && Date.now() - xomLast.t < 60e3) { xomLast.n++; return; }
    LG.warn('stations', 'ExxonMobil station finder', xomLast.n ? { error: e, suppressedBefore: xomLast.n } : e);
    xomLast = { e: e, t: Date.now(), n: 0 };
  }
  /** Mark each Exxon / Mobil station: wplus true (listed with Walmart+), false (listed without), or unknown. -> how many changed. */
  async function xomCheck(list) {
    if (S.xomCheck === false || !list || !list.length) return 0;
    var cells = {};
    list.forEach(function (s) {
      if ((s.brand !== 'exxon' && s.brand !== 'mobil') || s.lat == null) return;
      var k = Math.floor(s.lat / XOM_CELL) + ':' + Math.floor(s.lng / XOM_CELL);
      (cells[k] = cells[k] || []).push(s);
    });
    var changed = 0, t0 = Date.now(), not = 0, verified = 0;
    await Promise.all(Object.keys(cells).map(async function (k) {
      var locs = await xomCell(k); if (!locs) return; verified++;
      cells[k].forEach(function (s) {
        var best = null, bd = 1e9;
        locs.forEach(function (l) { var d = P.haversineMi(s.lat, s.lng, l[0], l[1]); if (d < bd) { bd = d; best = l; } });
        var v = best && bd <= 0.2 ? !!best[2] : undefined;
        if (best && bd <= 0.2 && best[3]) s.altName = best[3];   // the station's own name in ExxonMobil's finder
        if (v === false) not++;
        if (s.wplus !== v) { s.wplus = v; changed++; }
      });
    }));
    if (Object.keys(cells).length) LG.info('stations', 'Walmart+ at Exxon/Mobil check finished', { squares: Object.keys(cells).length, verifiedSquares:verified, unavailableSquares:Object.keys(cells).length-verified, notInProgram: not, ms: Date.now() - t0 });
    return changed;
  }
  window.__xom = xomCheck;
  // the check on exxon.com done: unblock and retry the squares that failed (the note's Retry, when one is showing)
  window.addEventListener('xomverified',function(){xomBlocked=false;xomUnavailable=false;var b=document.querySelector('[data-retry-xom]');if(b&&!b.disabled)b.click();else xomFailed.clear();});

  /** EV / fuel-cell car: chargers or hydrogen stations near each route (DOE station finder) instead of gas prices. */
  function serviceMin(p,kind) { return p.stops.reduce(function (a, s) { return a + T.serviceMinutes(s,kind); }, 0)+(p.destinationCharges||[]).reduce(function(n,c){return n+c.minutes;},0); }
  /** Charging networks to use (S.trip.evNetworksOff): the ones Gasket reads prices from first, the rest dimmed but choosable; each A–Z. */
  function netListHtml(){var off=S.trip.evNetworksOff||{},row=function(x,disabled){return '<label class="nf chk"><span>'+esc(x[1])+'</span><input type="checkbox" data-net="'+x[0]+'"'+(disabled?' disabled':AltFuel.netEnabled(x[0],off)?' checked':'')+'></label>';};
    return '<div class="sub-h">Charging networks '+A.qBtn('Price, charging level and connector must match. Default networks have straightforward published rates. Other readable networks need tariff validation; upper estimates are labeled, not promised arrival prices. Guest sources require the optional add-on in Settings → Connections. Networks with no price reader are unavailable, including in saved trips. Availability is optional. Hotel/dealership charging is never assumed free.')+'</div><div id="tNetworks"><div class="lead small keep">Published prices · on by default</div>'+AltFuel.NET_PRICED.map(function(x){return row(x,false);}).join('')+'<div class="net-review"><div class="lead small keep">Tariff validation · optional</div>'+(AltFuel.NET_REVIEW||[]).map(function(x){return row(x,false);}).join('')+'</div><div class="net-unpriced"><div class="lead small keep">Unavailable · no reliable price reader</div>'+AltFuel.NET_OTHER.map(function(x){return row(x,true);}).join('')+'</div><div class="net-hosted"><div class="lead small keep">Potentially complimentary · verify access & price</div>'+AltFuel.NET_HOSTED.map(function(x){return row(x,false);}).join('')+'</div></div>';}
  /** When you get there: an EV starts on "a destination has a charger" until you pick (arriveSet); gas never has that choice. */
  // Before 0.0.616 arrive 'full' meant the final destination only: that's fullEnd now.
  // The final destination's choice is "fill up near the end" (top-ups go with it). 0.0.616's fullEnd / older arrive 'full' are its default.
  // Destination charging as the planner sees it (EVCharging.policies reads trip.arrive itself). Not arriveNow(): that sets an EV's
  // unset arrive to 'destination' as a side effect, and from makeBaseOpts that made policies throw "Select at least one destination
  // that has a charger" on a trip planned without visiting Parameters (0.0.621 CI: window-ev-estimate-ui, autotrip-ui).
  function evDestCharging(){return KIND()==='ev'&&S.trip.arrive==='destination';}
  function fullEndOn(){var t=S.trip;if(t.arrive==='full'){t.arrive='buffer';t.fullEnd=true;}if(evDestCharging())return false;var end=Arrivals.list(route&&route.stops||[]).filter(function(x){return x.end;})[0];return Arrivals.mode(t,end)==='fill';}
  // Planner options from the per-destination choices (arrivals.js); none while EV destination charging is on.
  function arrivalOpts(m){var none={lastFull:false,fullLegsAt:null,extraAt:null,extraEndGal:0,anyFill:false};if(!m)return none;var o=Arrivals.opts(S.trip,route&&route.stops||[],m.legEnds,m.combGpm);return evDestCharging()?none:o;}
  function arrivalRowsHtml(kd){
    var t=S.trip,items=tmpl?[{key:'leg',end:false,stop:null},{key:'end',end:true,stop:null}]:Arrivals.list(route&&route.stops||[]),mid=items.length>1;
    return items.map(function(it){var m=Arrivals.mode(t,it),name=tmpl?(it.end?'Final destination':'Destinations along the way'):it.end?(t.returnTrip?(t.returnTo?'Back at '+stopName(t.returnTo):'Back at the start'):mid?'Final destination':'Your destination')+(it.stop&&!t.returnTrip?' \u00b7 '+stopName(it.stop):''):stopName(it.stop);
      return '<div class="arr-dest" data-arr="'+esc(it.key)+'"><div class="arr-name">'+esc(name)+'</div><div class="seg2 arrive-seg">'+Arrivals.MODES.map(function(x){return '<button type="button" data-am="'+x+'"'+(m===x?' class="on"':'')+'>'+esc(Arrivals.label(x,kd))+'</button>';}).join('')+'</div>'+
        '<label class="nf arr-extra'+(m==='extra'?'':' hidden')+'" data-arr-extra><span>Extra miles to drive around there</span><input type="number" min="1" max="500" step="1" inputmode="decimal" data-arr-mi value="'+esc(Arrivals.extraMi(t,it))+'"></label></div>';}).join('');
  }
  // Reopening a saved trip asks which destination you're leaving from. One part-way makes a new trip from there (leavetrip.js,
  // docs/LEAVE_NEW_TRIP.md): owner, after 0.0.679. Not asked for a trip with no destination along the way.
  // UI tests set window.__noLeaveAsk (tests/onboarding-ui.js) so the dialog doesn't cover the pages they drive.
  function askLeaving(){
    if(window.__noLeaveAsk||!route||!route.stops)return null;
    var items=Arrivals.list(route.stops).filter(function(x){return !x.end;});if(!items.length)return null;
    var mine=route;
    var opt=function(key,name,sub){return '<label class="leave-opt"><input type="radio" name="leaveFrom" value="'+esc(key)+'"'+(key===''?' checked':'')+'><span>'+esc(name)+(sub?'<small>'+esc(sub)+'</small>':'')+'</span></label>';};
    var asked=A.confirmDel({always:true,title:'Where are you leaving from?',goClass:'primary',action:'Continue',no:'Not now',
      body:'<div class="leave-list">'+opt('',stopName(route.stops[0]),'The start: plan the whole trip')+items.map(function(it){return opt(it.key,stopName(it.stop),'');}).join('')+'</div>'+
        '<div id="leaveFuelBox" class="hidden"><div class="leave-q">How much '+fuelWord()+' do you have now?</div><div id="leaveFuel"></div></div>'});
    var draft=Object.assign({},fuel()),gauge=$('leaveFuel');
    if(gauge)FuelGauge.render(gauge,{kind:KIND(),tank:Garage.tank(),mpu:Garage.carModel().comb,unit:UN(),fuel:draft,onChange:function(f){draft=f;}});
    Array.prototype.forEach.call(document.querySelectorAll('#cfm input[name="leaveFrom"]'),function(r){r.onchange=function(){show($('leaveFuelBox'),!!r.value&&r.checked);};});
    return asked.then(async function(ok){
      var pick=document.querySelector('#cfm input[name="leaveFrom"]:checked'),it=pick&&pick.value&&items.find(function(x){return x.key===pick.value;});
      if(!ok||!it||route!==mine)return false;
      var choice=await askNewTrip(it,draft);
      if(!choice||route!==mine)return false;
      return leaveFrom(it,draft,choice==='delete');
    });
  }
  function fuelWord(){return KIND()==='ev'?'charge':KIND()==='h2'?'hydrogen':'gas';}
  /** A new trip will be made: keep the old one, delete it, or neither (null: nothing changes). */
  function askNewTrip(it,f){
    return new Promise(function(resolve){
      var tank=Garage.tank(),mpu=Garage.carModel().comb,mi=FuelGauge.math.miles(FuelGauge.math.norm(f,KIND(),''),tank,mpu),pct=mi>0&&tank>0&&mpu>0?Math.round(Math.min(1,mi/(tank*mpu))*100):0;
      var rests=windows&&windows.enabled()&&modeRests(),bg=document.createElement('div');bg.className='cfm-bg';bg.id='leaveNew';
      bg.innerHTML='<div class="cfm" role="alertdialog" aria-modal="true" aria-labelledby="leaveNewT"><div class="cfm-t" id="leaveNewT">Create a new trip?</div><div class="cfm-b"><p>Gasket will create a new trip from <b>'+esc(stopName(it.stop))+'</b> with '+(mi>0?'the '+fuelWord()+' you have now: about '+Math.round(mi)+' mi ('+pct+'%)':'no '+fuelWord()+' level yet; you\u2019ll enter it in Parameters')+'. It gets new routes and has only what comes after that stop.</p>'+
        (rests?'<p>It can\u2019t tell how long you\u2019ve already driven today, so your first rest may be planned too late.</p>':'')+'<p>Do you want to delete the old trip?</p></div>'+
        '<div class="cfm-btns leave-btns"><button class="btn primary" data-leave="keep">Keep the old trip</button><button class="btn cfm-go" data-leave="delete">Delete the old trip</button><button class="btn tonal" data-leave="">Cancel</button></div></div>';
      document.body.appendChild(bg);requestAnimationFrame(function(){bg.classList.add('on');});
      var done=function(v){window.__cfmClose=null;bg.classList.remove('on');setTimeout(function(){bg.remove();},160);resolve(v||null);};
      window.__cfmClose=function(){done(null);};
      bg.onclick=function(e){var b=e.target.closest('[data-leave]');if(b)done(b.dataset.leave);else if(e.target===bg)done(null);};
      bg.querySelector('[data-leave="keep"]').focus();
    });
  }
  function modeRests(){var c=windows.config();return c.planningMode==='overnight'||!!(window.DaytimeRest&&DaytimeRest.on(c))||!!(hoursUI&&hoursUI.on());}
  /**
   * Makes the new trip: its roads, then its saved record, and only then deletes the old one (del). Until it is saved the old
   * record isn't touched, and if anything fails the old trip is put back on screen as it was.
   */
  async function leaveFrom(it,level,del){
    if(jobBlocks()||busy)return false;
    comparePersistNow();clearTimeout(restSaveTimer);restSaveTimer=null;
    var car=Garage.car(),oldId=route.histId,was={trip:VehicleCompare.clone(S.trip),answers:S.trip.routeChoices,demoFuel:car.demoFuel,route:route,model:model,rawRoute:rawRoute,result:result,replay:replay,alts:alts,altSel:altSel,altSure:altSure,step:step,autoRoute:autoRoute,truckFail:truckFail,stale:modelStale,
      choice:[choiceOwner,choiceSavedId,choiceChecked,choiceReviewedAt,routeReview,choiceComplete,choicePool],rest:restDraft};
    var clearMap=function(){resetSteps();layer.clearLayers();drawn={};routeBounds=null;userMoved=false;clearTimeout(staleT);},made=null,mine=null;
    try{
      if(windows&&windows.enabled())windows.config();   // older saved windows get their time zone before they are read
      made=LeaveTrip.build({stops:route.stops,index:it.index,trip:S.trip,now:Date.now(),evSignature:window.EVCharging&&EVCharging.signature,phev:!!phevCfg()});
      Object.assign(S.trip,made.set);made.drop.forEach(function(k){delete S.trip[k];});
      S.trip.fuel=level;if(car.demoFuel)car.demoFuel=Object.assign({},level);syncMilesLeft();
      resetChoices();resetAdjust();adjustError='';evRecovery=null;restDraft=null;parsing=null;opened={};modelStale=false;
      mine=route=TripStops.seal({stops:made.stops,avoid:Object.assign({},S.trip.avoid),mode:'drive',typed:true});
      if(S.trip.restTraffic)S.trip.restTraffic.sig=restSegSig();
      model=null;rawRoute=null;result=null;replay=null;alts=[];altSel=0;altSure=false;freshRoutes=true;autoRoute=false;
      clearMap();step=ST_ROUTE;renderStep();
      await go(true);
      if(route!==mine)return false;   // you started something else meanwhile: the old trip is still saved
      if(!model)throw Error(routeError||'The new route couldn\u2019t be made.');
      if(S.trip.evDestinations)S.trip.evDestinations.signature=EVCharging.signature(route.stops);   // looking an address up can complete it
      if(S.trip.restTraffic)S.trip.restTraffic.sig=restSegSig();
      histSpare=1;   // the new trip never pushes a saved trip out before the old one is gone, or the old one at all
      try{saveTrip({official:[],google:[],kind:KIND(),unsearched:true},[]);}finally{histSpare=0;}
      var kept=A.KV.get('trips','trip|'+route.histId);
      if(!kept||!kept.v||!histIndex().some(function(x){return x.id===mine.histId;}))throw Error('The new trip couldn\u2019t be saved.');
    }catch(e){
      LG.warn('trip','New trip from a stop not made; the old trip is unchanged',{reason:e.message||String(e)});
      if(mine&&route!==mine)return false;
      S.trip=was.trip;Object.defineProperty(S.trip,'routeChoices',{value:was.answers,writable:true,configurable:true,enumerable:false});
      if(was.demoFuel)car.demoFuel=was.demoFuel;
      route=was.route;model=was.model;rawRoute=was.rawRoute;result=was.result;replay=was.replay;alts=was.alts;altSel=was.altSel;altSure=was.altSure;autoRoute=was.autoRoute;truckFail=was.truckFail;modelStale=was.stale;restDraft=was.rest;freshRoutes=false;
      choiceOwner=was.choice[0];choiceSavedId=was.choice[1];choiceChecked=was.choice[2];choiceReviewedAt=was.choice[3];routeReview=was.choice[4];choiceComplete=was.choice[5];choicePool=was.choice[6];
      clearMap();step=was.step;
      if(!window.__tripPrefsHeld&&window.TripPrefs){parkedPrefs={route:route,prefs:TripPrefs.read(S)};defaultsKeepCar();}   // closed while it was working
      A.save();if(!$('trip').classList.contains('hidden'))renderStep();
      await A.confirmDel({always:true,singleAction:true,title:'The new trip wasn\u2019t created',body:'<p>'+esc(e.message||String(e))+'</p><p>Your old trip is unchanged. To try again, open it from Recent trips.</p>',action:'OK',goClass:'primary'});
      return false;
    }
    compareReset();
    if(del&&oldId&&oldId!==route.histId)histRemove(oldId);else histTrim(oldId);
    LG.info('trip','New trip made from a stop',{leg:it.leg+1,stops:route.stops.length,oldDeleted:!!del,restsPast:made.restsPast,timesPast:made.timesPast.length});
    step=rank(reach())<rank(ST_ROUTE)?ST_GARAGE:ST_ROUTE;A.save();if(!$('trip').classList.contains('hidden'))renderStep();
    var gone=[];if(made.restsPast)gone.push(made.restsPast===1?'a rest stop':made.restsPast+' rest stops');if(made.timesPast.length)gone.push('your times for '+made.timesPast.join(', '));
    if(gone.length)await A.confirmDel({always:true,singleAction:true,title:'Some times had already passed',body:'<p>The new trip leaves out '+esc(gone.join(' and '))+'. Check Timing before you plan it.</p>',action:'OK',goClass:'primary'});
    else toastMsg('New trip saved. The old trip was '+(del?'deleted.':'kept.'));
    return true;
  }
  function arriveNow(){var t=S.trip,a=t.arrive;if(a==='full'){t.arrive='buffer';t.fullEnd=true;a='buffer';}if(KIND()==='ev'&&!t.arriveSet){t.arrive='destination';return 'destination';}return a==='full'||a==='destination'&&KIND()==='ev'?a:'buffer';}
  /** What's already in the tank / battery cost, typed per fuel kind (a gas price is never a $/kWh). */
  function tankPriceKey(){var k=KIND();return k==='gas'?'tankPrice':k+'TankPrice';}
  function startRate(p){var tp=KIND()==='gas'?parseFloat(S.trip.tankPrice):0;return tp>0?tp:KIND()==='ev'&&evRates&&evRates.all?evRates.all:p.refPrice;}
  var evRates=null;   // this route's published charger rates (ChargerData.routeRates), for unpriced chargers and the battery's energy
  function evGuess(dc,fallback){var r=evRates;if(r&&(dc?r.dc:r.ac))return {price:dc?r.dc:r.ac,label:'Typical published '+(dc?'fast-charging':'Level 2')+' rate on this route ('+(dc?r.nDc:r.nAc)+' chargers; estimate)'};if(r&&r.all)return {price:r.all,label:'Typical published charging rate on this route ('+(r.nDc+r.nAc)+' chargers; estimate)'};return {price:fallback,label:'Typical public charging rate estimate'};}
  // Raw discovery, not planner candidates: changing charge/buffer/network settings
  // must re-filter and re-project. Keep each leg so switching combinations reuses it.
  var altSearches=new Map(),altPricePasses=new Map();
  // Gas reconciliation combines pump-grade prices, not network tariffs. Keep EV
  // identities separate and retain the newest enriched price when routes overlap.
  function mergeRouteStations(rows){
    if(KIND()!=='ev')return P.mergeSites(P.reconcileStations(rows));
    var known=new Map();rows.forEach(function(st){var prior=known.get(st.id),copy=Object.assign({},prior||{},st);if(prior&&prior.netPrice&&(!st.netPrice||(+prior.netPrice.t||0)>(+st.netPrice.t||0))){copy.netPrice=prior.netPrice;copy.tariffV2=prior.tariffV2;if(prior.netPrice.src==='flo')copy.units=prior.units;}known.set(st.id,copy);});return Array.from(known.values());
  }
  function altInventoryScope(){return VehicleCompare.key([KIND(),KIND()==='ev'?AltFuel.compatiblePlugs(Garage.car(),Garage.plugs(Garage.car())):null,/tesla/i.test(Garage.car().make||''),S.trip.evChargers,S.evUseDOE,S.evUseOCM]);}
  // Discover for the largest supported detour once; the planner still enforces
  // the user's chosen minutes. Include the candidate model's one-minute overhead.
  function altCorridor(){return KIND()==='ev'?(30-1)*25/60/2/1.3:8;}
  function savedAltInventory(saved,rr,corridor){
    if(!saved||!rr||!saved.stations||saved.stations.kind!==KIND())return null;
    var sig=altSig(rr),geometry=rr.polyline&&rr.polyline.encodedPolyline,scope=altInventoryScope(),g=(saved.stations.google||[]).find(function(g){return (g.sig||(saved.alts&&saved.alts[g.k]?altSig(saved.alts[g.k]):''))===sig&&(!g.geometry||g.geometry===geometry)&&(!g.coverage||g.coverage.scope===scope&&g.coverage.corridor>=corridor&&g.coverage.complete);});
    if(!g)return null;
    var rows=(saved.stations.official||[]).concat(g.list||[]);
    // Legacy saves lack coverage metadata. An empty placeholder is not proof of a scan.
    if(!g.coverage&&!rows.length)return null;
    if(!g.coverage&&rows.some(function(st){return st.netPrice&&st.netPrice.src==='tesla'&&(/Tesla-owner/.test(st.netPrice.label||'')?!/tesla/i.test(Garage.car().make||''):/non-Tesla/.test(st.netPrice.label||'')&&/tesla/i.test(Garage.car().make||''));}))return null;
    return mergeRouteStations(rows);
  }
  async function gatherAlt(models, pg, dbgS,replay,rawRoutes,force) {
    var kd = KIND(), c = Garage.car(), plugs = kd === 'ev' ? Garage.plugs(c) : null, corridor = altCorridor();
    if(kd==='ev')plugs=AltFuel.compatiblePlugs(c,plugs);
    var price = ChargerData.referencePrice(kd), tv = 0;
    var notes = [], per = [], raw = [], skippedPrices=0,discoveryIncomplete=false,priceKeys=[],priceReused=[];
    dbgS.started = new Date().toISOString(); dbgS.kind = kd;
    for (var mi = 0; mi < models.length; mi++) {
      var list = [], m = models[mi];
      var priceKey=JSON.stringify([kd,T.encodePolyline(m.pts),c.id,c.make,c.plug,c.adapter,c.acAdapter,c.dcKw,c.acKw,plugs,S.trip.evChargers,S.trip.evNetworksOff,S.evUseDOE,S.evUseOCM,S.evRefreshPrices,S.nrelKey,S.ocmKey,S.evNetPrices,S.evPriceAgeHours,S.evGuestApps]);
      priceKeys.push(priceKey);var priced=altPricePasses.get(priceKey),reusePrices=!replay&&force!==true&&force!=='discover'&&priced&&Date.now()-priced.at<10*60e3&&priced.corridor>=corridor;
      var stored=replay&&replay.saved&&savedAltInventory(replay.saved,rawRoutes&&rawRoutes[mi],corridor);
      try {
        if(force==='prices')list=stored||replay&&replay.localOnly&&(replay.google[mi]||{}).list||window.StationStore&&StationStore.routeRows([m],T,corridor,kd,StationStore.priceScope(c))||[];
        else if(stored){list=stored.map(function(st){return Object.assign({},st);});priceReused[mi]=true;if(notes.indexOf('Saved station prices reused with their original timestamps. Use Refresh to request updated prices.')<0)notes.push('Saved station prices reused with their original timestamps. Use Refresh to request updated prices.');LG.info('stations','Reusing saved route inventory and prices',{kind:kd,stations:list.length,ageSec:Math.round((Date.now()-replay.saved.t)/1000)});}
        else if(reusePrices){list=priced.rows.map(function(st){return Object.assign({},st);});notes=Array.from(new Set(notes.concat(priced.notes)));priceReused[mi]=true;LG.info('stations','Reusing completed charger price pass',{stations:list.length,ageSec:Math.round((Date.now()-priced.at)/1000)});}
        else if(replay&&replay.localOnly)list=(replay.google[mi]||{}).list||[];
        else {
          var rr=rawRoutes&&rawRoutes[mi],pieces=rr&&rr._sel&&legsMode()&&(m.legEnds||[]).length>1?rr._sel.map(function(k,i){return route.legs[i].alts[k];}):[rr];
          for(var ai=0;ai<pieces.length;ai++){
            var a=pieces[ai];if(a&&a._leg!=null&&legsMode())a=route.legs[a._leg].alts[a._sel[a._leg]];
            var cm=pieces.length>1?hzModel(a):m;
            var key=JSON.stringify([kd,a&&a.polyline&&a.polyline.encodedPolyline||cm.pts,plugs,S.trip.evChargers,S.evUseDOE,S.evUseOCM,S.evRefreshPrices,S.nrelKey,S.ocmKey]);
            var hit=altSearches.get(key),reuse=force!==true&&force!=='discover'&&hit&&Date.now()-hit.at<3600e3&&hit.corridor>=corridor;
            var rows=reuse?hit.rows:await AltFuel.alongRoute(cm,kd,plugs,corridor,function(f){pg((mi+(ai+f)/pieces.length)/models.length,kd==='ev'?'Finding compatible chargers':'Finding hydrogen stations');},S.trip.evChargers,force===true||force==='discover');
            if(!reuse&&!jobCancel){altSearches.delete(key);altSearches.set(key,{at:Date.now(),corridor:corridor,rows:rows});while(altSearches.size>64)altSearches.delete(altSearches.keys().next().value);}
            if(reuse)LG.info('stations','Reusing completed route discovery',{kind:kd,stations:rows.length,ageSec:Math.round((Date.now()-hit.at)/1000)});
            // Website enrichment (including owner-specific Tesla tariffs and FLO
            // connector details) belongs to this run, not the raw coverage cache.
            list=list.concat(rows.map(function(st){return Object.assign({},st);}));
          }
          list=Array.from(new Map(list.map(function(st){return [st.id,st];})).values());
        }
      }
      catch (e) { discoveryIncomplete=true;list=list.concat(e.stations||[]);if (notes.indexOf(e.message) < 0) notes.push(e.message); LG.warn('stations', e.message); }
      if(window.StationStore){var ids=new Set(list.map(function(s){return s.id;})),shared=StationStore.routeRows([m],T,corridor,kd,StationStore.priceScope(c)).filter(function(s){return ids.has(s.id);});list=mergeRouteStations(shared.concat(list));if(kd==='ev')StationStore.observe(list,kd);}
      if(queueWorking&&kd==='ev'&&!(replay&&replay.localOnly))priceReused[mi]=list.every(function(st){return st.netPrice&&P.priceFresh({updated:st.netPrice.t},S.evPriceAgeHours||24);});
      raw.push(list);
    }
    // Use the route's published rates first, then the regional or published reference estimate.
    // Inventory searches can return thousands of sites outside the actual corridor.
    // Project once, before expensive website reads; reuse those projections below.
    var projectionAt=Date.now(),projections=[];
    for(var ri=0;ri<raw.length;ri++){var pp=[];for(var rj=0;rj<raw[ri].length;rj++){var st0=raw[ri][rj];pp.push(T.projectLegs(models[ri],{lat:st0.lat,lng:st0.lng},corridor));if(rj%100===99)await breathe();}projections.push(pp);}
    if(kd==='ev'&&window.EVPrices&&EVPrices.trackChargePoints){if(cpRetryRoute!==route){cpRetryRoute=route;cpRetryPool.clear();}raw.forEach(function(list){list.forEach(function(st){cpRetryPool.set(st.id,st);});});EVPrices.trackChargePoints(Array.from(cpRetryPool.values()).filter(function(st){return AltFuel.netAllowed(st);}));}
    var kinds=raw.map(function(list,i){return list.map(function(st,j){return kd==='ev'&&projections[i][j].length&&AltFuel.netAllowed(st)?AltFuel.charging(st,c,S.trip.evChargers,plugs):null;});});   // unticked networks: never a stop
    LG.debug('stations','Route corridor projection',{models:models.length,inventory:raw.map(function(l){return l.length;}),compatible:kinds.map(function(l){return l.filter(Boolean).length;}),ms:Date.now()-projectionAt,priceProjectionOnly:!!(replay&&replay.skipNetworkPrices)});
    // the networks' own published prices (Tesla, IONNA, Blink), once per station even when routes share it
    var evSkip=!!replay&&batchSkipsPrices()||pricesSkipped;if(kd==='ev'&&evSkip)LG.info('stations','Charger network prices skipped; planning with saved prices',{batch:batchSkipsPrices()});
    if(kd==='ev'&&window.EVPrices&&!evSkip&&models.some(function(_,i){return !priceReused[i];})&&!(replay&&replay.skipNetworkPrices)){var seenNet={},items=[];raw.forEach(function(list,i){if(priceReused[i])return;list.forEach(function(st,j){var ch=kinds[i][j];if(ch&&!seenNet[st.id]&&(force===true||force==='prices'||!st.netPrice||!P.priceFresh({updated:st.netPrice.t},S.evPriceAgeHours||24))){seenNet[st.id]=1;items.push({st:st,dc:ch.level==='dc_fast',kw:ch.kw});}});});
      try{var np=await priceUpdate(function(){return EVPrices.annotate(items,c,function(f,left){pg(Math.min(.99,f),'Getting charger prices from the networks'+(left?' · '+left:''));},force===true||force==='prices');});np.notes.forEach(function(n){if(notes.indexOf(n)<0)notes.push(n);});dbgS.netPrices=np.priced;var byId={};items.forEach(function(x){if(x.st.netPrice)byId[x.st.id]=x.st.netPrice;});raw.forEach(function(list){list.forEach(function(st){if(byId[st.id])st.netPrice=byId[st.id];});});}catch(e){LG.warn('stations','Charger network prices failed: '+e.message);}}
    if(kd==='ev'&&window.EVPrices&&!evSkip&&models.some(function(_,i){return !priceReused[i];})&&!(replay&&replay.skipNetworkPrices)){var floUnits={};items.forEach(function(x){if(x.st.netPrice&&x.st.netPrice.src==='flo')floUnits[x.st.id]=x.st.units;});raw.forEach(function(list,i){list.forEach(function(st,j){if(floUnits[st.id]){st.units=floUnits[st.id];kinds[i][j]=AltFuel.charging(st,c,S.trip.evChargers,plugs);}});});}
    if(kd==='ev'&&typeof items!=='undefined'){var enriched={};(items||[]).forEach(function(x){if(x.st.tariffV2)enriched[x.st.id]=x.st;});raw.forEach(function(list,i){list.forEach(function(st,j){var e=enriched[st.id];if(e){st.tariffV2=e.tariffV2;st.units=e.units;kinds[i][j]=AltFuel.charging(st,c,S.trip.evChargers,plugs);}});});}
    evRates=kd==='ev'&&window.ChargerData&&ChargerData.routeRates?ChargerData.routeRates([].concat.apply([],raw.map(function(list,i){return list.map(function(st,j){var ch=kinds[i][j];return ch?{st:st,kw:ch.kw,dc:ch.level==='dc_fast'}:null;}).filter(Boolean);}))):null;
    for (mi = 0; mi < models.length; mi++) {
      var list = raw[mi], m = models[mi];
      var hydrogenRates=kd==='h2'?list.map(function(st,i){return projections[mi][i].length?ChargerData.hydrogenRate(st):null;}).filter(Number.isFinite).sort(function(a,b){return a-b;}):[];
      var h2Estimate=hydrogenRates.length?(hydrogenRates[Math.floor((hydrogenRates.length-1)/2)]+hydrogenRates[Math.floor(hydrogenRates.length/2)])/2:price;
      var cands = [];
      for (var si = 0; si < list.length; si++) {
        var st = list[si],charging=kinds[mi][si];if(kd==='ev'&&st.netPrice&&st.netPrice.src==='flo')charging=AltFuel.charging(st,c,S.trip.evChargers,plugs);if(kd==='ev'&&!charging)continue;
        var h2Published=kd==='h2'?ChargerData.hydrogenRate(st):null;
        var guess=kd==='ev'?evGuess(charging.level==='dc_fast',price):{price:h2Published??h2Estimate,label:h2Published!=null?'Published hydrogen rate':'Typical hydrogen price estimate'};
        var eta=departAt().getTime()+m.timeTo((projections[mi][si][0]||{}).along||0)*1000;
        var tariff=kd==='ev'&&window.ChargerData?ChargerData.tariff(st,guess.price,charging.kw,eta):{price:guess.price,known:h2Published!=null,estimated:h2Published==null,label:guess.label,updated:null};
        if(kd==='ev'&&(!AltFuel.netAllowed(st)||(!tariff.known||tariff.complete===false)&&S.evAllowUnknownPrices!==true)){skippedPrices++;continue;}
        if(tariff.estimated&&tariff.price===guess.price&&tariff.label==='Your charging-price estimate')tariff.label=guess.label;
        var prs = projections[mi][si];
        for (var pi = 0; pi < prs.length; pi++) {
          var pr = prs[pi], det = 2 * pr.offset * 1.3 + (pr.offset > 0.15 ? 0.2 : 0), kw = charging?charging.kw:0;
          cands.push({ id: pr.leg ? st.id + '@' + pr.leg : st.id, d: pr.along, offset: pr.offset, detourMi: det, detourMin: det < 0.15 ? 0 : det / 25 * 60 + 1, detourExact: false,
            price: tariff.price, priceKnown:tariff.known===true&&tariff.complete!==false,sessionFee:kd==='ev'?tariff.fee||0:0,tariffOffer:kd==='ev'&&st.tariffV2?st.tariffV2.offer:null, freeCharging:kd==='ev'&&tariff.known&&tariff.price===0,kw: kw, stationKw:charging&&charging.stationKw,chargeLevel:charging&&charging.level,powerShare:st.powerShare,billingBasis:st.billingBasis,timeCost: kw ? tv / kw : 0, station: st, lat: st.lat, lng: st.lng, leg: pr.leg,
            calc: { base: tariff.price, final: tariff.price, est: tariff.estimated, stale: kd==='ev'&&(!tariff.updated||Date.parse(tariff.updated)>Date.now()||Date.now()-Date.parse(tariff.updated)>(+S.evPriceAgeHours||24)*3600e3), updated: tariff.updated?Date.parse(tariff.updated)||null:null, notes: [],
              steps: [{ label: tariff.label, kind: 'base', amount: tariff.price }] } });
        }
      }
      // A faster charger nearby may exceed the detour limit or be just out of reach.
      // Keep compatible alternatives instead of discarding slower, reachable stops in 3-mile bins.
      per.push({ cands: cands, notes: notes, unpriced: 0, stale: 0, grade: Garage.grade(), unpricedCands: [],incomplete:discoveryIncomplete });
    }
    if (kd === 'ev') {if(skippedPrices)notes.push('Chargers without published prices were excluded. To include estimated costs, enable them in Settings → Connections.');notes.push('Recent published prices are preferred; older or undated rates may be needed. Rates are not live: confirm prices, access and available stalls with the network.');var fd=!S.trip.departNow&&futureDepart();if(fd&&fd.getTime()>Date.now())notes.push('Leaving '+fd.toLocaleString()+' — prices may change by then.');}
    if(kd==='ev'&&!discoveryIncomplete&&!jobCancel&&!evSkip&&!pricesSkipped)raw.forEach(function(list,i){if(priceReused[i])return;altPricePasses.delete(priceKeys[i]);altPricePasses.set(priceKeys[i],{at:Date.now(),corridor:corridor,rows:list.map(function(st){return Object.assign({},st);}),notes:notes.slice()});while(altPricePasses.size>64)altPricePasses.delete(altPricePasses.keys().next().value);});
    if(window.StationStore)raw.forEach(function(list){StationStore.observe(list,kd,kd==='ev'?StationStore.priceScope(c):null);});
    dbgS.stations = raw.map(function (l) { return l.length; });
    pg(1, 'Choosing stops');
    return { per: per, cachedAgeMs: 0, raw: { official: [], google: raw, kind: kd,incomplete:discoveryIncomplete||jobCancel } };
  }
  async function gatherAll(models, pg, dbgS, force, replay, ks,areaPlan) {
    if (KIND() !== 'gas') return gatherAlt(models, pg, dbgS,replay,(ks||[]).map(function(k){return alts[k];}),force);
    if(!(replay&&replay.localOnly)&&S.xomCheck!==false)scanPending('discounts','Checking station discount eligibility',15);
    var KV = A.KV, notes = [], official = [], siteOk = [], perModel = models.map(function () { return []; }), guessed = [];
    var webDiscovery=force==='discover'||force==='discover-cache'||force!==true&&(!S.apiKey||S.keylessRegular),cellApi=!webDiscovery&&window.StationStore&&N.fetchStationCell;
    if (replay) {
      // Keep saved station discovery; batches update expired prices separately below.
      official = window.PriceHistoryRecovery?PriceHistoryRecovery(replay.official||[]):(replay.official || []).slice();
      perModel = (ks || []).map(function (k, mi) {
        var sg = altSig(alts[k]), hit = (replay.google || []).filter(function (g) { return g.sig ? g.sig === sg : g.k === k; })[0];
        if (hit) return window.PriceHistoryRecovery?PriceHistoryRecovery(hit.list):hit.list.slice();
        if (!replay.localOnly) guessed[mi] = true;   // never searched (while your route was): the comparison asks before trusting it
        // a route it didn't check then: every station it found, with Google's exact detours dropped (they were for another route)
        var all = []; (replay.google || []).forEach(function (g) { g.list.forEach(function (st) { var c = Object.assign({}, st); delete c.detourExact; delete c.detourMi; all.push(c); }); });
        return all;
      }).map(function (list) { return P.mergeSites(P.reconcileStations(list)); });   // trips saved before 0.0.188 listed shared stations twice
      while (perModel.length < models.length) perModel.push([]);
      if (guessed[0]) guessed = [];   // your own route has no list of its own either: an older save, not one route missing
    }
    if(queueWorking&&replay&&!replay.localOnly){
      var allSaved=official.concat.apply(official,perModel),staleSaved=allSaved.filter(function(s){return KeylessGas.needsPriceRefresh(s,gradeOf(),S.staleHours);});
      if(staleSaved.length&&(batchSkipsPrices()||pricesSkipped)){LG.info('stations','Batch cached-price check',{reused:allSaved.length,expired:staleSaved.length,updated:0,skipped:true});notes.push('Planned with saved prices; '+staleSaved.length+' are older than your '+(S.staleHours||24)+'-hour setting.');}
      else if(staleSaved.length){
        var uniqueSaved=Array.from(new Map(staleSaved.map(function(s){return [KeylessGas.knownKey(s),s];})).values());
        var refreshed=await priceUpdate(function(){return KeylessGas.refreshKnown(uniqueSaved,function(f,text){pg(f*.8,text);},[],gradeOf());}),bySaved=new Map(refreshed.stations.map(function(s){return [KeylessGas.knownKey(s),s];}));
        official=official.map(function(s){return bySaved.get(KeylessGas.knownKey(s))||s;});perModel=perModel.map(function(list){return list.map(function(s){return bySaved.get(KeylessGas.knownKey(s))||s;});});
        if(refreshed.blocked)A.showSiteCheck(refreshed.blockedSite||'gasweb','Station website');
        if(pricesSkipped)notes.push(SKIP_NOTE);
        else if(refreshed.errors.length)notes.push('Some expired saved prices could not be updated; retained prices keep their original timestamps.');
        LG.info('stations','Batch cached-price check',{reused:allSaved.length-staleSaved.length,expired:uniqueSaved.length,updated:refreshed.updated});
      }else LG.info('stations','Batch cached-price check',{reused:allSaved.length,expired:0,updated:0});
    }
    var maxAge = force===true || force==='discover' || S.alwaysRefresh ? 0 : (Number(S.staleHours) || 24) * 3600e3, oldest = 0, saved = 0;
    var use = function (o) { if (!o) return null; oldest = Math.max(oldest, Date.now() - o.t); saved++; return o.v; };
    var getKV = function (ns, key, age) { return age ? KV.get(ns, key, age) : null; };
    var part = { google: 0, murphy: 0, walmart: 0 }, weight = { google: 0, murphy: 0, walmart: 0 }, label = 'Finding stations';
    var tick = function () {
      var tw = weight.google + weight.murphy + weight.walmart;
      pg(tw ? (part.google * weight.google + part.murphy * weight.murphy + part.walmart * weight.walmart) / tw : 1, label);
    };
    var dbgSearch = dbgS; dbgSearch.started = new Date().toISOString();
    var maxOff = (30-1)*25/60/2/1.3; // fixed maximum planning window, independent of the chosen limit
    var nearAny = function (lat, lng) { return models.some(function (m) { return T.project(m, { lat: lat, lng: lng }).offset <= maxOff; }); };
    var ptsUnion = function (gap) {
      var seen = {}, out = [];
      models.forEach(function (m) { T.samplePoints(m, gap).forEach(function (p) { var k = p.lat.toFixed(2) + ',' + p.lng.toFixed(2); if (!seen[k]) { seen[k] = 1; out.push(p); } }); });
      return out;
    };
    if (!replay) try {
      if(window.StationStore)await StationStore.seedHistory(function(){return !jobCancel;});
      if(window.StationStore){var remembered=StationStore.routeRows(models,T,maxOff,'gas').filter(function(s){return S.brands[s.brand];});models.forEach(function(m,i){perModel[i]=remembered.filter(function(s){return T.project(m,s).offset<=maxOff;});});LG.info('stations','Shared geographic station inventory',{known:remembered.length,models:models.length});}
      // --- Google, along each route ---
      var jobs = [], skippedBack = 0;
      if (S.apiKey&&!webDiscovery&&!cellApi) {
        var gb = googleBrands();
        models.forEach(function (m, mi) {
          T.chunks(m, 125).forEach(function (ch, ci) {
            if (T.coveredBefore(m, ch)) { skippedBack++; return; }   // the way back on roads already searched on the way out
            gb.forEach(function (b) { jobs.push({ q: P.BRANDS[b].query, polyline: ch.polyline, lat: ch.start.lat, lng: ch.start.lng, chunk: ci, fromMi: ch.fromMi, toMi: ch.toMi, m: mi }); });
          });
        });
      }
      var todo = [], done = [];
      jobs.forEach(function (j, i) {
        var o = getKV('along', j.q + '|' + j.polyline, maxAge);
        if (o) done.push({ job: i, results: use(o),at:o.t }); else todo.push(i);
      });
      var takeGoogle = function (job, r, observedAt) {
        var observations=[];
        (r.places || []).forEach(function (pl, k) {
          var st = P.normalize(pl);if(st&&window.PriceHistory){PriceHistory.stamp(st,observedAt);observations.push(st);} if (!st || !S.brands[st.brand]) return;
          var sum = r.routingSummaries && r.routingSummaries[k];
          if (sum && sum.legs && sum.legs.length >= 2 && job.toMi != null) {
            // Google's road distance through the station minus the route's own distance for that piece = the detour.
            // (Travel times come from two different Google services, so minutes are derived from miles instead.)
            var mi = (sum.legs[0].distanceMeters + sum.legs[1].distanceMeters) / 1609.344 - (job.toMi - job.fromMi);
            if (mi > -0.5 && mi < 30) { st.detourMi = Math.max(0, mi); st.detourExact = true; st.detourRange = [job.fromMi, job.toMi]; }
          }
          perModel[job.m].push(st);
        });
        if(window.PriceHistory)PriceHistory.observe(observations);
      };
      done.forEach(function (d) { d.results.forEach(function (r) { takeGoogle(jobs[d.job], r,d.at); }); });
      var tasks = [];
      if(webDiscovery||cellApi){
        weight.google=1;
        var discoveryPlan=areaPlan||await KeylessGas.discoveryAreasAsync(models,T,P,function(){return !jobCancel;});
        tasks.push((cellApi?KeylessGas.discoverAPI:KeylessGas.discover)(discoveryPlan,function(f,text){part.google=f;label=text;tick();},gradeOf(),force==='discover'||force===true).then(function(r){
          dbgS.keyless={areas:r.areas,completed:r.completedAreas,stations:r.stations.length,websiteLoads:r.websiteLoads,cancelled:r.cancelled,blocked:r.blocked,apiCalls:0};
          r.stations.forEach(function(s){if(!S.brands[s.brand])return;models.forEach(function(m,i){if(T.project(m,s).offset<=maxOff)perModel[i].push(s);});});
          notes=notes.concat(r.errors||[]);if(r.errors&&r.errors.length&&!r.cancelled&&!r.blocked)notes.push('Some website discovery work failed; completed station results are kept.');if(r.cancelled)notes.push('Website discovery cancelled; completed stations kept.');if(r.pricesSkipped&&notes.indexOf(SKIP_NOTE)<0)notes.push(SKIP_NOTE);
          var incomplete=r.details.filter(function(d){return !d.exhausted;}).length;
          if(incomplete)notes.push('Website discovery stopped before the list ended in '+incomplete+' areas; coverage is partial.');
          if(r.blocked)A.showSiteCheck(r.blockedSite||'gasweb',r.blockedSite==='walmart'?'Walmart':r.blockedSite==='murphy'?'Murphy USA':'Google Maps web');
          part.google=1;tick();
        }));
        if(priceCancelRequested)KeylessGas.cancel();
      }
      if (todo.length) weight.google = 0.55;
      if (!webDiscovery&&!cellApi&&A.siteOn('murphy')) weight.murphy = 0.15;
      if (!webDiscovery&&!cellApi&&A.siteOn('walmart')) weight.walmart = 0.3;
      dbgSearch.googleLookups = todo.length; dbgSearch.googleSaved = done.length; dbgSearch.skippedWayBack = skippedBack;
      if (skippedBack) LG.info('stations', skippedBack + ' search piece(s) on the way back skipped — same roads as the way out');
      LG.info('stations', 'Searching along ' + models.length + ' route(s)', { googleLookups: todo.length, saved: done.length, walmart: A.siteOn('walmart'), murphy: A.siteOn('murphy'), force: !maxAge });
      if (todo.length) {
        var send = todo.map(function (i) { return jobs[i]; });
        tasks.push(callP(function (d, t) { part.google = t ? d / t : 0; tick(); }, 'routeSearch', S.apiKey, JSON.stringify(send), Number(S.monthlyCap) || 0).then(function (res) {
          part.google = 1; tick();
          dbgSearch.google = { results: (res.results || []).length, errors: res.errors, places: (res.results || []).reduce(function (a, x) { return a + (x.places || []).length; }, 0) };
          LG.info('stations', 'Google along-route search done', dbgSearch.google);
          (res.errors || []).forEach(function (e) { notes.push(e); LG.warn('stations', e); });
          var byJob = {};
          (res.results || []).forEach(function (r) { (byJob[r.job] = byJob[r.job] || []).push(r); });
          var failed = (res.errors || []).join(' | ');
          send.forEach(function (job, k) {
            var list = byJob[k] || [];
            list.forEach(function (r) { takeGoogle(job, r,Date.now()); });
            // save every finished lookup, empty ones too (nothing there is an answer); skip ones that errored
            if (list.length || failed.indexOf(job.q + ':') < 0 && !/cap reached/i.test(failed))
              KV.put('along', job.q + '|' + job.polyline, list.map(function (r) { return { places: r.places, routingSummaries: r.routingSummaries }; }));
          });
        }));
      }
      // --- Murphy USA (their store finder), one pass for all routes ---
      if (!webDiscovery&&!cellApi&&A.siteOn('murphy')) {
        var mpts = ptsUnion(50), mkey = mpts.map(function (p) { return p.lat.toFixed(2) + ',' + p.lng.toFixed(2); }).join(';');
        var mo = getKV('murphy', mkey, maxAge);
        var takeMurphy = function (stores,at) { (stores || []).forEach(function (m) { var s = P.normalizeMurphy(m); if (s){if(window.PriceHistory)PriceHistory.stamp(s,at);official.push(s);} }); };
        if (mo) { takeMurphy(use(mo),mo.t); part.murphy = 1; }
        else tasks.push(site('murphy', { points: mpts, radiusMi: 30, max: 25 }, 120000, function (d, t) { part.murphy = t ? d / t : 0; tick(); }).then(function (res) {
          part.murphy = 1; tick();
          dbgSearch.murphy = { stores: (res.stores || []).length, error: res.error, blocked: res.blocked };
          LG.info('stations', 'Murphy USA done', dbgSearch.murphy);
          if (res.error) notes.push('Murphy USA: ' + (res.blocked ? 'wants an “are you human?” check (Settings → Site checks)' : res.error));
          else { KV.put('murphy', mkey, res.stores || []); siteOk.push('Murphy USA'); }
          takeMurphy(res.stores,Date.now());
        }));
      }
      // --- Walmart: which stores have fuel (kept a month), then today's prices for the ones near a route ---
      if (!webDiscovery&&!cellApi&&A.siteOn('walmart')) tasks.push((async function () {
        var wpts = ptsUnion(40), wkey = wpts.map(function (p) { return p.lat.toFixed(2) + ',' + p.lng.toFixed(2); }).join(';');
        var no = KV.get('wmnodes', wkey, 30 * 24 * 3600e3), nodes;
        if (no) nodes = no.v;
        else {
          var res = await site('walmart', { mode: 'nodes', points: wpts, radiusMi: 25 }, 120000, function (d, t) { part.walmart = t ? 0.4 * d / t : 0; tick(); });
          dbgSearch.walmartNodes = { nodes: (res.nodes || []).length, error: res.error, blocked: res.blocked };
          LG.info('stations', 'Walmart stores along the route', dbgSearch.walmartNodes);
          if (res.error || res.blocked) { part.walmart = 1; tick(); notes.push('Walmart: ' + (res.blocked ? 'wants a “Robot or human?” check (Settings → Site checks)' : res.error)); return; }
          nodes = res.nodes || [];
          KV.put('wmnodes', wkey, nodes);
        }
        part.walmart = 0.4; tick();
        var near = nodes.filter(function (n) { return n.geoPoint && nearAny(n.geoPoint.latitude, n.geoPoint.longitude); });
        var ask = [];
        near.forEach(function (n) { var o = getKV('wmprice', String(n.id), maxAge); if (o) { var w = P.normalizeWalmart(use(o)); if (w){if(window.PriceHistory)PriceHistory.stamp(w,o.t);official.push(w);} } else ask.push(n); });
        if (!ask.length) { part.walmart = 1; tick(); return; }
        label = 'Reading Walmart prices';
        var pr = await site('walmart', { mode: 'prices', nodes: ask }, 120000, function (d, t) { part.walmart = 0.4 + (t ? 0.6 * d / t : 0); tick(); });
        part.walmart = 1; tick();
        dbgSearch.walmartPrices = { asked: ask.length, saved: near.length - ask.length, got: (pr.stores || []).length, blocked: pr.blocked, error: pr.error };
        LG.info('stations', 'Walmart prices', dbgSearch.walmartPrices);
        if (pr.blocked) notes.push('Walmart: wants a “Robot or human?” check for some prices (Settings → Site checks)');
        (pr.stores || []).forEach(function (w) { KV.put('wmprice', String(w.id), w); var s = P.normalizeWalmart(w); if (s){if(window.PriceHistory)PriceHistory.stamp(s,Date.now());official.push(s);} });
        if ((pr.stores || []).length) siteOk.unshift('Walmart');
      })());
      tick();
      await Promise.all(tasks);
      // past the Google lookup cap: say which brands were still updated (their own sites don't use Google lookups)
      notes = notes.map(function (n) { return /cap reached/i.test(n) ? A.capMsg(n, siteOk) : n; });
    } catch (e) { notes.push(String(e && e.message || e)); LG.error('stations', String(e && e.message || e)); }
    dbgSearch.savedPieces = saved; dbgSearch.oldestSavedMin = Math.round(oldest / 60000);
    if(!replay&&window.PriceHistory){PriceHistory.observe(official);}
    // a local-only replay (rest replans) re-reads stations that came from the store: writing them back is just work
    if(window.StationStore&&!(replay&&replay.localOnly))StationStore.observe(official.concat.apply(official,perModel),'gas');

    finishScanPending('walmart');
    // Exxon / Mobil stations that aren't in the Walmart+ program lose that discount
    finishScanPending('discounts');
    if(!(replay&&replay.localOnly))try { var allSt = official.slice(); perModel.forEach(function (l) { allSt = allSt.concat(l); });if(S.xomCheck!==false)pg(.94,'Checking station discount eligibility');await xomCheck(allSt); } catch (e) { LG.warn('stations', 'Walmart+ check', String(e)); }
    var grade = gradeOf(), per = [], t0 = Date.now(), nowD = new Date(), goD = departAt();
    // a label of its own: matching thousands of saved stations kept "Checking station discount eligibility" up for ~25 s
    var matchLabel='Matching stations to '+(models.length>1?'your '+models.length+' routes':'your route');pg(.95,matchLabel);
    for (var mi = 0; mi < models.length; mi++) {
      var model=models[mi],positions=stationPositions.forModel(model,maxOff);
      var merged = P.mergeOfficial(dedupe(perModel[mi]), official).filter(function(st){return !stationHidden(st);}), cands = [], unpriced = 0, stale = 0, unknownTimes=0,oldObservations=0, unp = [];
      var mkCand = function (s, pr, price, calc, extra) {
        var est = 2 * pr.offset * 1.3 + (pr.offset > 0.15 ? 0.2 : 0);
        // trust Google's detour unless it's wildly off from the straight-line estimate (then the piece was routed differently),
        // and only on the stretch it was measured for (not on the way back)
        var exact = s.detourExact && s.detourMi <= est * 3 + 2 && (!s.detourRange || (pr.along >= s.detourRange[0] - 1 && pr.along <= s.detourRange[1] + 1));
        var det = exact ? s.detourMi : est, measured = truckDetour(pr.leg ? s.id + '@' + pr.leg : s.id); if (measured != null) { det = measured; exact = true; }
        var detMin = det < 0.15 ? 0 : det / 25 * 60 + 1;   // side roads ~25 mph, plus getting off and back on
        return Object.assign({ id: pr.leg ? s.id + '@' + pr.leg : s.id, d: pr.along, offset: pr.offset, detourMi: det, detourMin: detMin, detourExact: exact,
          price: price, calc: calc, station: s, lat: s.lat, lng: s.lng, leg: pr.leg, chain: window.Restrooms ? Restrooms.chainOf(s.name, s.website) : '' }, extra || {});
      };
      var matchYield=performance.now();for (var si = 0; si < merged.length; si++) {
        if (performance.now()-matchYield>=8) {await breathe();matchYield=performance.now();if(si%25===0)pg(.95+.04*(mi+si/merged.length)/models.length,matchLabel);}   // bound UI-thread chunks on big trips
        var s = merged[si];
        // once per leg it's near: on a round trip over the same roads a station is passed going and coming back
        var prs=positions.get({lat:s.lat,lng:s.lng});
        for (var pi = 0; pi < prs.length; pi++) {
          var pr = prs[pi];
          var priced = P.tripPrice(s, grade, S, nowD, rewardArrival(model,pr.along)),c=priced&&priced.calc;
          if (!c) { if (!pi) { unpriced++; unp.push({ s: s, prs: prs }); } break; }
          if(!pi){if(c.ageHours!=null&&c.stale)stale++;if(c.ageUnknown){unknownTimes++;if(c.observedAgeHours>S.staleHours)oldObservations++;}}
          cands.push(mkCand(s, pr, priced.price, c,priced));
        }
      }
      // no posted price: kept aside at an estimated price (typical on this route + 10¢), and only planned in where no
      // priced station is in reach (a $3 penalty per stop keeps them out otherwise)
      var unpricedCands = [];
      if (cands.length && unp.length) {
        var ps = cands.map(function (c) { return c.price; }).sort(function (a, b) { return a - b; });
        var estP = Math.round((ps[Math.floor(ps.length / 2)] + 0.10) * 1000) / 1000;
        unp.forEach(function (u) {
          u.prs.forEach(function (pr) {
            unpricedCands.push(mkCand(u.s, pr, estP, { base: estP, final: estP, est: true, stale: false, updated: null,
              steps: [{ label: 'No posted ' + P.GRADES[grade].label.toLowerCase() + ' price — estimated (typical on this route + 10¢)', kind: 'base', amount: estP }],
              notes: ['No price is posted for this station. It\'s only a stop because nothing with a price is in reach here.'] }, { est: true, penalty: 3 }));
          });
        });
      }
      positions.flush();LG.debug('stations','Station route positions',positions.stats());var ageNotes=notes.slice();
      if(unknownTimes)ageNotes.push(unknownTimes+' prices have unknown pump-update times. A recent website retrieval does not establish when a price changed.');
      if(oldObservations)ageNotes.push(oldObservations+' website prices were last retrieved over '+S.staleHours+' hours ago.');
      per.push({ cands: cands, notes: ageNotes, unpriced: unpriced, stale: stale, grade: grade, unpricedCands: unpricedCands, guessed: !!guessed[per.length] });
    }
    LG.debug('stations', 'Matched stations to ' + models.length + ' route(s) in ' + (Date.now() - t0) + ' ms', per.map(function (x) { return x.cands.length; }));
    return { per: per, cachedAgeMs: saved ? oldest : 0, raw: { official: official, google: perModel } };
  }
  // ---------- other routes ----------
  function altCompareList() {
    if (!S.trip.altCompare || alts.length < 2) return [];
    var out = []; alts.forEach(function (a, k) {if(k===altSel)return;if(legsMode()){var i=a._leg,sel=a._sel&&a._sel[i];if(i!=null&&choiceAnswers()[RouteChoices.key(i,hzAlts(i)[sel])]?.consider===true)out.push(k);}else if(choiceAnswers()[RouteChoices.key(0,a)]?.consider===true)out.push(k);});return out;
  }
  function routeNet(e) {
    var p = e.res.plan; if (!p.ok) return null;
    return choiceCost(e.res);
  }
  function routeMin(e) { var p = e.res.plan,ws=e.res.opts&&e.res.opts.waits||[],timeline=ws.length&&p.ok?T.scheduleTimeline(e.res.opts,p):[];if(timeline.length)return (timeline[timeline.length-1].ready-timeline[0].depart)/60000;return (e.res.opts&&e.res.opts.model||e.model).durationSec / 60 + (p.ok ? p.stops.reduce(function(n,s){return n+T.stopDelay(e.res.opts,s);},0)+(p.destinationCharges||[]).reduce(function(n,c){return n+c.minutes;},0)+(e.res.top?T.stopDelay(e.res.opts,e.res.top):0) : 0); }
  /** How each other checked route compares to the one you're on (same gas price for leftover gas, same rules). */
  function compareRoutes() {
    var list = result.routes || [], cur = list.filter(function (e) { return e.k === altSel; })[0];
    if (!cur) return [];
    var nc = routeNet(cur);
    return list.filter(function (e) { return e !== cur; }).map(function (e) {
      var no = routeNet(e), a = alts[e.k];
      var c = { k: e.k, via: a.description || 'route ' + (e.k + 1), ok: e.res.plan.ok, error: e.error,
        extraMi: e.model.totalMi - cur.model.totalMi, extraMin: routeMin(e) - routeMin(cur), stops: e.res.plan.ok ? e.res.plan.stops.length : 0 };
      c.saves = no != null && nc != null ? nc - no : null;
      // tolls count too: a toll road with cheap stations can still come out ahead (or not)
      var td = window.Tolls ? Tolls.diff(tripTolls(a), tripTolls(alts[altSel])) : 0;
      c.tolls = tripTolls(a); c.tollDiff = td; c.tollUnknown = td == null;
      if (c.saves != null && td != null) c.saves -= td;
      c.worth = !c.error && c.ok && !c.tollUnknown && (nc == null || c.saves >= (S.trip.altMinSave || 0));
      return c;
    }).sort(function (x, y) { return (y.saves || -1e9) - (x.saves || -1e9); });
  }
  function switchRoute(k) {
    var list = result.routes, e = list.filter(function (x) { return x.k === k; })[0];
    if (!e || e.error) return;
    LG.info('routes', 'Switched to via ' + (alts[k].description || k));
    altSel = k; rawRoute = alts[k]; model = e.model; result = e.res; result.routes = list;
    if (alts[k]._sel && route.legs) route.legs.forEach(function (L, i) { L.sel = alts[k]._sel[i]; });   // that leg's pick changes too
    recompute(); startSweep(); showResult();
  }
  /** ", tolls included ($4.50 more in tolls)" for a comparison that counted them. */
  function tollNote(c) { return c.tollDiff ? ', counting ' + money(Math.abs(c.tollDiff)) + (c.tollDiff > 0 ? ' more' : ' less') + ' in tolls' : ''; }
  function routeBox() {
    var cs = compareRoutes(); if (!cs.length) return '';
    var h = '', best = cs.filter(function (c) { return c.worth; })[0];
    var dmi = function (v) { return Math.abs(v) < 0.5 ? 'same distance' : Math.round(Math.abs(v)) + ' mi ' + (v > 0 ? 'longer' : 'shorter'); };
    var dmin = function (v) { return Math.abs(v) < 1 ? 'about the same time' : Math.round(Math.abs(v)) + ' min ' + (v > 0 ? 'longer' : 'shorter'); };
    if (best) {
      h += '<div class="routebox good"><div class="tb-h">Cheaper route: via ' + esc(best.via) + '</div>' +
        '<div class="lead small keep">' + (best.saves != null ? 'Saves about <b>' + money(best.saves) + '</b>' + tollNote(best) : 'Works with your buffer when this one doesn\'t') + ' · ' + dmi(best.extraMi) + ' · ' + dmin(best.extraMin) +
        ' · ' + best.stops + ' stop' + (best.stops === 1 ? '' : 's') + '.</div>' +
        '<button class="btn tonal" data-route="' + best.k + '">Switch to this route</button></div>';
    }
    var rest = cs.filter(function (c) { return c !== best; });
    if (rest.length) h += '<div class="lead small keep">Also checked: ' + rest.map(function (c) {
      if (c.error) return 'via ' + esc(c.via) + ' (couldn\'t check: ' + esc(c.error) + ')';
      if (!c.ok) return 'via ' + esc(c.via) + ' (no plan keeps your buffer)';
      if (c.tollUnknown) return 'via ' + esc(c.via) + ' — ' + (c.saves > 0.005 ? money(c.saves) + ' less on fuel' : money(-c.saves) + ' more on fuel') + ', but its tolls aren\'t known (type them on Route) · <a href="#" data-route="' + c.k + '">use this route</a>';
      return 'via ' + esc(c.via) + ' — ' + (c.saves > 0.005 ? 'saves only ' + money(c.saves) + ' (your bar is ' + money(S.trip.altMinSave) + ')' : money(-c.saves) + ' more') + tollNote(c) + ', ' + dmin(c.extraMin) +
        ' · <a href="#" data-route="' + c.k + '">use this route</a>';
    }).join('; ') + '.</div>';
    return h;
  }

  // ---------- cruising speed per leg ----------
  var limCache = {},limFlight=new Map(); // shared routes also share in-flight source requests
  // Forecast overlays can replace a timed leg model while limits are loading.
  // Posted limits belong to the route geometry and have their own stable model.
  var choiceLimitCache=new WeakMap();
  function choiceLimitModel(raw){
    if(!raw)return null;
    var m=choiceLimitCache.get(raw);
    if(!m){m=T.buildRoute(raw,carModel());choiceLimitCache.set(raw,m);}
    return m;
  }
  function choiceLimitModels(sel){return choiceLists().map(function(list,i){return choiceLimitModel(list[sel[i]]);});}
  function startChoiceLimits(models){models.forEach(function(m){if(!m)return;if(m._lim&&m._lim.error)m._lim=null;ensureLimits(m);});}
  async function waitChoiceLimits(models,valid,until){
    until=until||Date.now()+120000;
    while(valid()&&Date.now()<until&&models.some(function(m){return m&&m._lim==='loading';}))await new Promise(function(done){setTimeout(done,100);});
  }
  function warmChoiceLimits(){if(KIND()==='gas'&&(!routeFlow()||!Garage.speedFn||!Garage.speedFn()))return;choiceEntries().forEach(function(item){if(KIND()!=='gas'||!item.primary)ensureLimits(choiceLimitModel(item.route));});}
  async function energyLimits(m,raw){
    if(KIND()==='gas')return;
    var sel=raw&&raw._sel||choiceSelections(),models=choiceLimitModels(sel),until=Date.now()+120000;
    startChoiceLimits(models);
    await Promise.all(choiceLists().map(function(list,i){return list[sel[i]]?hzLoad(list[sel[i]],i):null;}));
    await waitChoiceLimits(models,function(){return !jobCancel;},until);
    if(jobCancel)return;
    if(!applyChoiceLimits(m,sel,models)){
      LG.warn('speed','Speed limit sections unavailable',{legs:models.map(function(x,i){var l=x&&x._lim;return l&&l!=='loading'&&!l.error?null:{leg:i+1,status:l==='loading'?'pending':l&&l.error||'missing'};}).filter(Boolean)});
      throw Error('Speed limits could not finish loading. Retry before checking this route.');
    }
  }
  function ensureLimits(m) {
    if (m && m._lim && m._lim.stats && m._lim.stats.off && !speedOff(m)) m._lim = null;      // a key was added: look them up now
    if (m && !m._lim && speedOff(m)) {       // cruising speed is off: no lookups, just one stand-in stretch so the (grayed) controls still show
      var tot = m.totalMi, sec = { from: 0, to: tot, mi: tot, limit: 70, truck: 70, st: null, n: 1, hpms: 0, src: 'state' };
      m._lim = { roads: [{ key: 'all', name: 'Major roads', cls: 'interstate', num: '', from: 0, to: tot, mi: tot, pieces: [sec], sections: [sec] }], stats: { off: 'no API key' } };
      return;
    }
    if (!m || (m._lim && m._lim !== 'loading')) return;
    var sig=limSig(m),proof=JSON.stringify([T.encodePolyline(m.pts),m.totalMi,m.segs.map(function(x){return x.instr||'';}).filter(function(x,i,a){return !i||x!==a[i-1];})]),saved=A.KV.get('limits','route-v1|'+sig,90*86400000);if(saved&&saved.v&&saved.v.proof===proof&&saved.v.limits&&Array.isArray(saved.v.limits.roads)&&!saved.v.limits.error&&saved.v.limits.stats&&!saved.v.limits.stats.off){m._lim=saved.v.limits;limCache[sig]={res:m._lim};return;}
    var hit = limCache[sig];
    if (hit) {
      if (hit.res) { m._lim = hit.res;if(m===model&&result&&$('tsBufBox'))refreshBufBox(); return; }
      m._lim = 'loading';
      if (!hit.waiting.includes(m)) hit.waiting.push(m);
      if(m===model&&result&&$('tsBufBox'))refreshBufBox();
      return;
    }
    hit = limCache[sig] = { res: null, waiting: [m] };
    m._lim = 'loading';
    if(m===model&&result&&$('tsBufBox'))refreshBufBox();
    var t0 = Date.now();
    var getJson = function (url) {      // posted limits rarely change: saved for 90 days
      var o = A.KV.get('limits', url, 90 * 24 * 3600e3);
      if (o) return Promise.resolve(o.v);
      if(limFlight.has(url))return limFlight.get(url);
      var pending=call('fetchJson', url).then(function (res) { if (res.body && res.body.indexOf('"error"') < 0) A.KV.put('limits', url, res); return res; }).finally(function(){limFlight.delete(url);});limFlight.set(url,pending);return pending;
    };
    Limits.along(m, getJson, { lookup: S.limitLookup !== false, onProg: function (d, t) { hit.frac = Math.max(hit.frac || 0, t ? d / t : 1); limBars(hit.frac, sig); } }).then(function (res) {
      hit.res=res;if(!res.error&&!(res.stats&&res.stats.errors))A.KV.put('limits','route-v1|'+sig,{proof:proof,limits:res});
      hit.waiting.forEach(function (w) { w._lim = res; });
      limBars(1, sig);
      if(hit.waiting.indexOf(model)>=0&&$('tsBufBox'))refreshBufBox();
      if (hit.waiting.indexOf(model) >= 0 && $('tsSpeed')) renderTripSpeed();
      LG.info('speed', 'Speed limits along the route in ' + (Date.now() - t0) + ' ms', res.stats);
      LG.debug('speed', 'Roads', res.roads.map(function (r) { return [r.name, Math.round(r.from), Math.round(r.to), (r.pieces||[]).map(function (p) { return p.st + ':' + p.limit + (p.src === 'hpms' ? '' : '(' + p.src + ')'); }).join(' ')]; }));
    }).catch(function (e) { delete limCache[sig]; hit.waiting.forEach(function (w) { w._lim = { roads: [], stats: {}, error: String(e) }; });if(hit.waiting.indexOf(model)>=0){refreshBufBox();if($('tsSpeed'))renderTripSpeed();} LG.error('speed', 'Speed limit lookup failed', String(e)); });
  }
  /** Every "Looking up speed limits" bar on screen. */
  /** The "speed limits" bars for one route (other routes being looked up in the background don't move them). */
  function limBars(f, sig) {
    var pct = Math.round(Math.min(1, f) * 100);
    document.querySelectorAll('.lim-load[data-sig="' + sig + '"]').forEach(function (el) {
      var i = el.querySelector('i'), p = el.querySelector('.pct');
      if (i) i.style.width = pct + '%'; if (p) p.textContent = pct + '%';
      if (pct >= 100 && el.dataset.hideDone) el.classList.add('hidden');
    });
  }
  function limSig(m) { if(!m)return '';var s=T.encodePolyline(m.pts)+':'+m.totalMi.toFixed(3)+':'+m.segs.map(function(x){return x.instr||'';}).join('|'),h=2166136261;for(var i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return s.length+':'+(h>>>0).toString(16); }
  function limFrac(m) { var sig = limSig(m), h = sig && limCache[sig]; return h ? (h.res ? 1 : h.frac || 0) : 0; }
  function limBar(m, label, hideDone) {
    var pct = Math.round(limFrac(m) * 100);
    return '<div class="parse-load lim-load' + (pct >= 100 && hideDone ? ' hidden' : '') + '" data-sig="' + esc(limSig(m)) + '"' + (hideDone ? ' data-hide-done="1"' : '') + '><span>' + label + '</span><span class="pbar"><i style="width:' + pct + '%"></i></span><span class="pct">' + pct + '%</span></div>';
  }
  function speedLegs() {
    var r = result, p = r.plan; if (!p.ok) return [];
    var pts = [{ name: route.stops[0].current ? 'Start' : (route.stops[0].short || 'Start'), d: 0 }], avg = r.startPrice || p.refPrice, legs = [];
    var stops = p.stops.slice().concat((p.destinationCharges||[]).map(function(c){return {c:{d:c.d,price:c.buyGal>0?c.cost/c.buyGal:0,station:{name:c.label,brand:'ev'}},arriveGal:c.arriveGal,departGal:c.departGal,buyGal:c.buyGal};})).sort(function(a,b){return a.c.d-b.c.d;});
    var gal0 = r.startGal;
    stops.forEach(function (s, i) { pts.push({ name: (i + 1) + ' · ' + P.displayName(s.c.station), d: s.c.d, s: s }); });
    var dest = route.stops[route.stops.length - 1];
    pts.push({ name: dest.short || dest.label || 'Destination', d: model.totalMi });
    for (var i = 0; i < pts.length - 1; i++) {
      var s = pts[i].s;
      if (s) { avg = s.departGal > 0 ? (s.arriveGal * avg + s.buyGal * s.c.price) / s.departGal : s.c.price; }
      var next = pts[i + 1].s;
      if(pts[i+1].d<=pts[i].d+1e-7)continue;
      legs.push({ label: pts[i].name + ' → ' + pts[i + 1].name, toName: pts[i + 1].name, a: pts[i].d, b: pts[i + 1].d, price: avg,
        arriveGal: next ? next.arriveGal : p.arriveGal, needGal: r.opts.bufferGal, mpgMix: 1 / model.combGpm });
    }
    return legs;
  }
  function speedTile(){var host=$('tpS'+step);return host&&host.querySelector('[data-trip-speed]');}
  function renderTripSpeed() {
    var el = speedTile(); if (!el || !result || !result.plan.ok) return;
    tpBody().querySelectorAll('[data-trip-speed]').forEach(function(e){e.removeAttribute('id');});el.id='tsSpeed';
    ensureLimits(model);
    if(KIND()!=='gas'){
      var ec=propulsionContext(model,rawRoute),ek=energyContextKey(ec);
      if(ec.limits.length&&!speedOff()&&result.energyLimitsKey!==ek&&!planning){result.energyLimitsKey=ek;if(energyContextKey(result.opts.propulsionContext)!==ek){result.opts.propulsionContext=ec;replan();}}
      renderPropulsionSpeed(el);return;
    }
    var legs = speedLegs(), lim = model._lim, st = result.speedState = result.speedState || {};
    var priceAt = function (d) { var L = legs.filter(function (x) { return d >= x.a && d < x.b; })[0] || legs[legs.length - 1]; return L ? L.price : result.startPrice; };
    var roads = lim && lim.roads ? lim.roads.map(function (r) {
      var secs = (r.sections || []).map(function (sec) {
        // the section's miles, split where the gas in the tank changes (at stops), each at the section's limit
        var cuts = [sec.from].concat(legs.map(function (L) { return L.b; }).filter(function (d) { return d > sec.from && d < sec.to; })).concat([sec.to]), pieces = [];
        var lim0 = roadLimit(sec, model);   // "keep me as slow as the trucks"
        if(model.traffic)model.traffic.rows.forEach(function(r){if(r.from>sec.from&&r.from<sec.to)cuts.push(r.from);if(r.to>sec.from&&r.to<sec.to)cuts.push(r.to);});cuts.sort(function(a,b){return a-b;});
        for (var k = 0; k < cuts.length - 1; k++) if(cuts[k+1]>cuts[k]){var mid=(cuts[k]+cuts[k+1])/2,tr=model.traffic&&model.traffic.rows.filter(function(r){return mid>=r.from&&mid<r.to;})[0];pieces.push({ from: cuts[k], to: cuts[k + 1], mi: cuts[k + 1] - cuts[k], limit: lim0, trafficMph:tr&&tr.trafficMph, price: priceAt(mid) });}
        return Object.assign({}, sec, { limit: lim0, posted: sec.limit, pieces: pieces });
      });
      return Object.assign({}, r, { sections: secs });
    }) : [];
    Garage.tripSpeed(el, { f: carModel().load && speedFn() ? speedFn().f : null, model: model, roads: roads, legs: legs, stats: lim && lim.stats, loading: !lim || lim === 'loading', loadingHtml: limBar(model, 'Looking up speed limits'), state: st, guard: speedGuard(),
      onEditRule: function () { collectSafe(); step = ST_PARAMS; renderStep(); setTimeout(function () { var f = $('tRule') && $('tRule').closest('.field'); if (f) { f.scrollIntoView({ block: 'center', behavior: 'smooth' }); f.classList.add('pulse'); setTimeout(function () { f.classList.remove('pulse'); }, 1900); } }, 60); },
      onToggle: function (open) { sheetSize(); if (open) tpBody().scrollTop = 0; roadSelSoon(); },
      onTruck: function () { renderTripSpeed(); replan(); } });   // the truck limits change every road's limit: redraw and plan again
    if (speedOff()) grayOut(el); else { el.classList.remove('spd-off'); var on0 = el.querySelector('.spd-off-note'); if (on0) on0.remove(); }
    if (!el._selObs) { el._selObs = new MutationObserver(roadSelSoon); el._selObs.observe(el, { childList: true }); }
    roadSelSoon();
    // first time the speeds are known (speed limits just arrived, or your rule): plan the stops at those speeds
    var cx0 = speedCx();
    if (cx0 && result.planOffs == null) {
      result.planOffs = cx0.offs.join(',');
      if (cx0.offs.some(function (v) { return v; })) { replan(); return; }
    }
    if (result.sweep) refreshBufBox();      // the buffer's gray area depends on these speeds
  }


  // ---------- buffer <-> cruising speed ----------
  function energyRoadKey(r){var s=r.sections||[],from=Number.isFinite(r.from)?r.from:s.length?s[0].from:0,to=Number.isFinite(r.to)?r.to:s.length?s[s.length-1].to:0;return [r.key||r.name||r.cls||'road',from.toFixed(3),to.toFixed(3)].join('|');}
  function energyContextKey(c){return VehicleCompare.key(c&&[c.limits,c.offset,c.roadOffsets,c.allowAbove,c.speedCap,c.weather]);}
  function renderPropulsionSpeed(el){
    var r=result,limits=flatSecs(model),rule=S.speed.rule||{},roads=model._lim&&model._lim.roads||[],scope=r.energyScope||'all',ctx=propulsionContext(model,rawRoute);
    ctx.departAt=r.opts.propulsionContext.departAt; // every trial shares the planned departure, not a new "Now"
    if(scope!=='all'&&!roads.some(function(rd){return energyRoadKey(rd)===scope;}))scope=r.energyScope='all';
    if(r.propulsionGraphOwner!==r.opts){r.propulsionGraphOwner=r.opts;r.propulsionGraphCache=new Map();}
    var key=VehicleCompare.key([scope,r.bufMi,r.opts.maxDetourMin,r.startGal,r.opts.propulsion,ctx]),rows=r.propulsionGraphCache.get(key)||null;
    if(r.propulsionSpeedKey!==key){r.propulsionSpeedPick=null;r.propulsionSpeeds=rows;r.propulsionSpeedKey=key;}
    var loading=r.propulsionSpeedBusy,ready=limits.length&&!speedOff(),pick=r.propulsionSpeedPick;
    if(rows&&pick==null){var off=scope!=='all'&&Number.isFinite(ctx.roadOffsets[scope])?ctx.roadOffsets[scope]:ctx.offset;pick=rows.findIndex(function(x){return x.offset===off;});if(pick<0)pick=rows.findIndex(function(x){return x.offset===0;});r.propulsionSpeedPick=pick;}
    var baseline=rows&&(rows.find(function(x){return x.offset===0&&x.ok;})||rows.find(function(x){return x.ok;})),chosen=rows&&rows[pick];
    function signed(n,unit){return (n>0?'+':n<0?'−':'')+Math.abs(n).toFixed(1)+unit;}
    function summary(i){var s=rows&&rows[i];if(!s||!s.ok)return 'No plan at this setting';var d=s.cost-baseline.cost,dt=s.minutes-baseline.minutes;return (s.offset===0?'At posted limits':signed(s.offset,' mph versus posted limits'))+' · '+s.per100.toFixed(1)+(KIND()==='h2'?' kg':' kWh')+'/100 mi · '+money(s.cost)+' trip energy.'+(Math.abs(d)<.005?' Same cost':(d>0?' Costs '+money(d)+' more':' Saves '+money(-d)))+' versus '+(baseline.offset===0?'posted limits':'first feasible setting')+'. '+Math.abs(Math.round(dt))+' min '+(dt>0?'longer':'sooner')+' overall (includes stops).';}
    el.innerHTML='<h3>Speed & energy estimates</h3><p class="lead small">'+(KIND()==='h2'?'Unvalidated hydrogen estimates.':'Steeper = more energy for extra speed.')+' '+A.qBtn('Like the gas graph, this plots driving energy per 100 miles. Green marks adjacent speed increases where the percentage increase in driving energy is no greater than the percentage decrease in driving time. This is a balance guide, not a cheapest-speed guarantee or a safety recommendation. Charging prices and stop choices can change trip cost and total time; compare the selected cost below. Lines connect tested settings without inventing results between them. Gaps are infeasible plans. Changes apply only to the selected road, or all known roads together. Your speed cap applies; unknown-limit stretches keep their original speeds. Follow posted signs, minimum speeds and conditions.')+'</p><label class="nf"><span>Road to adjust</span><select data-energy-road><option value="all"'+(scope==='all'?' selected':'')+'>All roads</option>'+roads.map(function(rd,i){var id=energyRoadKey(rd);return '<option value="'+esc(id)+'"'+(scope===id?' selected':'')+'>'+esc((rd.name||'Road '+(i+1))+' · mile '+Math.round(rd.from)+'–'+Math.round(rd.to))+'</option>';}).join('')+'</select></label>'+
      (rows&&baseline?EnergyGraph.chart(rows,baseline,pick)+'<div class="energy-axis-caption">Requested mph versus posted limits</div><small>Green = energy/time balance, like the gas graph. Other roads '+(scope==='all'?'are adjusted together.':'stay unchanged.')+'</small><label class="nf"><span>Choose a speed setting</span><input type="range" data-energy-pick min="0" max="'+(rows.length-1)+'" step="1" value="'+pick+'"></label><p data-energy-summary>'+summary(pick)+'</p><button class="btn primary" data-energy-use'+(!chosen||!chosen.ok?' disabled':'')+'>Use for '+(scope==='all'?'all roads':'this road')+'</button>':loading?A.ldBar('Testing speed increases with saved stations'):rows?'<p>No feasible speed scenarios with these parameters.</p>':ready?'':model._lim&&model._lim!=='loading'?'<p>Speed estimates are unavailable for this route.</p>':A.ldBar('Waiting for speed limits'))+
      '<button class="btn tonal sm" data-energy-check'+(!ready||loading?' disabled':'')+'>'+(loading?'Calculating…':rows?'Refresh graph':'Build graph')+'</button>';
    var caption=el.querySelector('.energy-axis-caption');if(caption)caption.textContent+=' · '+Math.round(model.totalMi).toLocaleString()+'-mile trip'+(ctx.speedCap?' · cap '+ctx.speedCap+' mph':'');
    if(caption&&rows){var balance=caption.nextElementSibling;if(balance&&balance.tagName==='SMALL')balance.textContent=EnergyGraph.balanceNote(rows)+' Other roads '+(scope==='all'?'are adjusted together.':'stay unchanged.');}
    if(rows&&baseline){var best=EnergyGraph.choices(rows),options=document.createElement('div');options.className='grid2 energy-choices';options.innerHTML=[['energy','Lowest energy tested'],['cost','Lowest cost tested']].map(function(x){var i=best[x[0]],s=rows[i];return i<0?'':'<button class="btn tonal sm" data-energy-speed="'+i+'"><span>'+x[1]+'<br>'+(s.offset===0?'At posted limits':signed(s.offset,' mph'))+' · '+(x[0]==='energy'?s.per100.toFixed(1)+(KIND()==='h2'?' kg':' kWh')+'/100 mi':money(s.cost))+'</span></button>';}).join('');caption.insertAdjacentElement('afterend',options);}
    var check=async function(){
      if(r!==result||r.propulsionSpeedBusy||!ready)return;r.propulsionSpeedBusy=true;renderPropulsionSpeed(el);
      var original=r.opts,end=window.Tasks?Tasks.begin('energy-speeds',{text:'Comparing speed, energy use and cost using saved stations',priority:1}):function(){};
      function valid(){return result===r&&r.opts===original&&(r.energyScope||'all')===scope&&r.propulsionSpeedKey===key;}
      try{
        var offsets=[-20,-15,-10,-5,0];if(rule.on)offsets=offsets.concat([5,10,15]);var def=rule.on?Math.max(-10,Math.min(15,+rule.over||0)):0;if(offsets.indexOf(def)<0)offsets.push(def);offsets.sort(function(a,b){return a-b;});
        var current=scope!=='all'&&Number.isFinite(ctx.roadOffsets[scope])?ctx.roadOffsets[scope]:ctx.offset;if(offsets.indexOf(current)<0)offsets.push(current);offsets.sort(function(a,b){return a-b;});
        var out=[];for(var offset of offsets){
          if(!valid())return;var o=makeOpts(model,r.cands,r.startGal,rawRoute);o.bufferGal=r.opts.bufferGal;o.arriveGal=r.opts.arriveGal;o.maxDetourMin=r.opts.maxDetourMin;o.refPrice=r.opts.refPrice;
          o.propulsionContext=Object.assign({},ctx);if(scope==='all'){o.propulsionContext.offset=offset;o.propulsionContext.roadOffsets={};}else o.propulsionContext.roadOffsets=Object.assign({},ctx.roadOffsets,{[scope]:offset});o.propulsionContext.limits=limits;o.lite=true;
          var retryOpts=Object.assign({},o,{lite:false}),p=await planAsync(o,valid,1);if(p.cancelled||!valid())return;
          // A quick preview may miss a feasible stop combination. Confirm a gap
          // with the full planner before removing that setting from the curve.
          if(!p.ok||p.firstDip){o=retryOpts;p=await planAsync(o,valid,1);if(p.cancelled||!valid())return;}
          var met=p.ok?VehicleCompare.metrics({kind:KIND(),trip:S.trip,result:{opts:o,plan:p,startGal:r.startGal,startPrice:r.startPrice},tolls:[]}):null;
          var driving=p.ok?o.model.durationSec/60:NaN,total=p.ok&&p.propulsion?driving+p.propulsion.stopMinutes:NaN,charging=p.ok&&p.propulsion?p.propulsion.chargingMinutes:NaN;
          var per100=p.ok&&o.model.totalMi>0?o.model.galTo(o.model.totalMi)/o.model.totalMi*100:NaN;
          var feasible=p.ok&&!p.firstDip&&met&&Number.isFinite(met.energy)&&Number.isFinite(total)&&Number.isFinite(charging)&&Number.isFinite(per100);
          if(!feasible)LG.info('speed','Speed scenario remains infeasible after full planning',{offset:offset,scope:scope,reason:p.propulsionReason||p.reason||(p.firstDip?'reserve_shortfall':'no_stop_plan'),reachMi:p.reachMi});
          out.push({offset:offset,kind:KIND(),ok:!!feasible,per100:per100,cost:met&&met.energy,minutes:total,driving:driving,charging:charging,mph:p.ok?o.model.totalMi/o.model.durationSec*3600:NaN});
        }if(valid()){LG.debug('speed','Energy graph samples',{scope:scope==='all'?'all roads':scope,miles:model.totalMi,cap:ctx.speedCap,defaultOffset:ctx.offset,rows:out.map(function(s){return {offset:s.offset,ok:s.ok,driving:s.driving,charging:s.charging,total:s.minutes,cost:s.cost,per100:s.per100,averageMph:s.mph};}),intervals:EnergyGraph.intervals(out)});r.propulsionGraphCache.set(key,out);r.propulsionSpeeds=out;r.propulsionSpeedKey=key;r.propulsionSpeedPick=null;}
      }catch(e){r.propulsionSpeedFailed=key;A.toast('Speed comparison failed. '+e.message);}finally{r.propulsionSpeedBusy=false;end();var active=speedTile();if(result===r&&active)renderPropulsionSpeed(active);}
    };
    el.querySelector('[data-energy-check]').onclick=check;
    el.querySelector('[data-energy-road]').onchange=function(){r.energyScope=this.value;r.propulsionSpeedPick=null;renderPropulsionSpeed(el);};
    var select=function(i){r.propulsionSpeedPick=+i;renderPropulsionSpeed(el);};
    var frame=0,slider=el.querySelector('[data-energy-pick]');if(slider){slider.oninput=function(){r.propulsionSpeedPick=+this.value;var s=rows[+this.value];el.querySelector('[data-energy-summary]').textContent=summary(+this.value);el.querySelector('[data-energy-use]').disabled=!s.ok;if(!frame)frame=requestAnimationFrame(function(){frame=0;var svg=el.querySelector('.energy-chart');if(svg&&result===r&&(r.energyScope||'all')===scope)svg.outerHTML=EnergyGraph.chart(rows,baseline,r.propulsionSpeedPick);});};slider.onchange=function(){select(this.value);};}
    el.onclick=function(e){var b=e.target.closest('[data-energy-speed]');if(b)select(b.dataset.energySpeed);};el.onkeydown=function(e){var b=e.target.closest('[data-energy-speed]');if(b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();select(b.dataset.energySpeed);}};
    var use=el.querySelector('[data-energy-use]');if(use)use.onclick=function(){var s=rows[r.propulsionSpeedPick];if(result!==r||!s||!s.ok)return;if(scope==='all'){S.trip.propulsionOffset=s.offset;delete S.trip.propulsionRoads;}else S.trip.propulsionRoads={route:limSig(model),byRoad:Object.assign({},ctx.roadOffsets,{[scope]:s.offset})};r.opts.propulsionContext=propulsionContext(model,rawRoute);A.save();var saved=A.KV.get('trips','trip|'+histId(route));if(saved&&saved.v){saved.v.trip.propulsionOffset=S.trip.propulsionOffset;saved.v.trip.propulsionRoads=S.trip.propulsionRoads;A.KV.put('trips','trip|'+histId(route),saved.v);}replan();};
    if(ready&&!rows&&!loading&&r.propulsionSpeedFailed!==key){setTimeout(function(){if(el.isConnected&&result===r&&r.propulsionSpeedKey===key&&!r.propulsionGraphCache.has(key))check();},0);}
  }
  // Stops are planned at the speeds you choose (extra gas for driving faster counted on every stretch), so you always
  // arrive at a station — and at the end — with at least your buffer. Faster speeds or a bigger buffer both need the
  // stations closer together. Each slider stops at its infeasible gray range; neither changes the other.
  /** Every posted-limit section of the route's major roads, in order ("keep me as slow as the trucks" applied). */
  function roadLimit(sec, m) { var l = (S.speed.truck || m && m.truckRoads) && sec.truck ? Math.min(sec.limit, sec.truck) : sec.limit; return l; }   // truck roads: always the truck limit
  function flatSecs(m) {
    var lim = m && m._lim, out = [];
    if (!lim || lim === 'loading' || !lim.roads) return out;
    lim.roads.forEach(function (r) { (r.sections || []).forEach(function (sec) {
      out.push({ from: sec.from, to: sec.to, limit: roadLimit(sec, m), cls: r.cls,road:energyRoadKey(r),traffic:m.traffic&&m.traffic.rows });
    }); });
    return out;
  }
  // Cruising speed needs the Routes API's turn-by-turn roads: without a key it's shown grayed out and plans use the limits
  /** Cruising speed needs the roads of the route: Google's answer with a key, or without one the turn-by-turn steps the
   *  Google Maps website sent for it (it sometimes sends only part of them for an alternative). */
  function speedOff(m) { m = m || model; if (tmpl && !m) return false;   // the template has no route yet: its speed settings stay open
    return KIND()==='gas'&&!S.apiKey&&!(m&&m.pts&&m.pts.length>1); }
  var SPEED_OFF='<div class="spd-off-note">Speed adjustments are unavailable because this route has no usable road geometry. Refresh the route to retry.</div>';
  // ...and the costs are rougher without a key: say so wherever totals show (Stops, Departure)
  function costEst() { var trafficNote=traffic&&traffic.enabled()&&model&&model.trafficUnavailable?'<div class="spd-off-note est-note">Traffic forecast not used'+(model.trafficUnavailable.reason?': '+esc(model.trafficUnavailable.reason):'')+'. Using route travel-time estimates.</div>':'';return trafficNote+(S.apiKey || KIND()==='ev' ? '' : '<div class="spd-off-note est-note">⚠ Without a Google API key these costs are rough estimates: website routes are approximate' + (speedOff() ? ', many stations don\'t post prices online, and speeds are planned at the limits.' : ' and many stations don\'t post prices online.') + '</div>'); }
  function grayOut(el) {
    el.classList.add('spd-off');
    var h3 = el.querySelector(':scope > h3');
    var offNote=el.querySelector('.spd-off-note');
    if(KIND()==='ev'){if(offNote)offNote.remove();}
    else if (!offNote) { if (h3) h3.insertAdjacentHTML('afterend', SPEED_OFF); else el.insertAdjacentHTML('afterbegin', SPEED_OFF); }
    el.querySelectorAll('input, button, select, textarea').forEach(function (x) { x.disabled = true; });
    el.querySelectorAll('a, [tabindex]').forEach(function (x) { x.setAttribute('aria-disabled', 'true'); x.tabIndex = -1; });
    if (!el._offObs) { el._offObs = new MutationObserver(function () { if (speedOff()) grayOut(el); else { el._offObs.disconnect(); el._offObs = null; } }); el._offObs.observe(el, { childList: true, subtree: true }); }   // parts drawn later, too
  }
  function speedCx() {
    var r = result; if (!r || speedOff() || !window.Garage || !Garage.speedFn) return null;
    var secs = flatSecs(model); if (!secs.length) return null;
    var sf = speedFn(); if (!sf) return null;
    var st = r.speedState = r.speedState || {}; st.offsets = st.offsets || {};
    var offs = secs.map(function (sc, i) { return st.offsets[i] != null ? st.offsets[i] : Garage.ruleOff(sc.limit); });
    return { secs: secs, st: st, offs: offs, f: sf.f, lo: sf.lo, hi: sf.hi };
  }
  function ratesOf(cx, offs) { return T.speedRates(cx.secs, offs, cx.f, cx.lo, cx.hi); }
  /** Plan options on the plain model at buffer mi (for the quick "is there any plan" check). */
  function baseOpts(mi) {
    var o = Object.assign({}, result.opts, { model: model });
    if (mi != null) setReserve(o, mi * model.combGpm);
    return o;
  }
  function canDo(mi, cx, offs) { return T.reachable(baseOpts(mi), ratesOf(cx, offs)); }
  /** Can the buffer slider go to this row? (rows are planned at your speeds; linked: after slowing as far as you allow) */
  /** The lowest buffer any trip may use (Adjustments' "Never below"): the slider can't go under it. */
  function bufFloor() { var f = +S.trip.bufferFloor; return f > 0 ? f : 0; }
  /** The buffer a new plan starts at: your usual one, raised to the floor. */
  function tripBuf() { return Math.max(+S.trip.bufferMi || 0, bufFloor()); }
  function bufOk(x, cx) {
    return !!(x&&x.ok&&x.mi>=bufFloor());
  }
  /** Highest offset that still has a plan — at this buffer, or (linked) at the smallest buffer. Binary search. */
  function maxOffset(cx, set) {
    var mi = result.bufMi, lo = set(null), hi = 15;
    if (!canDo(mi, cx, set(lo))) return lo;
    while (lo < hi) { var mid = Math.ceil((lo + hi) / 2); if (canDo(mi, cx, set(mid))) lo = mid; else hi = mid - 1; }
    return lo;
  }
  function speedGuard() {
    return {
      maxFor: function (i, offs) {
        var cx = speedCx(); if (!cx) return 15;
        return maxOffset(cx, function (v) { if (v == null) return offs[i]; var o = offs.slice(); o[i] = v; return o; });
      },
      maxAll: function () {
        var cx = speedCx(); if (!cx) return 15;
        var cur = cx.st.all || 0;
        return maxOffset(cx, function (v) { if (v == null) return cur; return cx.secs.map(function (sc) { return Garage.ruleOff(sc.limit, v); }); });
      },
      notes: function (mx, road) { return speedNotes(mx, road); },
      release: function () {
        replan(); // never change the selected buffer as a side effect of a speed change
      }
    };
  }
  /** Re-plan the stops at the current speeds (and buffer mi, if given): totals, buffer slider and all. */
  function replan(mi) {
    var r = result, cx = speedCx(); if (!r || !r.opts) return false;
    var o = Object.assign({}, r.opts, { model: cx ? T.withSpeeds(model, ratesOf(cx, cx.offs)) : model, lite: false });
    if (mi != null) setReserve(o, mi * model.combGpm);
    planLater(r, o, 'Planning at these speeds', function (p) {
      if (!p.ok) { LG.warn('plan', 'No plan at these speeds', { buffer: mi != null ? mi : r.bufMi,reason:p.propulsionReason,reachMi:p.reachMi }); if(KIND()==='gas'){toastMsg('No plan works at those speeds with this buffer.');return;} }
      r.plan = p; r.opts = o; if (mi != null) r.bufMi = mi; r.topSel = -1; r.sweep = null; r.dsweep = null; r.planOffs = cx ? cx.offs.join(',') : '';
      recompute(); startSweep(); keepScroll(showResult);
    });
    return true;
  }
  // A plan of a long trip takes the phone ~20-30 s: always in the background planner pool (planner.js), never on the
  // page (the buffer slider froze the app for that long). The newest request wins; the top bar shows it working.
  var planSeq = 0, planning = 0;
  function planLater(r, opts, label, done) {
    var my = ++planSeq, end0 = window.Tasks ? Tasks.begin('trip-replan', { text: label, priority: 1 }) : function () { };
    planning++; var end = function () { planning--; end0(); };
    planAsync(opts,function(){return my===planSeq&&result===r;},100).then(function (p) { end(); if (my === planSeq && result === r) done(p); },
      function (e) { end(); if (my !== planSeq) return; LG.warn('plan', 'Background plan failed', { error: e.message }); toastMsg(e.message); });
  }
  /** Plans for several option sets side by side across the planner pool; resolves in the same order. */
  var etaBatch=0;
  function planAll(list,valid) {var work=list.reduce(function(n,o){return n+TripETA.work(o);},0),width=Math.max(1,Math.min(Planner.size(),list.length)),done=0,et=eta.begin('plans-'+(++etaBatch),'batch|'+KIND()+'|'+width,work,eta.rate('kernel|'+KIND(),KIND()==='gas'?60:120)/width,'Choosing stops from cached/discovered prices');return Promise.all(list.map(function (o) { return planAsync(o,valid,1).then(function(p){done+=TripETA.work(o);et.progress(done);return p;}); })).then(function(p){et.finish(true);return p;},function(e){et.finish(false);throw e;}); }
  /** The buffer the speeds allow, as warnings: "keeps this at N mi or less". */
  function bufLimits() {
    var r = result, cx = speedCx(), sw = r && r.sweep;
    if (!cx || !sw) return null;
    var any = cx.offs.some(function (v) { return v > 0; });
    var allowed = sw.filter(function (x) { return bufOk(x, cx); });
    var maxAllowed = allowed.length ? allowed[allowed.length - 1].mi : null;
    // only blame the speeds when at the limits a bigger buffer would work
    var atLim = cx.secs.map(function () { return 0; });
    var maxAtLimit = null; sw.forEach(function (x) { if (canDo(x.mi, cx, atLim)) maxAtLimit = x.mi; });
    return { maxBuf: any && maxAllowed != null && maxAtLimit != null && maxAllowed < maxAtLimit ? maxAllowed : null, cx: cx };
  }
  function offTxt(v) { return v === 0 ? 'at the limit' : (v > 0 ? '+' : '−') + Math.abs(v) + ' mph'; }
  function capTxt(v) { return v === 0 ? 'at or below the limit' : 'at ' + offTxt(v) + ' or less'; }
  function speedNotes(mx, road) {
    var out = [], b = bufLimits();
    if (b && b.maxBuf != null) out.push('⚠ This speed keeps your buffer at ' + b.maxBuf + ' mi or less.');
    if (mx < 15) out.push('⚠ Your ' + result.bufMi + '-mi buffer keeps this ' + capTxt(mx) + '.');
    return out;
  }
  function refreshBufBox() { if ($('tsBufBox')) { var y = tpBody().scrollTop; $('tsBufBox').outerHTML = bufBox(); bindBuf(); tpBody().scrollTop = y; } }
  /** Switch the trip to this buffer (the slider's quick plan -> the full one). */
  function setBuffer(x) {
    var r = result;
    var fo = Object.assign({}, x.opts, { lite: false });
    planLater(r, fo, 'Planning with a ' + x.mi + '-mile buffer', function (p) { r.plan = p; r.opts = fo; r.bufMi = x.mi; r.topSel = -1; r.dsweep = null; recompute(); keepScroll(showResult); });
  }

  // ---------- buffer slider ----------
  function startSweep() {
    if(savedPlanCurrent()&&!savedAdjustments)return;
    if(priceReplanning)return;
    if(autoPlanning||queueWorking)return;
    var r = result;
    if(!r||!r.plan.ok)return;
    if (r.sweep || r.sweeping) return;
    r.sweeping = true;
    var top = Math.min(100, Math.max(60, Math.ceil(tripBuf() * 1.5 / 5) * 5)), list = [];
    for (var b = 5; b <= top; b += 5) list.push(b);
    [S.trip.bufferMi, tripBuf(), bufFloor(), r.bufMi].forEach(function (v) { if (v > 0 && list.indexOf(v) < 0) list.push(v); });
    list.sort(function (a, b2) { return a - b2; });
    var t0 = Date.now(), o = r.opts, opts = list.map(function (mi) { return Object.assign({}, o, { bufferGal: mi * o.model.combGpm, arriveGal: mi * o.model.combGpm, refPrice: o.refPrice, lite: true }); });
    setTimeout(function () {
      if (result !== r) { r.sweeping = false; return; }
      planAll(opts,function(){return result===r&&r.opts===o;}).then(function (plans) {
      if (result !== r) { r.sweeping = false; return; }
      // the plan changed while the sweep ran (a speed, the detour limit): these rows are for the old one
      if (r.opts !== o) { r.sweeping = false; r.sweep = null; return startSweep(); }
      // as T.bufferSweep, one buffer per worker
      var rows = plans.map(function (p, k) { return { mi: list[k], ok: p.ok, net: p.ok ? p.totals.net + (o.timeValue || 0) * (p.totals.detourMin + p.stops.length * (o.stopMinutes || 0)) / 60 : null, plan: p, opts: opts[k] }; });
      r.sweep = T.marks(rows); r.sweeping = false;
      LG.debug('plan', 'Buffer sweep in ' + (Date.now() - t0) + ' ms', rows.map(function (x) { return x.mi + ':' + (x.net == null ? '-' : x.net.toFixed(2)) + (x.mark ? '*' : ''); }).join(' '));
      if (floorUp(r)) return;
      if (result === r && $('tsBufBox')) { var el = $('tsBufBox'); el.outerHTML = bufBox(); bindBuf(); if (r.plan.ok && $('tsSpeed')) renderTripSpeed(); }
      }, function (e) { r.sweeping = false; LG.warn('plan', 'Buffer sweep failed', { error: e.message }); });
    }, 300);
  }
  // ---------- how much gas to leave with ----------
  /**
   * Read straight from the plan (so it can never disagree with the stops): when the first stop is at the start of
   * the trip, that's the gas to add before you go; otherwise leave with what you have.
   */
  function idealBox() {
    var r = result, p = r && r.plan; if (!p || !p.ok) return '';
    var m = r.opts.model || model, gpm = m.galTo(m.totalMi) / m.totalMi || model.combGpm;
    var first = p.stops[0], atStart = first && first.c.d <= 5;
    var gal = r.startGal + (atStart ? first.buyGal : 0);
    var help = 'The ' + FW().toLowerCase() + ' to have when you set off, from your plan: if its first stop is by the start (within 5 miles), you ' + (KIND() === 'ev' ? 'charge' : 'buy') + ' that much before you go. Range is at this trip\'s mileage and your speeds.';
    return '<div class="ideal" id="tsIdeal"><div class="ideal-h"><span class="nn sm">1</span>' + FW() + ' to leave with ' + A.qBtn(help) + '</div>' +
      '<div class="ideal-row"><div class="ideal-l"><div class="ideal-big">' + gal.toFixed(1) + ' ' + UN() + '</div><div class="ideal-sub">~' + Math.round(gal / gpm) + ' mi of range</div></div>' +
      '<div class="ideal-r">' + (atStart ? 'Add <b>' + first.buyGal.toFixed(1) + ' ' + UN() + '</b><small>' + esc(P.displayName(first.c.station)) + (first.c.d >= 0.5 ? ' · mile ' + first.c.d.toFixed(1) : '') + '</small>' : '<b>Nothing to add</b><small>leave with what you have</small>') + '</div></div></div>';
  }
  /** Gas in the tank at mile d of the plan (after any stop before it), and the range it gives. */
  function gasAt(d) {
    var r = result, p = r.plan, m = r.opts.model || model, gal = r.startGal, at = 0;
    T.purchases(p).forEach(function (st) { if (st.d <= d) { gal = st.arriveGal+st.buyGal; at = st.d; } });
    return gal - (m.galTo(d) - m.galTo(at));
  }
  /**
   * One tile per place after the start: the gas you'll have when you get there. Places in between (like the far end of
   * a round trip) say what that gas is enough for; the last one, on a one-way trip, whether it gets you back.
   */
  function arriveBox() {
    var r = result, p = r && r.plan; if (!p || !p.ok) return '';
    if(KIND()==='ev'&&(p.destinationCharges||[]).length)return (model.legEnds||[]).map(function(d,i){var c=p.destinationCharges.find(function(c){return c.index===i;}),arrival=c?c.arriveGal:gasAt(d),cap=Garage.tank();return '<div class="card ev-destination-summary"><h3>'+esc(stopName(route.stops[i+1]||{}))+'</h3><p>Arrive: '+Math.round(arrival/cap*100)+'%'+(c?' · After charging: '+Math.round(c.departGal/cap*100)+'%':'')+'</p>'+(c?'<p class="lead small keep">'+Math.round(c.minutes)+' min · '+c.gridKWh.toFixed(1)+' kWh · '+money(c.cost)+' (estimated)</p>':'')+'</div>';}).join('');
    var m = r.opts.model || model, gpm = m.galTo(m.totalMi) / m.totalMi || model.combGpm;
    var ends = (model.legEnds || []).slice(0, route.stops.length - 2), h = '', loop = loopTrip(route);
    ends.forEach(function (d, i) {
      var gal = gasAt(d), last = i === ends.length - 1;
      var why = loop && last ? 'Enough for the cheapest return trip' : 'Enough to reach the next fuel stop';
      h += tile(i + 2, FW() + ' at ' + stopName(route.stops[i + 1]), gal, why);
    });
    var galEnd = r.top ? r.top.endGal : p.arriveGal, miEnd = galEnd / gpm;
    var endWhy = loop ? '' : miEnd >= model.totalMi ? 'Enough for the drive back' : '';
    h += tile(route.stops.length, FW() + ' when you arrive', galEnd, endWhy);
    return h;
    function tile(n, title, gal, ok) {
      return '<div class="ideal arr" data-n="' + n + '"><div class="ideal-h"><span class="nn sm">' + n + '</span>' + esc(title) + '</div>' +
        '<div class="ideal-row"><div class="ideal-l"><div class="ideal-big">' + Math.max(0, gal).toFixed(1) + ' ' + UN() + '</div><div class="ideal-sub">~' + Math.round(Math.max(0, gal) / gpm) + ' mi of range</div></div></div>' +
        (ok ? '<div class="ok-line"><span class="okc">✓</span>' + ok + '</div>' : '') + '</div>';
    }
  }
  function swRow(mi) {
    var sw = result.sweep, best = null;
    sw.forEach(function (x) { if (!best || Math.abs(x.mi - mi) < Math.abs(best.mi - mi)) best = x; });
    return best;
  }
  /**
   * Markers on the buffer slider: gray = your usual buffer; green = where the trip gets cheaper than that, yellow =
   * where it costs more. One marker per change in cost (at the buffer nearest your usual one that gets that cost),
   * labeled with the difference, so a run of buffers that all cost the same shows once.
   */
  function bufMarks(sw, base) {
    var out = [], runs = [], prev = null;
    if (!base.ok) return out;
    sw.forEach(function (x) {
      if (!bufOk(x)) { prev = null; return; }
      var d = x.net - base.net, k = Math.abs(d) < 0.05 ? 0 : Math.round(d * 20);    // same cost to within 5¢ = one run
      if (prev && prev.k === k && (prev.mi < base.mi) === (x.mi < base.mi)) prev.rows.push(x);
      else { prev = { k: k, d: d, mi: x.mi, rows: [x] }; runs.push(prev); }
    });
    runs.forEach(function (run) {
      if (!run.k) return;
      var rows = run.rows, below = rows[0].mi < base.mi;
      var x = below ? rows[rows.length - 1] : rows[0];          // the edge nearest your usual buffer
      out.push({ mi: x.mi, d: run.d, kind: run.d < 0 ? 'good' : 'bad', row: x });
    });
    return out;
  }
  /** Room between marker labels on a slider, in % of its width (a label is ~56 px wide). */
  function markGap() { return Math.max(17, 5800 / Math.max(180, innerWidth - 100)); }
  /**
   * Give each marker a label row (up to three; the usual one and the biggest saving go first). A marker that finds no
   * room in any row isn't drawn at all, so every line on the slider says what it saves or costs. -> rows used.
   */
  function placeMarks(all, big, pos) {
    var GAP = markGap(), rows = [[], [], []];
    var free = function (row, L) { return rows[row].every(function (q) { return Math.abs(q - L) >= GAP; }); };
    all.filter(function (m) { return m.kind === 'base' || m === big; }).concat(all.filter(function (m) { return !(m.kind === 'base' || m === big); }))
      .forEach(function (m) { var L = +pos(m.mi); m.lr = free(0, L) ? 0 : free(1, L) ? 1 : free(2, L) ? 2 : -1; if (m.lr >= 0) rows[m.lr].push(L); });
    return rows[2].length ? 3 : 2;
  }
  function markHtml(m, L, attr) {
    if (m.lr < 0) return '';
    var lab = m.kind === 'base' ? 'usual' : (m.d < 0 ? '−' : '+') + money(Math.abs(m.d)).replace(/^[−-]/, '');
    return '<span class="bm ' + m.kind + (m.lr ? ' r' + (m.lr + 1) : '') + '" style="left:' + L + '%" data-snap="' + m.mi + '"' + (m.kind !== 'base' ? ' ' + attr + '="' + m.mi + '"' : '') + '><em>' + lab + '</em><i></i></span>';
  }
  /** The blue part of a buffer / detour slider's track, up to the knob (the slider is drawn by us; see app.css). */
  function fillRange(inp) { var lo = +inp.min, hi = +inp.max; inp.style.setProperty('--p', (hi > lo ? (+inp.value - lo) / (hi - lo) * 100 : 0) + '%'); }
  /** The points a slider's knob snaps to: its drawn marks (green, yellow, usual) and where it is now. */
  function snapPoints(box, cur) {
    var a = Array.prototype.map.call(box.querySelectorAll('.bm[data-snap]'), function (m) { return +m.dataset.snap; });
    if (cur != null && a.indexOf(cur) < 0) a.push(cur);
    return a.sort(function (x, y) { return x - y; });
  }
  function nearest(a, v) { var b = a[0]; a.forEach(function (x) { if (Math.abs(x - v) < Math.abs(b - v)) b = x; }); return b;
  }
  function bufBox() {
    var r = result, sw = r.sweep;
    var h = '<div class="bufbox" id="tsBufBox"><div class="tb-h">Buffer for this trip</div>' + floorRow();
    if (!sw) return h + A.ldBar('Checking other buffers') + '</div>';
    // the buffer's limits depend on your speeds, which depend on the speed limits: wait for them
    if (S.limitLookup !== false && (!model._lim || model._lim === 'loading')) return h + limBar(model, 'Waiting for speed limits') + '</div>';
    var min = sw[0].mi, max = sw[sw.length - 1].mi, cur = swRow(r.bufMi), base = swRow(tripBuf());
    if (!base.ok) base = cur;
    var pos = function (mi) { return ((mi - min) / (max - min) * 100).toFixed(2); };
    var bl = bufLimits(), warns = [];
    if (bl && bl.maxBuf != null) warns.push('⚠ Your cruising speeds keep this at ' + bl.maxBuf + ' mi or less.');
    if (bl) {
      var G0 = speedGuard(), st0 = bl.cx.st, at = st0.touched != null && st0.touched !== 'all' && bl.cx.secs[st0.touched] ? st0.touched : 'all';
      var mx0 = at === 'all' ? G0.maxAll() : G0.maxFor(at, bl.cx.offs);
      if (mx0 < 15) warns.push('⚠ This buffer keeps ' + (at === 'all' ? 'All roads' : 'that road (' + bl.cx.secs[at].limit + ' mph limit)') + ' ' + capTxt(mx0) + '.');
    }
    if (warns.length) h += '<div class="spd-warn">' + warns.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>';
    h += '<div class="buf-read"><b id="tsBufVal">' + r.bufMi + ' mi</b> <span id="tsBufCost">' + bufText(cur, base) + '</span></div>';
    var mk = bufMarks(sw, base);
    var all = mk.concat([{ mi: base.mi, kind: 'base' }]).sort(function (a2, b2) { return a2.mi - b2.mi; });
    var big = mk.filter(function (m) { return m.kind === 'good'; }).sort(function (a2, b2) { return a2.d - b2.d; })[0];
    var nRows = placeMarks(all, big, pos);
    h += '<div class="buf-track' + (nRows > 2 ? ' rows3' : '') + '"><div class="buf-marks">';
    all.forEach(function (m) { h += markHtml(m, +pos(m.mi), 'data-bm'); });
    // gray: buffers you can't use (no plan keeps that much, or your speeds would run the tank dry)
    var cx = speedCx(), band = null, bands = [], memo = {};
    for (var v = min; v <= max; v++) {
      var rw = swRow(v), okV = memo[rw.mi] != null ? memo[rw.mi] : (memo[rw.mi] = bufOk(rw, cx));
      if (!okV && !band) { band = { a: v, b: v }; bands.push(band); } else if (!okV) band.b = v; else band = null;
    }
    h += bands.map(function (bd) {
      var a = Math.max(0, (bd.a - 0.5 - min) / (max - min) * 100), b2 = Math.min(100, (bd.b + 0.5 - min) / (max - min) * 100);
      return '<span class="bgray" style="left:' + a.toFixed(2) + '%;width:' + (b2 - a).toFixed(2) + '%"></span>';
    }).join('') + '</div><input type="range" id="tsBuf" min="' + min + '" max="' + max + '" step="1" value="' + r.bufMi + '"></div>';
    h += '<div class="buf-scale"><span>' + min + ' mi</span><span>' + max + ' mi</span></div>';
    if (!bufOk(cur)) {
      var okRows = sw.filter(function (x) { return bufOk(x); }), lowOk = sw.some(function (x) { return x.ok; });
      h += '<div class="lead small keep">' + (okRows.length ? 'The highest buffer that works on this trip is ' + okRows[okRows.length - 1].mi + ' mi.' : lowOk && bufFloor() ? 'No buffer of ' + bufFloor() + ' mi or more works on this trip — lower “Never below” or check the miles left.' : 'No buffer works — check the miles left.') + '</div>';
    }
    if (r.bufMi !== tripBuf()) h += '<div class="lead small keep usual-l">Your buffer is different than usual. <a href="#" id="tsBufKeep">Make ' + r.bufMi + ' mi my usual buffer.</a></div>';
    return h + '</div>';
  }
  /** Top left of the buffer tile: the lowest buffer the slider may reach, for every trip (S.trip.bufferFloor). */
  function floorRow() {
    var help = 'The least ' + (KIND() === 'ev' ? 'charge' : 'gas') + ' you ever want left, in miles of range. The slider can\'t go below it, so trying a smaller buffer for a cheaper trip never plans you down to an almost empty tank: you reach every stop and the end with at least this much. It applies to all trips. 0 turns it off.';
    return '<div class="buf-floor"><label for="tsBufFloor">Never below</label><input type="number" id="tsBufFloor" inputmode="numeric" min="0" max="200" step="1" value="' + bufFloor() + '"><span>mi</span>' + A.qBtn(help) + '</div>';
  }
  function bindFloor() {
    var inp = $('tsBufFloor'); if (!inp) return;
    inp.onchange = function () {
      var f = Math.max(0, Math.min(200, Math.round(parseFloat(inp.value) || 0)));
      if (f === bufFloor()) { inp.value = f; return; }
      S.trip.bufferFloor = f; A.save(); LG.info('plan', 'Buffer floor: ' + f + ' mi');
      var r = result; if (!r || !r.sweep) return;
      if (r.sweep.every(function (x) { return x.mi !== f; })) { r.sweep = null; startSweep(); refreshBufBox(); return; }   // check that buffer too
      if (!floorUp(r)) refreshBufBox();
    };
  }
  /** The trip's buffer is below the floor: move it up to the lowest buffer at or above the floor that works. */
  function floorUp(r) {
    if (r !== result || !r.sweep || r.bufMi >= bufFloor()) return false;
    var up = r.sweep.filter(function (x) { return x.mi >= bufFloor() && bufOk(x); })[0];
    if (!up) return false;
    LG.info('plan', 'Buffer raised to the floor: ' + r.bufMi + ' → ' + up.mi + ' mi');
    setBuffer(up); return true;
  }
  function bufText(x, base) {
    if (!x.ok) return 'can\'t keep this much — no priced station in reach';
    var dip = x.plan.firstDip ? ' · dips below it before the first stop' : '';
    var n = x.plan.stops.length + ' stop' + (x.plan.stops.length === 1 ? '' : 's') + dip;
    if (x === base || !base.ok) return n + (x === base ? ' · your usual' : '');
    var d = x.net - base.net;
    return (Math.abs(d) < 0.05 ? 'same cost as usual' : d < 0 ? 'saves ' + money(-d) + ' vs. usual' : money(d) + ' more than usual') + ' · ' + n;
  }
  function bindBuf() {
    bindFloor();
    var inp = $('tsBuf'); if (!inp) return;
    Garage.guardRange(inp); fillRange(inp);
    var r = result, cur = swRow(r.bufMi), base = swRow(tripBuf());
    if (!base.ok) base = cur;
    var last = r.bufMi;
    // the knob snaps to the marks (and where it is now); a tick each time it lands on another one
    var snaps = snapPoints($('tsBufBox'), r.bufMi).filter(function (v) { return v === r.bufMi || bufOk(swRow(v)); });
    // no cost marks (every buffer costs the same): slide freely instead of being stuck between "usual" and here
    var snapOn = !!$('tsBufBox').querySelector('[data-bm]');
    inp.oninput = function () {
      var x = swRow(snapOn ? nearest(snaps, +inp.value) : +inp.value), v = x.mi;
      if (!bufOk(x)) { v = last; x = swRow(last); }        // can't slide into the gray
      inp.value = v; fillRange(inp);
      if (v !== last) { tick(); last = v; }
      $('tsBufVal').textContent = x.mi + ' mi'; $('tsBufCost').textContent = bufText(x, base);
    };
    $('tsBufBox').querySelectorAll('[data-bm]').forEach(function (m) { m.onclick = function () { inp.value = m.dataset.bm; inp.oninput(); inp.onchange(); }; });
    inp.onchange = function () {
      var x = swRow(+inp.value);
      if (x.mi === r.bufMi) { inp.value = x.mi; return; }
      LG.info('plan', 'Buffer slider: ' + r.bufMi + ' → ' + x.mi + ' mi', { ok: x.ok, net: x.net });
      if (!bufOk(x)) { inp.value = r.bufMi; fillRange(inp); $('tsBufVal').textContent = r.bufMi + ' mi'; $('tsBufCost').textContent = bufText(cur, base); toastMsg('No plan keeps ' + x.mi + ' mi at your speeds — the stations are too far apart.'); return; }
      setBuffer(x);
    };
    if ($('tsBufKeep')) $('tsBufKeep').onclick = function (e) { e.preventDefault(); S.trip.bufferMi = r.bufMi; A.save(); keepScroll(showResult); };
  }

  // ---------- max. detour slider ----------
  // Like the buffer slider, for the "Max. extra time" per stop: the same trip re-planned at each limit, with markers
  // where a longer (or shorter) limit makes the trip cheaper — e.g. a station that's only a few minutes farther out on
  // the way back. For this trip only, unless you make it your usual.
  var DET_STEPS = [1, 2, 3, 4, 5, 6, 7.5, 10, 12.5, 15, 20, 25, 30];
  function detMinOf(r) { return r.opts && r.opts.maxDetourMin != null ? +r.opts.maxDetourMin : +S.trip.maxDetourMin; }
  function startDetSweep() {
    if(savedPlanCurrent()&&!savedAdjustments)return;
    if(priceReplanning)return;
    if(autoPlanning||queueWorking)return;
    var r = result; if (!r || !r.opts || !r.plan || !r.plan.ok || r.dsweep || r.dsweeping) return;
    r.dsweeping = true;
    var list = DET_STEPS.slice();
    [+S.trip.maxDetourMin, detMinOf(r)].forEach(function (v) { if (v > 0 && list.indexOf(v) < 0) list.push(v); });
    list.sort(function (a, b) { return a - b; });
    var tv = function (p) { return (r.opts.timeValue || 0) * (p.totals.detourMin + p.stops.length * (r.opts.stopMinutes || 0)) / 60; };
    setTimeout(function () {
      if (result !== r) { r.dsweeping = false; return; }
      var o = r.opts;
      planAll(list.map(function (m) { return Object.assign({}, o, { maxDetourMin: m, lite: true }); }),function(){return result===r&&r.opts===o;}).then(function (plans) {
        r.dsweeping = false; if (result !== r) return;
        if (r.opts !== o) { r.dsweep = null; return startDetSweep(); }
        r.dsweep = plans.map(function (p, k) { return { mi: list[k], ok: p.ok, net: p.ok ? p.totals.net + tv(p) : null, plan: p }; });
        if ($('tsDetBox')) keepScroll(function () { $('tsDetBox').outerHTML = detBox(); bindDet(); });
      }, function (e) { r.dsweeping = false; LG.warn('plan', 'Detour sweep failed', { error: e.message }); });
    }, 450);
  }
  function detRow(v) { var best = null; (result.dsweep || []).forEach(function (x) { if (!best || Math.abs(x.mi - v) < Math.abs(best.mi - v)) best = x; }); return best; }
  function minTxt(v) { return (Math.round(v * 10) / 10) + ' min'; }
  function detText(x, base) {
    if (!x.ok) return 'no plan works with this limit';
    var n = x.plan.stops.length + ' stop' + (x.plan.stops.length === 1 ? '' : 's');
    if (x === base || !base.ok) return n + (x === base ? ' · your usual' : '');
    var d = x.net - base.net;
    return (Math.abs(d) < 0.05 ? 'same cost as usual' : d < 0 ? 'saves ' + money(-d) + ' vs. usual' : money(d) + ' more than usual') + ' · ' + n;
  }
  function detBox() {
    var r = result, sw = r.dsweep;
    var h = '<div class="bufbox detbox" id="tsDetBox"><div class="tb-h">Max. detour for this trip</div>';
    if (!sw) return h + A.ldBar('Checking other limits') + '</div>';
    var cur = detRow(detMinOf(r)), base = detRow(+S.trip.maxDetourMin);
    if (!base || !base.ok) base = cur;
    var n = sw.length, idx = function (v) { var k = 0; sw.forEach(function (x, i) { if (Math.abs(x.mi - v) < Math.abs(sw[k].mi - v)) k = i; }); return k; };
    var pos = function (v) { return (idx(v) / Math.max(1, n - 1) * 100).toFixed(2); };
    h += '<div class="buf-read"><b id="tsDetVal">' + minTxt(cur.mi) + '</b> <span id="tsDetCost">' + detText(cur, base) + '</span></div>';
    var mk = bufMarks(sw, base);
    var all = mk.concat([{ mi: base.mi, kind: 'base' }]).sort(function (a2, b2) { return a2.mi - b2.mi; });
    var big = mk.filter(function (m) { return m.kind === 'good'; }).sort(function (a2, b2) { return a2.d - b2.d; })[0];
    var nRows = placeMarks(all, big, pos);
    h += '<div class="buf-track' + (nRows > 2 ? ' rows3' : '') + '"><div class="buf-marks">';
    all.forEach(function (m) { h += markHtml(m, pos(m.mi), 'data-dm'); });
    // gray: limits with no workable plan
    var bands = [], band = null;
    sw.forEach(function (x, i) { if (!x.ok && !band) { band = { a: i, b: i }; bands.push(band); } else if (!x.ok) band.b = i; else band = null; });
    h += bands.map(function (bd) {
      var a = Math.max(0, (bd.a - 0.5) / Math.max(1, n - 1) * 100), b2 = Math.min(100, (bd.b + 0.5) / Math.max(1, n - 1) * 100);
      return '<span class="bgray" style="left:' + a.toFixed(2) + '%;width:' + (b2 - a).toFixed(2) + '%"></span>';
    }).join('');
    h += '</div><input type="range" id="tsDet" min="0" max="' + (n - 1) + '" step="1" value="' + idx(cur.mi) + '" aria-label="Max. detour per stop"></div>';
    h += '<div class="buf-scale"><span>' + minTxt(sw[0].mi) + '</span><span>' + minTxt(sw[n - 1].mi) + '</span></div>';
    if (Math.abs(cur.mi - S.trip.maxDetourMin) > 0.01) h += '<div class="lead small keep usual-l">Your max detour is different than usual. <a href="#" id="tsDetKeep">Make ' + minTxt(cur.mi) + ' my usual max detour.</a></div>';
    return h + '</div>';
  }
  function bindDet() {
    var inp = $('tsDet'); if (!inp) return;
    if (Garage.guardRange) Garage.guardRange(inp);
    fillRange(inp);
    var r = result, sw = r.dsweep, base = detRow(+S.trip.maxDetourMin) || detRow(detMinOf(r)), last = +inp.value;
    if (!base.ok) base = detRow(detMinOf(r));
    // the knob snaps to the marks (and where it is now); a tick each time it lands on another one
    var ix = function (mi) { for (var k = 0; k < sw.length; k++) if (Math.abs(sw[k].mi - mi) < 1e-6) return k; return -1; };
    var snaps = snapPoints($('tsDetBox') || inp.closest('.bufbox'), null).map(ix).filter(function (k) { return k >= 0 && sw[k].ok; });
    if (snaps.indexOf(last) < 0) snaps.push(last);
    snaps.sort(function (a2, b2) { return a2 - b2; });
    var snapOn = !!($('tsDetBox') || inp.closest('.bufbox')).querySelector('[data-dm]');   // as the buffer slider: free when nothing changes the cost
    inp.oninput = function () {
      var k = snapOn ? nearest(snaps, +inp.value) : +inp.value, x = sw[k];
      if (!x.ok) { k = last; x = sw[last]; }
      inp.value = k; fillRange(inp);
      if (k !== last) { tick(); last = k; }
      $('tsDetVal').textContent = minTxt(x.mi); $('tsDetCost').textContent = detText(x, base);
    };
    inp.onchange = function () {
      var x = sw[+inp.value]; if (!x || !x.ok || Math.abs(x.mi - detMinOf(r)) < 0.01) return;
      LG.info('plan', 'Max. detour slider: ' + detMinOf(r) + ' → ' + x.mi + ' min', { net: x.net });
      var fo = Object.assign({}, r.opts, { maxDetourMin: x.mi, lite: false });
      planLater(r, fo, 'Planning with a ' + minTxt(x.mi) + ' detour limit', function (p) { r.plan = p; r.opts = fo; r.topSel = -1; r.sweep = null; recompute(); startSweep(); keepScroll(showResult); });
    };
    $('tsDetBox').querySelectorAll('[data-dm]').forEach(function (m) {
      m.onclick = function () { var k = 0; sw.forEach(function (x, i) { if (Math.abs(x.mi - +m.dataset.dm) < 0.01) k = i; }); inp.value = k; inp.oninput(); inp.onchange(); };
    });
    if ($('tsDetKeep')) $('tsDetKeep').onclick = function (e) { e.preventDefault(); S.trip.maxDetourMin = detMinOf(r); A.save(); keepScroll(showResult); };
  }

  // Use segment timing rather than a fraction of total distance. Respect a later explicit return
  // departure. These remain estimates in the phone's timezone, not promises about a pump's clock.
  function rewardArrival(m,d,stops){
    var t=departAt().getTime(),seconds=m.timeTo(d),ends=m.legEnds||[],before=function(at){return (stops||[]).filter(function(s){return s.c.d<at;}).reduce(function(sum,s){return sum+T.stopDelay({fuelKind:KIND(),stopMinutes:KIND()==='ev'?5:3},s);},0)*60;};
    seconds+=before(d);
    if(S.trip.returnTrip&&(!windows||!windows.enabled())&&!backAuto()&&S.trip.backAt&&ends.length>1){var turn=ends[ends.length-2];if(d>=turn){var wait=new Date(S.trip.backAt).getTime()-(t+(m.timeTo(turn)+before(turn))*1000);seconds+=Math.max(0,wait||0)/1000;}}
    return new Date(t+seconds*1000);
  }
  function repriceRewards(){
    if(!result)return;
    var list=[result].concat((result.routes||[]).map(function(x){return x.res;})),seen=new Set();
    var top=result,jobs=[];
    list.forEach(function(r){if(seen.has(r)||!r.opts)return;seen.add(r);var m=r.opts.model;
      r.cands.forEach(function(c){if(c.est)return;var q=P.tripPrice(c.station,r.grade,S,new Date(),rewardArrival(m,c.d));if(q){delete c.citgo;Object.assign(c,q);}});
      r.opts=Object.assign({},r.opts,{cands:r.cands});jobs.push(r);
    });
    var end0=window.Tasks?Tasks.begin('trip-replan',{text:'Pricing CITGO rewards',priority:1}):function(){};planning++;var end=function(){planning--;end0();};
    planAll(jobs.map(function(r){return r.opts;})).then(function(plans){end();if(result!==top)return;jobs.forEach(function(r,k){r.plan=plans[k];r.sweep=null;r.dsweep=null;r.topSel=-1;});recompute();keepScroll(showResult);},function(e){end();toastMsg(e.message);});
  }
  function makeOpts(model,cands,startGal,raw){
    return makeBaseOpts(model,cands,startGal,raw);
  }
  function propulsionContext(m,raw){
    var temps=[],same=raw===rawRoute||!raw&&m.pts===model.pts,selection=raw&&raw._sel||(!legsMode()&&raw?[alts.indexOf(raw)]:null);
    if(same||selection)for(var i=0;i<hzLegs();i++){
      var a=hzAlts(i)[selection?selection[i]:hzSel(i)],e=a&&hzCache.get(a),offset=i?(m.legEnds||[])[i-1]||0:0;
      ((e&&(e.reading&&e.reading.temperatures||e.energyTemperatures))||[]).forEach(function(p){temps.push({mi:offset+p.mi,hours:p.hours});});
    }
    var ends=m.legEnds||[];
    var rule=S.speed.rule||{},off=S.trip.propulsionOffset==null?(rule.on?+rule.over||0:0):+S.trip.propulsionOffset,capOn=S.speed.capOn!=null?!!S.speed.capOn:!!rule.on;
    var savedRoads=S.trip.propulsionRoads,roadOffsets=savedRoads&&savedRoads.route===limSig(m)?Object.assign({},savedRoads.byRoad):{};
    return {weather:temps,departAt:departAt().getTime(),limits:flatSecs(m),offset:rule.on?off:Math.min(0,off),roadOffsets:roadOffsets,allowAbove:!!rule.on,speedCap:capOn?Garage.ruleCap():null,waitAt:S.trip.returnTrip&&(!windows||!windows.enabled())&&!backAuto()&&S.trip.backAt&&ends.length>1?{d:ends[ends.length-2],at:new Date(S.trip.backAt).getTime()}:null};
  }
  function fillNearMi(){var mi=+S.trip.topUpMi;return Number.isFinite(mi)&&mi>=0?mi:20;}
  // A plan's arrival reserve at the final destination is the buffer plus its "Extra to drive around there" (makeBaseOpts);
  // sweeps and the buffer slider that set a new buffer used to drop the extra (0.0.642).
  function setReserve(o,gal){o.bufferGal=gal;o.arriveGal=gal+(o.extraEndGal||0);return o;}
  var FILL_FAR_NOTE='No station was close enough to fill up near the end (within your top-up distance), so the last stop before that destination fills the tank wherever it is.';
  function makeBaseOpts(model, cands, startGal,raw) {
    var kd = KIND(), cap = Garage.tank(), curve = kd === 'ev' ? ChargeCurve.selected(Garage.car()) : null;
    if(kd==='ev'&&!curve)throw Error('Select your installed battery pack in Garage before planning.');
    var battery=kd==='ev'?batteryStart():null;
    var basic=basicMode()?basicDefaults(Garage.car()):null,arr=arrivalOpts(model);
    var options={ objective:basic&&basic.priority==='time'?'time':null, step: kd === 'ev' ? Math.max(0.1, Math.round(cap / 150 * 10) / 10) : kd === 'h2' ? 0.05 : 0.1, fillCap: kd === 'ev' ? cap * (basic?basic.chargeLimit/100:S.trip.fillUp?0.8:1) : null,preferredFillCap:kd==='ev'&&!S.trip.fillUp?Math.min(cap*.8,basic?cap*basic.chargeLimit/100:cap):null,
      priceAgeHours:kd==='ev'?Math.max(1,Math.min(720,+S.evPriceAgeHours||24)):0,priceNow:Date.now(),requireKnownPrice:kd==='ev'&&S.evAllowUnknownPrices!==true,
      model: model, cands: cands, startGal: startGal, capGal: Garage.tank(), bufferGal: tripBuf() * model.combGpm,
      propulsion:kd==='gas'?null:Object.assign({},Garage.car().propulsion,{kind:kd,capacity:cap,dcKw:curve?curve.peak:+Garage.car().dcKw||150,acKw:+Garage.car().acKw||7.2},kd==='ev'?Garage.evEnergy():{},curve?{curve:curve.points,initialTempC:battery.ambient?null:battery.temperature,ambientStart:battery.ambient===true}:{},S.trafficEnergy?{auxModel:true,preset:window.Climate&&Climate.current?Climate.current(Garage.car()):null}:{}),
      chargeCurve:curve?{points:curve.points,acKw:+Garage.car().acKw||7.2,src:curve.src}:null,propulsionContext:kd==='gas'?null:propulsionContext(model,raw),
      destinationCharges:kd==='ev'&&window.EVCharging?EVCharging.policies(S.trip,route&&route.stops||[],Garage.car(),model,cap,ChargerData.referencePrice('ev')):[],
      arriveGal: tripBuf() * model.combGpm + arr.extraEndGal, fillUp: S.trip.fillUp,
      // filling up near the end of a leg: a late, cheap fill-up is the point, so the "must save" bar drops to $0.25
      stopPenalty: arr.anyFill ? Math.min(S.trip.minSave, 0.25) : S.trip.minSave,
      detourPenalty: arr.anyFill ? Math.min(S.trip.minSave, 0.25) : S.trip.minSave,
      maxDetourMin: S.trip.maxDetourMin, timeValue: 0, fuelKind:kd, stopMinutes: kd === 'ev' ? 5 : 3,
      rewardDepartAt:departAt().getTime(),rewardPriceAt:function(c,m,stops){if(c.est||!c.station||c.station.brand!=='citgo')return Object.assign({},c,{rewardMonth:P.monthKey(rewardArrival(m,c.d,stops))});var q=P.tripPrice(c.station,gradeOf(),S,new Date(),rewardArrival(m,c.d,stops));return q?Object.assign({},c,q):c;},
      lastFull: arr.lastFull, fullLegsAt: arr.fullLegsAt, extraAt: arr.extraAt, extraEndGal: arr.extraEndGal || 0,
      // "Fill up near the end": within the trip's Top-up distance, at up to your own max extra time (trip.js nearFill, 0.0.642)
      fillNearMi: arr.anyFill ? fillNearMi() : 0, fillNearDetourMin: S.trip.maxDetourMin };
    options.skipStations=scoutSkip(cands);
    options.waits=withBackWait(restRows().length?restClockWaits(model):[],model);if(options.propulsionContext)options.propulsionContext.waits=options.waits;
    Object.defineProperty(options,'_trafficRaw',{value:raw||rawRoute});return options;
  }
  async function waitRestLimits(m,valid){ensureLimits(m);var until=Date.now()+120000;while(m._lim==='loading'&&Date.now()<until&&valid())await new Promise(function(done){setTimeout(done,50);});if(!valid())throw Error('Rest planning cancelled');if(!m._lim||m._lim==='loading'||m._lim.error)throw Error('Speed limits did not finish loading. Retry rest timing.');var secs=flatSecs(m),sf=speedFn();return m;}
  function restSpeedModel(m){var secs=flatSecs(m),sf=speedFn();return sf&&secs.length?T.withSpeeds(m,T.speedRates(secs,secs.map(function(x){return Garage.ruleOff(x.limit);}),sf.f,sf.lo,sf.hi)):m;}
  function breathe() { return UiWork.pause(); }
  // A copy of plan options made with Object.assign loses the hidden _trafficRaw, and planAsync then skips traffic (0.0.615).
  function keepTrafficRaw(o,from){if(from&&from._trafficRaw&&!o._trafficRaw)Object.defineProperty(o,'_trafficRaw',{value:from._trafficRaw});return o;}
  /** Route miles of the start (or where you're leaving from) and each destination, rests left out: around these the
   *  restroom preference steps aside (Restrooms.prefer). */
  function restroomEnds(o){var m=o&&o.model;if(!m)return [];var out=[0];Arrivals.list(route&&route.stops||[]).forEach(function(it){var d=it.end?m.totalMi:(m.legEnds||[])[it.leg];if(Number.isFinite(d))out.push(d);});return out;}
  async function planAsync(opts,valid,priority){
    // Never a plan on the mileage without the trailer: say what's missing instead (docs/TOWING_RANGE.md).
    var need=towNeed();if(need.length){LG.info('plan','Towing mileage needed',{missing:need});return {ok:false,stops:[],cands:opts.cands||[],towMissing:need,propulsionReason:TowRange.needText(need)};}
    if((opts._trafficRaw||rawRoute)&&!roadsFit(opts._trafficRaw||rawRoute)){LG.warn('plan','Plan refused: its roads are for another rig, or for a car');return {ok:false,stops:[],cands:opts.cands||[],roadsMissing:true,propulsionReason:truckWant()?busSay('These roads weren’t checked for your rig. On the Route step, get truck routes or choose car routes.'):'These are truck roads for another vehicle. Get routes again on the Route step.'};}
    if(towStale(opts.model)){LG.warn('plan','Plan refused: its fuel use is from another vehicle or trailer setup',{towing:!!carModel().load});return {ok:false,stops:[],cands:opts.cands||[],propulsionReason:'Your vehicle or trailer changed. Find stops again.'};}
    // good-restroom brands (restrooms.js): set or cleared on every plan, so switching the preference off takes effect
    delete opts.preferChains;delete opts.preferFreeAt;delete opts.preferFreeMi;if(KIND()==='gas'&&window.Restrooms)Object.assign(opts,Restrooms.prefer(S.trip,restroomEnds(opts)));
    // minimum fill (minfill.js): a hard rule on every stop; set or cleared on every plan, gas only
    delete opts.minFill;if(KIND()==='gas'&&window.MinFill)Object.assign(opts,MinFill.opts(S.trip));
    // stations whose layout you ruled out for this rig (stationscout.js): worked out again on every plan, so each replan
    // follows your latest answers. The candidate list stays whole: a station you put back can be chosen again.
    opts.skipStations=scoutSkip(opts.cands);
    // stations you told Gasket not to use (Station lists) never become stops
    if(A.ignore&&A.ignore.list().length&&opts.cands){var kept=opts.cands.filter(function(c){return !A.ignore.has(c.station);});if(kept.length!==opts.cands.length)opts.cands=kept;}
    // a closed trip (✕ / Cancel search) drops its queued plans: sweeps used to keep the workers and the page busy
    var wanted=valid;valid=function(){return (document.body.classList.contains('trip-on')||bgJob||queueWorking||!!priceReplanning)&&(!wanted||wanted());};
    var discounts={};['walmartPlus','samsMode','cashbackPct','citgoTier','citgoUsed','citgoHistory','blacklist','dieselRisk','staleHours'].forEach(function(k){discounts[k]=S[k];});
    var context={departAt:opts.rewardDepartAt,waits:opts.waits,returnAt:S.trip.returnTrip&&(!windows||!windows.enabled())&&!backAuto()&&S.trip.backAt?new Date(S.trip.backAt).getTime():null,grade:gradeOf(),discounts:discounts,now:Date.now(),valid:valid,priority:priority};
    async function forecast(stops){var raw=opts._trafficRaw,old=opts.model,base=T.buildRoute(raw,carModel()),m=await trafficPrepare(raw,base,opts.rewardDepartAt,{stops:stops,waits:opts.waits,waitAt:trafficWait(base),phase:stops.length?'fuel-stops':'route',valid:valid||function(){return !jobCancel;}});if(old._lim)m._lim=old._lim;if(raw===rawRoute)model=m;opts.model=m;if(opts.propulsionContext)opts.propulsionContext=opts._priceOriginal?Object.assign({},opts.propulsionContext,{limits:flatSecs(m),waits:opts.waits||[]}):Object.assign(propulsionContext(m,raw),{waits:opts.waits||[]});else{var secs=flatSecs(m),sf=speedFn();if(sf&&secs.length){var state=result&&result.speedState&&result.speedState.offsets||{};opts.model=T.withSpeeds(m,T.speedRates(secs,secs.map(function(s,i){return state[i]==null?Garage.ruleOff(s.limit):state[i];}),sf.f,sf.lo,sf.hi));}}}
    if(traffic&&traffic.enabled()&&opts._trafficRaw&&!opts._trafficExternal&&!opts.lite&&!opts.legDepartures)await forecast([]);
    await roadFuel(opts,null);
    var p=await Planner.run(opts,context),tm=opts._plannerTiming;
    // One stop-aware refinement uses existing candidates/prices. Slider sweeps never issue provider requests.
    if(traffic&&traffic.enabled()&&opts._trafficRaw&&!opts._trafficExternal&&!opts.lite&&!opts.legDepartures&&p.ok&&(!valid||valid())){var stops=trafficStops(p,opts);if(stops.length){await forecast(stops);await roadFuel(opts,p);p=await Planner.run(opts,context);}}
    // The same once for the wind: fuel stops and rests change the hours you're on the road after them.
    else if(opts.model.rig&&opts.model.load&&!opts.lite&&p.ok&&(p.stops||[]).length&&(!valid||valid())){await roadFuel(opts,p);p=await Planner.run(opts,context);}
    // Detached original-route comparisons use priceWindowsFit's mapped destination constraints, not current rest indices.
    if(p.ok&&!opts._priceOriginal){var ri=restPlanIssues(opts,p);if(ri.length){p.ok=false;p.restTimingInvalid=true;p.propulsionReason=ri.join(' ');}}
    if(tm)eta.observe('kernel|'+(opts.propulsion&&opts.propulsion.kind||'gas'),TripETA.work(opts),tm.runMs);return p;
  }
  // ---------- hills and wind while towing (tripconditions.js, docs/TOWING_RANGE.md) ----------
  var roadBusy=0,roadConditions=window.TripConditions&&TripConditions.create({weather:wxGet,
    bytes:tileBytes,get:function(k){var r=A.KV.get('wx',k,180*864e5);return r&&r.v;},put:function(k,v){A.KV.put('wx',k,v);},
    busy:function(on){roadBusy+=on?1:-1;if(!window.Tasks)return;if(roadBusy>0)Tasks.upsert('road-conditions',{text:'Reading hills and wind for your trailer',priority:25});else Tasks.remove('road-conditions');}});
  // Height tiles: the last ones stay in memory, because route options share most of their roads. After six failures in a row
  // the rest aren't tried for a few minutes, so a phone with no signal isn't kept waiting.
  var heightTiles=new Map(),tileFails=0,tileFailAt=0;
  function tileBytes(url){
    var hit=heightTiles.get(url);if(hit){heightTiles.delete(url);heightTiles.set(url,hit);return hit;}
    if(tileFails>=6&&Date.now()-tileFailAt<5*60e3)return Promise.reject(Error('Height tiles unavailable'));
    var stop=new AbortController(),timer=setTimeout(function(){stop.abort();},15000),run=fetch(url,{credentials:'omit',signal:stop.signal}).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.arrayBuffer();}).then(function(b){tileFails=0;return b;},function(e){tileFails++;tileFailAt=Date.now();heightTiles.delete(url);throw e;}).finally(function(){clearTimeout(timer);});
    heightTiles.set(url,run);while(heightTiles.size>60)heightTiles.delete(heightTiles.keys().next().value);return run;
  }
  window.addEventListener('cacheclear',function(){heightTiles.clear();tileFails=0;if(roadConditions)roadConditions.clear();});
  /** Before a plan with a trailer: this road's hills and the wind for this plan's own hours go into its fuel use. p: the plan so far,
   *  whose stops move the clock. The model is replaced, never changed; the hours it was read for before don't stay in it. */
  async function roadFuel(opts,p,valid){
    var m=opts.model;if(!roadConditions||!m||!m.load||opts._priceOriginal&&!m.rig)return;
    var rates=Object.prototype.hasOwnProperty.call(m,'speedRates')?m.speedRates:null,raw=opts._trafficRaw||(opts._priceOriginal?null:rawRoute);
    if(!m.rig&&raw){      // a saved plan's model: build the road again, with the traffic it was planned with
      var again=T.buildRoute(raw,carModel());if(!again.rig||Math.abs(again.totalMi-m.totalMi)>0.5)return;if(m.traffic&&m.traffic.rows)again=Traffic.overlay(again,m.traffic);if(m._lim)again._lim=m._lim;m=again;
    }
    var o=Object.assign({},opts,{model:m}),plan=p||{stops:[]},rows,until=0;if(!Number.isFinite(o.rewardDepartAt))o.rewardDepartAt=departAt().getTime();
    try{rows=windows&&windows.enabled()?windowTimeline(o,plan):T.scheduleTimeline(o,plan);}catch(e){LG.warn('plan','No times for the wind',{error:String(e.message||e)});rows=[];}
    if(windows&&windows.enabled()){var end=windows.config().end;until=end?+new Date(end)||0:0;}
    var stops=(plan.stops||[]).map(function(s){return {d:s.c.d,minutes:T.stopDelay(o,s)};});rows.forEach(function(t){(t.estimatedRestStops||[]).forEach(function(r){stops.push({d:r.d,minutes:r.minutes});});});
    try{var made=await roadConditions.apply(m,{raw:raw,timeline:rows,stops:stops,until:until});if(made!==m||m!==opts.model)opts.model=rates?T.withSpeeds(made,rates):made;}
    catch(e){LG.warn('plan','Hills and wind not counted',{error:String(e.message||e)});opts.model=m.plain.cond?T.withSpeeds(T.loaded(T.restoreModel(Object.assign({},m.plain,{cond:null})),m.rig),rates):opts.model;}
    if(!opts.lite&&opts.model.load.road)LG.debug('plan','Hills and wind',Object.assign({hillsGal:+opts.model.load.parts.hills.toFixed(2),windGal:+opts.model.load.parts.wind.toFixed(2)},opts.model.load.road));
  }
  var finding = null;   // the stop search under way (a step jump waits for it rather than stopping)
  function findStops(force) {
    if(restPending())return restPlanPromise||Promise.resolve();
    if(KIND()==='ev'&&!ChargeCurve.selected(Garage.car())){A.toast('Choose an established profile or enter a custom charging curve in Garage.');return Promise.resolve();}
    if(force===true&&!S.apiKey)force='discover';
    if (finding || busy || !model) return finding || Promise.resolve();
    return (finding = findStops1(force).finally(function () { finding = null; }));
  }
  // ---------- a station search as a job: it can run in the background, or be cancelled ----------
  var bgJob = false, jobCancel = false, searchCancelled = false;
  var scanPendingIds=new Set();
  function scanPending(id,text,order){if(jobCancel)return;var key='trip-pending:'+id;scanPendingIds.add(key);if(window.Tasks)Tasks.upsert(key,{parent:'stations',state:'pending',text:text,order:order});}
  function finishScanPending(id){var key='trip-pending:'+id;scanPendingIds.delete(key);if(window.Tasks)Tasks.remove(key);}
  function clearScanPending(){scanPendingIds.forEach(function(id){if(window.Tasks)Tasks.remove(id);});scanPendingIds.clear();}
  /** Is the trip panel showing this search's own progress (its plan steps, or Departure's price refresh)? */
  function tripShowsJob() {
    var pg = $('trip');
    return !!(pg && !pg.classList.contains('hidden') && document.body.classList.contains('trip-on') && (onPlan(step) || (step === ST_DEPART && priceRefreshActive)));
  }
  // A queued comparison can plan with the prices it already has: the batch switch skips price updates, and ✕ during
  // one (gas refresh of expired prices, EV network price pass) stops only that update; the plan still finishes.
  // A trip that reuses stored stations with old prices asks once whether to read them again (Settings → Trip defaults:
  // Ask me / Update them / Use saved prices). A comparison batch uses its own Update prices first switch.
  var SKIP_NOTE='Price update skipped; saved prices keep their original times.';
  var priceAsk={owner:null,answer:true};
  async function planningPreflight(force){if(queueWorking||KIND()!=='gas'||force===true||force==='web'||force==='prices')return;if((S.priceRefreshMode||'ask')!=='ask'||priceAsk.owner===route||!force&&(replay||savedPriceReplay()))return;var rows=restSeedRows(result);var old=rows.filter(function(s){return window.KeylessGas&&KeylessGas.needsPriceRefresh(s,gradeOf(),S.staleHours);});await askPriceRefresh({stations:old.length,rediscover:force!=='rest'});}
  async function askPriceRefresh(info){
    var mode=S.priceRefreshMode||'ask';if(queueWorking||mode==='always')return true;if(mode==='never')return false;
    if(priceAsk.owner&&priceAsk.owner===route)return priceAsk.answer;
    var owner=route,rediscover=!!info.rediscover;
    var body=rediscover?'Refresh checks the route for stations and published prices again. This can take several minutes. Use on-device data reuses saved results and checks gaps in coverage.':
      (info.stations?info.stations+' saved price'+(info.stations===1?' is':'s are')+' older than your '+(S.staleHours||24)+'-hour setting along this trip.':'Refresh expired saved prices for this trip?')+' On-device prices keep their original times.';
    var ok=!!await A.confirmDel({always:true,title:rediscover?'Refresh stations and prices?':'Refresh saved prices?',body:body,no:'Use on-device data',action:'Refresh',goClass:'primary'});
    priceAsk={owner:owner,answer:ok,rediscover:ok&&rediscover};
    LG.info('stations','Saved price update choice',{expired:info.stations,update:ok,rediscover:priceAsk.rediscover});
    return ok;
  }
  if(window.KeylessGas&&KeylessGas.askRefresh)KeylessGas.askRefresh(askPriceRefresh);
  var priceUpdating=0,pricesSkipped=false,queueSkipPrices=false;   // a skip during a batch holds for its other vehicles
  function batchSkipsPrices(){return queueWorking&&(S.batchPrices===false||queueSkipPrices);}
  async function priceUpdate(work){priceUpdating++;try{return await work();}finally{priceUpdating--;}}
  function skipPriceUpdate(){
    var gas=!!(window.KeylessGas&&KeylessGas.skipRefresh&&KeylessGas.skipRefresh());
    if(!gas&&!priceUpdating)return false;
    pricesSkipped=true;if(queueWorking)queueSkipPrices=true;if(!gas){if(window.KeylessGas)KeylessGas.cancel();if(window.EVPrices)EVPrices.cancel();}
    LG.info('stations','Price update skipped; planning with saved prices');
    var j=A.job&&A.job();if(j){j.cancelling=false;if(A.jobProg)A.jobProg(null,'Skipped the price update · planning with saved prices');}
    return true;
  }
  function cancelSearch(skipFirst) {
    if (!busy) return;
    if (skipFirst===true&&!jobCancel&&skipPriceUpdate()) return;
    jobCancel = true; priceCancelRequested = true; if (window.KeylessGas) KeylessGas.cancel();
      if(window.EVPrices)EVPrices.cancel();
    clearScanPending();
    LG.info('stations', 'Search cancelled');
  }
  /** Leaving the step that shows a running search (Back, the ✕): cancel it, or keep it running in the background. */
  function leaveAsk(go) {
    if (!busy || loadingTrip || !tripShowsJob()) { go(); return; }
    A.confirmDel({ always: true, three: true, title: 'Still finding stations', body: 'Cancel the search, or let it run in the background while you use the rest of the app. Anything that would change it is grayed out until it finishes.',
      no: 'Cancel search', action: 'Run in background', goClass: 'primary' }).then(function (v) {
      if (v === null) return;      // tapped outside: stay
      if (v) { bgJob = true; LG.info('stations', 'Search left running in the background'); } else cancelSearch();
      go(); if (A.jobDraw) A.jobDraw();
    });
  }
  /** Steps closed while a search runs: the ones that would change what it uses (the car, the route), and Stops and
   *  Departure, whose answers it's about to change (Adjustments shows its progress). */
  function jobLocked(k) { return !!priceReplanning||trafficRefreshing||!!schedulePlanning||queueWorking || !!autoPlanning || busy && !loadingTrip && (k === ST_GARAGE || k === ST_ROUTE || k === ST_TIMING || k === ST_HAZ || k === ST_STOPS || k === ST_SCOUT || k === ST_DEPART); }
  async function findStops1(force) {
    var preflightOwner=route,previousPlan=result,previousModel=model,previousContext=result&&result.plan&&result.plan.ok?PlannedTrip.identity(plannedSession(),plannedSettings()):null;await planningPreflight(force);if(route!==preflightOwner)return;
    if(!force&&priceAsk.owner===route&&priceAsk.rediscover){
      priceAsk.rediscover=false;
      force='discover';
    }
    if(restUI&&restUI.queuePlanned)restUI.queuePlanned({legs:route?TripStops.groups(route).length:1,kind:KIND(),forecast:(S.googleTraffic!==false||S.hereTraffic&&S.hereKey)&&!!(S.trip.trafficForecast||windows&&windows.enabled())});
    busy = true;adjustError=''; jobCancel = false; searchCancelled = false; bgJob = false;
    pricesSkipped=false;if(window.KeylessGas&&KeylessGas.priceRefresh)KeylessGas.priceRefresh(!batchSkipsPrices());
    choiceCandidates.clear();      // a new search: per-leg candidates from an earlier one (and their prices) are out of date
    // the map's own search around you gives way: the trip needs the website readers
    if (A.job && A.job() && A.job().kind === 'map') {
      LG.info('stations', 'The map\'s station search stops for the trip\'s'); A.job().cancel();
      for (var w = 0; w < 100 && A.job(); w++) await new Promise(function (r) { setTimeout(r, 100); });
    }
    if (A.jobStart) A.jobStart({ kind: 'trip', label: 'Finding stations', cancel: function(){cancelSearch(true);}, inline: tripShowsJob });
    mapLoaded();
    gateTabs();
    await afterPaint();
    try { if(!jobCancel)await findStops0(force); }
    catch (e) {
      if (jobCancel) { searchCancelled = true; LG.info('stations', 'Search stopped: ' + (e.message || e)); }
      else {adjustError=e.message||String(e); LG.error('plan', e.message || String(e),{stack:String(e.stack||'').slice(0,1800),restDraft:restPending(),legCount:route&&route.stops.length-1}); toastMsg(e.message || String(e)); }
      if(previousContext&&route===preflightOwner&&previousContext===PlannedTrip.identity(Object.assign({},plannedSession(),{result:previousPlan}),plannedSettings())){result=previousPlan;model=previousModel;adjustError='';built[ST_ADJ]=null;built[ST_STOPS]=null;var kept='Refresh did not finish; the previous completed plan is kept.';result.notes=result.notes||[];if(result.notes.indexOf(kept)<0)result.notes.push(kept);LG.info('plan','Previous completed plan retained after interrupted refresh',{});}else result=null;
    }
    if((jobCancel||!scheduleCollecting&&!(result&&result.plan&&result.plan.ok))&&restUI&&restUI.clearQueued)restUI.clearQueued();
    clearScanPending();busy = false; priceRefreshActive=false;progEnd();releaseIfIdle();
    var shown = tripShowsJob();
    if (A.jobEnd) A.jobEnd(shown ? null : searchCancelled ? { text: 'Station search cancelled' } :
      result && result.plan ? { text: jobCancel ? 'Search cancelled · planned with the stations found so far' : result.plan.ok ? 'Your stops are ready' : 'Stations found; no plan works yet', action: 'Open', onAction: function () { if (document.body.classList.contains('trip-on')) { step = ST_ADJ; renderStep(); } else openTrip(ST_ADJ); } } : null);
    bgJob = false; gateTabs();
    if (!onPlan(step) || !result) mapLoaded();
    if (window.__apiCount) window.__apiCount();
    if (onPlan(step) && !result) renderResults();
    if(step===ST_COMPARE){compareCapture();compareRender();}
  }
  async function findStops0(force, noReplay) {
    noReplay=noReplay||force==='retry';
    scanPending('plan','Choosing stops',100);scanPending('draw','Preparing the map and trip costs',110);
    var cap=Number(S.monthlyCap)||0,exhausted=cap>0&&N.callsThisMonth()>=cap;
    var webRefresh=force==='web';
    var discovering=force==='discover'||force!==true&&(!S.apiKey||S.keylessRegular)&&(noReplay||!savedPriceReplay());
    var wmReplay=webRefresh&&(replay||savedPriceReplay()),wmKnown=wmReplay&&wmReplay.stations,wmNeeded=!webRefresh||wmKnown&&((wmKnown.official||[]).some(function(s){return s.brand==='walmart';})||(wmKnown.google||[]).some(function(g){return (g.list||[]).some(function(s){return s.brand==='walmart';});}));
    if(wmNeeded&&KIND()==='gas'&&A.siteOn('walmart')&&(webRefresh||discovering||force===true||!replay))scanPending('walmart','Checking Walmart website prices',10);
    priceRefreshActive=webRefresh||discovering;priceCancelRequested=false;
    if(step===ST_DEPART&&webRefresh)renderStep();
    if ($('tsResults')) $('tsResults').innerHTML = skelStops('Finding stations');
    if ($('taResults')) $('taResults').innerHTML = skelAdjust('Finding stations');
    prog(0.01, webRefresh?'Starting price refresh · Estimating time…':'Finding stations');
    LG.info('stations', 'Find the best stops pressed', { miles: Math.round(model.totalMi), points: model.pts.length, force: force === true||force==='discover', mode:force||'normal' });
    await new Promise(function (r) { setTimeout(r, 30); });
    var others = altCompareList();
    warmChoiceLimits(); // overlap approved-route limits with station discovery, not slider work
    dbg.search = {};
    var models = [model];
    others.forEach(function (k) { try { models.push(buildModel(alts[k], carModel())); } catch (e) { models.push(null); } });
    // Window planning needs station geometry here, not a forecast for a provisional whole-trip departure.
    // Each approved leg/hour is forecast by windowTrafficAllowance/windowModel at its actual clock.
    if(traffic&&traffic.enabled()&&!scheduleCollecting)await Promise.all(models.map(async function(m,ti){if(!m)return;var traw=ti?alts[others[ti-1]]:rawRoute;models[ti]=await trafficPrepare(traw,m,departAt().getTime(),{queue:{index:ti,total:models.length},label:traw.description||'Route '+(ti+1)});if(ti===0)model=models[ti];}));
    var okModels = models.filter(Boolean), okKs = [altSel].concat(others).filter(function (k, i) { return models[i]; });
    if(queueWorking&&!force&&!replay&&route&&route.histId){var shared=A.KV.get('trips','trip|'+route.histId),sv=shared&&shared.v,pick=VehicleCompare.sharedReplay(sv,S.carId,KIND());
      // 0.0.264 log: an EV saved the trip last, so both gas cars found no gas list at the top level and rescanned the route
      if(pick){replay={id:route.histId,t:pick.t||shared.t,stations:pick.stations,alts:sv.alts,partial:true};if(pick.stations!==sv.stations)LG.info('stations','Reusing a comparison car\'s saved stations',{kind:KIND(),own:pick.own,ageSec:Math.round((Date.now()-(+replay.t||0))/1000)});}}
    // Saved-trip refresh is price-only, including the old refresh action after Places runs out.
    var webSummary=null;
    if(webRefresh){
      if(!replay)replay=savedPriceReplay();
      if(!replay||!replay.stations||KIND()!=='gas')throw new Error('Website price refresh needs a saved fuel trip.');
      var refreshingReplay=replay;
      var cloned=JSON.parse(JSON.stringify(replay.stations)),known=cloned.official||[];
      (cloned.google||[]).forEach(function(g){known=known.concat(g.list||[]);});
      var priority=result&&result.plan&&result.plan.stops?result.plan.stops.map(function(s){return s.c.station.id;}):[];
      var priceWork=KeylessGas.refreshKnown(known,function(f,label){prog(0.02+f*0.8,label);},priority,gradeOf());
      if(priceCancelRequested)KeylessGas.cancel();
      webSummary=await priceWork;
      if(replay!==refreshingReplay)throw new Error('The trip changed while prices were loading; no saved trip was overwritten.');
      var at=0;
      cloned.official=(cloned.official||[]).map(function(){return webSummary.stations[at++];});
      (cloned.google||[]).forEach(function(g){g.list=(g.list||[]).map(function(){return webSummary.stations[at++];});});
      cloned.priceRefresh={updated:webSummary.updated,total:webSummary.total,retained:webSummary.retained,at:webSummary.at,websiteLoads:webSummary.websiteLoads,errors:webSummary.errors,cancelled:webSummary.cancelled,grade:webSummary.grade};
      replay.stations=cloned;
      var saved=A.KV.get('trips','trip|'+replay.id);
      if(saved&&saved.v){saved.v.stations=cloned;A.KV.put('trips','trip|'+replay.id,saved.v);}
      dbg.search.keyless=cloned.priceRefresh;
      if(webSummary.blocked)A.showSiteCheck(webSummary.blockedSite||'gasweb',webSummary.blockedSite==='walmart'?'Walmart':webSummary.blockedSite==='murphy'?'Murphy USA':'Google Maps web');
    }
    var rp = (force === true||force==='discover'||noReplay)&&!webRefresh ? null : replay, rpSt = null, partialKs = null;
    var altReplay=rp&&KIND()!=='gas'&&rp.stations.kind===KIND()?{saved:rp}:null;
    if (rp && (KIND() !== 'gas' || (rp.stations.kind || 'gas') !== 'gas')) rp = null; // gas replay has a separate reconciliation path
    if (rp) {
      // which route each saved station list was for (older saves: worked out from the saved route options)
      rpSt = { official: rp.stations.official, google: (rp.stations.google || []).map(function (g) { return Object.assign({}, g, { sig: g.sig || (rp.alts && rp.alts[g.k] ? altSig(rp.alts[g.k]) : '') }); }) };
      if ((rp.partial || force === 'missing') && !webRefresh) {
        var have = rpSt.google.map(function (g) { return g.sig; }), missKs = okKs.filter(function (k) { return have.indexOf(altSig(alts[k])) < 0; });
        if (missKs.length && missKs[0] === okKs[0]) {
          LG.info('stations', 'A different route than the saved trip used — searching it'); rp = null; rpSt = null;
        } else if (missKs.length) partialKs = missKs;   // your route was searched; only the routes it never covered are
      }
    }
    var ga = null;
    if (partialKs) {
      // the saved trip covers your route and some approved alternatives: search only the others, keep the rest
      LG.info('stations', 'Using the stations saved with this trip (' + agoText(Date.now() - rp.t) + '); searching only the ' + partialKs.length + ' route(s) it never covered');
      var keepKs = okKs.filter(function (k) { return partialKs.indexOf(k) < 0; }), modelOf = function (k) { return okModels[okKs.indexOf(k)]; };
      var kept = await gatherAll(keepKs.map(modelOf), function () { }, {}, false, rpSt, keepKs);
      var legOnly = partialKs.map(function (k) { var a = alts[k]; return legsMode() && a._leg != null ? hzModel(hzAlts(a._leg)[a._sel[a._leg]]) : modelOf(k); });
      var cover = discovering || !S.apiKey || S.keylessRegular ? await KeylessGas.discoveryPhasesAsync([okModels[0]], legOnly, T, P, function(){return !jobCancel;}) : null, missDebug = {};
      scanPending('alternatives', 'Searching approved alternative routes', 20); finishScanPending('alternatives');
      var found = await gatherAll(legOnly, function (f, l) { prog(.02 + f * .85, 'Approved alternatives · ' + l); }, missDebug, S.apiKey && !S.keylessRegular ? false : 'discover-cache', null, partialKs, cover && cover.alternatives);
      var pool = (rpSt.official || []).concat.apply(rpSt.official || [], rpSt.google.map(function (g) { return g.list || []; }));
      var dropX = function (s) { var c = Object.assign({}, s); delete c.detourExact; delete c.detourMi; delete c.detourRange; return c; };
      var proj = { localOnly: true, official: found.raw.official || [], google: partialKs.map(function (k, i) { var a = alts[k], shift = a._leg > 0 ? (modelOf(k).legEnds || [])[a._leg - 1] || 0 : 0;
        return { k: k, sig: altSig(a), list: P.mergeSites(P.reconcileStations(pool.map(dropX).concat((found.raw.google[i] || []).map(function (s) { var c = Object.assign({}, s); if (c.detourRange) c.detourRange = c.detourRange.map(function (d) { return d + shift; }); return c; })))) }; }) };
      var added = await gatherAll(partialKs.map(modelOf), function () { }, {}, false, proj, partialKs);
      added.per.forEach(function (g, i) { g.notes = g.notes.concat(found.per[i].notes || []); });
      var pick = function (k, field) { var i = keepKs.indexOf(k); return i >= 0 ? kept[field][i] : added[field][partialKs.indexOf(k)]; };
      ga = { per: okKs.map(function (k) { return pick(k, 'per'); }), cachedAgeMs: Date.now() - rp.t,
        raw: { official: P.reconcileStations((kept.raw.official || []).concat(added.raw.official || [])), google: okKs.map(function (k) { var i = keepKs.indexOf(k); return i >= 0 ? kept.raw.google[i] : added.raw.google[partialKs.indexOf(k)]; }), kind: 'gas' } };
      dbg.search = { alternatives: missDebug, keyless: missDebug.keyless };
      rp = null;   // saved again below with every route's stations
    }
    if (rp) LG.info('stations', 'Using the stations saved with this trip (' + agoText(Date.now() - rp.t) + ') — no lookups');
    if(!ga&&others.length&&!rpSt)scanPending('alternatives','Searching approved alternative routes',20);
    if(ga){ /* searched only the routes the saved trip never covered (above) */ }
    else if(others.length&&!rpSt){
      var firstDebug={},restDebug={};
      var extraModels=okKs.slice(1).map(function(k,i){var a=alts[k];return legsMode()&&a._leg!=null?hzModel(hzAlts(a._leg)[a._sel[a._leg]]):okModels[i+1];});
      var coverage=discovering?await KeylessGas.discoveryPhasesAsync([okModels[0]],extraModels,T,P,function(){return !jobCancel;}):null;
      if(coverage)LG.info('keyless','Shared primary/alternative coverage',{primaryAreas:coverage.primary.length,alternativeAreas:coverage.alternatives.length,reusedPrimaryAreas:coverage.alternatives.plan.reusedPrimaryAreas});
      var sharedAreas=coverage&&coverage.primary.concat(coverage.alternatives);if(sharedAreas)finishScanPending('alternatives');if(sharedAreas)sharedAreas.plan=Object.assign({},coverage.primary.plan,{cells:sharedAreas.length,alternativeAreas:coverage.alternatives.length});
      var first=await gatherAll([okModels[0]],function(f,l){prog(.02+f*.45,'Approved routes · '+l);},firstDebug,force,altReplay,[okKs[0]],sharedAreas);
      var rest;
      if(jobCancel||firstDebug.keyless&&firstDebug.keyless.blocked){rest={per:okModels.slice(1).map(function(){return {cands:[],notes:['Alternative search not started after cancellation or restriction.'],unpriced:0,stale:0,grade:gradeOf()};}),raw:{official:[],google:okModels.slice(1).map(function(){return [];})}};}
      else {
        finishScanPending('alternatives');
        // A multi-leg alternative changes one leg, not the whole trip. Discover
        // only that changed leg, then project the saved union onto full routes.
        var searched=await gatherAll(extraModels,function(f,l){prog(.47+f*.43,'Approved alternatives · '+l);},restDebug,discovering?'discover-cache':false,altReplay,okKs.slice(1),coverage&&coverage.alternatives);
        var baseStations=(first.raw.official||[]).concat.apply(first.raw.official||[],first.raw.google||[]);
        var drop=function(s){var c=Object.assign({},s);delete c.detourExact;delete c.detourMi;delete c.detourRange;return c;};
        // the primary's stations plus the alternatives' own: one copy each (they overlap, and were listed twice)
        var projected={localOnly:true,official:searched.raw.official||[],google:okKs.slice(1).map(function(k,i){var a=alts[k],shift=a._leg>0?(okModels[i+1].legEnds||[])[a._leg-1]||0:0;return {k:k,sig:altSig(a),list:mergeRouteStations(baseStations.map(drop).concat((searched.raw.google[i]||[]).map(function(s){var c=Object.assign({},s);if(c.detourRange)c.detourRange=c.detourRange.map(function(d){return d+shift;});return c;})))};})};
        if(KIND()==='ev')projected.skipNetworkPrices=true; // projection is not another price-refresh request
        rest=await gatherAll(okModels.slice(1),function(){},{},false,projected,okKs.slice(1));
        rest.per.forEach(function(g,i){g.notes=g.notes.concat(searched.per[i].notes||[]);});
      }
      dbg.search={primary:firstDebug,alternatives:restDebug,keyless:restDebug.keyless||firstDebug.keyless};
      if(restDebug.keyless&&(restDebug.keyless.cancelled||restDebug.keyless.blocked))first.per[0].notes.push('Alternative discovery was '+(restDebug.keyless.blocked?'restricted':'cancelled')+'; only completed results were kept.');
      ga={per:first.per.concat(rest.per),cachedAgeMs:Math.max(first.cachedAgeMs||0,rest.cachedAgeMs||0),raw:{official:P.reconcileStations((first.raw.official||[]).concat(rest.raw.official||[])),google:first.raw.google.concat(rest.raw.google),kind:first.raw.kind,incomplete:first.raw.incomplete||rest.raw.incomplete||searched&&searched.raw.incomplete}};
    }else ga=await gatherAll(okModels, function (f, l) { prog(0.02 + f * 0.9, l + (others.length ? ' (' + okModels.length + ' routes)' : '')); }, dbg.search, force, rpSt||altReplay, okKs);
    choicePool=ga.raw;
    choiceCandidates.clear();ga.per.forEach(function(g,i){cacheChoiceCandidates(alts[okKs[i]],okModels[i],g);});if(scheduleCollecting)return;
    // cancelled: website discovery hands back what it finished (planned with, and noted); anything else stops here
    if (jobCancel && !(dbg.search.keyless && dbg.search.keyless.cancelled) && !webRefresh) throw new Error('cancelled while finding stations');
    if (rp) ga.cachedAgeMs = Date.now() - rp.t;
    var g = ga.per[0];
    var refreshInfo=webSummary||rp&&rp.stations.priceRefresh;
    if(refreshInfo)g.notes.push((refreshInfo.cancelled?'Cancelled website refresh: ':'Website refresh: ')+refreshInfo.updated+'/'+refreshInfo.total+' saved stations matched'+(refreshInfo.grade?' for '+refreshInfo.grade:'')+'; '+refreshInfo.retained+' left unchanged. No new stations discovered; no Places or Routes API calls for that refresh. Website retrieval is not a pump-price update timestamp.');
    if(refreshInfo)g.notes=g.notes.concat(refreshInfo.errors||[]);
    var cands = g.cands, notes = g.notes, unpriced = g.unpriced, stale = g.stale, grade = g.grade;
    finishScanPending('plan');prog(0.93, 'Choosing stops');
    if (ord(step) >= ST_ADJ) mapLoading('Choosing stops', 0.93);
    var startGal = startFuel(model);
    if(KIND()!=='gas'){prog(.93,'Checking route energy and speed limits');await energyLimits(model,rawRoute);if(jobCancel)throw Error('cancelled while checking route energy');}
    await waitRestLimits(model,function(){return !jobCancel;});
    var opts = makeOpts(model, cands, startGal,rawRoute), planOffs = null;
    var secs0 = flatSecs(model), sf0 = !speedOff() && secs0.length ? speedFn() : null;
    if (sf0) {
      var offs0 = secs0.map(function (sc) { return Garage.ruleOff(sc.limit); });
      planOffs = offs0.join(',');
      if (offs0.some(function (v) { return v; })) opts.model = T.withSpeeds(model, T.speedRates(secs0, offs0, sf0.f, sf0.lo, sf0.hi));
    }
    await paint();
    var t0 = Date.now();
    // Automatic planning re-plans every route and setting right after this, so the first plan only needs to be a sampled,
    // lite one (it used to take 150–200 s on 3,000+ stations before the search even began). A sample that fails uses all.
    var quick=!!autoPlanning&&!scheduleCollecting&&cands.length>300,fullOpts=opts;if(quick){opts=Object.assign({},opts,{lite:true});opts.cands=T.previewCandidates(opts);}
    var plan = await planAsync(opts), estUsed = 0;
    if(quick&&(!plan.ok||plan.firstDip)){opts=fullOpts;plan=await planAsync(opts);}
    // nothing priced in reach somewhere (very rural): let stations with no posted price fill the gap, at an estimate
    if ((!plan.ok || plan.firstDip) && g.unpricedCands && g.unpricedCands.length) {
      var oEst = keepTrafficRaw(Object.assign({}, opts, { cands: cands.concat(g.unpricedCands) }), opts);
      var pEst = await planAsync(oEst);
      if (pEst.ok && (!plan.ok || !pEst.firstDip)) {
        plan = pEst; opts = oEst; cands = oEst.cands; estUsed = pEst.stops.filter(function (x) { return x.c.est; }).length;
        LG.info('plan', 'Used ' + estUsed + ' station(s) with no posted price (nothing priced in reach)');
      }
    }
    // the saved trip's stations can't make this route work (another route than it searched, or too few in reach):
    // find the stations along it, the same way a new trip would
    if (!plan.ok && rp && !webRefresh && !rpSt.google.some(function (g) { return g.sig === altSig(alts[altSel]); })) {
      LG.info('plan', 'The saved stations can\'t plan this route; finding stations along it', { candidates: cands.length, reachMi: plan.reachMi });
      return findStops0(force, true);
    }
    if (plan.ok && plan.fillNearSkipped) notes.push(FILL_FAR_NOTE);
    if (plan.ok && plan.fullLegsSkipped) notes.push('Gasket couldn\u2019t fill up (or keep the extra miles) before every destination along the way with the stations it found, so this plan only keeps your buffer there.');
    if (plan.ok && plan.rulesYielded && window.MinFill) notes.push(MinFill.yieldNote(plan.rulesYielded, ruleDestName));
    if (plan.ok && plan.minFillSkipped && window.MinFill) notes.push('No plan with the stations Gasket found lets every stop wait until ' + MinFill.describe(S.trip) + ', so this plan ignores “Only stop when it’s worth filling”. Choose a lower threshold in Parameters to use it on this trip.');
    LG.info('plan', plan.ok ? 'Planned ' + plan.stops.length + ' stop(s) in ' + (Date.now() - t0) + ' ms' : 'No workable plan', {
      candidates: cands.length, unpriced: unpriced, stale: stale, tooFar: plan.tooFar, reachMi: plan.reachMi, fullLegs: opts.fullLegsAt ? opts.fullLegsAt.length : 0, extraLegs: opts.extraAt ? opts.extraAt.length : 0, fullEnd: !!opts.lastFull, fillNearMi: opts.fillNearMi || 0, fillNearSkipped: !!plan.fillNearSkipped, fullLegsSkipped: !!plan.fullLegsSkipped,reason:plan.propulsionReason,limits:opts.propulsionContext&&opts.propulsionContext.limits.length,weather:opts.propulsionContext&&opts.propulsionContext.weather.length,
      stops: plan.ok ? plan.stops.map(function (s) { return { name: s.c.station.name, mile: Math.round(s.c.d), price: s.c.price, buy: Math.round(s.buyGal * 10) / 10, why: s.why }; }) : null });
    LG.debug('plan', 'Candidates', cands.map(function (c) { return [c.station.name, Math.round(c.d), c.price, Math.round(c.detourMi * 10) / 10]; }));
    result = { plan: plan, opts: opts, cands: cands, notes: notes, unpriced: unpriced, stale: stale, grade: grade, startGal: startGal,
      topMi: S.trip.topUpMi, topSel: -1, bufMi: tripBuf(), cachedAgeMs: ga.cachedAgeMs, fromHistory: !!rp, planOffs: planOffs, estUsed: estUsed };
    Object.defineProperty(result,'_unpriced',{value:g.unpricedCands||null});   // for a replan without a ruled-out station; hidden, so it isn't saved with the plan
    if(plan.ok&&restWaits(model).length)result.schedule=T.scheduleTimeline(opts,plan);
    if(routeFlow())result.routes=[{k:altSel,model:model,res:result}];
    finishScanPending('draw');prog(0.97, 'Drawing the map');
    await paint();
    var t1 = Date.now();
    recompute();
    LG.debug('plan', 'Top-ups, trip cost and drive back in ' + (Date.now() - t1) + ' ms');
    startSweep();startDetSweep(); // don't hold primary previews behind alternative-route plans
    // other routes Google suggested: same trip, same rules, gas valued at the same price so totals compare fairly
    if (others.length&&!autoPlanning) {
      result.routes = [{ k: altSel, model: model, res: result }];
      var gi = 1, jobs = [];
      // every other route planned at once across the planner pool (one after another took about a minute)
      for (var oi = 0; oi < others.length; oi++) {
        var k = others[oi], m2 = models[oi + 1];
        if (!m2) { jobs.push({ k: k, error: true }); continue; }
        if(KIND()!=='gas')await energyLimits(m2,alts[k]);
        var g2 = ga.per[gi++], o2 = makeOpts(m2, g2.cands, startGal,alts[k]);
        if (plan.ok) o2.refPrice = plan.refPrice;
        jobs.push({ k: k, m2: m2, g2: g2, o2: o2, p: planAsync(o2) });
      }
      for (var ji = 0; ji < jobs.length; ji++) {
        var jb = jobs[ji];
        if (jb.error) { result.routes.push({ k: jb.k, model: model, res: { plan: { ok: false } }, error: 'couldn\'t read that route' }); continue; }
        var p2 = await jb.p;
        result.routes.push({ k: jb.k, model: jb.m2, res: { plan: p2, opts: jb.o2, cands: jb.g2.cands, notes: jb.g2.notes, unpriced: jb.g2.unpriced, stale: jb.g2.stale, grade: jb.g2.grade,
          startGal: startGal, topMi: S.trip.topUpMi, topSel: -1, bufMi: tripBuf(), cachedAgeMs: ga.cachedAgeMs } });
      }
      LG.info('routes', 'Other routes checked', compareRoutes().map(function (c) { return { via: c.via, saves: c.saves && Math.round(c.saves * 100) / 100, extraMin: Math.round(c.extraMin), ok: c.ok, worth: c.worth }; }));
    }
    startSweep();
    if(!jobCancel&&(!rp||result.plan.ok)){try{saveTrip(ga.raw,okKs,rp&&rp.stations);}catch(e){LG.warn('history','Could not save the Stops checkpoint',String(e));}}
    busy = false;priceRefreshActive=false;
    progEnd();
    await breathe();
    var t2 = Date.now();
    if (ord(step) >= ST_ADJ) showResult();
    if(traffic&&traffic.enabled())hzPreload();
    LG.debug('plan', 'Results drawn in ' + (Date.now() - t2) + ' ms');
  }
  /** Top-ups, trip cost, and the drive back — cheap to redo when you change the top-up choice. */
  function recompute() {
    var r = result, p = r.plan, o = r.opts;
    if(hoursUI)hoursUI.apply(r);
    if(p.ok&&restWaits(o.model).length){var issues=restPlanIssues(o,p);if(issues.length){p.ok=false;p.restTimingInvalid=true;p.propulsionReason=issues.join(' ');}else r.schedule=T.scheduleTimeline(o,p).map(function(t,i){var l=route.legs&&route.legs[i];return Object.assign(t,{raw:l&&l.alts[l.sel],index:l&&l.sel||0});});}
    r.tops = p.ok && !p.lite && fullEndOn() ? T.topUps(Object.assign({}, o, { cands: p.cands }), p, r.topMi).slice(0, 4) : [];
    if (r.topSel >= r.tops.length) r.topSel = -1;
    var top = r.topSel >= 0 ? r.tops[r.topSel] : null;
    r.top = top;
    if (!p.ok) { r.acc = null; return; }
    var outLeg = { stops: T.purchases(p), arriveGal: p.arriveGal };
    if (top) { outLeg.stops.push({ arriveGal: top.arriveGal, buyGal: top.buyGal, price: T.purchasePrice(top) }); outLeg.arriveGal = top.endGal; }
    var legs = [outLeg];
    r.startPrice = startRate(p);
    r.acc = T.account(r.startGal, r.startPrice, T.likely(legs, r.startGal, o.model.load));
  }
  function dedupe(list) { var seen = {}; return list.filter(function (s) { if (seen[s.id]) return false; seen[s.id] = 1; return true; }); }

  // ---------- step 3 (Stops): the plan ----------
  /** Redraw whatever step is showing with the current plan. */
  function showResult() {
    if(queueWorking){compareRender();return;}
    if ($('trip') && $('trip').classList.contains('hidden')) return;    // finished in the background: shown when the trip opens again
    document.body.classList.add('trip-on');
    if (onPlan(step) && ($('tsResults') || $('taResults'))) { renderResults(); drawSoon(); }
    else if (step === ST_SCOUT) { renderScout(); drawSoon(); }
    else if (step === ST_DEPART) renderStep();
    scoutCheck();
  }
  /** Draw the route and stops once the list is on screen (the map takes a moment on a long trip). */
  function drawSoon() {
    var r0 = result;
    requestAnimationFrame(function () { setTimeout(function () {
      if (result !== r0 || !onPlan(step)&&step!==ST_SCOUT||$('trip').classList.contains('hidden')) return;
      if(!recommendationActive())drawRoute();else{layer.clearLayers();drawn={};} fitBtn(); if (!busy&&!choicePlanning) mapLoaded();
    }, 0); });
  }
  var BULB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-1H9v1zm3-19a7 7 0 0 0-4 12.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.26A7 7 0 0 0 12 2z"/></svg>';
  function tipBox() {
    return '<div class="tipbox">' + BULB + '<div><b>Tip:</b> A <b>shorter buffer</b> gives you more range, so you can reach cheap stations right off the highway. ' +
      'A <b>longer max detour</b> lets cheaper stations farther off the route count, but only if they save more money than the extra miles cost.</div></div>';
  }
  function renderResults() {
    if(priceReplanning){var active=$('tsResults')||$('taResults');if(active)active.innerHTML='<div class="card" role="status"><h3>Refreshing your automatic plan</h3><p>Updating station prices, buffer and maximum detour. Existing rest stops stay unless a cheaper original route is selected.</p></div>';return;}
    hideIgnoredResult(result);
    if(schedulePlanning){var target=$('tsResults')||$('taResults');if(target)target.innerHTML='<div class="card" aria-busy="true"><h3>Finding trip recommendations</h3><p class="lead keep">Screening approved routes and forecasts, then planning the most promising trips.</p></div>';return;}

    if(queueWorking){compareRender();return;}
    var el = $('tsResults'), ea = $('taResults'); if (!el && !ea) return;
    if(autoPlanning){if(el)el.innerHTML='<div class="card"><h3>Choosing your trip</h3><p class="lead keep">Comparing approved routes, buffer and detour. Your speed settings stay unchanged.</p></div>';return;}
    clearRecommendationMaps();
    if(recommendationActive()&&result&&result.plan.ok){startRecommendations();el.innerHTML=recommendationsHtml();bindRecommendations();return;}
    var put = function (sh, ah) { var note=result&&result.savedPlanAt?'<p class="lead small keep" data-saved-plan>Saved plan · '+esc(new Date(result.savedPlanAt).toLocaleString())+' · stored prices and traffic</p>':'';if(el)el.innerHTML=note+sh;if(ea)ea.innerHTML=note+(ah==null?sh:ah); };

    queueStopsSnapshot();
    var r = result;
    if(restPending()){var rests=restRows(),summary=(hoursUI?hoursUI.failedHtml():'')+'<div class="card"><h3>Adding rest stops</h3><p class="lead keep">'+(restUI&&restUI.nightly()?'Choose when to leave each rest to see the next night.':'Keep adding stops, then choose when to leave each one.')+'</p>'+(route.restPlanError?'<p class="warn" role="alert">'+esc(route.restPlanError)+'</p><button class="btn tonal" data-rest-fix-windows>Review trip time windows</button>':'')+(route.restStartAdjustment?'<p class="lead keep">First-leg start moved earlier within your window to '+esc(new Date(S.trip.depart).toLocaleString())+' to keep your original later-leg departures.</p>':'')+rests.map(function(x){return '<p><b>'+esc(x.point.short||x.point.label)+'</b> · about '+Math.round((x.rest.roughDrivingMinutes||0)+x.rest.minimumRest)+' min added, including '+x.rest.minimumRest+' min rest</p>';}).join('')+'<p class="lead small keep">'+'Fuel planning waits until you finish rest timing. Arrival estimates reuse your previous fuel stops; final planning checks range and discovers missing stations if needed.'+'</p></div>';put(summary);[el,ea].filter(Boolean).forEach(function(host){var fix=host.querySelector('[data-rest-fix-windows]');if(fix)fix.onclick=function(){step=ST_TIMING;renderStep();};});var active=step===ST_STOPS?el:ea;if(active){active.insertAdjacentHTML('beforeend',(autoPriority()?automaticRefreshTile():'')+restUI.tile());restUI.bind(active);}routeGate();return;}
    if(adjustError&&!busy){put('<div class="msg err">'+esc(adjustError)+'</div>');routeGate();return;}
    [ST_ADJ, ST_STOPS].forEach(function (k) { if (built[k]) { built[k].result = result; built[k].model = model; } });
    if (!r && loadingTrip) { put(skelStops('Opening your trip'), skelAdjust('Opening your trip')); return; }
    if (!r && busy && model) { put(skelStops('Finding stations'),skelAdjust('Finding stations'));return; }
    if (!r) {
      var need = hasFuel();
      put(model ? '<div class="card empty-res">' + (need ? 'Stops appear here.' : 'Say how much is in your tank in Parameters.') + '</div>' : '',
        model ? '<div class="card empty-res">' + (searchCancelled ? 'Station search cancelled. <button class="btn primary sm" id="tFindAgain">Find stations</button>' : need ? 'Your adjustments appear here once the stops are planned.' : 'Say how much is in your tank in Parameters.') + '</div>' : '');
      if ($('tFindAgain')) $('tFindAgain').onclick = function () { searchCancelled = false; findStops(); };
      return;
    }
    var p = r.plan, h = '', ah = refreshCard()+tipBox();
    if(!p.ok&&KIND()==='ev'){startEVRecovery();evFailureNotice();if(step===ST_STOPS&&evRecovery&&evRecovery.base===result){if(el)el.innerHTML=evRecoveryHtml();bindEVRecovery();routeGate();return;}}
    // warnings first: what could go wrong on this trip
    var w = [];
    if(S.trafficEnergy)w.push({t:'Experimental energy estimates use assumed stop-and-go patterns and cabin loads. Actual fuel use and range may differ.'});
    if(p.propulsion){var ef=p.propulsion.flags||[];w.push({t:KIND()==='h2'?'Hydrogen speed estimates are unvalidated; weather effects on consumption are unknown.':'EV energy, charging time and losses are estimates. '+(ef.some(function(x){return /^weather_/.test(x);})?'Hourly temperatures are missing for part of this trip; those sections use 20°C. ':'' )+'Confirm charging access and rates before travel.'});}
    if(p.higherChargeFallback)w.push({t:'This route needs charging above the preferred '+p.higherChargeFallback.preferredPct+'% at '+p.higherChargeFallback.stops+' stop(s), up to '+p.higherChargeFallback.maxPct+'%. Near-full charging is slower; the estimate includes that extra charging time. Confirm your car and the stations allow the required charge level.'});
    if(KIND()!=='gas'&&StationScout.hooked(Garage.car()).length)w.push({t:'Range doesn’t count your trailer: Gasket can’t work that out for electric or hydrogen vehicles yet. Towing can cut it by half or more, so plan shorter stretches.'});
    if (!p.ok) {
      var gap='No plan keeps you above a '+r.bufMi+'-mile buffer. '+(p.reachMi>0?'The current station list cannot bridge the gap past mile '+Math.round(p.reachMi)+'.':'No usable stop is reachable within your current range and detour limit.');
      if(KIND()==='ev'){
        var reachable=(r.cands||[]).filter(function(c){return r.opts.model.galTo(c.d)+(c.detourMi||0)*r.opts.model.cityGpm/2<=r.startGal;}).sort(function(a,b){return a.detourMin-b.detourMin;});
        if(!p.reachMi&&reachable.length&&reachable[0].detourMin>r.opts.maxDetourMin)gap+=' A reachable charger needs about '+Math.ceil(reachable[0].detourMin)+' min of extra driving; your limit is '+r.opts.maxDetourMin+' min.';
        gap+=' Check the selected charger types in Parameters → Charging stops, the detour limit and starting charge. Discovery errors below mean coverage is incomplete—not that chargers do not exist.';
      }else gap+=' Try a smaller buffer or check the miles left.';
      var energyErrors={charge_timeout:'Charging would exceed the estimate’s time limit. Try faster chargers or another route.',charger_power_insufficient:'The selected charger cannot supply the estimated charging and cabin/cooling load. Try another charger type.',weather_reserve_violated:'Weather-adjusted energy use would breach your buffer. Review starting charge, buffer and available chargers.',energy_exhausted:'The weather-adjusted estimate runs out of energy before the next stop. Review range and chargers.'};
      w.push({err:1,t:energyErrors[p.propulsionReason]||p.propulsionReason||gap,html:p.towMissing?' <button type="button" class="btn tonal" data-tow-edit>Add it in Garage</button>':''});
    }
    if (p.ok && p.firstDip && p.stops.length) w.push({ t: 'You\'ll reach stop 1 below '+('your '+r.bufMi+'-mile buffer')+' (~' + Math.round(p.stops[0].arriveGal / model.combGpm) + ' mi left).' });
    if(p.ok&&p.firstDip&&!p.stops.length&&(p.destinationCharges||[]).length)w.push({t:'The first destination is reached below your chosen buffer. Increase starting charge or adjust the route; destination charging cannot help before arrival.'});
    if(KIND()==='ev'&&p.ok&&p.priceFreshFallback&&p.stops.length)w.push({t:'Recent charger prices could not cover this trip. Some prices may be older than your '+(+S.evPriceAgeHours||24)+'-hour preference or have no price-check date.'});
    if (r.estUsed) w.push({ t: r.estUsed + ' stop' + (r.estUsed === 1 ? ' is at a station' : 's are at stations') + ' with no posted price — nothing priced is in reach there. Its price is an estimate (marked est.).' });
    var freshness=!!r.stale,seenNotes=new Set();
    (r.notes||[]).concat(evRecovery&&evRecovery.base===r?Array.from(new Set(evRecovery.errors)):[]).forEach(function(n){if(/unknown pump-update times|website prices were last retrieved|website retrieval does not establish/i.test(n)){freshness=true;return;}if(/Website retrieval is not a pump-price update timestamp\./i.test(n)){freshness=true;n=n.replace(/\s*Website retrieval is not a pump-price update timestamp\./i,'');}if(!seenNotes.has(n)){seenNotes.add(n);w.push({t:n});}});
    if(freshness)w.push({t:'Some prices are older than '+S.staleHours+' hours or have unknown pump-update times. A recent website read does not mean the pump price changed recently. Confirm the price before filling up.'});
    if(KIND()==='gas'&&xomFailed.size)w.push({t:'Exxon/Mobil discount verification was unavailable. Station discovery and recorded prices are kept; unverified discounts are not assumed.',html:' <button class="btn tonal" data-retry-xom>Retry discount check</button>'});
    if(KIND()==='gas'&&(r.notes||[]).some(function(n){return /Some website discovery work failed/.test(n);}))w.push({t:'Retry incomplete website work without discarding completed results. Recently cached areas are reused.',html:' <button class="btn tonal" data-trip-refresh="retry">Retry incomplete scan</button>'});
    var wm = $('wmCheck'); if (wm && !wm.classList.contains('hidden')) w.push({ t: $('wmCheckTitle').textContent + ' before its prices can load.', html: ' <a href="#" id="tsSiteCheck">Open</a>' });
    if (r.cachedAgeMs > 0) w.push({ t: r.fromHistory ? 'Saved trip · original discovery from ' + agoText(r.cachedAgeMs) + ' (no lookups used).' : 'Prices from ' + agoText(r.cachedAgeMs) + '.', cls: 'saved' });
    if(p.rewardTimingUncertain)w.push({t:'Monthly CITGO specials omitted: stop timing is too close to a date change to count them reliably.'});
    function warningRows(rows){return rows.map(function(x){return '<div class="'+(x.err?'msg err':'note')+(x.cls?' '+x.cls:'')+'">'+esc(x.t)+(x.html||'')+'</div>';}).join('');}
    var estimateWarnings=costEst(),stopsWarnHtml=warningRows(w.filter(function(x){return x.err;}))+((w.some(function(x){return !x.err;})||estimateWarnings)?'<details class="card stops-warnings" data-stops-warnings'+(stopsWarningsOpen?' open':'')+'><summary>Warnings</summary><div class="warns">'+warningRows(w.filter(function(x){return !x.err;}))+estimateWarnings+'</div></details>':'');
    var warnHtml = w.length ? '<div class="warns pre">' + w.map(function (x) { return '<div class="' + (x.err ? 'msg err' : 'note') + (x.cls ? ' ' + x.cls : '') + '">' + esc(x.t) + (x.html || '') + '</div>'; }).join('') + '</div>' : '';
    if (!p.ok) {
      h += (scoutOn()&&scoutRejected(r).length?scoutUI.failHtml(scoutData()):'') + stopsWarnHtml + routeBox();
      ah = warnHtml + refreshCard();   // only the errors, plus a new search (it can fix them); no sliders or tips
    } else {
      var t = p.totals;
      h += stopsWarnHtml + towTripHtml(r);

      var whyN = r.cands.length + ' priced station' + (r.cands.length === 1 ? '' : 's') + ' along your route' +
        (p.tooFar ? '; ' + p.tooFar + ' more were over ' + S.trip.maxDetourMin + ' min out of the way' : '') +
        (r.unpriced ? '; ' + r.unpriced + ' had no ' + gradeLabel(r.grade).toLowerCase() + ' price' : '') + (p.cands.some(function(c){return c.citgo;})?'. CITGO monthly rewards and purchase quantities are weighed across the entire trip; a simple station-for-station price comparison would miss later reward changes.':'. Tap a stop for the cheaper stations it was weighed against.');
      if (p.stops.length) {
        var shut = r.stopsShut !== false;
        h += '<div class="sec-row"><button class="sec-h" id="tsStopsH" aria-expanded="' + !shut + '"><span>' + p.stops.length + ' fuel stop' + (p.stops.length === 1 ? '' : 's') +
          '<small>chosen from ' + r.cands.length.toLocaleString() + ' station' + (r.cands.length === 1 ? '' : 's') + '</small></span><span class="chev' + (shut ? '' : ' up') + '"></span></button>' + A.qBtn(whyN) + '</div>';
        if (!shut) { h += '<div class="stops-list">'; p.stops.forEach(function (s, i) { h += stopCard(s, i); }); h += '</div>'; }
      } else h += '<div class="msg ok">'+(KIND()==='ev'?'No public charging stop needed':'No stop needed')+' — checked ' + r.cands.length.toLocaleString() + ' stations.</div>';
      if(!routeFlow())h += routeBox();
      h += '<div class="gas-tiles">' + idealBox() + arriveBox() + '</div>';
      h += A.gAttr();                                   // the route, and most stations, come from Google
      // Adjustments: the buffer, max. detour and speeds (and the optional top-up)
      ah += bufBox();ah += detBox();ah += '<div class="spdbox" data-trip-speed></div>';if (fullEndOn()) ah += topUpBox();
    }
    put(h, ah);
    var both = tpBody();bindTow(both);
    if ($('tsRefresh')) $('tsRefresh').onclick = function (e) { e.preventDefault(); findStops(true); };
    if ($('tsWebRefresh')) $('tsWebRefresh').onclick = function (e) { e.preventDefault(); findStops('web'); };
    if ($('tsSiteCheck')) $('tsSiteCheck').onclick = function (e) { e.preventDefault(); $('wmCheckGo').click(); };
    both.querySelectorAll('[data-top]').forEach(function (b) {
      b.onclick = function () { var k = +b.dataset.top; r.topSel = r.topSel === k ? -1 : k; recompute(); keepScroll(showResult); };
    });
    if ($('tsTopMi')) $('tsTopMi').addEventListener('change', function () {
      r.topMi = Math.max(0, Math.round((parseFloat(this.value) || 0) * 10) / 10); S.trip.topUpMi = r.topMi; A.save(); r.topSel = -1; recompute(); keepScroll(showResult);
    });
    both.querySelectorAll('[data-route]').forEach(function (b) {
      b.onclick = function (e) { e.preventDefault(); switchRoute(+b.dataset.route); };
    });
    bindBuf(); bindDet();
    if (p.ok&&!autoPriority()) {renderTripSpeed();startDetSweep();}
    if(el&&!p.ok&&el.querySelector('.scout-fail'))scoutUI.bindFail(el,scoutData());
    if ($('tsStopsH')) $('tsStopsH').onclick = function () { r.stopsShut = r.stopsShut === false; keepScroll(showResult); };
    bindStops();if(restUI){var restHost=$('tsResults');if(restHost&&!restHost.querySelector('[data-rest-tile]')){restHost.insertAdjacentHTML('afterbegin',(autoPriority()?automaticRefreshTile():'')+(hoursUI?hoursUI.html(r,'stops'):'')+daytimeTile()+restUI.tile());if(hoursUI){hoursUI.bind(restHost,r);if(step===ST_STOPS&&hoursUI.wants(r))navRender();}restUI.bind(restHost);var dayFind=$('tDayFind');if(dayFind)dayFind.onclick=function(){var f=restHost.querySelector('[data-rest-find]');if(f){f.click();f.scrollIntoView({block:'nearest'});}var tile=restHost.querySelector('[data-rest-tile]');if(tile&&!f)tile.scrollIntoView({block:'nearest'});dayFind.disabled=true;};}}
    if (A.qify) { if (el) A.qify(el); if (ea) A.qify(ea); }
    sheetSize();
    routeGate();
  }

  // ---------- Stations: does your rig fit at each fuel stop? (stationscout.js, stationscoutui.js) ----------
  // Prices are scouted and stops planned as always. Ruling a station out replans from the stations and prices already
  // found; every later plan leaves it out too, because planAsync does (skipStations).
  var scoutBusy=null,scoutLast=null,scoutBase=null,scoutAsked='',scoutFailed=new WeakSet();
  var scoutUI=window.StationScoutUI&&StationScoutUI.create(A,{views:siteViews,data:scoutData,mark:scoutMark,undo:scoutUndo,search:function(){step=ST_STOPS;renderStep();findStops('discover');}});
  // ---------- Truck route: for a towed rig, on the Departure step (truckrouteui.js) ----------
  var truckUI=window.TruckRouteUI&&TruckRouteUI.create(A,{trip:truckTrip,google:openInGoogleMaps,map:truckMap,traffic:truckTraffic,
    editRig:function(){step=ST_GARAGE;renderStep();},tolls:function(){return truckTolls();},updatePlan:truckUpdatePlan,refreshRoutes:truckRefresh,changed:function(){if(step===ST_DEPART&&truckUI)truckUI.mount($('tTruckHost'));}});
  // ---------- Truck roads for the whole trip (truckroads.js; docs/TRUCK_ROUTE_STEP.md) ----------
  // TruckRoads.fits decides whether a route may be used for the vehicle in front of us; planAsync asks it last.
  var truckFail=null,truckAt=null,truckBans=new WeakMap();   // truckFail: why there are no truck routes. truckAt: leave times to route for, once a ban got in the way
  /** Words for a bus, which gets bus routes (truckrouteui.js isBus; docs/BUS_ROUTES.md). */
  function busSay(s){return truckUI&&window.Garage?truckUI.say(Garage.car(),s):s;}
  function truckOn(){return !!(window.TruckRoads&&truckUI&&window.Garage&&!tmpl&&KIND()==='gas'&&needsTruck(Garage.car()));}
  /** {sig} when this trip needs truck roads for the vehicle picked; null when it uses car roads (your choice counts). */
  function truckWant(){return truckOn()&&S.trip.truckRoads!=='car'?{sig:truckUI.rigSig(Garage.car(),truckTolls())}:null;}
  function roadsFit(raw){return !window.TruckRoads||TruckRoads.fits(raw,truckWant());}
  /** The same for a comparison vehicle that isn't open. */
  function sessionRoads(s){
    var c=s&&carOf(s.id);if(!c||!window.TruckRoads||!truckUI||!s.alts||!s.alts.length)return true;if(s.id===activeKey())return roadsFit(rawRoute);
    var need=Garage.kind(c)==='gas'&&needsTruck(c)&&s.trip.truckRoads!=='car';return TruckRoads.fits(s.rawRoute||s.alts[s.altSel||0],need?{sig:truckUI.rigSig(c,truckTolls(c,s.trip))}:null);
  }
  /** Routes for another rig (or for a car) are let go, with everything planned on them. A trip planned on car roads before
   *  truck roads came stays as it was until you plan it again. */
  /** A stop without a road of its own (one road saved for several stops). The visual itinerary drew an empty leg for it, in
   *  its arrival window, while planning held the road before it to that same window (owner's 12-25 log: "52 h early"). */
  function roadsShort(){return !!(route&&route.stops&&hzLegs()&&hzLegs()!==route.stops.length-1);}
  function roadsDrop(){if(route){route.legs=null;route.oldRoads=false;route.priceOriginal=null;}alts=[];altSel=0;model=null;rawRoute=null;result=null;replay=null;truckFail=null;freshRoutes=false;autoRoute=true;clearTimeout(staleT);modelStale=false;routeReview=null;choiceComplete=false;choicePool=null;layer.clearLayers();drawn={};}
  function roadsSync(){
    if(!route||!rawRoute||busy||loadingTrip||queueWorking||queueSwitching||!window.TruckRoads||!truckUI)return;
    if(roadsFit(rawRoute)){route.oldRoads=false;return;}if(route.oldRoads)return;
    LG.info('truck','Routes let go: they were for another rig, or for a car',{needsTruck:!!truckWant()});roadsDrop();if(document.body.classList.contains('trip-on')){renderInfo();gateTabs();}
  }
  /** Truck routes for one stretch, or an error whose .truck says why (never a car route instead). */
  async function truckAlts(sub,i){
    if(sub.stops.some(function(s){return !s.current&&s.lat==null;}))await websiteRoutes({stops:sub.stops,avoid:sub.avoid});   // only to learn where an address is
    var pts=sub.stops.map(function(s){var p=s.current?A.me():s;return p&&p.lat!=null?{lat:p.lat,lng:p.lng,label:s.label||''}:null;});if(pts.some(function(p){return !p;}))throw new Error('Your location isn’t known yet. Turn on location, or type the address.');
    var at=truckAt&&truckAt[i],got=await truckUI.roads({stops:pts,car:Garage.car(),tolls:truckTolls(),backRoadMin:S.trip.backRoadMin,local:at?truckUI.localAt(at,pts[0]):null,clock:truckClock(i,at)});
    if(got.ok){if(route)route.reused=false;return got.raws;}   // no longer the saved trip's roads
    var e=new Error(got.title+'. '+got.text);e.truck={code:got.code,title:got.title,text:got.text,leg:route&&route.stops.length>2?i:null};throw e;
  }
  /** When the rig starts a stretch, for road closures. Before there are roads, the stretches before it are only a straight-line guess; in a time window it isn't known. */
  function truckClock(i,at){
    if(at)return {at:at};if(windows&&windows.enabled()||!(S.trip.departNow||futureDepart()))return {at:null};var t=Math.max(Date.now(),departAt().getTime()),mi=0,P=route&&route.stops||[];if(S.trip.returnTrip&&i&&i===P.length-2)return {at:null};
    for(var j=0;j<(i||0);j++){var a=P[j]&&P[j].current?A.me():P[j],b=P[j+1];if(!a||!b||a.lat==null||b.lat==null)return {at:null};mi+=TruckRoute.hav([a.lat,a.lng],[b.lat,b.lng])/1609.344*1.2;}
    var min=mi/55*60;return {at:t+min*60000,slackMin:min*.5+Math.floor(min/480)*720};
  }
  /** Closures on the roads picked, read again once they're old: on opening a trip, on every step, and when Gasket comes back to the front. */
  function truckLive(){
    var L=truckUI&&truckUI.closures;if(!L||!truckOn()||busy||loadingTrip||queueWorking||!rawRoute||!rawRoute.truck||!route)return;var owner=route,rig=truckUI.rigOf(Garage.car());
    (legsMode()?route.legs.map(function(l){return l&&l.alts[l.sel||0];}):[rawRoute]).forEach(function(raw,i){var c={at:null};try{c=truckClock(i);}catch(e){}
      var job=L.refresh(raw,c,rig);if(job)job.then(function(x){if(route!==owner||!document.body.classList.contains('trip-on'))return;if(x.fresh&&x.fresh.some(function(b){return !b.why.length;}))A.toast('A road on your truck route is reported closed. Open Hazards to see it.');if(step===ST_HAZ)keepScroll(renderHz);else if(step===ST_ROUTE)drawTruckRoads();});});
  }
  document.addEventListener('visibilitychange',function(){if(!document.hidden&&document.body.classList.contains('trip-on'))truckLive();});
  function truckRoadsHtml(){
    if(!truckOn()||srcOf()!=='link'&&!S.trip.from&&!route&&!truckFail)return truckOn()?truckPickHtml(''):'';
    var car=S.trip.truckRoads==='car',av=['highways','ferries'].filter(function(k){return S.trip.avoid&&S.trip.avoid[k];}),h='';
    if(car)h='<div class="truck-low" data-truck-car><b>Car routes aren’t checked for your rig</b><p>They can go under low bridges or onto roads that ban '+(truckUI.isBus(Garage.car())?'buses':'trucks')+'. The fuel stops, times and links will use them too.</p></div>';
    else if(truckFail)h='<div class="msg err" role="alert" data-truck-fail="'+esc(truckFail.code)+'"><b>'+(truckFail.leg!=null&&route&&route.stops[truckFail.leg+1]?esc(legName(route,truckFail.leg))+': ':'')+esc(truckFail.title)+'</b><p>'+esc(truckFail.text)+'</p></div><div class="truck-acts">'+(truckFail.code==='missing-height'?'<button type="button" class="btn primary" data-truck-garage>Open Garage</button>':'<button type="button" class="btn primary" data-truck-retry>Try again</button>')+'<button type="button" class="btn tonal" data-roads="car">Use car routes</button></div>';
    else if(rawRoute&&!roadsFit(rawRoute))h='<div class="truck-low" data-truck-oldroads><b>This trip was planned on car roads</b><p>It wasn’t checked for your rig. To plan it again, get truck routes first.</p></div><button type="button" class="btn primary" data-truck-retry>Get truck routes</button>';
    else if(rawRoute)h='<p class="small" data-truck-ready>From your Umbrel, for your rig’s size.'+(av.length?' “Avoid '+av.join('” and “Avoid ')+'” only works on car routes.':'')+'</p>'+(route&&route.legs&&route.legs.length>1?route.legs.map(function(l){return l&&l.alts[l.sel||0];}):[rawRoute]).map(function(r,i,all){var w=r&&r.truck?(truckUI.closures?truckUI.closures.alertHtml(TruckRoads.bridges(r).live,r):'')+truckRailHtml(TruckRoads.bridges(r))+truckLongHtml(r,i):'';return w&&all.length>1?'<div class="sub-h">'+esc(legName(route,i))+'</div>'+w:w;}).join('')+truckBansHtml(route&&route.legs&&route.legs.length>1?route.legs.map(function(l){return l&&l.alts[l.sel||0];}):[rawRoute]);
    else h='<p class="small">These come from your Umbrel, for your rig’s size.'+(av.length?' “Avoid '+av.join('” and “Avoid ')+'” only works on car routes.':'')+'</p>';
    return truckPickHtml(h);
  }
  function truckPickHtml(h){var car=S.trip.truckRoads==='car';return busSay('<div class="card" id="tRoadsKind"><h3>Roads</h3><div class="seg2" role="group" aria-label="Which roads to plan on"><button type="button" data-roads="truck" aria-pressed="'+!car+'" class="'+(car?'':'on')+'">Truck routes</button><button type="button" data-roads="car" aria-pressed="'+car+'" class="'+(car?'on':'')+'">Car routes</button></div>'+h+'</div>');}
  /** Back roads, next to what to avoid: for a rig that gets truck routes, in a trip and in a template. */
  function drawBackRoads(){
    var el=$('tBackRoads');if(!el)return;var on=!!(window.TruckRoads&&truckUI&&window.Garage&&KIND()==='gas'&&needsTruck(Garage.car()))&&S.trip.truckRoads!=='car',now=on?TruckRoute.backMin(S.trip.backRoadMin):null,key=on?String(now):'';
    if(el.dataset.now===key)return;el.dataset.now=key;if(!on){el.innerHTML='';return;}
    var o=[[0,'Any time they’re faster'],[5,'If they save 5 minutes'],[10,'If they save 10 minutes'],[20,'If they save 20 minutes'],[30,'If they save 30 minutes'],[Infinity,'Only when there’s no other way']];if(!o.some(function(x){return x[0]===now;}))o.push([now,'If they save '+now+' minutes']);
    el.innerHTML='<label class="nf"><span>Use back roads</span><select id="tBackMin">'+o.map(function(x){return '<option value="'+(x[0]===Infinity?'never':x[0])+'"'+(x[0]===now?' selected':'')+'>'+x[1]+'</option>';}).join('')+'</select></label><p class="small">Small local roads your rig may use, but main roads are easier. This decides which truck route comes first.</p>';
    $('tBackMin').onchange=function(){if(busy){el.dataset.now='';drawBackRoads();return;}collectSafe();S.trip.backRoadMin=this.value==='never'?'never':+this.value;el.dataset.now=String(TruckRoute.backMin(S.trip.backRoadMin));A.save();if(tmpl)return;var had=!!model;if(had){model=null;replay=null;result=null;autoRoute=false;}renderInfo();};
  }
  function drawTruckRoads(){
    drawBackRoads();
    var el=$('tTruckRoads');if(!el)return;var html=truckRoadsHtml();if(el.dataset.html===html)return;el.dataset.html=html;el.innerHTML=html;
    el.querySelectorAll('[data-roads]').forEach(function(b){b.onclick=function(){if(busy||(S.trip.truckRoads==='car')===(b.dataset.roads==='car'))return;collectSafe();if(b.dataset.roads==='car')S.trip.truckRoads='car';else delete S.trip.truckRoads;A.save();var had=!!(model||truckFail);roadsDrop();renderInfo();if(had)getRoutes();};});
    el.querySelectorAll('[data-truck-retry]').forEach(function(b){b.onclick=function(){if(busy)return;roadsDrop();renderInfo();getRoutes();};});
    bindTruckRefresh(el);
    el.querySelectorAll('[data-truck-garage]').forEach(function(b){b.onclick=function(){step=ST_GARAGE;renderStep();};});
  }
  /** Hazards: what is known of low bridges and truck hours on the route picked. Any kind of bridge can join the lists. */
  /** The warning for railroad bridges on a route, for Route and Hazards; '' when there is nothing to warn of. */
  function truckRailHtml(b){
    var q=b.rail,n=q.unknown.length;if(n)return '<div class="truck-low" role="alert" data-truck-rail><b>Goes under '+(n===1?'a railroad bridge':n+' railroad bridges')+' with no known height</b>'+truckLis(q.unknown)+'<p>'+(q.crowded?'There are too many to avoid at once.':'No way around was found.')+' Check '+(n===1?'the height':'the heights')+' before you drive.</p></div>';
    return b.checked&&!q.checked?'<div class="truck-low" role="alert" data-truck-rail-unchecked><b>Railroad bridges weren’t checked on this route</b><p>To check, refresh the routes on the Route step.</p></div>':'';
  }
  /** Why a route is long, or that no way is open to the rig all along; on Route and Hazards. leg: for the stop's name. */
  function truckLongHtml(raw,leg){
    var b=TruckRoads.bridges(raw).long,d=b.detour,rig=window.Rig?Rig.of(Garage.car()):{},h='',size='your rig'+(rig.lengthFt?' ('+rig.lengthFt+' ft long'+(rig.kpraFt?', '+rig.kpraFt+' ft from kingpin to rear axle':'')+')':'');
    if(b.none&&b.no.length){var to=route&&route.stops&&route.stops[(leg||0)+1];h+='<div class="truck-low" role="alert" data-truck-long-none><b>No road'+(to?' to '+esc(stopName(to)):'')+' found that’s open to '+esc(size)+' the whole way</b>'+truckLis(b.no)+'<p>Check the state’s rules before you drive.</p></div>';}
    if(d)h+='<div data-truck-long-why><p><b>'+Math.round(d.miles).toLocaleString()+' mi'+(d.minutes?' and '+esc(fmtDur(d.minutes*60)):'')+' longer, to stay off roads '+esc(size)+' is too long for:</b></p>'+truckLis(d.why)+(d.legal?'':'<p>Part of this route is over a limit too.</p>')+'</div>';
    if(b.gaps.length)h+='<p data-truck-long-gaps><b>Length limits not known on '+b.gaps.map(function(g){return esc(g.road)+' ('+(g.mi<10?g.mi:Math.round(g.mi))+' mi)';}).join(', ')+'.</b> The state’s list leaves '+(b.gaps.length===1?'this road':'these roads')+' out. Look at the state’s truck map before you drive.</p>';
    return h;
  }
  /** Were roads closed to trucks checked on these routes? For Route and Hazards. */
  function truckBansHtml(raws){
    var b=TruckRoads.bans(raws);if(!b)return '';if(b.ok)return '<p class="small" data-truck-bans="checked">'+esc(b.text)+'</p>';
    return '<div class="truck-low" role="alert" data-truck-bans="'+b.state+'"><b>'+esc(b.title)+'</b><p>'+esc(b.text)+'</p><button type="button" class="btn tonal" data-truck-refresh>Get routes again</button></div>';
  }
  /** New truck routes for the whole trip, never the saved ones. */
  function truckRefresh(){if(busy||!route)return;step=ST_ROUTE;renderStep();refreshRoutes();}
  function bindTruckRefresh(host){if(host)host.querySelectorAll('[data-truck-refresh]').forEach(function(b){b.onclick=truckRefresh;});}
  function truckLis(list){return '<ul class="truck-list">'+list.slice(0,8).map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+(list.length>8?'<li>and '+(list.length-8)+' more</li>':'')+'</ul>';}
  function truckHazHtml(raw,leg){
    if(!truckOn()||!raw)return '';
    if(!raw.truck)return '<div class="truck-low" data-truck-car><b>Car route, not checked for your rig</b><p>Low bridges and '+(truckUI.isBus(Garage.car())?'bus':'truck')+' bans on it aren’t known.</p></div>';
    var b=TruckRoads.bridges(raw),q=b.rail,li=truckLis,h='',near=b.near.concat(q.near);
    if(b.likely.length)h+='<div class="truck-low" role="alert" data-truck-likely><b>Probably '+b.says+'</b>'+li(b.likely)+'<p>Check the height before you drive.</p></div>';
    if(truckUI.closures)h+=truckUI.closures.alertHtml(b.live,raw);
    if(b.weights.likely.length)h+='<div class="truck-low" role="alert" data-truck-heavy><b>Your rig is probably too heavy for '+(b.weights.likely.length===1?'a bridge':b.weights.likely.length+' bridges')+' on this route</b>'+li(b.weights.likely)+'<p>Check the sign before you cross.'+(b.weights.axle?' '+esc(BridgeWeights.ESTIMATE):'')+'</p></div>';
    if(b.long.no.length)h+='<div class="truck-low" role="alert" data-truck-long><b>Your rig is too long for '+(b.long.no.length===1?'a road':b.long.no.length+' roads')+' on this route</b>'+li(b.long.no)+'<p>Gasket found no good way around. Check the state’s rules before you drive.</p></div>';
    if(b.long.detour||b.long.gaps.length)h+=truckLongHtml({truck:Object.assign({},raw.truck,{long:Object.assign({},raw.truck.long,{none:false})})},leg);
    if(b.closed.on.length)h+='<div class="truck-low" role="alert" data-truck-closed><b>This route crosses '+(b.closed.on.length===1?'a bridge':b.closed.on.length+' bridges')+' listed as closed</b>'+li(b.closed.on)+'<p>'+(b.closed.on.length===1?'It':'They')+' may have reopened. Check before you drive.</p></div>';
    h+=truckRailHtml(b);var bans=TruckRoads.bans([raw]);if(!bans.ok)h+=truckBansHtml([raw]);
    h+='<div class="card truck-haz" data-truck-haz><h3>For your rig</h3>';
    if(!b.checked)h+='<div class="truck-low" role="alert" data-truck-unchecked><b>Low bridges weren’t checked on this route</b><p>'+(q.checked?'':'Railroad bridges weren’t either. ')+(near.length?'Gasket couldn’t tell whether it goes under or across these:':'Gasket couldn’t read its roads.')+'</p>'+(near.length?li(near):'')+'<p>To check again, refresh the routes on the Route step.</p></div>';
    else if(near.length)h+='<p><b>Bridges to look at near this route.</b> It may not go under or across them:</p>'+li(near);
    if(b.checked&&!b.across)h+='<p data-truck-across-unchecked><b>Bridges you drive across weren’t checked for low framing.</b> To check, refresh the routes on the Route step.</p>';
    if(!b.weights.checked)h+='<p data-truck-weights-unchecked><b>Bridge weight limits weren’t checked.</b> To check, refresh the routes on the Route step.</p>';
    if(!b.closed.checked)h+='<p data-truck-closed-unchecked><b>Bridges listed as closed weren’t looked for.</b> To check, refresh the routes on the Route step.</p>';
    if(!b.long.checked)h+='<p data-truck-long-unchecked><b>Length limits weren’t checked.</b> To check, refresh the routes on the Route step.</p>';
    if(b.long.advised.length)h+='<p data-truck-long-advised><b>Roads the state advises against for your rig:</b></p>'+li(b.long.advised);
    if(b.long.maybe.length)h+='<p data-truck-long-maybe><b>Length limits Gasket couldn’t compare with your rig.</b> Add the missing size in Garage, or watch for the sign:</p>'+li(b.long.maybe);
    if(b.long.avoided.length)h+='<p><b>Went around these roads with a length limit:</b></p>'+li(b.long.avoided);
    if(truckUI.closures)h+=truckUI.closures.moreHtml(b.live,raw);
    if(b.closed.avoided.length)h+='<p><b>Went around these bridges listed as closed:</b></p>'+li(b.closed.avoided);
    if(b.weights.maybe.length)h+='<p data-truck-weights-maybe><b>May have a posted weight limit, tons not known.</b> Watch for the sign:</p>'+li(b.weights.maybe);
    if(b.weights.avoided.length)h+='<p><b>Kept off these bridges your rig is too heavy for:</b></p>'+li(b.weights.avoided);
    if(b.avoided.length)h+='<p><b>Kept off these low bridges:</b></p>'+li(b.avoided);
    if(q.avoided.length)h+='<p><b>Kept off these railroad bridges:</b></p>'+li(q.avoided);
    if(b.checked&&!near.length&&!b.avoided.length&&!b.likely.length)h+='<p>No bridge listed too low was found on it.</p>';
    if(q.interstate)h+='<p>'+(q.interstate===1?'1 railroad bridge over an interstate on this route has':q.interstate+' railroad bridges over interstates on this route have')+' no known height.</p>';
    h+='<p class="small">The lists don’t have every bridge, and most railroad bridges in them have no height'+(b.partial||q.partial?'. They also leave out heights near yours':'')+'. Watch for signs.</p>'+(bans.ok?truckBansHtml([raw]):'')+'<div data-truck-hours>'+truckHoursHtml(raw,leg)+'</div></div>';return h;
  }
  function truckHour(raw,leg){if(raw&&raw.truck&&raw.truck.bus)return null;if(!(S.trip.departNow||futureDepart())||!raw||!raw.truck||!route||!route.stops[leg])return null;var at=hzDepart(leg),p=route.stops[leg].current?A.me():route.stops[leg];if(!p||p.lat==null||!Number.isFinite(at))return null;var l=truckUI.localAt(at,p);return {at:at,local:l,key:new Date(l+':00Z').getUTCDay()+l.slice(10,13),text:TruckRoute.hour(l)};}
  function truckHoursHtml(raw,leg){
    if(raw&&raw.truck&&raw.truck.bus)return '<p class="small" data-bus-hours>Hours when trucks are banned weren’t checked. They’re for trucks, not buses.</p>';
    if(leg==null)return '<p class="small">Truck bans by hour are checked for each fuel leg on Departure.</p>';   // a time window: no question for every hour in it
    var t=truckHour(raw,leg);if(!t)return '<p class="small">Truck bans by hour are checked once you set when you leave.</p>';
    var got=(truckBans.get(raw)||{})[t.key];if(!got||got==='asking')return '<p class="small" role="status">Checking truck bans for '+esc(t.text)+'…</p>';
    if(got==='closed')return '<div class="truck-low" role="alert" data-truck-ban><b>Trucks seem to be banned from part of this route around '+esc(t.text)+'</b><p>The router won’t use it at that hour.</p><button type="button" class="btn primary" data-truck-then>Find routes for that time</button></div>';
    return '<p class="small" data-truck-open-then="'+got+'">'+(got==='open'?'No truck ban by hour was found for '+esc(t.text)+'.':'Truck bans by hour couldn’t be checked for '+esc(t.text)+'.')+'</p>';
  }
  /** One check for the route picked and the hour you'd start it. Answers are kept by weekday and hour, so nothing is asked twice. */
  function bindTruckHaz(raw,leg){
    bindTruckRefresh($('tHz'));
    var again=document.querySelector('#tHz [data-truck-then]');if(again)again.onclick=function(){if(busy)return;var times=Array.from({length:hzLegs()},function(_,i){return hzDepart(i);});roadsDrop();truckAt=times;step=ST_ROUTE;renderStep();getRoutes();};
    var t=truckHour(raw,leg);if(!t||!truckOn()||loadingTrip||queueWorking)return;var held=truckBans.get(raw);if(!held)truckBans.set(raw,held={});if(held[t.key])return;held[t.key]='asking';
    var owner=route,ends=[route.stops[leg],route.stops[leg+1]].map(function(s){var p=s.current?A.me():s;return {lat:p.lat,lng:p.lng};});
    truckUI.hours({raw:raw,stops:ends,car:Garage.car(),tolls:truckTolls(),at:t.at}).catch(function(e){LG.warn('truck','Hour check failed',String(e));return null;}).then(function(open){held[t.key]=open==null?'unknown':open?'open':'closed';if(open==null)setTimeout(function(){delete held[t.key];},60000);if(route===owner&&step===ST_HAZ&&document.body.classList.contains('trip-on'))keepScroll(renderHz);});
  }
  /** Detours measured by the links (Departure's Update plan), for the roads they were measured on. */
  function truckDetour(id){var t=S.trip.truckDetours;if(!t||!rawRoute||!rawRoute.truck||t.road!==altSig(rawRoute)+'|'+rawRoute.truck.sig)return null;var v=t.by[id];return Number.isFinite(v)?v:null;}
  function truckUpdatePlan(by){
    var r=result;if(!r||!r.plan||!rawRoute||!rawRoute.truck)return;var road=altSig(rawRoute)+'|'+rawRoute.truck.sig,old=S.trip.truckDetours;
    S.trip.truckDetours={road:road,by:Object.assign({},old&&old.road===road?old.by:{},by)};A.save();
    [].concat(r.cands||[],r.opts&&r.opts.cands||[],r.plan.cands||[],(r.plan.stops||[]).map(function(s){return s.c;})).forEach(function(c){var v=c&&truckDetour(c.id);if(v!=null){c.detourMi=v;c.detourMin=v<.15?0:v/25*60+1;c.detourExact=true;}});
    LG.info('truck','Plan updated with the links’ detours',{stops:Object.keys(by).length});step=ST_STOPS;renderStep();replan();
  }
  /** A trailer hooked up, or a motorhome, box truck or semi (Garage decides: rig.js needsTruckRoute). */
  function needsTruck(car){return window.Rig&&Rig.needsTruckRoute?Rig.needsTruckRoute(car):StationScout.hooked(car).length>0;}
  /** The finished plan as fuel legs: where each starts, the fuel stop it ends at (then others that would do), your own stops between. */
  function truckTrip(){
    var car=Garage.car(),r=result,p=r&&r.plan;if(tmpl||KIND()!=='gas'||!needsTruck(car)||!p||!p.ok||!route||!r.opts)return null;
    var m=r.opts.model,line=TruckRoute.measure(m.pts.map(function(x){return Array.isArray(x)?x:[x.lat,x.lng];})),ends=m.legEnds||[m.totalMi],begin=0,buf=r.opts.bufferGal,cap=Garage.tank();
    // your plan's own clock: when you leave each of your stops, where you wait there for a set time
    var clocks=T.scheduleTimeline(r.opts,p),wait=trafficWait(m);
    function leaveAt(i){var c=clocks[i+1],a=c&&c.waitMinutes>0?c.depart:null;return wait&&Math.abs(wait.d-ends[i])<.001?Math.max(a||0,wait.at):a;}
    function spot(s,d){var at=TruckRoute.at(line,d/m.totalMi*line.length),ok=s&&Number.isFinite(+s.lat)&&Number.isFinite(+s.lng)&&s.lat!==''&&s.lat!=null;return {lat:ok?+s.lat:at[0],lng:ok?+s.lng:at[1],label:s&&(s.name||s.label)||''};}
    function station(c){var o=spot(c.station,c.d);o.label=c.station.name||'Fuel stop';o.d=c.d;return o;}
    var places=(route.stops||[]).slice(1).map(function(s,i){return Object.assign(spot(s,ends[i]),{d:ends[i],leaveAt:leaveAt(i)});}),end=places[places.length-1],pumps=scoutStops(r),fuel=pumps.map(function(s){return s.c;}),startStop=(route.stops||[])[0],from=begin>0?places.filter(function(x){return x.d<=begin+0.5;}).pop():null;
    if(!end)return null;var start=from||Object.assign(spot(startStop,0),{d:begin}),legs=fuel.map(function(c){return {to:station(c),id:c.id,det:c.detourMi||0};}).concat([{to:end,last:true,det:0}]),picks=window.TruckRoads&&rawRoute&&rawRoute.truck&&roadsFit(rawRoute)?legsMode()?route.legs.map(function(l){return l.alts[l.sel||0];}):[rawRoute]:null,guide=picks&&TruckRoads.guide(picks,m.totalMi);
    legs.forEach(function(l,i){var a=i?legs[i-1].to.d:begin;l.roadMi=l.to.d-a;l.planMi=l.roadMi+l.det/2+(i?legs[i-1].det/2:0);});var skip=scoutSkip(r.cands||[]),taken={};fuel.forEach(function(c){taken[c.station.id]=1;});
    /** Miles a full tank (the tank you leave with, on the first leg) goes on this stretch, down to your buffer. */
    function range(i,a,b){var gal=(i?cap:r.opts.startGal)-buf,per=(m.galTo(b)-m.galTo(a))/Math.max(1,b-a);return Math.max(0,gal/(per>0?per:m.combGpm));}
    var towing=StationScout.hooked(car).length>0,first=begin>0?clocks.find(function(c){return Math.abs(c.from-begin)<.001;}):null;
    return {car:car,name:towing?StationScout.rig(car).name:Garage.shortName(car),towing:towing,fuelLine:m.load?TowRange.line(m.load,m):'',guide:guide,planTop:guide&&picks[0].truck.topMph,start:start,depart:first?first.depart:departAt().getTime(),now:!first&&!futureDepart(),legs:legs,carMi:m.totalMi-begin,key:JSON.stringify([start.lat,start.lng,places.map(function(x){return [x.lat,x.lng];}),fuel.map(function(c){return c.station.id;}),Math.round(r.opts.startGal*10),Math.round(buf*10),cap].concat(guide?[altSig(rawRoute),rawRoute.truck.sig]:[])),
      truckStops:(r.cands||[]).filter(function(c){return /^(loves|pilot|ta)$/.test(c.chain||window.Restrooms&&Restrooms.chainOf(c.station.name,c.station.website)||'')&&skip.indexOf(c.station.id)<0;}).map(station),
      leg:function(i,at){
        var l=legs[i],a=at.d||(i?legs[i-1].to.d:begin),b=l.to.d,others=l.last?[]:(r.cands||[]).filter(function(c){return !taken[c.station.id]&&!c.est&&skip.indexOf(c.station.id)<0&&c.d>a+20&&c.d<b+30&&c.d<(legs[i+1].to.d-5);}).sort(function(x,y){return Math.abs(x.d-b)-Math.abs(y.d-b);}).slice(0,2).map(station);
        return {fuel:[l.to].concat(others),via:places.filter(function(x){return x!==end&&x.d>a+0.5&&x.d<b-0.05;}),rangeMi:range(i,a,b),last:!!l.last,
          serviceMin:l.last?0:(r.opts.stopMinutes==null?8:r.opts.stopMinutes)+T.serviceMinutes(pumps[i],r.opts.fuelKind),leaveAt:places.reduce(function(n,x){return x!==end&&x.d>a-0.05&&x.d<=a+0.5&&x.leaveAt>n?x.leaveAt:n;},0)};
      }};
  }
  /** The forecasts the rest of the trip uses, or null when the driver has traffic off. HERE's rows carry its own empty-road time. */
  function truckTraffic(){return traffic&&traffic.enabled()?{forecast:function(m,t,o){return traffic.forecast(m,t,o);},ownQuiet:S.hereTraffic===true&&!!S.hereKey}:null;}
  function truckTolls(c,t){c=c||Garage.car();t=t||S.trip;var own=c===Garage.car();return {priority:planningPriority(c),policy:own?tollPreference():basicMode()?{allowPaid:basicDefaults(c).tolls}:pv(c).tollPreference||{allowPaid:false,limited:false,scope:'leg',max:''},avoid:!!(t.avoid&&t.avoid.tolls)};}
  function truckMap(el,links){
    var m=L.map(el,{zoomControl:false,attributionControl:true,tap:false,scrollWheelZoom:false,zoomSnap:.25}),all=[];baseMap(m,L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,className:'osm-tiles',attribution:'© OpenStreetMap'}));
    links.forEach(function(x){L.polyline(x.pts,{color:'#fff',weight:9,opacity:.95,interactive:false}).addTo(m);});links.forEach(function(x){L.polyline(x.pts,{color:'#1a73e8',weight:5,interactive:false}).addTo(m);all=all.concat(x.pts);});
    links.forEach(function(x,i){L.marker([x.to.lat,x.to.lng],{interactive:false,icon:L.divIcon({className:'truck-pin',html:'<b>'+(i+1)+'</b>',iconSize:[26,26]})}).addTo(m);});
    m.fitBounds(all,{padding:[26,26],animate:false});return function(){try{m.remove();}catch(e){}};
  }
  function scoutOn(){return !tmpl&&StationScout.on(KIND(),Garage.car(),S.trip);}
  function scoutRig(){return StationScout.rig(Garage.car());}
  function scoutSkip(cands){return scoutOn()?StationScout.skip(S,scoutRig().key,cands):[];}
  function scoutStatus(st){return StationScout.status(S,scoutRig().key,st);}
  function scoutOpen(st){return scoutOn()&&scoutStatus(st).v==='none';}
  function scoutTag(st){if(!scoutOn())return '';var s=scoutStatus(st);return '<span class="sub scout-tag '+s.v+'">'+(s.v==='none'?'Layout not reviewed':esc(scoutUI.label(s)))+'</span>';}
  /** The fuel stops to look over, in trip order: the plan's, then the top-up you added. */
  function scoutStops(r){return r&&r.plan&&r.plan.ok?r.plan.stops.concat(r.top?[Object.assign({top:true},r.top)]:[]).sort(function(a,b){return a.c.d-b.c.d;}):[];}
  function scoutStale(r){return scoutOn()&&scoutStops(r).some(function(s){return scoutStatus(s.c.station).v==='bad';});}
  function scoutRejected(r){
    var off={},seen={};scoutSkip(r&&r.cands||[]).forEach(function(id){off[id]=1;});
    return (r&&r.cands||[]).filter(function(c){var id=c.station.id;return off[id]&&!seen[id]&&(seen[id]=1);}).sort(function(a,b){return a.d-b.d;}).map(function(c){return {station:c.station,mile:Math.round(c.d)};});
  }
  function scoutSnap(r){return {stops:scoutStops(r).map(function(s){return s.c;}),totals:r.plan.totals,minutes:r.plan.stops.reduce(function(n,s){return n+T.stopDelay(r.opts,s);},0)};}
  function scoutData(){
    var r=result,p=r&&r.plan||{},last=scoutLast&&scoutLast.result===r&&scoutLast.plan===p?scoutLast:null;
    return {rig:scoutRig(),fuelLine:p.ok&&r.opts.model.load?TowRange.line(r.opts.model.load,r.opts.model):'',ok:!!p.ok,busy:!!scoutBusy,dip:!!p.firstDip,reachMi:p.reachMi,reason:p.propulsionReason,change:last&&last.change,undo:!!(last&&last.undo),rejected:scoutRejected(r),
      stops:scoutStops(r).map(function(s){var c=s.c,st=c.station,b=P.brand(st.brand);return {station:st,status:scoutStatus(st),brand:b&&b.name&&st.brand!=='other'?b.name:'',mile:Math.round(c.d),est:!!c.est,top:!!s.top,price:priceHtml(c.price),buy:s.buyGal.toFixed(1)+' '+UN(),
        detour:c.detourMi<0.15?'On route':'+'+c.detourMi.toFixed(1)+' mi · '+Math.max(1,Math.round(c.detourMin))+' min'};})};
  }
  function renderScout(){
    var el=$('tsScout');if(!el)return;
    if(busy||!result){el.innerHTML=busy?skelStops('Finding stations'):'<div class="card empty-res">Plan your stops first.</div>';return;}
    scoutUI.render(el);sheetSize();routeGate();
  }
  /** A plan can meet an answer it doesn't know: a reopened trip, another route or vehicle, a trailer just hooked up. */
  function scoutCheck(){
    if(!scoutOn()||scoutBusy||busy||planning||trafficRefreshing||autoPlanning||schedulePlanning||queueWorking||priceReplanning||loadingTrip||recommendationActive()||restPending()||!(onPlan(step)||step===ST_SCOUT||step===ST_DEPART))return;
    if(!scoutFailed.has(result)&&scoutStale(result))scoutReplan(null);
  }
  function scoutMark(st,v){
    if(scoutBusy||busy)return;
    if(trafficRefreshing){A.toast('Wait for traffic refresh to finish.');return;}
    var r=scoutRig(),was=StationScout.answer(S,r.key,st),before=scoutSkip(result&&result.cands).join();
    StationScout.set(S,r,st,v);A.save();
    LG.info('stations','Station layout '+(v==='good'?'marked good':v==='bad'?'ruled out':'answer cleared'),{towing:r.towing});
    // a good mark changes no plan; ruling one out, or putting one back, does
    if(scoutSkip(result&&result.cands).join()===before)showResult();
    else scoutReplan(v==='bad'?{station:st,was:was}:null);
  }
  function scoutUndo(){
    var last=scoutLast,u=last&&last.undo;if(!u||scoutBusy||busy||last.result!==result||last.plan!==result.plan)return;
    StationScout.set(S,scoutRig(),u.station,u.was);A.save();
    scoutUse(u.result);scoutLast=null;recompute();scoutSave();showResult();
  }
  function scoutUse(next){var old=result;(old.routes||[]).forEach(function(x){if(x.res===old)x.res=next;});result=next;}
  function scoutSave(){if(!result.plan.ok)return;try{saveStopsPlan();}catch(e){LG.warn('history','Could not save the replanned stops',String(e));}}
  /** Plans again without the stations you ruled out: same settings, rests, road and departure, no new station search. */
  function scoutReplan(undo){
    if(!result||!result.opts||scoutBusy)return Promise.resolve(false);
    var r=result,token=scoutBusy={},held=false,end0=window.Tasks?Tasks.begin('trip-replan',{text:'Planning without that station',priority:1}):function(){};
    var valid=function(){return scoutBusy===token&&result===r;};
    token.job=(async function(){
      try{
        // a buffer or speed change still being planned finishes first, so its setting isn't lost
        while(planning)await new Promise(function(done){setTimeout(done,50);});
        planning++;held=true;r=result;if(!r||!r.opts)return false;
        if(r.plan.ok)scoutBase={route:route,snap:scoutSnap(r)};
        // the model already carries this plan's traffic, so nothing is forecast again
        var cands=(r.cands||[]).length>=(r.opts.cands||[]).length?r.cands:r.opts.cands,o=Object.assign({},r.opts,{cands:cands,lite:false});
        var p=await planAsync(o,valid,100);
        if((!p.ok||p.firstDip)&&!p.cancelled&&r._unpriced&&r._unpriced.length&&valid()){   // as in the first plan: stations with no posted price, where nothing else is in reach
          var have=new Set(cands.map(function(c){return c.id;})),all=cands.concat(r._unpriced.filter(function(c){return !have.has(c.id);})),oe=Object.assign({},o,{cands:all}),pe=await planAsync(oe,valid,100);
          if(pe.ok&&(!p.ok||!pe.firstDip)){p=pe;o=oe;cands=all;}
        }
        if(!valid()||p.cancelled)return false;
        keepTrafficRaw(o,r.opts);
        var next=Object.assign({},r,{plan:p,opts:o,cands:cands,topSel:-1,sweep:null,dsweep:null,openStops:{},estUsed:p.ok?p.stops.filter(function(s){return s.c.est;}).length:0,
          notes:(r.notes||[]).filter(function(n){return n!==FILL_FAR_NOTE;}).concat(p.ok&&p.fillNearSkipped?[FILL_FAR_NOTE]:[])});
        delete next.schedule;Object.defineProperty(next,'_unpriced',{value:r._unpriced||null});
        scoutUse(next);recompute();
        if(p.ok&&r.top){var k=next.tops.findIndex(function(t){return t.c.id===r.top.c.id;});if(k>=0){next.topSel=k;recompute();}}
        var base=scoutBase&&scoutBase.route===route?scoutBase.snap:null;
        scoutLast={result:next,plan:next.plan,change:next.plan.ok&&base?StationScout.change(base,scoutSnap(next)):null,undo:undo&&r.plan.ok?Object.assign({result:r},undo):null};
        LG.info('plan',next.plan.ok?'Replanned without the stations ruled out':'No plan without the stations ruled out',{stops:next.plan.ok?next.plan.stops.length:0,ruledOut:(o.skipStations||[]).length,reachMi:p.reachMi});
        return next.plan.ok;
      }catch(e){if(valid()){scoutFailed.add(r);LG.warn('plan','Replanning without a station failed',{error:e.message});toastMsg(e.message);}return false;}
      finally{
        if(held)planning--;end0();if(scoutBusy===token)scoutBusy=null;
        if(result&&result!==r){scoutSave();if(result.plan.ok)startSweep();else if(step===ST_DEPART){step=ST_SCOUT;renderStep();}}
        if(document.body.classList.contains('trip-on'))showResult();
      }
    })();
    if(step===ST_SCOUT)renderScout();
    return token.job;
  }
  /** Next on Stations: a plan that works, and a word before going on with stations nobody has looked at. */
  async function scoutReady(){
    if(!scoutOn())return true;
    if(scoutBusy)await scoutBusy.job;
    if(!result||busy)return false;
    if(!result.plan.ok){A.toast(scoutRejected(result).length?'No plan works without the stations you ruled out. Put one back, or look for more.':'No plan works yet. Go back to Stops.');return false;}
    if(scoutStale(result)){await scoutReplan(null);return false;}
    var open=scoutStops(result).map(function(s){return s.c.station;}).filter(scoutOpen),key=scoutRig().key+'|'+open.map(function(s){return s.id;}).join('|'),r=result;
    if(!open.length||scoutAsked===key)return true;
    var go=await A.confirmDel({always:true,title:open.length===1?'1 station isn\u2019t reviewed':open.length+' stations aren\u2019t reviewed',body:'You haven\u2019t said whether your rig fits at '+open.map(function(s){return '<b>'+esc(s.name||'a station')+'</b>';}).join(', ')+'. The plan keeps '+(open.length===1?'it':'them')+' and says so.',action:'Continue anyway',no:'Keep looking',goClass:'primary'});
    if(!go||result!==r)return false;
    scoutAsked=key;return true;
  }

  // ---------- step 4 (Departure) ----------
  function exports() {
    var r = result, p = r && r.plan; if (!p || !p.ok || trafficRefreshing || r.trafficReviewPending || scoutBusy || scoutStale(r)) return null;
    var fuelStops = p.stops.concat(r.top ? [{ c: r.top.c }] : []);
    return { one: T.exportUrl(route, fuelStops, model), legs: T.exportLegs(route, fuelStops, model) };
  }
  var MAPS_ICON = '<svg viewBox="0 0 24 24"><path d="M21.71 11.29l-9-9a1 1 0 0 0-1.42 0l-9 9a1 1 0 0 0 0 1.42l9 9a1 1 0 0 0 1.42 0l9-9a1 1 0 0 0 0-1.42zM14 14.5V12h-4v3H8v-4a1 1 0 0 1 1-1h5V7.5l3.5 3.5-3.5 3.5z"/></svg>';
  var SHARE_ICON = '<svg viewBox="0 0 24 24"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7a3.2 3.2 0 0 0 0-1.39l7.05-4.11A2.99 2.99 0 1 0 15 5c0 .24.04.47.09.7L8.04 9.81a3 3 0 1 0 0 4.38l7.12 4.16c-.05.21-.08.43-.08.65A2.92 2.92 0 1 0 18 16.08z"/></svg>';
  function glue(t) { return String(t).replace(/(\d) (?=[a-z])/g, '$1\u00a0'); }   // "5 h 0 min" wraps as "5 h" / "0 min", never "5 h 0" / "min"
  var departScope='trip',departLeg=0,departOwner=null;
  // flexible-time trips: when to leave on each leg and which road it was checked on (owner: "for each leg, tell the user when to leave and what route to take")
  var departureItineraryPoints=[];
  function scheduleHtml(r){
    var rows=r&&r.schedule;if((!rows||!rows.length)&&r&&r.plan&&r.plan.ok&&r.opts)rows=T.scheduleTimeline(r.opts,r.plan);if(!rows||!rows.length||!route)return '';
    departureItineraryPoints=[];
    var when=function(t,i){var z=windowPointZone(i),opts={weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'};if(WindowClock.zone(z))opts.timeZone=z;return new Date(t).toLocaleString([],opts);};
    function item(label,point,detail,rest){var n=departureItineraryPoints.push(point&&Object.assign({name:label},point))-1;return {rest:!!rest,html:'<li'+(rest?' class="route-rest"':'')+'><span class="nn">'+(rest?'R':'')+'</span><div class="nl-a"><b>'+esc(label)+'</b>'+(detail?'<small>'+esc(detail)+'</small>':'')+'<span class="dep-itin-actions" data-itin-point="'+n+'"></span></div></li>'};}
    return '<div class="card dep-schedule"><h3>Stops by leg</h3>'+TripStops.groups(route).map(function(g){var first=rows[g.from],last=rows[g.to];if(!first||!last)return '';var name=first.raw&&first.raw.description||'Selected road',events=[],start=route.stops[g.start],end=route.stops[g.end];events.push({d:first.from,order:0,row:item(stopName(start),start,'Leave '+when(first.depart,g.start),false)});var planned=(r.plan.stops||[]).concat(r.top?[{c:r.top.c}]:[]);planned.filter(function(st){return st.c.d>first.from&&st.c.d<=last.to;}).forEach(function(st){var c=st.c,site=c.station||{},point={lat:Number.isFinite(c.lat)?c.lat:site.lat,lng:Number.isFinite(c.lng)?c.lng:site.lng};events.push({d:c.d,order:1,row:item(site.name||'Selected stop',point,(KIND()==='ev'?'Charge':'Fuel')+' · Route mile '+Math.round(c.d)+(scoutOpen(site)?' · Layout not reviewed':''),false)});});for(var i=g.from+1;i<=g.to;i++){var p=route.stops[i],arrival=rows[i-1],leave=rows[i];events.push({d:arrival.to,order:1,row:item(stopName(p),p,'Arrive '+when(arrival.arrive,i)+' · Leave '+when(leave.depart,i),true)});}events.push({d:last.to,order:2,row:item(stopName(end),end,'Arrive about '+when(last.arrive,g.end),false)});events.sort(function(a,b){return a.d-b.d||a.order-b.order;});var rowsHtml=events.map(function(x){return x.row.html;}).join(''),flags=events.map(function(x){return x.row.rest;});
      rowsHtml=events.map(function(x,i){return x.row.html.replace('class="nn">'+(x.row.rest?'R':'')+'</span>','class="nn">'+(x.row.rest?TripStops.restTag(flags,i):events.slice(0,i+1).filter(function(y){return !y.row.rest;}).length)+'</span>');}).join('');return '<section class="dep-leg" data-schedule-leg="'+g.index+'"><h4>Leg '+(g.index+1)+' · '+esc(stopName(start)+' → '+stopName(end))+'</h4><p class="lead small keep">Take '+esc(name)+'</p><ol class="nlist sm dep-itin-list">'+rowsHtml+'</ol></section>';}).join('')+'<p class="lead small keep">Times are estimates from the forecast and your stops. Check conditions again before each leg.</p></div>';
  }

  function departureHtml() {
    var r = result; if (!r || !model) return '<div class="card empty-res">Plan your stops first.</div>';
    if(priceRefreshActive)return skelStops('Refreshing saved prices');
    var p = r.plan;
    if(departOwner!==route){departOwner=route;departScope='trip';departLeg=0;}
    var originalLegs=TripStops.groups(route),legCount=originalLegs.length;departLeg=Math.max(0,Math.min(legCount-1,departLeg));
    var byLeg=p.ok&&departScope==='leg'&&legCount>1,summary=byLeg?TripStops.summaries(route,T.legSummaries(r.opts.model||model,p,r.startGal,r.startPrice,r.top,r.opts.fuelKind))[departLeg]:null;
    var chooser=legCount>1?'<div class="seg depart-scope" role="group" aria-label="Summary scope"><button type="button" data-depart-scope="trip" class="'+(departScope==='trip'?'on':'')+'">Whole trip</button><button type="button" data-depart-scope="leg" class="'+(departScope==='leg'?'on':'')+'">Per leg</button></div>'+(departScope==='leg'?'<label for="tDepartLeg">Summary for</label><select id="tDepartLeg">'+originalLegs.map(function(g,i){return '<option value="'+i+'"'+(i===departLeg?' selected':'')+'>Leg '+(i+1)+' · '+esc(stopName(route.stops[g.start])+' → '+stopName(route.stops[g.end]))+'</option>';}).join('')+'</select>':''):'';
    var stops=summary?summary.stops:p.ok?p.totals.stops+(r.top?1:0):0,charging=summary?(KIND()==='ev'?summary.chargingMin:summary.refuelingMin):p.ok?serviceMin(p,r.opts.fuelKind)+(r.top?T.serviceMinutes(r.top,r.opts.fuelKind):0):0;
    var h = '<div class="card dep-route">' + numList(route.stops)+chooser+(rawRoute&&rawRoute.websiteApproximate?'<div class="lead small keep">Website route · approximate '+A.qBtn('Verify this route in Google Maps before driving. Website geometry and traffic-inclusive timing make fuel, detour and time estimates less precise than API routing.')+'</div>':'') + '</div>' +
      // the trip at a glance, as tiles between the places and the costs
      '<div class="kpis dep-facts"><div><b>' + Math.round(summary?summary.miles:model.totalMi).toLocaleString() + '</b><span>miles</span></div>' +
      '<div><b>' + glue(fmtDur(summary?summary.drivingSec:(r.opts.model||model).durationSec)) + '</b><span>driving</span></div>' +
      (p.ok ? '<div><b>' + stops + '</b><span>' + (KIND() === 'ev' ? 'charging' : 'fuel') + ' stop' + (stops === 1 ? '' : 's') + '</span></div>' : '') +
      (p.ok ? '<div><b>~' + glue(fmtDur(charging * 60)) + '</b><span>'+(KIND()==='ev'?'charging':'refueling')+' '+A.qBtn(KIND()==='ev'?'Estimated charging time, excluding queues.':'Estimated pumping time at 8 gal/min for liquid fuel or 1 kg/min for hydrogen. Trip comparisons also allow 3 minutes per stop for payment and nozzle setup, plus detours. Queues, breaks and slow equipment are not included.')+'</span></div>' : '') + '</div>';
    if (!p.ok) return h + '<div class="msg err">No plan works yet — go back to Stops.</div>';
    var itinerary=scheduleHtml(r);if(itinerary)h+='<details class="disclosure-tile trip-itinerary" id="tItinerary"><summary>Trip itinerary</summary>'+itinerary+'</details>';h+=(hoursUI?hoursUI.html(r,'depart'):'')+trafficDepartureHtml(r);
    h += '<button class="btn tonal" id="tChooseDirections">Directions by leg or individual stop</button>';
    var t = p.totals, out = summary||r.acc.legs[0], ph = summary ? null : phevCost(r, out);
    var costQ = summary?'Fuel or energy used on this leg, valued at the running average cost in your tank or battery. Purchases at a destination belong to the leg arriving there.':'The ' + out.burnGal.toFixed(1) + ' ' + UN() + ' this drive uses: what\'s already in your ' + (KIND() === 'ev' ? 'battery' : 'tank') + ' at ' + priceText(r.startPrice) + '/' + UN() +
      (KIND()==='gas'&&parseFloat(S.trip.tankPrice)>0 ? ' (what you said it cost)' : KIND() === 'ev' && evRates && evRates.all ? ' (the typical published rate of this route\'s chargers)' : KIND()==='gas' ? ' (typical on this route; set yours in Parameters)' : ' (estimated from available rates)') + ', plus what you buy at what you pay.';
    var saveQ = 'Compared with filling up at the typical price on this route.' +
      (p.easy && p.savings > 0.005 ? ' The easiest plan (fewest stops, closest to the road) would be ' + money(p.easy.totals.net) + ' net vs. ' + money(t.net) + ' for this one' + (t.detourMin - p.easy.totals.detourMin > 0.5 ? ', which adds ' + Math.round(t.detourMin - p.easy.totals.detourMin) + ' min of detours' : '') + '.' : '') +
      (p.minStops != null && t.stops > p.minStops ? ' You only need ' + p.minStops + ' stop' + (p.minStops === 1 ? '' : 's') + '; the extra one pays for itself with cheaper gas.' : '');
    if (ph) costQ = 'Gas after the battery runs out plus the electricity the battery uses (below). The fuel stops are planned as if the battery were empty.';
    h += '<div class="kpis four"><div><b>' + money(ph ? ph.c.total : out.cost) + '</b><span>'+(summary?'leg':'trip')+' cost ' + A.qBtn(costQ) + '</span></div>' +
      '<div><b>' + money(out.spend) + '</b><span>' + (KIND() === 'ev' ? 'at chargers' : 'at the pump') + '</span></div>' +
      (summary?'<div><b>'+out.burnGal.toFixed(1)+' '+UN()+'</b><span>used</span></div>':'<div><b class="' + (p.savings > 0.005 ? 'good' : '') + '">' + (p.savings != null && p.savings > 0.005 ? money(p.savings) : '—') + '</b><span>saved ' + A.qBtn(saveQ) + '</span></div>') +
      '<button class="kpi-share" id="tShare" aria-label="Share trip">' + SHARE_ICON + '<span>Share</span></button></div>' + costEst() + phevHtml(ph) + (summary ? '' : towTripHtml(r) + defTripHtml(r));
    // only what to watch out for, briefly
    var w = [];
    var fd = !S.trip.departNow && futureDepart();
    if (fd && fd.getTime()>Date.now()) w.push('Leaving ' + fd.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' — prices may change by then.');
    var av = ['tolls', 'highways', 'ferries'].filter(function (k) { return S.trip.avoid[k]; });
    if (av.length) w.push('Turn “avoid ' + av.join('” and “avoid ') + '” back on in Google Maps.');
    var rn = window.Advisory ? Advisory.departureNote() : '';
    if (rn) w.push(rn);
    if (KIND() === 'h2') w.push('Hydrogen stations go offline often — check each one\'s live status before you count on it.');
    h += '<div class="warns">' + w.map(function (x) { return '<div class="note">' + esc(x) + '</div>'; }).join('') + '</div>';
    if(truckOn()&&rawRoute&&!rawRoute.truck)h+='<div class="truck-low" data-truck-car><b>Planned on car roads, not checked for your rig</b><p>'+(S.trip.truckRoads==='car'?'You chose car routes for this trip.':busSay('This trip was planned before Gasket used truck roads. To check it, get truck routes on the Route step.'))+'</p></div>';
    h += '<div id="tTruckHost"></div>';
    h += '<p class="lead small keep center"><a href="#" id="tsReport">Troubleshooting report</a></p>';
    return h;
  }

  // ---------- step 4: Hazards — each leg's route, picked on the big map with the weather and hazards along each one ----------
  // Every option for the leg is drawn; each hazard is a colored stretch where and when you'd be in it (RouteWx.forRoute),
  // labeled on the chosen route only. Departure shows the chosen routes' stretches, without labels.
  var wxFlight=new Map();
  var weatherTransport=WeatherNet.create({get:function(k,ttl){var r=A.KV.get('wx',k,ttl);return r&&r.v;},put:function(k,v){A.KV.put('wx',k,v);},fetch:function(url){return call('fetchJson',url);},event:function(kind,data){
    if(kind==='rate-limited'){LG.warn('weather','Weather provider rate-limited; using saved forecasts and other sources',data);}
    if(kind==='budget-wait'&&window.Tasks)Tasks.upsert('weather-budget',{text:'Weather / timezone allowance · resumes in about '+Math.max(1,Math.ceil((data.retryAt-Date.now())/1000))+' sec',estimateMs:Math.max(1,data.retryAt-Date.now()),priority:21});
    if(kind==='budget-ready'&&window.Tasks)Tasks.remove('weather-budget');
  }});
  function timezoneFetch(url,cost){return weatherTransport.raw(url,cost||new URL(url).searchParams.get('latitude').split(',').length);}
  RouteWx.useRoadPoints({get:function(){var r=A.KV.get('wx','weather-road-points-v1',30*864e5);return r&&r.v;},put:function(rows){A.KV.put('wx','weather-road-points-v1',rows);}});
  function wxFetch(url,note){return weatherTransport.get(url,note).then(function(r){return r&&typeof r.body==='string'&&/^https:\/\/api\.weather\.gov\//.test(url)?Object.assign({},r,{body:RouteWx.slim(url,r.body)}):r;});}
  window.addEventListener('pagehide',function(){weatherTransport.flush();});
  window.addEventListener('cacheclear',function(){weatherTransport.clear();RouteWx.clearRoadPoints();wxFailed.clear();wxFlight.clear();});
  var wxFailed=new Map(),WX_FAIL_MS=3*60e3,wxFailSeen={};
  // host and first path part only (no coordinates), one line per kind a minute
  function wxFailWarn(url,r){var m=/^https?:\/\/([^/?]+)\/?([^/?]*)/.exec(url)||[],kind=(m[1]||'?')+'/'+(m[2]||''),err=String(r&&r.error||'no answer').slice(0,120),k=kind+'|'+err,seen=wxFailSeen[k];if(seen&&Date.now()-seen.t<60e3){seen.n++;return;}LG.warn('weather','Weather request failed',seen&&seen.n?{source:kind,error:err,suppressedBefore:seen.n}:{source:kind,error:err});wxFailSeen[k]={t:Date.now(),n:0};}
  // note(how), when given, hears where the answer came from: 'sent', 'saved' or 'shared' (another reading was already asking)
  function wxGet(url,note) {  // forecasts 45 min, warnings 10 min, NWS grid/zone geography 30 days
    var o = A.KV.get('wx', url, /weather\.gov\/(?:points\/|zones[\/?])/.test(url) ? 30 * 864e5 : /weather\.gov\/alerts/.test(url) ? 10 * 60e3 : 45 * 60e3);
    if (o) {if(note)note('saved');if(weatherTransport.handles(url)){weatherTransport.seed(url,o.v,o.t);return weatherTransport.get(url);}return Promise.resolve(o.v);}
    if(wxFlight.has(url)){if(note)note('shared');return wxFlight.get(url);}
    // A request that still fails after its retries is remembered for a few minutes: hourly screening asks the same
    // forecast for every departure hour, and waiting out the retries each time took ~8 s per hour (owner's 10-30 log).
    var failed=wxFailed.get(url);if(failed&&Date.now()<(failed.r&&failed.r.rateLimited?failed.r.retryAt:failed.t+WX_FAIL_MS)){if(note)note('saved');return Promise.resolve(failed.r);}
    var pending=wxFetch(url,note).then(function (r) { if(r&&r.partialError)wxFailWarn(url,{error:r.partialError});if(!(r&&r.body)){wxFailed.set(url,{t:Date.now(),r:r});if(wxFailed.size>400)wxFailed.delete(wxFailed.keys().next().value);wxFailWarn(url,r);} if (r && r.body) {var valid=true;if(/weather\.gov\/zones\//.test(url))try{var g=JSON.parse(r.body).geometry;valid=!!(g&&(/^(?:Multi)?Polygon$/.test(g.type)&&g.coordinates&&g.coordinates.length||g.type==='GeometryCollection'&&g.geometries&&g.geometries.length));}catch(e){valid=false;}if(valid&&!weatherTransport.handles(url))A.KV.put('wx', url, r);} return r; }).finally(function(){wxFlight.delete(url);});wxFlight.set(url,pending);return pending;
  }
  /** RouteWx.forRoute, with a line in the log: which check, its requests (sent, saved, shared) and time per source. */
  async function wxRoute(what,m,get,o){var t=Date.now(),r=await RouteWx.forRoute(m,get,o),s=r.stats||{};LG.info('wx','Weather for '+what+' in '+(Date.now()-t)+' ms',{miles:Math.round(m.totalMi),points:s.points,errors:s.errors,sources:s.sources,hazards:s.hazards});return r;}
  function wxWhen(a, b) {
    if(!Number.isFinite(a)||!Number.isFinite(b))return 'Forecast time unavailable';
    var day = function (t) { return new Date(t).toDateString(); }, multi = day(a) !== day(Date.now()) || day(b) !== day(a);
    var f = function (t, wd) { return new Date(t).toLocaleString([], wd ? { weekday: 'short', hour: 'numeric', minute: '2-digit' } : { hour: 'numeric', minute: '2-digit' }); };
    return b - a < 10 * 60e3 ? 'around ' + f(a, multi) : f(a, multi) + '–' + f(b, day(b) !== day(a));
  }
  var hzLeg = 0, hzLayer = L.layerGroup(), hzDepLayer = L.layerGroup(), hzLeaders = L.layerGroup(), hzTips = [], hzLines = [], hzEnds = [], hzEndRoads = [], hzCache = new WeakMap(), hzModels = new WeakMap(), countiesP = null;
  if (!map.getPane('hzpane')) { var hzp = map.createPane('hzpane'); hzp.style.zIndex = 420; hzp.style.pointerEvents = 'none'; }
  function legsMode() { return !!(multiLeg(route) && route.legs && route.legs.length && route.legs.every(function (L) { return L.alts; })); }
  function hzLegs() { return legsMode() ? route.legs.length : (alts.length ? 1 : 0); }
  function hzAlts(i) { return legsMode() ? (route.legs[i] || {}).alts || [] : alts; }
  function hzSel(i) { return legsMode() ? (route.legs[i] || {}).sel || 0 : altSel; }
  /** When you'd start leg i: when you leave, plus the legs before it (the way back: your "head back" time, if later). */
  function hzDepart(i) {
    var t=departAt().getTime(),lastArrival=t,policies=[];if(KIND()==='ev'&&window.EVCharging&&model)try{policies=EVCharging.policies(S.trip,route.stops,Garage.car(),model,Garage.tank(),ChargerData.referencePrice('ev'));}catch(e){}
    for(var j=0;j<=i;j++){
      var site=route&&route.stops[j];if(j&&site&&site.rest)t=Math.max(t+(site.rest.overlap?0:site.rest.minimumRest*60000),lastArrival+site.rest.minimumRest*60000,site.rest.leaveAt);
      if(j&&site&&!site.rest&&windows&&windows.enabled()){var anchor=restDepartureAnchors()[j];if(Number.isFinite(anchor))t=Math.max(t,anchor);}if(j&&j===hzLegs()-1&&S.trip.returnTrip&&(!windows||!windows.enabled())&&!backAuto()&&S.trip.backAt)t=Math.max(t,+new Date(S.trip.backAt));if(j===i)return t;
      var a=hzAlts(j)[hzSel(j)],p=traffic&&traffic.profile(a,t),from=j&&model&&model.legEnds?model.legEnds[j-1]:0,to=model&&model.legEnds&&model.legEnds[j];t+=(p?p.seconds:model&&model.traffic&&to!=null?model.timeTo(to)-model.timeTo(from):parseFloat(String(a&&a.duration||'0')))*1000;
      if(result&&result.plan.ok){t+=result.plan.stops.filter(function(s){return (s.c.leg||0)===j;}).reduce(function(n,s){return n+T.stopDelay(result.opts,s);},0)*60000;lastArrival=t;t+=(result.plan.destinationCharges||[]).filter(function(c){return c.index===j;}).reduce(function(n,c){return n+c.minutes;},0)*60000;}
      else {lastArrival=t;t+=policies.filter(function(c){return c.index===j;}).reduce(function(n,c){return n+T.destinationCharge(c,tripBuf()*model.combGpm,Garage.tank()).minutes;},0)*60000;}
    }return t;
  }
  function hzModel(a,i) { var car=carModel(),depart=i==null?departAt().getTime():hzDepart(i),p=traffic&&traffic.profile(a,depart),key=JSON.stringify(car)+'|'+(p?p.at+'|'+p.depart:''),hit=hzModels.get(a); if (!hit||hit.key!==key) { hit={key:key,model:buildModel(a,car,depart)}; hzModels.set(a,hit); } return hit.model; }
  function loadCounties() {
    if (window.US_COUNTIES) return Promise.resolve();
    if (!countiesP) countiesP = new Promise(function (ok) { var sc = document.createElement('script'); sc.src = 'counties.js'; sc.onload = ok; sc.onerror = function () { countiesP = null; ok(); }; document.head.appendChild(sc); });
    return countiesP;
  }
  // Live "Now" must not invalidate completed work every minute. Reuse for ten minutes;
  // explicitly selected departure/earlier-leg timing changes still invalidate immediately.
  function hzEntry(a, i) { var d = Math.round(hzDepart(i) / 6e4), e = hzCache.get(a), live = !!S.trip.departNow;
    var timing=[];for(var j=0;j<i;j++)timing.push(hzSel(j)+':'+String((hzAlts(j)[hzSel(j)]||{}).duration));
    var key=timing.join('|')+'|'+(S.trip.returnTrip&&!backAuto()?S.trip.backAt||'':'')+(KIND()==='ev'?'|'+JSON.stringify(S.trip.evDestinations||null)+'|'+JSON.stringify(result&&result.plan.ok?(result.plan.destinationCharges||[]).map(function(c){return Math.round(c.minutes);}):[]):'');
    if(traffic&&traffic.enabled())key+='|traffic|'+Math.round(model&&model.durationSec||0)+'|'+JSON.stringify(trafficStops(result&&result.plan,result&&result.opts).map(function(s){return [Math.round(s.d*10),Math.round(s.seconds/60)];}));
    if (!e || e.live !== live || e.timeKey!==key || (live ? Math.abs(e.d-d)>=10 : e.d!==d)) { e = { d: d, live:live, timeKey:key, st: null,energyTemperatures:e&&(e.reading&&e.reading.temperatures||e.energyTemperatures) }; hzCache.set(a, e); } return e; }
  function hzWarm() { if (aiCan() && Severity.state()==='idle') Severity.compare('warm up', {a:['warm up']}); }
  async function hzPreload() { if(windows&&windows.enabled())return;hzWarm();var owner=route,raw=rawRoute,next=0,count=hzLegs();if(traffic&&traffic.enabled()&&raw&&model)try{var m=await trafficPrepare(raw,model,departAt().getTime(),{stops:trafficStops(result&&result.plan,result&&result.opts),waitAt:trafficWait(model),valid:function(){return route===owner&&rawRoute===raw;}});if(route===owner&&rawRoute===raw)model=m;}catch(e){LG.warn('traffic','Hazard timing forecast unavailable',{reason:e.message});}async function lane(){while(next<count&&route===owner)await hzLoadLeg(next++);}await Promise.all([lane(),lane(),lane()]); }
  async function hzLoad(a, i) {
    if(windows&&windows.enabled())return {st:'done',hz:[],stats:{},reading:{}};
    var e = hzEntry(a, i); if (e.st) return e.promise || e;
    e.st = 'loading'; var t0 = Date.now(), trafficMs = 0;
    e.promise = (async function () {
    try {
      if(traffic&&traffic.enabled()){var lo=i&&model.legEnds?model.legEnds[i-1]:0,hi=model.legEnds&&model.legEnds[i]||model.totalMi,ts=a===hzAlts(i)[hzSel(i)]?trafficStops(result&&result.plan,result&&result.opts).filter(function(s){return s.d>lo&&s.d<hi;}).map(function(s){return {d:s.d-lo,seconds:s.seconds};}):[];await trafficPrepare(a,T.buildRoute(a,carModel()),e.d*6e4,{stops:ts,valid:function(){return hzCache.get(a)===e;}});trafficMs=Date.now()-t0;}
      var r = await RouteWx.forRoute(hzModel(a,i), wxGet, { depart: e.d * 6e4,stops:KIND()==='ev'&&result&&result.plan.ok?evDelays(result.plan,result.opts.model,result.opts,choiceSelections())[i]:[], stateAt: window.Limits && Limits.stateAt, counties: loadCounties, onProg: function (f) { e.prog = f; hzBars(); },
        countyOf: function (f) { return window.US_COUNTIES && US_COUNTIES[f]; }, compare: window.Severity && Severity.state && Severity.state() === 'ready' ? Severity.compare : null,   // never waits for the model to load
        digestMs: e.aiTry ? 60000 : null });    // the re-read once the model is ready: it may be queued behind recalls, so it gets a minute
      e.st = 'done'; e.hz = r.hazards; e.stats = r.stats; e.reading = r;
      var warningIds=new Set(r.hazards.filter(function(x){return x.src==='nws';}).map(function(x){return x.id;}));
      if(warningIds.size)LG.debug('wx','Warning locations',(r.alerts||[]).filter(function(x){return warningIds.has(x.id);}).map(function(x){return {event:x.event,area:x.area,zones:x.zones,headline:x.headline,text:x.text.slice(0,1000),location:x.polys&&x.polys.length?'warning polygon':x.zonePolys&&x.zonePolys.length?'NWS zone':x.zoneBased?'unverified county vicinity':'county'};}));
      // no model coming, or it already had its one re-read: the wording is the answer (never read again and again)
      if (!aiCan() || e.aiTry) { if (e.stats.aiPending) LG.info('wx', 'Warnings kept as read from their wording', { pending: e.stats.aiPending }); e.stats.aiPending = 0; e.hz.forEach(function (x) { x.aiPending = false; }); }
      if (e.stats.aiPending) hzAiWatch(a, i);
      LG.info('wx', 'Hazards on ' + (a.description ? 'via ' + a.description : 'a route') + ' in ' + (Date.now() - t0) + ' ms', { trafficMs: trafficMs, stats: r.stats, hazards: r.hazards.map(function (x) { return [x.kind, x.level, Math.round(x.fromMi), Math.round(x.toMi), x.event || '', x.by || '',x.areaSource||''].filter(function (v) { return v !== ''; }); }) });
    } catch (err) { e.st = 'error'; e.err = String(err && err.message || err); LG.warn('wx', 'Hazards along a route failed', e.err); }
    return e;
    })();
    return e.promise;
  }
  /** Can the on-phone model still read warnings (not failed, not missing)? */
  function aiCan() { return !!(window.Severity && Severity.state && Severity.state() !== 'failed' && !(window.__mocks && __mocks.severity)); }
  /** Routes whose warnings were read by their wording while the model was busy: read again once it's ready. */
  var hzAiWait = [], hzAiT = 0, hzAiKick = false;
  function hzAiWatch(a, i) {
    var entry=hzCache.get(a);if(!hzAiWait.some(function(w){return w.e===entry;}))hzAiWait.push({ a: a, i: i, e:entry });
    if (hzAiT) return;
    hzAiT = setInterval(async function () {
      if (!aiCan()) { clearInterval(hzAiT); hzAiT = 0; hzAiWait.forEach(function (w) { var e = hzCache.get(w.a); if (e && e.stats) { e.stats.aiPending = 0; (e.hz || []).forEach(function (x) { x.aiPending = false; }); } }); hzAiWait = []; if (step === ST_HAZ) renderHz(); return; }
      if (Severity.state() !== 'ready') { if (!hzAiKick && Severity.state() === 'idle') { hzAiKick = true; Severity.compare('warm up', { a: ['warm up'] }); } return; }
      clearInterval(hzAiT); hzAiT = 0;
      var todo = hzAiWait; hzAiWait = [];
      LG.info('wx', 'The model is ready: reading ' + todo.length + ' route(s) warnings again');
      for (var k = 0; k < todo.length; k++) {
        var e = todo[k].e; if (hzCache.get(todo[k].a)!==e || e.st !== 'done' || !e.stats.aiPending || e.aiTry) continue;
        e.aiTry=1; e.aiRating=true;
        if(step===ST_HAZ&&hzLeg===todo[k].i)renderHz();
        try { var rated=await RouteWx.rerate(e.reading,Severity.compare,window.US_COUNTIES&&function(f){return US_COUNTIES[f];},60000); e.hz=rated.hazards;e.stats=rated.stats; }
        catch(err){LG.warn('wx','AI warning rating failed; keeping wording',String(err&&err.message||err));}
        if(e.stats.aiPending)LG.info('wx','AI did not finish; keeping warnings as read from their wording',{pending:e.stats.aiPending});
        e.aiRating=false;e.stats.aiPending=0;(e.hz||[]).forEach(function(x){x.aiPending=false;});
        if (step === ST_HAZ && hzLeg === todo[k].i) { renderHz(); drawHaz(); }
      }
    }, 2000);
  }
  /** Look up every option on leg i (the chosen one first), redrawing as each comes in. */
  async function hzLoadLeg(i) {
    var list = hzAlts(i), sel = hzSel(i), order = list.map(function (_, k) { return k; }).sort(function (x, y) { return (y === sel) - (x === sel); }), q = 0;
    async function lane() {     // two at a time (the chosen one first): states asked once are cached for the rest
      while (q < order.length) {
        var a = list[order[q++]], e = hzEntry(a, i); if (e.st === 'done' || e.st === 'loading') continue;
        await hzLoad(a, i);
        if (step === ST_HAZ && hzLeg === i) { renderHz(); drawHaz(); }
      }
    }
    await Promise.all(Array.from({length:Math.min(order.length,WorkerSettings.trafficCount(A))},function(){return lane();}));
  }
  /** Each route tile's own progress bar, moved in place (no redraw). */
  var hzBarT = 0;
  function hzBars() {
    if (hzBarT) return;
    hzBarT = requestAnimationFrame(function () {
      hzBarT = 0;
      document.querySelectorAll('#tHz .hz-opt[data-hzk]').forEach(function (b) {
        var a = hzAlts(hzLeg)[+b.dataset.hzk], e = a && hzCache.get(a), bar = b.querySelector('.hz-bar i'); if (!bar || !e) return;
        bar.style.width = Math.round(Math.max(0.04, e.prog || 0) * 100) + '%';
      });
    });
  }
  var hzRiskAcks = new WeakMap(), hzRiskBusy = false;
  function hzRiskState(a,i) {
    var e=hzEntry(a,i),setup=window.TirePolicy&&window.TireMath?TirePolicy.snapshot(Garage.car(),TireMath):null;
    var risk=RouteWx.tireRisk(setup,e.st==='done'?e.hz:[]);
    return {e:e,risk:risk,key:JSON.stringify([Garage.car().id,setup,risk.kinds,(e.hz||[]).filter(function(h){return risk.kinds.indexOf(h.kind)>=0;}).map(function(h){return [h.kind,h.level,h.event,h.fromMi,h.toMi,h.from,h.to];}),e.d,e.timeKey])};
  }
  function hzRiskHtml(state,a,i) {
    var risk=state.risk,groups={},setup=TirePolicy.snapshot(Garage.car(),TireMath);
    var unitKey=function(t){return t.unit==='trailer'?t.id.split(':')[0]:'car';};
    risk.tires.forEach(function(t){var key=JSON.stringify([unitKey(t),t.depth,t.measured]);(groups[key]||(groups[key]=[])).push(t);});
    var rows=Object.keys(groups).map(function(k){var ts=groups[k],t=ts[0],all=setup.tires.filter(function(x){return unitKey(x)===unitKey(t);}),name;
      if(ts.length===all.length)name=t.trailer?t.trailer+': all '+ts.length+' tires':'All '+ts.length+' car tires';
      else name=ts.map(function(x){return x.position;}).join(', ');
      return '<li>'+esc(name)+' — '+(t.measured?'measured ':'estimated ')+esc(String(t.depth))+'/32 in</li>';
    });
    return '<div class="wet-tire-warning"><p>'+esc((hzLegs()>1?'Leg '+(i+1)+' · ':'')+(a.description||'Selected route'))+'</p><p><b>'+esc(risk.kinds.map(function(k){return RouteWx.KINDS[k][0];}).join(', '))+'</b> along this route. Low tread reduces grip.</p><ul>'+rows.slice(0,3).join('')+'</ul>'+(rows.length>3?'<details><summary>More affected tires</summary><ul>'+rows.slice(3).join('')+'</ul></details>':'')+
      (risk.tires.some(function(t){return t.depth<=2;})?'<p class="warn"><b>Worn-out tires: replace before driving.</b></p>':'<p>Consider another route or postponing the trip. Check actual tread if these are estimates.</p>')+'<p class="small">Acknowledging this warning does not mean the route is safe.</p></div>';
  }
  async function hzConfirmRisk(a,i,valid) {
    if(!a)return true;
    // No known low tread: weather continues in the background, never hold navigation for this check.
    if(!RouteWx.tireRisk(TirePolicy.snapshot(Garage.car(),TireMath),[{kind:'snow'}]).tires.length)return true;
    if(hzRiskBusy)return false;
    var owner=route;hzRiskBusy=true;
    try {
      var checked=await hzLoad(a,i); // reuse the in-flight background check; never fetch it twice
      if(route!==owner||!document.body.classList.contains('trip-on')||valid&&!valid())return false;
      var state=hzRiskState(a,i);
      if(state.e!==checked){A.toast('Departure changed. Check this route again.');return false;}
      var unseen=RouteWx.pendingHazards(S.carId,state.risk.kinds);if(!state.risk.tires.length||!unseen.length)return true;var prompt=Object.assign({},state,{risk:Object.assign({},state.risk,{kinds:unseen})});
      var ok=await A.confirmDel({always:true,title:'Low tread on a wet-weather route',body:hzRiskHtml(prompt,a,i),no:'Choose another',action:'I understand',goClass:'primary'});
      if(!ok)return false;
      if(route!==owner||!document.body.classList.contains('trip-on')||valid&&!valid()||hzRiskState(a,i).key!==state.key){A.toast('Tires or weather changed. Review this route again.');return false;}
      RouteWx.acknowledgeHazards(S.carId,unseen);hzRiskAcks.set(a,state.key);LG.info('wx','Wet-weather tire warning acknowledged',{leg:i+1,kinds:state.risk.kinds,tires:state.risk.tires.map(function(t){return t.id;})});return true;
    }finally{hzRiskBusy=false;}
  }
  async function hzChoose(k) {
    var i = hzLeg; if (k === hzSel(i)) return;
    var a=hzAlts(i)[k];if(!await hzConfirmRisk(a,i,function(){return step===ST_HAZ&&hzLeg===i;}))return;
    routeReview=null;choiceComplete=false;
    if (legsMode()) await pickLeg(i, k); else await pickAlt(k);
    if (step === ST_HAZ) { renderHz(); drawHaz(); }
  }
  function hzGoLeg(j) { collectSafe(); hzLeg = j; hzFitKey = null; userMoved = false; renderHz(); drawHaz(); hzPill(); tpBody().scrollTop = 0; hzLoadLeg(j); }
  /** The part of a route between two miles, as map points. */
  function hzSlice(a, from, to) {
    return hzPoints(hzModel(a),from,to);
  }
  function hzPoints(m,from,to){
    from=Math.max(0,Math.min(m.totalMi,Number.isFinite(from)?from:0));to=Math.max(from,Math.min(m.totalMi,Number.isFinite(to)?to:m.totalMi));
    var out = [], p0 = m.pointAt(from), last = -1;
    out.push([p0.lat, p0.lng]);
    for (var k = 0; k < m.pts.length; k++) { var c = m.cum[k]; if (c <= from || c >= to) continue; if (c - last >= 0.1) { out.push([m.pts[k].lat, m.pts[k].lng]); last = c; } }
    var p1 = m.pointAt(to); out.push([p1.lat, p1.lng]);
    return out;
  }
  function hzKinds(list) { var o = {}; (list || []).forEach(function (x) { o[x.kind] = Math.max(o[x.kind] || 0, x.level); }); return RouteWx.ORDER.filter(function (k) { return o[k]; }); }
  function hzDot(k) { return '<i class="hz-dot" style="background:' + RouteWx.COLORS[k] + '" title="' + esc(RouteWx.KINDS[k][0]) + '"></i>'; }
  function hzListHtml(xs, st) {
    var c = window.Garage && Garage.car(), tt = c && c.tires || {}, e = window.TireMath ? TireMath.estimate(tt) : null;
    var profile=RouteWx.vehicleProfile(c),setup=window.TirePolicy&&window.TireMath?TirePolicy.snapshot(c||{},TireMath):null,depths=setup?setup.tires.filter(function(t){return typeof t.depth==='number'&&Number.isFinite(t.depth);}).map(function(t){return t.depth;}):[];
    var ctx = { tread: depths.length?Math.min.apply(null,depths):e ? e.depth : null, tireType: tt.type, towing: profile.towing,acUnavailable:profile.acUnavailable }, h = '';
    if (!xs.length) h += '<p class="lead small keep">' + (st.weather ? 'Nothing to watch for: no storms, rain, snow, ice, fog, strong wind, extreme heat or cold, warnings or bad air forecast where and when you\'ll be.' : 'No forecast reaches that far ahead yet.') + '</p>';
    h += xs.map(function (x) {
      x=Object.assign({peak:{},events:[]},x);if(!RouteWx.KINDS[x.kind])x=Object.assign({},x,{kind:'alert',label:x.event||x.kind,events:[x.event||x.kind]});
      var sit = RouteWx.KINDS[x.kind][1], pr = sit && window.Climate && Climate.presetFor ? Climate.presetFor(c, sit, new Date(x.from)) : null;
      var lines = RouteWx.advice(x, Object.assign({ preset: pr }, ctx));
      if(x.src==='nws'&&x.headline)lines.unshift(x.headline);if(x.by==='ai')lines.unshift('On-device AI: '+RouteWx.title(x)+'.');
      var where = (x.toMi - x.fromMi < 1 ? 'around mile ' + Math.round(x.fromMi) : 'miles ' + Math.round(x.fromMi) + '–' + Math.round(x.toMi)) + ' · ' + wxWhen(x.from, x.to);
      var notice = x.src === 'nws' && x.event !== RouteWx.title(x) ? '<small class="wx-ev">' + esc(x.event) + '</small>' : '';
      return '<details class="wx-x lv' + x.level + '"' + (x.level >= 2 ? ' open' : '') + '><summary><span class="wx-ic" style="--hz:' + RouteWx.COLORS[x.kind] + '">' + RouteWx.KINDS[x.kind][2] + '</span><span class="wx-t"><b>' + esc(RouteWx.title(x)) + '</b>' + (x.aiPending ? '<small class="wx-ai">AI still summarizing…</small>' : '') + notice + '<small>' + esc(where) + '</small></span></summary>' +
        '<div class="wx-a">' + (window.UIKit?UIKit.animation('Reserved illustration: '+RouteWx.title(x)):'')+lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('') + '</div></details>';
    }).join('');
    if (st.aiPending) h = '<p class="lead small keep hz-ai">The on-phone AI is still summarizing ' + (st.aiPending === 1 ? 'a warning' : st.aiPending + ' warnings') + ' on this route. Until it\'s done, ' + (st.aiPending === 1 ? 'it\'s' : 'they\'re') + ' sorted by ' + (st.aiPending === 1 ? 'its' : 'their') + ' wording; this updates by itself.</p>' + h;
    var beyond = [];
    if (st.beyondWeather) beyond.push('the last ' + Math.round(st.beyondWeather / st.points * 100) + '% of the way is past the 16-day weather forecast');
    else if (st.beyondAir) beyond.push('the air forecast reaches about 5 days ahead, so the last ' + Math.round(st.beyondAir / st.points * 100) + '% of the way has no air reading yet');
    if (beyond.length) h += '<p class="lead small keep">Note: ' + esc(beyond.join('; ')) + '. Check again closer to the day.</p>';
    return h;
  }
  function renderHz() {
    if(windows&&windows.enabled()){var host=$('tHz');if(host){host.innerHTML='<div class="card"><h3>Route hazard screening</h3><p class="lead keep">'+(windows.ready()?'Departure times are ready for planning.':'Preview conditions and exclude departure times for each route.')+'</p><button class="btn tonal" id="twReviewResume">'+(windows.ready()?'Review choices':'Review route hazards')+'</button></div>'+choiceLists().map(function(l,i){var c=truckHazHtml(l[hzSel(i)],null);return c&&hzLegs()>1?'<div class="sub-h">Leg '+(i+1)+' · '+esc(legName(route,i))+'</div>'+c:c;}).join('');bindTruckRefresh(host);$('twReviewResume').onclick=function(){windows.review();};}return;}
    hereTolls();
    var el = $('tHz'); if (!el) return;
    var n = hzLegs(); if (hzLeg >= n) hzLeg = Math.max(0, n - 1);
    var list = hzAlts(hzLeg), sel = routeReview?routeReview.k:hzSel(hzLeg);
    if (!list.length) { el.innerHTML = '<div class="card empty-res">Get your routes first.</div>'; return; }
    if(basicMode()){
      var h='<h3>Choose a route'+(n>1?' · leg '+(hzLeg+1):'')+'</h3><div class="hz-opts">'+list.map(function(a,k){
       var e=hzCache.get(a)||{},hazards=e.hz||[],issues=e.st==='done'?TimeWindows.coverageIssues({stats:e.stats,hazards:hazards}):[];
       var summary=e.st==='error'?'Forecast unavailable':e.st!=='done'?'Checking forecast…':
        hazards.length?hazards.map(RouteWx.title).filter(function(name,i,all){return all.indexOf(name)===i;}).join(' · '):'No hazards found in available forecasts';
       if(issues.length)summary+=' · Forecast coverage incomplete';
       return '<button type="button" class="hz-opt'+(k===sel?' on':'')+'" data-hzk="'+k+'" aria-pressed="'+(k===sel)+'"><b>'+
        esc(a.description||'Route '+(k+1))+'</b><span>'+Math.round((a.distanceMeters||0)/1609.344)+' mi · '+fmtDur(parseFloat(a.duration)||0)+
        (tollTag(a)?' · '+esc(tollTag(a)):'')+'</span><small>'+esc(summary)+'</small></button>';
      }).join('')+'</div>';
      var chosen=hzCache.get(list[sel]);
      if(chosen&&chosen.st==='done'&&(chosen.hz||[]).some(function(hazard){return windowExtreme({hazards:[hazard]});}))h+='<p class="warn" role="status">Severe conditions on this route. Review the forecast before leaving.</p>';
      if(chosen&&chosen.st==='done'&&(chosen.hz||[]).length)h+='<details class="card"><summary>Forecast details</summary>'+hzListHtml(chosen.hz,chosen.stats)+'</details>';
      h+=truckHazHtml(list[sel],hzLeg);el.innerHTML=h+'<button type="button" class="btn tonal" id="hzTimeChange">Change departure</button>';
      bindTruckHaz(list[sel],hzLeg);$('hzTimeChange').onclick=function(){step=ST_TIMING;renderStep();};
      el.querySelectorAll('[data-hzk]').forEach(function(b){b.onclick=function(){hzChoose(+b.dataset.hzk);};});
      fitHz();return;
    }
    var car=Garage.car()||{},setup=window.TirePolicy&&window.TireMath?TirePolicy.snapshot(car,TireMath):null;
    var fit=RouteWx.rankOptions(list.map(function(a){var e=hzCache.get(a)||{};return {ready:e.st==='done',hazards:e.hz||[],stats:e.stats,miles:(a.distanceMeters||0)/1609.344};}),car,setup);
    var order=list.map(function(a,k){return k;});if(fit.complete)order.sort(function(a,b){return fit.rows[a].rank-fit.rows[b].rank||a-b;});
    var h = '<p class="hz-notice">Hazards are projections from forecasts and active warnings. They can change with little warning: check again before you go.' +
      (list[sel] && list[sel].websiteApproximate ? ' <span class="hz-approx">Website route · approximate ' + A.qBtn('Website route points and total time are not full API turn-by-turn geometry or no-traffic timing. Detours and fuel/time estimates are less precise. Verify the route in Google Maps before driving. An API key is recommended for more reliable planning.') + '</span>' : '') +
      '</p><p class="hz-profile">For this vehicle: '+esc(fit.profile.label)+A.qBtn('Relative comparison using the forecast and known vehicle details, not a safety rating. Major hazards remain important for every vehicle; no ranking permits entering floodwater. '+fit.profile.source+'. Ground clearance is not measured. Change the profile in Garage → About this car → Edit. Known low tread, hooked trailers and unavailable A/C affect the reasons shown. Rankings appear only when all options have complete weather/air checks and no pending AI classification; no route is selected automatically.')+'</p><div class="hz-opts">' + order.map(function (k) {
      var a=list[k];
      if(routeReview&&k!==sel)return '';
      var e = hzCache.get(a), mi = Math.round((a.distanceMeters || 0) / 1609.344), sec = parseFloat(String(a.duration || '0')), chips;
      if (!e || !e.st || e.st === 'loading') chips = '<span class="hz-ld">Checking the weather along it…</span><span class="hz-bar"><i style="width:' + Math.round(Math.max(0.04, e && e.prog || 0) * 100) + '%"></i></span>';
      else if (e.st === 'error') chips = '<span class="hz-ld">couldn\'t check</span>';
      else { var ks = hzKinds(e.hz); chips = ks.length ? ks.map(hzDot).join('') + '<span class="hz-n">' + e.hz.length + ' hazard' + (e.hz.length === 1 ? '' : 's') + '</span>' : '<span class="hz-ok">✓ nothing found</span>'; if(e.aiRating||e.stats.aiPending)chips+='<span class="hz-ai-note">⚠ AI still rating warnings…</span>'; }
      // which one Google Maps had (your link), as before
      var note = a.truck ? (a.truck.likely && a.truck.likely.length ? 'possible low bridge' : a.truck.weights && a.truck.weights.likely.length ? 'possible weight limit' : a.truck.long && a.truck.long.on.some(function (b) { return b.no && !b.adv; }) ? 'too long for a road' : a.truck.closed && a.truck.closed.on.length ? 'bridge listed as closed' : a.truck.rail && a.truck.rail.unknown.length ? 'railroad bridge, height not known' : !a.truck.checked ? 'low bridges not checked' : !(a.truck.rail && a.truck.rail.checked) ? 'railroad bridges not checked' : a.truck.bans && a.truck.bans.state === 'checked' ? busSay('truck route') : 'roads closed to trucks not checked') : truckOn() ? 'car route, not checked for your rig' : list.length === 1 ? 'Google\'s only route' : legsMode() ? '' : k === altSel && pickedRoute(route) ? (altSure ? '✓ same as in Google Maps' : 'closest to what you picked') : (!pickedRoute(route) && route && route.routeIndex === k ? 'matches your link' : '');
      return '<button class="hz-opt' + (k === sel ? ' on' : '') + '" data-hzk="' + k + '"><span class="hz-o1"><b>' + (a.description ? 'via ' + esc(a.description) : 'Route ' + (k + 1)) + '</b><span>' + mi.toLocaleString() + ' mi · ' + fmtDur(sec) + (tollTag(a) ? ' · ' + esc(tollTag(a)) : '') + '</span></span>' +
        (note ? '<span class="hz-note">' + esc(note) + '</span>' : '') + '<span class="hz-o2">' + chips + '</span><span class="hz-fit"><strong>'+(fit.complete?'Vehicle fit '+fit.rows[k].rank+' of '+list.length:'Not ranked — comparison incomplete')+'</strong>'+(e&&e.st==='done'?'<span>'+esc(fit.rows[k].fit.reasons.join(' · '))+'</span>':'')+'</span></button>';
    }).join('') + '</div>';
    if(routeReview)h='<div class="card"><h3>'+(planningPriority(Garage.car())==='time'?'Would you consider this route for a faster trip?':'Would you consider this route if it were cheaper?')+'</h3><p class="lead small keep">Leg '+(hzLeg+1)+' · '+esc(legName(route,hzLeg))+'. Include it to compare it with your selected route.</p></div>'+h;
    if(!routeReview)h+=truckHazHtml(list[sel],hzLeg);
    var e = hzCache.get(list[sel]);
    h += '<div class="card wx-card" id="tWx"><h3>On this route</h3>';
    if (!e || !e.st || e.st === 'loading') h += A.ldBar('Checking the forecast where and when you\'ll be');
    else if (e.st === 'error') h += '<p class="lead small keep">Couldn\'t get the forecast (' + esc(e.err) + '). <a href="#" id="tHzRetry">Try again</a></p>';
    else h += hzListHtml(e.hz, e.stats);
    h += '<p class="wx-src">Weather and warnings: National Weather Service · Past its 6½-day forecast: weather data by Open-Meteo.com (CC BY 4.0; NOAA\'s National Blend of Models) · Air: Copernicus Atmosphere Monitoring Service via Open-Meteo</p></div>';
    el.innerHTML = h;if(!routeReview)bindTruckHaz(list[sel],hzLeg);
    if($('tReviewBack'))$('tReviewBack').onclick=reviewBack;
    el.querySelectorAll('[data-hzk]').forEach(function (b) { b.onclick = function () { if(!routeReview)hzChoose(+b.dataset.hzk); }; });
    if ($('tHzRetry')) $('tHzRetry').onclick = function (ev) { ev.preventDefault(); hzCache.delete(list[sel]); renderHz(); hzLoadLeg(hzLeg); };
    fitHz();
  }
  /** Like Departure: the panel just tall enough for the notice and the route tiles (the list below is a drag away). */
  var hzFitKey = null;
  function fitHz() {
    var pg = $('trip'), body = tpBody(), opts = document.querySelector('#tHz .hz-opts'); if (step !== ST_HAZ || !pg || !body || !opts || pg.classList.contains('full')) return;
    var key = hzLeg + '|' + opts.children.length + '|' + innerHeight; if (hzFitKey === key) return; hzFitKey = key;
    var need = pg.getBoundingClientRect().height - body.clientHeight + (opts.getBoundingClientRect().bottom - body.getBoundingClientRect().top + body.scrollTop) + 12;
    var h = Math.max(innerHeight * 0.2, Math.min(need, innerHeight * 0.6));
    pg.style.setProperty('--panel-h', (h / innerHeight * 100).toFixed(2) + 'vh');
    userMoved = false;
    setTimeout(function () { if (step !== ST_HAZ) return; fitRoute(true); fitBtn(); placeHzSoon(); }, 260);
  }
  /** The big map on Hazards: every option for this leg, hazards on each, labels on the chosen one. */
  function drawHaz() {
    if (map.hasLayer(layer)) map.removeLayer(layer);
    hzLayer.clearLayers(); hzLeaders.clearLayers(); if (!map.hasLayer(hzLayer)) hzLayer.addTo(map); hzLayer.addLayer(hzLeaders);
    hzTips = []; hzLines = []; hzEnds = []; hzEndRoads = [];
    var list = hzAlts(hzLeg), sel = routeReview?routeReview.k:hzSel(hzLeg), all = [];
    if (!list.length) return;
    list.map(function (_, k) { return k; }).filter(function (k) { return k !== sel; }).concat([sel]).forEach(function (k) {
      var a = list[k], on = k === sel, pts = thinAlt(a), pick = function () { hzChoose(k); };
      hzLines.push({ pts: pts });
      L.polyline(pts, { color: '#ffffff', weight: on ? 10 : 8, opacity: 0.95, interactive: false }).addTo(hzLayer);
      L.polyline(pts, { color: on ? '#1a73e8' : ROUTE_GRAY, weight: on ? 6 : 5, opacity: 1 }).on('click', pick).addTo(hzLayer);
      var e = hzCache.get(a);
      if (e && e.st === 'done') e.hz.forEach(function (x) {
        var seg = hzSlice(a, x.fromMi, x.toMi), col = RouteWx.COLORS[x.kind]; if (seg.length < 2) return;
        L.polyline(seg, { color: col, weight: on ? 6 : 5, opacity: on ? 1 : 0.9, lineCap: 'butt' }).on('click', pick).addTo(hzLayer);
        if (!on) return;
        var cands = [0.5, 0.3, 0.7, 0.15, 0.85].map(function (f) { var q = seg[Math.min(seg.length - 1, Math.floor(f * (seg.length - 1)))]; return L.latLng(q[0], q[1]); });
        var tip = L.tooltip({ permanent: true, direction: 'top', offset: [0, -6], className: 'hzbub', interactive: false, opacity: 1 })
          .setLatLng(cands[0]).setContent('<i style="background:' + col + '"></i>' + RouteWx.KINDS[x.kind][2] + '<span>' + esc(RouteWx.title(x)) + '</span>');
        hzLayer.addLayer(tip);
        hzTips.push({ k: hzTips.length, cands: cands, tip: tip, color: col });
      });
      L.polyline(pts, { color: '#000', weight: 22, opacity: 0.001 }).on('click', pick).addTo(hzLayer);   // easier to tap
      all = all.concat(pts);
    });
    // 0.0.615: A and B sit off the routes on a short leader, like the time-window maps (placeRouteEndpoints).
    var road = function (pts) { return { model: { pts: pts.map(function (q) { return { lat: q[0], lng: q[1] }; }) } }; }, ep = thinAlt(list[sel]);
    hzEndRoads = [road(ep)].concat(list.filter(function (_, k) { return k !== sel; }).map(function (a) { return road(thinAlt(a)); }));
    [ep[0], ep[ep.length - 1]].forEach(function (p, i) {
      var mark = L.marker(p, { icon: L.divIcon({ className: 'pin tw-endpoint', html: '<div class="tend">' + (i ? 'B' : 'A') + '</div>', iconSize: null }), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(hzLayer),
          leader = L.polyline([p, p], { color: '#1a73e8', weight: 2, opacity: .9, interactive: false }).addTo(hzLayer);
      hzEnds.push({ point: L.latLng(p[0], p[1]), mark: mark, leader: leader, index: i });
    });
    placeHzEnds();
    var nb = L.latLngBounds(all);
    if (!routeBounds || !routeBounds.equals(nb)) { routeBounds = nb; userMoved = false; }
    if (!userMoved) fitRoute(false);
    fitBtn(); placeHzSoon();
  }
  function placeHzEnds() {
    if (step !== ST_HAZ || !hzEnds.length || !map.hasLayer(hzLayer)) return;
    var sz = map.getSize(), cover = sheetCover(), st = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--st')) || 0;
    var tops = Labels.rectsOf(map, Array.prototype.filter.call(document.querySelectorAll('.top .bar > *, #apiCount, #hzLeg'), function (e) { return getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden'; }), 6);
    placeRouteEndpoints(map, hzEnds, hzEndRoads, [{ x: 0, y: sz.y - cover, w: sz.x, h: cover }, { x: 0, y: 0, w: sz.x, h: st + 4 }].concat(tops));
  }
  function placeHz() {
    placeHzEnds();
    if (step !== ST_HAZ || !hzTips.length || !map.hasLayer(hzLayer)) return;
    var sz = map.getSize(), cover = sheetCover(), st = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--st')) || 0;
    var tops = Labels.rectsOf(map, Array.prototype.filter.call(document.querySelectorAll('.top .bar > *, #apiCount, #hzLeg, .tw-endpoint .tend'), function (e) { return getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden'; }), 6);
    placeLabels(map, hzTips, -1, hzLines, [{ x: 0, y: sz.y - cover, w: sz.x, h: cover }, { x: 0, y: 0, w: sz.x, h: st + 4 }].concat(tops), { leaders: hzLeaders, leaderPane: 'tleaders' });
  }
  var hzT = 0;
  function placeHzSoon() { clearTimeout(hzT); hzT = setTimeout(placeHz, 30); }
  map.on('zoomend moveend', function () { if (step === ST_HAZ) placeHzSoon(); });
  /** Departure: the chosen routes' hazards on the route, no labels (looked up now if they weren't yet). */
  function drawDepHaz() {
    hzDepLayer.clearLayers(); if (!map.hasLayer(hzDepLayer)) hzDepLayer.addTo(map);
    // flexible-time trips: the conditions each leg was checked in at its planned time (hzLoad skips them; asking it here looped)
    if(windows&&windows.enabled()){(result&&result.schedule||[]).forEach(function(t,i){var a=hzAlts(i)[hzSel(i)];if(!a)return;((t.reading&&t.reading.hazards)||[]).forEach(function(x){var seg=hzSlice(a,x.fromMi,x.toMi);if(seg.length>1)L.polyline(seg,{pane:'hzpane',color:RouteWx.COLORS[x.kind],weight:6,opacity:0.95,lineCap:'butt',interactive:false}).addTo(hzDepLayer);});});return;}
    for (var i = 0; i < hzLegs(); i++) (function (i) {
      var a = hzAlts(i)[hzSel(i)]; if (!a) return;
      var e = hzEntry(a, i);
      if (e.st !== 'done') { if (!e.st) hzLoad(a, i).then(function () { if (step === ST_DEPART) drawDepHaz(); }); return; }
      e.hz.forEach(function (x) { var seg = hzSlice(a, x.fromMi, x.toMi); if (seg.length > 1) L.polyline(seg, { pane: 'hzpane', color: RouteWx.COLORS[x.kind], weight: 6, opacity: 0.95, lineCap: 'butt', interactive: false }).addTo(hzDepLayer); });
    })(i);
  }
  /** "Step 1/2": which leg you're picking (round trips and trips with stops in between). */
  function hzPill() {
    var b = $('hzLeg');
    if (!b) { b = document.createElement('div'); b.id = 'hzLeg'; b.className = 'hz-leg hidden'; document.body.appendChild(b); }
    var on = step === ST_HAZ && document.body.classList.contains('trip-on') && hzLegs() > 1;
    b.classList.toggle('hidden', !on);
    if (on) b.innerHTML = 'Leg ' + (TripStops.group(route,hzLeg).index+1) + '/' + TripStops.groups(route).length + '<small>' + esc(String(legName(route, hzLeg)).replace(/<[^>]*>/g, '')) + '</small>';
  }
  /** Which hazard layers the map shows for this step (labels only while picking routes). */
  function hzSync() {
    var on = document.body.classList.contains('trip-on');
    if (on && step === ST_HAZ) drawHaz(); else { if (map.hasLayer(hzLayer)) map.removeLayer(hzLayer); hzTips = []; }
    if (on && step === ST_DEPART && model) drawDepHaz(); else if (map.hasLayer(hzDepLayer)) map.removeLayer(hzDepLayer);
    hzPill();
  }
  function trafficDepartureHtml(r){if(!traffic||!traffic.enabled())return '';var p=r.opts&&r.opts.model&&r.opts.model.traffic,at=p&&p.at,policy=TrafficPolicy.resolve(S.trip.trafficPreset,trafficJourneySeconds()),age=Number.isFinite(at)?Math.max(0,Date.now()-at):null,label=age==null?'Not checked for this plan':age<60000?'Checked just now':age<3600000?'Checked '+Math.floor(age/60000)+' min ago':age<86400000?'Checked '+Math.floor(age/3600000)+' hours ago':'Checked '+Math.floor(age/86400000)+' days ago';return '<div class="card"><h3>Traffic</h3><p class="lead keep">'+esc(label)+' · '+esc(policy.label)+'</p>'+(trafficRefreshError?'<p class="warn">'+esc(trafficRefreshError)+'</p>':'')+'<button class="btn tonal" id="tRefreshTraffic"'+(trafficRefreshing||planning||compareLocked()||restPending()?' disabled':'')+'>Refresh traffic</button></div>';}
  function refreshPriorHazards(r,m){var out=[];if(r.schedule&&r.schedule.every(function(t){return !!t.reading;})){r.schedule.forEach(function(t){(t.reading.hazards||[]).forEach(function(h){out.push(Object.assign({},h,{fromMi:t.from+h.fromMi,toMi:t.from+h.toMi}));});});}else choiceLists().forEach(function(list,i){var e=hzCache.get(list[hzSel(i)]),offset=i?(m.legEnds||[])[i-1]||0:0;(e&&e.hz||[]).forEach(function(h){out.push(Object.assign({},h,{fromMi:offset+h.fromMi,toMi:offset+h.toMi}));});});return out;}
  async function reviewTrafficPending(){var r=result,d=r&&r.trafficReviewData;if(!d)return true;var owner=route,car=activeKey(),valid=function(){return result===r&&route===owner&&activeKey()===car&&step===ST_HAZ;};if(TimeWindows.screeningIssues(d.reading).length){var stops=trafficStops(r.plan,r.opts).map(function(x){return {mi:x.d,min:x.seconds/60};}).concat(d.timeline.map(function(t,i){return i&&t.waitMinutes>0?{mi:t.from,min:t.waitMinutes}:null;}).filter(Boolean));d.reading=await RouteWx.forRoute(r.opts.model,wxGet,{depart:r.opts.rewardDepartAt,stops:stops,stateAt:window.Limits&&Limits.stateAt,counties:loadCounties,countyOf:function(f){return window.US_COUNTIES&&US_COUNTIES[f];}});if(!valid())return false;if(TimeWindows.screeningIssues(d.reading).length){A.toast('Updated weather is still incomplete. Retry hazard review before driving.');return false;}}
    var changed=RestPlan.changedHazards(d.prior,d.priorModel,d.reading.hazards||[],r.opts.model);
    if(windows&&windows.enabled()){var hot=tooHotLegs(d.timeline,d.reading),session=windows.current(),rows=d.timeline.map(function(t,i){var reading=Object.assign({},d.reading,{temps:TimeWindows.legTemps(d.reading.temps,t.from,t.to),hazards:(d.reading.hazards||[]).filter(function(h){return h.toMi>=t.from&&h.fromMi<=t.to;}).map(function(h){return Object.assign({},h,{fromMi:Math.max(0,h.fromMi-t.from),toMi:Math.min(t.to-t.from,h.toMi-t.from)});})}),row={leg:i,routeKey:t.routeKey,raw:t.raw,index:t.index,model:Traffic.slice(r.opts.model,t.from,t.to),depart:t.depart,reading:reading};var no=session.rows.some(function(old){return old.leg===i&&old.routeKey===t.routeKey&&t.depart>=old.depart&&t.depart<old.depart+TimeWindows.slotWidth(old)&&session.consent.decision(old)===false;});if(no)session.consent.answer({rows:[row],signature:TimeWindows.signature(reading)},false);return changed.some(function(h){return h.toMi>=t.from&&h.fromMi<=t.to;})||no||hot.some(function(h){return h.leg===i;})?row:null;}).filter(Boolean);if(rows.length&&(!await windows.reviewChanges(rows)||rows.some(function(row){return windows.excluded(row);}))) {if(valid())A.toast('Review departure times before continuing with this update.');return false;}if(!valid())return false;windows.acceptRest(d.timeline,d.reading);}
    else if(RouteWx.pendingHazards(S.carId,RouteWx.hazardTypes(changed)).length&&!await A.confirmDel({always:true,title:'Changed conditions after traffic refresh',body:'<p>New or worse conditions at your updated arrival times:</p>'+changed.map(function(h){return '<p><b>'+esc(h.event||RouteWx.KINDS[h.kind]&&RouteWx.KINDS[h.kind][0]||h.kind)+'</b> · mi '+Math.round(h.fromMi||0)+'–'+Math.round(h.toMi||0)+'</p>';}).join(''),no:'Go back',action:'I understand',goClass:'primary'}))return false;
    if(!valid())return false;RouteWx.acknowledgeHazards(car,RouteWx.hazardTypes(changed));
    return true;
  }
  function trafficFallback(){
    if(!traffic||!traffic.enabled()||!result||!result.plan.ok||result.trafficReviewPending||!model)return null;
    var warning=result.opts&&result.opts.model&&result.opts.model.trafficUnavailable||model.trafficUnavailable;
    return warning&&TrafficFlow.networkFailure(warning.reason)?warning:null;
  }
  function trafficRecoveryReady(){
    return (step===ST_STOPS||step===ST_DEPART)&&!planning&&!restPending()&&!compareLocked()&&!S.trip.trafficDateShiftPending&&
      !$('trip').classList.contains('hidden')&&!document.querySelector('.sub-page,#cfm.on');
  }
  function scheduleTrafficRecovery(){
    var warning=trafficFallback();
    if(!warning||!trafficRecoveryReady())return;
    var signal=trafficRecoverySignal,attempt=trafficRecoveryAttempts.get(warning);
    if(attempt!=null&&attempt>=signal)return;
    var pending=trafficRecoveryPending;
    if(pending&&pending.warning===warning&&pending.signal===signal)return;
    if(pending)clearTimeout(pending.timer);
    // Probe once if no other request is available to show that the connection has recovered.
    var immediate=attempt!=null&&signal>attempt||signal>0&&trafficRecoveryAt>=warning.at;
    pending=trafficRecoveryPending={warning:warning,signal:signal};
    pending.timer=setTimeout(function(){
      trafficRecoveryPending=null;
      if(trafficFallback()!==warning||!trafficRecoveryReady())return;
      trafficRecoveryAttempts.set(warning,trafficRecoverySignal);
      refreshTraffic(true);
    },immediate?0:12000);
  }
  async function refreshTraffic(automatic){
    if(trafficRefreshing||compareLocked()||planning||restPending()||!traffic||!traffic.enabled()||!result||!result.plan.ok)return;
    automatic=automatic===true;
    var previous=result,oldModel=model,owner=route,car=activeKey(),raw=rawRoute,started=Date.now(),startStep=step,
      depart=automatic&&Number.isFinite(previous.opts.rewardDepartAt)?previous.opts.rewardDepartAt:departAt().getTime(),
      prior=refreshPriorHazards(previous,previous.opts.model),base=T.buildRoute(raw,carModel()),
      valid=function(){return route===owner&&activeKey()===car&&result===previous&&!$('trip').classList.contains('hidden')&&(!automatic||step===startStep&&!document.querySelector('.sub-page,#cfm.on'));},
      end=window.Tasks?Tasks.begin('traffic-refresh',{text:automatic?'Retrying missing traffic':'Refreshing traffic and updating stops',estimateMs:Math.max(3000,Math.ceil(base.totalMi/100)*1800+TripETA.work(previous.opts)*eta.rate('kernel|'+KIND(),60)),priority:20}):function(){};
    restForecastVersion++;if(oldModel._lim)base._lim=oldModel._lim;trafficRefreshing=true;trafficRefreshError='';renderStep();
    try{
      var refreshed=await TrafficRefresh.run({valid:valid,previous:previous.plan,options:function(){var o=Object.assign({},previous.opts,{rewardDepartAt:depart,priceNow:started,lite:false,_trafficExternal:true});return o;},stops:trafficStops,
        forecast:function(stops,o,pass){var waits=(o.waits||[]).slice();(o.legDepartures||[]).slice(1).forEach(function(t,i){waits.push({d:base.legEnds[i],at:t});});return traffic.prepare(raw,base,depart,{force:!automatic&&pass===0,freshAfter:automatic?0:started,stops:stops,waits:waits,waitAt:trafficWait(base),valid:valid});},
        apply:function(o,m){if(base._lim)m._lim=base._lim;o.model=m;if(o.propulsionContext)o.propulsionContext=Object.assign(propulsionContext(m,raw),{departAt:depart,waits:o.waits||[]});else{var secs=flatSecs(m),sf=speedFn();if(sf&&secs.length){var offsets=previous.speedState&&previous.speedState.offsets||{};o.model=T.withSpeeds(m,T.speedRates(secs,secs.map(function(s,i){return offsets[i]==null?Garage.ruleOff(s.limit):offsets[i];}),sf.f,sf.lo,sf.hi));}}return o;},plan:function(o){return planAsync(o,valid,1);}});
      if(!valid())return;var opts=refreshed.opts,p=refreshed.plan,timeline=p.ok?T.scheduleTimeline(opts,p).map(function(t,i){var l=owner.legs&&owner.legs[i],a=l&&l.alts[l.sel||0];return Object.assign({},previous.schedule&&previous.schedule[i]||{},t,{raw:a,index:l&&l.sel||0,routeKey:a&&RouteChoices.key(i,a)});}):[],timingError='';delete opts._trafficExternal;Object.defineProperty(opts,'_trafficRaw',{value:raw,configurable:true});
      if(p.ok&&windows&&windows.enabled()){var arrivals=windows.arrivals(),ds=windows.config().destinations||[];timeline.forEach(function(t,i){var b=arrivals[i];if(b&&(t.arrive<b.start||t.arrive>b.end))timingError='Updated traffic misses an arrival window. Adjust your time windows.';var d=i&&ds[i-1];if(d&&d.leaveStart&&d.leaveEnd&&(t.depart<+new Date(d.leaveStart)||t.depart>+new Date(d.leaveEnd)))timingError='Updated traffic misses a departure window. Adjust your time windows.';if((opts.legDepartures||[])[i]!=null&&!TimeWindows.keepsDeparture(t.depart,(opts.legSlots||[])[i],opts.legDepartures[i],((previous.schedule||[])[i]||{}).depart))timingError='Updated traffic no longer reaches leg '+(i+1)+' before its chosen departure. Adjust your time windows.';});}
      var next=Object.assign({},previous,{opts:opts,plan:p,cands:opts.cands,topSel:-1,sweep:null,dsweep:null,schedule:timeline});
      if(automatic&&(!p.ok||timingError))throw Error(timingError||p.propulsionReason||'Recovered traffic needs different trip parameters.');
      if(!p.ok||timingError){if(timingError){p.ok=false;p.propulsionReason=timingError;}result=next;model=opts.model;recompute();step=timingError?ST_TIMING:ST_STOPS;trafficRefreshError=timingError||p.propulsionReason||'Updated traffic needs different trip parameters.';A.toast(trafficRefreshError);}
      else{
        var stops=trafficStops(p,opts).map(function(x){return {mi:x.d,min:x.seconds/60};}).concat(timeline.map(function(t,i){return i&&t.waitMinutes>0?{mi:t.from,min:t.waitMinutes}:null;}).filter(Boolean)),reading=await wxRoute('traffic review',opts.model,wxGet,{depart:depart,stops:stops,stateAt:window.Limits&&Limits.stateAt,counties:loadCounties,countyOf:function(f){return window.US_COUNTIES&&US_COUNTIES[f];}});if(!valid())return;
        var changed=RestPlan.changedHazards(prior,previous.opts.model,reading.hazards||[],opts.model),issues=TimeWindows.screeningIssues(reading),declined=false;
        if(windows&&windows.enabled()){var session=windows.current();timeline.forEach(function(t,i){session.rows.filter(function(r){return r.leg===i&&r.routeKey===t.routeKey&&t.depart>=r.depart&&t.depart<r.depart+TimeWindows.slotWidth(r);}).forEach(function(r){if(session.consent.decision(r)===false)declined=true;});});if(tooHotLegs(timeline,reading).length)declined=true;}
        var accepted=!issues.length&&!changed.length&&!declined;
        if(!valid())return;result=next;model=opts.model;recompute();
        if(accepted){if(windows&&windows.enabled())windows.acceptRest(timeline,reading);result.schedule=timeline.map(function(t){return Object.assign({},t,{reading:Object.assign({},reading,{temps:TimeWindows.legTemps(reading.temps,t.from,t.to),hazards:(reading.hazards||[]).filter(function(h){return h.toMi>=t.from&&h.fromMi<=t.to;}).map(function(h){return Object.assign({},h,{fromMi:Math.max(0,h.fromMi-t.from),toMi:Math.min(t.to-t.from,h.toMi-t.from)});})})});});compareReviewed=Date.now();compareReviewKey=compareSafetyKey();compareReviewProof={context:compareReviewContext(),routes:choiceLists().map(function(list,i){return [RouteChoices.key(i,list[hzSel(i)])];})};step=automatic?startStep:ST_DEPART;}
        else{result.trafficReviewPending=true;result.trafficReviewData={reading:reading,timeline:timeline,prior:prior,priorModel:previous.opts.model,declined:declined};compareReviewed=0;hzCache=new WeakMap();hzModels=new WeakMap();hzRiskAcks=new WeakMap();step=ST_HAZ;trafficRefreshError=issues.length?'Some updated hazard forecasts could not be checked. Review hazards before driving.':'Review changed hazards before driving.';}
      }
      compareCapture();A.save();var seed=restSeedRows(result);saveTrip({official:seed,google:[[]],kind:KIND()},[0]);LG.info('traffic','Departure traffic refresh finished',{ok:p.ok,passes:refreshed.passes,hazardReview:!!result.trafficReviewPending,milliseconds:Date.now()-started,stationDiscovery:false});
    }catch(e){if(valid()){model=oldModel;trafficRefreshError=String(e.message||e);LG.warn('traffic','Departure refresh failed; previous plan retained',{reason:trafficRefreshError});if(!automatic)A.toast('Traffic refresh failed. Your previous plan is retained.');}}
    finally{end();trafficRefreshing=false;if(route===owner&&activeKey()===car&&!$('trip').classList.contains('hidden'))renderStep();}
  }
  function bindDeparture() {
    if(hoursUI&&$('tdHours'))hoursUI.bind($('tdHours'),result);
    if(restUI&&restUI.bindItinerary)restUI.bindItinerary(document.querySelector('#tItinerary'),departureItineraryPoints);
    document.querySelectorAll('[data-depart-scope]').forEach(function(b){b.onclick=function(){departScope=b.dataset.departScope;renderStep();};});
    if($('tDepartLeg'))$('tDepartLeg').onchange=function(){departLeg=+$('tDepartLeg').value;renderStep();};
    if ($('tsReport')) $('tsReport').onclick = function (e) { e.preventDefault(); shareReport(e); };
    if ($('tShare')) $('tShare').onclick = shareTrip;
    if (truckUI) truckUI.mount($('tTruckHost'));
    if($('tChooseDirections')){$('tChooseDirections').onclick=function(){openMaps(true);};$('tChooseDirections').disabled=trafficRefreshing||!!(result&&result.trafficReviewPending);}
    if($('tRefreshTraffic'))$('tRefreshTraffic').onclick=refreshTraffic;
    var b = $('tOpen'); if (b) b.disabled = trafficRefreshing||!(result && result.plan.ok)||!!(result&&result.trafficReviewPending);
  }
  /**
   * The one place a trip goes to Google Maps: up to 9 stops opens in one tap. Over that, the legs slide up from the
   * button and you tap the one you're driving.
   */
  function openMaps(showStops) {
    var allowed=tollPolicyCheck(rawRoute);if(!allowed.ok){A.toast(allowed.reason);return;}
    var ex = result && result.plan.ok ? exports() : null; if (!ex) return;
    var one=!ex.one.tooMany&&showStops!==true;
    if (!one&&closeLegs()) return;
    carDirections(function(){ var now=result&&result.plan.ok?exports():null; if(!now||$('trip').classList.contains('hidden'))return; if(one)N.openUrl(now.one.url);else showLegs(now); });
  }
  /** Opens car directions, asking first when a trailer is hooked up (truckrouteui.js car). */
  function carDirections(go){if(truckUI)truckUI.car(go);else go();}
  function showLegs(ex) {
    var pg = $('trip'), box = document.createElement('div');
    box.className = 'legs-pop'; box.id = 'tLegs';
    box.innerHTML = '<div class="lp-h">Follow the leg links in order, or expand a part to navigate to its individual stops from your current location. Google Maps chooses the roads between stops; check them against your selected route.</div>' + ex.legs.map(function (x, i) {
      return (x.part===0?'<h3 class="lp-h">Leg '+(x.leg+1)+' · '+arrowHtml(legName(route,x.leg))+'</h3>':'')+'<button class="leg-link' + (opened[x.leg+':'+x.part] ? ' done' : '') + '" data-legurl="' + i + '" style="--i:' + (ex.legs.length - 1 - i) + '"><span class="leg-n">' + (x.part + 1) + '</span><span class="ll-t"><b>' + (x.parts>1?'Part '+(x.part+1)+' of '+x.parts+' · ':'')+arrowHtml(stopLine(x.from)+' → '+stopLine(x.to)) + '</b><small>' +
        Math.round(x.toMi - x.fromMi).toLocaleString() + ' mi · ' + (x.fuelStops ? x.fuelStops + ' fuel / charging stop' + (x.fuelStops === 1 ? '' : 's') : 'no fuel stops') + '</small>' +
        (x.part<x.parts-1?'<small>At this part’s last stop, open Part '+(x.part+2)+'.</small>':'')+'</span>'+
        '<svg viewBox="0 0 24 24"><path d="M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3zM19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2z"/></svg></button>'+directionsStopsHtml(x,i);
    }).join('');
    pg.appendChild(box); document.body.classList.add('legs-open');      // the "more below" arrow would sit on the links
    box.style.bottom = ($('tpNav').getBoundingClientRect().height + 6) + 'px';
    requestAnimationFrame(function () { box.classList.add('on'); });
    box.querySelectorAll('[data-legurl]').forEach(function (b) {
      b.onclick = function () { var x = ex.legs[+b.dataset.legurl]; opened[x.leg+':'+x.part] = true; b.classList.add('done'); N.openUrl(x.url); };
    });
    box.querySelectorAll('[data-stopurl]').forEach(function(b){b.onclick=function(){var k=b.dataset.stopurl.split(':').map(Number),target=ex.legs[k[0]].destinations[k[1]];N.openUrl(target.url);};});
    setTimeout(function () { document.addEventListener('pointerdown', outside, true); }, 0);
  }
  function directionsStopsHtml(x,index){return '<details class="leg-stop-details"><summary>Individual stops ('+x.destinations.length+')</summary><ol>'+x.destinations.map(function(p,j){var name=p.kind==='rest'?stopLine(p.stop):p.stop.short||p.stop.label||stopLine(p.stop),kind=p.kind==='rest'?'Rest stop':p.kind==='fuel'?(KIND()==='ev'?'Charging stop':'Fuel stop'):'Destination';return '<li'+(p.kind==='rest'?' class="leg-rest"':'')+'><button class="leg-stop-link" data-stopurl="'+index+':'+j+'"><span class="leg-n">'+(j+1)+'</span><span class="ll-t"><b>'+esc(name)+'</b><small>'+kind+' · from your current location</small></span>'+MAPS_ICON+'</button></li>';}).join('')+'</ol></details>';}
  var opened = {};
  function outside(e) { var box = $('tLegs'); if (!box || box.contains(e.target) || (e.target.closest && e.target.closest('#tOpen'))) return; closeLegs(); }
  function closeLegs() {
    var box = $('tLegs'); document.removeEventListener('pointerdown', outside, true);
    if (!box) return false;
    box.classList.remove('on'); setTimeout(function () { box.remove(); }, 200); document.body.classList.remove('legs-open');
    return true;
  }
  /** A price bubble on the route was tapped: open the fuel-stop list on that stop's tile (or the top-up). */
  function openStopTile(which) {
    if (!result || !result.plan.ok) return;
    if (step !== ST_STOPS) { closeLegs(); collectSafe(); step = ST_STOPS; renderStep(); }
    var r = result, k = which === 'T' ? -1 : +which - 1;
    r.stopsShut = false; r.openStops = {}; if (k >= 0) r.openStops[k] = true;
    renderResults();
    setTimeout(function () {
      var t = k >= 0 ? $('stop' + k) : document.querySelector('#tsResults .topbox');
      if (t) { t.scrollIntoView({ block: 'start', behavior: 'smooth' }); t.classList.add('pulse'); setTimeout(function () { t.classList.remove('pulse'); }, 1900); }
    }, 60);
  }
  /** Your bad-CITGO list (or a diesel own-risk choice) changed: plan again from the stations already found (no lookups). */
  function stationHidden(st){return !!(A.ignore&&A.ignore.has(st));}
  var hiddenResultMemo=new WeakMap();
  function hideIgnoredResult(r){if(!r||!A.ignore||!A.ignore.list().length)return;var list=A.ignore.list(),memo=hiddenResultMemo.get(r);if(memo&&memo.list===list&&memo.count===list.length&&memo.cands===r.cands&&memo.plan===r.plan&&memo.tops===r.tops&&memo.top===r.top&&memo.opts===(r.opts&&r.opts.cands))return;
    var changed=false,blocked=function(c){return c&&stationHidden(c.station);};
    if(r.cands){var kept=r.cands.filter(function(c){return !blocked(c);});if(kept.length!==r.cands.length){r.cands=kept;changed=true;}}
    if(r.opts&&r.opts.cands){var kept=r.opts.cands.filter(function(c){return !blocked(c);});if(kept.length!==r.opts.cands.length)r.opts.cands=kept;}
    if(r.tops){var kept=r.tops.filter(function(t){return !blocked(t.c);});if(kept.length!==r.tops.length){r.tops=kept;r.topSel=r.top?kept.findIndex(function(t){return t.c.id===r.top.c.id;}):-1;}}
    if(r.top&&blocked(r.top.c)){r.top=null;r.topSel=-1;}
    if(changed){r.sweep=null;r.dsweep=null;}
    if(r.plan&&r.plan.stops){if(r.plan.stops.some(function(s){return blocked(s.c);})){r.plan=Object.assign({},r.plan,{ok:false,stops:[],propulsionReason:'Station choices changed. Replan using the remaining stations.'});r.sweep=null;r.dsweep=null;}else r.plan.stops.forEach(function(s){if(changed)s.why='';if(s.alts)s.alts=s.alts.filter(function(a){return !blocked(a.c);});});}
    (r.routes||[]).forEach(function(x){if(x.res&&x.res!==r)hideIgnoredResult(x.res);});
    hiddenResultMemo.set(r,{list:list,count:list.length,cands:r.cands,plan:r.plan,tops:r.tops,top:r.top,opts:r.opts&&r.opts.cands});
  }
  function blChanged() {
    if (!result || !model) return;
    var shut = result.stopsShut;
    result = null;drawn={};layer.clearLayers();dots=[];stopTips=[];renderResults();
    findStops().then(function () { if (result && shut === false) { result.stopsShut = false; if (onPlan(step)) renderResults(); } });
  }
  /** Stop cards: tap a header to open/close it (in place), price breakdown, navigate. */
  function bindStops() {
    var el = tpBody(), r = result, p = r.plan;
    el.querySelectorAll('[data-open]').forEach(function (b) {
      b.onclick = function () {
        var k = +b.dataset.open; r.openStops = r.openStops || {}; r.openStops[k] = !r.openStops[k];
        $('stop' + k).outerHTML = stopCard(p.stops[k], k); bindStops();
      };
    });
    el.querySelectorAll('[data-nav]').forEach(function (b) {
      b.onclick = function () { var s = b.dataset.nav === 'top' ? r.top.c : p.stops[+b.dataset.nav].c; carDirections(function () { N.navigate(s.lat, s.lng, /^(wm|mu|demo)-/.test(s.station.id) ? '' : s.station.id, s.station.name); }); };
    });
    el.querySelectorAll('[data-citgo-fill]').forEach(function(b){b.onclick=async function(){
      // Actual redemption is deliberately separate from planning/navigation. Never silently mark
      // a future plan's month used; only today's eligible special can be confirmed here.
      var now=new Date(),kind=P.citgoBonus(S,now);if(kind==='none')return;
      var name=kind==='tuesday'?'Triple Tuesday':'Five Cent Friday',month=P.monthKey(now);
      var ok=await A.confirmDel({always:true,title:'Record actual CITGO fill-up?',body:'Confirm you actually filled up using '+name+' today. This marks '+month+' as used and replans saved station choices without any lookups. Planning alone never uses your reward. You can undo this in Settings.',action:'Record fill-up',goClass:'primary'});
      if(!ok)return;P.setCitgoRedeemed(S,kind,month,true);A.save();repriceRewards();
    };});
    if (A.bl) (p.stops || []).forEach(function (s, i) { if (r.openStops && r.openStops[i]) A.bl.bind(s.c.station, 'ts' + i); });
    el.querySelectorAll('[data-why]').forEach(function (b) {
      b.onclick = function () { var box = $('why' + b.dataset.why); box.classList.toggle('hidden'); };
    });
  }
  function agoText(ms) { var m = Math.round(ms / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 48 * 60 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; }

  // ---------- trip history ----------
  // Every planned trip is kept (route, Google's route options and the stations it found, with prices) so it can be
  // reopened later with no Google lookups at all. Same stops = same entry, replaced by the newer search.
  var HIST_MAX = 25, histSpare = 0;
  function histRemove(id) { A.KV.put('trips', 'index', histIndex().filter(function (x) { return x.id !== id; })); A.KV.put('trips', 'trip|' + id, null); }
  /** Back to the limit after a save with room to spare: the oldest goes, never `keep`. */
  function histTrim(keep) { var idx = histIndex(); while (idx.length > HIST_MAX) { var x = idx.slice(1).reverse().find(function (y) { return y.id !== keep; }); if (!x) return; histRemove(x.id); idx = histIndex(); } }
  function histIndex() { var o = A.KV.get('trips', 'index'); return (o && o.v) || []; }
  /** One route option, recognizable again later: its length, time and name. */
  function altSig(a) { return a ? Math.round((a.distanceMeters || 0) / 100) + '|' + Math.round(parseFloat(String(a.duration || '0')) / 60) + '|' + (a.description || '') : ''; }
  /** A saved trip to the same places (each within ~1/4 mile), avoiding the same things — whatever link it came from. */
  function similarTrip(r) {
    if (!r || r.stops.some(function (s) { return s.current || s.lat == null; })) return null;
    var idx = histIndex();
    for (var i = 0; i < idx.length; i++) {
      var o = A.KV.get('trips', 'trip|' + idx[i].id), v = o && o.v;
      if (!v || !v.route || !v.alts || !v.alts.length || !v.stations || v.route.stops.length !== r.stops.length) continue;
      if (!(v.route.legs || [{ alts: v.alts }]).every(function (L) { return !L || !L.alts || L.alts.every(roadsFit); })) continue;   // truck roads for another rig, or a car's
      var av = (v.trip && v.trip.avoid) || {};
      if (['tolls', 'highways', 'ferries'].some(function (k) { return !!av[k] !== !!S.trip.avoid[k]; })) continue;
      var same = v.route.stops.every(function (s, k) { var t = r.stops[k]; return !s.current && s.lat != null && !!s.ret === !!t.ret && !!s.rest===!!t.rest && P.haversineMi(s.lat, s.lng, t.lat, t.lng) <= 0.25; });
      if (same) return { id: idx[i].id, t: o.t, v: v };
    }
    return null;
  }
  function histId(r) {
    if (r.histId) return r.histId;
    var key = r.stops.map(function (st) { return st.current ? 'here' : (st.lat != null ? st.lat.toFixed(3) + ',' + st.lng.toFixed(3) : norm(st.address || st.label)); }).join('|') +
      '|' + ['tolls', 'highways', 'ferries'].filter(function (k) { return S.trip.avoid[k]; }).join(',');
    var h = 0; for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
    return r.histId='t'+(h>>>0).toString(36)+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
  }
  /** "North Little Rock → Dallas", or every stop for a trip with a few stops in between ("North Little Rock → Dallas → North Little Rock"). */
  function tripTitle(r) {
    var n = r.stops.filter(function(p){return !p.rest;}).map(stopName);
    return n.length <= 4 ? n.join(' → ') : n[0] + ' → … → ' + n[n.length - 1];
  }
  function stopName(st) { return st.current ? 'Your location' : (st.short || st.label || st.address || '?'); }
  /** The destination a minimum-fill rule stop drives to (trip.js stop.minFillRule.d = its route mile), by name. */
  function ruleDestName(rule) { var ends = model && model.legEnds || [], k = ends.findIndex(function (e) { return Math.abs(e - rule.d) < 0.05; }), st = route && route.stops && route.stops[k + 1]; return k >= 0 && st ? stopName(st) : ''; }
  var stationPositions=RoutePositions.create({get:function(k){var v=A.KV.get('trips',k);return v&&v.v;},put:function(k,v){A.KV.put('trips',k,v);}});
  function plannedSettings(id){var key=id==null?activeKey():id,car=planView(key)||Garage.car(),out={},entry=compareEntries.get(key);if((key===activeKey()?S.trip:entry&&entry.trip||{}).plannerMode==='basic')out.basicTripDefaults=car.basicTripDefaults;['walmartPlus','samsMode','cashbackPct','citgoTier','citgoUsed','citgoHistory','brands','blacklist','dieselRisk','staleHours','evPrice','evPriceAgeHours','evAllowUnknownPrices','trafficEnergy','googleTraffic','hereTraffic','limitLookup','hazardDecline','restSources','restRefreshDays'].forEach(function(k){out[k]=S[k];});out.grade=car.grade||gradeOf();out.planning=[car.planningPriority,car.autoTripPriority,car.autoTripEnabled,car.tollPreference,S.autoTripPriority];out.ignored=A.ignore?A.ignore.list():[];return out;}
  var savedStopsResults=new WeakSet(),stopsSnapshotPending=null,reviewCheckpoint=null;
  function approvedStopsRoads(choices){
    return JSON.stringify(RouteChoices.entries(choiceLists(),choiceSelections(),choices).map(function(row){
      return [row.key,RouteChoices.settings(row,choices,{bufferMi:tripBuf(),maxDetourMin:+S.trip.maxDetourMin})];
    }).sort(function(a,b){return a[0].localeCompare(b[0]);}));
  }
  function holdStopsCheckpoint(){
    if(restPending()||!result||!result.plan.ok||result.trafficReviewPending||!result.savedPlanAt&&!savedStopsResults.has(result))return;
    var choices=VehicleCompare.clone(S.trip.routeChoices||{});
    reviewCheckpoint={owner:route,result:result,at:result.savedPlanAt||Date.now(),identity:PlannedTrip.identity(plannedSession(),plannedSettings()),choices:choices,roads:approvedStopsRoads(choices)};
  }
  function resumeStopsCheckpoint(windowSession){
    var held=reviewCheckpoint;
    if(!held||held.owner!==route)return false;
    reviewCheckpoint=null;
    if(windowSession?held.result.approvedHours!==approvedWindowHours(windowSession):held.roads!==approvedStopsRoads(S.trip.routeChoices||{}))return false;
    var session=Object.assign(plannedSession(),{result:held.result,trip:Object.assign({},S.trip,{routeChoices:held.choices})});
    if(held.identity!==PlannedTrip.identity(session,plannedSettings()))return false;
    S.trip.routeChoices=held.choices;result=held.result;result.savedPlanAt=held.at;result.savedPlanIdentity=held.identity;model=result.opts.model;choiceComplete=true;
    LG.info('history','Stops checkpoint reused after unchanged hazard approval',{});return true;
  }
  function queueStopsSnapshot(){
    if(step!==ST_STOPS||busy||restPending()||!result||!result.plan.ok||result.savedPlanAt||savedStopsResults.has(result)||result===stopsSnapshotPending)return;
    var owner=route,plan=stopsSnapshotPending=result;
    afterPaint(function(){
      if(stopsSnapshotPending===plan)stopsSnapshotPending=null;
      if(route!==owner||result!==plan||busy||restPending()||savedStopsResults.has(plan))return;
      saveStopsPlan();
    });
  }
  /** Saves the trip with the plan showing now, with the station list it was planned from. */
  function saveStopsPlan(){
      var saved=replay&&replay.stations,raw=choicePool||saved&&{official:saved.official,google:(saved.google||[]).map(function(g){return g.list||[];}),kind:saved.kind};
      if(raw){
        var ks=choicePool?[altSel].concat(altCompareList()):(saved.google||[]).map(function(g){return g.k;});
        saveTrip(raw,ks,!choicePool&&saved);
      }
  }
  function captureRestClock(){
    var draft=restDraft;if(!restPending()||!draft||draft.owner!==route)return null;
    var opts=Object.assign({},draft.opts,{model:PlannedTrip.modelData(draft.opts.model)});
    ['cands','_plannerTiming','_plannerTraffic','propulsionContext'].forEach(function(k){delete opts[k];});
    var trip=Object.assign(VehicleCompare.clone(S.trip),{routeChoices:VehicleCompare.clone(S.trip.routeChoices||{})});
    if((trip.departNow||!trip.depart)&&Number.isFinite(opts.rewardDepartAt)){trip.departNow=false;trip.depart=new Date(opts.rewardDepartAt).toISOString();}
    var session=Object.assign(plannedSession(),{result:null,trip:trip});
    return {identity:PlannedTrip.identity(session,plannedSettings()),opts:opts,plan:draft.plan,choices:trip.routeChoices,trip:trip};
  }
  function restoreRestClock(saved,session){
    if(!saved||!session.route.restEditing||saved.identity!==PlannedTrip.identity(session,plannedSettings(session.id)))return null;
    try{return {model:PlannedTrip.model(saved.opts.model),opts:saved.opts,plan:saved.plan};}
    catch(e){LG.warn('history','Saved rest clock unavailable',{reason:e.message});return null;}
  }
  function plannedSession(){return {id:activeKey(),profile:VehicleCompare.profile(Garage.car()),kind:KIND(),speed:S.speed,trip:S.trip,route:route,rawRoute:rawRoute,result:result};}
  function savedPlanCurrent(){return !!(result&&result.plan&&result.plan.ok&&result.savedPlanAt&&!restRows().some(function(x){return !RestPlaces.vehicleCheck(x.rest.site,{commercialTruck:Garage.car().commercialTruck===true,overnight:x.rest.overnight}).ok||restUI&&restUI.closure&&x.rest.site&&restUI.closure(x.rest.site);})&&result.savedPlanIdentity===PlannedTrip.identity(plannedSession(),plannedSettings()));}
  function plannedRestore(saved,session){var car=S.cars.find(function(c){return c.id===String(session.id).split('#')[0];});if(session.kind==='ev'&&!ChargeCurve.selected(car))return null;if(session.route&&session.route.stops.some(function(p){return p.rest&&!RestPlaces.vehicleCheck(p.rest.site,{commercialTruck:(S.cars.find(function(c){return c.id===session.id;})||{}).commercialTruck===true,overnight:p.rest.overnight}).ok;}))return null;var restored=PlannedTrip.restore(saved,session,plannedSettings(session.id));if(saved&&!restored)LG.info('history','Saved plan dependencies changed',{changed:PlannedTrip.changed(saved,session,plannedSettings(session.id))});if(restored){var full=restored.model;if(full.speedRates){restored.model=T.restoreModel(full);if(full._lim)restored.model._lim=full._lim;}restored.result.savedPlanIdentity=saved.identity;restored.result.opts.rewardPriceAt=function(c,m,stops){if(c.est||!c.station||c.station.brand!=='citgo')return Object.assign({},c,{rewardMonth:P.monthKey(rewardArrival(m,c.d,stops))});var q=P.tripPrice(c.station,gradeOf(),S,new Date(),rewardArrival(m,c.d,stops));return q?Object.assign({},c,q):c;};Object.defineProperty(restored.result.opts,'_trafficRaw',{value:session.rawRoute||session.alts[session.altSel||0]});}return restored;}
  function saveTrip(raw, ks, savedInventory) {
    if (!route || !raw) return;
    var id = histId(route), now = Date.now();
    choiceOwnerSync();// one read of the saved record (it can be tens of MB: each read parses all of it on the page)
    var previousComparison=A.KV.get('trips','trip|'+id),prior=choiceSavedId===id&&previousComparison;
    var choices=rememberedChoices(prior&&prior.v&&prior.v.routeChoicesByVehicle);choiceSavedId=id;
    var google = (raw.google || []).map(function (list, i) { return { k: ks[i], sig: alts[ks[i]] ? altSig(alts[ks[i]]) : '', list: list }; });
    if(!savedInventory&&!raw.unsearched&&(raw.kind==='ev'||raw.kind==='h2')){
      var old=previousComparison&&previousComparison.v&&previousComparison.v.stations;
      // Raw provider results may contain whole states. Compact only at the
      // persistence boundary, keeping coverage for EVERY leg option, not just
      // the current mixed trip (which may be unable to reach those stations).
      var persistModels=route.legs?[].concat.apply([],route.legs.map(function(l){return l.alts.map(hzModel);})):alts.map(hzModel),persistCorridor=altCorridor(),nearSaved=new Map();
      function keepInventory(st){if(nearSaved.has(st.id))return nearSaved.get(st.id);var keep=persistModels.some(function(m){return T.project(m,{lat:st.lat,lng:st.lng}).offset<=persistCorridor;});nearSaved.set(st.id,keep);return keep;}
      google.forEach(function(g){g.list=mergeRouteStations((raw.official||[]).concat(g.list));g.geometry=alts[g.k]&&alts[g.k].polyline&&alts[g.k].polyline.encodedPolyline;g.coverage={scope:altInventoryScope(),corridor:altCorridor(),complete:!raw.incomplete&&!jobCancel};});
      if(old&&old.kind===raw.kind){
        google.forEach(function(g){var prior=(old.google||[]).find(function(x){return x.sig===g.sig&&(!x.geometry||x.geometry===g.geometry)&&(!x.coverage||x.coverage.scope===g.coverage.scope);});if(prior){g.list=mergeRouteStations((prior.list||[]).concat(g.list));if(prior.coverage&&prior.coverage.complete)g.coverage={scope:g.coverage.scope,corridor:Math.max(prior.coverage.corridor,g.coverage.complete?g.coverage.corridor:0),complete:true};}});
        (old.google||[]).forEach(function(g){if(!google.some(function(x){return x.sig===g.sig&&(!g.geometry||x.geometry===g.geometry)&&(!g.coverage||x.coverage.scope===g.coverage.scope);}))google.push(Object.assign({},g,{list:mergeRouteStations((old.official||[]).concat(g.list||[]))}));});
      }
      // Tariffs may be vehicle-specific. Keep each inventory with its own scope,
      // not in a global union that can replace another vehicle's Tesla-owner rate.
      google.forEach(function(g){g.list=g.list.filter(keepInventory);});
      raw=Object.assign({},raw,{official:[]});
    }
    var keepStop = function (st) { var o = Object.assign({}, st); delete o.choices; return o; };
    var planned=PlannedTrip.capture(plannedSession(),plannedSettings()),draftClock=captureRestClock();
    var record=function(planned,draftClock){return {
      planned:planned,draftClock:draftClock,speed:VehicleCompare.clone(S.speed),prefs:window.TripPrefs?tripPrefsNow():null,
      ownerVehicle:S.carId,route: { typed:!!route.typed,imported:!!route.imported,mode:route.mode,restRecords:route.restRecords,stops: route.stops.map(keepStop), restEditing:!!route.restEditing,restStartAdjustment:route.restStartAdjustment,priceOriginal:route.priceOriginal,priceRestReview:!!route.priceRestReview,avoid: route.avoid, avoidDetected: route.avoidDetected, routeIndex: route.routeIndex, mapsRoutes: route.mapsRoutes,
        legs: route.legs ? route.legs.map(function (L) { return { alts: L.alts, sel: L.sel }; }) : null },
      alts: alts, altSel: altSel, altSure: altSure,
      trip: planned?planned.trip:draftClock?draftClock.trip:Object.assign(VehicleCompare.clone(S.trip),{routeChoices:VehicleCompare.clone(S.trip.routeChoices||{})}),
      routeChoicesByVehicle:choices,
      comparison:previousComparison&&previousComparison.v&&previousComparison.v.comparison,
      stations: savedInventory || raw.unsearched && null || { official: raw.official || [], google: google, kind: raw.kind || 'gas' }, savedT: now
    };};
    var savedOK=A.KV.put('trips', 'trip|' + id, record(planned,draftClock));
    // Too big for the phone's bridge: keep the trip, drop only the completed-plan snapshot (it is rebuilt on open).
    if(!savedOK&&(planned||draftClock)&&A.KV.tooLarge){LG.warn('history','Saved trip without its completed plan: too large',{chars:A.KV.tooLarge.chars});savedOK=A.KV.put('trips', 'trip|' + id, record(null,null));}
    if(!savedOK){LG.error('history','Saved-trip record write failed',{routes:google.length,stations:google.reduce(function(n,g){return n+(g.list||[]).length;},0)});A.toast('This trip could not be saved. Your previous saved trip was kept.');throw Error('Saved-trip storage write failed');}
    if(planned)savedStopsResults.add(result);
    if(!savedInventory&&!raw.unsearched&&(routeFlow()||windows&&windows.enabled()||(replay&&replay.id===id)))replay={id:id,t:now,stations:{official:raw.official||[],google:google,kind:raw.kind||'gas'},alts:alts.slice(),partial:true};
    var idx = histIndex().filter(function (x) { return x.id !== id; });
    idx.unshift({ id: id, t: now, title: tripTitle(route), pts: route.stops.map(function(p){return {name:stopName(p),rest:!!p.rest};}),
      mi: Math.round(model.totalMi), via: alts[altSel] && alts[altSel].description || '', n: route.stops.filter(function(p){return !p.rest;}).length });
    idx.slice(HIST_MAX+histSpare).forEach(function (x) { A.KV.put('trips', 'trip|' + x.id, null); });
    if(!A.KV.put('trips', 'index', idx.slice(0, HIST_MAX+histSpare)))throw Error('Saved-trip index write failed');
    LG.info('history', 'Saved trip to history', idx[0].title);
  }
  function dayText(t) {
    var d = new Date(t), now = new Date(), days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
    var tm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return days === 0 ? 'Today ' + tm : days === 1 ? 'Yesterday ' + tm : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  /** Trip button: start a new trip or reopen a saved one (saved trips need no lookups). */
  function tripPicker() {
    var idx = histIndex(), cur = model && route;

    var bg = document.createElement('div'); bg.className = 'tpick-bg'; bg.id = 'tripPick';
    bg.innerHTML = '<div class="tpick" role="dialog" aria-label="Plan a trip"><div class="tpick-h">Plan a trip</div>' +
      '<button class="tpick-new" id="tripModeBasic"><span><b>Basic</b><small>Pick a route and plan your stops</small></span></button>' +
      '<button class="tpick-new" data-trip-advanced id="'+(idx.length||cur?'tpNew':'tripModeAdvanced')+'"><span><b>Advanced</b><small>Full route, timing and stop controls</small></span></button>' +
      (cur ? '<button class="tpick-new cont" id="tpCont"><span class="plus">↺</span><span><b>Continue</b>' + miniList(route.stops.map(function(p){return {name:stopName(p),rest:!!p.rest};})) + '</span></button>' : '') +
      (idx.length ? '<div class="tpick-sub">Recent trips <span>no lookups</span></div><div class="tpick-list">' + idx.map(function (x) {
        return '<div class="hist-row"><button class="hist-open" data-hist="' + x.id + '">' + miniList(histPts(x)) + '<small>' + x.mi + ' mi' +
          (x.via ? ' · via ' + esc(x.via) : '') + (x.n > 2 ? ' · ' + (x.n - 2) + ' stop' + (x.n > 3 ? 's' : '') : '') + ' · ' + dayText(x.t) + '</small></button>' +
          '<button class="hist-del" data-hdel="' + x.id + '" aria-label="Remove from history">✕</button></div>';
      }).join('') + '</div>' : '') + '</div>';
    document.body.appendChild(bg);
    requestAnimationFrame(function () { bg.classList.add('on'); });
    var close = function () { bg.classList.remove('on'); setTimeout(function () { bg.remove(); }, 200); };
    bg.onclick = function (e) { if (e.target === bg) close(); };
    // a planning mode, then (with more than one template) which template it starts from
    var start=function(mode){if(jobBlocks())return;pickTemplate().then(function(id){if(id==null||jobBlocks())return;closePicker();newTrip(null,mode,id);});};
    $('tripModeBasic').onclick = function () { start('basic'); };
    bg.querySelector('[data-trip-advanced]').onclick = function () { start('advanced'); };
    if ($('tpCont')) $('tpCont').onclick = function () { closePicker(); openTrip(); };
    bg.querySelectorAll('[data-hist]').forEach(function (b) { b.onclick = function () { close(); openSaved(b.dataset.hist); }; });
    bg.querySelectorAll('[data-hdel]').forEach(function (b) {
      b.onclick = function () {
        var id = b.dataset.hdel, x = histIndex().filter(function (y) { return y.id === id; })[0];
        A.confirmDel({ title: 'Remove this trip?', body: x ? esc(x.title || '') : '', action: 'Remove' }).then(function (ok) {
          if (!ok) return;
          histRemove(id);
          var row = b.closest('.hist-row'); if (row) row.remove();
        });
      };
    });
  }
  /** A trip's places as a small numbered list. */
  function miniList(names) {
    var number=0,flags=names.map(function(n){return !!(n&&typeof n==='object'&&n.rest);});return '<ol class="nlist sm">'+names.map(function(n,i){var rest=flags[i],name=typeof n==='object'?n.name:n;return '<li'+(rest?' class="route-rest"':'')+'><span class="nn">'+(rest?TripStops.restTag(flags,i):++number)+'</span><div class="nl-a">'+esc(name)+'</div></li>';}).join('')+'</ol>';
  }
  function histPts(x) {
    if (x.pts && x.pts.length && x.pts.every(function(p){return p&&typeof p==='object'&&typeof p.rest==='boolean';})) return x.pts;
    var o = A.KV.get('trips', 'trip|' + x.id), v = o && o.v;   // saved before the list kept them
    if (v && v.route && v.route.stops) return v.route.stops.map(function(p){return {name:stopName(p),rest:!!p.rest};});
    return x.pts&&x.pts.length?x.pts:String(x.title || '').split(' → ');
  }
  function closePicker() { var bg = $('tripPick'); if (!bg) return false; bg.remove(); return true; }
  /** A fresh trip: keep the car and your settings, forget the route. */
  /** Another trip (new, saved or shared from Maps) while a search runs would pull its route away from under it. */
  function jobBlocks() { if(priceReplanning)return true;if(trafficRefreshing){A.toast('Wait for traffic refresh to finish.');return true;}if(schedulePlanning){A.toast('Finish or cancel flexible-time planning first.');return true;}if(compareCalculating){A.toast('Wait for the vehicle recalculation to finish.');return true;}if (!busy || loadingTrip) return false; A.toast('Finish or cancel the station search first (the bar at the top).'); return true; }
  /** Which template a new trip starts from: the default at once when it's your only one, else a popup with a dropdown
   *  (the default first). Resolves the template's id, or null for Cancel. */
  function pickTemplate(){
    if(!window.TripPrefs)return Promise.resolve(undefined);
    var l=TripPrefs.templates(S);if(l.length<2)return Promise.resolve(S.tripTemplateId);
    return tplAsk({title:'Which template?',text:'This trip starts with the template\u2019s settings and vehicle. You can still change them as you plan.',pick:true,go:'Start'}).then(function(r){return r?r.id:null;});
  }
  /** The templates' small dialog: a dropdown of your templates (pick, default first, newOption adds "New template…") and/or
   *  a name field (name: its starting text; shown for "New template…" too). Resolves {id, name} or null (Cancel). */
  function tplAsk(o){
    return new Promise(function(resolve){
      var old=$('tplAsk');if(old)old.remove();
      var l=o.pick?TripPrefs.templates(S).slice().sort(function(a,b){return (b.id===S.tripTemplateId)-(a.id===S.tripTemplateId);}):[];
      var opts=l.map(function(t){return '<option value="'+esc(t.id)+'">'+esc(t.name)+(t.id===S.tripTemplateId?' (default)':'')+'</option>';}).join('')+(o.newOption?'<option value="">New template\u2026</option>':'');
      var bg=document.createElement('div');bg.className='cfm-bg';bg.id='tplAsk';
      bg.innerHTML='<div class="cfm tpl-ask" role="alertdialog" aria-modal="true" aria-labelledby="tplAskT"><div class="cfm-t" id="tplAskT">'+esc(o.title)+'</div><div class="cfm-b">'+(o.text?'<p>'+esc(o.text)+'</p>':'')+
        (o.pick?'<label class="field col"><span class="lbl">Template</span><select id="tplAskSel">'+opts+'</select></label>':'')+
        '<label class="field col'+(o.pick&&!(o.newOption&&!l.length)?' hidden':'')+'" id="tplAskNameF"><span class="lbl">Template name</span><input type="text" id="tplAskName" maxlength="'+TripPrefs.NAME_MAX+'" autocomplete="off" value="'+esc(o.name||'')+'"></label>'+
        '</div><div class="cfm-btns"><button class="btn tonal" id="tplAskNo">Cancel</button><button class="btn primary" id="tplAskYes">'+esc(o.go||'OK')+'</button></div></div>';
      document.body.appendChild(bg);requestAnimationFrame(function(){bg.classList.add('on');});
      var sel=$('tplAskSel'),nameF=$('tplAskNameF'),name=$('tplAskName');
      var named=function(){return !sel||!sel.value;};
      var sync=function(){if(sel)nameF.classList.toggle('hidden',!named());};
      if(sel)sel.onchange=sync;sync();
      var done=function(v){window.__cfmClose=null;bg.classList.remove('on');setTimeout(function(){bg.remove();},160);resolve(v);};
      window.__cfmClose=function(){done(null);};
      bg.onclick=function(e){if(e.target===bg)done(null);};
      $('tplAskNo').onclick=function(){done(null);};
      $('tplAskYes').onclick=function(){var n=name.value.replace(/\s+/g,' ').trim();if(named()&&!n){name.classList.add('need');name.focus();return;}done({id:sel&&sel.value||null,name:n});};
      name.onkeydown=function(e){if(e.key==='Enter')$('tplAskYes').click();};
      (sel||name).focus();
    });
  }
  function newTrip(link,mode,templateId) {
    if (jobBlocks()) return;
    keepTripPrefs();
    compareReset();
    holdDefaults();
    if(window.TripPrefs){   // a new trip starts from the template you picked, else your default, with its vehicle (prefsFor)
      TripPrefs.apply(S,TripPrefs.prefsFor(S,templateId));LG.info('trip','Trip started from a template',{templates:S.tripTemplates.length,default:!templateId||templateId===S.tripTemplateId,ownVehicle:TripPrefs.own(S,TripPrefs.template(S,templateId||S.tripTemplateId))});
    }
    resetChoices();adjustError='';evRecovery=null;
    resetAdjust();
    route = null; model = null; rawRoute = null; result = null; replay = null; parsing = null; alts = []; altSel = 0; altSure = false;
    routeBounds = null; userMoved = false; layer.clearLayers(); drawn = {}; resetSteps(); opened = {};
    S.trip.plannerMode=mode==='basic'?'basic':'advanced';
    if(S.trip.windowPlan)S.trip.windowPlan=window.WindowPlanning?WindowPlanning.carry(S.trip.windowPlan):null;S.trip.legDepartures=null;   // another trip's dates
    delete S.trip.hazardExclusions;delete S.trip.allowPast;   // a hypothetical trip's past times stay with that trip
    if(basicMode()){
      S.trip.src='typed';S.trip.windowPlan=null;S.trip.legDepartures=null;S.trip.departNow=true;
      S.trip.altCompare=false;S.trip.restRoutes=false;S.trip.backAuto=true;S.trip.evDestinations=null;
      S.trip.fuel=null;S.trip.milesLeft='';
    }
    S.trip.link = link || ''; S.trip.from = ''; S.trip.to = ''; S.trip.via = []; S.trip.returnTrip = false; S.trip.arrivals = null; delete S.trip.returnTo;delete S.trip.propulsionRoads;delete S.trip.propulsionOffset;delete S.trip.batteryStart; delete S.trip.truckRoads; delete S.trip.truckDetours; delete S.trip.hoursLeft; truckFail = null; truckAt = null; if (link) S.trip.src = 'link';
    if (link) autoRoute = true;   // a link shared from Google Maps: its routes come by themselves
    A.save();
    openTrip(Garage.need && Garage.need() ? ST_GARAGE : link ? ST_ROUTE : ST_GARAGE);
  }
  async function openSaved(id) {
    comparePersistNow();   // a draft waiting to be written goes in before the record is read
    if (jobBlocks()) return;
    if (busy) return;
    keepTripPrefs();
    resetAdjust();
    var o = A.KV.get('trips', 'trip|' + id), v = o && o.v;
    if (!v || !v.alts || !v.alts.length) { LG.error('history','Saved trip record missing or unreadable',{id:id,indexPresent:histIndex().some(function(x){return x.id===id;})});toastMsg('Saved route data is missing or damaged. Recreate this trip; its history entry alone cannot restore the route.'); return; }
    compareReset();savedRestBrowsing=false;savedAdjustments=false;
    holdDefaults();if(window.TripPrefs){TripPrefs.apply(S,savedPrefs(v));LG.info('history','Trip preferences',{own:!!(v.prefs&&v.prefs.version),car:S.carId});}
    (v.comparison||[]).forEach(function(s){if(carOf(s.id)){var car=carOf(s.id),restored=plannedRestore(s.planned,Object.assign({},s,{profile:VehicleCompare.profile(car)}));s.needsReview=true;s.reviewedAt=0;s.result=restored&&restored.result;s.model=restored&&restored.model;if(restored)s.trip=restored.trip;else{s.trip.routeChoices={};s.trip.depart='';s.trip.departNow=false;s.trip.backAt='';}compareEntries.set(s.id,s);}});
    var rootSaved=v;var draft=compareEntries.get(S.carId);
    if(draft&&(v.ownerVehicle===S.carId||!v.ownerVehicle&&v.route.stops.some(function(p){return p.rest;}))&&(v.savedT||o.t)>(draft.savedAt||0)){
      draft.planned=v.planned;draft.speed=VehicleCompare.clone(v.speed||draft.speed);draft.route=VehicleCompare.clone(v.route);draft.alts=VehicleCompare.clone(v.alts);draft.altSel=v.altSel;draft.altSure=v.altSure;draft.trip=Object.assign({},draft.trip,VehicleCompare.clone(v.trip));['windowPlan','legDepartures','evDestinations','restScreen','restRoutes','priceReroute'].forEach(function(k){draft.trip[k]=VehicleCompare.clone(v.trip[k]);});draft.replay={id:id,t:v.savedT||o.t,stations:VehicleCompare.clone(v.stations),alts:VehicleCompare.clone(v.alts)};
      LG.info('history','Latest saved route replaced an older vehicle snapshot',{rests:v.route.stops.filter(function(p){return p.rest;}).length});
    }
    if(draft){
      var sharedForDraft=VehicleCompare.sharedReplay(rootSaved,S.carId,draft.kind||KIND());
      S.trip=Object.assign({},S.trip,VehicleCompare.clone(draft.trip));Object.defineProperty(S.trip,'routeChoices',{value:{},writable:true,configurable:true,enumerable:false});S.speed=VehicleCompare.clone(draft.speed);
      v=Object.assign({},v,{route:draft.route,alts:draft.alts,altSel:draft.altSel,altSure:draft.altSure,trip:draft.trip,stations:sharedForDraft&&sharedForDraft.stations||{official:[],google:[],kind:draft.kind},savedT:sharedForDraft&&sharedForDraft.t||v.savedT});
    }else if(compareEntries.size){S.trip.fuel=null;S.trip.milesLeft='';v=Object.assign({},v,{trip:Object.assign({},v.trip,{fuel:null,milesLeft:'',evDestinations:null})});}
    var checkpoint=rootSaved.ownerVehicle===S.carId?rootSaved.planned:draft&&draft.planned,checkpointChoices=checkpoint&&checkpoint.trip&&checkpoint.trip.routeChoices||rootSaved.ownerVehicle===S.carId&&rootSaved.draftClock&&rootSaved.draftClock.choices;if(checkpointChoices&&!v.trip.routeChoices)v=Object.assign({},v,{trip:Object.assign({},v.trip,{routeChoices:checkpointChoices})});
    var savedContext={id:S.carId,profile:VehicleCompare.profile(Garage.car()),kind:KIND(),speed:draft&&draft.speed||rootSaved.speed||S.speed,trip:v.trip,route:v.route,alts:v.alts,altSel:v.altSel||0};var restoredPlan=plannedRestore(rootSaved.ownerVehicle===S.carId?rootSaved.planned:draft&&draft.planned,savedContext)||plannedRestore(draft&&draft.planned,savedContext),restoredClock=rootSaved.ownerVehicle===S.carId&&restoreRestClock(rootSaved.draftClock,savedContext);if(restoredPlan){S.trip=Object.assign({},S.trip,restoredPlan.trip);S.speed=VehicleCompare.clone(savedContext.speed);}else if(restoredClock){S.trip=Object.assign({},S.trip,VehicleCompare.clone(v.trip));S.speed=VehicleCompare.clone(savedContext.speed);}else{S.trip.depart='';S.trip.departNow=false;S.trip.backAt='';}
    S.trip.restForecastExtensive=v.trip.restForecastExtensive===true;
    if(!restoredPlan){S.trip.batteryStart=VehicleCompare.clone(v.trip.batteryStart);S.trip.propulsionOffset=v.trip.propulsionOffset;S.trip.propulsionRoads=VehicleCompare.clone(v.trip.propulsionRoads);
    Object.assign(S.trip, { src: v.trip.link ? 'link' : 'typed', link: v.trip.link || '', from: v.trip.from || '', to: v.trip.to || '', via: (v.trip.via || []).slice(), avoid: Object.assign({ tolls: false, highways: false, ferries: false }, v.trip.avoid) });
    S.trip.plannerMode=v.trip.plannerMode==='basic'?'basic':'advanced';S.trip.hazardExclusions=VehicleCompare.clone(v.trip.hazardExclusions);S.trip.trafficDateShiftPending=VehicleCompare.clone(v.trip.trafficDateShiftPending);S.trip.restRoutes=v.trip.restRoutes===true;S.trip.priceReroute=v.trip.priceReroute!==false;S.trip.restScreen=v.trip.restScreen||null;S.trip.windowPlan=v.trip.windowPlan||null;S.trip.legDepartures=v.trip.legDepartures||null;S.trip.trafficForecast=v.trip.trafficForecast===true;S.trip.trafficPreset=v.trip.trafficPreset||'auto';S.trip.trafficJourney=v.trip.trafficJourney||null;S.trip.evChargers=v.trip.evChargers||null;if(v.trip.evNetworksOff)S.trip.evNetworksOff=v.trip.evNetworksOff;S.trip.evDestinations=v.trip.evDestinations||null;S.trip.arrive=v.trip.arrive||'buffer';S.trip.arriveSet=!!v.trip.arrive;S.trip.arrivals=VehicleCompare.clone(v.trip.arrivals)||null;if(v.trip.fullLegs!=null)S.trip.fullLegs=v.trip.fullLegs===true;if(v.trip.fullEnd!=null)S.trip.fullEnd=v.trip.fullEnd===true;resetChoices(id);S.trip.altCompare=!!v.trip.altCompare;S.trip.altMinSave=v.trip.altMinSave==null?5:v.trip.altMinSave;}
    routeReview=null;choiceComplete=false;choicePool=null;
    if (!hasFuel() && (v.trip.fuel || v.trip.milesLeft)) { S.trip.fuel = v.trip.fuel || { mode: 'miles', miles: String(v.trip.milesLeft) }; syncMilesLeft(); }
    delete S.trip.leaveFrom;   // 0.0.620 - 0.0.679 kept where you left from here: not used, the question is asked again
    route = Object.assign({},v.route,{histId:id}); alts = v.alts; rememberReturn(route);
    A.save();
    var index=histIndex(),entry=index.find(function(x){return x.id===id;});if(entry){var points=route.stops.map(function(p){return {name:stopName(p),rest:!!p.rest};});if(JSON.stringify(entry.pts)!==JSON.stringify(points)){entry.pts=points;entry.n=route.stops.filter(function(p){return !p.rest;}).length;entry.title=tripTitle(route);A.KV.put('trips','index',index);}}
    if(!restoredPlan)S.trip.returnTrip=route.stops.some(function(x){return x.ret;}); altSel = Math.min(v.altSel || 0, alts.length - 1); altSure = !!v.altSure;
    rawRoute = alts[altSel]; result = null; parsing = null; truckFail = null; truckAt = null;
    if (v.trip.truckRoads === 'car') S.trip.truckRoads = 'car'; else delete S.trip.truckRoads; S.trip.truckDetours = VehicleCompare.clone(v.trip.truckDetours);
    route.oldRoads = !rawRoute.truck && !roadsFit(rawRoute);   // planned on car roads before: shown as it was, and planned again only on truck roads
    if(route.legs)route.legs.forEach(function(l,i){l.key=legKey(route,i);});
    if (legsMode() && trimRestLegs(route)) { rebuildAlts(); rawRoute = alts[0]; }
    replay = v.stations ? { id: id, t: v.savedT || o.t, stations: v.stations, alts: v.alts } : null;   // none: a new trip not searched yet
    resetSteps(); routeBounds = null; userMoved = false; layer.clearLayers(); drawn = {};
    // starts at the Garage (which car this time?); the route and the stops are ready behind it
    model = null; loadingTrip = true; busy = true;
    openTrip(ST_GARAGE);
    await paint();
    try { model = restoredPlan?restoredPlan.model:restoredClock?restoredClock.model:buildModel(rawRoute, carModel());result=restoredPlan&&restoredPlan.result||null;if(topUpDefault(S.trip)&&result&&result.plan&&!(result.topSel>=0)){result.topMi=S.trip.topUpMi;result.tops=result.plan.ok&&!result.plan.lite&&fullEndOn()?T.topUps(Object.assign({},result.opts,{cands:result.plan.cands||result.cands}),result.plan,result.topMi).slice(0,4):[];}if(!restoredPlan&&!restoredClock)ensureLimits(model); }
    catch (e) { loadingTrip = false; busy = false; jumpTo = 0; mapLoaded(); renderStep(); toastMsg('That saved trip couldn\'t be read.'); LG.error('history', String(e)); return; }
    loadingTrip = false; busy = false;
    LG.info('history', 'Opened saved trip', { id: id, saved: new Date(o.t).toISOString(), miles: Math.round(model.totalMi) });
    if(restoredPlan){modelStale=false;clearTimeout(staleT);Object.defineProperty(S.trip,'routeChoices',{value:VehicleCompare.clone(restoredPlan.trip.routeChoices||{}),writable:true,configurable:true,enumerable:false});choiceComplete=true;compareOwner=S.carId;step=ST_STOPS;LG.info('history','Completed saved plan restored without analysis',{at:new Date(result.savedPlanAt).toISOString(),candidates:result.cands.length});}else if(restoredClock){var opts=Object.assign({},restoredClock.opts,{model:model});restDraft={owner:route,opts:opts,plan:restoredClock.plan,schedule:T.scheduleTimeline(opts,restoredClock.plan)};S.trip.routeChoices=VehicleCompare.clone(v.trip.routeChoices||{});modelStale=false;clearTimeout(staleT);choiceComplete=true;compareOwner=S.carId;step=ST_STOPS;LG.info('history','Rest selection checkpoint restored',{rests:restRows().length});}renderStep();
    var mine = route;
    tollFreeForSaved().then(function (changed) {
      if (!changed || route !== mine) return;
      if (step === ST_ROUTE) keepScroll(function () { renderInfo(); }); else if (step === ST_HAZ) renderHz(); else hereTolls();
    }).catch(function (e) { LG.warn('route', 'Toll-free routes not found', { error: e.message || String(e) }); });
    if(!restoredPlan&&!restoredClock)await restoreChoices();
    if (jumpTo) { var j = jumpTo; jumpTo = 0; advance(j); }
    if (route === mine) askLeaving();
  }
  function priceText(v) { return '$' + P.fmt3(v); }
  function keepScroll(f) { var el = tpBody(); if (!el) return f(); var y = el.scrollTop; f(); el.scrollTop = y; }
  function topUpBox() {
    var r = result, last = r.plan.stops[r.plan.stops.length - 1];
    var h = '<div class="topbox"><div class="tb-h">Top up near ' + esc(route.stops[route.stops.length - 1].label) + '?</div>' +
      '<div class="tb-row">Stations within <input type="number" id="tsTopMi" step="0.1" min="0" inputmode="decimal" value="' + r.topMi.toFixed(1) + '"> mi of the destination</div>';
    if (!r.tops.length) {
      h += '<div class="lead small keep">No priced station that close' + (last ? ' after your last stop' : '') + '. Try a bigger distance.</div></div>';
      return h;
    }
    r.tops.forEach(function (t, k) {
      var br = P.brand(t.c.station.brand), on = r.topSel === k;
      h += '<div class="top-opt' + (on ? ' on' : '') + '">' + A.logoHtml(t.c.station.brand) + '<div class="mid"><b>' + esc(P.displayName(t.c.station)) + '</b> · ' + priceText(t.c.price) +
        (last ? ' <span class="' + (t.extraPerGal > 0 ? 'bad' : 'good') + '">(' + (t.extraPerGal >= 0 ? '+' : '−') + '$' + P.fmt3(Math.abs(t.extraPerGal)) + '/gal vs. stop ' + r.plan.stops.length + ')</span>' : '') +
        '<div class="sub">' + t.toDestMi.toFixed(1) + ' mi from the destination · +' + t.buyGal.toFixed(1) + ' gal for ' + money(t.cost) + ' → arrive with ~' + Math.round(t.endMi) + ' mi</div></div>' +
        '<button data-top="' + k + '">' + (on ? 'Added ✓' : 'Add') + '</button></div>';
    });
    if (r.top) h += '<div class="s-act"><button data-nav="top">Navigate to the top-up</button></div>';
    if(r.top&&r.top.c.citgo&&P.citgoBonus(S,new Date())!=='none')h+='<div class="s-act"><button data-citgo-fill="top">Record actual CITGO fill-up…</button></div>';
    return h + '</div>';
  }
  function stopCard(s, i) {if(stationHidden(s.c.station))return '';
    var c = s.c, st = c.station, br = P.brand(st.brand), open = !!(result.openStops && result.openStops[i]);
    var det = c.detourMi < 0.15 ? 'on the route' : '+' + c.detourMi.toFixed(1) + ' mi detour';
    var h = '<div class="stop' + (open ? ' open' : '') + '" id="stop' + i + '"><button class="s-top" data-open="' + i + '" aria-expanded="' + open + '"><span class="num">' + (i + 1) + '</span>' + A.badgeHtml(st.brand) +
      '<span class="mid"><span class="nm">' + esc(P.displayName(st)) + '</span><span class="sub">Mile ' + Math.round(c.d) + ' · ' + (KIND() === 'ev' ? 'add ' : 'buy ') + s.buyGal.toFixed(1) + ' ' + UN() + ' · ~' + Math.max(1, Math.round(T.serviceMinutes(s,result.opts.fuelKind))) + ' min '+(KIND()==='ev'?'charging':'refueling') + (c.detourMi < 0.15 ? '' : ' · +' + c.detourMi.toFixed(1) + ' mi off') + '</span>' + scoutTag(st) + '</span>' +
      '<span class="pr"><span class="f">' + priceHtml(c.price) + '</span>' + (c.calc.stale ? '<span class="o stale">stale</span>' : '') + (c.est ? '<span class="o est-tag">est.</span>' : '') + '</span><span class="chev"></span></button>';
    if (!open) return h + '</div>';
    h += '<div class="s-body"><div class="s-buy"><b>' + money(s.cost) + '</b> for ' + s.buyGal.toFixed(1) + ' ' + UN() + (s.propulsion&&s.propulsion.billedKWh!=null?' stored · ~'+s.propulsion.billedKWh.toFixed(1)+' kWh billed':'') + (KIND() === 'ev' ? ' (to '+Math.max(0,Math.min(100,Math.round(s.departGal/Garage.tank()*100)))+'%)' : S.trip.fillUp || s.departGal >= Garage.tank() - 0.05 ? ' (fill up)' : '') +
      ' · <b>~' + Math.max(1, Math.round(T.serviceMinutes(s,result.opts.fuelKind))) + ' min '+(KIND()==='ev'?'charging':'refueling')+'</b>'+(c.kw?' at ~'+Math.round(KIND()==='ev'&&T.serviceMinutes(s,result.opts.fuelKind)>0?s.buyGal*60/T.serviceMinutes(s,result.opts.fuelKind):c.kw)+' kW average':'') + ' · ' + det + (c.detourMi >= 0.15 ? ' / +' + Math.max(1, Math.round(c.detourMin)) + ' min' : '') +
      ' · arrive with ~' + Math.round(s.arriveMi) + ' mi left · ' + fmtDur(s.etaSec) + ' in</div>';
    if(result.opts&&result.opts.preferChains&&window.Restrooms)h+='<div class="lead small keep rr-note">'+(result.opts.preferChains[c.chain]?'Picked for good restrooms ('+esc(Restrooms.name(c.chain))+').':T.preferFree(result.opts,c)?'Close to the start or a destination, where you have a restroom, so Gasket picked this one by price.':'None of your good-restroom brands is within your max extra time here, so Gasket picked this one by price.')+'</div>';
    if (s.minFillRule && window.MinFill) h += '<div class="lead small keep mf-note">' + esc(MinFill.stopNote(s.minFillRule, ruleDestName(s.minFillRule))) + '</div>';   // let through by "Let my other fill rules override this"
    if (s.why) h += '<div class="why-not"><b>Why not the cheaper one?</b> ' + esc(s.why) + '</div>';
    if(c.citgo){var redemption=s.citgoRedemption;
      h+='<div class="lead small keep">'+(redemption?(redemption.kind==='tuesday'?'Triple Tuesday':'Five Cent Friday')+' · '+esc(redemption.month):'Everyday Club CITGO reward')+' '+A.qBtn('Monthly specials apply to the first planned eligible purchase, once per month. Later CITGO stops use everyday rewards. Club rewards cover up to 30 gallons; the price shown is the purchase average above that amount. Arrival dates include estimated fuel-stop time and use your phone’s timezone. Verify the reward in Club CITGO. Planning does not record a real fill-up.')+'</div>';
    }
    if (s.alts.length) {
      h += '<div class="alts">' + s.alts.map(function (a) {
        var ab = P.brand(a.c.station.brand);
        return '<div>' + A.logoHtml(a.c.station.brand) + esc(P.displayName(a.c.station)) + ' · mile ' + Math.round(a.c.d) + ' · ' + priceText(a.c.price) +
          (a.c.detourMi < 0.15 ? '' : ' · ' + a.c.detourMi.toFixed(1) + ' mi off') + ' <b class="' + (a.extra > 0 ? 'bad' : 'good') + '">' + (a.extra >= 0 ? '+' : '') + money(a.extra) + '</b></div>';
      }).join('') + '</div>';
    }
    h += '<div class="why hidden" id="why' + i + '">' + c.calc.steps.map(function (x) {
      return '<div class="ln"><span>' + esc(x.label) + '</span><span>' + (x.kind === 'base' ? priceText(x.amount) : x.kind === 'none' ? 'not counted' : x.amount === 0 ? 'included' : '−$' + P.fmt3(-x.amount)) + '</span></div>'; }).join('') +
      '<div class="ln tot"><span>You pay per ' + { gal: 'gallon', kWh: 'kWh', kg: 'kg' }[UN()] + '</span><span>' + priceText(c.price) + '</span></div>' +
      (st.network || st.dc || st.pricing || st.hours || st.source ? '<div class="af-info">' + [st.network, st.dc ? st.dc + ' fast port' + (st.dc === 1 ? '' : 's') + ' · ' + (st.kwEst ? '~' : '') + st.kw + ' kW' + (st.kwEst ? ' (typical for the network)' : '') : '', st.plugs && st.plugs.length && window.AltFuel ? st.plugs.map(AltFuel.plugName).join(', ') : '', st.pricing ? 'Published price information: ' + st.pricing : '', st.hours, [st.source,st.provider,st.license].filter(Boolean).join(' · '), (st.alternateSources||[]).map(function(p){return [p.source,p.provider,p.license].filter(Boolean).join(' · ');}).join('; ')].filter(Boolean).map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('') + '</div>' : '') + '</div>';
    h += '<div class="s-act"><button data-why="' + i + '">Price breakdown</button><button data-nav="' + i + '">Navigate</button></div>';
    if(c.citgo&&P.citgoBonus(S,new Date())!=='none')h+='<div class="s-act"><button data-citgo-fill="'+i+'">Record actual CITGO fill-up…</button></div>';
    if (A.bl) h += A.bl.buttons(st, 'ts' + i, result.grade);
    h += '</div></div>';
    return h;
  }


  var dotsRenderer = null, dots = [];
  // MapVisuals sizes all fuel dots and route strokes throughout zoom gestures/animations.
  map.on('zoomend', tierDots);
  /** The other stations' dots on the trip map: zoomed out only the cheapest few percent (P.mapTier), every one at zoom 12. */
  function tierDots() {
    var t = P.mapTier(dots.map(function (d) { return d._tier; }), map.getZoom());
    dots.forEach(function (d) { var on = !dotsHidden && t.ids.has(d._tier.id); if (on && !layer.hasLayer(d)) layer.addLayer(d); else if (!on && layer.hasLayer(d)) layer.removeLayer(d); });
  }
  var drawn = {}, stopTips = [], routeLL = null, selLL = null, pinT = 0, leaderLayer = L.layerGroup();
  /** Price bubbles placed like the route labels on the small maps: off the route (and the highlighted road), off each other, and out from under the panel and the top bar. */
  function placePins() {
    if (!stopTips.length || !map.hasLayer(layer)) return;
    var lines = [{ pts: routeLL || [] }];
    if (selLL) { lines.push({ pts: selLL }); lines.push({ pts: selLL }); }   // the highlighted road counts double
    var sz = map.getSize(), cover = sheetCover();
    // only what's actually on screen up top (the lookup counter, the settings button, the phone's status bar) —
    // not the whole width of the bar, so bubbles can use the space between them
    var st = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--st')) || 0;
    var tops = Labels.rectsOf(map, Array.prototype.filter.call(document.querySelectorAll('.top .bar > *, #btnArea, #status'), function (e) { return getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden'; }), 6);
    if (!layer.hasLayer(leaderLayer)) layer.addLayer(leaderLayer);
    placeLabels(map, stopTips, -1, lines, [{ x: 0, y: sz.y - cover, w: sz.x, h: cover }, { x: 0, y: 0, w: sz.x, h: st + 4 }].concat(tops),
      { leaders: leaderLayer, leaderPane: 'tleaders' });
  }
  function placePinsSoon() { clearTimeout(pinT); pinT = setTimeout(placePins, 30); }
  // the bubbles keep out from under the panel: placed again whenever it changes size (drag, speed by road, …)
  if (window.ResizeObserver) { var roT = 0; new ResizeObserver(function () { clearTimeout(roT); roT = setTimeout(placePinsSoon, 120); }).observe($('trip')); }
  map.on('zoomend moveend', placePinsSoon);
  function drawRoute() {hideIgnoredResult(result);
    var r0 = result, key = { model: model, result: r0, plan: r0 && r0.plan, top: r0 && r0.top, cands: r0 && r0.cands, dep: step === ST_DEPART };
    if (map.hasLayer(layer) && Object.keys(key).every(function (x) { return drawn[x] === key[x]; })) return;
    drawn = key;
    layer.clearLayers();
    if (!map.hasLayer(layer)) layer.addTo(map);
    // long routes have 100,000+ points: draw one about every 1/20 mile (plenty at any zoom you'd use on a trip)
    var ll = [], lastD = -1;
    model.pts.forEach(function (p, i) { if (model.cum[i] - lastD >= 0.05 || i === model.pts.length - 1) { ll.push([p.lat, p.lng]); lastD = model.cum[i]; } });
    L.polyline(ll, { color: '#ffffff', weight: 9, opacity: 0.9, interactive: false }).addTo(layer);
    L.polyline(ll, { color: '#1a73e8', weight: 5, opacity: 0.95, interactive: false }).addTo(layer);
    var mk = function (p, cls, html) { return L.marker([p.lat, p.lng], { icon: L.divIcon({ className: 'pin', html: '<div class="' + cls + '">' + html + '</div>', iconSize: null }), keyboard: false }); };
    mk(model.pts[0], 'tend', 'A').addTo(layer);
    mk(model.pts[model.pts.length - 1], 'tend', 'B').addTo(layer);
    if (result) {
      var chosen = {};
      if (result.plan.ok) result.plan.stops.forEach(function (s, i) { chosen[s.c.id] = i + 1; });
      // hundreds of stations on a long trip: drawn on one canvas, in a layer above the route line (like the pins)
      if (!map.getPane('tdots')) { var pn = map.createPane('tdots'); pn.style.zIndex = 590; }
      var cv = A.dotsRenderer;
      var ring = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#ffffff';
      dots = [];
      // one dot per station (a round trip passes each twice: the cheaper of its two), the cheapest few when zoomed out (tierDots)
      var seenSt = new Map(), stopSt = new Set();
      result.cands.forEach(function (c) { if (chosen[c.id]) stopSt.add(c.station.id); });
      result.cands.forEach(function (c) {
        if (stationHidden(c.station)||chosen[c.id] || step === ST_DEPART || stopSt.has(c.station.id)) return;           // Departure: only your stops (the rest is noise by then)
        var was = seenSt.get(c.station.id); if (was && !(Number.isFinite(c.price) && (was.price == null || c.price < was.price))) return;
        if (was) { dots.splice(dots.indexOf(was.dot), 1); }
        var dot = L.circleMarker([c.lat, c.lng], { renderer: cv, pane: 'tdots', radius: 6, color: ring, weight: 2, fillColor: P.brand(c.station.brand).color, fillOpacity: 1 });
        dot._tier = { id: c.station.id, price: Number.isFinite(c.price) ? c.price : null };
        seenSt.set(c.station.id, { dot: dot, price: dot._tier.price });
        dots.push(dot);
        dot
          .bindPopup('<b>' + esc(P.displayName(c.station)) + '</b><br>' + priceText(c.price) + ' · mile ' + Math.round(c.d) +
            (c.detourMi >= 0.15 ? ' · ' + c.detourMi.toFixed(1) + ' mi detour' : ''));
      });
      tierDots();
      if (result.top) chosen[result.top.c.id] = 'T';
      // the chosen stops: a dot on the station and a price bubble beside it that moves out of the way of the roads
      stopTips = [];
      // one bubble per station: a station you stop at twice (going and coming back) shows both numbers, "3, 6"
      var groups = [], byStation = {};
      (result.plan.ok?result.plan.stops.map(function(s){return s.c;}):[]).concat(result.top?[result.top.c]:[]).forEach(function (c) {
        if (!chosen[c.id]||stationHidden(c.station)) return;
        var key = c.station.id, g = byStation[key];
        if (!g) { g = byStation[key] = { c: c, nums: [], prices: [] }; groups.push(g); }
        g.nums.push(chosen[c.id]); g.prices.push(c.price);
      });
      groups.forEach(function (g) {
        var c = g.c;
        g.nums.sort(function (a, b) { return (a === 'T' ? 99 : a) - (b === 'T' ? 99 : b); });
        var label = g.nums.join(', '), lo = Math.min.apply(null, g.prices), hi = Math.max.apply(null, g.prices);
        L.circleMarker([c.lat, c.lng], { pane: 'tdots', renderer: cv, radius: 5, color: '#ffffff', weight: 2, fillColor: '#18a957', fillOpacity: 1, interactive: false }).addTo(layer);
        var pv = priceHtml(lo) + (hi - lo > 0.0005 ? '–' + priceHtml(hi) : '');
        var full = '<span class="b">' + label + '</span>' + A.logoHtml(c.station.brand) + '<span class="pv">' + pv + '</span>', small = '<span class="b">' + label + '</span>';
        var tip = L.tooltip({ permanent: true, direction: 'top', offset: [0, -9], className: 'stopbub', interactive: true, opacity: 1, pane: 'tooltipPane' })
          .setLatLng([c.lat, c.lng]).setContent(full);
        layer.addLayer(tip);
        (function (which) {
          var te = tip.getElement(); if (!te) return;
          L.DomEvent.disableClickPropagation(te);
          te.addEventListener('click', function () { openStopTile(which); });
        })(g.nums[0]);
        (function (tip, full, small) {
          var cur = false;
          stopTips.push({ k: stopTips.length, cands: [L.latLng(c.lat, c.lng)], tip: tip, color: '#18a957',
            compact: function (on) { if (on === cur) return; cur = on; tip.setContent(on ? small : full); var te = tip.getElement(); if (te) te.classList.toggle('mini', on); } });
        })(tip, full, small);
      });
    }
    routeLL = ll;
    placePinsSoon();
    var nb = L.latLngBounds(ll);
    if (!routeBounds || !routeBounds.equals(nb)) { routeBounds = nb; userMoved = false; }   // a new route: frame it again
    fitBtn();
  }

  // ---------- keep the whole route in view above the sheet ----------
  // The map frames the route in the part of the screen the sheet doesn't cover, and re-frames it when the sheet grows
  // or shrinks — until you pan or zoom yourself; then a button brings the route back.
  var routeBounds = null, userMoved = false, fitting = false;
  var FIT_ICON = '<svg viewBox="0 0 24 24"><path d="M5 15H3v4a2 2 0 0 0 2 2h4v-2H5v-4zM5 5h4V3H5a2 2 0 0 0-2 2v4h2V5zm14-2h-4v2h4v4h2V5a2 2 0 0 0-2-2zm0 16h-4v2h4a2 2 0 0 0 2-2v-4h-2v4zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/></svg>';
  /** How much of the screen the panel covers — its target height, not mid-animation (so framing is right straight away). */
  function sheetCover() {
    var el = $('trip'); if (!el || el.classList.contains('hidden')) return 0;
    if (el.classList.contains('full')) return innerHeight;
    var v = el.style.getPropertyValue('--panel-h').trim(), px = /vh$/.test(v) ? parseFloat(v) * innerHeight / 100 : parseFloat(v);
    if (el.classList.contains('tall')) px = 0.75 * innerHeight;
    return px > 0 ? Math.min(px, innerHeight) : el.getBoundingClientRect().height;
  }
  function fitRoute(animate) {
    if (!routeBounds || !document.body.classList.contains('trip-on')) return;
    fitting = true;
    // 0.0.636: below whatever covers the top right now (the API request counter grows to two or three lines)
    map.fitBounds(routeBounds, Object.assign(A.fitPadding({ side: 24, gap: 18, bottom: sheetCover() }), { animate: animate !== false, maxZoom: 15 }));
    setTimeout(function () { fitting = false; }, animate === false ? 50 : 450);
  }
  function fitBtn() {
    var b = $('btnFit');
    if (!b) {
      b = document.createElement('button'); b.id = 'btnFit'; b.className = 'fab-fit hidden'; b.setAttribute('aria-label', 'Show the whole route');
      b.innerHTML = FIT_ICON + '<span>Route</span>';
      document.body.appendChild(b);
      b.onclick = function () { userMoved = false; fitBtn(); fitRoute(true); };
    }
    var on = userMoved && routeBounds && (ord(step) >= ST_ADJ || step === ST_HAZ) && document.body.classList.contains('trip-on') && !$('trip').classList.contains('hidden');
    b.classList.toggle('hidden', !on);
    if (on) b.style.bottom = (sheetCover() + 12) + 'px';
  }
  map.on('dragstart', function () { if (!fitting) { userMoved = true; fitBtn(); } });
  map.on('zoomstart', function () { if (!fitting && routeBounds && document.body.classList.contains('trip-on')) { userMoved = true; fitBtn(); } });
  // 0.0.636: the API request counter (or anything else on top) changing size after the fit fits the route again,
  // unless you've moved the map yourself
  (function () {
    if (!window.ResizeObserver) return;
    var t = 0, last = '', ro = new ResizeObserver(function () {
      var top = document.querySelector('.top'), h = top ? Math.round(top.getBoundingClientRect().height) + ':' + ($('apiCount') ? $('apiCount').offsetHeight : 0) : '';
      if (h === last) return; last = h;
      clearTimeout(t); t = setTimeout(function () { if (!userMoved && routeBounds && document.body.classList.contains('trip-on')) fitRoute(false); }, 120);
    });
    ['apiCount', 'wmCheck'].forEach(function (id) { if ($(id)) ro.observe($(id)); });
    var top = document.querySelector('.top'); if (top) ro.observe(top);
  })();
  /**
   * The panel is as tall as you drag it. The one exception: with "Speed by road" open and on screen, it grows to at
   * least ~75% so the chart and the sliders fit together (and drops back to your height when you close it).
   */
  function sheetSize() {
    var el = $('trip'), sp = $('tsSpeed'), body = tpBody(); if (!el || el.classList.contains('hidden') || !body) return;
    var tall = false;
    // the per-road sliders are a submenu: open = in it (everything else on Adjustments steps aside)
    if (sp && sp.classList.contains('exp') && step === ST_ADJ) tall = true;
    else sizedInMode = false;
    inMode = tall; if (sizedInMode) tall = false;   // you dragged the panel while adjusting: your height wins until you leave
    backMode();
    if (el.classList.contains('tall') === tall) return;
    el.classList.toggle('tall', tall);
    backMode();
    setTimeout(function () { if (!userMoved) fitRoute(true); fitBtn(); placePinsSoon(); }, 260);
  }
  /** Adjusting speed by road (the panel at 75%): Back becomes an arrow that leaves that mode; then it's Back again. */
  // ---------- adjusting speed by road: a submenu ----------
  // While the per-road sliders are open and on screen, the panel sits at 75%, the step tabs make way (the chart moves
  // up beside the ✕), and the bottom buttons become Discard (back to the speeds you had when you came in) and
  // Save and continue.
  var inMode = false, sizedInMode = false, modeSnap = null;
  function speedMode() { return step === ST_ADJ && inMode && !$('trip').classList.contains('hidden'); }
  function snapSpeeds() {
    var st = result && result.speedState || {};
    return { offsets: JSON.parse(JSON.stringify(st.offsets || {})), all: st.all, bufMi: result ? result.bufMi : null };
  }
  var dotsHidden = false;
  /** Next on Stops adds the 10-hour stops and breaks still missing from the trip. */
  function hoursNext(){return step===ST_STOPS&&!restPending()&&!!hoursUI&&hoursUI.wants(result);}
  function backMode() {
    if(queueWorking||step===ST_COMPARE&&queueEngine&&queueEngine.state().jobs.length>1)return;
    if(step===ST_HAZ&&routeReview){var b=$('tBack'),n=$('tNext');if(b)b.textContent='No';if(n){n.classList.remove('busy');n.textContent='Yes';}return;}
    var on = speedMode(), pg = $('trip');
    // adjusting speed by road: only the route, its stretches and your stops on the map (the other stations are noise there)
    if (on !== dotsHidden) { dotsHidden = on; tierDots(); }
    if (on && !modeSnap) modeSnap = snapSpeeds();
    if (!on && !inMode) modeSnap = null;
    if (pg) pg.classList.toggle('submode', on);
    var b = $('tBack'), n = $('tNext');
    if (tmpl) return;   // the template's Cancel / Save template labels (navRender) stay
    if (b && b._sub !== on) { b._sub = on; b.textContent = on ? 'Discard adjustments' : 'Back'; b.classList.toggle('discard', on); }
    if (n && !n.classList.contains('busy') && n._sub !== on) { n._sub = on; n.textContent = on ? 'Save adjustments' : 'Next'; }
    if(n&&!on&&step===ST_COMPARE&&restPending())n.textContent='Set rest departure times';
    if (n && !on && step === ST_STOPS && restPending()) n.textContent = restTimingAction();
    if (n && !on && hoursNext()) n.textContent = 'Add driving-hours stops';
  }
  /** Save and continue: keep the speeds and close the per-road sliders. */
  function leaveSpeedMode() {
    var t = $('lgTog'); if (t && $('tsSpeed') && $('tsSpeed').classList.contains('exp')) { t.click(); }
    modeSnap = null; sheetSize(); backMode();
  }
  /** Discard: back to the speeds (and buffer) you had when you opened the per-road sliders. */
  async function discardSpeedMode() {
    if(!await A.confirmDiscard())return;
    var snap = modeSnap, r = result;
    if (snap && r) {
      var st = r.speedState = r.speedState || {};
      var changed = JSON.stringify(st.offsets || {}) !== JSON.stringify(snap.offsets) || st.all !== snap.all || r.bufMi !== snap.bufMi;
      st.offsets = snap.offsets; st.all = snap.all;
      if (changed) {
        LG.info('speed', 'Speed changes discarded');
        S.speed.view = S.speed.view || {}; S.speed.view.open = false; A.save();
        modeSnap = null; replan(snap.bufMi); sheetSize(); backMode(); return;
      }
    }
    leaveSpeedMode();
  }
  function panelDrag(pg) {
    var vh = function () { return window.innerHeight; };
    pg.style.setProperty('--panel-h', '75vh');
    // drag from the handle, or from the step tabs under it (a drag there moves the panel; a tap still picks the tab)
    var y0 = 0, start = 0, dragging = false, pending = false, src = null, pid = 0, ate = false;
    var down = function (e) {
      if (pg.classList.contains('full') || e.button > 0) return;
      var b = e.target.closest('button');
      if (b && !b.closest('.tp-grab') && !b.closest('#tpSteps')) return;      // the ✕ is just a button
      pending = true; dragging = false; y0 = e.clientY; start = pg.getBoundingClientRect().height; src = e.currentTarget; pid = e.pointerId;
      // follow the finger anywhere until it lifts (it soon leaves the handle)
      document.addEventListener('pointermove', move, true); document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', up, true);
    };
    var begin = function () {
      dragging = true; pg.classList.add('dragging'); pg.classList.remove('tall');
    };
    var move = function (e) {
      if (!pending) return;
      if (!dragging) { if (Math.abs(e.clientY - y0) < 8) return; begin(); }
      var h = Math.max(vh() * 0.2, Math.min(vh() * 0.94, start + (y0 - e.clientY)));
      pg.style.setProperty('--panel-h', h + 'px');
      e.preventDefault();
    };
    var up = function () {
      document.removeEventListener('pointermove', move, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true);
      pending = false;
      if (!dragging) return; dragging = false; pg.classList.remove('dragging');
      ate = true; setTimeout(function () { ate = false; }, 350);   // the tap that ends a drag doesn't also pick a tab
      var f = pg.getBoundingClientRect().height / vh();
      pg.style.setProperty('--panel-h', (f * 100) + 'vh');
      sheetSize(); if (inMode) { sizedInMode = true; sheetSize(); }   // dragged while adjusting speeds: your height wins
      if (!userMoved) fitRoute(true); fitBtn();
    };
    pg.addEventListener('click', function (e) { if (ate && e.target.closest('#tpSteps')) { e.stopPropagation(); e.preventDefault(); ate = false; } }, true);
    [$('tpGrab'), pg.querySelector('.tp-head')].forEach(function (h) {
      h.addEventListener('pointerdown', down);
    });
    $('tpBody').addEventListener('scroll', sheetSize, { passive: true });
    $('tpBody').addEventListener('scroll', roadSelSoon, { passive: true });
  }

  // ---------- speed by road: a selector that shows the road on the map ----------
  // While "Speed by road" is open, a green band sits just under the pinned chart and filters. Scroll the roads through
  // it: the stretch mostly inside the band is drawn in green on the map and the map frames it (with room around it).
  var selLayer = L.layerGroup(), selKey = null, selT = 0, selRaf = 0;
  function roadSelSoon() { if (!selRaf) selRaf = requestAnimationFrame(function () { selRaf = 0; roadSel(); }); }
  function roadSel() {
    var pg = $('trip'), sp = $('tsSpeed'), band = $('spdSel');
    var on = sp && sp.classList.contains('exp') && step === ST_ADJ && !pg.classList.contains('hidden') && sp.offsetParent;
    var tools = on && sp.querySelector('.adj-tools'), legs = on ? sp.querySelectorAll('.leg[data-mi]') : [];
    if (!on || !tools || !legs.length) { if (band) band.classList.add('hidden'); clearSel(); return; }
    if (!band) { band = document.createElement('div'); band.id = 'spdSel'; band.className = 'spd-sel'; pg.appendChild(band); }
    var pr = pg.getBoundingClientRect(), br = tpBody().getBoundingClientRect(), tr = tools.getBoundingClientRect();
    var top = Math.max(tr.bottom, br.top), H = 60;
    var last = legs[legs.length - 1].getBoundingClientRect(), first = sp.querySelector('.road-g').getBoundingClientRect();
    var vis = top + H < br.bottom && last.bottom > top && first.top < top + H;
    band.classList.toggle('hidden', !vis);
    band.style.top = (top - pr.top) + 'px'; band.style.height = H + 'px';
    if (!vis) { clearSel(); return; }
    var best = null, bestO = 0;
    legs.forEach(function (e) {
      var r = e.getBoundingClientRect(), o = Math.min(r.bottom, top + H) - Math.max(r.top, top);
      if (o > bestO) { bestO = o; best = e; }
    });
    sp.querySelectorAll('.leg.insel').forEach(function (e) { if (e !== best) e.classList.remove('insel'); });
    if (!best) { clearSel(); return; }
    best.classList.add('insel');
    var key = best.dataset.mi;
    if (key === selKey) return;
    selKey = key;
    clearTimeout(selT);
    selT = setTimeout(function () { showStretch(key); }, 140);
  }
  /** Draw miles a–b of the route in green and frame them above the panel, with more room than the Route button gives. */
  function showStretch(key) {
    if (!model || selKey !== key) return;
    var ab = key.split(',').map(Number), a = ab[0], b = ab[1], ll = [], lastD = -1;
    var step0 = Math.max(0.05, (b - a) / 800);
    for (var i = 0; i < model.pts.length; i++) {
      var d = model.cum[i]; if (d < a) continue; if (d > b) break;
      if (d - lastD >= step0) { ll.push([model.pts[i].lat, model.pts[i].lng]); lastD = d; }
    }
    if (ll.length < 2) return;
    selLayer.clearLayers(); if (!map.hasLayer(selLayer)) selLayer.addTo(map);
    selLL = ll;
    L.polyline(ll, { color: '#ffffff', weight: 13, opacity: 0.95, interactive: false }).addTo(selLayer);
    L.polyline(ll, { color: '#18a957', weight: 8, opacity: 1, interactive: false }).addTo(selLayer);
    fitting = true;
    map.flyToBounds(L.latLngBounds(ll), Object.assign(A.fitPadding({ side: 70, gap: 40, bottom: sheetCover(), bottomGap: 70 }), { maxZoom: 13, duration: 0.45 }));
    setTimeout(function () { fitting = false; }, 650);
  }
  function clearSel() {
    clearTimeout(selT);
    var had = selKey != null || selLayer.getLayers().length;
    selKey = null; selLayer.clearLayers(); selLL = null;
    var sp = $('tsSpeed'); if (sp) sp.querySelectorAll('.leg.insel').forEach(function (e) { e.classList.remove('insel'); });
    if (had && onPlan(step) && !userMoved) fitRoute(true);
  }

  // ---------- open / close ----------
  // The ✕ closes the planner; the trip stays in history (it was saved when its stations were found) and can be
  // continued from the Trip button until a new one is started.
  function closePage() { show($('trip'), false); }
  /** A trip opened, started or closed: Adjustments starts fresh (not inside speed by road, scrolled to the top). */
  function resetAdjust() {
    if (S.speed && S.speed.view && S.speed.view.open) { S.speed.view.open = false; A.save(); }
    inMode = false; sizedInMode = false; modeSnap = null;
    var pg = $('trip'); if (pg) pg.classList.remove('submode', 'tall');
  }
  function closeTrip() {
    if(tmpl){closeTemplate(false);return;}   // ✕ / Back on the template: nothing saved
    if(trafficRecoveryPending){clearTimeout(trafficRecoveryPending.timer);trafficRecoveryPending=null;}
    if(queueWorking){queueCancel();return;}
    if(autoPlanning)autoPlanning.cancelled=true;if(schedulePlanning)schedulePlanning.cancelled=true;
    collectSafe();compareCapture();if(window.VehicleCompareUI)VehicleCompareUI.dispose();
    hzRiskAcks=new WeakMap();
    closePage();mapLoaded();
    resetAdjust();
    if(window.Planner&&Planner.releaseIdle)Planner.releaseIdle();
    closeLegs(); clearSel(); if ($('spdSel')) $('spdSel').classList.add('hidden'); collectSafe(); closePage(); closeQ(); mapLoaded();
    layer.clearLayers(); drawn = {}; if (map.hasLayer(layer)) map.removeLayer(layer);
    stopRecommendations();clearRecommendationMaps();
    keepTripPrefs();if(busy&&bgJob)releaseAfterJob=true;else releaseDefaults();   // outside a trip: your defaults again (after a background search)
    document.body.classList.remove('trip-on', 'trip-full'); A.save(); routeBounds = null; fitBtn(); hzSync(); requestAnimationFrame(function(){setTimeout(function(){if($('trip').classList.contains('hidden'))A.render();},0);});
    if (A.jobDraw && A.job && A.job()) A.jobDraw();
  }
  function endTrip() { closeTrip(); }
  function closeQ() { if (window.__closeQ) window.__closeQ(); }
  window.__tripBack = function () {
    if(queueWorking||step===ST_COMPARE&&queueEngine&&queueEngine.state().jobs.length>1){queueCancel();return true;}
    if (closePicker()) return true;
    if (closeLegs()) return true;
    if (!$('trip').classList.contains('hidden')) {
      if(step===ST_HAZ&&routeReview){reviewBack();return true;}
      if (speedMode()) { leaveSpeedMode(); return true; }
      var previous=prevStep(step);while(rank(previous)>rank(ST_ADVISORY)&&jobLocked(previous))previous=prevStep(previous);
      if (step > 1 && !jobLocked(previous)) leaveAsk(function () { collectSafe(); step=previous; renderStep(); });
      else leaveAsk(closeTrip);     // the step before is closed while a search runs: Back leaves the trip instead
      return true;
    }
    return false;
  };
  $('btnTrip').onclick = function () { tripPicker(); };

  // Google Maps -> Share directions -> Gasket
  window.onSharedText = function (text) {
    closePicker(); newTrip(text);
  };
  if (window.__pendingShare) { var t0 = window.__pendingShare; window.__pendingShare = null; window.onSharedText(t0); }
  // A .gasket file opened from Files / Messages / email (MainActivity.readSharedFile): what's in it, then open it on yes.
  window.onSharedFile = async function (name, b64) {
    var f;
    try { f = await TripFile.read(TripFile.fromBase64(b64)); }
    catch (e) { LG.warn('share', 'Shared file not opened', { name: String(name || ''), reason: e.message }); A.toast(e.message || 'That file isn\'t a Gasket trip.'); return; }
    var st = f.trip.stops, nm = function (s) { return s.current ? 'Your location' : s.short || s.label || T.shortLabel(s.address || '') || 'Stop'; };
    var mid = st.slice(1, -1).filter(function (s) { return !s.rest; }).length, rests = st.filter(function (s) { return s.rest; }).length;
    var when = Date.parse(f.manifest.created), body = '<p><b>' + esc(nm(st[0])) + ' → ' + esc(nm(st[st.length - 1])) + '</b></p><p class="lead small keep">' +
      [mid ? mid + ' stop' + (mid === 1 ? '' : 's') + ' along the way' : '', rests ? rests + ' rest stop' + (rests === 1 ? '' : 's') : '', Number.isFinite(when) ? 'shared ' + new Date(when).toLocaleDateString() : ''].filter(Boolean).join(' · ') +
      '</p><p class="lead small keep">Gasket plans it again with today\'s prices and your car.</p>';
    var ok = await A.confirmDel({ always: true, title: 'Open this shared trip?', body: body, action: 'Open trip', no: 'Cancel', goClass: 'primary' });
    LG.info('share', 'Shared trip file', { opened: !!ok, stops: st.length, version: f.manifest.version });
    if (ok) { closePicker(); newTrip(tripBlock(f.trip)); }
  };
  if (window.__pendingFile) { var f0 = window.__pendingFile; window.__pendingFile = null; window.onSharedFile(f0[0], f0[1]); }

  // the car's recalls and VIN check run in the background soon after the app starts (NHTSA, never Google), so Advisory is ready
  setTimeout(function () { if (window.Advisory) Advisory.init(call); }, 4000);
  // Vehicle plans own all mutable planner state. Only raw provider caches are shared.
  function compareReset(){queueAutoFor=null;if(!queueWorking){queueEngine=null;queueViewCar=null;}compareEntries.clear();fixedHazardReviews.clear();if(windows)windows.clear();compareOwner=null;planKey=null;compareReviewed=0;compareReviewKey=null;compareReviewProof=null;compareJourney=null;compareView={sort:'cost',scope:'trip',leg:0,open:{}};if(window.VehicleCompareUI)VehicleCompareUI.dispose();}
  // 0.0.497: a review covers the trip you set up, not the departures the planner then picks for its added rests. A rest's
  // planned leave time (and the time window generated from it) changed after the review, so Compare asked for the review
  // again forever. Rest times you set yourself go through the rest hazard check, which records its own review.
  function reviewTimingKey(r,trip){
    var stops=r&&r.stops||[],rests=stops.map(function(p){return !!p.rest;}),r2=Object.assign({},r,{stops:stops.map(function(p){return p.rest?Object.assign({},p,{rest:Object.assign({},p.rest,{leaveAt:null,pendingTiming:null,samples:null,timingRefresh:null})}):p;})}),t=trip;
    if(trip.windowPlan&&Array.isArray(trip.windowPlan.destinations)&&rests.some(Boolean)){t=Object.assign({},trip,{windowPlan:Object.assign({},trip.windowPlan,{destinations:trip.windowPlan.destinations.map(function(d,i){return rests[i+1]?null:d;})})});}
    return compareTimingKey(r2,t);
  }
  function compareReviewContext(s){
    return s?VehicleCompare.key([VehicleCompare.profile(carOf(s.id)),reviewTimingKey(s.route,s.trip)]):VehicleCompare.key([VehicleCompare.profile(Garage.car()),reviewTimingKey(route,S.trip)]);
  }
  function fixedHazardReview(s){
    var review=fixedHazardReviews.get(baseId(s.id));
    if(!review||review.proof.context!==compareReviewContext(s))return null;
    var legs=s.route&&s.route.legs,split=multiLeg(s.route)&&legs&&legs.length&&legs.every(function(l){return l.alts;});
    var lists=split?legs.map(function(l){return l.alts;}):[s.alts||[]],sel=split?legs.map(function(l){return l.sel||0;}):[s.altSel||0],answers=s.trip.routeChoices||{};
    if(s.trip.altCompare&&RouteChoices.pending(lists,sel,answers).length)return null;
    return lists.every(function(list,i){
      return list[sel[i]]&&list.every(function(a,k){
        var key=RouteChoices.key(i,a);
        return k!==sel[i]&&!(s.trip.altCompare&&answers[key]&&answers[key].consider)|| (review.proof.routes[i]||[]).includes(key);
      });
    })?review:null;
  }
  function compareSafetyKey(){return VehicleCompare.key([compareReviewContext(),choiceLists().map(function(l,i){return altSig(l[hzSel(i)]);})]);}
  function compareSettingsKey(){return VehicleCompare.key(['walmartPlus','samsMode','cashbackPct','citgoTier','citgoUsed','citgoHistory','brands','blacklist','dieselRisk','staleHours','evPrice','evPriceAgeHours','evAllowUnknownPrices','trafficEnergy','googleTraffic','hereTraffic','homeKwhPrice'].map(function(k){return S[k];}));}
  function compareLocked(){return !!(priceReplanning||trafficRefreshing||schedulePlanning||queueWorking||busy||routing||choicePlanning||hzRiskBusy||compareEditing||compareCalculating);}
  function queueNotify(action,text,car){var payload={title:action==='finish'?'Vehicle comparisons updated':'Gasket trip planning',text:text,car:car||'',trip:route&&route.histId||''};return window.TripNotify?TripNotify.send(action,payload):Promise.resolve({unavailable:true});}
  function queueReviewStep(s,c){
    if(!c||!Garage.ok(c))return ST_GARAGE;
    if(Tires.airDue(c)||Climate.ackDue())return ST_ADVISORY;
    if(!s)return ST_PARAMS;
    if(!sessionRoads(s))return ST_ROUTE;
    if((s.route&&s.route.stops||[]).some(function(p){return p.rest&&(!RestPlaces.hasPermission(p.rest,c.id,VehicleCompare.profile(c))||p.rest.leaveAt<Date.now()&&!pastTrip());}))return ST_PARAMS;
    var kd=Garage.kind(c),f=FuelGauge.math.norm(s.trip.fuel,kd,s.trip.milesLeft);
    if(!(FuelGauge.math.miles(f,+c.tank,Garage.carModel(c).comb)>0)||FuelGauge.math.empty(f,+c.tank,Garage.carModel(c).comb)||towNeed(c).length||kd==='ev'&&EVCharging.errors(s.trip,s.route&&s.route.stops||[],c,ChargerData.referencePrice('ev')).length)return ST_PARAMS;
    if(s.trip.windowPlan&&s.trip.windowPlan.enabled&&windows&&!windows.readyFor(s))return ST_HAZ;
    return comparePrepared(s)?null:ST_HAZ;
  }
  function queuePrepared(s){return !!s&&queueReviewStep(s,carOf(s.id))==null;}
  function queuePricesFresh(s){return !!(s&&s.result)&&(S.batchPrices===false||s.kind==='h2'||s.result.cands.every(function(c){return s.kind==='ev'?P.priceFresh({updated:c.calc&&c.calc.updated},S.evPriceAgeHours||24):!KeylessGas.needsPriceRefresh(c.station,s.result.grade||'regular',S.staleHours);}));}
  function queueHighlight(ids){var first=null;document.querySelectorAll('[data-vc-plan]').forEach(function(b){if(ids.indexOf(b.dataset.vcPlan)<0)return;b.classList.remove('pulse');void b.offsetWidth;b.classList.add('pulse');b.setAttribute('aria-invalid','true');if(!first)first=b;});if(first)first.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
  function queueCancel(){if(!queueEngine)return;if(queueWorking){queueEngine.cancel();return;}queueEngine.select([]);}
  var queueEstimateMemo=null;
  // 0.0.433: ticking a vehicle hung the app while this ran (route models, discovery areas, known stations for every
  // queued plan). It now runs after the tick has drawn, and the result fills the estimate line in place.
  var queueEstimateTimer=0,queueEstimateWant=null;
  function queueEstimateLater(jobs){if(queueEstimateMemo&&queueWorking)return queueEstimateMemo.text;queueEstimateWant=jobs;clearTimeout(queueEstimateTimer);queueEstimateTimer=setTimeout(function(){queueEstimateTimer=0;var want=queueEstimateWant;queueEstimateWant=null;if(!want||!$('vcBatchEstimate'))return;queueEstimateAsync(want).then(function(text){var el=$('vcBatchEstimate');if(el&&text)el.querySelector('strong').textContent=text;},function(err){LG.warn('eta','Batch estimate failed',String(err&&err.message||err));});},250);return queueEstimateMemo&&queueEstimateMemo.jobs===JSON.stringify(jobs.map(function(j){return j.id;}))?queueEstimateMemo.text:'';}
  var estimateModels=new Map();
  /** The saved trip's station inventory for the estimate, read once a minute (the record can be tens of MB). */
  var estimateInv=null;
  function estimateInventory(){var id=route&&route.histId;if(!id)return null;if(estimateInv&&estimateInv.id===id&&Date.now()-estimateInv.t<60000)return estimateInv.v;var saved=A.KV.get('trips','trip|'+id);estimateInv={id:id,t:Date.now(),v:saved&&saved.v};return estimateInv.v;}
  var estimateDesc=new Map();
  function estimateDescKey(j){var s=compareEntries.get(j.id);return JSON.stringify([j.id,j.status,vehiclePriority(planView(j.id)),s&&s.reviewedAt,s&&s.profile,s&&s.result&&s.result.cands.length,s&&s.trip,S.staleHours,S.evPriceAgeHours,S.keylessWorkers,S.batchPrices,Math.floor(Date.now()/600000)]);}
  function queueEstimate(jobs){
    if(queueWorking&&queueEstimateMemo)return queueEstimateMemo.text;var w=queueEstimateWork(jobs);if(queueEstimateMemo&&queueEstimateMemo.key===w.key)return queueEstimateMemo.text;
    return queueEstimateFinish(jobs,w.key,jobs.map(function(j){var k=estimateDescKey(j);if(!estimateDesc.has(k))estimateDesc.set(k,w.describe(j));return estimateDesc.get(k);}));
  }
  /** Same as queueEstimate, one vehicle at a time with a break between, so ticking a vehicle never freezes the screen. */
  var estimateRun=0;
  async function queueEstimateAsync(jobs){var run=++estimateRun,w=queueEstimateWork(jobs);if(queueEstimateMemo&&queueEstimateMemo.key===w.key)return queueEstimateMemo.text;var out=[];
    for(var i=0;i<jobs.length;i++){var k=estimateDescKey(jobs[i]);if(!estimateDesc.has(k)){await UiWork.pause();if(run!==estimateRun)return null;if(estimateDesc.size>60)estimateDesc.clear();estimateDesc.set(k,w.describe(jobs[i]));}out.push(estimateDesc.get(k));}
    return run===estimateRun?queueEstimateFinish(jobs,w.key,out):null;}
  function queueEstimateWork(jobs){
    var key=JSON.stringify([jobs.map(function(j){var s=compareEntries.get(j.id);return [j.id,j.status,vehiclePriority(planView(j.id)),s&&s.reviewedAt,s&&s.profile,s&&s.result&&s.result.cands.length,s&&s.trip];}),S.staleHours,S.evPriceAgeHours,S.keylessWorkers,S.batchPrices,Math.floor(Date.now()/60000)]);
    var inventory=null,geometry=new Map(),readers=Math.max(1,Math.min(16,KeylessGas.readerCount(A)));
    function modelsFor(s,c){var lists=s.route&&s.route.legs?s.route.legs.map(function(l){return l.alts;}):[s.alts||[]],sel=s.route&&s.route.legs?s.route.legs.map(function(l){return l.sel||0;}):[s.altSel||0],answers=s.trip.altCompare?s.trip.routeChoices||{}:{},entries=RouteChoices.entries(lists,sel,answers),models=[];entries.forEach(function(e){var g=e.route.polyline&&e.route.polyline.encodedPolyline||altSig(e.route);if(!geometry.has(g)){var gk=g+'|'+VehicleCompare.profile(c);if(!estimateModels.has(gk)){if(estimateModels.size>40)estimateModels.clear();estimateModels.set(gk,buildModel(e.route,Garage.carModel(c)));}geometry.set(g,estimateModels.get(gk));}models.push(geometry.get(g));});return {models:models,entries:entries,combos:RouteChoices.combinations(lists,sel,answers).total};}
    function describe(j){var s=compareEntries.get(j.id),c=planView(j.id);if(!s||!c)return null;inventory=inventory||estimateInventory();
      if(/^(Ready|Adjustments ready)$/.test(j.status)&&queuePrepared(s)&&compareUsable(s)&&queuePricesFresh(s))return null;
      var kind=Garage.kind(c),choice=modelsFor(s,c),known=[],pools=[s.replay&&s.replay.stations,s.choicePool,inventory&&inventory.stations];pools.forEach(function(p){if(!p||(p.kind||'gas')!==kind)return;known=known.concat(p.official||[]);(p.google||[]).forEach(function(g){known=known.concat(Array.isArray(g)?g:g.list||[]);});});known=Array.from(new Map(known.map(function(st){return [st.id,st];})).values());
      if(window.StationStore){known=Array.from(new Map(known.concat(StationStore.routeRows(choice.models,T,10,kind,StationStore.priceScope(c))).map(function(st){return [st.id,st];})).values());}
      var points=new Map();choice.models.forEach(function(m){T.samplePoints(m,10).forEach(function(p){var k=Math.floor(p.lat*4)+'|'+Math.floor(p.lng*4);if(!points.has(k))points.set(k,[]);points.get(k).push(p);});});known=known.filter(function(st){for(var dx=-1;dx<=1;dx++)for(var dy=-1;dy<=1;dy++){var near=points.get((Math.floor(st.lat*4)+dx)+'|'+(Math.floor(st.lng*4)+dy))||[];if(near.some(function(p){return P.haversineMi(p.lat,p.lng,st.lat,st.lng)<14;}))return true;}return false;});
      var network=[],miles=s.model&&s.model.totalMi||choice.models.reduce(function(n,m){return n+m.totalMi;},0),grade=c.grade||S.grade||'regular',have=!!(s.result||s.choicePool||known.length),n=s.result?s.result.cands.length:Math.max(5,Math.min(known.length||Infinity,miles*(kind==='gas'?.65:.08))),cap=+c.tank||14,step0=kind==='ev'?Math.max(.1,Math.round(cap/150*10)/10):kind==='h2'?.05:.1;
      if(kind==='gas'){
        var uncovered=choice.models.filter(function(m,i){if(s.result&&s.choicePool)return false;var sig=altSig(choice.entries[i].route);return !pools.some(function(p){return p&&(p.kind||'gas')==='gas'&&(p.google||[]).some(function(g){return g.sig===sig&&(!g.coverage||g.coverage.complete)&&Array.isArray(g.list);});});});
        KeylessGas.discoveryAreas(uncovered,T,P).forEach(function(a){if(window.StationStore&&a.cellId&&(StationStore.covered(a,'gasweb',grade)||StationStore.covered(a,'places','all')))return;var ck='discover-v1|'+grade+'|'+a.lat.toFixed(5)+'|'+a.lng.toFixed(5)+'|'+a.radius,hit=A.KV.get('gasweb',ck,15*60000);if(!hit||hit.v.detail&&hit.v.detail.stopReason==='quiet')network.push({key:ck,ms:eta.rate('discovery|'+readers,1600*16/readers)});});
        var expired=S.batchPrices===false?[]:known.filter(function(st){return KeylessGas.needsPriceRefresh(st,grade,S.staleHours);});KeylessGas.knownAreas(expired,P).forEach(function(a){network.push({key:'refresh|'+grade+'|'+a.lat.toFixed(4)+'|'+a.lng.toFixed(4),ms:eta.rate('refresh|'+grade+'|'+readers,10000/readers)});});
      }else if(kind==='ev'){
        if(!have)network.push({key:'ev-discovery|'+VehicleCompare.journey(s.route,s.trip),ms:30000});
        if(S.batchPrices===false&&known.length){}
        else if(known.length){var cp=0;known.forEach(function(st){if(!AltFuel.netAllowed(st,s.trip.evNetworksOff||{}))return;if(!st.netPrice||!P.priceFresh({updated:st.netPrice.t},S.evPriceAgeHours||24)){if(/chargepoint/i.test(st.network||'')&&++cp>20)return;network.push({key:'ev-price|'+st.id+'|'+(/tesla/i.test(c.make)?'tesla':'other'),ms:/chargepoint/i.test(st.network||'')?8000:800});}});}
        else network.push({key:'ev-price-estimate|'+VehicleCompare.journey(s.route,s.trip)+'|'+(/tesla/i.test(c.make)?'tesla':'other'),ms:Math.min(20,n)*8000+n*800});
      }else if(!have)network.push({key:'h2-discovery|'+VehicleCompare.journey(s.route,s.trip),ms:30000});
      var automatic=vehiclePriority(c)!=='manual',trials=automatic?AutoTrip.budget({floor:s.trip.bufferFloor,buffer:+s.trip.bufferMi||50,detour:+s.trip.maxDetourMin||10,detours:DET_STEPS}):1,combos=automatic?choice.combos:Math.max(1,choice.entries.length),work=Math.pow(n+1,2)*Math.ceil(cap/step0)/1e6,compute=eta.rate('kernel|'+kind,kind==='gas'?60:120)*work*trials*combos/Math.max(1,Math.min(Planner.size(),trials*combos))+choice.entries.length*1000+n*3;
      return {computeMs:compute,network:network};
    }
    return {key:key,describe:describe};
  }
  function queueEstimateFinish(jobs,key,descriptors){
    var estimate=TripETA.batch(descriptors.filter(Boolean));queueEstimateMemo={key:key,text:estimate.text,jobs:JSON.stringify(jobs.map(function(j){return j.id;}))};LG.info('eta','Batch total estimate',{vehicles:jobs.length,networkJobs:estimate.networkJobs,estimatedMs:Math.round(estimate.ms)});return estimate.text;
  }
  function comparisonQueue(){
    if(queueEngine)return queueEngine;
    queueEngine=VehicleQueue.create({
      eligible:function(id){return queuePrepared(compareEntries.get(id));},
      complete:function(id){var s=compareEntries.get(id);return compareUsable(s)&&queuePricesFresh(s);},
      changed:function(s){A.KV.put('tripqueue','current',{trip:route&&route.histId,owner:queueViewCar||activeKey(),jobs:s.jobs});if($('tCompare'))compareRender();},
      run:async function(id,valid){var started=Date.now();queueSwitching=true;try{if(!compareSwitch(id,true))throw Error('Vehicle could not be opened');}finally{queueSwitching=false;}
        LG.info('compare','Queue vehicle started',{id:id,kind:KIND(),automatic:!!autoPriority()});
        if(!queuePrepared(compareEntries.get(id)))throw Error('Review this vehicle’s setup and hazards.');
        try{if(autoPriority())await autoChoose();else {step=ST_COMPARE;await findStops();}}catch(e){if(!result||result.plan.ok||KIND()!=='ev')throw e;}
        if(!valid())throw Error('Queue cancelled');
        if(result&&!result.plan.ok&&KIND()==='ev'){step=ST_COMPARE;await startEVRecovery(valid);}
        if(!valid())throw Error('Queue cancelled');
        if(!result||!result.plan.ok){compareCapture();throw Error(evRecovery&&evRecovery.base===result&&evRecovery.options.length?'Alternative routes would work. Choose a route on this vehicle’s tile.':adjustError||'No workable route found. Review parameters.');}
        compareCapture();LG.info('compare','Queue vehicle completed',{id:id,kind:KIND(),elapsedMs:Date.now()-started,automatic:!!autoPriority(),candidates:result.cands.length,stops:result.plan.stops.length});
        return autoPriority()?'Ready':'Adjustments ready';
      },
      restore:function(){compareCapture();queueSwitching=true;try{if(queueViewCar)compareSwitch(queueViewCar,true);}finally{queueSwitching=false;}step=ST_COMPARE;},
      cancel:function(){cancelSearch();if(autoPlanning)autoPlanning.cancelled=true;if(schedulePlanning)schedulePlanning.cancelled=true;if(evRecovery&&evRecovery.state==='running'){evRecovery.state='cancelled';choicePlanning=false;if(window.EVPrices)EVPrices.cancel();if(window.EVGuest)EVGuest.cancel();if(window.Tasks)Tasks.remove('ev-recovery');}},
      notify:function(j){queueNotify('ready',planName(j.id)+(j.status==='Ready'?' is ready for final stop review.':' has a route ready for slider adjustments.'),j.id);},
      failed:function(j){LG.warn('compare','Queue vehicle needs input',{id:j.id,error:j.error});queueNotify('ready','A vehicle needs input. Other queued vehicles will continue.',j.id);},
      finished:function(s){queueWorking=false;clearInterval(queueTick);queueTick=null;resetSteps();step=ST_COMPARE;A.save();queueNotify(s.paused?'stop':'finish',s.paused?'Queue stopped.':'Queued vehicles processed. Review results and any vehicles needing input.',queueViewCar);renderStep();}
    });
    var saved=A.KV.get('tripqueue','current');if(saved&&saved.v&&route&&route.histId&&saved.v.trip===route.histId){queueEngine.load((saved.v.jobs||[]).filter(function(j){return !!carOf(j.id)&&(j.id===baseId(j.id)||compareEntries.has(j.id));}));LG.info('compare','Recovered queue checkpoint; hazard reviews required',{vehicles:queueEngine.state().jobs.length});}
    return queueEngine;
  }
  var queueTick=null,queueStarted=0;
  async function queueStart(){if(compareLocked())return;compareCapture();var q=comparisonQueue();if(!q.state().jobs.length)q.select([activeKey()]);
    var missing=q.state().jobs.filter(function(j){return !queuePrepared(compareEntries.get(j.id));}).map(function(j){return j.id;});if(missing.length){compareRender();queueHighlight(missing);return;}
    // Order the batch so work in memory is reused: gas vehicles first (they share one station inventory and price
    // checks), then hydrogen, then EVs (charger inventory and tariffs); same model together, and each vehicle's plans
    // back to back. The ticked order breaks ties (0.0.439).
    var rank={gas:0,h2:1,ev:2},jobIds=q.state().jobs.map(function(j){return j.id;}),firstAt=new Map();jobIds.forEach(function(id,i){if(!firstAt.has(baseId(id)))firstAt.set(baseId(id),i);});
    var modelName=function(id){var c=carOf(id)||{};return [c.make||'',c.model||''].join(' ').toLowerCase();};
    var ordered=jobIds.slice().sort(function(a,b){var ca=carOf(a),cb=carOf(b),ka=rank[Garage.kind(ca)]||0,kb=rank[Garage.kind(cb)]||0;return ka-kb||modelName(a).localeCompare(modelName(b))||firstAt.get(baseId(a))-firstAt.get(baseId(b))||jobIds.indexOf(a)-jobIds.indexOf(b);});
    if(ordered.join('\n')!==jobIds.join('\n')){q.select(ordered);LG.info('compare','Queue ordered by fuel type and model',{order:ordered});}
    queueClock=0;
    queueWorking=true;queueSkipPrices=false;queueViewCar=activeKey();queueStarted=Date.now();eta.clear();var r=await queueNotify('start','Preparing queued vehicles',queueViewCar);if(r&&r.error){A.toast('Background planning could not start. Keep Gasket open.');}
    navRender();queueTick=setInterval(function(){var s=q.state(),done=s.jobs.filter(function(j){return j.status==='Ready'||j.status==='Adjustments ready';}).length,text=eta.text(window.KeylessGas&&KeylessGas.isPaused());queueNotify('progress',done+' / '+s.jobs.length+' ready · '+text,queueViewCar);if(window.Tasks)Tasks.upsert('vehicle-queue',{text:'Planning vehicles · '+done+' / '+s.jobs.length+' ready · '+text,frac:done/Math.max(1,s.jobs.length),cancel:function(){q.cancel();}});var live=$('vcQueueTime');if(live)live.textContent='Elapsed '+Math.floor((Date.now()-queueStarted)/60000)+' min · '+text;},10000);
    try{await q.start();}finally{if(window.Tasks)Tasks.remove('vehicle-queue');}
  }
  function queueOpen(id){if(queueWorking){compareRender();navRender();return;}if(!compareSwitch(id))return;var s=compareEntries.get(id);step=savedPlanCurrent()?ST_STOPS:queueReviewStep(s,Garage.car())||(compareUsable(s)?autoPriority()?ST_STOPS:ST_ADJ:ST_COMPARE);renderStep();}
  function queueSelect(id,on){if(compareLocked())return;if(!compareEntries.has(activeKey()))compareCapture();if(!compareEntries.has(id)){var seed=compareEntries.get(activeKey()),s=VehicleCompare.portable(seed);s.id=id;delete s.trip.truckRoads;delete s.trip.truckDetours;s.profile=VehicleCompare.profile(carOf(id));s.kind=null;s.planned=null;s.trip.routeChoices={};s.trip.fuel=null;s.trip.milesLeft='';s.trip.evDestinations=null;s.replay=null;s.reviewedAt=0;s.needsReview=true;['tankPrice','evTankPrice','h2TankPrice'].forEach(function(k){s.trip[k]='';});compareEntries.set(id,s);comparePersist();}
    var ids=comparisonQueue().state().jobs.map(function(j){return j.id;}).filter(function(x){return baseId(x)!==id;});if(on)ids=ids.concat(carPlans(id));comparisonQueue().select(ids);
  }
  /** The car's own plan and its other-priority plans, in that order. */
  function carPlans(carId){return [carId].concat(Array.from(compareEntries.keys()).filter(function(k){return k!==carId&&baseId(k)===carId;}));}
  function queueIds(){return comparisonQueue().state().jobs.map(function(j){return j.id;});}
  function queueAdd(id){var ids=queueIds();if(ids.indexOf(id)<0)comparisonQueue().select(ids.concat([id]));}
  /** 0.0.433: the ✕ on a comparison tile. Another-priority plan: removed. The car's own plan: taken out of the comparison
   *  (its review and results are kept, so ticking the car again brings it back). */
  function compareDrop(id){if(queueWorking)return;if(id!==baseId(id)){compareRemoveMode(id);return;}comparisonQueue().select(queueIds().filter(function(x){return x!==id;}));}
  window.onTripQueueTimeout=function(){if(queueEngine)queueEngine.cancel();if(schedulePlanning)schedulePlanning.cancelled=true;LG.warn('compare','Android ended background planning; checkpoints retained');};
  window.onTripQueueOpen=async function(d){if(d.site){var button=$('wmCheckGo');if(button&&window.TripNotify&&TripNotify.pendingSite()===d.site&&!$('wmCheck').classList.contains('hidden'))button.click();else A.toast('This website check is no longer pending.');return;}
    if(queueWorking){queueOpen(d.car||queueViewCar);return;}if((!route||d.trip&&route.histId!==d.trip)&&d.trip)await openSaved(d.trip);if(d.car&&compareEntries.has(d.car))queueOpen(d.car);else openTrip(ST_COMPARE);
  };
  if(window.__pendingQueueOpen){var queueIntent=window.__pendingQueueOpen;delete window.__pendingQueueOpen;setTimeout(function(){window.onTripQueueOpen(queueIntent);},0);}
  // Written once things settle (1.5 s after the last change, or when the app goes to the background): every step change
  // re-read and re-wrote the whole saved trip (tens of MB on a long trip) to keep the comparison drafts.
  var persistTimer=0,persistJob=null;
  // Saved comparisons must fit the trip record (0.0.433's log: six plans, 256M characters, so nothing saved). Over the budget,
  // other plans give up their completed-plan snapshots first (they replan from saved stations when opened), then their
  // station replays (the stations stay in the shared station store). The open plan keeps everything.
  var COMPARE_BUDGET=30e6;
  function compareFit(list){
    var sz=function(x){return PlannedTrip.size(x,COMPARE_BUDGET*2);},sizes=list.map(sz),total=sizes.reduce(function(a,b){return a+b;},0),dropped=[];
    ['planned','replay'].forEach(function(field){
      list.map(function(x,i){return i;}).filter(function(i){return list[i].id!==activeKey()&&list[i][field];}).sort(function(a,b){return sizes[b]-sizes[a];}).forEach(function(i){
        if(total<=COMPARE_BUDGET)return;var x=list[i],before=sizes[i];x[field]=null;sizes[i]=sz(x);total-=before-sizes[i];dropped.push({id:x.id,field:field});});});
    if(dropped.length)LG.info('compare','Comparison trimmed to fit the saved trip',{plans:list.length,chars:total,dropped:dropped});
    return list;
  }
  function comparePersist(){
    if(!route||!route.histId)return;persistJob={id:route.histId,entries:Array.from(compareEntries.values())};clearTimeout(persistTimer);persistTimer=setTimeout(comparePersistNow,1500);
  }
  // The vehicle on screen and its settings go with the comparison (0.0.628): picking another vehicle in Compare doesn't
  // save the trip again, and reopening it must show that vehicle, not the one planned last. Read when written, and only
  // while that trip is still open (0.0.629: a write left pending at close came after keepTripPrefs and put the old
  // vehicle back); not mid-batch (S is another car's).
  function comparePrefsNow(id){return !!(window.TripPrefs&&window.__tripPrefsHeld&&!queueWorking&&!queueSwitching&&route&&route.histId===id&&compareEntries.has(S.carId));}
  function comparePersistNow(){clearTimeout(persistTimer);persistTimer=0;var job=persistJob;persistJob=null;if(!job)return;var o=A.KV.get('trips','trip|'+job.id);if(!o||!o.v)return;
    o.v.comparison=compareFit(job.entries.map(function(s){return VehicleCompare.portable(s);}));if(comparePrefsNow(job.id))o.v.prefs=TripPrefs.read(S);A.KV.put('trips','trip|'+job.id,o.v);
  }
  window.addEventListener('pagehide',comparePersistNow);document.addEventListener('visibilitychange',function(){if(document.hidden)comparePersistNow();});
  function compareCapture(){
    if(restPending())return; // Draft rests are reviewed at commit, not by restarting the old trip workflow.
    if(compareEditing||compareSwitching||!route||!model)return;
    if(compareOwner&&compareOwner!==activeKey())return;
    var car=Garage.car(),key=activeKey(),old=compareEntries.get(key),journey=compareTimingKey(route,S.trip),places=VehicleCompare.places(route);
    if(compareJourney&&compareJourney.places!==places){compareEntries.clear();old=null;compareReviewed=0;A.toast('Destinations changed. Vehicle comparison restarted for this trip.');}
    else if(compareJourney&&compareJourney.key!==journey){LG.info('compare','Trip timing changed: other plans need replanning',{plan:key});compareEntries.forEach(function(s){if(s.id!==key){['depart','departNow','returnTrip','backAuto','backAt','trafficForecast','restForecastExtensive'].forEach(function(k){s.trip[k]=S.trip[k];});s.result=null;s.reviewedAt=0;s.needsReview=true;s.hzCache=null;}});if(!(compareReviewProof&&compareReviewProof.context===compareReviewContext()))compareReviewed=0;}
    compareJourney={places:places,key:journey};compareOwner=key;
    var profile=VehicleCompare.profile(car),settingsKey=compareSettingsKey(),changed=old&&(old.profile!==profile||old.settingsKey&&old.settingsKey!==settingsKey);
    if(changed){compareReviewed=0;result=null;model=buildModel(rawRoute,carModel());hzCache=new WeakMap();hzModels=new WeakMap();hzRiskAcks=new WeakMap();}
    if(compareReviewKey!==compareSafetyKey()){
      var proof=compareReviewProof,approved=compareReviewed&&proof&&proof.context===compareReviewContext()&&choiceLists().every(function(list,i){return (proof.routes[i]||[]).indexOf(RouteChoices.key(i,list[hzSel(i)]))>=0;});
      if(approved)compareReviewKey=compareSafetyKey();else{LG.info('compare','Review invalidated',{hasReview:!!compareReviewed,contextMatches:!!proof&&proof.context===compareReviewContext(),approved:!!approved});compareReviewed=0;}
    }
    var hazards=[];for(var i=0;i<hzLegs();i++){var a=hzAlts(i)[hzSel(i)],e=a&&hzCache.get(a),offset=i&&model.legEnds?model.legEnds[i-1]:0;(e&&e.hz||[]).forEach(function(x){hazards.push(Object.assign({},x,{fromMi:x.fromMi+offset,toMi:x.toMi+offset}));});}
    // Reviews don't expire with the clock: a reviewed plan only needs another look when an extreme hazard appears that
    // wasn't there at the review (one that went away never asks).
    var extreme=hazards.filter(compareExtreme).map(function(h){return h.kind+'|'+(h.event||'');}).filter(function(k,i,a){return a.indexOf(k)===i;}),baseline=compareReviewed&&old&&old.reviewedAt===compareReviewed&&old.reviewExtreme?old.reviewExtreme:null;
    if(baseline){var added=extreme.filter(function(k){return baseline.indexOf(k)<0;});if(added.length){LG.info('compare','New extreme hazard: review needed',{plan:key,added:added});compareReviewed=0;compareReviewProof=null;}}
    var s={id:key,mode:old&&old.mode,savedAt:Date.now(),profile:profile,kind:KIND(),trip:VehicleCompare.clone(S.trip),speed:VehicleCompare.clone(S.speed),route:route,alts:alts,altSel:altSel,altSure:altSure,rawRoute:rawRoute,model:model,result:result,replay:replay,evRates:evRates,hzCache:hzCache,hzModels:hzModels,hzRiskAcks:hzRiskAcks,hzLeg:hzLeg,choiceSavedId:choiceSavedId,choiceChecked:choiceChecked,choiceReviewedAt:choiceReviewedAt,choiceComplete:choiceComplete,choicePool:choicePool,choiceCandidates:choiceCandidates,routeReview:routeReview,reviewedAt:compareReviewed,needsReview:!compareReviewed,hazards:hazards,tolls:choiceLists().map(function(l,i){return tollsOf(l[hzSel(i)]);}),startEstimated:!(KIND()==='gas'&&+S.trip.tankPrice>0),resumeStep:step===ST_COMPARE?old&&old.resumeStep||ST_ADVISORY:Math.min(step,ST_STOPS)};
    Object.defineProperty(s.trip,'routeChoices',{value:VehicleCompare.clone(S.trip.routeChoices||{}),writable:true,configurable:true,enumerable:false});
    s.speedTiming=KIND()==='gas'&&!speedOff()?flatSecs(model).map(function(sc,i){var offsets=result&&result.speedState&&result.speedState.offsets||{};return Object.assign({},sc,{offset:offsets[i]==null?Garage.ruleOff(sc.limit):offsets[i],lo:25,hi:Math.max(80,+S.speed.max||84)});}):[];
    s.evRecovery=evRecovery&&evRecovery.base===result?evRecovery:null;s.adjustError=adjustError;
    s.reviewExtreme=compareReviewed?(baseline||extreme):null;s.reviewKey=compareReviewKey;s.reviewProof=compareReviewProof;s.settingsKey=settingsKey;s.planned=PlannedTrip.capture(s,plannedSettings(s.id));compareEntries.set(key,s);comparePersist();
  }
  function compareExtreme(h){return /^(tornado|flood|tropical)$/.test(h.kind)||h.kind==='alert'&&h.level===2;}
  function compareUsable(s){return !!(s&&s.result&&s.result.plan.ok&&(s.id===activeKey()&&savedPlanCurrent()||s.reviewedAt&&s.settingsKey===compareSettingsKey()&&s.profile===VehicleCompare.profile(carOf(s.id))&&!s.needsReview));}
  function comparePrepared(s){
    if(!s)return false;
    if(s.id===activeKey()&&savedPlanCurrent())return true;
    if(s.settingsKey!==compareSettingsKey()||s.profile!==VehicleCompare.profile(carOf(s.id)))return false;
    if(s.trip.windowPlan?.enabled&&windows)return windows.readyFor(s);
    return !!(fixedHazardReview(s)||s.reviewedAt&&!s.needsReview);
  }
  function compareSwitch(id,restoreOnly){
    if(compareLocked()&&!queueSwitching)return false;if(!restoreOnly){collectSafe();compareCapture();}var s=compareEntries.get(id),car=carOf(id);if(!car)return false;
    var seed=compareEntries.get(compareOwner);
    if(!s){if(!seed){A.toast('Plan a route first.');return false;}s=VehicleCompare.portable(seed);s.id=id;delete s.trip.truckRoads;delete s.trip.truckDetours;s.profile=VehicleCompare.profile(car);s.kind=null;s.planned=null;s.trip.routeChoices={};s.trip.fuel=null;s.trip.milesLeft='';s.trip.evDestinations=null;['tankPrice','evTankPrice','h2TankPrice'].forEach(function(k){s.trip[k]='';});s.replay=null;s.reviewedAt=0;s.resumeStep=ST_ADVISORY;compareEntries.set(id,s);}
    if(seed&&seed.id!==id)['depart','departNow','returnTrip','backAuto','backAt','trafficForecast','restForecastExtensive'].forEach(function(k){s.trip[k]=seed.trip[k];});
    compareSwitching=true;stopRecommendations();clearRecommendationMaps();clearSel();resetAdjust();clearTimeout(staleT);modelStale=false;resetSteps();choiceEpoch++;
    S.carId=car.id;planKey=id===car.id?null:id;S.trip=VehicleCompare.clone(s.trip);S.speed=VehicleCompare.clone(s.speed);Object.defineProperty(S.trip,'routeChoices',{value:VehicleCompare.clone(s.trip.routeChoices||{}),writable:true,configurable:true,enumerable:false});
    route=s.route;alts=s.alts;altSel=s.altSel||0;altSure=!!s.altSure;rawRoute=s.rawRoute||alts[altSel];
    // Gas inventories contain raw prices for all available grades. Refilter/reproject for
    // this car; never share adjusted prices, fuel readings, EV connector results or plans.
    if(!s.kind&&seed&&seed.kind==='gas'&&KIND()==='gas')s.replay=VehicleCompare.clone(seed.replay);
    var changed=s.profile!==VehicleCompare.profile(car)||s.settingsKey&&s.settingsKey!==compareSettingsKey();model=!changed&&s.model||buildModel(rawRoute,carModel());result=!changed?s.result||null:null;replay=s.replay||null;evRates=s.evRates||null;
    hzCache=!changed&&s.hzCache||new WeakMap();hzModels=!changed&&s.hzModels||new WeakMap();hzRiskAcks=!changed&&s.hzRiskAcks||new WeakMap();hzLeg=s.hzLeg||0;hzFitKey=null;
    choiceOwner=id;choiceSavedId=s.choiceSavedId||route.histId||null;choiceChecked=!!s.choiceChecked;choiceReviewedAt=s.choiceReviewedAt||0;choiceComplete=!!s.choiceComplete;choicePool=s.choicePool||null;choiceCandidates=s.choiceCandidates||new Map();routeReview=s.routeReview||null;
    compareOwner=id;compareReviewed=changed?0:s.reviewedAt||0;compareReviewKey=s.reviewKey||null;compareReviewProof=changed?null:s.reviewProof||null;
    var shared=!changed&&!s.trip.windowPlan?.enabled&&fixedHazardReview(s);
    if(shared){compareReviewed=shared.at;compareReviewProof=shared.proof;compareReviewKey=compareSafetyKey();hzCache=shared.cache;hzRiskAcks=shared.acks;}
    evRecovery=!changed&&s.evRecovery&&s.evRecovery.base===result&&s.evRecovery.state!=='running'?s.evRecovery:null;adjustError=!changed?s.adjustError||'':'';opened={};routeBounds=null;userMoved=false;layer.clearLayers();drawn={};try{if(!queueWorking){A.save();window.dispatchEvent(new Event('garagechange'));}}finally{compareSwitching=false;}return true;
  }
  function compareGarageChanged(){
    if(compareEditing||compareSwitching)return true;
    if(!compareOwner||compareOwner===activeKey())return false;
    var next=S.carId;S.carId=baseId(compareOwner);compareCapture();S.carId=baseId(compareOwner);
    if(compareSwitch(next)){step=ST_GARAGE;setTimeout(renderStep,0);}return true;
  }
  function compareRecover(id){
    if(!compareSwitch(id))return;
    var s=compareEntries.get(id),review=queueReviewStep(s,Garage.car());
    if(review){step=review;renderStep();return;}
    if(KIND()!=='ev'||!result||result.plan.ok)return;
    choiceComplete=true;step=ST_STOPS;renderStep();
  }
  function compareAdjust(id){
    if(compareLocked()){compareLater(function(){compareAdjust(id);});return;}
    if(!compareSwitch(id))return;
    var review=queueReviewStep(compareEntries.get(id),Garage.car());
    // 0.0.454: reviewing a vehicle opens Timing (its windows and priority), not the places on Route
    step=review===ST_GARAGE||review===ST_ADVISORY?review:model?ST_PARAMS:ST_ROUTE;
    if((step===ST_ROUTE||step===ST_TIMING)&&!S.trip.link&&(srcOf()==='link'||!S.trip.from||!S.trip.to)){
      var points=route.stops.filter(function(p){return !TripStops.isRest(p)&&!p.ret;});
      function address(p){return p.current?'My location':p.address||p.label||[p.lat,p.lng].join(',');}
      if(points.length>1){
        S.trip.src='typed';
        S.trip.from=S.trip.from||address(points[0]);
        S.trip.to=S.trip.to||address(points[points.length-1]);
        if(!S.trip.via||!S.trip.via.length)S.trip.via=points.slice(1,-1).map(address);
        A.save();
      }
    }
    renderStep();
  }
  function compareRows(){var queued=new Set(comparisonQueue().state().jobs.map(function(j){return j.id;}));return Array.from(compareEntries.values()).filter(function(s){return !!carOf(s.id)&&queued.has(s.id);}).map(function(s,i){hideIgnoredResult(s.result);var prepared=queuePrepared(s),usable=prepared&&compareUsable(s),metrics=VehicleCompare.metrics(s,compareView.scope==='leg'?compareView.leg:null);metrics.ready=usable;return {id:s.id,car:carOf(s.id),name:planName(s.id),extra:s.id!==baseId(s.id),kind:s.kind,session:s,order:i,metrics:metrics,reviewed:prepared,canUse:usable,status:usable?'Ready':prepared?'Ready to plan':s.result&&s.result.plan.ok?'Review needed':'Setup needed',message:usable?(metrics.cost==null?'Some prices or tolls are unknown.':metrics.estimated?'Includes estimated energy prices.':''):prepared?'Setup and hazards reviewed. Select this vehicle for queued planning.':'Review this vehicle’s setup and hazards before departure.',hazardsText:s.hazards&&s.hazards.length?s.hazards.length+' hazard areas. Review the Hazards step for details.':'Open Hazards for current conditions; no safety guarantee.'};});}
  var queueAutoFor=null;
  function compareRender(){
    var e=$('tCompare');if(!e)return;
    // The trip's own vehicle starts ticked, so its tile shows; after that a tile shows only for a ticked vehicle.
    if(route&&queueAutoFor!==route){queueAutoFor=route;var q0=comparisonQueue();if(!q0.state().jobs.length&&compareEntries.has(activeKey())&&!queueWorking){q0.select([activeKey()]);return;}}
    if(queueEngine&&queueEngine.refresh())return; // refresh() redraws through changed()
    VehicleCompareUI.render(e,{view:compareView,rows:compareRows,selected:function(){return queueWorking?queueViewCar:activeKey();},queue:function(){var q=comparisonQueue().state();return {state:q,cars:S.cars,plans:comparePlans(),prices:S.batchPrices!==false,setPrices:function(on){S.batchPrices=!!on;queueEstimateMemo=null;A.save();compareRender();},estimate:q.jobs.length>1?queueEstimateLater(q.jobs):'',elapsed:queueWorking?Math.floor((Date.now()-queueStarted)/1000):0,select:queueSelect};},legs:function(){return route?TripStops.groups(route).map(function(g){return (g.index+1)+': '+stopName(route.stops[g.start])+' → '+stopName(route.stops[g.end]);}):[];},locked:compareLocked,redraw:compareRender,edit:compareEdit,recover:compareRecover,priority:function(id){return planningPriority(planView(id));},priorityOptions:function(id){return priorityOptions(planningPriority(planView(id)));},autoRequired:function(id){var e=compareEntries.get(id);return !!(id===activeKey()?windows&&windows.enabled():e&&e.trip.windowPlan&&e.trip.windowPlan.enabled);},autoEnabled:function(id){var e=compareEntries.get(id);return vehiclePriority(planView(id))!=='manual'||!!(id===activeKey()?windows&&windows.enabled():e&&e.trip.windowPlan&&e.trip.windowPlan.enabled);},setAuto:function(id,on){changeVehiclePriority(id,planningPriority(planView(id)),on);},setPriority:changeVehiclePriority,tolls:function(id){var v=planView(id);return Object.assign({allowPaid:false,limited:false,scope:'leg',max:''},v&&v.tollPreference);},setTolls:setPlanTolls,addMode:compareAddMode,removeMode:compareRemoveMode,drop:compareDrop,otherPriority:function(id){var car=carOf(id);if(!car)return null;var have=carPlans(car.id).filter(function(k){return compareEntries.has(k);}).map(function(k){return planningPriority(planView(k));}),p=planningPriority(planView(id))==='time'?'cost':'time';return have.indexOf(p)<0?(p==='time'?'shortest total time':'lowest cost'):null;},plan:compareAdjust,use:function(id){if(compareUsable(compareEntries.get(id)))queueOpen(id);},pick:comparePick,add:compareAdd,start:function(){if(restPending()){restResume();return;}step=model?ST_ADVISORY:ST_GARAGE;renderStep();},restPending:restPending()});A.qify(e);
    if(step===ST_COMPARE||queueWorking)navRender();if($('tNext')&&!queueWorking&&!(queueEngine&&queueEngine.state().jobs.length>1))$('tNext').disabled=compareLocked()||!restPending()&&!comparePrepared(compareEntries.get(activeKey()));
  }
  // 0.0.381: a tap on Compare another vehicle / Add / Edit while short background work holds the trip locked used to be
  // dropped silently (the buttons are only drawn disabled when the lock is already on). Now the newest such tap waits
  // for the work to finish (up to 30 s, while Compare is still showing) and then runs.
  var compareWaiting=null;
  function compareLater(fn){if(compareEditing)return;var token=compareWaiting={};var until=Date.now()+30000;(function tick(){if(compareWaiting!==token)return;if(step!==ST_COMPARE||!document.body.classList.contains('trip-on')||Date.now()>until){compareWaiting=null;return;}if(compareLocked()){setTimeout(tick,150);return;}compareWaiting=null;fn();})();}
  function comparePick(){
    if(compareLocked()){compareLater(comparePick);return;}if(!model){step=ST_GARAGE;renderStep();return;}var cars=S.cars.filter(function(c){return !compareEntries.has(c.id);});
    if(!cars.length){A.toast('All garage vehicles are listed. Use Review setup to plan one, or Add vehicle.');return;}
    var close=A.subPage('Compare another vehicle',cars.map(function(c){return '<button class="btn tonal vc-pick" data-compare-car="'+esc(c.id)+'">'+esc(Garage.shortName(c))+'</button>';}).join(''),function(b){b.querySelectorAll('[data-compare-car]').forEach(function(el){el.onclick=function(){close();var id=el.dataset.compareCar;if(compareSwitch(id)){queueAdd(id);step=ST_ADVISORY;renderStep();}};});});
  }
  function compareEdit(id){
    if(compareLocked()){compareLater(function(){compareEdit(id);});return;}
    if(!compareSwitch(id))return;step=ST_COMPARE;renderStep();var before=VehicleCompare.profile(Garage.car()),previous=result,kind=KIND(),grade=gradeOf();compareEditing=true;
    Garage.render($('vcEditorHost'),null,function(){},call);Garage.editVehicle(function(saved,info){compareEditing=false;if(info&&info.removed){compareRemoved(info.removed);return;}var changed=saved&&before!==VehicleCompare.profile(Garage.car());if(changed){compareReviewed=0;result=null;model=buildModel(rawRoute,carModel());hzCache=new WeakMap();hzModels=new WeakMap();hzRiskAcks=new WeakMap();S.trip.routeChoices={};routeReview=null;choiceComplete=false;choicePool=null;choiceCandidates=new Map();choiceReviewedAt=0;if(id===baseId(id))compareEntries.delete(id);}step=ST_COMPARE;renderStep();if(changed){if(previous&&kind==='gas'&&KIND()===kind&&grade===gradeOf())compareRecalculate(previous);else A.toast('Vehicle updated. Review setup to recalculate its trip.');}});
  }
  // 0.0.358: a vehicle removed from the Garage while editing it from the comparison leaves the comparison and its queue
  function compareRemoved(id){
    Array.from(compareEntries.keys()).forEach(function(k){if(baseId(k)===id)compareEntries.delete(k);});if(queueEngine){var ids=queueEngine.state().jobs.map(function(j){return j.id;}).filter(function(x){return baseId(x)!==id;});queueEngine.select(ids);}
    if(compareOwner&&baseId(compareOwner)===id)compareOwner=null;if(planKey&&baseId(planKey)===id)planKey=null;
    var next=Array.from(compareEntries.keys()).find(function(k){return !!carOf(k);});
    LG.info('trip','Vehicle removed from the comparison',{left:compareEntries.size});
    if(next){compareOwner=next;if(compareSwitch(next,true)){step=ST_COMPARE;renderStep();return;}}
    compareReset();step=ST_GARAGE;renderStep();
  }
  function compareRecalculate(previous){
    // Same fuel/grade and geometry: reuse priced candidates, but recalculate consumption,
    // capacity, tire/vehicle effects and speed rates. Other connector/grade changes need discovery.
    var id=S.carId,r=Object.assign({},previous,{plan:{ok:false,stops:[]},routes:null,sweep:null,dsweep:null,top:null,topSel:-1,speedState:VehicleCompare.clone(previous.speedState)});
    r.startGal=startFuel(model);r.bufMi=tripBuf();r.opts=makeOpts(model,r.cands,r.startGal);result=r;
    var cx=speedCx();if(cx)r.opts.model=T.withSpeeds(model,ratesOf(cx,cx.offs));r.planOffs=cx?cx.offs.join(','):null;
    compareCalculating=id;var end=window.Tasks?Tasks.begin('vehicle-comparison',{text:'Recalculating this vehicle’s trip',priority:1}):function(){};compareCapture();compareRender();
    planAsync(r.opts,function(){return S.carId===id&&result===r;},100).then(function(p){if(S.carId!==id||result!==r)return;r.plan=p;recompute();LG.info('compare','Recalculated edited vehicle',{kind:KIND(),ok:p.ok,candidates:r.cands.length});},function(e){LG.warn('compare','Edited vehicle needs replanning',String(e));}).finally(function(){end();compareCalculating=null;compareCapture();if(step===ST_COMPARE)compareRender();});
  }
  function compareAdd(){
    if(compareLocked()){compareLater(compareAdd);return;}compareCapture();var previous=activeKey();compareEditing=true;
    Garage.render($('vcEditorHost'),null,function(){},call);Garage.addVehicle(function(saved){compareEditing=false;var id=S.carId;if(!compareEntries.size){S.carId=saved?id:baseId(previous);compareOwner=null;step=saved?ST_ADVISORY:ST_COMPARE;A.save();renderStep();return;}S.carId=baseId(previous);if(compareSwitch(saved?id:previous,true)){if(saved)queueAdd(id);step=saved?ST_ADVISORY:ST_COMPARE;renderStep();}});
  }
  /** Every plan the batch can queue: each garage car's own, then its other modes. */
  function comparePlans(){var out=[];S.cars.forEach(function(c){out.push({id:c.id,name:planName(c.id),mode:modeLabel(c.id)});Array.from(compareEntries.keys()).forEach(function(k){if(k!==c.id&&baseId(k)===c.id)out.push({id:k,name:planName(k),mode:modeLabel(k)});});});return out;}
  /** 0.0.424: plan the same car another way (e.g. lowest cost and shortest time). The new plan starts from that card's
   *  trip, routes and hazard review, with its own priority, automatic buffer/detour and toll settings, and no result. */
  function compareAddMode(id){
    if(compareLocked()){compareLater(function(){compareAddMode(id);});return null;}compareCapture();var src=compareEntries.get(id),car=carOf(id);if(!src||!car)return null;
    var n=2;while(compareEntries.has(car.id+'#'+n))n++;var key=car.id+'#'+n,from=planView(id),p=planningPriority(from)==='time'?'cost':'time';if(carPlans(car.id).some(function(k){return compareEntries.has(k)&&planningPriority(planView(k))===p;}))return null;
    var s=Object.assign({},src,{id:key,mode:{planningPriority:p,autoTripEnabled:true,tollPreference:VehicleCompare.clone(from.tollPreference||{allowPaid:false,limited:false,scope:'leg',max:''})},savedAt:Date.now(),result:null,evRecovery:null,adjustError:'',planned:null,trip:VehicleCompare.clone(src.trip),speed:VehicleCompare.clone(src.speed),choiceCandidates:new Map(src.choiceCandidates||[])});
    Object.defineProperty(s.trip,'routeChoices',{value:VehicleCompare.clone(src.trip.routeChoices||{}),writable:true,configurable:true,enumerable:false});
    if(s.trip.windowPlan)s.trip.windowPlan.priority=p;
    // The trip's Avoid tolls follows the plan's goal (as setPriority does), so the copied review matches once the plan is opened.
    s.trip.avoid=Object.assign({},s.trip.avoid);if(planningPriority(from)==='cost')s.trip.costAvoidTolls=!!s.trip.avoid.tolls;s.trip.avoid.tolls=p==='time'?!s.mode.tollPreference.allowPaid:!!s.trip.costAvoidTolls;
    // Route answers are asked per goal (cheaper vs faster), so a different goal reviews the other routes again.
    // With time windows on, roads are approved in the hourly hazard review (not cheaper/faster questions), which the new plan shares.
    var windowed=!!(s.trip.windowPlan&&s.trip.windowPlan.enabled);
    if(s.trip.altCompare&&!windowed){s.trip.routeChoices={};s.reviewedAt=0;s.needsReview=true;s.routeReview=null;s.choiceComplete=false;s.choicePool=null;s.choiceCandidates=new Map();}
    compareEntries.set(key,s);LG.info('compare','Added a planning mode',{car:car.id,key:key,priority:p});comparePersist();queueEstimateMemo=null;var ids=queueIds();if(ids.indexOf(key)<0){var at=ids.indexOf(id);ids.splice(at<0?ids.length:at+1,0,key);comparisonQueue().select(ids);}else compareRender();return key;
  }
  function compareRemoveMode(key){
    if(key===baseId(key)||!compareEntries.has(key))return;if(compareLocked()){compareLater(function(){compareRemoveMode(key);});return;}
    if(key===activeKey()){compareCapture();if(!compareSwitch(baseId(key)))return;}
    compareEntries.delete(key);if(compareOwner===key)compareOwner=baseId(key);if(planKey===key)planKey=null;if(queueEngine)queueEngine.select(queueEngine.state().jobs.map(function(j){return j.id;}).filter(function(x){return x!==key;}));
    comparePersist();queueEstimateMemo=null;step=ST_COMPARE;renderStep();
  }
  window.__trip = { hours: hoursUI, result: function () { return result; }, roadFuel: roadFuel, tripData: tripData, truckTrip: truckTrip, truckTolls: truckTolls, tripSummary: function () { return model && result ? tripSummary() : null; }, timesNeed: timesNeed, holdCompareLock:function(on){compareCalculating=!!on;}, call: call, callP: callP, open: openTrip, steps:{ROUTE:ST_ROUTE,TIMING:ST_TIMING,PARAMS:ST_PARAMS,HAZ:ST_HAZ,COMPARE:ST_COMPARE,DEPART:ST_DEPART,SCOUT:ST_SCOUT}, comparison:function(){compareCapture();return {selected:activeKey(),rows:compareRows(),view:compareView};},addMode:function(id){return compareAddMode(id);},removeMode:function(id){compareRemoveMode(id);}, relogo: function () {
      drawn = {};
      if (result && onPlan(step)) keepScroll(renderResults);
      if (model && ord(step) >= ST_ADJ && map.hasLayer(layer)) drawRoute();
    }, close: closeTrip, blChanged: blChanged, discountsChanged: repriceRewards, openStopTile: openStopTile, guard: speedGuard, bufLimits: bufLimits, find: findStops, addRest: restAddDraft, removeRest: restRemoveDraft, switchTo: function (id) { return compareSwitch(id); }, startNew: function () { return newTrip(''); },
    step: function (k) { collectSafe(); step = k; renderStep(); },
    restHorizon: function (d) { return restHorizon(d); },
    restClock: function () { return restClockState(); },
    restTolerance: function (d) { return restTolerance(d); }, restSegmentAt: function (d) { return restSegmentAt(d); },
    restIssues: function () { var clock=restClockState();return clock&&clock.opts&&clock.plan?restPlanIssues(clock.opts,clock.plan):null; },
    /** For tests: the other stations' dots on the map now (not your stops). */
    otherDots: function () { return dots.filter(function (d) { return layer.hasLayer(d); }).length; },
    placeMs: function () { var t0 = performance.now(); placePins(); return Math.round(performance.now() - t0); },
    /** For tests: each stop bubble's box, its line (if any) and whether it's the short form; plus how many cover the route. */
    pins: function () {
      var cr = map.getContainer().getBoundingClientRect(), out = stopTips.map(function (t) {
        var e = t.tip.getElement(), r = e.getBoundingClientRect();
        return { x: r.left - cr.left, y: r.top - cr.top, w: r.width, h: r.height, mini: e.classList.contains('mini'), shown: e.style.visibility !== 'hidden' };
      });
      var leads = []; leaderLayer.eachLayer(function (l) { var ll = l.getLatLngs(); leads.push(ll.map(function (p) { var q = map.latLngToContainerPoint(p); return { x: q.x, y: q.y }; })); });
      var pts = (routeLL || []).map(function (p) { return map.latLngToContainerPoint(p); }), over = 0, cross = 0;
      out.forEach(function (r) { if (!r.shown) return; for (var i = 1; i < pts.length; i++) if (Labels._segRect(pts[i - 1], pts[i], r, 0)) { over++; break; } });
      for (var i = 0; i < leads.length; i++) for (var j = i + 1; j < leads.length; j++) if (Labels._segX(leads[i][0], leads[i][1], leads[j][0], leads[j][1])) cross++;
      return { pins: out, leads: leads.length, overRoute: over, crossings: cross };
    },
    tolls: function () { return choiceLists().map(function (l) { return l.map(function (a) { return { via: a.description, tolls: tollsOf(a), tag: tollTag(a) }; }); }); },
    state: function () { var nl = model ? hzLegs() : 0, no = 0; for (var i = 0; i < nl; i++) no += hzAlts(i).length; return { route: route, alts: alts, model: model, result: result, busy: !!priceReplanning || busy || planning > 0 || searchSoon, planning: planning, step: step, legs: nl, options: no,locked:compareLocked(),evRecovery:evRecovery?{state:evRecovery.state,checked:evRecovery.checked,usable:evRecovery.options.length,errors:evRecovery.errors}:null }; } };
  window.__trip.template = { open: openTemplate, close: closeTemplate, on: function () { return !!tmpl; }, ask: tplAsk, pick: pickTemplate };
})();
