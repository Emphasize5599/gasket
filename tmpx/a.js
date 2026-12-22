// Option A prototype. bans: Map wayId -> {t: tonnes|null, m: metres|null}
const RIG={costing:'truck',costing_options:{truck:{height:4.12,width:2.6,length:21.34,weight:36.29,axle_count:5}}};
function dec(str){let i=0,la=0,lo=0,o=[];while(i<str.length){for(let k=0;k<2;k++){let r=0,s=0,b;do{b=str.charCodeAt(i++)-63;r+=(b&31)*2**s;s+=5}while(b>=32);const v=r%2?-(r+1)/2:r/2;if(k)lo+=v;else la+=v}o.push([la/1e6,lo/1e6])}return o}
async function routeA(post,from,to,bans,max=12,vehicle=RIG){const ll=p=>({lat:p[0],lon:p[1]});let ex=[],reqs=0,t0=Date.now(),first=null,res=null;
 for(let n=0;n<max;n++){const r=await post('/route',Object.assign({locations:[ll(from),ll(to)],units:'miles'},vehicle,ex.length?{exclude_locations:ex.map(ll)}:{}));reqs++;
  if(!r.trip)return {fail:r.error||'?',reqs,ms:Date.now()-t0,first,ex:ex.length};
  const sh=r.trip.legs[0].shape,pts=dec(sh);const x=await post('/trace_attributes',Object.assign({encoded_polyline:sh,shape_match:'edge_walk',filters:{action:'include',attributes:['edge.way_id','edge.length','edge.begin_shape_index','edge.end_shape_index']}},vehicle));reqs++;
  if(!x.edges)return {fail:'trace: '+(x.error||'?'),reqs,ms:Date.now()-t0,first};
  const k=x.units==='miles'?1:.621371,b=x.edges.map(e=>bans.has(e.way_id));let s=0,e=b.length-1;while(s<b.length&&b[s])s++;while(e>=0&&b[e])e--;
  const bad=x.edges.filter((_,i)=>b[i]&&i>s&&i<e),mi=x.edges.reduce((a,q,i)=>a+(b[i]?q.length*k:0),0);res={mi:r.trip.summary.length,min:r.trip.summary.time/60,ban:mi,reqs,ms:Date.now()-t0,ex:ex.length};if(!first)first=res;
  if(!bad.length)return Object.assign({first,ok:true},res);
  const before=ex.length;for(const q of bad){const m=(q.begin_shape_index+q.end_shape_index)>>1,a=pts[m],c=pts[Math.min(m+1,pts.length-1)];ex.push([(a[0]+c[0])/2,(a[1]+c[1])/2])}
  if(ex.length>50)return Object.assign({first,fail:'over 50 excluded points'},res)}
 return Object.assign({first,fail:'too many rounds'},res)}
module.exports={routeA,RIG,dec};
