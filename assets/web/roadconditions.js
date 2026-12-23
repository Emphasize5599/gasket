/* Hills and wind along a route, for loadfuel.js. The network comes in as io, so it runs in Node too.
 *   io.bytes(url)   -> Promise of a PNG's bytes (Uint8Array or ArrayBuffer)     Terrain Tiles
 *   io.weather(url) -> Promise {body}: Gasket's own wxGet / WeatherNet.get, so its limits, sharing and cooldowns apply
 *   io.get(key), io.put(key, value): optional storage; io.inflate(bytes): optional, else DecompressionStream
 * Only tile numbers and rounded route points are sent. A height or forecast that can't be had is marked known: false,
 * never filled in. Method and measurements: docs/LOAD_FUEL.md. */
(function (root) {
  'use strict';
  var C = {
    ZOOM: { v: 12, grade: 'B', src: 'ROUTE_ELEVATION.md: 13 and 14 no better, 11 worse at a gorge', wrong: 'Higher = more data, not better hills.' },
    STEP_M: { v: 50, grade: 'B', src: 'spacing used in that test', wrong: 'Tiles are about 30 m a pixel, so finer adds nothing.' },
    // Google's routes don't say what kind of road it is: guessed from its free-flow speed, only to limit impossible grades
    CLASS_MPH: { v: [[62, 'motorway'], [52, 'trunk'], [42, 'primary'], [32, 'secondary'], [0, 'tertiary']], grade: 'X', src: 'ours', wrong: 'Too fast a class flattens a real steep hill; too slow leaves a bridge or cut in.' },
    WIND_EVERY_MI: { v: 20, grade: 'X', src: 'the same spots as Gasket’s route weather (RouteWx.roadPoints, GAP_MI in routewx.js); this number only documents it', wrong: 'Local gusts and gaps between hills are missed either way.' },
    BEARING_MI: { v: 0.5, grade: 'X', src: 'ours: the road’s direction is taken over this distance', wrong: 'Small.' },
    TILES_AT_ONCE: { v: 6, grade: 'X', src: 'ours', wrong: 'Speed only.' }
  };
  var TILE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/', MI = 1609.344, HOUR = 3600e3;
  var CREDIT = 'Terrain Tiles (Mapzen, AWS Open Data). United States 3DEP and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.';
  function mod(name, file) { return root[name] || (typeof module !== 'undefined' && module.exports ? require(file) : null); }
  async function inflate(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); }
  /** Terrarium PNG -> {size, h: Float32Array meters}. Read directly: a canvas may shift the colors, and here a color is a height. */
  async function decode(input, unzip) {
    var b = input instanceof Uint8Array ? input : new Uint8Array(input), d = new DataView(b.buffer, b.byteOffset, b.length), at = 8, w = 0, ht = 0, ch = 0, parts = [], n = 0;
    if (b.length < 57 || d.getUint32(0) !== 0x89504e47) throw Error('Not a PNG');
    while (at + 8 <= b.length) { var len = d.getUint32(at), type = d.getUint32(at + 4); if (at + 12 + len > b.length) throw Error('PNG cut short');
      if (type === 0x49484452) { w = d.getUint32(at + 8); ht = d.getUint32(at + 12); ch = b[at + 17] === 2 ? 3 : b[at + 17] === 6 ? 4 : 0; if (b[at + 16] !== 8 || !ch || b[at + 20] || w !== ht || !w || w > 1024) throw Error('Unexpected tile format'); }
      else if (type === 0x49444154) { parts.push(b.subarray(at + 8, at + 8 + len)); n += len; } at += 12 + len; }
    var z = new Uint8Array(n), o = 0; parts.forEach(function (p) { z.set(p, o); o += p.length; });
    var r = await (unzip || inflate)(z), row = w * ch, prev = new Uint8Array(row), cur = new Uint8Array(row), h = new Float32Array(w * w); if (r.length < (row + 1) * w) throw Error('PNG cut short');
    for (var y = 0; y < w; y++) { var f = r[y * (row + 1)], q = y * (row + 1) + 1;
      for (var x = 0; x < row; x++) { var a = x >= ch ? cur[x - ch] : 0, u = prev[x], c = x >= ch ? prev[x - ch] : 0, add = 0;
        if (f === 1) add = a; else if (f === 2) add = u; else if (f === 3) add = (a + u) >> 1; else if (f === 4) { var e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
        cur[x] = r[q + x] + add; }
      for (x = 0; x < w; x++) h[y * w + x] = cur[x * ch] * 256 + cur[x * ch + 1] + cur[x * ch + 2] / 256 - 32768;
      var s = prev; prev = cur; cur = s; }
    return { size: w, h: h };
  }
  /** Points every `every` miles along model.pts, in one pass. */
  function walk(model, every) { var P = model.pts, K = model.cum, L = model.totalMi, n = Math.max(2, Math.ceil(L / every)), j = 1, out = []; for (var i = 0; i <= n; i++) { var d = L * i / n; while (j < K.length - 1 && K[j] < d) j++; var t = K[j] > K[j - 1] ? Math.max(0, Math.min(1, (d - K[j - 1]) / (K[j] - K[j - 1]))) : 0; out.push({ mi: d, lat: P[j - 1].lat + (P[j].lat - P[j - 1].lat) * t, lng: P[j - 1].lng + (P[j].lng - P[j - 1].lng) * t }); } return out; }
  function hash(pts) { var a = 2166136261, b = 5381; pts.forEach(function (p) { [Math.round(p.lat * 1e5), Math.round(p.lng * 1e5)].forEach(function (v) { a = Math.imul(a ^ v, 16777619); b = Math.imul(b, 33) ^ v; }); }); return pts.length + '-' + (a >>> 0).toString(36) + (b >>> 0).toString(36); }
  /** Days of forecast to ask for, to reach `until`. */
  function days(until, now) { var need = Math.ceil((until - now) / 864e5) + 1; return need <= 3 ? 3 : need <= 7 ? 7 : 16; }
  function create(io) {
    var heights = new Map();
    async function pool(list, n, f) { var i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async function () { while (i < list.length) await f(list[i++]); })); }
    async function sample(model, valid) {
      var pts = walk(model, C.STEP_M.v / MI), n = Math.pow(2, C.ZOOM.v), H = new Array(pts.length).fill(null), need = new Map(), stats = { tiles: 0, failed: 0, bytes: 0 };
      // Each corner a point needs is read from its own tile, so a tile can be let go as soon as it is read.
      var acc = new Float64Array(pts.length), got = new Uint8Array(pts.length), S = 256;
      pts.forEach(function (p, i) { var r = p.lat * Math.PI / 180, x = (p.lng + 180) / 360 * n * S - 0.5, y = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n * S - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
        [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function (c) { var X = x0 + c[0], Y = y0 + c[1], key = C.ZOOM.v + '/' + ((Math.floor(X / S) % n + n) % n) + '/' + Math.floor(Y / S), l = need.get(key); if (!l) need.set(key, l = []); l.push(i, ((X % S) + S) % S, ((Y % S) + S) % S, (c[0] ? fx : 1 - fx) * (c[1] ? fy : 1 - fy)); }); });
      await pool(Array.from(need.keys()), C.TILES_AT_ONCE.v, async function (key) {
        if (valid && !valid()) throw Error('Road conditions cancelled');
        var l = need.get(key), t = null; for (var again = 0; again < 2 && !t; again++) try { var b = await io.bytes(TILE + key + '.png'); stats.bytes += b.byteLength; t = await decode(b, io.inflate); if (t.size !== S) throw Error('Unexpected tile size'); } catch (e) { t = null; stats.error = String(e && e.message || e); }
        stats.tiles++; if (!t) { stats.failed++; return; }
        for (var i = 0; i < l.length; i += 4) { acc[l[i]] += t.h[l[i + 2] * S + l[i + 1]] * l[i + 3]; got[l[i]]++; }
      });
      if (valid && !valid()) throw Error('Road conditions cancelled');
      for (var i = 0; i < pts.length; i++) if (got[i] === 4 && acc[i] > -500 && acc[i] < 9000) H[i] = Math.round(acc[i] * 10) / 10;
      return { H: H, stats: stats };
    }
    /** Hills of a trip model. o.heights: meters at even steps along it, when the router gave them (no tiles are read then). {rows: [{from, to, grade, elevFt, known}], climbFt, dropFt, maxUp, maxDown, unknownMi, stats, credit}. */
    async function elevation(model, o) {
      o = o || {}; var D = mod('TruckDrive', './truckdrive.js'), key = 'route-heights-v1|' + hash(model.pts) + (o.heights ? '|given' : ''), run = heights.get(key), shared = !!run, lengthM = model.totalMi * MI;
      if (!run) { run = (async function () { if (o.heights) return { H: o.heights, stats: { tiles: 0, failed: 0, bytes: 0, saved: true } }; var saved = io.get && await io.get(key); return saved && saved.H ? { H: saved.H, stats: { tiles: 0, failed: 0, bytes: 0, saved: true } } : sample(model, o.valid); })(); run.then(function (r) { if (r.stats.failed) heights.delete(key); else if (io.put && !r.stats.saved) io.put(key, { H: r.H }); }, function () { heights.delete(key); }); }
      heights.set(key, run); while (heights.size > 24) heights.delete(heights.keys().next().value);
      var got; try { got = await run; } catch (e) { if (shared && (!o.valid || o.valid())) return elevation(model, o); throw e; }   // someone else's cancelled read isn't this one's
      var H = got.H, every = lengthM / (H.length - 1), pieces = o.pieces || model.segs.map(function (s) { return { from: s.from * MI, to: s.to * MI, use: 'road', cls: C.CLASS_MPH.v.find(function (c) { return (s.freeMph || s.mph || 55) >= c[0]; })[1] }; });
      var h = H.some(function (x) { return x != null; }) && D.hills(H, every, lengthM, pieces); if (!h) return { rows: [{ from: 0, to: model.totalMi, grade: 0, elevFt: 0, known: false }], climbFt: null, dropFt: null, maxUp: null, maxDown: null, unknownMi: model.totalMi, stats: got.stats, credit: CREDIT };
      var rows = [], unknown = 0, P = h.points; for (var i = 1; i < P.length; i++) { var a = P[i - 1], b = P[i], from = i === 1 ? 0 : a.mi, to = i === P.length - 1 ? model.totalMi : b.mi, ok = true; for (var j = Math.floor(from * MI / every); j <= Math.min(H.length - 1, Math.ceil(to * MI / every)); j++) if (H[j] == null) { ok = false; break; } if (!ok) unknown += to - from; rows.push({ from: from, to: to, grade: ok ? (a.grade + b.grade) / 2 : 0, elevFt: (a.ft + b.ft) / 2, known: ok }); }
      return { rows: rows, climbFt: h.climbFt, dropFt: h.dropFt, maxUp: h.maxUp, maxDown: h.maxDown, fixedMi: h.fixedMi, rawMax: h.rawMax, unknownMi: unknown, stats: got.stats, credit: CREDIT };
    }
    /** Hourly forecasts beside the route, fetched once; wind() then places them for any departure. o: {until (ms), valid}. */
    async function forecast(model, o) {
      o = o || {}; var W = mod('RouteWx', './routewx.js'), now = io.now ? io.now() : Date.now(), pts = W.roadPoints(model).map(function (p) { return { mi: p.mi, lat: p.lat, lng: p.lng, hours: null }; }), span = days(o.until || now + model.durationSec * 1000, now), errors = 0;
      for (var g = 0; g < pts.length; g += 50) {
        if (o.valid && !o.valid()) throw Error('Road conditions cancelled'); var part = pts.slice(g, g + 50), r = null;
        try { r = await io.weather('https://api.open-meteo.com/v1/forecast?latitude=' + part.map(function (p) { return p.lat.toFixed(2); }).join(',') + '&longitude=' + part.map(function (p) { return p.lng.toFixed(2); }).join(',') + '&hourly=temperature_2m,wind_speed_10m,wind_direction_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=GMT&forecast_days=' + span); if (!r || !r.body || r.partialError) errors++;
          var body = typeof r.body === 'string' ? JSON.parse(r.body) : r.body; (Array.isArray(body) ? body : [body]).forEach(function (x, i) { var h = x && x.hourly; if (h && h.time && h.wind_speed_10m && h.wind_direction_10m && part[i]) part[i].hours = { t0: Date.parse(h.time[0] + 'Z'), n: h.time.length, s: h.wind_speed_10m, d: h.wind_direction_10m, t: h.temperature_2m || [] }; });
        } catch (e) { errors++; }
      }
      return { points: pts, at: now, errors: errors, days: span };
    }
    return { elevation: elevation, forecast: forecast, wind: wind };
  }
  function at(p, ms) { var h = p && p.hours, i = h ? Math.floor((ms - h.t0) / HOUR) : -1; if (!h || i < 0 || i >= h.n || h.s[i] == null || h.d[i] == null) return null; var a = h.d[i] * Math.PI / 180; return { n: h.s[i] * Math.cos(a), e: h.s[i] * Math.sin(a), t: h.t[i] == null ? null : h.t[i] }; }
  /**
   * Wind against the road for one departure. o: {depart (ms), stops: [{mi, min}]}. -> {rows: [{from, to, headMph, crossMph, tempF,
   * known}], unknownMi, farMi: how much of that is past the end of the forecast}. Pure and quick: window planning calls it for each departure with one forecast.
   */
  function wind(model, fc, o) {
    o = o || {}; var P = fc && fc.points || [], pts = walk(model, C.BEARING_MI.v), rows = [], unknown = 0, far = 0, stops = (o.stops || []).slice().sort(function (a, b) { return a.mi - b.mi; }), wait = 0, si = 0, j = 0;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], mid = (a.mi + b.mi) / 2; while (si < stops.length && stops[si].mi < mid) wait += (stops[si++].min || 0) * 60e3; while (j < P.length - 2 && P[j + 1].mi < mid) j++;
      var ms = o.depart + model.timeTo(mid) * 1000 + wait, x = at(P[j], ms), y = at(P[j + 1], ms), u = P[j + 1] && x && y ? Math.max(0, Math.min(1, (mid - P[j].mi) / (P[j + 1].mi - P[j].mi))) : x ? 0 : 1, one = x || y, row = { from: a.mi, to: b.mi, headMph: 0, crossMph: 0, tempF: null, known: false };
      if (one) {
        if (x && y) one = { n: x.n + (y.n - x.n) * u, e: x.e + (y.e - x.e) * u, t: x.t == null || y.t == null ? x.t == null ? y.t : x.t : x.t + (y.t - x.t) * u };
        var dn = b.lat - a.lat, de = (b.lng - a.lng) * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180), l = Math.sqrt(dn * dn + de * de) || 1; dn /= l; de /= l;
        // Forecast direction is where the wind comes from, so driving toward it is a headwind.
        row = { from: a.mi, to: b.mi, headMph: one.n * dn + one.e * de, crossMph: Math.abs(one.n * de - one.e * dn), tempF: one.t, known: true };
      } else { unknown += b.mi - a.mi; if (past(P[j], ms) || past(P[j + 1], ms)) far += b.mi - a.mi; }
      rows.push(row);
    }
    return { rows: rows, unknownMi: unknown, farMi: far };
  }
  function past(p, ms) { var h = p && p.hours; return !!h && ms >= h.t0 + h.n * HOUR; }
  var api = { create: create, wind: wind, decode: decode, walk: walk, hash: hash, days: days, CONSTANTS: C, CREDIT: CREDIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RoadConditions = api;
})(typeof window === 'undefined' ? globalThis : window);
