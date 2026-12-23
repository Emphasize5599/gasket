/* Settings > Help & troubleshooting > Demo vehicles: the demo cars in sets (democars.js), added and removed a set at a time. */
(function(root){'use strict';
  function A(){return root.__app;}
  function name(c){return Garage.shortName(c).replace(/ \(demo\)$/,'');}
  function has(id){return A().S.cars.some(function(c){return c.id===id&&Garage.isDemo(c);});}
  function html(){
    var esc=A().esc,all=DemoCars.create(),any=A().S.cars.filter(Garage.isDemo).length;
    return '<p class="lead small keep">Your own vehicles, trips, templates and settings stay as they are.</p>'+DemoCars.SETS.map(function(s){
      var here=s.ids.filter(has).length,left=s.ids.length-here;
      return '<section class="card demo-set" data-demo-set="'+s.id+'"><h3>'+esc(s.label)+'</h3><p class="lead small keep">'+esc(s.note)+'</p><ul class="demo-list">'+s.ids.map(function(id){
        return '<li'+(has(id)?' class="on"':'')+'>'+esc(name(all.filter(function(c){return c.id===id;})[0]))+(has(id)?'<small>In your garage</small>':'')+'</li>';}).join('')+'</ul><div class="demo-btns">'+
        (left?'<button type="button" class="btn primary" data-demo-add="'+s.id+'">'+(here?'Add the other '+(left===1?'one':left):'Add these '+left)+'</button>':'')+
        (here?'<button type="button" class="btn tonal" data-demo-remove="'+s.id+'">Remove</button>':'')+'</div></section>';}).join('')+
      '<button type="button" class="btn tonal danger" id="demoRemoveAll"'+(any?'':' disabled')+'>Remove all demo vehicles'+(any?' ('+any+')':'')+'</button>';
  }
  function open(){
    return A().subPage('Demo vehicles',html(),function(body){
      function draw(){var top=body.scrollTop;body.innerHTML=html();bind();body.scrollTop=top;}
      function set(id){return DemoCars.SETS.filter(function(s){return s.id===id;})[0];}
      function remove(ids,title){A().confirmDel({title:title,body:'Mileage logs and anything you changed on them go too. Your own vehicles stay.',action:'Remove'}).then(function(ok){if(ok){Garage.removeDemo(ids);if(body.isConnected)draw();}});}
      function bind(){
        body.querySelectorAll('[data-demo-add]').forEach(function(b){b.onclick=function(){Garage.installDemo(set(b.dataset.demoAdd).ids);draw();};});
        body.querySelectorAll('[data-demo-remove]').forEach(function(b){b.onclick=function(){var s=set(b.dataset.demoRemove);remove(s.ids,'Remove the '+s.label.toLowerCase()+' demo vehicles?');};});
        body.querySelector('#demoRemoveAll').onclick=function(){remove(null,'Remove all demo vehicles?');};
      }
      bind();
    });
  }
  root.DemoUI={open:open};
})(window);
