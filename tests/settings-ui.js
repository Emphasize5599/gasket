// Navigate the real UI; never unhide controls or bypass settings validation.
module.exports=async function(p,group){
 const first=await p.locator('#onboarding').count();if(first)await require('./onboarding-ui')(p);
 if(!await p.locator('#settings:not(.hidden)').count())await p.click('#btnSettings');
 if(await p.locator('#settingsBack:visible').count())await p.click('#settingsBack');
 if(first&&group==='connections'){await p.click('[data-settings-group="map"]');await p.uncheck('[data-k="keylessRegular"]');await p.click('#settingsBack');}
 await p.click('[data-settings-group="'+group+'"]');
 while(await p.locator('.settings-group:not(.hidden) details[data-ux-performance]:not([open])').count())await p.locator('.settings-group:not(.hidden) details[data-ux-performance]:not([open])').first().locator(':scope > summary').click();
};

// Settings → Trip defaults → Edit trip template (0.0.639): the trip planner's steps in template mode, waited on by state.
// step = the step's title (Garage, Route, Parameters, Timing); returns once that step is the one shown.
module.exports.template=async function(p,step){
 await module.exports(p,'trip');
 await p.click('#tplEdit');
 await p.waitForFunction(()=>window.__trip&&__trip.template.on()&&document.body.classList.contains('trip-template'));
 if(step&&step!=='Garage'){await p.click('#tpSteps [data-step][title="'+step+'"]');await p.waitForSelector('#tpSteps .on[title="'+step+'"]');}
};
// Save template: back in Settings → Trip defaults once it is saved.
module.exports.saveTemplate=async function(p){
 await p.click('#tpSteps [data-step][title="Timing"]');await p.waitForSelector('#tpSteps .on[title="Timing"]');
 await p.click('#tNext:has-text("Save template")');
 await p.waitForFunction(()=>!__trip.template.on()&&!document.body.classList.contains('trip-template'));
 await p.waitForSelector('#tplCard');
};

module.exports.openTiles=async function(p,ids){
 for(const id of ids){
  const summaries=p.locator('details:has(#'+id+'):not([open]) > summary:visible');
  while(await summaries.count())await summaries.first().click();
 }
};
