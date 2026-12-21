// Every plug-in hybrid fueleconomy.gov lists -> assets/web/phevlist-data.js, so the Garage's gas menus can leave them out
// when the menus come from fueleconomy.gov itself (its menus can't tell a plug-in hybrid from a gas car).
//   node tools/gen-phev-list.js <vehicles.csv from https://www.fueleconomy.gov/feg/epadata/vehicles.csv.zip> <snapshot date>
// Rows: 'Make|Model': [[year, id, ...] ...]; a year is negative when that year's model also has versions that aren't plug-ins.
// The rule is EpaArchive.kind's: atvType "Plug-in Hybrid", or "Hybrid" with a 240 V charging time (Lamborghini Revuelto / Temerario).
const fs=require('fs'),path=require('path');
function split(l){const o=[];let b='',q=false;for(let i=0;i<l.length;i++){const c=l[i];if(q){if(c==='"'){if(l[i+1]==='"'){b+='"';i++;}else q=false;}else b+=c;}else if(c==='"')q=true;else if(c===','){o.push(b);b='';}else b+=c;}o.push(b);return o;}
const lines=fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).filter(Boolean),head=split(lines[0]),at=Object.fromEntries(head.map((h,i)=>[h,i]));
const plug=f=>/^plug-in/i.test(f[at.atvType])||/^hybrid$/i.test(f[at.atvType])&&+f[at.charge240]>0;
const models={},other=new Set();let n=0;
for(const l of lines.slice(1)){const f=split(l),y=+f[at.year],k=f[at.make]+'|'+f[at.model];if(plug(f)){n++;const m=models[k]=models[k]||{};(m[y]=m[y]||[]).push(+f[at.id]);}else other.add(y+'|'+k);}
const out={};Object.keys(models).sort().forEach(k=>{out[k]=Object.keys(models[k]).map(y=>[other.has(y+'|'+k)?-y:+y].concat(models[k][y].sort((a,b)=>a-b)));});
const file=path.join(__dirname,'..','assets','web','phevlist-data.js');
fs.writeFileSync(file,'/* Built by tools/gen-phev-list.js from the EPA vehicle list ('+(process.argv[3]||'?')+'): '+n+' plug-in hybrids. Public domain. */\n(function(r){r.PHEV_ROWS='+JSON.stringify(out)+';})(typeof window!==\'undefined\'?window:globalThis);\n');
console.log(n+' plug-in hybrids, '+fs.statSync(file).size+' bytes');
