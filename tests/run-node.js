// Bounded parallel tests. Failed output is retained and any failure fails the runner.
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const release=['rest-access-cancel-ui','tripdates','old-rest-trip-ui','restweather','restweather-ui','saved-rest-review-ui','window-rest-delta-ui','tirerack','keylessgas','keyless-discovery-ui','saved-prices','map-refresh','refresh-keeps-stations-ui','slow-start-ui','drawarea','drawarea-ui','best-green-ui','gmap','gmirror-ui','labelanim-ui','map-known-pan','picture-storage','tires','keyless-parallel','gas-batch','gasweb-signedin','companion-server','companion-keys','server-keys','server-keys-ui','no-committed-keys','companion-client','companion-probe','companion-signin','valhalla-app','valhalla-bans','valhalla-companion','companion-tailnet-ip','companion-tabs','companion-taskreset','companion-netwatch','slow-link','map-tiers','map-tiers-ui','tolls','tolls-ui','backup-io','saved-partial-search','vinscan','vinscan-ui','tank-answer-ui','pricehistory','fuel-grades','keyless-discovery','walmart-keyless','climate','pricing','routes-limit','worker-pool','speed-settings','speed','trip','limits','discovery-log','routewx','weathernet','speed-nokey','tile-hazards','vin-trim','oemvin','oemvin-ui','recall-check','background-search'];
release.push('tire-axles','tire-scale','demo-details-ui','demo-fleet','demo-fleet-ui','nhtsa-reader','editor-tires','hazard-prefetch','styled-tire-flow','trailer-editor','vehicle-catalog','nhtsa-catalog','setup-demo');
release.push('carpics','carpics-download','car-photo-picker','recalls-nhtsa','car-search-name','fuel-angles','car-rotation-ui','car-photo-fallback','car-photo-fallback-ui','car-photo-samelook','tire-fuel','tire-fuel-ui','tesla-premium','evspecs','dc-charging-ui','charge-curve','dc-curve-ui');
release.push('citgo-trip','scan-audit','citgo-trip-ui');
release.push('vin-feedback','roadside-cash','restweatherchart','brand-match');
release.push('station-reconcile','map-scan-merge');
release.push('routechoices','routechoices-ui','vehicle-required','vehicle-identity-edit');
release.push('adaptive-readers');
release.push('tire-estimate-ui','planner-worker');
release.push('planner-queue','uiwork','ui-background-input','rest-controller-ui','planner-retention','reader-retention');
release.push('map-zoom','gsnap');
release.push('top-cover-labels','top-cover-labels-ui');
release.push('hazard-zones');
release.push('tasks','gemma','gemma-ui');
release.push('gemma-cache');
release.push('gemma-processor','gemma-processor-ui');
release.push('gemma-gpu-support');
release.push('gemma-stability');
release.push('gemma-reuse');
release.push('reader-resources');
release.push('ev-discovery','ev-discovery-ui','ev-destination','ev-flow-ui','evprices','charger-download');
release.push('ev-feasibility','tripstorage','charger-first-trip','autotrip','autotrip-ui');
release.push('price-refresh-plan');
release.push('arrival-choice');
release.push('leave-trip','leave-trip-ui','leave-trip-truck-ui');
release.push('cheap-near-ends');
release.push('trip-file');
release.push('trip-prefs');
release.push('minfill','def','defcar');
release.push('driving-hours','driving-hours-ui','window-stale-ui','trip-template','trip-template-ui','trip-templates','trip-templates-ui','template-fixed-ui','end-fill-near','end-fill-ui','head-back-ui','share-times-ui','daytimerest','daytime-rests-ui','phev-trip','phev-trip-ui','station-scout','station-scout-ui','truck-route','bus-route','bus-route-ui','truck-roads','low-bridges','bridge-map','under-map', 'bridge-weights','bridge-axles','bridge-updates','truck-rail','truck-bans','trip-conditions','weather-speed','rail-bridges','truck-drive','truck-route-ui','truck-roads-ui','truck-tolls-ui','truck-roads-trips-ui','back-roads-ui','truck-rail-ui','truck-bans-ui','trip-conditions-ui');
release.push('load-fuel','road-conditions');
release.push('plannedtrip','plannedtrip-ui','routepositions','tripstops','saved-rest-ui','saved-rest-compare-ui','rest-closure-ui');
release.push('departure-summary','rest-vehicle-ui','rest-chargers-ui','menu-design-ui');
release.push('evprices-recovery','evprices-ui');
release.push('chargerdata','chargerdata-ui');
release.push('ev-price-policy');
release.push('evtariffs','evguest','evguest-ui','evguest-parallel','guest-source-gate');
release.push('onboarding-preferences','onboarding-connections','chargepoint-retry','chargepoint-retry-ui');
release.push('visual-diagnostics');
release.push('api-meter-ui');
release.push('trims');
release.push('fresh-car-lookups','ai-defaults','debug-log');
release.push('erase-logging','brave-reader','brave-verification','forget-stations-ui','epa-archive','epa-archive-ui','plan-traffic-opts');
release.push('tire-date-layout');
release.push('wet-tire-route');
release.push('hazard-warning-matrix');
release.push('vehicle-weather');
release.push('vehicle-weather-ui');
release.push('route-memory-ui');
release.push('ui-flow');
release.push('severity');
release.push('severity-bulk');
release.push('lightweight-gpu');
release.push('recall-rating-ui');
release.push('apk-build');
release.push('vehiclecompare','vehiclecompare-ui');
release.push('vehiclequeue','tripeta','tripnotifications');
release.push('batch-policy','batch-price-cache','stationstore','station-grid','cell-reuse','cell-reuse-ui','xom-reader');
release.push('propulsion','propulsion-ui');
release.push('menu-labels');
release.push('energygraph');
release.push('chargepoint-loading');
release.push('startup-ui');
release.push('kv-store','traffic','traffic-ui','timewindows','windowplanning-ui','traffic-energy','traffic-energy-ui','hourly-weather','hourly-approval-ui','basic-trip-ui','window-recommendations','window-performance','slow-planning','window-form-ui','planning-policy','planning-policy-ui');
release.push('datetimepicker','hazard-decline','hazard-decline-ui','no-ac-decline','no-ac-decline-ui','summary-map-scroll-ui');
release.push('carorder','car-order-ui','trim-before-engine-ui','epa-first-pick-ui','gas-menus-ui','lookup-status-ui','steady-tap-ui');
release.push('phev','phev-ui','epa-offline-ui');
release.push('restscreen','rest-tools-ui','no-trim-ui','car-editor-taps-ui','car-editor-picture-error-ui','routedusk','route-dusk-ui','rest-draft-work','offline-timezones','restimagery','restaccess','rest-access-ui','rest-persistence-ui','ignored-stations-ui','traffic-analysis-reuse','rest-render-work','rest-cache-policy','rest-links-prices-ui','userrestprice','userrestprice-ui');
release.push('campprice','rest-bounds','rest-prices-ui','projection-memo');
release.push('rest-browse-policy-ui','rest-price-dist','rest-traffic-leg','rest-tolerance-ui','rest-departure-anchors','rest-departure-ui','rest-reco-restart','rest-suggestion-progress','rest-suggestion-budget','rest-forecast-mode-ui','rest-forecast-background-ui');
release.push('restrooms','restrooms-ui','googletraffic','googletraffic-ui','traffic-approximate','restplaces','restplace','restmaps','restmaps-reader','restmaps-pick','resttiming','stopclock','restui','restplan','window-review-restart','recreation','recreation-ui','trafficflow-cache','traffic-lookahead','rest-leg-choices','campendium-reader','trafficcache','trafficpolicy','traffic-presets-ui','overnight','overnight-ui','window-schedule-touch-ui','window-schedule-follow-ui','window-schedule-sun-ui','window-schedule','window-plan-consistency','window-ev-estimate-ui','window-night-flow-ui','first-night-rests','windowclock','ridb','ridb-ui');
release.push('fit-padding','fit-padding-ui');
release.push('rig','trailer-side-ui','towing-mileage-ui','new-vehicle-ui','vehicle-use','commercial-data','vehicle-use-ui','half-typed-ui','vin-typed-redraw-ui','towing-range','towing-range-ui');
release.push('ev','closed-bridges','length-limits','length-detours','length-limits-ui','road-closures','road-closures-ui','road-data','fuelgauge','gmaps-steps','legal','routes-budget','saved-other-route','typed-stops','gemma-native');
// A test nobody lists never runs (closed-bridges, 0.0.695): say so instead.
const unlisted=fs.readdirSync(__dirname).filter(f=>f.endsWith('.test.js')).map(f=>f.slice(0,-8)).filter(t=>!release.includes(t));if(unlisted.length&&process.argv.includes('--release')){console.error('Not in the release list of tests/run-node.js: '+unlisted.join(', '));process.exit(2);}
const args=process.argv.slice(2),all=args.includes('--all'),names=all?fs.readdirSync(__dirname).filter(f=>f.endsWith('.test.js')).map(f=>f.slice(0,-8)):args.includes('--release')?release:args.filter(a=>!a.startsWith('--'));
if(!names.length){console.error('Use --release, --all, or test names without .test.js');process.exit(2);}
for(const name of names)if(!/^[a-z0-9-]+$/.test(name)||!fs.existsSync(path.join(__dirname,name+'.test.js'))){console.error('Unknown test: '+name);process.exit(2);}
// --shard=i/n (CI): split the list into n parts of similar total time (tests/durations.json).
const shardArg=args.find(a=>a.startsWith('--shard='));if(shardArg){const m=/^--shard=(\d+)\/(\d+)$/.exec(shardArg),i=m&&+m[1],n=m&&+m[2];if(!m||i<1||i>n){console.error('Use --shard=i/n');process.exit(2);}
const time=JSON.parse(fs.readFileSync(path.join(__dirname,'durations.json'),'utf8')),cost=t=>time[t]||3,load=Array(n).fill(0),part=Array.from({length:n},()=>[]);
for(const t of [...names].sort((a,b)=>cost(b)-cost(a))){const k=load.indexOf(Math.min(...load));load[k]+=cost(t);part[k].push(t);}const mine=new Set(part[i-1]);names.splice(0,names.length,...names.filter(t=>mine.has(t)).sort((a,b)=>(cost(b)>60)-(cost(a)>60)));}   // list order inside a part (all the slowest at once overload a runner), but a test over a minute starts first
const concurrency=Math.max(1,Math.min(4,Math.floor(Number(process.env.TEST_JOBS)||3))),started=Date.now();let next=0,failed=false;
async function lane(){while(next<names.length){const name=names[next++],at=Date.now();await new Promise(resolve=>{const child=spawn(process.execPath,[path.join(__dirname,name+'.test.js')],{cwd:path.resolve(__dirname,'..'),env:process.env,stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);child.on('error',e=>{output+=e.message;});child.on('close',code=>{const ok=code===0,skipped=ok&&output.includes('Native Routes gate test needs a JDK; enforced in CI');failed=failed||!ok;console.log((skipped?'SKIP ':ok?'PASS ':'FAIL ')+name+' ('+((Date.now()-at)/1000).toFixed(1)+'s)');if(!ok||skipped||process.env.TEST_VERBOSE)process.stdout.write(output);resolve();});});}}
Promise.all(Array.from({length:concurrency},lane)).then(()=>{console.log(names.length+' tests in '+((Date.now()-started)/1000).toFixed(1)+'s · '+concurrency+' jobs');process.exitCode=failed?1:0;});
