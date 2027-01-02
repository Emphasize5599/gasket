/* Gasket — Tires (Garage). The car's factory size (from Tire Rack for the year / make / model / trim, or typed from the door
 * sticker), the tires sold in that size (type -> brand -> model, read from Tire Rack), the wear rating, and how much tread is
 * left (measured, or estimated from miles and rotation). TireMath is pure and runs in Node for the tests; Advisory uses it. */
(function (root) {
  'use strict';
  // ---------- the math ----------
  var ROT = { yes: 1, sometimes: 0.9, no: 0.75, unsure: 0.85 };
  /** A new tire's tread depth in 32nds of an inch, by type (typical, when the maker's figure isn't known). */
  function newDepth(type) {
    var t = String(type || '').toLowerCase();
    if (heavyType(t)) return /drive/.test(t) ? 26 : /trailer/.test(t) ? 12 : 18;      // truck and bus tires start much deeper
    return /mud/.test(t) ? 15 : /terrain|off/.test(t) ? 13 : /winter|snow|ice|studless/.test(t) ? 12 : /summer|ultra high|max performance/.test(t) ? 9 : 10;
  }
  /** Truck and bus tires, by where they go. Their makers give no mileage warranty. */
  function heavyType(type) { return /^commercial (steer|drive|all-position|trailer)/i.test(String(type || '')); }
  /** Miles a set should last: the maker's mileage warranty, else the wear rating x 100, else 50,000. */
  function lifeMiles(t) {
    if (+t.warrantyMi > 0) return +t.warrantyMi;
    if (t.utqg && +t.utqg.tw > 0) return Math.max(25000, Math.min(90000, +t.utqg.tw * 100));
    var type=String(t.type||'').toLowerCase();
    // Broad planning assumptions, not tested/model-specific tire lifetimes.
    if(heavyType(type))return /drive/.test(type)?250000:120000;
    return /racetrack|competition|drag racing/.test(type)?10000:/extreme|max performance/.test(type)?25000:/summer|ultra high/.test(type)?30000:/winter|snow|ice/.test(type)?35000:/mud|maximum traction/.test(type)?40000:/touring|highway/.test(type)?60000:50000;
  }
  /** -> { depth (32nds), measured } or null. Wear runs from new down to 2/32 over the expected life; skipped rotations wear
   *  some tires faster (the worst one is what matters). Tires that aren't all the same: the shallowest one measured. */
  function estimate(t,drive) {
    var w = worst(t); if (w) return { depth: w.depth, measured: w.measured, corner: w.k };
    var r = t && t.tread; if (!r) return null;
    if (r.mode === 'measure') return +r.depth > 0 ? { depth: +r.depth, measured: true } : null;
    if (r.miles === '' || r.miles == null || !(+r.miles >= 0)) return null;
    var nd = +t.newDepth || newDepth(t.type), life = lifeMiles(t), f = ROT[r.rotated] || ROT.unsure;
    var d = nd - (nd - 2) * (+r.miles) / (life * f);
    if(drive&&!(t.corners&&t.corners.split)&&!sameNeeds(t).length)d=Math.min(sameDepth(t,'lf',drive),sameDepth(t,'lr',drive));
    return { depth: Math.max(0, Math.round(d * 2) / 2), measured: false, life: life, factor: f, newDepth: nd };
  }
  // ---------- age: the DOT code's last four digits are the week and year it was made (NHTSA: "0308" = week 3 of 2008) ----------
  /** 'WWYY' (spaces and a leading "DOT … " allowed) -> { week, year, t (that week's Monday, ms) } or null. */
  function dotDate(code) {
    var m = /(\d{2})\s*(\d{2})\s*$/.exec(String(code == null ? '' : code).trim()); if (!m) return null;
    var w = +m[1], y = 2000 + +m[2]; if (w < 1 || w > 53) return null;
    var jan4 = Date.UTC(y, 0, 4), mon = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * 864e5;   // ISO week 1's Monday
    return { week: w, year: y, t: mon + (w - 1) * 7 * 864e5 };
  }
  /** A code that can be a tire's: a real week, not in the future (a week's grace), not before 2000 (3-digit codes then). */
  function dotOk(code, now) { var d = dotDate(code); return !!d && d.t <= (now || Date.now()) + 7 * 864e5; }
  /** Years since it was made (one decimal), or null. */
  function ageYears(code, now) { var d = dotDate(code); return d ? Math.max(0, Math.round(((now || Date.now()) - d.t) / (365.25 * 864e5) * 10) / 10) : null; }
  /**
   * A spare nobody dated: assume the oldest it plausibly is, made when the car's model year could first be built. A model
   * year's production may start no earlier than January 2 of the year before it (40 CFR 85.2304), and the spare is made
   * before the car. -> 'WWYY' (week 1 of the year before the model year), or '' without a year.
   */
  function spareDot(carYear) { var y = +carYear; return y >= 2001 && y <= 2100 ? '01' + String(y - 1).slice(-2) : ''; }
  /** By age (NHTSA: "some vehicle and tire manufacturers recommend replacing tires that are six to 10 years old regardless of
   *  treadwear"; Michelin / Continental: up to 10 years, inspected yearly from year 5) -> 'replace' (10+) | 'old' (6+) | 'inspect' (5+) | 'fine' | null. */
  function ageStatus(years) { return years == null ? null : years >= 10 ? 'replace' : years >= 6 ? 'old' : years >= 5 ? 'inspect' : 'fine'; }
  /** good (6+/32), ok (4-5.5: plan new ones), low (above 2: replace soon), worn (2/32 or less). */
  function status(depth) { return depth >= 6 ? 'good' : depth >= 4 ? 'ok' : depth > 2 ? 'low' : 'worn'; }
  function sameNeeds(t){
    if(!t||t.corners&&t.corners.split)return [];
    var r=t.tread||{};if(r.mode==='measure')return +r.depth>0?[]:['depth'];
    var out=[];if(r.miles==null||r.miles===''||!Number.isFinite(+r.miles)||+r.miles<0)out.push('miles');
    if(!Object.prototype.hasOwnProperty.call(ROT,r.rotated))out.push('rotated');
    if(!String(t.type||'').trim())out.push('type');return out;
  }
  function sameDepth(t,key,drive){
    if(sameNeeds(t).length)return null;
    var r=t.tread||{};if(r.mode==='measure')return +r.depth;
    var nd=+t.newDepth||newDepth(t.type),life=lifeMiles(t),blend={yes:0,sometimes:.45,no:1,unsure:.65}[r.rotated];
    var front=/^l?f$|^rf$/.test(key),d=String(drive||'').toLowerCase(),rate;
    if(d==='fwd')rate=front?1.35:.85;
    else if(d==='rwd')rate=front?1.05:1.25;
    else if(d==='awd'||d==='4wd')rate=front?1.2:1.1;
    else rate=1/ROT[r.rotated];
    var wear=(nd-2)*(+r.miles)/life*(1+(rate-1)*blend);
    return Math.max(0,Math.round((nd-wear)*2)/2);
  }
  var MULTI = ['BF GOODRICH', 'MICKEY THOMPSON', 'DICK CEPEK', 'GT RADIAL', 'MASTER CRAFT'];
  var SPELL = { 'BF GOODRICH': 'BFGoodrich', BFGOODRICH: 'BFGoodrich', 'GT RADIAL': 'GT Radial', 'MASTER CRAFT': 'Mastercraft', BRIDGESTONE: 'Bridgestone', 'MICKEY THOMPSON': 'Mickey Thompson', 'DICK CEPEK': 'Dick Cepek' };
  /** "CONTINENTAL SECURECONTACT AW" -> { brand: 'Continental', model: 'SecureContact AW'-ish }. */
  function split(name) {
    var n = String(name || '').trim(), b = MULTI.filter(function (m) { return n.indexOf(m + ' ') === 0; })[0] || n.split(' ')[0];
    var tc = function (s) { return s.toLowerCase().replace(/(^|[\s\-\/])([a-z])/g, function (m, p, c) { return p + c.toUpperCase(); }); };
    return { brand: SPELL[b] || tc(b), model: n.slice(b.length).trim() };
  }
  /** "195/65-15", "195/65 R15", "p195/65r15" -> "195/65R15"; a truck's "295/75 R22.5" and "11 R 22.5" too ('' if it isn't a size). */
  function normSize(s) {
    s = String(s || '');
    var m = /(\d{3})\s*\/\s*(\d{2})\s*(?:-|Z?R)?\s*(\d{2}(?:\.5)?)/i.exec(s); if (m) return m[1] + '/' + m[2] + 'R' + m[3];
    m = /^\s*(\d{1,2}(?:\.\d{2})?)\s*(?:-|R)\s*(\d{2}(?:\.5)?)(?![\d.])/i.exec(s); return m ? m[1] + 'R' + m[2] : '';
  }
  /** A size Tire Rack's catalog can be asked for (truck and bus sizes aren't in it). */
  function catalogSize(s) { return /^\d{3}\/\d{2}R\d{2}$/.test(normSize(s)); }
  // ---------- each corner ----------
  var CORNERS = [{ k: 'lf', name: 'Driver front', short: 'Driver front' }, { k: 'rf', name: 'Passenger front', short: 'Pass. front' },
    { k: 'lr', name: 'Driver rear', short: 'Driver rear' }, { k: 'rr', name: 'Passenger rear', short: 'Pass. rear' }];
  var CNAME = { lf: 'driver front', rf: 'passenger front', lr: 'driver rear', rr: 'passenger rear' };
  /**
   * Every tire position, in order: the four corners (a dually's rear ones are the outer tires, with an inner tire beside
   * each), then each trailer hooked up in tow mode, axle by axle (2 or 4 tires each). -> [{ k, name, group, unit }]:
   * unit is the car's tires or the trailer the tire is on (its tire details fill in a tire's warranty and size).
   */
  function positions(t) {
    t = t || {}; upgrade(t);
    var C = t.corners || {}, more = extraAxles(t), one = more.length ? 'Rear axle 1' : 'Rear', r = more.length ? 'rear axle 1' : 'rear';
    var P = [{ k: 'lf', name: 'Driver front', group: 'Front', unit: t }, { k: 'rf', name: 'Passenger front', group: 'Front', unit: t }];
    if (C.dually) P.push({ k: 'lr', name: 'Driver ' + r + ', outer', group: one, unit: t }, { k: 'lri', name: 'Driver ' + r + ', inner', group: one, unit: t }, { k: 'rri', name: 'Passenger ' + r + ', inner', group: one, unit: t }, { k: 'rr', name: 'Passenger ' + r + ', outer', group: one, unit: t });
    else P.push({ k: 'lr', name: 'Driver ' + r, group: one, unit: t }, { k: 'rr', name: 'Passenger ' + r, group: one, unit: t });
    more.forEach(function (ax, i) {
      var n = i + 2, g = 'Rear axle ' + n;
      axleKeys(n, ax.dual).forEach(function (k) { P.push({ k: k, name: (/^r\dl/.test(k) ? 'Driver' : 'Passenger') + ' rear axle ' + n + (/o$/.test(k) ? ', outer' : /i$/.test(k) ? ', inner' : ''), group: g, unit: t }); });
    });
    hooked(t).forEach(function (tr) {
      for (var a = 1; a <= (tr.axles || 1); a++) {
        var g = (tr.name || 'Trailer') + (tr.axles > 1 ? ', axle ' + a : ''), b = tr.id + ':a' + a;
        var sides = tr.per === 4 ? [['lo', 'driver side outer'], ['li', 'driver side inner'], ['ri', 'passenger side inner'], ['ro', 'passenger side outer']] : [['l', 'driver side'], ['r', 'passenger side']];
        sides.forEach(function (sd) { P.push({ k: b + sd[0], name: g + ', ' + sd[1], group: g, unit: tr, trailer: tr.id }); });
      }
    });
    return P;
  }
  /** Axles behind the first rear one (semis, coaches, bendy buses): corners.axles = [{ dual }], at most two. The first rear axle
   *  keeps its own keys, so tires saved before this read the same. */
  function extraAxles(t) { var a = t && t.corners && t.corners.axles; return Array.isArray(a) ? a.slice(0, 2).map(function (x) { return { dual: !!(x && x.dual) }; }) : []; }
  /** The tire keys of rear axle n (2 or 3), driver side first, outer to inner to outer. */
  function axleKeys(n, dual) { return (dual ? ['lo', 'li', 'ri', 'ro'] : ['l', 'r']).map(function (s) { return 'r' + n + s; }); }
  /** Every pair of duals on the vehicle itself -> [{ side, axle, outer, inner }]. */
  function dualPairs(t) {
    var more = extraAxles(t), out = [], add = function (axle, a, b, c, d) { out.push({ side: 'driver', axle: axle, outer: a, inner: b }, { side: 'passenger', axle: axle, outer: d, inner: c }); };
    if (t && t.corners && t.corners.dually) add(more.length ? 'rear axle 1' : 'rear', 'lr', 'lri', 'rri', 'rr');
    more.forEach(function (x, i) { if (x.dual) add.apply(null, ['rear axle ' + (i + 2)].concat(axleKeys(i + 2, true))); });
    return out;
  }
  /** The trailers whose tires count: in tow mode, the ones hooked up. */
  function hooked(t) { return t && t.towMode ? (t.trailers || []).filter(function (x) { return x.hooked; }) : []; }
  /** Editing a saved trailer must not hook it up or add its tires to the trip. */
  function trailerPositions(t,tr) { return positions({towMode:true,corners:t.corners,trailers:[Object.assign({},tr,{hooked:true})]}).filter(function(p){return p.trailer===tr.id;}); }
  /** Default only blank sizes on this trailer. Never copy a model, wear/mileage/rotation or overwrite a chosen size. */
  function fillTrailerSizes(t,tr,key,size) {
    size=normSize(size);if(!size)return false;
    var changed=false,C=t.corners=t.corners||{};
    trailerPositions(t,tr).forEach(function(p){if(p.k!==key&&!normSize(C[p.k]&&C[p.k].size)){C[p.k]=Object.assign({},C[p.k],{size:size});changed=true;}});
    if(!normSize(tr.size)){tr.size=size;changed=true;}
    return changed;
  }
  /** Nominal top-down tire footprint in feet, not measured tread or a clearance/safety specification. */
  function tireFootprint(size) {
    var s=normSize(size),truck=/^(\d{1,2}(?:\.\d{2})?)R(\d{2}(?:\.5)?)$/.exec(s);
    // "11R24.5": 11 in wide, its sidewall about 86% of that (an 11R22.5 is 41.5 in tall)
    var m=truck?['',truck[1]*25.4,86,truck[2]]:/^(\d{3})\/(\d{2})R(\d{2}(?:\.5)?)$/.exec(s), known=!!m&&+m[1]>0&&+m[2]>0&&+m[3]>0;
    if(!known)m=['','205','75','15'];
    return {width:+m[1]/304.8,diameter:(+m[3]*25.4+2*(+m[1])*(+m[2])/100)/304.8,known:known};
  }
  /** A car towed on its own wheels: an open "trailer" with one axle near each end. */
  function rolls(tr,g) { return tr.shape==='open'&&g.centers.length===2&&g.centers[1]-g.centers[0]>.45*g.geometry.lengthFt; }
  /** Physical layout; no sorting or renaming axle/tire identities. Grow a too-short body rather than overlap wheels. */
  function trailerGeometry(tr,corners) {
    corners=corners||{};
    var raw=tr.geometry||{}, positive=function(v,d){return Number.isFinite(+v)&&+v>0?Math.min(200,+v):d;};
    var n=Math.max(1,Math.min(3,+tr.axles||1)), symmetric=raw.symmetric!==false;
    var left=positive(raw.leftFt,3),right=symmetric?left:positive(raw.rightFt,3),requested=positive(raw.lengthFt,12), axles=[], maxD=0,leftReach=0,rightReach=0,known=true;
    for(var i=0;i<n;i++) {
      var axle={diameter:0,wheels:[]};
      ['left','right'].forEach(function(side){
        var keys=tr.per===4?(side==='left'?['li','lo']:['ri','ro']):(side==='left'?['l']:['r']),reach=0;
        keys.forEach(function(s){var key=tr.id+':a'+(i+1)+s, f=tireFootprint(tr.split&&corners[key]&&corners[key].size||tr.size);
          var pad=f.width*.08;reach+=pad+f.width/2;
          axle.wheels.push({key:key,side:side,offset:reach,width:f.width,diameter:f.diameter});reach+=f.width/2;
          axle.diameter=Math.max(axle.diameter,f.diameter);known=known&&f.known;
        });
        if(side==='left')leftReach=Math.max(leftReach,reach);else rightReach=Math.max(rightReach,reach);
      });
      maxD=Math.max(maxD,axle.diameter);axles.push(axle);
    }
    var pad=maxD*.06,gaps=[0],minLength=axles[0].diameter/2+axles[n-1].diameter/2+2*pad;
    for(i=1;i<n;i++){gaps[i]=(axles[i-1].diameter+axles[i].diameter)/2+pad;minLength+=gaps[i];}
    var length=Math.max(requested,minLength),front=axles[0].diameter/2+pad,back=length-axles[n-1].diameter/2-pad,travel=back-front;
    var old=tr.axlePositions||[], positions=[], centers=[];
    for(i=0;i<n;i++) {
      var future=0;for(var j=i+1;j<n;j++)future+=gaps[j];
      var wanted=Number.isFinite(old[i])?old[i]:.6+i*.15;
      var center=Math.max(i?centers[i-1]+gaps[i]:front,Math.min(back-future,front+Math.max(0,Math.min(1,wanted))*travel));
      centers.push(center);positions.push(travel>1e-8?Math.round(Math.max(0,Math.min(1,(center-front)/travel))*1e12)/1e12:0);
    }
    // no wider than the road allows: past 8.5 ft in all, the tires sit under the body (a 102 in van, a camper), not beside it
    var g0={geometry:{lengthFt:length},centers:centers},under=rolls(tr,g0)?99:Math.max(0,(left+right+leftReach+rightReach-Math.max(8.5,left+right))/2),tuck={left:Math.min(under,leftReach),right:Math.min(under,rightReach)};
    axles.forEach(function(a){a.wheels.forEach(function(w){w.offset-=tuck[w.side];});});leftReach-=tuck.left;rightReach-=tuck.right;
    return {geometry:{lengthFt:length,leftFt:left,rightFt:right,symmetric:symmetric},requestedLength:requested,expanded:length>requested+.0001,minLength:minLength,
      axles:axles,gaps:gaps,positions:positions,centers:centers,front:front,travel:travel,padding:pad,leftReach:leftReach,rightReach:rightReach,known:known};
  }
  function axlePositions(tr,corners) { return trailerGeometry(tr,corners).positions; }
  function normalizeTrailer(tr,corners) {
    var g=trailerGeometry(tr,corners),before=JSON.stringify([tr.geometry,tr.axlePositions]);
    tr.geometry=g.geometry;tr.axlePositions=g.positions;
    if(g.expanded)tr.geometryNote='Body length increased to '+g.geometry.lengthFt.toFixed(2)+' ft so these tire sizes fit without overlap. Check it against your trailer.';
    return before!==JSON.stringify([tr.geometry,tr.axlePositions]);
  }
  function moveAxle(tr,index,value,corners) {
    var g=trailerGeometry(tr,corners),p=g.positions;
    if(index<0||index>=p.length||!Number.isFinite(value))return p;
    var low=index?p[index-1]+g.gaps[index]/g.travel:0,high=index+1<p.length?p[index+1]-g.gaps[index+1]/g.travel:1;
    p[index]=g.travel>1e-8?Math.round(Math.max(0,Math.min(1,Math.max(low,Math.min(high,value))))*1e12)/1e12:0;
    tr.geometry=g.geometry;tr.axlePositions=p;return p;
  }
  /**
   * Older saves: 0.0.69–0.0.74 kept dual and trailer tires as a free list (they become the dually's inner tires and a
   * trailer), 0.0.75 kept one trailer as corners.trailer (it becomes the first trailer in the list, hooked up).
   */
  function upgrade(t) {
    if (t.multiSize) { t.corners = t.corners || {}; t.corners.split = true; }      // two sizes: never "all the same"
    var C = t.corners; if (!C) return;
    if (C.extra && C.extra.length) {
      var duals = C.extra.filter(function (e) { return e.kind === 'dual'; }), tr = C.extra.filter(function (e) { return e.kind === 'trailer'; });
      if (duals.length) { C.dually = true; ['lri', 'rri'].forEach(function (k, i) { if (duals[i] && !C[k]) C[k] = { depth: duals[i].depth }; }); }
      if (tr.length && !C.trailer) { C.trailer = { on: true, axles: Math.min(3, Math.ceil(tr.length / 2)), per: 2 }; ['t1l', 't1r', 't2l', 't2r', 't3l', 't3r'].forEach(function (k, i) { if (tr[i] && !C[k]) C[k] = { depth: tr[i].depth }; }); }
    }
    if (C.extra) delete C.extra;
    if (C.trailer) {
      var T = C.trailer, nt = { id: 'tr1', name: 'Trailer', hooked: true, axles: T.axles || 1, per: T.per || 2 };
      t.trailers = (t.trailers || []).concat([nt]); if (T.on) t.towMode = true;
      Object.keys(C).forEach(function (k) { var m = /^t(\d)(lo|li|ri|ro|l|r)$/.exec(k); if (m) { C['tr1:a' + m[1] + m[2]] = C[k]; delete C[k]; } });
      delete C.trailer;
    }
  }
  /** Everything one set of tires needs before its details save: the tread answers plus when they were made. */
  function sameDone(t){return sameNeeds(t).concat(t&&!(t.corners&&t.corners.split)&&!dotOk((t.tread||{}).dot)?['dot']:[]);}
  /** How a tire's tread is known: 'depth' (you measured it) or 'miles' (estimated from its miles, warranty and rotation). */
  function modeOf(t) { var c=t.corners||{};if(c.mode)return c.mode==='depth'?'depth':'miles';return Object.keys(c).some(function(k){return c[k]&&c[k].depth>0;})?'depth':'miles'; }
  /** This tire's answers are measured depths (not miles): the vehicle's choice, or its trailer's own. */
  function byDepth(t, p) { return p.unit && p.unit.split ? p.unit.mode === 'depth' : modeOf(t) === 'depth'; }
  /** A tire's warranty: its own, else its car's or trailer's tire details. */
  function warrantyOf(e, unit) { return +(e && e.warrantyMi) > 0 ? +e.warrantyMi : +(unit && unit.warrantyMi) > 0 ? +unit.warrantyMi : 0; }
  /** What's still needed for one tire: [] when it's complete. */
  function needs(t, p) {
    var e = (t.corners || {})[p.k] || {};
    if (byDepth(t, p)) return +e.depth > 0 ? [] : ['depth'];
    var out = [];
    if (e.miles === '' || e.miles == null || !(+e.miles >= 0)) out.push('miles');
    if (!warrantyOf(e, p.unit) && !heavyType(e.type || p.unit.type)) out.push('warranty');
    if (!e.rotated) out.push('rotated');
    return out;
  }
  /** The tires (when they aren't all the same) still missing what's required. */
  function missing(t) { if (!t) return []; return positions(t).filter(function (p) { return ((t.corners&&t.corners.split)||p.trailer&&p.unit.split)&&needAll(t,p).length; }); }
  /** needs() plus when it was made (required, but an undated tire's tread is still estimated). */
  function needAll(t, p) { return needs(t, p).concat(dotOk(((t.corners || {})[p.k] || {}).dot) ? [] : ['dot']); }
  /** One tire's tread in 32nds (measured, or estimated from its miles), or null when it isn't filled in. */
  function depthAt(t, p, drive) {
    if(!p.trailer&&!(t.corners&&t.corners.split))return sameDepth(t,p.k,drive);
    var e = (t.corners || {})[p.k] || {};
    if (byDepth(t, p)) return +e.depth > 0 ? +e.depth : null;
    if (needs(t, p).length) return null;
    var u = p.unit || {}, est = estimate({ type: e.type || u.type, newDepth: e.newDepth || (e.type ? 0 : u.newDepth), warrantyMi: warrantyOf(e, u), utqg: e.utqg || u.utqg, tread: { mode: 'miles', miles: +e.miles, rotated: e.rotated } });
    return est ? est.depth : null;
  }
  /** The four corners' tread when your tires aren't all the same: { lf, rf, lr, rr } (numbers, or null when not given). */
  function corners(t) {
    var C = t && t.corners; if (!C || !C.split) return null;
    var P = positions(t), o = {};
    CORNERS.forEach(function (x) { var p = P.filter(function (y) { return y.k === x.k; })[0]; o[x.k] = p ? depthAt(t, p) : null; });
    return o;
  }
  /** The shallowest tire (any position), or null. */
  function worst(t) {
    if (!t) return null;
    var got = positions(t).filter(function(p){return t.corners&&t.corners.split||p.trailer&&p.unit.split;}).map(function (p) { return { k: p.k, name: p.name, depth: depthAt(t, p),measured:byDepth(t,p) }; }).filter(function (x) { return x.depth != null; });
    return got.length ? got.sort(function (a, b) { return a.depth - b.depth; })[0] : null;
  }
  /**
   * Where each tire should go (depths in 32nds; drive 'fwd' | 'rwd' | 'awd' | '4wd'). The better pair goes on the rear:
   * with less grip at the back, a wet curve or a hydroplane can swing the rear out (oversteer, a spin); with the better
   * grip there, the car tends to run wide instead (understeer), which easing off fixes. A tire at 4/32 or less never moves to
   * the rear: those are replaced (on a front-wheel-drive car with worn fronts: replace the fronts, new ones on the rear).
   * -> { kind: 'even' | 'move' | 'replace', moves: [{ from, to }], replace: [keys], notes: [text], pattern } or null.
   */
  function rotation(d, drive, duals) {
    if (!d || CORNERS.some(function (x) { return !(d[x.k] > 0); })) return null;
    drive = String(drive || '').toLowerCase();
    var keys = CORNERS.map(function (x) { return x.k; }), notes = [];
    // a dually's pair on each side carries the load together: a shallower one is a smaller tire, and the deeper one does the work
    if (duals) [['lr', 'lri', 'driver'], ['rr', 'rri', 'passenger']].forEach(function (p) {
      var a = d[p[0]], b = duals[p[1]]; if (!(a > 0 && b > 0)) return;
      if (Math.abs(a - b) >= 2) notes.push('The ' + p[2] + '-side rear duals differ by ' + Math.abs(a - b) + '/32 in. Duals should match within about 2/32 in, or the bigger one carries the load and wears out fast; swap or replace to match them.');
      if (Math.min(a, b) <= 4) notes.push('A ' + p[2] + '-side rear dual is down to ' + Math.min(a, b) + '/32 in: replace it (as a matched pair).');
    });
    var min = Math.min.apply(null, keys.map(function (k) { return d[k]; })), max = Math.max.apply(null, keys.map(function (k) { return d[k]; }));
    var pattern = drive === 'fwd' ? 'front-wheel drive: the front tires go straight back, and the rear ones cross to the front' :
      drive === 'rwd' || drive === 'awd' || drive === '4wd' ? (drive === 'rwd' ? 'rear-wheel drive' : drive === 'awd' ? 'all-wheel drive' : 'four-wheel drive') + ': the rear tires go straight forward, and the front ones cross to the back' :
      'the usual pattern for your drive (front-wheel drive: fronts straight back, rears cross forward; rear- or all-wheel drive: rears straight forward, fronts cross back)';
    // uneven wear across an axle points at the alignment, but only between tires that went on together
    if (Math.abs(d.lf - d.rf) >= 2) notes.push('The front tires differ by ' + Math.abs(d.lf - d.rf) + '/32 in side to side. If both went on around the same time, have the alignment checked.');
    if (Math.abs(d.lr - d.rr) >= 2) notes.push('The rear tires differ by ' + Math.abs(d.lr - d.rr) + '/32 in side to side. If both went on around the same time, have the alignment checked.');
    var worn = keys.filter(function (k) { return d[k] <= 4; }).sort(function (a, b) { return d[a] - d[b]; });
    if (worn.length) {
      // the worn ones are replaced (as a pair on the same axle); the new ones go on the rear
      var rep = worn.length >= 3 ? keys.slice() : (function () {
        var w = worn[0], mate = { lf: 'rf', rf: 'lf', lr: 'rr', rr: 'lr' }[w];
        return worn.length === 2 && worn.indexOf(mate) < 0 ? worn : [w, mate];
      })();
      var front = rep.indexOf('lf') >= 0 && rep.indexOf('rf') >= 0 && rep.length === 2;
      var txt = rep.length === 4 ? 'Replace all four tires.' :
        front && drive === 'fwd' ? 'Replace the two front tires instead of rotating them to the back. Put the new pair on the rear and move the rear tires to the front.' :
        'Replace the ' + rep.map(function (k) { return CNAME[k]; }).join(' and ') + ' tire' + (rep.length > 1 ? 's' : '') + '. New tires always go on the rear; the better old ones move to the front.';
      return { kind: 'replace', moves: [], replace: rep, notes: [txt].concat(notes), pattern: pattern };
    }
    if (max - min <= 1) return { kind: 'even', moves: [], replace: [], notes: ['Even wear. Keep rotating every 5,000 to 7,500 miles (' + pattern + ').'].concat(notes), pattern: pattern };
    // the two deepest to the rear, the other two to the front, each staying on its side where it can
    var byDepth = keys.slice().sort(function (a, b) { return d[b] - d[a]; });
    var place = function (pair, L, R) {
      var left = pair.filter(function (k) { return k.charAt(0) === 'l'; }), right = pair.filter(function (k) { return k.charAt(0) === 'r'; });
      if (left.length === 1) return [[left[0], L], [right[0], R]];
      return [[pair[0], L], [pair[1], R]];
    };
    var plan = place(byDepth.slice(0, 2), 'lr', 'rr').concat(place(byDepth.slice(2), 'lf', 'rf'));
    var moves = plan.filter(function (p) { return p[0] !== p[1]; }).map(function (p) { return { from: p[0], to: p[1] }; });
    if (!moves.length) return { kind: 'even', moves: [], replace: [], notes: ['The better tires are already on the rear, where they belong. Keep rotating every 5,000 to 7,500 miles (' + pattern + ').'].concat(notes), pattern: pattern };
    return { kind: 'move', moves: moves, replace: [], notes: ['Put the two best tires on the rear.'].concat(notes), pattern: pattern };
  }
  // ---------- how good: 0 (bad) .. 1 (good), and the color that says it (red -> yellow -> green) ----------
  function clamp01(x) { return Math.max(0, Math.min(1, x)); }
  function hue(f) { return 'hsl(' + Math.round(clamp01(f) * 120) + ', 72%, 48%)'; }
  function twGood(tw) { return +tw > 0 ? clamp01((+tw - 200) / 500) : null; }                 // 200 short .. 700+ long
  function tracGood(g) { return { AA: 1, A: 0.75, B: 0.35, C: 0 }[g]; }
  function tempGood(g) { return { A: 1, B: 0.5, C: 0 }[g]; }
  function depthGood(d) { return d == null ? null : clamp01((+d - 2) / 5); }                  // 2/32 worn .. 7/32+ plenty
  /**
   * Fuel economy out of 10, from the tire's type, its name (fuel-saving lines), treadwear and width. -> { score, base, why }.
   * (The rating model on the phone can nudge it by a point from the tire's description: nudge.)
   */
  var ECO = /ecopia|energy saver|fuel ?max|\beco|enviro|\blrr\b|low rolling|kinergy ?eco|ener ?saver|turanza eco|assurance fuel|e ?primacy|ecsta.*eco/i;
  function fuelScore(t, nudge) {
    if (!t) return null;
    var ty = String(t.type || '').toLowerCase(), name = String((t.brand || '') + ' ' + (t.model || '')), why = [];
    if (!ty && !t.model) return null;
    var b = /mud/.test(ty) ? 1 : /terrain|rugged|off/.test(ty) ? 3 : /studless|winter|snow|ice/.test(ty) && !/all-weather|all weather/.test(ty) ? 4 :
      /all-weather|all weather/.test(ty) ? 5 : /summer|max performance|ultra high/.test(ty) ? 4 : /high performance|performance all/.test(ty) ? 5 :
      /highway/.test(ty) ? 5 : /grand touring/.test(ty) ? 6 : /touring/.test(ty) ? 7 : /all-season|all season/.test(ty) ? 6 : 5;
    why.push(t.type ? t.type + ' tires' : 'a typical tire');
    var s = b;
    if (ECO.test(name)) { s += 2; why.push('a fuel-saving line'); }
    var tw = t.utqg && +t.utqg.tw;
    if (tw >= 700) { s += 0.5; why.push('a long-wearing compound'); } else if (tw > 0 && tw <= 300) { s -= 0.5; why.push('a soft, grippy compound'); }
    var w = /^(\d{3})\//.exec(String(t.size || ''));
    if (w && +w[1] >= 255) { s -= 0.5; why.push('a wide size'); } else if (w && +w[1] <= 205) { s += 0.5; why.push('a narrow size'); }
    if (nudge) s += Math.max(-1, Math.min(1, nudge));
    return { score: Math.max(1, Math.min(10, Math.round(s))), base: b, why: why };
  }
  /**
   * Tread differences the drivetrain can't take (depths in 32nds by corner; drive as in About this car). A deeper tire is
   * a bigger one: it turns slower, so a differential or coupling between two tires of different depths slips all the
   * time, and heats and wears. How much each layout takes (tire makers' and repair guides' rule of thumb; the owner's
   * manual has the real number): all-wheel and full-time four-wheel drive about 2/32 in across all four (on-demand AWD about
   * 3/32 in), part-time 4WD about 4/32 in front to rear when it's engaged, and a two-wheel-drive car about 4/32 in side
   * to side on the axle that drives it (the other axle just rolls along, and takes differences).
   * -> [{ level: 'warn' | 'info', title, text, fix }]
   */
  var TD_LIMIT = { awd: 2, '4wdf': 2, aawd: 3, '4wd': 4, fwd: 4, rwd: 4 };
  function treadDiff(d, drive) {
    if (!d || CORNERS.some(function (x) { return !(d[x.k] > 0); })) return [];
    drive = String(drive || '').toLowerCase();
    var keys = CORNERS.map(function (x) { return x.k; }), all = keys.map(function (k) { return d[k]; }), out = [];
    var spread = Math.max.apply(null, all) - Math.min.apply(null, all), lim = TD_LIMIT[drive];
    var side = function (a, b) { return Math.abs(d[a] - d[b]); }, axleAvg = function (a, b) { return (d[a] + d[b]) / 2; };
    var f32 = function (n) { return (Math.round(n * 10) / 10) + '/32 in'; };
    if (drive === 'awd' || drive === '4wdf' || drive === 'aawd') {
      if (spread > lim) out.push({ level: spread > lim + 2 ? 'warn' : 'info', title: 'Tires: too different for ' + (drive === '4wdf' ? 'four' : 'all') + '-wheel drive',
        text: 'Your tires differ by up to ' + f32(spread) + ' of tread. ' + (drive === 'aawd' ? 'All-wheel drive that kicks in when needed' : drive === '4wdf' ? 'Full-time four-wheel drive' : 'All-wheel drive') +
          ' drives every wheel, so a center ' + (drive === 'aawd' ? 'coupling' : 'differential') + ' has to make up the difference all the time: it heats up and wears, and repairs are expensive. Most makers want all four within about ' + lim + '/32 in (check your owner\'s manual).',
        fix: 'No axle here just rolls along, so moving them around doesn\'t help: replace all four together, or have a new tire shaved to match the others.' });
    } else if (drive === '4wd') {
      var fr = Math.abs(axleAvg('lf', 'rf') - axleAvg('lr', 'rr'));
      if (fr > lim || side('lr', 'rr') > lim) out.push({ level: 'info', title: 'Tires: mismatched for four-wheel drive',
        text: (fr > lim ? 'Your front and rear tires differ by about ' + f32(fr) + ' of tread. ' : 'Your rear tires differ by ' + f32(side('lr', 'rr')) + ' side to side. ') +
          'In four-wheel drive the transfer case locks the axles together, so mismatched tires bind it and can damage it; keep them within about ' + lim + '/32 in (check your owner\'s manual), and never use 4WD on dry pavement.',
        fix: 'In two-wheel drive the front axle just rolls along: put the tires that don\'t match on the front, and keep the rear pair matched.' });
    } else if (drive === 'fwd' || drive === 'rwd') {
      var dr = drive === 'fwd' ? ['lf', 'rf'] : ['lr', 'rr'], other = drive === 'fwd' ? 'rear' : 'front', diff = side(dr[0], dr[1]);
      if (diff > lim) out.push({ level: 'info', title: 'Tires: drive tires don\'t match',
        text: 'The ' + (drive === 'fwd' ? 'front' : 'rear') + ' tires, the ones that drive the car, differ by ' + f32(diff) + ' side to side. Their differential then works all the time, which wears it (a limited-slip one even faster). Keep them within about ' + lim + '/32 in.',
        fix: 'Put the tires that don\'t match on the ' + other + ', which just rolls along, and a matched pair on the ' + (drive === 'fwd' ? 'front' : 'rear') + (drive === 'fwd' ? ' (the deeper pair still belongs on the rear)' : '') + '.' });
    } else if (spread > 4) out.push({ level: 'info', title: 'Tires: very different tread',
      text: 'Your tires differ by up to ' + f32(spread) + '. Some drivetrains (all-wheel drive especially) are damaged by that. Add your drive under About this car to see what yours takes.', fix: '' });
    return out;
  }
  /**
   * One fuel rating for a car or a trailer from each of its tires (a tire's own type / brand / model / size from its page,
   * else the car's or trailer's): mixed tires count each for its share. specs: [{type, brand, model, size, utqg}] (nudge:
   * the rating model's point for that tire) -> { score, n, kinds: {type: count}, mixed, why } or null.
   */
  function fuelOf(specs) {
    var got = specs.map(function (x) { return fuelScore(x, x && x.nudge); }).filter(Boolean);
    if (!got.length) return null;
    var avg = got.reduce(function (a, f) { return a + f.score; }, 0) / got.length, kinds = {};
    specs.forEach(function (x) { if (x && (x.type || x.model)) { var k = x.type || 'Other'; kinds[k] = (kinds[k] || 0) + 1; } });
    var mixed = Object.keys(kinds).length > 1 || got.some(function (f) { return f.score !== got[0].score; });
    return { score: Math.max(1, Math.min(10, Math.round(avg))), avg: avg, n: got.length, of: specs.length, kinds: kinds, mixed: mixed, why: mixed ? [] : got[0].why };
  }
  // ---------- Tire Rack's names for a car ----------
  // Tire Rack files a car under its own model name (often with the drive or body in it: "Sienna FWD", "Mustang GT
  // Coupe", "Xterra Off-Road 4wd") and then a "clarifier" (the trim or engine: "LE V6", "Two", "RWD"). Its size page
  // only answers for those exact names, so the app reads Tire Rack's lists and matches your car to them.
  var NOISE = /^(w\/?|with|and|edition|package|pkg|tires?|wheels?|brakes?|standard|all|season|performance|chrome|window|exterior|trim|kit|base)$/;
  var BODY = /^(coupe|convertible|sedan|hatchback|liftback|wagon|van|cab|crew|quad|regular|extended|king|club|double|cargo|passenger|roadster|hardtop|fastback)$/;
  function words(s) { return String(s || '').toLowerCase().replace(/[(),]/g, ' ').split(/\s+/).filter(Boolean); }
  function baseModel(c) { return String(c.epaBase || c.vpicModel || c.model || '').replace(/\s+(2WD|4WD|AWD|FWD|RWD|4x4)$/i, '').trim(); }
  /** What the app knows about the car that Tire Rack's names can say: drive, cylinders, body style, trim words. */
  function trFacts(c) {
    var info = c.info || {}, all = [c.name, c.model, c.trim, info.engine, info.body].join(' ').toLowerCase(), m;
    var d = { fwd: 'fwd', rwd: 'rwd', awd: 'awd', aawd: 'awd', '4wd': '4wd', '4wdf': '4wd' }[info.drive] || '';
    if (!d && (m = /\b(fwd|rwd|awd|4wd|2wd|4x4)\b/.exec(String(c.model || '') + ' ' + String(c.name || '').toLowerCase()))) d = m[1].toLowerCase() === '4x4' ? '4wd' : m[1].toLowerCase();
    var cyl = (m = /(\d{1,2})\s*-?\s*cyl/.exec(all)) ? +m[1] : (m = /\bv-?(6|8|10|12)\b/.exec(all)) ? +m[1] : (m = /\b(?:inline|i|straight)\s*-?\s*(3|4|5|6)\b/.exec(all)) ? +m[1] : 0;
    var body = ''; words([info.body, c.trim, c.name].join(' ')).some(function (w) { if (/^(coupe|convertible|sedan|hatchback|liftback|wagon|van|roadster)$/.test(w)) { body = w; return true; } return false; });
    if (!body && /pickup|truck/i.test(info.body || '')) body = 'cab';
    return { drive: d, cyl: cyl, body: body, drw: info.drw==='yes'||c.tires&&c.tires.corners&&c.tires.corners.dually?'yes':info.drw==='no'?'no':'', trim: words(c.trim).filter(function (w) { return !NOISE.test(w); }) };
  }
  /** How well a list of Tire Rack's words fits the car -> {score, bad}. bad: it says something the car isn't. */
  function fit(f, ws, modelOnly) {   // modelOnly: the trim may still be in the clarifier, so a missing trim word isn't counted
    var score = 0, bad = false, seen = {};
    ws.forEach(function (w) {
      var m;
      if (/^\d{3}\/\d{2}/.test(w) || NOISE.test(w)) return;
      if(/^(drw|dually|srw)$/.test(w)){if(f.drw){if((w==='srw')===(f.drw==='no'))score+=3;else bad=true;}return;}
      if ((m = /^(fwd|rwd|awd|4wd|2wd|4x4|4x2)$/.exec(w))) {
        if (!f.drive) return;
        var ok = w === f.drive || ((w === '2wd' || w === '4x2') && (f.drive === 'fwd' || f.drive === 'rwd' || f.drive === '2wd')) || (w === '4x4' && f.drive === '4wd') || (f.drive === '2wd' && (w === 'fwd' || w === 'rwd'));
        if (ok) score += 1; else bad = true; return;
      }
      if ((m = /^(?:v-?(\d{1,2})|(\d{1,2})-?cyl(?:inder)?|i(\d))$/.exec(w))) {
        var n = +(m[1] || m[2] || m[3]); if (!f.cyl) return;
        if (n === f.cyl) score += 1; else bad = true; return;
      }
      if (BODY.test(w)) { if (!f.body) return; if (w === f.body || (f.body === 'cab' && /cab|crew|quad|king|club|double|regular|extended/.test(w)) || (f.body === 'hatchback' && w === 'liftback')) score += 1; else if (/^(coupe|convertible|sedan|hatchback|liftback|wagon|van|roadster)$/.test(w)) score -= 1.5; return; }
      var hit = f.trim.some(function (t) { return t === w || t.replace(/-/g, '') === w.replace(/-/g, ''); });
      if (hit) { score += 2; seen[w.replace(/-/g, '')] = 1; } else score -= f.trim.length && !modelOnly ? 0.6 : 0.2;
    });
    if (!modelOnly) f.trim.forEach(function (t) { if (!seen[t.replace(/-/g, '')] && !ws.some(function (w) { return w.replace(/-/g, '') === t.replace(/-/g, ''); })) score -= 1.5; });
    return { score: Math.round(score * 10) / 10, bad: bad };
  }
  /** Tire Rack's model names for the car's make and year, best first -> [{model, score, bad}] (only ones that are this model). */
  function rankModels(c, models) {
    var base = words(baseModel(c)), f = trFacts(c);
    if (!base.length) return [];
    var hasAll = function (ws) { return base.every(function (b) { return ws.indexOf(b) >= 0; }); };
    var mine = (models || []).filter(function (m) { return hasAll(words(m)); });
    if (!mine.length) mine = (models || []).filter(function (m) { return words(m)[0] === base[0]; });
    return mine.map(function (m) { var r = fit(f, words(m).filter(function (w) { return base.indexOf(w) < 0; }), true); return { model: m, score: r.score, bad: r.bad }; })
      .sort(function (a, b) { return (a.bad - b.bad) || (b.score - a.score) || a.model.length - b.model.length; });
  }
  /** Which models' versions to ask for: the plausible ones (never more than 6). */
  function modelsToAsk(ranked) {
    var ok = ranked.filter(function (r) { return !r.bad; }), top = ok.length ? ok[0].score : 0;
    return (ok.length ? ok : ranked).filter(function (r) { return r.score >= top - 0.5; }).slice(0, 6).map(function (r) { return r.model; });
  }
  /**
   * Every version Tire Rack has for the car ([{model, clar}]), best first, and whether the best is certain enough to
   * use without asking: only one version, or your trim (plus drive / engine / body where they're named) points to one.
   */
  function pickVersion(c, versions) {
    var base = words(baseModel(c)), f = trFacts(c);
    var ranked = (versions || []).map(function (v) {
      var r = fit(f, words(v.model + ' ' + (v.clar || '')).filter(function (w) { return base.indexOf(w) < 0; }));
      return { model: v.model, clar: v.clar || '', score: r.score, bad: r.bad };
    }).sort(function (a, b) { return (a.bad - b.bad) || (b.score - a.score) || (a.model + a.clar).length - (b.model + b.clar).length; });
    var a = ranked[0], b = ranked[1];
    var sure = !!(a&&!a.bad&&(ranked.length === 1 || f.trim.length && a.score >= 2 && (!b || b.bad || a.score - b.score >= 0.5)));
    return { ranked: ranked, best: a || null, sure: sure };
  }
  /** Brave's answer about the spare -> 'full' | 'compact' | 'kit' | 'runflat' | 'none' | null (can't tell). */
  function parseSpare(text) {
    var t = String(text || '').toLowerCase().replace(/\s+/g, ' ');
    if (!t) return null;
    if (/full[- ]size (matching )?spare|full-size spare|full size spare/.test(t) && !/(no|not|doesn'?t|does not)( come with| have| include)? (a )?full[- ]size spare/.test(t)) return 'full';
    if (/compact spare|temporary spare|space[- ]saver|donut|mini[- ]spare|t-type spare/.test(t)) return 'compact';
    if (/run[- ]flat/.test(t) && /(no|without|instead of a) spare/.test(t)) return 'runflat';
    if (/(repair|inflator|sealant|mobility|fix-a-flat|tire service) kit/.test(t) || /tire (sealant|inflator)/.test(t)) return 'kit';
    if (/(does not|doesn'?t|did not|didn'?t) (come with|have|include) (a )?spare|no spare tire/.test(t)) return 'none';
    return null;
  }
  // ---------- the spare, read by the rating model (all-MiniLM) from Brave's answer ----------
  // The model compares meaning, not words, but it can't read "not": so the answer is cut into clauses, the ones that say
  // what the car doesn't have ("not a full-size spare", "instead of a spare") are set aside, and each remaining clause
  // is compared with a few examples of each kind. Tested on real Brave answers (tests/tires.test.js has them).
  var SPARE_EX = {
    full: ['a full-size spare tire', 'a full-size matching spare wheel and tire', 'the spare is the same size as the other tires'],
    compact: ['a compact temporary spare tire', 'a donut spare', 'a space-saver mini spare tire'],
    kit: ['a tire repair kit with sealant and an air compressor', 'a tire sealant and inflator kit', 'a fix-a-flat tire mobility kit'],
    runflat: ['run-flat tires', 'runflat tires with no spare', 'run-flat tires let you drive after a puncture'],
    generic: ['it comes with a spare tire', 'the spare is located under the floor', 'a jack and lug wrench are included'],
    // not what it has: a spare you can buy or add (the tip under "What your car has"), room left for one
    optional: ['owners can buy a spare tire separately', 'a spare tire is available as an optional accessory', 'the car has room for a spare but none is included']
  };
  // "it doesn't come with a spare" (not "not a full-size spare"): then only a kit, run-flats or nothing can be the answer
  var SPARE_NONE = /\b(?:does not|doesn'?t|did not|didn'?t|do not|don'?t|will not|won'?t)\s+(?:come|ship)?\s*(?:standard\s+|equipped\s+)?(?:with|include|have)\s+(?:a\s+|an\s+)?spare\b|\bno spare(?: tire)?\b|\bwithout a spare\b|\b(?:instead of|rather than|in place of)\s+(?:a\s+)?spare\b|\bomit(?:s|ted)?\s+(?:the\s+)?(?:spare|tire itself)/i;
  // a spare you could have anyway: buy it separately, an option, room and mounts for one
  var SPARE_OPT = /\b(?:purchase|buy|order|add)\w*\b[^.]{0,40}\b(?:separately|spare)\b|available as an? (?:\w+ )?(?:optional|option|accessory|extra)|if you buy|recessed well|well (?:where|for)|spare (?:tire )?well|can be (?:installed|fitted)|\boptional (?:spare|accessory)|can be (?:added|purchased|bought|ordered)|(?:desire|want|need) a spare|aftermarket|designated space|threaded receptor|(?:room|space|well) for a spare|donor|sourced from/i;
  var SPARE_NEG = /\b(not|no|never|without|neither|nor)\b|n't\b/i;
  var SPARE_INSTEAD = /\b(?:instead of|rather than|in place of)\s+(?:a|an|the)?\s*[\w -]*?\b(?:spare(?: tire)?|tire|wheel)\b/gi;
  /** Brave's answer -> {pos: clauses saying what the car has, negSpare: it says there's no spare somewhere}. */
  function spareClauses(text) {
    var t = String(text || '').replace(/^answer with ai\s*/i, '');
    SPARE_INSTEAD.lastIndex = 0; var instead = SPARE_INSTEAD.test(t); SPARE_INSTEAD.lastIndex = 0;
    var cs = t.replace(SPARE_INSTEAD, ' ').replace(/\([^)]*\)/g, ' ').split(/[.;:!?]|,\s*(?=(?:instead|but|not|so|which|and it|while)\b)/i)
      .map(function (x) { return x.replace(/\s+/g, ' ').trim(); }).filter(function (x) { return x.length > 6; }).slice(0, 8);
    var opt = cs.filter(function (c) { return !SPARE_NEG.test(c) && SPARE_OPT.test(c); });
    return { pos: cs.filter(function (c) { return !SPARE_NEG.test(c) && opt.indexOf(c) < 0; }), opt: opt, noSpare: SPARE_NONE.test(t),
      runflat: /\brun[- ]?flat/i.test(t) && !/\b(?:not|no|without)\s+(?:\w+\s+)?run[- ]?flat/i.test(t),     // "run-flat tires and no spare" is one clause the model never sees
      negSpare: instead || cs.some(function (c) { return SPARE_NEG.test(c) && /spare/i.test(c); }) };
  }
  // ---------- the tip under "What your car has": a spare the car could have anyway ----------
  var BULB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-1H9v1zm3-19a7 7 0 0 0-4 12.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.26A7 7 0 0 0 12 2z"/></svg>';
  // The on-phone model can't write, but it can tell which of these the answer says (and the words back it up); the tip
  // is then said in a few words of the app's own, so it's short and never sounds like you'd give up trunk space.
  var TIP_EX = {
    well: ['the car has a dedicated spare tire well and mount in the trunk', 'there is a built-in space and hold-down bolt for a spare tire', 'the trunk has a spot made for a spare tire'],
    buy: ['you can buy a spare tire separately', 'a spare tire is available as an optional accessory', 'owners can purchase a spare tire kit from the dealer'],
    donor: ['a spare from another model of the same brand fits', 'compatible spare wheels can be sourced from other models', 'donor parts from other cars can be used']
  };
  var TIP_WORDS = { well: /designated space|threaded receptor|spare (?:tire )?well|recessed well|hold[- ]down|(?:room|space|spot|well) (?:for|where) (?:a|the|an?)?\s*(?:\w+ )?spare|dedicated space/i,
    buy: /\b(?:purchase|buy|order)\w*\b|optional|accessory|aftermarket|available|can be installed/i, donor: /donor|sourced from|from other (?:\w+ )?models|compatible/i };
  /** The facts its clauses state: {well, buy, donor, size}. scores: the model's {well, buy, donor} per opt clause, or null. */
  function tipFacts(sc, scores) {
    var f = {}, txt = (sc.opt || []).join('. ');
    (sc.opt || []).forEach(function (c, i) {
      var o = scores && scores[i];
      Object.keys(TIP_WORDS).forEach(function (k) {
        // the words decide alone without the model; with it, the model has to agree (or be sure on its own)
        // the built-in spot needs its words (a wrong one would promise trunk space that isn't there); the others: the
        // model when it's sure and that's the clause's main point, or the words with the model not against them
        var w = TIP_WORDS[k].test(c), m = o ? o[k] : null, top = o && m >= Math.max(o.well, o.buy, o.donor);
        if (m == null ? w : k === 'well' ? (w && m >= 0.4) : ((top && m >= 0.62) || (w && m >= 0.4))) f[k] = true;
      });
    });
    var sz = /\b(T?\d{3}\/\d{2}\s?[A-Z]?\d{2})\b/.exec(txt); if (sz) f.size = sz[1].replace(/\s/g, '');
    return f;
  }
  /** The tip, in a sentence or two: "The trunk has a built-in spot for a spare, just no tire. You can add a temporary spare (T125/70D17)." */
  function spareTip(sc, scores) {
    var f = tipFacts(sc, scores), out = [];
    // Buying a spare alone is not useful advice unless the vehicle has a place made for one.
    if (!f.well) return '';
    if (f.well) out.push('The trunk has a built-in spot for a spare, just no tire in it.');
    var opt = /optional|accessory|dealer/i.test((sc.opt || []).join(' '));
    if (f.buy || f.size) out.push('You can add ' + (f.size ? 'a temporary spare (' + f.size + ')' : 'a spare') + (opt && !f.size ? ' as an optional accessory' : '') + (f.donor ? ', or a matching one from another model' : '') + '.');
    else if (f.donor) out.push('A matching spare from another model can fit.');
    else out.push('You can add a compatible spare after checking fitment.');
    return out.join(' ');
  }
  /**
   * The kind from the model's scores ([{full, compact, kit, runflat, generic}] per clause, or null with no model) and the
   * clauses: the model when it's sure (0.55+, and the clause isn't just "it has a spare"), else the words in what it
   * has, else "no spare" when it says so, else null (you pick). -> {kind, by: 'ai' | 'words' | null, score}
   */
  function pickSpare(scores, sc) {
    var best = null, kinds = sc.noSpare ? ['kit', 'runflat'] : ['full', 'compact', 'kit', 'runflat'];
    (scores || []).forEach(function (o) {
      if (!o) return;
      if (o.optional != null && o.optional >= Math.max(o.full, o.compact, o.kit, o.runflat)) return;    // about a spare it could have, not one it has
      kinds.forEach(function (k) { if (o[k] >= 0.55 && o[k] >= o.generic - 0.02 && (!best || o[k] > best.score)) best = { kind: k, by: 'ai', score: Math.round(o[k] * 1000) / 1000 }; });
    });
    if (best) return best;
    var w = parseSpare(sc.pos.join('. '));
    if (w && sc.noSpare && kinds.indexOf(w) < 0) w = null;      // "doesn't come with a spare": a mention of one isn't the answer
    if (w && w !== 'none') return { kind: w, by: 'words', score: null };
    if (sc.noSpare && sc.runflat) return { kind: 'runflat', by: 'words', score: null };
    return sc.noSpare || sc.negSpare || w === 'none' ? { kind: 'none', by: scores ? 'ai' : 'words', score: null } : { kind: null, by: null, score: null };
  }
  var SPARE_LEAD = /^\s*(?:answer with ai\s*)?(?:[*_#>\s]*)(full[- ]size spare|compact (?:temporary )?spare|temporary spare|repair kit|tire repair kit|run[- ]flat tires|no spare)\b/i;
  /** The answer's first phrase, when Brave followed the question's format -> kind, else null. */
  function spareLead(text) {
    var m = SPARE_LEAD.exec(String(text || '')); if (!m) return null;
    var w = m[1].toLowerCase();
    return /full/.test(w) ? 'full' : /compact|temporary/.test(w) ? 'compact' : /kit/.test(w) ? 'kit' : /run/.test(w) ? 'runflat' : 'none';
  }
  /** Its own short sentence about adding a spare (the tip in the AI's words), when it wrote one. */
  function leadTip(text) {
    // its sentences, not its headings ("Adding a Spare Tire" sits on a line of its own)
    var ss = String(text || '').replace(/^\s*answer with ai\s*/i, '').split(/(?<=[.!?])\s+|\n+/).map(function (x) { return x.trim(); })
      .filter(function (x) { return /[.!?]$/.test(x); }).slice(1, 5);
    var t = ss.filter(function (x) { return /\bspare\b/i.test(x) && /\b(?:add|added|buy|bought|purchas\w*|install\w*|available|optional|accessory|fit|fits|size)\b/i.test(x) &&
      /\b(?:dedicated|built-in|spare (?:tire )?well|trunk well|storage well|recessed well|hold[- ]down)\b/i.test(x) && x.length <= 180; })[0];
    return t ? t.replace(/\s*\[\d+\]/g, '').trim() : '';
  }
  /** What a car with no spare has instead, said anywhere in the answer -> 'kit' | 'runflat' | null ("no repair kit" isn't one). */
  function instead(text) {
    var t = String(text || '').toLowerCase().replace(/\s+/g, ' ');
    var neg = /\b(?:no|not|without|doesn'?t (?:come with|have|include)|does not (?:come with|have|include))\s+(?:a\s+)?(?:tire\s+)?(?:repair|inflator|sealant|mobility)/;
    if (/(?:repair|inflator|sealant|mobility|fix-a-flat|tire service) kit|tire (?:sealant|inflator)|sealant and (?:an )?(?:air )?(?:compressor|inflator)/.test(t) && !neg.test(t)) return 'kit';
    if (/run[- ]flat tires?/.test(t) && !/\b(?:no|not|without)\s+run[- ]flat/.test(t)) return 'runflat';
    return null;
  }
  /**
   * The answer opened with "Compact spare" / "Full-size spare", but its own words go on to say the car doesn't come with
   * a spare as standard (seen on a 2025 Blazer LT: "does not come with a spare tire as standard equipment; instead, it
   * is equipped with a tire inflator kit … A 16-inch compact spare … is available as a factory-installed option"). The
   * body wins: what it has instead (kit / run-flat), else none. -> that kind, or null when the opener stands.
   */
  function leadOverruled(text, lead) {
    if (lead !== 'full' && lead !== 'compact') return null;
    var body = String(text || '').replace(/^\s*answer with ai\s*/i, '').replace(/^[^.!?]*[.!?]\s*(?:(?:located|stored|location)[^.!?]*[.!?]\s*)?/i, '');   // past the opener (and its location line)
    if (!SPARE_NONE.test(body) && !/\bnot (?:included|standard)\b[^.]{0,40}\bspare\b|\bspare\b[^.]{0,40}\b(?:is|was) (?:not standard|optional|an option)\b/i.test(body)) return null;
    return instead(body) || 'none';
  }
  // The other versions of a model an answer can wander onto ("The 2025 Blazer 2LT (gasoline model) comes with a compact
  // spare … For the 2025 Blazer EV 2LT, the answer is No spare", opening with the EV's "No spare."): the earliest named wins
  var VARIANTS = [['gas', /\bgas(?:oline)?(?:[- ]powered)?\b|\bnon[- ]?EV\b|\binternal[- ]combustion\b|\bdiesel\b/i], ['phev', /\bplug-in(?: hybrid)?\b|\bPHEV\b/i],
    ['hybrid', /\bhybrid\b/i], ['ev', /(?<!non[- ]?)\b(?:EV|BEV)s?\b|\b(?:battery|all)[- ]electric\b|\belectric (?:model|version|vehicle|variant)\b/]];
  var ASIDE = /,?\s*\b(?:unlike|whereas|compared (?:to|with)|as opposed to|while the)\b.*$/i;
  function variantOf(s) {
    var best = null, at = Infinity;
    VARIANTS.forEach(function (v) { var m = v[1].exec(s); if (m && m.index < at) { at = m.index; best = v[0]; } });
    return best;
  }
  function powerVariant(power) { return power === 'ev' ? 'ev' : power === 'phev' ? 'phev' : power === 'hybrid' ? 'hybrid' : power === 'h2' ? null : 'gas'; }
  /** One sentence's kind of spare -> 'full' | 'compact' | 'kit' | 'runflat' | 'none' | null. */
  function sentenceKind(s) {
    var l = String(s || '').toLowerCase();
    if (/\bno spare\b|\b(?:not|never) (?:come|equipped|offered) with a (?:\w+ )?spare\b|\b(?:does not|doesn'?t|do not|don'?t) (?:come with|have|include|get) a (?:\w+ )?spare\b|\bwithout a (?:\w+ )?spare\b|\bspare (?:tire )?is not (?:standard|included)\b/.test(l)) return instead(s) || 'none';
    var f = l.search(/full[- ]size spare/), k = l.search(/(?:compact|temporary|donut|space[- ]saver|mini)(?: temporary)?(?: spare| tire)/);
    if (f >= 0 || k >= 0) return f >= 0 && (k < 0 || f < k) ? 'full' : 'compact';
    return instead(s);
  }
  /**
   * An answer about several versions of the model (gas and EV, hybrid and gas …) -> only what it says about this car's:
   * {mixed, text, kind}. Sentences take the version they name first (an "unlike the EV …" aside doesn't count), or keep
   * the one before them; a sentence naming none, before any is named, is about the car in general. When it's mixed, the
   * opener isn't trusted (it may be the other version's): kind = the first of this version's sentences that says one,
   * else the first general one. Not mixed: {mixed: false, text} unchanged.
   */
  function forThisCar(text, power) {
    var ours = powerVariant(power), t = String(text || '');
    if (!ours) return { mixed: false, text: t };
    var ss = t.replace(/^\s*answer with ai\s*/i, '').split(/(?<=[.!?])\s+|\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    var cur = null, rows = ss.map(function (s) { var main = s.replace(ASIDE, '').trim() || s, v = variantOf(main); if (v) cur = v; return { s: main, v: cur }; });
    if (!rows.some(function (r) { return r.v && r.v !== ours; }) || !rows.some(function (r) { return r.v === ours; })) return { mixed: false, text: t };
    var kept = rows.filter(function (r) { return !r.v || r.v === ours; }), kind = null;
    kept.filter(function (r) { return r.v === ours; }).concat(kept.filter(function (r) { return !r.v; })).some(function (r) { kind = sentenceKind(r.s); return !!kind; });
    var out = kept.map(function (r) { return /[.!?:;]$/.test(r.s) ? r.s : r.s + '.'; }).join(' ');
    return { mixed: true, text: out, kind: kind === 'none' ? instead(out) || 'none' : kind };   // "No spare. … an inflator kit"
  }
  /** The answer's own sentence saying a spare was optional (on some trims, as an option or a package), for the tip. */
  function optTip(text) {
    var ss = String(text || '').replace(/^\s*answer with ai\s*/i, '').split(/(?<=[.!?])\s+|\n+/).map(function (x) { return x.trim(); }).filter(function (x) { return /[.!?]$/.test(x); });
    var t = ss.filter(function (x) { return /\bspare\b/i.test(x) && /\b(?:optional|option|available on|some trims|certain trims|depend\w*|varies|package)\b/i.test(x) && !/^(?:no spare|full[- ]size spare|compact spare|repair kit|run[- ]flat tires)\.?$/i.test(x) && x.length <= 220; })[0];
    return t ? t.replace(/\s*\[\d+\]/g, '').trim() : '';
  }
  // ---------- rolling resistance and mileage (0.0.426; sources and numbers: docs/TIRE_FUEL_ECONOMY.md) ----------
  // A tire's rolling resistance compared with a typical replacement all-season (1). NHTSA's 2009 lab tests (DOT HS 811 119,
  // 25 models) found winter tires no higher than same-size all-seasons (2 tires: 0.94x), a UHP summer 1.08x, and the spread
  // inside one category larger than between categories; light-truck on/off-road (all-terrain) tires 1.06-1.11x their
  // on-road LT siblings in the lab, but Tire Rack's on-vehicle pair cost 3.2% mpg (tread mass and squirm count too), so
  // all-terrain is 1.25 here (3% highway with the measured elasticity), rugged/mud scaled up from it. Fuel-saving lines
  // about 15% lower (Goodyear Integrity 0.68-0.87x in the same tests), run-flats at least 20% higher (TRB SR 286 p. 63).
  // Rolling resistance falls about 20% as the tread wears down to 2/32 (SR 286 p. 45 and ch. 4; NHTSA Phase 2). Null: unknown.
  var RR_TYPES = [[/trailer/, null], [/mud|maximum traction/, 1.5], [/rugged/, 1.35], [/terrain|off.?road/, 1.25],
    [/summer|max(imum)? performance|ultra high|extreme|competition|racetrack/, 1.08],
    [/all-weather|all weather|studless|winter|snow|ice|high performance|performance all|touring|highway|all-season|all season|passenger/, 1]];
  var RUNFLAT = /run.?flat|\brft\b|\bzp\b|\bssr\b|\bdsst\b|\broff\b|\beufonic\b/i;
  function rrOf(t, depth) {
    if (!t) return null;
    var ty = String(t.type || '').toLowerCase(), name = String((t.brand || '') + ' ' + (t.model || '')), f = null;
    if (!ty && !t.model) return null;
    for (var i = 0; i < RR_TYPES.length; i++) if (RR_TYPES[i][0].test(ty)) { f = RR_TYPES[i][1]; break; }
    if (f === null && /trailer/.test(ty)) return null;
    if (f == null) f = 1;
    if (ECO.test(name)) f *= 0.85;
    if (RUNFLAT.test(name)) f *= 1.2;
    var nd = +t.newDepth || newDepth(t.type);
    if (depth > 0 && nd > 2) f *= 1 - 0.2 * Math.max(0, Math.min(1, (nd - depth) / (nd - 2)));
    return f;
  }
  /** The car's road tires against the tires its rating was measured on (factory tires: 0.9 of a typical replacement, an
   *  EV's 0.85). specs/depths per tire. -> {ratio, n, of} or null when no tire is known. */
  function rrRatio(specs, depths, ev) {
    var got = specs.map(function (s, i) { return rrOf(s, depths && depths[i]); }).filter(function (x) { return x != null; });
    if (!got.length) return null;
    var avg = got.reduce(function (a, b) { return a + b; }, 0) / got.length;
    return { ratio: avg / (ev ? 0.85 : 0.9), n: got.length, of: specs.length };
  }
  /** Fuel use per mile changes by elasticity × the rolling resistance change, as NHTSA measured on a car on a dynamometer
   *  (DOT HS 811 154 Table 19: city FTP 0.102, highway FET 0.113, high-speed US06 0.132): 0.10 city, 0.12 highway
   *  (real highways run faster than the FET). -> mileage multipliers {city, hwy, comb}. */
  var RR_E = { city: 0.10, hwy: 0.12 };
  function rrMileage(ratio) {
    if (!(ratio > 0)) return { city: 1, hwy: 1, comb: 1 };
    var c = 1 / (1 + RR_E.city * (ratio - 1)), h = 1 / (1 + RR_E.hwy * (ratio - 1));
    return { city: c, hwy: h, comb: 1 / (0.55 / c + 0.45 / h) };
  }
  var TireMath = { extraAxles:extraAxles,axleKeys:axleKeys,dualPairs:dualPairs,heavyType:heavyType,catalogSize:catalogSize,byDepth:byDepth,dotDate:dotDate,dotOk:dotOk,ageYears:ageYears,spareDot:spareDot,ageStatus:ageStatus,forThisCar:forThisCar,sentenceKind:sentenceKind,variantOf:variantOf,leadOverruled:leadOverruled,sameNeeds:sameNeeds,sameDepth:sameDepth,newDepth: newDepth, lifeMiles: lifeMiles, estimate: estimate, status: status, split: split, normSize: normSize, ROT: ROT,
    CORNERS: CORNERS, corners: corners, worst: worst, positions: positions, missing: missing, needs: needs, depthAt: depthAt, hooked: hooked, warrantyOf: warrantyOf, rotation: rotation, treadDiff: treadDiff, TD_LIMIT: TD_LIMIT, fuelOf: fuelOf, fuelScore: fuelScore, parseSpare: parseSpare, spareLead: spareLead, leadTip: leadTip, optTip: optTip, instead: instead, spareClauses: spareClauses, pickSpare: pickSpare, spareTip: spareTip, tipFacts: tipFacts, SPARE_EX: SPARE_EX, TIP_EX: TIP_EX,
    rrOf: rrOf, rrRatio: rrRatio, rrMileage: rrMileage, RR_E: RR_E,
    hue: hue, trFacts: trFacts, rankModels: rankModels, modelsToAsk: modelsToAsk, pickVersion: pickVersion, twGood: twGood, tracGood: tracGood, tempGood: tempGood, depthGood: depthGood };
  function generalized(t){return !!t&&!(+t.warrantyMi>0)&&!(t.type&&t.brand&&t.model);}
  function spareLocation(text){var found=new Set();String(text||'').replace(/\s+/g,' ').trim().split(/[.!?;]+/).forEach(function(s){
    s=s.replace(/(?:with\s+)?(?:an?\s+)?optional(?:\s+(?:hard|soft|spare|tire|wheel))*\s+cover/ig,'').replace(/(?:may|can|could)\s+(?:have|use|include)\s+(?:an?\s+)?(?:spare\s+tire\s+)?cover/ig,'').replace(/(?:the\s+)?(?:spare\s+tire\s+)?cover\s+(?:is|may be|can be)\s+optional/ig,'');
    s=s.replace(/\bnot\s+(?:(?:located|stored|mounted|housed)\s+)?(?:under|inside|beneath|rear)[^,;]*(?=,|$)/ig,'');
    if(/optional|can (?:be )?(?:added|installed)|may|could|depending on|aftermarket|no spare|without a spare/i.test(s))return;
    if(/inside(?: (?:the )?(?:vehicle|car|cargo))?|(?:in|under|beneath|underneath) (?:the )?(?:trunk|cargo|luggage)(?: area| compartment)?(?: floor)?|dedicated (?:storage|compartment|spot) inside/i.test(s))found.add('inside');
    if(/(?:under|beneath|underneath) (?:the )?(?:vehicle|car|van|truck|rear of the vehicle)\b|underbody|underside/i.test(s))found.add('under');
    if(/rear[- ]mounted|rear[- ]exterior|(?:on|to) (?:the )?(?:exterior )?rear (?:door|tailgate|swing[- ]?gate|carrier)|mounted (?:externally |outside )?(?:on|at) (?:the )?rear|(?:exterior|externally|outside)[^.;]*\brear\b|rear[- ]door[- ]mounted|tailgate[- ]mounted/i.test(s))found.add('rear');
  });return found.size===1?Array.from(found)[0]:'';}
  function locationName(v){return v==='inside'?'Dedicated storage inside the vehicle':v==='under'?'Under the vehicle':v==='rear'?'Outside, rear-mounted':'';}
  TireMath.generalized=generalized;TireMath.spareLocation=spareLocation;
  TireMath.axlePositions=axlePositions;TireMath.moveAxle=moveAxle;TireMath.trailerGeometry=trailerGeometry;TireMath.normalizeTrailer=normalizeTrailer;TireMath.tireFootprint=tireFootprint;TireMath.fillTrailerSizes=fillTrailerSizes;
  root.TireMath = TireMath;
  if (typeof module !== 'undefined' && module.exports) module.exports = TireMath;
  if (!root.document) return;                                   // Node: the math only

  // ---------- the card ----------
  var A = root.__app, S = A.S, N = A.N, $ = A.$, esc = A.esc, LG = root.FLog || { info: function () {}, warn: function () {} };
  var TR = 'https://www.tirerack.com/tires/';
  // Baseline categories from Tire Rack's category/results filters (2026-10-15).
  // Always union with the live catalog: a future category must not disappear.
  var TYPES = ['All-season','All-weather (snow-rated)','Summer','Winter','All-terrain','Mud-terrain','Touring all-season',
    'Passenger All-Season','Standard Touring All-Season','Grand Touring All-Season','Grand Touring Summer','Crossover/SUV Touring All-Season','Highway All-Season','Commercial All-Season','Commercial Steer','Commercial Drive','Commercial All-Position','Commercial Trailer',
    'Extreme Performance Summer','Max Performance Summer','Ultra High Performance Summer','Ultra High Performance All-Season','High Performance Summer','High Performance All-Season','Street/Sport Truck All-Season','Street/Sport Truck Summer',
    'On-Road All-Terrain','Off-Road All-Terrain','Commercial All-Terrain','Rugged All-Terrain','Off-Road Maximum Traction',
    'Studless Ice & Snow','Studdable Winter / Snow','Performance Winter / Snow','Light Truck/SUV Studless Ice & Snow','Light Truck/SUV Studdable Winter / Snow','Light Truck/SUV Performance Winter / Snow',
    'Racetrack & Autocross Only','Wet Racetrack & Autocross Only','Streetable Track & Competition','Drag Racing','Classic','Trailer','Spare'];
  var RETRY_H = 6, LIST_DAYS = 30, CATALOG_VERSION = 5;
  var host = null, call = null, onChange = function () {}, busy = {}, open = {};
  function G() { return root.Garage; }
  function save() { A.save(); }
  function tires(c) { c.tires = c.tires || {};if(!c.tires.corners)c.tires.corners={split:false};if(c.tires.corners.split==null)c.tires.corners.split=false; if (!c.tires.tread) c.tires.tread = { mode: 'miles', miles: '', rotated: '' }; return c.tires; }
  function base(c) { return baseModel(c); }
  /** Tire Rack's lists for this car (its model names, and the versions of the ones asked about) are kept per year / make / model. */
  function verKey(c) { return ['v4', c.year, c.make, base(c)].join('|'); }
  function trOf(c) { var t = tires(c); return t.tr && t.tr.key === verKey(c) ? t.tr : null; }
  /** The version picked (by you, or matched from your trim): Tire Rack's model and clarifier names. */
  function basis(c) { var f = trFacts(c); return [f.drive, f.cyl, f.body, f.trim.join(' '),f.drw].join('|'); }
  function ver(c) { var t = tires(c), v = t.trVer; return v && v.key === verKey(c) && !(v.auto && v.basis !== basis(c)) ? v : null; }   // a match from details you've since changed is redone
  function verName(v) { return v ? v.model + (v.clar ? ' ' + v.clar : '') : ''; }
  function carQ(c, v) { return 'autoMake=' + encodeURIComponent((trOf(c) && trOf(c).make) || c.make) + '&autoYear=' + encodeURIComponent(c.year) + '&autoModel=' + encodeURIComponent(v.model) + (v.clar ? '&autoModClar=' + encodeURIComponent(v.clar) : ''); }
  function sizeUrl(c, v) { return TR + 'SelectTireSize.jsp?' + carQ(c, v); }
  function listUrl(c, size) {
    var m = /^(\d{3})\/(\d{2})R(\d{2})$/.exec(size); if (!m) return '';      // not a truck's R22.5: Tire Rack has none
    // The replacement catalog is by size. Vehicle cookies/clarifiers can otherwise narrow it to an OE subset.
    return TR + 'TireSearchResults.jsp?width=' + m[1] + '/&ratio=' + m[2] + '&diameter=' + m[3];
  }
  function recent(x, h) { return x && Date.now() - x.t < h * 3600e3; }
  /** Every version known so far: [{model, clar}] (a model with no clarifiers is one version). */
  function versionsOf(tr, only) {
    var out = [];
    Object.keys((tr && tr.clars) || {}).forEach(function (m) { if (only && m !== only) return; var L = tr.clars[m] || []; if (!L.length) out.push({ model: m, clar: '' }); L.forEach(function (x) { out.push({ model: m, clar: x }); }); });
    return out;
  }
  var VER_DAYS = 60;
  var trQueue = Promise.resolve();
  var TR_RETRY = ['timeout', 'network', 'http', 'empty', 'unreadable', 'error'], TR_TRIES = [2000, 6000];
  function tireRead(args) {
    var end = typeof root !== 'undefined' && root.Tasks ? root.Tasks.begin('tire-rack', { text: 'Looking up tires (Tire Rack)', priority: -5, quiet: true }) : function () {};
    // All cars and trailer sizes share one native Tire Rack WebView; never navigate it over an unfinished request.
    var job = trQueue.then(function () {
      var started = Date.now();
      LG.info('car', 'Tire Rack lookup started: ' + args.step, args);
      // a hiccup (timeout, connection, site error, an unreadable page) is tried again twice, a little later each time;
      // a check or "currently unavailable" (blocked) never is, and neither is a real answer ("unknown" / no results)
      var attempt = function (n) {
        return call('siteRead', 'tirerack', JSON.stringify(args)).then(function (r) {
          r = r || { error: 'Tire Rack returned no answer', code: 'empty' };
          var again = !r.blocked && r.error && TR_RETRY.indexOf(r.code || 'error') >= 0 && !/Native bridge/i.test(r.error) && n < TR_TRIES.length;
          LG[r.blocked || r.error ? 'warn' : 'info']('car', 'Tire Rack lookup finished: ' + args.step,
            { elapsedMs: Date.now() - started, code: r.blocked ? 'blocked' : r.code || (r.unknown ? 'unknown' : 'ok'), error: r.error, detail: r.detail, attempt: n + 1, retry: again });
          if (!again) return r;
          return new Promise(function (ok) { setTimeout(ok, TR_TRIES[n]); }).then(function () { return attempt(n + 1); });
        });
      };
      return attempt(0);
    });
    trQueue = job.catch(function () {}); trQueue.then(end);
    return job.catch(function (e) { return { error: String(e && e.message || e), code: 'bridge' }; });
  }
  function failure(r) { return r.blocked ? 'blocked' : r.code || (r.unknown ? 'unknown' : 'error'); }
  function failureText(x) {
    if (x.failed === 'blocked') return 'Tire Rack restricted this request or showed a security check. Gasket stopped the lookup.';
    if (x.failed === 'timeout') return 'Tire Rack took too long to respond. The lookup has stopped.';
    if (x.failed === 'network') return 'Could not connect to Tire Rack. Check your connection and try again.';
    if (x.failed === 'unreadable') return 'Tire Rack responded, but Gasket could not read the expected results.';
    if (x.failed === 'http') return 'Tire Rack returned a site error' + (x.error ? ': ' + x.error : '.') ;
    if (x.failed === 'none') return 'Tire Rack returned no matching results.';
    return 'Tire Rack lookup failed' + (x.error ? ': ' + x.error : '.');
  }

  /**
   * Tire Rack, in the background, for a car with no size yet: its model names for the year and make (one request), the
   * versions of the likely ones (a few requests, spaced out), your version (matched from the trim, drive, engine and body,
   * or picked by you when that isn't certain), then that version's factory size; once there's a size, the tires sold in it.
   */
  function lookup(c) {
    var t = tires(c); if (!call || !N.siteRead) return;
    var vk = verKey(c), tr = trOf(c);
    if (!t.size && c.year && c.make && base(c)) {
      if (busy[c.id]) return;
      // 1. Tire Rack's model names for the year and make
      if (!tr || (!tr.failed && !(tr.models || []).length) || (tr.failed && !recent(tr, RETRY_H)) || (!tr.failed && Date.now() - tr.t > VER_DAYS * 864e5)) {
        busy[c.id] = 'versions'; t.tr = { key: vk, t: Date.now(), models: [], clars: {} };
        tireRead({ url: TR + 'brands', step: 'models', make: c.make, year: c.year }).then(function (r) {
          busy[c.id] = false; r = r || {};
          if (vk !== verKey(c)) { lookup(c); return; }
          var mine = r.models ? rankModels(c, r.models) : [];
          t.tr = { key: vk, t: Date.now(), make: r.make || c.make, models: mine.length?mine.map(function (x) { return x.model; }):r.models||[], unmatched:!mine.length, clars: {}, failed: r.blocked || !r.models ? failure(r) : !r.models.length ? 'none' : '', error: r.error };
          LG.info('car', 'Tire Rack models: ' + (t.tr.models.join(', ') || t.tr.failed));
          save(); redraw(c); if (!t.tr.failed) lookup(c);
        });
        redraw(c); return;
      }
      if (tr.failed) return;
      // A naming mismatch is not proof of absent fitment. Offer the make's models, but never guess a substitute.
      if(tr.unmatched&&!t.trWant&&!ver(c))return;
      // 2. the versions of the likely models (or of the one you picked), two at a time, until your version is certain
      var v = ver(c), pick = pickVersion(c, versionsOf(tr, t.trWant || null));
      if (!v && t.trWant && tr.clars[t.trWant] && pick.ranked.length === 1) { v = t.trVer = { key: vk, model: pick.best.model, clar: pick.best.clar, auto: false }; }
      if (!v && !t.trWant && pick.sure) { v = t.trVer = { key: vk, model: pick.best.model, clar: pick.best.clar, auto: true, basis: basis(c) }; LG.info('car', 'Tire Rack version matched: ' + verName(v)); }
      if (!v) {
        var plan = t.trWant ? [t.trWant] : modelsToAsk(rankModels(c, tr.models)), f = trFacts(c);
        var next = plan.filter(function (m) { return !tr.clars[m]; }).slice(0, 2);
        var auto = t.trWant || f.trim.length || plan.length <= 2;     // no trim and many models: you pick the model first
        if (next.length && auto && !(tr.clarFail && recent({ t: tr.clarFail }, RETRY_H))) {
          busy[c.id] = 'versions';
          tireRead({ url: TR + 'brands', step: 'clars', make: tr.make || c.make, year: c.year, models: next }).then(function (r) {
            busy[c.id] = false; r = r || {};
            if (tr !== trOf(c)) { lookup(c); return; }
            Object.keys(r.clars || {}).forEach(function (m) { tr.clars[m] = r.clars[m]; });
            if (r.blocked || r.error) { tr.clarFail = Date.now(); tr.clarError = { failed: failure(r), error: r.error }; }
            else { delete tr.clarFail; delete tr.clarError; }
            LG.info('car', 'Tire Rack versions: ' + next.map(function (m) { return m + (tr.clars[m] ? ' (' + (tr.clars[m].join(', ') || 'one') + ')' : ' (' + (r.blocked ? 'blocked' : 'no answer') + ')'); }).join('; '));
            save(); redraw(c); if (!r.blocked && !r.error) lookup(c);
          });
          redraw(c);
        }
        return;
      }
      // 3. its factory size
      var key = vk + '|' + verName(v);
      if (t.sizeLookup && t.sizeLookup.key === key && (t.sizeLookup.found || (t.sizeLookup.failed && recent(t.sizeLookup, RETRY_H)))) return;
      busy[c.id] = 'size'; t.sizeLookup = { key: key, t: Date.now() };
      // a model with no versions only answers through Tire Rack's vehicle menu (its size page says "currently unavailable")
      var ask = v.clar ? { url: sizeUrl(c, v), step: 'size' } : { url: TR + 'brands', step: 'oesize', make: (tr && tr.make) || c.make, year: c.year, model: v.model, clar: '' };
      tireRead(ask).then(function (r) {
        busy[c.id] = false; r = r || {};
        if (!ver(c) || key !== verKey(c) + '|' + verName(ver(c)) || t.sizeSrc === 'user') { lookup(c); return; }
        if (r.factory && r.factory.length) {
          t.sizeLookup = { key: key, t: Date.now(), found: true, factory: r.factory, optional: r.optional || [] };
          if (r.factory.length === 1 && !t.size) { t.size = r.factory[0]; t.sizeSrc = 'tirerack'; }
          LG.info('car', 'Tire Rack factory size for the ' + verName(v) + ': ' + r.factory.join(', '));
        } else {
          t.sizeLookup = { key: key, t: Date.now(), failed: failure(r), error: r.error };
          LG.info('car', 'Tire Rack factory size not found for the ' + verName(v), t.sizeLookup.failed);
        }
        save(); redraw(c); lookup(c);
      });
      redraw(c); return;
    }
    if (t.size && !busy[c.id]) {
      var L = t.list;
      if (L && L.size === t.size && L.catalogVersion === CATALOG_VERSION && (L.items && L.items.length ? (L.failed ? recent(L, RETRY_H) : Date.now() - L.t < LIST_DAYS * 864e5) : L.failed && recent(L, RETRY_H))) { if (fromList(L.items || [], t, true)) save(); return; }
      var url = listUrl(c, t.size); if (!url) return;
      var sz = t.size;
      busy[c.id] = 'list'; t.list = { size: sz, t: Date.now(), items: L && L.size === sz ? L.items : [] };
      tireRead({ url: url, step: 'list' }).then(function (r) {
        busy[c.id] = false; r = r || {};
        if (t!==tires(c)||t.size !== sz) { lookup(c); return; }
        if (r.tires && r.tires.length) { t.list = { size: sz, t: Date.now(), catalogVersion: CATALOG_VERSION, items: catalogItems(r.tires) }; LG.info('car', 'Tire Rack: ' + r.tires.length + ' tires in ' + sz); }
        else { t.list = { size: sz, t: Date.now(), catalogVersion: CATALOG_VERSION, items: (t.list && t.list.size === sz && t.list.items) || [], failed: r.empty ? 'none' : failure(r), error: r.error }; LG.info('car', 'Tire Rack tire list not read', t.list.failed); }
        if (r.partial) { t.list.failed = failure(r); t.list.error = r.error; t.list.partial = true; }
        fromList(t.list.items || [], t, true);
        save(); redraw(c);
        if (t.size !== sz) lookup(c);          // the size changed while this was read (another version picked): look that one up
      });
      redraw(c);
    }
  }
  function redraw(c) { var car=G().car();if (host && host.isConnected && car&&c&&car.id===c.id) { draw();var edit=tireEditors&&tireEditors.get(car);if(edit&&c!==edit.draft&&!busy[c.id])lookup(edit.draft);if (subFill) subFill(); } }

  // ---------- the spare: Brave Search's AI answer says which kind, you confirm ----------
  var spareBusy = {};
  function spare(t) { t.spare = t.spare || {}; return t.spare; }
  function spareKey(c) { return G() && G().carKey ? G().carKey(c) : [c.year, c.make, base(c), c.trim || ''].join(' ').trim(); }
  // Brave's answer is written by its AI from this question, so the question says how to answer: a fixed first phrase
  // (read for sure below), and the tip in its own short words. Answers that don't follow it are still read as before.
  // Brave turns away a query over 50 words or 400 characters ("Your query is too long"): this one is 36 words before the car
  // (40 words since 0.0.169: "Only this version." keeps it off the model's other versions, e.g. a gas Blazer's answer about the Blazer EV)
  var SPARE_ASK = ' have a standard spare? Exact version only. Start: Full-size spare, Compact spare, Repair kit, Run-flat tires, or No spare. Location: inside/underbody/rear-exterior/unknown. Cover: standard/optional/unknown. If absent, can a spare be added?';
  /** The powertrain, said in the question when the car's name doesn't (a gas Blazer and the Blazer EV share "Blazer"). */
  function powerWord(c) {
    var n = String(spareKey(c)), p = c.power || 'gas';
    if (p === 'ev') return /\b(?:EV|electric)\b/i.test(n) ? '' : ' EV';
    if (p === 'gas' || p === 'diesel') return /\b(?:gas|diesel)\b/i.test(n) ? '' : ' ' + p;
    return '';   // hybrids are named in full by carKey; hydrogen cars by their model
  }
  /** Brave's limits on a query: the car's name gives way (its trim, then words from the end) before the question does. */
  var BRAVE_WORDS = 50, BRAVE_CHARS = 400;
  function braveFit(car, ask) {
    var w = String(car).split(/\s+/).filter(Boolean), q = function () { return 'Does the ' + w.join(' ') + ask; };
    while (w.length > 3 && (q().split(/\s+/).length > BRAVE_WORDS || q().length > BRAVE_CHARS)) w.pop();
    return q();
  }
  function spareUrl(c) { return BraveLookup.url(braveFit(spareKey(c) + powerWord(c), SPARE_ASK)); }
  /** An answer read by the old keyword rules (before 0.0.114): read it again with the model. If that differs and you had
   *  confirmed the old guess, you're asked again. Once per answer. */
  var rechecking = {};
  function spareRecheck(c) {
    var t = tires(c), sp = spare(t), L = sp.lookup;
    if (!L || !L.text || L.by || L.rechecked || rechecking[c.id]) return;
    rechecking[c.id] = true;
    readSpare(L.text, c.power).then(function (pick) {
      rechecking[c.id] = false;
      if (!pick.model) return;                                     // only the model's reading replaces the old one
      L.rechecked = Date.now();
      if (pick.kind && pick.kind !== L.guess) {
        LG.info('car', 'Spare tire read again: ' + (L.guess || 'unknown') + ' → ' + pick.kind + ' (' + pick.by + ')', L.text.slice(0, 160));
        if (sp.kind && sp.kind === L.guess) sp.kind = '';          // you'd confirmed the misread one: ask again
        L.guess = pick.kind; L.by = pick.by;
      }
      save(); redraw(c); onChange();
    });
  }
  /** shown: Brave's page opened for you to see (the "See Brave's answer" button), and its answer read the same way. */
  function spareLookup(c, shown) {
    if (!shown) spareRecheck(c);
    var t = tires(c), sp = spare(t), key = spareKey(c);
    if (!call || !key || !c.year || spareBusy[c.id]) return;
    if (shown ? !N.siteShow : (!N.siteRead || sp.location)) { if (shown && N.openUrl) N.openUrl(spareUrl(c)); return; }
    if (!shown && G().trimPending && G().trimPending(c)) return;   // the question names the trim: asked once it's chosen, not twice
    var L = sp.lookup;if(L&&L.text&&L.locationV!==2){L.location=spareLocation(L.text);L.locationV=2;save();} if (!shown && L && L.key === key && L.locationV===2 && (L.guess || recent(L, RETRY_H))) return;
    var prev = sp.lookup;
    spareBusy[c.id] = true; sp.lookup = { key: key, t: Date.now() };
    LG.info('car', 'Asking Brave Search about the spare tire' + (shown ? ' (shown to you)' : ''), key);
    var ask = function () { return BraveLookup.read({url:spareUrl(c),kind:'spare'},{call:call,shown:shown,label:'spare tire',current:function(){return !window.__erasing&&G().car()===c&&spareKey(c)===key;}}); };
    (G().braveSerial ? G().braveSerial(ask, { low: true, label: 'spare tire' }) : ask()).then(function (r) {
      spareBusy[c.id] = false;
      if (shown && !(r && r.text)) { sp.lookup = prev; save(); redraw(c); return; }   // closed before an answer: keep what it said before
      return readSpare(r && r.text, c.power).then(function (pick) {
        var g = pick.kind;
        var text=String(r&&r.text||'').replace(/\s+/g,' ').trim();
        sp.lookup = { key: key, t: Date.now(), guess: g, by: pick.by, failed: !g, src: r && r.src, text: text.slice(0, 1200), tip: String(pick.tip||'').replace(/\s+/g,' ').trim(), tipV: 4,location:spareLocation(pick.text||text),locationV:2, standardV: 1, insteadV: 1, variantV: 1 };
        LG.info('car', g ? 'Brave Search says the spare is: ' + g + ' (read by ' + (pick.by === 'ai' ? 'the AI' + (pick.score ? ', ' + pick.score : '') : 'keywords') + ')' : 'Couldn\'t tell the spare from Brave Search', r ? (r.blocked ? 'a check on the page' : r.error || (r.text || '').slice(0, 200)) : 'no reply before the reader deadline');
        save(); redraw(c); onChange();
      });
    });
    redraw(c);
  }
  /** Brave's answer -> {kind, by, score}: each clause about what the car has, scored by the rating model (keywords if it can't load). */
  function readSpare(text, power) {
    // an answer about this model's other versions too (gas and EV): only this car's part, and its own sentences say the kind
    var fc = forThisCar(text, power);
    if (fc.mixed && fc.kind) return Promise.resolve({ kind: fc.kind, by: 'answer', score: null, text: fc.text,
      tip: fc.kind === 'full' || fc.kind === 'compact' ? '' : leadTip(fc.text) || optTip(fc.text) || spareTip(spareClauses(fc.text)) });
    if (fc.mixed) text = fc.text;
    // the format the question asks for: its first phrase says the kind, its next sentence is the tip
    var lead = spareLead(text);
    if (lead === 'none') lead = instead(text) || lead;   // "No spare. … a repair kit instead" (even when it also says a spare can be added)
    var over = leadOverruled(text, lead); if (over) lead = over;   // "Compact spare." then "doesn't come with a spare as standard … a kit instead"
    if (lead) {
      // a spare that was optional (on some trims, or as an option): its own words say so, so "no spare" isn't the whole story
      var lt = lead === 'full' || lead === 'compact' ? '' : leadTip(text) || optTip(text);
      return Promise.resolve({ kind: lead, by: 'answer', score: null, tip: lt || spareTip(spareClauses(text)) });
    }
    var sc = spareClauses(text);
    if (!text) return Promise.resolve({ kind: null, by: null, score: null });
    if (!sc.pos.length || !root.Severity || !Severity.compare) return Promise.resolve(Object.assign(pickSpare(null, sc), { tip: spareTip(sc) }));
    return sc.pos.reduce(function (p, c) { return p.then(function (acc) { return Severity.compare(c, SPARE_EX).then(function (o) { acc.push(o); return acc; }); }); }, Promise.resolve([]))
      .then(function (scores) {
        var ok = scores.some(Boolean);
        // the AI's own reading of which clauses are about a spare the car could have (bought separately, an option)
        scores.forEach(function (o, i) { if (o && o.optional >= 0.55 && o.optional >= Math.max(o.full, o.compact, o.kit, o.runflat) && sc.opt.indexOf(sc.pos[i]) < 0) sc.opt.push(sc.pos[i]); });
        var pick = Object.assign(pickSpare(ok ? scores : null, sc), { model: ok });
        if (!ok || !sc.opt.length) return Object.assign(pick, { tip: spareTip(sc) || optTip(text) });
        // which facts the "you could have a spare" clauses state, read by the model
        return sc.opt.reduce(function (p, c) { return p.then(function (acc) { return Severity.compare(c, TIP_EX).then(function (o) { acc.push(o); return acc; }); }); }, Promise.resolve([]))
          .then(function (ts) { return Object.assign(pick, { tip: spareTip(sc, ts.some(Boolean) ? ts : null) || optTip(text) }); }, function () { return Object.assign(pick, { tip: spareTip(sc) }); });
      }, function () { return Object.assign(pickSpare(null, sc), { tip: spareTip(sc) }); });
  }
  /** What the car has: what you said, else Brave's guess (marked), else ''. */
  function spareKind(t) { var sp = (t && t.spare) || {}; return sp.kind || (sp.lookup && sp.lookup.guess) || ''; }
  var SPARE_NAME = { full: 'Full-size spare', compact: 'Compact (temporary) spare', kit: 'Repair kit, no spare', runflat: 'Run-flat tires, no spare', none: 'No spare' };
  var AIR_DAYS = 30;
  function airedOk(t) { var a = t && t.spare && t.spare.aired; return a && Date.now() - a < AIR_DAYS * 864e5; }
  /** The spare you've said the car has ('' until you pick one: Brave's guess alone never asks for an air check). */
  function confirmedSpare(t) { return (t && t.spare && t.spare.kind) || ''; }
  function tiresAiredOk(t) { if (root.__mocks && root.__mocks.tireAir) return true; var a = t && t.airedAt; return a && Date.now() - a < AIR_DAYS * 864e5; }
  function setTiresAired(c, on) { var t = tires(c); t.airedAt = on ? Date.now() : 0; LG.info('car', on ? 'Tires set to their cold pressure' : 'Tire pressure: unchecked'); save(); redraw(c); onChange(); }
  function setAired(c, on) { var t = tires(c), sp = spare(t); sp.aired = on ? Date.now() : 0; LG.info('car', on ? 'Spare tire aired up' : 'Spare tire air: unchecked'); save(); redraw(c); onChange(); }

  // ---------- fuel economy /10: the rules, nudged a point by the rating model from the tire's name ----------
  var nudging = {};
  var FUEL_GOOD = ['A fuel-efficient tire with low rolling resistance.', 'An eco tire made to save gas.', 'A touring tire for a quiet, efficient highway ride.'];
  var FUEL_BAD = ['An aggressive off-road tire with big tread blocks.', 'A sticky high-performance tire made for grip.', 'A heavy-duty tire for trucks and towing.'];
  function fuelKey(t) { return [t.type, t.brand, t.model].join('|'); }
  function fuel(t) { var n = t.fuelNudge && t.fuelNudge.key === fuelKey(t) ? t.fuelNudge.v : 0; return fuelScore(t, n); }
  function nudgeFuel(c) {
    var t = tires(c), k = fuelKey(t);
    if (!t.model || !root.Severity || !Severity.compare || (t.fuelNudge && t.fuelNudge.key === k) || nudging[k]) return;
    nudging[k] = 1;
    Severity.compare([t.type, t.brand, t.model].filter(Boolean).join(' '), { good: FUEL_GOOD, bad: FUEL_BAD }).then(function (r) {
      nudging[k] = 0; if (!r) return;
      var d = (r.good - r.bad) * 10; t.fuelNudge = { key: k, v: d > 0.5 ? 1 : d < -0.5 ? -1 : 0 };
      save(); redraw(c); onChange();
    });
  }

  function isRear(k) { return /^(lr|rr|lri|rri|r[23](l|r|lo|li|ri|ro))$/.test(k); }
  /** A tire's size: its trailer's, or the car's (the rear axle's own when the car has more than one size). */
  function sizeAt(t, p) { return p.trailer ? normSize((p.unit || {}).size) : isRear(p.k) && t.multiSize ? normSize(t.sizeRear) : normSize(t.size); }
  /** The car's tire size isn't filled in (both when it has more than one): the rest of its tire details waits for it. */
  function sizeMissing(c) { var t = c && c.tires || {}; return !normSize(t.size) || (!!t.multiSize && !normSize(t.sizeRear)); }
  /** What one tire is (its own lookup from its page, else its car's or trailer's details), for its fuel rating. */
  function specAt(t, p) {
    var C = t.corners || {}, x = C[p.k] || {}, u = p.unit || {}, own = !!(x.type || x.model);
    var sz = sizeAt(t, p) || x.size;
    var sp = own ? { type: x.type || u.type, brand: x.brand, model: x.model, size: sz, utqg: x.utqg || u.utqg } : { type: u.type, brand: u.brand, model: u.model, size: sz, utqg: u.utqg };
    if (u.fuelNudge && u.fuelNudge.key === fuelKey(sp)) sp.nudge = u.fuelNudge.v;
    return sp;
  }
  /** The fuel rating of the car's tires (id 'car'), a trailer's (its id), or the whole setup (null: car + hooked trailers). */
  function fuelFor(t, id) {
    return fuelOf(positions(t).filter(function (p) { return id == null ? true : id === 'car' ? !p.trailer : p.trailer === id; }).map(function (p) { return specAt(t, p); }));
  }
  /** The car's road tires' rolling resistance against its rating's factory tires (TireMath.rrRatio), or null. */
  function rrFor(c) {
    var t = c && c.tires; if (!t) return null;
    var ps = positions(t).filter(function (p) { return !p.trailer; }), drive = (c.info && c.info.drive) || '';
    var depths = ps.map(function (p) { try { return depthAt(t, p, drive); } catch (e) { return null; } });
    return rrRatio(ps.map(function (p) { return specAt(t, p); }), depths, G().kind(c) === 'ev');
  }
  /** 0.0.424: what the car's tires do to its mileage in trip planning, against the tires its rating was measured on. */
  function mileageLine(c) {
    var e = G().tireEffect && G().tireEffect(c); if (!e || !e.known) return '';
    var pct = function (m) { var p = Math.round((1 / m - 1) * 1000) / 10; return Math.abs(p) < 0.5 ? 'about the same' : (p > 0 ? 'about ' + Math.abs(p) + '% more' : 'about ' + Math.abs(p) + '% less'); };
    var ev = G().kind(c) === 'ev', w = ev ? 'energy' : 'fuel';
    return '<p class="lead small keep tz-mileage" id="tzMileage">Trip planning counts these tires: ' + pct(e.hwy) + ' ' + w + ' on the highway and ' + pct(e.city) + ' in town than the tires your ' + (ev ? 'EV' : 'car') + '\u2019s rating was measured on' + (e.n < e.of ? ' (' + e.n + ' of ' + e.of + ' tires known)' : '') + '. ' +
      A.qBtn('Rolling resistance by tire type (off-road treads roll harder, fuel-saving lines easier, worn tread easier; NHTSA\u2019s tests found winter and touring tires about the same) and NHTSA\u2019s measured rule: a 10% change in rolling resistance changes fuel use about 1% in town and 1.2% on the highway. EVs: the change goes into the rolling part of the model\u2019s EPA road-load curve. Logged mileage you typed in is used as is.') + '</p>';
  }
  function fuelTiles(c, t) {
    return [{ id: 'car', name: hooked(t).length ? 'Car' : 'Your tires', f: fuelFor(t, 'car') }].concat(hooked(t).map(function (tr) { return { id: tr.id, name: tr.name || 'Trailer', f: fuelFor(t, tr.id) }; }));
  }
  function fuelWhy(f) {
    if (!f.mixed) return f.why.join(', ');
    return 'Mixed: ' + Object.keys(f.kinds).map(function (k) { return f.kinds[k] + ' ' + k; }).join(', ') + (f.n < f.of ? ' (' + (f.of - f.n) + ' not rated)' : '');
  }
  // ---------- page ----------
  function render(el, nativeCall, changed) { host = el; call = nativeCall || call; onChange = changed || onChange; var c = G().car(); lookup(c); spareLookup(c); draw(); }
  function summary(c) { var d = document.createElement('div'); d.innerHTML = summaryHtml(c); return d.textContent; }
  /** The line under "Tires": the type, fuel economy /10, the wear rating and the tread left, each graded red -> yellow -> green. */
  function summaryHtml(c) {
    var t = tires(c), bits = [], g = function (txt, f) { return f == null ? esc(txt) : '<b class="gr" style="color:' + hue(f) + '">' + esc(txt) + '</b>'; };
    if (t.type) bits.push(esc(t.type));
    var f = fuelFor(t, null); if (f) bits.push('Fuel ' + g(f.score + '/10', (f.score - 1) / 9));
    var u = t.utqg || {};
    if (u.tw || u.trac || u.temp) bits.push('UTQG ' + [u.tw ? g(String(u.tw), twGood(u.tw)) : '', u.trac ? g(u.trac, tracGood(u.trac)) : '', u.temp ? g(u.temp, tempGood(u.temp)) : ''].filter(Boolean).join(' '));
    var e = estimate(t,c.info&&c.info.drive); if (e) bits.push(g((e.measured ? '' : '~') + e.depth + '/32 in left', depthGood(e.depth)));if(e&&!e.measured&&generalized(t))bits.push('<span class="tread-general">Generalized estimate</span>');
    return bits.join(' · ') || 'type, fuel economy, wear rating, tread left';
  }
  function opts(list, cur, ph) {
    return '<option value="">' + esc(ph) + '</option>' + list.map(function (x) { var v = typeof x === 'string' ? x : x.v, l = typeof x === 'string' ? x : x.l; return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') +
      '<option value="*"' + (cur && cur !== '*' && !list.some(function (x) { return (typeof x === 'string' ? x : x.v) === cur; }) ? ' selected' : '') + '>Other…</option>';
  }
  function uniq(a) { var s = {}; return a.filter(function (x) { if (!x || s[x]) return false; s[x] = 1; return true; }); }
  var Q = {
    size: 'Your tire size is printed on the tire\'s side and on the sticker inside the driver\'s door: for example <b>195/65R15</b>. 195 is the width in millimeters, 65 is the sidewall\'s height as a percent of the width, and 15 is the wheel size in inches. Gasket looks up your trim\'s factory size at Tire Rack.',
    type: '<b>All-season</b> tires work year-round where winters are mild. <b>Touring</b> ones ride quieter and last longer. <b>All-weather</b> tires carry the mountain-snowflake symbol for real snow. <b>Summer</b> tires grip best in warm weather but harden in the cold. <b>Winter</b> tires are for snow and ice.',
    utqg: 'The <b>wear rating</b> (UTQG, Uniform Tire Quality Grading) is molded on the tire\'s side, like <b>700 A A</b>. <b>Treadwear</b>: higher lasts longer (300 is short, 700+ is long). <b>Traction</b>: wet braking grip, AA (best), A, B or C. <b>Temperature</b>: how well it handles heat at speed, A (best), B or C. Gasket uses it to estimate how long your tires last.',
    fuel: 'How easy the tire rolls, which is how much gas it costs you: 10 saves the most. Gasket estimates it from the tire\'s type (touring and fuel-saving tires roll easiest; all-terrain and mud tires the least), its name, its wear rating and its width, and the small AI model on your phone can move it a point from how the tire is described. It\'s an estimate, not a test result.',
    measure: 'Use a coin. <b>Penny</b>: put it in a groove with Lincoln\'s head down. If you can see all of his head, there\'s 2/32 in or less: replace the tire now. <b>Quarter</b>: if you can see all of Washington\'s head, there\'s 4/32 in or less: plan new tires (wet and snow grip fade from here). If the tread covers part of his head, you have more than 4/32. Check the inside, middle and outside of each tire; the lowest one counts.',
    dot: 'Every tire sold in the U.S. has a <b>DOT code</b> on its sidewall (it may be on the inner side). Its last four digits are the week and year it was made: <b>2319</b> = the 23rd week of 2019. Tires age even when they\'re rarely used: NHTSA notes that some vehicle and tire makers recommend replacing tires that are six to ten years old whatever their tread, and tire makers suggest a yearly inspection from year five.',
    miles: 'About how many miles you\'ve driven since these tires were put on. A rough number is fine. Your car\'s trip odometer or a service receipt can help.',
    rotate: '<b>Rotating</b> tires moves them between compatible positions to even out wear. Follow your vehicle and tire manufacturer\'s interval and pattern; some staggered/dually setups restrict rotation. Without individual measurements, wheel colors use broad tire-type, drivetrain and rotation assumptions, not measured axle wear. Regular rotation estimates even wear; skipped rotations estimate more wear on the driven axle. Check actual tread and pressure.',
    byMiles: 'When you can\'t measure each tire, Gasket estimates its tread from its miles against the maker\'s mileage warranty, worn faster when it isn\'t rotated. Each tire\'s warranty starts from its car\'s or trailer\'s tire details.',
    warranty: 'The miles the maker says the tire lasts (the treadwear warranty), from the receipt or the maker\'s site: for example 60,000. Gasket uses it to estimate the tread left.',
    same: 'Pick this when your four tires are a matched set: the same brand and model, put on together (or within a few thousand miles of each other), and rotated so they wear alike. One tread answer then covers them all.',
    diff: 'Pick this when they aren\'t a matched set: different brands or models, bought <b>at least 5,000 miles apart</b> (one replaced after a flat, say), or worn unevenly. You give each tire\'s tread depth or miles, and Gasket says which tires should go where: the better pair always goes on the rear.',
    multi: 'Some cars come with wider tires on the rear than on the front (a “staggered” setup). The size is on each tire\'s side and on the sticker inside the driver\'s door. With two sizes, each tire gets its own answer.',
    split: 'Front and rear tires wear differently, and a tire replaced on its own starts deeper than the rest. Measure each one (the coin test, or a tread gauge) and Gasket says which tires should go where: the better pair always goes on the rear.',
    spare: 'A <b>full-size</b> spare can stay on. A <b>compact</b> (temporary) spare is for about 70 miles at no more than 50 mph, and it usually needs 60 psi. A <b>repair kit</b> (sealant and a pump) fixes small punctures in the tread, not sidewall cuts or blowouts. <b>Run-flat</b> tires keep going about 50 miles at up to 50 mph after a puncture. Check under the trunk floor (or under a truck\'s bed) to be sure.'
  };
  function hasDetails(t) { return !!(t.size || t.brand || t.type); }
  function depthOpts(cur, max, plain, narrow) {
    var a = []; for (var d = max || 12; d >= 1; d--) a.push(d);
    if (+cur > 0 && a.indexOf(+cur) < 0) a = a.concat(+cur).sort(function (x, y) { return y - x; });      // a saved half (3.5) still shows
    return '<option value="">Pick…</option>' + a.map(function (d) { return '<option value="' + d + '"' + (+cur === d ? ' selected' : '') + '>' + d + (narrow ? '/32' : '/32 in') + (plain ? '' : d === 4 ? ' (quarter test)' : d === 2 ? ' (penny test)' : '') + '</option>'; }).join('');
  }
  /** The two answers under the size: all four tires alike (one tread answer) or each one on its own. */
  function sameHtml(split) {
    var q = A.qBtn;
    return '<div class="tz-same" id="tzSame" role="radiogroup" aria-label="Your tires">' +
      '<button type="button" role="radio" data-same="1" aria-checked="' + !split + '" class="' + (split ? '' : 'on') + '">My tires are all the same</button>' + q(Q.same) +
      '<button type="button" role="radio" data-same="0" aria-checked="' + !!split + '" class="' + (split ? 'on' : '') + '">My tires are different</button>' + q(Q.diff) + '</div>' +
      '<div class="tipbox tz-same-tip"><div><b>Tip:</b> Same brand and model, but put on more than 5,000 miles apart? Pick “My tires are different.”</div></div>';
  }
  /** The deepest tread to offer: a new truck drive tire has about 26 to 32/32 in. */
  function deepest(type, big) { return heavyType(type) || big && !/mud|terrain/i.test(type || '') ? 32 : /mud|terrain/i.test(type || '') ? 15 : 12; }
  /** All the same: one tread answer (estimated from miles, or measured). */
  function carWear(c,t) {
    var q=A.qBtn,r=t.tread,h='',deep = deepest(t.type,bigVehicle(c));
    h += '<div class="seg2" id="tzMode"><button data-mode="miles" class="' + (r.mode !== 'measure' ? 'on' : '') + '">Estimate it</button><button data-mode="measure" class="' + (r.mode === 'measure' ? 'on' : '') + '">I measured it</button></div>';
    if (r.mode === 'measure') h += '<label class="nf wide"><span>Shallowest groove' + q(Q.measure) + '</span><select id="tzDepth">' + depthOpts(r.depth, deep) + '</select></label>';
    else h += '<div class="grid2"><label class="nf"><span>Miles on these tires<span class="req">*</span>' + q(Q.miles) + '</span><input required type="number" inputmode="numeric" min="0" step="1000" id="tzMiles" placeholder="e.g. 20000" value="' + esc(r.miles === '' || r.miles == null ? '' : r.miles) + '"></label>' +
      '<label class="nf"><span>Rotated regularly?<span class="req">*</span>' + q(Q.rotate) + '</span><select required id="tzRot">' + rotOpts(r.rotated) + '</select></label></div>';
    h += dotField('tzDot', r.dot, 'these tires');
    return h;
  }
  /** "Made" box: the DOT date code (week + year), with what it means once it's filled in. */
  function dotField(id, code, what, blank) {
    var d = dotDate(code), a = ageYears(code), bad = String(code || '').trim() && !dotOk(code);
    return '<label class="nf wide tz-date-field"><span>When ' + what + ' were made' + (blank ? '' : '<span class="req">*</span>') + A.qBtn(Q.dot) + '<small class="keep">' + (d && !bad ? 'Week ' + d.week + ' of ' + d.year + ' · ' + agePhrase(a) : bad ? 'That isn\'t a date code: four digits, week then year (2319 = week 23 of 2019).' : blank || 'Last 4 digits of the DOT code on the sidewall') + '</small></span>' +
      '<input id="' + id + '"' + (blank ? '' : ' required') + ' inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="e.g. 2319" value="' + esc(code || '') + '"></label>';
  }
  function agePhrase(a) { return a == null ? '' : a < 1 ? 'under a year old' : a.toFixed(a < 10 ? 1 : 0).replace(/\.0$/, '') + ' years old'; }
  /** Not all the same: each tire on its own (tread depth or its miles), and where they should go. */
  function carEach(c,t) {
    var q=A.qBtn,C=t.corners||{},dual=duallyState(c),h='',big=bigVehicle(c),deep = deepest(t.type,big);
    if (!axleChoice(c,t) && (dual !== 'no' || C.dually)) h += '<div class="field tz-sw"><div class="lbl">Dual rear wheels (dually)<small>' + (dual === 'yes' ? (c.vin?'Your VIN says your truck has them.':'Specified for this vehicle.') : 'Four tires on the rear axle, two on each side.') + '</small></div>' +
      '<label class="switch"><input type="checkbox" id="tzDually"' + (C.dually ? ' checked' : '') + '><span></span></label></div>';
    // Only this car's tires belong here; every trailer has its own editor.
    var miss = missing(t).filter(function(p){return !p.trailer;}), byMiles = modeOf(t) === 'miles';
    h += '<div class="seg2" id="tzBy"><button data-by="miles" class="' + (byMiles ? 'on' : '') + '">By mileage</button><button data-by="depth" class="' + (byMiles ? '' : 'on') + '">By tread depth</button></div>';
    h += '<div class="lead small keep">' + (byMiles ? 'For each tire: its miles, the maker\'s mileage warranty and whether it\'s been rotated regularly' + q(Q.byMiles) : 'The shallowest groove of each tire' + q(Q.measure)) + '</div>';
    h += carTireRows(c,t,byMiles,deep);
    if (miss.length) h += '<div class="tz-miss" id="tzMiss"><b>' + miss.length + ' tire' + (miss.length === 1 ? ' is' : 's are') + ' missing ' + (byMiles ? 'details' : 'a tread depth or date made') + '</b>' +
      '<p>Tires that aren\'t all the same only tell you anything when every tire is filled in: one unknown tire could be the worn one. Fill ' + (miss.length === 1 ? 'it' : 'them') + ' in, or discard your tire changes to go on.</p>' +
      '<button type="button" class="btn tonal sm caution" id="tzDiscard">Discard tire changes</button></div>';
    // an estimate can reach 0: that's a worn-out tire, not a missing answer
    var worn = corners(t); if (worn) Object.keys(worn).forEach(function (k) { if (worn[k] === 0) worn[k] = 0.5; });
    var rot = rotation(worn, (c.info && c.info.drive) || '', C.dually ? { lri: depthAt(t, { k: 'lri', unit: t }), rri: depthAt(t, { k: 'rri', unit: t }) } : null);
    if (big) {
      dualPairs(t).forEach(function (x) { var at = function (k) { return depthAt(t, { k: k, unit: t }); }, o = at(x.outer), n = at(x.inner); if (o != null && n != null && Math.abs(o - n) > 4) h += '<div class="tz-diff warn"><b>Duals don’t match</b><p>The ' + x.side + '-side duals on ' + (x.axle === 'rear' ? 'the rear' : esc(x.axle)) + ' differ by ' + Math.abs(o - n) + '/32 in of tread. Keep a pair within about 4/32 in, or the deeper one carries the load and wears out fast.</p></div>'; });
    } else if (rot) {
      var cd = worn;
      h += '<div class="tz-rot ' + rot.kind + '"><b>' + (rot.kind === 'replace' ? 'Replace before rotating' : rot.kind === 'move' ? 'Move these tires' : 'Where they are is fine') + '</b>' +
        (rot.moves.length ? '<ul>' + rot.moves.map(function (m) { return '<li>' + esc(cname(m.from)) + ' → ' + esc(cname(m.to)) + ' <small>(' + cd[m.from] + '/32 in)</small></li>'; }).join('') + '</ul>' : '') +
        rot.notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + (!(c.info && c.info.drive) ? '<p class="tz-xnote">Add your drive (front-, rear- or all-wheel) under About this car for advice that fits it.</p>' : '') + '</div>';
    } else if (!miss.length) h += '<div class="lead small keep">Fill in all four corners and Gasket says which tires should go where.</div>';
    if (!big) treadDiff(worn, c.info && c.info.drive).forEach(function (x) { h += '<div class="tz-diff ' + x.level + '"><b>' + esc(x.title) + '</b><p>' + esc(x.text) + '</p>' + (x.fix ? '<p class="tz-fix">' + esc(x.fix) + '</p>' : '') + '</div>'; });
    if (!big) h += whyRow('back', 'Why the better tires go on the back', 'Understeer vs oversteer on a wet curve');
    return h;
  }
  function draw() {
    if (!host) return;
    var c = G().car(); if (!c) { host.innerHTML = ''; return; }
    var t = tires(c), q = A.qBtn;
    upgrade(t);
    if (snaps[c.id] == null) snaps[c.id] = JSON.stringify(t);       // what "Discard tire changes" goes back to
    // tow mode: the car's tire details become "Car tire details", with a tile for each of your trailers below
    var h = '<div class="field tz-sw tz-tow"><div class="lbl">Tow mode<small>Your trailers, each with its own tires. The ones you hook up count toward your tire warnings and, on gas and diesel trips, your range.</small></div>' +
      '<label class="switch"><input type="checkbox" id="tzTow"' + (t.towMode ? ' checked' : '') + '><span></span></label></div>';
    var carMiss = missing(t).filter(function (p) { return !p.trailer; }).length, noSize = sizeMissing(c);
    h += subRow('tzDet', 'car', t.towMode ? 'Car tire details' : 'Tire details', ([t.size, t.brand ? t.brand + (t.model ? ' ' + t.model : '') : ''].filter(Boolean).join(' · ') || 'Size, type, brand, wear rating, warranty') + (noSize ? ' · tire size needed' : '') + (carMiss ? ' · ' + carMiss + ' tire' + (carMiss === 1 ? ' needs' : 's need') + ' details' : ''), noSize || carMiss || !hasDetails(t));
    if (t.towMode) {
      hooked(t).forEach(function (tr) { var nm=missing(t).filter(function(p){return p.trailer===tr.id;}).length;h += '<div class="tz-tr-entry">'+subRow('tzTr_' + tr.id, 'tr:' + tr.id, tr.name || 'Trailer', trSummary(tr)+(nm?' · '+nm+' tire'+(nm===1?' needs':'s need')+' details':''), nm||(!tr.size && !tr.brand))+'<div class="tz-tr-shortcuts"><button type="button" class="btn tonal sm" data-tr-unhook="'+esc(tr.id)+'" aria-label="Unhook '+esc(tr.name||'Trailer')+'">Unhook</button><button type="button" class="btn tonal sm danger-sm" data-tr-delete="'+esc(tr.id)+'" aria-label="Delete '+esc(tr.name||'Trailer')+'">Delete</button></div></div>'; });
      var saved = (t.trailers || []).filter(function (x) { return !x.hooked; });
      h += '<div class="tz-trbar"><button type="button" class="btn tonal sm" id="tzAddTr">+ Add a trailer</button>' +
        (saved.length ? '<button type="button" class="sub-ent tz-saved" id="tzSaved"><span><b>Saved trailers</b><small>' + saved.length + ' not hooked up</small></span>' + GO + '</button>' : '') + '</div>';
    }
    h += '<div class="tz-pic tz-overview" aria-hidden="true">' + wheelSvg(c,t) + '</div>';
    var r=t.tread,C=t.corners||{},e=estimate(t,c.info&&c.info.drive),st=e?status(e.depth):null;
    h += '<div class="sub-h tz-h">Tread left</div>';
    if(e&&!e.measured&&generalized(t))h+='<p class="tread-general">⚠ This tread estimate is extremely generalized. Select the tire type, brand and model, or enter its mileage warranty. Measure the tread to know what is actually left.</p>';
    if (e && !(C.split && missing(t).length)) {
      var word = { good: 'Plenty left.', ok: 'Plan new tires: wet and snow grip start to fade at 4/32 in.', low: 'Replace them soon.', worn: 'At the legal limit: replace them now.' }[st];
      h += '<div class="tz-out ' + st + '"><b>' + (e.measured ? '' : 'About ') + e.depth + '/32 in left' + (e.corner ? ' <small class="tz-on">· ' + esc(cname(e.corner)) + '</small>' : '') + '</b><small>' + word +
        (e.measured ? '' : e.corner ? ' Estimated from each tire\'s miles, warranty and rotation. A coin test tells you for sure.' : ' Estimated from ' + Number(r.miles).toLocaleString() + ' miles and ' + (+t.warrantyMi > 0 ? 'the ' + (t.warrantyMi / 1000) + ',000-mile warranty' : t.utqg && t.utqg.tw ? 'the treadwear rating' : 'a typical tire life') + (r.rotated && r.rotated !== 'yes' ? ', with uneven wear from skipped rotations' : '') + '. A coin test tells you for sure.') + '</small></div>';
    }
    var td = treadDiff(corners(t), c.info && c.info.drive);
    td.forEach(function (x) { h += '<div class="tz-diff ' + x.level + '"><b>' + esc(x.title) + '</b><p>' + esc(x.text) + '</p>' + (x.fix ? '<p class="tz-fix">' + esc(x.fix) + '</p>' : '') + '</div>'; });
    h += whyRow('tread', 'Why tread matters', 'How far new and worn tires take to stop in the rain');
    // fuel rating: the car's tires, and each hooked-up trailer's, each summed up from every tire on it
    var fr = fuelTiles(c, t);
    if (fr.length) h += '<div class="sub-h tz-h">Fuel rating' + q(Q.fuel) + '</div><div class="tz-fuel-tiles">' + fr.map(function (x) {
      return '<div class="tz-ft" data-fuel="' + esc(x.id) + '"><span>' + esc(x.name) + '</span>' + (x.f ? '<b class="gr" style="color:' + hue((x.f.score - 1) / 9) + '">' + x.f.score + '/10</b><small>' + esc(fuelWhy(x.f)) + '</small>' : '<b class="tz-ft-none">—</b><small>Pick its tire type, brand and model to rate it.</small>') + '</div>';
    }).join('') + '</div>' + mileageLine(c);
    // the spare
    var sp = spare(t), kind = sp.kind, guess = sp.lookup && sp.lookup.guess;
    if(sp.lookup&&sp.lookup.text&&sp.lookup.locationV!==2){sp.lookup.location=spareLocation(sp.lookup.text);sp.lookup.locationV=2;save();}
    h += '<div class="sub-h tz-h">Spare tire</div>';
    if (spareBusy[c.id]) h += BraveLookup.progress('Asking Brave Search about the spare','spare');
    var showBtn = '<button class="btn tonal sm" id="tzSpareShow"' + (spareBusy[c.id] ? ' disabled' : '') + '>See Brave\'s answer</button>';
    if (!kind && guess) h += '<div class="tz-guess">Brave Search says: <b>' + esc(String(SPARE_NAME[guess]||'').replace(/\s+/g,' ').trim()) + '</b>.'+(sp.lookup.location?' '+esc(locationName(sp.lookup.location))+'.':'')+'<div class="tz-gbtns"><button class="btn tonal sm" id="tzSpareYes">That\'s right</button>' + showBtn + '</div></div>';
    h += '<label class="nf wide"><span>What your car has' + q(Q.spare) + '</span><select id="tzSpare"><option value="">' + (guess && !kind ? 'Not confirmed yet' : 'Not sure') + '</option>' +
      ['full', 'compact', 'kit', 'runflat', 'none'].map(function (k) { return '<option value="' + k + '"' + (kind === k ? ' selected' : '') + '>' + SPARE_NAME[k] + '</option>'; }).join('') + '</select></label>';
    var k1 = kind || guess;
    if(k1==='full'||k1==='compact')h+='<label class="nf wide"><span>Where the spare is stored'+q('Inside includes a spare under the cargo floor. Underbody means below the vehicle. Rear-mounted means outside on a rear door, tailgate or carrier, possibly hidden by a soft or hard cover. A cover alone does not establish the spare type or factory equipment. Confirm on your vehicle or in its manual.')+'</span><select id="tzSpareLocation"><option value="">Not confirmed</option>'+['inside','under','rear'].map(function(v){return '<option value="'+v+'"'+(sp.location===v?' selected':'')+'>'+locationName(v)+'</option>';}).join('')+'</select></label>'+(sp.lookup&&sp.lookup.location&&sp.lookup.location!==sp.location?'<p class="lead small keep">Brave suggests: '+esc(locationName(sp.lookup.location))+'. Confirm the location on your vehicle.</p>':'');
    if(kind==='full'||kind==='compact')h += spareFitSelect('Primary spare fits',t.spareAxle,'data-primary-spare="car"');
    h += spareControls(t,'car');
    if(t.towMode)(t.trailers||[]).forEach(function(tr){
      h += '<div class="sub-h tz-h">'+esc(tr.name||'Trailer')+' spare tire</div><label class="nf wide"><span>What your trailer has</span><select data-tr-spare="'+esc(tr.id)+'">'+
        [['','Not sure'],['full','Full-size spare'],['compact','Compact spare'],['none','No spare']].map(function(option){
          return '<option value="'+option[0]+'"'+((tr.spareKind||'')===option[0]?' selected':'')+'>'+option[1]+'</option>';
        }).join('')+'</select></label>';
      if(tr.spareKind==='full'||tr.spareKind==='compact')h+=spareFitSelect('Primary spare fits',tr.spareAxle,'data-primary-spare="'+esc(tr.id)+'"');
      h+=spareControls(tr,tr.id);
    });
    // a tip from before tips were short: said again the short way, from the answer it kept
    if (sp.lookup && sp.lookup.tip && !(sp.lookup.tipV >= 3) && sp.lookup.text) { sp.lookup.tip = spareTip(spareClauses(sp.lookup.text)); sp.lookup.tipV = 3; }
    // 0.0.151: an answer that says a spare was optional gets that sentence as its tip
    if (sp.lookup && sp.lookup.text && sp.lookup.tipV !== 4) { sp.lookup.tip = sp.lookup.tip || optTip(sp.lookup.text); sp.lookup.tipV = 4; }
    // 0.0.204: an answer that was Ask Brave's echo of our own question (it lists every kind) is asked again
    if (sp.lookup && sp.lookup.text && /Run-flat tires,? or No spare|Start with:? Full-size spare/i.test(sp.lookup.text)) { if (sp.kind === sp.lookup.guess) sp.kind = ''; LG.info('car', 'Spare tire answer was the question itself: asking again'); delete sp.lookup; save(); }
    // 0.0.153: a saved "No spare" whose answer names a repair kit (or run-flats) is read again; a confirmed misread is asked again
    if (sp.lookup && sp.lookup.text && /^(compact|full)$/.test(sp.lookup.guess) && sp.lookup.by === 'answer' && !sp.lookup.standardV) { var o2 = leadOverruled(sp.lookup.text, sp.lookup.guess); sp.lookup.standardV = 1; if (o2) { if (sp.kind === sp.lookup.guess) sp.kind = ''; LG.info('car', 'Spare tire read again: ' + sp.lookup.guess + ' → ' + o2); sp.lookup.guess = o2; sp.lookup.tip = optTip(sp.lookup.text) || sp.lookup.tip; } save(); }
    // 0.0.169: an answer about the model's other versions too is read again for this car's part only
    if (sp.lookup && sp.lookup.text && sp.lookup.guess && !sp.lookup.variantV) { var f2 = forThisCar(sp.lookup.text, c.power); sp.lookup.variantV = 1; if (f2.mixed && f2.kind && f2.kind !== sp.lookup.guess) { if (sp.kind === sp.lookup.guess) sp.kind = ''; LG.info('car', 'Spare tire read again for this version: ' + sp.lookup.guess + ' → ' + f2.kind); sp.lookup.guess = f2.kind; sp.lookup.by = 'answer'; sp.lookup.standardV = sp.lookup.insteadV = 1; sp.lookup.location = spareLocation(f2.text); sp.lookup.tip = f2.kind === 'full' || f2.kind === 'compact' ? '' : optTip(f2.text) || sp.lookup.tip; } save(); }
    if (sp.lookup && sp.lookup.text && sp.lookup.guess === 'none' && !sp.lookup.insteadV) { var i2 = instead(sp.lookup.text); sp.lookup.insteadV = 1; if (i2) { if (sp.kind === 'none') sp.kind = ''; sp.lookup.guess = i2; LG.info('car', 'Spare tire read again: none → ' + i2); } save(); }
    if (sp.lookup && sp.lookup.tip && (k1 === 'kit' || k1 === 'none' || k1 === 'runflat')) h += '<div class="tipbox tz-tip">' + BULB + '<div><b>Tip:</b> ' + esc(sp.lookup.tip) + '</div></div>';
    if (!kind && !guess && sp.lookup && sp.lookup.failed && !spareBusy[c.id]) h += '<div class="lead small keep">Brave Search couldn\'t tell. Check inside storage, underbody mounts and the outside rear door or tailgate, and verify in the owner\'s manual. ' + showBtn + '</div>';
    var k2 = kind;      // the air check is for a spare you've said the car has (not Brave's guess)
    if (k2 === 'full' || k2 === 'compact') h += '<div class="tz-air ' + (airedOk(t) ? 'ok' : 'due') + '">' + (airedOk(t) ? 'Air checked ' + new Date(sp.aired).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '. Next check by ' + new Date(sp.aired + AIR_DAYS * 864e5).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '.' :
      'Its air hasn\'t been checked this month. Check it' + (k2 === 'compact' ? ' (compact spares usually need 60 psi)' : '') + ', then tick it in Advice.') + '</div>';
    else if (k2 === 'kit' || k2 === 'none') h += '<div class="tz-air due">No spare: have a plan for a flat. Roadside assistance (your insurer or the car maker may include it), the kit\'s pump charged and working, and your phone charged.</div>';
    host.innerHTML = h;
    if (!missing(t).length) snaps[c.id] = JSON.stringify(t);       // a complete set is what a discard comes back to
    bind(c);
    nudgeFuel(c);
  }
  var GO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z"/></svg>';
  var snaps = {};
  function rotOpts(cur) { return [['', 'Pick…'], ['yes', 'Yes'], ['sometimes', 'Sometimes'], ['no', 'Never'], ['unsure', 'Not sure']].map(function (o) { return '<option value="' + o[0] + '"' + ((cur || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join(''); }
  function utqgHtml(u, pre) {
    u = u || {};
    return '<div class="grid3">' +
      '<label class="nf"><span>Treadwear</span><input type="number" inputmode="numeric" min="60" max="1200" step="20" id="' + pre + 'Tw" placeholder="e.g. 600" value="' + esc(u.tw || '') + '"></label>' +
      '<label class="nf"><span>Traction</span><select id="' + pre + 'Trac">' + ['', 'AA', 'A', 'B', 'C'].map(function (g) { return '<option value="' + g + '"' + ((u.trac || '') === g ? ' selected' : '') + '>' + (g || '—') + '</option>'; }).join('') + '</select></label>' +
      '<label class="nf"><span>Temperature</span><select id="' + pre + 'Temp">' + ['', 'A', 'B', 'C'].map(function (g) { return '<option value="' + g + '"' + ((u.temp || '') === g ? ' selected' : '') + '>' + (g || '—') + '</option>'; }).join('') + '</select></label></div>';
  }
  /** Type -> brand -> model from Tire Rack's list for a size (selects), or typed when there's no list. */
  function pickHtml(L, x, pre, size) {
    var typedOnly = !L.length && !!normSize(size) && !catalogSize(size);      // truck and bus sizes: no catalog to choose from
    var types = uniq(L.map(function(y){return y.type;}).concat(TYPES,x.type||[])).filter(function(v,i,a){return a.findIndex(function(t){return catalogKey(t)===catalogKey(v);})===i;}).sort();
    // a tire type picked: only the brands and models of that type (when the catalog says the type)
    var typed = x.type && x.type !== 'Other' ? L.filter(function (y) { return catalogKey(y.type) === catalogKey(x.type); }) : [];
    var inType = typed.length ? typed : L;
    var brands = uniq(inType.map(function (y) { return y.brand; })).sort();
    var modelRows = inType.filter(function (y) { return catalogKey(y.brand) === catalogKey(x.brand); });
    var models = uniq(modelRows.map(function (y) { return y.model; })).sort();
    var modelOpts = [];
    models.forEach(function (name) {
      var rows = modelRows.filter(function (y) { return y.model === name; });
      if (rows.length > 1 && rows.every(function (y) { return y.partnum; })) rows.forEach(function (y) {
        modelOpts.push({ v: 'part:' + y.partnum, l: name + ' — ' + [y.serviceDesc, y.loadRange].filter(Boolean).join(' ') });
      });
      else modelOpts.push(name);
    });
    var cur = function (list, val) { return list.find(function (s) { return catalogKey(s) === catalogKey(val); }) || val; };
    var modelValue = x.catalogPart && modelOpts.some(function (o) { return o.v === 'part:' + x.catalogPart; }) ? 'part:' + x.catalogPart : cur(models, x.model);
    var chooseVariant = x.model && !modelOpts.some(function (o) { return (typeof o === 'string' ? o : o.v) === modelValue; }) && models.some(function (m) { return catalogKey(m) === catalogKey(x.model); });
    if (chooseVariant) modelValue = '';
    var otherBrand = x.brandCustom || (x.brand && !brands.some(function (b) { return catalogKey(b) === catalogKey(x.brand); }));
    var otherModel = x.modelCustom || (x.model && !models.some(function (m) { return catalogKey(m) === catalogKey(x.model); }));
    var back = function (kind) { return '<button type="button" class="btn tonal sm" id="' + pre + kind + 'Catalog">Choose from catalog</button>'; };
    return '<div class="tz-pick">'+
      '<label class="nf"><span>Brand</span>' + (otherBrand || !brands.length ? '<input type="text" id="' + pre + 'BrandT" maxlength="30" placeholder="Brand" value="' + esc((x.brand || '').trim()) + '">' + (brands.length ? back('Brand') : '') : '<select id="' + pre + 'Brand">' + opts(brands, cur(brands, x.brand), 'Brand') + '</select>') + '</label>' +
      (typedOnly ? '<label class="nf"><span>Model</span><input type="text" id="' + pre + 'ModelT" maxlength="40" placeholder="Model" value="' + esc(x.model || '') + '"></label>' : '<label class="nf"><span>Model</span><select id="' + pre + 'Model"'+(!models.length?' disabled':'')+'>'+ '<option value="">'+(chooseVariant?'Choose rating for '+esc(x.model):models.length?'Model':'Choose a catalog brand first')+'</option>'+(x.model&&otherModel?'<option value="'+esc(x.model)+'" selected>'+esc(x.model)+'</option>':'')+modelOpts.map(function(o){var v=typeof o==='string'?o:o.v,l=typeof o==='string'?o:o.l;return '<option value="'+esc(v)+'"'+(v===modelValue?' selected':'')+'>'+esc(l)+'</option>';}).join('')+'</select></label>')+ '<label class="nf"><span>Type<small>Auto-selects when brand and model are selected</small>' + A.qBtn(Q.type) + '</span><select id="' + pre + 'Type">' + opts(types, cur(types, x.type), 'Type') + '</select></label></div>';
  }
  /** The car's tire details: size (Tire Rack's factory size), type -> brand -> model, wear rating, warranty, fuel /10. */
  function carDetails(c, t) {
    var L = t.list && t.list.size === t.size ? t.list.items || [] : [], q = A.qBtn, h = '<div class="tz-pic tz-car-visual" aria-hidden="true">'+wheelSvg(c,t,true)+'</div>';
    var SL = t.sizeLookup || {}, fac = SL.found ? SL.factory || [] : [];
    var multi = !!t.multiSize, REQ = '<span class="req" aria-label="required">*</span>';
    h += '<div class="field tz-sw tz-multi"><div class="lbl">My car has more than 1 tire size<small>' + Q.multi + '</small></div><label class="switch"><input type="checkbox" id="tzMulti"' + (multi ? ' checked' : '') + '><span></span></label></div>';
    var hs = '', hv = '';
    hs += '<div class="nf wide"><span>' + (multi ? 'Front tire size' : 'Size') + REQ + q(Q.size) + '</span>';
    var v = ver(c), tr = trOf(c), vn = verName(v), yr = c.year + ' ' + ((tr && tr.make) || c.make) + ' ';
    if (fac.length > 1 && !t.size) hs += '<div class="chips mini wrap" id="tzPick">' + fac.map(function (z) { return '<button data-size="' + esc(z) + '">' + esc(z) + '</button>'; }).join('') + '</div>' +
      '<div class="lead small keep">Your ' + esc(yr + vn) + ' came with ' + fac.length + ' sizes. Pick yours, or type it below.</div>';
    hs += '<input type="text" id="tzSize" maxlength="20" autocapitalize="characters" placeholder="e.g. 195/65R15" value="' + esc(t.size || '') + '"></div>';
    if (multi) hs += '<label class="nf wide"><span>Rear tire size' + REQ + '</span><input type="text" id="tzSizeRear" maxlength="20" autocapitalize="characters" placeholder="e.g. 225/40R18" value="' + esc(t.sizeRear || '') + '"></label>';
    if (t.size && t.sizeSrc === 'tirerack') hs += '<div class="lead small keep tz-src">Factory size for the ' + esc(yr + vn) + ', from Tire Rack.</div>';
    // your version, as Tire Rack names it: matched from your trim when that's certain, else you pick it
    var vers = tr ? pickVersion(c, versionsOf(tr)).ranked : [], others = tr ? (tr.models || []).filter(function (m) { return !tr.clars[m]; }) : [];
    if(tr&&tr.unmatched&&!v)hv += '<div class="lead small keep">No exact vehicle-name match at Tire Rack. Choose only an entry that matches your actual configuration; a regular pickup may not match a cab/chassis or dually. Otherwise enter the size from the vehicle placard.</div>';
    if (tr && !tr.failed && t.sizeSrc !== 'user' && (vers.length || others.length) && !(v && vers.length === 1 && !others.length)) {
      var val = function (x) { return 'v:' + x.model + '\u001f' + x.clar; }, cur = v ? val(v) : '';
      hv += '<label class="nf wide"><span>' + (v ? 'Your version at Tire Rack' : 'Pick your version') + '<small>' + (v && v.auto ? 'matched from your trim' + (c.info && c.info.drive ? ' and drive' : '') + ' · change it if it\'s not yours' : 'Tire Rack lists the ' + esc(yr + base(c)) + ' as these — pick yours to look up its factory size') + '</small></span><select id="tzVerSel">' +
        (v ? '' : '<option value="">Choose…</option>') +
        (vers.length ? '<optgroup label="' + (others.length ? 'Versions' : 'As Tire Rack names them') + '">' + vers.map(function (x) { return '<option value="' + esc(val(x)) + '"' + (val(x) === cur ? ' selected' : '') + '>' + esc(verName(x)) + '</option>'; }).join('') + '</optgroup>' : '') +
        (others.length ? '<optgroup label="' + (vers.length ? 'Other models' : 'Models') + '">' + others.map(function (m) { return '<option value="' + esc('m:' + m) + '">' + esc(m) + (t.trWant === m && busy[c.id] === 'versions' ? ' (loading…)' : '') + '</option>'; }).join('') + '</optgroup>' : '') +
        '</select></label>';
    }
    if (!t.size && busy[c.id] === 'versions') hv += window.__app.ldBar('Asking Tire Rack for the versions of the ' + yr + base(c));
    else if (busy[c.id] === 'size') hv += window.__app.ldBar('Looking up the factory size at Tire Rack');
    var failed = !t.size ? (tr && tr.failed ? tr : SL.failed && v && SL.key === verKey(c) + '|' + vn ? SL : tr && tr.clarFail && !v ? tr.clarError || { failed: 'error' } : null) : t.list && t.list.failed ? t.list : null;
    if (!busy[c.id] && failed) {
      hv += '<div class="lead small keep" role="status" id="tzLookupError">' + (failed.failed === 'unknown' ? 'Tire Rack has no sizes for the ' + esc(yr + vn) + '. Pick another version, or type the size from the sticker inside the driver\'s door.' : esc(failureText(failed))) + '</div>';
      hv += '<div class="tz-retry-row"><button type="button" class="btn tonal sm" id="tzRetry">Retry Tire Rack lookup</button>' +
        (N.openUrl ? '<button type="button" class="btn tonal sm" id="tzOpenSite">Open Tire Rack in browser</button>' : '') + '</div>';
      if (!t.size) hv += '<div class="lead small keep">You can enter the tire size from the sticker inside the driver\'s door.</div>';
    }
    // no size yet: what Tire Rack still needs from you (your version, a failed lookup) comes first, then the size box
    h += t.size ? hs + hv : hv + hs;
    var C = t.corners || {}, locked = sizeMissing(c);
    if (axleChoice(c, t)) h += axleHtml(t);
    // everything else about the tires starts from their size: locked (grayed) until it's filled in
    if (locked) h += '<p class="lead small keep tz-lock-note" id="tzLockNote">Enter your tire size' + (multi ? 's' : '') + ' first: the rest of your tire details starts from ' + (multi ? 'them' : 'it') + '.</p><fieldset class="tz-locked" disabled>';
    if (!multi) h += sameHtml(C.split);
    if (!C.split && !multi) {
      h += carWear(c, t);
      if (busy[c.id] === 'list') h += window.__app.ldBar('Finding the tires made in ' + t.size);
      h += pickHtml(L, t, 'tz', t.size);
      if (t.size && t.list && t.list.failed) h += '<div class="lead small keep">' + (L.length ? 'The tire list may be incomplete.' : 'Couldn\'t get Tire Rack\'s list for ' + esc(t.size) + '. Type the brand and model, and the wear rating from the tire\'s side.') + '</div>';
      if (t.size && L.length && !busy[c.id] && !t.list.failed) h += '<button type="button" class="btn tonal sm" id="tzRefresh">Refresh Tire Rack catalog</button>';
      h += '<div class="nf wide"><span>Wear rating' + q(Q.utqg) + '</span>' + utqgHtml(t.utqg, 'tz') + (t.utqgSrc === 'tirerack' ? '<div class="lead small keep">Wear rating and warranty from Tire Rack.</div>' : '') + '</div>';
      h += '<label class="nf wide"><span>Maker\'s mileage warranty' + q(Q.warranty) + '</span><input type="number" inputmode="numeric" min="0" step="5000" id="tzWarranty" placeholder="e.g. 65000" value="' + esc(+t.warrantyMi > 0 ? t.warrantyMi : '') + '"></label>';
    } else h += carEach(c, t);
    if (locked) h += '</fieldset>';
    if (/^(full|compact)$/.test(spareKind(t))) {
      var sp = spare(t), sd = spareDot(c.year), sdd = dotDate(sd);
      h += '<section class="tz-spare-details" aria-labelledby="tzSpareHeading"><h3 id="tzSpareHeading">Spare tire</h3>' +
        dotField('tzSpareDot', sp.dot, 'your spare', sdd ? 'Optional. Without its code, age is estimated from week 1 of ' + sdd.year + '. Enter the actual code for a more accurate age.' : 'Optional. Last 4 digits of the DOT code on its sidewall.').replace('were made', 'was made') + '</section>';
    }
    return h;
  }
  /** Big trucks, buses and motorhomes say how many axles they have (anything else only if it already has more than one behind). */
  function bigVehicle(c) { return !!(root.Rig && Rig.large(c)); }
  function axleChoice(c, t) { return bigVehicle(c) || extraAxles(t).length > 0; }
  function axleHtml(t) {
    var more = extraAxles(t), all = [{ dual: !!(t.corners || {}).dually }].concat(more), chip = function (attrs, on, text) { return '<button type="button" ' + attrs + ' class="' + (on ? 'on' : '') + '" aria-pressed="' + !!on + '">' + text + '</button>'; };
    return '<div class="tz-cfg tz-axles" id="tzAxles"><span>Rear axles' + A.qBtn('Axles behind the front one, on the vehicle itself. A semi and most coaches have two; a trailer’s axles are on its own page.') + '</span><div class="chips mini">' +
      [1, 2, 3].map(function (n) { return chip('data-axn="' + n + '"', all.length === n, n); }).join('') + '</div>' +
      all.map(function (x, i) { return '<span>' + (all.length > 1 ? 'Rear axle ' + (i + 1) : 'Tires on it') + '</span><div class="chips mini">' + chip('data-axd="' + i + '" data-dual="0"', !x.dual, '2') + chip('data-axd="' + i + '" data-dual="1"', x.dual, '4 (dual)') + '</div>'; }).join('') + '</div>';
  }
  /** A row that opens a submenu: title, one line under it, and an arrow (empty: outlined, nothing filled in yet). */
  function subRow(id, key, title, sub, empty) {
    return '<button type="button" class="sub-ent tz-row' + (empty ? ' empty' : '') + '" id="' + id + '" data-sub="' + esc(key) + '"><span><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span>' + GO + '</button>';
  }
  function trSummary(tr) { return [tr.axles + ' axle' + (tr.axles > 1 ? 's' : '') + ' × ' + tr.per + ' tires', tr.size, typeof Rig!=='undefined'&&Rig.valid('heightIn',tr.heightIn)?Rig.feet(tr.heightIn)+' tall':'', tr.brand ? tr.brand + (tr.model ? ' ' + tr.model : '') : ''].filter(Boolean).join(' · '); }
  /** A trailer's details: its name, axles and tires per axle, and its tires (size -> Tire Rack, wear rating, warranty). */
  function trailerVisual(tr,locked) {
    var icon=locked?'M7 11V7a5 5 0 0110 0v4':'M7 11V7a5 5 0 019-3';
    var h='<div class="tz-tr-visual"><div class="tz-tr-diagram"><button type="button" class="tz-length-lock" id="ttLengthLock" aria-label="'+(locked?'Unlock trailer dimensions':'Lock and save trailer dimensions')+'" aria-pressed="'+(!locked)+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icon+' M5 11h14v10H5z M12 15v3"/></svg></button><svg role="img" aria-label="Trailer viewed from above, dimension rulers in feet"></svg>';
    axlePositions(tr,tires(G().car()).corners).forEach(function(v,i){h+='<button type="button" data-tr-axle="'+i+'" role="slider" aria-label="Axle '+(i+1)+' position, front to rear" aria-valuemin="0" aria-valuemax="100"><svg aria-hidden="true"></svg></button>';});
    ['left','right','length'].forEach(function(kind){h+='<button type="button" class="tz-tr-resize" data-tr-resize="'+kind+'"'+(locked?' disabled':'')+' role="slider" aria-label="Resize trailer '+(kind==='length'?'body length':kind==='left'?'driver-side width':'passenger-side width')+'" aria-valuemin="0.25" aria-valuemax="200"><svg viewBox="0 0 44 44" aria-hidden="true"><path d="'+(kind==='length'?'M22 10 V34 M17 15 L22 10 L27 15 M17 29 L22 34 L27 29':'M10 22 H34 M15 17 L10 22 L15 27 M29 17 L34 22 L29 27')+'" class="tz-drag-arrows"/></svg></button>';});
    return h+'</div><p class="lead small keep">'+(locked?'Unlock to edit length or width.':'Lock to save dimensions and layout changes; leaving discards this preview.')+' Drag axles or unlocked body edges. Measurements exclude hitch and tires. Wheels use nominal tire sizes'+(trailerGeometry(tr,tires(G().car()).corners).known?'.':'; enter Size for accurate scaling.')+'</p></div>';
  }
  function trailerView(g,width) {
    var z=g.geometry,scale=.8*Math.min((width-52)/(z.leftFt+z.rightFt+g.leftReach+g.rightReach),300/z.lengthFt);
    return {width:width,scale:scale,x:(width-(z.leftFt+z.rightFt+g.leftReach+g.rightReach)*scale)/2+(z.leftFt+g.leftReach)*scale,y:72};
  }
  function paintTrailer(b,tr,frozen) {
    var t=tires(G().car()),g=trailerGeometry(tr,t.corners),z=g.geometry,diagram=b.querySelector('.tz-tr-diagram'),v=frozen||trailerView(g,diagram.clientWidth),s=v.scale;
    var left=v.x-z.leftFt*s,right=v.x+z.rightFt*s,bottom=v.y+z.lengthFt*s,svg=diagram.querySelector(':scope > svg');
    svg.setAttribute('viewBox','0 0 '+v.width+' 420');
    var h='<path d="M'+v.x+' '+(v.y-16)+' V'+(v.y-12)+' L'+left+' '+v.y+' M'+v.x+' '+(v.y-12)+' L'+right+' '+v.y+'" class="tz-hitch"/><rect data-tr-body x="'+left+'" y="'+v.y+'" width="'+((z.leftFt+z.rightFt)*s)+'" height="'+(z.lengthFt*s)+'" rx="4" class="il-body"/>';
    var width=z.leftFt+z.rightFt,step=Math.max(1,Math.ceil(width/10));
    h+='<g class="tz-ruler"><g data-width-ruler><path d="M'+left+' '+(bottom+36)+' H'+right+'"/>';
    for(var a=0;a<=width;a+=step)h+='<path d="M'+(left+a*s)+' '+(bottom+33)+' V'+(bottom+39)+'"/>';
    h+='<text x="'+((left+right)/2)+'" y="'+(bottom+52)+'" text-anchor="middle">'+width.toFixed(1)+' ft</text></g><path d="M'+(v.width-10)+' '+v.y+' V'+bottom+'"/>';
    step=Math.max(1,Math.ceil(z.lengthFt/12));for(a=0;a<=z.lengthFt;a+=step)h+='<path d="M'+(v.width-13)+' '+(v.y+a*s)+' H'+(v.width-7)+'"/>';
    h+='<text transform="translate('+(v.width-17)+' '+((v.y+bottom)/2)+') rotate(-90)" text-anchor="middle">'+z.lengthFt.toFixed(1)+' ft</text></g>';
    svg.innerHTML=h;
    var P=trailerPositions(t,tr);
    diagram.querySelectorAll('[data-tr-axle]').forEach(function(button){
      var i=+button.dataset.trAxle,ax=g.axles[i],height=Math.max(44,(ax.diameter+g.padding)*s),y=v.y+g.centers[i]*s,minX=Infinity,maxX=-Infinity;
      ax.wheels.forEach(function(w){var x=w.side==='left'?left-w.offset*s:right+w.offset*s;minX=Math.min(minX,x-w.width*s/2);maxX=Math.max(maxX,x+w.width*s/2);});
      button.style.left=minX+'px';button.style.width=(maxX-minX)+'px';button.style.height=height+'px';button.style.transform='translateY('+(y-height/2)+'px)';button.setAttribute('aria-valuenow',Math.round(g.positions[i]*100));
      var wheelSvg=button.querySelector('svg');wheelSvg.setAttribute('viewBox',minX+' '+(-height/2)+' '+(maxX-minX)+' '+height);wheelSvg.style.height=height+'px';
      var wheels='<line x1="'+minX+'" y1="0" x2="'+maxX+'" y2="0" class="tz-axle"/>';
      ax.wheels.forEach(function(w){var x=w.side==='left'?left-w.offset*s:right+w.offset*s,p=P.filter(function(p){return p.k===w.key;})[0],d=depthAt(t,p);
        wheels+='<g class="tz-w"><rect data-wheel="'+esc(w.key)+'" x="'+(x-w.width*s/2)+'" y="'+(-w.diameter*s/2)+'" width="'+(w.width*s)+'" height="'+(w.diameter*s)+'" rx="3" style="fill:'+(d!=null?hue(depthGood(d)):'var(--line)')+'"/></g>';
      });
      wheels+='<path d="M'+(v.x-22)+' -8 l4 -4 l4 4 M'+(v.x-22)+' 8 l4 4 l4 -4 M'+(v.x+14)+' -8 l4 -4 l4 4 M'+(v.x+14)+' 8 l4 4 l4 -4" class="tz-drag-arrows"/><text x="'+v.x+'" y="4" text-anchor="middle" class="tz-trn">'+(i+1)+'</text>';
      wheelSvg.innerHTML=wheels;
    });
    diagram.querySelectorAll('[data-tr-resize]').forEach(function(button){var kind=button.dataset.trResize;button.style.left=((kind==='left'?left:kind==='right'?right:v.x)-22)+'px';button.style.top=((kind==='length'?bottom:v.y+z.lengthFt*s*.18)-22)+'px';button.setAttribute('aria-valuenow',(kind==='length'?z.lengthFt:kind==='left'?z.leftFt:z.rightFt).toFixed(2));});
    var fields={ttLength:z.lengthFt,ttWidth:z.leftFt+z.rightFt,ttLeft:z.leftFt,ttRight:z.rightFt};Object.keys(fields).forEach(function(id){var input=b.querySelector('#'+id);if(input&&document.activeElement!==input)input.value=+fields[id].toFixed(2);});
    var note=b.querySelector('#ttGeometryNote');if(note){note.textContent=tr.geometryNote||'';note.classList.toggle('hidden',!tr.geometryNote);}
    paintSide(b,tr,g,v);
    return v;
  }
  /** Physical draft geometry; stable HTML capture targets and one paint per frame, one save on release. */
  function bindTrailerVisual(b,tr,done,locked) {
    var diagram=b.querySelector('.tz-tr-diagram'),dispose=[],view=paintTrailer(b,tr),corners=tires(G().car()).corners;
    diagram.querySelectorAll('[data-tr-axle],[data-tr-resize]').forEach(function(button){
      var index=button.dataset.trAxle==null?null:+button.dataset.trAxle,kind=button.dataset.trResize,drag=null,frame=0;
      // Chrome may retarget a finger just outside a button. Let that swipe pan natively; only accepted axle grabs cancel it.
      var touchStart=function(e){if(drag)e.preventDefault();};if(index!=null)button.addEventListener('touchstart',touchStart,{passive:false});
      var flush=function(){frame=0;if(!drag)return;var dx=(drag.x-drag.x0)/drag.view.scale,dy=(drag.y-drag.y0)/drag.view.scale;
        if(index!=null)moveAxle(drag.draft,index,drag.start+dy/drag.travel,corners);
        else {delete drag.draft.geometryNote;var z=drag.draft.geometry,original=drag.original;
          if(kind==='length')z.lengthFt=Math.max(.25,Math.min((420-60-drag.view.y)/drag.view.scale,original.lengthFt+dy));
          else {var value=(kind==='left'?original.leftFt-dx:original.rightFt+dx),limit=kind==='left'?(drag.view.x-26)/drag.view.scale-trailerGeometry(drag.draft,corners).leftReach:(drag.view.width-26-drag.view.x)/drag.view.scale-trailerGeometry(drag.draft,corners).rightReach;
            if(z.symmetric)limit=Math.min((drag.view.x-26)/drag.view.scale-trailerGeometry(drag.draft,corners).leftReach,(drag.view.width-26-drag.view.x)/drag.view.scale-trailerGeometry(drag.draft,corners).rightReach);
            z[kind==='left'?'leftFt':'rightFt']=Math.max(.25,Math.min(limit,value));if(z.symmetric)z.leftFt=z.rightFt=z[kind==='left'?'leftFt':'rightFt'];
          }normalizeTrailer(drag.draft,corners);
        }paintTrailer(b,drag.draft,drag.view);
      };
      button.onpointerdown=function(e){if(e.button!==0||drag||button.disabled||diagram.querySelector('[data-dragging]'))return;var rect=button.getBoundingClientRect();if(index!=null&&(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom))return;e.preventDefault();button.dataset.dragging='true';button.focus({preventScroll:true});var g=trailerGeometry(tr,corners);view=paintTrailer(b,tr);drag={id:e.pointerId,x0:e.clientX,y0:e.clientY,x:e.clientX,y:e.clientY,view:view,start:g.positions[index],travel:g.travel,original:Object.assign({},g.geometry),draft:Object.assign({},tr,{geometry:Object.assign({},g.geometry),axlePositions:g.positions.slice()})};button.setPointerCapture(e.pointerId);};
      button.onpointermove=function(e){if(!drag||drag.id!==e.pointerId)return;e.preventDefault();drag.x=e.clientX;drag.y=e.clientY;if(!frame)frame=requestAnimationFrame(flush);};
      var end=function(e){if(!drag||drag.id!==e.pointerId)return;if(frame)cancelAnimationFrame(frame);frame=0;var commit=e.type==='pointerup';
        if(commit){drag.x=e.clientX;drag.y=e.clientY;flush();tr.geometry=drag.draft.geometry;tr.axlePositions=drag.draft.axlePositions;if(drag.draft.geometryNote)tr.geometryNote=drag.draft.geometryNote;else delete tr.geometryNote;if(locked)save();}
        drag=null;delete button.dataset.dragging;if(button.hasPointerCapture(e.pointerId))button.releasePointerCapture(e.pointerId);view=paintTrailer(b,tr);done();};
      button.onpointerup=end;button.onpointercancel=end;button.onlostpointercapture=end;
      button.onkeydown=function(e){var step={ArrowUp:-1,ArrowLeft:-1,ArrowDown:1,ArrowRight:1}[e.key];if(step==null||drag||button.disabled)return;e.preventDefault();if(index!=null)moveAxle(tr,index,axlePositions(tr,corners)[index]+step*.025,corners);else {var z=tr.geometry;delete tr.geometryNote;if(kind==='length')z.lengthFt=Math.max(.25,z.lengthFt+step*.25);else {var key=kind==='left'?'leftFt':'rightFt';z[key]=Math.max(.25,z[key]+step*.25);if(z.symmetric)z.leftFt=z.rightFt=z[key];}normalizeTrailer(tr,corners);}view=paintTrailer(b,tr);if(locked)save();done();};
      dispose.push(function(){if(frame)cancelAnimationFrame(frame);button.removeEventListener('touchstart',touchStart);drag=null;});
    });return function(){dispose.forEach(function(stop){stop();});};
  }
  /** What a by-mileage tire's button says: Specify (nothing yet), what it still needs, or its miles, warranty and tread. */
  function tireLine(t,p) {
    var x=(t.corners||{})[p.k]||{},need=needAll(t,p),w=warrantyOf(x,p.unit);
    if(need.length&&(x.miles===''||x.miles==null)&&!x.rotated&&!(+x.warrantyMi>0)&&!x.dot)return 'Specify';      // nothing entered on this tire yet
    if(need.length)return 'Needs '+need.map(function(n){return {miles:'miles',warranty:'warranty',rotated:'rotation',dot:'date made'}[n];}).join(', ');
    return Number(x.miles).toLocaleString()+' mi · '+(w?(w/1000)+'k warranty · ':'')+'~'+depthAt(t,p)+'/32';
  }
  /** Under an axle's measured tires: what they are (one line when they're all alike). */
  function ownModels(C,ks,u) {
    var usual=[u.brand,u.model].filter(Boolean).join(' '),L=ks.map(function(k){var x=C[k]||{};return [x.brand,x.model].filter(Boolean).join(' ')||usual;});
    if(!L.some(Boolean))return '';
    var who=function(k){return (/(^l[fr]|^r\dl|:a\dl)/.test(k)?'Driver':'Passenger')+(/i$/.test(k)?' inner':/o$/.test(k)||ks.length===4?' outer':'')+': ';};
    return '<p class="tz-own">'+(L.every(function(s){return s===L[0];})?esc(L[0]):L.map(function(s,i){return s&&who(ks[i])+esc(s);}).filter(Boolean).join('<br>'))+'</p>';
  }
  function carTireRows(c,t,byMiles,deep) {
    var C=t.corners||{},P=positions(t).filter(function(p){return !p.trailer;}),h='<div class="tz-tr-tires tz-car-tires">';
    var more=extraAxles(t),axles=['front','rear'].concat(more.map(function(x,i){return i+2;}));
    axles.forEach(function(axle){['driver','passenger'].forEach(function(side){
      var n=+axle,dual=n?more[n-2].dual:axle==='rear'&&C.dually,all=n?axleKeys(n,dual):axle==='front'?['lf','rf']:dual?['lr','lri','rri','rr']:['lr','rr'],half=all.length/2,keys=side==='driver'?all.slice(0,half):all.slice(half);
      var need1=!dual&&needAll(t,P.filter(function(p){return p.k===keys[0];})[0]).length;
      h+='<section class="tz-tr-side'+(dual?' dual':'')+'"><div class="tz-tr-side-label">'+(axle==='front'?'Front':more.length?'Rear axle '+(n||1):'Rear')+', '+side+' side'+(need1?'<span class="req" aria-label="required">*</span>':'')+'</div><div class="tz-gl">';
      keys.forEach(function(k){var p=P.filter(function(p){return p.k===k;})[0],need=needAll(t,p);
        h+='<div class="nf tz-c">'+(dual?'<span>'+(k==='lri'||k==='rri'||/^r\d[lr]i$/.test(k)?'Inner':'Outer')+(need.length?'<span class="req" aria-label="required">*</span>':'')+'</span>':'');
        h+=byMiles?'<button type="button" class="tz-tire" data-tire="'+k+'" aria-label="Specify '+esc(p.name)+'"><span>'+esc(tireLine(t,p))+'</span>'+GO+'</button>':'<select data-corner="'+k+'" aria-label="'+esc(p.name)+'">'+depthOpts((C[k]||{}).depth,deep,true,dual)+'</select><input class="tz-dot-in" data-dot="'+k+'" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="Made: 2319" aria-label="'+esc(p.name)+': DOT date code (week and year made)" value="'+esc((C[k]||{}).dot||'')+'"'+(dotOk((C[k]||{}).dot)?'':' aria-invalid="true"')+'>';
        h+='</div>';
      });h+='</div></section>';
    if(!byMiles&&side==='passenger')h+=ownModels(C,all,t);});});return h+'</div>';
  }
  function trailerDepth(t,tr,p) {
    var x=(t.corners||{})[p.k]||{},ok=dotOk(x.dot);
    return '<select data-tr-corner="'+esc(p.k)+'" aria-label="'+esc(p.name)+'">'+depthOpts(x.depth,deepest(x.type||tr.type,bigVehicle(G().car())),true,tr.per===4)+'</select><input class="tz-dot-in" data-tr-dot="'+esc(p.k)+'" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="Made: 2319" aria-label="'+esc(p.name)+': DOT date code (week and year made)" value="'+esc(x.dot||'')+'"'+(ok?'':' aria-invalid="true"')+'>';
  }
  function trailerTireRows(tr) {
    var t=tires(G().car()), P=trailerPositions(t,tr), measured=tr.mode==='depth', h='<div class="seg2" id="ttBy">'+[['miles','By mileage'],['depth','By tread depth']].map(function(o){return '<button type="button" data-tr-by="'+o[0]+'" class="'+((o[0]==='depth')===measured?'on':'')+'">'+o[1]+'</button>';}).join('')+'</div><div class="tz-tr-tires">';
    for(var a=1;a<=(tr.axles||1);a++)['driver','passenger'].forEach(function(side){
      var dual=tr.per===4, prefix=tr.id+':a'+a, keys=dual?(side==='driver'?['lo','li']:['ri','ro']):(side==='driver'?['l']:['r']);
      h+='<section class="tz-tr-side'+(dual?' dual':'')+'"><div class="tz-tr-side-label">'+esc((tr.name||'Trailer')+', axle '+a+', '+side+' side')+(!dual&&needs(t,P.filter(function(pos){return pos.k===prefix+keys[0];})[0]).length?'<span class="req">*</span>':'')+'</div><div class="tz-gl">';
      keys.forEach(function(s,j){var p=P.filter(function(pos){return pos.k===prefix+s;})[0];
        h+='<div class="nf tz-c">'+(dual?'<span>'+((s==='li'||s==='ri')?'Inner':'Outer')+(needs(t,p).length?'<span class="req">*</span>':'')+'</span>':'')+(measured?trailerDepth(t,tr,p):'<button type="button" class="tz-tire" data-tr-tire="'+esc(p.k)+'" aria-label="Specify '+esc(p.name)+'"><span>'+esc(tireLine(t,p))+'</span>'+GO+'</button>')+'</div>';
      });h+='</div></section>';
      if(measured&&side==='passenger')h+=ownModels(t.corners||{},(dual?['lo','li','ri','ro']:['l','r']).map(function(s){return prefix+s;}),tr);
    });
    return h+'</div>';
  }
  function layoutPreview(tr,edit) { return edit.draft?Object.assign({},tr,{geometry:Object.assign({},edit.draft.geometry),axlePositions:edit.draft.axlePositions.slice(),geometryNote:edit.draft.geometryNote}):tr; }
  function layoutData(tr) { return {geometry:Object.assign({},tr.geometry),axlePositions:(tr.axlePositions||[]).slice(),geometryNote:tr.geometryNote}; }
  /** Keep text at the left and its chevron at the right; omit only when the actual text no longer fits. */
  function tireArrowFit(b) {
    var buttons=Array.from(b.querySelectorAll('.tz-tr-side.dual .tz-tire')),frame=0;
    var fit=function(){frame=0;buttons.forEach(function(button){var span=button.querySelector('span'),svg=button.querySelector('svg'),css=getComputedStyle(button),range=document.createRange();range.selectNodeContents(span);
      var needed=range.getBoundingClientRect().width+(parseFloat(getComputedStyle(svg).width)||12)+(parseFloat(css.columnGap)||0)+(parseFloat(css.paddingLeft)||0)+(parseFloat(css.paddingRight)||0);
      button.classList.toggle('no-arrow',needed>button.clientWidth+.5);
    });};
    var soon=function(){if(!frame)frame=requestAnimationFrame(fit);},observer=new ResizeObserver(soon);
    buttons.forEach(function(button){observer.observe(button);observer.observe(button.querySelector('span'));});window.addEventListener('resize',soon);fit();
    return function(){observer.disconnect();window.removeEventListener('resize',soon);if(frame)cancelAnimationFrame(frame);};
  }
  // ---- the side view: how tall the trailer is, for low bridges, and the rest of the rig's size for truck routes (rig.js)
  var STAND_IN = 96;   // in; what the side view is drawn at until a height is entered (dashed, and said to be not entered)
  /** The combination a trailer's page is about: the trailers hooked up with it, or it alone while it's unhooked. */
  function rigTrailers(t, tr) { var on = hooked(t); return on.indexOf(tr) >= 0 ? on : [tr]; }
  function heightText(tr) { var h = Rig.valid('heightIn', tr.heightIn); return h == null ? 'Height not entered' : Rig.feet(h); }
  function ftIn(id, value, what) { return RigUI.ftIn(id, value, what); }
  var LOCK = ['M7 11V7a5 5 0 0110 0v4 M5 11h14v10H5z M12 15v3', 'M7 11V7a5 5 0 019-3 M5 11h14v10H5z M12 15v3'];   // closed, open: as on the drawing above
  function sideView(tr) {
    return '<section class="tz-side" aria-labelledby="ttSideTitle"><h4 id="ttSideTitle">Side view and height</h4><div class="tz-side-diagram"><svg role="img"></svg><button type="button" class="tz-length-lock" id="ttHeightLock"><svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg></button><button type="button" class="tz-height-handle" id="ttHeightHandle" role="slider" aria-orientation="vertical" aria-label="Trailer height, ground to the highest point" aria-valuemin="' + Rig.LIMITS.heightIn[0] + '" aria-valuemax="' + Rig.LIMITS.heightIn[1] + '"><svg viewBox="0 0 44 44" aria-hidden="true"><path d="M22 10 V34 M17 15 L22 10 L27 15 M17 29 L22 34 L27 29" class="tz-drag-arrows"/></svg></button></div>' +
      '<div class="tz-height-now"><b id="ttHeightNow" role="status"></b><button type="button" class="btn tonal sm hidden" id="ttHeightUndo">Undo</button></div>' +
      '<div class="tz-height-row" role="group" aria-label="Height"><button type="button" class="btn tonal sm" id="ttHeightDown" aria-label="One inch lower">− 1 in</button>' + ftIn('ttHeight', Rig.valid('heightIn', tr.heightIn), 'Height') + '<button type="button" class="btn tonal sm" id="ttHeightUp" aria-label="One inch taller">+ 1 in</button></div><p class="lead small keep tz-err" id="ttHeightErr" role="alert"></p>' +
      '<p class="lead small keep"><span id="ttHeightHelp"></span> Height is from the ground to the highest point, including roof air conditioners and vents. Measure it with the trailer empty and level: posted bridge heights leave little room, and a brochure’s number may leave out what’s on the roof.</p></section>';
  }
  function rigForm(t, tr, edit) {
    var list = rigTrailers(t, tr), c = Rig.combo({ tires: t }, list), names = list.map(function (x) { return x.name || 'Trailer'; }).join(' + ');
    var num = RigUI.num, semi = Rig.large(G().car()) === 'semi';
    return '<details class="tz-rig" id="ttRig"' + (edit.rigOpen ? ' open' : '') + '><summary><span>Rig size for truck routes<small id="ttRigLeft"></small></span></summary>' +
      num('ttWeight', 'This trailer, loaded (lb)', 'From a scale ticket if you have one.', Rig.valid('weightLb', tr.weightLb), true, 'weightLb') +
      num('ttKing', semi ? 'Kingpin to center of last axle (ft)' : 'Hitch to center of last axle (ft)', (semi ? 'To the rearmost axle, slid where you run it. California limits this. About 40 ft is common on a 53 ft trailer, but that’s only an estimate: measure yours.' : 'From the ball or pin to the trailer’s rearmost axle.') + ' 6 inches is 0.5.', Rig.valid('kingpinFt', tr.kingpinFt), true, 'kingpinFt') +
      '<h4>' + esc(names) + ' and the towing vehicle together</h4>' +
      '<div class="nf wide" role="group" aria-label="Is the towing vehicle taller?"><span>Is the towing vehicle taller?</span><div class="seg2"><button type="button" data-rig-veh="no">No</button><button type="button" data-rig-veh="yes">Yes or not sure</button></div><small class="keep" id="ttVehNote"></small></div>' +
      '<div class="tz-height-row" id="ttVehRow" role="group" aria-label="Towing vehicle height">' + ftIn('ttVeh', Rig.valid('heightIn', t.vehicleHeightIn), 'Towing vehicle height') + '</div><p class="lead small keep tz-err" id="ttVehErr" role="alert"></p>' +
      num('ttRigLength', 'Total length (ft)', 'Hooked up, from the front bumper to the very back.', Rig.valid('lengthFt', c.lengthFt), false, 'lengthFt') +
      num('ttRigWeight', 'Total loaded weight (lb)', 'Everything together: vehicle, trailer, load, fuel and people.', Rig.valid('weightLb', c.weightLb), false, 'weightLb') +
      RigUI.load() +
      num('ttRigWidth', 'Widest point (in)', 'Tires and fenders included, mirrors not. A full-size semi is 102.', Rig.valid('widthIn', c.widthIn), true, 'widthIn') +
      num('ttBase', 'Towing vehicle’s wheelbase (in)', RigUI.BASE, Rig.valid('wheelbaseIn', t.wheelbaseIn), true, 'wheelbaseIn') +
      '<p class="lead small keep">Leave out what you don’t know; it stays marked as unknown. Another trailer keeps its own answers.</p></details>';
  }
  /** Same scale, body length and axle places as the drawing above it (paintTrailer calls this with its view). */
  function paintSide(b, tr, g, v, frozen) {
    var box = b.querySelector('.tz-side-diagram'); if (!box) return null;
    var set = Rig.valid('heightIn', tr.heightIn), h = (set == null ? STAND_IN : set) / 12, s = v.scale, top = frozen ? frozen.top : Math.min(16, Math.ceil(h) + 2), x = 22, len = g.geometry.lengthFt * s, pad = 52, ground = pad + top * s, roof = ground - h * s;
    var dia = Math.max.apply(null, g.axles.map(function (a) { return a.diameter; })), deck = ground - Math.min(h * .5, dia * .6) * s, svg = box.querySelector('svg');
    box.style.height = (ground + 12) + 'px'; svg.setAttribute('viewBox', '0 0 ' + v.width + ' ' + (ground + 12)); svg.setAttribute('aria-label', 'Trailer viewed from the side, front at the left: body ' + g.geometry.lengthFt.toFixed(1) + ' ft long. ' + (set == null ? 'Height not entered; drawn dashed.' : Rig.feet(set) + ' to the highest point.'));
    var hitch = Math.min(deck + 6, ground - 6), out = '<path data-side-ground d="M0 ' + ground + ' H' + v.width + '" class="tz-axle"/><path d="M' + x + ' ' + hitch + ' H4" class="tz-hitch"/>' +
      '<rect data-side-body x="' + x + '" y="' + roof + '" width="' + len + '" height="' + (deck - roof) + '" rx="3" class="il-body' + (set == null ? ' tz-unset' : '') + '"/>';
    g.centers.forEach(function (c, i) { var r = g.axles[i].diameter * s / 2; out += '<circle data-side-wheel="' + i + '" cx="' + (x + c * s) + '" cy="' + (ground - r) + '" r="' + r + '" class="tz-side-wheel"/>'; });
    out += '<g class="tz-side-ruler"><path d="M' + (x + 8) + ' ' + ground + ' V' + roof + ' M' + (x + 4) + ' ' + roof + ' H' + (x + 12) + '"/></g><text x="' + x + '" y="' + (roof - 8) + '" class="tz-side-label">' + (set == null ? 'Not entered' : Rig.feet(set)) + '</text>';
    svg.innerHTML = out;
    var handle = b.querySelector('#ttHeightHandle'); handle.style.left = (x + Math.max(len * .62, 66) - 22) + 'px'; handle.style.top = (roof - 22) + 'px';
    if (set == null) handle.removeAttribute('aria-valuenow'); else handle.setAttribute('aria-valuenow', set);
    handle.setAttribute('aria-valuetext', set == null ? 'Not entered' : Rig.feet(set));
    return { top: top, scale: s };
  }
  /** Height and rig fields. They change in place, not by redrawing the page, so the box you go to next keeps the focus. */
  function bindSize(b, t, tr, visual, edit, done) {
    var $q = function (x) { return b.querySelector('#' + x); }, handle = $q('ttHeightHandle'), list = rigTrailers(t, tr), carLike = { tires: t }, drag = null, frame = 0;
    var write = function (el, v) { if (el && document.activeElement !== el) el.value = v; };
    var show = function (frozen, live) {
      var now = live == null ? Rig.valid('heightIn', tr.heightIn) : live, shown = Object.assign({}, visual, { heightIn: now });   // a drag is only shown until the finger lifts
      if (frozen) paintSide(b, shown, trailerGeometry(visual, t.corners), frozen.view, frozen); else paintTrailer(b, shown);
      $q('ttHeightNow').textContent = now == null ? 'Height not entered' : Rig.feet(now) + ' to the highest point';
      write($q('ttHeightFt'), now == null ? '' : Math.floor(now / 12)); write($q('ttHeightIn'), now == null ? '' : now % 12);
      $q('ttHeightDown').disabled = now == null || now <= Rig.LIMITS.heightIn[0]; $q('ttHeightUp').disabled = now == null || now >= Rig.LIMITS.heightIn[1];
      $q('ttHeightUndo').classList.toggle('hidden', !edit.undo || !!drag);
    };
    var rig = function () {
      var r = Rig.of(carLike, list), c = Rig.combo(carLike, list), own = Rig.valid('heightIn', t.vehicleHeightIn), top = list.every(function (x) { return Rig.valid('heightIn', x.heightIn) != null; });
      $q('ttRigLeft').textContent = RigUI.sizeLine(r); if (edit.towShow) edit.towShow();
      var tallest = Math.max.apply(null, list.map(function (x) { return Rig.valid('heightIn', x.heightIn) || 0; })), no = top && Rig.valid('heightIn', c.vehicleUnderIn) != null && tallest >= c.vehicleUnderIn && !(own > tallest), yes = !no && (own != null || !!edit.vehicle);
      b.querySelectorAll('[data-rig-veh]').forEach(function (x) { var on = x.dataset.rigVeh === 'no' ? no : yes; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); if (x.dataset.rigVeh === 'no') x.disabled = !top; });
      $q('ttVehNote').textContent = top ? 'Count everything on its roof. The taller of the two decides which bridges fit.' : (list.length > 1 ? 'Enter every hooked-up trailer’s height first.' : 'Enter the trailer’s height first.');
      $q('ttVehRow').classList.toggle('hidden', !yes);
      form.paintYesNo(c);
      if (!edit.bad || !edit.bad.ttKing) $q('ttKingErr').textContent = tr.kingpinFt != null && r.kpraFt == null && list.length === 1 ? 'That’s too long for this trailer’s body. Check both.' : '';
      if (!edit.bad || !edit.bad.ttRigLength) $q('ttRigLengthErr').textContent = c.lengthFt != null && r.lengthFt == null ? 'That’s no longer than the trailer’s body. Check both.' : '';
      if (!edit.bad || !edit.bad.ttRigWeight) $q('ttRigWeightErr').textContent = c.weightLb != null && r.weightLb == null ? 'That’s no more than the trailer alone. Check both.' : '';
      if (!edit.bad || !edit.bad.ttRigWidth) $q('ttRigWidthErr').textContent = c.widthIn != null && r.widthIn == null ? 'That’s narrower than the trailer’s body. Check both.' : '';
    };
    var changed = function () { save(); rig(); done(); };
    var setHeight = function (v, undo) { if (v == null) delete tr.heightIn; else tr.heightIn = v; visual.heightIn = tr.heightIn; edit.undo = undo || null; problem('ttHeight', [], ''); show(); changed(); };
    // The roof handle has its own lock, closed each time the page opens (edit lives as long as the page, so a redraw keeps
    // it): swiping past it scrolls the page. Typing and the 1 in buttons are deliberate and work either way.
    var lock = function () { var open = !!edit.heightOpen, x = $q('ttHeightLock'); handle.disabled = !open; x.setAttribute('aria-label', open ? 'Lock trailer height handle' : 'Unlock trailer height handle'); x.setAttribute('aria-pressed', open); x.querySelector('path').setAttribute('d', LOCK[open ? 1 : 0]); $q('ttHeightHelp').textContent = open ? 'Drag the roof, or type the height. Lock it when you’re done.' : 'Unlock to drag the roof, or type the height.'; };
    $q('ttHeightLock').onclick = function () { if (drag) return; edit.heightOpen = !edit.heightOpen; lock(); }; lock();
    // An entry that wasn't saved stays in its box with the reason, also when a lookup's reply redraws the page.
    var form = RigUI.fields(b, edit), problem = form.problem, typed = form.typed;
    typed('ttHeight', function (v) { setHeight(v); });
    typed('ttVeh', function (v) { if (v == null) delete t.vehicleHeightIn; else t.vehicleHeightIn = v; edit.vehicle = true; changed(); });
    var step = function (by) { var h = Rig.valid('heightIn', tr.heightIn), v = Rig.valid('heightIn', (h == null ? STAND_IN : h) + by); if (v != null) setHeight(v); };
    $q('ttHeightDown').onclick = function () { step(-1); }; $q('ttHeightUp').onclick = function () { step(1); };
    $q('ttHeightUndo').onclick = function () { var u = edit.undo; if (u) setHeight(u.was); $q('ttHeightFt').focus({ preventScroll: true }); };
    var flush = function () {
      frame = 0; if (!drag) return; if (!drag.moved && Math.abs(drag.y - drag.y0) < 4) return; drag.moved = true;
      drag.v = Math.max(Rig.LIMITS.heightIn[0], Math.min(drag.top * 12, Rig.LIMITS.heightIn[1], Math.round(drag.start + (drag.y0 - drag.y) / drag.scale * 12))); show(drag, drag.v);
    };
    handle.onpointerdown = function (e) {
      if (e.button !== 0 || drag || handle.disabled || b.querySelector('[data-dragging]')) return; e.preventDefault(); if (b.contains(document.activeElement)) document.activeElement.blur(); handle.focus({ preventScroll: true });
      var view = paintTrailer(b, visual), was = Rig.valid('heightIn', tr.heightIn), side = paintSide(b, visual, trailerGeometry(visual, t.corners), view);
      drag = { id: e.pointerId, y0: e.clientY, y: e.clientY, was: was, start: was == null ? STAND_IN : was, view: view, top: side.top, scale: side.scale, moved: false, v: null };
      handle.dataset.dragging = 'true'; handle.setPointerCapture(e.pointerId);
    };
    handle.onpointermove = function (e) { if (!drag || drag.id !== e.pointerId) return; e.preventDefault(); drag.y = e.clientY; if (!frame) frame = requestAnimationFrame(flush); };
    var end = function (e) {
      if (!drag || drag.id !== e.pointerId) return; if (frame) cancelAnimationFrame(frame); frame = 0;
      if (e.type === 'pointerup') { drag.y = e.clientY; flush(); }
      var d = drag; drag = null; delete handle.dataset.dragging; if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
      if (e.type === 'pointerup' && d.moved && d.v !== d.was) setHeight(d.v, { was: d.was }); else { show(); done(); }
    };
    handle.onpointerup = end; handle.onpointercancel = end; handle.onlostpointercapture = end;
    handle.onkeydown = function (e) { var by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 12, PageDown: -12 }[e.key]; if (!by || drag || handle.disabled) return; e.preventDefault(); step(by); };
    // the rest of the rig
    $q('ttRig').ontoggle = function () { edit.rigOpen = this.open; };
    var number = function (id, field, put, whole) { form.number(id, field, function (v) { put(v); changed(); }, whole); };
    number('ttWeight', 'weightLb', function (v) { if (v == null) delete tr.weightLb; else tr.weightLb = v; }, true);
    number('ttKing', 'kingpinFt', function (v) { if (v == null) delete tr.kingpinFt; else tr.kingpinFt = v; });
    number('ttBase', 'wheelbaseIn', function (v) { if (v == null) delete t.wheelbaseIn; else t.wheelbaseIn = v; });
    number('ttRigLength', 'lengthFt', function (v) { Rig.setCombo(carLike, list, 'lengthFt', v); });
    number('ttRigWeight', 'weightLb', function (v) { Rig.setCombo(carLike, list, 'weightLb', v); }, true);
    number('ttRigWidth', 'widthIn', function (v) { Rig.setCombo(carLike, list, 'widthIn', v); }, true);
    form.yesNo(carLike, list, changed);
    b.querySelectorAll('[data-rig-veh]').forEach(function (x) { x.onclick = function () {
      if (x.dataset.rigVeh === 'no') {
        var most = Math.max.apply(null, list.map(function (y) { return y.heightIn; }));
        if (t.vehicleHeightIn > most) {
          if (Rig.large(G().car())) { problem('ttVeh', ['ttVehFt', 'ttVehIn'], 'You entered ' + Rig.feet(t.vehicleHeightIn) + ' for it, which is taller. Change that first.'); return; }   // its own size is used without a trailer too: never dropped by a tap here
          delete t.vehicleHeightIn; $q('ttVehFt').value = $q('ttVehIn').value = '';
        }
        edit.vehicle = false; Rig.setCombo(carLike, list, 'vehicleUnderIn', most); problem('ttVeh', [], '');
      }
      else { edit.vehicle = true; Rig.setCombo(carLike, list, 'vehicleUnderIn', null); }
      changed(); if (x.dataset.rigVeh === 'yes') $q('ttVehFt').focus({ preventScroll: true });
    }; });
    show(); rig();
    form.restore();
    return function () { if (frame) cancelAnimationFrame(frame); drag = null; };
  }
  function trailerForm(tr,edit) {
    var preview=layoutPreview(tr,edit);if(normalizeTrailer(preview,tires(G().car()).corners)){if(edit.draft)edit.draft=layoutData(preview);else save();}
    var L = sizeList(tr.size), p = 'tt' + tr.id + '_';
    if (fromList(L, tr, true)) save();
    var h = '<div class="trailer-form"><label class="nf wide"><span>Name</span><input type="text" maxlength="24" id="' + p + 'Name" value="' + esc(tr.name || '') + '" placeholder="e.g. Boat"></label>';
    h += '<div class="tz-cfg"><span>Axles</span><div class="chips mini">' + [1, 2, 3].map(function (n) { return '<button type="button" data-tr="' + esc(tr.id) + '" data-axles="' + n + '" class="' + (tr.axles === n ? 'on' : '') + '">' + n + '</button>'; }).join('') + '</div>' +
      '<span>Tires per axle</span><div class="chips mini">' + [[2, '2'], [4, '4 (dual)']].map(function (o) { return '<button type="button" data-tr="' + esc(tr.id) + '" data-per="' + o[0] + '" class="' + (tr.per === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
    var z=preview.geometry;
    h+='<div class="field"><div class="lbl">Symmetrical trailer<small>Adjust both sides together</small></div><label class="switch"><input type="checkbox" id="ttSymmetrical"'+(!edit.draft?' disabled':'')+(z.symmetric?' checked':'')+'><span></span></label></div>';
    h+='<div class="tz-tr-dimensions'+(z.symmetric?'':' asym')+'"><label class="nf"><span>Body length (ft)</span><input id="ttLength" type="number" min="0.25" max="200" step="0.1" inputmode="decimal"'+(!edit.draft?' disabled':'')+' value="'+(+z.lengthFt.toFixed(2))+'"></label>';
    (z.symmetric?[['ttWidth','Body width (ft)',z.leftFt+z.rightFt]]:[['ttLeft','Driver half-width (ft)',z.leftFt],['ttRight','Passenger half-width (ft)',z.rightFt]]).forEach(function(f){h+='<label class="nf"><span>'+f[1]+'</span><input id="'+f[0]+'" type="number" min="0.25" max="200" step="0.1" inputmode="decimal"'+(!edit.draft?' disabled':'')+' value="'+(+f[2].toFixed(2))+'"></label>';});
    h+='</div><p class="lead small keep">Set these body measurements to match your trailer; the initial 12 × 6 ft is a drawing default, not a lookup. This drawing is not a clearance or fitment check.</p>';
    h+='<p id="ttGeometryNote" class="lead small keep tz-geometry-note'+(preview.geometryNote?'':' hidden')+'">'+esc(preview.geometryNote||'')+'</p>';
    h += trailerVisual(preview,!edit.draft)+sideView(tr)+rigForm(tires(G().car()),tr,edit)+RigUI.towHtml(G().car(),tires(G().car()),tr,rigTrailers(tires(G().car()),tr),edit);
    h += '<label class="nf wide"><span>Size' + A.qBtn('Printed on the tire\'s side: for example <b>ST205/75R15</b> (ST = special trailer).') + '</span><input type="text" maxlength="20" autocapitalize="characters" id="' + p + 'Size" placeholder="e.g. 205/75R15" value="' + esc(tr.size || '') + '"></label>';
    h += '<div class="seg2" id="ttSame" aria-label="Trailer tires">'+[[false,'All the same'],[true,'Different tires']].map(function(o){return '<button type="button" data-tr-split="'+o[0]+'" aria-pressed="'+(!!tr.split===o[0])+'" class="'+(!!tr.split===o[0]?'on':'')+'">'+o[1]+'</button>';}).join('')+'</div>';
    if (!tr.split) {
    h += '<div class="trailer-common">';
    if (tr.size && sizeBusy[tr.size]) h += window.__app.ldBar('Finding the tires made in ' + tr.size);
    h += pickHtml(L, tr, p, tr.size);
    h += '<div class="nf wide"><span>Wear rating' + A.qBtn(Q.utqg) + '</span>' + utqgHtml(tr.utqg, p) + '</div>';
    h += '<label class="nf wide"><span>Maker\'s mileage warranty' + A.qBtn(Q.warranty) + '</span><input type="number" inputmode="numeric" min="0" step="5000" id="' + p + 'Warranty" placeholder="e.g. 40000" value="' + esc(+tr.warrantyMi > 0 ? tr.warrantyMi : '') + '"></label>';
    h += '</div>';
    }
    if(tr.split)h+=trailerTireRows(tr);
    h += '<div class="tz-trbtns"><button type="button" class="btn tonal sm danger-sm" id="ttDel">Delete</button><button type="button" class="btn tonal sm" id="ttUnhook">Unhook</button><button type="button" class="btn tonal sm caution" id="ttDiscard">Discard changes</button></div>';
    return h+'</div>';
  }
  var subFill = null;      // the submenu on screen, redrawn when a lookup it shows comes back
  /** The car's tire details, as its own page. */
  var tireEditors=new WeakMap();
  function openCarDetails(c) {
    var edit=tireEditors.get(c);
    if(!edit){var source=c;edit={source:source,draft:Object.assign({},source,{tires:JSON.parse(JSON.stringify(tires(source)))})};tireEditors.set(source,edit);tireEditors.set(edit.draft,edit);}
    c=edit.draft;
    var t = tires(c), pg = null,stopArrows=null,close;
    function commit(){edit.source.tires=t;save();tireEditors.delete(edit.source);tireEditors.delete(c);}
    var fill = function (background) {
      t=tires(c);var b = pg.querySelector('.sub-body'),scroll=b.scrollTop;
      // a lookup's reply (the tires in this size, a version) must not replace a box you're typing in: once you leave it
      var active=document.activeElement;
      if(background&&b.contains(active)&&active.matches('input,textarea')){if(!active._tzPendingFill){active._tzPendingFill=true;active.addEventListener('blur',function(){setTimeout(function(){if(pg&&pg.isConnected)fill(true);},0);},{once:true});}return;}
      if(stopArrows)stopArrows();b.innerHTML = carDetails(c, t);
      var set = function (fn) { return function () { fn.call(this); save(); fill(); onChange(); }; };
      bindCarWear(b,c,t,set,fill);stopArrows=tireArrowFit(b);
      if (b.querySelector('#tzRetry')) b.querySelector('#tzRetry').onclick = set(function () {
        var tr = trOf(c);
        if (tr && tr.failed) t.tr = null;
        else if (tr) { delete tr.clarFail; delete tr.clarError; }
        t.sizeLookup = null;
        if (t.list && t.list.failed) t.list = null;
        lookup(c);
      });
      if (b.querySelector('#tzOpenSite')) b.querySelector('#tzOpenSite').onclick = function () {
        var v = ver(c);
        N.openUrl(t.size ? listUrl(c, t.size) : v ? sizeUrl(c, v) : TR + 'brands');
      };
      if (b.querySelector('#tzRefresh')) b.querySelector('#tzRefresh').onclick = set(function () { t.list = null; lookup(c); });
      if (b.querySelector('#tzVerSel')) b.querySelector('#tzVerSel').onchange = set(function () {
        var x = this.value; if (!x) return;
        if (t.sizeSrc === 'tirerack') { t.size = ''; t.sizeSrc = ''; t.list = null; }       // another version: its own factory size
        t.sizeLookup = null;
        if (x.indexOf('m:') === 0) { t.trWant = x.slice(2); t.trVer = null; LG.info('car', 'Tire Rack model picked: ' + t.trWant); }
        else { var p = x.slice(2).split('\u001f'); t.trVer = { key: verKey(c), model: p[0], clar: p[1] || '', auto: false }; t.trWant = ''; LG.info('car', 'Tire Rack version picked: ' + verName(t.trVer)); }
        lookup(c);
      });
      b.querySelector('#tzMulti').onchange = set(function () {
        t.multiSize = this.checked; LG.info('car', 'Tires: ' + (this.checked ? 'front and rear sizes' : 'one size'));
        if (this.checked) { t.corners = t.corners || {}; t.corners.split = true; if (!t.corners.mode) t.corners.mode = 'miles'; }   // two sizes: each tire on its own
      });
      if (b.querySelector('#tzSizeRear')) b.querySelector('#tzSizeRear').onchange = set(function () {
        var v = normSize(this.value);
        if (this.value.trim() && !v) { A.toast && A.toast('A tire size looks like 225/40R18.'); return; }
        t.sizeRear = v || ''; if (v) sizeList(v, function () { if (subFill) subFill(); });
      });
      b.querySelectorAll('#tzPick [data-size]').forEach(function (x) { x.onclick = set(function () { t.size = x.dataset.size; t.sizeSrc = 'tirerack'; lookup(c); }); });
      b.querySelector('#tzSize').onchange = set(function () {
        var v = normSize(this.value);
        if (!this.value.trim()) { t.size = ''; t.sizeSrc = ''; return; }
        if (!v) { A.toast && A.toast('A tire size looks like 195/65R15.'); return; }
        if (v !== t.size) { t.size = v; t.sizeSrc = 'user'; } lookup(c);
      });
      bindPick(b, 'tz', t, function () { return t.list && t.list.size === t.size ? t.list.items || [] : []; }, set);
      var common=!(t.corners&&t.corners.split),need=sameDone(t),type=b.querySelector('#tzType');
      if(common&&t.tread.mode!=='measure'&&type){type.required=true;type.parentElement.querySelector('span').insertAdjacentHTML('beforeend','<span class="req">*</span>');}
      b.insertAdjacentHTML('beforeend',(common&&need.length?'<p class="lead small keep" id="tzRequired">Complete '+need.map(function(n){return {miles:'miles on these tires',rotated:'rotation frequency',type:'tire type',depth:'measured tread depth',dot:'the DOT date code'}[n];}).join(', ')+' to save tire details.</p>':'')+'<div class="tz-trbtns"><button type="button" class="btn primary" id="tzDone"'+(common&&need.length?' disabled':'')+'>Done</button><button type="button" class="btn tonal caution" id="tzDetailsDiscard">Discard changes</button></div>');
      b.querySelector('#tzDone').onclick=function(){if(common&&sameDone(t).length)return;commit();close(true);};
      b.querySelector('#tzDetailsDiscard').onclick=async function(){if(!await A.confirmDel({always:true,title:'Discard tire changes?',body:'Return to the tire details from when this menu opened.',action:'Discard changes'}))return;tireEditors.delete(edit.source);tireEditors.delete(c);close(true);};
      if (A.qify) A.qify(b);
      b.scrollTop=scroll;
    };
    close=A.subPage(t.towMode ? 'Car tire details' : 'Tire details', '', function (b) { pg = b.closest('.sub-page');pg.beforeClose=function(){if(!(t.corners&&t.corners.split)&&sameDone(t).length){var note=b.querySelector('#tzRequired');if(note){note.scrollIntoView({block:'nearest'});note.classList.add('pulse');}return false;}commit();return true;}; subFill = function(){fill(true);}; fill(); nudgeFuel(c); return function () { if(stopArrows)stopArrows();subFill = null; draw(); onChange(); }; });
    lookup(c);
    fill();
  }
  /**
   * A trailer's details, as its own page. Back keeps what you changed; at the bottom: Delete, Unhook (it goes to
   * Saved trailers), Discard changes (back to how it was when you opened it; a new trailer goes away).
   */
  function openTrailer(c, id, isNew) {
    var t = tires(c), tr = (t.trailers || []).filter(function (x) { return x.id === id; })[0]; if (!tr) return;
    var mine = function () { var o = {}; Object.keys(t.corners || {}).forEach(function (k) { if (k.indexOf(id + ':') === 0) o[k] = t.corners[k]; }); return o; };
    var snap = JSON.stringify({ tr: tr, corners: mine(), rigs: t.rigs, vehicleHeightIn: t.vehicleHeightIn, vehicleEmptyLb: t.vehicleEmptyLb, wheelbaseIn: t.wheelbaseIn }), pg = null, close = null, stopDrag=null, pendingFill=false, filling=false,layoutEdit={draft:null};
    var drop = function () { t.trailers = t.trailers.filter(function (x) { return x !== tr; }); Object.keys(mine()).forEach(function (k) { delete t.corners[k]; }); Rig.forget(t,id); };
    var fill = function (background) {
      var b = pg.querySelector('.sub-body'); if(filling)return;if(b.querySelector('[data-dragging]')){pendingFill=true;return;}pendingFill=false;filling=true;
      try {
      // A catalog completion must not replace a field while the user is typing into it.
      var active=document.activeElement;
      if(background&&b.contains(active)&&active.matches('input,textarea')){if(!active._trPendingFill){active._trPendingFill=true;active.addEventListener('blur',function(){setTimeout(function(){if(pg&&pg.isConnected)fill(true);},0);},{once:true});}return;}
      // Removing a focused edited input can fire change synchronously inside innerHTML. Commit it before replacement.
      if(b.contains(document.activeElement))document.activeElement.blur();
      if(stopDrag)stopDrag();b.innerHTML = trailerForm(tr,layoutEdit);
      var p = 'tt' + tr.id + '_', $$ = function (x) { return b.querySelector('#' + p + x); };
      var set = function (fn) { return function () { fn.call(this); save(); fill(); onChange(); }; };
      var updateLayout=function(fn){var current=layoutPreview(tr,layoutEdit);fn(current);normalizeTrailer(current,t.corners);if(layoutEdit.draft)layoutEdit.draft=layoutData(current);};
      $$('Name').onchange = set(function () { tr.name = this.value.trim() || tr.name; pg.querySelector('.sub-bar h2').textContent = 'Trailer tire details · ' + tr.name; });
      $$('Size').onchange = set(function () { var v = normSize(this.value); if (this.value.trim() && !v) { A.toast && A.toast('A tire size looks like 205/75R15.'); return; } tr.size = v; if (v) sizeList(v, function () { if (pg && pg.isConnected) fill(true); }); });
      bindPick(b, p, tr, function () { return sizeList(tr.size); }, set);
      b.querySelectorAll('[data-tr-split]').forEach(function(button){button.onclick=set(function(){tr.split=button.dataset.trSplit==='true';t.corners=t.corners||{};if(!t.corners.mode)t.corners.mode='miles';});});
      b.querySelectorAll('[data-tr-by]').forEach(function(x){x.onclick=set(function(){if(x.dataset.trBy==='depth')tr.mode='depth';else delete tr.mode;});});
      var own=function(k,v){t.corners=t.corners||{};t.corners[k]=Object.assign({},t.corners[k],v);};
      b.querySelectorAll('[data-tr-corner]').forEach(function(s){s.onchange=set(function(){own(s.dataset.trCorner,{depth:parseFloat(s.value)||'',t:Date.now()});});});
      b.querySelectorAll('[data-tr-dot]').forEach(function(s){s.onchange=set(function(){own(s.dataset.trDot,{dot:s.value.replace(/\D/g,'').slice(0,4)});});});
      b.querySelector('#ttSymmetrical').onchange=set(function(){if(!layoutEdit.draft)return;var checked=this.checked;updateLayout(function(current){var z=current.geometry;z.symmetric=checked;if(z.symmetric)z.leftFt=z.rightFt=(z.leftFt+z.rightFt)/2;});});
      b.querySelectorAll('.tz-tr-dimensions input').forEach(function(input){input.onchange=set(function(){if(!layoutEdit.draft)return;var value=+this.value,id=this.id;if(!Number.isFinite(value)||value<.25||value>200){A.toast('Enter a body measurement between 0.25 and 200 feet.');return;}updateLayout(function(current){delete current.geometryNote;var z=current.geometry;if(id==='ttLength')z.lengthFt=value;else if(id==='ttWidth')z.leftFt=z.rightFt=value/2;else z[id==='ttLeft'?'leftFt':'rightFt']=value;});});});
      b.querySelector('#ttLengthLock').onclick=function(){if(b.contains(document.activeElement))document.activeElement.blur();if(layoutEdit.draft){Object.assign(tr,layoutData(layoutPreview(tr,layoutEdit)));layoutEdit.draft=null;save();}else layoutEdit.draft=layoutData(tr);fill();onChange();};
      var visualTr=layoutPreview(tr,layoutEdit);
      var stopVisual=bindTrailerVisual(b,visualTr,function(){if(layoutEdit.draft)layoutEdit.draft=layoutData(visualTr);if(pendingFill)fill();onChange();},!layoutEdit.draft),stopArrows=tireArrowFit(b);
      var stopSize=bindSize(b,t,tr,visualTr,layoutEdit,function(){if(pendingFill)fill();onChange();});
      RigUI.bindTow(b,c,t,tr,rigTrailers(t,tr),layoutEdit,function(){save();if(pendingFill)fill();onChange();});
      stopDrag=function(){stopVisual();stopSize();stopArrows();};
      b.querySelectorAll('[data-tr-tire]').forEach(function(button){button.onclick=function(){openTire(c,button.dataset.trTire,function(){openTrailer(c,tr.id,false);});};});
      b.querySelectorAll('[data-axles]').forEach(function (x) { x.onclick = set(function () { tr.axles = +x.dataset.axles; updateLayout(function(){}); }); });
      b.querySelectorAll('[data-per]').forEach(function (x) { x.onclick = set(function () { tr.per = +x.dataset.per; }); });
      b.querySelector('#ttUnhook').onclick = function () { tr.hooked = false; LG.info('car', 'Trailer unhooked and saved: ' + tr.name); save(); close(); };
      b.querySelector('#ttDiscard').onclick = async function () {
        if(!await A.confirmDiscard())return;
        var o = JSON.parse(snap); ['rigs', 'vehicleHeightIn', 'vehicleEmptyLb', 'wheelbaseIn'].forEach(function (k) { if (o[k] === undefined) delete t[k]; else t[k] = o[k]; });
        if (isNew) drop();
        else { Object.keys(tr).forEach(function (k) { delete tr[k]; }); Object.assign(tr, o.tr); Object.keys(mine()).forEach(function (k) { delete t.corners[k]; }); Object.assign(t.corners = t.corners || {}, o.corners); }
        save(); close();
      };
      b.querySelector('#ttDel').onclick = function () {
        (A.confirmDel ? A.confirmDel({ title: 'Delete ' + (tr.name || 'this trailer') + '?', body: 'Its tires go with it.', action: 'Delete' }) : Promise.resolve(true)).then(function (ok) { if (!ok) return; drop(); save(); close(); });
      };
      if (A.qify) A.qify(b);
      } finally { filling=false; }
    };
    close = A.subPage('Trailer tire details · ' + (tr.name || 'Trailer'), '', function (b) { pg = b.closest('.sub-page'); pg.classList.add('trailer-page');subFill = function(){fill(true);}; fill(); return function () { if(stopDrag)stopDrag();subFill = null; draw(); onChange(); }; });
  }
  /** The trailers not hooked up: hook one up, or open it. */
  function openSaved(c) {
    var t = tires(c), pg = null, close = null;
    var fill = function () {
      var b = pg.querySelector('.sub-body'), saved = (t.trailers || []).filter(function (x) { return !x.hooked; });
      if (!saved.length) { close(); return; }
      b.innerHTML = '<p class="lead small keep">Trailers you\'ve unhooked. Hook one up and its tires count again.</p>' + saved.map(function (tr) {
        return '<div class="tz-svd"><div><b>' + esc(tr.name || 'Trailer') + '</b><small>' + esc(trSummary(tr)) + '</small></div><button type="button" class="btn tonal sm" data-edit="' + esc(tr.id) + '">Edit</button><button type="button" class="btn primary sm" data-hook="' + esc(tr.id) + '">Hook up</button></div>';
      }).join('');
      b.querySelectorAll('[data-hook]').forEach(function (x) { x.onclick = function () { var tr = t.trailers.filter(function (y) { return y.id === x.dataset.hook; })[0]; tr.hooked = true; LG.info('car', 'Trailer hooked up: ' + tr.name); save(); onChange(); fill(); }; });
      b.querySelectorAll('[data-edit]').forEach(function (x) { x.onclick = function () { openTrailer(c, x.dataset.edit, false); }; });
    };
    close = A.subPage('Saved trailers', '', function (b) { pg = b.closest('.sub-page'); fill(); return function () { draw(); onChange(); }; });
  }
  /** Tire Rack's tires in a size (for a trailer or one tire): kept for a month; -> items, or [] while it's looked up. */
  var sizeBusy = {}, sizeMem = {}, sizeMiss = {};
  function sizeList(size, then) {
    size = normSize(size); if (!catalogSize(size)) return [];
    if (sizeMem[size]) return sizeMem[size];
    if(sizeMiss[size]&&Date.now()-sizeMiss[size]<RETRY_H*36e5)return [];
    var kv = A.KV, cacheKey = 'v' + CATALOG_VERSION + '|' + size, o = kv && kv.get('trlist', cacheKey, LIST_DAYS * 864e5);
    if (o && o.v && o.v.length) return (sizeMem[size] = o.v);
    if (!sizeBusy[size] && call && N.siteRead) {
      sizeBusy[size] = true;
      tireRead({ url: listUrl({}, size), step: 'list' }).then(function (r) {
        sizeBusy[size] = false; r = r || {};
        var items = catalogItems(r.tires || []);
        if (items.length) { delete sizeMiss[size];sizeMem[size] = items; if (kv && !r.partial) kv.put('trlist', cacheKey, items); }
        else sizeMiss[size]=Date.now();
        LG.info('car', 'Tire Rack: ' + items.length + ' tires in ' + size);
        if (then) then(); else if (host && host.isConnected) { draw(); if (subFill) subFill(); }
      });
    }
    return [];
  }
  function cname(k) {
    var c = G().car(), x = positions(c && c.tires || {}).filter(function (y) { return y.k === k; })[0];
    if (x) return x.name;
    var y = CORNERS.filter(function (z) { return z.k === k; })[0]; return y ? y.name : k;
  }
  /** Picking a model from Tire Rack's list fills in its type, wear rating and warranty. */
  /** One warranty for several listings of a model (its load / speed ratings): the lowest one listed, so the tread
   *  estimate errs toward warning sooner; picking the exact rating gives that listing's own. 0 = none listed. */
  function commonWarranty(rows) {
    var ws = rows.map(function (z) { return +z.warrantyMi || 0; }).filter(function (w) { return w > 0; });
    return ws.length ? Math.min.apply(null, ws) : 0;
  }
  function catalogKey(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function catalogItems(L) { return L.map(function (x) { var s = split(x.name); return { name: x.name, brand: x.brand || s.brand, model: x.model || s.model, partnum: x.partnum || '', serviceDesc: x.serviceDesc || '', loadRange: x.loadRange || '', type: x.type, utqg: x.utqg, warrantyMi: x.warrantyMi || 0 }; }); }
  function fromList(L, x, blanksOnly) {
    var before = JSON.stringify([x.type, x.brand, x.model, x.utqg, x.utqgSrc, x.warrantyMi, x.warrantySrc]);
    var matches = L.filter(function (z) { return catalogKey(z.brand) === catalogKey(x.brand) && catalogKey(z.model) === catalogKey(x.model); });
    var y = x.catalogPart ? matches.find(function (z) { return z.partnum === x.catalogPart; }) : matches[0];
    if (y && !(+y.warrantyMi > 0) && matches.length > 1) y = Object.assign({}, y, { warrantyMi: commonWarranty(matches) });   // this listing has none: the model's
    if (!x.catalogPart && matches.length > 1) {
      // Keep the type and common facts, but don't choose a variant's differing warranty or rating on the owner's behalf.
      y = Object.assign({}, y);
      y.warrantyMi = commonWarranty(matches);   // variants without one don't count; disagreeing ones: the lowest
      if (matches.some(function (z) { return JSON.stringify(z.utqg) !== JSON.stringify(y.utqg); })) { y.utqg = null; if (x.utqgSrc === 'tirerack') { delete x.utqg; delete x.utqgSrc; } }
    }
    if (y) {
      x.type = y.type; x.brand = y.brand; x.model = y.model;
      delete x.brandCustom; delete x.modelCustom;
      if (y.utqg && (!blanksOnly || !x.utqg || (!x.utqg.tw && !x.utqg.trac && !x.utqg.temp))) { x.utqg = Object.assign({}, y.utqg); x.utqgSrc = 'tirerack'; }
      if (y.warrantyMi && (!blanksOnly || !x.warrantyMi)) { x.warrantyMi = y.warrantyMi; x.warrantySrc = 'tirerack'; }
      if (!blanksOnly) x.newDepth = 0;
    }
    return before !== JSON.stringify([x.type, x.brand, x.model, x.utqg, x.utqgSrc, x.warrantyMi, x.warrantySrc]);
  }
  function clearCatalogSpecs(x) {
    if (x.utqgSrc === 'tirerack') { delete x.utqg; delete x.utqgSrc; }
    if (x.warrantySrc !== 'user') { delete x.warrantyMi; delete x.warrantySrc; }
  }
  /** Type / brand / model / wear rating / warranty boxes (pre = their id prefix) for x (the car's tires, a trailer, or one tire). */
  function bindPick(root, pre, x, L, set) {
    var $$ = function (id) { return root.querySelector('#' + pre + id); };
    if ($$('Type')) $$('Type').onchange = set(function () {
      x.type = this.value === '*' ? 'Other' : this.value;
      // the list now shows only this type: a brand / model of another type goes (typed-in ones stay)
      var rows = L().filter(function (y) { return catalogKey(y.type) === catalogKey(x.type); });
      if (!rows.length || x.type === 'Other') return;
      var inList = function (f, v) { return rows.some(function (y) { return catalogKey(y[f]) === catalogKey(v) && (f === 'brand' || catalogKey(y.brand) === catalogKey(x.brand)); }); };
      var known = function (f, v) { return L().some(function (y) { return catalogKey(y[f]) === catalogKey(v); }); };
      if (x.model && !x.modelCustom && known('model', x.model) && !inList('model', x.model)) { x.model = ''; delete x.catalogPart; clearCatalogSpecs(x); }
      if (x.brand && !x.brandCustom && known('brand', x.brand) && !inList('brand', x.brand)) { x.brand = ''; x.model = ''; delete x.catalogPart; clearCatalogSpecs(x); }
    });
    if ($$('Brand')) $$('Brand').onchange = set(function () { clearCatalogSpecs(x); delete x.catalogPart; x.brandCustom = this.value === '*'; x.brand = x.brandCustom ? '' : this.value; x.model = ''; delete x.modelCustom; });
    if ($$('BrandT')) $$('BrandT').onchange = set(function () { clearCatalogSpecs(x); delete x.catalogPart; x.brand = this.value.trim(); fromList(L(), x); });
    if ($$('BrandCatalog')) $$('BrandCatalog').onclick = set(function () { x.brand = ''; x.model = ''; delete x.brandCustom; delete x.modelCustom; delete x.catalogPart; clearCatalogSpecs(x); });
    if ($$('Model')) $$('Model').onchange = set(function () { clearCatalogSpecs(x); delete x.catalogPart; x.modelCustom = this.value === '*'; x.model = x.modelCustom ? '' : this.value; if (this.value.indexOf('part:') === 0) { x.catalogPart = this.value.slice(5); var row = L().find(function (y) { return y.partnum === x.catalogPart; }); x.model = row ? row.model : ''; } if (!x.modelCustom) fromList(L(), x); });
    if ($$('ModelT')) $$('ModelT').onchange = set(function () { clearCatalogSpecs(x); delete x.catalogPart; x.model = this.value.trim(); fromList(L(), x); });
    if ($$('ModelCatalog')) $$('ModelCatalog').onclick = set(function () { x.model = ''; delete x.modelCustom; delete x.catalogPart; clearCatalogSpecs(x); });
    var u = function () { x.utqg = Object.assign({}, x.utqg); x.utqgSrc = 'user'; return x.utqg; };
    if ($$('Tw')) $$('Tw').onchange = set(function () { u().tw = parseInt(this.value, 10) || ''; });
    if ($$('Trac')) $$('Trac').onchange = set(function () { u().trac = this.value; });
    if ($$('Temp')) $$('Temp').onchange = set(function () { u().temp = this.value; });
    if ($$('Warranty')) $$('Warranty').onchange = set(function () { x.warrantyMi = Math.max(0, parseInt(this.value, 10) || 0); x.warrantySrc = 'user'; });
  }
  /**
   * One tire, by mileage (its own page): its miles, the maker's mileage warranty (filled in from its car's or trailer's
   * tire details) and whether it's been rotated, all required; optionally its size, to pick it from Tire Rack's list.
   */
  function openTire(c, k, back) {
    var t = tires(c), p = positions(t).filter(function (y) { return y.k === k; })[0];
    if(!p)(t.trailers||[]).some(function(tr){p=trailerPositions(t,tr).filter(function(y){return y.k===k;})[0];return !!p;});
    if (!p) return;
    var C = t.corners, x = C[k] = C[k] || {}, u = p.unit || {};
    var body = function () {
      var sz = sizeAt(t, p), L = t.list&&t.list.size===sz&&t.list.items?t.list.items:sizeList(sz, later);
      if (fromList(L, x, true)) save();
      var w = warrantyOf(x, u);
      var lookup='<details class="tz-det" id="tpLook"'+(lookupOpen?' open':'')+'><summary><span>Look this tire up (recommended)<small>Pick its brand and model to fill in the warranty.</small></span></summary>'+
        (sz ? '<div class="lead small keep tz-src" id="tpSizeNote">Tires in ' + esc(sz) + (p.trailer ? ', the trailer\'s size.' : ', your ' + (isRear(p.k) && t.multiSize ? 'rear' : t.multiSize ? 'front' : 'car\'s') + ' tire size.') + '</div>' :
          '<div class="lead small keep" id="tpSizeNote">Enter the ' + (p.trailer ? 'trailer\'s' : 'car\'s') + ' tire size in its tire details to look this tire up.</div>') + pickHtml(L,x,'tp',sz)+'</details>';
      return lookup+
        '<label class="nf wide"><span>Miles on this tire<span class="req" aria-label="required">*</span></span><input type="number" inputmode="numeric" min="0" step="1000" id="tpMiles" placeholder="e.g. 20000" value="' + esc(x.miles === '' || x.miles == null ? '' : x.miles) + '"></label>' +
        (heavyType(x.type || u.type) && !w ? '<div class="lead small keep">Truck and bus tires have no mileage warranty, so the tread left is a rough guess from its miles. Measuring it is better.</div>' : '<label class="nf wide"><span>Maker\'s mileage warranty' + (heavyType(x.type || u.type) ? '' : '<span class="req" aria-label="required">*</span>') + A.qBtn(Q.warranty) + '</span><input type="number" inputmode="numeric" min="0" step="5000" id="tpWarranty" placeholder="' + esc(+u.warrantyMi > 0 ? u.warrantyMi : 'e.g. 60000') + '" value="' + esc(w || '') + '"></label>') +
        (+x.warrantyMi > 0 || !(+u.warrantyMi > 0) ? '' : '<div class="lead small keep">From the ' + (p.trailer ? 'trailer\'s' : 'car\'s') + ' tire details. Change it if this tire is a different one.</div>') +
        '<label class="nf wide"><span>Rotated regularly?<span class="req" aria-label="required">*</span>' + A.qBtn(Q.rotate) + '</span><select id="tpRot">' + rotOpts(x.rotated) + '</select></label>' +
        dotField('tpDot', x.dot, 'this tire').replace('were made', 'was made') +
        (needs(t, p).length ? '' : '<div class="tz-out ' + status(depthAt(t, p)) + '"><b>About ' + depthAt(t, p) + '/32 in left</b><small>On this tire, by its miles.</small></div>');
    };
    var lookupOpen=true;
    // a catalog reply redraws the page: never while you're typing in it (it would take your text), but once you leave the box
    var later = function () { if (!pg || !pg.isConnected) return; var b = pg.querySelector('.sub-body'), a = document.activeElement;
      if (b && b.contains(a) && a.matches('input,textarea')) { if (!a._tpLater) { a._tpLater = true; a.addEventListener('blur', function () { setTimeout(later, 0); }, { once: true }); } return; } fill(); };
    var pg = null, fill = function () {
      var b = pg.querySelector('.sub-body'),old=b.querySelector('#tpLook');if(old)lookupOpen=old.open;b.innerHTML = body();
      var set = function (fn) { return function () { fn.call(this);if(p.trailer){var tr=(t.trailers||[]).filter(function(tr){return tr.id===p.trailer;})[0];if(tr)normalizeTrailer(tr,t.corners);} save(); fill(); }; };
      b.querySelector('#tpMiles').onchange = set(function () { x.miles = this.value === '' ? '' : Math.max(0, parseInt(this.value, 10) || 0); });
      if (b.querySelector('#tpWarranty')) b.querySelector('#tpWarranty').onchange = set(function () { x.warrantyMi = Math.max(0, parseInt(this.value, 10) || 0); });
      b.querySelector('#tpRot').onchange = set(function () { x.rotated = this.value; });
      b.querySelector('#tpDot').onchange = set(function () { x.dot = this.value.replace(/\D/g, '').slice(0, 4); });
      bindPick(b, 'tp', x, function () { var sz = sizeAt(t, p); return t.list&&t.list.size===sz&&t.list.items?t.list.items:sizeList(sz); }, set);
      if (A.qify) A.qify(b);
    };
    A.subPage(p.name, '', function (b) { pg = b.closest('.sub-page'); fill(); return function () { draw(); onChange();if(back)setTimeout(back,0); }; });
  }
  function bindCarWear(b,c,t,set,refresh) {
    var find=function(id){return b.querySelector('#'+id);};
    b.querySelectorAll('[data-axn]').forEach(function (x) { x.onclick = set(function () { var a = extraAxles(t), n = +x.dataset.axn - 1; while (a.length < n) a.push({ dual: !!C().dually }); a.length = n; if (n) C().axles = a; else delete C().axles; }); });
    b.querySelectorAll('[data-axd]').forEach(function (x) { x.onclick = set(function () { var i = +x.dataset.axd, on = x.dataset.dual === '1'; if (!i) { C().dually = on; return; } var a = extraAxles(t); a[i - 1].dual = on; C().axles = a; }); });
    b.querySelectorAll('#tzMode [data-mode]').forEach(function (b) { b.onclick = set(function () { t.tread = Object.assign({}, t.tread, { mode: b.dataset.mode }); }); });
    if (find('tzDepth')) find('tzDepth').onchange = set(function () { t.tread.depth = parseFloat(this.value) || ''; t.tread.t = Date.now(); });
    if (find('tzMiles')) find('tzMiles').onchange = set(function () { t.tread.miles = this.value === '' ? '' : Math.max(0, parseInt(this.value, 10) || 0); t.tread.t = Date.now(); });
    if (find('tzRot')) find('tzRot').onchange = set(function () { t.tread.rotated = this.value; });
    if (find('tzDot')) find('tzDot').onchange = set(function () { t.tread.dot = this.value.replace(/\D/g, '').slice(0, 4); });
    if (find('tzSpareDot')) find('tzSpareDot').onchange = set(function () { spare(t).dot = this.value.replace(/\D/g, '').slice(0, 4); });
    b.querySelectorAll('[data-dot]').forEach(function (s) { s.onchange = set(function () { C()[s.dataset.dot] = Object.assign({}, C()[s.dataset.dot], { dot: s.value.replace(/\D/g, '').slice(0, 4) }); }); });
    // each tire
    var C = function () { t.corners = t.corners || { split: false }; return t.corners; };
    b.querySelectorAll('#tzSame [data-same]').forEach(function (x) { x.onclick = set(function () {
      var each = x.dataset.same === '0'; if (!!C().split === each) return;
      C().split = each; LG.info('car', 'Tires: ' + (each ? 'each tire' : 'all the same'));
      if (each && C().dually == null && duallyState(c) === 'yes') C().dually = true;        // the VIN says it's a dually
    }); });
    b.querySelectorAll('#tzBy [data-by]').forEach(function (b) { b.onclick = set(function () { C().mode = b.dataset.by; LG.info('car', 'Tires: by ' + (b.dataset.by === 'miles' ? 'mileage' : 'tread depth')); }); });
    b.querySelectorAll('[data-corner]').forEach(function (s) { s.onchange = set(function () { C()[s.dataset.corner] = Object.assign({}, C()[s.dataset.corner], { depth: parseFloat(s.value) || '', t: Date.now() }); }); });
    b.querySelectorAll('[data-tire]').forEach(function (b) { b.onclick = function () { openTire(c, b.dataset.tire,function(){openCarDetails(c);}); }; });
    if (find('tzDually')) find('tzDually').onchange = set(function () { C().dually = this.checked; LG.info('car', 'Tires: dual rear wheels ' + (this.checked ? 'on' : 'off')); });
    if (find('tzDiscard')) find('tzDiscard').onclick = async function () {
      if(!await A.confirmDiscard())return;
      // back to the tires as they were (the last complete set this visit); still incomplete: back to "all the same"
      var o = null; try { o = JSON.parse(snaps[c.id] || 'null'); } catch (e) { }
      if(o){
        o.towMode=t.towMode;o.trailers=t.trailers;o.corners=o.corners||{};
        Object.keys(o.corners).forEach(function(k){if(k.includes(':'))delete o.corners[k];});
        Object.keys(t.corners||{}).forEach(function(k){if(k.includes(':'))o.corners[k]=t.corners[k];});
      }
      c.tires = o || t; if (missing(c.tires).some(function(p){return !p.trailer;})) c.tires.corners.split = false;
      LG.info('car', 'Tires: discarded the incomplete tire changes'); save(); refresh(); onChange();
    };
    b.querySelectorAll('[data-why]').forEach(function(button){button.onclick=function(){openWhy(button.dataset.why,function(){openCarDetails(c);});};});
  }
  function spareFitSelect(label,axle,attributes){
    return '<label class="nf"><span>'+label+'</span><select '+attributes+'>'+
      [['all','All'],['front','Front'],['rear','Rear']].map(function(option){
        return '<option value="'+option[0]+'"'+((axle||'all')===option[0]?' selected':'')+'>'+option[1]+'</option>';
      }).join('')+'</select></label>';
  }

  function spareControls(unit, key) {
    var extras = unit.extraSpares || [];
    return '<label class="nf chk"><span>Additional spares</span><input type="checkbox" data-extra-enabled="'+esc(key)+'"'+(unit.extraSparesEnabled?' checked':'')+'></label>'+
      (!unit.extraSparesEnabled?'':'<label class="nf"><span>Number of additional spares</span><input type="number" min="1" max="12" data-extra-count="'+esc(key)+'" value="'+(extras.length||1)+'"></label>'+
      (extras.length?extras:['all']).map(function(axle,i){
        return spareFitSelect('Additional spare '+(i+1)+' fits',axle,'data-extra-unit="'+esc(key)+'" data-extra-axle="'+i+'"');
      }).join(''));
  }

  function bindSpareControls(host, t, set) {
    function unit(key) { return key==='car'?t:(t.trailers||[]).find(function(tr){return tr.id===key;}); }
    host.querySelectorAll('[data-primary-spare]').forEach(function(input){
      input.onchange=set(function(){unit(input.dataset.primarySpare).spareAxle=input.value;});
    });
    host.querySelectorAll('[data-tr-spare]').forEach(function(input){
      input.onchange=set(function(){unit(input.dataset.trSpare).spareKind=input.value;});
    });
    host.querySelectorAll('[data-extra-enabled]').forEach(function(input){
      input.onchange=set(function(){
        var u=unit(input.dataset.extraEnabled);
        u.extraSparesEnabled=input.checked;
        if(input.checked&&!(u.extraSpares||[]).length)u.extraSpares=['all'];
      });
    });
    host.querySelectorAll('[data-extra-count]').forEach(function(input){
      input.onchange=set(function(){
        var u=unit(input.dataset.extraCount), count=Math.max(1,Math.min(12,Math.round(+input.value)||1));
        u.extraSpares=Array.from({length:count},function(_,i){return (u.extraSpares||[])[i]||'all';});
      });
    });
    host.querySelectorAll('[data-extra-axle]').forEach(function(input){
      input.onchange=set(function(){unit(input.dataset.extraUnit).extraSpares[+input.dataset.extraAxle]=input.value;});
    });
  }

  function bind(c) {
    var t = tires(c);
    var set = function (fn) { return function () { fn.call(this); save(); draw(); onChange(); }; };
    host.querySelectorAll('[data-tr-unhook]').forEach(function(button){button.onclick=set(function(){var tr=(t.trailers||[]).filter(function(x){return x.id===button.dataset.trUnhook;})[0];if(tr)tr.hooked=false;});});
    host.querySelectorAll('[data-tr-delete]').forEach(function(button){button.onclick=async function(){var id=button.dataset.trDelete,tr=(t.trailers||[]).filter(function(x){return x.id===id;})[0];if(!tr||!await A.confirmDel({title:'Delete '+(tr.name||'this trailer')+'?',body:'Its tires go with it.',action:'Delete',always:true}))return;t.trailers=t.trailers.filter(function(x){return x!==tr;});Object.keys(t.corners||{}).forEach(function(k){if(k.indexOf(id+':')===0)delete t.corners[k];});Rig.forget(t,id);save();draw();onChange();};});
    host.querySelectorAll('[data-why]').forEach(function (b) { b.onclick = function () { openWhy(b.dataset.why); }; });
    host.querySelectorAll('[data-sub]').forEach(function (b) { b.onclick = function () { var k = b.dataset.sub; if (k === 'car') openCarDetails(c); else openTrailer(c, k.slice(3), false); }; });
    // tow mode, and each trailer
    // a new trailer is hooked up, and opens to fill in
    var addTrailer = function () { var n = (t.trailers || []).length + 1, id = 'tr' + Date.now(); (t.trailers = t.trailers || []).push({ id: id, name: n > 1 ? 'Trailer ' + n : 'Trailer', hooked: true, axles: 1, per: 2 }); save(); draw(); onChange(); openTrailer(c, id, true); };
    $('tzTow').onchange = function () {
      t.towMode = this.checked; LG.info('car', 'Tow mode ' + (this.checked ? 'on' : 'off'));
      save(); draw(); onChange();
    };
    if ($('tzAddTr')) $('tzAddTr').onclick = addTrailer;
    if ($('tzSaved')) $('tzSaved').onclick = function () { openSaved(c); };
    // the spare
    bindSpareControls(host,t,set);
    $('tzSpare').onchange = set(function () { spare(t).kind = this.value;if(this.value!=='full'&&this.value!=='compact')delete spare(t).location; LG.info('car', 'Spare tire: ' + (this.value || 'not sure')); });
    if($('tzSpareLocation'))$('tzSpareLocation').onchange=set(function(){spare(t).location=this.value;});
    if ($('tzSpareShow')) $('tzSpareShow').onclick = function () { spareLookup(c, true); };
    if ($('tzSpareYes')) $('tzSpareYes').onclick = set(function () { var sp=spare(t);sp.kind=sp.lookup.guess;if(sp.lookup.location&&(sp.kind==='full'||sp.kind==='compact'))sp.location=sp.lookup.location; LG.info('car', 'Spare tire confirmed: ' + spare(t).kind); });
  }
  window.addEventListener('garagechange', function () { var c = G() && G().car(); if (c && host && host.isConnected) { lookup(c); spareLookup(c); draw(); } });

  // ---------- pictures that move: why tread matters, and why the better tires go on the back ----------
  var SVGNS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, parent) { var e = document.createElementNS(SVGNS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function still() { try { return root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  /** Rain over a w x h area: slanted drops falling, rings where they hit the roads (lanes: [{y, h}]). -> step(dt). */
  function rain(g, w, h, lanes, n) {
    var drops = [], rings = [];
    for (var i = 0; i < n; i++) drops.push({ x: Math.random() * (w + 40), y: Math.random() * h, v: 260 + Math.random() * 120, e: el('line', { class: 'rn-drop' }, g) });
    var put = function (d) { d.e.setAttribute('x1', d.x.toFixed(1)); d.e.setAttribute('y1', d.y.toFixed(1)); d.e.setAttribute('x2', (d.x - 3).toFixed(1)); d.e.setAttribute('y2', (d.y + 9).toFixed(1)); };
    drops.forEach(put);
    return function (dt) {
      drops.forEach(function (d) {
        d.y += d.v * dt; d.x -= d.v * dt * 0.33;
        if (d.y > h) {
          var ln = lanes[Math.floor(Math.random() * lanes.length)];
          if (ln && rings.length < 14 && Math.random() < 0.6) rings.push({ x: d.x, y: ln.y + 3 + Math.random() * (ln.h - 6), r: 0.5, e: el('ellipse', { class: 'rn-ring' }, g) });
          d.y = -10 - Math.random() * 30; d.x = Math.random() * (w + 40);
        }
        put(d);
      });
      rings = rings.filter(function (r) {
        r.r += dt * 14; var o = Math.max(0, 1 - r.r / 6);
        if (o <= 0) { r.e.remove(); return false; }
        r.e.setAttribute('cx', r.x.toFixed(1)); r.e.setAttribute('cy', r.y.toFixed(1)); r.e.setAttribute('rx', r.r.toFixed(2)); r.e.setAttribute('ry', (r.r * 0.4).toFixed(2)); r.e.setAttribute('opacity', o.toFixed(2));
        return true;
      });
    };
  }
  /**
   * Plays frame(t, dt) over and over: t runs 0..cycle seconds, then starts again (the rain keeps falling throughout).
   * Off-screen pages get no frames (the browser pauses them). Reduced motion: one still at `still` seconds.
   * -> { stop(), at(t): stop and draw the moment t (for the tests) }.
   */
  function loop(cycle, frame, stillAt) {
    var t0 = null, prev = null, raf = 0, live = true;
    var step = function (ts) {
      if (!live) return;
      if (t0 == null) t0 = ts;
      var dt = prev == null ? 0 : Math.min(0.1, (ts - prev) / 1000); prev = ts;
      frame(((ts - t0) / 1000) % cycle, dt);
      raf = requestAnimationFrame(step);
    };
    var ctl = { stop: function () { live = false; cancelAnimationFrame(raf); }, at: function (t) { ctl.stop(); frame(t, 0); } };
    if (still()) { frame(stillAt, 0); return ctl; }
    raf = requestAnimationFrame(step);
    return ctl;
  }
  /** A car from the side, facing right, nose at x = 0 (so it's drawn to the left of where it is); brake light at the back. */
  function sideCar(g, cls) {
    var c = el('g', { class: 'an-car ' + (cls || '') }, g);
    var m = el('g', { transform: 'translate(-32 0) scale(-1 1)' }, c);      // drawn nose-left, turned to face right
    el('path', { d: 'M-32 -4 L-31 -9 L-24 -10.5 L-19 -16 L-9 -16 L-4 -10.5 L0 -9 L0 -4 Z', class: 'an-body' }, m);
    el('path', { d: 'M-18 -15 L-14 -15 L-14 -10.5 L-22 -10.5 Z M-12.5 -15 L-9.5 -15 L-5.5 -10.5 L-12.5 -10.5 Z', class: 'an-glass' }, m);
    el('circle', { cx: -24, cy: -3.5, r: 3.6, class: 'an-wheel' }, m); el('circle', { cx: -8, cy: -3.5, r: 3.6, class: 'an-wheel' }, m);
    el('rect', { x: -32.6, y: -9, width: 2, height: 3, class: 'an-brake' }, c);
    return c;
  }
  /**
   * Wet braking, new vs worn tires: three roads in the rain. The cars come in at the same speed and brake at the same
   * line, each slowing evenly to a stop at its tested distance (Discount Tire's 158, 226 and 301 ft), so the worn ones slide
   * past the stop sign where the car on new tires stopped. They wait a second, fade, and it starts again.
   */
  function stopAnim(host) {
    var W = 340, H = 222, S = 40, K = (W - S - 8) / 301, X = function (ft) { return S + ft * K; };
    var CARS = [{ ft: 158, lab: 'New tires', cls: 'good' }, { ft: 226, lab: 'Worn tire A', cls: 'bad' }, { ft: 301, lab: 'Worn tire B', cls: 'bad' }];
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Three cars brake from the same speed on a wet road. New tires stop at the stop sign after 158 feet; worn tires slide on to 226 and 301 feet, past the sign.' });
    host.appendChild(svg);
    var lanes = CARS.map(function (c, i) { return { y: 56 + i * 58, h: 24 }; });
    var gR = el('g', {}, svg);
    lanes.forEach(function (ln, i) {
      el('rect', { x: 0, y: ln.y, width: W, height: ln.h, class: 'an-road' }, gR);
      el('rect', { x: 0, y: ln.y + 1, width: W, height: 5, class: 'an-sheen' }, gR);
      el('line', { x1: 0, y1: ln.y + ln.h / 2, x2: W, y2: ln.y + ln.h / 2, class: 'an-lane' }, gR);
      el('text', { x: 2, y: ln.y - 6, class: 'il-t' }, gR).textContent = CARS[i].lab;
    });
    // where they all start braking (an arrow, "started braking"), and the stop sign where new tires stop
    el('line', { x1: S, y1: 48, x2: S, y2: H - 6, class: 'an-brakeline' }, gR);
    el('text', { x: S, y: 12, class: 'an-small', 'text-anchor': 'middle' }, gR).textContent = 'started braking';
    el('path', { d: 'M' + S + ' 16 L' + S + ' 34 M' + (S - 4) + ' 29 L' + S + ' 35 L' + (S + 4) + ' 29', class: 'an-arrowd' }, gR);
    var sx = X(158);
    el('line', { x1: sx, y1: 30, x2: sx, y2: H - 6, class: 'il-stop' }, gR);
    var sign = el('g', { transform: 'translate(' + sx + ' 20)' }, gR);
    el('line', { x1: 0, y1: 8, x2: 0, y2: 32, class: 'an-post' }, sign);
    var oct = []; for (var i = 0; i < 8; i++) { var a = Math.PI / 8 + i * Math.PI / 4; oct.push((Math.cos(a) * 11).toFixed(2) + ',' + (Math.sin(a) * 11).toFixed(2)); }
    el('polygon', { points: oct.join(' '), class: 'an-sign' }, sign);
    el('text', { x: 0, y: 2.8, class: 'an-signt', 'text-anchor': 'middle' }, sign).textContent = 'STOP';
    var gC = el('g', {}, svg), gN = el('g', {}, svg), gRain = el('g', { class: 'an-rain' }, svg);
    var cars = CARS.map(function (c, i) { var g = sideCar(gC, c.cls); return { c: c, g: g, y: lanes[i].y + lanes[i].h / 2 + 4 }; });
    var labels = CARS.map(function (c, i) {
      var past = c.ft - 158;
      var t = el('text', { x: W - 4, y: lanes[i].y - 6, class: 'an-n ' + c.cls, 'text-anchor': 'end', opacity: 0 }, gN);
      t.textContent = c.ft + ' ft' + (past > 0 ? ' · ' + past + ' ft past the sign' : ' · stopped at the sign'); return t;
    });
    var drops = rain(gRain, W, H, lanes, 46);
    // the same speed for all: each takes 2d / v to stop (evenly slowing), so the farther one takes longer
    var V = 2 * 158 / 1.7, PRE = 0.5, ROLL = V * K * PRE;
    var stopT = function (ft) { return 2 * ft / V; };
    var END = PRE + stopT(301), HOLD = 1.2, FADE = 0.5, CYCLE = END + HOLD + FADE;
    var ctl = loop(CYCLE, function (t, dt) {
      drops(dt);
      var fade = t > END + HOLD ? Math.max(0, 1 - (t - END - HOLD) / FADE) : 1;
      cars.forEach(function (o, i) {
        var x, braking = t >= PRE, u = 1;
        if (!braking) x = S - ROLL + V * K * t;
        else { u = Math.min(1, (t - PRE) / stopT(o.c.ft)); x = S + o.c.ft * K * (1 - (1 - u) * (1 - u)); }
        o.g.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + o.y + ')');
        o.g.setAttribute('opacity', fade.toFixed(2));
        o.g.classList.toggle('braking', braking && u < 1);
        labels[i].setAttribute('opacity', (braking && u >= 1 ? fade : 0).toFixed(2));
      });
    }, END + HOLD * 0.5);
    host.__anim = ctl;
    return ctl.stop;
  }
  /** A car from above, nose up, centered on (0, 0), with its wheels (the front ones steer); its underside shows when it's rolled over. */
  function topCar(g, cls) {
    var c = el('g', { class: 'an-tcar ' + cls }, g), r = el('g', {}, c), wh = [];
    [[-7.2, -7.5, 1], [7.2, -7.5, 1], [-7.2, 7.5, 0], [7.2, 7.5, 0]].forEach(function (p) {
      var w = el('g', { transform: 'translate(' + p[0] + ' ' + p[1] + ')' }, r); el('rect', { x: -1.6, y: -3.2, width: 3.2, height: 6.4, rx: 1, class: 'an-wheel' }, w);
      wh.push({ g: w, x: p[0], y: p[1], front: !!p[2] });
    });
    el('rect', { x: -6.5, y: -12, width: 13, height: 24, rx: 4, class: 'an-tbody' }, r);
    el('rect', { x: -5, y: -7.5, width: 10, height: 5.5, rx: 1.5, class: 'il-glass an-top' }, r);
    el('rect', { x: -5, y: 5, width: 10, height: 3.5, rx: 1.2, class: 'il-glass an-top' }, r);
    var u = el('g', { class: 'an-under' }, r);
    el('rect', { x: -6.5, y: -12, width: 13, height: 24, rx: 4, class: 'an-belly' }, u);
    [-8, 8].forEach(function (y) { el('line', { x1: -6, y1: y, x2: 6, y2: y, class: 'an-axle' }, u); el('rect', { x: -8.5, y: y - 3, width: 3, height: 6, rx: 1, class: 'an-wheel' }, u); el('rect', { x: 5.5, y: y - 3, width: 3, height: 6, rx: 1, class: 'an-wheel' }, u); });
    return { g: c, roll: r, under: u, wheels: wh };
  }
  /** A thought bubble ("Phew!") or a speech bubble ("I'm okay!"), above (x, y). */
  function bubble(g, text, kind) {
    var b = el('g', { class: 'an-bub ' + kind, opacity: 0 }, g), w = text.length * 5.4 + 14;
    b.__w = w;
    el('rect', { x: -w / 2, y: -30, width: w, height: 17, rx: 8.5, class: 'an-bubbg' }, b);
    if (kind === 'think') { el('circle', { cx: -3, cy: -10, r: 2.4, class: 'an-bubbg' }, b); el('circle', { cx: -6, cy: -5.5, r: 1.5, class: 'an-bubbg' }, b); }
    else el('path', { d: 'M -5 -13.5 L 1 -13.5 L -4 -6 Z', class: 'an-bubbg' }, b);
    el('text', { x: 0, y: -18.5, class: 'an-bubt', 'text-anchor': 'middle' }, b).textContent = text;
    return b;
  }
  /** Flames around a wreck, flickering. -> step(t). */
  function fire(g) {
    var f = el('g', { class: 'an-fire', opacity: 0 }, g), fl = [];
    [[-10, 6, 1], [9, 2, 0.9], [-4, -13, 0.8], [5, 12, 0.75], [12, -8, 0.7]].forEach(function (p, i) {
      var q = el('g', { transform: 'translate(' + p[0] + ' ' + p[1] + ')' }, f);
      el('path', { d: 'M0 4 C-5 0 -3 -6 0 -11 C1 -6 6 -4 3 1 C3 3 1 4 0 4 Z', class: 'an-flame' }, q);
      el('path', { d: 'M0 3 C-2 1 -1.5 -2 0 -5 C1 -2 2.5 -1 1.5 1.5 Z', class: 'an-flame2' }, q);
      fl.push({ q: q, x: p[0], y: p[1], s: p[2], ph: i * 1.7 });
    });
    return { g: f, step: function (t) { fl.forEach(function (o) { var k = o.s * (0.85 + 0.2 * Math.sin(t * 13 + o.ph) + 0.08 * Math.sin(t * 29 + o.ph * 2)); o.q.setAttribute('transform', 'translate(' + o.x + ' ' + o.y + ') scale(' + (k * 0.9).toFixed(3) + ' ' + k.toFixed(3) + ')'); }); } };
  }
  /**
   * Curves in the rain, from above, three ways. Understeer (the front tires let go: the car keeps going straighter than
   * the curve, front wheels turned and skidding): 1) it catches grip and stays on the road ("Phew!"); 2) it runs off onto
   * the grass but stays upright and stops ("I'm okay!"). Oversteer (the rear lets go): it spins off the road, digs in and
   * rolls onto its roof, and catches fire ("Not okay! Help!"). Then it starts again.
   */
  function steerAnim(host) {
    var W = 340, H = 248;
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'From above, on wet curves: understeer, the car runs wide and grips again; understeer, the car runs onto the grass and stops upright; oversteer, the rear swings out, the car spins off the road, rolls over and catches fire.' });
    host.appendChild(svg);
    // the left column: understeer twice (stacked); the right: oversteer, as tall as both
    var PANELS = [
      { kind: 'u1', x: 2, y: 2, w: 166, h: 120, road: 'M 140 122 C 140 76, 96 52, 14 62', sc: 0.78, tb: 1, title: 'Understeer: grips again', say: 'Phew!', bub: 'think' },
      { kind: 'u2', x: 2, y: 126, w: 166, h: 120, road: 'M 140 122 C 140 76, 96 52, 14 62', sc: 0.78, tb: 1, title: 'Understeer: into a tree', say: 'I\'m okay!', bub: 'say' },
      { kind: 'over', x: 172, y: 2, w: 166, h: 244, road: 'M 120 240 C 120 160, 98 100, 22 60', sc: 1, title: 'Oversteer: spins and rolls', say: 'Not okay! Help!', bub: 'say' }];
    var P = PANELS.map(function (pn) {
      var g = el('g', { transform: 'translate(' + pn.x + ' ' + pn.y + ')' }, svg);
      var clip = 'anc' + pn.kind + Math.random().toString(36).slice(2, 7);
      var cp = el('clipPath', { id: clip }, g); el('rect', { x: 0, y: 0, width: pn.w, height: pn.h, rx: 10 }, cp);
      var inner = el('g', { 'clip-path': 'url(#' + clip + ')' }, g);
      el('rect', { x: 0, y: 0, width: pn.w, height: pn.h, class: 'an-grass' }, inner);
      el('path', { d: pn.road, class: 'il-road' }, inner); el('path', { d: pn.road, class: 'il-lane' }, inner);
      var path = el('path', { d: pn.road, fill: 'none', stroke: 'none' }, inner);
      var skids = el('g', { class: 'an-skids' }, inner);
      var trail = el('path', { d: '', class: 'il-path ' + (pn.kind === 'over' ? 'bad' : 'warn') }, inner);
      var fx = pn.kind === 'over' ? fire(inner) : null;
      var car = topCar(inner, pn.kind === 'over' ? 'bad' : 'warn');
      var bub = bubble(inner, pn.say, pn.bub);
      el('text', { x: 8, y: pn.tb ? pn.h - 8 : 14, class: 'an-title' }, inner).textContent = pn.title;
      return { pn: pn, path: path, len: path.getTotalLength(), trail: trail, skids: skids, car: car, bub: bub, fx: fx, g: inner };
    });
    var drops = rain(el('g', { class: 'an-rain' }, svg), W, H, [], 44);
    var U2D = 80;
    var at = function (p, s) { s = Math.max(0, Math.min(p.len, s)); var a = p.path.getPointAtLength(s), b = p.path.getPointAtLength(Math.min(p.len, s + 1)); return { x: a.x, y: a.y, ang: Math.atan2(b.y - a.y, b.x - a.x) }; };
    // understeer off the road still hits what's there: a tree where the second car ends up
    P.forEach(function (p) {
      if (p.pn.kind !== 'u2') return;
      var L = at(p, p.len * 0.42), dir = L.ang + 0.02, ex = L.x + Math.cos(dir) * (U2D + 14), ey = L.y + Math.sin(dir) * (U2D + 14);
      var tr = el('g', { class: 'an-tree', transform: 'translate(' + ex.toFixed(1) + ' ' + ey.toFixed(1) + ')' });
      p.g.insertBefore(tr, p.car.g);
      el('circle', { cx: 0, cy: 0, r: 9, class: 'an-canopy' }, tr); el('circle', { cx: -3, cy: -3, r: 4, class: 'an-canopy2' }, tr);
      var hit = el('g', { opacity: 0 }, p.g); p.hit = hit;
      el('path', { d: 'M0 -7 L2 -2 L7 -2 L3 1 L5 6 L0 3 L-5 6 L-3 1 L-7 -2 L-2 -2 Z', class: 'an-hit', transform: 'translate(' + (L.x + Math.cos(dir) * (U2D + 7)).toFixed(1) + ' ' + (L.y + Math.sin(dir) * (U2D + 7)).toFixed(1) + ') scale(0.9)' }, hit);
    });
    var deg = function (r) { return r * 180 / Math.PI; };
    var RUN = 5.2, HOLD = 2.0, FADE = 0.5, CYCLE = RUN + HOLD + FADE, T0 = 1.4, LEAVE = 0.42;
    var ctl = loop(CYCLE, function (t, dt) {
      drops(dt);
      var fade = t > RUN + HOLD ? Math.max(0, 1 - (t - RUN - HOLD) / FADE) : 1, tr = Math.min(t, RUN);
      P.forEach(function (p) {
        if (t < 0.05 || !p.pts) { p.pts = []; p.skL = []; p.skR = []; p.skids.innerHTML = ''; }
        var s0 = p.len * LEAVE, x, y, yaw, roll = 0, steer = 0, slideF = false, done = false;
        if (tr <= T0) { var q = at(p, s0 * tr / T0); x = q.x; y = q.y; yaw = deg(q.ang) + 90; steer = -6 * Math.min(1, tr / T0); }
        else {
          var L = at(p, s0), dir = L.ang, u = tr - T0;
          if (p.pn.kind === 'u1') {
            // the front tires slide for a moment (the car drifts toward the outside edge, front wheels turned but skidding),
            // then grip again: back in its lane, carrying on round the curve
            var k = Math.min(1, u / 3.4), s1 = s0 + (p.len * 0.93 - s0) * (1 - Math.pow(1 - k, 2)), q2 = at(p, s1);
            var wide = Math.sin(Math.PI * Math.min(1, u / 2.2)), off = 11 * wide;
            x = q2.x + Math.cos(q2.ang + Math.PI / 2) * off; y = q2.y + Math.sin(q2.ang + Math.PI / 2) * off;
            yaw = deg(q2.ang) + 90 - 8 * wide; steer = -18; slideF = u < 1.8; done = u > 2.6;
          } else if (p.pn.kind === 'u2') {
            // the front tires don't grip: the car keeps going nearly straight, off the outside of the curve onto the grass,
            // front wheels still turned, slowing to a stop the right way up
            var k2 = Math.min(1, u / 3.2), d = U2D * (1 - Math.pow(1 - k2, 2)), bend = 0.04 * k2;
            x = L.x + Math.cos(dir + bend * 0.5) * d; y = L.y + Math.sin(dir + bend * 0.5) * d; yaw = deg(dir + bend) + 90;
            steer = -22; slideF = k2 < 0.95; done = k2 >= 1;
            if (p.hit) p.hit.setAttribute('opacity', k2 >= 0.97 ? fade : 0);
          } else {
            // the rear slides out: the car rotates as it slides off the outside of the curve, then digs in and rolls
            var slide = Math.min(1, u / 1.9), d2 = 64 * (1 - Math.pow(1 - slide, 1.6)), drift = dir + 0.55 * slide;
            x = L.x + Math.cos(drift) * d2; y = L.y + Math.sin(drift) * d2; yaw = deg(dir) + 90 - 230 * Math.pow(slide, 1.3);     // a left-hand curve: the rear swings out right, the car turns counterclockwise
            if (u > 1.9) { var r = Math.min(1, (u - 1.9) / 1.6); roll = 540 * (1 - Math.pow(1 - r, 2)); x += Math.cos(drift) * 22 * r; y += Math.sin(drift) * 22 * r; done = r >= 1; }
          }
        }
        // the car, its front wheels (steered), and rolling: from above, it narrows to its edge and shows its underside
        var c = Math.cos(roll * Math.PI / 180), sc = p.pn.sc;
        p.car.g.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + yaw.toFixed(1) + ') scale(' + sc + ')');
        p.car.roll.setAttribute('transform', 'scale(' + Math.max(0.08, Math.abs(c)).toFixed(3) + ' 1)');
        p.car.under.style.display = c >= 0 ? 'none' : '';
        p.car.wheels.forEach(function (w) { w.g.setAttribute('transform', 'translate(' + w.x + ' ' + w.y + ')' + (w.front ? ' rotate(' + steer.toFixed(1) + ')' : '')); });
        p.car.g.setAttribute('opacity', fade.toFixed(2));
        // its track, and the front tires' skid marks while they slide
        if (tr < RUN) { p.pts.push(x.toFixed(1) + ' ' + y.toFixed(1)); if (p.pts.length > 1) p.trail.setAttribute('d', 'M ' + p.pts.join(' L ')); }
        if (slideF && tr < RUN) {
          var yr = yaw * Math.PI / 180, fx0 = x + Math.sin(yr) * 7.5 * sc, fy0 = y - Math.cos(yr) * 7.5 * sc, ox = Math.cos(yr) * 7.2 * sc, oy = Math.sin(yr) * 7.2 * sc;
          p.skL.push((fx0 - ox).toFixed(1) + ' ' + (fy0 - oy).toFixed(1)); p.skR.push((fx0 + ox).toFixed(1) + ' ' + (fy0 + oy).toFixed(1));
          p.skids.innerHTML = '';
          [p.skL, p.skR].forEach(function (a) { if (a.length > 1) el('path', { d: 'M ' + a.join(' L '), class: 'an-skid' }, p.skids); });
        }
        p.trail.setAttribute('opacity', fade.toFixed(2)); p.skids.setAttribute('opacity', fade.toFixed(2));
        // how it ends: a thought or speech bubble over the car, and for the rolled car, fire
        var hw = p.bub.__w / 2 + 4, bx = Math.max(hw, Math.min(p.pn.w - hw, x)), by = Math.max(36, y - 10 * sc);
        p.bub.setAttribute('transform', 'translate(' + bx.toFixed(1) + ' ' + by.toFixed(1) + ')');
        p.bub.setAttribute('opacity', (done ? fade : 0).toFixed(2));
        if (p.fx) {
          p.fx.g.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')');
          var fOn = roll >= 540 - 1 ? Math.min(1, (tr - (T0 + 3.5)) / 0.4 + 1) : 0;
          p.fx.g.setAttribute('opacity', (Math.max(0, Math.min(1, fOn)) * fade).toFixed(2)); p.fx.step(t);
        }
      });
    }, RUN + HOLD * 0.5);
    host.__anim = ctl;
    return ctl.stop;
  }
  var WHY_TREAD = '<div class="an-box" id="anStop"></div><p class="an-cap">Three cars on a wet road, braking from the same speed at the same line. On new tires the car stops at the sign, in <b>158 ft</b>. On worn tires it needed <b>226 and 301 ft</b>: 68 to 143 ft more, sliding right through where the first car stopped. Tread is what pushes water out from under a tire, so worn tires lose grip in the rain first.</p>' +
    '<p class="an-src">Source: Discount Tire, Treadwell Research Park: two tires from top-10 tire makers, new vs worn, on a wet road.</p>';
  var WHY_BACK = '<div class="an-box" id="anSteer"></div><p class="an-cap">On a wet road, the tires with less tread hydroplane first. If those are on the <b>back</b>, the rear loses grip before the front and swings out: that\'s <b>oversteer</b>. The car spins, and when its tires dig into the shoulder or grass it can roll over.</p>' +
    '<p class="an-cap">With the better tires on the back, the <b>front</b> tires let go first: that\'s <b>understeer</b>. The front wheels are turned but skid, so the car keeps going straighter than the curve. Easing off the gas usually lets them grip again and the car stays in its lane. But understeer can still run you off the road, into a ditch, a pole, a tree or the next lane: it\'s the safer of the two, not a safe one. Slow down for wet curves either way. So the better tires always go on the rear, whatever wheels drive the car.</p>';
  function openWhy(which,back) {
    A.subPage(which === 'tread' ? 'Why tread matters' : 'Why the better tires go on the back', which === 'tread' ? WHY_TREAD : WHY_BACK, function (body) {
      var stop=which === 'tread' ? stopAnim(body.querySelector('#anStop')) : steerAnim(body.querySelector('#anSteer'));
      return function(){if(stop)stop();if(back)setTimeout(back,0);};
    });
  }
  /** A row that opens one of them (a submenu, like Adjust speed by road). */
  function whyRow(which, title, sub) {
    return '<button type="button" class="sub-ent" data-why="' + which + '"><span><b>' + title + '</b><small>' + sub + '</small></span>' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z"/></svg></button>';
  }
  /**
   * Dual rear wheels: 'yes' (the VIN says so: 6+ wheels, or "DRW"), 'no' (the VIN rules it out, or it isn't a pickup or
   * van), or 'maybe' (a pickup
   * or van nothing settles: you say). The switch only shows unless it's 'no'.
   */
  function duallyState(c) {
    var i = c.info || {}, ty = c.type || '';
    if (i.drw === 'yes') return 'yes';
    if (i.drw === 'no') return 'no';
    return !ty || ty === 'truck' || ty === 'v8deact' ? 'maybe' : 'no';
  }
  /** Outline of a car-like body in a w x l box at x, y: rounded nose, straight sides, softer tail. */
  function carPath(x, y, w, l) {
    var r = x + w, b = y + l, c = x + w / 2, p = function (a, d) { return a.toFixed(2) + ' ' + d.toFixed(2); };
    return 'M' + p(x + .13 * w, y + .06 * l) + ' Q' + p(c, y - .06 * l) + ' ' + p(r - .13 * w, y + .06 * l) + ' Q' + p(r, y + .09 * l) + ' ' + p(r, y + .2 * l) + ' L' + p(r, b - .12 * l) + ' Q' + p(r, b - .03 * l) + ' ' + p(r - .14 * w, b - .015 * l) + ' Q' + p(c, b + .015 * l) + ' ' + p(x + .14 * w, b - .015 * l) + ' Q' + p(x, b - .03 * l) + ' ' + p(x, b - .12 * l) + ' L' + p(x, y + .2 * l) + ' Q' + p(x, y + .09 * l) + ' ' + p(x + .13 * w, y + .06 * l) + ' Z';
  }
  function svgRect(x, y, w, h, rx, cls, more) { return '<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + Math.max(0, w).toFixed(2) + '" height="' + Math.max(0, h).toFixed(2) + '" rx="' + rx + '" class="' + cls + '"' + (more || '') + '/>'; }
  /** The vehicle from above, nose up, by its kind (VehicleSize.of). s = drawing units per foot. */
  function vehicleSvg(v, cx, y, s) {
    var k = v.kind, w = v.widthFt * s, l = v.lengthFt * s, x = cx - w / 2, cab = v.cabFt * s, h = '', glass = function (a, b, narrow) { var g = w * (narrow || .7); return svgRect(cx - g / 2, y + a * l, g, (b - a) * l, 1.5, 'tz-glass'); };
    var body = function (bx, by, bw, bh, rx) { return svgRect(bx, by, bw, bh, rx, 'il-body'); }, path = function (d) { return '<path d="' + d + '" class="il-body"/>'; };
    if (k === 'daycab' || k === 'sleeper') {
      var fw = 3.2 * s;
      h = body(cx - fw / 2, y + cab - 1, fw, l - cab + 1, 1) + '<circle cx="' + cx + '" cy="' + (y + (v.rearAxles[0] + v.rearAxles[v.rearAxles.length - 1]) / 2 * s).toFixed(2) + '" r="' + (1.5 * s).toFixed(2) + '" class="il-body"/>' +
        path(carPath(cx - .47 * w, y, .94 * w, cab)) + svgRect(cx - .36 * w, y + 5.2 * s, .72 * w, 1.6 * s, 1.5, 'tz-glass');
    } else if (k === 'box' || k === 'box26') h = path(carPath(cx - .43 * w, y, .86 * w, cab)) + svgRect(cx - .34 * w, y + (k === 'box' ? .9 : 4) * s, .68 * w, 1.5 * s, 1.5, 'tz-glass') + body(x, y + cab + .4 * s, w, l - cab - .4 * s, 1.5);
    else if (k === 'classc') h = path(carPath(cx - .41 * w, y, .82 * w, cab * 2)) + body(x, y + cab, w, l - cab, 3);
    else if (k === 'artic') {
      var j = (v.rearAxles[0] + 4.6) * s, fold = 3.4 * s, inset = .07 * w;
      h = body(x, y, w, j, 4) + svgRect(x + inset, y + j, w - 2 * inset, fold, 1, 'tz-bed') + body(x, y + j + fold, w, l - j - fold, 4) + svgRect(x + 3, y + .5 * s, w - 6, 1.4 * s, 1.5, 'tz-glass');
      for (var f = 1; f < 4; f++) h += '<path d="M' + (x + inset) + ' ' + (y + j + fold * f / 4) + ' H' + (x + w - inset) + '" class="tz-fold"/>';
    } else if (k === 'bus' || k === 'coach' || k === 'classa') h = body(x, y, w, l, 4) + svgRect(x + 3, y + .5 * s, w - 6, 1.4 * s, 1.5, 'tz-glass');
    else if (k === 'dually') {
      var n = .865 * w, ax = v.rearAxles[0] * s, a = y + ax - 2.4 * s, b = Math.min(y + l - 2, y + ax + 2.4 * s);
      h = '<rect x="' + x + '" y="' + a.toFixed(2) + '" width="' + w + '" height="' + (b - a).toFixed(2) + '" rx="4" class="il-body"/>' + path(carPath(cx - n / 2, y, n, l)) + glass(.25, .32, .6) + glass(.5, .53, .6) + svgRect(cx - .37 * w, y + .57 * l, .74 * w, .4 * l, 2, 'tz-bed');
    } else if (/^pickup/.test(k)) h = path(carPath(x, y, w, l)) + glass(.27, .34) + glass(.54, .57) + svgRect(cx - .42 * w, y + .6 * l, .84 * w, .37 * l, 2, 'tz-bed');
    else { var van = k === 'van' || k === 'minivan', suv = /^suv/.test(k); h = path(carPath(x, y, w, l)) + glass(van ? .17 : .27, van ? .25 : .36) + (k === 'van' ? '' : glass(van || suv ? .9 : .76, van || suv ? .94 : .85)); }
    return h + '<path d="M' + cx + ' ' + (y - 9) + ' l5 6 l-10 0 Z" class="il-front"/>';
  }
  /** Where spares lie in a body (x0..x1, y0..y1): each as near as it can to the end it belongs at, smaller only when they don't all fit. */
  function spareSpots(box, r, wants) {
    var n = wants.length, w = box.x1 - box.x0, h = box.y1 - box.y0, rows, cols; if (!n) return [];
    for (;; r *= .92) { rows = Math.max(1, Math.floor((h + 1) / (2 * r + 1))); cols = Math.max(1, Math.floor((w + 1) / (2 * r + 1))); if (rows * cols >= n || r < 1.5) break; }
    var free = [], cx = (box.x0 + box.x1) / 2;
    for (var i = 0; i < rows; i++) for (var j = 0; j < cols; j++) free.push({ y: rows > 1 ? box.y0 + r + i * (h - 2 * r) / (rows - 1) : box.y1 - r, off: j % 2 ? (j + 1) / 2 : -j / 2 });
    var spots = wants.map(function (want) {
      var at = want === 'front' ? box.y0 : want === 'middle' ? (box.y0 + box.y1) / 2 : box.y1;
      free.sort(function (a, b) { return Math.abs(a.y - at) - Math.abs(b.y - at) || Math.abs(a.off) - Math.abs(b.off); });
      return { x: cx, y: (free.shift() || { y: box.y1 - r }).y, r: r };
    });
    // side by side only where a row holds more than one
    spots.forEach(function (a) { var row = spots.filter(function (b) { return b.y === a.y; }); a.x = cx + (row.indexOf(a) - (row.length - 1) / 2) * (2 * r + 1); });
    return spots;
  }
  function spareRing(p, kind, label, fill, guess) {
    var ring = function (r, cls) { return '<circle cx="' + p.x.toFixed(2) + '" cy="' + p.y.toFixed(2) + '" r="' + r.toFixed(2) + '"' + cls + '/>'; }, r = p.r;
    return '<g class="tz-w tz-spare" data-spare="' + kind + '"><title>' + esc(label) + '</title>' + ring(r, ' style="fill:' + (fill || 'var(--line)') + '"' + (guess ? ' stroke-dasharray="2 1.5" class="tz-spare-guess"' : '')) + ring(r * .62, ' class="tz-rim"') + ring(r * .52, ' class="tz-rim-lip"') + ring(r * .2, ' class="tz-hub"') +
      [0, 1, 2, 3, 4].map(function (i) { var a = -Math.PI / 2 + i * 2 * Math.PI / 5; return '<circle cx="' + (p.x + r * .34 * Math.cos(a)).toFixed(2) + '" cy="' + (p.y + r * .34 * Math.sin(a)).toFixed(2) + '" r="' + (r * .065).toFixed(2) + '" class="tz-lug"/>'; }).join('') + '</g>';
  }
  /** Tags down one side, each beside what it names, moved apart just enough not to touch. */
  function spread(tags, step, min) {
    var groups = [];
    tags.sort(function (a, b) { return a.y - b.y; }).forEach(function (t) {
      groups.push({ list: [t], sum: t.y, at: Math.max(min, t.y) });
      while (groups.length > 1) {
        var b = groups[groups.length - 1], a = groups[groups.length - 2]; if (b.at - a.at >= a.list.length * step) break;
        a.sum += b.sum - a.list.length * step * b.list.length; a.list = a.list.concat(b.list); a.at = Math.max(min, a.sum / a.list.length); groups.pop();
      }
    });
    groups.forEach(function (g) { g.list.forEach(function (t, i) { t.at = g.at + i * step; }); });
  }
  /**
   * The vehicle from above, nose up, and the trailers hooked to it, all at one scale (feet -> drawing units): lengths, widths, axles
   * and tires (docs/TIRE_ESTIMATES.md). Every wheel is colored by its tread (gray: not known) and numbered like the boxes below on a
   * tag beside it: at scale a wheel is too narrow for its number. carOnly leaves the trailers out.
   */
  var DRAW = { wide: 220, cx: 70, top: 11, perFoot: 6.5, tall: 320, least: 2.6 };
  function wheelSvg(c, t, carOnly) {
    var C = t.corners || {}, P = positions(t), num = {}, byKey = {}, cx = DRAW.cx, top = DRAW.top, car = Object.assign({}, c, { tires: t });
    P.forEach(function (p, n) { num[p.k] = n + 1; byKey[p.k] = p; });
    var list = (carOnly ? [] : hooked(t)).map(function (tr) { return { tr: tr, g: trailerGeometry(tr, C) }; });
    var rig = VehicleSize.place(car, list.map(function (x) { return { id: x.tr.id, shape: x.tr.shape, lengthFt: x.g.geometry.lengthFt }; })), v = rig.vehicle;
    var s = Math.max(DRAW.least, Math.min(DRAW.perFoot, DRAW.tall / rig.totalFt)), half = v.widthFt / 2, at = function (ft) { return top + ft * s; };
    var h = '', axles = '', wheels = '', spares = '', left = [], right = [];
    // one end of an axle: [{ key, offset from the middle in feet (always positive), width, diameter }]
    var side = function (ws, sign, y) {
      if (!ws.length) return;
      ws.forEach(function (w) {
        var x = cx + sign * w.x * s, d = depthAt(t, byKey[w.k] || { k: w.k, unit: t }, c.info && c.info.drive), f = d != null ? depthGood(d) : null;
        wheels += '<g class="tz-w" data-car-wheel="' + esc(w.k) + '" data-depth="' + (d == null ? '' : d) + '"><title>' + esc(cname(w.k, C)) + ': ' + (d == null ? 'details needed' : (t.tread && t.tread.mode === 'measure' ? '' : 'estimated ') + d + '/32 in') + '</title><rect x="' + (x - w.w * s / 2).toFixed(2) + '" y="' + (y - w.d * s / 2).toFixed(2) + '" width="' + (w.w * s).toFixed(2) + '" height="' + (w.d * s).toFixed(2) + '" rx="1.2" style="fill:' + (f != null ? hue(f) : 'var(--line)') + '"/></g>';
      });
      var out = ws.reduce(function (a, b) { return Math.max(a, b.x + b.w / 2); }, 0);
      (sign < 0 ? left : right).push({ y: y, edge: out * s, text: ws.slice().sort(function (a, b) { return sign * (a.x - b.x); }).map(function (w) { return num[w.k]; }).join(' ') });
    };
    var own = function (keys, y, wide) {      // the vehicle's own axle: tires just inside its sides
      [['l', -1], ['r', 1]].forEach(function (e) {
        var mine = keys.filter(function (k) { return e[0] === 'l' ? /^(l|r\dl)/.test(k) : /^(rf|rr|r\dr)/.test(k); }), at0 = wide - .08;
        side(mine.sort(function (a, b) { return /i$/.test(a) - /i$/.test(b); }).map(function (k) { var f = tireFootprint(sizeAt(t, { k: k, unit: t })), w = { k: k, x: at0 - f.width / 2, w: f.width, d: f.diameter }; at0 -= f.width * 1.16; return w; }), e[1], y);
      });
    };
    own(['lf', 'rf'], at(v.frontAxle), half * (v.kind === 'dually' ? .865 : v.kind === 'box' || v.kind === 'classc' ? .9 : 1));
    var rear = C.dually ? ['lr', 'lri', 'rri', 'rr'] : ['lr', 'rr'], narrow = v.kind === 'dually' && !C.dually ? .865 : 1;
    own(rear, at(v.rearAxles[0]), half * narrow);
    extraAxles(t).forEach(function (x, i) { own(axleKeys(i + 2, x.dual), at(v.rearAxles[i + 1]), half); });
    // spares: lying flat in the body they belong to, the vehicle's own numbered after every tire
    var lay = function (unit, primary, where, box, diameter, label, look) {
      var extra = unit.extraSparesEnabled ? unit.extraSpares || [] : [], wants = (primary ? [where] : []).concat(extra.map(function (a) { return a === 'front' || a === 'rear' ? a : 'middle'; }));
      var spots = spareSpots(box, Math.max(5, diameter * s / 2 * (primary === 'compact' ? .88 : 1)), wants);
      if (primary) { spares += spareRing(spots[0], primary, label, look && look.fill, look && look.guess); if (look) right.push({ y: spots[0].y, edge: spots[0].x - cx + spots[0].r, text: String(P.length + 1), spare: true }); }
      extra.forEach(function (a, i) { spares += spareRing(spots[i + (primary ? 1 : 0)], 'full', 'Additional spare ' + (i + 1) + ' · ' + a); });
    };
    var sk = spareKind(t), primary = sk === 'full' || sk === 'compact' ? sk : '', sp = spare(t), sdot = dotOk(sp.dot) ? sp.dot : spareDot(c.year), sa = ageYears(sdot), ss = ageStatus(sa);
    var cover = rig.trailers[0] && rig.trailers[0].over ? rig.trailers[0].top - .3 : v.lengthFt, room = Math.max(1, half - 1.3), noseSpare = t.spareAxle === 'front' || (v.kind === 'coach' || v.kind === 'bus') && sp.location === 'inside';
    lay(t, primary, noseSpare ? 'front' : 'rear', { x0: cx - room * s, x1: cx + room * s, y0: at(noseSpare ? 1.9 : Math.min(2.5, v.lengthFt * .1)), y1: at(cover) - 2 }, tireFootprint(t.size).diameter,
      'Spare (' + (sk === 'compact' ? 'compact' : 'full-size') + (sp.kind ? '' : ', not confirmed') + ')' + (sa != null ? ': ' + (dotOk(sp.dot) ? 'made ' : 'assumed made ') + agePhrase(sa).replace(' old', ' ago') : ''),
      { fill: ss ? hue({ fine: 1, inspect: .6, old: .3, replace: 0 }[ss]) : '', guess: !sp.kind });
    list.forEach(function (x, i) {      // each trailer hooked up, one behind the other
      var tr = x.tr, g = x.g, z = g.geometry, p = rig.trailers[i], y0 = at(p.top), len = z.lengthFt * s, l = cx - z.leftFt * s, wide = (z.leftFt + z.rightFt) * s, from = i ? rig.trailers[i - 1].top + list[i - 1].g.geometry.lengthFt : v.lengthFt, attrs = ' data-rig-body="' + esc(tr.id) + '"' + (p.over ? ' fill-opacity=".82"' : '');
      if (!p.over) h += '<path d="M' + cx + ' ' + at(from).toFixed(2) + ' V' + (y0 - (y0 - at(from)) * .45).toFixed(2) + ' M' + (l + wide * .22).toFixed(2) + ' ' + y0.toFixed(2) + ' L' + cx + ' ' + (y0 - (y0 - at(from)) * .5).toFixed(2) + ' L' + (l + wide * .78).toFixed(2) + ' ' + y0.toFixed(2) + '" class="tz-hitch tz-tongue"/>';
      h += rolls(tr, g) ? '<path d="' + carPath(l, y0, wide, len) + '" class="il-body"' + attrs + '/>' + svgRect(l + wide * .15, y0 + .27 * len, wide * .7, .09 * len, 1.5, 'tz-glass') + svgRect(l + wide * .15, y0 + .88 * len, wide * .7, .05 * len, 1.5, 'tz-glass')
        : svgRect(l, y0, wide, len, tr.shape === 'tank' ? (wide * .42).toFixed(1) : 2, 'il-body', attrs) + (tr.shape === 'flatbed' ? svgRect(l + 2, y0 + 2, wide - 4, len - 4, 1, 'tz-bed') : '');
      if (p.over) h += '<circle cx="' + cx + '" cy="' + at(p.hitch).toFixed(2) + '" r="2" class="il-front"/>';
      g.axles.forEach(function (ax, n) {
        var y = y0 + g.centers[n] * s, ends = { left: [], right: [] };
        axles += '<line x1="' + (l - g.leftReach * s).toFixed(2) + '" y1="' + y.toFixed(2) + '" x2="' + (l + wide + g.rightReach * s).toFixed(2) + '" y2="' + y.toFixed(2) + '" class="tz-axle"/>';
        ax.wheels.forEach(function (w) { ends[w.side].push({ k: w.key, x: (w.side === 'left' ? z.leftFt : z.rightFt) + w.offset, w: w.width, d: w.diameter }); });
        side(ends.left, -1, y); side(ends.right, 1, y);
      });
      var kind = tr.spareKind === 'full' || tr.spareKind === 'compact' ? tr.spareKind : '';
      lay(tr, kind, tr.spareAxle === 'front' ? 'front' : 'rear', { x0: Math.max(l + 1, cx - wide / 2 + 1.2 * s), x1: Math.min(l + wide - 1, cx + wide / 2 - 1.2 * s), y0: y0 + 2, y1: y0 + len - 2 }, tireFootprint(tr.size).diameter, (tr.name || 'Trailer') + ' spare');
    });
    // the tags: a gray pill with the numbers and a thin line to the wheels (like the map's tags), in one column down each side
    var H = at(rig.totalFt) + 5, tags = '', reach = Math.max.apply(null, [half * s].concat(list.map(function (x) { return Math.max(x.g.geometry.leftFt + x.g.leftReach, x.g.geometry.rightFt + x.g.rightReach) * s; }))) + 6;
    [[left, -1], [right, 1]].forEach(function (e) {
      spread(e[0], 17.5, 9);
      e[0].forEach(function (g) {
        var w = g.text.length * 6 + 10, x0 = e[1] < 0 ? cx - reach - w : cx + reach; H = Math.max(H, g.at + 10);
        tags += '<g class="tz-tag" data-tag="' + (g.spare ? 'spare' : (e[1] < 0 ? 'l' : 'r') + Math.round(g.y)) + '" aria-hidden="true"><line x1="' + (cx + e[1] * reach).toFixed(2) + '" y1="' + g.at.toFixed(2) + '" x2="' + (cx + e[1] * g.edge).toFixed(2) + '" y2="' + g.y.toFixed(2) + '"/><rect x="' + x0.toFixed(2) + '" y="' + (g.at - 8).toFixed(2) + '" width="' + w + '" height="16" rx="6"/><text x="' + (x0 + w / 2).toFixed(2) + '" y="' + (g.at + 3.5).toFixed(2) + '" text-anchor="middle">' + g.text + '</text></g>';
      });
    });
    return '<svg viewBox="' + (cx - DRAW.wide / 2) + ' 0 ' + DRAW.wide + ' ' + H.toFixed(1) + '" data-per-foot="' + s.toFixed(4) + '" data-kind="' + v.kind + '"><g data-rig-body="vehicle" data-feet="' + v.lengthFt + '">' + vehicleSvg(v, cx, top, s) + '</g>' + h + axles + wheels + spares + tags + '</svg>';
  }

  /** What Advisory says about the tires: [{ level: 'warn'|'info', title, text, check? }]. */
  function advice(c) {
    var t = c && c.tires; if (!t) t = {};
    var out = [], e = estimate(t), checked = root.TirePolicy ? root.TirePolicy.prepare(c || {}, TireMath) : null;
    // the checked findings that need something: warnings, and tread to plan for (good news stays in the Tires tile and the AI card)
    if (checked) checked.facts.forEach(function(f){if(f.level!=='warn'&&!(f.kind==='plan'&&/^tread:/.test(f.id)))return;out.push({policyFact:f.id,level:f.level,title:f.kind==='replace'?'Tires: replace the affected tire':f.kind==='replace_soon'?'Tires: replace soon':f.kind==='plan'?'Tires: plan replacement':'Tires: '+f.title.toLowerCase(),text:f.text});});
    if (e && !checked) {
      var st = status(e.depth), on = e.corner ? ' (' + cname(e.corner, t.corners).toLowerCase() + ')' : '';
      if (st === 'worn') out.push({ level: 'warn', title: 'Tires: replace now', text: (e.measured ? '' : 'About ') + e.depth + '/32 in of tread left' + on + ', at or below the legal limit. Worn tires take much longer to stop on wet roads.' });
      else if (st === 'low') out.push({ level: 'warn', title: 'Tires: replace soon', text: (e.measured ? '' : 'About ') + e.depth + '/32 in of tread left' + on + '. Grip on wet and snowy roads is fading.' });
      else if (st === 'ok') out.push({ level: 'info', title: 'Tires: plan new ones', text: (e.measured ? '' : 'About ') + e.depth + '/32 in of tread left' + on + '. Wet and snow grip start to fade from 4/32 in.' });
    }
    var miss = missing(t);
    if (miss.length) out.push({ level: 'warn', title: 'Your tires could be unsafe', text: miss.length + ' of your tires ' + (miss.length === 1 ? 'is' : 'are') + ' missing details in Garage → Tires, so Gasket can\'t tell whether one of them is worn out. Fill them in, or switch back to "all the same".' });
    var rot = rotation(corners(t), c && c.info && c.info.drive);
    if (!checked && rot && rot.kind !== 'even') out.push({ level: rot.kind === 'replace' ? 'warn' : 'info', title: rot.kind === 'replace' ? 'Tires: replace before rotating' : 'Tires: better ones on the rear', text: rot.notes[0] + (rot.moves.length ? ' ' + rot.moves.map(function (m) { return cname(m.from) + ' → ' + cname(m.to).toLowerCase(); }).join('; ') + '.' : '') });
    if (!checked) treadDiff(corners(t), c && c.info && c.info.drive).forEach(function (x) { out.push({ level: x.level, title: x.title, text: x.text + (x.fix ? ' ' + x.fix : '') }); });
    if (!checked && t.tread && t.tread.mode !== 'measure' && !(t.corners && t.corners.split) && (t.tread.rotated === 'no' || t.tread.rotated === 'sometimes'))
      out.push({ level: 'info', title: 'Rotate your tires', text: 'Moving them to different corners every 5,000 to 7,500 miles makes them wear evenly and last longer.' });
    if (t.utqg && (t.utqg.trac === 'B' || t.utqg.trac === 'C')) out.push({ level: 'info', title: 'Wet roads', text: 'Your tires\' traction grade is ' + t.utqg.trac + ', below the A most tires have. Leave extra room to stop in the rain.' });
    // the tires: set to their cold pressure every month (Advisory's Next waits for the tick)
    out.unshift({ level: tiresAiredOk(t) ? 'done' : 'warn', title: 'Tire pressure', text: (tiresAiredOk(t) && t.airedAt ? 'Set ' + new Date(t.airedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '. ' : '') +
      'Tires lose about 1 psi a month, and more in the cold. Check them cold (before driving, or after a few hours parked) and fill them to the pressure on the sticker in the driver\'s door jamb, not the maximum printed on the tire.',
      check: { id: 'tires', label: 'I set my tires to their cold pressure', on: !!tiresAiredOk(t) } });
    // the spare: air it up every month (and before trips), once you've said the car has one; no spare: a plan
    var k = confirmedSpare(t);
    if (k === 'full' || k === 'compact') out.push({ level: airedOk(t) ? 'done' : 'warn', title: 'Spare tire air', text: (airedOk(t) ? 'Checked ' + new Date(t.spare.aired).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '. ' : '') +
      (locationName(t.spare.location)?'Stored: '+locationName(t.spare.location)+'. ':'Storage location is not confirmed; check the vehicle or owner\'s manual. ')+'A spare loses air while stored. Check it every month and before long drives' + (k === 'compact' ? ': compact spares usually need 60 psi (it\'s on the spare\'s side), and they\'re for about 70 miles at up to 50 mph.' : ', to the same pressure as your other tires.'), check: { id: 'spare', label: 'I aired up my spare', on: !!airedOk(t) } });
    else if (k === 'kit' || k === 'none') out.push({ level: 'warn', nodot: true, title: 'No spare tire', text: (k === 'kit' ? 'Your car has a repair kit instead: it fixes small punctures in the tread, not sidewall cuts or blowouts. ' : '') + 'Have a plan for a flat: roadside assistance (your insurer or the car maker may include it), and your phone charged.' });
    else if (k === 'runflat') out.push({ level: 'info', title: 'Run-flat tires', text: 'No spare: after a puncture you can drive about 50 miles at up to 50 mph to get it fixed. Have a plan for a sidewall cut or a blowout.' });
    else if (spareKind(t)) out.push({ level: 'info', title: 'Spare tire', text: 'Brave Search says: ' + SPARE_NAME[spareKind(t)] + '. '+(t.spare.lookup.location?'Suggested location: '+locationName(t.spare.lookup.location)+'. ':'')+'Confirm it in Garage → Tires.' });
    else out.push({ level: 'info', title: 'Spare tire', text: 'Does your car have one? Check inside cargo/trunk storage, under the vehicle or outside on the rear door/tailgate, and confirm in the owner\'s manual. Set its kind and storage location in Garage → Tires.' });
    if(e&&!e.measured&&generalized(t))out.push({level:'warn',nodot:true,title:'Generalized tread estimate',text:'This tread estimate is extremely generalized. Select the tire type, brand and model, or enter its mileage warranty. Measure the tread to know what is actually left.'});
    return out;
  }
  /** One line for the Departure step about the spare, or ''. */
  function departureNote(c) {
    var t = c && c.tires || {}, k = confirmedSpare(t);
    if(k==='full'||k==='compact')return !airedOk(t)?'Check your spare tire\'s air before you go (it hasn\'t been checked this month).':'';
    if (k === 'kit' || k === 'none') return 'Your car has no spare tire: have a plan for a flat (roadside assistance, phone charged).';
    return '';
  }
  /** A spare that needs its monthly air check ticked before a trip goes on (Advisory's Next waits for it). */
  function spareDue(c) { var t = c && c.tires || {}, k = confirmedSpare(t); return (k === 'full' || k === 'compact') && !airedOk(t); }
  /** The monthly cold-pressure tick for the tires themselves. */
  function tiresDue(c) { return !tiresAiredOk(c && c.tires || {}); }
  /** Anything on Advice still to tick for the tires (Advisory's Next waits for it). */
  function airDue(c) { return spareDue(c) || tiresDue(c); }
  root.Tires = { rr: rrFor, replyRedraw: function () { if (subFill) subFill(); },   // tests: what a lookup's reply does to the open page
    missing: function (c) { return missing(c && c.tires); }, editing: function (c) { var e = c && tireEditors.get(c); return e ? tires(e.draft) : null; }, sizeMissing: sizeMissing, duallyState: duallyState, spareDue: spareDue, tiresDue: tiresDue, airDue: airDue, setTiresAired: setTiresAired, render: render, summary: summary, summaryHtml: summaryHtml, advice: advice, lookup: lookup, setAired: setAired, departureNote: departureNote, spareKind: spareKind };
})(typeof window !== 'undefined' ? window : globalThis);
