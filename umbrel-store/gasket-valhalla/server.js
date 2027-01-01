'use strict';
// Gasket Truck Routes: runs Valhalla (the open-source routing engine) on an Umbrel.
// Port 3000 = this app's page (behind the Umbrel login). Port 8002 = the routing gateway that only the Gasket
// Companion uses, inside Umbrel's own network; it has no published port. Valhalla itself listens on 127.0.0.1.
// Nothing large is downloaded until the owner picks an area.

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { truckStep } = require('./bans.js');

const GB = 1e9;
const MAX_REQUEST = 2 * 1024 * 1024;
const MAX_ANSWER = 8 * 1000 * 1000;
const MAX_ACTIVE = 8;
const VALHALLA_VERSION = '3.9.3';
// Maps installed before this (app 0.1.0) have no borders: a download of one area doesn't hold its whole country, and
// Valhalla only keeps a state together with its country. Without them it uses slow no-country speeds.
const BORDERS = 1;
const OLD_MAP = 'This map was installed by an earlier version that left out country and state borders, so travel times are too long and some routes are worse. Install it again to fix that.';
// Maps installed before app 0.1.2 don't have the weight and length limits that are only for trucks, and have delivery-only
// hours the wrong way round (truck-limits.lua). Maps installed with 0.1.2 (truckLimits 1) don't have the limits for
// tractor-trailers. No map has the limits OpenStreetMap lacks, or the lower limits for buses on those bridges. bans.js adds what is missing when the app starts, or right
// after an install, without a new install.
const TRUCK_LIMITS = 2;
const partsFor = (map) => (!map || !map.truckLimits ? 'all' : map.truckLimits < 2 ? 'semi' : 'sourced');
/** Bridges with a higher limit for tractor-trailers let those over: they come with axle_count. Any other truck, and any request
 *  that doesn't say (an older app), is held to the limit for single trucks (bans.js). True when it changed something. */
function asSingleTruck(body) {
  if (body.costing !== 'truck') return false;
  const all = body.costing_options && typeof body.costing_options === 'object' ? body.costing_options : (body.costing_options = {});
  const t = all.truck && typeof all.truck === 'object' ? all.truck : (all.truck = {});
  if (t.axle_count != null) return false;
  t.axle_count = truckStep(Number(t.weight) > 0 ? Number(t.weight) : 21.77); // Valhalla's own weight when none is given
  return true;
}

// bytes = size on 2026-12-22, shown as "about" until the live size is read.
// check = places [lat, lon, country, state] a finished map must know; pairs sit on either side of a border.
const AREAS = [
  { id: 'us-arkansas', name: 'Arkansas', path: 'north-america/us/arkansas', bytes: 101474494, note: 'A quick check that everything works', check: [[34.7465, -92.2896, 'US', 'AR']] },
  { id: 'us-northeast', name: 'US Northeast', path: 'north-america/us-northeast', bytes: 1820404929, check: [[39.9526, -75.1652, 'US', 'PA'], [39.9445, -75.1100, 'US', 'NJ']] },
  { id: 'us-midwest', name: 'US Midwest', path: 'north-america/us-midwest', bytes: 2561871799, check: [[38.6320, -90.1980, 'US', 'MO'], [38.6245, -90.1510, 'US', 'IL']] },
  { id: 'us-west', name: 'US West', path: 'north-america/us-west', bytes: 3453499803, check: [[45.5190, -122.6750, 'US', 'OR'], [45.6310, -122.6720, 'US', 'WA']] },
  { id: 'us-south', name: 'US South', path: 'north-america/us-south', bytes: 4185454160, check: [[35.1460, -90.0510, 'US', 'TN'], [35.1500, -90.1790, 'US', 'AR']] },
  { id: 'canada', name: 'Canada', path: 'north-america/canada', bytes: 6470628394, check: [[45.4230, -75.6950, 'CA', 'ON'], [45.4350, -75.7130, 'CA', 'QC']] },
  { id: 'us', name: 'Whole US', path: 'north-america/us', bytes: 12343815984, check: [[35.1460, -90.0510, 'US', 'TN'], [35.1500, -90.1790, 'US', 'AR'], [45.5190, -122.6750, 'US', 'OR'], [39.9526, -75.1652, 'US', 'PA']] },
  { id: 'north-america', name: 'North America', path: 'north-america', bytes: 19602529847, check: [[42.3400, -83.0480, 'US', 'MI'], [42.3130, -83.0350, 'CA', 'ON'], [27.5100, -99.5050, 'US', 'TX'], [27.4920, -99.5080, 'MX', 'TAM']] }
];

// Rough. Disk from a measured US Northeast install (13.2 GB for a 1.8 GB download, no hills); hills and memory are guesses
// from there and from published figures. See docs/VALHALLA_UMBREL.md.
const DISK_FACTOR = 7, DISK_BASE = 1 * GB, HILL_FACTOR = 5, HILL_BASE = 2 * GB;
const MEM_LOW = 1.5, MEM_GOOD = 3, MEM_BASE = 1 * GB;

function estimate(area, hills) {
  const b = area.bytes;
  return {
    disk: DISK_BASE + b * DISK_FACTOR + (hills ? HILL_BASE + b * HILL_FACTOR : 0),
    memLow: MEM_BASE + b * MEM_LOW,
    memGood: MEM_BASE + b * MEM_GOOD
  };
}
const gb = (n) => (n < 0.95 * GB ? Math.round(n / 1e6) + ' MB' : (n >= 10 * GB ? Math.round(n / GB) : Math.round(n / GB * 10) / 10) + ' GB');

/** Why an area may be too much for this machine. level 'stop' = refused, 'confirm' = the owner has to agree. */
function warnings(area, hills, sys) {
  const e = estimate(area, hills), out = [];
  if (sys.diskFree < area.bytes * 2 + DISK_BASE) out.push({ level: 'stop', text: `Not enough free disk: ${gb(sys.diskFree)} free, and the download alone plus the finished map need more than ${gb(area.bytes * 2 + DISK_BASE)}.` });
  else if (sys.diskFree < e.disk) out.push({ level: 'confirm', text: `This may run out of disk: ${gb(sys.diskFree)} free, and building is estimated to need about ${gb(e.disk)} for a while.` });
  if (sys.memTotal < e.memLow) out.push({ level: 'confirm', text: `This looks too big for this Umbrel's memory (${gb(sys.memTotal)}; estimated need ${gb(e.memLow)} or more). The build may fail or slow other apps down.` });
  else if (sys.memAvailable < e.memGood) out.push({ level: 'info', text: `This should build, but slowly: ${gb(sys.memAvailable)} of memory is available and about ${gb(e.memGood)} would be comfortable (estimate).` });
  return out;
}

/** Half the processor cores, fewer when memory is short: other Umbrel apps keep running. */
function buildThreads(cpus, memAvailable) {
  return Math.max(1, Math.min(8, Math.floor(cpus / 2), Math.floor(memAvailable / (1.5 * GB))));
}

// ---------------- map outline (Geofabrik .poly) ----------------
function parsePoly(text) {
  const rings = [];
  let ring = null;
  for (const line of String(text).split(/\r?\n/).slice(1)) {
    const t = line.trim();
    if (!t) continue;
    if (t === 'END') { if (ring) { if (ring.pts.length > 2) rings.push(ring); ring = null; } else break; continue; }
    if (!ring) { ring = { hole: t[0] === '!', pts: [] }; continue; }
    const p = t.split(/\s+/).map(Number);
    if (p.length === 2 && p.every(Number.isFinite)) ring.pts.push(p);
  }
  return rings;
}
function inRing(lon, lat, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inArea(lat, lon, rings) {
  if (!rings || !rings.length) return true; // no outline: let Valhalla answer
  if (rings.some((r) => r.hole && inRing(lon, lat, r.pts))) return false;
  return rings.some((r) => !r.hole && inRing(lon, lat, r.pts));
}
function decodePolyline(s, digits) {
  const out = [], f = Math.pow(10, digits);
  let i = 0, lat = 0, lon = 0;
  const next = () => {
    let shift = 0, v = 0, c;
    do { if (i >= s.length) return null; c = s.charCodeAt(i++) - 63; v += (c & 31) * Math.pow(2, shift); shift += 5; } while (c >= 32 && shift < 60);
    return v % 2 ? -(v + 1) / 2 : v / 2;
  };
  while (i < s.length) {
    const a = next(), b = next();
    if (a == null || b == null) break;
    lat += a; lon += b;
    out.push({ lat: lat / f, lon: lon / f });
  }
  return out;
}
/** Indexes of the request's points that are off the installed map (at most 20). */
function outsidePoints(action, body, rings) {
  let pts = action === 'route' ? body.locations : body.shape;
  if (action !== 'route' && typeof body.encoded_polyline === 'string') pts = decodePolyline(body.encoded_polyline, body.shape_format === 'polyline5' ? 5 : 6);
  if (!Array.isArray(pts)) return [];
  const step = Math.max(1, Math.floor(pts.length / 400)), out = [];
  for (let i = 0; i < pts.length && out.length < 20; i = i === pts.length - 1 ? pts.length : Math.min(i + step, pts.length - 1)) {
    const p = pts[i] || {}, lat = Number(p.lat), lon = Number(p.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon) && !inArea(lat, lon, rings)) out.push(i);
  }
  return out;
}

// ---------------- the app ----------------
class Stop extends Error {}

function createApp(options) {
  const o = Object.assign({
    data: process.env.GASKET_DATA || '/data',
    geofabrik: 'https://download.geofabrik.de',
    areas: AREAS,
    // The image's own scripts do the whole build; serve_tiles=False makes them exit when it's done.
    build: ['nice', ['-n', '19', '/valhalla/scripts/docker-entrypoint.sh', 'build_tiles']],
    service: (config, threads) => ['valhalla_service', [config, String(threads)]],
    borders: path.join(__dirname, 'borders.sqlite'),
    lua: path.join(__dirname, 'graph.lua'), // Valhalla's own, with truck-limits.lua added
    bans: path.join(__dirname, 'bans.json'), // what those rules add in the US and Canada, for maps built without them
    lists: null, // where newer lists are published; null = never asked (main() sets it)
    listMs: 24 * 3600000, listStep: 15 * 60000, quietMs: 10 * 60000,
    valhalla: { host: '127.0.0.1', port: 8012 },
    checkPort: 8013,
    checkMs: 90000,
    patchMs: 1800000,
    timeoutMs: 60000,
    watchMs: 5000,
    retryMs: 5000,
    pollMs: 1000,
    system: null
  }, options);
  const MAPS = path.join(o.data, 'maps'), DOWNLOADS = path.join(o.data, 'download');
  const NEWER = path.join(o.data, 'bans-new.json'), NEWS = path.join(o.data, 'bans-new.state.json');
  const CURRENT = path.join(o.data, 'current.json'), JOB = path.join(o.data, 'job.json');
  const s = { current: null, rings: null, job: null, ready: false, service: null, version: null, active: 0, closing: false, startTimer: null, serviceError: null, patch: null, adding: false, broken: null, asked: 0, looking: false, listTimer: null };

  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
  const writeJson = (f, v) => { fs.writeFileSync(f + '.tmp', JSON.stringify(v)); fs.renameSync(f + '.tmp', f); };

  function system() {
    if (o.system) return o.system();
    let memTotal = os.totalmem(), memAvailable = os.freemem();
    try {
      const m = fs.readFileSync('/proc/meminfo', 'utf8');
      memTotal = +/MemTotal:\s+(\d+)/.exec(m)[1] * 1024;
      memAvailable = +/MemAvailable:\s+(\d+)/.exec(m)[1] * 1024;
    } catch (e) { /* not Linux */ }
    const d = fs.statfsSync(o.data), cpus = os.cpus();
    return { memTotal, memAvailable, diskFree: d.bavail * d.bsize, diskTotal: d.blocks * d.bsize, cpus: cpus.length || 1, cpu: (cpus[0] && cpus[0].model || '').trim(), arch: os.arch() };
  }

  // ---- Valhalla itself ----
  function serve() {
    clearTimeout(s.startTimer);
    if (s.closing || !s.current || s.service) return;
    const [cmd, args] = o.service(s.current.config, Math.max(1, Math.min(4, system().cpus)));
    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let tail = '', gone = false;
    s.service = child; s.ready = false;
    child.stderr.on('data', (d) => { tail = (tail + d).slice(-600); });
    const ended = (why) => {
      if (gone) return;
      gone = true;
      if (s.service === child) { s.service = null; s.ready = false; }
      if (s.closing || child.replaced) return;
      s.serviceError = (tail.trim() || why).slice(-300);
      console.error('Valhalla stopped:', why);
      s.startTimer = setTimeout(serve, o.retryMs);
    };
    child.on('error', (e) => ended(e.message));
    child.on('exit', (code, sig) => ended(sig || 'exit ' + code));
    const poll = () => {
      if (s.service !== child || s.closing) return;
      callValhalla('GET', '/status', null, 3000).then((r) => {
        if (s.service !== child) return;
        if (r.status !== 200) throw new Error('status ' + r.status);
        s.version = JSON.parse(r.body).version || null; s.ready = true; s.serviceError = null;
      }).catch(() => { setTimeout(poll, o.pollMs); });
    };
    poll();
  }
  function stopService() {
    const child = s.service;
    clearTimeout(s.startTimer);
    s.service = null; s.ready = false;
    if (!child) return Promise.resolve();
    child.replaced = true;
    return new Promise((resolve) => {
      if (child.exitCode != null || child.signalCode) { resolve(); return; }
      const t = setTimeout(() => { child.kill('SIGKILL'); }, 5000);
      child.once('exit', () => { clearTimeout(t); resolve(); });
      child.kill('SIGTERM');
    });
  }
  function callValhalla(method, p, body, ms, port) {
    return new Promise((resolve, reject) => {
      const req = http.request({ host: o.valhalla.host, port: port || o.valhalla.port, method, path: p, agent: false,
        headers: body == null ? {} : { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, (res) => {
        const chunks = [];
        let size = 0;
        res.on('data', (c) => {
          size += c.length;
          if (size > MAX_ANSWER) { req.destroy(Object.assign(new Error('Answer too large'), { code: 'answer_too_large' })); return; }
          chunks.push(c);
        });
        res.on('end', () => { clearTimeout(t); resolve({ status: res.statusCode, body: Buffer.concat(chunks) }); });
        res.on('error', (e) => { clearTimeout(t); reject(e); });
      });
      const t = setTimeout(() => req.destroy(Object.assign(new Error('Timed out'), { code: 'valhalla_timeout' })), ms);
      req.on('error', (e) => { clearTimeout(t); reject(e); });
      req.end(body == null ? undefined : body);
    });
  }

  // ---- truck bans on a map installed before 0.1.2 ----
  /** checked = every route avoids roads closed to this truck. Anything else must be shown with the route. */
  function truckBans() {
    const c = s.current, b = c && c.bans;
    if (!c) return null;
    // strict: every limit is on the map, but none was raised for tractor-trailers. Nothing closed is open, so it is checked.
    if (b && b.version) return { state: 'checked', date: (c.truckLimits && !b.newer ? c.mapDate || c.builtAt || '' : b.version).slice(0, 10) || null, message: b.strict ? `Roads closed to trucks are checked. But the higher limits some bridges have for tractor-trailers could not be added, so a tractor-trailer is also kept off bridges it may use (${b.strict.replace(/\.$/, '')}).` : null };
    return { state: s.adding ? 'adding' : 'not_checked', date: null, message: s.adding ? 'Roads closed to trucks are being added to your map, so they are not checked yet. Routes work meanwhile.' : 'Some roads closed to trucks are not checked: they could not be added to this map' + (b && b.error ? ` (${b.error})` : '') + '. Restart the app to try again.' };
  }
  // ---- newer truck bans, without an app update (docs/ROAD_UPDATES.md, part 2) ----
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  /** The list to use: a downloaded one when it is whole, not older than the app's own, and didn't fail on this map. */
  function banList() {
    const n = readJson(NEWS) || {}, own = { file: o.bans, newer: false };
    if (!n.sha256 || !s.current || n.bad === n.v + ' ' + s.current.dir) return own;
    try { const b = fs.readFileSync(NEWER); if (sha(b) !== n.sha256) return own; const l = JSON.parse(b), mine = readJson(o.bans); return mine && String(mine.version) > String(l.version) ? own : { file: NEWER, newer: true, v: n.v, date: String(l.version) }; } catch (e) { return own; }
  }
  /** Asks once a day. Only a list with the size and checksum of the manifest is kept. */
  async function lookForBans() {
    const n = readJson(NEWS) || {}; if (!o.lists || s.looking || s.closing || Date.now() - (n.at || 0) < o.listMs && (n.at || 0) <= Date.now()) return;
    s.looking = true;
    try {
      const get = async (f, most) => { const r = await fetch(o.lists + f, { redirect: 'error', headers: { 'User-Agent': 'gasket-valhalla' }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { none: r.status === 404 && f === 'manifest.json' }); const all = []; let size = 0; for await (const c of r.body) { size += c.length; if (size > most) throw new Error('larger than it should be'); all.push(c); } return Buffer.concat(all); };
      const m = JSON.parse(await get('manifest.json', 1e6)), e = m.format === 1 && m.lists && m.lists.bans;
      if (!e || e.format !== 1) { if (m.format === 1 && !e && n.v) { fs.rmSync(NEWER, { force: true }); writeJson(NEWS, { at: Date.now() }); } else writeJson(NEWS, Object.assign(n, { at: Date.now(), error: null })); return; }
      if (e.v !== n.v || e.sha256 !== n.sha256) {
        if (!/^bans-\d+\.json$/.test(e.file) || !(e.bytes > 0 && e.bytes < 2e7)) throw new Error('the manifest is wrong');
        const b = await get(e.file, e.bytes); if (b.length !== e.bytes || sha(b) !== e.sha256) throw new Error('the checksum is wrong');
        const l = JSON.parse(b); if (!l.version || !Array.isArray(l.tiles) || !l.ways || Object.keys(l.ways).length !== e.rows) throw new Error('the list is not whole');
        fs.writeFileSync(NEWER + '.tmp', b); fs.renameSync(NEWER + '.tmp', NEWER); console.log(`Newer truck bans downloaded: ${l.version}, ${e.rows} roads`);
      }
      writeJson(NEWS, { at: Date.now(), v: e.v, sha256: e.sha256, bad: n.bad });
    } catch (x) {
      if (x.none && !n.v) { writeJson(NEWS, { at: Date.now(), none: true }); return; }      // nothing has been published yet: not a fault
      console.error('Newer truck bans could not be looked for:', x.message);
      // again in an hour
      writeJson(NEWS, Object.assign(n, { at: Date.now() - o.listMs + Math.min(3600000, o.listMs), error: x.message }));
    } finally { s.looking = false; }
  }
  /** Looks for a newer list, and puts it in when nobody has asked for a route for a while: routes are off for some seconds. */
  async function keepBans() {
    await lookForBans();
    const c = s.current, l = banList(); if (!c || !c.bans || s.adding || s.patch || s.broken || s.closing || running() || s.active || Date.now() - s.asked < o.quietMs) return;
    if (nameOf(l.file) && nameOf(l.file) !== c.bans.version && (l.newer || c.bans.newer)) await addBans();
  }
  const nameOf = (f) => { const l = readJson(f); return l && l.version ? l.version + (l.revision ? '/' + l.revision : '') : null; };
  /** Runs bans.js. beforeSwitch is awaited just before the map file starts pointing at the changed tiles. */
  const patcher = (map, what, list, beforeSwitch) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, 'bans.js'), path.join(map, 'valhalla_tiles.tar'), list.file, path.join(map, 'bans.undo.json'), what, list.newer && list.date > String(s.current.mapDate || '').slice(0, 10) ? 'all' : partsFor(s.current)], { stdio: ['pipe', 'pipe', 'pipe'] });
    const t = setTimeout(() => child.kill('SIGKILL'), o.patchMs);
    let out = '', err = '', asked = false;
    s.patch = child;
    child.stdin.on('error', () => {});
    child.stderr.on('data', (d) => { err += d; });
    child.stdout.on('data', (d) => {
      out += d;
      if (asked || !out.startsWith('ready\n')) return;
      asked = true; Promise.resolve(beforeSwitch()).then(() => child.stdin.write('go\n'), () => child.kill('SIGKILL'));
    });
    child.on('error', (e) => { err += e.message; });
    child.on('close', (code, sig) => {
      clearTimeout(t); s.patch = null;
      try { if (code) throw 0; resolve(JSON.parse(out.replace('ready\n', ''))); } catch (e) { reject(new Error((err.trim().split('\n')[0] || 'stopped: ' + (sig || code)).replace(/\.$/, ''))); }
    });
  });
  /** Valhalla opens the changed map, and reports a limit on roads that had none before. */
  async function checkBans(samples) {
    const end = Date.now() + o.checkMs, pause = () => new Promise((r) => setTimeout(r, o.pollMs));
    for (const p of samples) {
      const body = JSON.stringify({ locations: [{ lat: p.lat, lon: p.lon, radius: 20 }], costing: 'auto', verbose: true });
      for (;;) {
        if (s.closing) return;
        if (Date.now() > end) throw new Error('the changed map could not be opened');
        if (!s.ready) { await pause(); continue; }
        let r;
        // Not reached: try again. Only an answer without the limit counts against the map.
        try { r = await callValhalla('POST', '/locate', body, 20000); } catch (e) { await pause(); continue; }
        if (r.status !== 200 || !(JSON.parse(r.body)[0].edges || []).some((e) => e.edge_info && e.edge_info.way_id === p.way && (e.access_restrictions || []).length)) throw new Error('Valhalla did not show the added limits');
        break;
      }
    }
    while (!s.ready && !s.closing) { if (Date.now() > end) throw new Error('the changed map could not be opened'); await pause(); }
  }
  async function addBans() {
    const c = s.current;
    if (!c) { serve(); return; }
    s.broken = null;
    const list = banList();
    const map = path.join(MAPS, c.dir), save = (bans) => { s.adding = false; if (s.current !== c) return; c.bans = bans; c.mapBytes = fs.statSync(path.join(map, 'valhalla_tiles.tar')).size; writeJson(CURRENT, c); };
    const undoFile = path.join(map, 'bans.undo.json'), left = () => s.closing || s.current !== c;
    /** True when the map is as it was installed. If not, nothing is answered from it. */
    const restore = async () => {
      try { if (fs.existsSync(undoFile)) await patcher(map, 'undo', list); return true; } catch (x) {
        if (left()) return false;
        // Never answer from a map that may be half changed. The next start tries to restore it again.
        console.error('Undo failed:', x.message);
        s.adding = false; s.broken = `Your map could not be put back after a stopped update (${x.message}). Restart the app to try again.`; return false;
      }
    };
    let want = null;
    try { const l = JSON.parse(fs.readFileSync(list.file, 'utf8')); want = l.version && l.version + (l.revision ? '/' + l.revision : ''); } catch (e) { /* the patcher says so */ }
    if (want && c.bans && c.bans.version === want) { serve(); return; }
    // While this runs nothing is recorded: if it is cut short, the next start begins again from the original map.
    s.adding = true; c.bans = null; writeJson(CURRENT, c);
    if (!(await restore()) || left()) return;
    serve();
    try {
      let off = 0;
      const r = await patcher(map, 'wait', list, async () => { if (left()) throw new Error('stopped'); off = Date.now(); await stopService(); });
      if (left()) return;
      serve();
      await checkBans(r.samples);
      if (left()) return;
      save(Object.assign({ version: want, roads: r.roads, limits: r.edges, tiles: r.tiles, bytes: r.bytes, kept: r.kept }, list.newer ? { newer: true } : {}, r.strict ? { strict: r.strict } : {}));
      if (r.strict) console.error('Higher limits for tractor-trailers left out:', r.strict);
      console.log(`Truck bans added: ${r.roads} roads, ${Math.round(r.bytes / 1e6)} MB, routes off for ${off ? ((Date.now() - off) / 1000).toFixed(1) : 0} s`);
    } catch (e) {
      if (left()) return;
      console.error('Truck bans not added:', e.message);
      await stopService();
      if (!(await restore()) || left()) return;
      if (list.newer) { // never lose the bans the map had for a newer list that doesn't work on it
        writeJson(NEWS, Object.assign(readJson(NEWS) || {}, { bad: list.v + ' ' + c.dir, error: 'the newest list could not be used on this map: ' + e.message }));
        s.adding = false; await addBans(); return;
      }
      save({ error: e.message }); serve();
    }
  }

  // ---- building ----
  const running = () => !!(s.job && s.job.state === 'running');
  function step(job, text, percent) { job.step = text; job.percent = percent == null ? null : percent; }
  const alive = (job) => { if (job.cancelled) throw new Stop('Stopped.'); };

  /** The small requests: a passing network problem shouldn't end an install. */
  async function retry(job, fn) {
    for (let n = 1; ; n++) {
      alive(job);
      try { return await fn(); } catch (e) {
        if (n >= 4) throw new Error(/^The map server/.test(e.message) ? e.message : `The map server could not be reached (${(e.cause && e.cause.code) || e.message}). Check the Umbrel's internet connection and try again.`);
        await new Promise((r) => setTimeout(r, o.retryMs * n));
      }
    }
  }
  async function head(url) {
    const r = await fetch(url, { method: 'HEAD', redirect: 'follow', headers: { 'User-Agent': 'gasket-valhalla' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`The map server answered HTTP ${r.status}`);
    return { url: r.url, bytes: Number(r.headers.get('content-length')) || 0, date: r.headers.get('last-modified') };
  }
  async function text(url) {
    const r = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'gasket-valhalla' }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`The map server answered HTTP ${r.status}`);
    return r.text();
  }
  /** Resumes after a dropped connection or an app restart: only bytes of this same dated file are kept. */
  async function download(job, src, file) {
    const part = file + '.part', info = file + '.json', known = readJson(info);
    if (!known || known.url !== src.url || known.bytes !== src.bytes) { fs.rmSync(part, { force: true }); fs.rmSync(file, { force: true }); writeJson(info, src); }
    if (fs.existsSync(file)) return;
    for (let failures = 0; ;) {
      alive(job);
      let have = fs.existsSync(part) ? fs.statSync(part).size : 0;
      if (src.bytes && have >= src.bytes) break;
      const before = have, ctrl = new AbortController();
      job.abort = () => ctrl.abort();
      let idle = setTimeout(() => ctrl.abort(), 60000);
      try {
        const r = await fetch(src.url, { headers: Object.assign({ 'User-Agent': 'gasket-valhalla' }, have ? { Range: `bytes=${have}-` } : {}), signal: ctrl.signal });
        if (!r.ok) throw new Error(`The map server answered HTTP ${r.status}`);
        if (have && r.status !== 206) { have = 0; fs.rmSync(part, { force: true }); }
        const out = fs.createWriteStream(part, { flags: 'a' });
        let broken = null, wake = null;
        out.on('error', (e) => { broken = e; if (wake) wake(); });
        try {
          for await (const chunk of r.body) {
            alive(job);
            clearTimeout(idle); idle = setTimeout(() => ctrl.abort(), 60000);
            if (!out.write(chunk) && !broken) await new Promise((res) => { wake = res; out.once('drain', res); });
            if (broken) throw broken;
            have += chunk.length;
            step(job, `Downloading the map (${gb(have)} of ${gb(src.bytes)})`, src.bytes ? Math.min(100, Math.floor(have / src.bytes * 100)) : null);
          }
        } finally { await new Promise((res) => { wake = res; if (broken) res(); else out.end(res); }); }
        if (broken) throw broken;
        if (!src.bytes || have >= src.bytes) break;
        throw new Error('The download stopped early');
      } catch (e) {
        alive(job);
        failures = have > before ? 1 : failures + 1;
        if (e.code === 'ENOSPC') throw new Error('The disk is full.');
        if (failures >= 5) throw new Error('The map download failed: ' + e.message);
        step(job, 'The download was interrupted, trying again', job.percent);
        await new Promise((r) => setTimeout(r, o.retryMs * failures));
      } finally { clearTimeout(idle); job.abort = null; }
    }
    fs.renameSync(part, file);
  }
  function md5(job, file) {
    return new Promise((resolve, reject) => {
      const h = crypto.createHash('md5'), r = fs.createReadStream(file);
      r.on('data', (d) => { if (job.cancelled) r.destroy(new Stop('Stopped.')); h.update(d); });
      r.on('end', () => resolve(h.digest('hex')));
      r.on('error', reject);
    });
  }
  const HEADINGS = [[/Building timezone db/, 'Reading time zones'], [/Build the initial graph/, 'Building the road network'],
    [/Download the elevation tiles/, 'Downloading hill data'], [/Enhancing the initial graph/, 'Finishing the road network'], [/Building tar extract|build_extract/i, 'Packing the map']];

  function runBuild(job, name, hills) {
    return new Promise((resolve, reject) => {
      const env = Object.assign({}, process.env, { path_extension: name, serve_tiles: 'False', build_tar: 'True', build_elevation: hills ? 'True' : 'False',
        build_admins: 'False', build_time_zones: 'True', server_threads: String(job.threads), force_rebuild: 'False', use_tiles_ignore_pbf: 'True', tile_urls: '',
        // Time limits for the downloads Valhalla's own scripts make (net/), which otherwise can hang forever.
        CURL_HOME: path.join(__dirname, 'net'), PYTHONPATH: path.join(__dirname, 'net') });
      // Some of Valhalla's scripts download into the current folder and leave temporary files behind.
      const work = path.join(MAPS, name, 'work');
      fs.mkdirSync(work, { recursive: true }); env.TMPDIR = work;
      // Its own process group, so Stop reaches every tool the scripts start.
      const child = spawn(o.build[0], o.build[1], { cwd: work, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
      // If memory runs out, the system ends the build before anything else on the Umbrel.
      try { fs.writeFileSync(`/proc/${child.pid}/oom_score_adj`, '900'); } catch (e) { /* not Linux */ }
      let tail = '', why = null, low = 0;
      const kill = (reason) => {
        why = why || reason;
        try { if (process.platform === 'win32') child.kill('SIGKILL'); else process.kill(-child.pid, 'SIGKILL'); } catch (e) { /* already gone */ }
      };
      job.abort = () => kill('Stopped.');
      const onData = (d) => {
        const t = String(d);
        tail = (tail + t).slice(-4000);
        for (const [re, label] of HEADINGS) if (re.test(t)) step(job, label);
        if (process.env.GASKET_BUILD_LOG) process.stdout.write(t);
      };
      child.stdout.on('data', onData); child.stderr.on('data', onData);
      const watch = setInterval(() => {
        const n = system();
        job.peakMem = Math.max(job.peakMem || 0, job.memStart - n.memAvailable);
        job.peakDisk = Math.max(job.peakDisk || 0, job.diskStart - n.diskFree);
        if (n.diskFree < Math.min(3 * GB, n.diskTotal * 0.05)) kill('The disk was almost full, so the build was stopped.');
        low = n.memAvailable < Math.max(0.3 * GB, n.memTotal * 0.04) ? low + 1 : 0;
        if (low >= 12) kill('Memory was almost used up for a minute, so the build was stopped to protect your other apps. Try a smaller area.');
      }, o.watchMs);
      child.on('error', (e) => { clearInterval(watch); reject(new Error('The build could not start: ' + e.message)); });
      child.on('close', (code, sig) => {
        clearInterval(watch); job.abort = null;
        if (job.cancelled) reject(new Stop('Stopped.'));
        else if (why) reject(new Error(why));
        else if (sig === 'SIGKILL' || code === 137) reject(new Error('The build ran out of memory. Try a smaller area.'));
        else if (code !== 0) {
          const line = tail.trim().split(/\r?\n/).filter((l) => /error|fail|killed|cannot|couldn/i.test(l)).pop() || tail.trim().split(/\r?\n/).pop() || '';
          reject(new Error(/killed/i.test(line) ? 'The build ran out of memory. Try a smaller area.' : `The build failed (code ${code}). ${line.slice(0, 240)}`));
        } else resolve();
      });
    });
  }

  function finishConfig(dir) {
    const file = path.join(dir, 'valhalla.json'), c = readJson(file);
    if (!c || !fs.existsSync(path.join(dir, 'valhalla_tiles.tar'))) throw new Error('The build finished without a usable map.');
    if (!c.mjolnir || c.mjolnir.graph_lua_name !== o.lua) throw new Error('The build left out the roads closed to trucks, so the map was not put into use.');
    c.httpd = c.httpd || {}; c.httpd.service = Object.assign({}, c.httpd.service, { listen: `tcp://${o.valhalla.host}:${o.valhalla.port}`, timeout_seconds: Math.ceil(o.timeoutMs / 1000) + 5 });
    c.service_limits = c.service_limits || {};
    c.service_limits.trace = Object.assign({}, c.service_limits.trace, { max_distance: 5000000, max_shape: 200000 });
    writeJson(file, c);
    return file;
  }

  /** Runs Valhalla on the finished map for a moment and asks which country and state a few places are in. */
  async function checkBorders(job, area, config) {
    if (!area.check || !area.check.length) return;
    // Its own port and its own internal sockets: the map in use keeps answering meanwhile.
    const file = config + '.check', c = JSON.parse(fs.readFileSync(config, 'utf8'), (k, v) => (typeof v === 'string' && v.startsWith('ipc://') ? v + '_check' : v));
    c.httpd.service.listen = `tcp://${o.valhalla.host}:${o.checkPort}`;
    writeJson(file, c);
    const [cmd, args] = o.service(file, 1), child = spawn(cmd, args, { stdio: 'ignore' });
    let gone = false;
    child.on('error', () => { gone = true; }); child.on('exit', () => { gone = true; });
    const ask = async (p, body) => {
      const r = await callValhalla('POST', p, JSON.stringify(body), 20000, o.checkPort);
      if (r.status === 200) return JSON.parse(r.body);
      console.error(`Border check: ${p} answered ${r.status} ${String(r.body).slice(0, 200)}`); return null;
    };
    try {
      for (const end = Date.now() + o.checkMs; ;) {
        alive(job);
        if (gone || Date.now() > end) throw new Error('The finished map could not be opened.');
        try { if ((await callValhalla('GET', '/status', null, 3000, o.checkPort)).status === 200) break; } catch (e) { /* not up yet */ }
        await new Promise((r) => setTimeout(r, o.pollMs));
      }
      for (const [lat, lon, country, state] of area.check) {
        alive(job);
        const route = await ask('/route', { costing: 'auto', locations: [{ lat, lon }, { lat: lat - 0.004, lon }] });
        const t = route && await ask('/trace_attributes', { costing: 'auto', shape_match: 'edge_walk', encoded_polyline: route.trip.legs[0].shape, filters: { action: 'include', attributes: ['node.admin_index', 'admin.country_code', 'admin.state_code'] } }); // no admins without node.admin_index
        const got = (t && t.admins || []).map((a) => `${a.country_code || '?'}-${a.state_code || '?'}`);
        if (!got.includes(`${country}-${state}`)) {
          console.error(`Border check: ${lat},${lon} should be ${country}-${state}, got ${got.join(' ') || 'nothing'}`);
          throw new Error(`The finished map doesn't know which country and state its roads are in (checked near ${lat}, ${lon}), so travel times would be wrong. It was not put into use.`);
        }
      }
    } finally {
      if (!gone) { child.kill('SIGKILL'); await new Promise((r) => { child.once('exit', r); setTimeout(r, 5000); }); }
      fs.rmSync(file, { force: true });
    }
  }

  async function runJob(job, area) {
    const name = `${area.id}-${job.started}`, dir = path.join(MAPS, name);
    try {
      step(job, 'Checking the download');
      const base = `${o.geofabrik}/${area.path}`;
      const src = await retry(job, () => head(base + '-latest.osm.pbf'));
      const poly = await retry(job, () => text(base + '.poly'));
      if (!parsePoly(poly).length) throw new Error('The map outline could not be read.');
      const sum = /^([0-9a-f]{32})\b/i.exec(await retry(job, () => text(src.url + '.md5')));
      alive(job);
      const file = path.join(DOWNLOADS, area.id + '.osm.pbf');
      for (const f of fs.readdirSync(DOWNLOADS)) if (!f.startsWith(area.id + '.osm.pbf')) fs.rmSync(path.join(DOWNLOADS, f), { recursive: true, force: true });
      await download(job, src, file);
      step(job, 'Checking the downloaded file');
      if (sum && (await md5(job, file)) !== sum[1].toLowerCase()) { fs.rmSync(file, { force: true }); throw new Error('The downloaded map was damaged. Start again to download it once more.'); }
      job.downloadSeconds = Math.round((Date.now() - job.started) / 1000);
      fs.mkdirSync(dir, { recursive: true });
      // A link, not a move: if the build fails, the finished download is still there for the next try.
      const pbf = path.join(dir, area.id + '.osm.pbf');
      try { fs.linkSync(file, pbf); } catch (e) { fs.symlinkSync(file, pbf); }
      // Complete borders of the US, Canada, Mexico and Greenland, made once and shipped in the image.
      fs.copyFileSync(o.borders, path.join(dir, 'admins.sqlite'));
      // The build fills in the rest of this file.
      if (!fs.existsSync(o.lua)) throw new Error('The app is missing a file it needs to build maps. Reinstall Gasket Truck Routes.');
      writeJson(path.join(dir, 'valhalla.json'), { mjolnir: { graph_lua_name: o.lua } });
      step(job, 'Building the map');
      await runBuild(job, name, job.hills);
      step(job, 'Checking the finished map');
      const config = finishConfig(dir);
      await checkBorders(job, area, config);
      step(job, 'Starting Valhalla');
      // Only the packed map is needed to answer. Grades are already stored in it.
      for (const f of [area.id + '.osm.pbf', 'valhalla_tiles', 'elevation_data', 'work', 'admins.sqlite']) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
      fs.writeFileSync(path.join(dir, 'area.poly'), poly);
      const mapBytes = fs.statSync(path.join(dir, 'valhalla_tiles.tar')).size;
      await stopService();
      s.current = { area: area.id, name: area.name, dir: name, config, borders: BORDERS, truckLimits: TRUCK_LIMITS, elevation: job.hills, mapDate: src.date ? new Date(src.date).toISOString() : null, builtAt: new Date().toISOString(), mapBytes,
        measured: { downloadBytes: src.bytes, downloadSeconds: job.downloadSeconds, seconds: Math.round((Date.now() - job.started) / 1000), peakMem: job.peakMem || null, peakDisk: job.peakDisk || null, threads: job.threads } };
      s.rings = parsePoly(poly);
      writeJson(CURRENT, s.current);
      job.state = 'done';
      s.job = null; fs.rmSync(JOB, { force: true });
      sweep();
      addBans();
    } catch (e) {
      job.state = 'failed'; job.stopped = e instanceof Stop; job.error = e.message || 'The build failed.';
      fs.rmSync(dir, { recursive: true, force: true });
      writeJson(JOB, { state: 'failed', stopped: job.stopped, area: job.area, name: job.name, error: job.error, hills: job.hills });
      if (!job.stopped) console.error('Build failed:', job.error);
    }
  }

  /** Remove map folders and downloads no longer used. Only this app's own folders. */
  function sweep() {
    for (const f of fs.readdirSync(MAPS)) if (!s.current || f !== s.current.dir) fs.rmSync(path.join(MAPS, f), { recursive: true, force: true });
    if (!running() && !(s.job && s.job.state === 'failed')) for (const f of fs.readdirSync(DOWNLOADS)) fs.rmSync(path.join(DOWNLOADS, f), { recursive: true, force: true });
  }

  function start(body) {
    const area = o.areas.find((a) => a.id === (body && body.area)), hills = !!(body && body.hills === true);
    if (!area) return [400, { error: 'Pick an area from the list.' }];
    if (running()) return [409, { error: 'A map is already being built.' }];
    const n = system(), warn = warnings(area, hills, n);
    if (warn.some((w) => w.level === 'stop')) return [409, { error: warn.find((w) => w.level === 'stop').text, warnings: warn }];
    if (warn.some((w) => w.level === 'confirm') && body.confirm !== true) return [409, { error: 'Confirm that you want to try this area anyway.', confirm: true, warnings: warn }];
    const job = { state: 'running', area: area.id, name: area.name, hills, started: Date.now(), step: 'Starting', percent: null, threads: buildThreads(n.cpus, n.memAvailable), memStart: n.memAvailable, diskStart: n.diskFree };
    s.job = job;
    writeJson(JOB, { state: 'running', area: area.id, name: area.name, hills });
    job.promise = runJob(job, area);
    return [200, { ok: true }];
  }
  function cancel() {
    if (!running()) return [409, { error: 'Nothing is being built.' }];
    s.job.cancelled = true; if (s.job.abort) s.job.abort();
    return [200, { ok: true }];
  }

  // ---- answers ----
  const outdated = () => (s.current && !(s.current.borders >= BORDERS) ? OLD_MAP : null);
  function progress() { return running() ? { step: s.job.step, percent: s.job.percent, area: s.job.name } : null; }
  function publicStatus() {
    const c = s.current, p = progress();
    let state, message;
    if (c && s.ready) { state = 'ready'; message = `Truck routes are ready for ${c.name}.`; }
    else if (c && s.broken) { state = 'failed'; message = s.broken; }
    else if (c) { state = 'starting'; message = 'The truck route server is starting. Try again in a moment.'; }
    else if (p) { state = 'building'; message = `The ${s.job.name} map is still being built on your Umbrel: ${p.step}${p.percent == null ? '' : ` (${p.percent}%)`}.`; }
    else if (s.job && s.job.state === 'failed' && !s.job.stopped) { state = 'failed'; message = `Building the ${s.job.name} map failed: ${s.job.error}`; }
    else { state = 'no_map'; message = 'No map is installed yet. Open Gasket Truck Routes on your Umbrel and pick an area.'; }
    return { state, message, area: c ? { id: c.area, name: c.name } : null, mapDate: c ? c.mapDate : null, elevation: !!(c && c.elevation), valhalla: s.version, progress: p, truckBans: truckBans(), warning: outdated() || (c && truckBans().state !== 'adding' ? truckBans().message : null) };
  }
  function localStatus() {
    const n = system(), news = readJson(NEWS) || {};
    return Object.assign(publicStatus(), {
      banNews: o.lists ? { looked: news.sha256 && !news.error ? new Date(news.at).toISOString() : null, error: news.error || null, none: !!news.none } : null,
      system: n, current: s.current && { id: s.current.area, needsReinstall: !!outdated(), name: s.current.name, mapBytes: s.current.mapBytes, builtAt: s.current.builtAt, measured: s.current.measured },
      serviceError: s.current && !s.ready ? s.serviceError : null,
      failed: s.job && s.job.state === 'failed' ? { name: s.job.name, error: s.job.error, stopped: !!s.job.stopped } : null,
      building: running() ? { name: s.job.name, step: s.job.step, percent: s.job.percent, seconds: Math.round((Date.now() - s.job.started) / 1000), threads: s.job.threads } : null,
      areas: o.areas.map((a) => ({ id: a.id, name: a.name, note: a.note || null, bytes: a.bytes, plain: { disk: estimate(a, false).disk, warnings: warnings(a, false, n) }, hills: { disk: estimate(a, true).disk, warnings: warnings(a, true, n) } }))
    });
  }

  function send(res, status, body) {
    const b = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': b.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(b);
  }
  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (c) => { size += c.length; if (size > limit) { chunks.length = 0; reject(Object.assign(new Error('Too large'), { code: 'too_large' })); req.resume(); } else chunks.push(c); });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }
  const UNAVAILABLE = { building: 'valhalla_building', no_map: 'valhalla_no_map', failed: 'valhalla_failed', starting: 'valhalla_starting' };

  async function gateway(req, res) {
    if (req.method === 'GET' && req.url === '/status') { send(res, 200, publicStatus()); return; }
    const action = req.method === 'POST' && { '/route': 'route', '/trace_attributes': 'trace_attributes' }[req.url];
    if (!action) { send(res, 404, { error: 'Not found', code: 'not_found' }); return; }
    let raw, body = null;
    try { raw = await readBody(req, MAX_REQUEST); } catch (e) { send(res, e.code === 'too_large' ? 413 : 400, { error: 'That route request is too large.', code: 'too_large' }); return; }
    try { body = JSON.parse(raw); } catch (e) { /* below */ }
    if (!body || typeof body !== 'object' || Array.isArray(body)) { send(res, 400, { error: 'Unreadable route request.', code: 'bad_request' }); return; }
    const st = publicStatus();
    if (st.state !== 'ready') { send(res, 503, Object.assign({ error: st.message, code: UNAVAILABLE[st.state] }, st.progress ? { progress: st.progress } : {})); return; }
    const offMap = () => {
      const outside = outsidePoints(action, body, s.rings);
      if (!outside.length) return false;
      send(res, 422, { error: `Part of this trip is outside the installed map (${s.current.name}).`, code: 'valhalla_area', area: s.current.name, outside });
      return true;
    };
    if (action === 'route' && offMap()) return;
    if (asSingleTruck(body)) raw = JSON.stringify(body);
    if (s.active >= MAX_ACTIVE) { send(res, 429, { error: 'The truck route server is busy. Try again in a moment.', code: 'valhalla_busy' }); return; }
    s.active += 1; s.asked = Date.now();
    try {
      const r = await callValhalla('POST', '/' + action, raw, o.timeoutMs);
      if (r.status !== 200 && action !== 'route' && offMap()) return;
      // Said in every route, so an app can't miss it. The rest is Valhalla's own answer, unchanged.
      const mark = action === 'route' && r.status === 200 && r.body[0] === 0x7b ? Buffer.from(`{"gasket":${JSON.stringify({ truckBans: truckBans() })},`) : null;
      send(res, r.status, mark ? Buffer.concat([mark, r.body.subarray(1)]) : r.body);
    } catch (e) {
      if (e.code === 'valhalla_timeout') send(res, 504, { error: 'The truck route took too long to work out.', code: 'valhalla_timeout' });
      else if (e.code === 'answer_too_large') send(res, 502, { error: 'The truck route answer was too large.', code: 'answer_too_large' });
      else send(res, 503, { error: 'The truck route server is starting. Try again in a moment.', code: 'valhalla_starting' });
    } finally { s.active -= 1; }
  }

  const page = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));
  async function ui(req, res) {
    const p = String(req.url).split('?')[0];
    if (req.method === 'GET' && p === '/local/status') { send(res, 200, localStatus()); return; }
    if (req.method === 'POST' && /^\/local\/(start|stop)$/.test(p)) {
      // A page elsewhere can't send this header without the browser asking first, so it can't start a download.
      if (req.headers['x-gasket'] !== '1') { send(res, 403, { error: 'Open this from the app\'s own page.' }); return; }
      let body = {};
      try { body = JSON.parse(await readBody(req, 4096) || '{}'); } catch (e) { send(res, 400, { error: 'Unreadable request.' }); return; }
      const [status, out] = p === '/local/start' ? start(body) : cancel();
      send(res, status, out); return;
    }
    if (req.method === 'GET' && p === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (req.method === 'GET' && p === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(page); return; }
    send(res, 404, { error: 'Not found' });
  }
  const guard = (fn) => http.createServer((req, res) => { fn(req, res).catch((e) => { console.error(e.message); if (!res.headersSent) send(res, 500, { error: 'The app had a problem.', code: 'valhalla_failed' }); }); });

  function boot() {
    fs.mkdirSync(MAPS, { recursive: true }); fs.mkdirSync(DOWNLOADS, { recursive: true });
    const c = readJson(CURRENT);
    if (c && /^[a-z0-9-]+$/.test(c.dir || '') && fs.existsSync(path.join(MAPS, c.dir, 'valhalla_tiles.tar'))) {
      s.current = c;
      try { s.rings = parsePoly(fs.readFileSync(path.join(MAPS, c.dir, 'area.poly'), 'utf8')); } catch (e) { s.rings = null; }
    }
    const j = readJson(JOB);
    if (j) s.job = Object.assign({}, j, j.state === 'running' ? { state: 'failed', stopped: false, error: 'The app restarted during the build. Start it again; anything already downloaded is kept.' } : {});
    sweep();
    addBans();
    if (o.lists) { const again = () => { s.listTimer = setTimeout(() => keepBans().catch((e) => console.error('Newer truck bans:', e.message)).finally(() => { if (!s.closing) again(); }), o.listStep); s.listTimer.unref(); }; lookForBans().finally(() => { if (!s.closing) again(); }); }
  }
  async function close() {
    s.closing = true; clearTimeout(s.listTimer);
    if (s.patch) s.patch.kill('SIGKILL'); // the next start puts the map back first
    const job = running() ? s.job : null;
    if (job) { job.cancelled = true; if (job.abort) job.abort(); }
    await stopService();
    if (job) { await job.promise; writeJson(JOB, { state: 'running', area: job.area, name: job.name, hills: job.hills }); }
  }
  return { state: s, boot, close, start, cancel, publicStatus, localStatus, ui: guard(ui), gateway: guard(gateway) };
}

function main() {
  const app = createApp({ lists: process.env.GASKET_LISTS === 'off' ? null : 'https://raw.githubusercontent.com/Emphasize5599/gasket/road-data/' });
  app.boot();
  app.ui.listen(3000, '0.0.0.0');
  app.gateway.listen(8002, '0.0.0.0');
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { app.close().finally(() => process.exit(0)); });
}

module.exports = { AREAS, createApp, estimate, warnings, buildThreads, parsePoly, inArea, decodePolyline, outsidePoints, VALHALLA_VERSION, MAX_REQUEST };
if (require.main === module) main();
