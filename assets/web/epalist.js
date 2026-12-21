/* The EPA's vehicle list (fueleconomy.gov's vehicles.csv, as the Internet Archive saved it), kept on the phone.
 * The Garage's menus and EPA records come from it when fueleconomy.gov is down, and the plug-in hybrid menus use it
 * online too (fueleconomy.gov's menus can't tell a plug-in hybrid from a gas car). Native: MainActivity
 * epaListStatus / epaListDownload / epaListDelete / epaListNewest / networkMetered, EpaArchive.java.
 * Never downloaded on its own: Settings → Data downloads, or the popup when the EPA's site is down. */
(function (root) {
  'use strict';
  var SIZE_ZIP = 2.2, SIZE_PHONE = 22;   // MB: the 2026-11-29 snapshot (2.2 MB zip, 21 MB csv, 50,744 vehicles)
  var DAY = 864e5;
  function A() { return root.__app; }
  function N() { return A().N; }
  function LG() { return root.FLog || { info: function () {}, warn: function () {}, debug: function () {} }; }
  function supported() { return !!(N() && N().epaListStatus && N().epaListDownload); }
  function status() { try { return supported() ? JSON.parse(N().epaListStatus() || '{}') : { downloaded: false, unsupported: true }; } catch (e) { return { downloaded: false }; } }
  function ready() { return !!status().downloaded; }
  // "20261129155802" -> a Date (UTC)
  function stampDate(ts) { var m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(ts || '')); return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null; }
  function dateText(ts) { var d = stampDate(ts); return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''; }
  function mb(bytes) { return bytes > 0 ? (bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0) + ' MB' : ''; }
  function sizeText(s) { s = s || status(); var z = s.zipBytes > 0 ? mb(s.zipBytes) : 'about ' + SIZE_ZIP + ' MB'; return z + ' download, ' + (s.bytes > 0 ? mb(s.bytes) : 'about ' + SIZE_PHONE + ' MB') + ' on this phone'; }
  function statusText(s) {
    s = s || status();
    if (s.unsupported) return 'Needs the Android app.';
    if (!s.downloaded) return 'Not downloaded.';
    return 'Downloaded · saved by the Internet Archive on ' + dateText(s.archived) + (s.vehicles ? ' · ' + Number(s.vehicles).toLocaleString() + ' vehicles' : '') + ' · ' + mb(s.bytes) + ' on this phone';
  }
  function metered() { try { return !N().networkMetered || !!N().networkMetered(); } catch (e) { return true; } }

  var running = null, listeners = [];
  function changed() { listeners.slice().forEach(function (f) { try { f(); } catch (e) { } }); }
  /** Download (or update to) the snapshot ts ('' = the newest good one). -> the new status, or throws. */
  function download(ts) {
    if (running) return running;
    if (!supported()) return Promise.reject(new Error('Needs the Android app'));
    var Tk = root.Tasks; if (Tk) Tk.upsert('epa-list', { text: 'Downloading the EPA vehicle list (Internet Archive)', frac: null });
    LG().info('car', 'EPA vehicle list download', { snapshot: ts || 'newest' });
    running = root.__trip.call('epaListDownload', ts || '').then(function (r) {
      if (!r || r.error) { var why = r && r.error || 'no answer'; LG().warn('car', 'EPA vehicle list download failed', { reason: why }); throw new Error(why); }
      LG().info('car', 'EPA vehicle list saved', { archived: r.archived, vehicles: r.vehicles, mb: Math.round((r.bytes || 0) / 1048576) });
      return r;
    }).finally(function () { running = null; if (Tk) Tk.remove('epa-list'); changed(); });
    changed();
    return running;
  }
  function remove() { var ok = supported() && N().epaListDelete && N().epaListDelete(); LG().info('car', 'EPA vehicle list deleted', { ok: !!ok }); changed(); return !!ok; }
  /** The Internet Archive's newest saved copy: '2026…' (14 digits) or '' when it can't say. */
  function newest() { if (!N().epaListNewest) return Promise.resolve(''); return root.__trip.call('epaListNewest').then(function (r) { return r && /^\d{14}$/.test(r.timestamp || '') ? r.timestamp : ''; }); }

  var asked = {};
  /* fueleconomy.gov (or another vehicle service the Garage needs) is down or unreachable and the list isn't on the
   * phone: ask once per reason a session. -> true when it was downloaded. */
  function offerDownload(reason) {
    if (!supported() || ready()) return Promise.resolve(ready());
    if (running) return running.then(function () { return true; }, function () { return false; });
    var key = reason || 'down'; if (asked[key]) return asked[key];   // one popup however many menus are loading
    var why = reason === 'phev' ? 'Plug-in hybrid menus list only plug-in hybrids when Gasket has the EPA\u2019s vehicle list: fueleconomy.gov\u2019s own menus can\u2019t tell them from gas cars.'
      : 'fueleconomy.gov isn\u2019t answering, so Gasket can\u2019t load the year, make and model menus or a car\u2019s mileage from it.';
    var body = A().esc(why) + '<br><br>Download the EPA\u2019s vehicle list as the Internet Archive saved it? ' + A().esc(sizeText()) + '. It works offline afterwards; manage it in Settings \u2192 Data downloads.';
    LG().info('car', 'EPA vehicle list offered', { reason: key });
    return (asked[key] = A().confirmDel({ always: true, title: 'Download the EPA vehicle list?', body: body, action: 'Download', no: 'Not now', goClass: 'primary' }).then(function (yes) {
      LG().info('car', 'EPA vehicle list ' + (yes ? 'accepted' : 'declined'), { reason: key });
      if (!yes) return false;
      return download('').then(function () { return true; }, function (e) { if (A().toast) A().toast('Couldn\u2019t download the EPA vehicle list: ' + e.message); return false; });
    }));
  }
  /* The list is on the phone and the services are unreachable: is there a newer saved copy? At most once a day, never
   * on metered data (mobile data); asks before downloading. -> true when it updated. */
  var updating = null;
  function offerUpdate() {
    if (updating) return updating;
    var s = status(), S = A().S;
    if (!s.downloaded || !N().epaListNewest) return Promise.resolve(false);
    if (Date.now() - (+S.epaListChecked || 0) < DAY) return Promise.resolve(false);
    if (metered()) { LG().debug('car', 'EPA vehicle list update check skipped: metered connection'); return Promise.resolve(false); }
    S.epaListChecked = Date.now(); A().save();
    updating = newest().then(function (ts) {
      if (!ts || !(ts > String(s.archived || ''))) { LG().info('car', 'EPA vehicle list is current', { saved: s.archived || null, newest: ts || null }); return false; }
      LG().info('car', 'Newer EPA vehicle list offered', { saved: s.archived, newest: ts });
      return A().confirmDel({ always: true, title: 'Update the EPA vehicle list?', body: A().esc('The Internet Archive has a newer copy of the EPA\u2019s vehicle list, saved ' + dateText(ts) + ' (yours: ' + dateText(s.archived) + '). It may list newer cars. ' + sizeText(s) + '.'), action: 'Update', no: 'Not now', goClass: 'primary' })
        .then(function (yes) { if (!yes) return false; return download(ts).then(function () { return true; }, function (e) { if (A().toast) A().toast('Couldn\u2019t update the EPA vehicle list: ' + e.message); return false; }); });
    }).finally(function () { updating = null; });
    return updating;
  }

  // ---------- Settings → Data downloads ----------
  function html() {
    var s = status();
    return '<div class="field col" id="epaListSettings"><div class="lbl">EPA vehicle list (fueleconomy.gov)<small class="keep">The EPA\u2019s list of every vehicle it rates, as the Internet Archive saved it. The Garage uses it when fueleconomy.gov is down, and for menus that list only plug-in hybrids. ' + A().esc(sizeText(s)) + '. Wi-Fi recommended.</small></div>' +
      '<div class="download-actions"><button type="button" class="btn tonal" id="epaListDownload"' + (s.unsupported ? ' disabled' : '') + '>' + (s.downloaded ? 'Update' : 'Download') + '</button><button type="button" class="btn tonal" id="epaListDelete"' + (s.downloaded ? '' : ' disabled') + '>Delete</button></div><small id="epaListStatus" role="status">' + A().esc(statusText(s)) + '</small></div>';
  }
  function attach(pg) {
    var get = pg.querySelector('#epaListDownload'), del = pg.querySelector('#epaListDelete'), info = pg.querySelector('#epaListStatus'); if (!get) return;
    function idle() { var s = status(); get.disabled = !!running || !!s.unsupported; del.disabled = !!running || !s.downloaded; get.textContent = s.downloaded ? 'Update' : 'Download'; if (!running) info.textContent = statusText(s); }
    var off = function () { if (!get.isConnected) { listeners = listeners.filter(function (f) { return f !== off; }); return; } idle(); };
    listeners.push(off);
    if (running) { idle(); info.textContent = 'Downloading the EPA vehicle list\u2026'; }
    get.onclick = function () {
      if (running) return;
      var was = status().archived || '';
      info.textContent = 'Checking the Internet Archive\u2026'; get.disabled = del.disabled = true;
      newest().then(function (ts) {
        if (was && ts && !(ts > was)) { info.textContent = 'Already the newest saved copy (' + dateText(was) + ').'; return; }
        info.textContent = 'Downloading the EPA vehicle list\u2026';
        return download(ts).then(function () { info.textContent = statusText(); }, function (e) { info.textContent = 'Download failed: ' + e.message; });
      }).finally(function () { get.disabled = !!running || !!status().unsupported; del.disabled = !!running || !status().downloaded; get.textContent = status().downloaded ? 'Update' : 'Download'; });
    };
    del.onclick = function () {
      A().confirmDel({ always: true, title: 'Delete the EPA vehicle list?', body: 'Removes the saved list from this phone. The Garage then needs fueleconomy.gov to answer.', action: 'Delete' }).then(function (yes) { if (yes) { if (!remove()) info.textContent = 'Could not delete the EPA vehicle list.'; else idle(); } });
    };
  }
  root.EpaList = { status: status, ready: ready, supported: supported, download: download, remove: remove, newest: newest, offerDownload: offerDownload, offerUpdate: offerUpdate,
    metered: metered, dateText: dateText, statusText: statusText, sizeText: sizeText, html: html, attach: attach, _reset: function () { asked = {}; } };
})(window);
