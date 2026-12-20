/* Google build (0.0.587): the main map's labels, dots, lines and areas drawn as Google's own map objects, so they move
 * with Google's map in the same frame. Google's map follows Leaflet's camera a frame or two late (gmap.js); things
 * drawn by the page moved with the finger and slid against it. Now every Leaflet layer on the main map is copied:
 * tooltips and markers become pictures of themselves (drawn here into a canvas from their computed styles) on native
 * markers, circle markers become pictures too, and lines, areas and circles become native shapes. The page's own
 * copies stay where they are but invisible (filter: opacity(0)), so taps still work as before. Anything this can't
 * draw faithfully (an inline SVG, a background image, generated text) simply stays visible in the page.
 * Only changes are sent: Native.gmapOverlay({reset, icons, set, del, drop}). */
(function (root) {
  'use strict';
  var M = null, ctx2 = null, BUDGET_MS = 12;
  function Unsupported(why) { this.why = why; }
  function Pending() { }

  // ---------- colors ----------
  function argb(str, alpha) {
    if (!str || str === 'none' || str === 'transparent') return 0;
    if (!ctx2) ctx2 = document.createElement('canvas').getContext('2d');
    ctx2.fillStyle = '#000'; ctx2.fillStyle = String(str);
    var s = ctx2.fillStyle, r, g, b, a = 1, m;
    if (s.charAt(0) === '#') { r = parseInt(s.substr(1, 2), 16); g = parseInt(s.substr(3, 2), 16); b = parseInt(s.substr(5, 2), 16); }
    else if ((m = /rgba?\(([^)]+)\)/.exec(s))) { var p = m[1].split(',').map(parseFloat); r = p[0]; g = p[1]; b = p[2]; a = p.length > 3 ? p[3] : 1; }
    else return 0;
    a = Math.max(0, Math.min(1, a * (alpha == null ? 1 : alpha)));
    if (a <= 0) return 0;
    return ((Math.round(a * 255) * 16777216) + (r << 16) + (g << 8) + b);
  }
  function px(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function clear(c) { return !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c); }

  // ---------- drawing a DOM element into a canvas ----------
  function radius(cs, w, h) {
    var v = String(cs.borderTopLeftRadius || '0').split(' ')[0], r;
    r = /%$/.test(v) ? Math.min(w, h) * parseFloat(v) / 100 : px(v);
    return Math.max(0, Math.min(r, Math.min(w, h) / 2));
  }
  function rrect(c, x, y, w, h, r) {
    c.beginPath();
    if (w <= 0 || h <= 0) return;
    if (c.roundRect) c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
    else c.rect(x, y, w, h);
  }
  function grow(ext, l, t, r, b) { if (l < ext.l) ext.l = l; if (t < ext.t) ext.t = t; if (r > ext.r) ext.r = r; if (b > ext.b) ext.b = b; }
  function shadows(v) {   // "rgba(0, 0, 0, 0.28) 0px 2px 8px 0px, …"
    if (!v || v === 'none') return [];
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < v.length; i++) { var ch = v[i]; if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur);
    return out.map(function (s) {
      if (/inset/.test(s)) return null;
      var col = (/rgba?\([^)]*\)|#[0-9a-f]+/i.exec(s) || ['rgba(0,0,0,1)'])[0], n = s.replace(col, '').match(/-?[\d.]+px|-?[\d.]+(?=\s|$)/g) || [];
      n = n.map(px);
      return { color: col, x: n[0] || 0, y: n[1] || 0, blur: n[2] || 0, spread: n[3] || 0 };
    }).filter(Boolean);
  }
  // A box's four border sides as trapezoids (a zero-size box with borders is a CSS triangle).
  function sides(ops, ext, x, y, w, h, bw, col, a) {
    var o = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], i = [[x + bw[3], y + bw[0]], [x + w - bw[1], y + bw[0]], [x + w - bw[1], y + h - bw[2]], [x + bw[3], y + h - bw[2]]];
    [[0, 1], [1, 2], [2, 3], [3, 0]].forEach(function (e, k) {
      if (!(bw[k] > 0) || clear(col[k])) return;
      var pts = [o[e[0]], o[e[1]], i[e[1]], i[e[0]]];
      grow(ext, x, y, x + w, y + h);
      ops.push(function (c) { c.globalAlpha = a; c.fillStyle = col[k]; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (var j = 1; j < 4; j++) c.lineTo(pts[j][0], pts[j][1]); c.closePath(); c.fill(); });
    });
  }
  function boxOps(ops, ext, cs, x, y, w, h, a, dpr) {
    var r = radius(cs, w, h);
    shadows(cs.boxShadow).forEach(function (s) {
      var sx = x - s.spread, sy = y - s.spread, sw = w + 2 * s.spread, sh = h + 2 * s.spread, sr = r ? r + s.spread : 0;
      grow(ext, sx + s.x - s.blur, sy + s.y - s.blur, sx + sw + s.x + s.blur, sy + sh + s.y + s.blur);
      ops.push(function (c) {
        c.save(); c.globalAlpha = a;
        if (s.blur > 0) {
          var off = 10000;
          c.shadowColor = s.color; c.shadowBlur = s.blur * dpr; c.shadowOffsetX = (s.x + off) * dpr; c.shadowOffsetY = s.y * dpr;
          c.fillStyle = '#000'; rrect(c, sx - off, sy, sw, sh, sr); c.fill();
        } else { c.fillStyle = s.color; rrect(c, sx + s.x, sy + s.y, sw, sh, sr); c.fill(); }
        c.restore();
      });
    });
    if (!clear(cs.backgroundColor) && w > 0 && h > 0) {
      grow(ext, x, y, x + w, y + h);
      ops.push(function (c) { c.globalAlpha = a; c.fillStyle = cs.backgroundColor; rrect(c, x, y, w, h, r); c.fill(); });
    }
    var bw = [px(cs.borderTopWidth), px(cs.borderRightWidth), px(cs.borderBottomWidth), px(cs.borderLeftWidth)];
    var bs = [cs.borderTopStyle, cs.borderRightStyle, cs.borderBottomStyle, cs.borderLeftStyle];
    var bc = [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor];
    bw = bw.map(function (v, k) { return bs[k] === 'none' || bs[k] === 'hidden' ? 0 : v; });
    if (bw.some(function (v) { return v > 0; })) {
      var uniform = bw.every(function (v) { return v === bw[0]; }) && bc.every(function (v) { return v === bc[0]; });
      if (uniform && r > 0 && w > 0 && h > 0) {
        if (!clear(bc[0])) {
          grow(ext, x, y, x + w, y + h);
          ops.push(function (c) { c.globalAlpha = a; c.strokeStyle = bc[0]; c.lineWidth = bw[0]; rrect(c, x + bw[0] / 2, y + bw[0] / 2, w - bw[0], h - bw[0], r - bw[0] / 2); c.stroke(); });
        }
      } else sides(ops, ext, x, y, w, h, bw, bc, a);
    }
    if (cs.outlineStyle && cs.outlineStyle !== 'none' && px(cs.outlineWidth) > 0 && !clear(cs.outlineColor)) {
      var ow = px(cs.outlineWidth), oo = px(cs.outlineOffset), e = oo + ow / 2;
      grow(ext, x - oo - ow, y - oo - ow, x + w + oo + ow, y + h + oo + ow);
      ops.push(function (c) { c.globalAlpha = a; c.strokeStyle = cs.outlineColor; c.lineWidth = ow; rrect(c, x - e, y - e, w + 2 * e, h + 2 * e, r ? r + e : 0); c.stroke(); });
    }
  }
  // ::before / ::after: only empty ones (content ""), drawn as a box: in practice a tooltip's or pin's CSS triangle.
  function pseudo(ops, ext, el, which, r, cs, a, dpr) {
    var p = getComputedStyle(el, which), content = p.content;
    if (!content || content === 'none' || content === 'normal') return;
    if (content !== '""' && content !== "''") throw new Unsupported('generated text');
    if (p.display === 'none' || p.visibility !== 'visible') return;
    if (p.backgroundImage && p.backgroundImage !== 'none') throw new Unsupported('pseudo image');
    if (p.position !== 'absolute') throw new Unsupported('in-flow pseudo');
    var bw = [px(p.borderTopWidth), px(p.borderRightWidth), px(p.borderBottomWidth), px(p.borderLeftWidth)];
    var w = px(p.width) + bw[1] + bw[3] + px(p.paddingLeft) + px(p.paddingRight), h = px(p.height) + bw[0] + bw[2] + px(p.paddingTop) + px(p.paddingBottom);
    if (p.boxSizing === 'border-box') { w = px(p.width); h = px(p.height); }
    var pl = r.left + px(cs.borderLeftWidth), pt = r.top + px(cs.borderTopWidth), pr = r.right - px(cs.borderRightWidth), pb = r.bottom - px(cs.borderBottomWidth);
    var x = p.left !== 'auto' ? pl + px(p.left) + px(p.marginLeft) : pr - px(p.right) - px(p.marginRight) - w;
    var y = p.top !== 'auto' ? pt + px(p.top) + px(p.marginTop) : pb - px(p.bottom) - px(p.marginBottom) - h;
    var m = /matrix\(([^)]+)\)/.exec(p.transform || '');
    if (m) { var t = m[1].split(',').map(parseFloat); if (Math.abs(t[0] - 1) > 1e-6 || Math.abs(t[3] - 1) > 1e-6 || t[1] || t[2]) throw new Unsupported('pseudo transform'); x += t[4]; y += t[5]; }
    else if (p.transform && p.transform !== 'none') throw new Unsupported('pseudo transform');
    boxOps(ops, ext, p, x, y, w, h, a * px(p.opacity == null ? 1 : p.opacity) || a, dpr);
  }
  function textOps(ops, ext, node, cs, a) {
    var re = /\S+/g, m, tt = cs.textTransform;
    var font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, color = cs.color, ls = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    while ((m = re.exec(node.data))) {
      var rg = document.createRange(); rg.setStart(node, m.index); rg.setEnd(node, m.index + m[0].length);
      var rects = rg.getClientRects(); if (!rects.length) continue;
      var rc = rects[0], word = m[0];
      if (tt === 'uppercase') word = word.toUpperCase(); else if (tt === 'lowercase') word = word.toLowerCase();
      else if (tt === 'capitalize') word = word.charAt(0).toUpperCase() + word.slice(1);
      if (!rc.width) continue;
      grow(ext, rc.left - 1, rc.top - 1, rc.right + 1, rc.bottom + 1);
      (function (rc, word) {
        ops.push(function (c) {
          c.globalAlpha = a; c.font = font; c.fillStyle = color; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
          try { c.letterSpacing = ls; } catch (e) { }
          var mm = c.measureText(word), asc = mm.fontBoundingBoxAscent, desc = mm.fontBoundingBoxDescent;
          if (!(asc > 0)) { asc = px(cs.fontSize) * 0.8; desc = px(cs.fontSize) * 0.2; }
          c.fillText(word, rc.left, rc.top + (rc.height - (asc + desc)) / 2 + asc);
        });
      })(rc, word);
    }
  }
  function imgOps(ops, ext, el, cs, r, a) {
    if (!el.complete || !el.naturalWidth) throw new Pending();
    var x = r.left + px(cs.borderLeftWidth) + px(cs.paddingLeft), y = r.top + px(cs.borderTopWidth) + px(cs.paddingTop);
    var w = r.width - px(cs.borderLeftWidth) - px(cs.borderRightWidth) - px(cs.paddingLeft) - px(cs.paddingRight);
    var h = r.height - px(cs.borderTopWidth) - px(cs.borderBottomWidth) - px(cs.paddingTop) - px(cs.paddingBottom);
    var iw = el.naturalWidth, ih = el.naturalHeight, dx = x, dy = y, dw = w, dh = h;
    if (cs.objectFit === 'contain' || cs.objectFit === 'scale-down') {
      var s = Math.min(w / iw, h / ih); if (cs.objectFit === 'scale-down') s = Math.min(1, s);
      dw = iw * s; dh = ih * s; dx = x + (w - dw) / 2; dy = y + (h - dh) / 2;
    } else if (cs.objectFit === 'cover') throw new Unsupported('object-fit cover');
    grow(ext, x, y, x + w, y + h);
    ops.push(function (c) { c.globalAlpha = a; c.drawImage(el, dx, dy, dw, dh); });
  }
  function walk(ops, ext, el, alpha, dpr, imgs) {
    var cs = getComputedStyle(el);
    if (cs.display === 'none') return;
    var a = alpha * (cs.opacity === '' ? 1 : parseFloat(cs.opacity));
    if (!(a > 0.004)) return;
    var tag = el.tagName.toUpperCase();
    if (tag === 'SVG' || tag === 'CANVAS' || tag === 'VIDEO' || tag === 'IFRAME' || tag === 'PICTURE' || tag === 'OBJECT') throw new Unsupported(tag);
    if (cs.backgroundImage && cs.backgroundImage !== 'none') throw new Unsupported('background image');
    var r = el.getBoundingClientRect(), shown = cs.visibility === 'visible';
    if (shown) {
      boxOps(ops, ext, cs, r.left, r.top, r.width, r.height, a, dpr);
      pseudo(ops, ext, el, '::before', r, cs, a, dpr);
      if (tag === 'IMG') { imgs.push(el); imgOps(ops, ext, el, cs, r, a); }
    }
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) { if (shown && /\S/.test(n.data)) textOps(ops, ext, n, cs, a); }
      else if (n.nodeType === 1) walk(ops, ext, n, a, dpr, imgs);
    }
    if (shown) pseudo(ops, ext, el, '::after', r, cs, a, dpr);
  }
  /** A picture of el with the anchor point (viewport px) inside it: {png (base64), w, h, u, v} or a thrown reason. */
  function raster(el, anchor, dpr) {
    var ops = [], ext = { l: anchor.x, t: anchor.y, r: anchor.x + 1, b: anchor.y + 1 }, imgs = [];
    try { walk(ops, ext, el, 1, dpr, imgs); }
    catch (e) { if (e instanceof Pending) imgs.forEach(function (im) { if (!im.complete) im.addEventListener('load', schedule, { once: true }); }); throw e; }
    return paint(ops, ext, anchor, dpr);
  }
  function paint(ops, ext, anchor, dpr) {
    var l = Math.floor(ext.l - 1), t = Math.floor(ext.t - 1), r = Math.ceil(ext.r + 1), b = Math.ceil(ext.b + 1);
    var W = Math.max(1, Math.ceil((r - l) * dpr)), H = Math.max(1, Math.ceil((b - t) * dpr));
    if (W > 2048 || H > 2048) throw new Unsupported('too big');
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var c = cv.getContext('2d'); c.scale(dpr, dpr); c.translate(-l, -t);
    ops.forEach(function (op) { c.save(); op(c); c.restore(); });
    var url;
    try { url = cv.toDataURL('image/png'); } catch (e) { throw new Unsupported('tainted'); }
    return { png: url.slice(url.indexOf(',') + 1), u: (anchor.x - l) * dpr / W, v: (anchor.y - t) * dpr / H };
  }
  // A Leaflet circle marker (a dot drawn by the page's canvas or SVG): radius in px, stroke on the edge.
  function rasterDot(st, dpr) {
    var R = st.r, hw = st.sc ? st.sw / 2 : 0, ext = { l: -R - hw, t: -R - hw, r: R + hw, b: R + hw }, ops = [];
    ops.push(function (c) {
      c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2);
      if (st.fill) { c.globalAlpha = st.fo; c.fillStyle = st.fill; c.fill(); }
      if (st.sc) { c.globalAlpha = st.so; c.strokeStyle = st.sc; c.lineWidth = st.sw; c.stroke(); }
    });
    return paint(ops, ext, { x: 0, y: 0 }, dpr);
  }

  // ---------- reading Leaflet layers ----------
  function paneZ(name) {
    var p = name && M.map.getPane(name); if (!p) return 0;
    var z = parseFloat(getComputedStyle(p).zIndex); return isFinite(z) ? z : 0;
  }
  function pathStyle(l) {
    var o = l.options, el = l._path, s;
    if (el && el.ownerSVGElement !== undefined && el.isConnected) {
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility !== 'visible') return null;
      var op = parseFloat(cs.opacity); if (!isFinite(op)) op = 1;
      s = { stroke: cs.stroke, so: parseFloat(cs.strokeOpacity) * op, sw: px(cs.strokeWidth), fill: cs.fill, fo: parseFloat(cs.fillOpacity) * op,
        dash: cs.strokeDasharray && cs.strokeDasharray !== 'none' ? cs.strokeDasharray.split(/[\s,]+/).map(px).filter(function (v) { return v > 0; }) : null };
      if (s.stroke === 'none') s.stroke = null; if (s.fill === 'none') s.fill = null;
    } else {
      var pane = M.map.getPane(o.pane || (l._renderer && l._renderer.options.pane) || 'overlayPane');
      if (pane && getComputedStyle(pane).visibility !== 'visible') return null;
      s = { stroke: o.stroke === false ? null : o.color, so: o.opacity == null ? 1 : o.opacity, sw: o.weight == null ? 3 : o.weight,
        fill: o.fill ? (o.fillColor || o.color) : null, fo: o.fillOpacity == null ? 0.2 : o.fillOpacity,
        dash: o.dashArray ? String(o.dashArray).split(/[\s,]+/).map(px).filter(function (v) { return v > 0; }) : null };
    }
    return s;
  }
  function flat(ll) { var out = []; ll.forEach(function (p) { out.push(+p.lat.toFixed(7), +p.lng.toFixed(7)); }); return out; }
  function pathItem(l, id) {
    var st = pathStyle(l); if (!st) return { hidden: true };
    var pz = paneZ(l.options.pane || 'overlayPane');
    if (l instanceof L.Circle) {
      var c = l.getLatLng();
      return { item: { t: 'c', a: c.lat, o: c.lng, r: l.getRadius(), c: st.stroke ? argb(st.stroke, st.so) : 0, w: st.stroke ? st.sw : 0, f: st.fill ? argb(st.fill, st.fo) : 0 }, pz: pz, shape: true };
    }
    if (l instanceof L.CircleMarker) {
      if (!(l.getRadius() > 0)) return { hidden: true };   // the page's placeholder dots (radius 0)
      var p = l.getLatLng(), dot = { r: l.getRadius(), sc: st.stroke && st.sw > 0 ? st.stroke : null, sw: st.sw, so: st.so, fill: st.fill, fo: st.fo };
      var key = 'dot|' + [dot.r, dot.sc, dot.sw, dot.so, dot.fill, dot.fo].join('|');
      return { item: { t: 'm', a: p.lat, o: p.lng, k: key }, pz: pz, key: key, make: function (dpr) { return rasterDot(dot, dpr); } };
    }
    if (l instanceof L.Polyline) {
      var ll = l.getLatLngs(), poly = l instanceof L.Polygon, parts;
      if (poly) {
        // a polygon's latlngs: one ring, a ring with holes, or several polygons
        if (L.LineUtil.isFlat(ll)) parts = [[flat(ll)]];
        else if (L.LineUtil.isFlat(ll[0])) parts = [ll.map(flat)];
        else parts = ll.map(function (pg) { return pg.map(flat); });
        parts = parts.filter(function (pg) { return pg[0] && pg[0].length >= 6; });
      } else {
        parts = (L.LineUtil.isFlat(ll) ? [flat(ll)] : ll.map(flat)).filter(function (x) { return x.length >= 4; });
      }
      if (!parts.length) return { hidden: true };
      return { item: { t: poly ? 'g' : 'l', p: parts, c: st.stroke ? argb(st.stroke, st.so) : 0, w: st.stroke ? st.sw : 0, f: poly && st.fill ? argb(st.fill, st.fo) : 0, d: st.dash && st.dash.length ? st.dash : 0 }, pz: pz, shape: true };
    }
    return null;
  }
  function domItem(l, el, ll, paneName) {
    if (!el || !el.isConnected || !ll) return { hidden: true };
    var cs = getComputedStyle(el);
    if (cs.display === 'none' || (cs.visibility !== 'visible' && !el.querySelector('*'))) return { hidden: true };
    if (cs.visibility !== 'visible') {   // hidden itself: shown only if some child overrides it
      var any = false; el.querySelectorAll('*').forEach(function (n) { if (!any && getComputedStyle(n).visibility === 'visible') any = true; });
      if (!any) return { hidden: true };
    }
    var mr = M.map.getContainer().getBoundingClientRect(), cp = M.map.latLngToContainerPoint(ll);
    var anchor = { x: mr.left + cp.x, y: mr.top + cp.y }, r = el.getBoundingClientRect();
    var ez = parseFloat(cs.zIndex); if (!isFinite(ez)) ez = 0;
    var cls = String(el.className.baseVal != null ? el.className.baseVal : el.className).replace(/\bgm-mirror\b/g, '').trim();
    var key = cls + '|' + el.innerHTML + '|' + Math.round(r.width) + 'x' + Math.round(r.height) + '|' + Math.round(anchor.x - r.left) + ',' + Math.round(anchor.y - r.top) + '|' + (document.documentElement.dataset.theme || '');
    return { item: { t: 'm', a: ll.lat, o: ll.lng, k: key }, pz: paneZ(paneName), ez: ez, key: key, el: el, cx: r.left + r.width / 2 - anchor.x, cy: r.top + r.height / 2 - anchor.y,
      make: function (dpr) { return raster(el, anchor, dpr); } };
  }

  // ---------- one pass: read every layer, send what changed ----------
  // 0.0.589: nothing is redrawn or sent while the map moves (drag, pinch, fling, zoom animation). Google's map keeps
  // what it has, glued to the map; a pinch used to resend every station dot at each new size every frame (~1 MB a
  // second through the bridge), which held the phone to 20-30 frames a second.
  function busy() {
    var now = performance.now(), map = M.map;
    return map._animatingZoom || (map._panAnim && map._panAnim._inProgress) || now - M.lastMove < 120 || (M.moving && now - M.lastMove < 1500) || animating(map);
  }
  // 0.0.641: a bubble still gliding (labelanim.js slide, a translate the raster accepts; started before html.gmap-on,
  // e.g. by the second placement re-pointing it) sits away from its dot: a picture taken then keeps that offset, and the
  // glide's end changes nothing in the DOM, so no later pass fixed it (gmirror-ui on CI 0.0.589 / 0.0.599 / 0.0.640).
  // Wait while a finite animation in the map runs or is paused (later() retries every 150 ms); endless CSS animations
  // (a pulsing dot) don't count.
  function animating(map) {
    var c = map.getContainer();
    if (!c || typeof c.getAnimations !== 'function') return false;
    var list = c.getAnimations({ subtree: true });
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (a.playState !== 'running' && a.playState !== 'paused' && !a.pending) continue;
      var t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
      if (t && isFinite(t.endTime)) return true;
    }
    return false;
  }
  function pass() {
    M.raf = 0;
    var map = M.map;
    if (!map._loaded) return;
    if (busy()) { later(); return; }
    var dpr = root.devicePixelRatio || 1, t0 = performance.now(), more = false;
    var marks = [], shapes = [], seen = {}, seq = 0, unhide = [], hide = [], icons = {}, nIcons = 0, dotIds = {}, live = !!(root.GMap && root.GMap.live && root.GMap.live());
    map.eachLayer(function (l) {
      var id = String(L.stamp(l)), d = null, els = [];
      // The page rebuilds its station dots on every redraw (new layers each time): name a dot by where it is, so an
      // unchanged dot isn't deleted and added again natively after every pan.
      if (l instanceof L.CircleMarker && !(l instanceof L.Circle) && l._latlng) {
        var base = 'd' + l._latlng.lat.toFixed(6) + ',' + l._latlng.lng.toFixed(6) + '|' + (l.options.pane || '');
        dotIds[base] = (dotIds[base] || 0) + 1; id = base + '#' + dotIds[base];
      }
      try {
        if (l instanceof L.Path) { d = pathItem(l, id); if (d && l._renderer && l._renderer._container) els = [l._renderer._container]; }
        else if (l instanceof L.Tooltip) { d = domItem(l, l._container, l._latlng, l.options.pane || 'tooltipPane'); els = [l._container]; }
        else if (l instanceof L.Marker) { d = domItem(l, l._icon, l._latlng, l.options.pane || 'markerPane'); els = [l._icon, l._shadow]; }
      } catch (e) { d = null; }
      // 0.0.594: what Google's map animates: price bubbles ("l": pop out of the dot, glide around it, sway, shrink back
      // in; c = the bubble's center from its dot in CSS px) and station dots ("d": pop and shrink)
      if (d && d.item) {
        if (l instanceof L.Tooltip) { d.item.an = 'l'; d.item.c = [Math.round(d.cx), Math.round(d.cy)]; }
        else if (l instanceof L.CircleMarker && !(l instanceof L.Circle) && l.options.pane === 'tdots') d.item.an = 'd';
      }
      if (!d) { if (!(l instanceof L.GridLayer)) els.forEach(function (e) { if (e) unhide.push(e); }); return; }
      if (d.hidden) return;
      d.id = id; d.seq = seq++; d.els = els;
      // 0.0.599: while Google's map is still moving under a finger, a dot keeps the picture it has (a pinch would resize
      // every dot each update); it gets its new size when the gesture ends
      if (live && d.key && d.item && d.item.an === 'd' && M.sent[id] && JSON.parse(M.sent[id]).k !== d.key) { seen[id] = 1; d.keep = true; marks.push(d); els.forEach(function (e) { if (e) hide.push(e); }); return; }
      if (d.key) {
        if (M.bad[d.key]) { els.forEach(function (e) { if (e) unhide.push(e); }); return; }
        if (!M.icons[d.key] && !icons[d.key]) {
          if (performance.now() - t0 > BUDGET_MS) {
            more = true;
            if (M.sent[id]) { seen[id] = 1; d.keep = true; marks.push(d); }   // keep its last picture a frame longer
            else els.forEach(function (e) { if (e) unhide.push(e); });
            return;
          }
          try { var pic = d.make(dpr); icons[d.key] = pic; nIcons++; }
          catch (e) {
            if (!(e instanceof Pending)) M.bad[d.key] = (e && e.why) || String(e);
            els.forEach(function (x) { if (x) unhide.push(x); });
            if (M.sent[id]) { /* left in the page: the native copy goes */ }
            return;
          }
        }
        var ic = icons[d.key] || M.icons[d.key];
        d.item.u = +ic.u.toFixed(4); d.item.v = +ic.v.toFixed(4);
        marks.push(d);
      } else shapes.push(d);
      seen[id] = 1;
      els.forEach(function (e) { if (e) hide.push(e); });
    });
    // Google draws by zIndex alone: give each a rank in the page's own stacking order (pane, then CSS z, then age).
    function rank(list) {
      list.sort(function (a, b) { return (a.pz - b.pz) || ((a.ez || 0) - (b.ez || 0)) || (a.seq - b.seq); });
      list.forEach(function (d, i) { d.item.z = i; });
    }
    rank(marks); rank(shapes);
    var set = [], del = [], use = {};
    marks.concat(shapes).forEach(function (d) {
      if (d.key) use[d.key] = 1;
      if (d.keep) { use[JSON.parse(M.sent[d.id]).k] = 1; return; }
      d.item.i = d.id;
      var sig = JSON.stringify(d.item);
      if (M.sent[d.id] !== sig) { set.push(d.item); M.sent[d.id] = sig; }
    });
    Object.keys(M.sent).forEach(function (id) { if (!seen[id]) { del.push(id); delete M.sent[id]; } });
    var newIcons = {}, drop = [];
    Object.keys(icons).forEach(function (k) { if (use[k]) { M.icons[k] = { u: icons[k].u, v: icons[k].v }; newIcons[k] = icons[k].png; } });
    Object.keys(M.icons).forEach(function (k) { if (!use[k]) { drop.push(k); delete M.icons[k]; } });
    var msg = {};
    if (M.reset) { msg.reset = true; M.reset = false; }
    if (Object.keys(newIcons).length) msg.icons = newIcons;
    if (set.length) msg.set = set;
    if (del.length) msg.del = del;
    if (drop.length) msg.drop = drop;
    if (Object.keys(msg).length) {
      try { M.N.gmapOverlay(JSON.stringify(msg)); M.stats.sends++; M.stats.last = { set: set.length, del: del.length, icons: nIcons, drop: drop.length }; }
      catch (e) { stop('send failed: ' + e); return; }
    }
    // shown natively now: hide the page's copies two frames later (after the native map drew them); stop hiding at once
    unhide.forEach(function (e) { if (hide.indexOf(e) < 0 && e.classList.contains('gm-mirror')) e.classList.remove('gm-mirror'); });
    var todo = hide.filter(function (e) { return !e.classList.contains('gm-mirror'); });
    if (todo.length) raf2(function () { todo.forEach(function (e) { if (M && e.isConnected) e.classList.add('gm-mirror'); }); });
    M.stats.passes++; M.stats.ms = Math.round(performance.now() - t0);
    if (more) schedule();
  }
  function raf2(f) { (root.requestAnimationFrame || setTimeout)(function () { (root.requestAnimationFrame || setTimeout)(f); }); }
  function later() {
    if (M && !M.deferT) M.deferT = setTimeout(function () { if (M) { M.deferT = 0; schedule(); } }, 150);
  }
  function schedule() {
    if (!M || M.raf || M.deferT) return;
    if (busy()) { later(); return; }
    M.raf = (root.requestAnimationFrame || setTimeout)(function () { if (!M) return; try { pass(); } catch (e) { stop('pass failed: ' + (e && e.stack || e)); } });
  }
  function stop(why) {
    if (!M) return;
    try { if (root.FLog) root.FLog.warn('map', 'Native map labels stopped; the page draws them again', { why: String(why).slice(0, 400) }); } catch (e) { }
    try { M.N.gmapOverlay(JSON.stringify({ reset: true })); } catch (e) { }
    document.querySelectorAll('.gm-mirror').forEach(function (e) { e.classList.remove('gm-mirror'); });
    if (M.mo) M.mo.disconnect();
    clearTimeout(M.deferT);
    M = null;
  }

  // ---------- hooks: everything that can change what the map shows ----------
  var patched = false;
  function patch() {
    if (patched) return; patched = true;
    function wrap(proto, names) {
      names.forEach(function (n) {
        var f = proto && proto[n]; if (typeof f !== 'function') return;
        proto[n] = function () { var r = f.apply(this, arguments); if (M && this._map === M.map) schedule(); return r; };
      });
    }
    wrap(L.Path.prototype, ['setStyle', 'redraw', 'bringToFront', 'bringToBack']);
    wrap(L.Polyline.prototype, ['setLatLngs', 'addLatLng']);
    wrap(L.CircleMarker.prototype, ['setLatLng', 'setRadius']);
    wrap(L.Circle.prototype, ['setRadius']);
    wrap(L.Marker.prototype, ['setLatLng', 'setIcon', 'setZIndexOffset', 'setOpacity']);
    wrap(L.Tooltip.prototype, ['setContent', 'setLatLng']);
  }
  function quiet(t) {   // mutations every drag frame: the map pane's transform, tiles
    var c = t && t.classList;
    return !!c && (c.contains('leaflet-map-pane') || c.contains('leaflet-tile') || c.contains('leaflet-tile-container') || c.contains('leaflet-proxy') || c.contains('leaflet-layer') || c.contains('leaflet-zoom-animated') && t.tagName === 'DIV' && c.contains('leaflet-pane'));
  }
  function start(map, N) {
    if (!root.L || !N || typeof N.gmapOverlay !== 'function') return false;
    if (M && M.map === map) { schedule(); return true; }
    if (M) stop('restart');
    M = { map: map, N: N, sent: {}, icons: {}, bad: {}, raf: 0, deferT: 0, moving: false, lastMove: -1e9, reset: true, stats: { passes: 0, sends: 0, ms: 0, last: null } };
    // 0.0.599: a move from GMap.follow (Google's map moved first) isn't one to wait out: Google already shows it
    var mine = function () { return !(root.GMap && root.GMap.following && root.GMap.following()); };
    map.on('movestart zoomstart', function () { if (M && M.map === map && mine()) { M.moving = true; M.lastMove = performance.now(); } });
    map.on('move zoom', function () { if (M && M.map === map && mine()) M.lastMove = performance.now(); });
    map.on('moveend', function () { if (M && M.map === map) M.moving = false; });
    patch();
    map.on('layeradd layerremove zoomend moveend viewreset resize', schedule);
    if (root.MutationObserver) {
      M.mo = new MutationObserver(function (recs) { for (var i = 0; i < recs.length; i++) if (!quiet(recs[i].target)) { schedule(); return; } });
      M.mo.observe(map.getContainer(), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'src'] });
      M.mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      M.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
    }
    schedule();
    return true;
  }
  root.GMirror = { start: start, refresh: schedule, active: function () { return !!M; }, stats: function () { return M && M.stats; },
    _pass: function () { if (M) pass(); }, _stop: stop, _argb: argb, _raster: raster, _bad: function () { return M && M.bad; } };
})(typeof window !== 'undefined' ? window : globalThis);
