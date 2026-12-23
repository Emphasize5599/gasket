/* Gasket — Advisory (trip step 2): things worth knowing before you drive. Safety recalls (every recall on record for the
 * car's year / make / model, and, with a VIN, which are still open on this car, read from NHTSA's own page the user opens),
 * and features that save a little gas at the cost of engine wear (the app suggests turning them off).
 * Plain language: technical names only inside the (?) explanations. Never tells anyone they have a bad car. */
(function () {
  'use strict';
  var A = window.__app, S = A.S, N = A.N, $ = A.$, esc = A.esc, LG = window.FLog || { info: function () {}, warn: function () {} };
  var RECALLS = 'https://api.nhtsa.gov/recalls/recallsByVehicle';
  var VIN_PAGE = 'https://www.nhtsa.gov/recalls?vymm=';
  var RECHECK_DAYS = 90;
  var host = null, call = null;

  function G() { return window.Garage; }
  function car() { return G().car(); }
  function save() { A.save(); }
  function name(c) { return c.year + ' ' + c.make + ' ' + String(c.vpicModel || c.model || '').replace(/\s+(2WD|4WD|FWD|AWD|RWD)$/i, ''); }
  function days(t) { return (Date.now() - t) / 864e5; }

  // ---------- recalls on record (NHTSA, by year / make / model) ----------
  var busy = {};
  function recallKey(c) { return c.year && c.make && c.model ? c.year + '|' + String(c.make).toLowerCase() + '|' + String(c.vpicModel || c.model).toLowerCase() : ''; }
  /** The names to ask NHTSA by: the model, then shorter and shorter ("Model 3 Long Range" -> "Model 3 Long" -> "Model 3"
   * -> "Model"; EPA names carry trims and ranges NHTSA's don't). */
  function nhtsaModels(c) {
    // picked from NHTSA's recall names (vehicleuse.js): that name is exact; a shorter one would be another vehicle
    if (window.VehicleUse && VehicleUse.recallAs(c).exact) return [c.model];
    var w = String(c.vpicModel || c.model || '').replace(/\s+(2WD|4WD|FWD|AWD|RWD|4x4|4x2)$/i, '').trim().split(/\s+/).filter(Boolean), out = [];
    for (var n = w.length; n >= 1; n--) out.push(w.slice(0, n).join(' '));
    return out;
  }
  /** Not looked up again until this time has passed: a week after an answer, an hour after a failure. */
  function recallsStale(c, R, key) { return !R || R.key !== key || (R.errT ? Date.now() - R.errT > 3600e3 : days(R.t) > 7); }
  async function fetchRecalls(c) {
    var key = recallKey(c); if (!key || busy[c.id] || !call) return;
    busy[c.id] = true;
    var end = window.Tasks ? Tasks.begin('car-recalls', { text: 'Checking recalls (NHTSA)', priority: -5, quiet: true }) : function () {};
    try {
      var list = [], tried = nhtsaModels(c);
      for (var i = 0; i < tried.length && !list.length; i++) {
        var r = await call('fetchJson', RECALLS + '?make=' + encodeURIComponent(window.VehicleUse ? VehicleUse.recallAs(c).make : c.make) + '&model=' + encodeURIComponent(tried[i]) + '&modelYear=' + c.year);
        // NHTSA answers 400 ("Count": 0, "Results returned successfully") when it has no recalls under that name
        if (r.error && /\b400\b/.test(r.error)) { list = []; continue; }
        if (r.error) throw new Error(r.error);
        list = JSON.parse(r.body).results || [];
      }
      c.recalls = { t: Date.now(), key: key, list: list.map(function (x) {
        return { id: x.NHTSACampaignNumber, date: x.ReportReceivedDate, comp: x.Component, sum: x.Summary, cons: x.Consequence, fix: x.Remedy, park: !!x.parkIt, out: !!x.parkOutSide, ota: !!x.overTheAirUpdate };
      }) };
      LG.info('car', 'Recalls on record for ' + G().shortName(c) + ': ' + list.length);
      preRate(c);
      save();
    } catch (e) {
      LG.warn('car', 'Recall list', String(e.message || e));
      // keep an earlier list for this car, and wait an hour before asking again (not on every redraw)
      c.recalls = c.recalls && c.recalls.key === key ? Object.assign({}, c.recalls, { errT: Date.now() }) : { t: Date.now(), errT: Date.now(), key: key, list: null, error: true };
      save();
    }
    busy[c.id] = false; end();
    if (car() === c) { if (host && host.isConnected) draw(); else syncDot(); }
  }
  function onRecord(c) { c = c || car(); return c.recalls && c.recalls.list && c.recalls.key === recallKey(c) ? c.recalls.list : null; }
  /** The VIN check, if it's for this car's current VIN. */
  /** 0.0.498: "Gasket will check in 6 days 3 hours" instead of a sentence about the weekly VIN check. */
  function nextCheck(chk) { var ms = Math.max(0, chk.t + AUTO_DAYS * 864e5 - Date.now()), d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5); return ms < 36e5 ? 'Gasket will check again soon' : 'Gasket will check in ' + (d ? d + ' day' + (d === 1 ? '' : 's') + (h ? ' ' : '') : '') + (h || !d ? h + ' hour' + (h === 1 ? '' : 's') : ''); }
  function vinCheck(c) { c = c || car(); return c.vin && c.recallCheck && c.recallCheck.vin === c.vin ? c.recallCheck : null; }

  // ---------- reading NHTSA's VIN page: in the background like the price sites (siteRead), or shown to you (siteShow).
  // The page does its own checks as in any browser; nothing is ever solved or got around. ----------
  var AUTO_DAYS = 7, AUTO_RETRY_H = 0.5, READER = 3, autoBusy = {}, autoRetried = {};
  /** Check the VIN by itself when there's no check from the last week (and no failed try in the last few hours). */
  function autoCheck(c) {
    if (!c || !c.vin || !call || !N.siteRead || autoBusy[c.id]) return;
    var chk = vinCheck(c); if (chk && days(chk.t) < AUTO_DAYS) return;
    // only a failed try waits (half an hour) before the next. A try that never finished (the app was closed while it ran)
    // doesn't count, and neither does one from before the reader knew NHTSA's "N Unrepaired Recalls Found".
    var tried = c.recallAuto; if (tried && tried.vin === c.vin && tried.failed && tried.r === READER && (tried.needsUser || Date.now() - tried.t < AUTO_RETRY_H * 3600e3)) return;
    var vin = c.vin, done = false, t0 = Date.now();
    autoBusy[c.id] = true; LG.info('car', 'Checking the VIN with NHTSA in the background');
    var finish = function (r) {
      if (done) return; done = true; clearTimeout(timeout); autoBusy[c.id] = false;
      if(c.vin!==vin){autoCheck(c);return;}
      LG.info('car', 'Background VIN check took ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
      if (!validCheck(r)) {
        c.recallAuto = { vin: vin, t: Date.now(), failed: true, r: READER, needsUser:!!(r&&(r.refused||r.blocked)) }; save();
        // NHTSA's page sometimes just errors ("an unknown error occurred"): one more try a little later, by itself
        // (never after a check on the page: that waits for you)
        if (!(r && (r.blocked || r.refused)) && !autoRetried[c.id + vin]) {
          autoRetried[c.id + vin] = true; LG.info('car', 'Trying the VIN check again in 20 s');
          setTimeout(function () { if (c.vin === vin) { c.recallAuto = null; autoCheck(c); } }, 20000);
        }
        LG.warn('car', 'Automatic VIN recall check got no answer', r && (r.refused ? 'NHTSA declined the lookup; open its page to check: ' + r.error : r.error || (r.blocked ? 'blocked by a check on NHTSA\'s page' : r.closed ? 'closed' : '')) || 'no valid reply in a minute');
      } else record(c, vin, r, true);
      if (car() === c) { if (host && host.isConnected) draw(); else syncDot(); }
    };
    var timeout=setTimeout(function () { finish(null); }, 60000);
    call('siteRead', 'nhtsa', JSON.stringify({ url: VIN_PAGE + encodeURIComponent(vin), bg: true })).then(finish);
    setTimeout(function () { if (!done && host && host.isConnected && car() === c) draw(); }, 0);   // (may be asked from inside a draw)
  }
  function validCheck(r){return !!(r&&!r.error&&!r.blocked&&!r.closed&&!r.refused&&/^(?:0|[1-9]\d?)$/.test(String(r.open))&&Number.isInteger(Number(r.open)));}
  function record(c, vin, r, quiet) {
    if(!validCheck(r))return;
    c.recallCheck = { t: Date.now(), vin: vin, open: +r.open || 0, campaigns: (r.campaigns || []).slice(0, 30), items: (r.items || []).slice(0, 30) };
    c.recallAuto = { vin: vin, t: Date.now() };
    LG.info('car', 'VIN recall check' + (quiet ? ' (automatic)' : '') + ': ' + c.recallCheck.open + ' open');
    save(); changed();
    preRate(c);
  }
  // ---------- shown to you (the button) ----------
  var pendingCheck = null;
  function checkVin(c) {
    if (!c.vin) return;
    if (!N.siteShow) { N.openUrl(VIN_PAGE + encodeURIComponent(c.vin)); return; }
    pendingCheck = { carId: c.id, vin: c.vin };
    call('siteShow', 'nhtsa', JSON.stringify({ url: VIN_PAGE + encodeURIComponent(c.vin) })).then(function (r) { gotCheck(r); });
  }
  function gotCheck(r) {
    var p = pendingCheck; pendingCheck = null;
    if (!p || !r || r.closed) return;              // closed before NHTSA answered: nothing to record
    var c = (S.cars || []).filter(function (x) { return x.id === p.carId; })[0];
    if (!c || c.vin !== p.vin) return;
    if (!validCheck(r)) { A.toast && A.toast(r.error || 'NHTSA did not return a recall count.'); LG.warn('car', 'VIN recall check', r.error || 'No valid recall count'); return; }
    record(c, p.vin, r, false);
    // no popup: Advisory shows the answer
    if (car() === c) draw();
  }

  // ---------- features that trade engine life for mileage ----------
  var ADVICE = [
    { feat: 'Cylinder deactivation', title: 'Cylinder shut-off (cylinder deactivation)',
      what: 'When you cruise gently, the engine switches off some of its cylinders to save a little gas.',
      why: 'On several engines it\'s been linked to burning oil and worn valve parts over time, which can mean costly repairs.',
      how: 'Most cars have no switch for it. Driving in Sport mode, or Tow/Haul mode on a truck, usually keeps every cylinder working. A mechanic can also fit a small plug-in device that turns it off for good. Ask them about your warranty first.',
      q: '<b>Cylinder shut-off</b> (cylinder deactivation; brand names include Active Fuel Management, Dynamic Fuel Management, Multi-Displacement System and Variable Cylinder Management). It saves roughly 5–10% of gas in light cruising. Turning it off costs that back. Engines with it switch cylinders on and off thousands of times a trip, and several have had problems with oil use and the parts that open the valves (lifters). Whether yours does depends on the engine. Turning it off is a way to play it safe.' },
    { feat: 'Start-stop', title: 'Engine stop at red lights (start-stop)', skip: function (c) { return c.power === 'hybrid' || c.power === 'phev'; },
      what: 'The engine turns itself off when you stop and restarts when you lift off the brake.',
      why: 'That means many more engine starts: more wear on the starter, the battery and the engine\'s bearings. Its battery is also a special, more expensive kind.',
      how: 'Most cars have a button for it, often an "A" inside a circling arrow. Press it after you start the car. On many cars you have to press it every drive. A mechanic or a plug-in device can make it stay off.',
      q: '<b>Engine stop at red lights</b> (automatic start-stop). It saves a few percent of gas in stop-and-go driving and almost nothing on the highway. Cars that have it use a heavier-duty starter and battery, but every restart still happens before the oil is fully back up to pressure. Hybrids work differently: their engine stopping is part of how they drive, without a starter, so this doesn\'t apply to them.' }
  ];
  function adviceFor(c) {
    var f = (c.info && c.info.features) || [];
    return ADVICE.filter(function (a) { return f.indexOf(a.feat) >= 0 && !(a.skip && a.skip(c)); });
  }
  function choice(c, a) { return c.advice && c.advice[a.feat]; }

  // ---------- what needs a look (the dot on the step) ----------
  function attention(c) {
    c = c || car(); if (!c) return 0;
    var n = 0, chk = vinCheck(c), list = onRecord(c);
    if (chk) { if (chk.open > 0) n++; else if (days(chk.t) > RECHECK_DAYS) n++; }
    else if (c.vin && list && list.length) n++;
    n += adviceFor(c).filter(function (a) { return !choice(c, a); }).length;
    n += tireAdvice(c).filter(function (x) { return x.level === 'warn' && !x.nodot; }).length;   // worn tires, a spare to air up
    if (window.Climate && Climate.ackDue()) n++;                                                   // recirculate, to acknowledge
    return n;
  }
  /** One line for the Departure step, or ''. */
  function departureNote(c) {
    c = c || car();
    var rc = recallNote(c), sp = window.Tires && Tires.departureNote ? Tires.departureNote(c) : '';
    return [rc, sp].filter(Boolean).join(' ');
  }
  function recallNote(c) {
    var chk = vinCheck(c), list = onRecord(c);
    if (chk && chk.open > 0) return 'Your ' + G().shortName(c) + ' has ' + chk.open + ' open safety recall' + (chk.open === 1 ? '' : 's') + '. A dealer fixes them for free. Worth doing before a long drive (see Advisory).';
    if (!chk && list && list.length) return 'Your ' + G().shortName(c) + ' has ' + list.length + ' safety recall' + (list.length === 1 ? '' : 's') + ' on record. Check in Advisory whether yours are fixed.';
    return '';
  }

  // ---------- page ----------
  function render(el, nativeCall) { host = el; call = nativeCall || call; autoCheck(car()); draw(); }
  var onChange = function () {};
  function changed() { syncDot(); onChange(); try { window.dispatchEvent(new Event('advisorychange')); } catch (e) { } }
  /** The dot on the Advisory step tab: something worth a look. */
  function syncDot() { var b = document.querySelector('#tpSteps [data-step="2"]'); if (b) b.classList.toggle('attn', attention() > 0); }
  var listOpen = false, drawnCar = null;
  // Draw only on screen; background lookups and ratings continue and wake catches up.
  var stale = false;
  function draw() {
    if(window.VisualDiagnostics)VisualDiagnostics.redraw('advice');
    if (!host) return;
    if (!host.isConnected || host.closest('.hidden')) { stale = true; return; }
    stale = false;
    var c = car();
    if (!c) { host.innerHTML = ''; return; }
    // The DOM updates immediately, but its toggle event may still be queued when a background lookup redraws.
    if (drawnCar === c) {
      var list = host.querySelector('#advList');
      if (list) listOpen = list.open;
      host.querySelectorAll('details[data-open]').forEach(function (d) { rcOpen[d.dataset.open] = d.open; });
    } else { drawnCar = c; listOpen = false; rcOpen = {}; }
    var h = '';
    h += recallCard(c) + (window.Gemma ? Gemma.card(c) : '') + tireCard(c) + roadsideCard() + climateCard(c) + adviceCards(c);
    host.innerHTML = h;
    bind(c);
    syncDot();
  }
  function recallCard(c) {
    var key = recallKey(c);
    if (!key) return '<div class="card adv-card"><h3>Safety recalls</h3><div class="lead small keep">Pick your car in the Garage to see its recalls.</div></div>';
    var R = c.recalls;
    if (recallsStale(c, R, key)) fetchRecalls(c);
    var list = onRecord(c), chk = vinCheck(c), nm = name(c);
    // the recalls still open on your car (once the VIN is checked at NHTSA) are shown first, outside the list, and rated
    // right away; background prefetch also rates the rest before the folded list is opened
    var openL = chk && chk.open > 0 ? (list || []).filter(function (x) { return (chk.campaigns || []).indexOf(x.id) >= 0; }) : [];
    var rest = (list || []).filter(function (x) { return openL.indexOf(x) < 0; });
    restList = rest;
    if (openL.length) rateAll(openL);
    if (listOpen && rest.length) rateAll(rest);
    var q = A.qBtn('<b>Safety recalls</b> are problems a car maker must fix for free, at any of its dealers, for as long as you own the car. The list here is every recall on record for the ' + esc(nm) + ' from the National Highway Traffic Safety Administration. ' +
      'Checking your VIN shows which are still open on <i>your</i> car. Already-fixed recalls don\'t show up there, nor do recalls more than 15 years old or from some small manufacturers.');
    var h = '<div class="card adv-card adv-recall' + (chk && chk.open > 0 ? ' warn' : chk && !chk.open ? ' ok' : '') + '" id="advRecall"><h3>Safety recalls ' + q + '</h3>';
    var n = list ? list.length : 0;
    var park = list && list.some(function (x) { return x.park || x.out; });
    if (chk) {
      var when = A.ago(new Date(chk.t));
      if (chk.open > 0) {
        h += '<div class="adv-state bad"><b>' + chk.open + ' open recall' + (chk.open === 1 ? '' : 's') + ' on your car</b><small>Any ' + esc(c.make) + ' dealer fixes ' + (chk.open === 1 ? 'it' : 'them') + ' for free. Call one to book it, ideally before a long drive. Checked ' + esc(when) + '.</small></div>';
        if (openL.length) h += bySeverity(openL).map(recallItem).join('');
        else if ((chk.items || []).length) h += chk.items.map(function (t) { return '<div class="rc"><p>' + esc(t) + '</p></div>'; }).join('');
      } else h += '<div class="adv-state good"><b>No open recalls on your car <span class="adv-next">(' + nextCheck(chk) + ')</span></b></div>';
      // no button: the VIN is checked again by itself in the background (weekly), so this is always fresh
    } else if (c.vin && (autoBusy[c.id] || (!(c.recallAuto && c.recallAuto.vin === c.vin && c.recallAuto.failed) && N.siteRead && (autoCheck(c), autoBusy[c.id])))) {
      h += A.ldBar('Checking your VIN with NHTSA') + '<div class="adv-state"><small>' + (n ? n + ' recall' + (n === 1 ? '' : 's') + ' on record for the ' + esc(nm) + '. Finding out which are still open on yours.' : 'Finding out whether any recalls are open on your car.') + '</small></div>';
    } else if (c.vin) {
      // only when the background check couldn't get an answer (or can't run here): NHTSA's page, shown to you
      var failed = c.recallAuto && c.recallAuto.vin === c.vin && c.recallAuto.failed;
      h += '<div class="adv-state"><b>' + (n ? n + ' recall' + (n === 1 ? '' : 's') + ' on record for the ' + esc(nm) : 'See if your car has open recalls') + '</b>' +
        '<small>' + (n ? 'Yours may already be fixed. ' : '') + (failed ? c.recallAuto.needsUser ? 'NHTSA declined the background lookup. Open its page to complete any check and read the result; this is not a zero-recall result.' : 'NHTSA didn\'t answer the automatic check. Gasket tries again in half an hour, or open its page now.' : 'NHTSA can tell from your VIN which recalls are still open on your car.') + '</small></div>' +
        '<div class="btns wrap"><button class="btn primary sm" id="advCheck">Check my car at NHTSA</button></div>';
    } else if (!list && busy[c.id]) {
      h += A.ldBar('Getting the recalls on record from NHTSA');   // the card is there right away; it fills in when they arrive
    } else {
      h += '<div class="adv-state"><b>' + (R && R.error && !list ? 'Couldn\'t reach NHTSA right now' : n ? n + ' recall' + (n === 1 ? '' : 's') + ' on record for the ' + esc(nm) : 'No recalls on record for the ' + esc(nm)) + '</b>' +
        '<small>' + (n ? 'These are for every ' + esc(nm) + '. ' : '') + 'Add your VIN in the Garage (Edit) to see whether any are still open on your car.</small></div>';
    }
    if (rest.length) {
      var lab = !chk ? 'See the recalls' : openL.length ? rest.length + ' more on record (fixed on yours, or for other ' + nm + 's)' : 'All ' + n + ' recalls on record for this model';
      h += '<details class="rc-list" id="advList"' + (listOpen ? ' open' : '') + '><summary>' + esc(lab) + '</summary>' + bySeverity(rest).map(recallItem).join('') + '</details>';
    }
    if (park && !(chk && !chk.open)) h += '<div class="lead small keep"><b>One of these says not to drive the car, or to park it outside, until it\'s fixed.</b></div>';
    return h + '</div>';
  }
  // ---------- how serious a recall is: rated on the phone by a small AI model (severity.js) ----------
  function severity(x) { return window.Severity ? Severity.get(x) : null; }   // null: not rated yet
  /** Rate what isn't rated yet (the model loads the first time), then draw again. */
  function onRated() { if (host && host.isConnected) draw(); }       // one callback (the rater calls it after each batch)
  function rateAll(list) { if (window.Severity && list && list.length) Severity.rate(list, onRated); }
  function preRate(c){var list=onRecord(c)||[],chk=vinCheck(c),open=chk&&chk.campaigns||[];rateAll(list.filter(function(x){return open.indexOf(x.id)>=0;}).concat(list.filter(function(x){return open.indexOf(x.id)<0;})));}
  // the rater works harder while Advisory is what you're looking at
  if (window.Severity && Severity.focus) Severity.focus(function () { return !!(host && host.isConnected && !host.closest('.hidden') && !document.hidden); });
  var SEV_NAME = { 3: 'Serious', 2: 'Moderate', 1: 'Minor' };
  /** "POWER TRAIN:AXLE ASSEMBLY:HUB" -> "Power train › Axle assembly › Hub". */
  function compPlain(s) { return String(s || 'Recall').split(':').map(function (p) { p = p.trim().toLowerCase(); return p.charAt(0).toUpperCase() + p.slice(1); }).join(' › '); }
  /** NHTSA's "25/03/2021" (day / month / year) -> "Mar 25, 2021". */
  function dmy(s) { var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || '').trim()); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; }
  function datePlain(s) { var d = dmy(s); return d && !isNaN(d) ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : String(s || ''); }
  function firstSentence(s) { s = String(s || '').replace(/\s+/g, ' ').trim(); var m = /^(.{20,140}?[.!?])\s/.exec(s + ' '); return m ? m[1] : s.slice(0, 140) + (s.length > 140 ? '…' : ''); }
  /** One recall as a tile: how serious, what part, one line; tap it for what's wrong, the risk, the fix and when it began. */
  function recallItem(x) {
    var key = x.id || x.comp || '', sec = function (title, body) {
      var k = key + '|' + title;
      return body ? '<details class="rc-sec" data-open="' + esc(k) + '"' + (rcOpen[k] ? ' open' : '') + '><summary>' + title + '</summary><p>' + esc(body) + '</p></details>' : '';
    };
    var sv = severity(x), lv = sv ? sv.level : 0,failed=!sv&&window.Severity&&Severity.failure&&Severity.failure(x);
    var pg = window.Severity && Severity.progress ? Severity.progress() : { f: 0, label: 'Rating' };
    var why = failed?'AI rating unavailable. Read the official recall details below. <button type="button" class="btn tonal sm" data-recall-retry>Retry AI ratings</button>':!sv ? '<span class="rc-plab">' + esc(pg.label) + '…</span>' : sv.fact ? sv.near : 'Rated ' + SEV_NAME[lv].toLowerCase() + ' by the small AI model on your phone. It reads most like: “' + sv.near + '”';
    return '<details class="rc-tile sev' + lv + '" data-open="' + esc(key) + '"' + (rcOpen[key] ? ' open' : '') + '><summary><span class="rc-sev">' + (sv ? SEV_NAME[lv] : failed?'Not rated':'Rating…') + '</span><span class="rc-t"><b>' + esc(compPlain(x.comp)) + '</b>' +
      '<small>' + esc(firstSentence(x.cons || x.sum)) + '</small></span>' +
      (sv||failed ? '' : '<span class="rc-bar' + (pg.f ? '' : ' ind') + '"><i style="transform:scaleX(' + pg.f.toFixed(3) + ')"></i></span>') + '</summary>' +
      '<div class="rc-why">' + (sv ? esc(why) : why) + (x.ota ? ' Fixed over the air.' : '') + '</div>' +
      sec('What\'s wrong', x.sum) + sec('The risk', x.cons) + sec('The fix', x.fix) +
      sec('When it began', ((x.date ? 'Reported to NHTSA ' + datePlain(x.date) + '.' : '') + (x.id ? ' NHTSA campaign ' + x.id + '.' : '')).trim()) + '</details>';
  }
  // the bars on the tiles still being rated follow the model's progress, without redrawing the page
  if (window.Severity && Severity.onProgress) Severity.onProgress(function (p) {
    if (!host || !host.isConnected) return;
    host.querySelectorAll('.rc-bar').forEach(function (b) { b.classList.toggle('ind', !p.f); b.firstChild.style.transform = 'scaleX(' + p.f.toFixed(3) + ')'; });
    host.querySelectorAll('.rc-plab').forEach(function (l) { l.textContent = p.label + '…'; });
  });
  var rcOpen = {}, restList = [];   // which recall tiles and sections you've opened (kept when Advisory redraws)
  /** Most serious first, then newest. */
  function bySeverity(list) {
    var lv = function (x) { var s = severity(x); return s ? s.level : 0; };
    return list.slice().sort(function (a, b) { return lv(b) - lv(a) || ((dmy(b.date) || 0) - (dmy(a.date) || 0)); });
  }
  function tireAdvice(c) { return window.Tires ? Tires.advice(c) : []; }
  function roadsideCard(){return '<div class="card adv-card" id="advRoadside"><h3>Emergency cash</h3><p class="lead small keep">Some operators require cash. Consider a $250 tow reserve; confirm price and payment first.</p><button type="button" class="sub-ent" id="advTowHelp"><span><b>Find out why</b><small>Tow costs, cash-only operators and your rights</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z"/></svg></button></div>';}
  function more(html,label){return '<details class="adv-more"><summary>'+esc(label||'Details')+'</summary>'+html+'</details>';}
  function roadsideHelp(){
    if(window.__closeQ)window.__closeQ();
    var rights = [
      ['Texas','For a private-property tow drop fee or charges at a licensed vehicle storage facility, you can pay with cash, a credit card or a debit card.','https://www.tdlr.texas.gov/towing/consumerinfo.htm'],
      ['Washington','For a covered impound, payment to reclaim your vehicle can include cash, a major bank credit card or a qualifying Washington check with two IDs.','https://apps.leg.wa.gov/rcw/default.aspx?cite=46.55.120'],
      ['California','When you reclaim a vehicle towed under the private-property towing law, the storage facility must accept cash or a valid bank credit card.','https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?sectionNum=22658.&amp;lawCode=VEH'],
      ['Palm Beach County, FL','For a nonconsensual tow covered by the county ordinance, the county lists cash and specified major credit cards among the ways to pay.','https://discover.pbc.gov/publicsafety/consumeraffairs/pages/towing_payment.aspx']
    ];
    var payment = '<div class="card"><h3>Payment rights after an impound</h3><p>Rules depend on where and why the vehicle was towed. For roadside help you order yourself, confirm payment before dispatch.</p>'+rights.map(function(row){
      return '<p><b>'+row[0]+'</b> · '+row[1]+'</p><button class="btn tonal sm" data-tow-source="'+row[2]+'">'+row[0]+' rules</button>';
    }).join('')+'</div>';
    A.subPage('Emergency cash for towing','<div class="card"><h3>A planning allowance, not a quote</h3><p>$250 is a suggested cash reserve, not a national median or a guarantee that a tow will cost that much. AAA describes typical out-of-pocket towing costs of $150–$250, depending on area and distance. We found no reliable national median specifically for a tow to the nearest repair or tire shop.</p><p>Some roadside operators publish cash-only payment policies. Others accept cards, and local rules may require card acceptance. A cash-only demand is not automatically lawful.</p><p>Ask for the full price, destination and accepted payment methods before dispatch; get a receipt. Check roadside-assistance or insurance coverage first. A trailer, heavy vehicle, rural location, after-hours call, recovery work or a long tow may need a larger reserve. Repairs and replacement tires are extra. Keep emergency cash secure, not visibly in the vehicle.</p></div>'+payment+'<div class="card"><h3>Sources · checked November 19, 2026</h3><div class="btns wrap"><button class="btn tonal sm" data-tow-source="https://mwg.aaa.com/news/press-release/april-22-2025">AAA towing costs</button><button class="btn tonal sm" data-tow-source="https://cameronstreettowing.com/roadside-assistance-and-lock-out/">Operator payment example</button><button class="btn tonal sm" data-tow-source="https://www.nyc.gov/site/dca/consumers/shopping-services-towing.page">NYC payment rights</button></div></div>',function(body){body.querySelectorAll('[data-tow-source]').forEach(function(b){b.onclick=function(){N.openUrl(b.dataset.towSource);};});});
  }
  function tireCard(c) {
    var l = tireAdvice(c),ai=window.Gemma&&Gemma.answer(c);
    // The AI card already retains every checked finding, not only its short summary.
    // Keep actionable pressure checkboxes and warnings not covered by that card.
    if(ai)l=l.filter(function(x){return !x.policyFact||!ai.pack.facts.some(function(f){return f.id===x.policyFact;});});
    if (!l.length) return '';
    return '<div class="card adv-card adv-tires' + (l.some(function (x) { return x.level === 'warn'; }) ? ' warn' : '') + '" id="advTires"><h3>Tires</h3>' +
      l.map(function (x) {
        var short=x.check?(x.check.id==='tires'?'Check cold tires monthly. Use the driver-door pressure label.':'Check the spare monthly and before long trips. Follow its pressure and driving limits.'):x.text;
        return '<div class="adv-item' + (x.level === 'done' ? ' done' : x.level === 'warn' ? ' due' : '') + '"><div class="adv-t"><b>' + esc(x.title) + '</b></div><p>' + esc(short) + '</p>'+(short!==x.text?more('<p>'+esc(x.text)+'</p>'):'') +
          (x.check ? '<label class="adv-chk"><input type="checkbox" data-tchk="' + esc(x.check.id) + '"' + (x.check.on ? ' checked' : '') + '><span>' + esc(x.check.label) + '</span></label>' : '') + '</div>';
      }).join('') + '</div>';
  }
  /** Climate: this season's preset, and fresh air over recirculate. */
  function climateCard(c) {
    var l = window.Climate ? Climate.advice(c) : []; if (!l.length) return '';
    return '<div class="card adv-card adv-clim' + (l.some(function (x) { return x.level === 'warn'; }) ? ' warn' : '') + '" id="advClimate"><h3>Cabin climate</h3>' + l.map(function (x) {
      var body=x.paras.map(function(t){return '<p>'+esc(t)+'</p>';}).join('');
      if(x.check)body='<p>Use fresh air normally; recirculate only briefly. Stop safely if drowsy or visibility is poor.</p>'+more(body,'When to use recirculate');
      else if(x.level!=='warn')return '<div class="adv-item">'+more(body,x.title)+'</div>';
      return '<div class="adv-item' + (x.level === 'warn' ? ' due' : '') + '"><div class="adv-t"><b>' + esc(x.title) + '</b></div>' + body +
        (x.check ? '<label class="adv-chk"><input type="checkbox" data-cchk="' + esc(x.check.id) + '"' + (x.check.on ? ' checked' : '') + '><span>' + esc(x.check.label) + '</span></label>' : '') + '</div>';
    }).join('') + '</div>';
  }
  function adviceCards(c) {
    var l = adviceFor(c);
    if (!l.length) return '';
    return '<div class="card adv-card"><h3>Worth turning off ' + A.qBtn('Some features save a little gas but put extra wear on the engine. Gasket suggests turning these off. The choice is yours, and it doesn\'t mean there\'s anything wrong with your car.') + '</h3>' +
      l.map(function (a, i) {
        var ch = choice(c, a);
        return '<div class="adv-item' + (ch ? ' done' : '') + '"><div class="adv-t"><b>' + esc(a.title) + '</b>' + A.qBtn(a.q) + (ch ? '<span class="adv-tag">' + (ch === 'off' ? 'Turned off' : 'Kept on') + '</span>' : '') + '</div>' +
          (ch ? '' : more('<p>' + esc(a.what) + ' ' + esc(a.why) + '</p><p><b>How:</b> ' + esc(a.how) + '</p>','Why and how')) +
          '<div class="btns wrap">' + (ch ? '<button class="btn tonal sm" data-adv="' + i + '" data-v="">Change</button>' :
            '<button class="btn tonal sm" data-adv="' + i + '" data-v="off">I\'ve turned it off</button><button class="btn tonal sm" data-adv="' + i + '" data-v="keep">Keep it on</button>') + '</div></div>';
      }).join('') + '</div>';
  }
  function bind(c) {
    host.querySelectorAll('[data-recall-retry]').forEach(function(b){b.onclick=function(){Severity.retry();preRate(c);draw();};});
    if ($('gemmaRetry')) $('gemmaRetry').onclick = function () { Gemma.retry(); };
    if($('advTowHelp'))$('advTowHelp').onclick=roadsideHelp;
    if ($('advCheck')) $('advCheck').onclick = function () { checkVin(c); };
    host.querySelectorAll('[data-cchk="recirc"]').forEach(function (b) { b.onchange = function () { if (window.Climate) Climate.setAck(b.checked); syncDot(); draw(); try { window.dispatchEvent(new Event('advisorychange')); } catch (e) { } }; });
    host.querySelectorAll('[data-tchk="tires"]').forEach(function (b) { b.onchange = function () { if (window.Tires) Tires.setTiresAired(c, b.checked); syncDot(); draw(); try { window.dispatchEvent(new Event('advisorychange')); } catch (e) { } }; });
    host.querySelectorAll('[data-tchk="spare"]').forEach(function (b) { b.onchange = function () { if (window.Tires) Tires.setAired(c, b.checked); syncDot(); draw(); try { window.dispatchEvent(new Event('advisorychange')); } catch (e) { } }; });
    if ($('advList')&&!$('advList').__advisoryBound) { $('advList').__advisoryBound=true;$('advList').addEventListener('toggle', function () { if (!host.contains(this)) return; listOpen = this.open; if (listOpen) rateAll(restList); }); }
    host.querySelectorAll('details[data-open]').forEach(function (d) { if(d.__advisoryBound)return;d.__advisoryBound=true;d.addEventListener('toggle', function (e) { if (e.target === d && host.contains(d)) rcOpen[d.dataset.open] = d.open; }); });
    host.querySelectorAll('[data-adv]').forEach(function (b) {
      b.onclick = function () {
        var a = adviceFor(c)[+b.dataset.adv]; if (!a) return;
        c.advice = Object.assign({}, c.advice); if (b.dataset.v) c.advice[a.feat] = b.dataset.v; else delete c.advice[a.feat];
        save(); draw(); changed();
      };
    });
  }
  /** Load the recalls on record for the car (NHTSA's free API, never Google) so the step dot and Departure know about
   * them before Advisory is opened. */
  function prefetch() { var c = car(); if (!c || !call) return; var R = c.recalls, key = recallKey(c);
    if (key && recallsStale(c, R, key)) fetchRecalls(c); else syncDot();
    autoCheck(c); preRate(c); if (window.Gemma) Gemma.prefetch(); }
  function init(nativeCall) { call = nativeCall || call; prefetch(); }
  window.addEventListener('garagechange', function () { prefetch(); if (host && host.isConnected) draw(); });
  window.addEventListener('gemmachange', function () {
    if (!host || !host.isConnected) return;
    if (host.closest('.hidden')) { stale = true; return; }
    // Native phase/download updates must not tear down all recall and advice tiles.
    var c=car(),old=host.querySelector('#gemmaAdvice'),html=window.Gemma&&c?Gemma.card(c):'',box=document.createElement('div');
    box.innerHTML=html;var next=box.firstElementChild;
    if(old&&next&&old.outerHTML===next.outerHTML)return;
    if(old){if(next)old.replaceWith(next);else old.remove();}
    else if(next){var before=host.querySelector('#advTires');host.insertBefore(next,before||null);}
    var tires=host.querySelector('#advTires');if(tires){box.innerHTML=tireCard(c);var fresh=box.firstElementChild;if(fresh&&tires.outerHTML!==fresh.outerHTML)tires.replaceWith(fresh);}
    bind(c);syncDot();
  });
  function wake() { if (stale) draw(); }

  window.Advisory = { init: init, render: render, wake: wake, attention: attention, departureNote: departureNote, onRecord: onRecord, vinCheck: vinCheck, ADVICE: ADVICE, adviceFor: adviceFor,
    severity: severity, onChange: function (f) { onChange = f; } };
})();
