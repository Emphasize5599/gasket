'use strict';
// Home companion at a Tailscale IP over http (http://100.x.y.z:8421): accepted only in Tailscale's ranges, sent through
// the app's own client (Native.companionHttp), which refuses unless Tailscale's VPN is the phone's network.
// Addresses here are made up.
const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const C = require('../assets/web/companion.js');
const tok = 'x'.repeat(32);
const cfg = url => ({ companionUrl: url, companionToken: tok });

// the range: 100.64.0.0 – 100.127.255.255
for (const h of ['100.64.0.0', '100.64.0.1', '100.101.102.103', '100.127.255.255']) assert.equal(C.tailnetIp(h), true, h);
for (const h of ['100.63.255.255', '100.128.0.0', '100.200.1.1', '10.0.0.5', '192.168.1.20', '172.16.0.4', '8.8.8.8', '1.100.64.1', '100.64.1', 'umbrel.local', '']) assert.equal(C.tailnetIp(h), false, h);
assert.equal(C.tailnetIp('[fd7a:115c:a1e0::1]'), true);
assert.equal(C.tailnetIp('[fd7a:115c:a1e0:ab12:4843:cd96:6258:b240]'), true);
assert.equal(C.tailnetIp('[fd7a:115c:a1e1::1]'), false);
assert.equal(C.tailnetIp('[fe80::1]'), false);

// http: only Tailscale IPs and ts.net names
for (const u of ['http://100.64.0.1:8421', 'http://100.127.255.255:8421/', 'http://100.101.102.103:8421', 'http://[fd7a:115c:a1e0::1]:8421']) assert.equal(C.configured(cfg(u)), true, u);
for (const u of ['http://100.63.255.255:8421', 'http://100.128.0.1:8421', 'http://10.0.0.5:8421', 'http://192.168.1.20:8421', 'http://8.8.8.8:8421', 'http://[fd7a:115c:a1e1::1]:8421', 'http://user:pw@100.101.102.103:8421']) assert.equal(C.configured(cfg(u)), false, u);
// https anywhere and ts.net unchanged
for (const u of ['https://8.8.8.8', 'https://100.20.1.1:8421', 'https://192.168.1.20', 'https://gasket.home.example/', 'http://umbrel.tail1234.ts.net:8421']) assert.equal(C.configured(cfg(u)), true, u);
assert.equal(C.configured(cfg('http://evil.ts.net.example.com')), false);
assert.equal(C.pageUrl(cfg('http://100.101.102.103:8421')), 'http://100.101.102.103:8421/');

// sources: the native client checks the VPN; cleartext config still only ts.net
const main = fs.readFileSync('src/com/bensanzone/fuelmap/MainActivity.java', 'utf8');
const http = fs.readFileSync('src/com/bensanzone/fuelmap/CompanionHttp.java', 'utf8');
const nsc = fs.readFileSync('res/xml/network_security_config.xml', 'utf8');
const manifest = fs.readFileSync('AndroidManifest.xml', 'utf8');
const bridge = main.slice(main.indexOf('public void companionHttp('), main.indexOf('public void companionHttpCancel('));
assert(bridge.length > 200, 'companionHttp bridge exists');
assert(/hasTransport\(android\.net\.NetworkCapabilities\.TRANSPORT_VPN\)/.test(bridge), 'requires a VPN network');
assert(/CompanionHttp\.tailnetAddress\(la\.getAddress\(\)\)/.test(bridge), 'requires the VPN to carry a Tailscale address');
assert(bridge.indexOf('novpn') < bridge.indexOf('new java.net.Socket()'), 'refuses before opening any socket');
assert(/net\.bindSocket\(s\)/.test(bridge), 'socket bound to the Tailscale network');
assert(bridge.indexOf('CompanionHttp.target(') < bridge.indexOf('getActiveNetwork'), 'only Tailscale targets are considered');
assert(/ACCESS_NETWORK_STATE/.test(manifest), 'can read the network state');
assert(/cleartextTrafficPermitted="false"/.test(nsc) && (nsc.match(/<domain /g) || []).length === 1 && /ts\.net/.test(nsc), 'cleartext config unchanged');
assert(/b\.length == 4\) return \(b\[0\] & 0xff\) == 100 && \(b\[1\] & 0xc0\) == 0x40/.test(http), 'Java range check 100.64.0.0/10');

// transport: IPs through the native client, everything else through fetch
let fetched = [], natives = [], cancels = [], answer = null;
global.fetch = (url, opts) => { fetched.push(url); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ stores: [], signedIn: true }) }); };
global.Native = {
  companionHttp(id, method, url, token, body, ms) { natives.push({ id, method, url, token, body, ms }); if (answer) setTimeout(() => globalThis.onCompanionHttp(id, answer(method, url)), 1); },
  companionHttpCancel(id) { cancels.push(id); }
};
const gasArgs = { url: 'https://www.google.com/maps/search/gas+stations/@34.74,-92.28,13z' };
(async () => {
  answer = (m, u) => ({ status: 200, body: JSON.stringify(m === 'GET' ? { signedIn: true } : { stores: [{ id: 's1' }] }) });
  let r = await C.read(cfg('http://100.101.102.103:8421'), 'gasweb', gasArgs);
  assert.deepEqual(r, { stores: [{ id: 's1' }] });
  assert.equal(fetched.length, 0, 'no WebView fetch for a Tailscale IP');
  assert.equal(natives[0].method, 'POST'); assert.equal(natives[0].url, 'http://100.101.102.103:8421/v1/read'); assert.equal(natives[0].token, tok);
  assert.deepEqual(JSON.parse(natives[0].body), { key: 'gasweb', args: gasArgs });
  let p = await C.probe(cfg('http://100.101.102.103:8421'));
  assert.equal(p.ok, true); assert.equal(fetched.length, 0); assert.equal(natives[1].method, 'GET'); assert.equal(natives[1].url, 'http://100.101.102.103:8421/v1/status');

  // https and ts.net stay on fetch
  natives = [];
  await C.read(cfg('http://umbrel.tail1234.ts.net:8421'), 'gasweb', gasArgs);
  await C.read(cfg('https://gasket.home.example/'), 'gasweb', gasArgs);
  assert.equal(natives.length, 0); assert.equal(fetched.length, 2);

  // Tailscale off: refused with the message, nothing else
  answer = () => ({ error: 'Turn on Tailscale to reach the companion at a 100.x address', code: 'novpn' });
  r = await C.read(cfg('http://100.101.102.103:8421'), 'gasweb', gasArgs);
  assert.equal(r.code, 'network'); assert.equal(r.error, 'Turn on Tailscale to reach the companion at a 100.x address');
  p = await C.probe(cfg('http://100.101.102.103:8421'));
  assert.equal(p.step, 'vpn'); assert.equal(p.ok, false); assert.match(p.message, /^Turn on Tailscale to reach the companion at a 100\.x address/);
  // other answers
  answer = () => ({ status: 401, body: '' });
  assert.equal((await C.probe(cfg('http://100.101.102.103:8421'))).step, 'auth');
  answer = () => ({ error: 'Home companion could not be reached: ConnectException', code: 'network' });
  assert.equal((await C.probe(cfg('http://100.101.102.103:8421'))).step, 'unreachable');
  answer = () => ({ error: 'Home companion timed out', code: 'timeout' });
  assert.equal((await C.read(cfg('http://100.101.102.103:8421'), 'gasweb', gasArgs)).code, 'timeout');

  // cancelling a read closes its socket
  answer = null; natives = [];
  const ctrl = new AbortController();
  const pending = C.read(cfg('http://100.101.102.103:8421'), 'gasweb', gasArgs, ctrl.signal);
  ctrl.abort();
  assert.deepEqual(await pending, { cancelled: true });
  assert.deepEqual(cancels, [natives[0].id]);

  // an app without the native client: says so, never falls back to fetch
  const N = global.Native; delete global.Native; fetched = [];
  p = await C.probe(cfg('http://100.101.102.103:8421'));
  assert.equal(p.step, 'setup'); assert.match(p.message, /ts\.net/); assert.equal(fetched.length, 0);
  global.Native = N;

  // the Java client itself (JDK: in CI)
  if (spawnSync('javac', ['-version']).error) {
    if (process.env.GASKET_NATIVE_TESTS === '1') throw Error('JDK required');
    console.log('Companion Tailscale IP passed (Java client: JDK needed, enforced in CI)'); return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gasket-cmp-')), pkg = path.join(dir, 'com/bensanzone/fuelmap'); fs.mkdirSync(pkg, { recursive: true });
  fs.copyFileSync(path.resolve('src/com/bensanzone/fuelmap/CompanionHttp.java'), path.join(pkg, 'CompanionHttp.java'));
  fs.writeFileSync(path.join(pkg, 'CompanionHttpTest.java'), `package com.bensanzone.fuelmap;
import java.io.*;import java.net.*;import java.nio.charset.StandardCharsets;
public class CompanionHttpTest {
 static void ok(boolean b,String m){if(!b)throw new AssertionError(m);}
 static void bad(String method,String url){try{CompanionHttp.target(method,url);}catch(IllegalArgumentException e){return;}throw new AssertionError("accepted "+method+" "+url);}
 static byte[] zip(String s) throws Exception {ByteArrayOutputStream b=new ByteArrayOutputStream();try(java.util.zip.GZIPOutputStream z=new java.util.zip.GZIPOutputStream(b)){z.write(s.getBytes(StandardCharsets.UTF_8));}return b.toByteArray();}
 static String packed(byte[] z,String enc,String[] seen) throws Exception {return serve("HTTP/1.1 200 OK\\r\\nContent-Encoding: "+enc+"\\r\\nContent-Length: "+z.length+"\\r\\n\\r\\n"+new String(z,StandardCharsets.ISO_8859_1),seen);}
 static void refused(byte[] z,String enc,String[] seen) throws Exception {try{packed(z,enc,seen);}catch(IOException e){return;}throw new AssertionError("accepted "+enc);}
 static String serve(String answer,String[] seen) throws Exception {
  ServerSocket ss=new ServerSocket(0,1,InetAddress.getLoopbackAddress());
  Thread th=new Thread(()->{try(Socket c=ss.accept()){BufferedReader r=new BufferedReader(new InputStreamReader(c.getInputStream(),StandardCharsets.ISO_8859_1));StringBuilder h=new StringBuilder();String l;int len=0;
   while((l=r.readLine())!=null&&!l.isEmpty()){h.append(l).append('\\n');if(l.toLowerCase().startsWith("content-length:"))len=Integer.parseInt(l.substring(15).trim());}
   char[] b=new char[len];int n=0;while(n<len){int k=r.read(b,n,len-n);if(k<0)break;n+=k;}seen[0]=h.toString();seen[1]=new String(b,0,n);
   OutputStream o=c.getOutputStream();o.write(answer.getBytes(StandardCharsets.ISO_8859_1));o.flush();}catch(Exception e){seen[0]="ERR "+e;}});
  th.start();
  CompanionHttp.Target t=new CompanionHttp.Target(InetAddress.getLoopbackAddress(),ss.getLocalPort(),"100.101.102.103:8421","/v1/read","POST");
  try(Socket s=new Socket()){s.connect(new InetSocketAddress(t.address,t.port),5000);
   CompanionHttp.Result res=CompanionHttp.exchange(s,t,"${tok}","{\\"key\\":\\"gasweb\\"}",System.currentTimeMillis()+10000);th.join();ss.close();return res.status+"|"+res.body;}
 }
 public static void main(String[] a) throws Exception {
  ok(CompanionHttp.tailnetIpv4("100.64.0.0")&&CompanionHttp.tailnetIpv4("100.127.255.255")&&CompanionHttp.tailnetIpv4("100.101.102.103"),"range");
  for(String h:new String[]{"100.63.255.255","100.128.0.0","10.0.0.5","192.168.1.20","8.8.8.8","100.064.0.1","100.64.0","100.64.0.256"})ok(!CompanionHttp.tailnetIpv4(h),"not "+h);
  ok(CompanionHttp.tailnetAddress(InetAddress.getByName("fd7a:115c:a1e0::1")),"v6");ok(!CompanionHttp.tailnetAddress(InetAddress.getByName("fd7a:115c:a1e1::1")),"not v6");
  CompanionHttp.Target t=CompanionHttp.target("POST","http://100.101.102.103:8421/v1/read");ok(t.port==8421&&t.path.equals("/v1/read")&&t.hostHeader.equals("100.101.102.103:8421"),"target");
  ok(CompanionHttp.target("GET","http://[fd7a:115c:a1e0::1]:8421/v1/status").hostHeader.equals("[fd7a:115c:a1e0::1]:8421"),"v6 target");
  bad("POST","http://10.0.0.5:8421/v1/read");bad("POST","http://192.168.1.20:8421/v1/read");bad("POST","http://100.128.0.1:8421/v1/read");bad("POST","https://100.101.102.103:8421/v1/read");
  bad("POST","http://umbrel.example.ts.net:8421/v1/read");bad("GET","http://100.101.102.103:8421/v1/read");bad("POST","http://100.101.102.103:8421/admin");
  ok(CompanionHttp.target("POST","http://100.101.102.103:8421/v1/valhalla/route").path.equals("/v1/valhalla/route"),"truck route");CompanionHttp.target("POST","http://100.101.102.103:8421/v1/valhalla/trace_attributes");CompanionHttp.target("GET","http://100.101.102.103:8421/v1/valhalla/status");
  bad("GET","http://100.101.102.103:8421/v1/valhalla/route");bad("POST","http://100.101.102.103:8421/v1/valhalla/tile");bad("POST","http://10.0.0.5:8421/v1/valhalla/route");bad("POST","http://u:p@100.101.102.103:8421/v1/read");bad("POST","http://100.101.102.103:8421/v1/read?x=1");
  ok(CompanionHttp.target("GET","http://100.101.102.103:8421/v1/keys").path.equals("/v1/keys"),"keys");bad("POST","http://100.101.102.103:8421/v1/keys");
  String[] seen=new String[2];
  String r=serve("HTTP/1.1 200 OK\\r\\nContent-Type: application/json\\r\\nContent-Length: 13\\r\\n\\r\\n{\\"stores\\":[]}",seen);
  ok(r.equals("200|{\\"stores\\":[]}"),"length body: "+r);ok(seen[0].startsWith("POST /v1/read HTTP/1.1\\nHost: 100.101.102.103:8421\\nAuthorization: Bearer ${tok}\\n"),"request: "+seen[0]);ok(seen[1].equals("{\\"key\\":\\"gasweb\\"}"),"body sent");
  r=serve("HTTP/1.1 200 OK\\r\\nTransfer-Encoding: chunked\\r\\n\\r\\n5\\r\\n{\\"a\\":\\r\\n2\\r\\n1}\\r\\n0\\r\\n\\r\\n",seen);ok(r.equals("200|{\\"a\\":1}"),"chunked: "+r);
  r=serve("HTTP/1.1 401 Unauthorized\\r\\nConnection: close\\r\\n\\r\\nno",seen);ok(r.equals("401|no"),"to close: "+r);
  ok(seen[0].contains("\\nAccept-Encoding: gzip\\n"),"asks for gzip: "+seen[0]);
  StringBuilder big=new StringBuilder();for(int i=0;i<200000;i++)big.append("\\u00d1 I 40,");String json=big.toString();r=packed(zip(json),"gzip",seen);ok(r.equals("200|"+json),"unzipped the same");
  refused(zip("{}"),"br",seen);refused(new byte[]{1,2,3,4},"gzip",seen);byte[] cut=java.util.Arrays.copyOf(zip(json),200);refused(cut,"gzip",seen);
  char[] bomb=new char[CompanionHttp.MAX_BODY+1];java.util.Arrays.fill(bomb,'a');refused(zip(new String(bomb)),"gzip",seen);
  try{CompanionHttp.exchange(new Socket(),t,"bad\\r\\ntoken-xxxxxxxx","",System.currentTimeMillis()+1000);throw new AssertionError("header injection");}catch(IllegalArgumentException e){}
 }
}`);
  for (const [cmd, args] of [['javac', ['com/bensanzone/fuelmap/CompanionHttp.java', 'com/bensanzone/fuelmap/CompanionHttpTest.java']], ['java', ['-cp', dir, 'com.bensanzone.fuelmap.CompanionHttpTest']]]) {
    const r = spawnSync(cmd, args, { cwd: dir, encoding: 'utf8', timeout: 60000 }); assert.equal(r.status, 0, r.stdout + r.stderr);
  }
  console.log('Companion Tailscale IP passed (with the Java client)');
})().catch(e => { console.error(e); process.exit(1); });
