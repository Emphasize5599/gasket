'use strict';
// Keys fetched from the companion (serverkeys.js, ServerKeys.java, KeyedFeeds.java). Values here are made up.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm'), { spawnSync } = require('child_process');
const src = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'), J = 'src/com/bensanzone/fuelmap/';
const plain = x => JSON.parse(JSON.stringify(x));

function page(saved, S) {
  const w = { console, URL, Promise, Date, JSON, setTimeout, clearTimeout, events: [], calls: [], log: [] };
  w.window = w; w.Event = function (t) { this.type = t; }; w.dispatchEvent = e => w.events.push(e.type);
  w.FLog = { info: (...a) => w.log.push(a), warn: (...a) => w.log.push(a), error: (...a) => w.log.push(a) };
  w.saved = saved || { ids: [], at: 0 };
  w.N = { serverKeys: () => JSON.stringify(w.saved), serverKeysFetch() {}, serverKeysClear() {} };
  w.__trip = { call: async (fn, ...a) => { w.calls.push([fn, ...a]); if (fn === 'serverKeysClear') { w.saved = { ids: [], at: 0 }; return {}; } return w.answer(); } };
  vm.createContext(w); for (const f of ['companion', 'serverkeys']) vm.runInContext(src('assets/web/' + f + '.js'), w);
  w.S = S; w.ServerKeys.attach(S, w.N); return w;
}
(async () => {
  // reading a key: typed first, else a marker; the marker is never saved
  let S = { apiKey: '', nrelKey: 'typed-one', ocmKey: '', fuelKey: '', other: 1 }, w = page({ ids: ['apiKey', 'nrelKey', 'txdot'], at: Date.now() }, S);
  assert.equal(S.apiKey, '@server:apiKey'); assert.equal(S.nrelKey, 'typed-one'); assert.equal(S.ocmKey, ''); assert.equal(S.hereKey, '');
  assert.deepEqual(plain(S), { apiKey: '', nrelKey: 'typed-one', ocmKey: '', fuelKey: '', other: 1, hereKey: '' });
  S.apiKey = S.apiKey; assert.equal(plain(S).apiKey, '', 'copying it back saves nothing'); S.nrelKey = '  '; assert.equal(S.nrelKey, '@server:nrelKey'); S.apiKey = 'mine'; assert.equal(S.apiKey, 'mine'); assert.equal(plain(S).apiKey, 'mine');
  S.added = 2; assert.equal(plain(S).added, 2, 'settings added later are saved too');
  assert.equal(w.ServerKeys.has('txdot'), true); assert.equal(w.ServerKeys.has('ohgo'), false); assert.equal(w.ServerKeys.typed('nrelKey').trim(), '');
  const old = page({ ids: [], at: 0 }, { apiKey: '@server:apiKey' }); assert.equal(old.S.apiKey, '', 'a marker in old settings is dropped');

  // fetching
  const cfg = { companionUrl: 'http://umbrel.tail1234.ts.net:8421', companionToken: 'made-up-token-0000000' };
  w = page(null, Object.assign({}, cfg)); w.answer = () => { w.saved = { ids: ['apiKey', 'evgoApiKey'], at: Date.now() }; return w.saved; };
  let r = await w.ServerKeys.daily(); assert.equal(r.ok, true); assert.deepEqual(w.calls[0], ['serverKeysFetch', 'http://umbrel.tail1234.ts.net:8421/v1/keys', cfg.companionToken]);
  assert.deepEqual(w.events, ['serverkeys']); assert.equal(w.S.apiKey, '@server:apiKey'); assert.match(w.ServerKeys.describe(), /Google Maps, EVgo\. Fetched/);
  await w.ServerKeys.daily(); assert.equal(w.calls.length, 1, 'once a day');
  w.answer = () => { w.saved = { ids: ['evgoApiKey'], at: Date.now() }; return w.saved; }; await w.ServerKeys.refresh(); assert.equal(w.S.apiKey, '', 'removed on the server, gone here');
  for (const code of ['auth', 'old', 'novpn', 'timeout', 'network', 'server', 'store']) { w.answer = () => ({ error: code, code }); r = await w.ServerKeys.refresh(); assert.equal(r.ok, false); assert.match(r.message, /already on this phone stay/); assert.equal(w.ServerKeys.has('evgoApiKey'), true, code); }
  assert(!JSON.stringify(w.log).includes('made-up'), 'no token in the log');
  w.S.companionUrl = ''; r = await w.ServerKeys.refresh(); assert.equal(r.code, 'setup'); await w.ServerKeys.clear(); assert.equal(w.ServerKeys.ids().length, 0);
  w = page({ ids: [], at: Date.now() - 25 * 3600e3 }, Object.assign({}, cfg)); w.answer = () => ({ error: 'network', code: 'network' }); await w.ServerKeys.daily(); assert.equal(w.calls.length, 1, 'a day old: asked again');
  w = page(null, { companionUrl: '', companionToken: '' }); assert.equal(await w.ServerKeys.daily(), null); assert.equal(w.calls.length, 0, 'no companion, no request');

  // EV sources without a key say so, once, and the rest go on
  {
    const ctx = { Map, Set, Date, Math, Number, JSON, Promise, Intl }; ctx.window = ctx; const kv = new Map(), calls = [];
    ctx.__app = { S: { evGuestApps: true, evPriceAgeHours: 24 }, N: { fetchEvGuest() {} }, KV: { get: (n, k) => kv.get(k), put: (n, k, v) => kv.set(k, { v }) } };
    ctx.AltFuel = { netGroup: s => s.group, netEnabled: () => true, compatiblePlugs: () => ['J1772COMBO'] };
    ctx.__trip = { call: async (fn, source, action) => { calls.push([fn, source]); if (fn === 'evGuestConfig') return { enabled: true, evgo: false, chargeway: false, plugshare: false };
      if (source === 'ea' && action === 'near') return { body: JSON.stringify([{ id: 'site', coordinates: { latitude: 35, longitude: -91 } }]) };
      if (source === 'ea') return { body: JSON.stringify({ coordinates: { latitude: 35, longitude: -91 }, pricing: [{ energy: .3, minPower: 1, maxPower: 350, timePeriod: '12am - 12am' }], fixedFees: [{ fee: 0 }], evses: [{ id: '1', connectors: [{ id: '1', standard: 'IEC_62196_T1_COMBO', maxElectricPower: 350000 }] }] }) }; throw Error('asked ' + source); } };
    for (const f of ['evtariffs', 'evguest']) vm.runInNewContext(src('assets/web/' + f + '.js'), ctx);
    const st = (id, group) => ({ st: { id, afdcId: 1, lat: 35, lng: -91, group, plugs: ['J1772COMBO'] }, dc: true });
    let r2 = await ctx.EVGuest.annotate([st('a', 'ea')], {}); assert.deepEqual(plain(r2.notes), [], 'no word about keys these stations don’t need');
    r2 = await ctx.EVGuest.annotate([st('a', 'ea'), st('b', 'evgo'), st('c', 'evgo')], {});
    for (const n of ['EVgo', 'Chargeway', 'PlugShare']) assert.equal(r2.notes.filter(x => x.startsWith(n + ' prices skipped: its key is missing') && /Keys page/.test(x)).length, 1, n);
    assert(!calls.some(c => c[0] === 'fetchEvGuest' && c[1] !== 'ea'), 'nothing is asked without a key');
    assert(![...kv.keys()].some(k => /\|evgo\|/.test(k)), 'not remembered as "no price"');
  }

  // native: where values may go
  const main = src(J + 'MainActivity.java'), keys = src(J + 'ServerKeys.java'), ev = src(J + 'EvAppClient.java'), feeds = src(J + 'KeyedFeeds.java');
  for (const [m, id] of [['fetchHere', 'hereKey'], ['placesFind', 'apiKey'], ['fetchStationRoute', 'nrelKey'], ['computeRoute', 'apiKey'], ['routeSearch', 'apiKey'], ['fetchStationCell', 'apiKey'], ['search', 'apiKey'], ['fetchChargerApi', 'ocmKey'], ['fetchFuel', 'fuelKey']]) {
    const at = main.indexOf('public void ' + m + '('), body = main.slice(at, at + 500); assert(at > 0 && body.includes('keyVault().use(given, "' + id + '")'), m);
  }
  assert(/given\.equals\(MARK \+ id\) \? get\(id\) : ""/.test(keys), 'a marker gives only the key that method is for');
  const bridge = main.slice(main.indexOf('@JavascriptInterface public String serverKeys()'), main.indexOf('@JavascriptInterface public void serverKeysClear'));
  assert(/status\(\)\.toString\(\)/.test(bridge) && !/\.get\(/.test(bridge), 'the page is told ids only');
  assert(/put\("ids", ids\)\.put\("at"/.test(keys) && !/ids\.put\(.*optString/.test(keys));
  assert(/if \(t\.path\.endsWith\("\/v1\/keys"\)\) throw/.test(main), 'the page can’t fetch them through the companion client');
  assert(/AndroidKeyStore/.test(keys) && /AES\/GCM\/NoPadding/.test(keys) && /"server-keys-private"/.test(keys) && !/Log\.|getMessage/.test(keys), 'encrypted, own file, nothing logged');
  assert(/allowBackup="false"/.test(src('AndroidManifest.xml')));
  const backup = main.slice(main.indexOf('JSONObject writeBackup('), main.indexOf('Replace this install')); assert(!/server-keys|shared_prefs|keyVault/.test(backup), 'not in a full backup');
  assert(!/server-keys/.test(main), 'the file is named only in ServerKeys');
  const keyed = main.slice(main.indexOf('public void fetchKeyed('), main.indexOf('0.0.604: keylessgas')); assert(/setInstanceFollowRedirects\(false\)/.test(keyed) && !/getMessage/.test(keyed), 'no redirect, no exception text');
  assert(/current=own\(\);current\.put\(source\+"Auth"/.test(ev), 'the companion’s keys are not copied into the EV store');
  assert(!/bootstrap|EVGO_FIREBASE_CLIENT/.test(ev));

  // the ids agree everywhere
  const known = require('../umbrel-store/gasket-companion/keys.js').KNOWN.map(k => k.id), names = [...src('assets/web/serverkeys.js').split('var NAMES')[1].split('};')[0].matchAll(/(?:'([\w-]+)'|(\w+)): '/g)].map(m => m[1] || m[2]);
  assert.deepEqual(names.slice().sort(), known.slice().sort());
  for (const m of feeds.matchAll(/FEEDS\.put\("([^"]+)", new String\[\]\{"(https:\/\/[^"]+)"/g)) assert(known.includes(m[1]), m[1]);

  if (spawnSync('javac', ['-version']).error) { if (process.env.GASKET_NATIVE_TESTS === '1') throw Error('JDK required'); console.log('Server keys passed (Java: JDK needed, enforced in CI)'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gasket-feeds-')), pkg = path.join(dir, 'com/bensanzone/fuelmap'); fs.mkdirSync(pkg, { recursive: true });
  for (const f of ['KeyedFeeds', 'CompanionHttp']) fs.copyFileSync(path.resolve(J + f + '.java'), path.join(pkg, f + '.java'));
  fs.writeFileSync(path.join(pkg, 'FeedsTest.java'), `package com.bensanzone.fuelmap;
public class FeedsTest { static void ok(boolean b,String m){if(!b)throw new AssertionError(m);}
 public static void main(String[] a) throws Exception {
  ok(KeyedFeeds.url("txdot","a&b=c d").endsWith("?key=a%26b%3Dc+d"),"a key can't add to the address");ok(KeyedFeeds.header("txdot","k")==null,"no header");
  ok(KeyedFeeds.header("nysdot","me:pw")[1].equals("Basic bWU6cHc="),"basic");ok(!KeyedFeeds.url("nysdot","me:pw").contains("pw"),"not in the address");
  ok(KeyedFeeds.header("odot-or","k1")[0].equals("Ocp-Apim-Subscription-Key"),"header");ok(!KeyedFeeds.has("evgoApiKey")&&!KeyedFeeds.has(null),"roads only");
  ok(CompanionHttp.target("GET","http://100.101.102.103:8421/v1/keys").path.equals("/v1/keys"),"keys");
  for(String m:new String[]{"POST","DELETE"})try{CompanionHttp.target(m,"http://100.101.102.103:8421/v1/keys");throw new AssertionError(m);}catch(IllegalArgumentException e){}
 } }`);
  for (const c of [['javac', ['-d', dir, ...['KeyedFeeds', 'CompanionHttp', 'FeedsTest'].map(f => path.join(pkg, f + '.java'))]], ['java', ['-cp', dir, 'com.bensanzone.fuelmap.FeedsTest']]]) { const q = spawnSync(c[0], c[1], { encoding: 'utf8' }); assert.equal(q.status, 0, q.stderr); }
  fs.rmSync(dir, { recursive: true, force: true }); console.log('Server keys passed');
})().catch(e => { console.error(e); process.exit(1); });
