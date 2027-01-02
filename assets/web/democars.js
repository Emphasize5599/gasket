/* Opt-in example vehicles, for trying the app and for testing it. Where every number comes from, and which vehicle tests what:
 * docs/DEMO_FLEET.md. A figure without a source there is marked illustrative, here with "made up".
 * No station, price, route, VIN or recall fixtures belong here, and adding demos never touches trip settings or templates.
 *
 * DemoCars.SETS      the sets Settings offers; STARTER = the four the setup walkthrough adds
 * DemoCars.create(ids)  new copies (all of them, or only these ids)
 * DemoCars.upgrade(cars)  replaces demos from an older version that nobody edited; an edited one stays as it is */
(function(root){'use strict';
  var VERSION=7,STARTER=['demo-prime','demo-ram3500','demo-tesla','demo-mirai'];
  var SETS=[
    {id:'everyday',label:'Everyday',note:'Plug-in hybrid, electric and hydrogen.',ids:['demo-prime','demo-tesla','demo-mirai']},
    {id:'towing',label:'Towing',note:'Pickups with trailers: fifth wheel, goosenecks, camper and enclosed.',ids:['demo-ram3500','demo-silverado','demo-tundra']},
    {id:'trucks',label:'Semis and box trucks',note:'Heavy and light, tall and low, and a gasoline tanker.',ids:['demo-semi','demo-daycab','demo-tanker','demo-npr','demo-f650']},
    {id:'buses',label:'Buses and motorhomes',note:'45 ft coach, 60 ft articulated bus, class A and class C.',ids:['demo-coach','demo-artic','demo-classa','demo-classc']}
  ];
  function trailer(id,name,shape,o){   // o: ft, wide (ft), high (in), lb (loaded), axles, per, size, at (where the axles are, as the trailer page keeps it), king (kingpin to the center of the last axle, ft), spare, more
    return Object.assign({id:id,name:name,hooked:!!o.hooked,axles:o.axles,per:o.per,size:o.size,type:'Trailer',shape:shape,heightIn:o.high,weightLb:o.lb,geometry:{lengthFt:o.ft,leftFt:o.wide/2,rightFt:o.wide/2,symmetric:true},axlePositions:o.at.slice(),spareKind:o.spare||'full',spareAxle:'all'},o.more?{extraSparesEnabled:true,extraSpares:o.more}:{},o.king?{kingpinFt:o.king}:{});
  }
  /* Real tires sold in each demo's size, with their maker's tread depth when new (newDepth, 32nds), wear grades and mileage
   * warranty (docs/DEMO_FLEET.md, Tires). Truck, bus and trailer tires have neither grades nor a warranty. How worn they are, their
   * dates and miles are made up. */
  var T={
    quiet:{type:'Grand Touring All-Season',brand:'Bridgestone',model:'Turanza QuietTrack',warrantyMi:80000,utqg:{tw:800,trac:'A',temp:'A'}},
    mxm4:{type:'Grand Touring All-Season',brand:'Michelin',model:'Primacy MXM4',warrantyMi:45000,utqg:{tw:500,trac:'A',temp:'A'},newDepth:8},
    tour:{type:'Grand Touring All-Season',brand:'Michelin',model:'Primacy Tour A/S',warrantyMi:45000,utqg:{tw:540,trac:'A',temp:'A'},newDepth:9},
    ltx:{type:'Highway All-Season',brand:'Michelin',model:'Defender LTX M/S2',warrantyMi:70000,utqg:{tw:820,trac:'B',temp:'A'},newDepth:11},
    hts:{type:'Highway All-Season',brand:'General',model:'Grabber HTS60',warrantyMi:65000,utqg:{tw:680,trac:'A',temp:'B'},newDepth:12},
    htsLt:{type:'Highway All-Season',brand:'General',model:'Grabber HTS60',warrantyMi:50000,newDepth:14},
    ht2:{type:'Highway All-Season',brand:'Firestone',model:'Transforce HT2',newDepth:14},
    endurance:{type:'Trailer',brand:'Goodyear',model:'Endurance',newDepth:8},
    marathon:{type:'Trailer',brand:'Goodyear',model:'Marathon',newDepth:8},
    g114:{type:'Commercial Trailer',brand:'Goodyear',model:'G114 LHT',newDepth:16},
    r123:{type:'Commercial Trailer',brand:'Bridgestone',model:'R123 Ecopia',newDepth:11},
    r213:{type:'Commercial Steer',brand:'Bridgestone',model:'R213 Ecopia',newDepth:18},
    m713:{type:'Commercial Drive',brand:'Bridgestone',model:'M713 Ecopia',newDepth:24},
    m760:{type:'Commercial Drive',brand:'Bridgestone',model:'M760 Ecopia',newDepth:27},
    m704:{type:'Commercial All-Position',brand:'Bridgestone',model:'M704',newDepth:20},
    r250:{type:'Commercial All-Position',brand:'Bridgestone',model:'R250 ED',newDepth:18},
    zcoach:{type:'Commercial All-Position',brand:'Michelin',model:'X Line Energy Z Coach',newDepth:17},
    cityZ:{type:'Commercial Steer',brand:'Michelin',model:'X InCity Z',newDepth:22},
    cityD:{type:'Commercial Drive',brand:'Michelin',model:'X InCity Grip D',newDepth:24},
    xrv:{type:'Commercial All-Position',brand:'Michelin',model:'XRV',newDepth:16}
  };
  function copy(o){return JSON.parse(JSON.stringify(o));}
  function tires(size,tire,more){return Object.assign({size:size,spare:{kind:'none'}},copy(tire),more);}
  var FRONT=['lf','rf'],REAR=['lr','lri','rri','rr'],REAR2=['r2lo','r2li','r2ri','r2ro'],TAG=['r2l','r2r'];
  /** Every wheel on its own. rows: [keys, depth or {miles, rotated}, date made, tire when it isn't the vehicle's usual one]. */
  function wheels(o,rows){
    var c=Object.assign({split:true},o);
    rows.forEach(function(r){r[0].forEach(function(k){c[k]=Object.assign({},r[3]?copy(r[3]):{},typeof r[1]==='number'?{depth:r[1]}:r[1],{dot:r[2]});});});
    return c;
  }
  /** A trailer's wheels, measured: depth and date made, the same on every axle unless odd says otherwise ({'a1l':[depth, date, tire]}). */
  function rolling(tr,tire,depth,dot,corners,odd){
    Object.assign(tr,copy(tire),{split:true,mode:'depth'});
    for(var a=1;a<=tr.axles;a++)(tr.per===4?['lo','li','ri','ro']:['l','r']).forEach(function(s){var x=odd&&(odd['a'+a+s]||odd['a'+a]);corners[tr.id+':a'+a+s]=Object.assign({},x&&x[2]?copy(x[2]):{},{depth:x?x[0]:depth,dot:x?x[1]:dot});});
  }
  function alone(ft,lb,wide,propane){return {lengthFt:ft,weightLb:lb,widthIn:wide,hazmat:false,propane:!!propane};}
  function commercial(kind,o){   // what picking it from NHTSA's list would set (vehicleuse.js)
    var big={semi:'semi',straight:'straight',bus:'straight',motorhome:'motorhome'}[kind];
    return Object.assign({use:'commercial',useType:'fuel',useKind:kind,addMode:'custom',entryMode:'custom',type:'truck',trim:'',epa:null,catalog:{source:'nhtsa'},largeVehicle:big},kind==='semi'||kind==='straight'?{commercialTruck:true}:{},o);
  }
  function log(id,rows){return rows.map(function(r,i){return Object.assign({id:'demo-'+id+'-'+i,date:r[0],loggedAt:Date.parse(r[0]+'T18:30:00Z'),mpg:r[2],kind:r[1]},r[3]?{speed:r[3]}:{});});}   // made up
  var CAB={auto:false,fanMax:4,rearDefrost:false,seatHeat:true,noFilter:true},NICE={auto:true,dual:true,rearDefrost:true,seatHeat:true};

  function fleet(){
    var cars=[
      // ---------- everyday ----------
      {id:'demo-prime',year:2021,make:'Toyota',model:'Prius Prime',trim:'LE',epaId:'42814',epa:{city:55,hwy:53,comb:54,fuel:'Regular Gasoline'},type:'hybrid',power:'phev',grade:'regular',tank:11.4,
       phevEpa:{evRangeMi:25,kwhPer100mi:25,usableKwh:null,blended:true,csMpg:54,charge240h:2},phevUser:{evRangeMi:23},phev:{evRangeMi:23,kwhPer100mi:25,usableKwh:null,blended:true,csMpg:54,charge240h:2},
       info:{engine:'1.8L Inline 4 Cyl',asp:'na',trans:'ecvt',drive:'fwd',features:['Active grille shutters','Atkinson cycle','Port injection','DOHC','Variable valve timing','Regenerative braking','Eco mode']},paint:'#457ea2',climate:{auto:true,rearDefrost:true,seatHeat:true},
       entries:log('prime',[['2026-04-18','city',56.4],['2026-05-23','highway',57.9,66],['2026-07-04','highway',52.8,72],['2026-08-15','mixed',54.6],['2026-10-01','highway',60.7,62]]),
       demoFeatures:'plug-in hybrid (electric miles first, then gas), with a battery that has lost a little range, and a mileage log. Tires: new fronts with worn, aging rears (the better pair on the wrong axle).',demoMpg:'The EPA’s, for gas. Its electric range (23 miles, 25 when new) and its log are made up.',
       tires:{size:'195/65R15',type:'Grand Touring All-Season',brand:'Bridgestone',model:'Turanza QuietTrack',warrantyMi:80000,utqg:{tw:800,trac:'A',temp:'A'},newDepth:10,tread:{mode:'miles',miles:26000,rotated:'yes',dot:'3125'},corners:{split:true,mode:'depth',lf:{depth:10,dot:'3125'},rf:{depth:10,dot:'3125'},lr:{depth:3,dot:'4419'},rr:{depth:4,dot:'4419'}},spare:{kind:'kit'}}},
      ram(),
      {id:'demo-tesla',year:2021,make:'Tesla',model:'Model 3 Long Range AWD',trim:'Long Range',epaId:'43401',epa:{city:100/23.9556,hwy:100/26.5188,comb:100/25.109,fuel:'Electricity',range:353,kwh:{city:23.9556,hwy:26.5188,comb:25.109}},type:'car',power:'ev',grade:'electric',tank:76,dcPack:'m3-lr-2021',dcKw:250,plug:'NACS',adapter:true,acAdapter:true,propulsion:{heatPump:true,precondition:true},
       info:{engine:'Electric motors',trans:'single',drive:'awd',features:['Regenerative braking','Heat pump']},paint:'#d8dce3',climate:Object.assign({},NICE,{wheelHeat:true}),entries:log('tesla',[['2026-06-06','highway',3.5,70],['2026-06-20','city',4.2],['2026-09-12','mixed',3.8]]),
       demoFeatures:'charging stops, a measured charging curve, adapters for fast and slow chargers, a heat pump, a mileage log in miles per kWh, no spare. Tires: tread too far apart for all-wheel drive, and one mismatched replacement.',demoMpg:'The EPA’s. Its log is made up.',
       tires:{size:'235/45R18',type:T.mxm4.type,brand:'Michelin',model:'Primacy MXM4',warrantyMi:45000,utqg:copy(T.mxm4.utqg),newDepth:8,tread:{mode:'measure',depth:5,dot:'1821'},corners:{split:true,mode:'depth',lf:{depth:7,dot:'1821'},rf:{depth:7,dot:'1821'},lr:{depth:3,dot:'1821'},rr:Object.assign({depth:9,dot:'1825'},copy(T.quiet),{newDepth:9})},spare:{kind:'none'}}},
      {id:'demo-mirai',year:2021,make:'Toyota',model:'Mirai XLE',trim:'XLE',epaId:'47543',epa:{city:76,hwy:71,comb:74,fuel:'Hydrogen',range:402},type:'car',power:'h2',grade:'hydrogen',tank:5.6,obs:{city:71.3,hwy:60.9},entries:log('mirai',[['2026-05-09','city',72.4],['2026-06-13','highway',64.8,62],['2026-08-22','highway',57,70],['2026-10-17','city',70.2]]),
       info:{engine:'Hydrogen fuel-cell electric motor',trans:'single',drive:'rwd',features:['Regenerative braking','Eco mode']},paint:'#417c62',climate:NICE,
       demoFeatures:'hydrogen stations, kilograms, its own mileage (from its log) instead of the EPA’s, and a compact spare. Tires: never rotated, ten years old, and an aging spare.',demoMpg:'Made up, from its log: a little under the EPA’s 76 city and 71 highway.',
       tires:{size:'235/55R19',type:T.tour.type,brand:'Michelin',model:'Primacy Tour A/S',warrantyMi:45000,utqg:copy(T.tour.utqg),newDepth:9,tread:{mode:'miles',miles:31000,rotated:'no',dot:'0716'},spare:{kind:'compact',location:'inside',dot:'0820'}}},

      // ---------- towing ----------
      {id:'demo-silverado',year:2024,make:'Chevrolet',model:'Silverado 2WD',trim:'LT',epaId:'46815',epa:{city:23,hwy:29,comb:26,fuel:'Diesel'},type:'truck',power:'diesel',grade:'diesel',tank:24,
       info:{engine:'3.0L Inline 6 Cyl',asp:'turbo',trans:'auto',transN:10,drive:'rwd',body:'Pickup',features:['Direct injection','DOHC']},paint:'#2f4f6f',climate:NICE,
       def:{uses:true},   // no maker's figure for a pickup's DEF use was found: that's left for you
       demoFeatures:'a half-ton diesel with an EPA rating, an enclosed trailer, spares for both, and DEF still to fill in.',demoMpg:'The EPA’s without a trailer. Towing: 14.3 mpg, measured at the pump by TFLtruck with a 24 ft, 4,000 lb enclosed trailer, on a GMC Sierra 1500 4WD with this engine; 70 mph is their usual test speed.',
       tires:tires('275/60R20',T.ltx,{tread:{mode:'miles',miles:21000,rotated:'yes',dot:'0824'},towMode:true,vehicleHeightIn:75.5,wheelbaseIn:147.4,vehicleEmptyLb:5000,spare:{kind:'full',location:'under',dot:'2024'},
        trailers:[trailer('demo-enclosed','Enclosed trailer, 24 ft','cargo',{hooked:true,axles:2,per:2,size:'225/75R15',ft:24,wide:8.5,high:114,lb:4000,at:[0.617,0.753],king:22})],
        rigs:{'demo-enclosed':{lengthFt:46,weightLb:9000,widthIn:102,hazmat:false,propane:false,towMpg:14.3,towMph:70}}})},
      {id:'demo-tundra',year:2022,make:'Toyota',model:'Tundra 4WD',trim:'SR5',epaId:'44900',epa:{city:17,hwy:23,comb:19,fuel:'Regular Gasoline'},type:'truck',power:'gas',grade:'regular',tank:32.2,
       hoursRules:'none',info:{engine:'3.4L V6',asp:'twinturbo',trans:'auto',transN:10,drive:'4wd',body:'Pickup',features:['Direct injection','Port injection','DOHC','Variable valve timing','Start-stop','Eco mode']},paint:'#7a7f86',climate:NICE,
       demoFeatures:'a gas half-ton with a tall camper: air drag, wind, and propane on board. Advice about its engine stopping at red lights. Its air conditioning is broken. Tires: one camper tire is over ten years old; truck and camper each have a spare.',acBroken:true,demoMpg:'The EPA’s without a trailer. Towing: 11.6 mpg, measured by Pickup Truck Talk with a 24 ft, 6,395 lb camper on a hilly 50-mile loop; they drove the climbs at about 55 mph.',
       tires:tires('265/70R18',T.hts,{tread:{mode:'measure',depth:9,dot:'1822'},towMode:true,vehicleHeightIn:78,wheelbaseIn:145.7,vehicleEmptyLb:5600,spare:{kind:'full',location:'under',dot:'2022'},
        trailers:[trailer('demo-camper','Travel trailer, 24 ft','camper',{hooked:true,axles:2,per:2,size:'225/75R15',ft:24,wide:8,high:134,lb:6395,at:[0.594,0.729],king:21.4})],
        rigs:{'demo-camper':{lengthFt:45,weightLb:12000,widthIn:96,hazmat:false,propane:true,towMpg:11.6,towMph:55}}})},

      // ---------- semis and box trucks ----------
      commercial('semi',{id:'demo-semi',nick:'Semi, 80,000 lb and 13 ft 6 in',year:2024,make:'Freightliner',model:'Cascadia',power:'diesel',grade:'diesel',tank:240,obs:{city:6,hwy:9.5},
       info:{engine:'Detroit DD15 Inline 6 Cyl',asp:'turbo',trans:'amt',transN:12,drive:'rwd',body:'Truck-Tractor',features:['Direct injection']},paint:'#8c1d18',climate:CAB,def:{uses:true,useMode:'pct',usePct:3,tankGal:23,levelPct:60,lowPct:10},
       demoFeatures:'the biggest ordinary truck: low bridges, weight, truck bans, weigh stations, a DEF refill. A low flatbed is saved with it. Ten tires in good shape, to compare the others with, a spare on the tractor and one under each trailer.',demoMpg:'Average flat-road mileage of loaded semis at 65 mph (Oak Ridge National Laboratory, 2006–08 trucks): 7.9 mpg near 73,000 lb with the van. Without a load it uses their 34,000 lb figure, 9.5. City is made up.',
       tires:tires('295/75R22.5',T.r213,{spare:{kind:'full',location:'under',dot:'1024'},corners:wheels({dually:true,mode:'depth',axles:[{dual:true}]},[[FRONT,14,'1024'],[REAR,16,'1024',T.m713],[REAR2,16,'1024',T.m713]]),towMode:true,vehicleHeightIn:156,wheelbaseIn:233,vehicleEmptyLb:19000,
        trailers:[trailer('demo-van53','53 ft dry van','van',{hooked:true,axles:2,per:4,size:'295/75R22.5',ft:53,wide:8.5,high:162,lb:61000,at:[0.734,0.811],king:40}),trailer('demo-flat48','48 ft flatbed, loaded low','flatbed',{axles:2,per:4,size:'255/70R22.5',ft:48,wide:8.5,high:100,lb:50000,at:[0.845,0.937],king:41.9})],
        rigs:{'':alone(28,19500,102),'demo-van53':{lengthFt:72,weightLb:80000,widthIn:102,hazmat:false,propane:false,towMpg:7.9,towMph:65,towMpgWeightLb:73200},'demo-flat48':{lengthFt:68,weightLb:69000,widthIn:102,hazmat:false,propane:false}}})}),
      commercial('semi',{id:'demo-daycab',nick:'Day cab, light and low',year:2024,make:'Freightliner',model:'Cascadia',power:'diesel',grade:'diesel',tank:120,obs:{city:6,hwy:9.5},
       info:{engine:'Detroit DD13 Inline 6 Cyl',asp:'turbo',trans:'amt',transN:12,drive:'rwd',body:'Truck-Tractor',features:['Direct injection']},paint:'#e8e4da',climate:CAB,def:{uses:true,useMode:'pct',usePct:3,tankGal:13,levelPct:20,lowPct:10},
       demoFeatures:'the same make of truck, light and low: roads closed only by height or weight open up. Low DEF at the start. Tires: a worn drive axle. The tractor’s spare is a drive tire, for the rear axles only; the trailer has its own.',demoMpg:'9.5 mpg: flat-road average of semis near 34,300 lb at 65 mph (Oak Ridge National Laboratory). City is made up.',
       tires:tires('295/75R22.5',T.r213,{spare:{kind:'full',location:'under',dot:'3223'},spareAxle:'rear',corners:wheels({dually:true,mode:'depth',axles:[{dual:true}]},[[FRONT,12,'3223'],[REAR,11,'3223',T.m713],[['r2lo','r2ro'],4,'0822',T.m713],[['r2li','r2ri'],3,'0822',T.m713]]),towMode:true,vehicleHeightIn:120,wheelbaseIn:174,vehicleEmptyLb:17000,
        trailers:[trailer('demo-flat-light','48 ft flatbed, light load','flatbed',{hooked:true,axles:2,per:4,size:'255/70R22.5',ft:48,wide:8.5,high:96,lb:17300,at:[0.845,0.937],king:41.9})],
        rigs:{'':alone(23,17500,102),'demo-flat-light':{lengthFt:62,weightLb:34300,widthIn:102,hazmat:false,propane:false,towMpg:9.5,towMph:65,towMpgWeightLb:34300}}})}),
      commercial('semi',{id:'demo-tanker',nick:'Gasoline tanker (hazmat)',year:2024,make:'Freightliner',model:'Cascadia',power:'diesel',grade:'diesel',tank:120,obs:{city:6,hwy:9.5},
       info:{engine:'Detroit DD13 Inline 6 Cyl',asp:'turbo',trans:'amt',transN:12,drive:'rwd',body:'Truck-Tractor',features:['Direct injection']},paint:'#b8bcc2',climate:CAB,def:{uses:true,useMode:'pct',usePct:3,tankGal:13,levelPct:80,lowPct:10},
       demoFeatures:'hazardous material: tunnels and roads closed to it. Tires: one inner dual replaced with a deeper, different model. Tractor and trailer each carry a spare.',demoMpg:'7.9 mpg near 73,000 lb at 65 mph: the same Oak Ridge average, which is for semis in general, not tankers. City is made up.',
       tires:tires('295/75R22.5',T.r213,{spare:{kind:'full',location:'under',dot:'0424'},corners:wheels({dually:true,mode:'depth',axles:[{dual:true}]},[[FRONT,13,'0424'],[REAR,14,'0424',T.m713],[['r2lo','r2ri','r2ro'],14,'0424',T.m713],[['r2li'],22,'3125',T.m760]]),towMode:true,vehicleHeightIn:120,wheelbaseIn:174,vehicleEmptyLb:17000,
        trailers:[trailer('demo-tank','Petroleum tank, 9,500 gal','tank',{hooked:true,axles:2,per:4,size:'11R24.5',ft:45,wide:8,high:126,lb:63000,at:[0.839,0.94],king:39.3})],
        rigs:{'':alone(23,17500,102),'demo-tank':{lengthFt:59,weightLb:80000,widthIn:102,hazmat:true,propane:false,towMpg:7.9,towMph:65,towMpgWeightLb:73200}}})}),
      commercial('straight',{id:'demo-npr',year:2023,make:'Isuzu',model:'NPR-HD',power:'gas',grade:'regular',tank:38.6,obs:{city:8,hwy:12},
       hoursRules:'freight',info:{engine:'6.6L V8',asp:'na',trans:'auto',transN:6,drive:'rwd',body:'Truck',features:['Direct injection','Pushrod']},paint:'#ffffff',climate:CAB,
       demoFeatures:'a light box truck: under most weight limits, still a truck where trucks are banned. A delivery business’s: US freight hours apply. It carries a spare. Its air conditioning is broken.',acBroken:true,demoMpg:'Isuzu’s own statement of 7 to 12 mpg for gas models, and one owner’s log at 8.3. Rough.',
       tires:tires('225/70R19.5',T.m704,{spare:{kind:'full',location:'under',dot:'1523'},vehicleHeightIn:132,corners:wheels({dually:true,mode:'depth'},[[FRONT,14,'1523'],[REAR,13,'1523']]),rigs:{'':alone(21,14500,96)}})}),
      commercial('straight',{id:'demo-f650',year:2024,make:'Ford',model:'F-650',power:'gas',grade:'regular',tank:60,obs:{city:8,hwy:10},hoursRules:'none',
       info:{engine:'7.3L V8',asp:'na',trans:'auto',transN:6,drive:'rwd',body:'Truck',features:['Port injection','Pushrod']},paint:'#e07b20',climate:CAB,
       demoFeatures:'a 26 ft box truck at 26,000 lb: over the common 5- and 10-ton limits. A rental for a household move, so no driving hours rules. It carries a spare.',demoMpg:'U-Haul’s estimate for its 26 ft truck, 8 to 10 mpg. Optimistic when loaded.',
       tires:tires('255/70R22.5',T.r250,{spare:{kind:'full',location:'under',dot:'2024'},vehicleHeightIn:144,vehicleEmptyLb:13140,corners:wheels({dually:true,mode:'miles'},[[FRONT.concat(REAR),{miles:38000,rotated:'yes'},'2024',T.r250]]),rigs:{'':alone(35,25999,102)}})}),

      // ---------- buses and motorhomes ----------
      commercial('bus',{id:'demo-coach',year:2021,make:'MCI',model:'J4500',power:'diesel',grade:'diesel',tank:183,obs:{city:4,hwy:6.4},
       info:{engine:'Inline 6 Cyl diesel',asp:'turbo',trans:'auto',drive:'rwd',body:'Bus',features:['Direct injection']},paint:'#1f5fa8',climate:CAB,def:{uses:true,useMode:'mpg',useMpg:215,tankGal:15,levelPct:50,lowPct:10},
       demoFeatures:'bus routing: a 45 ft coach may use roads closed to trucks but open to buses. It carries a spare in the nose. Its DEF use is entered as miles per gallon.',demoMpg:'6.4 mpg: the average U.S. motorcoach (American Bus Association, 2017). City is made up.',
       tires:tires('315/80R22.5',T.zcoach,{spare:{kind:'full',location:'inside',dot:'4523'},corners:wheels({dually:true,mode:'depth',axles:[{dual:false}]},[[FRONT,13,'4523'],[REAR,11,'4523'],[TAG,12,'4523']]),vehicleHeightIn:141,rigs:{'':alone(45.5,54000,102)}})}),
      commercial('bus',{id:'demo-artic',year:2004,make:'New Flyer',model:'D60LF',power:'diesel',grade:'diesel',tank:125,obs:{city:2.5,hwy:3},
       info:{engine:'8.8L Inline 6 Cyl (Caterpillar C9)',asp:'turbo',trans:'auto',drive:'rwd',body:'Bus',features:['Direct injection']},paint:'#2f7d5b',climate:Object.assign({},CAB,{noAc:true}),
       demoFeatures:'60 ft of bus without a trailer: length limits, and a diesel too old for DEF. It never had air conditioning, and no spare: low-floor city buses have no room for one.',demoMpg:'Measured by the National Renewable Energy Laboratory on ten of these in Seattle: 2.55 mpg in service, about 3 on its test route.',
       tires:tires('305/70R22.5',T.cityZ,{corners:wheels({dually:true,mode:'depth',axles:[{dual:true}]},[[FRONT,15,'2823'],[REAR,17,'2823',T.cityD],[REAR2,15,'2823',T.cityD]]),vehicleHeightIn:132,vehicleEmptyLb:43500,rigs:{'':alone(60.7,60000,102)}})}),
      commercial('motorhome',{id:'demo-classa',year:2022,make:'Winnebago',model:'Vista',power:'gas',grade:'regular',tank:80,obs:{city:6,hwy:7.4},
       info:{engine:'7.3L V8',asp:'na',trans:'auto',transN:6,drive:'rwd',body:'Motorhome',features:['Port injection','Pushrod']},paint:'#c9b79c',climate:{fanMax:4},
       demoFeatures:'a class A towing a car: tall, long and with a propane tank. Its towing mileage is left empty, so Gasket estimates it. Both carry a spare, the car a compact one.',demoMpg:'7.4 mpg: one owner’s log of a 2019 motorhome on the same Ford chassis. City is made up.',
       tires:tires('235/80R22.5',T.xrv,{spare:{kind:'full',location:'under',dot:'1422'},towMode:true,vehicleHeightIn:149,wheelbaseIn:208,vehicleEmptyLb:16500,corners:wheels({dually:true,mode:'depth'},[[FRONT,13,'1422'],[REAR,13,'1422']]),
        trailers:[trailer('demo-towed-car','Car towed on its own wheels','open',{hooked:true,axles:2,per:2,size:'225/65R17',ft:15,wide:6,high:65,lb:3500,at:[0.127,0.832],king:16.4,spare:'compact'})],
        rigs:{'':alone(31.2,18000,102,true),'demo-towed-car':{lengthFt:50,weightLb:21500,widthIn:102,hazmat:false,propane:true}}})}),
      commercial('motorhome',{id:'demo-classc',year:2022,make:'Thor Motor Coach',model:'Four Winds',power:'gas',grade:'regular',tank:55,obs:{city:7,hwy:8},
       info:{engine:'7.3L V8',asp:'na',trans:'auto',transN:6,drive:'rwd',body:'Motorhome',features:['Port injection','Pushrod']},paint:'#f1efe9',climate:{fanMax:4},
       demoFeatures:'a class C with propane: tunnels that turn propane away, and parkways. It carries a spare. Its air conditioning is broken.',acBroken:true,demoMpg:'8 mpg: ten owners’ logs of motorhomes and vans on Ford’s E-450. City is made up.',
       tires:tires('225/75R16',T.ht2,{spare:{kind:'full',location:'inside',dot:'2622'},vehicleHeightIn:132,wheelbaseIn:212,corners:wheels({dually:true,mode:'depth'},[[FRONT,10,'2622'],[REAR,9,'2622']]),rigs:{'':alone(30,14500,101,true)}})})
    ];
    // each trailer's wheels: [tire, depth, date made, the odd ones out]
    var roll={'demo-enclosed':[T.endurance,7,'2223'],'demo-camper':[T.endurance,6,'2321',{a2r:[4,'1515',T.marathon]}],'demo-van53':[T.r123,8,'1024'],'demo-flat48':[T.r123,9,'1024'],'demo-flat-light':[T.r123,7,'3223'],'demo-tank':[T.r123,8,'0424'],'demo-towed-car':[Object.assign({},T.quiet,{newDepth:9}),7,'0923']};
    cars.forEach(function(c){(c.tires.trailers||[]).forEach(function(tr){var x=roll[tr.id];if(x)rolling(tr,x[0],x[1],x[2],c.tires.corners=c.tires.corners||{},x[3]);});});
    return cars;
  }
  function ram(){
    var c={id:'demo-ram3500',entryMode:'custom',year:2024,make:'RAM',model:'3500',trim:'Tradesman',epa:null,type:'truck',power:'diesel',grade:'diesel',tank:32,obs:{city:12,hwy:15},catalog:{source:'nhtsa',makeId:'496',modelId:'13622'},
      info:{engine:'6.7L Inline 6 Cyl',asp:'turbo',trans:'auto',transN:6,drive:'4wd',drw:'yes',body:'Pickup',features:['Direct injection','Pushrod']},paint:'#aa3939',climate:{auto:false,fanMax:5,rear:true,seatHeat:true,noFilter:true},def:{uses:true},
      demoFeatures:'dual rear wheels, no EPA rating, and three trailers to swap: a loaded gooseneck, a tall fifth wheel and a flatbed, each with its own spare (the gooseneck has two). Tires: unrotated fronts past their warranty, a mismatched inner dual, a 12-year-old tire, 10-year-old trailer tires.',
      demoMpg:'Measured by TFLtruck on the 2019 model with this engine: 15 mpg over 750 miles empty, and 8.7 mpg at 70 mph with a 50 ft horse trailer loaded to 29,000 lb. City is made up.',
      tires:{size:'235/80R17',type:'Highway All-Season',brand:'General',model:'Grabber HTS60',warrantyMi:50000,newDepth:14,tread:{mode:'miles',miles:18000,rotated:'sometimes',dot:'1420'},towMode:true,vehicleHeightIn:79.3,wheelbaseIn:169,vehicleEmptyLb:8900,corners:{split:true,dually:true,mode:'miles'},spare:{kind:'full',location:'under',dot:'0224'},
       trailers:[trailer('demo-cargo','Gooseneck horse trailer, 50 ft','cargo',{hooked:true,axles:3,per:4,size:'235/80R16',ft:50,wide:8,high:120,lb:29000,at:[0.67,0.733,0.797],king:36.8,more:['all']}),
        trailer('demo-fifthwheel','Fifth-wheel camper, 41 ft','fifthwheel',{axles:2,per:2,size:'215/75R17.5',ft:41.3,wide:8.4,high:161,lb:16800,at:[0.639,0.72],king:26.7}),
        trailer('demo-gooseneck','Gooseneck flatbed, 30 ft','flatbed',{axles:2,per:4,size:'235/80R16',ft:30,wide:8.5,high:72,lb:18000,at:[0.729,0.839],king:30.1})],
       rigs:{'demo-cargo':{lengthFt:66,weightLb:37900,widthIn:96.5,hazmat:false,propane:false,towMpg:8.7,towMph:70},'demo-fifthwheel':{lengthFt:57,weightLb:25700,widthIn:101,hazmat:false,propane:true},'demo-gooseneck':{lengthFt:46,weightLb:26900,widthIn:102,hazmat:false,propane:false}}}};
    var t=c.tires;['lf','rf','lr','lri','rri','rr'].forEach(function(k,i){t.corners[k]=Object.assign(copy(T.htsLt),{size:t.size,miles:[62000,62000,30000,5000,30000,30000][i],rotated:i<2?'no':'yes',dot:['1420','1420','1420','2226','1214','1420'][i]});});
    Object.assign(t.corners.lri,copy(T.ht2),{newDepth:15});   // one inner dual replaced with another model (its maker gives no mileage warranty: the truck's is used)
    rolling(t.trailers[0],T.endurance,6,'3024',t.corners,{a1:[4,'0816',T.marathon]});rolling(t.trailers[1],T.g114,13,'1023',t.corners);rolling(t.trailers[2],T.endurance,7,'4022',t.corners);
    return c;
  }
  function create(ids){
    return fleet().filter(function(c){return !ids||ids.indexOf(c.id)>=0;}).map(function(c){
      c.name=[c.year,c.make,c.model,c.model.indexOf(c.trim)>=0?'':c.trim].join(' ').trim();c.demoMileage=true;c.demoSet=VERSION;c.demoTrailerTypes=1;c.picMode='';c.paint={rgb:c.paint};c.tankSrc=c.id==='demo-tesla'?'usable capacity of the selected pack':'demo capacity';c.obs=c.obs||{};c.entries=c.entries||[];c.tires.sizeSrc='user';c.tires.tread=c.tires.tread||{mode:'miles'};
      c.demoFuel=c.power==='ev'?{mode:'pct',pct:'80'}:{mode:'gauge',n16:STARTER.indexOf(c.id)>=0?1:8};c.demoFuelV=2;
      var caps=Object.assign({},c.climate);c.climate={caps:caps,presets:[]};if(c.acBroken)c.climate.acBroken=true;delete c.acBroken;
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
      JSON.stringify(lim.caps||{}),(lim.presets||[]).map(function(p){var q=Object.assign({},p);return JSON.stringify(q);}).join('^')].join('|')+later(t,k,tr,lim,c);
  }
  /** What older demos never had, said only when it's there (their known prints stay the same). */
  function later(t,k,tr,lim,c){
    var o={},i=c.info||{};
    ['hoursRules','hoursMargin','hoursCheck','acAdapter','acKw','propulsion','dcPackName'].forEach(function(f){if(c[f]!=null&&c[f]!=='')o[f]=c[f];});
    if(i.transN)o.speeds=i.transN;if(i.hazardProfile&&i.hazardProfile!=='auto')o.profile=i.hazardProfile;
    if(lim.acBroken)o.ac=1;if(k.axles)o.axles=k.axles;if(t.utqg)o.utqg=t.utqg;
    tr.forEach(function(x){if(x.mode||x.brand||x.model)o[x.id]=[x.mode||'',x.brand||'',x.model||'',x.utqg||''];});
    var extra=function(u){return u.extraSparesEnabled?u.extraSpares||[]:[];};
    if(t.spareAxle&&t.spareAxle!=='all'||extra(t).length)o.spare=[t.spareAxle||'all',extra(t)];
    if(t.wheelbaseIn!=null)o.wheelbase=t.wheelbaseIn;
    tr.forEach(function(x){
      if(x.kingpinFt!=null)o[x.id+':kingpin']=x.kingpinFt;
      if(x.spareKind||extra(x).length)o[x.id+':spare']=[x.spareKind||'',x.spareAxle||'all',extra(x)];
      // opening a trailer's page fills in where its axles are drawn: only axles somewhere else are an edit
      var M=root.TireMath,own=M&&x.axlePositions&&x.axlePositions.length&&M.trailerGeometry(Object.assign({},x,{axlePositions:null}),k).positions;
      if(own&&x.axlePositions.some(function(v,i){return Math.abs(v-own[i])>.004;}))o[x.id+':axles']=x.axlePositions.map(function(v){return Math.round(v*100)/100;});
    });
    return Object.keys(o).length?'|'+JSON.stringify(o):'';
  }
  function hash(s){var h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(36);}
  // as installed: demoSet 2 (0.0.143 to 0.0.673), demoSet 3 (0.0.676), demoSet 4 (0.0.678 to 0.0.692), demoSet 5 (0.0.693), demoSet 6 (0.0.695 to 0.0.702)
  var UNTOUCHED={2:{'demo-prime':['nb8pz4'],'demo-ram3500':['9k2dyn','1al2d0m'],'demo-tesla':['60f4z8'],'demo-mirai':['wp3rq6']},
    3:{'demo-prime':['1xaoe8w'],'demo-ram3500':['1b6h76t'],'demo-tesla':['1x0iriy'],'demo-mirai':['tel8rw'],'demo-silverado':['152d24f'],'demo-tundra':['1dd7eiu'],'demo-semi':['1trukro'],'demo-daycab':['1l6apxt'],'demo-tanker':['18m3mke'],'demo-npr':['pavvrc'],'demo-f650':['1h8o3sd'],'demo-coach':['1ojwszs'],'demo-artic':['13of1df'],'demo-classa':['ni2iuw'],'demo-classc':['9tqrs5']},
    4:{'demo-prime':['nyw05g'],'demo-ram3500':['1iq7dhj'],'demo-tesla':['808hux'],'demo-mirai':['1jtfm0w'],'demo-silverado':['lzvs7k'],'demo-tundra':['qd6g9t'],'demo-semi':['1bw0zv3','1644g1x'],'demo-daycab':['dofno2','1ohzlda'],'demo-tanker':['k8trqf','33vagz'],'demo-npr':['g9e1p3','dfbfo9'],'demo-f650':['1iqb6iw','1oqj2ma'],'demo-coach':['1v52lwq','1h4e4sm'],'demo-artic':['14i54d3','yzaiaj'],'demo-classa':['1z0w16h','rsyn5f'],'demo-classc':['1o1pcl9','3v9wip']},
    5:{'demo-prime':['nyw05g'],'demo-ram3500':['1pcag8y'],'demo-tesla':['808hux'],'demo-mirai':['1jtfm0w'],'demo-silverado':['ezkawy'],'demo-tundra':['jjj473'],'demo-semi':['1k2o9a1'],'demo-daycab':['14ah0pw'],'demo-tanker':['kd0obs'],'demo-npr':['17vrxir'],'demo-f650':['1oqj2ma'],'demo-coach':['q3ewij'],'demo-artic':['yzaiaj'],'demo-classa':['13z7sas'],'demo-classc':['bb18h8']},
    6:{'demo-prime':['jvm7bp'],'demo-ram3500':['1k0smmp'],'demo-tesla':['1cab4ox'],'demo-mirai':['1ol170a'],'demo-silverado':['175x8rd'],'demo-tundra':['s2xm2r'],'demo-semi':['11qxgkg'],'demo-daycab':['18g1fjh'],'demo-tanker':['1tg9s3o'],'demo-npr':['vg1f3w'],'demo-f650':['7a1maj'],'demo-coach':['ckpjn0'],'demo-artic':['yzaiaj'],'demo-classa':['3s633f'],'demo-classc':['1h38as9']}};   // two: before and after its tire page was opened, which filled in 'miles'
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
  /* A checked photo on Wikimedia Commons for each demo that has an honest one: [car, picture, its page, by, license, note]. Fetched
   * on the phone like any other car's photo. None fits the Winnebago Vista or the Thor Four Winds: they keep the drawing. */
  var PHOTOS={
    'demo-prime':["2021 Toyota Prius Prime","https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b9/21_Toyota_Prius_Prime_LE.jpg/960px-21_Toyota_Prius_Prime_LE.jpg","https://commons.wikimedia.org/wiki/File:21_Toyota_Prius_Prime_LE.jpg","HJUdall","CC0",""],
    'demo-tesla':["2021 Tesla Model 3 Long Range AWD","https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e4/2021_Tesla_Model_3%2C_front_11.10.21.jpg/960px-2021_Tesla_Model_3%2C_front_11.10.21.jpg","https://commons.wikimedia.org/wiki/File:2021_Tesla_Model_3,_front_11.10.21.jpg","Kevauto","CC BY-SA 4.0",""],
    'demo-mirai':["2021 Toyota Mirai XLE","https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Toyota-Mirai-2021.jpg/960px-Toyota-Mirai-2021.jpg","https://commons.wikimedia.org/wiki/File:Toyota-Mirai-2021.jpg","Icke68746","CC0",""],
    'demo-ram3500':["2024 RAM 3500","https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d8/22_Ram_3500_Tradesman.jpg/960px-22_Ram_3500_Tradesman.jpg","https://commons.wikimedia.org/wiki/File:22_Ram_3500_Tradesman.jpg","HJUdall","CC0","2022 model, same look"],
    'demo-silverado':["2024 Chevrolet Silverado 2WD","https://thumb.wikimedia.org/wikipedia/commons/thumb/9/92/Chevrolet_Silverado_Las_Vegas_Fall_2024.jpg/960px-Chevrolet_Silverado_Las_Vegas_Fall_2024.jpg","https://commons.wikimedia.org/wiki/File:Chevrolet_Silverado_Las_Vegas_Fall_2024.jpg","TaurusEmerald","CC BY-SA 4.0",""],
    'demo-tundra':["2022 Toyota Tundra 4WD","https://thumb.wikimedia.org/wikipedia/commons/thumb/3/39/2022_Toyota_Tundra_CrewMax_SR5%2C_front_6.7.22.jpg/960px-2022_Toyota_Tundra_CrewMax_SR5%2C_front_6.7.22.jpg","https://commons.wikimedia.org/wiki/File:2022_Toyota_Tundra_CrewMax_SR5,_front_6.7.22.jpg","Kevauto","CC BY-SA 4.0",""],
    'demo-semi':["2024 Freightliner Cascadia","https://thumb.wikimedia.org/wikipedia/commons/thumb/5/50/Walmart_Freightliner_Cascadia_truck_-_Bainbridge%2C_GA_2026.jpg/960px-Walmart_Freightliner_Cascadia_truck_-_Bainbridge%2C_GA_2026.jpg","https://commons.wikimedia.org/wiki/File:Walmart_Freightliner_Cascadia_truck_-_Bainbridge,_GA_2026.jpg","FLGALine1999","CC0","another year, same generation"],
    'demo-daycab':["2024 Freightliner Cascadia","https://thumb.wikimedia.org/wikipedia/commons/thumb/9/93/Penske_Logistics_semi_truck_01.jpg/960px-Penske_Logistics_semi_truck_01.jpg","https://commons.wikimedia.org/wiki/File:Penske_Logistics_semi_truck_01.jpg","Penske Truck Leasing","CC BY-SA 4.0","another year, same generation"],
    'demo-tanker':["2024 Freightliner Cascadia","https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/Freightliner_Cascadia_-_Love%E2%80%99s_Travel_Centers.jpg/960px-Freightliner_Cascadia_-_Love%E2%80%99s_Travel_Centers.jpg","https://commons.wikimedia.org/wiki/File:Freightliner_Cascadia_-_Love%E2%80%99s_Travel_Centers.jpg","Winnebaggo","CC0","another year, same generation"],
    'demo-npr':["2023 Isuzu NPR-HD","https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bb/2024_Isuzu_NPR-HD_Box_Truck_in_Mineral_White%2C_front_left%2C_2026-05-09.jpg/960px-2024_Isuzu_NPR-HD_Box_Truck_in_Mineral_White%2C_front_left%2C_2026-05-09.jpg","https://commons.wikimedia.org/wiki/File:2024_Isuzu_NPR-HD_Box_Truck_in_Mineral_White,_front_left,_2026-05-09.jpg","Elise240SX","CC BY-SA 4.0","2024 model"],
    'demo-f650':["2024 Ford F-650","https://thumb.wikimedia.org/wikipedia/commons/thumb/1/11/U-Haul_26%E2%80%9D_Supermover_-_Ford_F-650.jpg/960px-U-Haul_26%E2%80%9D_Supermover_-_Ford_F-650.jpg","https://commons.wikimedia.org/wiki/File:U-Haul_26%E2%80%9D_Supermover_-_Ford_F-650.jpg","Winnebaggo","CC0","another year, same generation"],
    'demo-coach':["2021 MCI J4500","https://thumb.wikimedia.org/wikipedia/commons/thumb/5/52/BGSU_Falcons_MCI_J4500.jpg/960px-BGSU_Falcons_MCI_J4500.jpg","https://commons.wikimedia.org/wiki/File:BGSU_Falcons_MCI_J4500.jpg","Raymond Wambsgans","CC BY 2.0",""],
    'demo-artic':["2004 New Flyer D60LF","https://thumb.wikimedia.org/wikipedia/commons/thumb/6/62/Sound_Transit_D60LF_9536-K.jpg/960px-Sound_Transit_D60LF_9536-K.jpg","https://commons.wikimedia.org/wiki/File:Sound_Transit_D60LF_9536-K.jpg","Atomic Taco","CC BY-SA 1.0",""]
  };
  /** The demo's own photo, while it's still that vehicle -> { url, page, artist, license, note } or null. */
  function photo(c){var p=c&&c.demoMileage&&PHOTOS[c.id];return p&&p[0]===[c.year,c.make,c.model].join(' ')?{url:p[1],page:p[2],artist:p[3],license:p[4],note:p[5]}:null;}
  /* Each car and pickup's own size, for drawing it only (vehiclesize.js): [car, length, width, wheelbase, bumper to front axle], inches.
   * Sources: docs/DEMO_FLEET.md. The big vehicles keep theirs with their truck route sizes. */
  var SIZES={
    'demo-prime':['2021 Toyota Prius Prime',182.9,69.3,106.3,38],'demo-tesla':['2021 Tesla Model 3 Long Range AWD',184.8,72.8,113.2,33],'demo-mirai':['2021 Toyota Mirai XLE',195.8,74.2,114.9,38],
    'demo-ram3500':['2024 RAM 3500',260.8,96.5,169,39],'demo-silverado':['2024 Chevrolet Silverado 2WD',231.9,81.2,147.4,37],'demo-tundra':['2022 Toyota Tundra 4WD',233.6,80.2,145.7,38]
  };
  function size(c){var z=c&&c.demoMileage&&SIZES[c.id];return z&&z[0]===[c.year,c.make,c.model].join(' ')?{lengthFt:z[1]/12,widthFt:z[2]/12,frontAxle:z[4]/12,rearAxle:(z[4]+z[3])/12}:null;}
  root.DemoCars={photo:photo,size:size,VERSION:VERSION,SETS:SETS,STARTER:STARTER,create:create,upgrade:upgrade,untouched:untouched,print:print,hash:hash};
})(typeof window==='object'?window:globalThis);
