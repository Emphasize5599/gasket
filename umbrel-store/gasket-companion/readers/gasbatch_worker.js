// Several search areas on ONE Google Maps page: the page's own gas-search request, recentered per area
// (gasweb_worker.js's command reader), a few areas at a time. Native composes this file with the
// single-area reader in place of the marker below; each area's reader answers on its own channel.
// 0.0.611: any grade. An area whose command answer has no prices for a non-regular grade comes back command_reload
// (the shared page never switches its grade menu or scrolls), and the app reads it on an ordinary page after the pass.
async function (reqId, args) {
  const real = window.GasketSite, waiting = new Map();
  // The single-area reader calls GasketSite.result(id, json): inside this function that name is this router.
  const GasketSite = {result: (id, s) => { const f = waiting.get(id); if (f) { waiting.delete(id); f(s); } }, progress: () => {}};
  const one = /*GASKET_ONE_AREA_READER*/;
  const list = Array.isArray(args.areas) ? args.areas.slice(0, 64) : [];
  const conc = Math.max(1, Math.min(16, Math.round(Number(args.concurrency) || 12)));
  const budget = Math.max(10000, Math.min(150000, Number(args.budgetMs) || 120000));
  const started = Date.now(), cells = new Array(list.length).fill(null);
  let seq = 0, stop = '', next = 0, seeded = false;
  const send = r => real.result(reqId, JSON.stringify(r));
  const read = (a, reuse) => new Promise(resolve => {
    const id = reqId * 1000 + (++seq);
    waiting.set(id, s => { try { resolve(JSON.parse(s)); } catch (e) { resolve({error: 'Unreadable area reply', code: 'reader', stores: []}); } });
    Promise.resolve(one(id, {url: a.url, mode: 'discover', grade: args.grade || 'regular', area: a.area, searchMethod: args.searchMethod, reuseCommands: reuse, maxRate: args.maxRate}))
      .catch(() => GasketSite.result(id, JSON.stringify({error: 'Page reader failed', code: 'reader', stores: []})));
  });
  // 0.0.608: Google's bot check (/sorry/) or consent page instead of Maps: say so, not "needs its first area" (owner's log:
  // the companion's tab sat on /sorry/ and every batch came back as command_reload / not started)
  const checkPage = () => /\/sorry\/|consent\.google/.test(location.href) || /unusual traffic|verify (?:that )?you are human|before you continue to Google|not a robot/i.test(typeof document !== 'undefined' && document.body && document.body.innerText || '');
  const checkReply = () => ({blocked: true, code: 'blocked', error: 'Google needs a visible security or consent check', cells: list.map((_, i) => cells[i] || {notStarted: true}), detail: {stop: 'blocked', page: location.pathname}});
  try {
    if (!list.length) { send({error: 'No areas', code: 'reader', cells: []}); return; }
    if (checkPage()) { send(checkReply()); return; }
    if (!window.__gasketGasTemplate) {
      // No captured search yet: the page must be the first area's own page, read the ordinary way.
      const at = /@(-?[\d.]+),(-?[\d.]+),/.exec(location.href), want = /@(-?[\d.]+),(-?[\d.]+),/.exec(list[0].url);
      if (!at || !want || Math.abs(at[1] - want[1]) > 0.00002 || Math.abs(at[2] - want[2]) > 0.00002) { send({code: 'command_reload', error: 'Command page needs its first area', cells: []}); return; }
      cells[0] = await read(list[0], false); next = 1; seeded = true;
      if (cells[0].blocked) stop = 'blocked';
      else if (!window.__gasketGasTemplate) stop = 'no_template';
    }
    const throttle = r => r && r.code === 'throttled';
    await Promise.all(Array.from({length: conc}, async () => {
      while (!stop && next < list.length) {
        if (Date.now() - started > budget) { stop = 'budget'; break; }
        const i = next++, r = await read(list[i], true);
        cells[i] = r;
        if (r.blocked) stop = 'blocked'; else if (throttle(r)) stop = 'throttled';
        try { real.progress(reqId, cells.filter(Boolean).length, list.length); } catch (e) {}
      }
    }));
    const blocked = cells.some(c => c && c.blocked);
    send({cells: cells.map(c => c || {notStarted: true}), blocked, code: stop === 'no_template' ? 'no_template' : blocked ? 'blocked' : stop === 'throttled' ? 'throttled' : 'batch',
      error: blocked ? 'Google needs a visible security or consent check' : stop === 'no_template' ? 'Google Maps page did not offer its search command' : null,
      detail: {batch: list.length, read: cells.filter(Boolean).length, concurrency: conc, seeded, stop: stop || 'done', elapsedMs: Date.now() - started,
        commandReusable: !blocked && !!window.__gasketGasTemplate}});
  } catch (e) { if (checkPage()) { send(checkReply()); return; } send({error: e.message, code: 'reader', cells: cells.map(c => c || {notStarted: true}), detail: {stop: 'error'}}); }
}
