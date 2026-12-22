/* Satellite picture, pan/zoom satellite map and Google Maps / Street View links for a place, shared by the rest-stop
 * lists (restui.js) and station scouting (stationscoutui.js). One imagery reader and one live map for the app: both
 * lists use the same cache and the same reader limit. */
(function(root){'use strict';
 var STREET='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm-3 5h6v7h-1v8h-2v-7h-1v7H9v-8H8V7h1zM4 15l2 1v4l3-1v2l-5 2V15zm16 0v8l-5-2v-2l3 1v-4l2-1z"/></svg>';
 var AERIAL='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 2 8 8-3 3-3-3-3 3 3 3-3 3-8-8 3-3 3 3 3-3-3-3 3-3zM2 14h2a6 6 0 0 0 6 6v2a8 8 0 0 1-8-8zm4 0h2a2 2 0 0 0 2 2v2a4 4 0 0 1-4-4z"/></svg>';
 var PIN='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 10a3 3 0 1 1 0-6 3 3 0 0 1 0 6z"/></svg>';
 var KINDS=['street','aerial'];
 function create(A,C){var esc=A.esc,listeners=[],live=null;
  var imagery=RestImagery.create({get:function(k,ttl){var r=A.KV.get('restplaces',k,ttl);return r&&r.v;},put:function(k,v){A.KV.put('restplaces',k,v);},readers:function(){return root.WorkerSettings?WorkerSettings.restCount(A):4;},read:function(p,kind){return C.call('restImagery',kind,p.lat,p.lng);},changed:function(p){listeners.forEach(function(f){f(p);});},error:function(p,kind,reason){if(root.FLog)FLog.warn('rest','View check unavailable',{kind:kind,reason:reason});}});
  function link(url,cls,label,icon){return '<a class="rest-external '+cls+'" href="'+esc(url)+'" target="_blank" rel="noopener" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon+'</a>';}
  /** Links for a place: its Maps page (when known), then Street View and satellite where Google has them. */
  function links(p,mapsUrl){var street=RestImagery.link(p,'street',imagery.peek(p,'street')),aerial=RestImagery.link(p,'aerial',imagery.peek(p,'aerial'));
   return (mapsUrl?link(mapsUrl,'rest-maps-pin','Open '+p.name+' in Google Maps',PIN):'')+(street?link(street,'rest-street','Look at '+p.name+' in Street View',STREET):'')+(aerial?link(aerial,'rest-aerial','Look at '+p.name+' in satellite view',AERIAL):'');}
  function preview(p,k){var r=imagery.peek(p,'aerial'),url=RestImagery.link(p,'aerial',r),pending=KINDS.some(function(kind){return !imagery.peek(p,kind);}),failed=KINDS.some(function(kind){var q=imagery.peek(p,kind);return q&&q.error;});var html='';if(url&&r.thumbnail){var t=RestImagery.tile(p),x=t.left,y=t.top;html='<a class="rest-preview" href="'+esc(url)+'" target="_blank" rel="noopener" aria-label="Satellite preview of '+esc(p.name)+'; tap to pan and zoom"><span class="rest-preview-image"><img width="256" height="256" src="'+esc(r.thumbnail)+'" alt="Satellite imagery around '+esc(p.name)+'" decoding="async"><span class="rest-preview-marker" style="left:'+x.toFixed(2)+'%;top:'+y.toFixed(2)+'%" aria-hidden="true"></span></span></a>';}
   return html+(!r&&RestImagery.point(p)?'<div class="rest-preview-loading" aria-hidden="true"></div>':'')+(failed?'<button type="button" class="rest-view-retry" data-rest-view-retry="'+k+'">Some views could not be checked · Retry</button>':pending?'<small class="rest-view-pending">Checking available views…</small>':'');}
  /* 0.0.517 (owner): the satellite credit and the pan/zoom hint sit above the picture, in the heading beside the + */
  function caption(p){var r=imagery.peek(p,'aerial');return RestImagery.link(p,'aerial',r)&&r.thumbnail?'<small class="rest-preview-caption"><span>Satellite · Google</span><span>Tap to pan and zoom</span></small>':'';}
  function load(p,valid,done){KINDS.forEach(function(kind){imagery.resolve(p,kind,valid).then(function(){if(valid())done(p);});});}
  /* 0.0.355 (owner): tap the satellite preview to pan and zoom it in place: a Leaflet map of the same satellite
   * tiles (no Google page UI in the way), one at a time, kept across list redraws. Open in Google Maps stays available.
   * restore(row,k) puts the still picture back when it closes. */
  function closeLive(){if(!live)return;var l=live;live=null;try{l.map.remove();}catch(e){}if(l.el.parentNode)l.el.remove();if(l.row&&l.row.isConnected)l.restore(l.row,l.k);}
  function openLive(row,k,p,url,restore){if(!root.L||!RestImagery.point(p)){A.N.openUrl(url);return;}closeLive();var host=row.querySelector('.rest-views');if(!host)return;host.innerHTML='';var el=document.createElement('div');el.className='rest-sat-live';el.innerHTML='<div class="rest-sat-map" role="application" aria-label="Satellite map around '+esc(p.name)+'; drag to pan, pinch to zoom"></div><div class="rest-sat-bar"><small>Imagery © Google</small><button type="button" class="btn tonal sm" data-sat-open>Open in Google Maps</button><button type="button" class="btn tonal sm" data-sat-done>Done</button></div>';host.appendChild(el);
   var m=L.map(el.querySelector('.rest-sat-map'),{zoomControl:true,attributionControl:false,tap:false,scrollWheelZoom:false,zoomSnap:.5}).setView([p.lat,p.lng],18);L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',{maxZoom:20,maxNativeZoom:20,minZoom:12,crossOrigin:false}).addTo(m);L.circleMarker([p.lat,p.lng],{radius:7,color:'#fff',weight:2,fillColor:'#2878e8',fillOpacity:1}).addTo(m);
   live={map:m,el:el,k:k,row:row,restore:restore};el.querySelector('[data-sat-done]').onclick=function(){closeLive();};el.querySelector('[data-sat-open]').onclick=function(){A.N.openUrl(url);};setTimeout(function(){if(live&&live.map===m)m.invalidateSize();},0);}
  // keep an open live map through a redraw of its list or row (rows carry their key in `attr`)
  function keepLive(root0,attr,fn){var keep=live&&live.el.isConnected&&root0.contains(live.el)?live:null;if(keep)keep.el.remove();fn();if(!keep)return;var sel='['+attr+'="'+keep.k+'"]',row=root0.querySelector(sel)||(root0.matches&&root0.matches(sel)?root0:null),h=row&&row.querySelector('.rest-views');if(h){h.innerHTML='';h.appendChild(keep.el);keep.row=row;keep.map.invalidateSize();}else{try{keep.map.remove();}catch(e){}live=null;}}
  function liveIn(host){return !!(live&&host&&host.contains(live.el));}
  return {imagery:imagery,changed:function(f){listeners.push(f);},link:link,links:links,preview:preview,caption:caption,load:load,openLive:openLive,closeLive:closeLive,keepLive:keepLive,liveIn:liveIn};
 }
 root.SiteViews={create:create,STREET:STREET,AERIAL:AERIAL,PIN:PIN};
})(window);
