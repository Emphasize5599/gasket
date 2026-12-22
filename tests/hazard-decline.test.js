// Automatic hazard decline: a picked kind of hazard crosses a departure time out. It replaced automatic approval, whose
// old setting meant the opposite and must never be read as this one.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),W=require('../assets/web/timewindows.js'),P=require('../assets/web/tripprefs.js');
const kinds={rain:['Rain'],storm:['Thunderstorms'],alert:['Weather alert']},haz=(fromMi,toMi,kind='rain')=>({kind,fromMi,toMi,level:1}),read=(...hazards)=>({hazards,stats:{points:2,weather:2,errors:0}});
const hits=(r,rules,total=300)=>W.declinedHazards(r,rules,total,kinds).map(h=>h.kind);
// starts empty; only its own version counts
for(const old of [undefined,null,{},{version:2,allow:['rain'],endpointAllow:['storm'],endpointMiles:50},{enabled:true,ask:['rain']},{kinds:['rain']},[]]){assert.deepEqual(W.declineRules(old),{version:1,kinds:[],endMiles:0});assert.deepEqual(hits(read(haz(0,20)),old),[]);}
const rain={version:1,kinds:['rain'],endMiles:0};
assert.deepEqual(hits(read(haz(100,150)),rain),['rain']);assert.deepEqual(hits(read(haz(100,150,'storm')),rain),[],'other hazards stay in the normal review');assert.deepEqual(hits(read(haz(0,5),haz(9,20,'storm'),haz(100,150)),rain),['rain','rain']);
assert.deepEqual(hits(read({...haz(1,2),aiPending:true}),rain),['rain'],'not rated yet still counts');assert.deepEqual(hits(read(haz(1,2,'meteor')),{...rain,kinds:['alert']}),['alert'],'an unknown hazard is shown, and counted, as an alert');
assert.deepEqual(hits(null,rain),[]);assert.deepEqual(hits({error:'offline',hazards:[]},rain),[],'no forecast isn’t a hazard (and isn’t clear: coverageIssues)');assert(W.coverageIssues({error:'offline',hazards:[]}).length);
// near the ends: only a hazard wholly inside the zone is let through, and anything unclear is not
const near={...rain,endMiles:50};for(const [a,b,out] of [[0,50,0],[250,300,0],[49,51,1],[249,251,1],[20,280,1],[100,150,1],[-1,20,1],[0,301,1],[20,10,1]])assert.equal(hits(read(haz(a,b)),near).length,out,a+'-'+b);
assert.equal(hits(read(haz(0,20)),near,NaN).length,1);assert.equal(hits(read({kind:'rain'}),near).length,1);for(const n of [-1,'x',NaN,null])assert.equal(W.declineRules({...rain,endMiles:n}).endMiles,0);
// restCommit (tripui.js) still asks these: nothing is let through automatically, whatever was saved
assert.equal(W.approvalRules({version:2,allow:['rain']}).enabled,false);assert.equal(W.autoAllowed(read(),{version:2,allow:['rain']},kinds,300),false);assert.equal(W.autoReasons,undefined);
// per-trip settings, shares and imports: the new key travels, the old one doesn't come back or turn around
const S={trip:{},hourlyHazardApproval:{version:2,allow:['rain']},hazardDecline:{version:1,kinds:['storm'],endMiles:5}},snap=P.read(S);assert.deepEqual(snap.top.hazardDecline,S.hazardDecline);assert(!('hourlyHazardApproval' in snap.top));
for(const from of [P.fromShared({top:{hourlyHazardApproval:{version:2,allow:['rain']}},trip:{}}),{trip:{},top:{hourlyHazardApproval:{version:2,allow:['rain']}}}]){const T={trip:{}};P.apply(T,from);assert.deepEqual(W.declineRules(T.hazardDecline).kinds,[]);}
assert.deepEqual(P.fromShared(P.share(snap)).top.hazardDecline,S.hazardDecline);
const web=path.join(__dirname,'../assets/web');for(const f of fs.readdirSync(web).filter(f=>/\.(js|html)$/.test(f))){let s=fs.readFileSync(path.join(web,f),'utf8');if(f==='tripui.js')s=s.replace('rules=TimeWindows.approvalRules(S.hourlyHazardApproval)','').replace("'limitLookup','hourlyHazardApproval'",'').replace('your automatic-approval rules still apply','');assert(!/hourlyHazardApproval|HazardApproval|[Aa]utomatic(ally)? (hazard )?approv/.test(s),f+' still speaks of automatic approval');}
console.log('Hazard decline: own key, starts empty, picked kinds only, end zones, unknown and unrated hazards, old approvals never turn into declines.');
