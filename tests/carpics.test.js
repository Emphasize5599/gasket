// Car pictures: NHTSA's photo, picking a Wikimedia Commons photo by file name, photo vs doodle, the body to draw.
const assert = require('assert');
const C = require('../assets/web/carpics.js');
assert.equal(C.photoModel({model:'Mirai XLE'}),'Mirai');
assert.equal(C.photoModel({model:'Model 3 Long Range AWD'}),'Model 3');
assert.equal(C.baseModel('Venza AWD'), 'Venza'); assert.equal(C.baseModel('Corolla Hybrid'), 'Corolla Hybrid');
assert.deepEqual(C.nhtsaPic({ results: [{ vehiclePicture: null }, { vehiclePicture: 'https://static.nhtsa.gov/images/vehicles/1_st0640_046.png', trim: '5 HB', vehicleModel: 'PRIUS' }] }), { url: 'https://static.nhtsa.gov/images/vehicles/1_st0640_046.png', body: '5 HB PRIUS' });
assert.equal(C.nhtsaPic({ results: [] }), null);
assert.equal(C.nhtsaPic({results:[{vehiclePicture:'wrong',trim:'LE'},{vehiclePicture:'right',trim:'XLE'}]},{trim:'XLE'}).url,'right','prefer the matching NHTSA trim');
assert.equal(C.nhtsaPic({results:[{vehiclePicture:'srw',trim:'CREW CAB'}]},{info:{drw:'yes'}}),null,'do not represent a known dually with an unverified standard pickup');
// Commons: the make and model in the file name, the year (or near it) and "front" count; interiors, rear views, other cars are out
const pg = (title, index, w, h) => ({ title: 'File:' + title, index, imageinfo: [{ width: w || 1600, height: h || 1000, thumburl: 'https://upload.wikimedia.org/thumb/' + index + '.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:' + index,
  extmetadata: { Artist: { value: '<a href="x">Test Photographer</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] });
const prius = [pg('Toyota Prius inside.jpg', 1), pg('Toyota Prius 2005 (Chile).jpg', 2), pg('2005 Toyota Prius T Spirit 1.5 Rear.jpg', 3), pg('2005 Toyota Prius T Spirit 1.5 Front.jpg', 4),
  pg('2016 Toyota Prius Two.jpg', 5), pg('Toyota Prius 2005.jpg', 6), pg('Toyota logo.svg', 7)];
const r = C.wikiPick(prius, { year: 2005, make: 'Toyota', model: 'Prius' });
assert.ok(C.wikiPick([pg('Toyota-mirai-2021-009.jpg',1)],{year:2021,make:'Toyota',model:'Mirai XLE'}),'EPA trim suffix must not reject a matching model photo');
assert.equal(C.wikiPick([pg('1996 Ram 3500 front 2024-10-15.jpg',1)],{year:2024,make:'RAM',model:'3500'}),null,'photo date cannot disguise a different generation');
assert.equal(C.wikiPick([pg('2024 Ram 3500 SRW front.jpg',1)],{year:2024,make:'RAM',model:'3500',info:{drw:'yes'}}),null,'known dually must not select an explicitly SRW photo');
assert.equal(C.wikiPick([pg('Toyota Prius front.jpg',1)],{year:2016,make:'Toyota',model:'Prius'}),null,'an undated photo is not automatic proof of the model year');
assert.equal(C.wikiPick([pg('2016 Toyota Prius C front.jpg',1)],{year:2016,make:'Toyota',model:'Prius'}),null,'a sibling model must not represent the car');
assert.ok(C.wikiPick([pg('2024 Ram 3500 dual rear wheels front.jpg',1)],{year:2024,make:'Ram',model:'3500',info:{drw:'yes'}}),'dual rear wheels is configuration, not a rear-view photo');
assert.equal(C.wikiPick([pg('2016 Toyota Prius front.jpg',1)],{year:2019,make:'Toyota',model:'Prius'}),null,'do not silently cross a multi-year facelift gap');
assert.deepEqual(r, { title: '2005 Toyota Prius T Spirit 1.5 Front.jpg', url: 'https://upload.wikimedia.org/thumb/4.jpg', page: 'https://commons.wikimedia.org/wiki/File:4', artist: 'Test Photographer', license: 'CC BY-SA 4.0' });
const civic = [pg('1992 Honda CR-X Del-Sol VXi.jpg', 1), pg('Honda CR-X del Sol 002.JPG', 2), pg('1998 Honda Civic EX coupe, front left, 06-21-2022.jpg', 3)];
assert.equal(C.wikiPick(civic, { year: 1998, make: 'Honda', model: 'Civic' }).title, '1998 Honda Civic EX coupe, front left, 06-21-2022.jpg', 'another model is skipped');
assert.equal(C.wikiPick([pg('2003 Subaru Outback wagon front.jpg', 1)], { year: 2003, make: 'Subaru', model: 'Outback' }).title, '2003 Subaru Outback wagon front.jpg', '"Outback" isn\'t a rear view');
assert.equal(C.wikiPick([pg('2016 Toyota Prius Two.jpg', 1)], { year: 2005, make: 'Toyota', model: 'Prius' }), null, 'another generation: none');
assert.equal(C.wikiPick([pg('Ford Ranger dashboard.jpg', 1), pg('Ford Ranger engine.jpg', 2)], { year: 1994, make: 'Ford', model: 'Ranger' }), null);
assert.equal(C.wikiPick([pg('Toyota Town Ace.jpg', 1)], { year: 2008, make: 'Chrysler', model: 'Town and Country' }), null, 'every word of the model');
// 0.0.653: the owner's 2025 RAV4 PHEV got a photo of its hanging engine ("hybrid system"); Toyota renamed Prime to PHEV for 2025
// (live Commons titles, 2026-12-21)
const rav4=[pg('2026 Toyota RAV4 PHEV hybrid system.jpg',1),pg('2026 Toyota RAV4 PHEV engine.jpg',2),pg('2026 Toyota RAV4 PHEV GR Sport Prototype.jpg',3),
  pg('TOYOTA RAV4 PHEV RAV4 PRIME (XA50) China.jpg',4),pg('2024 Toyota RAV4 Prime XSE Premium in Silver Sky with Midnight Black roof, rear left.jpg',31),
  pg('2024 Toyota RAV4 Prime XSE Premium in Silver Sky with Midnight Black roof, front left.jpg',32)];
assert.equal(C.wikiPick(rav4,{year:2025,make:'Toyota',model:'RAV4 PHEV AWD'}).title,'2024 Toyota RAV4 Prime XSE Premium in Silver Sky with Midnight Black roof, front left.jpg','a 2025 PHEV finds the same car named Prime, never the drivetrain');
assert.equal(C.wikiPick(rav4.slice(0,3),{year:2025,make:'Toyota',model:'RAV4 PHEV AWD'}),null,'engine / system / prototype pictures are not the car');
assert.equal(C.wikiPick([pg('2024 Toyota RAV4 PHEV front.jpg',1)],{year:2024,make:'Toyota',model:'RAV4 Prime 4WD'}).title,'2024 Toyota RAV4 PHEV front.jpg','Prime finds PHEV too');
assert.equal(C.wikiPick([pg('2024 Toyota RAV4 front.jpg',1)],{year:2024,make:'Toyota',model:'RAV4 Prime 4WD'}),null,'a plug-in still needs its plug-in name');
const parts=pg('2025 Toyota RAV4 PHEV detail.jpg',1);parts.imageinfo[0].extmetadata.Categories={value:'Toyota A25A engine|Hybrid powertrains'};
assert.equal(C.wikiPick([parts],{year:2025,make:'Toyota',model:'RAV4 PHEV AWD'}),null,'categories about parts: not a whole car');
assert.ok(C.wikiPick([pg('2025 Toyota RAV4 PHEV at the Tokyo Motor Show.jpg',1)],{year:2025,make:'Toyota',model:'RAV4 PHEV AWD'}),'a motor show is not a motor');
// photo vs doodle
const car = { year: 2005, make: 'Toyota', model: 'Prius', pic: { nhtsa: { url: 'n' }, wiki: { url: 'w' } } };
assert.equal(C.which(car), 'nhtsa'); assert.equal(C.which(Object.assign({}, car, { pic: { nhtsa: { fail: 1 }, wiki: { url: 'w' } } })), 'wiki');
assert.equal(C.which(Object.assign({}, car, { pic: { nhtsa: { fail: 1 }, wiki: { fail: 1 } } })), null, 'no photo: the doodle');
assert.equal(C.which(Object.assign({}, car, { picMode: 'doodle' })), null, 'doodle mode: always the drawing');
assert.equal(C.sig({ year: 2020, make: 'Toyota', model: 'Camry AWD', trim: 'LE' }), '2020|toyota|camry', 'one photo per model');
// the body to draw
assert.equal(C.bodyOf({ info: { body: 'Hatchback/Liftback/Notchback' } }), 'hatch');
assert.equal(C.bodyOf({ info: { body: 'Sport Utility Vehicle (SUV)/Multi-Purpose Vehicle (MPV)' } }), 'suv');
assert.equal(C.bodyOf({ epa: { vclass: 'Minivan - 2WD' } }), 'minivan'); assert.equal(C.bodyOf({ epa: { vclass: 'Small Station Wagons' } }), 'wagon');
assert.equal(C.bodyOf({ epa: { vclass: 'Standard Pickup Trucks 4WD' } }), 'pickup'); assert.equal(C.bodyOf({ epa: { vclass: 'Vans, Passenger Type' } }), 'van');
assert.equal(C.bodyOf({ epa: { vclass: 'Two Seaters' } }), 'coupe'); assert.equal(C.bodyOf({ epa: { vclass: 'Midsize Cars' } }), 'sedan');
assert.equal(C.bodyOf({ pic: { nhtsa: { body: '5 HB PRIUS' } } }), 'hatch'); assert.equal(C.bodyOf({ type: 'truck' }), 'pickup'); assert.equal(C.bodyOf({}), 'sedan');
// Fuel API (with a key): the trim, its factory colors, shown only for a picked color (or when there's no other photo)
const L = [{ id: '1', trim: 'LE', drivetrain: 'FWD' }, { id: '2', trim: 'LE', drivetrain: 'AWD' }, { id: '3', trim: 'XSE V6', drivetrain: 'FWD' }];
assert.deepEqual(C.matchTrim(L, 'le', ''), { v: L[0], exact: true }); assert.deepEqual(C.matchTrim(L, 'LE', 'AWD'), { v: L[1], exact: true });
assert.deepEqual(C.matchTrim(L, 'XSE', ''), { v: L[2], exact: false }); assert.deepEqual(C.matchTrim(L, 'Nightshade', ''), { v: L[0], exact: false }); assert.equal(C.matchTrim([], 'LE'), null);
assert.equal(C.driveOf('Venza AWD'), 'AWD');
const V = { products: [{ productFormats: [{ code: 'color_0640_032_png', assets: [
  { url: 'u070', shotCode: { color: { code: '070', oem_name: 'Blizzard Pearl', simple_name: 'White', rgb1: 'FFFFFF' } } },
  { url: 'u218', shotCode: { color: { code: '218', oem_name: 'Midnight Black Metallic', simple_name: 'Black', rgb1: '000417' } } },
  { url: 'u218b', shotCode: { color: { code: '218' } } }] }, { code: 'color_0640_001_png', assets: [{ url: 'side', shotCode: { color: { code: '1G3' } } }] }] }] };
const cols = C.colorsOf(V, 'color_0640_032_png');
assert.deepEqual(cols.map(c => c.code), ['070', '218'], 'one per paint, the front three-quarter (032) only');
assert.deepEqual(cols[1], { code: '218', name: 'Midnight Black Metallic', simple: 'Black', rgb: '#000417', url: 'u218' });
const fu = { colors: cols }, both = { nhtsa: { url: 'n' }, wiki: { fail: 1 }, fuel: fu };
assert.equal(C.which({ pic: both }, true), 'nhtsa', 'no color picked: NHTSA');
assert.equal(C.which({ pic: both, paint: { code: '218' } }, true), 'fuel', 'a factory color: Fuel API');
assert.equal(C.which({ pic: both, paint: { code: '218' } }, false), 'nhtsa', 'no key: NHTSA');
assert.equal(C.which({ pic: both, paint: { name: 'Red', rgb: '#a00' } }, true), 'nhtsa', 'a doodle color: still the photo');
assert.equal(C.which({ pic: { nhtsa: { fail: 1 }, wiki: { fail: 1 }, fuel: fu } }, true), 'fuel', 'no other photo: Fuel API');
assert.equal(C.which({ pic: { nhtsa: { fail: 1 }, wiki: { url: 'w' }, fuel: fu } }, true), 'wiki', 'Commons before Fuel API\'s default color');
assert.equal(C.which({ pic: both, paint: { code: '218' }, picMode: 'doodle' }, true), null, 'doodle mode');
assert.equal(C.sig({ year: 2020, make: 'Toyota', model: 'Camry', trim: 'LE' }, true), 'f3|2020|toyota|camry|le', 'Fuel API goes by the trim');
// older cars: Fuel API has their paint pictures only from the side (001)
const old = { products: [{ productFormats: [{ code: 'color_0640_032_png', assets: [] }, { code: 'color_0640_001_png', assets: [{ url: 's', shotCode: { color: { code: 'UA', oem_name: 'Black' } } }] }] }] };
assert.deepEqual(C.bestColors(old).map(x => x.url), ['s']); assert.deepEqual(C.bestColors(V).map(x => x.code), ['070', '218'], 'the front three-quarter when there is one');
console.log('car picture tests passed');
assert.equal(C.photoModel({model:'Corolla Hybrid (Normal/Eco modes)'}),'Corolla Hybrid');
assert.equal(C.closestModel([{model:'COROLLA CROSS'},{model:'COROLLA'},{model:'COROLLA HYBRID'}],{model:'Corolla Hybrid (Sport mode)'}),'COROLLA HYBRID');
assert.equal(C.closestModel([{model:'COROLLA CROSS'},{model:'COROLLA'}],{model:'Corolla Hybrid'}),'COROLLA');
assert.equal(C.closestModel([{model:'COROLLA CROSS'}],{model:'Corolla Hybrid'}),'Corolla Hybrid','never silently choose a different body');
// Commons captions: "22 Ram 3500 …" names a model year; a big truck's duals are never in its caption; a model's own look decides, for the listed trucks only
{
  const pg=(title,desc)=>({title:'File:'+title,imageinfo:[{url:'u',thumburl:'u',descriptionurl:'d',width:2000,height:1200,extmetadata:{LicenseShortName:{value:'CC0'},Artist:{value:'A'},ImageDescription:{value:desc||''}}}]});
  const pick=(title,car)=>{const x=C.wikiPick([pg(title)],car);return x&&x.title;};
  const tundra={year:2022,make:'Toyota',model:'Tundra 4WD'};
  assert.equal(pick('22 Toyota Tundra SR5.jpg',tundra),'22 Toyota Tundra SR5.jpg');assert.equal(pick('19 Toyota Tundra SR5.jpg',tundra),null);assert.equal(pick('Toyota Tundra.jpg',tundra),null,'an undated photo still isn\'t trusted');
  assert.equal(pick('95 Toyota Tundra.jpg',{year:2095,make:'Toyota',model:'Tundra'}),null,'95 is 1995');
  const f650={year:2024,make:'Ford',model:'F-650',largeVehicle:'straight',tires:{corners:{dually:true}}};
  assert.equal(pick('25 Ford F-650 Super Duty XL.jpg',f650),'25 Ford F-650 Super Duty XL.jpg');assert.equal(pick('25 Ford F-350 XL.jpg',{year:2024,make:'Ford',model:'F-350',tires:{corners:{dually:true}}}),null,'a pickup\'s duals still have to be in the photo');
  const semi={year:2024,make:'Freightliner',model:'Cascadia',largeVehicle:'semi'};
  assert.equal(pick('2019 Freightliner Cascadia sleeper.jpg',semi),'2019 Freightliner Cascadia sleeper.jpg');assert.equal(pick('Freightliner Cascadia 2013.jpg',semi),null,'the older cab');assert.equal(pick('2019 Toyota Tundra.jpg',tundra),null,'cars stay strict');
  assert.equal(C.which({pic:{demo:{url:'d'},nhtsa:{url:'n'}}},false),'demo');assert.equal(C.which({year:2020,make:'A',model:'B',pic:{demo:{url:'d'},chosen:{url:'c',sig:C.sig({year:2020,make:'A',model:'B'})}}},false),'chosen','a photo you chose wins');
  assert.equal(C.which({pic:{demo:{url:'d',imageFail:Date.now()},nhtsa:{url:'n'}}},false),'nhtsa');
}
