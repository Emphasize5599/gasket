/* Opt-in example vehicles, for trying the app and for testing it. Where every number comes from, and which vehicle tests what:
 * docs/DEMO_FLEET.md. A figure without a source there is marked illustrative, here with "made up".
 * No station, price, route, VIN or recall fixtures belong here, and adding demos never touches trip settings or templates.
 *
 * DemoCars.SETS      the sets Settings offers; STARTER = the four the setup walkthrough adds
 * DemoCars.create(ids)  new copies (all of them, or only these ids)
 * DemoCars.upgrade(cars)  replaces demos from an older version that nobody edited; an edited one stays as it is */
(function(root){'use strict';
  var VERSION=3,STARTER=['demo-prime','demo-ram3500','demo-tesla','demo-mirai'];
  var SETS=[
    {id:'everyday',label:'Everyday',note:'Plug-in hybrid, electric and hydrogen.',ids:['demo-prime','demo-tesla','demo-mirai']},
    {id:'towing',label:'Towing',note:'Pickups with trailers: fifth wheel, goosenecks, camper and enclosed.',ids:['demo-ram3500','demo-silverado','demo-tundra']},
    {id:'trucks',label:'Semis and box trucks',note:'Heavy and light, tall and low, and a gasoline tanker.',ids:['demo-semi','demo-daycab','demo-tanker','demo-npr','demo-f650']},
    {id:'buses',label:'Buses and motorhomes',note:'45 ft coach, 60 ft articulated bus, class A and class C.',ids:['demo-coach','demo-artic','demo-classa','demo-classc']}
  ];
  function trailer(id,name,shape,o){   // o: ft, wide (ft), high (in), lb (loaded), axles, per, size
    return {id:id,name:name,hooked:!!o.hooked,axles:o.axles,per:o.per,size:o.size,type:'Trailer',shape:shape,heightIn:o.high,weightLb:o.lb,geometry:{lengthFt:o.ft,leftFt:o.wide/2,rightFt:o.wide/2,symmetric:true}};
  }
  /* Tires on every new demo: an ordinary, healthy set. Tread, dates and miles are made up on all demos. */
  function tires(size,type,more){return Object.assign({size:size,type:type,warrantyMi:'',tread:{mode:'measure',depth:9,dot:'2224'},spare:{kind:'none'}},more);}
  function alone(ft,lb,wide,propane){return {lengthFt:ft,weightLb:lb,widthIn:wide,hazmat:false,propane:!!propane};}
  function commercial(kind,o){   // what picking it from NHTSA's list would set (vehicleuse.js)
    var big={semi:'semi',straight:'straight',bus:'straight',motorhome:'motorhome'}[kind];
    return Object.assign({use:'commercial',useType:'fuel',useKind:kind,addMode:'custom',entryMode:'custom',type:'truck',trim:'',epa:null,catalog:{source:'nhtsa'},largeVehicle:big},kind==='semi'||kind==='straight'?{commercialTruck:true}:{},o);
  }
  var CAB={auto:false,fanMax:4,rearDefrost:false,seatHeat:true,noFilter:true},NICE={auto:true,dual:true,rearDefrost:true,seatHeat:true};

  function fleet(){
    var cars=[
      // ---------- everyday ----------
      {id:'demo-prime',year:2021,make:'Toyota',model:'Prius Prime',trim:'LE',epaId:'42814',epa:{city:55,hwy:53,comb:54,fuel:'Regular Gasoline'},type:'hybrid',power:'phev',grade:'regular',tank:11.4,
       phevEpa:{evRangeMi:25,kwhPer100mi:25,usableKwh:null,blended:true,csMpg:54,charge240h:2},phev:{evRangeMi:25,kwhPer100mi:25,usableKwh:null,blended:true,csMpg:54,charge240h:2},
       info:{engine:'1.8L Inline 4 Cyl',asp:'na',trans:'ecvt',drive:'fwd',features:['Atkinson cycle','Regenerative braking']},paint:'#457ea2',climate:Object.assign({},NICE,{wheelHeat:true}),
       entries:[{id:'demo-log',date:'2026-10-01',loggedAt:Date.UTC(2026,9,1,18,30),mpg:50.8,kind:'hwy',speed:60}],
       demoFeatures:'plug-in hybrid (electric miles first, then gas) and a mileage log. Tires: new fronts with worn, aging rears (the better pair on the wrong axle).',demoMpg:'The EPA’s. The one log entry is made up.',
       tires:{size:'195/65R15',type:'Grand Touring All-Season',brand:'Bridgestone',model:'Turanza QuietTrack',warrantyMi:80000,tread:{mode:'miles',miles:26000,rotated:'yes',dot:'3125'},corners:{split:true,mode:'depth',lf:{depth:10,dot:'3125'},rf:{depth:10,dot:'3125'},lr:{depth:3,dot:'4419'},rr:{depth:3.5,dot:'4419'}},spare:{kind:'kit'}}},
      ram(),
      {id:'demo-tesla',year:2021,make:'Tesla',model:'Model 3 Long Range AWD',trim:'Long Range',epaId:'43401',epa:{city:100/23.9556,hwy:100/26.5188,comb:100/25.109,fuel:'Electricity',range:353,kwh:{city:23.9556,hwy:26.5188,comb:25.109}},type:'car',power:'ev',grade:'electric',tank:76,dcPack:'m3-lr-2021',dcKw:250,plug:'NACS',adapter:true,
       info:{engine:'Electric motors',trans:'single',drive:'awd',features:['Regenerative braking']},paint:'#d8dce3',climate:Object.assign({},NICE,{sunroof:true}),
       demoFeatures:'charging stops, a measured charging curve, an adapter, no spare. Tires: tread too far apart for all-wheel drive, and one mismatched replacement.',demoMpg:'The EPA’s.',
       tires:{size:'235/45R18',type:'Performance All-Season',brand:'Michelin',model:'Primacy MXM4',tread:{mode:'measure',depth:5,dot:'1821'},corners:{split:true,mode:'depth',lf:{depth:7,dot:'1821'},rf:{depth:7,dot:'1821'},lr:{depth:3,dot:'1821'},rr:{depth:9.5,dot:'1825',brand:'Continental',model:'ProContact RX',type:'Performance All-Season'}},spare:{kind:'none'}}},
      {id:'demo-mirai',year:2021,make:'Toyota',model:'Mirai XLE',trim:'XLE',epaId:'47543',epa:{city:76,hwy:71,comb:74,fuel:'Hydrogen',range:402},type:'car',power:'h2',grade:'hydrogen',tank:5.6,
       info:{engine:'Hydrogen fuel-cell electric motor',trans:'single',drive:'rwd',features:['Regenerative braking']},paint:'#417c62',climate:Object.assign({},NICE,{seatCool:true}),
       demoFeatures:'hydrogen stations, kilograms, and a compact spare. Tires: a general estimate, never rotated, 10-year-old tires and an aging spare.',demoMpg:'The EPA’s.',
       tires:{size:'235/55R19',type:'Touring All-Season',tread:{mode:'miles',miles:38000,rotated:'no',dot:'0716'},spare:{kind:'compact',location:'inside',dot:'0820'}}},

      // ---------- towing ----------
      {id:'demo-silverado',year:2024,make:'Chevrolet',model:'Silverado 2WD',trim:'LT',epaId:'46815',epa:{city:23,hwy:29,comb:26,fuel:'Diesel'},type:'truck',power:'diesel',grade:'diesel',tank:24,
       info:{engine:'3.0L Inline 6 Cyl',asp:'turbo',trans:'auto',drive:'rwd',body:'Pickup',features:['Direct injection']},paint:'#2f4f6f',climate:NICE,
       def:{uses:true},   // no maker's figure for a pickup's DEF use was found: that's left for you
       demoFeatures:'a half-ton diesel with an EPA rating, an enclosed trailer, and DEF still to fill in.',demoMpg:'The EPA’s without a trailer. Towing: 14.3 mpg, measured at the pump by TFLtruck with a 24 ft, 4,000 lb enclosed trailer, on a GMC Sierra 1500 4WD with this engine; 70 mph is their usual test speed.',
       tires:tires('275/60R20','Highway All-Season',{towMode:true,vehicleHeightIn:75.5,vehicleEmptyLb:5000,spare:{kind:'full',location:'under',dot:'2024'},
        trailers:[trailer('demo-enclosed','Enclosed trailer, 24 ft','cargo',{hooked:true,axles:2,per:2,size:'225/75R15',ft:24,wide:8.5,high:114,lb:4000})],
        rigs:{'demo-enclosed':{lengthFt:46,weightLb:9000,widthIn:102,hazmat:false,propane:false,towMpg:14.3,towMph:70}}})},
      {id:'demo-tundra',year:2022,make:'Toyota',model:'Tundra 4WD',trim:'SR5',epaId:'44900',epa:{city:17,hwy:23,comb:19,fuel:'Regular Gasoline'},type:'truck',power:'gas',grade:'regular',tank:32.2,
       info:{engine:'3.4L V6',asp:'turbo',trans:'auto',drive:'4wd',body:'Pickup',features:['Direct injection','Port injection']},paint:'#7a7f86',climate:NICE,
       demoFeatures:'a gas half-ton with a tall camper: air drag, wind, and propane on board.',demoMpg:'The EPA’s without a trailer. Towing: 11.6 mpg, measured by Pickup Truck Talk with a 24 ft, 6,395 lb camper on a hilly 50-mile loop; they drove the climbs at about 55 mph.',
       tires:tires('265/70R18','Highway All-Season',{towMode:true,vehicleHeightIn:78,vehicleEmptyLb:5600,spare:{kind:'full',location:'under',dot:'2022'},
        trailers:[trailer('demo-camper','Travel trailer, 24 ft','camper',{hooked:true,axles:2,per:2,size:'225/75R15',ft:24,wide:8,high:134,lb:6395})],
        rigs:{'demo-camper':{lengthFt:45,weightLb:12000,widthIn:96,hazmat:false,propane:true,towMpg:11.6,towMph:55}}})},

      // ---------- semis and box trucks ----------
      commercial('semi',{id:'demo-semi',nick:'Semi, 80,000 lb and 13 ft 6 in',year:2024,make:'Freightliner',model:'Cascadia',power:'diesel',grade:'diesel',tank:240,obs:{city:6,hwy:9.5},
       info:{engine:'Detroit DD15 Inline 6 Cyl',asp:'turbo',trans:'amt',drive:'rwd',body:'Truck-Tractor',features:['Direct injection']},paint:'#8c1d18',climate:CAB,def:{uses:true,useMode:'pct',usePct:3,tankGal:23,levelPct:60,lowPct:10},
       demoFeatures:'the biggest ordinary truck: low bridges, weight, truck bans, weigh stations, a DEF refill. A low flatbed is saved with it.',demoMpg:'Average flat-road mileage of loaded semis at 65 mph (Oak Ridge National Laboratory, 2006–08 trucks): 7.9 mpg near 73,000 lb with the van. Without a load it uses their 34,000 lb figure, 9.5. City is made up.',
       tires:tires('295/75R22.5','Commercial All-Season',{towMode:true,vehicleHeightIn:156,vehicleEmptyLb:19000,
        trailers:[trailer('demo-van53','53 ft dry van','van',{hooked:true,axles:2,per:4,size:'295/75R22.5',ft:53,wide:8.5,high:162,lb:61000}),trailer('demo-flat48','48 ft flatbed, loaded low','flatbed',{axles:2,per:4,size:'255/70R22.5',ft:48,wide:8.5,high:100,lb:50000})],
        rigs:{'':alone(28,19500,102),'demo-van53':{lengthFt:72,weightLb:80000,widthIn:102,hazmat:false,propane:false,towMpg:7.9,towMph:65,towMpgWeightLb:73200},'demo-flat48':{lengthFt:68,weightLb:69000,widthIn:102,hazmat:false,propane:false}}})}),
      commercial('semi',{id:'demo-daycab',nick:'Day cab, light and low',year:2024,make:'Freightliner',model:'Cascadia',power:'diesel',grade:'diesel',tank:120,obs:{city:6,hwy:9.5},
       info:{engine:'Detroit DD13 Inline 6 Cyl',asp:'turbo',trans:'amt',drive:'rwd',body:'Truck-Tractor',features:['Direct injection']},paint:'#e8e4da',climate:CAB,def:{uses:true,useMode:'pct',usePct:3,tankGal:13,levelPct:20,lowPct:10},
       demoFeatures:'the same make of truck, light and low: roads closed only by height or weight open up. Low DEF at the start.',demoMpg:'9.5 mpg: flat-road average of semis near 34,300 lb at 65 mph (Oak Ridge National Laboratory). City is made up.',
       tires:tires('295/75R22.5','Commercial All-Season',{towMode:true,vehicleHeightIn:120,vehicleEmptyLb:17000,
        trailers:[trailer('demo-flat-light','48 ft flatbed, light load','flatbed',{hooked:true,axles:2,per:4,size:'255/70R22.5',ft:48,wide:8.5,high:96,lb:17300})],
        rigs:{'':alone(23,17500,102),'demo-flat-light':{lengthFt:62,weightLb:34300,widthIn:102,hazmat:false,propane:false,towMpg:9.5,towMph:65,towMpgWeightLb:34300}}})}),
      commercial('semi',{id:'demo-tanker',nick:'Gasoline tanker (hazmat)',year:2024,make:'Freightliner',model:'Cascadia',power:'diesel',grade:'diesel',tank:120,obs:{city:6,hwy:9.5},
       info:{engine:'Detroit DD13 Inline 6 Cyl',asp:'turbo',trans:'amt',drive:'rwd',body:'Truck-Tractor',features:['Direct injection']},paint:'#b8bcc2',climate:CAB,def:{uses:true,useMode:'pct',usePct:3,tankGal:13,levelPct:80,lowPct:10},
       demoFeatures:'hazardous material: tunnels and roads closed to it.',demoMpg:'7.9 mpg near 73,000 lb at 65 mph: the same Oak Ridge average, which is for semis in general, not tankers. City is made up.',
       tires:tires('295/75R22.5','Commercial All-Season',{towMode:true,vehicleHeightIn:120,vehicleEmptyLb:17000,
        trailers:[trailer('demo-tank','Petroleum tank, 9,500 gal','tank',{hooked:true,axles:2,per:4,size:'11R24.5',ft:45,wide:8,high:126,lb:63000})],
        rigs:{'':alone(23,17500,102),'demo-tank':{lengthFt:59,weightLb:80000,widthIn:102,hazmat:true,propane:false,towMpg:7.9,towMph:65,towMpgWeightLb:73200}}})}),
      commercial('straight',{id:'demo-npr',year:2023,make:'Isuzu',model:'NPR-HD',power:'gas',grade:'regular',tank:38.6,obs:{city:8,hwy:12},
       info:{engine:'6.6L V8',asp:'na',trans:'auto',drive:'rwd',body:'Truck',features:['Direct injection','Pushrod']},paint:'#ffffff',climate:CAB,
       demoFeatures:'a light box truck: under most weight limits, still a truck where trucks are banned.',demoMpg:'Isuzu’s own statement of 7 to 12 mpg for gas models, and one owner’s log at 8.3. Rough.',
       tires:tires('225/70R19.5','Commercial All-Season',{vehicleHeightIn:132,corners:{split:false,dually:true},rigs:{'':alone(21,14500,96)}})}),
      commercial('straight',{id:'demo-f650',year:2024,make:'Ford',model:'F-650',power:'gas',grade:'regular',tank:60,obs:{city:8,hwy:10},
       info:{engine:'7.3L V8',asp:'na',trans:'auto',drive:'rwd',body:'Truck',features:['Port injection','Pushrod']},paint:'#e07b20',climate:CAB,
       demoFeatures:'a 26 ft box truck at 26,000 lb: over the common 5- and 10-ton limits.',demoMpg:'U-Haul’s estimate for its 26 ft truck, 8 to 10 mpg. Optimistic when loaded.',
       tires:tires('255/70R22.5','Commercial All-Season',{vehicleHeightIn:144,vehicleEmptyLb:13140,corners:{split:false,dually:true},rigs:{'':alone(35,25999,102)}})}),

      // ---------- buses and motorhomes ----------
      commercial('bus',{id:'demo-coach',year:2021,make:'MCI',model:'J4500',power:'diesel',grade:'diesel',tank:183,obs:{city:4,hwy:6.4},
       info:{engine:'Inline 6 Cyl diesel',asp:'turbo',trans:'auto',drive:'rwd',body:'Bus',features:['Direct injection']},paint:'#1f5fa8',climate:CAB,def:{uses:true,useMode:'pct',usePct:3,tankGal:15,levelPct:50,lowPct:10},
       demoFeatures:'bus routing: a 45 ft coach may use roads closed to trucks but open to buses.',demoMpg:'6.4 mpg: the average U.S. motorcoach (American Bus Association, 2017). City is made up.',
       tires:tires('315/80R22.5','Commercial All-Season',{vehicleHeightIn:141,rigs:{'':alone(45.5,54000,102)}})}),
      commercial('bus',{id:'demo-artic',year:2004,make:'New Flyer',model:'D60LF',power:'diesel',grade:'diesel',tank:125,obs:{city:2.5,hwy:3},
       info:{engine:'8.8L Inline 6 Cyl (Caterpillar C9)',asp:'turbo',trans:'auto',drive:'rwd',body:'Bus',features:['Direct injection']},paint:'#2f7d5b',climate:CAB,
       demoFeatures:'60 ft of bus without a trailer: length limits, and a diesel too old for DEF.',demoMpg:'Measured by the National Renewable Energy Laboratory on ten of these in Seattle: 2.55 mpg in service, about 3 on its test route.',
       tires:tires('305/70R22.5','Commercial All-Season',{vehicleHeightIn:132,vehicleEmptyLb:43500,rigs:{'':alone(60.7,60000,102)}})}),
      commercial('motorhome',{id:'demo-classa',year:2022,make:'Winnebago',model:'Vista',power:'gas',grade:'regular',tank:80,obs:{city:6,hwy:7.4},
       info:{engine:'7.3L V8',asp:'na',trans:'auto',drive:'rwd',body:'Motorhome',features:['Port injection','Pushrod']},paint:'#c9b79c',climate:NICE,
       demoFeatures:'a class A towing a car: tall, long and with a propane tank. Its towing mileage is left empty, so Gasket estimates it.',demoMpg:'7.4 mpg: one owner’s log of a 2019 motorhome on the same Ford chassis. City is made up.',
       tires:tires('235/80R22.5','Commercial All-Season',{towMode:true,vehicleHeightIn:149,vehicleEmptyLb:16500,corners:{split:false,dually:true},
        trailers:[trailer('demo-towed-car','Car towed on its own wheels','open',{hooked:true,axles:2,per:2,size:'225/65R17',ft:15,wide:6,high:65,lb:3500})],
        rigs:{'':alone(31.2,18000,102,true),'demo-towed-car':{lengthFt:50,weightLb:21500,widthIn:102,hazmat:false,propane:true}}})}),
      commercial('motorhome',{id:'demo-classc',year:2022,make:'Thor Motor Coach',model:'Four Winds',power:'gas',grade:'regular',tank:55,obs:{city:7,hwy:8},
       info:{engine:'7.3L V8',asp:'na',trans:'auto',drive:'rwd',body:'Motorhome',features:['Port injection','Pushrod']},paint:'#f1efe9',climate:NICE,
       demoFeatures:'a class C with propane: tunnels that turn propane away, and parkways.',demoMpg:'8 mpg: ten owners’ logs of motorhomes and vans on Ford’s E-450. City is made up.',
       tires:tires('225/75R16','Commercial All-Season',{vehicleHeightIn:132,corners:{split:false,dually:true},rigs:{'':alone(30,14500,101,true)}})})
    ];
    return cars;
  }
  function ram(){
    var c={id:'demo-ram3500',entryMode:'custom',year:2024,make:'RAM',model:'3500',trim:'Tradesman',epa:null,type:'truck',power:'diesel',grade:'diesel',tank:32,obs:{city:12,hwy:15},catalog:{source:'nhtsa',makeId:'496',modelId:'13622'},
      info:{engine:'6.7L Inline 6 Cyl',asp:'turbo',trans:'auto',drive:'4wd',drw:'yes',body:'Pickup',features:['Direct injection']},paint:'#aa3939',climate:{auto:false,fanMax:5,rear:true,seatHeat:true,noFilter:true},def:{uses:true},
      demoFeatures:'dual rear wheels, no EPA rating, and three trailers to swap: a loaded gooseneck, a tall fifth wheel and a flatbed. Tires: unrotated fronts past their warranty, a mismatched inner dual, a 12-year-old tire, 10-year-old trailer tires.',
      demoMpg:'Measured by TFLtruck on the 2019 model with this engine: 15 mpg over 750 miles empty, and 8.7 mpg at 70 mph with a 50 ft horse trailer loaded to 29,000 lb. City is made up.',
      tires:{size:'235/80R17',type:'Highway All-Season',brand:'Firestone',model:'Transforce HT2',warrantyMi:60000,tread:{mode:'miles',miles:18000,rotated:'sometimes',dot:'1420'},towMode:true,vehicleHeightIn:79.3,vehicleEmptyLb:8900,corners:{split:true,dually:true,mode:'miles'},spare:{kind:'full',location:'under'},
       trailers:[Object.assign(trailer('demo-cargo','Gooseneck horse trailer, 50 ft','cargo',{hooked:true,axles:3,per:4,size:'235/80R16',ft:50,wide:8,high:120,lb:29000}),{split:true,warrantyMi:40000}),
        trailer('demo-fifthwheel','Fifth-wheel camper, 41 ft','fifthwheel',{axles:2,per:2,size:'215/75R17.5',ft:41.3,wide:8.4,high:161,lb:16800}),
        trailer('demo-gooseneck','Gooseneck flatbed, 30 ft','flatbed',{axles:2,per:4,size:'235/80R16',ft:30,wide:8.5,high:72,lb:18000})],
       rigs:{'demo-cargo':{lengthFt:66,weightLb:37900,widthIn:96.5,hazmat:false,propane:false,towMpg:8.7,towMph:70},'demo-fifthwheel':{lengthFt:57,weightLb:25700,widthIn:101,hazmat:false,propane:true},'demo-gooseneck':{lengthFt:46,weightLb:26900,widthIn:102,hazmat:false,propane:false}}}};
    var t=c.tires;['lf','rf','lr','lri','rri','rr'].forEach(function(k,i){t.corners[k]={size:t.size,miles:[62000,62000,30000,5000,30000,30000][i],warrantyMi:60000,rotated:i<2?'no':'yes',dot:['1420','1420','1420','2226','1214','1420'][i]};});
    Object.assign(t.corners.lri,{brand:'General',model:'Grabber HTS60',type:'Highway All-Season',warrantyMi:65000});   // one inner dual replaced with another model
    for(var a=1;a<=3;a++)['lo','li','ri','ro'].forEach(function(side){t.corners['demo-cargo:a'+a+side]={size:'235/80R16',type:'Trailer',miles:8000+a*1000,warrantyMi:40000,rotated:'yes',dot:a===1?'0816':'3024'};});
    return c;
  }
  function create(ids){
    return fleet().filter(function(c){return !ids||ids.indexOf(c.id)>=0;}).map(function(c){
      c.name=[c.year,c.make,c.model,c.model.indexOf(c.trim)>=0?'':c.trim].join(' ').trim();c.demoMileage=true;c.demoSet=VERSION;c.demoTrailerTypes=1;c.picMode='';c.paint={rgb:c.paint};c.tankSrc=c.id==='demo-tesla'?'usable capacity of the selected pack':'demo capacity';c.obs=c.obs||{};c.entries=c.entries||[];c.tires.sizeSrc='user';
      c.demoFuel=c.power==='ev'?{mode:'pct',pct:'80'}:{mode:'gauge',n16:STARTER.indexOf(c.id)>=0?1:8};c.demoFuelV=2;
      var caps=Object.assign({},c.climate);c.climate={caps:caps,presets:[]};
      if(root.ClimateMath){['winter','spring','summer','fall'].forEach(function(s){c.climate.presets.push(root.ClimateMath.starter('season',s,caps));root.ClimateMath.situations(s).forEach(function(w){var p=root.ClimateMath.starter('weather',w[0],caps);p.season=s;c.climate.presets.push(p);});});var p=root.ClimateMath.starter('custom','',caps);p.name='Demo road-trip comfort';c.climate.presets.push(p);}
      c.climate.presets.forEach(function(p,j){p.id=c.id+'-preset-'+j;});
      return c;
    });
  }

  // ---------- demos from an older version ----------
  function pick(o,keys){o=o||{};return keys.map(function(k){var v=o[k];return v==null||v===''||v===false?'':typeof v==='number'?String(Math.round(v*1000)/1000):typeof v==='object'?JSON.stringify(v):String(v);}).join('~');}
  /** Everything a person can change on a car, as one line. What the app looks up or keeps for itself (photos, recalls, trip
   *  choices, fuel gauge) isn't an edit. */
  function print(c){
    var t=c.tires||{},k=t.corners||{},tr=t.trailers||[],lim=c.climate||{},tire=['size','type','brand','model','warrantyMi','depth','miles','rotated','dot'];
    return [pick(c,['year','make','model','trim','nick','vin','type','power','grade','epaId','obs','use','useKind','largeVehicle','commercialTruck','plug','adapter','dcPack','dcCurve','dcKw','def','phevUser','picMode','noTrim'].concat(c.power==='ev'?[]:['tank'])),
      pick(c.info,['engine','asp','trans','drive','drw','body','features']),(c.entries||[]).map(function(e){return pick(e,['date','mpg','kind','speed']);}).join('^'),c.paint&&(c.paint.rgb||c.paint.hex)||'',
      pick(t,tire.concat(['towMode','sizeRear','multiSize','vehicleHeightIn','vehicleEmptyLb','rigs'])),pick(t.tread,['mode','miles','depth','rotated','dot']),pick(t.spare,['kind','location','dot']),pick(k,['split','dually','mode']),
      Object.keys(k).filter(function(x){return k[x]&&typeof k[x]==='object';}).sort().map(function(x){return x+pick(k[x],tire);}).join('^'),
      tr.map(function(x){return pick(x,['id','name','hooked','axles','per','split','size','warrantyMi','shape','heightIn','weightLb'])+pick(x.geometry,['lengthFt','leftFt','rightFt']);}).join('^'),
      JSON.stringify(lim.caps||{}),(lim.presets||[]).map(function(p){var q=Object.assign({},p);return JSON.stringify(q);}).join('^')].join('|');
  }
  function hash(s){var h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(36);}
  // demoSet 2 (0.0.143 to 0.0.673) as installed
  var UNTOUCHED={2:{'demo-prime':['nb8pz4'],'demo-ram3500':['9k2dyn'],'demo-tesla':['60f4z8'],'demo-mirai':['wp3rq6']}};
  function untouched(c){var known=UNTOUCHED[c.demoSet]&&UNTOUCHED[c.demoSet][c.id];return !!known&&known.indexOf(hash(print(c)))>=0;}
  /** -> ids replaced. Order, photos, recalls and the car's own trip choices stay. */
  function upgrade(cars){
    var done=[];
    (cars||[]).forEach(function(c,i){
      if(!c||!c.demoMileage||!(c.demoSet<VERSION)||!untouched(c))return;
      var now=create([c.id])[0];if(!now)return;
      var next=Object.assign({},c,now);if(c.demoFuel){next.demoFuel=c.demoFuel;next.demoFuelV=c.demoFuelV;}delete next.demoMaxDetourMin;
      cars[i]=next;done.push(c.id);
    });
    return done;
  }
  root.DemoCars={VERSION:VERSION,SETS:SETS,STARTER:STARTER,create:create,upgrade:upgrade,untouched:untouched,print:print,hash:hash};
})(typeof window==='object'?window:globalThis);
