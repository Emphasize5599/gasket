'use strict';
// Fails when something that looks like a key, token or password is in a file git tracks (or would add). It names the file, line
// and kind, never the text. A made-up value for a test: use words ("made-up-key"), or build it from two pieces.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const KINDS = {
  'Google key': /AIza[\w-]{35}/,
  'GitHub token': /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_\w{40,})/,
  'AWS key': /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  'Slack token': /\bxox[abeprs]-[\w-]{10,}/,
  'Stripe key': /\b[sr]k_(?:live|test)_\w{16,}/,
  'sk- key': /\bsk-[A-Za-z0-9_-]{20,}/,
  'Hugging Face token': /\bhf_[A-Za-z0-9]{30,}/,
  'JSON web token': /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/,
  'private key': /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  'Basic sign-in': /\bBasic\s+(?=[A-Za-z0-9+/]*\d)[A-Za-z0-9+/]{16,}={0,2}/,
  'Bearer token': /\bBearer\s+(?=[\w.-]*\d)[A-Za-z0-9._-]{32,}/,
  'named key': /(?:api[_-]?key|api[_-]?token|access[_-]?token|client[_-]?secret|secret|passw(?:or)?d|credential|_KEY|_FIREBASE_CLIENT|Basic)["'\]]?\s*(?:[:=,]|=>)\s*["'](?=[^"']*\d)(?=[^"']*[A-Za-z])[A-Za-z0-9+/_=-]{20,}["']/i,
  'sign-in turned into Base64': /encodeToString\(\s*"[^"]{8,}"\.getBytes/,
  'key in an address': /[?&](?:api[_-]?key|access_token|token|key)=(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{20,}/i
};
// Known and decided, by the SHA-256 of the matched text: anything else in the same file still fails. Say why.
const KNOWN = {
  // Oklahoma's public token: part of the address in the federal work zone registry (data.transportation.gov 69qe-yiui, "needapikey" false). Nobody's private key.
  'assets/web/roadfeeds.js': ['2c37b2d2b1d234231a54568054a490a044ee5a2b6392831227de5d938c46665b']
};
const hash = t => crypto.createHash('sha256').update(t).digest('hex');
function find(text) { const out = []; text.split('\n').forEach((l, i) => { for (const k in KINDS) { const m = KINDS[k].exec(l); if (m) out.push({ line: i + 1, kind: k, hash: hash(m[0]) }); } }); return out; }

// the patterns themselves, on values put together here
const rep = (s, n) => s.repeat(n);
for (const [kind, t] of [['Google key', 'AI' + 'za' + rep('Ab1_', 9).slice(0, 35)], ['GitHub token', 'gh' + 'p_' + rep('a1', 18)], ['AWS key', 'AK' + 'IA' + rep('Z9', 8)], ['private key', '-----BEGIN RSA ' + 'PRIVATE KEY-----'], ['JSON web token', ['ey' + 'Jhbxxxxxxxxx', 'ey' + 'Jzdxxxxxxxxx', rep('q1', 8)].join('.')],
  ['named key', 's.put("chargewayApi' + 'Token", "' + rep('a1b2', 8) + '");'], ['named key', 'WU_' + 'KEY = "' + rep('0f', 16) + '"'], ['Basic sign-in', 'Bas' + 'ic ' + rep('Zm9v1', 5)], ['key in an address', '?access_' + 'token=' + rep('x9', 12)], ['sign-in turned into Base64', 'Base64.encodeToString("someone:word"' + '.getBytes(']])
  if (!find(t).some(x => x.kind === kind)) throw Error('the pattern for ' + kind + ' misses its own example');
for (const t of ['Authorization: Bearer @KEY@', "apiKey: ''", 'made-up-google-key', 'S.apiKey', '?api_key=@KEY@', "placeholder: 'AIza…'"]) if (find(t).length) throw Error('false alarm: ' + t);

const root = path.join(__dirname, '..'), bad = []; let n = 0;
for (const f of execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root, maxBuffer: 1e8 }).toString().split('\0').filter(Boolean)) {
  let b; try { b = fs.readFileSync(path.join(root, f)); } catch (e) { continue; } // deleted, or a folder
  if (b.length > 2e7 || b.subarray(0, 8000).includes(0)) continue; n++;
  for (const x of find(b.toString('latin1'))) if (!(KNOWN[f] || []).includes(x.hash)) bad.push(f + ':' + x.line + ' looks like a ' + x.kind);
}
if (n < 300) throw Error('only ' + n + ' files read');
if (bad.length) { console.error('Keys don’t belong in the repository (keep them on the companion’s Keys page, docs/COMPANION.md):\n' + bad.join('\n')); process.exit(1); }
console.log('No committed keys in ' + n + ' files passed');
