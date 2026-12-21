// Real fueleconomy.gov rows (tests/epa-rows.json: the EPA's vehicles.csv as the Internet Archive saved it on
// 2026-11-29, a few columns) and a stand-in for the native saved-list answers (EpaArchive.java), for browser tests.
// kind / fits mirror EpaArchive.kind / fits; the Java itself is checked against the same rows in epa-archive.test.js.
const fs=require('node:fs'),path=require('node:path');
const rows=JSON.parse(fs.readFileSync(path.join(__dirname,'epa-rows.json'),'utf8'));
// installs window.__epaList (the phone's saved list) and the native bridge stand-ins on the page
function install(p,opts){return p.evaluate(([rows,o])=>{
 const kind=(atv,fuel,c240)=>{if(/^hybrid$/i.test(atv||'')&&+c240>0)return 'phev';const a=String(atv||'').trim().toLowerCase(),f=String(fuel||'').trim().toLowerCase();return a.startsWith('plug-in')?'phev':a==='ev'||f==='electricity'?'ev':a==='fcv'||f.includes('hydrogen')?'h2':a==='hybrid'?'hybrid':a==='ffv'?'ffv':'gas';};
 const fits=(t,k)=>!t||(t==='phev'?k==='phev':t==='fuel'?k!=='ev'&&k!=='phev':t==='ev'?k==='ev':['h2','hybrid','ffv'].includes(t)?t===k:true);
 const L=window.__epaList={downloaded:!!o.downloaded,archived:o.archived||'20261129155802',newest:o.newest||'',metered:!!o.metered,downloads:[],newestAsks:0,reads:[],deleted:0};
 const st=()=>L.downloaded?{downloaded:true,archived:L.archived,bytes:21950673,zipBytes:2233015,vehicles:50744,at:Date.now()}:{downloaded:false};
 const menu=xs=>JSON.stringify({menuItem:xs.map(x=>Array.isArray(x)?{text:x[0],value:x[1]}:{text:x,value:x})});
 const uniq=xs=>[...new Set(xs)];
 const N=__app.N;
 N.epaListStatus=()=>JSON.stringify(st());
 N.epaListDownload=(id,ts)=>{L.downloads.push(ts);setTimeout(()=>{L.downloaded=true;L.archived=ts||L.newest||L.archived;onNativeResult(id,st());},40);};
 N.epaListDelete=()=>{L.downloaded=false;L.deleted++;return true;};
 N.epaListNewest=id=>{L.newestAsks++;setTimeout(()=>onNativeResult(id,L.newest?{timestamp:L.newest}:{error:'no answer'}),20);};
 N.networkMetered=()=>L.metered;
 // what the EPA answers to a path (fueleconomy.gov itself never sends a gasketType: every vehicle)
 L.answer=pth=>{
  const u=new URL(pth,'https://x/'),q=u.searchParams,t=q.get('gasketType')||'',y=q.get('year'),mk=(q.get('make')||'').toLowerCase(),md=(q.get('model')||'').toLowerCase();
  const ok=rows.filter(r=>fits(t,kind(r.atvType,r.fuelType,r.charge240)));let body=null;
  if(u.pathname.endsWith('/menu/year'))body=menu(uniq(ok.map(r=>r.year)).sort((a,b)=>b-a));
  else if(u.pathname.endsWith('/menu/make'))body=menu(uniq(ok.filter(r=>r.year===y).map(r=>r.make)).sort());
  else if(u.pathname.endsWith('/menu/model'))body=menu(uniq(ok.filter(r=>r.year===y&&r.make.toLowerCase()===mk).map(r=>r.model)).sort());
  else if(u.pathname.endsWith('/menu/options'))body=menu(ok.filter(r=>r.year===y&&r.make.toLowerCase()===mk&&r.model.toLowerCase()===md).map(r=>[[r.trany,r.cylinders&&r.cylinders+' cyl',r.displ&&r.displ+' L'].filter(Boolean).join(', '),r.id]));
  else {const r=rows.find(r=>r.id===u.pathname.slice(1));if(r)body=JSON.stringify(r);}
  return body;};
 N.epaArchive=(id,pth)=>{L.reads.push(pth);setTimeout(()=>{
  if(!L.downloaded)return onNativeResult(id,{error:'not_downloaded',code:'not_downloaded'});
  const body=L.answer(pth);onNativeResult(id,body==null?{error:'not in the saved EPA list'}:{body,archived:L.archived});},20);};
},[rows.concat(opts&&opts.rows||[]),Object.assign({},opts,{rows:null})]);}
module.exports={rows,install};
