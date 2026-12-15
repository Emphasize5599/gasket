// Fast source checks normally; CI additionally inspects and verifies BOTH real signed APKs.
const assert=require('node:assert/strict'),fs=require('node:fs'),{spawnSync}=require('node:child_process'),crypto=require('node:crypto');
const gradle=fs.readFileSync('build.gradle','utf8'),script=fs.readFileSync('build.sh','utf8'),workflow=fs.readFileSync('.github/workflows/build-apk.yml','utf8'),readme=fs.readFileSync('README.md','utf8'),manifest=fs.readFileSync('AndroidManifest.xml','utf8');
assert.match(gradle,/splits\s*\{\s*abi\s*\{\s*enable true\s*reset\(\)\s*include 'arm64-v8a', 'x86_64'\s*universalApk true/);
assert(!/versionCodeOverride|abiCodes/.test(gradle),'sideloaded architecture choices use the same version code');
assert.match(script,/for FLAVOR in google libre/);assert.match(script,/for ABI in arm64-v8a universal/);assert.match(script,/build\/outputs\/apk\/\$FLAVOR\/release\/Gasket-\$FLAVOR-\$ABI-release-unsigned\.apk/);assert.equal((script.match(/assembleRelease/g)||[]).length,1,'one Gradle run builds both builds');
// Google = the plain names (existing Obtainium filters follow it); Libre ends in -libre (0.0.583) so it sorts first.
assert.match(script,/APK="Gasket-\$ABI\.apk"; else APK="Gasket-\$ABI-libre\.apk"/);
assert.match(gradle,/flavorDimensions 'map'/);assert.match(gradle,/google \{ dimension 'map'; manifestPlaceholders = \[gasketMapsKey: mapsKey\] \}/);assert.match(gradle,/libre \{ dimension 'map' \}/);
assert.match(workflow,/GASKET_APK_VERIFY=1 node tests\/apk-build\.test\.js/);
assert.match(workflow,/asset="Gasket-\$VERSION-\$abi\.apk"/);
// Obtainium takes the last APK for a new entry: the Google ARM64 one goes up last (like Amidst).
assert.match(workflow,/for abi in arm64-v8a-libre universal-libre universal arm64-v8a; do/);
assert.match(workflow,/GASKET_MAPS_KEY: \$\{\{ secrets\.GASKET_MAPS_KEY \}\}/);assert(!/keyless-test/.test(workflow),'main builds Gasket only; the keyless test app was promoted in 0.0.218');
assert.match(manifest,/package="com\.bensanzone\.fuelmap"/);
const pixelFilter=/^Gasket-\d+\.\d+\.\d+-arm64-v8a\.apk$/,libreFilter=/^Gasket-\d+\.\d+\.\d+-arm64-v8a-libre\.apk$/;
assert(readme.includes(pixelFilter.source),'documented force-ARM64 filter must stay in sync');
assert(readme.includes(libreFilter.source),'documented Libre filter must stay in sync');
const samples=['Gasket-0.0.218-arm64-v8a.apk','Gasket-0.0.218-universal.apk','Gasket-0.0.160-keyless-test-arm64-v8a.apk','Gasket-0.0.159.apk'];
assert.deepEqual(samples.filter(name=>pixelFilter.test(name)),[samples[0]]);
// A release's files as GitHub lists them: by name (0.0.582's API answer was name order, not upload order). The
// existing ARM64 filter picks the Google APK; the Libre filter the Libre one; with the CPU filter or none, the last
// APK left (Obtainium's default for a new entry) is a Google one. 0.0.582's names failed this: Libre ARM64 was last.
const byName=(l)=>l.slice().sort((a,b)=>a<b?-1:a>b?1:0);
const both=byName(['Gasket-0.0.583-arm64-v8a-libre.apk','Gasket-0.0.583-universal-libre.apk','Gasket-0.0.583-universal.apk','Gasket-0.0.583-arm64-v8a.apk']);
assert.deepEqual(both.filter(n=>pixelFilter.test(n)),['Gasket-0.0.583-arm64-v8a.apk']);
assert.deepEqual(both.filter(n=>libreFilter.test(n)),['Gasket-0.0.583-arm64-v8a-libre.apk']);
assert(!/libre/.test(both.at(-1)),'no filter: the last file is a Google one');
const old=byName(['Gasket-0.0.582-libre-arm64-v8a.apk','Gasket-0.0.582-libre-universal.apk','Gasket-0.0.582-universal.apk','Gasket-0.0.582-arm64-v8a.apk']);
// Mirrors the pinned upstream filename algorithm (not an Obtainium device/integration test).
function byArch(names,abis){if(names.length>1)for(const abi of abis){const aliases={'arm64-v8a':['aarch64','arm64'],'armeabi-v7a':['armv7','armeabi'],'x86_64':['x64']};const re=new RegExp('.*(?:'+[abi,...(aliases[abi]||[])].join('|')+').*','i'),filtered=names.filter(n=>re.test(n));if(filtered.length&&filtered.length<names.length){names=filtered;break;}}return names;}
assert.deepEqual(byArch(samples.slice(0,2),['arm64-v8a']),[samples[0]]);
assert.deepEqual(byArch(samples.slice(0,2),['arm64-v8a','armeabi-v7a']),[samples[0]]);
// With no matching ABI, upstream leaves the choice to the user; do not promise an automatic universal fallback.
assert.deepEqual(byArch(samples.slice(0,2),['x86_64']),samples.slice(0,2));
assert.deepEqual(byArch(both,['arm64-v8a']).at(-1),'Gasket-0.0.583-arm64-v8a.apk');
assert.equal(byArch(old,['arm64-v8a']).at(-1),'Gasket-0.0.582-libre-arm64-v8a.apk','the 0.0.582 naming really picked Libre');
if(process.env.GASKET_APK_VERIFY!=='1'){console.log('APK split config and documented Obtainium selection checks passed; signed binaries checked in CI');process.exit(0);}
function run(command,args,binary=false){const result=spawnSync(command,args,{encoding:binary?undefined:'utf8',maxBuffer:64*1024*1024});assert.equal(result.status,0,String(result.stderr||result.error||'')+'\n'+(binary?'':result.stdout));return result.stdout;}
const expected={package:manifest.match(/package="([^"]+)"/)[1],code:manifest.match(/android:versionCode="([^"]+)"/)[1],version:manifest.match(/android:versionName="([^"]+)"/)[1]};
let certificate;const dexBy={};
for(const [flavor,suffix] of [['google',''],['libre','-libre']])for(const [variant,expectedAbis] of [['arm64-v8a',['arm64-v8a']],['universal',['arm64-v8a','x86_64']]]){
 const apk='Gasket-'+variant+suffix+'.apk';assert(fs.statSync(apk).size>0);let dex=dexBy[flavor];
 const entries=run('unzip',['-Z1',apk]).trim().split(/\r?\n/);
 const patched=run('unzip',['-p',apk,'lib/arm64-v8a/liblitertlm_jni.so'],true);
 assert(!entries.includes('lib/arm64-v8a/libGemmaModelConstraintProvider.so'),'experimental provider must not ship in stability build');
 assert(!patched.includes(Buffer.from('gasket_gpu_low_priority_v1')),'experimental JNI must not ship in stability build');
 const notices=run('unzip',['-p',apk,'assets/runtime-notices.txt']);assert(notices.includes('THIRD_PARTY_NOTICE.txt'),'real APK preserves full upstream notices');
 const actualAbis=[...new Set(entries.map(e=>/^lib\/([^/]+)\/[^/]+\.so$/.exec(e)).filter(Boolean).map(m=>m[1]))].sort();assert.deepEqual(actualAbis,expectedAbis,apk);
 assert(entries.includes('assets/runtime-notices.txt'),'full dependency notices preserved');assert(!entries.some(e=>/\.(litertlm|part)$/.test(e)),'no multi-GB model bundled');
 const badging=run('aapt',['dump','badging',apk]),pkg=badging.match(/package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'/);assert(pkg,'package metadata present');assert.deepEqual(pkg.slice(1,4),[expected.package,expected.code,expected.version]);
 assert.match(badging,/sdkVersion:'31'/);assert.match(badging,/targetSdkVersion:'35'/);
 const verification=run('apksigner',['verify','--print-certs',apk]);const certificates=[...verification.matchAll(/certificate SHA-256 digest:\s*([a-f0-9]+)/ig)].map(m=>m[1].toLowerCase());assert(certificates.length>0,'signer certificate verified');if(certificate)assert.deepEqual(certificates,certificate,'both APKs use the same existing signing identity');certificate=certificates;
 run('zipalign',['-c','-P','16','4',apk]);
 const dexFiles=entries.filter(e=>/^classes\d*\.dex$/.test(e)).sort().map(e=>run('unzip',['-p',apk,e],true));
 const hashes=dexFiles.map(b=>crypto.createHash('sha256').update(b).digest('hex'));assert(hashes.length>0);if(dex)assert.deepEqual(hashes,dex,'identical application code in both architectures');dexBy[flavor]=hashes;
 // Google: Maps SDK classes and the key entry in the manifest (the value is never printed). Libre: neither.
 const maps=dexFiles.some(b=>b.includes(Buffer.from('Lcom/google/android/gms/maps/MapView;'))),host=dexFiles.some(b=>b.includes(Buffer.from('Lcom/bensanzone/fuelmap/GoogleMapHost;')));
 const keyed=run('aapt',['dump','xmltree',apk,'AndroidManifest.xml']).includes('com.google.android.geo.API_KEY');
 assert.deepEqual([maps,host,keyed],flavor==='google'?[true,true,true]:[false,false,false],apk+' map build contents');
 console.log(apk+': '+(fs.statSync(apk).size/1e6).toFixed(2)+' MB; ABI, identity, version, signature, alignment, code and notices verified');
}
assert(fs.statSync('Gasket-arm64-v8a.apk').size<fs.statSync('Gasket-universal.apk').size,'ARM64 download must actually be smaller');
assert(fs.statSync('Gasket-arm64-v8a-libre.apk').size<fs.statSync('Gasket-universal-libre.apk').size,'Libre ARM64 download must actually be smaller');
assert.notDeepEqual(dexBy.google,dexBy.libre,'the two builds really differ');
