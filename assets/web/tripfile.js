/* Shared trip files (.gasket, owner 0.0.626: the shared text block was huge and unusable).
 * A .gasket file is an ordinary zip (deflate where the browser has CompressionStream, else stored) holding:
 *   manifest.json  {format: 'gasket-trip', version: 1, app, created, title, stops}
 *   trip.json      the same trip the text block carries (stops, avoid, route choice): no keys, tokens or settings
 *   summary.txt    the readable summary (fuel stops, cost), for anyone opening the zip by hand
 * make(trip, summary, meta) -> Promise<Uint8Array>; read(bytes) -> Promise<{manifest, trip, summary}> (throws a readable
 * Error for anything else). Pure: runs in the page and in Node (tests). */
(function initTripFile(root) {
  'use strict';
  var EXT = '.gasket', MIME = 'application/vnd.gasket.trip', FORMAT = 'gasket-trip', VERSION = 1;
  var MAX_BYTES = 5 * 1024 * 1024, MAX_ENTRIES = 16;
  // never in a shared file, whatever a stop or route option carries
  // (field names only: a stop's own "key" or a place's phone number stay)
  var PRIVATE = /token|secret|passw|api_?key|herekey|cookie|authorization|credential/i;

  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { return new TextEncoder().encode(s); }
  function text(b) { return new TextDecoder('utf-8', { fatal: false }).decode(b); }
  function canStream() { return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function'; }
  async function pipe(bytes, stream) {
    var out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await out.arrayBuffer());
  }
  async function deflate(b) { try { return canStream() ? await pipe(b, new CompressionStream('deflate-raw')) : null; } catch (e) { return null; } }
  async function inflate(b) {
    if (!canStream()) throw Error('This version of Android can\'t unpack the trip file.');
    try { return await pipe(b, new DecompressionStream('deflate-raw')); } catch (e) { throw Error('The trip file is damaged.'); }
  }

  /** A copy without private-looking fields, functions or undefined values (JSON round trip). */
  function clean(v) {
    return JSON.parse(JSON.stringify(v, function (k, x) { return k && PRIVATE.test(k) ? undefined : x; }) || 'null');
  }

  function dosTime(d) { return ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF; }
  function dosDate(d) { return (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF; }

  /** Zip [{name, data: Uint8Array}] (deflated when smaller). */
  async function zip(files, when) {
    var d = when || new Date(), parts = [], central = [], offset = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i], name = utf8(f.name), raw = f.data, packed = await deflate(raw), method = packed && packed.length < raw.length ? 8 : 0, body = method ? packed : raw, crc = crc32(raw);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, method, true);
      h.setUint16(10, dosTime(d), true); h.setUint16(12, dosDate(d), true); h.setUint32(14, crc, true);
      h.setUint32(18, body.length, true); h.setUint32(22, raw.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, method, true);
      c.setUint16(12, dosTime(d), true); c.setUint16(14, dosDate(d), true); c.setUint32(16, crc, true); c.setUint32(20, body.length, true);
      c.setUint32(24, raw.length, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
      parts.push(new Uint8Array(h.buffer), name, body); central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + body.length;
    }
    var size = central.reduce(function (n, b) { return n + b.length; }, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, offset, true);
    var all = parts.concat(central, [new Uint8Array(e.buffer)]), out = new Uint8Array(offset + size + 22), at = 0;
    all.forEach(function (b) { out.set(b, at); at += b.length; });
    return out;
  }

  /** Unzip into {name: Uint8Array}; refuses anything that isn't a small, plain zip. */
  async function unzip(b) {
    if (!(b instanceof Uint8Array)) b = new Uint8Array(b);
    if (b.length < 22 || b[0] !== 0x50 || b[1] !== 0x4b) throw Error('That file isn\'t a Gasket trip.');
    if (b.length > MAX_BYTES) throw Error('That file is too large for a Gasket trip.');
    var v = new DataView(b.buffer, b.byteOffset, b.byteLength), end = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw Error('The trip file is damaged.');
    var count = v.getUint16(end + 10, true), at = v.getUint32(end + 16, true), out = {}, total = 0;
    if (count > MAX_ENTRIES) throw Error('That file isn\'t a Gasket trip.');
    for (var k = 0; k < count; k++) {
      if (at + 46 > b.length || v.getUint32(at, true) !== 0x02014b50) throw Error('The trip file is damaged.');
      var method = v.getUint16(at + 10, true), crc = v.getUint32(at + 16, true), csize = v.getUint32(at + 20, true), usize = v.getUint32(at + 24, true);
      var nlen = v.getUint16(at + 28, true), xlen = v.getUint16(at + 30, true), clen = v.getUint16(at + 32, true), local = v.getUint32(at + 42, true);
      var name = text(b.subarray(at + 46, at + 46 + nlen));
      at += 46 + nlen + xlen + clen;
      total += usize; if (total > MAX_BYTES) throw Error('That file is too large for a Gasket trip.');
      if (local + 30 > b.length || v.getUint32(local, true) !== 0x04034b50) throw Error('The trip file is damaged.');
      var start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), body = b.subarray(start, start + csize);
      if (body.length !== csize) throw Error('The trip file is damaged.');
      var data = method === 0 ? body : method === 8 ? await inflate(body) : null;
      if (!data) throw Error('The trip file uses a packing Gasket can\'t read.');
      if (data.length !== usize || crc32(data) !== crc) throw Error('The trip file is damaged.');
      out[name] = data;
    }
    return out;
  }

  /** The .gasket file for a trip. trip = the shared-trip object (stops, avoid, …); summary = readable text. */
  async function make(trip, summary, meta) {
    meta = meta || {};
    var t = clean(trip), stops = t && t.stops || [];
    if (stops.length < 2) throw Error('A trip needs at least two stops to share.');
    var manifest = { format: FORMAT, version: VERSION, app: String(meta.app || ''), created: (meta.created || new Date()).toISOString(), title: String(meta.title || ''), stops: stops.length };
    return zip([
      { name: 'manifest.json', data: utf8(JSON.stringify(manifest)) },
      { name: 'trip.json', data: utf8(JSON.stringify(t)) },
      { name: 'summary.txt', data: utf8(String(summary || '')) }
    ], meta.created);
  }

  /** Reads a .gasket file: {manifest, trip, summary}. A newer format version or a file without a trip is refused. */
  async function read(bytes) {
    var files = await unzip(bytes), m, t;
    try { m = JSON.parse(text(files['manifest.json'])); } catch (e) { throw Error('That file isn\'t a Gasket trip.'); }
    if (!m || m.format !== FORMAT) throw Error('That file isn\'t a Gasket trip.');
    if (!(m.version >= 1) || m.version > VERSION) throw Error('This trip was shared from a newer Gasket. Update Gasket to open it.');
    try { t = clean(JSON.parse(text(files['trip.json']))); } catch (e) { throw Error('The trip file is damaged.'); }
    if (!t || !Array.isArray(t.stops) || t.stops.length < 2) throw Error('The trip file has no route in it.');
    return { manifest: m, trip: t, summary: files['summary.txt'] ? text(files['summary.txt']) : '' };
  }

  /** A file name for the share sheet: "Gasket trip - Little Rock to Dallas.gasket". */
  function fileName(from, to) {
    var part = function (s) { return String(s || '').replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); };
    var a = part(from), b = part(to);
    return 'Gasket trip' + (a && b ? ' - ' + a + ' to ' + b : '') + EXT;
  }
  function toBase64(b) { var s = '', CH = 0x8000; for (var i = 0; i < b.length; i += CH) s += String.fromCharCode.apply(null, b.subarray(i, i + CH)); return btoa(s); }
  function fromBase64(s) { var bin = atob(String(s || '')), out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }

  var api = { EXT: EXT, MIME: MIME, FORMAT: FORMAT, VERSION: VERSION, MAX_BYTES: MAX_BYTES, make: make, read: read, zip: zip, unzip: unzip, clean: clean, crc32: crc32, fileName: fileName, toBase64: toBase64, fromBase64: fromBase64 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TripFile = api;
})(typeof window !== 'undefined' ? window : globalThis);
