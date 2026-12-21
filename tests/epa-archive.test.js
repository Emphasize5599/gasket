// 0.0.612: EpaArchive answers fueleconomy.gov's menu and record requests from the EPA's vehicles.csv (as the Internet Archive
// saved it). Wiring checks run everywhere; the Java itself needs a JDK (enforced in CI with GASKET_NATIVE_TESTS=1).
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const main=fs.readFileSync('src/com/bensanzone/fuelmap/MainActivity.java','utf8'),garage=fs.readFileSync('assets/web/garage.js','utf8'),src=fs.readFileSync('src/com/bensanzone/fuelmap/EpaArchive.java','utf8');
assert(main.includes('public void epaArchive(final int reqId, final String path)'),'bridge method');
assert(main.includes('"https://web.archive.org/web/" + ts + "id_/" + EPA_ZIP'),'downloads the saved zip, original bytes (id_)');
assert(/EPA_ZIP = "https:\/\/www\.fueleconomy\.gov\/feg\/epadata\/vehicles\.csv\.zip"/.test(main),'only the EPA list, built natively (the page never picks the URL)');
assert(main.includes('"web.archive.org".equals(host)'),'refuses a redirect off the archive');
assert(garage.includes("call('epaArchive', typedPath(path,t))")&&garage.includes("call('fetchJson', EPA + path)"),'the site first, then the saved list (asked for the Add car type)');
// garage/epa-offline: never downloaded on its own; menus filtered by type (gasketType); download / delete / newest copy / metered
assert(main.includes('if (!csv.isFile()) throw new Exception("not_downloaded");'),'no silent download');
for(const m of ['public String epaListStatus()','public boolean epaListDelete()','public void epaListDownload(final int reqId, final String ts)','public void epaListNewest(final int reqId)','public boolean networkMetered()'])assert(main.includes(m),m);
assert(src.includes('static boolean fits(String type, String kind)')&&src.includes('a.get("gasketType")'),'menus by type');
assert(!/import android\./.test(src),'EpaArchive is plain Java');
if(spawnSync('javac',['-version']).error){if(process.env.GASKET_NATIVE_TESTS==='1')throw Error('JDK required');console.log('EPA archive wiring ok; the Java part needs a JDK (enforced in CI)');process.exit(0);}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gasket-epa-')),pkg=path.join(dir,'com/bensanzone/fuelmap');fs.mkdirSync(pkg,{recursive:true});
fs.copyFileSync(path.resolve('src/com/bensanzone/fuelmap/EpaArchive.java'),path.join(pkg,'EpaArchive.java'));
// Real rows from the 2026-11-29 list (columns cut to the ones read plus a quoted field), in the list's own column order.
const head='city08,comb08,cylinders,displ,eng_dscr,fuelType,fuelType1,highway08,id,make,model,trany,year,baseModel,trans_dscr,tCharger,sCharger,atvType';
const csv=[head,
 '54,52,4,1.8,,Regular,Regular Gasoline,50,41915,Toyota,Prius,Automatic (variable gear ratios),2020,Prius,,,,Hybrid',
 '19,23,6,3.6,,Regular,Regular Gasoline,30,40615,Dodge,Charger,Automatic 8-spd,2019,Charger,,,,',
 '19,23,6,3.6,FFV,Gasoline or E85,Regular Gasoline,30,40616,Dodge,Charger,Automatic 8-spd,2019,Charger,,,,FFV',
 '16,18,6,3.5,"(FFS,TRBO)",Regular,Regular Gasoline,22,48895,Ford,F150 Pickup 4WD,Automatic (S10),2025,F150,,T,,',
 '20,22,4,2.2,(FFS),Regular,Regular Gasoline,26,100,Dodge,Charger,Manual 5-spd,1985,Charger,SIL,,,',
 '20,22,4,2.2,(FFS),Regular,Regular Gasoline,26,101,Dodge,Charger,Manual 5-spd,1985,Charger,SIL,,,'].join('\r\n')+'\r\n';
fs.writeFileSync(path.join(dir,'vehicles.csv'),csv);
fs.writeFileSync(path.join(pkg,'EpaTest.java'),`package com.bensanzone.fuelmap;
import java.io.*;import java.nio.file.*;import java.util.zip.*;
public class EpaTest {
 static void eq(String a,String b,String m){if(!a.equals(b))throw new AssertionError(m+"\\n got:  "+a+"\\n want: "+b);}
 public static void main(String[] x) throws Exception {
  File dir=new File(x[0]);byte[] csv=Files.readAllBytes(new File(dir,"vehicles.csv").toPath());
  ByteArrayOutputStream zb=new ByteArrayOutputStream();try(ZipOutputStream z=new ZipOutputStream(zb)){z.putNextEntry(new ZipEntry("readme.txt"));z.write("x".getBytes());z.closeEntry();z.putNextEntry(new ZipEntry("vehicles.csv"));z.write(csv);z.closeEntry();}
  File out=new File(dir,"epa.csv");EpaArchive.unzipCsv(new ByteArrayInputStream(zb.toByteArray()),out);
  EpaArchive a=new EpaArchive(out);if(a.size()!=6)throw new AssertionError("rows "+a.size());
  eq(a.answer("menu/year"),"{\\"menuItem\\":[{\\"text\\":\\"2025\\",\\"value\\":\\"2025\\"},{\\"text\\":\\"2020\\",\\"value\\":\\"2020\\"},{\\"text\\":\\"2019\\",\\"value\\":\\"2019\\"},{\\"text\\":\\"1985\\",\\"value\\":\\"1985\\"}]}","years, newest first");
  eq(a.answer("menu/make?year=2019"),"{\\"menuItem\\":[{\\"text\\":\\"Dodge\\",\\"value\\":\\"Dodge\\"}]}","makes");
  eq(a.answer("menu/model?year=2025&make=Ford"),"{\\"menuItem\\":[{\\"text\\":\\"F150 Pickup 4WD\\",\\"value\\":\\"F150 Pickup 4WD\\"}]}","models (+ in the query decodes)");
  eq(a.answer("menu/options?year=2025&make=Ford&model=F150%20Pickup%204WD"),"{\\"menuItem\\":[{\\"text\\":\\"Auto (S10), 6 cyl, 3.5 L, Turbo\\",\\"value\\":\\"48895\\"}]}","option text like the web service");
  eq(a.answer("menu/options?year=2020&make=Toyota&model=Prius"),"{\\"menuItem\\":[{\\"text\\":\\"Auto (variable gear ratios), 4 cyl, 1.8 L\\",\\"value\\":\\"41915\\"}]}","CVT");
  eq(a.answer("menu/options?year=2019&make=Dodge&model=Charger"),"{\\"menuItem\\":[{\\"text\\":\\"Auto 8-spd, 6 cyl, 3.6 L\\",\\"value\\":\\"40615\\"},{\\"text\\":\\"Auto 8-spd, 6 cyl, 3.6 L, FFV\\",\\"value\\":\\"40616\\"}]}","FFV told apart");
  eq(a.answer("menu/options?year=1985&make=Dodge&model=Charger"),"{\\"menuItem\\":[{\\"text\\":\\"Man 5-spd, 4 cyl, 2.2 L ((FFS), SIL, Regular), EPA #100\\",\\"value\\":\\"100\\"},{\\"text\\":\\"Man 5-spd, 4 cyl, 2.2 L ((FFS), SIL, Regular), EPA #101\\",\\"value\\":\\"101\\"}]}","identical rows still differ");
  String r=a.answer("48895");if(!r.startsWith("{\\"city08\\":\\"16\\"")||!r.contains("\\"eng_dscr\\":\\"(FFS,TRBO)\\"")||!r.contains("\\"model\\":\\"F150 Pickup 4WD\\"")||!r.contains("\\"tCharger\\":\\"T\\""))throw new AssertionError("record: "+r);
  if(a.answer("999")!=null||a.answer("menu/other")!=null)throw new AssertionError("unknown = null");
  if(!a.answer("menu/options?year=2019&make=Nope&model=X").equals("{\\"menuItem\\":[]}"))throw new AssertionError("empty menu");
  // a zip without the list, or a list that isn't the EPA's, never replaces a good one
  ByteArrayOutputStream bad=new ByteArrayOutputStream();try(ZipOutputStream z=new ZipOutputStream(bad)){z.putNextEntry(new ZipEntry("other.csv"));z.write(csv);z.closeEntry();}
  try{EpaArchive.unzipCsv(new ByteArrayInputStream(bad.toByteArray()),out);throw new AssertionError("no list");}catch(IOException e){}
  ByteArrayOutputStream junk=new ByteArrayOutputStream();try(ZipOutputStream z=new ZipOutputStream(junk)){z.putNextEntry(new ZipEntry("vehicles.csv"));z.write("<html>down</html>".getBytes());z.closeEntry();}
  try{EpaArchive.unzipCsv(new ByteArrayInputStream(junk.toByteArray()),out);throw new AssertionError("junk");}catch(IOException e){}
  if(new EpaArchive(out).size()!=6)throw new AssertionError("the good list stays");
  System.out.println("ok");
 }
}`);
for(const [cmd,args] of [['javac',['com/bensanzone/fuelmap/EpaArchive.java','com/bensanzone/fuelmap/EpaTest.java']],['java',['-cp',dir,'com.bensanzone.fuelmap.EpaTest',dir]]]){const r=spawnSync(cmd,args,{cwd:dir,encoding:'utf8',timeout:60000});if(r.status!==0)throw Error(cmd+' failed:\n'+r.stdout+r.stderr);}
// garage/epa-offline: the Add car types on real rows: plug-in hybrids only, Gas without plug-ins or battery EVs, EVs only
const rows=JSON.parse(fs.readFileSync('tests/epa-rows.json','utf8')),cols=Object.keys(rows[0]),q=v=>/[",]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
fs.writeFileSync(path.join(dir,'rows.csv'),[cols.join(',')].concat(rows.map(r=>cols.map(c=>q(String(r[c]))).join(','))).join('\r\n')+'\r\n');
fs.writeFileSync(path.join(pkg,'EpaTypes.java'),'package com.bensanzone.fuelmap;\npublic class EpaTypes { public static void main(String[] x) throws Exception { EpaArchive a=new EpaArchive(new java.io.File(x[0])); for(int i=1;i<x.length;i++) System.out.println(a.answer(x[i])); } }');
const asks=['menu/year?gasketType=phev','menu/make?year=2023&gasketType=phev','menu/model?year=2021&make=Toyota&gasketType=phev','menu/model?year=2023&make=Jeep&gasketType=phev','menu/options?year=2023&make=Jeep&model=Wrangler%204dr%204WD&gasketType=phev',
 'menu/model?year=2021&make=Toyota&gasketType=fuel','menu/make?year=2023&gasketType=fuel','menu/model?year=2018&make=Chevrolet&gasketType=fuel','menu/make?year=2023&gasketType=ev','menu/model?year=2021&make=Toyota','42814'];
let r=spawnSync('javac',['com/bensanzone/fuelmap/EpaArchive.java','com/bensanzone/fuelmap/EpaTypes.java'],{cwd:dir,encoding:'utf8'});if(r.status!==0)throw Error(r.stderr);
r=spawnSync('java',['-cp',dir,'com.bensanzone.fuelmap.EpaTypes',path.join(dir,'rows.csv')].concat(asks),{cwd:dir,encoding:'utf8'});if(r.status!==0)throw Error(r.stderr);
const ans=r.stdout.trim().split(/\r?\n/),vals=i=>JSON.parse(ans[i]).menuItem.map(m=>m.text);
assert.deepEqual(vals(0),['2023','2021','2018'],'plug-in years');assert.deepEqual(vals(1),['Jeep'],'2023: no Toyota plug-in (the bZ4X is a battery EV)');
assert.deepEqual(vals(2),['Prius Prime','RAV4 Prime 4WD'],'2021 Toyota plug-ins only');assert.deepEqual(vals(3),['Wrangler 4dr 4xe'],'the 4xe, not the gas / mild hybrid Wrangler');assert.deepEqual(vals(4),[],'no plug-in version of the gas Wrangler');
assert.deepEqual(vals(5),['Mirai XLE','Prius','RAV4 AWD'],'Gas type: no plug-ins (fuel cell and hybrid stay)');assert.deepEqual(vals(6),['Jeep'],'Gas type: no battery EV');assert.deepEqual(vals(7),['Malibu'],'no Volt');
assert.deepEqual(vals(8),['Toyota'],'EV type: the bZ4X');assert.deepEqual(vals(9),['Mirai XLE','Prius','Prius Prime','RAV4 AWD','RAV4 Prime 4WD'],'no type: everything');
assert.equal(JSON.parse(ans[10]).rangeA,'25','records unchanged');
// the Lamborghini Revuelto: filed under "Hybrid", but it plugs in (charge240); the CX-90 4WD has gas and plug-in versions
const more=JSON.parse(fs.readFileSync('tests/epa-rows-phev.json','utf8'));
fs.writeFileSync(path.join(dir,'more.csv'),[cols.join(',')].concat(more.map(r=>cols.map(c=>q(String(r[c]))).join(','))).join('\r\n')+'\r\n');
r=spawnSync('java',['-cp',dir,'com.bensanzone.fuelmap.EpaTypes',path.join(dir,'more.csv'),'menu/make?year=2024&gasketType=fuel','menu/make?year=2024&gasketType=phev','menu/options?year=2024&make=Mazda&model=CX-90%204WD&gasketType=fuel','menu/model?year=2025&make=Toyota&gasketType=fuel'],{cwd:dir,encoding:'utf8'});if(r.status!==0)throw Error(r.stderr);
const out=r.stdout.trim().split(/\r?\n/).map(x=>JSON.parse(x).menuItem);
assert(!out[0].some(m=>m.text==='Lamborghini')&&out[0].some(m=>m.text==='Mazda'),'Gas type: no Revuelto');assert(out[1].some(m=>m.text==='Lamborghini')&&out[1].some(m=>m.text==='Mazda'),'it is a plug-in hybrid');
assert.deepEqual(out[2].map(m=>m.value).sort(),['46607','46608'],'Gas type: only the gas CX-90s');assert(!out[3].some(m=>/PHEV/.test(m.text)),'Gas type: no RAV4 PHEV');
console.log('EPA archive: menus, option texts, records, safe replacement, and menus by Add car type on real rows');
