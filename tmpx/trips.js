// same trips on: old map, rebuilt map, patched map, and option A on the old map
const fs=require('fs'),{routeA,RIG}=require('./a.js');const list=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const OLD=process.argv[3],NEW=process.argv[4],PAT=process.argv[5];
const post=base=>async(p,b)=>{const r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});return r.json()};
// bans for this rig, for A: way ids with a truck limit below it
const bans=new Map();for(const[w,rs]of Object.entries(list.ways))if(rs.some(r=>(r[1]===4&&+r[4]<3629)||(r[1]===3&&+r[4]<2134)))bans.set(+w,1);
const rows=fs.readFileSync(__dirname+'/nm.csv','utf8').trim().split(/\r?\n/).map(l=>l.split('|')),near=rows.filter(r=>!/motorway/.test(r[3])&&+r[1]>34.9&&+r[1]<35.3&&+r[2]>-106.85&&+r[2]<-106.4),hub=[35.05,-106.65],trips=[];
for(let i=0;i<near.length;i+=2){const p=[+near[i][1],+near[i][2]];trips.push(['through',[p[0]+.02,p[1]+.015],[p[0]-.02,p[1]-.015]])}
for(let i=0;i<near.length;i+=3){const p=[+near[i][1],+near[i][2]];trips.push(['delivery',hub,p],['pickup',p,hub])}
trips.push(['through',[35.1836,-106.676],[35.1745,-106.586]],['long',[32.31,-106.78],[36.40,-105.57]],['long',[35.08,-108.74],[35.17,-103.72]]);
const plain=async(base,a,b,v)=>{const t0=Date.now();const r=await post(base)('/route',Object.assign({locations:[a,b].map(([lat,lon])=>({lat,lon})),units:'miles'},v));return r.trip?{mi:r.trip.summary.length,min:r.trip.summary.time/60,shape:r.trip.legs[0].shape,ms:Date.now()-t0}:{fail:r.error,ms:Date.now()-t0}};
(async()=>{const S={};let k=0;for(const[kind,a,b]of trips){const s=S[kind]=S[kind]||{n:0,samePatched:0,sameCar:0,aSame:0,aFail:0,aReq:0,aMaxReq:0,aMs:0,newMs:0,aLonger:0,aMin:0,newMin:0,aBan:0,why:{}};s.n++;
 const n=await plain(NEW,a,b,RIG),p=await plain(PAT,a,b,RIG);if(n.shape===p.shape)s.samePatched++;else console.log('PATCHED DIFFERS',kind,a,b,n.mi||n.fail,p.mi||p.fail);
 const c1=await plain(OLD,a,b,{costing:'auto'}),c2=await plain(PAT,a,b,{costing:'auto'});if(c1.shape===c2.shape)s.sameCar++;else console.log('CAR DIFFERS',kind,a,b,c1.mi,c2.mi);
 const x=await routeA(post(OLD),a,b,bans,12);s.newMs+=n.ms;s.aMs+=x.ms;s.aReq+=x.reqs;s.aMaxReq=Math.max(s.aMaxReq,x.reqs);if(x.fail){s.aFail++;s.why[x.fail]=(s.why[x.fail]||0)+1}else if(n.mi){s.aMin+=x.min;s.newMin+=n.min;s.aBan+=x.ban;if(Math.abs(x.mi-n.mi)<.05)s.aSame++;else if(x.min>n.min+.5)s.aLonger++}
 if(kind==='long'||++k%60===0)console.log(kind,'rebuilt',n.mi&&n.mi.toFixed(1),n.ms+'ms','patched',p.mi&&p.mi.toFixed(1),'A',x.mi&&x.mi.toFixed(1),x.fail||'',x.reqs+' requests',x.ms+'ms')}
for(const[k,s]of Object.entries(S))console.log('RESULT',k,JSON.stringify(s))})();
