import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PRODUCTS,nextDate,ITEMS} from '../public/calculator.mjs';
import * as m from '../public/module.mjs';
import {baseDate,quantity,rows,csv,xlsx,zip,workbookParts,syntheticStore} from './afternoon-fixtures.mjs';
const eq=assert.deepEqual,throws=assert.throws;
const make=(o={},digest='a')=>m.parsePreProductionRows(rows(o),'synthetic.csv',digest.repeat(64));
const r=make(),summary=make({kind:'summary'},'b'),d=baseDate,day=i=>nextDate(d,i);
const importState=(...rs)=>m.reviewAfternoonImport(m.initialAfternoon(),rs).next;
const s=importState(r),full=importState(r,make({offset:1},'c'));
const expectedDaily=(i,j)=>(i+1)*(j+1)*5/10;
const expectedWindow=(i,j)=>((i+1)*3+(i+2)*2)*(j+1)/10;
// Realistic independent numeric oracle, not a call to the engine under test.
for(let i=0;i<7;i++)for(let j=0;j<PRODUCTS.length;j++){
 const p=PRODUCTS[j];test('Morning reconstruction '+day(i)+' '+p.id,()=>{
  const a=m.legacyFromPreProduction(r),b=m.legacyFromPreProduction(summary);
  eq(a.days[day(i)][p.id],expectedDaily(i,j));eq(b.days[day(i)][p.id],expectedDaily(i,j));
 });
}
for(let i=0;i<6;i++)for(let j=1;j<PRODUCTS.length;j++){
 const p=PRODUCTS[j];test('Afternoon window '+day(i)+' '+p.id,()=>{
  const q=m.afternoonDemand(s,day(i));eq(Number(q.quantities[p.id]),expectedWindow(i,j));assert.equal(q.ready,true);
  eq(Number(q.parts.dinner[p.id]),quantity(i,j,'Lunch'));eq(Number(q.parts.opening[p.id]),quantity(i+1,j,'Morning'));
 });
}
for(let i=0;i<7;i++)test('Bacon is same-date '+day(i),()=>eq(Number(m.afternoonDemand(s,day(i)).quantities.P00001),expectedDaily(i,0)));
for(const p of PRODUCTS.slice(1))test('Missing eighth source date blocks '+p.id,()=>eq(m.afternoonDemand(s,day(6)).quantities[p.id],null));
const formulas={bacon:(q)=>q/.45,cheese:q=>q/120,peppers:q=>q/.82,beef:q=>q/17.34+1,dogs:q=>q,jalapenos:q=>q/.48,lettuce:q=>q+3,mushrooms:q=>q/5,onions:q=>q/3.15,potatoAM:q=>q/50+1,tomatoes:q=>q/4,wraps:()=>2};
for(const item of ITEMS.filter(i=>i.id!=='potatoPM'))test('Afternoon candidate conversion '+item.id,()=>{
 const j=PRODUCTS.findIndex(p=>p.id===item.product),raw=j===0?expectedDaily(0,j):expectedWindow(0,j),row=m.afternoonRows(s,d).find(x=>x.id===item.id);
 const expected=formulas[item.id](raw);assert.ok(Math.abs(row.build-expected)<1e-9);eq(row.prep,Math.ceil(expected));eq(row.unit,m.PREP_LABELS[item.id].unit);
});
const bad=(change,o={})=>()=>{const x=rows(o);change(x);throws(()=>m.parsePreProductionRows(x,'synthetic.csv','a'.repeat(64)))};
// 20 schema/format cases
test('CSV split imports all 154 action quantities',async()=>{const r=await m.parsePreProductionFile('s.csv',Buffer.from(csv()));eq(r.kind,'split');eq(Object.values(r.days).flatMap(x=>Object.values(x)).reduce((n,v)=>n+Object.keys(v).length,0),154)});
test('XLSX deflate, merged columns and numeric timestamps',async()=>{const r=await m.parsePreProductionFile('s.xlsx',xlsx());eq(r.days,make().days);eq(r.stamp,make().stamp)});
test('XLSX summary exact 77 totals',async()=>{const r=await m.parsePreProductionFile('s.xlsx',xlsx({kind:'summary'}));eq(r.days,summary.days)});
test('XLSX stored not deflated',async()=>eq((await m.parsePreProductionFile('s.xlsx',xlsx({},false))).days,r.days));
test('Wrong workbook name',async()=>{const p=workbookParts();p['xl/workbook.xml']=p['xl/workbook.xml'].replace('7-Day Pre-Production Summary','Other');await assert.rejects(m.parsePreProductionFile('s.xlsx',zip(p)))});
test('Corrupt zip rejects',async()=>{const b=xlsx();b[50]^=0xff;await assert.rejects(m.parsePreProductionFile('s.xlsx',b))});
test('Unsupported workbook formula rejects',async()=>{const p=workbookParts();p['xl/worksheets/sheet1.xml']=p['xl/worksheets/sheet1.xml'].replace('<v>','<f>1+1</f><v>');await assert.rejects(m.parsePreProductionFile('s.xlsx',zip(p)))});
test('Unsafe workbook XML rejects',async()=>{const p=workbookParts();p['xl/workbook.xml']='<!DOCTYPE x>'+p['xl/workbook.xml'];await assert.rejects(m.parsePreProductionFile('s.xlsx',zip(p)))});
test('Wrong report title',bad(x=>x[0][1]='other'));
test('Missing timestamp',bad(x=>x[0][2]=''));
test('Invalid timestamp minute',bad(x=>x[0][2]='2030-01-01T12:99:00'));
test('Duplicate header',bad(x=>x[1][3]='Product Number'));
test('Unexpected production action',bad(x=>x[2][1]='Dinner'));
test('Unknown product',bad(x=>x[2][2]='P99999'));
test('Wrong unit',bad(x=>x[2][5]='Each'));
test('Negative source quantity',bad(x=>x[2][4]='-0.01'));
test('Ambiguous quantity',bad(x=>x[2][4]='1.2.3'));
test('Duplicate product date action',bad(x=>x.splice(3,0,x[2])));
test('Missing product date action',bad(x=>x.splice(2,1)));
test('Wrong summary footer',bad(x=>x.at(-1)[0]='Summarize by Action Date: Yes; Filter By: Category: Food COGS - Food;'));
// 20 overlap and arithmetic scenarios
test('One source provides six windows and seven bacon totals',()=>{eq(Array.from({length:7},(_,i)=>m.afternoonDemand(s,day(i)).ready).filter(Boolean).length,6);eq(Array.from({length:7},(_,i)=>m.afternoonDemand(s,day(i)).baconReady).filter(Boolean).length,7)});
test('Two overlapping imports provide eight dates',()=>eq(Object.keys(full.dates).length,8));
test('Two overlapping imports provide seven windows',()=>assert.ok(Array.from({length:7},(_,i)=>m.afternoonDemand(full,day(i)).ready).every(Boolean)));
test('Overlapping identical snapshots do not add quantities',()=>{const x=m.reviewAfternoonImport(s,[make({offset:1},'c')]);eq(x.counts,{added:1,identical:6,revised:0,older:0,conflicts:0});eq(x.changes.length,1)});
test('Identical repeat unchanged',()=>{const x=m.reviewAfternoonImport(s,[r]);eq(x.counts.identical,7);eq(x.next,s)});
test('Overlapping files order independent',()=>eq(importState(r,make({offset:1},'c')).dates,importState(make({offset:1},'c'),r).dates));
test('Newer revision replaces whole day snapshot',()=>{const n=make({stamp:'2030-01-02T12:00:00',revision:2},'b');let x=m.reviewAfternoonImport(s,[n]);eq(x.counts.revised,7);eq(x.next.dates[d].split.values,n.days[d]);eq(x.changes[0].before.values,r.days[d])});
test('Older revision skipped',()=>{const n=make({stamp:'2029-12-31T12:00:00',revision:2},'b');let x=m.reviewAfternoonImport(s,[n]);eq(x.counts.older,7);eq(x.next,s)});
test('Equal timestamp differing value blocks whole batch',()=>{const x=m.reviewAfternoonImport(s,[make({revision:2},'b')]);eq(x.counts.conflicts,7);eq(x.next,null)});
test('Mixed conflict and new dates not committed',()=>{const x=m.reviewAfternoonImport(s,[make({offset:1,revision:2},'b')]);eq(x.counts.conflicts,6);eq(x.counts.added,1);eq(x.next,null);eq(Object.keys(s.dates).length,7)});
test('New identical forecast advances freshness without extra quantity',()=>{const x=m.reviewAfternoonImport(s,[make({stamp:'2030-01-02T12:00:00'},'b')]);eq(x.counts.identical,7);eq(x.next.dates[d].split.stamp,'2030-01-02T12:00:00');eq(x.next.dates[d].split.values,s.dates[d].split.values)});
test('Wrong store rejected',()=>throws(()=>m.reviewAfternoonImport(s,[make({store:'OTHER STORE'},'b')])));
test('Missing timestamp in normalized report rejected',()=>throws(()=>m.reviewAfternoonImport(s,[{...r,stamp:''}])));
test('Summarized report alone supports bacon not afternoon split',()=>{let ss=importState(summary);eq(m.afternoonDemand(ss,d).ready,false);eq(m.afternoonDemand(ss,d).baconReady,true)});
test('Summary matching split does not change afternoon quantities',()=>eq(m.afternoonDemand(importState(r,summary),d).quantities,m.afternoonDemand(s,d).quantities));
test('New conflicting summary blocks candidate',()=>{let ss=importState(r,make({kind:'summary',revision:2,stamp:'2030-01-02T12:00:00'},'c'));eq(m.afternoonDemand(ss,d).ready,false);eq(m.afternoonDemand(ss,d).baconReady,false)});
test('Older conflicting summary does not overwrite newer split',()=>{let ss=importState(r,make({kind:'summary',revision:2,stamp:'2029-12-31T12:00:00'},'c'));eq(m.afternoonDemand(ss,d).quantities,m.afternoonDemand(s,d).quantities)});
test('Conservation over adjacent windows per ingredient',()=>{for(let j=1;j<PRODUCTS.length;j++){const id=PRODUCTS[j].id,all=Array.from({length:7},(_,i)=>expectedDaily(i,j)).reduce((a,b)=>a+b,0),windows=Array.from({length:6},(_,i)=>Number(m.afternoonDemand(s,day(i)).quantities[id])).reduce((a,b)=>a+b,0);assert.ok(Math.abs(windows-(all-quantity(0,j,'Morning')-quantity(6,j,'Lunch')))<1e-8)}});
test('Decimal addition without binary float drift',()=>eq(m.addSource('0.10','0.20'),'0.3'));
test('Exact eight decimal places',()=>eq(m.addSource('0.12345678','0.00000001'),'0.12345679'));
// 12 holiday and calendar scenarios
test('Date selection preserves month boundary and store-local today',()=>{eq(m.setAfternoonDate(s,'2030-02-01').selected,'2030-02-01');eq(m.afternoonBusinessDate(new Date('2030-02-01T03:00:00Z')),'2030-01-31')});
test('Adjacent year boundary',()=>eq(m.afternoonDemand(m.initialAfternoon(),'2030-12-31').tomorrow,'2031-01-01'));
test('DST spring business date advances once',()=>eq(m.afternoonDemand(m.initialAfternoon(),'2030-03-10').tomorrow,'2030-03-11'));
test('DST fall business date advances once',()=>eq(m.afternoonDemand(m.initialAfternoon(),'2030-11-03').tomorrow,'2030-11-04'));
test('Unknown closure does not invent zero',()=>eq(m.afternoonDemand(m.initialAfternoon(),d).quantities.P00003,null));
test('Confirmed fully closed date has no afternoon shift',()=>eq(m.afternoonDemand(m.setAfternoonSchedule(m.initialAfternoon(),d,'closed','Verified fictional closure'),d).shiftClosed,true));
test('Confirmed closed next date supplies zero opening period',()=>{let v=m.setAfternoonSchedule(s,day(1),'closed','Verified fictional closure');eq(m.afternoonDemand(v,d).ready,false);v=m.setAfternoonSchedule(s,day(7),'closed','Verified fictional closure');eq(m.afternoonDemand(v,day(6)).ready,true)});
test('Closure conflicts with nonzero action',()=>assert.match(m.afternoonDemand(m.setAfternoonSchedule(s,d,'early-before4','Verified fictional closure'),d).issues.join(' '),/Closure conflicts/));
test('No closure note rejected',()=>throws(()=>m.setAfternoonSchedule(s,d,'closed','')));
test('Modified hours preserve source quantities',()=>eq(m.afternoonDemand(m.setAfternoonSchedule(s,d,'shortened','Verified fictional hours'),d).quantities,m.afternoonDemand(s,d).quantities));
test('Confirmed holiday closure never bridges next shift',()=>{let v=m.setAfternoonSchedule(s,d,'closed','Verified fictional closure');eq(m.afternoonDemand(v,d).ready,false);eq(m.afternoonDemand(v,d).quantities.P00003,null)});
test('No 4 PM shift: two empty periods do not generate prep instructions',()=>{let v=m.setAfternoonSchedule(m.initialAfternoon(),d,'early-before4','Verified fictional close');v=m.setAfternoonSchedule(v,day(1),'closed','Verified fictional close');assert.ok(m.afternoonRows(v,d).filter(r=>r.id!=='bacon').every(r=>r.build===null))});
// 12 persistence and gate scenarios
test('Mapping hard-locked and immutable',()=>{eq(m.AFTERNOON_MAPPING.certified,false);assert.ok(Object.isFrozen(m.AFTERNOON_MAPPING))});
test('Backup cannot add certification',()=>throws(()=>m.validateAfternoon({...s,certified:true})));
test('Separate draft backup round-trip',()=>eq(m.restoreAfternoonBackup(m.afternoonBackup(full)),full));
test('Legacy schema not accepted as afternoon backup',()=>throws(()=>m.restoreAfternoonBackup({format:'fg-calculator-backup',schema:1,data:{}})));
test('Future schema rejected',()=>throws(()=>m.restoreAfternoonBackup({...m.afternoonBackup(s),schema:2})));
test('Potato default buffer one 50lb bag',()=>eq(m.afternoonRows(s,d).find(r=>r.id==='potatoAM').build,Number(m.afternoonDemand(s,d).quantities.P00012)/50+1));
test('Potato custom buffer independent of beef',()=>{let v=m.setAfternoonBuffer(s,1,2);eq(m.afternoonRows(v,d).find(r=>r.id==='potatoAM').build,m.afternoonRows(s,d).find(r=>r.id==='potatoAM').build+1);eq(m.afternoonRows(v,d).find(r=>r.id==='beef').build,m.afternoonRows(s,d).find(r=>r.id==='beef').build)});
test('Carryover for afternoon is per date and fixed bacon rejected',()=>{let v=m.setAfternoonCarry(s,d,'beef',1);eq(m.afternoonRows(v,d).find(r=>r.id==='beef').onHand,1);eq(m.afternoonRows(v,day(1)).find(r=>r.id==='beef').onHand,null);throws(()=>m.setAfternoonCarry(v,d,'bacon',1))});
test('Forecast revision retains draft carryover',()=>{let v=m.setAfternoonCarry(s,d,'beef',1),n=m.reviewAfternoonImport(v,[make({revision:2,stamp:'2030-01-02T12:00:00'},'b')]).next;eq(n.carry,v.carry)});
test('Saved draft snapshot immutable across revision',()=>{let v=m.saveAfternoonSnapshot(s,d),n=m.reviewAfternoonImport(v,[make({revision:2,stamp:'2030-01-02T12:00:00'},'b')]).next;eq(n.snapshots,v.snapshots);assert.notDeepEqual(m.afternoonReport(n,d).rows,v.snapshots[0].report.rows)});
test('State validation rejects unknown carryover item',()=>throws(()=>m.validateAfternoon({...s,carry:{[d]:{bogus:12}}})));
test('Rejected update leaves original state unchanged',()=>{let original=structuredClone(s);throws(()=>m.setAfternoonBuffer(s,-1,1));eq(s,original)});
// 6 report/PDF scenarios
test('Daily draft layout uses one portrait page and conspicuous gate',()=>{let o=m.afternoonReport(s,d),pdf=new TextDecoder().decode(m.reportPDF(o));eq(o.rows.length,12);assert.match(pdf,/\/Count 1/);assert.match(pdf,/\/MediaBox \[0 0 612 792\]/);assert.match(pdf,/UNCERTIFIED TEST ONLY/);assert.match(pdf,/Bacon - morning/)});
test('Daily draft matches all calculated rows',()=>{let o=m.afternoonReport(s,d);eq(o.rows,m.afternoonRows(s,d).map(r=>[r.name,m.reportNumber(r.onHand??0),m.reportNumber(r.prep),r.unit]))});
test('Weekly draft landscape and seven labelled dates',()=>{let o=m.afternoonReport(full,d,'weekly'),pdf=new TextDecoder().decode(m.reportPDF(o));eq(o.headers.length,9);assert.match(pdf,/\/MediaBox \[0 0 792 612\]/);assert.match(pdf,/\/Count 1/);assert.match(pdf,/UNCERTIFIED TEST ONLY/)});
test('Partial weekly totals identified and missing dates are dashes',()=>{let o=m.afternoonReport(s,d,'weekly');for(const r of o.rows.slice(1)){eq(r[7],'—');assert.ok(r[8].endsWith('*'))}});
test('Weekly uses one combined potato row plus same-date bacon',()=>{let o=m.afternoonReport(full,d,'weekly');eq(o.rows.filter(r=>r[0].startsWith('Potatoes')).length,1);assert.match(o.rows[0][0],/Bacon - morning/);eq(o.rows[0].length,9)});
test('Unavailable draft prevents report; normal morning renderer untouched',()=>{throws(()=>m.afternoonReport(m.initialAfternoon(),d));eq(m.AFTERNOON_MAPPING.certified,false)});

// R2: the reserved synthetic identity never defeats the actual-store check.
const realAlpha='SIMULATED STORE ALPHA',realBeta='SIMULATED STORE BETA';
const reportAlpha=make({store:realAlpha},'d'),reportBeta=make({store:realBeta},'e');
const alpha=importState(reportAlpha);
const demoReview=(state,reports,morning=realAlpha)=>m.reviewAfternoonWorkspaceImport('demo',state,reports,morning);
const storeReview=(state,reports,morning=realAlpha)=>m.reviewAfternoonWorkspaceImport('store',state,reports,morning);
test('R2 demo identity is exact reserved label',()=>eq(m.AFTERNOON_SYNTHETIC_STORE,syntheticStore));
test('R2 demo permits built-in reports despite different morning store',()=>eq(demoReview(m.initialAfternoon(),[r]).next.store,syntheticStore));
test('R2 demo rejects store report even when same as morning',()=>throws(()=>demoReview(m.initialAfternoon(),[reportAlpha]),/only synthetic practice reports/));
test('R2 demo rejects alternate store identity',()=>throws(()=>demoReview(s,[reportBeta]),/only synthetic practice reports/));
test('R2 real rejects synthetic even if morning is synthetic',()=>throws(()=>storeReview(m.initialAfternoon(),[r],syntheticStore),/switch to Synthetic/));
test('R2 real accepts matching morning store',()=>eq(storeReview(m.initialAfternoon(),[reportAlpha]).next.store,realAlpha));
test('R2 real rejects mismatched morning store',()=>throws(()=>storeReview(m.initialAfternoon(),[reportBeta]),/does not match morning/));
test('R2 real rejects mismatch with previously imported afternoon store',()=>throws(()=>storeReview(alpha,[reportBeta],null),/does not match afternoon/));
test('R2 real imports matching store if morning unbound',()=>eq(storeReview(m.initialAfternoon(),[reportAlpha],null).next.store,realAlpha));
test('R2 mixed batch never partially imports into demo',()=>{let before=structuredClone(s);throws(()=>demoReview(s,[make({offset:1}),reportAlpha]));eq(s,before)});
test('R2 mixed batch never partially imports into store',()=>{let before=structuredClone(alpha);throws(()=>storeReview(alpha,[make({store:realAlpha,offset:1}),r]));eq(alpha,before)});
test('R2 invalid workspace rejected',()=>throws(()=>m.afternoonWorkspaceDB('unknown',null)));
test('R2 empty legacy routes real to original and demo separately',()=>{eq(m.afternoonWorkspaceDB('store',null),m.AFTERNOON_DB);eq(m.afternoonWorkspaceDB('demo',null),m.AFTERNOON_DEMO_DB)});
test('R2 prior real data retained in original namespace',()=>{eq(m.afternoonWorkspaceDB('store',realAlpha),m.AFTERNOON_DB);eq(m.afternoonWorkspaceDB('demo',realAlpha),m.AFTERNOON_DEMO_DB)});
test('R2 R1 synthetic data retained in original namespace, store separately',()=>{eq(m.afternoonWorkspaceDB('demo',syntheticStore),m.AFTERNOON_DB);eq(m.afternoonWorkspaceDB('store',syntheticStore),m.AFTERNOON_REAL_DB)});
test('R2 all three afternoon namespaces distinct and TEST-scoped',()=>{let names=[m.AFTERNOON_DB,m.AFTERNOON_DEMO_DB,m.AFTERNOON_REAL_DB];eq(new Set(names).size,3);assert.ok(names.every(x=>x.startsWith('fg-standalone-test-module-prep-afternoon')))});
test('R2 store backup format unchanged',()=>eq(m.afternoonWorkspaceBackup('store',alpha),m.afternoonBackup(alpha)));
test('R2 demo backup has distinct format and exact round trip',()=>{let b=m.afternoonWorkspaceBackup('demo',s);eq(b.format,'fg-prep-afternoon-synthetic-draft');eq(m.restoreAfternoonWorkspaceBackup('demo',b,syntheticStore,realAlpha),s)});
test('R2 demo backup cannot restore into real',()=>throws(()=>m.restoreAfternoonWorkspaceBackup('store',m.afternoonWorkspaceBackup('demo',s),null,realAlpha),/Synthetic backup/));
test('R2 store backup cannot restore into demo',()=>throws(()=>m.restoreAfternoonWorkspaceBackup('demo',m.afternoonBackup(alpha),syntheticStore,realAlpha),/Store backup/));
test('R2 real backup rejects wrong morning or existing store',()=>{throws(()=>m.restoreAfternoonWorkspaceBackup('store',m.afternoonBackup(alpha),null,realBeta));throws(()=>m.restoreAfternoonWorkspaceBackup('store',m.afternoonBackup(alpha),realBeta,null))});
test('R2 legacy synthetic backup remains recoverable only in demo',()=>{eq(m.restoreAfternoonWorkspaceBackup('demo',m.afternoonBackup(s),syntheticStore,realAlpha),s);throws(()=>m.restoreAfternoonWorkspaceBackup('store',m.afternoonBackup(s),null,null))});
test('R2 forged demo format cannot bypass store identity',()=>throws(()=>m.restoreAfternoonWorkspaceBackup('demo',{...m.afternoonBackup(alpha),format:'fg-prep-afternoon-synthetic-draft'})));
test('R2 synthetic empty backup preserves reserved identity on restore',()=>eq(m.restoreAfternoonWorkspaceBackup('demo',{...m.afternoonBackup(m.initialAfternoon()),format:'fg-prep-afternoon-synthetic-draft'}).store,syntheticStore));
test('R2 demo report explicitly marked synthetic and uncertified, actual store not mislabeled',()=>{for(const kind of ['daily','weekly']){assert.match(m.afternoonReport(s,d,kind).notes[0],/SYNTHETIC DATA/);assert.doesNotMatch(m.afternoonReport(alpha,d,kind).notes[0],/SYNTHETIC DATA/);assert.match(new TextDecoder().decode(m.reportPDF(m.afternoonReport(s,d,kind))),/SYNTHETIC DATA/)}eq(m.AFTERNOON_MAPPING.certified,false)});
test('R2 actual downloaded A/B and revision C use correct review and quantities',async()=>{const parse=(name,v)=>m.parsePreProductionFile(name,Buffer.from(v));const a=await parse('a.csv',m.afternoonDemoCSV(0)),b=await parse('b.csv',m.afternoonDemoCSV(1)),c=await parse('c.csv',m.afternoonDemoCSV(0).replace('2030-01-01T12:00:00','2030-01-02T12:00:00').replace('"2030-01-07","Lunch","P00003","Ground beef","1.20"','"2030-01-07","Lunch","P00003","Ground beef","18.54"'));let state=demoReview(m.initialAfternoon(),[a]).next;eq(Object.keys(state.dates).length,7);state=demoReview(state,[b]).next;eq(Object.keys(state.dates).length,8);let next=demoReview(state,[c]);eq(next.counts,{added:0,identical:6,revised:1,older:0,conflicts:0});eq(m.afternoonDemand(next.next,d).quantities.P00003,'20.14');eq(m.afternoonDemand(state,d).quantities.P00003,'2.8')});
