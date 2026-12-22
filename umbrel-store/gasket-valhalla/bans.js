'use strict';
// Adds truck bans to an installed map without building it again.
// A map is one tar file: index.bin (which tile sits where), then the tiles. Valhalla 3.9 finds tiles only through the index.
// So changed copies of the few affected tiles go at the end of the file and the index points to them. The original tiles
// stay where they were: undoing it means putting the index back and cutting the file to its old length.
const fs = require('fs');

const HEADER = 272, NODE = 32, TRANSITION = 8, EDGE = 48, EXT = 8, RESTRICTION = 16, BLOCK = 512;
const LENGTH = 3, WEIGHT = 4, TIMED_ALLOWED = 6, DESTINATION = 8;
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

// ---- the bans ----
// list = { version, tiles: [tile ids], ways: { id: [[direction 1 forward / 0 backward, type, modes, exception, "value"], ...] } }
// A type 8 rule (only trips that end there, at some hours) replaces the type 6 one an older map has for the same hours.
const neighbours = (id) => {
  const level = id & 7, tile = id >>> 3, size = [4, 1, 0.25][level], cols = 360 / size, rows = 180 / size, c = tile % cols, r = Math.floor(tile / cols), out = [];
  for (let y = r - 1; y <= r + 1; y++) for (let x = c - 1; x <= c + 1; x++) if (y >= 0 && y < rows) out.push((y * cols + (x + cols) % cols) * 8 + level);
  return out;
};
function changes(fd, index, list) {
  const rules = new Map(Object.entries(list.ways).map(([k, v]) => [Number(k), v])), changed = new Map(), closed = [];
  const stats = { tilesRead: 0, edges: 0, shortcuts: 0 };
  const open = (id) => { const e = index.at.get(id); if (!e) return null; stats.tilesRead++; const b = readTile(fd, e), t = parse(b); return { id, b, t, list: restrictions(b, t), dirty: false }; };
  const add = (x, edge, type, modes, except, value) => {
    const same = x.list.filter((r) => r.edge === edge && r.modes === modes && r.value === value);
    if (same.some((r) => r.type === type && r.except === except)) return false;
    const old = type === DESTINATION && same.find((r) => r.type === TIMED_ALLOWED);
    if (old) old.type = DESTINATION; else x.list.push({ edge, type, modes, except, value });
    return x.dirty = true;
  };
  for (const id of list.tiles) {
    const x = open(id); if (!x) continue;
    for (let n = 0; n < x.t.edges; n++) {
      const e = x.t.edgeAt + n * EDGE; if (isShortcut(x.b, e)) continue;
      const i = infoAt(x.b, x.t, e), rule = rules.get(wayId(x.b, i)); if (!rule) continue;
      const f = isForward(x.b, e), mine = rule.filter((r) => r[0] === (f ? 1 : 0)); if (!mine.length) continue;
      let any = false; for (const r of mine) any = add(x, n, r[1], r[2], r[3], BigInt(r[4])) || any;
      if (any) stats.edges++;
      const lasting = mine.filter((r) => r[1] === LENGTH || r[1] === WEIGHT);
      if (lasting.length && (id & 7) < 2) { const s = shape(x.b, i, f); closed.push({ level: id & 7, from: s[0], to: s[s.length - 1], rules: lasting, id }); }
    }
    if (x.dirty) changed.set(id, x);
  }
  // Valhalla also stores long hops over several roads. Any that passes a closed road gets the same limits.
  const starts = new Map(); for (const c of closed) { const k = c.level + ' ' + c.from; if (!starts.has(k)) starts.set(k, []); starts.get(k).push(c); }
  for (const id of new Set(closed.flatMap((c) => neighbours(c.id)))) {
    const x = changed.get(id) || open(id); if (!x) continue;
    for (let n = 0; n < x.t.edges; n++) {
      const e = x.t.edgeAt + n * EDGE; if (!isShortcut(x.b, e)) continue;
      const s = shape(x.b, infoAt(x.b, x.t, e), isForward(x.b, e)), low = new Map();
      s.forEach((p, k) => { for (const c of starts.get((id & 7) + ' ' + p) || []) if (s.indexOf(c.to, k + 1) > 0) for (const r of c.rules) { const o = low.get(r[1]); if (!o || BigInt(r[4]) < BigInt(o[4])) low.set(r[1], r); } });
      let any = false; for (const r of low.values()) any = add(x, n, r[1], r[2], r[3], BigInt(r[4])) || any;
      if (any) stats.shortcuts++;
    }
    if (x.dirty) changed.set(id, x);
  }
  return { changed, stats };
}
function tarHead(name, size) {
  const h = Buffer.alloc(BLOCK); h.write(name, 0, 'latin1'); h.write('0000644\0' + '0000000\0' + '0000000\0' + size.toString(8).padStart(11, '0') + '\0' + '00000000000\0' + '        ' + '0', 100, 'latin1'); h.write('ustar\x0000', 257, 'latin1');
  let sum = 0; for (const x of h) sum += x; h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 'latin1'); return h;
}
/** Adds the bans. `save(undo)` must store the undo data safely before anything in the map file changes. */
function apply(file, list, save) {
  const fd = fs.openSync(file, 'r+');
  try {
    const index = readIndex(fd), length = fs.fstatSync(fd).size, { changed, stats } = changes(fd, index, list);
    save({ length, index: index.raw.toString('base64') });
    let at = length; const entries = [];
    for (const [id, x] of changed) {
      const b = rebuild(x.b, x.t, x.list); parse(b);
      const pad = (BLOCK - b.length % BLOCK) % BLOCK, piece = Buffer.concat([tarHead('bans/' + id + '.gph', b.length), b, Buffer.alloc(pad)]);
      fs.writeSync(fd, piece, 0, piece.length, at); entries.push([index.at.get(id).p, at + BLOCK, b.length]); at += piece.length;
    }
    fs.fsyncSync(fd);
    // Each 16-byte entry points to a good tile before and after, so a power cut in the middle still leaves a working map.
    for (const [p, offset, size] of entries) { const e = Buffer.alloc(16); e.writeBigUInt64LE(BigInt(offset)); index.raw.copy(e, 8, p + 8, p + 12); e.writeUInt32LE(size, 12); fs.writeSync(fd, e, 0, 16, BLOCK + p); }
    fs.fsyncSync(fd);
    return Object.assign(stats, { tiles: changed.size, bytes: at - length });
  } finally { fs.closeSync(fd); }
}
function undo(file, was) {
  const fd = fs.openSync(file, 'r+');
  try { const raw = Buffer.from(was.index, 'base64'); fs.writeSync(fd, raw, 0, raw.length, BLOCK); fs.fsyncSync(fd); fs.ftruncateSync(fd, was.length); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
module.exports = { readIndex, readTile, parse, restrictions, rebuild, shape, wayId, infoAt, isForward, isShortcut, changes, apply, undo, EDGE };
