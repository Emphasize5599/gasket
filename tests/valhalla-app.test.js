'use strict';
// Gasket Truck Routes (Umbrel): nothing downloads until an area is picked; download, build, swap, failures, restart; and
// the gateway passes only /route, /trace_attributes and /status. Geofabrik, the build scripts and Valhalla are stand-ins.
const assert = require('node:assert/strict'), fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto'), vm = require('node:vm');
const V = require('../umbrel-store/gasket-valhalla/server.js');
const GB = 1e9, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gasket-valhalla-')), data = path.join(dir, 'data');
fs.mkdirSync(data);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what) { for (let i = 0; i < 600; i++) { if (f()) return; await sleep(25); } throw Error('timed out: ' + what); }
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
function ask(port, method, url, body, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, agent: false, headers: Object.assign({}, body == null ? {} : { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, headers) }, (res) => {
      const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => { const t = Buffer.concat(c).toString(); let json = null; try { json = JSON.parse(t); } catch (e) {} resolve({ status: res.statusCode, text: t, json }); });
    });
    req.on('error', reject); req.end(body == null ? undefined : body);
  });
}

// ---- pure parts ----
const square = 'none\n1\n  -9.4E+01  3.3E+01\n  -9.0E+01  3.3E+01\n  -9.0E+01  3.65E+01\n  -9.4E+01  3.65E+01\nEND\n!2\n -92.1 34.9\n -92.0 34.9\n -92.0 35.0\n -92.1 35.0\nEND\nEND\n';
const rings = V.parsePoly(square);
assert.equal(rings.length, 2);
assert.equal(V.inArea(34.7, -92.3, rings), true); assert.equal(V.inArea(40, -92.3, rings), false); assert.equal(V.inArea(34.95, -92.05, rings), false, 'a hole');
assert.equal(V.inArea(40, -92, null), true, 'no outline: Valhalla decides');
assert.deepEqual(V.decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5), [{ lat: 38.5, lon: -120.2 }, { lat: 40.7, lon: -120.95 }, { lat: 43.252, lon: -126.453 }]);
assert.deepEqual(V.outsidePoints('route', { locations: [{ lat: 34.7, lon: -92.3 }, { lat: 40, lon: -92 }] }, rings), [1]);
assert.deepEqual(V.outsidePoints('trace_attributes', { encoded_polyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@', shape_format: 'polyline5' }, rings), [0, 1, 2]);
const us = V.AREAS.find((a) => a.id === 'us'), ark = V.AREAS[0], big = { memTotal: 64 * GB, memAvailable: 60 * GB, diskFree: 900 * GB };
assert.equal(ark.id, 'us-arkansas', 'the quick check comes first');
assert.deepEqual(V.warnings(us, false, big), []);
assert.equal(V.warnings(us, false, { memTotal: 8 * GB, memAvailable: 5 * GB, diskFree: 900 * GB })[0].level, 'confirm');
assert.equal(V.warnings(us, false, { memTotal: 64 * GB, memAvailable: 60 * GB, diskFree: 10 * GB })[0].level, 'stop');
assert.deepEqual(V.warnings(ark, false, { memTotal: 4 * GB, memAvailable: 2 * GB, diskFree: 50 * GB }), []);
assert.equal(V.buildThreads(4, 6 * GB), 2); assert.equal(V.buildThreads(1, 1 * GB), 1); assert.equal(V.buildThreads(32, 100 * GB), 8);

// ---- store files ----
const root = 'umbrel-store/gasket-valhalla/', compose = fs.readFileSync(root + 'docker-compose.yml', 'utf8'), manifest = fs.readFileSync(root + 'umbrel-app.yml', 'utf8'), docker = fs.readFileSync(root + 'Dockerfile', 'utf8');
const version = /^version: "([^"]+)"/m.exec(manifest)[1];
assert(compose.includes('image: ghcr.io/emphasize5599/gasket-valhalla:' + version)); assert(!/^\s*ports:/m.test(compose), 'no published port'); assert(!/WHITELIST/.test(compose), 'its page stays behind the Umbrel login');
assert(/APP_PORT: "3000"/.test(compose)); assert(/^port: 8422$/m.test(manifest)); assert(/backupIgnore:\s*\n\s+- data\/maps/.test(manifest));
assert(docker.includes(`valhalla-scripted:${V.VALHALLA_VERSION}@sha256:`), 'version and digest pinned');

// ---- the page: its script parses, and it draws every state ----
const html = fs.readFileSync(root + 'public/index.html', 'utf8'), script = /<script>([\s\S]*)<\/script>/.exec(html)[1];
function drawPage(status) {
  const els = {};
  const mk = (id) => ({ id, childNodes: [], _t: '', hidden: false, disabled: false, checked: false, className: '', set textContent(v) { this._t = String(v); this.childNodes = []; }, get textContent() { return this._t + this.childNodes.map((c) => c.textContent).join(' '); }, appendChild(c) { this.childNodes.push(c); return c; }, removeAttribute() { this.value = null; }, scrollIntoView() {} });
  for (const m of html.matchAll(/id="([^"]+)"/g)) els[m[1]] = mk(m[1]);
  const posts = [];
  vm.runInNewContext(script, { document: { getElementById: (id) => { assert(els[id], 'page has #' + id); return els[id]; }, createElement: () => mk(), querySelectorAll: () => els.areas.childNodes.map((l) => l.childNodes[0]) }, location: { pathname: '/' }, setInterval() {}, confirm: () => true,
    fetch: (u, o) => { if (o && o.method === 'POST') { posts.push([u, o]); return Promise.resolve({ ok: true, json: async () => ({}) }); } return Promise.resolve({ ok: true, json: async () => status }); } });
  return sleep(5).then(() => ({ els, posts }));
}

// ---- stand-ins ----
const pbf = crypto.randomBytes(300000), md5 = crypto.createHash('md5').update(pbf).digest('hex');
const seen = []; let drop = 1, sum = md5, refuse = 2;
const geo = http.createServer((req, res) => {
  seen.push(req.method + ' ' + req.url + (req.headers.range ? ' ' + req.headers.range : ''));
  if (req.url.endsWith('.poly') && refuse-- > 0) { res.destroy(); return; }
  if (req.url.endsWith('.poly')) { res.end(square); return; }
  if (req.url.endsWith('.md5')) { res.end(sum + '  x.osm.pbf\n'); return; }
  if (/-latest\.osm\.pbf$/.test(req.url)) { res.writeHead(307, { Location: req.url.replace('-latest', '-261221') }); res.end(); return; }
  const from = +(/bytes=(\d+)-/.exec(req.headers.range || '') || [0, 0])[1], part = pbf.subarray(from);
  res.writeHead(from ? 206 : 200, { 'Content-Length': part.length, 'Last-Modified': 'Mon, 21 Dec 2026 23:56:30 GMT' });
  if (req.method === 'HEAD') { res.end(); return; }
  if (drop-- > 0) { res.write(part.subarray(0, 100000), () => setTimeout(() => res.destroy(), 50)); return; }
  res.end(part);
});
const buildJs = path.join(dir, 'build.js'), serviceJs = path.join(dir, 'service.js'), modeFile = path.join(dir, 'mode'), envFile = path.join(dir, 'env.json'), bordersFile = path.join(dir, 'borders.sqlite'), checkFile = path.join(dir, 'check.json'), luaFile = path.join(dir, 'graph.lua');
fs.writeFileSync(bordersFile, 'complete borders'); fs.writeFileSync(luaFile, '-- rules');
fs.writeFileSync(buildJs, `const fs=require('fs'),path=require('path'),mode=fs.readFileSync(${JSON.stringify(modeFile)},'utf8'),d=path.join(${JSON.stringify(data)},'maps',process.env.path_extension);
fs.writeFileSync(${JSON.stringify(envFile)},JSON.stringify({serve:process.env.serve_tiles,hills:process.env.build_elevation,admins:process.env.build_admins,curl:process.env.CURL_HOME,py:process.env.PYTHONPATH,borders:fs.readFileSync(path.join(d,'admins.sqlite'),'utf8'),threads:process.env.server_threads,pbf:fs.readdirSync(d)}));fs.writeFileSync('scratch.zip','x');if(process.env.TMPDIR!==process.cwd())process.exit(3);
console.log('= Build the initial graph. =');
if(mode==='fail'){console.error('ERROR: valhalla_build_tiles failed; not hashing.');process.exit(1);}
if(mode==='oom'){console.error('line 12: 77 Killed valhalla_build_tiles');process.exit(137);}
if(mode==='hang')setInterval(()=>{},1000);
else setTimeout(()=>{fs.mkdirSync(path.join(d,'valhalla_tiles'));fs.writeFileSync(path.join(d,'valhalla_tiles.tar'),'tar');fs.writeFileSync(path.join(d,'valhalla.json'),JSON.stringify({mjolnir:mode==='nolimits'?{}:JSON.parse(fs.readFileSync(path.join(d,'valhalla.json'),'utf8')).mjolnir,loki:{service:{proxy:'ipc:///tmp/loki'}},httpd:{service:{listen:'tcp://*:8002',loopback:'ipc:///tmp/loopback'}},service_limits:{trace:{max_distance:200000,max_shape:16000,max_alternates:3}}}));},150);`);
const NO_PATH = '{"error_code":442,"error":"No path could be found for input","status_code":400,"status":"Bad Request"}';
const ANSWER = '{"trip":{"status":0,"summary":{"length":137.10}}}';
fs.writeFileSync(serviceJs, `const http=require('http'),fs=require('fs'),checking=process.argv[2].endsWith('.check'),mode=fs.readFileSync(${JSON.stringify(modeFile)},'utf8'),STATE={'35.146':mode==='oneside'?'US-AR':'US-TN'};let last='';
if(checking)fs.writeFileSync(${JSON.stringify(checkFile)},fs.readFileSync(process.argv[2],'utf8'));
const u=new URL(JSON.parse(require('fs').readFileSync(process.argv[2],'utf8')).httpd.service.listen.replace('tcp','http'));
http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d);q.on('end',()=>{if(q.url==='/status'){r.end('{"version":"3.9.3"}');return;}const j=JSON.parse(b);
if(checking){if(q.url==='/route'){last=String(j.locations[0].lat);r.end(JSON.stringify({trip:{legs:[{shape:'abc'}]}}));return;}const [c,s]=mode==='noborders'?['','']:(STATE[last]||'US-AR').split('-');r.end(JSON.stringify({admins:j.filters.attributes.includes('node.admin_index')?[{country_code:c,state_code:s}]:undefined,edges:[{length:1}]}));return;}
if(j.sleep)return;if(j.fail){r.writeHead(400);r.end('${NO_PATH}');return;}r.end(q.url==='/route'?'${ANSWER}':JSON.stringify({got:q.url}));});}).listen(u.port,u.hostname);`);

(async () => {
  const free = async () => { const f = http.createServer(), p = await listen(f); await new Promise((r) => f.close(r)); return p; };
  const vport = await free(), checkPort = await free();
  const gport = await listen(geo);
  let sys = Object.assign({ cpus: 4, cpu: 'Test CPU', arch: 'x64', diskTotal: 1000 * GB }, big);
  const make = () => V.createApp({ data, geofabrik: `http://127.0.0.1:${gport}`, build: [process.execPath, [buildJs]], service: (c, t) => [process.execPath, [serviceJs, c, t]], valhalla: { host: '127.0.0.1', port: vport }, checkPort, borders: bordersFile, lua: luaFile, timeoutMs: 1500, watchMs: 40, retryMs: 20, pollMs: 40, system: () => sys });
  const mode = (m) => fs.writeFileSync(modeFile, m);
  let app = make(); app.boot();
  let ui = await listen(app.ui), gw = await listen(app.gateway);
  const route = JSON.stringify({ costing: 'truck', locations: [{ lat: 34.7, lon: -92.3 }, { lat: 35.1, lon: -90.5 }] });
  const post = (p, b) => ask(ui, 'POST', '/local/' + p, JSON.stringify(b || {}), { 'X-Gasket': '1' });

  // nothing installed: says so, and nothing was downloaded just by opening the page
  let r = await ask(gw, 'POST', '/route', route);
  assert.deepEqual([r.status, r.json.code], [503, 'valhalla_no_map']);
  assert.equal((await ask(gw, 'GET', '/status')).json.state, 'no_map');
  let local = (await ask(ui, 'GET', '/local/status')).json;
  assert.equal((await ask(ui, 'GET', '/')).text.includes('Gasket Truck Routes'), true);
  assert.deepEqual(seen, [], 'no download before an area is picked');
  let page = await drawPage(local);
  assert.match(page.els.state.textContent, /No map is installed/); assert.match(page.els.system.textContent, /64 GB.*Test CPU, 4 cores, Intel\/AMD.*900 GB/); assert.equal(page.els.install.disabled, true);
  // picking an area enables Install and sends exactly that area
  const radio = page.els.areas.childNodes[0].childNodes[0]; radio.onchange();
  assert.equal(page.els.install.disabled, false); assert.match(page.els.warnings.textContent, /estimate/); page.els.install.onclick();
  assert.equal(page.posts[0][0], '/local/start'); assert.equal(page.posts[0][1].headers['X-Gasket'], '1'); assert.deepEqual(JSON.parse(page.posts[0][1].body), { area: 'us-arkansas', hills: false, confirm: false });

  // refusals: other pages, unknown areas, too little disk, too little memory without agreeing
  assert.equal((await ask(ui, 'POST', '/local/start', '{"area":"us-arkansas"}')).status, 403);
  assert.equal((await post('start', { area: '../../etc' })).status, 400);
  assert.equal((await ask(gw, 'POST', '/local/start', '{"area":"us-arkansas"}', { 'X-Gasket': '1' })).status, 404, 'the gateway can\'t start a build');
  sys = Object.assign({}, sys, { memTotal: 4 * GB, memAvailable: 3 * GB });
  r = await post('start', { area: 'us' }); assert.equal(r.status, 409); assert.equal(r.json.confirm, true);
  page = await drawPage((await ask(ui, 'GET', '/local/status')).json); page.els.areas.childNodes[6].childNodes[0].onchange();
  assert.equal(page.els.agree.hidden, false); assert.equal(page.els.install.disabled, true, 'must agree first'); page.els.confirm.checked = true; page.els.confirm.onchange(); assert.equal(page.els.install.disabled, false);
  sys = Object.assign({}, sys, big, { diskFree: 1 * GB }); assert.equal((await post('start', { area: 'us', confirm: true })).status, 409);
  assert.deepEqual(seen, []); sys = Object.assign({}, sys, big);

  // a failed build says why
  mode('fail'); assert.equal((await post('start', { area: 'us-arkansas' })).status, 200);
  assert.equal((await post('start', { area: 'us-south' })).status, 409, 'one at a time');
  r = await ask(gw, 'POST', '/route', route); assert.deepEqual([r.status, r.json.code], [503, 'valhalla_building']); assert.equal(typeof r.json.progress.step, 'string');
  page = await drawPage((await ask(ui, 'GET', '/local/status')).json); assert.equal(page.els.building.hidden, false); assert.match(page.els.state.textContent, /Installing Arkansas/);
  await until(() => app.state.job.state === 'failed', 'the failed build');
  assert(seen.some((x) => / bytes=\d+-$/.test(x)), 'a dropped download resumes: ' + seen);
  r = await ask(gw, 'POST', '/route', route); assert.deepEqual([r.status, r.json.code], [503, 'valhalla_failed']); assert.match(r.json.error, /valhalla_build_tiles failed/);
  page = await drawPage((await ask(ui, 'GET', '/local/status')).json); assert.match(page.els.state.textContent, /failed/); assert.equal(page.els.state.className, 'bad');
  assert.deepEqual(fs.readdirSync(path.join(data, 'maps')), [], 'nothing left behind');
  const gets = () => seen.filter((x) => /^GET .*-261221\.osm\.pbf( |$)/.test(x)).length, before = gets();
  mode('oom'); await post('start', { area: 'us-arkansas' }); await until(() => app.state.job.state === 'failed', 'oom'); assert.match(app.state.job.error, /ran out of memory/); assert.equal(gets(), before, 'a finished download is kept when the build fails');
  sum = '0'.repeat(32); await post('start', { area: 'us-arkansas' }); await until(() => app.state.job.state === 'failed', 'bad checksum'); assert.match(app.state.job.error, /damaged/); sum = md5;

  refuse = 99; await post('start', { area: 'us-arkansas' }); await until(() => app.state.job.state === 'failed', 'no server'); assert.match(app.state.job.error, /could not be reached.*internet connection/); refuse = 0;

  // running out of memory or disk while building stops it
  mode('hang'); await post('start', { area: 'us-arkansas' }); await until(() => fs.existsSync(envFile) && /road network/.test(app.state.job.step), 'building');
  sys = Object.assign({}, sys, { diskFree: 2 * GB }); await until(() => app.state.job.state === 'failed', 'disk watch'); assert.match(app.state.job.error, /disk was almost full/); sys = Object.assign({}, sys, big);
  await post('start', { area: 'us-arkansas' }); await until(() => /road network/.test(app.state.job.step), 'building'); sys = Object.assign({}, sys, { memAvailable: 0.1 * GB });
  await until(() => app.state.job.state === 'failed', 'memory watch'); assert.match(app.state.job.error, /protect your other apps/); sys = Object.assign({}, sys, big);
  // Stop
  await post('start', { area: 'us-arkansas' }); await until(() => /road network/.test(app.state.job.step), 'building'); assert.equal((await post('stop')).status, 200);
  await until(() => app.state.job.state === 'failed', 'stopped'); assert.equal((await ask(gw, 'GET', '/status')).json.state, 'no_map');

  // a map without country and state is refused, with the reason
  mode('noborders'); await post('start', { area: 'us-arkansas' }); await until(() => app.state.job.state === 'failed', 'no borders');
  assert.match(app.state.job.error, /doesn't know which country and state.*travel times would be wrong/); assert.equal((await ask(gw, 'GET', '/status')).json.state, 'failed', 'never ready');

  // so is a map built without the truck-only limits
  mode('nolimits'); await post('start', { area: 'us-arkansas' }); await until(() => app.state.job.state === 'failed', 'no truck limits');
  assert.match(app.state.job.error, /left out the roads closed to trucks/);

  // a good build
  assert.deepEqual(fs.readdirSync(path.join(data, 'maps')), []);
  mode('ok'); assert.equal((await post('start', { area: 'us-arkansas', hills: true })).status, 200);
  await until(() => app.state.ready, 'ready');
  const net = path.join(path.dirname(require.resolve('../umbrel-store/gasket-valhalla/server.js')), 'net'); // time limits for Valhalla's own downloads
  assert.deepEqual(JSON.parse(fs.readFileSync(envFile, 'utf8')), { serve: 'False', hills: 'True', admins: 'False', borders: 'complete borders', curl: net, py: net, threads: '2', pbf: ['admins.sqlite', 'us-arkansas.osm.pbf', 'valhalla.json', 'work'] });
  const cfg = JSON.parse(fs.readFileSync(app.state.current.config, 'utf8'));
  assert.equal(cfg.mjolnir.graph_lua_name, luaFile, 'built with the truck-only limits');
  assert.equal(cfg.httpd.service.listen, `tcp://127.0.0.1:${vport}`, 'Valhalla listens only inside the container'); assert.equal(cfg.httpd.service.loopback, 'ipc:///tmp/loopback');
  const chk = JSON.parse(fs.readFileSync(checkFile, 'utf8'));
  assert.deepEqual([chk.httpd.service.listen, chk.httpd.service.loopback, chk.loki.service.proxy], [`tcp://127.0.0.1:${checkPort}`, 'ipc:///tmp/loopback_check', 'ipc:///tmp/loki_check'], 'the check can\'t disturb the map in use');
  assert.deepEqual(cfg.service_limits.trace, { max_distance: 5000000, max_shape: 200000, max_alternates: 3 });
  assert.deepEqual(fs.readdirSync(path.dirname(app.state.current.config)).sort(), ['area.poly', 'valhalla.json', 'valhalla_tiles.tar'], 'working files removed'); assert.deepEqual(fs.readdirSync(path.join(data, 'download')), [], 'and the download');
  r = await ask(gw, 'GET', '/status');
  assert.deepEqual([r.json.state, r.json.area, r.json.mapDate, r.json.elevation, r.json.valhalla], ['ready', { id: 'us-arkansas', name: 'Arkansas' }, '2026-12-21T23:56:30.000Z', true, '3.9.3']);
  page = await drawPage((await ask(ui, 'GET', '/local/status')).json); assert.match(page.els.state.textContent, /ready for Arkansas/); assert.match(page.els.detail.textContent, /2026-12-21.*hill data.*Measured here/);

  assert.equal(r.json.warning, null); assert.equal(page.els.old.hidden, true);

  // the gateway: Valhalla's answers and errors unchanged, only three requests, clear limits
  r = await ask(gw, 'POST', '/route', route); assert.equal(r.status, 200); assert.equal(r.text, ANSWER, 'byte for byte');
  r = await ask(gw, 'POST', '/route', JSON.stringify({ fail: 1, locations: [{ lat: 34.7, lon: -92.3 }] })); assert.equal(r.status, 400); assert.equal(r.text, NO_PATH);
  assert.equal((await ask(gw, 'POST', '/trace_attributes', '{"shape":[{"lat":34.7,"lon":-92.3}]}')).json.got, '/trace_attributes');
  for (const [m, u] of [['GET', '/route?json={}'], ['POST', '/route?x=1'], ['POST', '/sources_to_targets'], ['GET', '/tile/1/2/3'], ['POST', '/status'], ['GET', '/local/status'], ['POST', '/route/../status'], ['GET', '/']]) assert.equal((await ask(gw, m, u, m === 'POST' ? '{}' : null)).status, 404, m + ' ' + u);
  assert.equal((await ask(gw, 'POST', '/route', '[1]')).json.code, 'bad_request'); assert.equal((await ask(gw, 'POST', '/route', 'x')).json.code, 'bad_request');
  assert.equal((await ask(gw, 'POST', '/route', JSON.stringify({ x: 'a'.repeat(V.MAX_REQUEST) }))).json.code, 'too_large');
  r = await ask(gw, 'POST', '/route', JSON.stringify({ locations: [{ lat: 34.7, lon: -92.3 }, { lat: 39.7, lon: -105 }] })); assert.equal(r.status, 422); assert.deepEqual([r.json.code, r.json.area, r.json.outside], ['valhalla_area', 'Arkansas', [1]]);
  r = await ask(gw, 'POST', '/trace_attributes', JSON.stringify({ fail: 1, shape: [{ lat: 39.7, lon: -105 }] })); assert.equal(r.json.code, 'valhalla_area');
  const slow = Array.from({ length: 8 }, () => ask(gw, 'POST', '/route', '{"sleep":1}')); await until(() => app.state.active === 8, 'eight at once');
  assert.equal((await ask(gw, 'POST', '/route', route)).status, 429); for (const x of await Promise.all(slow)) assert.deepEqual([x.status, x.json.code], [504, 'valhalla_timeout']);

  // the old map keeps answering while another area builds, and after that build fails
  mode('hang'); await post('start', { area: 'us-south' }); await until(() => app.state.job && /road network/.test(app.state.job.step), 'second build');
  r = await ask(gw, 'GET', '/status'); assert.equal(r.json.state, 'ready'); assert.equal(r.json.progress.area, 'US South'); assert.equal((await ask(gw, 'POST', '/route', route)).status, 200);
  // one side of a border with the wrong state is refused too, and the old map stays
  mode('oneside'); await post('stop'); await until(() => app.state.job.state === 'failed', 'stopped'); await post('start', { area: 'us-south' }); await until(() => app.state.job.state === 'failed', 'wrong state');
  assert.match(app.state.job.error, /near 35\.146/); assert.equal((await ask(gw, 'POST', '/route', route)).status, 200); mode('hang'); await post('start', { area: 'us-south' });
  // Valhalla crashing is restarted
  app.state.service.kill('SIGKILL'); await until(() => !app.state.ready, 'crash noticed'); await until(() => app.state.ready, 'restarted');
  // the app restarting mid-build: the map still works, and the page says what happened
  await app.close(); app.ui.close(); app.gateway.close();
  app = make(); app.boot(); ui = await listen(app.ui); gw = await listen(app.gateway); await until(() => app.state.ready, 'ready after restart');
  local = (await ask(ui, 'GET', '/local/status')).json; assert.match(local.failed.error, /restarted during the build/);
  page = await drawPage(local); assert.match(page.els.detail.textContent, /Installing US South failed/);
  assert.equal((await ask(gw, 'POST', '/route', route)).text, ANSWER);
  // a map installed by 0.1.0 has no borders: it keeps working, says so, and nothing starts by itself
  await app.close(); app.ui.close(); app.gateway.close();
  const cur = path.join(data, 'current.json'), old = JSON.parse(fs.readFileSync(cur, 'utf8')); delete old.borders; fs.writeFileSync(cur, JSON.stringify(old)); fs.rmSync(path.join(data, 'job.json'), { force: true });
  const asked = seen.length; app = make(); app.boot(); ui = await listen(app.ui); gw = await listen(app.gateway); await until(() => app.state.ready, 'ready with the old map');
  r = await ask(gw, 'GET', '/status'); assert.equal(r.json.state, 'ready'); assert.match(r.json.warning, /travel times are too long.*Install it again/);
  page = await drawPage((await ask(ui, 'GET', '/local/status')).json); assert.equal(page.els.old.hidden, false); assert.match(page.els.oldText.textContent, /downloads the map again \(about 101 MB\)/);
  page.els.again.onclick(); assert.equal(page.posts.length, 0, 'choosing it starts nothing'); assert.equal(page.els.hills.checked, true); assert.equal(page.els.install.disabled, false); assert.equal(page.els.install.textContent, 'Install Arkansas');
  await sleep(100); assert.equal(seen.length, asked, 'no download by itself'); assert.equal(app.state.job, null);
  // a map installed by 0.1.1 has borders but not the truck-only limits: same notice, its own reason
  await app.close(); app.ui.close(); app.gateway.close();
  old.borders = 1; delete old.truckLimits; fs.writeFileSync(cur, JSON.stringify(old));
  app = make(); app.boot(); ui = await listen(app.ui); gw = await listen(app.gateway); await until(() => app.state.ready, 'ready with the 0.1.1 map');
  r = await ask(gw, 'GET', '/status'); assert.equal(r.json.state, 'ready'); assert.match(r.json.warning, /missed some roads closed to trucks.*Install it again/);
  page = await drawPage((await ask(ui, 'GET', '/local/status')).json); assert.equal(page.els.old.hidden, false); assert.match(page.els.oldText.textContent, /closed to trucks.*downloads the map again/);
  await sleep(100); assert.equal(seen.length, asked, 'no download by itself'); assert.equal(app.state.job, null);
  // and a replacement swaps the map
  mode('ok'); await post('start', { area: 'us-south' }); await until(() => app.state.ready && app.state.current.area === 'us-south', 'swapped'); assert.equal(fs.readdirSync(path.join(data, 'maps')).length, 1);
  assert.equal((await ask(gw, 'GET', '/status')).json.warning, null, 'the notice goes away');
  await app.close(); app.ui.close(); app.gateway.close(); geo.close(); geo.closeAllConnections();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('Gasket Truck Routes: page, install, failures, restart and gateway passed');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
