// A station under the top bar still counts as in view (owner, 0.0.633): its bubble comes out just below the bar with
// a line back to the spot. The green best one always may, up to o.pullMax others. Stations only under the bottom sheet
// are not in view: not listed and never green. Labels.place runs here on a stand-in map (container px = lat/lng).
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const pt=(x,y)=>({x,y,distanceTo(q){return Math.hypot(q.x-x,q.y-y);}});
const lines=[];
const box={L:{point:pt,polyline:(ll,opt)=>({addTo(){lines.push({ll,opt});}})}};
box.window=box;vm.createContext(box);vm.runInContext(read('assets/web/labels.js'),box);
const {Labels}=box;
const W=360,H=740,map={getSize:()=>pt(W,H),latLngToContainerPoint:c=>pt(c.x,c.y),containerPointToLatLng:p=>({x:p.x,y:p.y})};
const tip=(x,y,pull)=>{const el={offsetWidth:80,offsetHeight:34,style:{}};return {pull,cands:[{x,y}],tip:{options:{},getElement:()=>el,setLatLng(c){this.at=c;}},el};};
const TOP={x:0,y:0,w:W,h:96,cover:true},SHEET={x:0,y:630,w:W,h:110};
const run=(tips,o)=>{lines.length=0;Labels.place(map,tips,Object.assign({passes:1,repair:false,sep:6,dists:[12,28],angles:8,hide:true,routeFree:false,leaders:{clearLayers(){}},obst:[TOP,SHEET]},o));};
const rectOf=t=>{const p=t.tip.at,o=t.tip.options.offset;return {x:p.x+o.x-40,y:p.y+o.y-17,w:80,h:34};};

// the best bubble under the bar: shown below it, joined by a line from its spot
let best=tip(140,30,true);run([best]);
assert.equal(best.el.style.visibility,'','a covered best bubble is shown');
let r=rectOf(best);
assert.ok(r.y>=TOP.y+TOP.h&&r.y<=TOP.y+TOP.h+8,'it sits just below the bar: '+JSON.stringify(r));
assert.ok(r.x<=140&&r.x+r.w>=140,'right under its spot');
assert.equal(lines.length,1,'one leader line');
const [a,b]=lines[0].ll;assert.deepEqual([a.x,a.y],[140,30],'the line starts at the spot');
assert.ok(b.y<=r.y&&b.x>=r.x&&b.x<=r.x+r.w,'and ends on the bubble\'s top edge');

// other covered bubbles: only up to pullMax, the rest hidden as before
const o1=tip(60,40,false),o2=tip(300,40,false);run([o1,o2],{pullMax:1});
assert.deepEqual([o1.el.style.visibility,o2.el.style.visibility].sort(),['','hidden'],'pullMax 1: one comes out, one stays hidden');
run([tip(60,40,false)],{pullMax:0});assert.equal(lines.length,0,'pullMax 0: nothing comes out');
const best2=tip(60,40,true),o3=tip(300,40,false);run([best2,o3],{pullMax:0});
assert.equal(best2.el.style.visibility,'','the best one comes out without pullMax');assert.equal(o3.el.style.visibility,'hidden');

// under the sheet (not a cover): never pulled out, even the best one
const under=tip(180,690,true);run([under],{pullMax:3});
assert.equal(under.el.style.visibility,'hidden','a station under the sheet is not brought up');

// a control right below the bar: the bubble moves aside and its line doesn't run through the control
const BTN={x:100,y:96,w:90,h:50};best=tip(140,30,true);run([best],{obst:[TOP,BTN,SHEET]});
r=rectOf(best);assert.equal(best.el.style.visibility,'');
assert.ok(!(r.x<BTN.x+BTN.w&&BTN.x<r.x+r.w&&r.y<BTN.y+BTN.h&&BTN.y<r.y+r.h),'the bubble avoids the control: '+JSON.stringify(r));
const [a2,b2]=lines[0].ll;assert.ok(!Labels._segRect(pt(a2.x,a2.y),pt(b2.x,b2.y),BTN,0),'its line doesn\'t cross the control');

// an open spot is placed as before: tail, no line
const open=tip(180,300,true);run([open]);
assert.equal(lines.length,0);assert.notEqual(open.tip.options.direction,'center');

// app.js wiring
const app=read('assets/web/app.js');
assert.match(app,/function sheetTop\(\)/);assert.match(app,/function viewBounds\(\)/);
assert.match(app,/function visibleStations\(\)[\s\S]{0,300}viewBounds\(\)/,'the list (and so bestVal) uses the viewed area');
assert.match(app,/\$\('btnArea'\)\.onclick[\s\S]{0,200}map\.getBounds\(\)/,'Search this area still reads the whole map, under the sheet too');
assert.match(app,/var view=function\(\)\{var b=map\.getBounds\(\);/,'and so does Rediscover');
assert.match(app,/pull: !!b\.best/,'the green bubble may come out from under the bar');
assert.match(app,/obst: mapCovers\(\)/);assert.match(app,/pullMax: PULL_MAX/);
assert.match(app,/function topCovers\(pad\)[\s\S]{0,900}cover = true/,'top elements are marked as covers');assert.match(app,/function mapCovers\(\)[\s\S]{0,200}topCovers\(6\)/,'labels use the shared top covers (0.0.636)');
assert.match(app,/again = function \(\) { placeBubsLive\(\); sheetMoved\(true\); };\s*if \(window.ResizeObserver\) { var ro = new ResizeObserver\(again\)/,'measured live on resize');
assert.match(app,/placeBubsLive\(\)/,'and while dragging the sheet');
console.log('Top cover labels: best bubble below the bar with a line; sheet area not in view');
