// Draw an area to search (0.0.581): the line can't cross itself, it snaps shut near its start, and every search cell
// the polygon touches is searched whole.
const assert = require('node:assert/strict');
const D = require('../assets/web/drawarea.js');
const Grid = require('../assets/web/stationstore.js');

// Drawing: points closer than MIN_STEP are skipped; a crossing is refused and leaves the line as it was.
{
  const pts = [];
  assert.equal(D.step(pts, { x: 0, y: 0 }), 'added');
  assert.equal(D.step(pts, { x: 2, y: 0 }), 'skip');
  for (const p of [{ x: 100, y: 0 }, { x: 100, y: 100 }, { x: 50, y: 100 }]) assert.equal(D.step(pts, p), 'added');
  // From (50,100) back down through the first segment: refused.
  assert.equal(D.step(pts, { x: 50, y: -50 }), 'cross');
  assert.equal(pts.length, 4, 'a refused point is not added');
  // Near the start after going far away: snaps shut (start not repeated).
  assert.equal(D.step(pts, { x: 10, y: 15 }), 'closed');
  assert.equal(pts.length, 4);
  assert.equal(D.simple(pts), true);
}
{
  // Leaving the start: near it but the line never went far away = no snap yet.
  const pts = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }];
  assert.equal(D.closes(pts, { x: 5, y: 5 }), false, 'a short wiggle at the start does not close');
  // Closing would cross the line: refused.
  const z = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: -100, y: 100 }, { x: 100, y: -50 }, { x: 100, y: 50 }];
  assert.equal(D.closes(z, { x: 10, y: 10 }), true);
  assert.equal(D.crosses(z, z[0], true), true);
  assert.equal(D.step(z.slice(), { x: 10, y: 10 }), 'cross');
  // A figure eight is not simple.
  assert.equal(D.simple([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }]), false);
  // Touching the line counts as crossing (a pinch point would split the area).
  const t = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
  assert.equal(D.crosses(t, { x: 50, y: 0 }, false), true);
}

// Cells: a thin corridor touches a strip of cells and nothing else; clipping a corner still takes the whole cell.
{
  const cell = Grid.cell({ lat: 34.75, lng: -92.3 }), [s, w, n, e] = cell.bounds;
  // A tiny triangle wholly inside one cell: that cell only.
  const mid = { lat: (s + n) / 2, lng: (w + e) / 2 }, dy = (n - s) / 10, dx = (e - w) / 10;
  let cells = D.cellsFor([{ lat: mid.lat - dy, lng: mid.lng - dx }, { lat: mid.lat - dy, lng: mid.lng + dx }, { lat: mid.lat + dy, lng: mid.lng }], Grid);
  assert.deepEqual(cells.map((c) => c.id), [cell.id]);
  // A small square over the cell's NE corner clips a little of each neighbouring cell: every one of them, whole.
  // (Rows have different column widths, so the row above may split at a different longitude.)
  const ne = { lat: n, lng: e }, sq = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => ({ lat: ne.lat + a * dy, lng: ne.lng + b * dx }));
  cells = D.cellsFor(sq, Grid);
  const under = (lat, lng) => Grid.cell({ lat, lng }).id;
  for (const [a, b] of [[-0.9, -0.9], [-0.9, 0.9], [0.9, -0.9], [0.9, 0.9]]) assert(cells.some((c) => c.id === under(ne.lat + a * dy, ne.lng + b * dx)), 'the cell under each corner of the square');
  assert(cells.length >= 3 && cells.length <= 4, 'only cells the square reaches into: ' + cells.map((c) => c.id));
  assert(cells.some((c) => c.id === cell.id));
  // A polygon that encloses a cell without any vertex or edge in it: still found (corner inside the polygon).
  cells = D.cellsFor([{ lat: s - 1, lng: w - 1 }, { lat: s - 1, lng: e + 1 }, { lat: n + 1, lng: e + 1 }, { lat: n + 1, lng: w - 1 }], Grid);
  assert(cells.some((c) => c.id === cell.id));
  // A diagonal corridor ~150 mi long and ~3 mi wide (Little Rock to Memphis): far fewer cells than its bounding box.
  const a = { lat: 34.75, lng: -92.29 }, b = { lat: 35.15, lng: -90.05 }, off = 0.02;
  const corridor = [{ lat: a.lat - off, lng: a.lng }, { lat: b.lat - off, lng: b.lng }, { lat: b.lat + off, lng: b.lng }, { lat: a.lat + off, lng: a.lng }];
  cells = D.cellsFor(corridor, Grid);
  const box = Grid.cells(D.cover(cells));
  assert(cells.length >= 15 && cells.length <= 45, 'corridor cells: ' + cells.length);
  assert(cells.length < box.length / 2, 'corridor ' + cells.length + ' vs its box ' + box.length);
  // Every cell is really touched: its rectangle meets the corridor; and no cell along the line is missed.
  for (let t = 0; t <= 1; t += 0.01) {
    const p = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    assert(cells.some((c) => c.id === Grid.cell(p).id), 'the cell under the corridor at ' + t.toFixed(2));
  }
  // cover() = the cells' outer bounds.
  const cv = D.cover(cells);
  assert(cells.every((c) => c.bounds[0] >= cv[0] && c.bounds[2] <= cv[2] && c.bounds[1] >= cv[1] && c.bounds[3] <= cv[3]));
  assert.throws(() => D.cellsFor([{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }, { lat: 1, lng: 0 }, { lat: 0, lng: 1 }], Grid), /crosses itself/);
  assert.throws(() => D.cellsFor([{ lat: 0, lng: 0 }], Grid), /Draw an area/);
}
// A corridor drawn on screen (straight strokes sampled every few px) and turned into map coordinates (Web Mercator,
// zoom 12, central Arkansas): still one simple polygon. Points of a straight stroke aren't exactly collinear in degrees;
// an absolute tolerance once made the closed corridor "cross itself" (found in the browser).
{
  const z = 12, W = 256 * 2 ** z, ox = 255400, oy = 421300;
  const ll = (x, y) => { const n = Math.PI - 2 * Math.PI * (y + oy) / W; return { lat: 180 / Math.PI * Math.atan(Math.sinh(n)), lng: (x + ox) / W * 360 - 180 }; };
  const pts = [], path = [];
  const seg = (a, b, n = 20) => { for (let k = 0; k < n; k++) path.push({ x: a[0] + (b[0] - a[0]) * k / n, y: a[1] + (b[1] - a[1]) * k / n }); };
  seg([30, 150], [290, 450]); seg([290, 450], [250, 480]); seg([250, 480], [20, 190]); path.push({ x: 32, y: 153 });
  const got = path.map((p) => D.step(pts, p));
  assert.equal(got[got.length - 1], 'closed');
  const cells = D.cellsFor(pts.map((p) => ll(p.x, p.y)), Grid);
  assert(cells.length >= 1, 'the corridor finds its cells');
}
console.log('Draw area: no self-crossing, snaps shut at the start, every touched cell searched whole');
