// Each station shows its own brand's logo, or the neutral gray G for stations Gasket doesn't track — never another
// brand's. Real-world station names as Google Maps lists them, with the brand they should get.
const assert=require('node:assert/strict');
const fs=require('fs'),path=require('path');
const P=require('../assets/web/pricing.js'),K=require('../assets/web/keylessgas.js');

const NAMES=[
  // Murphy USA: its own names, and names that only contain the word
  ['Murphy USA','murphy'],['Murphy USA #7212','murphy'],['MURPHY USA','murphy'],['MurphyUSA','murphy'],['Murphy Express','murphy'],
  ['Murphy Express #8705','murphy'],['Murphy Oil USA','murphy'],['Murphy','murphy'],['Murphy USA (Walmart)','murphy'],
  ["Murphy's Market",null],['Murphy Mart',null],['Shell - Murphy Rd','other-chain'],['Speedway - Murphy Ave','other-chain'],['Murphy Road Citgo','citgo'],
  // Speedway and the chains people mix up with tracked brands
  ['Speedway','other-chain'],['Speedway #6142','other-chain'],['7-Eleven','other-chain'],['Circle K','other-chain'],['Kangaroo Express','other-chain'],
  ['Sunoco','other-chain'],['Sun Mart',null],['BP','other-chain'],['Amoco','other-chain'],['Shell','other-chain'],['Shellbourne Food Mart',null],
  ['Marathon Gas','other-chain'],['ARCO','other-chain'],['Valero','other-chain'],['Valley Fuel',null],['Phillips 66','other-chain'],["Casey's",'other-chain'],
  ["Love's Travel Stop",'other-chain'],['Pilot Travel Center','other-chain'],['QuikTrip','other-chain'],['RaceTrac','other-chain'],['Hwy 76 Mart',null],
  // Exxon / Mobil
  ['Exxon','exxon'],['ExxonMobil','exxon'],['Exxon Mobil','exxon'],['Mobil','mobil'],['Mobil Mart','mobil'],['Mobile Gas',null],['Mobil 1 Lube Express',null],
  ['Exxon - Walmart Dr','exxon'],['Mobil on Citgo Rd','mobil'],
  // Walmart / Sam's Club
  ['Walmart Fuel Station','walmart'],['Wal-Mart Fuel Center','walmart'],['Walmart Neighborhood Market Fuel','walmart'],["Sam's Club Gas Station",'sams'],
  ['Sams Club Fuel Center','sams'],["Sam’s Club Gas",'sams'],["Sam's Food Mart",null],['Citgo - Sams Club Blvd','citgo'],
  // CITGO
  ['CITGO','citgo'],['Citgo Quick Stop','citgo'],
];
NAMES.forEach(function(n){
  var want=n[1]==='other-chain'?null:n[1],got=P.detectBrand(n[0]);
  assert.equal(got,want,'"'+n[0]+'" → '+want+', got '+got);
  if(n[1]==='other-chain')assert.ok(P.otherChain(n[0]),'"'+n[0]+'" is recognized as another chain');
  if(n[1]===null)assert.ok(!P.otherChain(n[0]),'"'+n[0]+'" is not taken for another chain');
});

// the website only decides for a name that says nothing — never for a listing named for another chain
assert.equal(P.detectBrand('Smith Fuel','https://www.exxon.com/en/find-station'),'exxon');
assert.equal(P.detectBrand('Quick Stop','https://www.murphyusa.com/'),'murphy');
assert.equal(P.detectBrand('Speedway','https://www.murphyusa.com/'),null,'a Speedway is not a Murphy USA whatever it links to');

// Maps listings of two brands at one corner stay two stations; the gray Speedway never becomes Murphy
const at=(o)=>Object.assign({lat:35.25,lng:-91.73,google:true,source:'Google Maps web',address:'100 Main St, Testville',prices:{}},o);
const murphy=at({id:'web:m',featureId:'m',name:'Murphy USA',brand:'murphy',prices:{regular:{price:2.79}}});
const speedway=at({id:'web:s',featureId:'s',name:'Speedway',brand:'other',lat:35.2501});
const kept=P.mergeSites([murphy,speedway]);
assert.equal(kept.length,2,'Murphy USA and Speedway at one corner stay apart');
assert.equal(kept.find(s=>s.name==='Speedway').brand,'other');
// even joined through a nameless listing between them
const mart=at({id:'web:f',featureId:'f',name:'Food Mart',brand:'other',lat:35.25005});
const three=P.mergeSites([murphy,mart,speedway]);
assert.ok(three.every(s=>s.name!=='Speedway'||s.brand==='other'),'Speedway never takes the Murphy brand');
assert.equal(three.filter(s=>s.name==='Speedway').length,1);
// a store listing and its fuel brand still merge (the old behavior)
const store=at({id:'web:t',featureId:'t',name:'Trimble Food Mart',brand:'other',prices:{regular:{price:2.79},diesel:{price:3.5}}});
const merged=P.mergeSites([store,murphy]);
assert.equal(merged.length,1);assert.equal(merged[0].brand,'murphy','the store listing takes its one fuel brand');
// two tracked brands don't merge; two untracked chains still can (both gray: an old brand still listed)
assert.equal(P.mergeSites([murphy,at({id:'web:w',featureId:'w',name:'Walmart Fuel Station',brand:'walmart',lat:35.2501,prices:{regular:{price:2.79}}})]).length,2);
assert.equal(P.mergeSites([at({id:'web:a',featureId:'a',name:'Shell',brand:'other'}),at({id:'web:b',featureId:'b',name:'Sunoco',brand:'other',lat:35.2501})]).length,1);

// stations saved under the old loose rules get today's brand when read back
assert.equal(P.rebrand(at({id:'web:x',name:"Murphy's Market",brand:'murphy'})).brand,'other');
assert.equal(P.rebrand(at({id:'web:y',name:'Shell - Murphy Rd',brand:'murphy'})).brand,'other');
assert.equal(P.rebrand(at({id:'web:z',name:'Exxon - Walmart Dr',brand:'walmart'})).brand,'exxon');
assert.equal(P.rebrand(murphy),murphy,'a real Murphy USA is untouched');
const official={id:'mu-7212',murphyStore:'7212',brand:'murphy',name:'Murphy Express',lat:35,lng:-92};
assert.equal(P.rebrand(official),official,'official Murphy stores are untouched');
const web={id:'web:w',name:'Smith Fuel',brand:'exxon',lat:35,lng:-92};
assert.equal(P.rebrand(web),web,'a brand that came from the website stays');
assert.equal(P.reconcileStations([at({id:'web:q',name:"Murphy's Market",brand:'murphy'})])[0].brand,'other');
assert.equal(K.dedupeDiscovery([at({id:'web:q',featureId:'q',name:'Shell - Murphy Rd',brand:'murphy'})],P)[0].brand,'other');

// icons: each brand's are its own checked addresses; Murphy's never the speedometer favicon.ico
assert.deepEqual(P.logoUrls('murphy'),['https://www.murphyusa.com/apple-touch-icon.png']);
assert.ok(!P.logoUrls('murphy').some(u=>/favicon\.ico|duckduckgo/.test(u)));
assert.deepEqual(P.logoUrls('exxon'),[],'Exxon keeps its letter (the icon services give the combined Exxon Mobil mark)');
assert.deepEqual(P.logoUrls('other'),[],'other stations: the neutral gray G');
['walmart','sams','mobil','citgo'].forEach(b=>assert.ok(P.logoUrls(b).length,b+' has an icon source'));
Object.keys(P.BRANDS).forEach(b=>P.logoUrls(b).forEach(u=>{
  assert.ok(u.startsWith('https://'));
  const dom=b==='murphy'?'murphyusa.com':b==='sams'?'samsclub.com':b+'.com';
  assert.ok(u.includes(dom),b+"'s icon comes from its own domain: "+u);
}));
assert.ok(P.LOGO_VERSION>=2);
// app.js: icons only from Pricing.logoUrls, saved ones from older sources dropped by version
const app=fs.readFileSync(path.join(__dirname,'../assets/web/app.js'),'utf8');
assert.ok(!/LOGO_SITES|duckduckgo|s2\/favicons/.test(app),'app.js has no icon-service guessing left');
assert.ok(/ver\.v\.n !== P\.LOGO_VERSION\) \{ KV\.clear\('logos'\)/.test(app),'old saved icons are cleared once');
assert.ok(/P\.logoUrls\(b\)/.test(app));
console.log('brand-match: ok ('+NAMES.length+' names)');
