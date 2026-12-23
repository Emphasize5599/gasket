/* Persistent versioned station/observation database: paged append storage, never cache. */
(function(root){
  'use strict';
  // CELL: two records of one station are at most 0.6 mi apart (Pricing's MATCH_MI); 0.02 degrees is more, at any US latitude.
  var NS='pricehistory',PAGE=128,CELL=.02,QUICK=400;
  var P=root.Pricing||(typeof require==='function'?require('./pricing.js'):null);
  function stamp(s,at){Object.keys(s.prices||{}).forEach(function(g){s.prices[g]=Object.assign({},s.prices[g],{observedAt:at});});return s;}
  function create(KV){
    // metas: station records read so far. where: id -> [lat, lng] (null = no position), saved as one record, so the map
    // reads only the stations in view. Reading all of them (15,000 on the owner's phone, one file each) held the first
    // draw, and with it the loading screen, for ten seconds at every start.
    var metas=new Map(),complete=false,order=null,known=null,where=null,whereDirty=false,skipped=new Set(),groupCache=null,groupIndex=null;
    function get(k,fallback){var o=KV.get(NS,k);return o&&o.v!=null?o.v:fallback;}
    function put(k,v){if(KV.put(NS,k,v)===false)throw new Error('Price history could not be saved; check available app storage.');}
    function key(s){return (s.brand||'')+'|'+String(s.id||[s.lat,s.lng,s.address].join('|'));}
    function ids(){if(!order){order=get('index',[]);known=new Set(order);}return order;}
    function places(){if(!where){var w=get('where',null);where=w&&typeof w==='object'?w:{};}return where;}
    function place(id,m){var w=places(),p=m&&Number.isFinite(m.lat)&&Number.isFinite(m.lng)?[+m.lat.toFixed(4),+m.lng.toFixed(4)]:null,old=w[id];
      if(old===undefined||(old&&old[0])!==(p&&p[0])||(old&&old[1])!==(p&&p[1])){w[id]=p;whereDirty=true;}}
    // Only a shortcut: a station missing from it is read from its own record, so a failed write loses nothing.
    function savePlaces(){if(whereDirty&&KV.put(NS,'where',places())!==false)whereDirty=false;}
    function unplaced(){var w=places();return ids().filter(function(id){return w[id]===undefined;});}
    function meta(id){if(!metas.has(id)){var m=get('station|'+id,null);metas.set(id,m);place(id,m);}return metas.get(id);}
    function observe(stations,observedAt){try{record(stations,observedAt);}catch(e){order=known=null;throw e;}}
    function record(stations,observedAt){
      groupCache=null;groupIndex=null;
      var index=ids(),indexed=known,added=false;
      stations.forEach(function(s){
        if(!s||!s.id&&!Number.isFinite(s.lat))return;
        var id=key(s),meta=get('station|'+id,null),now=Date.now();
        if(!meta)meta={schema:1,key:id,id:s.id||null,brand:s.brand||null,firstSeenAt:now,count:0,last:{}};
        if(!indexed.has(id)){index.push(id);indexed.add(id);added=true;}
        var before=JSON.stringify(meta),pendingSeen=[];
        ['name','address','lat','lng','featureId','mapsUri'].forEach(function(k){if(s[k]!=null)meta[k]=s[k];});
        // Keep enough of each discovered station to put it back on the map after the map's last-area cache changes.
        // The observation log remains the authority for the newest price of every grade.
        if(Number.isFinite(s.lat)&&Number.isFinite(s.lng)){
          var snapshot=Object.assign({},meta.snapshot,s);delete snapshot.prices;
          ['wmStoreId','murphyStore','featureId','placeId','mapsUri'].forEach(function(k){if(snapshot[k]==null&&meta.snapshot&&meta.snapshot[k]!=null)snapshot[k]=meta.snapshot[k];});
          snapshot.stationAliases=Array.from(new Set((meta.snapshot&&meta.snapshot.stationAliases||[]).concat(s.stationAliases||[])));
          meta.snapshot=snapshot;
        }
        var changed=false;
        Object.keys(s.prices||{}).forEach(function(grade){
          var p=s.prices[grade];if(!p||p.est||!Number.isFinite(p.price)||p.price<0.5||p.price>20)return;
          var source=p.source||s.source||(s.google?'Google Maps':'Official station site');
          var at=p.observedAt||observedAt||null,updated=p.updated||null;
          var signature=JSON.stringify([p.price,source,updated,at]);
          if(meta.last[grade]===signature)return;
          var token=grade+'|'+signature,hash=0;
          for(var h=0;h<token.length;h++)hash=(Math.imul(hash,31)+token.charCodeAt(h))|0;
          var event='seen|'+id+'|'+(hash&63),seen=get(event,[]);
          if((at||updated)&&seen.includes(token))return;
          var page=Math.floor(meta.count/PAGE),rows=get('rows|'+id+'|'+page,[]).slice(0,meta.count%PAGE);
          var observation={schema:1,stationKey:id,grade:grade,price:p.price,currency:'USD',unit:'US gallon',source:source,sourceUpdatedAt:updated,observedAt:at,recordedAt:now};
          rows.push(observation);
          meta.latest=meta.latest||{};
          if(!meta.latest[grade]||(at||0)>=(meta.latest[grade].observedAt||0))meta.latest[grade]=observation;
          put('rows|'+id+'|'+page,rows);meta.count++;meta.last[grade]=signature;changed=true;
          if(at||updated){seen.push(token);pendingSeen.push({key:event,value:seen});}
        });
        if(changed||!meta.lastSeenAt||before!==JSON.stringify(meta)){meta.lastSeenAt=observedAt||now;put('station|'+id,meta);}
        metas.set(id,meta);place(id,meta);
        pendingSeen.forEach(function(x){put(x.key,x.value);});
      });
      savePlaces();
      if(added)put('index',index);
    }
    function stations(){var out=ids().map(meta).filter(Boolean);if(!complete){complete=true;savePlaces();}return out;}
    function groups(){return groupCache||(groupCache=grouped(stations()));}
    function grouped(list){return P.reconcileStations(list.map(function(m){
      var s=Object.assign({},m.snapshot||{id:m.id,brand:m.brand,name:m.name,address:m.address,lat:m.lat,lng:m.lng,featureId:m.featureId,mapsUri:m.mapsUri});
      s.prices=Object.assign({},s.prices);
      Object.keys(m.latest||{}).forEach(function(g){var r=m.latest[g],old=s.prices[g],oldAt=old&&(old.observedAt||Date.parse(old.updated)||0)||0;if(!old||!r.observedAt||r.observedAt>=oldAt)s.prices[g]={price:r.price,source:r.source,updated:r.sourceUpdatedAt,observedAt:r.observedAt};});
      return s;
    }));}
    // alias -> group, built once per group set: recover() was groups().find() per station, so a 14,700-station batch
    // against a large history took ~2 minutes (0.0.439).
    function byAlias(list){var out=new Map();list.forEach(function(t){if(!out.has(key(t)))out.set(key(t),t);(t.stationAliases||[]).forEach(function(a){if(!out.has(a))out.set(a,t);});});return out;}
    function groupOf(id){if(!groupIndex)groupIndex=byAlias(groups());return groupIndex.get(id)||null;}
    /** The groups of just these stations: reads the records around them, not the whole history. */
    function groupsAround(stations){
      unplaced().forEach(meta);savePlaces();
      var w=places(),cells=new Set(),own=new Set(),at=function(v){return Math.floor(v/CELL);};
      stations.forEach(function(s){var id=key(s),p=Number.isFinite(s.lat)&&Number.isFinite(s.lng)?[s.lat,s.lng]:w[id];own.add(id);if(!p)return;for(var y=-1;y<=1;y++)for(var x=-1;x<=1;x++)cells.add((at(p[0])+y)+','+(at(p[1])+x));});
      return byAlias(grouped(ids().filter(function(id){var p=w[id];return own.has(id)||p&&cells.has(at(p[0])+','+at(p[1]));}).map(meta).filter(Boolean)));
    }
    /** quick (the map): reads at most QUICK new records and leaves the rest, and stations whose place isn't known yet, to fill(). */
    function near(bounds,quick){
      if(!quick)unplaced().forEach(meta);
      var w=places(),room=QUICK,list=ids().filter(function(id){var p=w[id];
        if(p===undefined){skipped.add(id);return false;}
        if(!p||p[0]<bounds[0]-CELL||p[1]<bounds[1]-CELL||p[0]>bounds[2]+CELL||p[1]>bounds[3]+CELL)return false;
        if(quick&&!metas.has(id)&&room--<=0){skipped.add(id);return false;}
        return true;}).map(meta).filter(Boolean);
      if(!quick)savePlaces();
      return grouped(list).filter(function(s){return Number.isFinite(s.lat)&&Number.isFinite(s.lng)&&s.lat>=bounds[0]&&s.lng>=bounds[1]&&s.lat<=bounds[2]&&s.lng<=bounds[3];}).map(function(s){return Object.assign({},s,{prices:Object.assign({},s.prices)});});}
    /** Reads what near() skipped (or, first, every station without a known place) for a few ms; true while there is more. */
    function fill(ms){
      if(!skipped.size)unplaced().forEach(function(id){skipped.add(id);});
      var end=Date.now()+ms,todo=skipped.values(),n;
      while(!(n=todo.next()).done){meta(n.value);skipped.delete(n.value);if(Date.now()>=end)break;}
      if(!skipped.size)savePlaces();
      return skipped.size>0;
    }
    function history(id,options){
      options=options||{};if(typeof id==='object')id=key(id);
      var group=groupOf(id),ids=group?group.stationAliases||[id]:[id],rows=[];
      ids.forEach(function(alias){var meta=get('station|'+alias,null);if(!meta)return;for(var i=0;i<Math.ceil(meta.count/PAGE);i++)rows=rows.concat(get('rows|'+alias+'|'+i,[]));});
      // Original pages remain intact for backup; collapse repeated observations
      // only in the unified read view, not by deleting records during migration.
      var seen=new Set();rows=rows.filter(function(r){var sig=JSON.stringify([r.grade,r.price,r.source,r.sourceUpdatedAt,r.observedAt,r.observedAt?null:r.recordedAt]);if(seen.has(sig))return false;seen.add(sig);return true;});
      rows=rows.filter(function(r){var t=r.observedAt||r.recordedAt;return (!options.grade||r.grade===options.grade)&&(!options.from||t>=options.from)&&(!options.to||t<=options.to);});
      rows.sort(function(a,b){return (b.observedAt||b.recordedAt)-(a.observedAt||a.recordedAt);});
      return options.limit?rows.slice(0,options.limit):rows;
    }
    function latest(s,grade){
      var id=key(s),group=groupOf(id),best=null;
      (group?group.stationAliases:[id]).forEach(function(alias){var m=get('station|'+alias,null),r=m&&m.latest&&m.latest[grade],at=function(t){return t&&(t.observedAt||Date.parse(t.sourceUpdatedAt)||0)||0;};if(r&&(!best||at(r)>at(best)))best=r;});
      return best||history(s,{grade:grade,limit:1})[0]||null;
    }
    function recover(stations){var around=groupsAround(stations);return stations.map(function(s){
      var prices=Object.assign({},s.prices),changed=false,group=around.get(key(s));
      ['regular','midgrade','premium','diesel'].forEach(function(g){var gp=group&&group.prices[g],r=gp&&{price:gp.price,source:gp.source,sourceUpdatedAt:gp.updated,observedAt:gp.observedAt},old=prices[g],existing=old&&(old.observedAt||Date.parse(old.updated)||0)||0;
        if(!r||!['Google Maps web','walmart.com','murphyusa.com'].includes(r.source)||!r.observedAt||r.observedAt<=existing)return;
        prices[g]={price:r.price,source:r.source,updated:r.sourceUpdatedAt,observedAt:r.observedAt};changed=true;
      });
      return changed?Object.assign({},s,{prices:prices}):s;
    });}
    return {schema:1,key:key,observe:observe,stations:stations,near:near,history:history,stamp:stamp,latest:latest,recover:recover,fill:fill,pending:function(){return skipped.size;},unplaced:unplaced,known:function(){return ids().length;}};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={create:create};
  if(!root.document)return;
  var db=null;
  function current(){return db||(db=create(root.__app.KV));}
  // Background reading and recording: 8 ms of work, then a pause, so the map stays smooth. A reset (stations forgotten)
  // makes a new database, and work for the old one stops.
  var SLICE=8,filling=null;
  function pause(){return new Promise(function(r){setTimeout(r,16);});}
  function fill(){if(filling)return filling;var d=current(),at=Date.now(),n=d.pending()||d.unplaced().length;if(!n)return Promise.resolve();
    return filling=(async function(){try{
      await pause();while(db===d&&d.fill(SLICE))await pause();
      if(db!==d)return;if(root.FLog)root.FLog.info('history','Known stations read in the background',{read:n,of:d.known(),ms:Date.now()-at});
      root.__stationRev=(root.__stationRev||0)+1;root.dispatchEvent(new Event('stationhistory'));
    }finally{filling=null;}})();}
  async function observeSlowly(d,rows,at,current){for(var i=0;i<rows.length;){if(db!==d)return false;if(current&&!current())break;var end=Date.now()+SLICE;do{d.observe(rows.slice(i,i+5),at);i+=5;}while(i<rows.length&&Date.now()<end);await pause();}return db===d;}
  root.PriceHistoryRecovery=function(stations){return current().recover(stations);};
  root.PriceHistory={stamp:stamp,observe:function(s,t){root.__stationRev=(root.__stationRev||0)+1;if(root.__app)try{current().observe(s,t);}catch(e){if(root.FLog)root.FLog.error('history',e.message);root.__app.status(e.message,true);}},stations:function(){return current().stations();},near:function(b,quick){var out=current().near(b,quick);if(quick&&current().pending())fill();return out;},history:function(s,o){return current().history(s,o);},reset:function(){db=null;},seed:async function(){
    var A=root.__app;if(!A)return;var d=current();await fill();if(db!==d)return;
    // new prices recorded meanwhile (a refresh): the rest of the old list would only add outdated rows, so it stops
    var rev=root.__stationRev;if(!await observeSlowly(d,A.stations(),null,function(){return root.__stationRev===rev;}))return;
    var idx=(A.KV.get('trips','index')||{}).v||[];
    for(var i=0;i<idx.length;i++){
      // the list has the trip's save time: a trip already recorded isn't opened again (one can be 16 million characters)
      var listed='seed|'+idx[i].id+'|'+(idx[i].t||0);if(A.KV.get(NS,listed))continue;
      var o=A.KV.get('trips','trip|'+idx[i].id),v=o&&o.v;if(db!==d)return;if(!v||!v.stations){await pause();continue;}
      var marker='seed|'+idx[i].id+'|'+(v.savedT||idx[i].t||0);if(A.KV.get(NS,marker)){A.KV.put(NS,listed,true);await pause();continue;}
      var rows=(v.stations.official||[]).slice();(v.stations.google||[]).forEach(function(g){rows=rows.concat(g.list||[]);});
      // A saved trip's date is not necessarily the date its cached price was fetched.
      if(!await observeSlowly(d,rows))return;
      A.KV.put(NS,marker,true);if(listed!==marker)A.KV.put(NS,listed,true);
    }
  }};
})(typeof window!=='undefined'?window:globalThis);
