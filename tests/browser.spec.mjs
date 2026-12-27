import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {forecast,sales} from '../scripts/fixtures.mjs';
import {parseForecast} from '../public/import.mjs';
import {initial,applyForecast,weekDates,ITEMS} from '../public/calculator.mjs';
import {encodeBackup} from '../public/backup.mjs';
const start='2030-01-07',dates=weekDates(start),base='http://127.0.0.1:4173',initialReport=forecast(),revised=forecast(start,2),saved=()=>applyForecast(initial(),parseForecast(initialReport),{mode:'new',dates});
const nav=(p,v)=>p.locator('nav').getByRole('button',{name:v,exact:true}).click();
const status=p=>p.locator('#status');
async function load(p){await p.goto('./');await expect(status(p)).toHaveText('Saved locally')}
async function file(p,selector,text,name='report.csv'){await p.locator(selector).setInputFiles({name,mimeType:name.endsWith('.json')?'application/json':'text/csv',buffer:Buffer.from(text)})}
async function preview(p,text=initialReport){await nav(p,'Import');await file(p,'#forecast-file',text);await expect(p.locator('#preview')).toBeVisible()}
async function apply(p){await p.locator('#apply-import').click();await expect(status(p)).toHaveText('Selected dates saved')}
async function init(p){await load(p);await preview(p);await p.locator('#select-all').click();await apply(p)}
async function carry(p,id,v){let loc=p.locator('#carry-'+id);await loc.fill(String(v));await loc.press('Tab');await expect(status(p)).toHaveText('Carryover saved');await expect(loc).toHaveValue(String(v))}
async function date(p,d){await p.locator('[data-date="'+d+'"]').click();await expect(status(p)).toHaveText('Date saved')}
async function done(p,id){await p.locator('[data-done="'+id+'"]').check();await expect(status(p)).toHaveText('Completion saved')}
async function complete(p){for(const i of ITEMS){if(!i.fixed)await carry(p,i.id,0);await done(p,i.id)}await p.locator('#finish').click();await expect(status(p)).toHaveText('Day completed and saved')}
async function worker(p){await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await expect.poll(()=>p.evaluate(()=>!!navigator.serviceWorker.controller)).toBeTruthy()}
async function control(request,q){await request.get(base+'/__control?'+q)}
// Existing behavioral regressions explicitly exercise the original rolling view;
// calendar.spec.mjs separately tests fresh installs, migration, and both date modes.
test.beforeEach(async({request,context})=>{await control(request,'offline=0&build=browser-test-1');await context.addInitScript(()=>{try{if(!localStorage.getItem('fg-prep-test-week-view'))localStorage.setItem('fg-prep-test-week-view','rolling')}catch{}})});
test.afterEach(async({request})=>{await control(request,'offline=0')});
// 8 import and replacement
test('Import preview requires explicit 7 dates and contains 77 records',async({page:p})=>{await load(p);await preview(p);await expect(p.locator('#preview')).toContainText('77 ingredient records');await expect(p.locator('#apply-import')).toBeDisabled();await p.locator('[data-pick="'+start+'"]').check();await expect(p.locator('#apply-import')).toBeDisabled();await p.locator('#select-all').click();await apply(p);await expect(p.locator('.day-select button')).toHaveCount(7)});
test('Malformed CSV is rejected without state mutation',async({page:p})=>{await init(p);await nav(p,'Import');await file(p,'#forecast-file',initialReport.replace('"4.5"','"-4.5"'));await expect(status(p)).toContainText('Invalid numeric');await nav(p,'Daily');await expect(p.locator('[data-build=bacon]')).toHaveText('10')});
test('Duplicate date and product rejected',async({page:p})=>{await load(p);await nav(p,'Import');await file(p,'#forecast-file',initialReport+'\r\n'+initialReport.split('\r\n')[3]);await expect(status(p)).toContainText('Duplicate');await expect(p.locator('#preview')).toHaveCount(0)});
test('Store mismatch blocks application',async({page:p})=>{await init(p);await preview(p,forecast(start,2,'SYNTHETIC OTHER'));await expect(p.locator('#preview')).toContainText('Store mismatch');await expect(p.locator('#apply-import')).toBeDisabled()});
test('Single replacement preserves carryover and adjacent days',async({page:p})=>{await init(p);await carry(p,'beef',1.25);await preview(p,revised);await p.locator('[data-pick="'+start+'"]').check();await apply(p);await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('[data-build=bacon]')).toHaveText('14.4444');await date(p,dates[1]);await expect(p.locator('[data-build=bacon]')).toHaveText('12.2222')});
test('Multiple selected dates only; history records replacement',async({page:p})=>{await init(p);await preview(p,revised);for(const d of [dates[1],dates[4]])await p.locator('[data-pick="'+d+'"]').check();await apply(p);await expect(p.locator('[data-build=bacon]')).toHaveText('10');await date(p,dates[1]);await expect(p.locator('[data-build=bacon]')).toHaveText('16.6667');await nav(p,'History');await expect(p.locator('summary').filter({hasText:'Forecast replaced'})).toHaveCount(2)});
test('Completed day needs explicit reopening',async({page:p})=>{await init(p);await complete(p);await preview(p,revised);await p.locator('[data-pick="'+start+'"]').check();await p.locator('#apply-import').click();await expect(status(p)).toContainText('explicit reopening');await p.locator('[data-reopen="'+start+'"]').check();await apply(p);await expect(p.locator('#carry-beef')).toBeEnabled();await nav(p,'History');await expect(p.locator('summary').filter({hasText:'reopened'})).toHaveCount(1)});
test('New non-overlapping week preserves old week',async({page:p})=>{await init(p);await preview(p,forecast('2030-01-14'));await p.locator('#select-all').click();await apply(p);await expect(p.locator('#week-select option')).toHaveCount(2);await p.locator('#week-select').selectOption(start);await expect(p.locator('[data-build=bacon]')).toHaveText('10')});
// 8 daily and weekly
test('Beef weight, buffer and fractional carryover',async({page:p})=>{await init(p);await expect(p.locator('[data-build=beef]')).toHaveText('3');await carry(p,'beef',1.25);await expect(p.locator('[data-prep=beef]')).toHaveText('2')});
test('Bacon zero and lettuce wrap fixed two heads',async({page:p})=>{await init(p);await expect(p.locator('#carry-bacon')).toBeDisabled();await expect(p.locator('[data-prep=bacon]')).toHaveText('10');await expect(p.locator('#carry-wraps')).toBeDisabled();await expect(p.locator('[data-prep=wraps]')).toHaveText('2');await expect(p.locator('[data-build=lettuce]')).toHaveText('7')});
test('AM and PM potatoes preserve split',async({page:p})=>{await init(p);await expect(p.locator('[data-build=potatoAM]')).toHaveText('3');await expect(p.locator('[data-build=potatoPM]')).toHaveText('1');await carry(p,'potatoAM',1);await expect(p.locator('[data-prep=potatoAM]')).toHaveText('2')});
test('Blank carryover assumes zero and excess clamps',async({page:p})=>{await init(p);await expect(p.locator('[data-prep=cheese]')).toHaveText('2');await expect(p.locator('[data-done=cheese]')).toBeEnabled();await expect(p.locator('[data-done=cheese]')).not.toBeChecked();await carry(p,'cheese',9);await expect(p.locator('[data-prep=cheese]')).toHaveText('0')});
test('Buffer applies to selected date only',async({page:p})=>{await init(p);await nav(p,'Settings');await p.locator('#buffer').fill('2');await p.locator('#buffer-current').check();await p.locator('#save-buffer').click();await expect(status(p)).toHaveText('Buffer saved');await nav(p,'Daily');await expect(p.locator('[data-build=beef]')).toHaveText('4');await date(p,dates[1]);await expect(p.locator('[data-build=beef]')).toHaveText('3.0577')});
test('Weekly rows and numeric assumed-zero totals',async({page:p})=>{await init(p);await nav(p,'Week');await expect(p.locator('tbody tr')).toHaveCount(14);await expect(p.locator('tbody tr').filter({hasText:'Ground beef'}).locator('td').first()).toHaveText('3');await expect(p.locator('#app h2')).toHaveText('Weekly build-to');await p.locator('#week-prep').click();await expect(p.locator('tbody tr').filter({hasText:'Lettuce wraps'}).locator('td').last()).toHaveText('14');await expect(p.locator('tbody tr').filter({hasText:'Ground beef'}).locator('td').last()).toHaveText('27')});
test('Sales display only does not change prep',async({page:p})=>{await init(p);await nav(p,'Import');await file(p,'#sales-file',sales());await expect(p.locator('#preview')).toContainText('7 daily sales amounts');await p.locator('#select-all').click();await apply(p);await expect(p.locator('#app')).toContainText('$1,000.00');await expect(p.locator('[data-build=beef]')).toHaveText('3')});
test('Weekly CSV export preserves header and assumed-zero amounts',async({page:p})=>{await init(p);await nav(p,'Week');const b=p.waitForEvent('download');await p.locator('#csv').click();const buildDownload=await b;expect(buildDownload.suggestedFilename()).toBe('prep-week-'+start+'-build.csv');expect(readFileSync(await buildDownload.path(),'utf8')).toContain('"Ground beef","cases","3"');await p.locator('#week-prep').click();const d=p.waitForEvent('download');await p.locator('#csv').click();const download=await d;expect(download.suggestedFilename()).toBe('prep-week-'+start+'-prep.csv');const content=readFileSync(await download.path(),'utf8');expect(content).toContain('"Ground beef","cases","3","4","4","4","4","4","4","27"');expect(content).toContain('"Lettuce wraps","heads","2","2","2","2","2","2","2","14"')});
// 8 persistence, backup and history
test('Reload retains carry and selected day',async({page:p})=>{await init(p);await carry(p,'beef',1.5);await date(p,dates[2]);await p.reload();await expect(status(p)).toHaveText('Saved locally');await expect(p.locator('[data-date="'+dates[2]+'"]')).toHaveAttribute('aria-pressed','true');await date(p,start);await expect(p.locator('#carry-beef')).toHaveValue('1.5')});
test('Completed day persists and locks inputs',async({page:p})=>{await init(p);await complete(p);await p.reload();await expect(p.locator('#app')).toContainText('Completed and locked');await expect(p.locator('#carry-beef')).toBeDisabled();await nav(p,'History');await expect(p.locator('summary').filter({hasText:'completed'})).toHaveCount(1)});
test('Restore synthetic compatible backup and preserve snapshot',async({page:p})=>{await init(p);await carry(p,'beef',2);await nav(p,'Settings');p.on('dialog',d=>d.accept());let s=saved();s.days[start].onHand.beef=.5;await file(p,'#restore-file',JSON.stringify(encodeBackup(s)),'prep.json');await expect(status(p)).toHaveText('Backup restored');await nav(p,'Daily');await expect(p.locator('#carry-beef')).toHaveValue('0.5');await nav(p,'Settings');await p.locator('#recover').click();await expect(status(p)).toHaveText('Recovery restored');await nav(p,'Daily');await expect(p.locator('#carry-beef')).toHaveValue('2')});
test('Invalid backup module rejects and preserves data',async({page:p})=>{await init(p);await carry(p,'beef',1);await nav(p,'Settings');await file(p,'#restore-file',JSON.stringify({...encodeBackup(saved()),module:'order'}),'bad.json');await expect(status(p)).toContainText('Incompatible');await nav(p,'Daily');await expect(p.locator('#carry-beef')).toHaveValue('1')});
test('Backup export includes saved state',async({page:p})=>{await init(p);await carry(p,'beef',1.25);await nav(p,'Settings');const d=p.waitForEvent('download');await p.locator('#backup').click();const download=await d;expect(download.suggestedFilename()).toBe('prep-test-backup.json');const data=JSON.parse(readFileSync(await download.path(),'utf8'));expect(data.module).toBe('prep');expect(data.schema).toBe(1);expect(data.data.days[start].onHand.beef).toBe(1.25)});
test('Duplicate restore rejected without revision change',async({page:p})=>{await init(p);await nav(p,'Settings');const before=await p.locator('#storage-revision').innerText();await file(p,'#restore-file',JSON.stringify(encodeBackup(saved())),'same.json');await expect(status(p)).toContainText('already imported');await expect(p.locator('#storage-revision')).toHaveText(before)});
test('Cross-tab stale write blocked, newest data preserved',async({page:p,context})=>{await init(p);const other=await context.newPage();await load(other);await carry(p,'beef',1);await other.locator('#carry-beef').fill('9');await other.locator('#carry-beef').press('Tab');await expect(status(other)).toContainText('Newer data exists');await p.reload();await expect(p.locator('#carry-beef')).toHaveValue('1')});
test('Forecast cancellation never changes storage',async({page:p})=>{await init(p);await preview(p,revised);await p.locator('[data-pick="'+start+'"]').check();await p.locator('#cancel-import').click();await expect(status(p)).toContainText('No data changed');await nav(p,'Daily');await expect(p.locator('[data-build=bacon]')).toHaveText('10')});
// 8 offline, installation, responsive and update
test('Manifest and local icon resources are installable',async({page:p,request})=>{await load(p);let m=await (await request.get('manifest.webmanifest')).json();expect(m.scope).toBe('./');expect(m.display).toBe('standalone');expect(m.icons.length).toBe(3);await expect(p.locator('link[rel=apple-touch-icon]')).toHaveAttribute('href','./prep-test-touch-r1.png');for(const i of m.icons)expect((await request.get(i.src)).ok()).toBeTruthy()});
test('Offline reload and persisted entry',async({page:p,request})=>{await init(p);await worker(p);await control(request,'offline=1');await p.reload();await expect(status(p)).toHaveText('Saved locally');await carry(p,'beef',1.5);await p.reload();await expect(p.locator('#carry-beef')).toHaveValue('1.5');await expect(p.locator('[data-prep=beef]')).toHaveText('2')});
test('Offline CSV import with downloaded fixture',async({page:p,request})=>{await load(p);await worker(p);await control(request,'offline=1');await preview(p);await p.locator('#select-all').click();await apply(p);await expect(p.locator('[data-prep=bacon]')).toHaveText('10')});
test('Service worker cache scope preserves unrelated cache',async({page:p})=>{await load(p);await worker(p);await p.evaluate(async()=>{await caches.open('unrelated-test-calculator')});const keys=await p.evaluate(()=>caches.keys());expect(keys).toContain('unrelated-test-calculator');expect(keys.some(k=>k==='fg-prep-test-assets-browser-test-1')).toBeTruthy()});
test('Mobile width and navigability',async({page:p})=>{await p.setViewportSize({width:320,height:568});await init(p);expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();await nav(p,'Week');expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();await nav(p,'Settings');await expect(p.locator('#buffer')).toBeVisible()});
test('Light dark system theme persists',async({page:p})=>{await load(p);await nav(p,'Settings');await p.locator('#theme').selectOption('dark');await expect(p.locator('html')).toHaveAttribute('data-theme','dark');await p.reload();await expect(p.locator('html')).toHaveAttribute('data-theme','dark');await nav(p,'Settings');await p.locator('#theme').selectOption('light');await expect(p.locator('html')).toHaveAttribute('data-theme','light');await p.emulateMedia({colorScheme:'dark'});await p.locator('#theme').selectOption('system');await expect(p.locator('html')).toHaveAttribute('data-theme','dark')});
test('Stamped update waits for consent and preserves data',async({page:p,request})=>{test.setTimeout(90000);await init(p);await worker(p);await carry(p,'beef',1.25);await nav(p,'Settings');await expect(p.locator('#build-sha')).toHaveText('browser-test-1');await expect(p.locator('#update')).not.toBeVisible();await control(request,'build=browser-test-2');await p.locator('#check-update').click();await expect(p.locator('#update')).toBeVisible({timeout:20000});await expect(p.locator('#build-sha')).toHaveText('browser-test-1');p.on('dialog',d=>d.accept());await p.locator('#apply-update').click();await expect(status(p)).toHaveText('Saved locally',{timeout:20000});await expect(p.locator('#carry-beef')).toHaveValue('1.25');await nav(p,'Settings');await expect(p.locator('#build-sha')).toHaveText('browser-test-2');await p.locator('#verify-update').click();await expect(p.locator('#update')).toBeVisible({timeout:20000});await p.locator('#apply-update').click();await expect(status(p)).toHaveText('Saved locally',{timeout:20000});await expect(p.locator('#carry-beef')).toHaveValue('1.25');await nav(p,'Settings');await expect(p.locator('#cache-generation')).toHaveText('Verification');await expect(p.locator('#build-sha')).toHaveText('browser-test-2')});
test('Print-ready weekly view and diagnostics stamp',async({page:p})=>{await init(p);await nav(p,'Week');await expect(p.locator('#print')).toBeVisible();await expect(p.locator('tbody tr').filter({hasText:'Ground beef'}).locator('td').first()).toHaveText('3');await p.locator('#print').click();await expect(p.locator('#report-panel')).toBeVisible();await p.emulateMedia({media:'print'});await expect(p.locator('nav')).not.toBeVisible();await expect(p.locator('#report-preview svg')).toBeVisible();await expect(p.locator('#report-preview svg')).toContainText('7-DAY PREP PLAN');await expect(p.locator('#report-preview svg')).toContainText('Ground beef');await expect(p.locator('#report-preview svg')).toContainText('3');await p.emulateMedia({media:'screen'});await p.locator('#report-close').click();await nav(p,'Settings');await expect(p.locator('#build-sha')).toHaveText('browser-test-1');await expect(p.locator('#app')).toContainText('fg-standalone-test-module-prep')});

// 8 Revision 3 entry, completion and navigation scenarios
test('Blank fields immediately calculate all 11 editable items without completing any',async({page:p})=>{await init(p);const fields=p.locator('#carry-form input[type=number]:enabled');await expect(fields).toHaveCount(11);for(const i of ITEMS.filter(i=>!i.fixed)){await expect(p.locator('#carry-'+i.id)).toHaveValue('');await expect(p.locator('[data-prep='+i.id+']')).toHaveText(String(Math.ceil(Number((await p.locator('[data-build='+i.id+']').innerText()).replaceAll(',','')))));await expect(p.locator('[data-done='+i.id+']')).not.toBeChecked()}await expect(p.locator('#finish')).toBeDisabled()});
test('Tab Shift Tab and Enter traverse only editable on-hand fields',async({page:p})=>{await init(p);const ids=ITEMS.filter(i=>!i.fixed).map(i=>i.id);await p.locator('#carry-'+ids[0]).focus();for(const id of ids.slice(1)){await p.keyboard.press('Tab');await expect(p.locator('#carry-'+id)).toBeFocused()}for(const id of ids.slice(0,-1).reverse()){await p.keyboard.press('Shift+Tab');await expect(p.locator('#carry-'+id)).toBeFocused()}await p.keyboard.press('Enter');await expect(p.locator('#carry-'+ids[1])).toBeFocused();await p.keyboard.press('Shift+Enter');await expect(p.locator('#carry-'+ids[0])).toBeFocused()});
test('Rapid typing saves without replacing focused input or changing selection target',async({page:p})=>{await init(p);const loc=p.locator('#carry-beef');await loc.focus();await loc.evaluate(el=>{window.originalCarry=el;window.originalScroll=scrollY});await p.keyboard.type('1.25');await expect(loc).toBeFocused();await expect(loc).toHaveValue('1.25');await expect(p.locator('[data-prep=beef]')).toHaveText('2');await expect(status(p)).toHaveText('Carryover saved');expect(await loc.evaluate(el=>el===window.originalCarry)).toBeTruthy();expect(await p.evaluate(()=>scrollY===window.originalScroll)).toBeTruthy();await p.keyboard.press('Enter');await expect(p.locator('#carry-dogs')).toBeFocused();await p.locator('#carry-dogs').fill('4');await expect(status(p)).toHaveText('Carryover saved');await p.reload();await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('#carry-dogs')).toHaveValue('4')});
test('No prep on hand buttons set explicit zero only for the selected item',async({page:p})=>{await init(p);await carry(p,'beef',2);await carry(p,'cheese',1);await expect(p.locator('[data-zero]')).toHaveCount(11);await p.locator('[data-zero=beef]').click();await expect(status(p)).toHaveText('Carryover saved');await expect(p.locator('#carry-beef')).toHaveValue('0');await expect(p.locator('[data-prep=beef]')).toHaveText('3');await expect(p.locator('#carry-cheese')).toHaveValue('1');await expect(p.locator('[data-done=beef]')).not.toBeChecked();await p.reload();await expect(p.locator('#carry-beef')).toHaveValue('0');await date(p,dates[1]);await expect(p.locator('#carry-beef')).toHaveValue('')});
test('Clear field restores zero and resets only altered completion',async({page:p})=>{await init(p);await carry(p,'beef',1);await done(p,'beef');await done(p,'cheese');await p.locator('#carry-beef').fill('');await expect(status(p)).toHaveText('Carryover saved');await expect(p.locator('[data-prep=beef]')).toHaveText('3');await expect(p.locator('[data-done=beef]')).not.toBeChecked();await expect(p.locator('[data-done=cheese]')).toBeChecked();await p.reload();await expect(p.locator('#carry-beef')).toHaveValue('');await expect(p.locator('[data-done=cheese]')).toBeChecked()});
test('Blank completion remains independent and completed days lock zero actions',async({page:p})=>{await init(p);for(const i of ITEMS)await done(p,i.id);await expect(p.locator('#completion-count')).toHaveText('13 of 13 items complete');await p.locator('#finish').click();await expect(status(p)).toHaveText('Day completed and saved');await p.reload();await expect(p.locator('#carry-beef')).toHaveValue('');await expect(p.locator('[data-prep=beef]')).toHaveText('3');await expect(p.locator('[data-zero=beef]')).toBeDisabled();await expect(p.locator('[data-done=beef]')).toBeDisabled();await nav(p,'History');await p.locator('summary').filter({hasText:'completed'}).click();await expect(p.locator('details[open]')).toContainText('0 (assumed)')});
test('Pending rapid edits survive immediate navigation and backup',async({page:p})=>{await init(p);await p.locator('#carry-cheese').fill('1');await p.locator('#carry-beef').fill('2');await p.locator('#carry-dogs').fill('3');await nav(p,'Settings');const d=p.waitForEvent('download');await p.locator('#backup').click();const data=JSON.parse(readFileSync(await (await d).path(),'utf8')).data.days[start];expect([data.onHand.cheese,data.onHand.beef,data.onHand.dogs]).toEqual([1,2,3]);await nav(p,'Daily');await expect(p.locator('#carry-dogs')).toHaveValue('3')});
test('Keyboard completion mode provides access without polluting normal entry order',async({page:p})=>{await init(p);await p.locator('#completion-mode').click();await expect(p.locator('[data-done=bacon]')).toBeFocused();await p.keyboard.press('Space');await expect(p.locator('[data-done=bacon]')).toBeChecked();await p.keyboard.press('Tab');await expect(p.locator('[data-done=cheese]')).toBeFocused();await p.keyboard.press('Tab');await expect(p.locator('[data-zero=cheese]')).toBeFocused();await p.keyboard.press('Enter');await expect(p.locator('#carry-cheese')).toHaveValue('0');await p.locator('#carry-cheese').focus();await p.keyboard.press('Tab');await expect(p.locator('#carry-peppers')).toBeFocused();await expect(p.locator('[data-done=cheese]')).not.toBeChecked()});

// 12 Revision 4 visual, navigation, viewport and persistence scenarios.
const contextStrip=p=>p.locator('#entry-context');
async function shrinkKeyboard(p,id,height=430){
 await p.locator('#carry-'+id).focus();
 await p.setViewportSize({width:390,height});
 await expect(contextStrip(p)).toBeVisible();
 await expect(p.locator('#bottomNav')).toBeHidden();
}
async function visibleWithKeyboard(p,id,includeNext){
 await expect.poll(()=>p.evaluate(({id,includeNext})=>{
  const vv=window.visualViewport,top=(vv?.offsetTop??0)+document.querySelector('#entry-context').getBoundingClientRect().height,bottom=(vv?.offsetTop??0)+(vv?.height??innerHeight);
  const input=document.querySelector('#carry-'+id),title=input.closest('.item').querySelector('h3'),rects=[input.getBoundingClientRect(),title.getBoundingClientRect()];
  if(includeNext)rects.push(document.querySelector('[data-item="'+includeNext+'"] h3').getBoundingClientRect());
  return rects.every(r=>r.top>=top-2&&r.bottom<=bottom+2)&&document.activeElement===input;
 },{id,includeNext})).toBeTruthy();
}
test('Revision 4 numeric and select inputs are at least 16px and manual zoom stays enabled',async({page:p})=>{
 await init(p);
 expect(await p.locator('input[type=number],select').evaluateAll(els=>els.every(el=>parseFloat(getComputedStyle(el).fontSize)>=16))).toBeTruthy();
 const meta=await p.locator('meta[name=viewport]').getAttribute('content');expect(meta).not.toMatch(/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?:[, ]|$)/i);
 await nav(p,'Settings');expect(await p.locator('#buffer,#theme').evaluateAll(els=>els.every(el=>parseFloat(getComputedStyle(el).fontSize)>=16))).toBeTruthy();
});
test('Revision 4 bottom tabs show icon plus label, preserve navigation and active tab',async({page:p})=>{
 await init(p);const n=p.locator('#bottomNav');await expect(n.locator('button')).toHaveCount(5);await expect(n.locator('button svg')).toHaveCount(5);
 expect(await n.evaluate(el=>getComputedStyle(el).position)).toBe('fixed');
 for(const [label,heading] of [['Week','Weekly build-to'],['Import','Import forecast'],['History','Prep history'],['Settings','Settings'],['Daily','Daily prep']]){
  await nav(p,label);await expect(n.getByRole('button',{name:label,exact:true})).toHaveAttribute('aria-current','page');await expect(n.locator('[aria-current=page]')).toHaveCount(1);await expect(p.locator('#app h2').first()).toHaveText(heading);
 }
});
test('Revision 4 corner appearance toggle persists and preserves entries and completion',async({page:p})=>{
 await p.emulateMedia({colorScheme:'light'});await init(p);await carry(p,'beef',1.25);await done(p,'beef');
 const toggle=p.locator('#themeToggle');await expect(toggle).toHaveAccessibleName('Switch to dark mode');const geometry=await toggle.evaluate(el=>({r:el.getBoundingClientRect().right,w:el.getBoundingClientRect().width,header:el.closest('header').getBoundingClientRect().right}));expect(geometry.w).toBeGreaterThanOrEqual(44);expect(geometry.header-geometry.r).toBeLessThan(28);
 await toggle.click();await expect(status(p)).toHaveText('Appearance saved');await expect(p.locator('html')).toHaveAttribute('data-theme','dark');await expect(toggle).toHaveAccessibleName('Switch to light mode');await p.reload();await expect(p.locator('html')).toHaveAttribute('data-theme','dark');await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('[data-done=beef]')).toBeChecked();
});
test('Revision 4 system appearance remains selectable and corner toggle follows resolved theme',async({page:p})=>{
 await load(p);await nav(p,'Settings');await p.emulateMedia({colorScheme:'dark'});await p.locator('#theme').selectOption('system');await expect(p.locator('html')).toHaveAttribute('data-theme','dark');await expect(p.locator('#themeToggle')).toHaveAccessibleName('Switch to light mode');
 await p.emulateMedia({colorScheme:'light'});await expect(p.locator('html')).toHaveAttribute('data-theme','light');await expect(p.locator('#themeToggle')).toHaveAccessibleName('Switch to dark mode');await p.locator('#themeToggle').click();await expect(p.locator('#theme')).toHaveValue('dark');await expect(p.locator('html')).toHaveAttribute('data-theme','dark');
});
test('Revision 4 reduced viewport hides bottom navigation and restores it on blur',async({page:p})=>{
 await init(p);await expect(p.locator('#bottomNav')).toBeVisible();await shrinkKeyboard(p,'beef');await expect(p.locator('#entry-current')).toHaveText('Ground beef');await expect(p.locator('#entry-next')).toHaveText('Hot dogs');
 await p.locator('#carry-beef').blur();await expect(contextStrip(p)).toBeHidden();await expect(p.locator('#bottomNav')).toBeVisible();await p.setViewportSize({width:390,height:844});await nav(p,'Week');await expect(p.locator('#app h2')).toHaveText('Weekly build-to');
});
test('Revision 4 current and next names follow forward and backward focus including last editable item',async({page:p})=>{
 await init(p);await shrinkKeyboard(p,'cheese');const items=ITEMS.filter(i=>!i.fixed);
 for(let i=0;i<items.length;i++){const id=items[i].id;await expect(p.locator('#carry-'+id)).toBeFocused();await expect(p.locator('#entry-current')).toHaveText(items[i].name);await expect(p.locator('#entry-next')).toHaveText(items[i+1]?.name??'End of prep entries');if(i<items.length-1)await p.keyboard.press('Tab')}
 for(let i=items.length-2;i>=0;i--){await p.keyboard.press('Shift+Tab');await expect(p.locator('#carry-'+items[i].id)).toBeFocused();await expect(p.locator('#entry-current')).toHaveText(items[i].name)}
});
test('Revision 4 focused item name and numeric field remain visible above reduced viewport edge',async({page:p})=>{
 await init(p);await shrinkKeyboard(p,'beef',360);await visibleWithKeyboard(p,'beef');await p.keyboard.press('Enter');await visibleWithKeyboard(p,'dogs');await p.keyboard.press('Shift+Enter');await visibleWithKeyboard(p,'beef');await p.locator('#carry-potatoPM').focus();await visibleWithKeyboard(p,'potatoPM');
});
test('Revision 4 next card heading also visible when the reduced viewport can fit it',async({page:p})=>{
 await init(p);await shrinkKeyboard(p,'beef',520);await visibleWithKeyboard(p,'beef','dogs');await p.keyboard.press('Tab');await visibleWithKeyboard(p,'dogs','jalapenos');await expect(p.locator('#entry-current')).toHaveText('Hot dogs');
});
test('Revision 4 typing in keyboard viewport retains input node and settled scroll position',async({page:p})=>{
 await init(p);await shrinkKeyboard(p,'beef');await visibleWithKeyboard(p,'beef');await p.waitForTimeout(350);
 const field=p.locator('#carry-beef');await field.evaluate(el=>{window.r4Input=el;window.r4Scroll=scrollY});await p.keyboard.type('1.25');await expect(status(p)).toHaveText('Carryover saved');await expect(field).toHaveValue('1.25');await expect(field).toBeFocused();await expect(p.locator('[data-prep=beef]')).toHaveText('2');expect(await field.evaluate(el=>el===window.r4Input&&Math.abs(scrollY-window.r4Scroll)<=2)).toBeTruthy();
});
test('Revision 4 narrow and desktop widths have no horizontal overflow and footer controls clear bottom tabs',async({page:p})=>{
 await p.setViewportSize({width:320,height:568});await init(p);
 for(const width of [320,390,1024]){
  await p.setViewportSize({width,height:width===1024?768:568});
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  expect(await p.evaluate(()=>document.querySelector('#completion-mode').getBoundingClientRect().bottom<=document.querySelector('#bottomNav').getBoundingClientRect().top)).toBeTruthy();
  expect(await p.locator('#bottomNav button').evaluateAll(els=>els.every(e=>e.getBoundingClientRect().height>=44))).toBeTruthy();
 }
});
test('Revision 4 offline keyboard entry and theme preserve local data after reload',async({page:p,request})=>{
 await init(p);await worker(p);await p.emulateMedia({colorScheme:'light'});await p.locator('#themeToggle').click();await expect(status(p)).toHaveText('Appearance saved');await control(request,'offline=1');
 await shrinkKeyboard(p,'beef');await p.locator('#carry-beef').fill('1.25');await p.keyboard.press('Enter');await expect(p.locator('#carry-dogs')).toBeFocused();await p.locator('#carry-dogs').fill('4');await expect(status(p)).toHaveText('Carryover saved');
 await p.setViewportSize({width:390,height:844});await p.reload();await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('#carry-dogs')).toHaveValue('4');await expect(p.locator('html')).toHaveAttribute('data-theme','dark');await expect(p.locator('#bottomNav')).toBeVisible();
});
test('Revision 4 stamped update keeps explicit and blank carryover completion and selected appearance',async({page:p,request})=>{
 test.setTimeout(90000);await init(p);await worker(p);await carry(p,'beef',1.25);await done(p,'cheese');await p.emulateMedia({colorScheme:'light'});await p.locator('#themeToggle').click();await expect(status(p)).toHaveText('Appearance saved');
 await nav(p,'Settings');await expect(p.locator('#app')).toContainText('Version 1.3.1 TEST Revision 1');await control(request,'build=browser-test-r4');await p.locator('#check-update').click();await expect(p.locator('#update')).toBeVisible({timeout:20000});p.on('dialog',d=>d.accept());await p.locator('#apply-update').click();await expect(status(p)).toHaveText('Saved locally',{timeout:20000});
 await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('#carry-cheese')).toHaveValue('');await expect(p.locator('[data-done=cheese]')).toBeChecked();await expect(p.locator('html')).toHaveAttribute('data-theme','dark');await expect(p.locator('#bottomNav')).toBeVisible();await nav(p,'Settings');await expect(p.locator('#build-sha')).toHaveText('browser-test-r4');
});

// 8 Revision 5 scroll priority regressions. Resize the real browser viewport to
// model keyboard/toolbar changes; observe actual application scrollBy calls.
async function settledKeyboard(p,id,height=430){
 await shrinkKeyboard(p,id,height);await visibleWithKeyboard(p,id);await p.waitForTimeout(200);
}
async function trackReveals(p){
 await p.evaluate(()=>{window.r5ScrollCalls=0;const original=window.scrollBy;if(!window.r5Wrapped){window.r5Wrapped=true;window.scrollBy=function(...args){window.r5ScrollCalls++;return original.apply(window,args)}}});
}
const scrollYOf=p=>p.evaluate(()=>scrollY);
const revealCalls=p=>p.evaluate(()=>window.r5ScrollCalls);
async function manualPosition(p,delta){
 return p.evaluate(delta=>{window.scrollTo(0,scrollY+delta);return scrollY},delta);
}
async function gesture(p,type='touchmove'){
 await p.evaluate(type=>document.dispatchEvent(new Event(type,{bubbles:true,cancelable:true})),type);
}
async function assertManualPosition(p,position){
 await p.waitForTimeout(380);
 expect(Math.abs((await scrollYOf(p))-position)).toBeLessThanOrEqual(2);
}
test('Revision 5 real wheel scrolling works in both directions while numeric entry stays focused',async({page:p})=>{
 await init(p);await settledKeyboard(p,'beef');await trackReveals(p);
 const before=await scrollYOf(p);await p.mouse.move(20,180);await p.mouse.wheel(0,320);
 await expect.poll(()=>scrollYOf(p)).toBeGreaterThan(before+100);await p.waitForTimeout(220);const down=await scrollYOf(p);await assertManualPosition(p,down);
 await p.mouse.wheel(0,-220);await expect.poll(()=>scrollYOf(p)).toBeLessThan(down-70);await p.waitForTimeout(220);const up=await scrollYOf(p);await assertManualPosition(p,up);
 expect(await revealCalls(p)).toBe(0);await expect(p.locator('#carry-beef')).toBeFocused();await expect(p.locator('#entry-current')).toHaveText('Ground beef');
});
test('Revision 5 viewport resize after manual scroll never rearms automatic positioning',async({page:p})=>{
 await init(p);await settledKeyboard(p,'beef');await trackReveals(p);await gesture(p);const start=await scrollYOf(p);const moved=await manualPosition(p,400);expect(moved).toBeGreaterThan(start+100);
 for(const height of [410,450,425,460,430]){
  await p.setViewportSize({width:390,height});await p.waitForTimeout(60);
  await expect(p.locator('#entry-current')).toHaveText('Ground beef');await expect(p.locator('#bottomNav')).toBeHidden();
 }
 const afterNativeResize=await scrollYOf(p);await assertManualPosition(p,afterNativeResize);
 expect(await revealCalls(p)).toBe(0);await expect(p.locator('#carry-beef')).toBeFocused();
});
test('Revision 5 touch gesture before keyboard opening cancels initial focus reveal',async({page:p})=>{
 await init(p);await p.locator('#carry-beef').focus();await trackReveals(p);await gesture(p,'touchstart');
 await p.setViewportSize({width:390,height:430});await expect(contextStrip(p)).toBeVisible();await gesture(p,'touchmove');
 const start=await scrollYOf(p),moved=await manualPosition(p,380);expect(moved).toBeGreaterThan(start+100);
 await assertManualPosition(p,moved);expect(await revealCalls(p)).toBe(0);await expect(p.locator('#carry-beef')).toBeFocused();
});
test('Revision 5 manual pointer movement cancels delayed alignment during keyboard animation',async({page:p})=>{
 await init(p);await p.locator('#carry-beef').focus();await trackReveals(p);await p.setViewportSize({width:390,height:510});
 // Gesture occurs as resize notifications arrive; subsequent shrink cannot request a second reveal.
 const atGesture=await p.evaluate(()=>{document.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',bubbles:true,cancelable:true}));document.dispatchEvent(new Event('touchmove',{bubbles:true}));return window.r5ScrollCalls});
 await p.setViewportSize({width:390,height:430});await expect(contextStrip(p)).toBeVisible();
 const moved=await manualPosition(p,380);await assertManualPosition(p,moved);
 expect(await revealCalls(p)).toBe(atGesture); // No app-driven reveal after the gesture.
 const old=await revealCalls(p);await p.setViewportSize({width:390,height:410});await p.waitForTimeout(380);expect(await revealCalls(p)).toBe(old);await expect(p.locator('#carry-beef')).toBeFocused();
});
test('Revision 5 deliberate Next and Previous rearm one reveal after manual scrolling',async({page:p})=>{
 await init(p);await settledKeyboard(p,'beef');await trackReveals(p);await gesture(p);await manualPosition(p,350);
 await p.keyboard.press('Enter');await visibleWithKeyboard(p,'dogs');await expect(p.locator('#entry-current')).toHaveText('Hot dogs');await expect(p.locator('#entry-next')).toHaveText('Jalapeños');
 expect(await revealCalls(p)).toBeLessThanOrEqual(1);const first=await revealCalls(p);
 await gesture(p);await manualPosition(p,300);await p.keyboard.press('Shift+Enter');await visibleWithKeyboard(p,'beef');expect((await revealCalls(p))-first).toBeLessThanOrEqual(1);
 const last=await revealCalls(p);await p.setViewportSize({width:390,height:445});await p.waitForTimeout(380);expect(await revealCalls(p)).toBe(last);
});
test('Revision 5 passive viewport updates retain item context nodes and stable keyboard inset',async({page:p})=>{
 await init(p);await settledKeyboard(p,'beef');await trackReveals(p);
 await p.evaluate(()=>{const strip=document.querySelector('#entry-context');window.r5Current=strip.querySelector('#entry-current').firstChild;window.r5Next=strip.querySelector('#entry-next').firstChild;window.r5Inset=document.documentElement.style.getPropertyValue('--keyboard-inset');window.r5ContextMutations=0;new MutationObserver(records=>{window.r5ContextMutations+=records.length}).observe(strip,{childList:true,characterData:true,subtree:true})});
 await gesture(p);await manualPosition(p,340);
 for(const h of [420,450,430]){await p.setViewportSize({width:390,height:h});await p.evaluate(()=>window.visualViewport?.dispatchEvent(new Event('scroll')))}
 await p.waitForTimeout(380);
 expect(await p.evaluate(()=>window.r5ContextMutations===0&&document.querySelector('#entry-current').firstChild===window.r5Current&&document.querySelector('#entry-next').firstChild===window.r5Next&&document.documentElement.style.getPropertyValue('--keyboard-inset')===window.r5Inset)).toBeTruthy();
 expect(await revealCalls(p)).toBe(0);await expect(contextStrip(p)).toBeVisible();await expect(p.locator('#bottomNav')).toBeHidden();
});
test('Revision 5 swipe beginning on zero shortcut is not prevented or mistaken for a tap',async({page:p})=>{
 await init(p);await settledKeyboard(p,'beef');await p.locator('#carry-beef').fill('1.25');await expect(status(p)).toHaveText('Carryover saved');await trackReveals(p);
 const allowed=await p.locator('[data-zero=beef]').evaluate(el=>el.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',bubbles:true,cancelable:true})));
 expect(allowed).toBeTruthy();await gesture(p);const moved=await manualPosition(p,300);await assertManualPosition(p,moved);expect(await revealCalls(p)).toBe(0);
 await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('#carry-beef')).toBeFocused();await expect(p.locator('[data-done=beef]')).not.toBeChecked();
});
test('Revision 5 manual scroll preserves entry and autosave; renewed keyboard session reveals correctly',async({page:p})=>{
 await init(p);await settledKeyboard(p,'beef');await trackReveals(p);const field=p.locator('#carry-beef');
 await field.evaluate(el=>{window.r5Input=el});await gesture(p);const moved=await manualPosition(p,330);await assertManualPosition(p,moved);await p.keyboard.type('1.25');await expect(status(p)).toHaveText('Carryover saved');await expect(field).toHaveValue('1.25');await expect(field).toBeFocused();expect(await field.evaluate(el=>el===window.r5Input)).toBeTruthy();const afterTyping=await scrollYOf(p);await assertManualPosition(p,afterTyping);expect(await revealCalls(p)).toBe(0);
 await field.blur();await expect(p.locator('#bottomNav')).toBeVisible();await expect(contextStrip(p)).toBeHidden();await p.setViewportSize({width:390,height:844});await settledKeyboard(p,'dogs');await expect(p.locator('#entry-current')).toHaveText('Hot dogs');await p.locator('#carry-dogs').fill('4');await expect(status(p)).toHaveText('Carryover saved');await p.reload();await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('#carry-dogs')).toHaveValue('4');
});

// Revision 6: 12 additional browser scenarios (36 executions).
const rollStart=dates[3],rollDates=weekDates(rollStart),newRollDates=rollDates.slice(4);
const addOverlap=async(p)=>{await preview(p,forecast(rollStart,2));await apply(p)};
const reportSelect=async(p,d)=>{await p.locator('#week-select').selectOption(d);await expect(status(p)).toHaveText('Week saved')};
test('Revision 6 overlap preview adds the three new dates without selecting existing dates',async({page:p})=>{
 await init(p);await preview(p,forecast(rollStart,2));await expect(p.locator('#preview')).toContainText('3 new dates will be added');
 for(const d of newRollDates){await expect(p.locator('[data-pick="'+d+'"]')).toBeChecked();await expect(p.locator('[data-pick="'+d+'"]')).toBeDisabled()}
 for(const d of rollDates.slice(0,4))await expect(p.locator('[data-pick="'+d+'"]')).not.toBeChecked();
 await apply(p);await expect(p.locator('#week-select option')).toHaveCount(2);await expect(p.locator('#week-select')).toHaveValue(rollStart);await date(p,newRollDates[0]);await expect(p.locator('#carry-beef')).toHaveValue('');
});
test('Revision 6 overlap selectively replaces one date and retains carryover and neighboring days',async({page:p})=>{
 await init(p);await date(p,dates[4]);await carry(p,'beef',1.25);await done(p,'beef');const old=await p.locator('[data-build=beef]').innerText();
 await preview(p,forecast(rollStart,2));await p.locator('[data-pick="'+dates[4]+'"]').check();await apply(p);await date(p,dates[4]);await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('[data-done=beef]')).not.toBeChecked();expect(await p.locator('[data-build=beef]').innerText()).not.toBe(old);await expect(p.locator('#week-select')).toHaveValue(rollStart);await reportSelect(p,start);await expect(p.locator('[data-build=bacon]')).toHaveText('10');await nav(p,'History');await expect(p.locator('summary').filter({hasText:'Forecast replaced'})).toHaveCount(1);
});
test('Revision 6 completed overlapping day protected unless explicitly reopened',async({page:p})=>{
 await init(p);await date(p,dates[4]);await complete(p);await preview(p,forecast(rollStart,2));await p.locator('[data-pick="'+dates[4]+'"]').check();await p.locator('#apply-import').click();await expect(status(p)).toContainText('explicit reopening');await p.locator('[data-pick="'+dates[4]+'"]').uncheck();await apply(p);await date(p,dates[4]);await expect(p.locator('#carry-beef')).toBeDisabled();await expect(p.locator('#app')).toContainText('Completed and locked');
});
test('Revision 6 import cancellation leaves existing records and report count unchanged',async({page:p})=>{
 await init(p);await carry(p,'beef',1.25);await preview(p,forecast(rollStart,2));await p.locator('#cancel-import').click();await nav(p,'Daily');await expect(p.locator('#week-select option')).toHaveCount(1);await expect(p.locator('#carry-beef')).toHaveValue('1.25');
});
test('Revision 6 current local date opens rolling seven days and missing days are explicit',async({page:p})=>{
 await p.clock.setFixedTime(new Date(2030,0,10,12));await init(p);await expect(p.locator('[data-date="'+rollStart+'"]')).toHaveAttribute('aria-pressed','true');await expect(p.locator('[data-date="'+rollStart+'"]')).toHaveAttribute('aria-current','date');await expect(p.locator('.day-select button')).toHaveCount(7);await expect(p.locator('[data-date="'+newRollDates[0]+'"]')).toBeDisabled();
 await nav(p,'Week');await expect(p.locator('tbody tr').filter({hasText:'Ground beef'}).locator('td').last()).toHaveText('—');await addOverlap(p);await expect(p.locator('[data-date="'+rollStart+'"]')).toHaveAttribute('aria-pressed','true');await expect(p.locator('[data-date="'+newRollDates[0]+'"]')).toBeEnabled();await p.reload();await expect(p.locator('[data-date="'+rollStart+'"]')).toHaveAttribute('aria-pressed','true');
});
test('Revision 6 Today, earlier and later move the calendar without deleting imported data',async({page:p})=>{
 await p.clock.setFixedTime(new Date(2030,0,10,12));await init(p);await addOverlap(p);await p.locator('#previous-period').click();await expect(p.locator('.day-select button').first()).toHaveAttribute('data-date','2030-01-03');await expect(p.locator('[data-date="'+start+'"]')).toBeEnabled();await date(p,start);await expect(p.locator('[data-build=bacon]')).toHaveText('10');await p.locator('#next-period').click();await expect(p.locator('.day-select button').first()).toHaveAttribute('data-date',rollStart);await p.locator('#next-period').click();await expect(p.locator('#carry-form')).toHaveCount(0);await p.locator('#today-period').click();await expect(p.locator('[data-date="'+rollStart+'"]')).toHaveAttribute('aria-pressed','true');
});
test('Revision 6 calendar automatically rolls at midnight without interrupting an active text entry',async({page:p})=>{
 await p.clock.setFixedTime(new Date(2030,0,10,23,59));await init(p);await addOverlap(p);await p.locator('#carry-beef').focus();await p.clock.setFixedTime(new Date(2030,0,11,0,1));await p.waitForTimeout(1250);await expect(p.locator('[data-date="'+rollStart+'"]')).toHaveAttribute('aria-pressed','true');await expect(p.locator('#carry-beef')).toBeFocused();await p.locator('#carry-beef').blur();await expect(p.locator('.day-select button').first()).toHaveAttribute('data-date',dates[4]);await expect(p.locator('[data-date="'+dates[4]+'"]')).toHaveAttribute('aria-pressed','true');
});
test('Revision 6 delete report cancellation performs no write or download',async({page:p})=>{
 await init(p);await addOverlap(p);await nav(p,'Settings');const rev=await p.locator('#storage-revision').innerText();await nav(p,'Import');let downloads=0;p.on('download',()=>downloads++);p.once('dialog',d=>d.dismiss());await p.locator('#delete-report').click();await expect(p.locator('#manage-report option')).toHaveCount(2);await nav(p,'Settings');await expect(p.locator('#storage-revision')).toHaveText(rev);expect(downloads).toBe(0);
});
test('Revision 6 delete selected overlap downloads backup, keeps shared dates and restores recovery',async({page:p})=>{
 await init(p);await date(p,dates[4]);await carry(p,'beef',2);await addOverlap(p);await nav(p,'Import');await p.locator('#manage-report').selectOption(rollStart);await expect(p.locator('#delete-summary')).toContainText('3 exclusive dates will be removed · 4 shared dates kept');p.once('dialog',d=>d.accept());const dl=p.waitForEvent('download');await p.locator('#delete-report').click();await expect(status(p)).toHaveText('Selected report deleted');const backup=await dl;expect(backup.suggestedFilename()).toBe('prep-test-before-delete.json');const data=JSON.parse(readFileSync(await backup.path(),'utf8'));expect(Object.keys(data.data.days)).toHaveLength(10);await nav(p,'Daily');await date(p,dates[4]);await expect(p.locator('#carry-beef')).toHaveValue('2');await nav(p,'Settings');p.once('dialog',d=>d.accept());await p.locator('#recover').click();await expect(status(p)).toHaveText('Recovery restored');await nav(p,'Daily');await expect(p.locator('#week-select option')).toHaveCount(2);await reportSelect(p,rollStart);await date(p,newRollDates[0]);await expect(p.locator('#carry-beef')).toBeEnabled();
});
test('Revision 6 clear all confirms, backs up, retains preferences, supports recovery',async({page:p})=>{
 await init(p);await carry(p,'beef',2);await nav(p,'Settings');await p.locator('#theme').selectOption('dark');await p.locator('#buffer').fill('2');await expect(p.locator('#buffer')).toHaveValue('2');await p.locator('#save-buffer').click();await expect(status(p)).toHaveText('Buffer saved');await expect(p.locator('#buffer')).toHaveValue('2');const revBeforeRepeat=await p.locator('#storage-revision').innerText();await p.locator('#save-buffer').click();await expect(status(p)).toHaveText('Buffer saved');await expect(p.locator('#storage-revision')).toHaveText(revBeforeRepeat);await nav(p,'Import');p.once('dialog',d=>d.dismiss());await p.locator('#clear-prep').click();await expect(p.locator('#manage-report option')).toHaveCount(1);p.once('dialog',d=>d.accept());const dl=p.waitForEvent('download');await p.locator('#clear-prep').click();await expect(status(p)).toHaveText('All prep data cleared');expect((await dl).suggestedFilename()).toBe('prep-test-before-clear.json');await expect(p.locator('#clear-prep')).toBeDisabled();await nav(p,'Daily');await expect(p.locator('#carry-form')).toHaveCount(0);await p.reload();await nav(p,'Settings');await expect(p.locator('#theme')).toHaveValue('dark');await expect(p.locator('#buffer')).toHaveValue('2');p.once('dialog',d=>d.accept());await p.locator('#recover').click();await expect(status(p)).toHaveText('Recovery restored');await nav(p,'Daily');await expect(p.locator('#carry-beef')).toHaveValue('2');
});
test('Revision 6 overlap import, calendar and saved carryover work offline',async({page:p,request})=>{
 await init(p);await worker(p);await control(request,'offline=1');await addOverlap(p);await date(p,newRollDates[0]);await carry(p,'beef',1.5);await p.reload();await expect(status(p)).toHaveText('Saved locally');await expect(p.locator('#carry-beef')).toHaveValue('1.5');await expect(p.locator('#week-select option')).toHaveCount(2);
});
test('Revision 6 actual synthetic rollback to frozen R5 build and re-upgrade preserves overlaps and data',async({page:p,request})=>{
 test.setTimeout(90000);await init(p);await worker(p);await addOverlap(p);await date(p,newRollDates[0]);await carry(p,'beef',1.25);await done(p,'cheese');await nav(p,'Settings');await control(request,'build=rollback-r5&rollback=1');await p.locator('#check-update').click();await expect(p.locator('#update')).toBeVisible({timeout:20000});p.on('dialog',d=>d.accept());await p.locator('#apply-update').click();await expect(status(p)).toHaveText('Saved locally',{timeout:20000});await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('[data-done=cheese]')).toBeChecked();await expect(p.locator('#week-select option')).toHaveCount(2);await nav(p,'Settings');await expect(p.locator('#app')).toContainText('Version 1.0.0 TEST Revision 5');await expect(p.locator('#build-sha')).toHaveText('rollback-r5');await control(request,'build=restored-r7');await p.locator('#check-update').click();await expect(p.locator('#update')).toBeVisible({timeout:20000});await p.locator('#apply-update').click();await expect(status(p)).toHaveText('Saved locally',{timeout:20000});await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('[data-done=cheese]')).toBeChecked();await nav(p,'Settings');await expect(p.locator('#app')).toContainText('Version 1.3.1 TEST Revision 1');await expect(p.locator('#build-sha')).toHaveText('restored-r7');
});

// Revision 7: four additional scenarios across all three browser engines.
const dailyLabels=[
 ['bacon','Sheets',''],['cheese','Sleeve','3 stacks = 1 sleeve'],
 ['peppers','1/9 Pan','2 peppers = 1 pan'],['beef','Cases','1 cambro = 1 case'],
 ['dogs','Each',''],['jalapenos','1/9 Pan','8 peppers = 1 pan'],
 ['lettuce','Heads','2 heads = 1 pan'],['mushrooms','80 oz Bags','1 bag = 1 pan'],
 ['onions','1/3 Pan','7 onions = 1 pan'],['potatoAM','Bags','3 buckets = 1 bag'],
 ['tomatoes','1/3 Pan','16 tomatoes = 1 pan'],['potatoPM','Bags','3 buckets = 1 bag'],
 ['wraps','Heads','2 heads = 1 pan']
];
async function expectDailyLabels(p){
 await expect(p.locator('.item header .item-unit')).toHaveCount(13);
 for(const [id,unit,reference] of dailyLabels){
  const label=p.locator('[data-item="'+id+'"] header .item-unit');
  await expect(label.locator('.unit-name')).toHaveText(unit);
  if(reference)await expect(label.locator('.unit-reference')).toHaveText('('+reference+')');
  else await expect(label.locator('.unit-reference')).toHaveCount(0);
 }
}
test('Revision 7 all 13 daily headers show approved units and references with unchanged synthetic build and prep numbers',async({page:p})=>{
 await init(p);await expectDailyLabels(p);
 for(const [id,n] of Object.entries({bacon:10,cheese:2,peppers:2,beef:3,dogs:20,jalapenos:2,lettuce:7,mushrooms:2,onions:2,potatoAM:3,tomatoes:2,potatoPM:1,wraps:2})){
  await expect(p.locator('[data-build="'+id+'"]')).toHaveText(String(n));
  await expect(p.locator('[data-prep="'+id+'"]')).toHaveText(String(n));
 }
 await expect(p.locator('.brand small')).toHaveText('v1.3.1 TEST · Revision 1');
});
test('Revision 7 unit references fit beside item names in light and dark themes at narrow, phone and desktop widths',async({page:p})=>{
 await p.emulateMedia({colorScheme:'light'});await init(p);
 for(const scheme of ['light','dark']){
  await p.emulateMedia({colorScheme:scheme});await expect(p.locator('html')).toHaveAttribute('data-theme',scheme);
  for(const width of [320,390,1024]){
   await p.setViewportSize({width,height:844});
   const fit=await p.locator('.item header').evaluateAll(headers=>headers.every(header=>{
    const h=header.getBoundingClientRect(),title=header.querySelector('h3').getBoundingClientRect(),labels=header.querySelector('.item-unit'),u=labels.getBoundingClientRect();
    return title.right<=u.left+1&&u.right<=h.right+1&&title.left>=h.left-1&&u.bottom<=h.bottom+1&&labels.scrollWidth<=labels.clientWidth+1&&[...labels.children].every(x=>x.scrollWidth<=x.clientWidth+1)&&parseFloat(getComputedStyle(labels).fontSize)>=12;
   }));
   expect(fit).toBeTruthy();expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  }
 }
});
test('Revision 7 head-based lettuce entry preserves next navigation, zero shortcut and independent completion',async({page:p})=>{
 await init(p);await p.locator('#carry-lettuce').focus();await p.keyboard.type('2');await expect(status(p)).toHaveText('Carryover saved');await expect(p.locator('[data-prep=lettuce]')).toHaveText('5');await p.keyboard.press('Enter');await expect(p.locator('#carry-mushrooms')).toBeFocused();await p.keyboard.press('Shift+Enter');await expect(p.locator('#carry-lettuce')).toBeFocused();
 await done(p,'lettuce');await p.locator('[data-zero=lettuce]').click();await expect(status(p)).toHaveText('Carryover saved');await expect(p.locator('[data-prep=lettuce]')).toHaveText('7');await expect(p.locator('[data-done=lettuce]')).not.toBeChecked();await expect(p.locator('[data-prep=wraps]')).toHaveText('2');await expect(p.locator('#carry-wraps')).toBeDisabled();await expectDailyLabels(p);
});
test('Revision 7 stamped update and offline reload preserve all unit references, entries and completion',async({page:p,request})=>{
 test.setTimeout(90000);await init(p);await worker(p);await carry(p,'lettuce',2);await carry(p,'beef',1.25);await done(p,'lettuce');await nav(p,'Settings');
 await control(request,'build=browser-test-r7');await p.locator('#check-update').click();await expect(p.locator('#update')).toBeVisible({timeout:20000});p.on('dialog',d=>d.accept());await p.locator('#apply-update').click();await expect(status(p)).toHaveText('Saved locally',{timeout:20000});await expectDailyLabels(p);
 await worker(p);await control(request,'offline=1');await p.reload();await expect(status(p)).toHaveText('Saved locally');await expectDailyLabels(p);await expect(p.locator('#carry-lettuce')).toHaveValue('2');await expect(p.locator('[data-prep=lettuce]')).toHaveText('5');await expect(p.locator('[data-done=lettuce]')).toBeChecked();await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('[data-prep=beef]')).toHaveText('2');
});

// Branding refresh: verify actual decoded icon resources and post-update offline caching.
const brandedIcons=[['icon-180.png',180],['icon-192.png',192],['icon-512.png',512],['icon-maskable-512.png',512]];
test('Branding refresh actual decoded icon sizes, Apple Touch link and header artwork',async({page:p})=>{
 await load(p);
 await expect(p.locator('link[rel=apple-touch-icon]')).toHaveAttribute('sizes','180x180');
 await expect(p.locator('link[rel=apple-touch-icon]')).toHaveAttribute('href','./prep-test-touch-r1.png');
 await expect(p.locator('.brand img')).toHaveAttribute('src','./icon-192.png');
 await expect.poll(()=>p.locator('.brand img').evaluate(i=>[i.complete,i.naturalWidth,i.naturalHeight])).toEqual([true,192,192]);
 for(const [path,size] of brandedIcons){
  expect(await p.evaluate(async path=>{const img=new Image();img.src=path;await img.decode();return [img.naturalWidth,img.naturalHeight]},path)).toEqual([size,size]);
 }
});
test('Branding refresh stamped update keeps saved values and serves every approved icon offline',async({page:p,request})=>{
 test.setTimeout(90000);await init(p);await worker(p);await carry(p,'beef',1.25);await done(p,'cheese');await nav(p,'Settings');
 await control(request,'build=browser-test-icon');await p.locator('#check-update').click();await expect(p.locator('#update')).toBeVisible({timeout:20000});p.on('dialog',d=>d.accept());await p.locator('#apply-update').click();await expect(status(p)).toHaveText('Saved locally',{timeout:20000});await worker(p);
 await control(request,'offline=1');await p.reload();await expect(status(p)).toHaveText('Saved locally');await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('[data-done=cheese]')).toBeChecked();
 await expect.poll(()=>p.locator('.brand img').evaluate(i=>[i.complete,i.naturalWidth,i.naturalHeight])).toEqual([true,192,192]);
 const localHashes=await p.evaluate(async paths=>{
  const results={};for(const path of paths){const response=await fetch(path,{cache:'reload'});if(!response.ok)throw Error(path+' unavailable offline');const bytes=await response.arrayBuffer();results[path]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')}return results;
 },brandedIcons.map(x=>x[0]));
 expect(localHashes).toEqual({
  'icon-180.png':'17ec622959682bdfdf8f041dfe087ce0c59bbe482befb95bbde4d89de80bee32',
  'icon-192.png':'26f50aaff69f4c220b38f6b8f6a15fbb9ca8dbd7d2468126a1534f83b8465258',
  'icon-512.png':'4ef560be0d0c83de8a3fedfb07a861f11a751155876eb93da2cc65824f809b96',
  'icon-maskable-512.png':'729adf105bb85565e07ee56cb323544ac6b93b8232a89eb33170b49f5f9ba753'
 });
});

// Four baseline scenarios reconcile the earlier certified 78-count suite with the proposal's 82.
test('Baseline supplement: build-to is unchanged after carryover edits',async({page:p})=>{
 await init(p);await nav(p,'Week');const row=p.locator('tbody tr').filter({hasText:'Ground beef'});const before=await row.locator('td').allTextContents();await nav(p,'Daily');await carry(p,'beef',1.25);await nav(p,'Week');await expect(row.locator('td')).toHaveText(before);
});
test('Baseline supplement: partial period build-to and CSV retain missing cells',async({page:p})=>{
 await init(p);await p.clock.install({time:new Date('2030-01-11T12:00:00')});await p.locator('#today-period').click();await expect(status(p)).toHaveText('Date saved');await nav(p,'Week');const row=p.locator('tbody tr').filter({hasText:'Ground beef'});await expect(row.locator('td').nth(3)).toHaveText('—');await expect(row.locator('td').last()).toHaveText('—');
 const download=p.waitForEvent('download');await p.locator('#csv').click();const d=await download;expect(readFileSync(await d.path(),'utf8')).toMatch(/"Ground beef","cases",[^\r\n]+,"","","","",""/);
});
test('Baseline supplement: lowercase cambro header survives appearance change',async({page:p})=>{
 await init(p);await expect(p.locator('[data-item=beef] .unit-reference')).toHaveText('(1 cambro = 1 case)');await p.locator('#themeToggle').click();await expect(status(p)).toHaveText('Appearance saved');await expect(p.locator('[data-item=beef] .unit-reference')).toHaveText('(1 cambro = 1 case)');
});
test('Baseline supplement: contract and revision stay consistent in diagnostics',async({page:p})=>{
 await init(p);await nav(p,'Settings');await expect(p.locator('#app')).toContainText('Module contract: 1 · Schema: 1');await expect(p.locator('#app')).toContainText('Version 1.3.1 TEST Revision 1');const v=await p.evaluate(()=>fetch('./version.json').then(r=>r.json()));expect(v).toEqual({version:'1.3.1',revision:1,environment:'TEST',sha:'browser-test-1'});
});
const reportPanel=p=>p.locator('#report-panel');
const reportText=p=>p.locator('#report-preview svg');
async function openReport(p,kind='daily'){await p.locator(kind==='daily'?'#daily-print':'#print').click();await expect(reportPanel(p)).toBeVisible()}
async function closeReport(p){await p.locator('#report-close').click();await expect(reportPanel(p)).toBeHidden()}
async function pdfDownload(p){await p.evaluate(()=>{Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>false})});const dl=p.waitForEvent('download');await p.locator('#report-pdf').click();const d=await dl;return {name:d.suggestedFilename(),pdf:readFileSync(await d.path(),'utf8')}}
function checkPDF(pdf,width,height){expect(pdf).toMatch(/^%PDF-1.4/);expect(pdf).toContain('/Count 1');expect(pdf).toContain('/MediaBox [0 0 '+width+' '+height+']')}

// Ten planned print/PDF scenarios run independently on Chromium, Firefox and WebKit.
test('Print/PDF: daily selected date and every quantity match the canonical daily screen',async({page:p})=>{
 await init(p);await date(p,dates[2]);await carry(p,'beef',1.25);const results=await p.locator('[data-prep]').allTextContents();await openReport(p);await expect(reportText(p)).toContainText('DAILY PREP SHEET');await expect(p.locator('#report-filename')).toHaveText('Daily-Prep-'+dates[2]+'.pdf');
 const values=await reportText(p).locator('text').allTextContents();for(let i=0;i<13;i++)expect(values[6+i*4+2]).toBe(results[i]);await closeReport(p);await expect(p.locator('#carry-beef')).toHaveValue('1.25');
});
test('Print/PDF: weekly always uses build-to regardless of selected prep view',async({page:p})=>{
 await init(p);await carry(p,'beef',2);await nav(p,'Week');await p.locator('#week-prep').click();await expect(p.locator('tbody tr').filter({hasText:'Ground beef'}).locator('td').first()).toHaveText('1');await openReport(p,'weekly');let values=await reportText(p).locator('text').allTextContents();const index=values.indexOf('Ground beef · Cases');expect(values[index+1]).toBe('3');expect(values[index+8]).toBe('22.2111');await closeReport(p);await expect(p.locator('#week-prep')).toHaveAttribute('aria-pressed','true');
});
test('Print/PDF: daily native print uses isolated portrait report and restores screen',async({page:p})=>{
 await init(p);await p.evaluate(()=>{window.print=()=>{window.printed=(window.printed??0)+1}});await openReport(p);await p.locator('#report-print').click();expect(await p.evaluate(()=>window.printed)).toBe(1);await p.emulateMedia({media:'print'});await expect(p.locator('nav')).toBeHidden();await expect(p.locator('#report-close')).toBeHidden();await expect(reportText(p)).toBeVisible();await expect(reportText(p)).toHaveCSS('width','816px');await p.emulateMedia({media:'screen'});await closeReport(p);await expect(p.locator('#carry-form')).toBeVisible();
});
test('Print/PDF: weekly native print uses wide landscape report',async({page:p})=>{
 await init(p);await nav(p,'Week');await openReport(p,'weekly');expect(await p.locator('#report-page-rule').textContent()).toBe('@page { size: letter landscape; margin: 0; }');await p.emulateMedia({media:'print'});await expect(reportText(p)).toHaveCSS('width','1056px');await expect(p.locator('#app')).toBeHidden();await p.emulateMedia({media:'screen'});await closeReport(p);
});
test('Print/PDF: daily downloadable PDF generated without native share',async({page:p})=>{
 await init(p);await openReport(p);const d=await pdfDownload(p);expect(d.name).toBe('Daily-Prep-'+start+'.pdf');checkPDF(d.pdf,612,792);expect(d.pdf).toContain('(DAILY PREP SHEET)');expect(d.pdf).toContain('(Prepared by:');await closeReport(p);
});
test('Print/PDF: weekly PDF matches selected rolling period and partial totals',async({page:p})=>{
 await init(p);await p.clock.install({time:new Date('2030-01-11T12:00:00')});await p.locator('#today-period').click();await expect(status(p)).toHaveText('Date saved');await nav(p,'Week');await openReport(p,'weekly');await expect(reportText(p)).toContainText('Partial total');const d=await pdfDownload(p);expect(d.name).toBe('Weekly-Prep-2030-01-11-to-2030-01-17.pdf');checkPDF(d.pdf,792,612);expect(d.pdf).toContain('63.3333*');expect(d.pdf).toContain('\\227');await closeReport(p);
});
test('Print/PDF: both reports generate offline after cached reload',async({page:p,context,request})=>{
 await init(p);await worker(p);await control(request,'offline=1');expect((await request.get(base+'/fg-prep-test/module.mjs')).status()).toBe(503);try{await p.reload();await expect(status(p)).toHaveText('Saved locally');await openReport(p);checkPDF((await pdfDownload(p)).pdf,612,792);await closeReport(p);await nav(p,'Week');await openReport(p,'weekly');checkPDF((await pdfDownload(p)).pdf,792,612)}finally{await control(request,'offline=0')}
});
test('Print/PDF: native share receives local File, cancel remains retryable',async({page:p})=>{
 await init(p);await p.evaluate(()=>{Object.defineProperty(navigator,'canShare',{configurable:true,value:({files})=>files.length===1&&files[0].type==='application/pdf'});Object.defineProperty(navigator,'share',{configurable:true,value:async({files})=>{window.shared={name:files[0].name,type:files[0].type,size:files[0].size};throw new DOMException('Canceled','AbortError')}})});
 await openReport(p);await p.locator('#report-pdf').click();await expect(p.locator('#report-status')).toContainText('Sharing canceled');expect(await p.evaluate(()=>window.shared)).toEqual({name:'Daily-Prep-'+start+'.pdf',type:'application/pdf',size:expect.any(Number)});await expect(p.locator('#report-pdf')).toBeEnabled();await closeReport(p);
});
// iOS Save to Files may turn an additional title/text share field into text.txt.
for(const kind of ['daily','weekly']){
 test('Print/PDF: '+kind+' native share contains only one named PDF, no companion text',async({page:p})=>{
  await init(p);
  if(kind==='weekly')await nav(p,'Week');
  await p.evaluate(()=>{
   Object.defineProperty(navigator,'canShare',{configurable:true,value:data=>{
    window.shareCapabilityKeys=Object.keys(data).sort();
    return data.files?.length===1&&data.files[0].type==='application/pdf';
   }});
   Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{
    window.sharePayload={keys:Object.keys(data).sort(),files:await Promise.all(data.files.map(async f=>({name:f.name,type:f.type,pdf:await f.text()})))};
   }});
  });
  await openReport(p,kind);
  await p.locator('#report-pdf').click();
  await expect(p.locator('#report-status')).toContainText('PDF share sheet completed.');
  expect(await p.evaluate(()=>window.shareCapabilityKeys)).toEqual(['files']);
  const payload=await p.evaluate(()=>window.sharePayload);
  expect(payload.keys).toEqual(['files']);
  expect(payload.files).toHaveLength(1);
  const f=payload.files[0];
  expect(f.name).toBe(kind==='daily'?'Daily-Prep-'+start+'.pdf':'Weekly-Prep-'+start+'-to-'+dates[6]+'.pdf');
  expect(f.type).toBe('application/pdf');
  checkPDF(f.pdf,kind==='daily'?612:792,kind==='daily'?792:612);
  await expect(p.locator('#report-pdf')).toBeEnabled();
  await closeReport(p);
 });
}
test('Print/PDF: pending input and completion survive export, close and reload',async({page:p})=>{
 await init(p);await done(p,'bacon');await p.locator('#carry-beef').fill('1.25');await openReport(p);let values=await reportText(p).locator('text').allTextContents();const i=values.indexOf('Ground beef');expect(values.slice(i+1,i+3)).toEqual(['1.25','2']);await pdfDownload(p);await closeReport(p);await p.reload();await expect(status(p)).toHaveText('Saved locally');await expect(p.locator('#carry-beef')).toHaveValue('1.25');await expect(p.locator('[data-done=bacon]')).toBeChecked();
});
test('Print/PDF: no forecast gates output and dark mode does not change report artwork',async({page:p})=>{
 await load(p);await expect(p.locator('#daily-print')).toHaveCount(0);await nav(p,'Week');await expect(p.locator('#print')).toHaveCount(0);await preview(p);await p.locator('#select-all').click();await apply(p);await openReport(p);const before=await reportText(p).evaluate(e=>e.outerHTML);await closeReport(p);await p.locator('#themeToggle').click();await expect(status(p)).toHaveText('Appearance saved');await openReport(p);expect(await reportText(p).evaluate(e=>e.outerHTML)).toBe(before);await closeReport(p);
});

// Four certified production promotion scenarios adapted for TEST-only verification.
test('Certified baseline parity: TEST install identity and diagnostic version',async({page:p,request})=>{
 await load(p);await expect(p).toHaveTitle('Prep Calculator TEST');await expect(p.locator('.brand small')).toHaveText('v1.3.1 TEST · Revision 1');
 const m=await (await request.get('manifest.webmanifest')).json(),v=await (await request.get('version.json')).json();
 expect([m.name,m.short_name,m.id,m.start_url,m.scope,m.display]).toEqual(['Prep Calculator TEST','Prep TEST','./','./','./','standalone']);
 expect(v).toEqual({version:'1.3.1',revision:1,environment:'TEST',sha:'browser-test-1'});
 await nav(p,'Import');await expect(p.locator('a[href*="fixtures/"]')).toHaveCount(4);
 await nav(p,'Settings');await expect(p.locator('#check-update')).toBeVisible();await expect(p.locator('#verify-update')).toBeVisible();
});
test('Certified baseline parity: TEST reports preserve unrelated production and Suite caches and storage',async({page:p})=>{
 await init(p);await worker(p);await p.evaluate(async()=>{
  for(const key of ['fg-prep-production-assets-synthetic','fg-suite-test-v1-synthetic'])await caches.open(key);
  for(const db of ['fg-standalone-production-module-prep','fg-suite-test-module-prep'])await new Promise((resolve,reject)=>{let r=indexedDB.open(db,1);r.onupgradeneeded=()=>r.result.createObjectStore('records');r.onsuccess=()=>{let tx=r.result.transaction('records','readwrite');tx.objectStore('records').put('synthetic sentinel','state');tx.oncomplete=()=>{r.result.close();resolve()}};r.onerror=reject});
 });
 await openReport(p);await pdfDownload(p);await closeReport(p);await nav(p,'Week');await openReport(p,'weekly');await pdfDownload(p);await closeReport(p);
 const sentinels=await p.evaluate(async()=>{let out=[];for(const db of ['fg-standalone-production-module-prep','fg-suite-test-module-prep'])out.push(await new Promise((resolve,reject)=>{let r=indexedDB.open(db);r.onsuccess=()=>{let q=r.result.transaction('records').objectStore('records').get('state');q.onsuccess=()=>{r.result.close();resolve(q.result)};q.onerror=reject};r.onerror=reject}));return out});
 expect(sentinels).toEqual(['synthetic sentinel','synthetic sentinel']);expect(await p.evaluate(()=>caches.keys())).toEqual(expect.arrayContaining(['fg-prep-production-assets-synthetic','fg-suite-test-v1-synthetic','fg-prep-test-assets-browser-test-1']));
});
async function reportBackup(p){await nav(p,'Settings');const dl=p.waitForEvent('download');await p.locator('#backup').click();return JSON.parse(readFileSync(await (await dl).path(),'utf8'))}
test('Certified baseline parity: exact old TEST backup restores into v1.1.0 with entries, history and preferences',async({page:p,browser,request})=>{
 test.setTimeout(90000);await control(request,'build=certified-old&rollback=certified');await init(p);await complete(p);await date(p,dates[1]);await carry(p,'beef',1.25);await done(p,'cheese');await nav(p,'Settings');await p.locator('#theme').selectOption('dark');await expect(status(p)).toHaveText('Appearance saved');const before=await reportBackup(p);expect(before.data.prepHistory.length).toBeGreaterThan(0);
 await control(request,'build=browser-test-1');const ctx=await browser.newContext({baseURL:base+'/fg-prep-test/',acceptDownloads:true});try{const q=await ctx.newPage();await load(q);await nav(q,'Settings');q.on('dialog',d=>d.accept());await file(q,'#restore-file',JSON.stringify(before),'certified-backup.json');await expect(status(q)).toHaveText('Backup restored');expect(await reportBackup(q)).toEqual(before);expect(await reportBackup(p)).toEqual(before);await nav(q,'Daily');await openReport(q);await pdfDownload(q);await closeReport(q);expect(await reportBackup(q)).toEqual(before)}finally{await ctx.close()}
});
test('Certified baseline parity: actual R7 update waits for consent then adds both offline reports without changing data',async({page:p,context,request})=>{
 test.setTimeout(90000);await control(request,'build=certified-old&rollback=certified');await init(p);await worker(p);await carry(p,'beef',1.25);await done(p,'cheese');await nav(p,'Settings');await expect(p.locator('#app')).toContainText('Version 1.0.0 TEST Revision 7');const before=await reportBackup(p);
 await control(request,'build=browser-test-1');await p.locator('#check-update').click();await expect(p.locator('#update')).toBeVisible({timeout:20000});p.once('dialog',d=>d.dismiss());await p.locator('#apply-update').click();await expect(p.locator('#build-sha')).toHaveText('certified-old');await expect(p.locator('#update')).toBeVisible();p.once('dialog',d=>d.accept());await p.locator('#apply-update').click();await expect(status(p)).toHaveText('Saved locally',{timeout:20000});await worker(p);await nav(p,'Settings');await expect(p.locator('#build-sha')).toHaveText('browser-test-1');expect(await reportBackup(p)).toEqual(before);
 await control(request,'offline=1');expect((await request.get(base+'/fg-prep-test/module.mjs')).status()).toBe(503);try{await p.reload();await expect(status(p)).toHaveText('Saved locally');await nav(p,'Daily');await expect(p.locator('#carry-beef')).toHaveValue('1.25');await openReport(p);checkPDF((await pdfDownload(p)).pdf,612,792);await closeReport(p);await nav(p,'Week');await openReport(p,'weekly');checkPDF((await pdfDownload(p)).pdf,792,612)}finally{await control(request,'offline=0')}
});


// Twenty incremental browser scenarios; existing 98 scenarios remain intact.
import {csv as afCSV,xlsx as afXLSX,baseDate as afBase} from './afternoon-fixtures.mjs';
const afNext=next=>weekDates(afBase)[next];
const afFile=(o={},name='synthetic.csv')=>({name,mimeType:'text/csv',buffer:Buffer.from(afCSV(o))});
async function enterAf(p,legacy=false){
 if(legacy)await init(p);else await load(p);
 await p.locator('#mode-afternoon').click();await expect(p.locator('.af-banner')).toContainText('not certified');
 await p.locator('#af-workspace-switch').click();await expect(p.locator('#af-workspace-name')).toContainText('SYNTHETIC TESTING WORKSPACE');
}
async function afFiles(p,files){await nav(p,'Import');await p.locator('#af-files').setInputFiles(files);await expect(p.locator('#af-preview')).toBeVisible()}
async function afApply(p){await p.locator('#af-apply').click();await expect(status(p)).toHaveText('Reviewed forecast imported');await expect(p.locator('#app')).toContainText('Afternoon daily draft')}
async function afInit(p,files=[afFile()]){await enterAf(p);await afFiles(p,files);await afApply(p)}
async function afChoose(p,d){await p.locator('#af-date').fill(d);await expect(status(p)).toHaveText('Draft date saved')}
test('Afternoon 01 default morning, persistent mode and preserved morning carryover',async({page:p})=>{
 await init(p);await carry(p,'beef',1.25);await p.locator('#mode-afternoon').click();await expect(p.locator('.af-banner')).toBeVisible();await p.reload();await expect(p.locator('.af-banner')).toBeVisible();await p.locator('#mode-morning').click();await expect(p.locator('#carry-beef')).toHaveValue('1.25');await p.reload();await expect(p.locator('#carry-beef')).toHaveValue('1.25');
});
test('Afternoon 02 preview and cancellation are non-mutating',async({page:p})=>{
 await enterAf(p);await afFiles(p,[afFile()]);await expect(p.locator('#af-counts')).toContainText('7 new');await p.locator('#af-cancel').click();await expect(p.locator('#af-preview')).toHaveCount(0);await expect(p.locator('#app')).toContainText('Saved source dates: 0');
});
test('Afternoon 03 Excel unsummarized workbook parses offline-capable ZIP',async({page:p})=>{
 await enterAf(p);await afFiles(p,[{name:'synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:afXLSX()}]);await afApply(p);await expect(p.locator('#app')).toContainText('Afternoon source coverage complete');await expect(p.locator('[data-af-build=beef]')).not.toHaveText('—');
});
test('Afternoon 04 overlapping reports produce seven complete windows',async({page:p})=>{
 await afInit(p,[afFile(),afFile({offset:1},'overlap.csv')]);await nav(p,'Week');await expect(p.locator('#af-coverage')).toContainText('7 of 7 complete afternoon windows');
});
test('Afternoon 05 identical data import is idempotent',async({page:p})=>{
 await afInit(p);await afFiles(p,[afFile()]);await expect(p.locator('#af-counts')).toContainText('7 identical');await expect(p.locator('#af-apply')).toBeDisabled();
});
test('Afternoon 06 newer forecast review preserves draft on-hand',async({page:p})=>{
 await afInit(p);await p.locator('#af-carry-beef').fill('1.25');await p.locator('#af-date').focus();await expect(status(p)).toHaveText('Draft carryover saved');
 await afFiles(p,[afFile({revision:2,stamp:'2030-01-02T12:00:00'},'revised.csv')]);await expect(p.locator('#af-counts')).toContainText('7 revised');await afApply(p);await expect(p.locator('#af-carry-beef')).toHaveValue('1.25');
});
test('Afternoon 07 stale snapshot cannot replace newer data',async({page:p})=>{
 await afInit(p);await afFiles(p,[afFile({revision:2,stamp:'2029-12-31T12:00:00'},'old.csv')]);await expect(p.locator('#af-counts')).toContainText('7 older skipped');await expect(p.locator('#af-apply')).toBeDisabled();
});
test('Afternoon 08 equal-timestamp conflicts block atomic apply',async({page:p})=>{
 await afInit(p);await afFiles(p,[afFile({revision:2},'conflict.csv')]);await expect(p.locator('#af-counts')).toContainText('7 conflicts');await expect(p.locator('#af-apply')).toBeDisabled();
});
test('Afternoon 09 final source day has bacon but no fabricated dinner/lunch total',async({page:p})=>{
 await afInit(p);await nav(p,'Week');await expect(p.locator('#af-coverage')).toContainText('6 of 7 complete afternoon windows · 7 same-date bacon totals');await nav(p,'Daily');await afChoose(p,afNext(6));await expect(p.locator('[data-af-build=beef]')).toHaveText('—');await expect(p.locator('[data-af-build=bacon]')).not.toHaveText('—');
});
test('Afternoon 10 summarized workbook supplies bacon only',async({page:p})=>{
 await afInit(p,[{name:'summary.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:afXLSX({kind:'summary'})}]);await expect(p.locator('[data-af-build=bacon]')).not.toHaveText('—');await expect(p.locator('[data-af-build=beef]')).toHaveText('—');await nav(p,'Week');await expect(p.locator('#af-coverage')).toContainText('0 of 7 complete afternoon windows');
});
test('Afternoon 11 morning XLSX split reconstructs exact same-day amounts',async({page:p})=>{
 await load(p);await nav(p,'Import');await p.locator('#forecast-file').setInputFiles({name:'synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:afXLSX()});await expect(p.locator('#preview')).toBeVisible();await p.locator('#select-all').click();await apply(p);await expect(p.locator('[data-build=bacon]')).toHaveText('1.1111');
});
test('Afternoon 12 independent configurable potato buffer and carryover',async({page:p})=>{
 await afInit(p);const build=Number(await p.locator('[data-af-build=potatoAM]').innerText());await nav(p,'Settings');await p.locator('#af-potato').fill('2');await p.locator('#af-buffers').click();await expect(status(p)).toHaveText('Draft buffers saved');await nav(p,'Daily');await expect(p.locator('[data-af-build=potatoAM]')).toHaveText(String(Number((build+1).toFixed(4))));await expect(p.locator('[data-af-build=potatoPM]')).toHaveCount(0);
});
test('Afternoon 13 schedule closure conflicts block affected demand',async({page:p})=>{
 await afInit(p);await nav(p,'Settings');await p.locator('#af-schedule').selectOption('early-before4');await p.locator('#af-note').fill('Synthetic verified early close');p.once('dialog',dialog=>dialog.accept());await p.locator('#af-save-schedule').click();await expect(status(p)).toHaveText('Draft schedule saved');await nav(p,'Daily');await expect(p.locator('#app')).toContainText('Closure conflicts');await expect(p.locator('[data-af-prep=beef]')).toHaveText('—');
});
test('Afternoon 14 closed shift never bridges or pretends completed',async({page:p})=>{
 await afInit(p);await nav(p,'Settings');await p.locator('#af-schedule').selectOption('closed');await p.locator('#af-note').fill('Synthetic verified closure');p.once('dialog',dialog=>dialog.accept());await p.locator('#af-save-schedule').click();await expect(status(p)).toHaveText('Draft schedule saved');await nav(p,'Daily');await expect(p.locator('#app')).toContainText('No afternoon shift scheduled');await expect(p.locator('#finish')).toHaveCount(0);await expect(p.locator('#af-daily-report')).toBeDisabled();
});
test('Afternoon 15 portrait one-page draft PDF matches displayed prep',async({page:p})=>{
 await afInit(p);const qty=await p.locator('[data-af-prep=beef]').innerText();await p.locator('#af-daily-report').click();await expect(reportPanel(p)).toBeVisible();await expect(reportText(p)).toContainText('UNCERTIFIED TEST ONLY');const v=await reportText(p).locator('text').allTextContents();const i=v.indexOf('Ground beef');expect(v[i+2]).toBe(qty);const f=await pdfDownload(p);checkPDF(f.pdf,612,792);expect(f.name).toBe('TEST-DRAFT-Afternoon-Prep-'+afBase+'.pdf');await closeReport(p);
});
test('Afternoon 16 landscape draft with single-file native share',async({page:p})=>{
 await afInit(p,[afFile(),afFile({offset:1},'overlap.csv')]);await nav(p,'Week');await p.locator('#af-week-report').click();await expect(reportPanel(p)).toBeVisible();await p.evaluate(()=>{Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});Object.defineProperty(navigator,'share',{configurable:true,value:async x=>{window.afShared={keys:Object.keys(x),count:x.files.length,name:x.files[0].name,pdf:await x.files[0].text()}}})});await p.locator('#report-pdf').click();await expect(p.locator('#report-status')).toContainText('PDF share sheet completed');const r=await p.evaluate(()=>window.afShared);expect(r.keys).toEqual(['files']);expect(r.count).toBe(1);expect(r.name).toBe('TEST-DRAFT-Afternoon-Prep-'+afBase+'-to-'+afNext(6)+'.pdf');checkPDF(r.pdf,792,612);await closeReport(p);
});
test('Afternoon 17 offline reopen and draft PDF after cache readiness',async({page:p,request})=>{
 await afInit(p);await worker(p);await control(request,'offline=1');try{await p.reload();await expect(p.locator('.af-banner')).toBeVisible();await p.locator('#af-daily-report').click();await expect(reportPanel(p)).toBeVisible();checkPDF((await pdfDownload(p)).pdf,612,792)}finally{await control(request,'offline=0')}
});
test('Afternoon 18 separate draft backup and recovery',async({page:p})=>{
 await afInit(p);await nav(p,'Settings');const dl=p.waitForEvent('download');await p.locator('#af-backup').click();const f=await dl,backup=JSON.parse(readFileSync(await f.path(),'utf8'));expect(backup.format).toBe('fg-prep-afternoon-synthetic-draft');await p.locator('#af-potato').fill('2');await p.locator('#af-buffers').click();await expect(status(p)).toHaveText('Draft buffers saved');p.once('dialog',x=>x.accept());await p.locator('#af-recover').click();await expect(status(p)).toHaveText('Afternoon recovery restored');await expect(p.locator('#af-potato')).toHaveValue('1');
});
test('Afternoon 19 historical draft snapshot survives later import',async({page:p})=>{
 await afInit(p);await p.locator('#af-snapshot').click();await expect(status(p)).toHaveText('TEST draft snapshot saved');await afFiles(p,[afFile({revision:3,stamp:'2030-01-03T12:00:00'},'new.csv')]);await afApply(p);await nav(p,'History');await expect(p.locator('summary').filter({hasText:'TEST draft snapshot'})).toHaveCount(1);await expect(p.locator('#app')).toContainText('Import audit');
});
test('Afternoon 20 mobile layout, theme and unchanged app navigation identity',async({page:p,request})=>{
 await afInit(p);const manifest=await(await request.get('manifest.webmanifest')).json();expect(manifest.id).toBe('./');await expect(p.locator('#bottomNav button')).toHaveCount(5);expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();await p.locator('#themeToggle').click();await expect(status(p)).toHaveText('Appearance saved');await expect(p.locator('.af-banner')).toContainText('not certified');await p.locator('#mode-morning').click();await expect(p.locator('#app h2').first()).toHaveText('Daily prep');
});

// R2: physical iPhone import failure regression and workspace isolation.
const simulatedAlpha='SIMULATED STORE ALPHA',simulatedBeta='SIMULATED STORE BETA';
const afWorkspace=p=>p.locator('#af-workspace-name');
async function switchWorkspace(p,which){await p.locator('#af-workspace-switch').click();await expect(afWorkspace(p)).toContainText(which==='demo'?'SYNTHETIC TESTING WORKSPACE':'STORE DRAFT WORKSPACE')}
async function enterStoreAf(p){await p.locator('#mode-afternoon').click();await expect(afWorkspace(p)).toContainText('STORE DRAFT WORKSPACE')}
async function seedMorningStore(p){await load(p);await preview(p,forecast(start,0,simulatedAlpha));await p.locator('#select-all').click();await apply(p)}
async function afReject(p,files,expected){await nav(p,'Import');await p.locator('#af-files').setInputFiles(files);await expect(p.locator('#af-import-error')).toBeVisible();await expect(p.locator('#af-import-error')).toContainText(expected);await expect(p.locator('#af-files')).toHaveAttribute('aria-invalid','true');await expect(p.locator('#af-preview')).toHaveCount(0)}
async function afBackupFile(p){await nav(p,'Settings');let dl=p.waitForEvent('download');await p.locator('#af-backup').click();let f=await dl;return {name:f.suggestedFilename(),data:JSON.parse(readFileSync(await f.path(),'utf8'))}}
async function downloadDemo(p,id){let dl=p.waitForEvent('download');await p.locator('#af-demo-'+id).click();let f=await dl;return {name:f.suggestedFilename(),mimeType:'text/csv',buffer:readFileSync(await f.path())}}
test('R2 01 exact physical failure: different morning store, real downloaded A/B, all dates preserved',async({page:p})=>{
 await seedMorningStore(p);await carry(p,'beef',1.25);let before=await reportBackup(p);await enterStoreAf(p);await nav(p,'Import');await switchWorkspace(p,'demo');let a=await downloadDemo(p,'a'),b=await downloadDemo(p,'b');
 await afFiles(p,[a]);await expect(p.locator('#af-counts')).toContainText('7 new');await afApply(p);await nav(p,'Week');await expect(p.locator('#af-coverage')).toContainText('6 of 7 complete afternoon windows · 7 same-date bacon totals');
 await afFiles(p,[b]);await expect(p.locator('#af-counts')).toContainText('1 new · 6 identical');await afApply(p);await nav(p,'Week');await expect(p.locator('#af-coverage')).toContainText('7 of 7 complete afternoon windows');
 await p.locator('#mode-morning').click();expect(await reportBackup(p)).toEqual(before);
});
test('R2 02 synthetic in store workspace gets inline actionable error; retry succeeds',async({page:p})=>{
 await seedMorningStore(p);await enterStoreAf(p);await afReject(p,[afFile()],'switch to Synthetic testing workspace');await expect(p.locator('#app')).toContainText('Saved source dates: 0');await switchWorkspace(p,'demo');await expect(p.locator('#af-import-error')).toBeHidden();await afFiles(p,[afFile()]);await expect(p.locator('#af-files')).toHaveAttribute('aria-invalid','false');await afApply(p);
});
test('R2 03 actual store identity remains enforced despite isolated demo',async({page:p})=>{
 await seedMorningStore(p);await enterStoreAf(p);await afReject(p,[afFile({store:simulatedBeta})],'Report store does not match morning calculator');await afFiles(p,[afFile({store:simulatedAlpha})]);await afApply(p);await expect(afWorkspace(p)).toContainText('STORE DRAFT WORKSPACE');
});
test('R2 04 actual store report blocked from synthetic workspace',async({page:p})=>{
 await seedMorningStore(p);await enterStoreAf(p);await switchWorkspace(p,'demo');await afReject(p,[afFile({store:simulatedAlpha})],'only synthetic practice reports');await expect(p.locator('#app')).toContainText('Saved source dates: 0');
});
test('R2 05 mixed file batch rejected atomically in both workspaces',async({page:p})=>{
 await seedMorningStore(p);await enterStoreAf(p);const files=[afFile({store:simulatedAlpha},'store.csv'),afFile({},'demo.csv')];await afReject(p,files,'switch to Synthetic');await expect(p.locator('#app')).toContainText('Saved source dates: 0');await switchWorkspace(p,'demo');await afReject(p,files,'only synthetic');await expect(p.locator('#app')).toContainText('Saved source dates: 0');
});
test('R2 06 independent draft data buffers history and carryover persist through reload',async({page:p})=>{
 await seedMorningStore(p);await enterStoreAf(p);await afFiles(p,[afFile({store:simulatedAlpha})]);await afApply(p);await p.locator('#af-carry-beef').fill('1.25');await p.locator('#af-date').focus();await expect(status(p)).toHaveText('Draft carryover saved');await p.locator('#af-snapshot').click();await expect(status(p)).toHaveText('TEST draft snapshot saved');
 const saved=await afBackupFile(p);await switchWorkspace(p,'demo');await afFiles(p,[afFile()]);await afApply(p);await p.locator('#af-carry-beef').fill('2');await p.locator('#af-date').focus();await expect(status(p)).toHaveText('Draft carryover saved');await nav(p,'Settings');await p.locator('#af-potato').fill('3');await p.locator('#af-buffers').click();await expect(status(p)).toHaveText('Draft buffers saved');await p.reload();await expect(afWorkspace(p)).toContainText('SYNTHETIC TESTING WORKSPACE');await expect(p.locator('#af-carry-beef')).toHaveValue('2');await switchWorkspace(p,'store');await expect(p.locator('#af-carry-beef')).toHaveValue('1.25');expect(await afBackupFile(p)).toEqual(saved);
});
test('R2 07 workspace backup isolation in both directions; morning data preserved',async({page:p})=>{
 await seedMorningStore(p);await enterStoreAf(p);await afFiles(p,[afFile({store:simulatedAlpha})]);await afApply(p);let actual=await afBackupFile(p);await switchWorkspace(p,'demo');await afFiles(p,[afFile()]);await afApply(p);let demo=await afBackupFile(p);expect(demo.name).toContain('SYNTHETIC');expect(demo.data.format).toBe('fg-prep-afternoon-synthetic-draft');await file(p,'#af-restore',JSON.stringify(actual.data),'store.json');await expect(status(p)).toContainText('Store backup cannot');expect(await afBackupFile(p)).toEqual(demo);await switchWorkspace(p,'store');await file(p,'#af-restore',JSON.stringify(demo.data),'demo.json');await expect(status(p)).toContainText('Synthetic backup belongs');expect(await afBackupFile(p)).toEqual(actual);
});
test('R2 08 synthetic report outputs visibly identified; global morning data controls hidden',async({page:p})=>{
 await afInit(p);await p.locator('#af-daily-report').click();await expect(reportText(p)).toContainText('SYNTHETIC DATA');checkPDF((await pdfDownload(p)).pdf,612,792);await closeReport(p);await nav(p,'Week');await p.locator('#af-week-report').click();await expect(reportText(p)).toContainText('SYNTHETIC DATA');checkPDF((await pdfDownload(p)).pdf,792,612);await closeReport(p);await nav(p,'Settings');await expect(p.locator('#backup')).toHaveCount(0);await expect(p.locator('#restore-file')).toHaveCount(0);await expect(p.locator('#save-buffer')).toHaveCount(0);await expect(p.locator('#build-sha')).toBeVisible();
});
async function seedR1Af(p,raw){
 return p.evaluate(async raw=>{
  const m=await import('./module.mjs'),r=await m.parsePreProductionFile('legacy.csv',new TextEncoder().encode(raw));let data=m.reviewAfternoonImport(m.initialAfternoon(),[r]).next;data=m.setAfternoonCarry(data,Object.keys(data.dates)[0],'beef',1.5);data=m.saveAfternoonSnapshot(data,Object.keys(data.dates)[0]);
  await new Promise((resolve,reject)=>{let req=indexedDB.open(m.AFTERNOON_DB,1);req.onupgradeneeded=()=>req.result.createObjectStore('records');req.onsuccess=()=>{let db=req.result,tx=db.transaction('records','readwrite');tx.objectStore('records').put({rev:3,data},'state');tx.objectStore('records').put({rev:2,data:m.initialAfternoon()},'recovery');tx.oncomplete=()=>{db.close();resolve()};tx.onerror=reject};req.onerror=reject});return data
 },raw);
}
test('R2 09 existing R1 actual store drafts stay byte-identical with independent demo',async({page:p})=>{
 await seedMorningStore(p);const legacy=await seedR1Af(p,afCSV({store:simulatedAlpha}));await enterStoreAf(p);expect((await afBackupFile(p)).data.data).toEqual(legacy);await switchWorkspace(p,'demo');await afFiles(p,[afFile()]);await afApply(p);await switchWorkspace(p,'store');expect((await afBackupFile(p)).data.data).toEqual(legacy);
});
test('R2 10 existing R1 synthetic drafts remain available after switching, separate real drafts',async({page:p})=>{
 await seedMorningStore(p);const legacy=await seedR1Af(p,afCSV());await enterStoreAf(p);await nav(p,'Import');await expect(p.locator('#app')).toContainText('Saved source dates: 0');await switchWorkspace(p,'demo');expect((await afBackupFile(p)).data.data).toEqual(legacy);await switchWorkspace(p,'store');await afFiles(p,[afFile({store:simulatedAlpha})]);await afApply(p);await switchWorkspace(p,'demo');expect((await afBackupFile(p)).data.data).toEqual(legacy);await p.reload();await expect(afWorkspace(p)).toContainText('SYNTHETIC TESTING WORKSPACE');
});
test('R2 11 parse error visible at selector and cleared on valid retry',async({page:p})=>{
 await enterAf(p);await afReject(p,[{name:'bad.csv',mimeType:'text/csv',buffer:Buffer.from('Invalid report')}],'report');await afFiles(p,[afFile()]);await expect(p.locator('#af-import-error')).toBeHidden();await expect(p.locator('#af-counts')).toContainText('7 new');await afApply(p);
});
test('R2 12 synthetic recovery remains independent from actual store recovery',async({page:p})=>{
 await seedMorningStore(p);await enterStoreAf(p);await afFiles(p,[afFile({store:simulatedAlpha})]);await afApply(p);const actual=await afBackupFile(p);await switchWorkspace(p,'demo');await afFiles(p,[afFile()]);await afApply(p);await nav(p,'Settings');await p.locator('#af-potato').fill('3');await p.locator('#af-buffers').click();await expect(status(p)).toHaveText('Draft buffers saved');p.once('dialog',d=>d.accept());await p.locator('#af-recover').click();await expect(status(p)).toHaveText('Afternoon recovery restored');await expect(p.locator('#af-potato')).toHaveValue('1');await switchWorkspace(p,'store');expect(await afBackupFile(p)).toEqual(actual);
});

// Holiday hotfix: synthetic report uses the same six-day shape as the private CSV.
const holidayDate=dates[4],holidayText=initialReport.split('\r\n').filter(l=>!l.startsWith('"'+holidayDate+'"')).join('\r\n');
test('Holiday R1: six days import with explicit CLOSED date, then adjacent operating date',async({page:p})=>{
 await load(p);await preview(p,holidayText);await expect(p.locator('#preview')).toContainText('66 ingredient records');await expect(p.locator('#preview')).toContainText('CLOSED (no rows)');await p.locator('#select-all').click();await apply(p);
 await date(p,holidayDate);await expect(p.locator('#app')).toContainText('CLOSED — no prep required');await expect(p.locator('#carry-form')).toHaveCount(0);await expect(p.locator('#finish')).toHaveCount(0);
 await date(p,dates[5]);await expect(p.locator('#carry-beef')).toBeEnabled();await expect(p.locator('[data-build=bacon]')).toHaveText('21.1111');
});
test('Holiday R1: weekly CLOSED column and daily report, persisted after reload',async({page:p})=>{
 await load(p);await preview(p,holidayText);await p.locator('#select-all').click();await apply(p);await date(p,holidayDate);
 await p.locator('#daily-print').click();await expect(p.locator('#report-preview')).toContainText('CLOSED');await p.locator('#report-close').click();
 await nav(p,'Week');await expect(p.locator('thead')).toContainText('CLOSED');await p.locator('#print').click();await expect(p.locator('#report-preview')).toContainText('CLOSED');await p.locator('#report-close').click();await p.reload();await expect(status(p)).toHaveText('Saved locally');await date(p,holidayDate);await expect(p.locator('#app')).toContainText('CLOSED');
});
test('Holiday R1: Today skips a closed date without shifting the source dates',async({page:p})=>{
 await p.clock.setFixedTime(new Date(2030,0,11,12));await load(p);await preview(p,holidayText);await p.locator('#select-all').click();await apply(p);
 await expect(p.locator('[data-date="'+dates[5]+'"]')).toHaveAttribute('aria-pressed','true');await expect(p.locator('[data-date="'+holidayDate+'"]')).toContainText('CLOSED');await expect(p.locator('[data-build=bacon]')).toHaveText('21.1111');
});
test('Holiday R1: later open forecast explicitly replaces closure, retaining unaffected dates',async({page:p})=>{
 await load(p);await preview(p,holidayText);await p.locator('#select-all').click();await apply(p);await date(p,dates[3]);await carry(p,'beef',1.25);
 await preview(p,initialReport);await p.locator('[data-pick="'+holidayDate+'"]').check();await apply(p);await date(p,holidayDate);await expect(p.locator('#carry-beef')).toBeEnabled();await date(p,dates[3]);await expect(p.locator('#carry-beef')).toHaveValue('1.25');
});

// Backup Identity Hotfix R1: exact names and real download/restore paths.
async function namedMorningBackup(p){await nav(p,'Settings');const pending=p.waitForEvent('download');await p.locator('#backup').click();const f=await pending;return {name:f.suggestedFilename(),data:JSON.parse(readFileSync(await f.path(),'utf8'))}}
test('Backup identity 01 empty Morning export is exactly named and schema-valid',async({page:p})=>{await load(p);const b=await namedMorningBackup(p);expect(b.name).toBe('prep-test-backup.json');expect(Object.keys(b.data)).toEqual(['format','module','schema','data']);expect(b.data.format).toBe('fg-calculator-backup');expect(b.data.schema).toBe(1);expect(b.data.data.days).toEqual({})});
test('Backup identity 02 pending edits and populated backup exact filename',async({page:p})=>{await init(p);await p.locator('#carry-beef').fill('2.5');const b=await namedMorningBackup(p);expect(b.name).toBe('prep-test-backup.json');expect(b.data.data.days[start].onHand.beef).toBe(2.5)});
for(const [label,name] of [['03 old misnamed production','prep-test-backup.json'],['04 canonical production','prep-backup.json'],['05 legacy recovery','prep-before-clear.json']]){
 test('Backup identity '+label+' filename restores by content',async({page:p})=>{await init(p);let s=saved();s.days[start].onHand.beef=2.75;await nav(p,'Settings');p.once('dialog',d=>d.accept());await file(p,'#restore-file',JSON.stringify(encodeBackup(s)),name);await expect(status(p)).toHaveText('Backup restored');const b=await namedMorningBackup(p);expect(b.name).toBe('prep-test-backup.json');expect(b.data.data.days[start].onHand.beef).toBe(2.75)});
}
test('Backup identity 06 report deletion recovery filename and intact pre-delete content',async({page:p})=>{await init(p);await carry(p,'beef',1.5);const before=await namedMorningBackup(p);await nav(p,'Import');p.once('dialog',d=>d.accept());const pending=p.waitForEvent('download');await p.locator('#delete-report').click();const f=await pending;expect(f.suggestedFilename()).toBe('prep-test-before-delete.json');expect(JSON.parse(readFileSync(await f.path(),'utf8'))).toEqual(before.data);await expect(status(p)).toHaveText('Selected report deleted')});
test('Backup identity 07 clearing recovery filename and intact pre-clear content',async({page:p})=>{await init(p);await carry(p,'beef',1.5);const before=await namedMorningBackup(p);await nav(p,'Import');p.once('dialog',d=>d.accept());const pending=p.waitForEvent('download');await p.locator('#clear-prep').click();const f=await pending;expect(f.suggestedFilename()).toBe('prep-test-before-clear.json');expect(JSON.parse(readFileSync(await f.path(),'utf8'))).toEqual(before.data);await expect(status(p)).toHaveText('All prep data cleared')});
test('Backup identity 08 exact Afternoon store draft filename and envelope',async({page:p})=>{await seedMorningStore(p);await enterStoreAf(p);await afFiles(p,[afFile({store:simulatedAlpha})]);await afApply(p);const b=await afBackupFile(p);expect(b.name).toBe('prep-afternoon-TEST-draft.json');expect(b.data.format).toBe('fg-prep-afternoon-draft');expect(b.data.data.store).toBe(simulatedAlpha)});
test('Backup identity 09 exact synthetic filename, switching does not alter Morning backup',async({page:p})=>{await seedMorningStore(p);const before=await namedMorningBackup(p);await enterStoreAf(p);await switchWorkspace(p,'demo');await afFiles(p,[afFile()]);await afApply(p);const b=await afBackupFile(p);expect(b.name).toBe('prep-afternoon-SYNTHETIC-draft.json');expect(b.data.format).toBe('fg-prep-afternoon-synthetic-draft');await p.locator('#mode-morning').click();expect(await namedMorningBackup(p)).toEqual(before)});
test('Backup identity 10 offline Morning backup exact name and same contents',async({page:p,request})=>{await init(p);await carry(p,'beef',1.5);await worker(p);const before=await namedMorningBackup(p);await control(request,'offline=1');try{await p.reload();await expect(status(p)).toHaveText('Saved locally');expect(await namedMorningBackup(p)).toEqual(before)}finally{await control(request,'offline=0')}});
test('Backup identity 11 verified update preserves backup and name',async({page:p,request})=>{test.setTimeout(90000);await init(p);await carry(p,'beef',1.5);await worker(p);const before=await namedMorningBackup(p);await control(request,'build=backup-identity-update');await p.locator('#check-update').click();await expect(p.locator('#update')).toBeVisible({timeout:20000});p.once('dialog',d=>d.accept());await p.locator('#apply-update').click();await expect(status(p)).toHaveText('Saved locally',{timeout:20000});expect(await namedMorningBackup(p)).toEqual(before);await expect(p.locator('#build-sha')).toHaveText('backup-identity-update')});
test('Backup identity 12 unavailable metadata cannot change TEST filename',async({page:p})=>{await p.route('**/version.json',r=>r.abort());await load(p);const b=await namedMorningBackup(p);expect(b.name).toBe('prep-test-backup.json');await expect(p.locator('#app')).toContainText('Version 1.3.1 TEST Revision 1')});
