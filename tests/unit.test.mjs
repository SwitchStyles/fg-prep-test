import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import * as c from '../public/calculator.mjs';
import {readCSV,parseForecast,parseSales} from '../public/import.mjs';
import {encodeBackup,decodeBackup,parseBackup} from '../public/backup.mjs';
import descriptor from '../public/module.mjs';
import {DB_NAME} from '../public/storage.mjs';
import {forecast,sales} from '../scripts/fixtures.mjs';
const start='2030-01-07',dates=c.weekDates(start),report=parseForecast(forecast()),replacement=parseForecast(forecast(start,2)),fresh=()=>c.applyForecast(c.initial(),report,{mode:'new',dates}),replace=(s=fresh(),d=[dates[0]],r=replacement)=>c.applyForecast(s,r,{dates:d}),row=(s,id,date=start)=>c.rowsFor(s.days[date]).find(x=>x.id===id),withCarry=(s=fresh(),id='beef',n=0)=>c.changeCarry(s,start,id,n),complete=()=>{let s=fresh();for(const i of c.ITEMS){if(!i.fixed)s=c.changeCarry(s,start,i.id,0);s=c.setDone(s,start,i.id,true)}return c.finishDay(s,start,'2030-01-07T12:00:00Z')},throws=fn=>assert.throws(fn),same=(a,b)=>assert.deepEqual(a,b);
const t=(group,name,fn)=>test(group+': '+name,fn);
const parser=[
 ['BOM and CRLF',()=>{same(parseForecast('\uFEFF'+forecast()).days,report.days);same(parseForecast(forecast()+'\r\n"Summarize by Action Date: Yes;\nFilter By: Category: Synthetic; "').days,report.days)}],
 ['quoted comma',()=>same(readCSV('"a,b",c'),[['a,b','c']])],
 ['escaped quote',()=>same(readCSV('"a""b",c'),[['a"b','c']])],
 ['quoted newline',()=>same(readCSV('"a\nb",c'),[['a\nb','c']])],
 ['blank lines',()=>same(readCSV('a,b\n\n c,d\n'),[['a','b'],[' c','d']])],
 ['unclosed quote rejected',()=>throws(()=>readCSV('"a'))],
 ['quote after content rejected',()=>throws(()=>readCSV('a"b'))],
 ['characters after quote rejected',()=>throws(()=>readCSV('"a"x'))],
 ['null rejected',()=>throws(()=>readCSV('a\0b'))],
 ['missing metadata rejected',()=>throws(()=>parseForecast(forecast().split('\r\n').slice(1).join('\r\n')))],
 ['wrong report rejected',()=>throws(()=>parseForecast(sales()))],
 ['missing header rejected',()=>throws(()=>parseForecast(forecast().replace('Action Date','Date')))],
 ['all 77 product/date records',()=>assert.equal(Object.values(report.days).flatMap(Object.keys).length,77)],
 ['reordered ingredient rows retain date mapping',()=>{let a=forecast().split('\r\n');same(parseForecast([...a.slice(0,3),...a.slice(3).reverse()].join('\r\n')).days,report.days)}],
 ['duplicate row rejected',()=>throws(()=>parseForecast(forecast()+'\r\n'+forecast().split('\r\n')[3]))],
 ['missing row rejected',()=>throws(()=>parseForecast(forecast().split('\r\n').slice(0,-1).join('\r\n')))],
 ['unknown product rejected',()=>throws(()=>parseForecast(forecast().replace('P00001','BAD')))],
 ['wrong units rejected',()=>throws(()=>parseForecast(forecast().replace('"Pound"','"Case"')))],
 ['negative rejected',()=>throws(()=>parseForecast(forecast().replace('"4.5"','"-4.5"')))],
 ['missing numeric rejected',()=>throws(()=>parseForecast(forecast().replace('"4.5"','""')))],
 ['nonconsecutive dates rejected',()=>throws(()=>parseForecast(forecast().replaceAll(dates[6],'2030-01-20')))],
 ['sales seven dates and values',()=>{let r=parseSales(sales());same(Object.keys(r.days),dates);assert.equal(r.days[start],1000)}],
 ['invalid sales week ending rejected',()=>throws(()=>parseSales(sales().replace('Week Ending\n'+dates[6],'Week Ending\n2030-01-20')))],
 ['sales wrong row rejected',()=>throws(()=>parseSales(sales().replace('Total Forecasted Sales','Other')))]
];parser.forEach(([n,f])=>t('import',n,f));
const expected={bacon:10,cheese:2,peppers:2,beef:3,dogs:20,jalapenos:2,lettuce:7,mushrooms:2,onions:2,potatoAM:3,tomatoes:2,potatoPM:1,wraps:2};
for(const [id,n] of Object.entries(expected))t('calculation',id+' audited build-to',()=>assert.ok(Math.abs(row(fresh(),id).build-n)<1e-9));
const calculations=[
 ['bacon zero carryover',()=>assert.equal(row(fresh(),'bacon').prep,10)],
 ['wraps always zero',()=>assert.equal(row(fresh(),'wraps').prep,2)],
 ['blank assumes zero without changing stored carryover',()=>{const r=row(fresh(),'beef');assert.equal(r.prep,3);assert.equal(r.onHand,null);assert.equal(r.done,false)}],
 ['confirmed zero yields round up',()=>assert.equal(row(withCarry(),'beef').prep,3)],
 ['fractional carry before rounding',()=>assert.equal(row(withCarry(fresh(),'beef',1.25),'beef').prep,2)],
 ['large carry clamps zero',()=>assert.equal(row(withCarry(fresh(),'beef',8),'beef').prep,0)],
 ['one case at 17.34 pounds',()=>{let s=fresh();s.days[start].quantities.P00003=17.34;assert.equal(row(s,'beef').build,2)}],
 ['configurable zero-case buffer',()=>assert.equal(row(c.setBuffer(fresh(),0,[start]),'beef').build,2)],
 ['fractional buffer',()=>assert.equal(row(c.setBuffer(fresh(),.5,[start]),'beef').build,2.5)],
 ['small potato forecast clamps PM',()=>{let s=fresh();s.days[start].quantities.P00012=20;assert.equal(row(s,'potatoPM').build,0);assert.equal(row(s,'potatoAM').build,.4)}],
 ['zero potato forecast',()=>{let s=fresh();s.days[start].quantities.P00012=0;assert.equal(row(s,'potatoAM').build+row(s,'potatoPM').build,0)}],
 ['split conserves raw bags',()=>{let s=fresh();s.days[start].quantities.P00012=997;assert.ok(Math.abs(row(s,'potatoAM').build+row(s,'potatoPM').build-997/50)<1e-9)}],
 ['roundup avoids floating-point noise',()=>assert.equal(c.ceil(6.300000000000001/3.15),2)],
 ['negative carry rejected',()=>throws(()=>withCarry(fresh(),'beef',-1))],
 ['excluded manual items absent',()=>assert.ok(!c.ITEMS.some(i=>/pickle|mayo|cherr|straw|banana|coffee/i.test(i.name)))]
];calculations.forEach(([n,f])=>t('calculation',n,f));
const selection=[
 ['new week has seven days',()=>same(Object.keys(fresh().days),dates)],
 ['new week requires all dates',()=>throws(()=>c.applyForecast(c.initial(),report,{mode:'new',dates:[start]}))],
 ['new week cannot overlap',()=>throws(()=>c.applyForecast(fresh(),report,{mode:'new',dates}))],
 ['one date changed only',()=>{let s=fresh(),n=replace(s);for(const d of dates.slice(1))same(n.days[d],s.days[d]);same(n.days[start].quantities,replacement.days[start])}],
 ['multi-date changes only two',()=>{let s=fresh(),n=replace(s,[dates[1],dates[4]]);for(const d of dates.filter(d=>![dates[1],dates[4]].includes(d)))same(n.days[d],s.days[d])}],
 ['no dates rejected',()=>throws(()=>replace(fresh(),[]))],
 ['duplicates rejected',()=>throws(()=>replace(fresh(),[start,start]))],
 ['out of window rejected',()=>throws(()=>replace(fresh(),['2030-01-30']))],
 ['non-existing date rejected',()=>throws(()=>replace(c.initial()))],
 ['report from other store rejected',()=>throws(()=>replace(fresh(),[start],parseForecast(forecast(start,1,'SYNTHETIC OTHER'))))],
 ['same quantities rejected',()=>throws(()=>replace(fresh(),[start],report))],
 ['carryover preserved',()=>assert.equal(row(replace(withCarry(fresh(),'beef',1.25)),'beef').onHand,1.25)],
 ['other date buffer unchanged',()=>assert.equal(replace(c.setBuffer(fresh(),3,[dates[1]])).days[dates[1]].buffer,3)],
 ['replacement retains prior snapshot',()=>same(replace().forecastHistory[0].previous,fresh().days[start])],
 ['replacement resets done',()=>assert.equal(replace(c.setDone(fresh(),start,'bacon',true)).days[start].done.bacon,false)],
 ['completed replacement blocked',()=>throws(()=>replace(complete()))],
 ['explicit completed reopen preserves snapshot',()=>{let s=complete(),n=c.applyForecast(s,replacement,{dates:[start],reopen:[start]});assert.equal(n.days[start].completed,false);same(n.prepHistory.at(-1).day,s.days[start])}],
 ['next week preserves existing dates',()=>{let s=fresh(),r=parseForecast(forecast('2030-01-14')),n=c.applyForecast(s,r,{mode:'new',dates:c.weekDates(r.start)});for(const d of dates)same(n.days[d],s.days[d]);assert.equal(n.weeks.length,2)}],
 ['US civil date conversion',()=>assert.equal(c.dateKey('1/7/2030'),start)],
 ['invalid calendar day rejected',()=>throws(()=>c.dateKey('02/30/2030'))],
 ['leap day handles rollover',()=>assert.equal(c.nextDate('2028-02-28'),'2028-02-29')],
 ['week crosses year boundary',()=>assert.equal(c.weekDates('2030-12-29')[6],'2031-01-04')]
];selection.forEach(([n,f])=>t('selection',n,f));
const stateTests=[
 ['initial validates',()=>same(c.validate(c.initial()),c.initial())],
 ['state is clone',()=>{let s=fresh(),n=c.validate(s);n.days[start].buffer=9;assert.equal(s.days[start].buffer,1)}],
 ['backup envelope roundtrip',()=>same(decodeBackup(encodeBackup(fresh())),fresh())],
 ['JSON backup roundtrip',()=>same(parseBackup(JSON.stringify(encodeBackup(complete()))),complete())],
 ['foreign module rejected',()=>throws(()=>decodeBackup({...encodeBackup(fresh()),module:'inventory'}))],
 ['future schema rejected',()=>throws(()=>decodeBackup({...encodeBackup(fresh()),schema:2}))],
 ['bad format rejected',()=>throws(()=>decodeBackup({...encodeBackup(fresh()),format:'other'}))],
 ['unexpected backup keys rejected',()=>throws(()=>decodeBackup({...encodeBackup(fresh()),extra:true}))],
 ['malformed JSON rejected',()=>throws(()=>parseBackup('{'))],
 ['negative archived quantity rejected',()=>{let s=replace();s.forecastHistory[0].previous.quantities.P00003=-1;throws(()=>c.validate(s))}],
 ['fixed bacon tampering rejected',()=>{let s=fresh();s.days[start].onHand.bacon=1;throws(()=>c.validate(s))}],
 ['fixed wraps tampering rejected',()=>throws(()=>c.changeCarry(fresh(),start,'wraps',1))],
 ['unfinished day cannot complete',()=>throws(()=>c.finishDay(fresh(),start))],
 ['blank item can be deliberately completed',()=>{const s=c.setDone(fresh(),start,'beef',true);assert.equal(row(s,'beef').done,true);assert.equal(row(s,'beef').onHand,null)}],
 ['completed flag stored',()=>assert.equal(complete().days[start].completed,true)],
 ['completion history records day',()=>{let s=complete();same(s.prepHistory[0].day,s.days[start])}],
 ['completed carryover immutable',()=>throws(()=>c.changeCarry(complete(),start,'beef',1))],
 ['completed buffer immutable',()=>throws(()=>c.setBuffer(complete(),2,[start]))],
 ['reopen preserves prior record',()=>{let s=complete(),n=c.reopenDay(s,start);same(n.prepHistory.at(-1).day,s.days[start]);assert.equal(n.days[start].completed,false)}],
 ['unknown theme rejected',()=>throws(()=>c.setTheme(fresh(),'neon'))],
 ['theme persists in backup',()=>assert.equal(decodeBackup(encodeBackup(c.setTheme(fresh(),'dark'))).theme,'dark')],
 ['missing store rejected',()=>throws(()=>c.validate({...fresh(),store:null}))]
];stateTests.forEach(([n,f])=>t('state',n,f));
const viewTests=[
 ['empty active calculation',()=>same(c.calculate(c.initial()),[])],
 ['daily rows count 13',()=>assert.equal(c.calculate(fresh()).length,13)],
 ['selection changes active date',()=>assert.equal(c.selectDay(fresh(),dates[5]).activeDate,dates[5])],
 ['missing selected date rejected',()=>throws(()=>c.selectDay(fresh(),'2030-02-01'))],
 ['weekly row count',()=>assert.equal(c.weekly(fresh()).length,13)],
 ['weekly seven values',()=>assert.ok(c.weekly(fresh()).every(r=>r.values.length===7))],
 ['weekly prep includes assumed zero carryover',()=>{const p=c.weekly(fresh()).find(r=>r.id==='beef');same(p.values,[3,4,4,4,4,4,4]);assert.equal(p.total,27);const b=c.weekly(fresh(),'build').find(r=>r.id==='beef');assert.equal(b.values[0],3);assert.equal(b.values.length,7);assert.ok(b.total>21)}],
 ['wrap weekly total 14',()=>assert.equal(c.weekly(fresh()).find(r=>r.id==='wraps').total,14)],
 ['weekly CSV headers',()=>{same(readCSV(c.exportWeek(fresh()))[0],['Item','Unit',...dates,'Total']);const b=readCSV(c.exportWeek(fresh(),'build')).find(r=>r[0]==='Ground beef');assert.equal(b[2],'3');assert.ok(Number(b.at(-1))>21)}],
 ['weekly CSV row count',()=>assert.equal(readCSV(c.exportWeek(fresh())).length,14)],
 ['optional sales never changes quantities',()=>{let s=fresh(),n=c.applySales(s,parseSales(sales()),dates);same(n.days,s.days);same(c.calculate(n),c.calculate(s))}],
 ['sales replacement leaves other sales unchanged',()=>{let r=parseSales(sales()),s=c.applySales(fresh(),r,dates);r.days[start]=999;let n=c.applySales(s,r,[start]);assert.equal(n.sales[start],999);assert.equal(n.sales[dates[1]],1100)}]
];viewTests.forEach(([n,f])=>t('view',n,f));
const contractTests=[
 ['native descriptor identity',()=>same([descriptor.id,descriptor.version,descriptor.contract],['prep','1.3.1',1])],
 ['native required capabilities',()=>same(descriptor.capabilities,['offline','backup','calculate'])],
 ['native schema versions',()=>same([descriptor.storageSchema,descriptor.backupSchema],[1,1])],
 ['standalone namespace separate',()=>{assert.equal(DB_NAME,'fg-standalone-test-module-prep');assert.notEqual(DB_NAME,'fg-suite-test-module-prep')}],
 ['PWA relative directory scope',()=>{let m=JSON.parse(readFileSync('public/manifest.webmanifest'));same([m.id,m.scope,m.start_url,m.display],['./','./','./','standalone'])}],
 ['PWA local PNG icons',()=>{let m=JSON.parse(readFileSync('public/manifest.webmanifest'));for(const i of m.icons){let b=readFileSync('public/'+i.src);assert.equal(b.readUInt32BE(16),parseInt(i.sizes));assert.equal(b.readUInt32BE(20),parseInt(i.sizes))}}],
 ['synthetic fixture store clearly labelled',()=>assert.ok(parseForecast(readFileSync('public/fixtures/forecast.csv','utf8')).store.startsWith('SYNTHETIC'))],
 ['fixture exactly reproducible',()=>assert.equal(readFileSync('public/fixtures/forecast.csv','utf8'),forecast())],
 ['build stamp generator and asset integrity',()=>{execFileSync(process.execPath,['scripts/stamp.mjs'],{env:{...process.env,BUILD_SHA:'unit-test-stamp'}});let m=JSON.parse(readFileSync('_site/asset-manifest.json'));assert.equal(m.sha,'unit-test-stamp');for(const a of m.assets)assert.equal(createHash('sha256').update(readFileSync('_site/'+a.path)).digest('hex'),a.sha256)}],
 ['worker stamp and isolated cache',()=>{let w=readFileSync('_site/sw.js','utf8');assert.match(w,/unit-test-stamp/);assert.match(w,/fg-prep-test-assets-/);assert.doesNotMatch(w,/__ASSETS__|__BUILD_SHA__/)}],
 ['deploy only exact TEST repo and main',()=>{let w=readFileSync('.github/workflows/deploy.yml','utf8');assert.match(w,/SwitchStyles\/fg-prep-test/);assert.match(w,/refs\/heads\/main/);assert.match(w,/needs: \[regression\]/)}],
 ['no real workbooks or production paths in deploy assets',()=>{let m=JSON.parse(readFileSync('_site/asset-manifest.json'));assert.ok(m.assets.every(a=>!(/\.xlsx|\.docx|production|upstream/i.test(a.path))));assert.ok(existsSync('public/fixtures/sales.csv'))}]
];contractTests.forEach(([n,f])=>t('contract',n,f));

const revision3=[
 ['all 11 editable blanks calculate independent of completion',()=>{let s=fresh();for(const i of c.ITEMS.filter(i=>!i.fixed)){const r=row(s,i.id);assert.equal(r.onHand,null);assert.equal(r.prep,c.ceil(r.build));assert.equal(r.done,false)}}],
 ['zero is explicit and never completes an item',()=>{let s=withCarry();assert.equal(row(s,'beef').onHand,0);assert.equal(row(s,'beef').done,false);assert.equal(row(s,'beef').prep,3)}],
 ['clearing a positive amount restores assumed zero',()=>{let s=withCarry(withCarry(fresh(),'beef',2),'beef',null);assert.equal(row(s,'beef').prep,3);assert.equal(row(s,'beef').onHand,null)}],
 ['changing a checked amount reopens just that item',()=>{let s=c.setDone(c.setDone(fresh(),start,'cheese',true),start,'beef',true);s=withCarry(s,'beef',1);assert.equal(row(s,'beef').done,false);assert.equal(row(s,'cheese').done,true)}],
 ['repeating explicit zero preserves deliberate completion',()=>{let s=c.setDone(withCarry(),start,'beef',true);same(withCarry(s),s)}],
 ['same blank does not clear deliberate completion',()=>{let s=c.setDone(fresh(),start,'beef',true);same(withCarry(s,'beef',null),s)}],
 ['independent blank completion round trip',()=>{let s=c.setDone(fresh(),start,'beef',true);same(decodeBackup(encodeBackup(s)),s)}],
 ['complete all items with blank carryover and retain history',()=>{let s=fresh();for(let i of c.ITEMS)s=c.setDone(s,start,i.id,true);s=c.finishDay(s,start);assert.equal(s.days[start].completed,true);assert.equal(s.prepHistory[0].day.onHand.beef,null);assert.equal(row(s,'beef').prep,3);same(decodeBackup(encodeBackup(s)),s)}],
 ['locked blank and explicit zero remain immutable',()=>{let s=fresh();for(let i of c.ITEMS)s=c.setDone(s,start,i.id,true);s=c.finishDay(s,start);throws(()=>withCarry(s));throws(()=>c.setDone(s,start,'beef',false))}],
 ['weekly mix of blank, zero and nonzero totals',()=>{let s=withCarry(fresh(),'beef',1);s=c.changeCarry(s,dates[1],'beef',0);const r=c.weekly(s).find(r=>r.id==='beef');same(r.values,[2,4,4,4,4,4,4]);assert.equal(r.total,26)}],
 ['zero changes only selected item and date',()=>{let s=fresh(),n=withCarry(s,'cheese',0);for(const d of dates.slice(1))same(n.days[d],s.days[d]);for(const i of c.ITEMS.filter(i=>i.id!=='cheese'))same(row(n,i.id),row(s,i.id))}],
 ['negative nonfinite and excessive carryover still rejected',()=>{for(const v of [-1,NaN,Infinity,1e8+1,'0'])throws(()=>withCarry(fresh(),'beef',v))}]
];revision3.forEach(([n,f])=>t('revision 3',n,f));

// Revision 6, 24 new checks. Use the exact pinned R5 calculator validator for
// backwards compatibility rather than a mock or an updated schema.
import * as r5 from './reference/revision5-calculator.mjs';
const overlapStart=dates[3],overlap=parseForecast(forecast(overlapStart,2)),overlapDays=c.weekDates(overlapStart),newDates=overlapDays.slice(4);
const extend=(s=fresh(),selected=newDates,opts={})=>c.applyForecast(s,overlap,{mode:'extend',dates:selected,...opts});
const newer=()=>extend();
const r6=[
 ['classifies initial, replacement and overlap by exact calendar dates',()=>{same(c.forecastSelection(c.initial(),report).mode,'new');same(c.forecastSelection(fresh(),replacement).mode,'replace');same(c.forecastSelection(fresh(),overlap),{all:overlapDays,missing:newDates,mode:'extend'})}],
 ['overlap adds exactly three new canonical records and a seven-day report',()=>{let s=newer();same(Object.keys(s.days).sort(),[...dates,...newDates]);same(s.weeks,[start,overlapStart]);same(s.activeWeek,overlapStart)}],
 ['new dates use their own ingredient quantities and current default buffer',()=>{let s=extend(c.setBuffer(fresh(),2));for(const d of newDates){same(s.days[d].quantities,overlap.days[d]);assert.equal(s.days[d].buffer,2);assert.equal(s.days[d].onHand.beef,null)}}],
 ['extension leaves all unselected old dates byte-for-byte intact',()=>{let s=withCarry();s=c.setDone(s,dates[5],'beef',true);let n=extend(s);for(const d of dates)same(n.days[d],s.days[d]);same(n.forecastHistory,[])}],
 ['selective overlapping replacement preserves carryover and changes only selected date',()=>{const d=dates[4];let s=c.setDone(c.changeCarry(fresh(),d,'beef',1.25),d,'beef',true),n=extend(s,[d,...newDates]);same(n.days[d].quantities,overlap.days[d]);assert.equal(n.days[d].onHand.beef,1.25);assert.equal(n.days[d].done.beef,false);for(const other of dates.filter(x=>x!==d))same(n.days[other],s.days[other]);same(n.forecastHistory[0].previous,s.days[d])}],
 ['missing a new date rejects the whole extension',()=>{let s=fresh(),before=c.clone(s);throws(()=>extend(s,newDates.slice(1)));same(s,before)}],
 ['wrong store and duplicate selection reject extensions',()=>{throws(()=>extend(fresh(),[...newDates,newDates[0]]));throws(()=>c.applyForecast(fresh(),parseForecast(forecast(overlapStart,2,'SYNTHETIC OTHER')),{mode:'extend',dates:newDates}))}],
 ['completed overlap unchanged by default and explicit reopening required',()=>{let s=fresh(),d=dates[4];for(const i of c.ITEMS)s=c.setDone(s,d,i.id,true);s=c.finishDay(s,d);same(extend(s).days[d],s.days[d]);throws(()=>extend(s,[d,...newDates]));let n=extend(s,[d,...newDates],{reopen:[d]});same(n.prepHistory.at(-1).day,s.days[d]);assert.equal(n.days[d].completed,false)}],
 ['repeated report cannot duplicate dates or reset existing entries',()=>{let n=newer();same(c.forecastSelection(n,overlap).mode,'replace');throws(()=>extend(n));same(n.weeks,[start,overlapStart])}],
 ['selecting a shared date retains the active report rather than the first report',()=>{let n=c.selectReport(newer(),overlapStart);n=c.selectDay(n,dates[5]);assert.equal(n.activeWeek,overlapStart);assert.equal(n.activeDate,dates[5])}],
 ['rolling seven day totals bridge saved report boundaries',()=>{let s=newer(),begin=dates[2],v=c.weekly(s,'build',begin).find(r=>r.id==='beef');same(v.values,c.weekDates(begin).map(d=>row(s,'beef',d).build));assert.equal(v.total,v.values.reduce((a,b)=>a+b,0))}],
 ['rolling missing forecasts remain null, never zero or a partial total',()=>{let s=fresh(),v=c.weekly(s,'prep',dates[5]).find(r=>r.id==='beef');same(v.values.slice(2),Array(5).fill(null));assert.equal(v.total,null)}],
 ['rolling CSV uses correct dates and empty cells for missing forecast',()=>{let rows=readCSV(c.exportWeek(fresh(),'prep',dates[5]));same(rows[0],['Item','Unit',...c.weekDates(dates[5]),'Total']);same(rows.find(r=>r[0]==='Ground beef').slice(4),Array(6).fill(''))}],
 ['civil local date handles Dec 31 and year rollover',()=>{assert.equal(c.localToday(new Date(2030,11,31,23,59)), '2030-12-31');assert.equal(c.localToday(new Date(2031,0,1,0,1)), '2031-01-01');same(c.weekDates('2030-12-29').at(-1),'2031-01-04')}],
 ['report deletion preview accurately distinguishes shared and exclusive dates',()=>{same(c.deleteReportPlan(newer(),overlapStart),{exclusive:newDates,shared:overlapDays.slice(0,4),completed:[]})}],
 ['deleting overlapping report retains shared records and resets selection safely',()=>{let s=newer(),n=c.deleteReport(s,overlapStart);same(n.weeks,[start]);same(n.days,fresh().days);assert.equal(n.activeWeek,start);assert.ok(dates.includes(n.activeDate))}],
 ['deleting original report keeps shared values and the later report',()=>{let s=newer();s=c.changeCarry(s,dates[4],'beef',2);let n=c.deleteReport(s,start);same(n.weeks,[overlapStart]);same(n.days[dates[4]],s.days[dates[4]]);same(Object.keys(n.days).sort(),overlapDays)}],
 ['deletion removes sales and histories only for exclusive dates',()=>{let s=replace(fresh(),[start,dates[4]]);s=c.applySales(s,parseSales(sales()),dates);s=extend(s);let n=c.deleteReport(s,start);assert.equal(n.sales[start],undefined);assert.equal(n.sales[dates[4]],s.sales[dates[4]]);same(n.forecastHistory.map(h=>h.date),[dates[4]])}],
 ['last report deletion clears selection and permits new store',()=>{let n=c.deleteReport(fresh(),start);same(n.days,{});same(n.weeks,[]);assert.equal(n.activeDate,null);assert.equal(n.store,null);const r=parseForecast(forecast(start,0,'SYNTHETIC OTHER'));assert.equal(c.applyForecast(n,r,{mode:'new',dates}).store,r.store)}],
 ['invalid delete cannot mutate dates or histories',()=>{let s=newer(),before=c.clone(s);throws(()=>c.deleteReport(s,'2030-02-01'));same(s,before)}],
 ['clear all removes operational data while retaining theme and default beef buffer',()=>{let s=c.setTheme(c.setBuffer(c.applySales(extend(replace()),parseSales(sales()),dates),3),'dark');let n=c.clearPrepData(s);same(n,{...c.initial(),theme:'dark',buffer:3});assert.equal(s.weeks.length,2)}],
 ['R5 backup and reference calculator are accepted by Revision 6 unchanged',()=>{let s=r5.applyForecast(r5.initial(),report,{mode:'new',dates});s=r5.changeCarry(s,start,'beef',1.25);same(decodeBackup({format:'fg-calculator-backup',module:'prep',schema:1,data:s}),s);assert.equal(createHash('sha256').update(readFileSync('tests/reference/revision5-calculator.mjs')).digest('hex'),'6ed77a8ba52335057b80c33cf6be68032bcf4f6a483bff6677a3280c3e4e9360')}],
 ['R6 overlapping backup validates and calculates identically under exact R5 source',()=>{let s=extend(withCarry(),[dates[4],...newDates]);let b=encodeBackup(s);same(r5.validate(b.data),s);same(r5.calculate(b.data),c.calculate(s));same(r5.weekly(b.data),c.weekly(s));same(r5.selectDay(b.data,dates[4]).days[dates[4]],s.days[dates[4]])}],
 ['R5 validator reads cleared and partially deleted R6 backups and recovery state',()=>{let s=newer(),deleted=c.deleteReport(s,start),cleared=c.clearPrepData(s);for(const v of [s,deleted,cleared])same(r5.validate(encodeBackup(v).data),v);same(decodeBackup(encodeBackup(s)),s)}]
];r6.forEach(([n,f])=>t('revision 6',n,f));

// Revision 7: 16 display-contract and data-preservation checks.
import {PREP_LABELS} from '../public/module.mjs';
const approvedLabels={
 bacon:['Sheets',''],cheese:['Sleeve','3 stacks = 1 sleeve'],
 peppers:['1/9 Pan','2 peppers = 1 pan'],beef:['Cases','1 cambro = 1 case'],
 dogs:['Each',''],jalapenos:['1/9 Pan','8 peppers = 1 pan'],
 lettuce:['Heads','2 heads = 1 pan'],mushrooms:['80 oz Bags','1 bag = 1 pan'],
 onions:['1/3 Pan','7 onions = 1 pan'],potatoAM:['Bags','3 buckets = 1 bag'],
 tomatoes:['1/3 Pan','16 tomatoes = 1 pan'],potatoPM:['Bags','3 buckets = 1 bag'],
 wraps:['Heads','2 heads = 1 pan']
};
for(const [id,[unit,reference]] of Object.entries(approvedLabels))
 t('revision 7',id+' approved daily unit and reference',()=>same(PREP_LABELS[id],{unit,reference}));
t('revision 7','exactly one immutable display label per canonical item',()=>{
 same(Object.keys(PREP_LABELS),c.ITEMS.map(i=>i.id));
 assert.ok(Object.isFrozen(PREP_LABELS)&&Object.values(PREP_LABELS).every(Object.isFrozen));
});
t('revision 7','pinned R6 calculation and import references plus unchanged live storage and backup sources',()=>{
 for(const [name,hash] of Object.entries({
  calculator:'331cb6c985bd6d7391ed1d0956ac7b54fac15bc2a5427e68aade8014411d9d85',
  storage:'9475544ebd750ad6a1fa969fbe3151019c210e700ef3429d0963c85a7e742054',
  backup:'59980cf0a2061427f4a41e90d68160203906921e7d5a95b0ab5b0075137bc045',
  import:'3bed8eaffc1aaad3d2ad2709f2abb312d043260998891fe33778eb5d60744e44'
 }))assert.equal(createHash('sha256').update(readFileSync(['calculator','import'].includes(name)?'tests/reference/r6-'+name+'.mjs':'public/'+name+'.mjs')).digest('hex'),hash,name);
 for(const [name,hash] of Object.entries({calculator:'b749d998217395892ff8ff5011a61b59682e4a81ddc18ef38d06bf3d9a336950',import:'8d08ddaf919bdfa5c8376c89c13fa0f4a0b066a08f45414df34626a68e3325b0'}))assert.equal(createHash('sha256').update(readFileSync('public/'+name+'.mjs')).digest('hex'),hash,name);
});
t('revision 7','head, case and bag values retain R5 calculations, CSV units and backup state',()=>{
 let s=fresh();s=c.changeCarry(s,start,'lettuce',2);s=c.changeCarry(s,start,'beef',1.25);s=c.setDone(s,start,'cheese',true);
 same(c.rowsFor(s.days[start]),r5.rowsFor(s.days[start]));
 same(c.weekly(s,'build'),r5.weekly(s,'build'));same(c.exportWeek(s),r5.exportWeek(s));
 same(r5.validate(decodeBackup(encodeBackup(s))),s);
 assert.equal(row(s,'lettuce').prep,5);assert.equal(row(s,'wraps').prep,2);
 assert.equal(row(s,'beef').prep,2);assert.equal(row(s,'potatoAM').prep,3);
});

// Revision 7 branding refresh: four additional checks including the approved art bytes.
const iconSizes={
 'icon-180.png':[180,'17ec622959682bdfdf8f041dfe087ce0c59bbe482befb95bbde4d89de80bee32'],
 'icon-192.png':[192,'26f50aaff69f4c220b38f6b8f6a15fbb9ca8dbd7d2468126a1534f83b8465258'],
 'icon-512.png':[512,'4ef560be0d0c83de8a3fedfb07a861f11a751155876eb93da2cc65824f809b96'],
 'icon-maskable-512.png':[512,'729adf105bb85565e07ee56cb323544ac6b93b8232a89eb33170b49f5f9ba753']
};
t('branding','all four approved opaque PNGs have the exact sizes and artwork hashes',()=>{
 for(const [name,[size,hash]] of Object.entries(iconSizes)){
  const b=readFileSync('public/'+name);
  assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(b.subarray(12,16).toString(),'IHDR');
  same([b.readUInt32BE(16),b.readUInt32BE(20),b[24],b[25]],[size,size,8,2]);
  assert.equal(createHash('sha256').update(b).digest('hex'),hash,name);
 }
});
t('branding','manifest separates standard and maskable art without changing installation identity',()=>{
 const m=JSON.parse(readFileSync('public/manifest.webmanifest','utf8'));
 same([m.id,m.start_url,m.scope,m.display,m.name,m.short_name,m.theme_color,m.background_color],['./','./','./','standalone','Prep Calculator TEST','Prep TEST','#c41425','#f5f4f2']);
 same(m.icons,[
  {src:'icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},
  {src:'icon-512.png',sizes:'512x512',type:'image/png',purpose:'any'},
  {src:'icon-maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}
 ]);
});
t('branding','Apple Touch, favicon and header use the correct standard assets',()=>{
 const html=readFileSync('public/index.html','utf8');
 assert.match(html,/<link rel="apple-touch-icon" sizes="180x180" href="\.\/prep-test-touch-r1\.png">/);
 assert.match(html,/<link rel="icon" type="image\/png" sizes="192x192" href="\.\/prep-test-favicon-r1\.png">/);
 assert.match(html,/<div class="brand"><img src="\.\/icon-192\.png"/);
});
t('branding','all four artwork files are covered by the stamped manifest and offline worker',()=>{
 const m=JSON.parse(readFileSync('_site/asset-manifest.json','utf8'));
 const worker=readFileSync('_site/sw.js','utf8');
 for(const [path,[,hash]] of Object.entries(iconSizes)){
  same(m.assets.find(a=>a.path===path),{path,sha256:hash});
  assert.equal(createHash('sha256').update(readFileSync('_site/'+path)).digest('hex'),hash);
  assert.ok(worker.includes(JSON.stringify({path,sha256:hash})));
 }
});

// Restore the six baseline checks missing from the proposal's 182-check assumption.
t('baseline supplement','build-to and prep have matching canonical item order',()=>same(c.weekly(fresh(),'build').map(r=>r.id),c.weekly(fresh(),'prep').map(r=>r.id)));
t('baseline supplement','weekly build-to retains fractional quantities',()=>assert.equal(c.weekly(fresh(),'build').find(r=>r.id==='bacon').values[1],c.rowsFor(fresh().days[dates[1]])[0].build));
t('baseline supplement','weekly build-to is independent of carryover',()=>same(c.weekly(withCarry(fresh(),'beef',2),'build'),c.weekly(fresh(),'build')));
t('baseline supplement','weekly CSV keeps canonical units even with revised display labels',()=>assert.match(c.exportWeek(fresh(),'build'),/"Ground beef","cases"/));
t('baseline supplement','beef presentation uses lowercase cambro',()=>assert.equal(PREP_LABELS.beef.reference,'1 cambro = 1 case'));
t('baseline supplement','module and storage schema contract remains native v1',()=>same([descriptor.contract,descriptor.storageSchema,descriptor.backupSchema,DB_NAME],[1,1,1,'fg-standalone-test-module-prep']));

// Thirty planned print/PDF checks, no changes to calculator state or formula paths.
import {dailyReport,weeklyReport,reportLayout,reportSVG,reportPDF,reportNumber} from '../public/module.mjs';
const dReport=()=>dailyReport(fresh(),start),wReport=()=>weeklyReport(fresh(),start);
const pdfString=r=>new TextDecoder().decode(reportPDF(r));
const expectedNames=['Bacon','Cheese','Green peppers','Ground beef','Hot dogs','Jalapeños','Shredded lettuce','Mushrooms','Onions','Potatoes AM','Tomatoes','Potatoes PM','Lettuce wraps'];
const expectedUnits=['Sheets','Sleeve','1/9 Pan','Cases','Each','1/9 Pan','Heads','80 oz Bags','1/3 Pan','Bags','1/3 Pan','Bags','Heads'];
const reportChecks=[
 ['daily portrait US Letter',()=>same([dReport().width,dReport().height],[612,792])],
 ['weekly landscape US Letter',()=>same([wReport().width,wReport().height],[792,612])],
 ['daily exact title and columns',()=>same([dReport().title,dReport().headers],['DAILY PREP SHEET',['Product','On hand','Prep','Unit']])],
 ['weekly exact title and dates',()=>same([wReport().title,wReport().dates],['7-DAY PREP PLAN',dates])],
 ['daily ordered 13 products',()=>same(dReport().rows.map(r=>r[0]),expectedNames)],
 ['daily approved unit labels',()=>same(dReport().rows.map(r=>r[3]),expectedUnits)],
 ['weekly product and unit ordering',()=>same(wReport().rows.map(r=>r[0]),expectedNames.map((n,i)=>n+' · '+expectedUnits[i]))],
 ['daily blank on hand yields zero without mutation',()=>{let s=fresh();assert.equal(s.days[start].onHand.cheese,null);assert.equal(dailyReport(s,start).rows[1][1],'0');assert.equal(s.days[start].onHand.cheese,null)}],
 ['daily fractional carryover and required prep',()=>{let s=withCarry(fresh(),'beef',1.25);same(dailyReport(s,start).rows[3],['Ground beef','1.25','2','Cases'])}],
 ['daily fixed bacon and wraps',()=>{let r=dReport();same([r.rows[0][1],r.rows[12][1],r.rows[12][2]],['0','0','2'])}],
 ['daily all values reflect canonical rows on every date',()=>{let s=fresh();for(let day of dates){let rows=c.rowsFor(s.days[day]);same(dailyReport(s,day).rows.map(r=>r[2]),rows.map(r=>reportNumber(r.prep)))}}],
 ['daily excess clamps to zero',()=>assert.equal(dailyReport(withCarry(fresh(),'beef',100),start).rows[3][2],'0')],
 ['weekly build-to values exactly match canonical precision',()=>same(wReport().rows.map(r=>r.slice(1,8)),c.weekly(fresh(),'build').map(r=>r.values.map(reportNumber)))],
 ['weekly total computed from raw values before presentation rounding',()=>same(wReport().rows.map(r=>r.at(-1)),c.weekly(fresh(),'build').map(r=>reportNumber(r.total)))],
 ['weekly export never substitutes prep required',()=>same(weeklyReport(withCarry(fresh(),'beef',1.25),start),wReport())],
 ['partial weekly period marks each missing date',()=>{let r=weeklyReport(fresh(),dates[4]);same(r.missing,['2030-01-14','2030-01-15','2030-01-16','2030-01-17']);assert.ok(r.rows.every(row=>row.slice(4,8).every(v=>v==='—')))}],
 ['partial totals include only known values, with explicit marker',()=>{let s=fresh(),r=weeklyReport(s,dates[4]);same(r.rows.map(row=>row.at(-1)),c.weekly(s,'build',dates[4]).map(row=>reportNumber(row.values.reduce((n,v)=>n+(v??0),0))+'*'));assert.match(r.notes[1],/Partial total/)}],
 ['completely unavailable weekly period rejected',()=>throws(()=>weeklyReport(fresh(),'2030-02-01'))],
 ['unavailable daily date rejected',()=>throws(()=>dailyReport(fresh(),'2030-02-01'))],
 ['selected date and exact daily filename',()=>assert.equal(dailyReport(fresh(),dates[3]).filename,'Daily-Prep-'+dates[3]+'.pdf')],
 ['exact weekly filename across year boundary',()=>{let r=parseForecast(forecast('2030-12-29')),s=c.applyForecast(c.initial(),r,{mode:'new',dates:c.weekDates(r.start)});assert.equal(weeklyReport(s,r.start).filename,'Weekly-Prep-2030-12-29-to-2031-01-04.pdf')}],
 ['completed item flags and backup bytes unchanged',()=>{let s=complete(),before=JSON.stringify(encodeBackup(s));dailyReport(s,start);weeklyReport(s,start);same(JSON.stringify(encodeBackup(s)),before)}],
 ['all content operations inside half-inch page margins',()=>{for(let r of [dReport(),wReport(),weeklyReport(fresh(),dates[4])])for(let o of reportLayout(r).slice(1)){assert.ok(o.x>=36&&o.y>=36);assert.ok(o.type==='rect'?o.x+o.width<=r.width-36&&o.y+o.height<=r.height-36:o.y<=r.height-36)}}],
 ['daily signature line and blank-on-hand footnote',()=>{assert.match(dReport().notes[1],/^Prepared by: _+/);assert.match(dReport().notes[0],/zero/)}],
 ['daily PDF valid header, one page and portrait media box',()=>{let p=pdfString(dReport());assert.match(p,/^%PDF-1.4/);assert.match(p,/\/Count 1/);assert.match(p,/\/MediaBox \[0 0 612 792\]/)}],
 ['weekly PDF valid one-page landscape media box',()=>{let p=pdfString(wReport());assert.match(p,/\/Count 1/);assert.match(p,/\/MediaBox \[0 0 792 612\]/)}],
 ['PDF byte-correct xref and stream length',()=>{for(let r of [dReport(),wReport()]){let p=pdfString(r),at=+p.match(/startxref\n(\d+)/)[1];assert.equal(p.slice(at,at+4),'xref');let entries=p.slice(at).split('\n').slice(3,9);entries.forEach((v,i)=>assert.ok(p.slice(+v.slice(0,10)).startsWith((i+1)+' 0 obj')));let m=p.match(/\/Length (\d+) >>\nstream\n([\s\S]+?)endstream/);assert.equal(m[2].length,+m[1])}}],
 ['PDF WinAnsi accented product and em dash',()=>{assert.ok(pdfString(dReport()).includes('Jalape\\361os'));assert.ok(pdfString(weeklyReport(fresh(),dates[4])).includes('\\227'))}],
 ['theme independent preview and PDF',()=>{let light=c.setTheme(fresh(),'light'),dark=c.setTheme(fresh(),'dark');same(reportPDF(dailyReport(light,start)),reportPDF(dailyReport(dark,start)));same(reportSVG(weeklyReport(light,start)),reportSVG(weeklyReport(dark,start)))}],
 ['report module stamped for offline delivery; unchanged schemas',()=>{execFileSync(process.execPath,['scripts/stamp.mjs'],{env:{...process.env,BUILD_SHA:'report-test'}});let m=JSON.parse(readFileSync('_site/asset-manifest.json'));assert.ok(m.assets.some(a=>a.path==='module.mjs'&&a.sha256===createHash('sha256').update(readFileSync('public/module.mjs')).digest('hex')));same(JSON.parse(readFileSync('_site/version.json')),{version:'1.3.1',revision:1,environment:'TEST',sha:'report-test'});same([descriptor.contract,descriptor.storageSchema,descriptor.backupSchema],[1,1,1])}]
];
reportChecks.forEach(([name,check])=>t('print/PDF',name,check));

// Production's six promotion safeguards, adapted to this strictly TEST release.
// Frozen source hashes are the exact certified R7 files, not mocked fixtures.
import certifiedTestDescriptor from './reference/certified-test/module.mjs';
t('certified baseline parity','release stamp and visible TEST identity',()=>{
 execFileSync(process.execPath,['scripts/stamp.mjs'],{env:{...process.env,BUILD_SHA:'prep-r1-certification'}});
 same(JSON.parse(readFileSync('_site/version.json')),{version:'1.3.1',revision:1,environment:'TEST',sha:'prep-r1-certification'});
 assert.match(readFileSync('public/index.html','utf8'),/<title>Prep Calculator TEST<\/title>/);
 assert.match(readFileSync('public/index.html','utf8'),/v1\.3\.1 TEST · Revision 1/);
});
t('certified baseline parity','namespace and journal byte-identical to certified TEST and distinct from production and Suite',()=>{
 assert.equal(DB_NAME,'fg-standalone-test-module-prep');assert.notEqual(DB_NAME,'fg-standalone-production-module-prep');assert.notEqual(DB_NAME,'fg-suite-test-module-prep');
 for(const name of ['storage.mjs','sw.js'])same(readFileSync('public/'+name,'utf8'),readFileSync('tests/reference/certified-test/'+name,'utf8'));
 assert.match(readFileSync('public/storage.mjs','utf8'),/key=DB_NAME\+':pending'/);
});
t('certified baseline parity','install identity relative to TEST scope and separate from production',()=>{
 const m=JSON.parse(readFileSync('public/manifest.webmanifest')),base='https://switchstyles.github.io/fg-prep-test/';
 same(m,JSON.parse(readFileSync('tests/reference/certified-test/manifest.webmanifest')));
 for(const val of [m.id,m.scope,m.start_url,...m.icons.map(i=>i.src)])assert.ok(new URL(val,base).pathname.startsWith('/fg-prep-test/'));
 assert.notEqual(new URL(m.id,base).href,new URL(m.id,'https://switchstyles.github.io/fg-prep/').href);
});
t('certified baseline parity','protected TEST deploy allowlist and all exact-count gates',()=>{
 const deploy=readFileSync('.github/workflows/deploy.yml','utf8'),cert=readFileSync('.github/workflows/certify.yml','utf8'),reg=readFileSync('.github/workflows/regression.yml','utf8');
 assert.match(deploy,/github\.repository == 'SwitchStyles\/fg-prep-test' && github\.ref == 'refs\/heads\/main'/);assert.match(deploy,/needs: \[regression\]/);assert.match(deploy,/node scripts\/verify-live\.mjs/);
 assert.match(cert,/pull_request:\s*\n\s*branches: \[main\]/);assert.match(cert,/name: Prep TEST certification/);assert.match(cert,/Require all 1161 checks/);assert.doesNotMatch(cert,/pages: write|id-token: write|deploy-pages/);
 assert.match(reg,/# tests 582/);assert.match(reg,/# pass 582/);assert.match(reg,/Browser 193 checks/);assert.match(readFileSync('scripts/check-browser-count.mjs','utf8'),/stats\.expected!==193/);
});
t('certified baseline parity','certified schema accepts synthetic overlap, history, sales, preferences and completed records',()=>{
 let s=extend(replace(complete(),[dates[1]]));s=c.applySales(s,parseSales(sales()),dates);s=c.setTheme(c.setBuffer(s,2),'dark');s=c.changeCarry(s,dates[2],'beef',1.25);s=c.setDone(s,dates[2],'cheese',true);
 same([certifiedTestDescriptor.id,certifiedTestDescriptor.backupSchema,certifiedTestDescriptor.storageSchema],[descriptor.id,descriptor.backupSchema,descriptor.storageSchema]);
 let ref={format:'fg-calculator-backup',module:certifiedTestDescriptor.id,schema:certifiedTestDescriptor.backupSchema,data:s};same(decodeBackup(ref),s);same(encodeBackup(decodeBackup(ref)),ref);assert.ok(s.prepHistory.length&&s.forecastHistory.length&&s.weeks.length===2);throws(()=>decodeBackup({...ref,module:'order'}));throws(()=>decodeBackup({...ref,schema:99}));
 dailyReport(s,dates[2]);weeklyReport(s,start);same(encodeBackup(s),ref);
});
t('certified baseline parity','exact frozen R7 reference hashes and TEST artifact allowlist',()=>{
 const pinned={'app.mjs':'dbbaeb985fadc364a22cc6a1f35ef07b28933d797bbbf3f89bc1a51529f82233','index.html':'e8114ea83222893bd6a40ce37706737f4aa860ccc47ab45bd87f93e7fb67c693','manifest.webmanifest':'240bbf4fb94e3d778bad94206ccee203f32e14139ff389e1c866a423967dec89','module.mjs':'19c058d12194f781f1836728e3f1b7e33a2b73c9d57db9842b2b6a0a1aec7695','stamp.mjs':'2ca9bba9d1b5faf485f9a61f3912f8ecce98d51f888f9b4194912b2149b184f8','storage.mjs':'9475544ebd750ad6a1fa969fbe3151019c210e700ef3429d0963c85a7e742054','style.css':'a571a495139fd11bd368ac5d02c8f27daf6176ac5ffb984eab9a48e3347d7af0','sw.js':'7fb74d0d17f1cfb195eb40bfdc185ddeaa814dcc074da9b9b7d2fd48946d816b'};
 for(const [name,hash] of Object.entries(pinned))assert.equal(createHash('sha256').update(readFileSync('tests/reference/certified-test/'+name)).digest('hex'),hash);
 const m=JSON.parse(readFileSync('_site/asset-manifest.json'));
 same(m.assets.map(a=>a.path).sort(),['app.mjs','backup.mjs','calculator.mjs','fixtures/forecast.csv','fixtures/next-week.csv','fixtures/replacement.csv','fixtures/sales.csv','apple-touch-icon.png','favicon.ico','prep-test-favicon-r1.png','prep-test-touch-r1.png','icon-180.png','icon-192.png','icon-512.png','icon-maskable-512.png','import.mjs','index.html','manifest.webmanifest','module.mjs','storage.mjs','style.css','sw.js','sw-verify.js','version.json'].sort());
 for(const path of ['tests','scripts','docs'])assert.equal(existsSync('_site/'+path),false);
 // All report functionality is within the currently mapped native module assets.
 assert.match(readFileSync('public/module.mjs','utf8'),/export function reportPDF/);
});

