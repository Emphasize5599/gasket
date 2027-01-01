/* Offline charger inventory + optional, route-scoped provider updates. No invented live tariffs. */
(function(root){'use strict';
 var A=root.__app,S=A.S,N=A.N,KV=A.KV,esc=A.esc,HOUR=3600e3,DAY=24*HOUR,pending=new Map(),downloadPromise=null;
 function call(){return root.__trip.call.apply(null,arguments);}
 function params(o){return Object.keys(o).map(function(k){return k+'='+encodeURIComponent(o[k]);}).join('&');}
 function identity(provider,key){var h=2166136261;for(var i=0;i<key.length;i++){h^=key.charCodeAt(i);h=Math.imul(h,16777619);}return provider+'|'+(h>>>0).toString(16);}
 function usage(provider,key){var o=KV.get('chargerusage',identity(provider,key));return o&&o.v||{attempts:[]};}
 function before(provider,key){var u=usage(provider,key),now=Date.now();u.attempts=(u.attempts||[]).filter(function(t){return now-t<DAY;});
  var demo=provider==='doe'&&key==='DEMO_KEY',hour=u.attempts.filter(function(t){return now-t<HOUR;});
  if(u.until>now||(demo&&(u.attempts.length>=49||hour.length>=29)))throw new Error(provider==='ocm'?'Open Charge Map provider limit: using saved data while requests are paused.':'Charger provider limit: using saved data. DEMO_KEY allows 30/hour and 50/day per public IP; a free personal key raises the allowance.');
  u.attempts.push(now);KV.put('chargerusage',identity(provider,key),u);if(root.__apiCount)root.__apiCount();
 }
 function after(provider,key,r){var u=usage(provider,key);u.remaining=r.remaining==null?u.remaining:r.remaining;u.limit=r.limit==null?u.limit:r.limit;u.checked=Date.now();if(r.remaining!=null)u.reportedAt=u.checked;
  // A 429 does not identify which demo allowance was exhausted. Do not claim an exact reset time.
  if(r.status===429||/\b429\b/.test(r.error||''))u.until=Date.now()+(key==='DEMO_KEY'?DAY:HOUR);
  KV.put('chargerusage',identity(provider,key),u);if(root.__apiCount)root.__apiCount();
 }
 function meterRows(){var now=Date.now(),key=String(S.nrelKey||'').trim()||'DEMO_KEY',demo=key==='DEMO_KEY',u=usage('doe',key),day=(u.attempts||[]).filter(function(t){return now-t<DAY;}),hour=day.filter(function(t){return now-t<HOUR;}),rows=[],doe=(S.evUseDOE!==false&&(key!=='DEMO_KEY'||day.length||S.fuelMode==='ev'))||S.fuelMode==='h2';
  if(doe){var cap=demo?30:(+u.limit>0&&+u.limit<1e7?+u.limit:1000),near=now-(u.reportedAt||0)<HOUR&&u.remaining!=null&&+u.remaining<=cap*.15;rows.push({provider:'doe',tag:'DOE',text:hour.length+' / '+cap+' h',title:'DOE requests on this phone in the last rolling hour; '+(demo?'demo allowance is per public IP, shared with other devices':u.limit?'provider-reported personal-key allowance':'default personal-key allowance')+'.'+(u.remaining!=null?' Provider last reported '+u.remaining+' remaining.':''),high:hour.length>=cap*.85||u.until>now||near});if(demo)rows.push({provider:'doe',tag:'DOE',text:day.length+' / 50 d',title:'DOE demo requests on this phone in the last rolling 24 hours; 50/day per public IP. Other devices may also use this allowance.',high:day.length>=50*.85||u.until>now});}
  if(S.evUseOCM&&String(S.ocmKey||'').trim()){var o=usage('ocm',String(S.ocmKey).trim()),n=(o.attempts||[]).filter(function(t){return now-t<DAY;}).length;rows.push({provider:'ocm',tag:'OCM',text:n+' · 24h',title:'Open Charge Map requests on this phone in the last rolling 24 hours. No fixed public allowance is advertised; fair-use restrictions apply.'+(o.remaining!=null?' Provider last reported '+o.remaining+' remaining.':''),high:o.until>now});}
  return rows;
 }
 function quotaText(){var key=String(S.nrelKey||'').trim()||'DEMO_KEY',u=usage('doe',key),now=Date.now(),day=(u.attempts||[]).filter(function(t){return now-t<DAY;}),hour=day.filter(function(t){return now-t<HOUR;});return 'DOE requests on this phone: '+hour.length+' in the last hour · '+day.length+' in 24 hours.'+(u.remaining!=null?' Provider last reported '+u.remaining+' remaining.':'')+' Other devices on your network may also use the demo allowance.';}
 async function inventory(boxes){if(!N.chargerInventory)return null;var r=await call('chargerInventory','query',JSON.stringify(boxes));if(r.error)throw new Error(r.error);return r.count>0?r:null;}
 // One small box per stretch of the route (≤ STEP mi each, padded by the corridor). 17-point groups of a simplified line
 // could span hundreds of miles on a straight interstate: those boxes held 20,000+ chargers ("Charger area too large").
 function boxes(points,mi){var result=[],pad=mi/69,len=0,i;for(i=1;i<points.length;i++)len+=Math.hypot(points[i].lat-points[i-1].lat,(points[i].lng-points[i-1].lng)*Math.cos(points[i].lat*Math.PI/180))*69;
  var step=Math.max(8,len/2500);if(points.length===1)points=[points[0],points[0]];
  for(i=1;i<points.length;i++){var a=points[i-1],b=points[i];if(Math.abs(b.lng-a.lng)>180)throw new Error('Offline charger lookup across the date line is not supported yet.');
   var d=Math.hypot(b.lat-a.lat,(b.lng-a.lng)*Math.cos(b.lat*Math.PI/180))*69,n=Math.max(1,Math.ceil(d/step));
   for(var k=0;k<n;k++){var p=a.lat+(b.lat-a.lat)*k/n,q=a.lng+(b.lng-a.lng)*k/n,p2=a.lat+(b.lat-a.lat)*(k+1)/n,q2=a.lng+(b.lng-a.lng)*(k+1)/n,south=Math.min(p,p2),north=Math.max(p,p2),dx=pad/Math.max(.05,Math.cos(Math.max(Math.abs(south),Math.abs(north))*Math.PI/180));
    result.push([south-pad,north+pad,Math.min(q,q2)-dx,Math.max(q,q2)+dx]);}}
  return result;}
 async function localRoute(model,mi){return inventory(boxes(root.AltFuel.routePoints(model.pts||[]),mi+.2));}
 async function localNear(lat,lng,mi){var pad=mi/69,dx=pad/Math.max(.05,Math.cos(lat*Math.PI/180));return inventory([[lat-pad,lat+pad,lng-dx,lng+dx]]);}
 function encode(points){var prev=[0,0],s='';points.forEach(function(p){[p.lat,p.lng].forEach(function(v,i){var n=Math.round(v*1e5),d=n-prev[i];prev[i]=n;d=d<0?~(d<<1):d<<1;while(d>=32){s+=String.fromCharCode((32|(d&31))+63);d>>=5;}s+=String.fromCharCode(d+63);});});return s;}
 function normOCM(o){
  var ad=o.AddressInfo||{},status=o.StatusType||{},usage=o.UsageType||{};
  if(!Number.isSafeInteger(+o.ID)||+o.ID<=0||!Number.isFinite(ad.Latitude)||!Number.isFinite(ad.Longitude)||Math.abs(ad.Latitude)>90||Math.abs(ad.Longitude)>180||status.IsOperational!==true||usage.IsAccessKeyRequired===true||usage.IsMembershipRequired===true)return null;
  // Unknown/private usage is not a public-road-trip stop. 1=public, 4=public membership, 5=public pay-at-location.
  if([1,4,5].indexOf(+o.UsageTypeID)<0)return null;
  var units=[],plugs=[],counts={dc_fast:0,'2':0,'1':0};
  (o.Connections||[]).forEach(function(c){var p={1:'J1772',2:'CHADEMO',27:'TESLA',32:'J1772COMBO'}[c.ConnectionTypeID],lv=c.CurrentTypeID===30?'dc_fast':c.LevelID===1?'1':c.LevelID===2?'2':null;
   if(!p||!lv||c.StatusType&&c.StatusType.IsOperational===false)return;var n=Math.max(1,+c.Quantity||1),kw=+c.PowerKW||0,conn={};conn[p]={port_count:n,power_kw:kw};units.push({charging_level:lv,connectors:conn});counts[lv]+=n;if(plugs.indexOf(p)<0)plugs.push(p);
  });
  if(!units.length)return null;
  var powers=units.filter(function(u){return !counts.dc_fast||u.charging_level==='dc_fast';}).map(function(u){return Math.max.apply(null,Object.keys(u.connectors).map(function(p){return u.connectors[p].power_kw;}));}),best=Math.max.apply(null,powers);
  return {id:'ocm'+o.ID,brand:'ev',name:ad.Title||'EV charger',lat:ad.Latitude,lng:ad.Longitude,country:ad.Country&&ad.Country.ISOCode||(+ad.CountryID===2?'US':''),address:[ad.AddressLine1,ad.Town,ad.StateOrProvince,ad.Postcode].filter(Boolean).join(', '),network:o.OperatorInfo&&o.OperatorInfo.Title||'',dc:counts.dc_fast,l2:counts['2'],l1:counts['1'],units:units,plugs:plugs,kw:best||50,kwEst:!best,pricing:String(o.UsageCost||'').trim(),hours:ad.AccessComments||'',status:'E',phone:ad.ContactTelephone1||'',prices:{},confirmed:o.DateLastVerified||'',source:'Open Charge Map',sourceUrl:'https://openchargemap.org/site/poi/details/'+o.ID,provider:o.DataProvider&&o.DataProvider.Title||'Open Charge Map',license:o.DataProvider&&o.DataProvider.License||'',dataUpdated:o.DateLastStatusUpdate||''};
 }
 function merge(base,extra){var out=base.slice(),cells=new Map(),byId=new Map();function cell(s){return Math.floor(s.lat*500)+','+Math.floor(s.lng*500);}function network(s){return String(s.network||'').toLowerCase().replace(/supercharger|network|charging/g,'').replace(/[^a-z0-9]/g,'');}out.forEach(function(s){byId.set(s.id,s);var k=cell(s);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(s);});
  extra.forEach(function(s){var match=byId.get(s.id),x=Math.floor(s.lat*500),y=Math.floor(s.lng*500);
   if(!match)for(var i=-1;i<=1;i++)for(var j=-1;j<=1;j++)(cells.get((x+i)+','+(y+j))||[]).forEach(function(t){var close=A.P.haversineMi(t.lat,t.lng,s.lat,s.lng)<.035,address=String(t.address||'').toLowerCase().replace(/[^a-z0-9]/g,''),sameAddress=address&&address===String(s.address||'').toLowerCase().replace(/[^a-z0-9]/g,''),name=String(t.name||'').toLowerCase().replace(/[^a-z0-9]/g,''),nt=network(t),ns=network(s);if(close&&(!nt||!ns||nt===ns)&&(sameAddress||name&&name===String(s.name||'').toLowerCase().replace(/[^a-z0-9]/g,''))&&(t.plugs||[]).some(function(p){return s.plugs.indexOf(p)>=0;}))match=t;});
   // Do not add port counts across catalogs: these can be the same physical ports. Preserve alternate evidence.
   if(match){if(match.id===s.id)Object.assign(match,s);else{match.alternateSources=(match.alternateSources||[]).concat([{source:s.source,provider:s.provider,license:s.license,url:s.sourceUrl,pricing:s.pricing,updated:s.dataUpdated}]);if(!match.pricing&&s.pricing){match.pricing=s.pricing;match.pricingSource=s.source;match.pricingUpdated=s.dataUpdated;}}}
   else{out.push(s);byId.set(s.id,s);var k=cell(s);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(s);}
  });return out;
 }
 // A charger's price from its published text (DOE / OCM notes, not live): every "$ per kWh" figure (the highest of
 // time-of-day / membership / range prices), else a per-hour or per-minute charging rate turned into $/kWh at the
 // charger's speed (an estimate), else "Free". Parking / idle fees aren't charging prices; USD (US records) only.
 function tariff(st,fallback,kw,arrivalAt){var np=st.netPrice;
  if(st.tariffV2&&root.EVTariffs){var q=root.EVTariffs.quote(st.tariffV2.offer,arrivalAt);if(q)np=Object.assign({},np,q,{t:st.tariffV2.t,src:st.tariffV2.source,label:(st.tariffV2.sourceLabel||st.tariffV2.source)+' published guest rate'+(!q.complete?' · energy only; fees unverified':q.conservative?' · upper estimate; arrival-time rate unverified':'')});else return {known:false,complete:false,price:null,estimated:true,label:'No applicable published tariff for this date',updated:null};}
  if(np&&typeof np.rate==='number'&&isFinite(np.rate)&&np.rate>=0&&(np.rate>0||np.free===true)){var at=+kw||+st.kw||0,upd=np.t?new Date(np.t).toISOString():null;   // the network's own published price (EVPrices) wins
   if(np.uom==='kwh')return {known:true,complete:np.complete!==false,price:Math.round(np.rate*1000)/1000,fee:np.fee||0,estimated:!!(np.estimated||np.conservative||np.fee||np.parking||np.extraFees),label:np.label+' (not live)',updated:upd,network:np.src};
   if(at>0)return {known:true,price:Math.round((np.uom==='min'?np.rate*60:np.rate)/(at*0.8)*1000)/1000,estimated:true,perTime:true,label:np.label+' per '+(np.uom==='min'?'minute':'hour')+' at ~'+Math.round(at*0.8)+' kW (estimate, not live)',updated:upd,network:np.src};}
  var text=String(st.pricing||'').replace(/\s+/g,' ').trim(),us=st.country==='US',afdc=(st.pricingSource||st.source)==='DOE AFDC';
  var parts=text.split(/[;,]|\s\+\s|\bplus\b/i).map(function(x){return x.trim();}).filter(Boolean),charge=parts.filter(function(x){return !/park|lot\b|garage|idle|idling|overstay|after\s+\d+\s*(?:min|hour|hr)/i.test(x);});
  var nums=function(re){var out=[];charge.forEach(function(x){var m;re.lastIndex=0;while((m=re.exec(x)))out.push(+(m[2]||m[1]));});return out.filter(function(v){return v>=0&&v<5;});};
  var kwh=us?nums(/\$\s*(\d*\.?\d+)(?:\s*-\s*\$?\s*(\d*\.?\d+))?\s*(?:\/|per|a)\s*kwh?\b/gi):[],fee=/(?:session|activation|connection|service|plug-?in|start)\s*fee|per session/i.test(charge.join(' ')),one=function(v,label,est){return {known:true,price:Math.round(v*1000)/1000,estimated:!!est,label:label,updated:st.pricingUpdated||null};};
  if(kwh.length){var hi=Math.max.apply(null,kwh),many=kwh.some(function(v){return v!==hi;});return one(hi,(many?'Highest published rate':'Published charger rate')+(fee?' + a session fee not included':'')+' (not live)',fee);}
  var power=+kw||+st.kw||0,hr=us?nums(/\$\s*(\d*\.?\d+)(?:\s*-\s*\$?\s*(\d*\.?\d+))?\s*(?:\/|per|an?)\s*(?:hour|hr)\b/gi):[],mn=us?nums(/\$\s*(\d*\.?\d+)(?:\s*-\s*\$?\s*(\d*\.?\d+))?\s*(?:\/|per|a)\s*min(?:ute)?\b/gi):[];
  if(power>0&&(hr.length||mn.length)){var perH=Math.max.apply(null,hr.concat(mn.map(function(v){return v*60;})));return Object.assign(one(perH/(power*0.8),'Published '+(hr.length?'hourly':'per-minute')+' rate at ~'+Math.round(power*0.8)+' kW (estimate, not live)',true),{perTime:true});}
  var free=afdc?/^free\b(?!\s*park)/i.test(text)&&!/\$\s*\d/.test(charge.join(' ')):/^free charging[.;]?$/i.test(text);
  if(free)return one(0,'Published as free (not live)',false);
  return {known:false,price:fallback,estimated:true,label:'Your charging-price estimate',updated:null};}
 function restRate(st,kw,arrivalAt){
  var q=tariff(st,null,kw,arrivalAt);
  return q.known&&!q.perTime&&Number.isFinite(q.price)&&q.price>=0&&q.price<=10?q:null;
 }
 function potentiallyComplimentary(st,kw){
  var price=tariff(st,null,kw),text=String(st.pricing||'').replace(/\b(?:free|complimentary)\s+parking\b/gi,'');
  if(price.known&&price.price===0||/complimentar|\bfree\s+(?:charging|for|to|with)\b|\b(?:charging|charger)\b.{0,20}\bfree\b/i.test(text))return true;
  if(/^\s*free\b(?!\s+parking)/i.test(text))return true;
  if(price.known&&price.price>0)return false;
  return !!(root.AltFuel&&root.AltFuel.NET_HOSTED&&root.AltFuel.NET_HOSTED.some(function(group){return group[0]===root.AltFuel.netGroup(st);}));
 }
 // What chargers along a route publish: the median paid $/kWh for fast (DC) and slower (AC) chargers, n of each
 function routeRates(list){var dc=[],ac=[];list.forEach(function(x){var t=tariff(x.st,null,x.kw);if(t.price>0&&t.label.indexOf('rate')>=0)(x.dc?dc:ac).push(t.price);});
  var med=function(a){if(a.length<3)return null;a=a.slice().sort(function(p,q){return p-q;});var k=a.length>>1;return a.length%2?a[k]:(a[k-1]+a[k])/2;};
  return {dc:med(dc),ac:med(ac),all:med(dc.concat(ac)),nDc:dc.length,nAc:ac.length};}
 async function ocmRoute(model,mi,force){
  if(!root.StationStore||!root.Trip||!model.cum)return ocmRouteFetch(model,mi,force);
  var scope='ocm-all',runs=StationStore.uncoveredRuns(model,Trip,scope,mi,force),known=StationStore.activeRows(StationStore.routeRows([model],Trip,mi,'ev',StationStore.priceScope(root.Garage&&Garage.car())),scope);
  for(var i=0;i<runs.length;i++){try{var rows=await ocmRouteFetch(runs[i],mi,force);known=merge(known,rows);if(StationStore.observe(rows,'ev')!==false)StationStore.rememberRoute(scope,root.AltFuel.routePoints(runs[i].pts),mi+.2,rows.map(function(s){return s.id;}));}catch(e){e.stations=merge(known,e.stations||[]);throw e;}}return StationStore.activeRows(known,scope);
 }
 async function ocmRouteFetch(model,mi,force){var key=String(S.ocmKey||'').trim();if(!key)throw new Error('Open Charge Map is enabled but needs its free personal key in Settings → Connections.');
  var line=encode(root.AltFuel.routePoints(model.pts||[])),ck='ocm-route-v1|'+mi+'|'+line,cached=!force&&KV.get('afdc',ck,DAY);if(cached)return cached.v;
  if(pending.has(ck))return pending.get(ck);
  var task=(async function(){var all=[],last=0;for(var page=0;page<20;page++){
   before('ocm',key);var r=await call('fetchChargerApi','ocm',key,params({output:'json',polyline:line,distance:mi+.2,distanceunit:'Miles',maxresults:1000,sortby:'id_asc',greaterthanid:last,opendata:true,verbose:true,compact:false,includecomments:false,client:'Gasket'}));after('ocm',key,r);if(r.error){var e=new Error('Open Charge Map update failed ('+(r.status||'connection')+'); saved chargers remain available.');e.stations=all;throw e;}
   var rows;try{rows=JSON.parse(r.body);}catch(e){throw new Error('Open Charge Map sent an unreadable answer.');}if(!Array.isArray(rows))throw new Error('Open Charge Map sent an unsuccessful answer.');
   all=all.concat(rows.map(normOCM).filter(Boolean));if(rows.length<1000){KV.put('afdc',ck,all);return all;}var next=Math.max.apply(null,rows.map(function(s){return +s.ID||0;}));if(next<=last)break;last=next;
  }var e=new Error('Open Charge Map coverage is incomplete; more results remain.');e.stations=all;throw e;})();pending.set(ck,task);try{return await task;}finally{pending.delete(ck);}
 }
 function hydrogenRate(st){
  var match=String(st.pricing||'').match(/^\s*\$\s*(\d+(?:\.\d{1,2})?)\s*(?:\/|per\s+)(?:kg|kilogram)\s*$/i);
  return match&&+match[1]>0?+match[1]:null;
 }
 var referenceCache={};
 function referencePrice(kind){
  var A=root.__app,loc=A&&A.me(),stationStore=root.StationStore;
  var scope=kind==='ev'&&stationStore?stationStore.priceScope(root.Garage&&Garage.car()):undefined;
  var key=JSON.stringify([loc&&loc.lat,loc&&loc.lng,scope,root.__stationRev,Math.floor(Date.now()/60000)]);
  if(referenceCache[kind]&&referenceCache[kind].key===key)return referenceCache[kind].rate;
  var remember=function(rate){referenceCache[kind]={key:key,rate:rate};return rate;};
  if(loc&&stationStore){
   for(var radius of [.4,4]){
    var stations=stationStore.query([loc.lat-radius,loc.lng-radius,loc.lat+radius,loc.lng+radius],kind,scope);
    var rates=stations.map(function(st){
     if(kind==='h2')return hydrogenRate(st);
     if(!(st.kw>=50))return null;
     var rate=tariff(st,null,st.kw);return rate.known&&rate.complete!==false?rate.price:null;
    }).filter(function(n){return Number.isFinite(n)&&n>0;}).sort(function(a,b){return a-b;});
    if(rates.length)return remember((rates[Math.floor((rates.length-1)/2)]+rates[Math.floor(rates.length/2)])/2);
   }
  }
  // Published reference averages. CEC, 2025 Hydrogen Refueling Network assessment, Q2 2025.
  // Paren, US EV Fast Charging Q2 2026, nationwide $0.538/kWh.
  return remember(kind==='h2'?35.47:.538);
 }
 function typedKey(id){return root.ServerKeys?root.ServerKeys.typed(id):S[id]||'';}
 function keyHint(id,other){return root.ServerKeys?root.ServerKeys.hint(id,other):other||'';}
 function settingsHtml(){return '<div class="field col" id="chargerSettings"><label for="nrelKey">DOE station-finder key (optional)</label><input type="password" id="nrelKey" placeholder="'+keyHint('nrelKey','DEMO_KEY')+'" autocomplete="off" spellcheck="false" value="'+esc(typedKey('nrelKey'))+'">'+
  '<details class="settings-help"><summary>Get a free DOE key</summary><ol class="steps"><li>Open <a href="#" data-url="https://developer.nlr.gov/signup/">DOE key signup</a> and complete the form.</li><li>Copy your API key into the box above, then tap Done.</li></ol><p>Demo: 30 requests/hour and 50/day per public IP. Personal keys normally allow 1,000/hour. No Google Cloud setup. Keys are excluded from ordinary exports and logs.</p></details>'+
  '<label for="ocmKey">Open Charge Map key (optional)</label><input type="password" id="ocmKey" placeholder="'+keyHint('ocmKey')+'" autocomplete="off" spellcheck="false" value="'+esc(typedKey('ocmKey'))+'">'+
  '<details class="settings-help"><summary>Get a free Open Charge Map key</summary><ol class="steps"><li><a href="#" data-url="https://openchargemap.org/profile">Sign in or register</a>.</li><li>Open My profile → My apps → Register an application.</li><li>Copy the API key here, then tap Done.</li></ol><p>Optional additional coverage. Fair-use limits apply; this is not an unlimited live-price service.</p></details>'+
  '<label><input type="checkbox" id="evUseDOE"'+(S.evUseDOE!==false?' checked':'')+'> Use DOE for route updates</label><label><input type="checkbox" id="evNetPrices"'+(S.evNetPrices!==false?' checked':'')+'> Read networks\' published prices (Tesla, IONNA, Blink, ChargePoint, FLO)</label><label><input type="checkbox" id="evUseOCM"'+(S.evUseOCM?' checked':'')+'> Use Open Charge Map for additional coverage</label><label><input type="checkbox" id="evRefreshPrices"'+(S.evRefreshPrices!==false?' checked':'')+'> Update route pricing information online</label>'+
  '<label for="evPriceAgeHours">Prefer EV prices checked within (hours)</label><input type="number" id="evPriceAgeHours" min="1" max="720" step="1" value="'+(Math.max(1,Math.min(720,+S.evPriceAgeHours||24)))+'"><small>Default: 24 hours. Some prices change in real time; this is not a price guarantee. Older or undated rates are used if recent prices cannot cover the trip.</small><label><input type="checkbox" id="evAllowUnknownPrices"'+(S.evAllowUnknownPrices===true?' checked':'')+'> Allow chargers without a published price (estimated cost)</label>'+
  '<label><input type="checkbox" id="evGuestApps"'+(S.evGuestApps?' checked':'')+'> <span>Guest-app EV price sources '+A.qBtn('Uses guest APIs for EA, EVgo, ChargePoint and optional aggregators. Availability can change. Anonymous identities are generated on your phone. Enable networks separately in Parameters.')+'</span></label>'+
  '<details class="settings-help"><summary>Guest source configuration</summary><p>Electrify America and ChargePoint need no key. EVgo, Chargeway and PlugShare each need their app’s key: save it on your companion’s Keys page, then tap Refresh keys under Home companion. Or paste a JSON configuration here. Keys and the anonymous sign-ins stay encrypted on this device, never in backups or logs.</p><textarea id="evGuestCredentials" autocomplete="off" spellcheck="false" aria-label="Private EV source credentials" placeholder="Optional configuration JSON"></textarea><div class="btns"><button type="button" class="btn tonal sm" id="evGuestImport">Save overrides</button><button type="button" class="btn tonal sm" id="evGuestClear">Reset guest sources</button></div></details><small id="evGuestStatus" role="status"></small>'+
  '<details class="settings-help"><summary>Offline charger data</summary><p>Download all public, operating DOE chargers in the U.S. and Canada. This can be a large download; Wi-Fi is recommended. Discovery then works locally, without repeated API searches. Update the inventory periodically for new or closed sites.</p><p>Online updates only cover your route. Neither source guarantees current prices or available stalls. Chargers without prices are excluded unless you allow estimated costs in Trip defaults. Disabled networks without a price reader stay unavailable.</p></details>'+
  '<div class="download-actions"><button type="button" class="btn tonal" id="evDownload">Download</button><button type="button" class="btn tonal hidden" id="evCancelDownload">Cancel</button><button type="button" class="btn tonal" id="evDeleteDownload" disabled>Delete</button></div><div id="evInventoryStatus" role="status"></div><small id="evQuotaStatus">'+esc(quotaText())+'</small></div>';}
 async function download(key){if(downloadPromise)return downloadPromise;before('doe',key);var timer,done=false;
  downloadPromise=(async function(){try{if(root.Tasks)Tasks.upsert('charger-inventory',{text:'Downloading U.S. + Canada chargers',frac:null,cancel:function(){call('chargerInventory','cancel','');}});
   // one status read at a time; a slow reply never moves the bar back, and none lands after the download ends
   var asking=false,most=0;timer=setInterval(async function(){if(asking||done)return;asking=true;var r;try{r=await call('chargerInventory','status','');}finally{asking=false;}
    if(done||!root.Tasks||!r||!r.busy)return;most=Math.max(most,+r.received||0);var all=+r.expected||0,saving=all&&most>=all;
    Tasks.upsert('charger-inventory',{text:saving?'Saving '+most.toLocaleString()+' chargers':'Downloading chargers · '+most.toLocaleString()+(all?' / '+all.toLocaleString():' received'),frac:all?Math.min(.99,most/all):null});},1500);
   var r=await call('chargerInventory','download',key);after('doe',key,r);if(r.error)throw new Error(r.error);return r;
  }finally{done=true;clearInterval(timer);if(root.Tasks)Tasks.remove('charger-inventory');downloadPromise=null;}})();return downloadPromise;
 }
 var firstTripCheck=null;
 function firstTrip(){
  if(!N.chargerInventory||S.evInventoryPrompted)return Promise.resolve();
  if(firstTripCheck)return firstTripCheck;
  firstTripCheck=(async function(){try{
   var status=await call('chargerInventory','status','');if(status.error)return;
   S.evInventoryPrompted=true;A.save();
   if(status.count||status.busy)return;
   var yes=await A.confirmDel({always:true,title:'Download charger locations?',body:'Save the DOE charger database for faster EV discovery and fewer API calls. Includes public U.S. and Canada chargers and connector types, not guaranteed live prices. This can be a large download; Wi-Fi is recommended.',action:'Download',no:'Not now',goClass:'primary'});
   if(!yes||root.__erasing)return;
   try{var r=await download(String(S.nrelKey||'').trim()||'DEMO_KEY');A.toast(Number(r.count||0).toLocaleString()+' charger locations saved.');}
   catch(e){A.toast('Charger download failed: '+e.message+'. Retry in Settings → Connections.');}
  }finally{firstTripCheck=null;}})();return firstTripCheck;
 }
 function attach(pg){var button=pg.querySelector('#evDownload'),cancel=pg.querySelector('#evCancelDownload'),info=pg.querySelector('#evInventoryStatus'),remove=pg.querySelector('#evDeleteDownload');if(!button)return;
  var count=0,working=false;
  function actions(){
   button.disabled=!N.chargerInventory||working;
   button.textContent=count?'Update':'Download';
   remove.disabled=!count||working;
  }
  var toggle=pg.querySelector('#evGuestApps'),status=pg.querySelector('#evGuestStatus'),input=pg.querySelector('#evGuestCredentials');
  async function guest(a){try{var r=await root.EVGuest.configure(a);status.textContent='Guest sources '+(r.enabled?'enabled':'off')+' · EVgo '+(r.evgo?'ready':'key missing')+' · Chargeway '+(r.chargeway?'ready':'key missing')+' · PlugShare '+(r.plugshare?'ready':'key missing');return r;}catch(e){status.textContent='Private source settings unavailable on this device.';return null;}}
  if(toggle){toggle.disabled=!N.evGuestConfig;toggle.onchange=async function(){var wanted=toggle.checked;toggle.checked=!!S.evGuestApps;toggle.disabled=true;try{if(await root.EVGuest.setEnabled(wanted))await guest({});}catch(e){status.textContent='Guest-source change could not be saved. Your previous setting is unchanged.';}finally{toggle.checked=!!S.evGuestApps;toggle.disabled=false;}};}
  if(N.evGuestConfig)guest({});
  var imp=pg.querySelector('#evGuestImport'),forget=pg.querySelector('#evGuestClear');
  if(imp)imp.onclick=async function(){try{var v=JSON.parse(input.value);await guest({credentials:v});}catch(e){status.textContent='Enter a valid JSON credential object.';}finally{input.value='';}};
  if(forget)forget.onclick=async function(){await guest({clear:true});S.evGuestApps=false;toggle.checked=false;input.value='';if(root.EVGuest)root.EVGuest.cancel();A.save();};
  function show(r){if(Number.isFinite(r.count))count=r.count;actions();info.textContent=r.error?r.error:r.count?Number(r.count).toLocaleString()+' chargers saved · '+new Date(r.updated).toLocaleDateString():'No offline charger inventory downloaded yet.';var q=pg.querySelector('#evQuotaStatus');if(q)q.textContent=quotaText();}
  actions();
  if(N.chargerInventory)call('chargerInventory','status','').then(function(r){if(!working)show(r);});
  else info.textContent='Offline downloads are available in the Android app.';
  async function watchDownload(task){
   working=true;actions();cancel.classList.remove('hidden');
   try{show(await task);}catch(e){show({error:e.message});}
   finally{working=false;cancel.classList.add('hidden');actions();}
  }
  if(downloadPromise)watchDownload(downloadPromise);
  button.onclick=function(){watchDownload(download(pg.querySelector('#nrelKey').value.trim()||(root.ServerKeys&&root.ServerKeys.has('nrelKey')?'@server:nrelKey':'DEMO_KEY')));};
  cancel.onclick=function(){call('chargerInventory','cancel','');};
  remove.onclick=async function(){
   if(working)return;
   working=true;actions();
   try{
    if(await A.confirmDel({always:true,title:'Delete downloaded charger inventory?',body:'Removes the offline DOE charger download from this device.',action:'Delete'}))show(await call('chargerInventory','clear',''));
   }finally{working=false;actions();}
  };
 }
 root.ChargerData={restRate:restRate,potentiallyComplimentary:potentiallyComplimentary,firstTrip:firstTrip,routeRates:routeRates,before:before,after:after,meterRows:meterRows,quotaText:quotaText,localRoute:localRoute,localNear:localNear,ocmRoute:ocmRoute,normOCM:normOCM,merge:merge,tariff:tariff,referencePrice:referencePrice,hydrogenRate:hydrogenRate,settingsHtml:settingsHtml,attach:attach,download:download,boxes:boxes,encode:encode};
 if(root.__apiCount)root.__apiCount();
})(window);
