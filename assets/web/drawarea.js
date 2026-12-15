/* Draw an area on the map to search (owner, 0.0.581): a hand-drawn line that may not cross itself, snapped shut
 * into a polygon when it comes back near its start. Every search cell the polygon touches is searched whole, even
 * when the line only clips a corner of it. Pure geometry: points are {x, y} in screen pixels while drawing and
 * {lat, lng} for cells. */
(function (root) {
  'use strict';
  var MIN_STEP = 6, SNAP = 28;

  // Sign of the turn a→b→c. Collinear within a tolerance relative to the lengths (sin of the angle < 1e-9): points of a
  // straight stroke turned into degrees aren't exactly collinear, and an absolute tolerance made them "cross".
  function orient(a, b, c) {
    var v = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x), m = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - a.x, c.y - a.y);
    return Math.abs(v) <= 1e-9 * m ? 0 : v > 0 ? 1 : -1;
  }
  function onSeg(a, b, p) { return Math.min(a.x, b.x) - 1e-9 <= p.x && p.x <= Math.max(a.x, b.x) + 1e-9 && Math.min(a.y, b.y) - 1e-9 <= p.y && p.y <= Math.max(a.y, b.y) + 1e-9; }
  // Segments p1-p2 and q1-q2 meet (crossing or touching, collinear overlaps included).
  function meet(p1, p2, q1, q2) {
    var o1 = orient(p1, p2, q1), o2 = orient(p1, p2, q2), o3 = orient(q1, q2, p1), o4 = orient(q1, q2, p2);
    if (o1 !== o2 && o3 !== o4) return true;
    return (o1 === 0 && onSeg(p1, p2, q1)) || (o2 === 0 && onSeg(p1, p2, q2)) || (o3 === 0 && onSeg(q1, q2, p1)) || (o4 === 0 && onSeg(q1, q2, p2));
  }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  // Would a segment from the line's last point to p meet the line anywhere but where it joins? closing = p is the
  // line's first point (the snap), so the first segment's shared start doesn't count either.
  function crosses(pts, p, closing) {
    var n = pts.length; if (n < 2) return false;
    var last = pts[n - 1];
    for (var i = 0; i < n - 2; i++) {
      if (closing && i === 0) continue;
      if (meet(pts[i], pts[i + 1], last, p)) return true;
    }
    return false;
  }
  // The line has come back to its start: within SNAP px of it, after having gone at least 2 × SNAP away.
  function closes(pts, p, snap) {
    snap = snap || SNAP;
    if (pts.length < 3 || dist(p, pts[0]) > snap) return false;
    return pts.some(function (q) { return dist(q, pts[0]) > snap * 2; });
  }
  // Add a pointer position to a line being drawn. Returns 'skip' (too close to the last point), 'cross' (refused:
  // the line would cross itself), 'closed' (snapped shut: the start is not repeated) or 'added'.
  function step(pts, p, opts) {
    opts = opts || {};
    if (pts.length && dist(pts[pts.length - 1], p) < (opts.minStep || MIN_STEP)) return 'skip';
    if (closes(pts, p, opts.snap)) return crosses(pts, pts[0], true) ? 'cross' : 'closed';
    if (crosses(pts, p, false)) return 'cross';
    pts.push({ x: p.x, y: p.y });
    return 'added';
  }
  // A closed polygon that never crosses itself (checked again on the finished shape).
  function simple(poly) {
    var n = poly.length; if (n < 3) return false;
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (meet(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return false;
    }
    return true;
  }

  function xy(p) { return { x: +p.lng, y: +p.lat }; }
  function inside(poly, p) {
    var c = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var a = poly[i], b = poly[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  }
  // Does the polygon reach into the cell [south, west, north, east] at all (edge through it, a corner of either
  // inside the other)? Touching = searched whole.
  function touches(poly, b) {
    var s = b[0], w = b[1], n = b[2], e = b[3];
    if (poly.some(function (p) { return p.x >= w && p.x <= e && p.y >= s && p.y <= n; })) return true;
    var corners = [{ x: w, y: s }, { x: e, y: s }, { x: e, y: n }, { x: w, y: n }];
    if (corners.some(function (c) { return inside(poly, c); })) return true;
    for (var i = 0; i < poly.length; i++) {
      var a = poly[i], z = poly[(i + 1) % poly.length];
      for (var k = 0; k < 4; k++) if (meet(a, z, corners[k], corners[(k + 1) % 4])) return true;
    }
    return false;
  }
  // The search cells (StationStore grid) a polygon of {lat, lng} touches.
  function cellsFor(latlngs, Grid) {
    if (!Array.isArray(latlngs) || latlngs.length < 3) throw Error('Draw an area first.');
    var poly = latlngs.map(xy);
    if (!simple(poly)) throw Error('The area\'s outline crosses itself. Draw it again.');
    var lats = poly.map(function (p) { return p.y; }), lngs = poly.map(function (p) { return p.x; });
    var box = [Math.min.apply(null, lats), Math.min.apply(null, lngs), Math.max.apply(null, lats), Math.max.apply(null, lngs)];
    return Grid.cells(box).filter(function (c) { return touches(poly, c.bounds); });
  }
  // The rectangle covering every cell, for keeping the stations a search returns.
  function cover(cells) {
    return cells.reduce(function (b, c) { return [Math.min(b[0], c.bounds[0]), Math.min(b[1], c.bounds[1]), Math.max(b[2], c.bounds[2]), Math.max(b[3], c.bounds[3])]; }, [90, 180, -90, -180]);
  }

  var api = { step: step, crosses: crosses, closes: closes, simple: simple, inside: inside, touches: touches, cellsFor: cellsFor, cover: cover, SNAP: SNAP, MIN_STEP: MIN_STEP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DrawArea = api;
})(this);
