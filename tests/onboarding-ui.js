// Fixture setup: activate every real Next handler. Pointer/layout coverage lives in ui-flow.
module.exports=async function(p){
 // Rest search starts by itself only in overnight planning; most fixtures expect the old automatic search.
 await p.addInitScript(()=>{window.__restAutoSearch=true;window.__noLeaveAsk=true;});await p.evaluate(()=>{window.__restAutoSearch=true;window.__noLeaveAsk=true;});
 if(!await p.locator('#onboarding').count())return p.click('#sDone');
 await p.evaluate(()=>{for(let i=0;i<7&&document.getElementById('onboarding');i++){const button=document.getElementById('obExplore')||document.getElementById('obNext');if(!button||button.disabled)throw new Error('Missing onboarding action');button.click();}if(document.getElementById('onboarding'))throw new Error('Onboarding did not finish');});
};

// Settings changed inside a trip stay with that trip (0.0.630). A fixture set in a blank trip and meant to outlast it
// (close, then a saved trip) becomes the user's defaults here, as Settings → Trip defaults would make it.
module.exports.asTripDefaults=p=>p.evaluate(()=>{if(window.TripPrefs)__app.S.tripDefaults=TripPrefs.read(__app.S);});

module.exports.openTrip=async function(p){
 await p.click('#btnTrip');
 const mode=p.locator('#tripModeAdvanced');
 if(await mode.isVisible())await mode.click();
};
