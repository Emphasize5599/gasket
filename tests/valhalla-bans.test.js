'use strict';
// Truck bans on a map installed before 0.1.2, without a new install. The map is a real one: tools/valhalla-truck-hours.sh
// built it with the 0.1.1 image, and map-new with today's rules. Valhalla itself is a stand-in here (the image check drives it).
const assert = require('node:assert/strict'), fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib'), { execFileSync, spawnSync } = require('node:child_process');
const V = require('../umbrel-store/gasket-valhalla/server.js'), B = require('../umbrel-store/gasket-valhalla/bans.js');
const FX = path.join(__dirname, 'fixtures/valhalla'), OLD = zlib.gunzipSync(fs.readFileSync(FX + '/map-0.1.1.tar.gz')), NEW = zlib.gunzipSync(fs.readFileSync(FX + '/map-new.tar.gz')), LIST = JSON.parse(fs.readFileSync(FX + '/bans.json', 'utf8'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gasket-bans-')), at = (f) => path.join(dir, f), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what) => { for (let i = 0; i < 400; i++) { if (f()) return; await sleep(25); } throw Error('timed out: ' + what); };
const same = (a, b) => spawnSync(process.execPath, ['tools/valhalla-bans.js', 'compare', a, b], { encoding: 'utf8' });

// ---- the map file ----
fs.writeFileSync(at('a.tar'), OLD); fs.writeFileSync(at('new.tar'), NEW);
assert.notEqual(same(at('a.tar'), at('new.tar')).status, 0, 'before: the limits differ');
const r = B.apply(at('a.tar'), LIST, at('undo'), 1e9);
assert.deepEqual([r.roads, r.edges, r.shortcuts, r.tiles], [3, 6, 2, 1]);
const cmp = same(at('a.tar'), at('new.tar')); assert.equal(cmp.status, 0, 'after: the same limits on every road and long hop as a new map\n' + cmp.stdout); assert.match(cmp.stdout, /2 \(2 limited\) \/ 2 \(2 limited\), different: 0/);
assert(fs.readFileSync(at('a.tar')).subarray(512 + 48).subarray(0, OLD.length - 560).equals(OLD.subarray(560)), 'the original tiles are untouched'); assert.equal(fs.statSync(at('a.tar')).size % 512, 0);
B.undo(at('a.tar'), at('undo')); assert(fs.readFileSync(at('a.tar')).equals(OLD), 'undo: byte for byte the original'); assert.equal(fs.existsSync(at('undo')), false);
// refused, with the map unchanged
const refused = (list, room, why, change) => { const m = Buffer.from(OLD); if (change) change(m); fs.writeFileSync(at('b.tar'), m); assert.throws(() => B.apply(at('b.tar'), list, at('undo'), room), why); assert(fs.readFileSync(at('b.tar')).equals(m)); fs.rmSync(at('undo'), { force: true }); };
refused(LIST, 100, /disk space/); refused({ version: 'x', tiles: [], ways: {} }, 1e9, /could not be read/);
const tile = Number(OLD.readBigUInt64LE([...Array(3).keys()].map((k) => 512 + k * 16).find((p) => OLD.readUInt32LE(p + 8) === LIST.tiles[0])));
refused(LIST, 1e9, /another version of Valhalla/, (m) => { m[tile + 16] = 0x34; }); refused(LIST, 1e9, /unexpected size/, (m) => { m[tile + 224] ^= 1; }); refused(LIST, 1e9, /no index/, (m) => { m[0] = 0x78; }); fs.writeFileSync(at('b.tar'), OLD);

// ---- limits for tractor-trailers, on a map built with 0.1.2's rules ----
// Way 14 (Weight Road, west half) is 5 t for every truck there. Way 15 is its east half; one long hop runs over both.
const limitsOf = (file) => { const fd = fs.openSync(file, 'r'), ix = B.readIndex(fd), out = {}; for (const e of ix.at.values()) { const b = B.readTile(fd, e), t = B.parse(b); for (const r of B.restrictions(b, t)) { const p = t.edgeAt + r.edge * B.EDGE, k = B.isShortcut(b, p) ? 'hop' : B.wayId(b, B.infoAt(b, t, p)); (out[k] = out[k] || []).push(r.type + (r.type === 4 && r.modes === 8 ? 't' : r.type === 4 && !(r.modes & 8) ? 'b' : '') + ':' + r.value); } } fs.closeSync(fd); for (const k in out) out[k] = [...new Set(out[k])].sort().join(' '); return out; };
const SEMI = (raise, ways, sourced) => Object.assign({}, LIST, { revision: 2, semi: { tiles: LIST.tiles, raise, ways: ways || {} }, sourced: { tiles: LIST.tiles, ways: sourced || {}, roads: [] } });
const both = (type, value) => [[1, type, 72, 0, value], [0, type, 72, 0, value]], put = (list, parts, from = NEW) => { fs.rmSync(at('undo'), { force: true }); fs.writeFileSync(at('s.tar'), from); const r = B.apply(at('s.tar'), list, at('undo'), 1e9, null, parts); return Object.assign(limitsOf(at('s.tar')), { r }); };
const before = limitsOf(at('new.tar')); assert.equal(before[14], '4:500'); assert.equal(before[15], undefined); assert.equal(before.hop, '4:500');
const RAISE = { 14: ['3628', 8, 1, '500', '500'] };
let l = put(SEMI(RAISE), 'semi'); assert.deepEqual([l[14], l.hop, l.r.edges], ['4b:500 4t:3628 9:8', '4b:500 4t:3628 9:8', 2], 'the tractor-trailer limit, and the one for single trucks as axles');
assert.deepEqual([l[2], l[6]], [before[2], before[6]], 'other roads stay as they were'); B.undo(at('s.tar'), at('undo')); assert(fs.readFileSync(at('s.tar')).equals(NEW), 'undo: byte for byte');
l = put(SEMI(RAISE), 'all', OLD); assert.deepEqual([l[14], l.hop], ['4b:500 4t:3628 9:8', '4b:500 4t:3628 9:8'], 'the same on a map without any truck-only limits');
l = put(SEMI(RAISE, {}, { 15: both(4, '1000') }), 'semi'); assert.deepEqual([l[14], l[15], l.hop], ['4b:500 4t:3628 9:8', '4:1000', '4:1000 4b:500 4t:1000 9:8'], 'a long hop keeps the lowest limit left on it');
l = put(SEMI({ 14: ['3628', 8, 1, '600', '600'] }), 'semi'); assert.deepEqual([l[14], l.r.tiles], ['4:500', 0], 'another value than expected stays'); assert.equal(fs.existsSync(at('undo')), false);
l = put(SEMI(RAISE, { 15: both(3, '1463') }, { 15: both(3, '1189') }), 'sourced'); assert.deepEqual([l[14], l[15]], ['4:500', '3:1189'], 'a map with the new rules: nothing is raised');
l = put(SEMI({ 14: ['500', 6, 1, '300', '200'] }), 'sourced'); assert.deepEqual([l[14], l.hop], ['4b:300 4t:500 9:6', '4b:300 4t:500 9:6'], 'there only buses get the lower limit back');
l = put(Object.assign(SEMI(RAISE), { later: { ways: 1 }, semi: undefined, sourced: undefined }), 'all', OLD); assert.equal(l[14], '4:500', 'an older list, or parts this version does not know');
// single trucks: over the limit refused, at it let through, and no step of the scale is ever too generous
for (const [limit, truck, ok] of [[2268, 22.68, true], [2268, 22.69, false], [2268, 11.79, true], [2086, 20.86, false], [2086, 19.95, true], [500, 4, false], [3628, 36.28, false], [3628, 32.65, true]]) assert.equal(B.truckStep(truck) <= B.roadStep(limit), ok, limit + ' / ' + truck);
for (let s = 300; s < 5000; s += 7) for (let w = 200; w < 5000; w += 13) if (B.truckStep(w / 100) <= B.roadStep(s)) assert(w <= s, w + ' over ' + s);
assert(B.roadStep(1) === 5 && B.truckStep(90) === 20, 'a tractor-trailer (5) passes all, and Valhalla takes 2 to 20');
const RULES = fs.readFileSync('umbrel-store/gasket-valhalla/truck-limits.lua', 'utf8').match(/STEPS = \{(.*?)\}/)[1]; assert.equal(RULES.replace(/\s/g, ''), fs.readFileSync('umbrel-store/gasket-valhalla/bans.js', 'utf8').match(/STEPS = \[(.*?)\]/)[1].replace(/\s/g, ''), 'the same scale in both');
// the published list
const REAL = JSON.parse(fs.readFileSync('umbrel-store/gasket-valhalla/bans.json', 'utf8')), GWB = REAL.semi.raise;
for (const w of [8028082, 49032026, 1339765260, 1339765258]) assert.deepEqual(GWB[w], ['3628', 13, 0, '2268', '2268'], 'George Washington Bridge');
for (const [w, r] of Object.entries(GWB)) assert(r[1] >= 5 && r[1] <= 19 && r.slice(3).every((v) => +v < +r[0]), w); for (const p of ['all', 'semi', 'sourced']) B.pick(REAL, p);
assert.equal(REAL.sourced.roads.length, 2); assert.deepEqual(REAL.sourced.ways[185218266][0], [1, 3, 72, 0, '1189']); assert.deepEqual(REAL.sourced.ways[989701853][0], [1, 4, 72, 0, '2721']); fs.rmSync(at('undo'), { force: true });

// ---- cut short at every write: power cut (half of it written) or full disk ----
const cli = (...a) => spawnSync(process.execPath, ['umbrel-store/gasket-valhalla/bans.js', at('c.tar'), at('list.json'), at('undo'), ...a], { encoding: 'utf8' });
const good = () => { const fd = fs.openSync(at('c.tar'), 'r'), index = B.readIndex(fd); for (const e of index.at.values()) B.parse(B.readTile(fd, e)); fs.closeSync(fd); };
fs.writeFileSync(at('list.json'), JSON.stringify(LIST)); B.apply(at('a.tar'), LIST, at('undo'), 1e9); const DONE = fs.readFileSync(at('a.tar')); fs.rmSync(at('undo'));
const write = fs.writeSync, cuts = (run, whole) => {
  let n = 0;
  for (let stopAt = 1; ; stopAt++) {
    fs.writeFileSync(at('c.tar'), run === 'undo' ? DONE : OLD); fs.rmSync(at('undo'), { force: true }); if (run === 'undo') { fs.copyFileSync(at('keep'), at('undo')); }
    let k = 0, cut = false;
    fs.writeSync = (fd, b, off, len, pos) => { if (++k < stopAt) return write(fd, b, off, len, pos); cut = true; if (k === stopAt && !whole) write(fd, b, off, len >> 1, pos); throw Error('cut'); };
    try { if (run === 'undo') B.undo(at('c.tar'), at('undo')); else B.apply(at('c.tar'), LIST, at('undo'), 1e9); } catch (e) { if (e.message !== 'cut') throw e; } finally { fs.writeSync = write; }
    if (!cut) return n;
    n++; if (whole) good(); // stopped between two writes: every index entry points at a complete tile
    const r = cli(); assert.equal(r.status, 0, r.stderr); assert(fs.readFileSync(at('c.tar')).equals(DONE), 'the next start finishes it');
  }
};
B.apply(at('b.tar'), LIST, at('keep'), 1e9); for (const whole of [true, false]) { assert(cuts('apply', whole) >= 2); assert(cuts('undo', whole) >= 1); } fs.writeFileSync(at('b.tar'), OLD);

// ---- the app on a 0.1.1 state folder ----
const data = at('data'), map = path.join(data, 'maps/us-1'), tar = path.join(map, 'valhalla_tiles.tar'), cur = path.join(data, 'current.json'), bans = at('bans.json'), modeFile = at('mode');
const STATE = { area: 'us', name: 'United States', dir: 'us-1', config: path.join(map, 'valhalla.json'), borders: 1, elevation: true, mapDate: '2026-12-21T00:00:00.000Z', builtAt: '2026-12-22T00:00:00.000Z', mapBytes: OLD.length, measured: {} };
const reset = () => { fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(map, { recursive: true }); fs.writeFileSync(tar, OLD); fs.writeFileSync(path.join(map, 'area.poly'), 'x\n1\n -80 40\n -70 40\n -70 50\n -80 50\nEND\nEND\n'); fs.writeFileSync(cur, JSON.stringify(STATE)); };
fs.writeFileSync(at('service.js'), `const http=require('http'),fs=require('fs'),mode=fs.readFileSync(${JSON.stringify(modeFile)},'utf8');let drop=2;
http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d);q.on('end',()=>{if(q.url==='/status')return r.end('{"version":"3.9.3"}');if(q.url==='/route'||q.url==='/trace_attributes')fs.writeFileSync(${JSON.stringify(at('asked'))},b);if(q.url==='/locate'){if(drop-->0)return q.socket.destroy(); // a passing connection problem
const p=JSON.parse(b).locations[0],w={45.65:[14,15],45.5:[2],45.55:[6]}[p.lat];return r.end(JSON.stringify([{edges:w.map(way_id=>({edge_info:{way_id},access_restrictions:mode==='blind'?[]:[{type:'max_weight'}]}))}]));}r.end('{"trip":{"a":1}}');});}).listen(+process.argv[2],'127.0.0.1');`);
(async () => {
  const free = async () => { const f = http.createServer(); await new Promise((r) => f.listen(0, '127.0.0.1', r)); const p = f.address().port; await new Promise((r) => f.close(r)); return p; };
  let app, gw;
  const start = async () => { const port = await free(); app = V.createApp({ data, bans, geofabrik: 'http://127.0.0.1:1', service: () => [process.execPath, [at('service.js'), String(port)]], valhalla: { host: '127.0.0.1', port }, checkMs: 8000, pollMs: 20, retryMs: 50, system: () => ({ cpus: 2, cpu: 'x', arch: 'x64', memTotal: 3e10, memAvailable: 3e10, diskFree: 9e11, diskTotal: 1e12 }) }); app.boot(); gw = await new Promise((r) => { app.gateway.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${app.gateway.address().port}`)); }); };
  const stop = async () => { await app.close(); app.gateway.close(); app.gateway.closeAllConnections(); };
  const status = async () => (await fetch(gw + '/status')).json(), route = async () => { for (let i = 0; ; i++) { const j = await (await fetch(gw + '/route', { method: 'POST', body: '{"locations":[{"lat":45,"lon":-74}]}' })).json(); if (j.code !== 'valhalla_starting' || i > 20) return j; await sleep(50); } };
  const settled = () => until(() => app.state.ready && !app.state.adding, 'ready');
  const files = () => fs.readdirSync(map).sort();

  // upgrade: patched once, nothing downloaded or rebuilt, nothing asks for a new install
  reset(); fs.writeFileSync(bans, JSON.stringify(LIST)); fs.writeFileSync(modeFile, 'ok');
  await start(); let s = await status(); assert.equal(s.truckBans.state, 'adding'); assert.match(s.truckBans.message, /not checked yet/); assert.equal(s.warning, null);
  await settled(); s = await status();
  assert.deepEqual([s.state, s.warning, s.truckBans, s.elevation, s.mapDate], ['ready', null, { state: 'checked', date: 'test', message: null }, true, STATE.mapDate]);
  assert.equal(app.localStatus().current.needsReinstall, false); assert.equal(app.localStatus().current.mapBytes, fs.statSync(tar).size); assert.equal(app.state.job, null);
  assert.equal(same(tar, at('new.tar')).status, 0); assert.deepEqual(files(), ['area.poly', 'bans.undo.json', 'valhalla_tiles.tar']);
  assert.deepEqual(await route(), { gasket: { truckBans: s.truckBans }, trip: { a: 1 } }, 'every route says it');
  // a restart doesn't do it again; a newer list starts from the original map
  const when = fs.statSync(tar).mtimeMs; await stop(); await start(); await settled(); assert.equal(fs.statSync(tar).mtimeMs, when); assert.equal((await status()).truckBans.state, 'checked'); await stop();
  const size = fs.statSync(tar).size; fs.writeFileSync(bans, JSON.stringify(Object.assign({}, LIST, { version: 'later' }))); await start(); await settled(); assert.equal((await status()).truckBans.date, 'later'); assert.equal(fs.statSync(tar).size, size, 'not added twice'); await stop();
  // cut short (power cut): half written, nothing recorded. The next start puts the map back and does it again.
  reset(); B.apply(tar, LIST, path.join(map, 'bans.undo.json')); fs.appendFileSync(tar, Buffer.alloc(300)); await start(); await settled(); assert.equal((await status()).truckBans.state, 'checked'); assert.equal(same(tar, at('new.tar')).status, 0); assert.equal(fs.statSync(tar).size, size); await stop();
  // it can't be done: the map is as before and keeps working, and the status and every route say what isn't checked
  const not = async (why) => { await start(); await settled(); s = await status(); assert.equal(s.state, 'ready'); assert.equal(s.truckBans.state, 'not_checked'); assert.match(s.warning, why); assert.match(s.warning, /Some roads closed to trucks are not checked/); assert.equal((await route()).gasket.truckBans.state, 'not_checked'); assert(fs.readFileSync(tar).equals(OLD), 'the map is unchanged'); assert.equal(app.localStatus().current.needsReinstall, false); };
  reset(); fs.writeFileSync(bans, '{"version":"x","tiles'); await not(/\(.*JSON.*\)/); await stop();
  fs.rmSync(bans); await not(/\(ENOENT.*\)/); await stop();
  fs.writeFileSync(bans, JSON.stringify(LIST)); fs.writeFileSync(modeFile, 'blind'); await not(/Valhalla did not show the added limits/); await stop();
  // a restore that fails: nothing is answered from a half changed map, and the page says why; the next start repairs it
  fs.writeFileSync(modeFile, 'ok'); reset(); B.apply(tar, LIST, path.join(map, 'bans.undo.json')); const undoText = fs.readFileSync(path.join(map, 'bans.undo.json')); fs.writeFileSync(path.join(map, 'bans.undo.json'), '{');
  await start(); await until(() => app.state.broken, 'refused'); s = await status(); assert.equal(s.state, 'failed'); assert.match(s.message, /could not be put back.*Restart the app/); assert.equal((await fetch(gw + '/route', { method: 'POST', body: '{}' })).status, 503); assert.equal(app.state.service, null); await stop();
  fs.writeFileSync(path.join(map, 'bans.undo.json'), undoText); await start(); await settled(); assert.equal((await status()).truckBans.state, 'checked'); await stop(); reset();
  // and the next start tries again
  fs.writeFileSync(modeFile, 'ok'); await start(); await settled(); assert.equal((await status()).truckBans.state, 'checked'); await stop();
  // a map installed with 0.1.2 gets the tractor-trailer limits, one with today's rules only the ones from official pages
  reset(); fs.writeFileSync(cur, JSON.stringify(Object.assign({}, STATE, { truckLimits: 1 }))); fs.writeFileSync(tar, NEW); fs.writeFileSync(bans, JSON.stringify(SEMI(RAISE, {}, { 15: both(4, '1000') }))); await start(); await settled(); assert.equal(limitsOf(tar)[14], '4b:500 4t:3628 9:8'); assert.equal(limitsOf(tar)[15], '4:1000'); assert.deepEqual((await status()).truckBans, { state: 'checked', date: '2026-12-21', message: null }); await stop();
  reset(); fs.writeFileSync(cur, JSON.stringify(Object.assign({}, STATE, { truckLimits: 2 }))); fs.writeFileSync(tar, NEW); await start(); await settled(); assert.deepEqual([limitsOf(tar)[14], limitsOf(tar)[15]], ['4:500', '4:1000']); await stop();
  // patched by 0.1.2 with the first list: put back, then done with this one
  reset(); B.apply(tar, LIST, path.join(map, 'bans.undo.json')); fs.writeFileSync(cur, JSON.stringify(Object.assign({}, STATE, { bans: { version: LIST.version } }))); await start(); await settled(); assert.equal(limitsOf(tar)[14], '4b:500 4t:3628 9:8'); await stop();
  // nothing on this map: no switch, no undo file, still checked
  reset(); fs.writeFileSync(cur, JSON.stringify(Object.assign({}, STATE, { truckLimits: 2 }))); fs.writeFileSync(bans, JSON.stringify(SEMI(RAISE))); await start(); await settled(); assert.deepEqual(files(), ['area.poly', 'valhalla_tiles.tar']); assert.equal((await status()).truckBans.state, 'checked');
  // a request that doesn't say it is a tractor-trailer is held to the limit for single trucks
  const sent = async (body, to = '/route') => { await fetch(gw + to, { method: 'POST', body: JSON.stringify(Object.assign({ locations: [{ lat: 45, lon: -74 }] }, body)) }); return JSON.parse(fs.readFileSync(at('asked'), 'utf8')); };
  const truck = (t) => ({ costing: 'truck', costing_options: { truck: t } });
  assert.equal((await sent(truck({ weight: 22.68 }))).costing_options.truck.axle_count, 13); assert.equal((await sent(truck({ weight: 22.68 }), '/trace_attributes')).costing_options.truck.axle_count, 13); assert.equal((await sent(truck({ weight: 36.28, axle_count: 5 }))).costing_options.truck.axle_count, 5); assert.equal((await sent({ costing: 'truck' })).costing_options.truck.axle_count, 13); assert.deepEqual(await sent({ costing: 'auto' }), { locations: [{ lat: 45, lon: -74 }], costing: 'auto' });
  await stop();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('Truck bans on an installed map: added, undone, interrupted, refused and reported');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
