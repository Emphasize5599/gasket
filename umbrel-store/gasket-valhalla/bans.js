'use strict';
// Adds truck bans to an installed map without building it again.
// A map is one tar file: index.bin (which tile sits where), then the tiles. Valhalla 3.9 finds tiles only through the index.
// So changed copies of the few affected tiles go at the end of the file and the index points to them. The original tiles
// stay where they were: undoing it means putting the index back and cutting the file to its old length.
const fs = require('fs');

const HEADER = 272, NODE = 32, TRANSITION = 8, EDGE = 48, EXT = 8, RESTRICTION = 16, BLOCK = 512;
const HEIGHT = 1, LENGTH = 3, WEIGHT = 4, TIMED_ALLOWED = 6, DESTINATION = 8, AXLES = 9, TRUCK = 8;
const SHIFTED = [96, 100, 104, 108, 216, 220, 224, 228]; // header fields that are offsets to data after the restrictions

// ---- the tar and its index ----
function readIndex(fd) {
  const head = Buffer.alloc(BLOCK);
  fs.readSync(fd, head, 0, BLOCK, 0);
  if (head.toString('latin1', 0, 9) !== 'index.bin') throw new Error('This map file has no index.');
  const size = parseInt(head.toString('latin1', 124, 136), 8), raw = Buffer.alloc(size), at = new Map();
  if (!(size > 0) || size % 16) throw new Error('This map file has a damaged index.');
  fs.readSync(fd, raw, 0, size, BLOCK);
  for (let p = 0; p < size; p += 16) at.set(raw.readUInt32LE(p + 8), { p, offset: Number(raw.readBigUInt64LE(p)), size: raw.readUInt32LE(p + 12) });
  return { raw, at };
}
function readTile(fd, e) {
  const b = Buffer.alloc(e.size);
  if (fs.readSync(fd, b, 0, e.size, e.offset) !== e.size) throw new Error('The map file ended early.');
  return b;
}

// ---- one tile ----
function parse(b) {
  if (b.length < HEADER || b.readUInt32LE(224) !== b.length) throw new Error('A map tile has an unexpected size.');
  if (b[16] !== 0x33) throw new Error('This map was built by another version of Valhalla.');
  const nodes = b.readUInt32LE(40) & 0x1fffff, edges = Math.floor(Number(b.readBigUInt64LE(40) >> 21n) & 0x1fffff);
  const ext = b.readUInt32LE(4) >>> 31, edgeAt = HEADER + nodes * NODE + (b.readUInt32LE(48) & 0x3fffff) * TRANSITION;
  const at = edgeAt + edges * (EDGE + (ext ? EXT : 0)), count = b.readUInt32LE(72) & 0xffffff;
  if (at + count * RESTRICTION > b.readUInt32LE(96)) throw new Error('A map tile has an unexpected layout.');
  return { edges, edgeAt, at, count, info: b.readUInt32LE(104) };
}
const isShortcut = (b, e) => (b.readUInt32LE(e + 44) >>> 28 & 1) === 1;
const isForward = (b, e) => (b.readUInt32LE(e + 4) >>> 29 & 1) === 1;
function infoAt(b, t, e) { return t.info + (b.readUInt32LE(e + 8) & 0x1ffffff); }
function wayId(b, i) {
  const c = b.readUInt32LE(i + 8);
  return b.readUInt32LE(i) + (b.readUInt32LE(i + 4) >>> 24) * 4294967296 + (c >>> 20 & 0xff) * 1099511627776;
}
/** The road's points as "lat,lon" keys, in the direction of travel. */
function shape(b, i, forward) {
  const c = b.readUInt32LE(i + 8), out = [];
  let p = i + 12 + (c & 15) * 4, lat = 0, lon = 0;
  const end = p + (c >>> 4 & 0xffff);
  const next = () => { let r = 0, m = 1, x; do { x = b[p++]; r += (x & 127) * m; m *= 128; } while (x > 127); return r % 2 ? -(r + 1) / 2 : r / 2; };
  while (p < end) { lat += next(); lon += next(); out.push(lat + ',' + lon); }
  return forward ? out : out.reverse();
}
function restrictions(b, t) {
  const out = [];
  for (let k = 0; k < t.count; k++) {
    const p = t.at + k * RESTRICTION, lo = b.readUInt32LE(p), hi = b.readUInt32LE(p + 4);
    out.push({ edge: lo & 0x3fffff, type: lo >>> 22 & 63, modes: (lo >>> 28) + (hi & 0xff) * 16, except: hi >>> 8 & 1, value: b.readBigUInt64LE(p + 8) });
  }
  return out;
}
/** A copy of the tile with this list of restrictions, everything after it moved along. */
function rebuild(b, t, list) {
  list = list.map((r, i) => [r, i]).sort((x, y) => x[0].edge - y[0].edge || x[1] - y[1]).map((x) => x[0]);
  const block = Buffer.alloc(list.length * RESTRICTION), grow = (list.length - t.count) * RESTRICTION;
  list.forEach((r, k) => {
    const p = k * RESTRICTION;
    block.writeUInt32LE((r.edge | r.type << 22 | (r.modes & 15) << 28) >>> 0, p); block.writeUInt32LE((r.modes >>> 4 | (r.except ? 256 : 0)) >>> 0, p + 4); block.writeBigUInt64LE(r.value, p + 8);
  });
  const out = Buffer.concat([b.subarray(0, t.at), block, b.subarray(t.at + t.count * RESTRICTION)]);
  out.writeUInt32LE((b.readUInt32LE(72) & 0xff000000 | list.length) >>> 0, 72);
  for (const f of SHIFTED) { const v = b.readUInt32LE(f); if (v) out.writeUInt32LE(v + grow, f); }
  for (const r of list) {
    const e = t.edgeAt + r.edge * EDGE, w = out.readUInt32LE(e + 8), h = out.readUInt32LE(e + 12);
    out.writeUInt32LE((w | (r.modes & 127) << 25) >>> 0, e + 8); out.writeUInt32LE((h | r.modes >>> 7) >>> 0, e + 12);
  }
  return out;
}

// ---- single trucks ----
// Many bridges have two weight limits: one for single trucks and a higher one for tractor-trailers. Valhalla has one per road.
// Such a road gets the tractor-trailer limit as its weight limit, and the single-truck limit as a number of axles, which stands
// for a weight: 5 plus the steps the limit reaches. A single truck is asked about with 6 plus the steps below its weight
// (server.js), so it is refused over its limit. A tractor-trailer has 5 axles and passes all of these. Real axle limits are 2
// to 4 axles, below every number here. A limit between two steps counts as the lower one.
// Valhalla's bus mode knows no axles, so for buses (and everything but trucks) the weight limit stays the one for single trucks.
/** Hundredths of a short ton to hundredths of a tonne, as Valhalla does it: 0.907, in 32 bits. */
const metric = (v) => Math.round(Math.fround(v * Math.fround(0.907)));
const STEPS = [7, 10, 13, 15, 18, 20, 22, 25, 27, 29, 32, 36, 39, 42].map((st) => metric(st * 100)); // short tons
const roadStep = (limit) => 5 + STEPS.filter((s) => s <= limit).length;
const truckStep = (tonnes) => 6 + STEPS.filter((s) => s < Math.round(tonnes * 100)).length;

// ---- the bans ----
// list = { version, tiles: [tile ids], ways: { id: [[direction 1 forward / 0 backward, type, modes, exception, "value"], ...] } }
// semi = { tiles, ways, raise: { id: [new value, single-truck number of axles, exception, single-truck limit, old value, ...] } }: tractor-trailer limits.
//   ways as above. raise: a weight limit with one of the old values gets the new one; any other value stays as it is.
//   On a map built with today's rules nothing is raised; there it only gives buses the lower limit back.
// sourced = { tiles, ways, roads: where each comes from }: limits OpenStreetMap doesn't have, from official pages.
//   heights: { id: [old value, new value] }: a height tag that is known to be wrong. Only exactly that value is replaced, on that road only.
// 0.1.2 reads version, tiles and ways, and ignores the rest.
// A type 8 rule (only trips that end there, at some hours) replaces the type 6 one an older map has for the same hours.
/** The tile a point ("lat,lon") is in. */
const tileAt = (p, level) => { const [lat, lon] = p.split(',').map((v) => v / 1e6), size = [4, 1, 0.25][level]; return (Math.floor((lat + 90) / size) * (360 / size) + Math.floor((lon + 180) / size)) * 8 + level; };
const TYPES = { 1: 'height', 3: 'length', 4: 'weight', 9: 'axles' };
const name = (r) => `${TYPES[r.type] || 'rule ' + r.type} ${r.value} for modes ${r.modes}${r.except ? ' except deliveries' : ''}`;
/** The part of the list a map needs. all: built without truck-limits.lua. semi: built with its first version (0.1.2).
 *  sourced: built with today's, which reads everything OpenStreetMap has.
 *  strict: only add limits, raise none. Then no road is open that the full list closes; a tractor-trailer just stays off more bridges. */
function pick(list, parts, strict) {
  if (!list || !list.version || !Array.isArray(list.tiles) || !list.ways || !Object.keys(list.ways).length) throw new Error('The list of truck bans could not be read.');
  const use = [parts === 'all' && list, parts !== 'sourced' && list.semi, list.sourced].filter(Boolean), rules = new Map(), raise = new Map();
  for (const p of use) for (const [w, r] of Object.entries(p.ways || {})) rules.set(Number(w), (rules.get(Number(w)) || []).concat(r));
  for (const [w, [to, axles, except, single, ...from]] of Object.entries(!strict && list.semi && list.semi.raise || {})) {
    const up = { to: BigInt(to), axles, except, single: BigInt(single), from: new Set((parts === 'sourced' ? [] : from).map(BigInt)) }; raise.set(Number(w), up);
    const split = (r) => (r[1] === WEIGHT && r[2] & TRUCK && (up.from.has(BigInt(r[4])) || r[4] === to) ? [[r[0], WEIGHT, TRUCK, r[3], to], [r[0], WEIGHT, r[2] & ~TRUCK, r[3], single]].filter((x) => x[2]) : [r]);
    if (rules.has(Number(w))) rules.set(Number(w), rules.get(Number(w)).flatMap(split));
  }
  const heights = new Map(Object.entries(!strict && list.sourced && list.sourced.heights || {}).map(([w, v]) => [Number(w), v.map(BigInt)]));
  return { rules, raise, heights, tiles: [...new Set(use.concat(raise.size ? list.semi : []).flatMap((p) => p.tiles || []))] };
}
/** What has to be added to each tile. Keeps no tiles in memory: a whole country would not fit. */
function changes(fd, index, { rules, raise, heights, tiles }) {
  const changed = new Map(), closed = [], seen = new Set(), samples = [];
  const stats = { edges: 0, shortcuts: 0, kept: 0, left: [] };
  const open = (id) => { const e = index.at.get(id); if (!e) return null; const b = readTile(fd, e), t = parse(b); return { id, b, t, list: changed.get(id) || restrictions(b, t), dirty: false }; };
  const keep = (x) => { if (x.dirty) changed.set(x.id, x.list); };
  const add = (x, edge, type, modes, except, value) => {
    const same = x.list.filter((r) => r.edge === edge && r.modes === modes && r.value === value);
    if (same.some((r) => r.type === type && r.except === except)) return false;
    const old = type === DESTINATION && same.find((r) => r.type === TIMED_ALLOWED);
    if (old) old.type = DESTINATION; else x.list.push({ edge, type, modes, except, value });
    return x.dirty = true;
  };
  const seenOn = (x, n) => new Set(x.list.filter((r) => r.edge === n).map(name));
  const note = (x, n, before, ways, hop) => { if (stats.left.length < 5) stats.left.push(`${hop ? 'long hop over ' : ''}way ${ways.slice(0, 4).join(', ')}: ${x.list.filter((r) => r.edge === n).map(name).filter((r) => !before.has(r)).join(' and ') || 'the same limit twice'}`); };
  const lasts = (r) => r[1] === HEIGHT || r[1] === LENGTH || r[1] === WEIGHT || r[1] === AXLES;
  for (const id of tiles) {
    const x = open(id); if (!x) continue;
    for (let n = 0; n < x.t.edges; n++) {
      const e = x.t.edgeAt + n * EDGE; if (isShortcut(x.b, e)) continue;
      const i = infoAt(x.b, x.t, e), w = wayId(x.b, i), rule = rules.get(w), up = raise.get(w), tall = heights.get(w); if (!rule && !up && !tall) continue;
      seen.add(w);
      const f = isForward(x.b, e), mine = (rule || []).filter((r) => r[0] === (f ? 1 : 0)), before = seenOn(x, n);
      let any = false, raised = false; for (const r of mine) any = add(x, n, r[1], r[2], r[3], BigInt(r[4])) || any;
      if (up) {
        for (const r of x.list.filter((q) => q.edge === n && q.type === WEIGHT && q.modes & TRUCK)) {
          if (up.from.has(r.value) || r.value === up.to && r.modes !== TRUCK) {
            if (r.modes !== TRUCK) x.list.push(Object.assign({}, r, { modes: r.modes & ~TRUCK, value: up.single }));
            r.modes = TRUCK; r.value = up.to; any = x.dirty = true;
          }
          raised = raised || r.value === up.to;
        }
        if (raised) { any = add(x, n, AXLES, 8, up.except, BigInt(up.axles)) || any; mine.push([0, AXLES, 8, up.except, String(up.axles)]); }
      }
      let higher = false;
      if (tall) for (const r of x.list.filter((q) => q.edge === n && q.type === HEIGHT)) { if (r.value === tall[0]) { r.value = tall[1]; any = x.dirty = true; } higher = higher || r.value === tall[1]; }
      const lasting = mine.filter(lasts);
      if (!any && !((lasting.length || higher) && (id & 7) < 2)) continue;
      const s = shape(x.b, i, f);
      if (any) { stats.edges++; note(x, n, before, [w]); if (samples.length < 5) { const [lat, lon] = s[s.length >> 1].split(',').map((v) => v / 1e6); samples.push({ lat, lon, way: w }); } }
      if ((lasting.length || higher) && (id & 7) < 2) closed.push({ level: id & 7, from: s[0], to: s[s.length - 1], rules: lasting, way: w, raised, higher });
    }
    keep(x);
  }
  // Valhalla also stores long hops over several roads, with the lowest limit of them all. One that passes a closed road gets
  // the same limits. One that passes a raised road gets the lowest that is left on the roads under it.
  const starts = new Map(); for (const c of closed) { const k = c.level + ' ' + c.from; if (!starts.has(k)) starts.set(k, []); starts.get(k).push(c); }
  const over = (s, level) => {
    const low = new Map(), ways = new Set(); let raised = false, higher = false;
    s.forEach((p, k) => { for (const c of starts.get(level + ' ' + p) || []) if (s.indexOf(c.to, k + 1) > 0) { ways.add(c.way); raised = raised || c.raised; higher = higher || c.higher; for (const r of c.rules) { const q = r[1] + ' ' + r[2] + ' ' + r[3], o = low.get(q); if (!o || BigInt(r[4]) < BigInt(o[4])) low.set(q, r); } } });
    return { low: [...low.values()], raised, higher, ways };
  };
  // The roads under those hops, however far they reach: the tiles come from the hop's own points.
  const wanted = new Map(), under = new Map();
  // They are only on the two upper levels, and one can start far from the road it passes, so all those tiles are read.
  const upper = closed.length ? [...index.at.keys()].filter((id) => (id & 7) < 2) : [], raised = closed.some((c) => c.raised || c.higher);
  for (const id of raised ? upper : []) {
    const x = open(id); if (!x) continue;
    for (let n = 0; n < x.t.edges; n++) {
      const e = x.t.edgeAt + n * EDGE; if (!isShortcut(x.b, e)) continue;
      const s = shape(x.b, infoAt(x.b, x.t, e), isForward(x.b, e));
      const o = over(s, id & 7); if (o.raised || o.higher) for (const p of s) { const t = tileAt(p, id & 7); if (!wanted.has(t)) wanted.set(t, new Set()); wanted.get(t).add(p); }
    }
  }
  for (const [id, points] of wanted) {
    const x = open(id); if (!x) continue;
    const limits = new Map(); for (const r of x.list) if (r.type === WEIGHT || r.type === HEIGHT) { if (!limits.has(r.edge)) limits.set(r.edge, []); limits.get(r.edge).push(r); }
    for (let n = 0; n < x.t.edges; n++) {
      const e = x.t.edgeAt + n * EDGE; if (isShortcut(x.b, e)) continue;
      const s = shape(x.b, infoAt(x.b, x.t, e), isForward(x.b, e)), k = (id & 7) + ' ' + s[0]; if (!points.has(s[0])) continue;
      if (!under.has(k)) under.set(k, []); under.get(k).push({ s, limits: limits.get(n) || [] });
    }
  }
  /** Every weight and height limit on the roads under a hop. null when they don't add up to the whole hop: then its limit isn't raised. */
  const limitsUnder = (s, level) => {
    const out = [];
    for (let k = 0; k < s.length - 1;) {
      const roads = (under.get(level + ' ' + s[k]) || []).filter((r) => r.s.length > 1 && r.s.every((p, i) => p === s[k + i])); if (!roads.length) return null;
      for (const r of roads) out.push(...r.limits); k += Math.min(...roads.map((r) => r.s.length)) - 1;
    }
    return out;
  };
  for (const id of upper) {
    const x = open(id); if (!x) continue;
    for (let n = 0; n < x.t.edges; n++) {
      const e = x.t.edgeAt + n * EDGE; if (!isShortcut(x.b, e)) continue;
      const s = shape(x.b, infoAt(x.b, x.t, e), isForward(x.b, e)), o = over(s, id & 7); if (!o.ways.size) continue;
      const before = seenOn(x, n), all = o.raised || o.higher ? limitsUnder(s, id & 7) : null, done = (type) => all && (type === WEIGHT ? o.raised : type === HEIGHT && o.higher); let any = false;
      if ((o.raised || o.higher) && !all) stats.kept++;
      if (all) for (const type of [o.raised && WEIGHT, o.higher && HEIGHT].filter(Boolean)) {
        // Worked out again from the roads: for trucks and for the rest, the lowest, with and without an exception for deliveries.
        const low = new Map(); for (const r of all.filter((r) => r.type === type)) for (const modes of type === WEIGHT ? [r.modes & TRUCK, r.modes & ~TRUCK] : [r.modes]) { const k = modes + ' ' + r.except, q = low.get(k); if (modes && (!q || r.value < q.value)) low.set(k, { edge: n, type, modes, except: r.except, value: r.value }); }
        const now = [...low.values()].filter((r) => !r.except || !low.has(r.modes + ' 0') || low.get(r.modes + ' 0').value > r.value), had = x.list.filter((r) => r.edge === n && r.type === type), key = (l) => l.map(name).sort().join();
        if (key(now) !== key(had)) { x.list = x.list.filter((r) => !had.includes(r)).concat(now); any = x.dirty = true; }
      }
      for (const r of o.low) if (!done(r[1])) any = add(x, n, r[1], r[2], r[3], BigInt(r[4])) || any;
      if (any) { stats.shortcuts++; note(x, n, before, [...o.ways], true); }
    }
    keep(x);
  }
  stats.roads = seen.size; stats.samples = samples;
  return { changed, stats };
}
function tarHead(name, size) {
  const h = Buffer.alloc(BLOCK); h.write(name, 0, 'latin1'); h.write('0000644\0' + '0000000\0' + '0000000\0' + size.toString(8).padStart(11, '0') + '\0' + '00000000000\0' + '        ' + '0', 100, 'latin1'); h.write('ustar\x0000', 257, 'latin1');
  let sum = 0; for (const x of h) sum += x; h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 'latin1'); return h;
}
/**
 * Adds the bans. Throws, and leaves the map as it was, if anything is not as expected.
 * undoFile is written before the map file changes. room = free bytes on the disk.
 * Until beforeSwitch is called, a running Valhalla sees nothing of this and may keep answering. It must be stopped by the
 * time beforeSwitch returns.
 */
function apply(file, whole, undoFile, room, beforeSwitch, parts = 'all') {
  try { return write(file, pick(whole, parts), undoFile, room, beforeSwitch); } catch (e) {
    if (!e.left) throw e;
    // The full list doesn't settle on this map. Nothing points to the new tiles yet: start again with the part that only adds limits.
    if (fs.existsSync(undoFile)) undo(file, undoFile);
    try { return Object.assign(write(file, pick(whole, parts, true), undoFile, room, beforeSwitch), { strict: e.message }); } catch (x) { throw x.left ? new Error(`${e.message} Without the higher limits: ${x.message}`) : x; }
  }
}
function write(file, list, undoFile, room, beforeSwitch) {
  const fd = fs.openSync(file, 'r+');
  try {
    const index = readIndex(fd), length = fs.fstatSync(fd).size, { changed, stats } = changes(fd, index, list);
    if (!changed.size) return Object.assign(stats, { tiles: 0, bytes: 0, left: undefined }); // none of these roads is on this map
    let bytes = 0; for (const [id, l] of changed) bytes += index.at.get(id).size + l.length * RESTRICTION + 2 * BLOCK;
    if (room != null && bytes * 1.1 > room) throw new Error(`Not enough free disk space: ${Math.ceil(bytes * 1.1 / 1e6)} MB needed.`);
    fs.writeFileSync(undoFile + '.tmp', JSON.stringify({ length, index: index.raw.toString('base64') }), { flush: true }); fs.renameSync(undoFile + '.tmp', undoFile);
    let at = length; const entries = [];
    for (const [id, l] of changed) {
      const e = index.at.get(id), old = readTile(fd, e), b = rebuild(old, parse(old), l); parse(b);
      const pad = (BLOCK - b.length % BLOCK) % BLOCK, piece = Buffer.concat([tarHead('bans/' + id + '.gph', b.length), b, Buffer.alloc(pad)]);
      for (let p = 0; p < piece.length;) p += fs.writeSync(fd, piece, p, piece.length - p, at + p);
      entries.push([e.p, at + BLOCK, b.length]); at += piece.length;
    }
    fs.fsyncSync(fd);
    // Read it all back, through the new index: a second pass must find nothing left to add.
    const next = { raw: Buffer.from(index.raw), at: new Map(index.at) };
    for (const [p, offset, size] of entries) { next.raw.writeBigUInt64LE(BigInt(offset), p); next.raw.writeUInt32LE(size, p + 12); next.at.set(next.raw.readUInt32LE(p + 8), { p, offset, size }); }
    for (const [id, l] of changed) { const b = readTile(fd, next.at.get(id)), key = (r) => [r.edge, r.type, r.modes, r.except, r.value].join(); if (restrictions(b, parse(b)).map(key).sort().join(' ') !== l.map(key).sort().join(' ')) throw new Error(`Map tile ${id} was not stored as planned.`); }
    const again = changes(fd, next, list);
    if (again.changed.size) throw Object.assign(new Error(`Some truck bans were missing after adding them: ${again.stats.edges} roads and ${again.stats.shortcuts} long hops. ${again.stats.left.join('; ')}.`), { left: true });
    delete stats.left;
    if (beforeSwitch) beforeSwitch();
    // Each 16-byte entry points to a good tile before and after, so stopping between entries leaves a working map. Inside one
    // it doesn't: the undo file is still there then, and the app restores the map before Valhalla may open it.
    for (const [p] of entries) fs.writeSync(fd, next.raw, p, 16, BLOCK + p);
    fs.fsyncSync(fd);
    return Object.assign(stats, { tiles: changed.size, bytes: at - length });
  } finally { fs.closeSync(fd); }
}
/** Puts the map back exactly as it was before apply(). */
function undo(file, undoFile) {
  const was = JSON.parse(fs.readFileSync(undoFile, 'utf8')), raw = Buffer.from(was.index, 'base64');
  if (!(was.length > 0) || !raw.length || fs.statSync(file).size < was.length) throw new Error('The map file is shorter than it should be.');
  const fd = fs.openSync(file, 'r+');
  try { fs.writeSync(fd, raw, 0, raw.length, BLOCK); fs.fsyncSync(fd); fs.ftruncateSync(fd, was.length); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.rmSync(undoFile, { force: true });
}

module.exports = { readIndex, readTile, parse, restrictions, rebuild, shape, wayId, infoAt, isForward, isShortcut, pick, changes, tileAt, apply, undo, roadStep, truckStep, metric, EDGE };

// Its own program, so the app keeps answering meanwhile: node bans.js <map.tar> <list.json> <undo file> [undo | wait] [all | semi | sourced]
// wait: says "ready" when everything but the switch is done, and goes on after a line on its input (Valhalla is stopped then).
if (require.main === module) {
  const [file, listFile, undoFile, only, parts] = process.argv.slice(2);
  try {
    // An undo file means bans were added before (or that was cut short): start again from the original map.
    if (fs.existsSync(undoFile)) undo(file, undoFile);
    if (only === 'undo') { console.log('{}'); process.exit(0); }
    const wait = () => { fs.writeSync(1, 'ready\n'); if (!fs.readSync(0, Buffer.alloc(16), 0, 16, null)) throw new Error('Stopped.'); };
    const d = fs.statfsSync(require('path').dirname(file)), list = JSON.parse(fs.readFileSync(listFile, 'utf8'));
    try { console.log(JSON.stringify(apply(file, list, undoFile, d.bavail * d.bsize, only === 'wait' ? wait : null, parts))); } catch (e) { if (fs.existsSync(undoFile)) undo(file, undoFile); throw e; }
  } catch (e) { console.error(e.message); process.exit(1); }
}
