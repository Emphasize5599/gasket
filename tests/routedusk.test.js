const assert=require('node:assert/strict'),D=require('../assets/web/routedusk'),T=require('../assets/web/trip'),N=require('../assets/web/overnight');
function model(a,b,seconds){return T.buildRoute({distanceMeters:T.hav(a,b)*1609.344,duration:seconds+'s',polyline:{encodedPolyline:T.encodePolyline([a,b])},legs:[]},{city:30,hwy:40,comb:35});}
const z='America/New_York',a={lat:40.71,lng:-74},m=model(a,{lat:40.72,lng:-74},60),depart=Date.parse('2030-06-01T14:00:00Z'),r=D.first(m,depart,z),event=N.event('2030-06-01',z,{kind:'dusk'},m.pointAt(m.totalMi));assert(r&&!r.past);assert(Math.abs(r.at-event)<5*60000,'stationary endpoint agrees with existing civil-dusk event');
const west=model({lat:40.71,lng:-74},{lat:41,lng:-90},12*3600),range=D.range({routes:[{model:west,trafficKnown:true}],earliest:depart,latest:depart+5*3600000,zone:z});assert.equal(range.state,'ready');assert(range.end>range.start+10*60000,'different departure times change where dusk happens');assert(range.known>0);const east=model({lat:41,lng:-90},a,12*3600),back=D.range({routes:[east],earliest:depart,latest:depart+5*3600000,zone:'America/Chicago'});assert.equal(back.state,'ready');assert(back.end<range.end,'eastbound/westbound projections differ');
const late=D.range({routes:[m],earliest:Date.parse('2030-06-02T02:00Z'),latest:Date.parse('2030-06-02T03:00Z'),zone:z});assert(late.allPast,'late starts do not misleadingly show tomorrow’s dusk');const polar=model({lat:78,lng:15},{lat:78.01,lng:15},60);assert.equal(D.range({routes:[polar],earliest:depart,latest:depart,zone:'Arctic/Longyearbyen'}).state,'unavailable');assert.equal(D.range({routes:[],earliest:NaN,latest:depart,zone:z}).state,'input');for(const date of ['2030-03-10','2030-11-03']){const t=Date.parse(date+'T15:00Z');assert(D.first(m,t,z));}
const trip=model({lat:40.71,lng:-74},{lat:40.71,lng:-78},6*3600),evening=Date.parse('2030-06-01T21:00Z');
assert.equal(D.lightAt(a,Date.parse('2030-06-01T16:00Z')),'daylight');
assert.equal(D.lightAt(a,Date.parse('2030-06-01T06:00Z')),'nighttime');
assert.equal(D.lightAt(a,N.event('2030-06-01',z,{kind:'sunrise'},a)),'sunrise');
assert.equal(D.lightAt(a,N.event('2030-06-01',z,{kind:'sunset'},a)),'sunset');
const moving=D.sunsets(trip,evening,[]);
assert.equal(moving.length,1);
assert(moving[0].lng<-74&&moving[0].lng>-78,'sunset is placed on the road');
const restMile=trip.totalMi*.18,restPoint=trip.pointAt(restMile);
const resting=D.sunsets(trip,evening,[{mi:restMile,min:360}]);
assert.equal(resting.length,1);
assert.equal(resting[0].lng,restPoint.lng,'sunset during a rest is placed at the rest stop');
assert(resting[0].at>=evening+trip.timeTo(restMile)*1000);
assert.deepEqual(D.sunsets(m,depart,[]),[],'no marker when the trip ends before sunset');
const multi=D.sunsets(trip,evening,[{mi:restMile,min:36*60}]);
assert.equal(multi.length,2,'one marker for each sunset during a multi-day journey');
console.log('Sunset follows moving and stopped route clocks and appears only during the trip.');
console.log('Civil dusk, known route clocks, moving east/west, departure ranges, after-arrival dusk, already-ended dusk, DST and polar no-event cases passed');
