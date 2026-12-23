// What you typed in the VIN box is only saved by Look up, and photos, recalls and tire answers redraw the editor at any time.
// A redraw used to empty the box: Look up then said "A VIN is 17 letters", or a failed lookup left you to type it all again.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const ui=require('./onboarding-ui'),VIN='1M8GDM9AXKP042788';
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){
 const p=await b.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.stack));await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await ui(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await p.evaluate(()=>{CarPics.ensure=()=>Promise.resolve();__mocks.siteRead=()=>({error:'none'});const N=__app.N,f=N.fetchJson;window.__asked=[];N.fetchJson=function(id,u){const m=/DecodeVinValuesExtended\/(\w+)/.exec(u);if(m){__asked.push({id,vin:m[1]});return;}return f.apply(this,arguments);};
  const c=Garage.car();Object.assign(c,{entryMode:'custom',addMode:'custom'});delete c.vin;__app.save();Garage.redraw();});
 const box=()=>p.evaluate(()=>{const e=document.getElementById('gVin');return {v:e.value,focus:document.activeElement===e,at:e.selectionStart,msg:document.getElementById('vMsg').textContent};});
 await ui.openTrip(p);await p.click('#gEdit');await p.waitForSelector('.car-edit #gVin');await p.waitForFunction(()=>!Garage.trimBusy());
 // room to type: the middle of the box is the box, not the eye, and all 17 characters fit beside it, whatever the font
 assert.ok(await p.evaluate(()=>{const e=document.getElementById('gVin'),r=e.getBoundingClientRect(),y=document.getElementById('gVinEye').getBoundingClientRect(),g=document.getElementById('gVinGo').getBoundingClientRect();return y.left-r.left>=170&&y.left>r.left+r.width/2+20&&g.right<=innerWidth;}),width+'px: the VIN fits');
 // half typed: the text, the keyboard and the place in it stay
 await p.click('#gVin');await p.keyboard.type(VIN.slice(0,9));await p.keyboard.press('ArrowLeft');await p.evaluate(()=>Garage.redraw());assert.deepEqual(await box(),{v:VIN.slice(0,9),focus:true,at:8,msg:''},width+'px half typed');
 await p.keyboard.press('End');await p.keyboard.type(VIN.slice(9));await p.evaluate(()=>{Garage.redraw();Garage.redraw();});assert.equal((await box()).v,VIN);
 // the redraw lands between leaving the box and Look up
 await p.evaluate(()=>{document.activeElement.blur();Garage.redraw();});assert.deepEqual([(await box()).v,(await box()).focus],[VIN,false],'not focused again once you left it');
 await p.click('#gVinGo');await p.waitForFunction(()=>__asked.length===1);assert.equal(await p.evaluate(()=>__asked[0].vin),VIN,'the VIN you typed is looked up');
 await p.evaluate(()=>Garage.redraw());assert.equal((await box()).v,VIN,'still there while it is looked up');
 // it fails: the VIN and why stay, to try again
 await p.evaluate(()=>onNativeResult(__asked[0].id,{error:'offline'}));await p.waitForFunction(()=>/reach NHTSA/.test(document.getElementById('vMsg').textContent));await p.evaluate(()=>Garage.redraw());let s=await box();assert.equal(s.v,VIN);assert.match(s.msg,/reach NHTSA: offline/);
 await p.click('#gVinGo');await p.waitForFunction(()=>__asked.length===2);await p.evaluate(()=>onNativeResult(__asked[1].id,{body:JSON.stringify({Results:[{ModelYear:'2019',Make:'EXAMPLE',Model:'Coach'}]})}));await p.waitForFunction(v=>Garage.car().vin===v&&!document.querySelector('#gVinGo').disabled,VIN);
 await p.evaluate(()=>Garage.redraw());s=await box();assert.equal(s.v,VIN);assert.doesNotMatch(s.msg,/reach NHTSA/);
 // a VIN the car no longer has isn't brought back: a typed identity detaches it
 await p.fill('#gCustomModel','Other');await p.press('#gCustomModel','Tab');await p.waitForFunction(()=>!Garage.car().vin);assert.equal((await box()).v,'','a detached VIN leaves the box');
 // unsaved text goes with Discard
 await p.fill('#gVin','1M8');await p.click('#gDiscard');await p.waitForSelector('#cfm.on #cfmYes');await p.click('#cfmYes');await p.waitForSelector('.car-edit',{state:'detached'});await p.click('#gEdit');await p.waitForSelector('.car-edit #gVin');assert.equal((await box()).v,'');
 assert.deepEqual(errors,[]);await p.close();
}console.log('a typed VIN, its place and why a lookup failed survive redraws; a detached or discarded one does not come back');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
