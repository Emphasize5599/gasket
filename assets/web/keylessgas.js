/* Experimental nearby regular-fuel lookup. Independently authored, not copied from Vela. */
(function(root){
  'use strict';
  var Grid=typeof module!=='undefined'&&module.exports?require('./stationstore.js'):root.StationStore;
  function area(lat,lng,radius){
    lat=Number(lat);lng=Number(lng);radius=Number(radius);
    if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>85||Math.abs(lng)>180||!Number.isFinite(radius)||radius<=0)throw new Error('Invalid search area');
    radius=Math.min(radius,15);
    var dy=radius/69,dx=radius/(69.17*Math.cos(lat*Math.PI/180));
    if(lng-dx < -180 || lng+dx > 180)throw new Error('Search crossing the date line is not supported');
    return {lat:lat,lng:lng,radius:radius,bounds:[lat-dy,lng-dx,lat+dy,lng+dx]};
  }
  function osmUrl(a){return 'https://overpass-api.de/api/interpreter?data='+encodeURIComponent('[out:json][timeout:20];nwr["amenity"="fuel"]('+a.bounds.map(function(n){return n.toFixed(5);}).join(',')+');out center tags;');}
  function mapAreas(b,P){
    if(Grid){try{return Grid.cells(b);}catch(e){throw Error(e.message+' No search was started.');}}
    if(!b||b.length!==4||!b.every(Number.isFinite)||b[0]>b[2]||b[1]>b[3]||b[0]<-85||b[2]>85||b[1]<-180||b[3]>180)throw new Error('Zoom in to a map area within supported coordinates (no date-line crossing). No search was started.');
    var rows=Math.max(1,Math.ceil((b[2]-b[0])*69/6)),out=[],lat=(b[0]+b[2])/2,lng=(b[1]+b[3])/2;
    // Midpoints of six-mile cells cover the entire rectangle, including corners
    // and wide landscape views. Eight-mile readers overlap; no centre-only cap.
    for(var y=0;y<rows;y++){
      var south=b[0]+(b[2]-b[0])*y/rows,north=b[0]+(b[2]-b[0])*(y+1)/rows;
      var nearest=south<=0&&north>=0?0:Math.min(Math.abs(south),Math.abs(north));
      var cols=Math.max(1,Math.ceil((b[3]-b[1])*69.17*Math.cos(nearest*Math.PI/180)/6));
      // Refuse an unsafe continent-scale plan explicitly, never scan a subset.
      if(out.length+cols>50000||rows>50000)throw new Error('This view needs over 50,000 search areas. Zoom in to scan the entire visible map safely. No search was started.');
      for(var x=0;x<cols;x++)out.push(area((south+north)/2,b[1]+(b[3]-b[1])*(x+0.5)/cols,8));
    }
    out.sort(function(a,c){return P.haversineMi(lat,lng,a.lat,a.lng)-P.haversineMi(lat,lng,c.lat,c.lng);});
    return out;
  }
  function webUrl(a){var zoom=a.cellId?Math.max(1,Math.floor(Math.log2(700*156543*Math.cos(a.lat*Math.PI/180)/(12*1609.344)))):13;return 'https://www.google.com/maps/search/gas+stations/@'+a.lat.toFixed(5)+','+a.lng.toFixed(5)+','+zoom+'z?hl=en';}
  function contains(s,a,P){return P.haversineMi(a.lat,a.lng,s.lat,s.lng)<=a.radius;}
  function normalizeOsm(data,a,P){
    if(!data||!Array.isArray(data.elements))throw new Error('OpenStreetMap returned an unreadable response');
    var rows=[],seen={};
    data.elements.forEach(function(e){
      var t=e.tags||{},c=e.center||e;
      if(t.amenity!=='fuel'||t.disused==='yes'||t.abandoned==='yes'||t.access==='private')return;
      var name=t.brand||t.name||t.operator||'',brand=P.detectBrand([t.brand,t.name,t.operator].filter(Boolean).join(' '),t.website);
      if(!brand||typeof c.lat!=='number'||typeof c.lon!=='number')return;
      var s={id:'osm:'+e.type+':'+e.id,name:name,brand:brand,lat:c.lat,lng:c.lon,address:[t['addr:housenumber'],t['addr:street'],t['addr:city'],t['addr:state']].filter(Boolean).join(' '),state:t['addr:state']||'',prices:{},source:'OpenStreetMap',google:false,osm:true};
      // for DEF (docs/DEF.md): kept only when the map says
      if(t['fuel:HGV_diesel']==='yes'||/^(yes|designated|only)$/.test(t.hgv||''))s.truck=true;
      if(/^(yes|no)$/.test(t['fuel:adblue']||''))s.def={pump:t['fuel:adblue']==='yes'};
      if(!contains(s,a,P)||seen[s.id])return;
      seen[s.id]=true;
      // Collapse duplicated node/way representations only within the same brand's forecourt.
      var twin=rows.find(function(r){return r.brand===s.brand&&P.haversineMi(r.lat,r.lng,s.lat,s.lng)<0.025;});
      if(twin){if(s.truck)twin.truck=true;if(s.def&&(!twin.def||s.def.pump))twin.def=s.def;return;}   // car and truck pumps are sometimes mapped apart
      rows.push(s);
    });
    return rows;
  }
  function merge(open,web,a,P){
    var out=open.map(function(s){return Object.assign({},s,{prices:Object.assign({},s.prices)});});
    web.forEach(function(w){
      var brand=P.detectBrand(w.name,w.website);
      if(!brand||!contains(w,a,P))return;
      var candidates=out.filter(function(o){return o.brand===brand&&P.haversineMi(o.lat,o.lng,w.lat,w.lng)<0.06;});
      // Ambiguous matches remain distinct rather than transferring a price to the wrong pump.
      var uniqueWeb=candidates.length===1 && web.filter(function(other){return P.detectBrand(other.name,other.website)===brand&&P.haversineMi(candidates[0].lat,candidates[0].lng,other.lat,other.lng)<0.06;}).length===1;
      if(uniqueWeb){
        var o=candidates[0];
        if(w.prices&&w.prices.regular){o.prices.regular=w.prices.regular;o.source=w.source;o.google=true;}
        o.mapsUri=w.mapsUri;
      }else if(!out.some(function(o){return o.id===w.id;}))out.push(Object.assign({},w,{brand:brand}));
    });
    return out;
  }
  function knownKey(s){return (s.brand||'')+'|'+(s.id||[s.lat,s.lng,s.address].join('|'));}
  function addressKey(s){return String(s||'').split(',')[0].toLowerCase().replace(/\b(street|road|avenue|boulevard|drive|highway)\b/g,function(w){return {street:'st',road:'rd',avenue:'ave',boulevard:'blvd',drive:'dr',highway:'hwy'}[w];}).replace(/[^a-z0-9]/g,'');}
  function officialRadius(w){return w.source==='walmart.com'?0.6:w.source==='murphyusa.com'?0.35:0.1;}
  function stationNeighbors(stations){
    var cells=new Map(),resolution=50;
    function cell(n){return Math.floor(n*resolution);}
    function wrap(x){var half=180*resolution;return ((x+half)%(2*half)+2*half)%(2*half)-half;}
    stations.forEach(function(s){
      if(s.lat==null||s.lng==null||!Number.isFinite(+s.lat)||!Number.isFinite(+s.lng))return;
      var key=cell(s.lat)+'|'+wrap(cell(s.lng)),list=cells.get(key);
      if(!list){list=[];cells.set(key,list);}
      list.push(s);
    });
    return function(point){
      if(point.lat==null||point.lng==null||!Number.isFinite(+point.lat)||!Number.isFinite(+point.lng))return [];
      var x=cell(point.lng),y=cell(point.lat),out=[];
      // All matching radii are at most 0.6 miles. Account for longitude convergence.
      var span=Math.ceil(.6*resolution/(69*Math.max(.01,Math.cos((Math.abs(+point.lat)+.02)*Math.PI/180))));
      for(var dy=-1;dy<=1;dy++)for(var dx=-span;dx<=span;dx++){
        var lon=wrap(x+dx);
        var list=cells.get((y+dy)+'|'+lon);if(list)out.push.apply(out,list);
      }
      return out;
    };
  }
  function updateKnown(known,web,P,observedAt,grade){
    grade=grade||'regular';
    var unique=Array.from(new Map(known.map(function(s){return [knownKey(s),s];})).values()),updates=new Map();
    var neighbors=stationNeighbors(unique),matches=new Map();
    var candidates=web.map(function(w){
      var brand=P.detectBrand(w.name,w.website),near=neighbors(w);
      var stable=near.filter(function(s){return P.haversineMi(s.lat,s.lng,w.lat,w.lng)<=officialRadius(w)&&(!brand||brand===s.brand)&&(w.placeId&&w.placeId===s.id||w.featureId&&s.featureId===w.featureId||w.id&&w.id===s.id||w.wmStoreId&&(s.wmStoreId===w.wmStoreId||s.id==='wm-'+w.wmStoreId)||w.murphyStore&&s.murphyStore===w.murphyStore);});
      if(stable.length)return stable;
      return near.filter(function(s){
        if(w.wmStoreId&&s.wmStoreId&&String(w.wmStoreId)!==String(s.wmStoreId)||w.murphyStore&&s.murphyStore&&String(w.murphyStore)!==String(s.murphyStore))return false;
        var distance=P.haversineMi(s.lat,s.lng,w.lat,w.lng);
        if(!Number.isFinite(distance)||distance>officialRadius(w)||brand&&brand!==s.brand)return false;
        if(w.placeId&&w.placeId===s.id||w.featureId&&s.featureId===w.featureId||w.id&&w.id===s.id)return true;
        if(brand!==s.brand)return false;
        var sameAddress=addressKey(s.address)&&addressKey(s.address)===addressKey(w.address);
        return sameAddress?distance<officialRadius(w):distance<(w.source==='walmart.com'?0.6:w.source==='murphyusa.com'?0.35:0.03);
      });
    });
    candidates.forEach(function(list,i){list.forEach(function(s){var key=knownKey(s);matches.set(key,matches.has(key)?null:web[i]);});});
    web.forEach(function(w,i){
      var aliases=candidates[i].length>1&&(w.wmStoreId&&candidates[i].every(function(s){return s.wmStoreId===w.wmStoreId||s.id==='wm-'+w.wmStoreId;})||w.murphyStore&&candidates[i].every(function(s){return s.murphyStore===w.murphyStore;}));
      if(candidates[i].length!==1&&!aliases)return;
      var prices={};Object.keys(P.GRADES).forEach(function(g){var gp=w.prices&&w.prices[g];if(!gp||!Number.isFinite(gp.price)||gp.price<0.5||gp.price>20)return;prices[g]={price:gp.price,updated:gp.updated||null,observedAt:observedAt==null?(gp.observedAt||w.observedAt||null):observedAt,source:gp.source||w.source||'Google Maps web'};});
      candidates[i].forEach(function(s){var key=knownKey(s);if(matches.get(key)===w&&(Object.keys(prices).length||w.wmStoreId||w.murphyStore))updates.set(key,prices);});
    });
    var changedStations=[];
    var stations=known.map(function(s){
      var copy=Object.assign({},s,{prices:Object.assign({},s.prices)}),price=updates.get(knownKey(s));
      if(price){Object.assign(copy.prices,price);var linked=matches.get(knownKey(s));if(linked)['wmStoreId','storeName','murphyStore'].forEach(function(k){if(linked[k]!=null)copy[k]=linked[k];});if(Object.keys(price).some(function(g){return price[g].source==='Google Maps web';}))copy.google=true;}
      if(price)changedStations.push(copy);
      return copy;
    });
    return {updated:Array.from(updates.values()).filter(function(p){return p[grade];}).length,stations:stations,changedStations:changedStations};
  }
  function knownAreas(known,P,priority){
    var unique=Array.from(new Map(known.filter(function(s){return typeof s.lat==='number'&&typeof s.lng==='number';}).map(function(s){return [knownKey(s),s];})).values());
    unique.sort(function(a,b){return (priority||[]).includes(b.id)-(priority||[]).includes(a.id);});
    var groups=[];
    // the first group (in creation order) within 6 mi, found through 0.1° cells (6.9 mi tall; enough columns either side for
    // 6 mi at that latitude): same groups as scanning every group, without 3,000 × 150 distance checks
    var cells=new Map(),cy=function(v){return Math.floor(v/.1);};
    unique.forEach(function(s){var y=cy(s.lat),x=cy(s.lng),best=null,kx=Math.ceil(6/(6.9*Math.max(.05,Math.cos(s.lat*Math.PI/180))))+1;for(var dy=-1;dy<=1;dy++)for(var dx=-kx;dx<=kx;dx++){var c=cells.get((y+dy)+'|'+(x+dx));if(c)c.forEach(function(g){if((!best||g.n<best.n)&&P.haversineMi(g.lat,g.lng,s.lat,s.lng)<6)best=g;});}
     var group=best;if(!group){group={lat:s.lat,lng:s.lng,radius:8,stations:[]};Object.defineProperty(group,'n',{value:groups.length});groups.push(group);var k=y+'|'+x;(cells.get(k)||cells.set(k,[]).get(k)).push(group);}group.stations.push(s);});
    return groups;
  }
  // 8-mile searches every 10 miles: still overlapping (a 2,600-mile trip at 6 had 57% repeat rows and 74 areas adding nothing)
  var SPACING=10;
  function discoveryAreas(models,T,P){
    if(Grid){var cells=Grid.routeCells(models,T,P,(30-1)*25/60/2/1.3);cells.plan={routeMi:Math.round(models.reduce(function(n,m){return n+(m.totalMi||0);},0)),cells:cells.length,gridVersion:1,radiusMi:8};return cells;}
    var groups=[];
    var sampled=0,miles=0;
    models.forEach(function(m){miles+=m.totalMi||0;T.samplePoints(m,SPACING).forEach(function(p){sampled++;if(!groups.some(function(g){return P.haversineMi(g.lat,g.lng,p.lat,p.lng)<2;}))groups.push(area(p.lat,p.lng,8));});});
    groups.plan={routeMi:Math.round(miles),sampled:sampled,merged:sampled-groups.length,spacingMi:SPACING,radiusMi:8};   // for the debug log
    return groups;
  }
  function discoveryPhases(primary,alternatives,T,P){
    var first=discoveryAreas(primary,T,P),union=discoveryAreas(primary.concat(alternatives),T,P),rest=union.slice(first.length);
    rest.plan=Object.assign({},union.plan,{primaryAreas:first.length,reusedPrimaryAreas:discoveryAreas(alternatives,T,P).length-rest.length});
    return {primary:first,alternatives:rest};
  }
  async function discoveryAreasAsync(models,T,P,valid){if(!Grid||!Grid.routeCellsAsync)return discoveryAreas(models,T,P);var cells=await Grid.routeCellsAsync(models,T,P,(30-1)*25/60/2/1.3,valid);cells.plan={routeMi:Math.round(models.reduce(function(n,m){return n+(m.totalMi||0);},0)),cells:cells.length,gridVersion:1,radiusMi:8};return cells;}
  async function discoveryPhasesAsync(primary,alternatives,T,P,valid){var first=await discoveryAreasAsync(primary,T,P,valid),extra=await discoveryAreasAsync(alternatives,T,P,valid),seen=new Set(first.map(function(c){return c.id||c.cellId;})),rest=extra.filter(function(c){return !seen.has(c.id||c.cellId);});rest.plan=Object.assign({},first.plan,{routeMi:Math.round(primary.concat(alternatives).reduce(function(n,m){return n+(m.totalMi||0);},0)),cells:first.length+rest.length,primaryAreas:first.length,reusedPrimaryAreas:extra.length-rest.length});return {primary:first,alternatives:rest};}
  function dedupeDiscovery(stations,P){
    stations=P.reconcileStations(stations);
    var out=[],ids=new Map(),bins=new Map();
    stations.forEach(function(s){
      if(!s||!Number.isFinite(s.lat)||!Number.isFinite(s.lng)||Math.abs(s.lat)>85||Math.abs(s.lng)>180)return;
      s=P.rebrand?P.rebrand(s):s;s=Object.assign({},s,{brand:P.detectBrand(s.name,s.website)||s.brand||'other',prices:Object.assign({},s.prices)});
      var id=s.placeId||s.featureId||s.id,x=Math.floor(s.lat*100),y=Math.floor(s.lng*100),same=id&&ids.get(id);
      function conflict(t){return ['wmStoreId','murphyStore'].some(function(k){return t[k]!=null&&s[k]!=null&&String(t[k])!==String(s[k]);});}
      if(same&&conflict(same))same=null;
      if(!same)for(var dx=-1;dx<=1;dx++)for(var dy=-1;dy<=1;dy++)(bins.get((x+dx)+'|'+(y+dy))||[]).forEach(function(t){
        if(t.brand!==s.brand||conflict(t)||(s.brand==='other'&&String(t.name).toLowerCase()!==String(s.name).toLowerCase()))return;
        if(P.haversineMi(t.lat,t.lng,s.lat,s.lng)<0.025&&(addressKey(t.address)&&addressKey(t.address)===addressKey(s.address)||P.haversineMi(t.lat,t.lng,s.lat,s.lng)<0.006))same=t;
      });
      if(same){Object.keys(s.prices).forEach(function(g){var old=same.prices[g],fresh=s.prices[g];if(!old||(fresh.observedAt||0)>(old.observedAt||0))same.prices[g]=fresh;});['wmStoreId','murphyStore'].forEach(function(k){if(same[k]==null&&s[k]!=null)same[k]=s[k];});same.stationAliases=Array.from(new Set((same.stationAliases||[]).concat(s.stationAliases||[])));if(id)ids.set(id,same);return;}
      out.push(s);if(id)ids.set(id,s);var key=x+'|'+y;if(!bins.has(key))bins.set(key,[]);bins.get(key).push(s);
    });return out;
  }
  /**
   * The debug log's picture of a discovery scan, from one record per area:
   * {i, lane, at (ms after the start), ms (whole read, page load included), cache, d (the reader's detail), found, added, err}.
   * Where the time went: page loads vs reading, waiting after the last new row, lanes idle at the end, overlap between areas.
   */
  function discoveryReport(recs,meta){
    var q=function(list,f){if(!list.length)return null;var v=list.slice().sort(function(a,b){return a-b;});return v[Math.min(v.length-1,Math.floor(f*v.length))];};
    var sum=function(list){return list.reduce(function(a,b){return a+b;},0);};
    var completed=recs.filter(function(r){return !r.cancelled;}),live=completed.filter(function(r){return !r.cache;}),el=meta.elapsedMs||1,lanes=meta.lanes||1;
    var ms=live.map(function(r){return r.ms;}),work=live.filter(function(r){return r.d&&r.d.elapsedMs!=null;});
    var load=work.map(function(r){return Math.max(0,r.ms-r.d.elapsedMs-(r.d.retryElapsedMs||0));}),after=work.map(function(r){return Math.max(0,r.d.elapsedMs-(r.d.lastGrowthMs||0));});
    var stops={};recs.forEach(function(r){var k=r.cancelled?'cancel':r.err?'error':r.cache?'cache':r.d&&r.d.stopReason||'?';stops[k]=(stops[k]||0)+1;});
    var lastStart=live.length?Math.max.apply(null,live.map(function(r){return r.at;})):0,read=sum(recs.map(function(r){return r.d&&r.d.read||0;}));
    var busy=sum(ms);
    return {elapsedMs:el,areas:meta.areas,done:completed.length,attempted:recs.length,cancelledAreas:recs.length-completed.length,cached:completed.length-live.length,lanes:lanes,
      laneUse:+(busy/(lanes*el)).toFixed(2),                                   // 1 = every lane busy the whole time
      tailMs:Math.max(0,el-lastStart),                                         // after the last area started: fewer lanes busy
      areaMs:{p50:q(ms,0.5),p90:q(ms,0.9),max:q(ms,1)},
      pageLoadMs:{p50:q(load,0.5),p90:q(load,0.9),total:sum(load)},           // before the reader starts (page load, injection)
      resourceRecovery:{areas:work.filter(function(r){return r.d.fullResourceRetry;}).length,totalMs:sum(work.map(function(r){return r.d.retryElapsedMs||0;})),omittedGraphics:sum(work.map(function(r){return r.d.omittedGraphics||0;})),omittedTelemetry:sum(work.map(function(r){return r.d.omittedTelemetry||0;}))},
      commandReads:{reused:work.filter(function(r){return r.d.commandReused;}).length,outside:sum(work.map(function(r){return r.d.bulkOutside||0;})),areas:work.filter(function(r){return r.d.bulkPages>0;}).length,pages:sum(work.map(function(r){return r.d.bulkPages||0;})),rows:sum(work.map(function(r){return r.d.bulkRows||0;})),totalMs:sum(work.map(function(r){return r.d.bulkMs||0;})),fallbacks:work.filter(function(r){return !!r.d.bulkFallback;}).length,cardsParsed:sum(work.map(function(r){return r.d.cardsParsed||0;})),cardsSkipped:sum(work.map(function(r){return r.d.cardsSkipped||0;}))},
      firstListMs:q(work.map(function(r){return r.d.firstFeedMs;}).filter(function(v){return v!=null;}),0.5),
      afterLastRowMs:{p50:q(after,0.5),total:sum(after),share:+(sum(after)/(busy||1)).toFixed(2)},   // waiting for more rows that never came
      stops:stops,scrollsAvg:work.length?+(sum(work.map(function(r){return r.d.scrolls||0;}))/work.length).toFixed(1):null,
      rowsRead:read,stations:meta.stations,overlap:read?+(1-meta.stations/read).toFixed(2):null,   // share of rows already found by another area
      areasAddingNothing:completed.filter(function(r){return !r.added;}).length,
      priced:meta.priced,officialMs:meta.officialMs,errors:meta.errors,mem:meta.mem};
  }
  function memNow(A){try{var m=JSON.parse(A.N&&A.N.memoryInfo?A.N.memoryInfo():'{}');return m.totalMem?{availMB:Math.round(m.availMem/1048576),totalMB:Math.round(m.totalMem/1048576),low:!!m.lowMemory,appHeapMB:Math.round((m.appHeapUsed||0)/1048576),appHeapMaxMB:Math.round((m.appHeapMax||0)/1048576),readerRecycles:m.readerRecycles||0,rendererLosses:m.rendererLosses||0}:null;}catch(e){return null;}}
  function autoWorkers(memory){var gb=Number(memory&&memory.totalMem)/1073741824;if(memory&&memory.lowMemory)return 4;if(!Number.isFinite(gb)||gb<=0)return 12;return gb>=15?40:gb>=11?32:gb>=7?24:gb>=5?16:gb>=3?12:8;}
  function workerWarning(memory,count){var base=autoWorkers(memory),n=Math.max(1,Math.min(50,Math.round(Number(count)||base)));return {warn:n>base&&(n>=Math.ceil(base*2.25)||n>=16||!!(memory&&memory.lowMemory)),base:base,count:n};}
  function readerCount(A){var value=Number(A.S&&A.S.keylessWorkers);if(Number.isFinite(value)&&value>=1)return Math.min(50,Math.max(1,Math.round(value)));var memory={};try{memory=JSON.parse(A.N&&A.N.memoryInfo?A.N.memoryInfo():'{}');}catch(e){}return autoWorkers(memory);}
  // One shared decision per fresh sample: a cached low-memory reading must not
  // retire every extra lane. Pause instead; gradually resume when RAM recovers.
  function poolTarget(state,m,now,max,aggressive){
    var floor=Math.min(4,max);
    if(!m){state.target=max;return max;}
    if(aggressive){
      // Aggressive mode spends headroom, but still retreats from an actual emergency.
      // Admit in chunks instead of constructing fifty WebViews in one UI-thread burst.
      var emergency=m.availMB<160||m.low&&m.availMB<300;
      if(state.target==null){state.target=Math.min(max,emergency?floor:8);state.at=now;state.cooldown=emergency?now+6000:now;}
      if(now-state.at<2000)return state.target;state.at=now;
      if(emergency){state.target=Math.max(floor,Math.floor(state.target/2));state.cooldown=now+6000;}
      else if(m.availMB>=512&&now>=state.cooldown)state.target=Math.min(max,state.target+4);
      return state.target;
    }
    if(state.target==null){state.target=Math.min(max,m.low||m.availMB<1200?floor:m.availMB>=2200?8:6);state.at=now;state.cooldown=now;}
    if(now-state.at<2000)return state.target;
    state.at=now;
    if(m.low||m.availMB<350){state.target=Math.max(floor,state.target-(m.availMB<200?Math.ceil(state.target/2):2));state.cooldown=now+4000;}
    else if(m.availMB>=850&&now>=state.cooldown)state.target=Math.min(max,state.target+(m.availMB>=1800?2:1));
    return state.target;
  }
  /**
   * Readers the connection can carry, learned from the pages themselves (memory is only half of it). Pages slow down
   * long before they fail: a phone log on cellular had pages take 10-17 s with 8 readers and 25-56 s once 50 ran,
   * with most of those 50 timing out. So the cap starts at 8 and follows each page's time against the fastest recent
   * one (base, drifting up 1% a page so one quick outlier fades): a page within 1.3x base (and 16 s) adds a reader,
   * one past 1.8x (or 22 s) takes 20% away (every 4 s at most) and a page that times out or fails to load cuts to 60%
   * (every 8 s at most), never below 4. tests/slow-link.test.js simulates links from 6 to 200 Mbps and picked these:
   * within ~15% of the best fixed reader count at each. ok = the page loaded, ms = its time.
   */
  // A scrolled list (no command answer, or a fallback) spends most of its time in deliberate scrolls and quiet waits,
  // 30-60 s even on a fast link; only the wait for the list to appear measures the connection. Judging the whole read
  // against the 16/22 s limits cut every scroll-read scan to 4 readers (0.0.530 log: list shown in 10.6 s, read 30 s).
  function networkDuration(ms,d){if(d&&d.bulkPages>0&&!d.bulkFallback)return (d.bulkMs>0?d.bulkMs:ms)/Math.max(1,Math.min(4,d.bulkPages));
    return d&&d.firstFeedMs>0&&d.firstFeedMs<ms?d.firstFeedMs:ms;}
  // A page under MIN_PAGE_MS came from the HTTP cache (fetchSearch uses force-cache) and says nothing about the connection.
  // 0.0.531 log: one 4 ms page became the fastest-page reference, every real page after it looked "slow" and the cap sat
  // at 4 readers for the rest of the scan.
  var MIN_PAGE_MS=400;
  function netStep(state,ok,now,max,ms){
    var floor=Math.min(4,max),since=now-(state.cut==null?-1e9:state.cut);if(state.cap==null)state.cap=Math.min(max,8);
    if(!ok){if(since>=8000&&state.cap>floor){state.cap=Math.max(floor,Math.floor(state.cap*0.6));state.cut=now;return 'cut';}return null;}
    if(!(ms>=MIN_PAGE_MS))return null;
    state.base=state.base==null?ms:Math.min(ms,state.base*1.01);
    if(ms>Math.min(state.base*1.8,22000)){if(since>=4000&&state.cap>floor){state.cap=Math.max(floor,Math.floor(state.cap*0.8));state.cut=now;return 'slow';}return null;}
    if(ms<=Math.min(state.base*1.3,16000)&&state.cap<max){state.cap++;return state.cap%4?'':'grow';}
    return null;
  }
  function readerPool(A,lanes,control,audit,more){
    var state={aggressive:!!(A.S&&A.S.keylessAggressive)},net={},sampleAt=0,sample=null,paused=new Set();
    function target(){var now=Date.now();if(!sampleAt||now-sampleAt>=2000){sampleAt=now;sample=memNow(A);}return Math.min(poolTarget(state,sample,now,lanes.length,state.aggressive),net.cap);}
    control.pool=state;state.net=net;netStep(net,true,Date.now(),lanes.length);target();
    return {target:target,outcome:function(ok,ms){var step=netStep(net,ok,Date.now(),lanes.length,ms);if(step&&root.FLog)root.FLog.info('keyless',step==='cut'?'Fewer readers: pages are timing out':step==='slow'?'Fewer readers: pages are slowing down':'More readers: pages are loading',{cap:net.cap,of:lanes.length,ms:ms||null,baseMs:net.base==null?null:Math.round(net.base)});},permit:async function(key){
      var index=lanes.indexOf(key);
      while(more()&&!control.cancelled&&!control.blocked){
        if(index<target()){if(paused.delete(key)&&root.FLog)root.FLog.info('keyless','Website reader resumes',{lane:index,target:state.target});return true;}
        if(!paused.has(key)){paused.add(key);audit.retire();if(A.N&&A.N.releaseGasReader)A.N.releaseGasReader(key);if(root.FLog)root.FLog.info('keyless',net.cap<=index?'Website reader pauses: connection busy':'Website reader pauses for memory headroom',{lane:index,target:state.target,cap:net.cap});}
        await new Promise(function(resolve){var timer,wake=function(){clearTimeout(timer);control.wake=control.wake.filter(function(f){return f!==wake;});resolve();};control.wake.push(wake);timer=setTimeout(wake,500);});
      }
      return false;
    }};
  }
  // Aggregate diagnostics only: no locations, station names, URLs or credentials. A throttled checkpoint
  // survives a process restart; "unfinished" is evidence of interruption, not proof of an OOM.
  function scanAudit(A,kind,lanes,total,control){
    var started=Date.now(),id=started.toString(36),active=new Map(),last=0,sampleAt=0,sample=null,done=0,retired=0,peak=0,min=null,maxActive=0,checkpoints=0,cached=0,persistMs=0,previous=null,finished=false;
    try{previous=A.KV.get('gasmeta','last-scan');}catch(e){}
    var LG=root.FLog;
    if(previous&&previous.v&&previous.v.status==='running'&&LG)LG.info('keyless','Previous scan was unfinished',{id:previous.v.id,kind:previous.v.kind,completed:previous.v.completed,total:previous.v.total,elapsedMs:previous.v.elapsedMs});
    function sampleMemory(){sampleAt=Date.now();sample=memNow(A);if(sample){peak=Math.max(peak,sample.appHeapMB);min=min==null?sample.availMB:Math.min(min,sample.availMB);}}
    function snapshot(status){sampleMemory();var oldest=0;active.forEach(function(t){oldest=Math.max(oldest,Date.now()-t);});return {id:id,kind:kind,status:status,elapsedMs:Date.now()-started,completed:done,total:total,readers:lanes.length,manual:!!(A.S&&Number(A.S.keylessWorkers)>=1),active:active.size,maxActive:maxActive,oldestActiveMs:oldest,retired:retired,cached:cached,checkpoints:checkpoints,persistMs:persistMs,minSystemAvailableMB:min,peakAppJavaHeapMB:peak,memory:sample};}
    function write(status){var s=snapshot(status);s.targetReaders=control.pool&&control.pool.target!=null?control.pool.target:null;s.aggressive=!!(control.pool&&control.pool.aggressive);s.networkCap=control.pool&&control.pool.net&&control.pool.net.cap;s.effectiveReaderTarget=Math.min(s.targetReaders||lanes.length,s.networkCap||lanes.length);s.searchMethod=A.S&&A.S.keylessSearchMethod||'commands100';try{A.KV.put('gasmeta','last-scan',s);}catch(e){}if(LG)LG.info('keyless',status==='running'?'Scan heartbeat':'Scan diagnostics',s);return s;}
    write('running');last=Date.now();
    return {begin:function(key){active.set(key,Date.now());maxActive=Math.max(maxActive,active.size);},end:function(key){active.delete(key);},complete:function(cache){done++;if(cache)cached++;},retire:function(){retired++;},persist:function(ms){checkpoints++;persistMs+=ms;},tick:function(){if(Date.now()-sampleAt>=5000)sampleMemory();if(Date.now()-last>=15000){last=Date.now();write('running');}},finish:function(status){if(!finished){finished=true;write(status|| (control.cancelled?'cancelled':control.blocked?'restricted':'finished'));}}};
  }
  function readerKeys(count){return Array.from({length:count},function(_,i){return i?'gasweb'+(i+1):'gasweb';});}
  var math={networkDuration:networkDuration,netStep:netStep,retryable:function(r){return retryable(r);},searched:function(r){return searched(r);},workerWarning:workerWarning,discoveryPhases:discoveryPhases,discoveryPhasesAsync:discoveryPhasesAsync,discoveryAreasAsync:discoveryAreasAsync,poolTarget:poolTarget,mapAreas:mapAreas,area:area,osmUrl:osmUrl,webUrl:webUrl,normalizeOsm:normalizeOsm,merge:merge,updateKnown:updateKnown,knownAreas:knownAreas,knownKey:knownKey,discoveryAreas:discoveryAreas,dedupeDiscovery:dedupeDiscovery,discoveryReport:discoveryReport,autoWorkers:autoWorkers,readerCount:readerCount,readerKeys:readerKeys};
  if(typeof module!=='undefined'&&module.exports)module.exports=math;
  if(!root.document)return;
  // 0.0.590: only reads that need the signed-in Google account go to the home companion: grades other than regular
  // (signed out, Maps shows regular prices only). Regular reads, batches and their Google checks stay on the phone.
  function needsAccount(args){return !!(args&&args.grade&&args.grade!=='regular');}
  // 0.0.604 (owner): Settings → Home companion "Use it for regular prices too" (S.companionRegular) sends regular reads
  // there as well (a signed-in page shows every station's prices; the phone's own signed-out page can be Google's limited view)
  function homeCompanion(A,args){var C=root.Companion,S=A&&A.S;return !!(C&&C.configured(S))&&(needsAccount(args)||S.companionRegular===true);}
  // 0.0.604: the phone's own reader landed on Google's "limited view of Google Maps": tell the user once a day that prices
  // will be incomplete (notification, or a toast where the app has none)
  var LIMITED_KEY='gasket.limitedViewNotice',LIMITED_MS=86400000;
  function limitedSeen(r){var hit=!!(r&&r.detail&&r.detail.limitedView)||!!(r&&Array.isArray(r.cells)&&r.cells.some(function(c){return c&&c.detail&&c.detail.limitedView;}));if(!hit)return false;
   var A=root.__app,N=A&&A.N,now=Date.now(),last=0;try{last=+(root.localStorage.getItem(LIMITED_KEY)||0);}catch(e){}
   if(root.FLog)FLog.warn('keyless','Google Maps limited view',{notified:now-last>=LIMITED_MS});
   if(now-last<LIMITED_MS)return true;try{root.localStorage.setItem(LIMITED_KEY,String(now));}catch(e){}
   var title='Gas prices may be incomplete',C=root.Companion,home=!!(C&&A&&C.configured(A.S)),
       text='Google Maps is showing this phone a limited view, so some stations or prices will be missing.'+(home?' Turn on Settings → Home companion → Use it for regular prices too to read them signed in.':' A home companion signed in to Google can read the full prices.');
   try{if(N&&typeof N.priceNotice==='function')N.priceNotice(title,text);else if(A&&typeof A.toast==='function')A.toast(title+'. '+text);}catch(e){}
   return true;}
  // The home companion keeps one warm tab per reader key, so it gets the phone's own reader count (0.0.570).
  function limitLanes(A,lanes){return lanes;}
  var busy=null,lastOsm=0,lastWeb=0;
  function scanChanged(){if(root.dispatchEvent&&root.Event)root.dispatchEvent(new root.Event('keylessscanchange'));}
  function releaseReaders(){var N=root.__app.N;if(N&&N.releaseGasReaders)N.releaseGasReaders();}
  function cancel(){
    if(!busy||typeof busy!=='object')return;
    if(busy.pause&&root.document.getElementById){var banner=root.document.getElementById('wmCheck');if(banner)banner.classList.add('hidden');}
    busy.cancelled=true;if(busy.pause){var p=busy.pause;busy.pause=null;p.resolve();}busy.wake.forEach(function(f){f();});(busy.readWake||[]).slice().forEach(function(f){f();});
    var N=root.__app.N;
    if(N&&N.cancelSiteRead)(busy.lanes||readerKeys(readerCount(root.__app))).concat(['walmart','murphy']).forEach(function(k){N.cancelSiteRead(k);});
  }
  function call(name){return root.__trip.call.apply(null,[name].concat([].slice.call(arguments,1)));}
  function pausedText(control){return control.pause?'Paused · '+(/^gasweb/.test(control.pause.key)?'Google Maps detected unusual traffic':control.pause.key==='walmart'?'Walmart needs a check':'Murphy needs a check')+' · Open the check to continue':null;}
  function pauseScan(control,key,home,why){
    if(control.pause||control.cancelled)return;
    control.epoch=(control.epoch||0)+1;
    var resolve,promise=new Promise(function(r){resolve=r;});control.pause={key:key,home:!!home,why:why||'check',promise:promise,resolve:resolve};
    // Wake native reads, not area cancellation handlers: each area keeps its place and retries after Done.
    (control.readWake||[]).slice().forEach(function(f){f({paused:true});});
    var A=root.__app,N=A.N;
    if(N&&N.cancelSiteRead)(control.lanes||[]).concat(['walmart','murphy']).forEach(function(k){N.cancelSiteRead(k);});
    if(root.FLog)root.FLog.info('keyless',why==='signin'?'Scan paused: home companion signed out of Google':'Scan paused for visible website check',{site:key});
    if(control.report)control.report();A.showSiteCheck(key,/^gasweb/.test(key)?'Google Maps':key==='walmart'?'Walmart':'Murphy USA',!!home,why);
  }
  var RETRY_LANES=8,RETRIES=2,CALM_MS=45000;
  // Regular discovery on one command page: 24 areas a read, 12 at a time (live test 2026-12: 6.5 searches/s held for a
  // minute; ~8/s drew non-JSON answers, then Google's check page). A non-JSON answer halves it and waits.
  var CMD_BATCH=24,CMD_CONC=12,CMD_MIN=2,THROTTLE_WAIT=45000;
  function searchRate(A){var n=Number(A&&A.S&&A.S.searchRate);return n>=1&&n<=7.4?n:7.4;}
  // 0.0.611 (owner): every grade batches. Midgrade/premium/diesel need a signed-in Google answer, so they batch only on the
  // home companion (the phone's signed-out answers carry regular only: every area would come back for an ordinary page).
  function batchable(A,grade){var N=A.N;try{return (grade==='regular'||homeCompanion(A,{grade:grade}))&&(A.S&&A.S.keylessSearchMethod||'commands100')!=='scroll'&&(!!N&&typeof N.gasBatch==='function'&&!!N.gasBatch());}catch(e){return false;}}
  /** A read that failed to load and found nothing: worth reading again (not a check, a cancel, or a real empty answer). */
  function retryable(r){return !!r&&!r.blocked&&!r.cancelled&&!!r.error&&!(r.stores||[]).length&&r.code!=='no_prices'&&(/^(network|timeout|http|unreadable|reader|throttled)$/.test(r.code||'')||/timed out|could not load|could not be read/i.test(r.error));}
  function verified(key){
    var c=busy,p=c&&c.pause;if(!p||p.key!==key)return false;
    c.calmUntil=Date.now()+CALM_MS;
    // the companion says needsCheck until its next good read: trust the user's Done instead of asking it again
    // a sign-in is asked again instead (0.0.649): the companion reads its sign-in fresh, and still signed out = ask again
    if(p.home)c.homeReady=p.why==='signin'?null:Promise.resolve('ok');
    c.pause=null;p.resolve();if(c.report)c.report();
    if(root.FLog)root.FLog.info('keyless','Scan resumes unfinished areas after check closed',{site:key});return true;
  }
  // 0.0.608 (owner): make sure the home companion is reachable and its browser isn't sitting on a Google check before
  // a scan sends it reads. Once per scan (again after a check is marked done): 'ok', 'check' (its own check page is up)
  // or 'down' (unreachable: regular reads go back to the phone, other grades fail as before).
  function companionReady(control){
    if(!control.homeReady)control.homeReady=Promise.resolve().then(function(){return root.Companion.probe(root.__app.S);}).then(function(p){
      var st=p&&p.status||{},LG=root.FLog;
      if(LG)LG.info('companion','Home companion ready check',{step:p&&p.step,needsCheck:!!st.needsCheck,signedIn:st.signedIn!==false,openTabs:st.openTabs,maxTabs:st.maxTabs,activeReads:st.activeReads});
      // 0.0.649 (owner): a companion signed out of Google is asked to sign in again before the scan uses it, like a check.
      // Only a companion that says so (signedIn false with its browser up): older ones always reported signedIn.
      return !p||!p.ok?'down':st.needsCheck?'check':st.signedIn===false&&st.browser!==false?'signin':'ok';
    },function(){return 'down';});
    return control.homeReady;}
  async function scanRead(control,key,args){
    for(;;){
      if(control.pause)await control.pause.promise;
      // a read the check interrupted waits out the calm too (lanes past the first few), or all of them reload at once
      while(control.calmUntil>Date.now()&&(control.lanes||[]).indexOf(key)>=RETRY_LANES&&!control.cancelled&&!control.pause)await new Promise(function(r){setTimeout(r,1000);});
      if(control.pause)continue;
      if(control.cancelled)return {cancelled:true};
      var epoch=control.epoch||0,wake,stop=new Promise(function(resolve){wake=resolve;}),r,home=homeCompanion(root.__app,args)&&root.Companion.gasKey(key),abort=null,kill=null;
      if(home&&root.Companion.probe){var ready=await companionReady(control);
        if(control.cancelled)return {cancelled:true};
        if(ready==='check'){control.homeReady=null;pauseScan(control,key,true);continue;}
        if(ready==='signin'){control.homeReady=null;pauseScan(control,key,true,'signin');continue;}
        if(ready==='down'&&!needsAccount(args))home=false;}
      if(!control.readWake)control.readWake=[];control.readWake.push(wake);
      if(home&&typeof AbortController==='function'){abort=new AbortController();kill=function(){abort.abort();};control.readWake.push(kill);}
      var work=home?root.Companion.read(root.__app.S,key,args,abort&&abort.signal):call('siteRead',key,JSON.stringify(args));
      try{r=await Promise.race([work,stop]);}
      catch(e){if(control.cancelled)return {cancelled:true};if(epoch!==(control.epoch||0))continue;throw e;}
      finally{control.readWake=control.readWake.filter(function(f){return f!==wake&&f!==kill;});}
      if(control.cancelled)return {cancelled:true};
      if(epoch!==(control.epoch||0)||(r&&r.paused))continue; // Late results from the canceled generation never advance progress.
      // A check on the home companion pauses the scan too (0.0.586): the banner sends the owner to the companion's page,
      // where its browser shows Google's check, and Done resumes. Before, the scan just stopped as "restricted".
      if(r&&r.blocked&&typeof root.__app.showSiteCheck==='function'){pauseScan(control,r.blockedSite||key,home);continue;}
      // the companion found Google signed out during a read: nothing it read counts; sign in, then the area is read again
      if(home&&r&&r.signedOut&&typeof root.__app.showSiteCheck==='function'){control.homeReady=null;pauseScan(control,key,true,'signin');continue;}
      if(!home)limitedSeen(r);
      return r;
    }
  }
  function officialReader(control,onLoad,onError,onLabel){
    var A=root.__app,P=A.P,queues={},seenPrices=new Map(),seenNodes=new Map();
    function stopped(){return control.cancelled||control.blocked;}
    // A read that runs out of time (the phone busy with the gas readers) is split in half and read again, down to one
    // item, before it counts as an error: a timeout is the page being slow, not a check.
    async function readSplit(key,args,field,outField){
      var r=await read(key,args,true),list=args[field]||[];
      if(!(r&&r.code==='timeout')||list.length<2||stopped()){if(r&&r.code==='timeout'&&onError)onError((key==='walmart'?'Walmart: ':'Murphy USA: ')+r.error);return r;}
      if(root.FLog)root.FLog.info('keyless',(key==='walmart'?'Walmart':'Murphy USA')+' read timed out: trying it in two halves',{items:list.length});
      var half=Math.ceil(list.length/2),a=Object.assign({},args),b=Object.assign({},args);a[field]=list.slice(0,half);b[field]=list.slice(half);
      var ra=await readSplit(key,a,field,outField),rb=await readSplit(key,b,field,outField),both={};
      both[outField]=(ra[outField]||[]).concat(rb[outField]||[]);
      if(ra.blocked||rb.blocked)both.blocked=true;if(ra.cancelled||rb.cancelled)both.cancelled=true;
      if(ra.error&&rb.error)both.error=ra.error;
      return both;
    }
    function read(key,args,quietTimeout){
      var promise=(queues[key]||Promise.resolve()).then(async function(){
        if(stopped())return {cancelled:true};if(onLoad)onLoad();if(onLabel)onLabel(key==='walmart'?'Checking Walmart website prices':'Checking Murphy website prices');
        var endTask=root.Tasks&&A.job&&A.job()?root.Tasks.begin('station-source:'+key,{parent:'stations',text:'Checking '+(key==='walmart'?'Walmart':'Murphy')+' website prices',parentLabels:key==='walmart'?['Checking Walmart website prices','Reading Walmart prices']:['Checking Murphy website prices','Reading Murphy prices'],pendingId:'trip-pending:'+key}):null;
        var wake,stop=new Promise(function(resolve){wake=function(){resolve({cancelled:true});};control.wake.push(wake);}),r;
        try{r=await Promise.race([scanRead(control,key,args),stop]);}catch(e){r={error:e.message};}finally{control.wake=control.wake.filter(function(f){return f!==wake;});if(endTask)endTask();}
        if(r.blocked){control.blocked=true;control.blockedSite=key;}if(r.error&&onError&&!(quietTimeout&&r.code==='timeout'))onError((key==='walmart'?'Walmart: ':'Murphy USA: ')+r.error);
        return r;
      });queues[key]=promise.catch(function(){});return promise;
    }
    function stamp(stores,normalize){var at=Date.now();return stores.map(normalize).filter(Boolean).map(function(s){Object.keys(s.prices||{}).forEach(function(g){if(!P.GRADES[g]||!Number.isFinite(s.prices[g].price)||s.prices[g].price<0.5||s.prices[g].price>20){delete s.prices[g];return;}s.prices[g].source=s.source;s.prices[g].observedAt=at;});return s;});}
    return async function(known,areas,discovery,force){
      var out=[],points=discovery?areas:known.filter(function(s){return s.brand==='walmart'&&!s.wmStoreId&&!/^wm-\d+$/.test(s.id||'');}),nodes=[];
      if(!A.siteOn||A.siteOn('walmart')){
        known.filter(function(s){return s.brand==='walmart'&&(s.wmStoreId||/^wm-\d+$/.test(s.id||''));}).forEach(function(s){nodes.push({id:String(s.wmStoreId||s.id.slice(3)),displayName:s.name,geoPoint:{latitude:s.lat,longitude:s.lng},address:{addressLineOne:s.address||'',state:s.state||''}});});
        for(var pi=0;pi<points.length&&!stopped();pi+=20){
          var batch=points.slice(pi,pi+20),key='keyless-nodes-v1|'+(discovery?8:5)+'|'+batch.map(function(p){return p.lat.toFixed(4)+','+p.lng.toFixed(4);}).join(';'),cache=!force&&A.KV.get('wmnodes',key,7*864e5),r=cache?cache.v:seenNodes.get(key);
          if(!r){r=await readSplit('walmart',{url:'https://www.walmart.com/store-finder',mode:'nodes',points:batch.map(function(p){return {lat:p.lat,lng:p.lng};}),radiusMi:discovery?8:5},'points','nodes');if(!r.error&&!r.blocked&&!r.cancelled){seenNodes.set(key,r);if((r.nodes||[]).length)A.KV.put('wmnodes',key,r);}}
          nodes=nodes.concat(r.nodes||[]);
        }
        nodes=Array.from(new Map(nodes.filter(function(n){var p=n.geoPoint||n.geo;return /^\d+$/.test(String(n.id))&&p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&(discovery?areas.some(function(a){return P.haversineMi(a.lat,a.lng,p.latitude,p.longitude)<=a.radius;}):known.some(function(s){return s.brand==='walmart'&&P.haversineMi(s.lat,s.lng,p.latitude,p.longitude)<=0.6;}));}).map(function(n){return [String(n.id),n];})).values());
        var todo=[];nodes.forEach(function(n){var cached=seenPrices.get(String(n.id))||(!force&&A.KV.get('wmprice','keyless-v1|'+n.id,15*60000));if(cached)out.push(cached.v||cached);else todo.push(n);});
        for(var wi=0;wi<todo.length&&!stopped();wi+=15){
          var wb=todo.slice(wi,wi+15),wr=await readSplit('walmart',{url:'https://www.walmart.com/store-finder',mode:'prices',nodes:wb},'nodes','stores');
          var normalized=stamp(wr.stores||[],P.normalizeWalmart);out=out.concat(normalized);
          normalized.forEach(function(s){seenPrices.set(s.wmStoreId,s);if(Object.keys(s.prices).length)A.KV.put('wmprice','keyless-v1|'+s.wmStoreId,s);});
          recordObserved(discovery?normalized:updateKnown(known,normalized,P,null).stations);
        }
        if(discovery)nodes.forEach(function(n){if(!out.some(function(s){return s.wmStoreId===String(n.id);}))out.push(P.normalizeWalmart({id:n.id,name:n.displayName,address:n.address,geo:n.geoPoint||n.geo,fuel:{prices:[]}}));});
      }
      // Refresh existing Murphy rows too; discovery is scoped to Walmart here to keep this fix focused.
      var mu=known.filter(function(s){return s.brand==='murphy';});
      if(!A.siteOn||A.siteOn('murphy'))for(var mi=0;mi<mu.length&&!stopped();mi+=60){var mr=await read('murphy',{url:'https://service.murphydriverewards.com/mapmodule/',points:mu.slice(mi,mi+60).map(function(s){return {lat:s.lat,lng:s.lng};}),radiusMi:5,max:25});var ms=stamp(mr.stores||[],P.normalizeMurphy);out=out.concat(ms);recordObserved(updateKnown(known,ms,P,null).stations);}
      return out.filter(Boolean);
    };
  }
  function mergeOfficialDiscovery(known,official,P){
    var updated=updateKnown(known,official,P,null).stations;
    official.forEach(function(w){if(!updated.some(function(s){return w.wmStoreId&&s.wmStoreId===w.wmStoreId||w.murphyStore&&s.murphyStore===w.murphyStore||s.id===w.id;}))updated.push(w);});
    return dedupeDiscovery(updated,P);
  }
  // What a discovery page proves about its cell: 'end' (the list's end marker, or an exhausted reply), 'quiet' (sat at its
  // bottom with nothing new after scrolling, the usual finish on a phone), or null (blocked, failed, stalled, unreadable,
  // pagination stuck, cancelled). Every discovery reply says partial: results, not a catalog, so that flag isn't the test.
  function searched(r){var d=r&&r.detail;if(!d||r.blocked||r.error||r.cancelled||d.paginationStalled||r.code==='unreadable'||r.code==='pagination_stalled')return null;
    if(d.exhausted&&d.stopReason!=='quiet')return 'end';
    return d.stopReason==='quiet'&&(d.scrolls||0)>=1&&r.code!=='no_feed'?'quiet':null;}
  // A searched cell's read covered its whole 8-mile circle, and each station was stored in its own grid cell, so the
  // replay gathers every cell under that circle (a station just over the line, in a cell off the route, is still found).
  function rememberedArea(a,grade){
    var Store=root.StationStore;
    return !!(Store&&a.cellId&&(Store.covered(a,'gasweb',grade)||Store.covered(a,'places','all')));
  }
  function rememberedRows(a,cells){
    var Store=root.StationStore,r=(a.radius||8)+1,dy=r/69,dx=r/(69.17*Math.max(.08,Math.cos(a.lat*Math.PI/180))),stores=[];
    Store.cells([Math.max(-85,a.lat-dy),Math.max(-180,a.lng-dx),Math.min(85,a.lat+dy),Math.min(180,a.lng+dx)]).forEach(function(c){
      var rows=cells.get(c.id);
      if(!rows){rows=Store.rows(c,'gas');if(cells.size>=256)cells.delete(cells.keys().next().value);cells.set(c.id,rows);}
      stores.push.apply(stores,rows);
    });
    return {stores:stores,detail:{exhausted:true,stopReason:'remembered_cell'}};
  }
  async function discover0(areas,onProgress,grade,force){
    if(busy)throw new Error('A keyless lookup is already running');
    grade=grade||'regular';var A=root.__app,P=A.P;if(!P.GRADES[grade])throw new Error('Unsupported fuel grade');
    var lanes=limitLanes(A,readerKeys(Math.min(readerCount(A),areas.maxLanes||50,Math.max(1,areas.length)))),control={cancelled:false,wake:[],lanes:lanes};busy=control;scanChanged();
    var next=0,done=0,rows=[],errors=[],details=[],loads=0,blocked=false,started=Date.now(),timer,sourcesDone=false,chainLabel='Checking Walmart website prices';
    var recs=[],officialMs=null,mem0=memNow(A),LG=root.FLog,stored=[],storedSince=0;
    var remembered=new Set(), rememberedCells=new Map(), durable={durable:true};
    if(!force)areas.forEach(function(a){if(rememberedArea(a,grade))remembered.add(a.cellId);});
    var cachedAreas=force?0:areas.filter(function(a){var c=(remembered.has(a.cellId)?durable:null)||A.KV.get('gasweb','discover-v1|'+grade+'|'+a.lat.toFixed(5)+'|'+a.lng.toFixed(5)+'|'+a.radius,15*60000);return c&&!(c.v&&c.v.detail&&c.v.detail.stopReason==='quiet');}).length;
    var newAreas=areas.filter(function(a){return !remembered.has(a.cellId);});
    var eta=root.__tripETA,et=eta&&eta.begin('discovery','discovery|'+Math.min(16,lanes.length),areas.length-cachedAreas,1600*16/Math.max(1,Math.min(16,lanes.length)),'Website discovery ('+cachedAreas+' cached areas)');
    var batch=batchable(A,grade);
    if(LG)LG.info('keyless','Discovery started',{batch:batch,areas:areas.length,plan:areas.plan||null,lanes:lanes.length,aggressive:!!A.S.keylessAggressive,grade:grade,force:!!force,mem:mem0});
    var audit=scanAudit(A,'discovery',lanes,areas.length,control),outcome='failed';
    function progressLog(){if(!LG||done%50)return;var recent=recs.slice(-50).filter(function(r){return !r.cache;}),el=Date.now()-started;
      LG.info('keyless','Discovery progress',{done:done,of:areas.length,elapsedS:Math.round(el/1000),areasPerMin:+(done/(el/60000)).toFixed(1),recentAreaMs:recent.length?Math.round(recent.reduce(function(a,r){return a+r.ms;},0)/recent.length):null,stations:rows.length+stored.length,mem:memNow(A)});}
    function report(){var seconds=done?Math.ceil((Date.now()-started)/1000/done*(areas.length-done)):null;var text=done===areas.length&&!sourcesDone?chainLabel:!done?'Preparing… · '+areas.length+' areas to search':'Discovering stations · '+done+'/'+areas.length+' areas · '+(seconds==null?'Estimating time…':seconds>=60?'~'+Math.ceil(seconds/60)+' min remaining':'~'+seconds+' sec remaining');text=pausedText(control)||text;if(onProgress)onProgress(areas.length?done/areas.length*(sourcesDone?1:0.9):sourcesDone?1:0,text);}
    try{
      control.report=report;timer=setInterval(function(){report();audit.tick();},1000);report();
      var chain=officialReader(control,function(){loads++;},function(e){errors.push(e);},function(label){chainLabel=label;report();});
      var chainWork=chain([],newAreas,true,force).finally(function(){sourcesDone=true;officialMs=Date.now()-started;report();});
      // queue: area indexes still to read. A read that failed to load (network, timeout, unreadable page) and found
      // nothing goes to `again` and is read again after the pass, on a few lanes (RETRY_LANES), up to RETRIES more times:
      // a check's aftermath or a burst of 50 readers loses pages, and a lost area left a hole in the route's stations.
      var queue=areas.map(function(_,i){return i;}),again=[],tries={},round=0,retried=0;
      var pool=readerPool(A,lanes,control,audit,function(){return next<queue.length&&!blocked;});
      async function lane(key){while(next<queue.length&&!blocked&&!control.blocked&&!control.cancelled){
        if(lanes.indexOf(key)>=pool.target()&&!await pool.permit(key))break;
        // just after a check closed, only the first few lanes read: 50 pages at once would bring the check back
        while(control.calmUntil>Date.now()&&lanes.indexOf(key)>=RETRY_LANES&&!control.cancelled&&!control.pause)await new Promise(function(r){setTimeout(r,1000);});
        if(next>=queue.length||blocked||control.blocked||control.cancelled)break;
        var idx=queue[next++],a=areas[idx],cacheKey='discover-v1|'+grade+'|'+a.lat.toFixed(5)+'|'+a.lng.toFixed(5)+'|'+a.radius,cache=!force&&((remembered.has(a.cellId)?durable:null)||A.KV.get('gasweb',cacheKey,15*60000)),r,wake,t0=Date.now();
        if(cache&&cache.v&&cache.v.detail&&cache.v.detail.stopReason==='quiet')cache=null; // Older readers incorrectly cached silence as complete.
        if(cache)r=cache.durable?rememberedRows(a,rememberedCells):cache.v;
        else{
          loads++;audit.begin(key);var stopped=new Promise(function(resolve){wake=function(){resolve({cancelled:true});};control.wake.push(wake);});
          try{r=await Promise.race([scanRead(control,key,{url:webUrl(a),mode:'discover',grade:grade,area:{lat:a.lat,lng:a.lng,radius:a.radius},searchMethod:A.S&&A.S.keylessSearchMethod||'commands100'}),stopped]);}catch(e){r={error:e.message};}finally{audit.end(key);control.wake=control.wake.filter(function(f){return f!==wake;});}
          if(r.cancelled){if(r.code==='renderer'){errors.push(r.error||'Website renderer stopped');cancel();}recs.push({i:idx,lane:lanes.indexOf(key),at:t0-started,ms:Date.now()-t0,cancelled:true});break;}
          var at=Date.now();(r.stores||[]).forEach(function(s){Object.keys(s.prices||{}).forEach(function(g){s.prices[g].observedAt=at;});});
          if(!r.blocked&&!r.error&&r.detail&&r.detail.exhausted)A.KV.put('gasweb',cacheKey,r);
        }
        await handle(key,idx,a,r,t0,cache,false);
      }}
      // One area's answer (a page read, a batch cell or the cache): retries, restrictions, the station store, history.
      async function handle(key,idx,a,r,t0,cache,batched){
        if(!cache&&!r.blocked&&!batched)pool.outcome(!retryable(r),networkDuration(Date.now()-t0,r.detail));
        if(!cache&&retryable(r)&&(tries[idx]||0)<RETRIES){tries[idx]=(tries[idx]||0)+1;again.push(idx);recs.push({i:idx,lane:lanes.indexOf(key),at:t0-started,ms:Date.now()-t0,d:r.detail||null,found:0,added:0,err:r.error||null,retry:true});return;}
        if(r.blocked){blocked=true;control.blocked=true;control.blockedSite=control.blockedSite||'gasweb';errors.push(r.error||'Website restricted discovery');}
        // a page that read its stations and then timed out on the slower full-page retry keeps them: not a failure
        if(r.error&&!r.blocked&&!(r.stores||[]).length)errors.push(r.error);
        if(tries[idx])retried++;
        var found=(r.stores||[]).filter(function(s){return contains(s,a,P);});
        if(!cache||!cache.durable)found=dedupeDiscovery(found,P);
        if(root.StationStore){
          var how=searched(r);
          if(how){
            if(!cache||!cache.durable)root.StationStore.complete(a,'gasweb',grade,found,cache&&cache.t,how==='quiet');
            if(!cache)found.forEach(function(s){A.KV.put('gasmeta',priceCheckKey(s,grade),{checkedAt:Date.now()});});
          }else root.StationStore.observe(found,'gas');
        }
        // A remembered cell's stations came from the store (already in price history): set aside and merged once at the
        // end. Per cell, the history write and a de-duplication against every row so far cost ~0.1 s (0.0.269 log: 640
        // remembered cells took 73 s on one lane).
        var before=rows.length;
        if(cache&&cache.durable){stored=stored.concat(found);if(++storedSince>=25){storedSince=0;await new Promise(function(r){setTimeout(r,0);});}}
        else{if(root.PriceHistory){var persistAt=Date.now();root.PriceHistory.observe(found);audit.persist(Date.now()-persistAt);}rows=dedupeDiscovery(rows.concat(found),P);}
        details.push(r.detail||{});
        recs.push({i:idx,lane:lanes.indexOf(key),at:t0-started,ms:Date.now()-t0,cache:!!cache,d:r.detail||null,found:found.length,added:cache&&cache.durable?found.length:rows.length-before,err:r.error||null});
        done++;if(et)et.progress(recs.filter(function(r){return !r.cache&&!r.retry;}).length);audit.complete(!!cache);report();progressLog();
      }

      function cacheOf(a){var k='discover-v1|'+grade+'|'+a.lat.toFixed(5)+'|'+a.lng.toFixed(5)+'|'+a.radius,c=!force&&((remembered.has(a.cellId)?durable:null)||A.KV.get('gasweb',k,15*60000));if(c&&c.v&&c.v.detail&&c.v.detail.stopReason==='quiet')c=null;return {key:k,hit:c};}
      function keep(r,k){var at=Date.now();(r.stores||[]).forEach(function(s){Object.keys(s.prices||{}).forEach(function(g){s.prices[g].observedAt=at;});});if(!r.blocked&&!r.error&&r.detail&&r.detail.exhausted)A.KV.put('gasweb',k,r);}
      // Many areas per read on one page (see CMD_BATCH). Areas the page can't command (no stations in range) are read
      // on an ordinary page after the pass; a page that never offers the command hands everything to the ordinary readers.
      var pageAreas=0,throttles=0,batchFails=0,conc=CMD_CONC;
      async function batchLane(key){var pending=[];
        for(;;){
          if(blocked||control.blocked||control.cancelled)return;
          var ids=[];
          while(ids.length<CMD_BATCH&&(pending.length||next<queue.length)){var idx=pending.length?pending.shift():queue[next++],a=areas[idx],c=cacheOf(a);
            if(c.hit){await handle(key,idx,a,c.hit.durable?rememberedRows(a,rememberedCells):c.hit.v,Date.now(),c.hit,true);continue;}ids.push(idx);}
          if(!ids.length)return;
          var t0=Date.now(),wake,r,stopped=new Promise(function(resolve){wake=function(){resolve({cancelled:true});};control.wake.push(wake);});loads+=ids.length;audit.begin(key);
          try{r=await Promise.race([scanRead(control,key,{url:webUrl(areas[ids[0]]),mode:'discover',grade:grade,searchMethod:A.S&&A.S.keylessSearchMethod||'commands100',maxRate:searchRate(A),concurrency:conc,budgetMs:120000,areas:ids.map(function(i){var a=areas[i];return {url:webUrl(a),area:{lat:a.lat,lng:a.lng,radius:a.radius}};})}),stopped]);}catch(e){r={error:e.message};}finally{audit.end(key);control.wake=control.wake.filter(function(f){return f!==wake;});}
          if(r.cancelled){recs.push({i:ids[0],lane:0,at:t0-started,ms:Date.now()-t0,cancelled:true});return;}
          if(!Array.isArray(r.cells)||r.code==='no_template'){
            var first=r.code==='no_template'&&r.cells&&r.cells[0]&&!r.cells[0].notStarted?r.cells[0]:null;
            if(first){keep(first,cacheOf(areas[ids[0]]).key);await handle(key,ids[0],areas[ids[0]],first,t0,null,true);ids.shift();}
            if(r.code==='no_template'||++batchFails>=2){
              if(LG)LG.info('keyless','Command page unavailable: using website readers',{code:r.code||null,error:r.error||null});
              control.batchOff=true;queue=ids.concat(pending,queue.slice(next));next=0;return;
            }
            pending=ids.concat(pending);continue;
          }
          var slow=null,started=0;
          for(var j=0;j<ids.length;j++){var cell=r.cells[j]||{notStarted:true},id=ids[j],ar=areas[id];
            if(cell.notStarted){pending.push(id);continue;}
            started++;
            if(cell.code==='throttled'){slow=slow||cell;pending.push(id);continue;}
            if(cell.code==='command_reload'){pageAreas++;again.push(id);continue;}
            keep(cell,cacheOf(ar).key);await handle(key,id,ar,cell,Date.now()-((cell.detail&&cell.detail.elapsedMs)||0),null,true);
            if(blocked||control.blocked)return;
          }
          if(LG)LG.debug('keyless','Command batch',{areas:ids.length,ms:Date.now()-t0,concurrency:conc,stop:r.detail&&r.detail.stop||null,later:pending.length,code:r.code||null,error:r.error||null});
          // 0.0.608: a batch that started no area (the reader failed on its page) twice in a row: ordinary readers take
          // the rest. Before, the same 24 areas went back and forth every ~2 s until the user cancelled (owner's log).
          if(started)batchFails=0;else if(++batchFails>=2){
            if(LG)LG.info('keyless','Command page unavailable: using website readers',{code:r.code||null,error:r.error||null,noProgress:true});
            control.batchOff=true;queue=pending.concat(queue.slice(next));pending=[];next=0;return;}
          if(slow){throttles++;conc=Math.max(CMD_MIN,Math.floor(conc/2));
            if(LG)LG.warn('keyless','Google is slowing searches: fewer at a time',{concurrency:conc,throttles:throttles,sample:slow.detail&&slow.detail.sample||null});
            var w2,t=new Promise(function(resolve){w2=resolve;control.wake.push(w2);setTimeout(resolve,THROTTLE_WAIT);});await t;control.wake=control.wake.filter(function(f){return f!==w2;});}
        }
      }
      var webWork=(async function(){
        if(batch){await batchLane(lanes[0]);if(control.batchOff&&!control.cancelled)await Promise.all(lanes.map(lane));}
        else await Promise.all(lanes.map(lane));
        while(again.length&&!control.cancelled&&!blocked&&!control.blocked){
          round++;queue=again;again=[];next=0;
          if(LG)LG.info('keyless','Reading again areas that failed to load',{areas:queue.length,round:round,lanes:Math.min(RETRY_LANES,lanes.length)});
          await new Promise(function(r){setTimeout(r,2000*round);});
          await Promise.all(lanes.slice(0,RETRY_LANES).map(lane));
        }
      })();
      var finished=await Promise.all([chainWork,webWork]);
      if(stored.length)rows=dedupeDiscovery(rows.concat(stored),P);
      var webRows=rows.length;rows=P.mergeSites(mergeOfficialDiscovery(rows,finished[0],P));
      // Durable cache hits were already recorded, and official reads record their own observations.
      if(recs.some(function(r){return !r.cache&&!r.cancelled;})||cachedAreas>remembered.size)recordObserved(rows);
      if(LG){
        var el=Date.now()-started,sum=discoveryReport(recs.filter(function(r){return !r.retry;}),{elapsedMs:el,areas:areas.length,lanes:lanes.length,stations:webRows,priced:rows.filter(function(s){return s.prices&&s.prices[grade];}).length,officialMs:officialMs,errors:Array.from(new Set(errors)).slice(0,5),mem:{start:mem0,end:memNow(A)}});
        LG.info('keyless','Discovery finished',Object.assign({batch:batch,batchOff:!!control.batchOff,commandConcurrency:batch?conc:null,throttles:throttles,pageAreas:pageAreas,withOfficial:rows.length,cancelled:control.cancelled,blocked:blocked||!!control.blocked,retriedAreas:retried,retryRounds:round,stillFailed:recs.filter(function(r){return r.err&&!r.retry&&!r.cancelled&&!r.found;}).length,partialAreas:recs.filter(function(r){return r.err&&!r.retry&&!r.cancelled&&r.found;}).length},sum));
        // one row per area, in batches that fit a log entry: where each lane spent its time
        var cols='area, lane, start s, total ms, reader ms, list shown ms, last new row ms, stop, scrolls, rows, priced, in area, new, lean, full retry, retry ms, first stop, first rows, omitted graphics, omitted telemetry, feed height, feed scroll height, command pages, command rows, command ms, command fallback, cards parsed, cards skipped, scroll events, command reused, native read ms';
        var line=function(r){var d=r.d||{};return [r.i,r.lane,Math.round(r.at/1000),r.ms,d.elapsedMs==null?null:d.elapsedMs,d.firstFeedMs==null?null:d.firstFeedMs,d.lastGrowthMs==null?null:d.lastGrowthMs,r.cancelled?'cancel':r.retry?'retry':r.err?'error':r.cache?'cache':d.stopReason||'?',d.scrolls||0,d.read||0,d.priced||0,r.found||0,r.added||0,d.leanResources==null?null:!!d.leanResources,!!d.fullResourceRetry,d.retryElapsedMs||0,d.firstAttemptStopReason||'',d.firstAttemptRows||0,d.omittedGraphics||0,d.omittedTelemetry||0,d.feedHeight||0,d.feedScrollHeight||0,d.bulkPages||0,d.bulkRows||0,d.bulkMs||0,d.bulkFallback||'',d.cardsParsed||0,d.cardsSkipped||0,d.scrollEvents||0,!!d.commandReused,d.nativeReadMs||0];};
        for(var b=0;b<recs.length;){var from=b,block=[];while(b<recs.length){var row=line(recs[b]);if(block.length&&JSON.stringify({cols:cols,rows:block.concat([row])}).length>1800)break;block.push(row);b++;}LG.debug('keyless','Discovery areas '+(from+1)+'–'+b+' of '+recs.length,{cols:cols,rows:block});}
      }
      outcome=control.cancelled?'cancelled':blocked||control.blocked?'restricted':errors.length?'partial':'finished';
      return {stations:rows,errors:Array.from(new Set(errors)),details:details,blocked:blocked||!!control.blocked,blockedSite:control.blockedSite||'gasweb',cancelled:control.cancelled,areas:areas.length,reusedAreas:cachedAreas,completedAreas:done,websiteLoads:loads,apiCalls:0,partial:true,at:Date.now()};
    }finally{if(et)et.finish(outcome==='finished'&&cachedAreas<areas.length);clearInterval(timer);audit.finish(outcome);busy=null;releaseReaders();scanChanged();}
  }
  async function discover(areas,onProgress,grade,force){
    grade=grade||'regular';return refreshRemembered(await discover0(areas,onProgress,grade,force),onProgress,grade,force,areas);
  }
  // Price-only refresh of remembered cells. priceRefresh(false) skips it (a comparison batch planning with saved prices);
  // skipRefresh() stops a running one without cancelling the search it belongs to.
  var pricesOn=true,remembering=false,skipped=false;
  var refreshAsk=null;function askRefresh(fn){refreshAsk=typeof fn==='function'?fn:null;}
  function priceRefresh(on){pricesOn=on!==false;skipped=false;}
  function skipRefresh(){if(!remembering)return false;skipped=true;cancel();return true;}
  // 0.0.608 (owner): refreshing saved regular prices is discovery again: a command page answers every station and price
  // in an area as fast as a per-station refresh, so the website path re-reads (forced) the areas holding expired stations.
  // Other grades keep refreshKnown (their command pages need the signed-in companion; a regular rediscovery wouldn't help).
  async function rediscoverExpired(expired,areas,onProgress,grade){var P=root.__app.P,LG=root.FLog;
    var stale=areas.filter(function(a){return expired.some(function(s){return P.haversineMi(s.lat,s.lng,a.lat,a.lng)<=(a.radius||8);});});
    if(!stale.length)return null;
    var d=await discover0(stale,onProgress,grade,true),by=new Map((d.stations||[]).map(function(s){return [knownKey(s),s];})),found=0;
    var stations=expired.map(function(s){var n=by.get(knownKey(s));if(n)found++;return n||s;});
    // a finished read checked every expired station in those areas, listed again or not (a station Maps no longer lists,
    // or lists without a price, would otherwise send the same areas to discovery on every run)
    if(!d.cancelled&&!d.blocked&&(d.completedAreas||0)>=stale.length)expired.forEach(function(s){root.__app.KV.put('gasmeta',priceCheckKey(s,grade),{checkedAt:Date.now()});});
    if(LG)LG.info('keyless','Saved prices refreshed by discovery',{expired:expired.length,areas:stale.length,found:found,stations:(d.stations||[]).length,cancelled:!!d.cancelled,blocked:!!d.blocked});
    return {stations:stations,extra:d.stations||[],errors:d.errors||[],cancelled:!!d.cancelled,blocked:!!d.blocked,blockedSite:d.blockedSite,websiteLoads:d.websiteLoads||0,updated:found};}
  async function refreshRemembered(r,onProgress,grade,force,areas){var A=root.__app;
    if(root.StationStore&&!force&&pricesOn&&!skipped&&r.reusedAreas&&!r.blocked&&!r.cancelled){
      var expired=r.stations.filter(function(s){return needsPriceRefresh(s,grade,A.S.staleHours);});
      // the trip may ask first (a new trip: update saved prices now, or plan with them?)
      if(expired.length&&refreshAsk){var go=true;try{go=await refreshAsk({stations:expired.length,total:r.stations.length,grade:grade});}catch(e){go=true;}if(!go){skipped=true;r.pricesSkipped=true;return r;}}
      if(expired.length){remembering=true;var prices=null;try{if(Array.isArray(areas)&&grade==='regular')prices=await rediscoverExpired(expired,areas,onProgress,grade);if(!prices)prices=await refreshKnown(expired,onProgress,[],grade);}finally{remembering=false;}var by=new Map(prices.stations.map(function(s){return [knownKey(s),s];}));r.stations=r.stations.map(function(s){return by.get(knownKey(s))||s;});
        if(prices.extra){var have=new Set(r.stations.map(knownKey));prices.extra.forEach(function(s){var k=knownKey(s);if(!have.has(k)){have.add(k);r.stations.push(s);}});}r.errors=Array.from(new Set(r.errors.concat(prices.errors)));r.cancelled=prices.cancelled&&!skipped;r.pricesSkipped=skipped;r.blocked=prices.blocked;r.blockedSite=prices.blockedSite;r.websiteLoads+=prices.websiteLoads;r.priceUpdates=prices.updated;}
    }return r;
  }
  async function discoverAPI(areas,onProgress,grade,force){grade=grade||'regular';return refreshRemembered(await discoverAPI0(areas,onProgress,grade,force),onProgress,grade,force);}
  async function discoverAPI0(areas,onProgress,grade,force){
    if(busy)throw Error('A station lookup is already running');var A=root.__app,P=A.P,control={cancelled:false,wake:[],lanes:[]};busy=control;scanChanged();grade=grade||'regular';
    var rows=[],details=[],errors=[],next=0,done=0,reused=0,loads=0,halted=false;
    try{await Promise.all(Array.from({length:Math.min(4,Math.max(1,areas.length))},async function(){while(next<areas.length&&!control.cancelled&&!halted){var a=areas[next++],r,cached=!force&&root.StationStore&&(root.StationStore.covered(a,'places','all')||root.StationStore.covered(a,'gasweb',grade));
      if(cached){r={stores:root.StationStore.rows(a,'gas'),complete:true};reused++;}
      else {var wake,stopped=new Promise(function(resolve){wake=function(){resolve({cancelled:true});};control.wake.push(wake);});loads++;
       try{r=await Promise.race([call('fetchStationCell',A.S.apiKey,JSON.stringify(a.bounds),Number(A.S.monthlyCap)||0),stopped]);}catch(e){r={error:e.message};}finally{control.wake=control.wake.filter(function(f){return f!==wake;});}
       if(control.cancelled||r.cancelled)break;
       r.stores=(r.places||[]).map(function(s){var n=P.normalize(s);if(n&&root.PriceHistory)root.PriceHistory.stamp(n,Date.now());return n;}).filter(Boolean);
       if(root.StationStore){if(r.complete&&!r.error)root.StationStore.complete(a,'places','all',r.stores);else root.StationStore.observe(r.stores,'gas');}
       if(r.complete&&!r.error)r.stores.forEach(function(s){A.KV.put('gasmeta',priceCheckKey(s,grade),{checkedAt:Date.now()});});
      }
      rows=dedupeDiscovery(rows.concat(r.stores||[]),P);details.push({exhausted:!!r.complete,stopReason:cached?'remembered_cell':r.complete?'api_end':'partial'});if(r.error){errors.push(r.error);if(/cap reached|quota|Google Places error (?:40|429)/i.test(r.error))halted=true;}done++;
      if(onProgress)onProgress(done/Math.max(1,areas.length),'Stations · '+done+' / '+areas.length+' areas · '+reused+' remembered');
    }}));recordObserved(rows);return {stations:rows,errors:Array.from(new Set(errors)),details:details,areas:areas.length,completedAreas:done,reusedAreas:reused,websiteLoads:0,apiAreas:loads,cancelled:control.cancelled,at:Date.now()};
    }finally{busy=null;scanChanged();if(root.__apiCount)root.__apiCount();}
  }
  async function search(lat,lng,radius){
    if(busy)throw new Error('A keyless gas lookup is already running');
    var A=root.__app,P=A.P,a=area(lat,lng,radius),key=[a.lat.toFixed(3),a.lng.toFixed(3),a.radius].join('|');
    var cached=A.KV.get('gasweb',key,15*60000);
    if(cached)return cached.v;
    busy=true;scanChanged();
    try{
      var errors=[],open=[],web=[],details={area:a,apiCalls:0};
      // One bounded Overpass query, cached for a week. No route-wide fanout, no automatic retries.
      var o=A.KV.get('osm-fuel',key,7*864e5);
      if(o)open=o.v;
      else if(Date.now()-lastOsm<30000)errors.push('OpenStreetMap lookup cooling down; wait 30 seconds');
      else{
        lastOsm=Date.now();
        try{
          var day=new Date().toISOString().slice(0,10), q=A.KV.get('gasmeta','osm-budget'),budget=q&&q.v&&q.v.day===day?q.v:{day:day,calls:0,bytes:0};
          if(budget.calls>=20||budget.bytes>=5e6)throw new Error('Experimental daily limit reached; cached locations remain available');
          budget.calls++;A.KV.put('gasmeta','osm-budget',budget);
          var r=await call('fetchJson',osmUrl(a));
          if(r.error)throw new Error(r.error);
          budget.bytes+=(r.body||'').length*2;A.KV.put('gasmeta','osm-budget',budget);
          if((r.body||'').length>1000000)throw new Error('Area response too large; search a smaller area');
          var data=JSON.parse(r.body);open=normalizeOsm(data,a,P);if(data.remark)errors.push('OpenStreetMap returned partial data');else A.KV.put('osm-fuel',key,open);
        }
        catch(e){errors.push('OpenStreetMap: '+e.message);}
      }
      if(Date.now()-lastWeb<30000)errors.push('Google web lookup cooling down; wait 30 seconds');
      else{
        lastWeb=Date.now();
        try{var args={url:webUrl(a)},g=homeCompanion(A,args)?await root.Companion.read(A.S,'gasweb',args):await call('siteRead','gasweb',JSON.stringify(args));web=g.stores||[];web.forEach(function(s){Object.keys(s.prices||{}).forEach(function(k){s.prices[k].observedAt=Date.now();});});details.google=g.detail||{};if(g.error)errors.push(g.error);if(g.blocked)details.blocked=true;}
        catch(e){errors.push('Google Maps web: '+e.message);}
      }
      var result={stations:merge(open,web,a,P),errors:errors,detail:details,partial:true};
      details.openStations=open.length;details.webStations=web.length;
      details.priced=result.stations.filter(function(s){return s.prices.regular;}).length;
      if(!errors.length)A.KV.put('gasweb',key,result);
      if(root.FLog)FLog.info('keyless','Nearby regular lookup',details);
      return result;
    }finally{busy=null;scanChanged();}
  }
  // Successful checks are separate from price observations: no result must not make
  // an old pump price look current, or make every vehicle repeat the same check.
  // A refresh read checked its stations when the page loaded and answered. The reader marks every reply partial
  // (search results are never a full catalog), so judge by its code: 'limited' = read, 'no_prices' = read, none posted.
  function priceChecked(r){return !!r&&!r.blocked&&!r.cancelled&&(!r.error||r.code==='no_prices')&&(!r.partial||r.code==='limited'||r.code==='no_prices');}
  function priceCheckKey(s,grade){return 'price-check-v1|'+grade+'|'+knownKey(s);}
  function needsPriceRefresh(s,grade,hours){
    var A=root.__app;if(A.P.priceFresh(s.prices&&s.prices[grade],hours))return false;
    return !A.KV.get('gasmeta',priceCheckKey(s,grade),Math.max(1,+hours||24)*3600e3);
  }
  async function refreshKnown(known,onProgress,priority,grade){
    grade=grade||'regular';if(!root.__app.P.GRADES[grade])throw new Error('Unsupported fuel grade');
    if(busy)throw new Error('A keyless lookup is already running');
    var A=root.__app,lanes=limitLanes(A,readerKeys(readerCount(A))),control={cancelled:false,wake:[],lanes:lanes};busy=control;scanChanged();
    var P=A.P,groups=knownAreas(known,P,priority),rows=new Map(),errors=[],reads=0,blocked=false,start=Date.now();
    var neighbors=stationNeighbors(known);
    function nearby(w){return neighbors(w).some(function(s){return P.haversineMi(s.lat,s.lng,w.lat,w.lng)<=officialRadius(w);});}
    var priceAgeHours=+(A.S||{}).staleHours||24;
    var cached=groups.map(function(g){var key='known-v3|'+grade+'|'+[g.lat.toFixed(4),g.lng.toFixed(4)].join('|')+'|'+JSON.stringify(g.stations.map(knownKey).sort()),hit=A.KV.get('gasweb',key,Math.min(15*60000,priceAgeHours*3600e3));if(hit&&(hit.v.stores||[]).some(function(s){var p=s.prices&&s.prices[grade];return p&&!P.priceFresh(Object.assign({},p,{observedAt:p.observedAt||hit.t}),priceAgeHours);}))hit=null;return {g:g,key:key,cache:hit};});
    // Dedicated readers; never overlap requests on the same WebView.
    var ordered=cached.filter(function(x){return x.cache;}).concat(cached.filter(function(x){return !x.cache;}));
    var next=0,done=0,samples=0,totalMs=0,active=new Map(),remaining=ordered.reduce(function(n,x){return n+!x.cache;},0);
    var etaEngine=root.__tripETA,etaRefresh=etaEngine&&etaEngine.begin('refresh','refresh|'+grade+'|'+Math.min(16,lanes.length),cached.filter(function(x){return !x.cache;}).length,10000/Math.max(1,Math.min(16,lanes.length)),'Refreshing prices ('+cached.filter(function(x){return !!x.cache;}).length+' cached areas)');
    var audit=scanAudit(A,'refresh',lanes,groups.length,control),outcome='failed';
    var pool=readerPool(A,lanes,control,audit,function(){return next<ordered.length&&!blocked;});
    function report(){
      var average=samples?totalMs/samples:null;
      var work=average==null?null:remaining*average;
      if(work!=null)active.forEach(function(t){work+=Math.max(1000,average-(Date.now()-t));});
      var eta=work==null?null:Math.ceil(work/Math.min(useBatch?CMD_BATCH:pool.target(),remaining+active.size||1)/1000);
      var text=control.cancelled?'Cancelling; keeping completed prices':!done?'Preparing… · '+ordered.length+' areas to check':'Refreshing saved prices · '+done+'/'+ordered.length+' areas';
      text+=' · '+(eta==null?'Estimating time…':eta>=60?'~'+Math.ceil(eta/60)+' min remaining':'~'+eta+' sec remaining');
      text=pausedText(control)||text;if(onProgress)onProgress(ordered.length?done/ordered.length:1,text,{completed:done,total:ordered.length,remainingSeconds:eta});
    }
    control.report=report;var ticker=setInterval(function(){report();audit.tick();},1000);
    var chain=officialReader(control,function(){reads++;},function(e){errors.push(e);});
    // One request at a time per reader page (lanes can share a page in batch mode).
    var locks={};
    function withKey(key,fn){var p=locks[key]?locks[key].then(function(){return fn();}):Promise.resolve(fn());var q=locks[key]=p.catch(function(){}).then(function(){if(locks[key]===q)delete locks[key];});return p;}
    function read(key,args){return withKey(key,function(){if(control.cancelled||blocked||control.blocked)return {cancelled:true};reads++;return scanRead(control,key,args);});}
    // Regular prices: many areas per read on one search page (like discovery). Unanswered areas fall back to read().
    var useBatch=batchable(A,grade),batchOff=false,bq=[],bTimer=null,bConc=CMD_CONC,bHold=0,bRunning=false,batchReads=0,batchFallbacks=0,batchThrottles=0;
    function batchRead(args){return new Promise(function(res){bq.push({args:args,res:res});kick();});}
    function kick(){if(bRunning)return;if(bq.length>=CMD_BATCH)flush();else if(bq.length&&!bTimer)bTimer=setTimeout(flush,150);}
    async function flush(){
      clearTimeout(bTimer);bTimer=null;if(bRunning||!bq.length)return;bRunning=true;
      var items=bq.splice(0,CMD_BATCH);
      try{
        if(bHold>Date.now())await new Promise(function(f){var w=function(){f();};control.wake.push(w);setTimeout(f,bHold-Date.now());});
        if(control.cancelled||blocked||control.blocked){items.forEach(function(i){i.res({cancelled:true});});return;}
        var r=await withKey(lanes[0],async function(){reads++;batchReads++;try{return await scanRead(control,lanes[0],{url:items[0].args.url,mode:'discover',grade:grade||'regular',searchMethod:A.S&&A.S.keylessSearchMethod||'commands100',maxRate:searchRate(A),concurrency:bConc,budgetMs:120000,areas:items.map(function(i){return {url:i.args.url,area:i.args.area};})});}catch(e){return {error:e.message};}});
        if(r&&r.cancelled){items.forEach(function(i){i.res({cancelled:true});});return;}
        if(!r||!Array.isArray(r.cells)||r.code==='no_template'){
          var first=r&&r.cells&&r.cells[0]&&!r.cells[0].notStarted?r.cells[0]:null;
          batchOff=true;if(root.FLog)root.FLog.info('keyless','Price refresh: command page unavailable, using website readers',{code:r&&r.code||null,error:r&&r.error||null});
          items.forEach(function(i,j){i.res(j===0&&first?first:{fallback:true});});
          bq.splice(0).forEach(function(i){i.res({fallback:true});});return;
        }
        var slow=false;
        items.forEach(function(i,j){var c=r.cells[j]||{notStarted:true};
          if(c.notStarted||c.code==='throttled'){if(c.code==='throttled')slow=true;bq.unshift(i);return;}
          if(c.code==='command_reload'){batchFallbacks++;i.res({fallback:true});return;}
          i.res(c);});
        if(slow){batchThrottles++;bConc=Math.max(CMD_MIN,Math.floor(bConc/2));bHold=Date.now()+THROTTLE_WAIT;if(root.FLog)root.FLog.warn('keyless','Google is slowing searches: fewer at a time',{concurrency:bConc,throttles:batchThrottles,refresh:true});}
      }finally{bRunning=false;kick();}
    }
    async function areaRead(x,key){
      var official=x.g.stations.some(function(s){return s.brand==='walmart'||s.brand==='murphy';})?await chain(x.g.stations,[],false,false):[];
      if(control.blocked)return {blocked:true,blockedSite:control.blockedSite,stores:official};
      if(control.cancelled||blocked)return {cancelled:true};
      var suppliedAt=Date.now(),complete=updateKnown(x.g.stations,official,P,suppliedAt,grade);
      if(official.length&&complete.updated===x.g.stations.length)return {stores:official};
      var args={url:webUrl(area(x.g.lat,x.g.lng,8)),area:{lat:x.g.lat,lng:x.g.lng,radius:8},grade:grade,targets:x.g.stations.map(function(s){return {id:s.id,featureId:s.featureId,brand:s.brand,lat:s.lat,lng:s.lng,address:s.address};})};
      var g0=Date.now(),gr=useBatch&&!batchOff?await batchRead(args):{fallback:true};
      if(gr.fallback){
      g0=Date.now();gr=await read(key,args);
      if(gr&&!gr.cancelled&&!gr.blocked)pool.outcome(!retryable(gr),Date.now()-g0);
      }
      if(retryable(gr)&&!control.cancelled){
        g0=Date.now();gr=await read(key,args);
        if(gr&&!gr.cancelled&&!gr.blocked)pool.outcome(!retryable(gr),Date.now()-g0);
      }
      // Keep trusted official records separate; do not transfer a regular label to another grade.
      var supplied=new Set(complete.stations.filter(function(s){return s.prices&&s.prices[grade]&&s.prices[grade].observedAt===suppliedAt;}).map(knownKey));
      var google=(gr.stores||[]).filter(function(w){return !x.g.stations.some(function(s){return s.brand===(P.detectBrand(w.name,w.website)||w.brand)&&supplied.has(knownKey(s))&&P.haversineMi(s.lat,s.lng,w.lat,w.lng)<0.1;});});
      return Object.assign({},gr,{stores:official.concat(google),error:gr.code==='no_prices'&&official.some(function(s){return s.prices[grade];})?null:gr.error});
    }
    try{
      async function lane(key,id){id=id||key;while(next<ordered.length&&!blocked&&!control.blocked&&!control.cancelled){
        if(!useBatch&&lanes.indexOf(key)>=pool.target()&&!await pool.permit(key))break;
        if(next>=ordered.length||blocked||control.blocked||control.cancelled)break;
        var x=ordered[next++],r,at;
        if(x.cache){r=x.cache.v;at=x.cache.t;}
        else{
          remaining--;
          var began=Date.now(),wake;
          active.set(id,began);audit.begin(id);
          var stopped=new Promise(function(resolve){wake=function(){resolve({cancelled:true});};control.wake.push(wake);});
          try{r=await Promise.race([areaRead(x,key),stopped]);}
          catch(e){r={error:e.message};}
          finally{active.delete(id);audit.end(id);control.wake=control.wake.filter(function(f){return f!==wake;});}
          if(r.cancelled){if(r.code==='renderer'){errors.push(r.error||'Website renderer stopped');cancel();}break;}
          samples++;totalMs+=Date.now()-began;
          at=Date.now();
          if(r.blocked){blocked=true;control.blockedSite=r.blockedSite||'gasweb';errors.push(r.error||'Website restricted the refresh');}
          if(r.error)errors.push(r.error);
          // Cache is scoped to this exact target set, including early-complete replies.
          if((!r.error||r.code==='no_prices')&&!r.blocked)A.KV.put('gasweb',x.key,Object.assign({},r,{stores:(r.stores||[]).filter(nearby)}));
        }
        var added=(r.stores||[]).filter(nearby);
        if(priceChecked(r))x.g.stations.forEach(function(s){A.KV.put('gasmeta',priceCheckKey(s,grade),{checkedAt:at});});
        added.forEach(function(w){var id=w.placeId||w.featureId||w.id,old=rows.get(id);if(!old||old.observedAt<=at)rows.set(id,Object.assign({},w,{observedAt:at}));});
        // Flush successful observations after each area, not after a twenty-minute batch.
        if(root.PriceHistory&&added.length){
          var persistAt=Date.now();
          var localKnown=Array.from(new Set(added.flatMap(function(w){return neighbors(w).filter(function(s){return P.haversineMi(s.lat,s.lng,w.lat,w.lng)<=officialRadius(w);});})));
          var localNeighbors=stationNeighbors(localKnown);
          var localWeb=Array.from(rows.values()).filter(function(w){return localNeighbors(w).some(function(s){return P.haversineMi(s.lat,s.lng,w.lat,w.lng)<=officialRadius(w);});});
          var checkpoint=updateKnown(localKnown,localWeb,P,null,grade);
          if(checkpoint.changedStations.length)recordObserved(checkpoint.changedStations);
          audit.persist(Date.now()-persistAt);
        }
        done++;if(etaRefresh)etaRefresh.progress(samples);audit.complete(!!x.cache);
        report();
      }}
      report();
      // Batch mode: enough lanes waiting to fill a batch; each falls back on its own reader page.
      if(useBatch)await Promise.all(Array.from({length:Math.max(lanes.length,CMD_BATCH*2)},function(_,i){return lane(lanes[i%lanes.length],'b'+i);}));
      else await Promise.all(lanes.map(function(k){return lane(k);}));
      // Overlapping areas can return the same Google station. Keep one row before matching.
      var web=Array.from(rows.values());
      var result=updateKnown(known,web,P,null,grade);
      result.cancelled=control.cancelled;result.completedAreas=done;
      if(result.changedStations.length)recordObserved(result.changedStations);
      delete result.changedStations;
      result.total=new Set(known.map(knownKey)).size;result.retained=result.total-result.updated;result.errors=Array.from(new Set(errors));result.blocked=blocked;result.websiteLoads=reads;result.areas=groups.length;result.apiCalls=0;result.at=Date.now();
      result.grade=grade;
      result.blockedSite=control.blockedSite;
      if(samples)A.KV.put('gasmeta','timing|'+grade,{averageAreaMs:Math.round(totalMs/samples),samples:samples,at:Date.now()});
      if(root.FLog)FLog.info('keyless','Saved trip price refresh',{updated:result.updated,total:result.total,retained:result.retained,websiteLoads:reads,areas:groups.length,readerConcurrency:lanes.length,batch:useBatch,batchOff:batchOff,batchReads:batchReads,batchFallbacks:batchFallbacks,throttles:batchThrottles,averageAreaMs:samples?Math.round(totalMs/samples):null,blocked:blocked,errors:errors,elapsedMs:Date.now()-start});
      outcome=control.cancelled?'cancelled':blocked||control.blocked?'restricted':errors.length?'partial':'finished';
      return result;
    }finally{if(etaRefresh)etaRefresh.finish(outcome==='finished');clearInterval(ticker);audit.finish(outcome);busy=null;releaseReaders();scanChanged();}
  }
  function recordObserved(stations){if(root.StationStore)root.StationStore.observe(stations,'gas');if(!root.PriceHistory)return;root.PriceHistory.observe(stations.map(function(s){var prices={};Object.keys(s.prices||{}).forEach(function(g){if(s.prices[g].observedAt)prices[g]=s.prices[g];});return Object.assign({},s,{prices:prices});}));}
  function estimate(known,grade){
    var A=root.__app,groups=knownAreas(known,A.P),o=A.KV.get('gasmeta','timing|'+(grade||'regular')),ms=o&&o.v.averageAreaMs||10000;
    var readers=readerCount(A);return {areas:groups.length,seconds:Math.ceil(groups.length*ms/readers/1000),measured:!!o,readers:readers};
  }
  root.KeylessGas=Object.assign(math,{search:search,discover:discover,discoverAPI:discoverAPI,refreshKnown:refreshKnown,needsPriceRefresh:needsPriceRefresh,priceChecked:priceChecked,priceRefresh:priceRefresh,askRefresh:askRefresh,skipRefresh:skipRefresh,cancel:cancel,estimate:estimate,isBusy:function(){return !!busy;},onVerified:verified,isPaused:function(){return !!(busy&&busy.pause);}});
})(typeof window!=='undefined'?window:globalThis);
