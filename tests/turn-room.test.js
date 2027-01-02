// How much road a rig sweeps in a tight turn, and where a line turns tightly (turnroom.js). docs/TURNING_ROOM.md, part B.
const assert = require('assert'), T = require('../assets/web/turnroom.js'), near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, (m || '') + ' ' + a.toFixed(2) + ' vs ' + b);
// Transportation Research Board, CTBSSP Synthesis 3, Table 5: most the last axles cut inside the front axle's path in a 90 degree turn of 50, 75, 100 and 150 ft
const TABLE = { 'SU': [[20], [3.8, 2.7, 1.8, 1.1], .35], 'SU25': [[25], [6.1, 4.3, 3.2, 2.1], .15], 'WB-62': [[19.5, 41], [17, 13.1, 10.3, 7], .15], 'WB-67': [[19.5, 45.5], [19.4, 15, 12.1, 8.3], .15] };
for (const [name, [units, want, most]] of Object.entries(TABLE)) [50, 75, 100, 150].forEach((r, i) => near(T.sweep({ units, front: 8, back: 8.5 }, r, 90).off, want[i], most, name + ' at ' + r + ' ft'));
// never less for a longer trailer, a tighter turn or a longer bend; a long bend ends at the steady value (root of the squares)
const w = (k, r, a) => T.sweep({ units: [19.5, k], front: 8, back: 8.5 }, r, a).width; assert.ok(w(41, 50, 90) > w(38, 50, 90)); assert.ok(w(41, 50, 90) > w(41, 60, 90)); assert.ok(w(41, 50, 180) > w(41, 50, 90)); near(T.sweep({ units: [19.5, 41], front: 8, back: 8.5 }, 100, 350).off, 100 - Math.sqrt(1e4 - 19.5 ** 2 - 41 ** 2), .3);
assert.equal(T.parts({ wheelbaseIn: 233 }), null, 'never guessed'); assert.equal(T.parts({ kpraFt: 40 }), null); assert.deepEqual(T.parts({ wheelbaseIn: 234, kpraFt: 40, spreadFt: 4, widthIn: 102 }), { units: [19.5, 38], front: 8, back: 8.5 }, 'the middle of the tandem is what turns');

// ---- where a line turns ----
const at = (x, y) => [40 + y / 364000, -90 + x / (364000 * Math.cos(40 * Math.PI / 180))], arc = (r, deg, n) => { const o = [at(-500, 0)]; for (let i = 0; i <= n; i++) { const a = deg * Math.PI / 180 * i / n; o.push(at(r * Math.sin(a), r * (1 - Math.cos(a)))); } const a = deg * Math.PI / 180; o.push(at(r * Math.sin(a) + 500 * Math.cos(a), r * (1 - Math.cos(a)) + 500 * Math.sin(a))); return o; };
let p = T.places([at(0, 0), at(500, 0), at(500, 500)]); assert.equal(p.length, 1); assert.deepEqual([p[0].angle, p[0].corner, p[0].radius, p[0].hairpin], [90, true, null, false]); near(p[0].at, 500, 2);
p = T.places(arc(60, 180, 12)); assert.equal(p.length, 1); assert.ok(p[0].hairpin); near(p[0].radius, 60, 8); near(p[0].angle, 180, 1);
assert.equal(T.places(arc(400, 90, 20)).length, 0, 'a wide bend'); assert.equal(T.places([at(0, 0), at(500, 0), at(1000, 200)]).length, 0, 'a slight one'); assert.equal(T.places([]).length, 0);
// two turns close together, off one road and onto the next, are two places and no hairpin; without the router's turns they look like one
const two = [at(0, 0), at(500, 0), at(500, 100), at(0, 100)]; p = T.places(two); assert.deepEqual(p.map(x => [x.angle, x.hairpin]), [[180, true]]); p = T.places(two, 150, [1, 2]); assert.deepEqual(p.map(x => [x.angle, x.hairpin, x.junction]), [[90, false, true], [90, false, true]]);
// a loop ramp begins with an exit, which the router calls a turn: still a hairpin
const loop = arc(100, 200, 20); p = T.places(loop, 150, [1]); assert.equal(p.length, 1); assert.ok(p[0].hairpin && !p[0].junction);
p = T.places(arc(60, 180, 12), 150, []); assert.ok(p[0].hairpin && !p[0].junction, 'a bend in one road');
console.log('turn-room: ok');
