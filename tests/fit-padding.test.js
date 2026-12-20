// Owner (0.0.636): "on certain views, centering the route does not take the position of the api request counter
// tile". Every fit on the main map pads for what covers its top, measured live (app.js fitPadding over topCovers,
// the same covers the labels use), and the trip route fits again when that changes size.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const app=read('assets/web/app.js'),trip=read('assets/web/tripui.js'),alt=read('assets/web/altfuel.js');
const topCovers=/function topCovers\(pad\) \{[\s\S]*?\n  \}/.exec(app);
assert(topCovers,'topCovers exists');
for(const id of ['apiCount','status','btnArea','wmCheck','btnMode','grades','btnRefresh','btnSettings'])assert.match(topCovers[0],new RegExp("\\$\\('"+id+"'\\)"),id+' counts as a top cover');
assert.match(topCovers[0],/\.task-hub/);assert.match(topCovers[0],/--st/,'the status-bar strip counts');
assert.match(topCovers[0],/visibility !== 'hidden'/,'invisible elements don\'t count');
assert.match(app,/function mapCovers\(\) \{[\s\S]{0,200}topCovers\(6\)/,'labels and fits share one list');
const fp=/function fitPadding\(o\) \{[\s\S]*?\n  \}/.exec(app);assert(fp);
assert.match(fp[0],/topCovers\(0\)/);assert.match(fp[0],/sheetTop\(\)/,'default bottom: the station list sheet');
assert.match(app,/fitPadding: fitPadding/,'on __app for tripui and altfuel');
// every main-map fit uses it; no fixed top padding left
assert.match(trip,/function fitRoute\(animate\) \{[\s\S]{0,400}map\.fitBounds\(routeBounds, Object\.assign\(A\.fitPadding\(/);
assert.match(trip,/map\.flyToBounds\(L\.latLngBounds\(ll\), Object\.assign\(A\.fitPadding\(/);
assert.doesNotMatch(trip,/\bmap\.(fitBounds|flyToBounds)\([^;]*paddingTopLeft/,'no fixed top padding on the main map');
assert.match(alt,/map\.fitBounds\(L\.latLngBounds\(h2List[^\n]{0,160}A\.fitPadding/,'hydrogen stations fit below the covers too');
// the main map's fits are only these three; other fits are small maps inside pages, which sit above the top bar
const mainFits=[...[app,trip,alt].join('\n').matchAll(/\bmap\.(fitBounds|flyToBounds)\(/g)].length;
assert.equal(mainFits,3,'main-map fits: fitRoute, the selected stretch, hydrogen stations');
// re-fit when the counter (or anything on top) changes size, unless the user moved the map
assert.match(trip,/new ResizeObserver\([\s\S]{0,400}!userMoved && routeBounds[\s\S]{0,80}fitRoute\(false\)/);
assert.match(trip,/\['apiCount', 'wmCheck'\]\.forEach\(function \(id\) \{ if \(\$\(id\)\) ro\.observe/);
console.log('Fit padding: main-map fits pad for the live top covers, including the API request counter');
