/* Road closures as the states publish them: where each state's list is, how to read it, and one shape for all of them.
 * Pure apart from io.get. What is done with a closure is in roadclosures.js. Sources, terms, doubts: docs/ROAD_UPDATES.md.
 *
 * An event: {id, src, kind: 'closed' | 'limit' | 'chains', type: 'work' | 'incident' | 'weather' | 'season', roads: [names], dir: 'N' 'S' 'E' 'W'
 *   'both' or '', geo: 'line' | 'ends' | 'point', pts: [[lat, lng]], start, end, updated (ms or null), began (someone on the road
 *   said so), startSure, part (only some hours of the time given), side (a ramp, rest area …: not the road itself), doubt (its words
 *   sound like an open road), limits, text}
 */
(function (root) {
  'use strict';
  var FRESH_MS = 10 * 60000, FAILED_MS = 3 * 60000, WAIT_MS = 9000, ATONCE = 6, HOUR = 3600000;
  var ARC = 'https://services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/', ARC2 = 'https://services2.arcgis.com/', ALL = '/FeatureServer/0/query?outFields=*&outSR=4326&f=json&where=';
  function cal(n) { return 'https://cwwp2.dot.ca.gov/data/d' + n + '/'; }
  function two(n) { return (n < 10 ? '0' : '') + n; }

  /* says: false = a list that never says "closed" (only "unknown"), so its silence means nothing; those aren't read.
   * extra: read as well, but the state doesn't count as checked for it. box: only when the route comes through [S, W, N, E].
   * send: the request header a key goes in. off: why it isn't used until the owner says so. */
  var SOURCES = [
    { id: 'wi', st: ['WI'], as: 'wzdx', url: 'https://511wi.gov/api/wzdx' },
    { id: 'ks', st: ['KS'], as: 'wzdx', url: 'https://kscars.kandrive.gov/carsapi_v1/api/wzdx' },
    { id: 'ms', st: ['MS'], as: 'wzdx', url: 'https://api.mdottraffic.com/prod/v3/data/wzdx' },
    { id: 'mn', st: ['MN'], as: 'wzdx', url: 'https://mn.carsprogram.org/carsapi_v1/api/wzdx' },
    { id: 'mo', st: ['MO'], as: 'wzdx', url: 'https://traveler.modot.org/timconfig/feed/desktop/mo_wzdx.json' },
    { id: 'sd', st: ['SD'], as: 'wzdx', url: 'https://sd.cdn.iteris-atis.com/wzdx/sd_wzdx_v1.geojson' },
    { id: 'id', st: ['ID'], as: 'wzdx', url: 'https://511.idaho.gov/api/wzdx' },
    { id: 'ne3', st: ['NH', 'VT', 'ME'], as: 'wzdx', url: 'https://api.dx.ne-compass.com/wzdx-latest/' },
    // the address, with this value in it, is the one the federal list gives to everyone
    { id: 'ok', st: ['OK'], as: 'wzdx', url: 'https://oktraffic.org/api/Geojsons/workzones?&access_token=feOPynfHRJ5sdx8tf3IN5yOsGz89TAUuzHsN3V0jo1Fg41LcpoLhIRltaTPmDngD' },
    { id: 'fl', st: ['FL'], as: 'wzdx', url: 'https://api.depot.fdot.gov/wzdx-latest' },
    { id: 'in', st: ['IN'], as: 'wzdx', url: 'https://in.carsprogram.org/carsapi_v1/api/wzdx' },
    { id: 'nd', st: ['ND'], as: 'wzdx', url: 'https://travelfiles.dot.nd.gov/geojson_nc/wzdx_geojson.json' },
    { id: 'md', st: ['MD'], as: 'wzdx', url: 'https://filter.ritis.org/wzdx_v4.1/mdot.geojson' },
    { id: 'nj', st: ['NJ'], as: 'wzdx', url: 'https://smartworkzones.njit.edu/nj/wzdx' },
    { id: 'ia', st: ['IA'], as: 'wzdx', url: 'https://iowa-atms.cloud-q-free.com/api/rest/dataprism/wzdx/wzdxfeed' },
    { id: 'ia2', st: ['IA'], as: 'iowa', url: ARC + "511_IA_Event_Lines_View" + ALL + "STYLE%3D'closure'" },
    { id: 'ne', st: ['NE'], as: 'iowa', url: ARC + 'CARS511_NE_Events_View' + ALL + '1%3D1' },
    { id: 'winter', st: ['IL', 'KS', 'MN', 'MO', 'NE', 'ND', 'SD', 'WI'], as: 'winter', extra: true, url: ARC + 'Midwest_Winter_Road_Conditions_View' + ALL + "HEADLINE%20LIKE%20'%25losed%25'" },
    { id: 'ky', st: ['KY'], as: 'kentucky', url: ARC2 + 'CcI36Pduqd0OR4W9/arcgis/rest/services/KYTC_Road_Closures' + ALL + '1%3D1' },
    { id: 'il', st: ['IL'], as: 'illinois', url: ARC2 + 'aIrBD8yn1TDTEXoz/arcgis/rest/services/ClosureIncidentExtents' + ALL + '1%3D1' }
  ];
  [[1, 38.7, -124.5, 42.1, -122.3], [2, 39.7, -123.8, 42.1, -119.9], [3, 38, -122.6, 40.3, -119.8], [4, 36.8, -123.7, 38.9, -121.1], [5, 34.3, -122.4, 37.3, -119.3], [6, 34.7, -121, 37.6, -117.5], [7, 33.6, -119.6, 34.9, -117.6], [8, 33.4, -117.95, 35.9, -114], [9, 34.8, -119.8, 38.8, -115.6], [10, 36.7, -121.7, 39, -119], [11, 32.4, -117.7, 33.6, -114.3], [12, 33.3, -118.2, 34, -117.4]].forEach(function (d) {
    SOURCES.push({ id: 'ca' + d[0], st: ['CA'], as: 'caltrans', box: d.slice(1), url: cal(d[0]) + 'lcs/lcsStatusD' + two(d[0]) + '.json' });
    if ([4, 5, 12].indexOf(d[0]) < 0) SOURCES.push({ id: 'cc' + d[0], st: ['CA'], as: 'chains', extra: true, box: d.slice(1), url: cal(d[0]) + 'cc/ccStatusD' + two(d[0]) + '.json' });
  });
  /* With a free key. The keys are on the owner's Umbrel and the phone's own copy, never here: @KEY@ is filled in by the app's Java side
   * (@BASIC@: user name and password). key: the name it has there. None of these has been read with a real key: the address and the way the
   * key goes along are the federal list's, the state's own pages or the server's refusal (docs/ROAD_UPDATES.md).
   * backup: used only when that other list wasn't read, for a key that opens just the work zones. guess: nobody has seen this list's
   * shape, only read about it, so what it says warns and never moves a route. */
  var KEYED = [
    { id: 'tx', st: ['TX'], as: 'texas', key: 'txdot', url: 'https://api.drivetexas.org/api/conditions.geojson?key=@KEY@' },
    { id: 'tx2', st: ['TX'], as: 'wzdx', key: 'txdot', backup: 'tx', url: 'https://api.drivetexas.org/api/conditions.wzdx.geojson?key=@KEY@' },
    { id: 'wy', st: ['WY'], as: 'wzdx', key: 'wydot', url: 'https://sdx-service.trihydro.com/api/wz/cwz-feed?postalAbbreviation=wy', send: 'Authorization: Bearer @KEY@' },
    { id: 'oh', st: ['OH'], as: 'wzdx', key: 'ohgo', url: 'https://publicapi.ohgo.com/api/work-zones/wzdx/4.2?api-key=@KEY@' },
    { id: 'oh2', st: ['OH'], as: 'ohgo', key: 'ohgo', url: 'https://publicapi.ohgo.com/api/v1/incidents?page-all=true&api-key=@KEY@' },
    { id: 'co', st: ['CO'], as: 'wzdx', key: 'cotrip', url: 'https://data.cotrip.org/api/v1/cwz?apiKey=@KEY@' },
    { id: 'co2', st: ['CO'], as: 'cotrip', key: 'cotrip', extra: true, guess: true, url: 'https://data.cotrip.org/api/v1/incidents?apiKey=@KEY@' },
    { id: 'nc', st: ['NC'], as: 'castle', key: 'ncdot', url: 'https://www.drivenc.gov/api/v2/get/event?format=json&key=@KEY@' },
    { id: 'nc2', st: ['NC'], as: 'wzdx', key: 'ncdot', backup: 'nc', url: 'https://www.drivenc.gov/api/wzdx?key=@KEY@' },
    { id: 'va', st: ['VA'], as: 'wzdx', key: 'vdot', url: 'https://data.511-atis-ttrip-prod.iteriscloud.com/smarterRoads/workzone/workZoneJSON/current/workZone.json?token=@KEY@' },
    { id: 'il3', st: ['IL'], as: 'wzdx', key: 'idot', extra: true, url: 'https://wzad-idot.illinois.gov/cwz/01.00?api_key=@KEY@' },
    { id: 'ny', st: ['NY'], as: 'wzdx', key: 'nysdot', url: 'https://nysdot.carsprogram.org/carsapi_v1/api/wzdx', send: 'Authorization: Basic @BASIC@' },
    { id: 'or', st: ['OR'], as: 'wzdx', key: 'odot-or', url: 'https://api.odot.state.or.us/WZDx/v4.0/Workzones', send: 'Ocp-Apim-Subscription-Key: @KEY@' },
    { id: 'mi', st: ['MI'], as: 'wzdx', key: 'mdot', url: 'https://mdotridedata.state.mi.us/api/v1/organization/michigan_department_of_transportation/dataset/work_zone_information/query?limit=200&_format=json', send: 'api_key: @KEY@' },
    { id: 'pa', st: ['PA'], as: 'wzdx', key: 'paturnpike', extra: true, url: 'https://atms.paturnpike.com/api/WZDxWorkZoneFeed?api_key=@KEY@' },
    { id: 'il4', st: ['IL'], as: 'wzdx', key: 'iltollway', extra: true, url: 'https://tims2go.tollway.state.il.us/wzdx/v4.2?api_key=@KEY@' },
    { id: 'ma', st: ['MA'], as: 'wzdx', key: 'massdot', url: 'https://api.massdot-swzm.com/api/v1/cwz/work-zone-feed', send: 'Authorization: Bearer @KEY@' },
    { id: 'bay', st: ['CA'], as: 'open511', key: 'mtc511', extra: true, box: [36.8, -123.6, 38.9, -121.2], url: 'https://api.511.org/traffic/events?format=json&api_key=@KEY@' },
    { id: 'nps', st: ['*'], as: 'wzdx', key: 'nps', extra: true, url: 'https://developer.nps.gov/api/v1/roadevents?limit=1000&api_key=@KEY@' },
    // the same software as North Carolina's, with a free key of their own
    { id: 'az', st: ['AZ'], as: 'castle', key: 'adot', url: 'https://az511.com/api/v2/get/event?format=json&key=@KEY@' },
    { id: 'ga', st: ['GA'], as: 'castle', key: 'gdot', url: 'https://511ga.org/api/v2/get/event?format=json&key=@KEY@' },
    { id: 'ut', st: ['UT'], as: 'castle', key: 'udot', url: 'https://www.udottraffic.utah.gov/api/v2/get/event?format=json&key=@KEY@' },
    { id: 'nv', st: ['NV'], as: 'castle', key: 'nvdot', url: 'https://www.nvroads.com/api/v2/get/event?format=json&key=@KEY@' }
  ];
  /* These work without a key, but the state gives no terms for them, or terms that don't fit. Not used until the owner decides:
   * delete `off` to use one. */
  var WAITING = [
    { id: 'ar', st: ['AR'], as: 'arkansas', off: 'terms', url: 'https://layers.idrivearkansas.com/closures.geojson' },
    { id: 'ga2', st: ['GA'], as: 'castle', off: 'terms', url: 'https://services1.arcgis.com/2iUE8l8JKrP2tygQ/arcgis/rest/services/GDOT_511_Events_Public_View' + ALL + '1%3D1' }
  ];

  // ---------- small helpers ----------
  function ms(v) { if (v == null || v === '') return null; if (typeof v === 'number') return v > 0 ? (v < 1e11 ? v * 1000 : v) : null; if (/^\d{9,10}$/.test(v)) return +v * 1000; var t = Date.parse(v); return Number.isFinite(t) ? t : null; }
  function dir(v) { var s = String(v == null ? '' : v).trim().toUpperCase(); if (/BOTH|ALL DIR|\/|^(NB|N|NORTH) ?(&|AND)|IN\/OUT/.test(s)) return 'both'; var m = /^(NORTH|SOUTH|EAST|WEST|[NSEW]B?$)/.exec(s); return m ? m[1][0] : ''; }
  /** "I-94 EB" -> E */
  function dirIn(name) { var m = /\b(NB|SB|EB|WB|NORTHBOUND|SOUTHBOUND|EASTBOUND|WESTBOUND)\b/.exec(String(name || '').toUpperCase()); return m ? m[1][0] : ''; }
  function pt(c) { return Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) && (c[0] || c[1]) && Math.abs(c[1]) <= 90 ? [c[1], c[0]] : null; }
  function line(cs) { return (cs || []).map(pt).filter(Boolean); }
  function same(a, b) { return Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4; }
  function shape(g) {
    if (!g) return []; var c = g.coordinates, out = [];
    if (g.type === 'LineString') out = [line(c)]; else if (g.type === 'MultiLineString') out = (c || []).map(line); else if (g.type === 'MultiPoint') { var p = line(c); return p.length > 1 && !same(p[0], p[p.length - 1]) ? [{ geo: 'ends', pts: [p[0], p[p.length - 1]] }] : p.length ? [{ geo: 'point', pts: [p[0]] }] : []; } else if (g.type === 'Point') { var q = pt(c); return q ? [{ geo: 'point', pts: [q] }] : []; }
    return out.filter(function (l) { return l.length; }).map(function (l) { return l.length > 1 ? { geo: 'line', pts: l } : { geo: 'point', pts: l }; });
  }
  function arc(g) { if (!g) return []; if (g.paths) return shape({ type: 'MultiLineString', coordinates: g.paths }); return shape({ type: 'Point', coordinates: [g.x, g.y] }); }
  function clean(s) { return String(s == null ? '' : s).replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e\u2060]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300); }
  // not the road itself
  var SIDE = /\bramps?\b|\b(on|off)[- ]?ramp|rest area|weigh station|welcome center|parking|shoulders? closed|closed shoulder|sidewalk|bike lane|\bRP [A-Z]|exit (\d+[A-Z]? )?(is )?closed|closed exit|travell?ing to\b/i;
  // only some of the hours between start and end
  var PART = /night(ly|time|s)?\b|\bdaily\b|overnight|intermittent|weekend|weekday|working hours|\bbetween \d+(:\d\d)? ?[ap]\.?m|\d ?[ap]\.?m\.? ?(-|to|until) ?\d+(:\d\d)? ?[ap]\.?m|up to \d+ ?(min|hour)|short[- ]term|periodic|as needed|temporar(y|ily) stop/i;
  var WEATHER = /snow|\bice\b|icy|winter|flood|water over|high water|avalanche|blizzard|wind|dust|season|slide|washout|wild ?fire|smoke/i;
  var SEASON = /season|winter closure|closed for the winter|permanent/i;
  // Kansas marks US 54 in Wichita as all lanes closed and says "Narrow Lanes": the words win
  var OPEN = /narrow|lanes? (is |are )?(closed|blocked)|(one|single|two|1|2)[- ]lane|lane (closure|shift|restriction)|no access to|traffic pattern|reduced to|flagg?er|pilot car/i, SHUT = /(road|bridge|highway|street|route|freeway|interstate|roadway)( is| will be)? closed|\bclosed (to|for)\b|all lanes|full(y)? clos|(^|[.:] ?)closed\b|road closure|both directions/i;
  function event(src, o) {
    var t = clean(o.text), long = o.start && o.end && o.end - o.start > 24 * HOUR || !o.end || !o.start;
    return Object.assign({ src: src.id, kind: 'closed', type: 'work', dir: '', began: false, startSure: false, limits: null, start: null, end: null, updated: null }, o, { text: t, roads: (o.roads || []).map(clean).filter(function (r) { return r && !/^0+$/.test(r); }), type: o.kind !== 'limit' && SEASON.test(t) ? 'season' : o.type || 'work', doubt: OPEN.test(t) && !SHUT.test(t), side: !!o.side || SIDE.test(t) || (o.roads || []).some(function (r) { return SIDE.test(r); }), part: !!o.part || long && PART.test(t) });
  }
  function each(list, f) { var out = []; (list || []).forEach(function (x) { try { var r = f(x); if (r) out = out.concat(r); } catch (e) { } }); return out; }      // one bad entry never costs the rest

  // ---------- sizes allowed through works ----------
  var UNIT = { width: { inches: 1, feet: 12, centimeters: 1 / 2.54, meters: 39.37 }, weight: { pounds: 1, tons: 2000, kilograms: 2.2046 } };
  function limit(kind, value, unit) {
    var v = Number(value), u = String(unit || '').toLowerCase(); if (!(v > 0)) return null; var W = kind === 'weight', k = (W ? UNIT.weight : UNIT.width)[u || (W ? 'pounds' : 'feet')]; if (!k) return null; v *= k;
    // "Width limit 335 ft" (Nebraska): a number nobody can have meant is no number
    return (W ? v >= 6000 && v <= 200000 : kind === 'width' ? v >= 72 && v <= 300 : kind === 'height' ? v >= 96 && v <= 216 : v >= 240 && v <= 1440) ? v : null;
  }
  var FIELD = { width: 'widthIn', height: 'heightIn', length: 'lengthIn', weight: 'weightLb' };
  function limits(p) {
    var out = {}, any = false; [].concat(p.restrictions || []).forEach(function (r) {
      if (!r) return; var m = /^(?:reduced|max(?:imum)?)-(width|height|length|weight)$/.exec(r.type || '') || r.type === 'gross-weight-limit' && [0, 'weight']; if (!m) return;
      var v = limit(m[1], r.value, r.unit), f = FIELD[m[1]]; if (v && (!out[f] || v < out[f])) { out[f] = v; any = true; }
    }); return any ? out : null;
  }

  // ---------- one reader for each kind of list ----------
  var READ = {
    /** The national work zone format, 3.1 to 4.2, and its successor CWZ 1.0. */
    wzdx: function (j, src) {
      if (!j || !Array.isArray(j.features)) throw Error('not a work zone list');
      var info = j.road_event_feed_info || j.feed_info || {}, at = [info.update_date].concat((info.data_sources || []).map(function (d) { return d && d.update_date; })).map(ms).filter(Boolean), say = 0;
      var events = each(j.features, function (f) {
        var p = f.properties || {}, c = p.core_details || p, shut = p.vehicle_impact === 'all-lanes-closed', lim = limits(p); if (p.vehicle_impact && p.vehicle_impact !== 'unknown') say++;
        if (/^(detour|completed|cancelled)$/.test(c.event_type || '') || /^(completed|cancelled)$/.test(p.event_status || '') || !shut && !lim) return null;
        var roads = c.road_names || [c.road_name], text = [/\d{4,}/.test(c.name || '') ? '' : c.name, c.description].filter(Boolean).join('. '), local = [].concat(p.restrictions || []).some(function (r) { return r && r.type === 'local-access-only'; });
        return shape(f.geometry).map(function (g, i) {
          return event(src, { id: src.id + ':' + (f.id || p.road_event_id || c.road_event_id || '') + (i ? '/' + i : ''), kind: shut ? 'closed' : 'limit', type: WEATHER.test(text) ? 'weather' : 'work', roads: roads, dir: dir(c.direction) || dirIn(roads[0]), geo: g.geo, pts: g.pts, start: ms(p.start_date), end: ms(p.end_date), updated: ms(c.update_date), startSure: p.is_start_date_verified === true || p.start_date_accuracy === 'verified', limits: lim, text: text + (local ? ' Local access only.' : '') });
        });
      });
      return { at: at.length ? Math.max.apply(null, at) : null, events: events, silent: j.features.length > 20 && !say };
    },
    /** Iowa DOT's own 511 layers, and the Nebraska ones it shares. */
    iowa: function (j, src) {
      var at = null, day = function (d, t) { var m = /^(\d{4})(\d\d)(\d\d)$/.exec(d || ''); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], 6 + +(t || '').slice(0, 2), +(t || '').slice(2, 4)) : null; };      // no zone is given: Central time
      var events = each(features(j), function (f) {
        var a = f.attributes, w = String(a.phrase || a.headline || ''); if (a.EditDate > at) at = a.EditDate;
        if (!/\bclosed\b|closure/i.test(w) || SIDE.test(w) || /lanes? closed|lane closure/i.test(w)) return null;
        var text = [a.headline, a.message || a.msg0, a.descriptions || a.Desc0].filter(Boolean).join('. '), out = a.short_direction || a.direction;
        return arc(f.geometry).map(function (g, i) { return event(src, { id: src.id + ':' + (a.ID || a.OBJECTID) + (out || '') + (i ? '/' + i : ''), type: /crash|incident|accident|debris/i.test(w + a.cause) ? 'incident' : WEATHER.test(w + ' ' + a.cause) ? 'weather' : 'work', roads: [a.Route], dir: dir(out) || dirIn(a.Route), geo: g.geo, pts: g.pts, start: a.IssueDT || day(a.IssueDate, a.IssueTime), end: a.ExpireDT || day(a.ExpireDate, a.ExpireTime), updated: a.UpdateDT || day(a.IssueDate, a.IssueTime), startSure: false, text: text }); });
      }); return { at: at, events: events };
    },
    /** Iowa DOT's winter road conditions for its neighbours: only what is closed was asked for. */
    winter: function (j, src) {
      return { at: null, events: each(features(j), function (f) { var a = f.attributes; if (!/CURRENT/.test(a.STATUS || '')) return null; return arc(f.geometry).map(function (g, i) { return event(src, { id: src.id + ':' + a.REPORT_ID + (i ? '/' + i : ''), type: 'weather', roads: [a.ROUTE_NAME], dir: dirIn(a.ROUTE_NAME) || 'both', geo: g.geo, pts: g.pts, start: ms(a.REPORT_CREATED), updated: ms(a.FMEDATA_READ) || ms(a.REPORT_UPDATED), text: a.SEGMENT_NAME + ': ' + a.HEADLINE }); }); }) };
    },
    kentucky: function (j, src) {
      return { at: null, events: each(features(j), function (f) { var a = {}; Object.keys(f.attributes).forEach(function (k) { a[k.toLowerCase()] = f.attributes[k]; }); return arc(f.geometry).map(function (g, i) { var t = [a.closure_type, a.type, a.subtype, a.description].filter(Boolean).join('. '); return event(src, { id: src.id + ':' + (a.id || a.objectid) + (i ? '/' + i : ''), type: WEATHER.test(t) ? 'weather' : /construct|work/i.test(t) ? 'work' : 'incident', roads: [a.street], dir: dir(a.direction), geo: g.geo, pts: g.pts, start: ms(a.starttime), end: ms(a.endtime), updated: ms(a.updatetime) || ms(a.editdate), text: t }); }); }) };
    },
    illinois: function (j, src) {
      return { at: null, events: each(features(j), function (f) { var a = f.attributes, t = [a.ConstructionType, a.Location, a.SuggestionToMotorist].filter(Boolean).join('. '); if (!/closed/i.test(a.ConstructionType || '')) return null; return arc(f.geometry).map(function (g, i) { return event(src, { id: src.id + ':' + a.OBJECTID + (i ? '/' + i : ''), roads: [a.Route1, a.Route2, a.Route3, a.Route4], dir: dir(a.Route1Direction), geo: g.geo, pts: g.pts, start: ms(a.StartDate), end: ms(a.EndDate), side: /ramp/i.test(a.ConstructionType), text: t }); }); }) };
    },
    /** California's lane closure system. 1097: the crew said it has begun; 1098: it is over; 1022: called off. */
    caltrans: function (j, src) {
      if (!j || !Array.isArray(j.data)) throw Error('not a closure list'); var at = null, yes = function (x, k) { return !!x && x['is' + k] === 'true'; };
      return { events: each(j.data, function (r) {
        var l = r.lcs, c = l.closure, t = +l.recordTimestamp.recordEpoch * 1000; if (t > at) at = t; if (!/^(Full)$/i.test(c.typeOfClosure) || !/^(Mainline|Conventional Hwy|Toll Bridge|Expressway)$/i.test(c.facility) || yes(c.code1098, 'Code1098') || yes(c.code1022, 'Code1022')) return null;
        var b = l.location.begin, e = l.location.end, g = shape({ type: 'MultiPoint', coordinates: [[+b.beginLongitude, +b.beginLatitude], [+e.endLongitude, +e.endLatitude]] })[0]; if (!g) return null; var S = c.closureTimestamp, began = yes(c.code1097, 'Code1097');
        return event(src, { id: src.id + ':' + l.index, type: WEATHER.test(c.typeOfWork) || /emergency|storm/i.test(c.typeOfWork) ? 'weather' : /accident|incident/i.test(c.typeOfWork) ? 'incident' : 'work', roads: [b.beginRoute], dir: dir(l.location.travelFlowDirection), geo: g.geo, pts: g.pts, start: ms(S.closureStartEpoch), end: S.isClosureEndIndefinite === 'true' ? null : ms(S.closureEndEpoch), updated: t, began: began, startSure: began, text: c.typeOfWork + ' from ' + b.beginLocationName + ' to ' + e.endLocationName });
      }), at: at };
    },
    /** California's chain controls. HT: traffic held; RC: closed; MAX and TTA are about trucks on Donner Summit. */
    chains: function (j, src) {
      if (!j || !Array.isArray(j.data)) throw Error('not a chain control list');
      return { at: null, events: each(j.data, function (r) {
        var c = r.cc, l = c.location, s = String(c.statusData.status || '').toUpperCase(), g = shape({ type: 'Point', coordinates: [+l.longitude, +l.latitude] })[0]; if (!g || !/^(RC|HT|ROAD CLOSED|R-?[123]|MAX|TTA)$/.test(s)) return null;
        var t = Date.parse(c.recordTimestamp.recordDate + 'T' + c.recordTimestamp.recordTime + 'Z'), shut = /^(RC|HT|ROAD CLOSED)$/.test(s);
        return event(src, { id: src.id + ':' + c.index, kind: shut ? 'closed' : 'chains', type: 'weather', roads: [l.route], dir: dir(l.direction), geo: 'point', pts: g.pts, updated: Number.isFinite(t) ? t + 8 * HOUR : null, start: null, chains: shut ? '' : s, text: l.locationName + ': ' + (s === 'TTA' ? 'trucks with trailers are being turned around' : s === 'HT' ? 'traffic is being held at the chain control' : shut ? 'closed to traffic' : 'chains required (' + s + ')') });
      }) };
    },
    /** The 511 software many states use, from its own API or as a map layer. */
    castle: function (j, src) {
      var list = Array.isArray(j) ? j : features(j).map(function (f) { return f.attributes; }), D = (root.TruckRoute || typeof require === 'function' && require('./truckroute.js')).decode, at = null;
      return { events: each(list, function (a) {
        var u = ms(a.LastUpdated); if (u > at) at = u; if (!/true/i.test(String(a.IsFullClosure)) || /ferry/i.test(a.EventType || '')) return null;
        var g = null; if (a.EncodedPolyline) { var p = D(a.EncodedPolyline, 5); if (p.length > 1) g = { geo: 'line', pts: p }; }
        if (!g) g = shape({ type: 'MultiPoint', coordinates: [[a.Longitude, a.Latitude], [a.LongitudeSecondary || a.Longitude, a.LatitudeSecondary || a.Latitude]] })[0]; if (!g) return null;
        var e = String(a.EventType || ''); return event(src, { id: src.id + ':' + (a.ID || a.SourceId), type: /accident|incident/i.test(e) ? 'incident' : WEATHER.test(e + ' ' + a.Description) ? 'weather' : 'work', roads: [a.RoadwayName], dir: dir(a.DirectionOfTravel), geo: g.geo, pts: g.pts, start: ms(a.StartDate), end: ms(a.PlannedEndDate), updated: u, part: !!a.Recurrence || !!a.RecurrenceSchedules && a.RecurrenceSchedules.length > 0, text: a.Description });
      }), at: at };
    },
    /** DriveTexas, everything on its map. The first line of a description is one of its own set phrases: "The roadway is closed". */
    texas: function (j, src) {
      if (!j || !Array.isArray(j.features)) throw Error('not a closure list');
      return { at: null, events: each(j.features, function (f) {
        var a = f.properties, d = String(a.description || ''), said = clean(d.split(/(?:<br ?\/?>\s*){2,}/)[0]).replace(/^- /, ''); if (!/roadway is closed|main ?lanes closed|all (main ?)?lanes closed|road(way)? closed|bridge (is )?closed/i.test(said) || /frontage road only/i.test(said)) return null;
        return shape(f.geometry).map(function (g, i) { return event(src, { id: src.id + ':' + a.GLOBALID + (i ? '/' + i : ''), type: /flood|ice|snow|fire|weather/i.test(a.type || '') ? 'weather' : /accident|incident|crash|hazard/i.test(a.type || '') ? 'incident' : 'work', roads: [texan(a.RTE_NM), a.RDWAY_NM], dir: String(a.TRVL_DRCT_CD || '').length === 2 ? 'both' : dir(a.TRVL_DRCT_CD), geo: g.geo, pts: g.pts, start: ms(a.startTime), end: ms(a.endTime), startSure: /^(closure|flood|accident|damage)/i.test(a.type || ''), part: /alternat|intermittent/i.test(d), text: [said, d.slice(said.length)].join('. ') }); });
      }) };
    },
    /** Ohio's incidents, by its own description of them. */
    ohgo: function (j, src) {
      var L = j && (j.Results || j.results); if (!Array.isArray(L)) throw Error('not a list of incidents'); if ((j.TotalPageCount || j.totalPageCount || 1) > 1) throw Error('only part of the list came');
      return { at: ms(j.LastUpdated || j.lastUpdated), events: each(L, function (x) {
        var a = low(x), c = low(a.roadclosuredetails || {}); if (!/^closed$/i.test(String(a.roadstatus || '').trim())) return null; var g = shape({ type: 'LineString', coordinates: c.polyline || [] })[0] || shape({ type: 'MultiPoint', coordinates: [c.closurestartlocation, c.closureendlocation].filter(Boolean) })[0] || shape({ type: 'Point', coordinates: [a.longitude, a.latitude] })[0]; if (!g) return null;
        return event(src, { id: src.id + ':' + a.id, type: WEATHER.test(a.category + ' ' + a.description) ? 'weather' : 'incident', roads: [a.routename], dir: dir(a.direction), geo: g.geo, pts: g.pts, startSure: true, began: true, text: [a.category, a.location, a.description].filter(Boolean).join('. ') });
      }) };
    },
    cotrip: function (j, src) {
      if (!j || !Array.isArray(j.features)) throw Error('not a list of incidents');
      return { at: null, events: each(j.features, function (f) { var a = f.properties, t = clean(a.travelerInformationMessage); if (!SHUT.test(t) || !/clos/i.test(t)) return null; return shape(f.geometry).map(function (g, i) { return event(src, { id: src.id + ':' + a.id + (i ? '/' + i : ''), type: WEATHER.test(t) ? 'weather' : 'incident', roads: [a.routeName], dir: dir(a.direction), geo: g.geo, pts: g.pts, start: ms(a.startTime), updated: ms(a.lastUpdated), text: t }); }); }) };
    },
    /** Open511, a public format; the Bay Area's list. */
    open511: function (j, src) {
      if (!j || !Array.isArray(j.events)) throw Error('not a list of events');
      return { at: ms(j.meta && j.meta.updated), events: each(j.events, function (a) {
        if (a.status && !/^active$/i.test(a.status)) return null; var R = (a.roads || []).filter(function (r) { return /^closed$/i.test(r.state || ''); }); if (!R.length) return null; var iv = String(((a.schedule || {}).intervals || [])[0] || '').split('/'), G = a.closure_geography || a.geography; if (Array.isArray(G)) G = G[0];
        return shape(G).map(function (g, i) { return event(src, { id: src.id + ':' + a.id + (i ? '/' + i : ''), type: /incident/i.test(a.event_type) ? 'incident' : /weather|road_condition/i.test(a.event_type) ? 'weather' : 'work', roads: R.map(function (r) { return r.name; }), dir: R.length === 1 ? dir(R[0].direction) : '', geo: g.geo, pts: g.pts, start: ms(iv[0]), end: ms(iv[1]), updated: ms(a.updated), part: ((a.schedule || {}).intervals || []).length > 1 || !!(a.schedule || {}).recurring_schedules, text: a.headline }); });
      }) };
    },
    arkansas: function (j, src) {
      if (!j || !Array.isArray(j.features)) throw Error('not a closure list');
      return { at: null, events: each(j.features, function (f) { var a = f.properties; return shape(f.geometry).map(function (g, i) { return event(src, { id: src.id + ':' + a.gid + (i ? '/' + i : ''), type: /flood|weather|water|ice/i.test(a.reason_name || '') ? 'weather' : /accident|crash/i.test(a.reason_name || '') ? 'incident' : 'work', roads: [(a.route_type === 'Interstate' ? 'I-' : a.route_type === 'US' ? 'US ' : 'AR ') + a.route], dir: dir(a.travel_direction_name), geo: g.geo, pts: g.pts, start: ms(String(a.date_closed || '').replace(' at ', ' ')), text: [a.reason_name, a.description, a.travel_impact].filter(Boolean).join('. ') }); }); }) };
    }
  };
  function low(o) { var r = {}; Object.keys(o || {}).forEach(function (k) { r[k.toLowerCase()] = o[k]; }); return r; }
  /** TxDOT's IH0410, US0175, BI0020F (a business road of I-20): as on the signs. */
  function texan(n) { var m = /^(IH|US|SH|FM|RM|SL|SS|BI|BU|BS|BF|PR|RE)0*(\d+)-?([A-Z]*)$/.exec(String(n || '').toUpperCase().replace(/\s/g, '')); if (!m) return n || ''; var B = { BI: 'I-', BU: 'US ', BS: 'SH ', BF: 'FM ' }[m[1]]; return B ? 'Business ' + B + m[2] : ({ IH: 'I-', SL: 'Loop ', SS: 'Spur ' }[m[1]] || m[1] + ' ') + m[2]; }
  function features(j) { if (!j || !Array.isArray(j.features)) throw Error(j && j.error && j.error.message || 'not a list'); if (j.exceededTransferLimit) throw Error('only part of the list came'); return j.features; }
  /** body: the answer as text. -> {at: when the list was made or null, events, silent}. Throws when it isn't such a list. */
  function read(src, body) { var j = JSON.parse(String(body).replace(/^\ufeff/, '')); if (typeof j === 'string') j = JSON.parse(j); if (src.as === 'wzdx' && Array.isArray(j)) j = j[0]; var r = READ[src.as](j, src); if (src.guess) r.events.forEach(function (e) { e.doubt = true; }); return r; }      // New Jersey's is text inside text, Michigan's a list of one

  // ---------- reading what a route needs ----------
  function inBox(b, pts) { return pts.some(function (p) { return p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]; }); }
  /** The lists for a route. pts: spots along it; states: the states they are in; has(name): is there such a key? */
  function pick(states, pts, has) { return SOURCES.concat(KEYED, WAITING).filter(function (s) { return !s.off && (!s.key || has && has(s.key)) && s.st.some(function (x) { return x === '*' || states.indexOf(x) >= 0; }) && (!s.box || inBox(s.box, pts)); }); }
  /**
   * io: {get(url, header, key) -> {body} or {error, status}, has(key), now(), log(text, data)}. One reader is shared by all of the app, so
   * the legs of a trip don't ask twice. An answer is used for ten minutes and never after: a list that can't be read again
   * counts as not read, whatever was known before.
   */
  function reader(io) {
    var kept = {}, line = [], busy = 0; function now() { return io.now ? io.now() : Date.now(); }
    function turn() { while (busy < ATONCE && line.length) { busy++; line.shift()(); } }
    function load(src) {
      var old = kept[src.id]; if (old && (!old.done || now() - old.done < (old.ok ? FRESH_MS : FAILED_MS))) return old.job;
      var x = kept[src.id] = { done: 0, ok: false };
      x.job = new Promise(function (ok) { line.push(ok); turn(); }).then(function () { return io.get(src.url, src.send || '', src.key || ''); }).then(function (r) {
        if (!r || r.error || !r.body) throw Object.assign(Error(r && r.error || 'no answer'), { status: r && r.status });
        var got = read(src, r.body); x.ok = true; return { src: src, ok: true, read: now(), at: got.at, events: got.events, silent: !!got.silent };
      }).catch(function (e) { if (io.log) io.log('Road closure list not read', { list: src.id, status: e && e.status || null, reason: String(e && e.message || e).slice(0, 120) }); return { src: src, ok: false, status: e && e.status || null, events: [] }; })
        .then(function (r) { x.done = now(); busy--; turn(); return r; });
      return x.job;
    }
    /** Every list for these states, each given WAIT_MS at most; a slow one goes on loading for the next question. */
    async function look(states, pts, wait) {
      var list = pick(states, pts, io.has), timer, stop = new Promise(function (ok) { timer = setTimeout(function () { ok(null); }, wait || WAIT_MS); });
      var got = await Promise.all(list.map(function (s) { return Promise.race([load(s), stop]).then(function (r) { return r || { src: s, ok: false, slow: true, events: [] }; }); })); clearTimeout(timer);
      got = got.filter(function (l) { return !l.src.backup || !got.some(function (x) { return x.src.id === l.src.backup && x.ok; }); });
      return { lists: got, states: cover(states, got, now()) };
    }
    return { look: look, forget: function () { kept = {}; } };
  }
  /** What is known for each state: read, failed (it has a list, not read now), or none. A list made over a day ago is no word on today. */
  var OLD_MS = 24 * HOUR;
  function stale(l, t) { return !!(l.ok && l.at && t - l.at > OLD_MS); }
  function cover(states, lists, t) {
    var out = { read: [], failed: [], none: [] }; states.forEach(function (st) {
      var mine = lists.filter(function (l) { return !l.src.extra && l.src.st.indexOf(st) >= 0 && (l.ok || !lists.some(function (x) { return x.src.backup === l.src.id && x.ok; })); });
      (!mine.length ? out.none : mine.every(function (l) { return l.ok && !l.silent && !stale(l, t); }) ? out.read : mine.every(function (l) { return l.silent; }) ? out.none : out.failed).push(st);
    }); return out;
  }

  var api = { SOURCES: SOURCES, KEYED: KEYED, WAITING: WAITING, read: read, pick: pick, texan: texan, reader: reader, cover: cover, stale: stale, FRESH_MS: FRESH_MS, WAIT_MS: WAIT_MS, dir: dir, limit: limit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RoadFeeds = api;
})(typeof window === 'undefined' ? globalThis : window);
