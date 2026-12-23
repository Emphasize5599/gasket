// Automatic hazard decline, "No working A/C": the feels-like limit, wet weather and fog, missing temperatures, saved values.
const assert=require('node:assert/strict'),W=require('../assets/web/timewindows.js'),R=require('../assets/web/routewx.js'),P=require('../assets/web/tripprefs.js');
// ---- what it feels like: the National Weather Service's heat index ----
assert.equal(Math.round(R.feelsLike(96,65)),121,'the NWS safety page’s own example');assert.equal(Math.round(R.feelsLike(90,70)),106);assert.equal(Math.round(R.feelsLike(100,40)),109);
assert.equal(R.feelsLike(70,50),70,'never less than the air');assert.equal(R.feelsLike(97,5),97,'dry heat isn’t called cooler than it is');assert.equal(R.feelsLike(88,null),88,'no humidity: the air temperature');assert.equal(R.feelsLike(undefined,50),null);assert.equal(R.feelsLike(null,50),null);
// ---- saved values ----
const old={version:1,kinds:['rain'],endMiles:5};
assert.deepEqual(W.declineRules(old),old,'a setting from before reads and compares as it did');for(const v of [old,undefined,null,{},{version:2,noAc:{on:true}},{version:1,noAc:'x'},{version:1,noAc:{on:'yes'}}])assert.equal(W.noAcRules(v).on,false);
assert.equal(W.noAcRules(old).maxF,85);assert.equal(W.noAcRules({version:1,noAc:{on:true,maxF:null}}).maxF,null,'no limit');assert.equal(W.noAcRules({version:1,noAc:{maxF:500}}).maxF,120);assert.equal(W.noAcRules({version:1,noAc:{maxF:'x'}}).maxF,null);
const on=(o={},end=0,kinds=[])=>({version:1,kinds,endMiles:end,noAc:Object.assign({on:true,maxF:85,kinds:[]},o)}),S={trip:{},hazardDecline:on({kinds:['wet']})},snap=P.read(S),T={trip:{}};
assert.deepEqual(snap.top.hazardDecline,S.hazardDecline);P.apply(T,snap);assert.deepEqual(W.declineRules(T.hazardDecline),S.hazardDecline);assert.deepEqual(P.fromShared(P.share(snap)).top.hazardDecline,S.hazardDecline,'templates, saved and shared trips carry it');
// ---- the limit ----
const pt=(mi,feelsF,o)=>Object.assign({mi,tF:feelsF,feelsF,dry:false,near:''},o),read=(temps,...hazards)=>({temps,hazards,stats:{points:temps.length,weather:temps.length,errors:0}}),far=[pt(0,80),pt(100,97,{near:'Amarillo'}),pt(200,90),pt(300,80)];
let h=W.noAcHits(read(far),on(),300);assert.equal(h.length,1,'one reason a time: the hottest');assert.deepEqual([h[0].kind,h[0].fromMi,h[0].toMi],['noac',50,250]);assert.equal(W.noAcText(h[0]),'No A/C: 97°F near Amarillo');
assert.equal(W.noAcText({kind:'noac',tF:91,feelsF:101,near:'',mi:140.4}),'No A/C: feels like 101°F at mile 140');assert.equal(W.noAcText({kind:'noac',tF:95,feelsF:95,mi:0}),'No A/C: 95°F at the start');
assert.deepEqual(W.noAcHits(read(far),on({maxF:97}),300),[],'at the limit is fine: only above');assert.deepEqual(W.noAcHits(read(far),on({on:false}),300),[]);assert.deepEqual(W.noAcHits(read(far),on({maxF:null}),300),[]);assert.deepEqual(W.noAcHits(null,on(),300),[]);
// near the ends, as other hazards: only a stretch wholly inside is ignored
const ends=[pt(0,95),pt(20,80),pt(280,80),pt(300,99)];assert.equal(W.noAcHits(read(ends),on({},10),300).length,0);assert.equal(W.noAcHits(read(ends),on({},9),300).length,1);assert.equal(W.noAcHits(read(ends),on(),300)[0].feelsF,99);
assert.equal(W.noAcHits(read([...ends.slice(0,2),pt(150,90),...ends.slice(2)]),on({},10),300)[0].feelsF,90,'the hottest one that counts, not the one near home');
// ---- a missing temperature is neither hot nor cool ----
const hole=[pt(0,80),pt(100,null),pt(300,80)];assert.deepEqual(W.noAcHits(read(hole),on(),300),[]);assert.equal(W.noAcGap(read(hole),on(),300),true);assert.equal(W.noAcGap(read(far),on(),300),false);
for(const r of [null,{error:'offline',hazards:[]},{hazards:[],stats:{}},read([])])assert.equal(W.noAcGap(r,on(),300),true);assert.equal(W.noAcGap(null,on({maxF:null}),300),false);assert.equal(W.noAcGap(null,old,300),false);
assert.equal(W.noAcGap(read([pt(0,82,{dry:true}),pt(300,70)]),on(),300),true,'82°F without its humidity could feel hotter than 85');assert.equal(W.noAcGap(read([pt(0,75,{dry:true}),pt(300,99,{dry:true})]),on(),300),false);
assert.equal(W.noAcGap(read([pt(0,null),pt(20,80),pt(300,80)]),on({},10),300),false,'only near the start');
// ---- wet weather and fog ----
const hz=kind=>({kind,level:1,fromMi:100,toMi:150}),kindsOf=(rules,...k)=>W.noAcHits(read([pt(0,60),pt(300,60)],...k.map(hz)),rules,300).map(x=>x.kind);
assert.deepEqual(kindsOf(on({kinds:['wet']}),'rain','storm','flood','tropical','fog','snow','ice','wind'),['rain','storm','flood','tropical']);assert.deepEqual(kindsOf(on({kinds:['fog']}),'rain','fog'),['fog']);assert.deepEqual(kindsOf(on(),'rain','fog'),[]);
assert.deepEqual(kindsOf(on({kinds:['wet','fog']},0,['rain']),'rain','fog'),['fog'],'one you already decline everywhere isn’t named twice');assert.equal(W.noAcText({kind:'rain'},'Rain'),'No A/C: Rain');
// ---- one leg of a whole trip ----
assert.deepEqual(W.legTemps(far,150,300).map(p=>[p.mi,p.feelsF]),[[0,97],[50,90],[150,80]]);assert.deepEqual(W.legTemps([pt(0,80),pt(300,90)],100,120).map(p=>[p.mi,p.feelsF]),[[0,80],[20,80]]);assert.equal(W.legTemps(undefined,0,1),undefined);
// ---- a real reading keeps them, with no extra request ----
(async()=>{
 const start=Math.floor(Date.now()/3600000)*3600000,line={totalMi:40,segs:[{from:0,to:40,t0:0,t1:2400}],pointAt:mi=>({lat:35.2+mi/69,lng:-101.8})},iso=t=>new Date(t).toISOString(),urls=[];
 const nws=async(temp,rh,city)=>{urls.length=0;return R.forRoute(line,async u=>{urls.push(u);if(/\/points\//.test(u))return {body:R.slim(u,JSON.stringify({properties:{forecastHourly:'https://api.weather.gov/gridpoints/AMA/1,1/forecast/hourly',relativeLocation:{properties:{city,state:'TX',distance:{value:9000}}}}}))};
  if(/hourly$/.test(u))return {body:R.slim(u,JSON.stringify({properties:{periods:Array.from({length:6},(_,i)=>({startTime:iso(start+i*3600000),endTime:iso(start+(i+1)*3600000),temperature:temp,temperatureUnit:'F',windSpeed:'5 mph',shortForecast:'Sunny',probabilityOfPrecipitation:{value:0},relativeHumidity:{value:rh}}))}}))};return null;},{depart:start+60000});};
 let r=await nws(90,70,'Amarillo');assert.deepEqual(r.temps.map(p=>[p.tF,p.feelsF,p.near,p.dry]),r.temps.map(()=>[90,106,'Amarillo',false]));assert.equal(W.noAcText(W.noAcHits(r,on(),40)[0]),'No A/C: feels like 106°F near Amarillo');assert.deepEqual(r.hazards,[],'90°F isn’t a heat hazard by itself');
 assert(!urls.some(u=>!/points|hourly|air-quality/.test(u)),'nothing new is asked: '+urls);
 r=await nws(null,70,'Amarillo');assert(r.temps.every(p=>p.tF===null&&p.feelsF===null));assert.equal(W.noAcGap(r,on(),40),true,'an hour without a temperature');
 const om=(await R.forRoute(line,async u=>{if(!/open-meteo\.com\/v1\/forecast/.test(u))return null;assert.match(u,/temperature_2m,relative_humidity_2m,/);const n=new URL(u).searchParams.get('latitude').split(',').length,time=Array.from({length:240},(_,i)=>iso(Math.floor(start/864e5)*864e5+i*3600000).slice(0,16)),f=v=>time.map(()=>v);return {body:JSON.stringify(Array.from({length:n},()=>({hourly:{time,weather_code:f(1),temperature_2m:f(90),relative_humidity_2m:f(70),precipitation:f(0),snowfall:f(0),visibility:f(20000),wind_gusts_10m:f(5)}})))};},{depart:start+60000})).temps;assert(om.length>1&&om.every(p=>p.feelsF===106&&p.near===''));
 console.log('no-ac-decline: ok');
})().catch(e=>{console.error(e);process.exit(1);});
