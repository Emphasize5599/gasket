// tools/gen-commercial-vehicles.js on a tiny made-up vPIC backup and recall file: which bodies, years and fuels fit one VIN,
// and how a motorhome is told from a trailer.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gasket-vpic-')),sql=path.join(dir,'vPICList_lite_2026_12.sql'),out=path.join(dir,'out.js'),N='\\N';
const table=(n,cols,rows)=>'COPY vpic.'+n+' ('+cols+') FROM stdin;\n'+rows.map(r=>r.join('\t')).join('\n')+'\n\\.\n';
const pat=(schema,keys,el,at)=>[0,schema,keys,el,at];
fs.writeFileSync(sql,'-- made up\n'+
 table('bodystyle','id, name',[[1,'Truck-Tractor'],[2,'Truck'],[3,'Motorhome'],[4,'Sedan/Saloon']])+table('fueltype','id, name',[[1,'Diesel'],[2,'Electric'],[4,'Gasoline']])+
 table('grossvehicleweightrating','id, name, sortorder, minrangeweight, maxrangeweight',[[9,'Class 8',16,33001,99999999]])+
 table('make','id, name',[[1,'BIG RIGS'],[2,'Coachco'],[3,'OTHER']])+table('model','id, name',[[1,'Hauler'],[2,'Mixer'],[3,'Tourer'],[4,'Quiet'],[5,'Newcomer']])+table('make_model','id, makeid, modelid',[[1,1,1],[2,1,2],[3,2,3],[4,1,4],[5,1,5]])+
 table('vinschema','id, name',[[1,'2010-2015'],[2,'2016-'],[3,'coaches']])+table('wmi','id, wmi, manufacturerid, makeid, vehicletypeid',[[1,'1AA',0,0,3],[2,'1BB',0,0,7],[3,'1TT',0,0,2]])+table('wmi_make','wmiid, makeid',[[1,1],[2,2],[3,1]])+
 table('wmi_vinschema','id, wmiid, vinschemaid, yearfrom, yearto',[[1,1,1,2010,2015],[2,1,2,2016,2020],[3,2,3,2012,2014],[4,3,1,1996,2009]])+
 table('enginemodelpattern','id, enginemodelid, elementid, attributeid',[])+
 table('pattern','id, vinschemaid, keys, elementid, attributeid',[
  // schema 1: A = tractor, B = truck; Hauler is only ever A, Mixer only B; diesel with A, gasoline with B
  pat(1,'A',5,1),pat(1,'B',5,2),pat(1,'AH',28,1),pat(1,'BM',28,2),pat(1,'*Q',28,4),pat(1,'A',24,1),pat(1,'B',24,4),
  // position 10 = D: model year 2013 only
  pat(1,'AN***|D',28,5),
  // schema 2 says nothing about bodies: Hauler stays what it was; it can be electric now
  pat(2,'*H',28,1),pat(2,'*',24,2),
  pat(3,'T',28,3),pat(3,'T',5,3),pat(3,'T',24,1)]));
const rec=(make,model,year,camp,text,type='V')=>{const r=Array(29).fill('');r[1]=camp;r[2]=make;r[3]=model;r[4]=String(year);r[10]=type;r[15]='20261201';r[19]=text;return r.join('\t');};
fs.writeFileSync(path.join(dir,'FLAT_RCL_POST_2010.txt'),[
 rec('COACHCO','VISTAVIEW',2018,'1','Coachco is recalling certain 2018-2020 Vistaview and Lakeside motorhomes. The step may bend.'),rec('COACHCO','VISTAVIEW',2020,'1b','Coachco is recalling certain 2020 Vistaview motorhomes.'),
 rec('COACHCO','PEBBLE',2018,'2','Coachco is recalling certain 2018 Pebble travel trailers.'),rec('COACHCO','PEBBLE',2018,'3','On certain motorhomes, the vent may fail.'),
 rec('COACHCO','PEBBLE LITE',2018,'3','On certain motorhomes, the vent may fail.'),
 rec('COACHCO','UNSURE',2018,'4','Coachco is recalling certain Unsure motorhomes, fifth wheels and travel trailers.'),
 rec('COACHCO','NEWNAME',2010,'5','Certain Newname motor homes may leak.'),rec('COACHCO','NEWNAME',2010,'6','Certain Newname motor homes may leak.'),rec('COACHCO','NEWNAME',2024,'7','Certain 2024 Newname travel trailers may leak.'),
 rec('COACHCO','CAMPSITE',2019,'8','Coachco is recalling recreational vehicles. See a list of the affected trailer models.'),
 rec('CITYBUS','MIDI',2019,'9','Citybus is recalling certain Midi school buses.'),rec('COACHCO','EQUIPMENT ONE',2019,'10','motorhomes','E')].join('\n'));
execFileSync(process.execPath,[path.resolve('tools/gen-commercial-vehicles.js'),sql,dir],{env:{...process.env,OUT:out},stdio:'pipe'});
const D=require(out),line=(k,m)=>((D.kinds[k].split('\n').find(l=>l.startsWith(m+'|'))||'').split('|')[1]||'').split(';').filter(Boolean);
assert.deepEqual([D.vpic,D.recalls],['2026-12','20261201']);
assert.deepEqual(line('semi','Big Rigs'),['Hauler~10-20~DE','Newcomer~13~D','Quiet~10-15~D'],'one VIN must fit model, body, fuel and year');
assert.deepEqual(line('straight','Big Rigs'),['Mixer~10-15~G','Quiet~10-15~G']);
assert.deepEqual(line('motorhome','Coachco'),['Newname~10~?~r','Tourer~12-14~D','Vistaview~18-20~?~r'],'trailers, mixed lists and unclear names stay out');
assert.deepEqual(line('bus','Citybus'),['Midi~19~?~r']);
fs.rmSync(dir,{recursive:true,force:true});
console.log('commercial vehicle list builder: bodies, years and fuels joined on one VIN, motorhomes told from trailers by their recalls');
