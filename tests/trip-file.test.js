// Shared trip files (.gasket, owner 0.0.626): a small zip Gasket shares through Android's share sheet and opens from
// Files / Messages / email, instead of the long text block. tripfile.js (pure) + tripui / MainActivity / manifest wiring.
const assert = require('assert'), fs = require('fs'), zlib = require('zlib');
const F = require('../assets/web/tripfile.js');

(async () => {
  // a typical trip: 3 stops, a rest, 3 Google Maps route options with their lines
  const line = n => Array.from({ length: n }, (_, i) => [35 + i / 1000, -92 + i / 700]);
  const trip = {
    v: 1,
    stops: [
      { address: '100 Main St, Little Rock, AR 72201', label: 'Little Rock', lat: 34.7465, lng: -92.2896, placeId: 'ChIJ1', fromLink: true },
      { address: 'Conway Hotel, Conway, AR', label: 'Conway Hotel', lat: 35.0887, lng: -92.4421, placeId: 'ChIJ2', rest: { kind: 'hotel', minutes: 480 } },
      { address: '200 Elm St, Dallas, TX 75201', label: 'Dallas', lat: 32.7767, lng: -96.797, placeId: 'ChIJ3' }
    ],
    avoid: { tolls: false, highways: false, ferries: false }, avoidDetected: false, routeIndex: 1,
    mapsRoutes: [0, 1, 2].map(k => ({ via: ['I-30 W', 'US-67 S and I-30 W', 'US-82 W'][k], miles: 320 + k * 9, minutes: 300 + k * 12, points: line(400) }))
  };
  const summary = 'Gasket trip: Little Rock → Dallas\n320 mi · 5 h · regular\n1. Exxon — mile 140 — $2.79/gal';
  const created = new Date('2026-12-20T15:00:00Z');
  const bytes = await F.make(trip, summary, { app: '0.0.626', title: 'Little Rock → Dallas', created });
  assert.ok(bytes instanceof Uint8Array && bytes[0] === 0x50 && bytes[1] === 0x4b, 'a zip');
  const textBlock = '-----GASKET TRIP-----\n' + JSON.stringify(trip) + '\n-----END GASKET TRIP-----';
  console.log('typical trip file: ' + bytes.length + ' bytes (the text block was ' + textBlock.length + ' characters)');
  assert.ok(bytes.length < textBlock.length / 2, 'the file is much smaller than the text block');
  assert.ok(bytes.length < 20000, 'a typical trip file is under 20 KB');

  // round trip
  const r = await F.read(bytes);
  assert.deepEqual(r.trip, trip, 'the trip comes back as shared');
  assert.equal(r.summary, summary);
  assert.equal(r.manifest.format, 'gasket-trip'); assert.equal(r.manifest.version, 1); assert.equal(r.manifest.stops, 3);
  assert.equal(r.manifest.created, created.toISOString()); assert.equal(r.manifest.app, '0.0.626');

  // any unzip tool reads it (here: Node's zlib on the deflated entries)
  const files = await F.unzip(bytes);
  assert.deepEqual(Object.keys(files).sort(), ['manifest.json', 'summary.txt', 'trip.json']);
  const dv = new DataView(bytes.buffer, bytes.byteOffset), nameLen = dv.getUint16(26, true), csize = dv.getUint32(18, true);
  assert.equal(dv.getUint16(8, true), 8, 'deflated');
  assert.equal(zlib.inflateRawSync(bytes.subarray(30 + nameLen, 30 + nameLen + csize)).toString(), new TextDecoder().decode(files['manifest.json']));

  // never anything private, even if a stop carried it
  const leaky = JSON.parse(JSON.stringify(trip)); leaky.stops[0].apiKey = 'AIza-secret'; leaky.stops[1].rest.hereKey = 'here'; leaky.token = 't'; leaky.stops[2].password = 'p';
  const clean = (await F.read(await F.make(leaky, ''))).trip;
  assert.ok(!/AIza|"here"|"t"|"p"/.test(JSON.stringify(clean)), 'keys, tokens and passwords are dropped: ' + JSON.stringify(clean).slice(0, 200));
  assert.equal(clean.stops[1].rest.kind, 'hotel', 'the rest of the trip stays');
  assert.equal(F.clean({ key: 'end', phone: '555' }).key, 'end', 'a stop\'s own key and a place phone stay');

  // refused files say why
  const refuse = async (b, re, why) => { await assert.rejects(F.read(b), e => re.test(e.message), why); };
  await refuse(new TextEncoder().encode('-----GASKET TRIP-----'), /isn't a Gasket trip/, 'not a zip');
  const other = await F.zip([{ name: 'manifest.json', data: new TextEncoder().encode('{"format":"something"}') }]);
  await refuse(other, /isn't a Gasket trip/, 'another zip');
  const newer = await F.zip([{ name: 'manifest.json', data: new TextEncoder().encode('{"format":"gasket-trip","version":2}') }, { name: 'trip.json', data: new TextEncoder().encode(JSON.stringify(trip)) }]);
  await refuse(newer, /newer Gasket/, 'a newer format');
  const broken = bytes.slice(); broken[60] ^= 0xff; await refuse(broken, /damaged|isn't|packing/, 'damaged');
  await assert.rejects(F.make({ stops: [trip.stops[0]] }, ''), /two stops/);

  // names and base64
  assert.equal(F.fileName('Little Rock', 'Dallas, TX'), 'Gasket trip - Little Rock to Dallas, TX.gasket');
  assert.equal(F.fileName('a/b:c', ''), 'Gasket trip.gasket');
  assert.deepEqual(Array.from(F.fromBase64(F.toBase64(bytes))), Array.from(bytes));

  // ---- wiring ----
  const ui = fs.readFileSync('assets/web/tripui.js', 'utf8'), html = fs.readFileSync('assets/web/index.html', 'utf8');
  const java = fs.readFileSync('src/com/bensanzone/fuelmap/MainActivity.java', 'utf8'), manifest = fs.readFileSync('AndroidManifest.xml', 'utf8');
  assert.ok(html.indexOf('tripfile.js') > 0 && html.indexOf('tripfile.js') < html.indexOf('tripui.js'), 'tripfile.js loads before tripui.js');
  assert.match(ui, /call\('saveAndShareBytes', name, 'application\/octet-stream', TripFile\.toBase64\(bytes\), 'Gasket trip', msg\)/, 'Share sends the file with the summary as the message');
  assert.match(ui, /N\.shareText\('Gasket trip', lines\.concat\(\[[^\]]*tripBlock\(\)\]\)/, 'an older app still shares the text block');
  assert.match(ui, /current \? \{ current: true, label: 'Your location' \}/, 'your location is never shared');
  assert.match(ui, /window\.onSharedFile = async function \(name, b64\)[\s\S]{0,1600}A\.confirmDel\(\{ always: true, title: 'Open this shared trip\?'[\s\S]{0,300}newTrip\(tripBlock\(f\.trip\)\)/, 'opening asks first, then plans it like a pasted trip');
  assert.match(ui, /window\.__pendingFile/, 'a file shared before the page loaded opens once it has');
  assert.match(ui, /function importTrip\(text\)/, 'the old text block still imports');
  assert.match(java, /public void saveAndShareBytes\(final int reqId, final String name, final String mime, final String b64, final String subject, final String text\)/);
  assert.match(java, /i\.putExtra\(Intent\.EXTRA_TEXT, text\)/, 'the summary goes with the file');
  assert.match(java, /Intent\.ACTION_VIEW\.equals\(i\.getAction\(\)\)\) file = i\.getData\(\)/, 'opened from Files / email');
  assert.match(java, /getParcelableExtra\(Intent\.EXTRA_STREAM\)/, 'sent to Gasket');
  assert.match(java, /window\.onSharedFile\?onSharedFile\(/);
  assert.match(java, /SHARED_FILE_MAX = 5 \* 1024 \* 1024/);
  assert.match(java, /gasketFileRead/, 'the same intent isn\'t opened twice');
  assert.match(manifest, /android\.intent\.action\.VIEW[\s\S]{0,400}application\/vnd\.gasket\.trip[\s\S]{0,200}application\/octet-stream[\s\S]{0,100}application\/zip/, 'VIEW filter');
  assert.match(manifest, /android\.intent\.action\.SEND" \/>\s*<category android:name="android\.intent\.category\.DEFAULT" \/>\s*<data android:mimeType="application\/vnd\.gasket\.trip"/, 'SEND filter');
  assert.match(manifest, /android:mimeType="text\/plain"/, 'shared Maps links still come in');
  console.log('trip file: zip round trip, private fields dropped, refusals, share/open wiring');
})().catch(e => { console.error(e); process.exitCode = 1; });
