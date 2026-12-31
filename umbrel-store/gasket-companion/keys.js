'use strict';
// API keys the owner keeps on this Umbrel and the Gasket app fetches (GET /v1/keys). Values are never logged, never in an
// error text, and never sent back to the page: it gets the name, the day it was saved and at most the last 4 characters.
// Who can read what: docs/COMPANION.md "Keys".

const fs = require('fs');
const path = require('path');

const FORMAT = 1, MAX_VALUE = 512, MAX_REQUEST = 32 * 1024;

// pair: "user name:password" in one value. whole: nothing of the value is shown, not even its end.
const KNOWN = [
  { id: 'apiKey', group: 'App', name: 'Google Maps', what: 'Faster station search and routes. It is limited to the Gasket app, so it works only there.', url: 'https://developers.google.com/maps/documentation/places/web-service/get-api-key' },
  { id: 'nrelKey', group: 'App', name: 'DOE station finder', what: 'EV and hydrogen stations, without the shared demo limit.', url: 'https://developer.nlr.gov/signup/' },
  { id: 'ocmKey', group: 'App', name: 'Open Charge Map', what: 'More chargers.', url: 'https://openchargemap.org/site/develop/api' },
  { id: 'hereKey', group: 'App', name: 'HERE', what: 'Traffic forecasts and toll prices.', url: 'https://platform.here.com/' },
  { id: 'fuelKey', group: 'App', name: 'Fuel API', what: 'Car pictures in your paint color.', url: 'https://fuelapi.com/demo' },
  { id: 'txdot', group: 'Road closures', name: 'Texas (DriveTexas)', what: 'Closures and road works in Texas.', url: 'https://api.drivetexas.org/' },
  { id: 'cotrip', group: 'Road closures', name: 'Colorado (COtrip)', what: 'Closures and road works in Colorado.', url: 'https://manage-api.cotrip.org/subscriber/subscription' },
  { id: 'ohgo', group: 'Road closures', name: 'Ohio (OHGO)', what: 'Closures and road works in Ohio.', url: 'https://publicapi.ohgo.com/accounts/registration' },
  { id: 'vdot', group: 'Road closures', name: 'Virginia (SmarterRoads)', what: 'Closures and road works in Virginia.', url: 'https://smarterroads.vdot.virginia.gov/register' },
  { id: 'odot-or', group: 'Road closures', name: 'Oregon (ODOT)', what: 'Closures and road works in Oregon.', url: 'https://apiportal.odot.state.or.us/' },
  { id: 'ncdot', group: 'Road closures', name: 'North Carolina (DriveNC)', what: 'Closures and road works in North Carolina.', url: 'https://www.drivenc.gov/developers/doc' },
  { id: 'nysdot', group: 'Road closures', name: 'New York (NYSDOT)', what: 'Closures and road works in New York. Paste it as user name:password.', pair: true, whole: true, url: 'https://docs.google.com/forms/d/e/1FAIpQLScnYcXUYMvsfsVw5pBs2l_oZCqczxaepFVlgEJAP4aP3aASjw/viewform' },
  { id: 'idot', group: 'Road closures', name: 'Illinois (IDOT)', what: 'Closures and road works in Illinois.', url: 'https://wzad-idot.illinois.gov/cwz/api-key/' },
  { id: 'iltollway', group: 'Road closures', name: 'Illinois Tollway', what: 'Road works on the Illinois Tollway.', url: 'https://tims2go.tollway.state.il.us/' },
  { id: 'paturnpike', group: 'Road closures', name: 'Pennsylvania Turnpike', what: 'Road works on the Pennsylvania Turnpike.', url: 'https://datahub.transportation.gov/d/69qe-yiui' },
  { id: 'mdot', group: 'Road closures', name: 'Michigan (MDOT)', what: 'Closures and road works in Michigan.', url: 'https://www.michigan.gov/mdot/travel/safety/efforts/its/its-data' },
  { id: 'massdot', group: 'Road closures', name: 'Massachusetts (MassDOT)', what: 'Closures and road works in Massachusetts.', url: 'https://api-app.massdot-swzm.com/' },
  { id: 'wydot', group: 'Road closures', name: 'Wyoming (WYDOT)', what: 'Closures and road works in Wyoming.', url: 'https://sdx.trihydro.com/' },
  { id: 'az511', group: 'Road closures', name: 'Arizona (AZ511)', what: 'Closures in Arizona.', url: 'https://az511.com/developers/doc' },
  { id: 'ga511', group: 'Road closures', name: 'Georgia (511GA)', what: 'Closures in Georgia.', url: 'https://511ga.org/developers/doc' },
  { id: 'udot', group: 'Road closures', name: 'Utah (UDOT Traffic)', what: 'Closures in Utah.', url: 'https://www.udottraffic.utah.gov/developers/doc' },
  { id: 'nvroads', group: 'Road closures', name: 'Nevada (NVroads)', what: 'Closures in Nevada.', url: 'https://www.nvroads.com/developers/doc' },
  { id: 'mtc511', group: 'Road closures', name: 'San Francisco Bay Area (511.org)', what: 'Closures around San Francisco.', url: 'https://511.org/open-data/token' },
  { id: 'nps', group: 'Road closures', name: 'National Park Service', what: 'Closed park roads.', url: 'https://www.nps.gov/subjects/developer/get-started.htm' },
  { id: 'evgoApiKey', group: 'EV prices', name: 'EVgo', what: 'EVgo prices. This is the EVgo app\'s own key; EVgo has no sign-up for one.', url: '' },
  { id: 'chargewayApiKey', group: 'EV prices', name: 'Chargeway key', what: 'Chargeway prices, with the token below. The Chargeway app\'s own key; no sign-up.', url: '' },
  { id: 'chargewayApiToken', group: 'EV prices', name: 'Chargeway token', what: 'Goes with the Chargeway key.', url: '' },
  { id: 'plugshareBasic', group: 'EV prices', name: 'PlugShare', what: 'PlugShare prices. The PlugShare app\'s own sign-in; no sign-up.', whole: true, url: '' }
];
const BY_ID = new Map(KNOWN.map((k) => [k.id, k]));

function problem(id, value) {
  const k = BY_ID.get(id);
  if (!k) return 'Unknown key name';
  if (typeof value !== 'string' || value.length < 4) return k.name + ': that is too short for a key';
  if (value.length > MAX_VALUE) return k.name + ': that is too long for a key';
  // a password may hold a space; anything outside plain ASCII could not be sent in a request header
  if (!(k.pair ? /^[\x20-\x7e]+$/ : /^[\x21-\x7e]+$/).test(value)) return k.name + ': a key has no spaces, line breaks or special letters';
  if (k.pair && !/^[^:]+:.+$/.test(value)) return k.name + ': paste it as user name:password';
  return null;
}

/** "id=value" lines. A line it can't use is named by its number only: the line itself may hold a key. */
function parseLines(text) {
  const set = {}, bad = [];
  String(text || '').split(/\r\n|\r|\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t || t[0] === '#') return;
    const at = t.indexOf('='), id = at > 0 ? t.slice(0, at).trim() : '', value = at > 0 ? t.slice(at + 1).trim().replace(/^(["'])(.*)\1$/, '$2') : '';
    if (!BY_ID.has(id) || problem(id, value)) { bad.push(i + 1); return; }
    set[id] = value;
  });
  return { set, bad };
}

function createKeys(file) {
  /** Throws (without the file's content) when the file is there but unreadable: the phone must not take that for "all removed". */
  function load() {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw new Error('The saved keys could not be read'); }
    let j = null;
    try { j = JSON.parse(text); } catch (e) { /* below */ }
    if (!j || j.format !== FORMAT || !j.keys || typeof j.keys !== 'object') throw new Error('The saved keys could not be read');
    const out = {};
    for (const [id, e] of Object.entries(j.keys)) if (BY_ID.has(id) && e && !problem(id, e.v)) out[id] = { v: e.v, t: Number(e.t) || 0 };
    return out;
  }
  function store(keys) {
    const tmp = file + '.new';
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.rmSync(tmp, { force: true }); // so the mode below applies
    const fd = fs.openSync(tmp, 'wx', 0o600);
    try { fs.writeSync(fd, JSON.stringify({ format: FORMAT, keys })); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  }
  return {
    /** For the page: no values. */
    list() {
      const keys = load();
      return KNOWN.map((k) => {
        const e = keys[k.id];
        return { id: k.id, group: k.group, name: k.name, what: k.what, url: k.url, pair: !!k.pair, saved: e ? e.t : null, end: e && !k.whole && e.v.length >= 16 ? e.v.slice(-4) : '' };
      });
    },
    /** For the phone. */
    values() {
      const keys = load(), out = {};
      for (const id of Object.keys(keys)) out[id] = keys[id].v;
      return { version: FORMAT, keys: out };
    },
    set(values, now) {
      for (const id of Object.keys(values)) { const p = problem(id, values[id]); if (p) return p; }
      const keys = load();
      for (const id of Object.keys(values)) keys[id] = { v: values[id], t: now || Date.now() };
      store(keys);
      return null;
    },
    remove(id) {
      if (!BY_ID.has(id)) return 'Unknown key name';
      const keys = load();
      if (keys[id]) { delete keys[id]; store(keys); }
      return null;
    }
  };
}

module.exports = { KNOWN, MAX_REQUEST, createKeys, parseLines, problem };
