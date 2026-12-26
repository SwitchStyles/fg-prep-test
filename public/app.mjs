import descriptor,{PREP_LABELS,mondayOfWeek,resolveWeekPreference,dailyReport,weeklyReport,reportSVG,reportPDF,AFTERNOON_MAPPING,openAfternoonStorage,parsePreProductionFile,legacyFromPreProduction,reviewAfternoonWorkspaceImport,assertAfternoonWorkspaceStore,afternoonDemand,afternoonRows,afternoonWeek,afternoonReport,setAfternoonDate,setAfternoonBuffer,setAfternoonCarry,setAfternoonSchedule,saveAfternoonSnapshot,afternoonWorkspaceBackup,restoreAfternoonWorkspaceBackup,afternoonDemoCSV,afternoonBusinessDate,inferredAfClosed,backupFilenames} from './module.mjs';
import {PRODUCTS,ITEMS,weekDates,nextDate,localToday,forecastSelection,selectReport,deleteReportPlan,deleteReport,clearPrepData,rowsFor,selectDay,changeCarry,setDone,finishDay,reopenDay,setBuffer,setTheme,applyForecast,applySales,weekly,exportWeek,dayStatus,operating,reportStatus,forecastSame} from './calculator.mjs';
import {parseForecast,parseSales} from './import.mjs';
import {parseBackup,encodeBackup} from './backup.mjs';
import {openStorage,DB_NAME} from './storage.mjs';
const PREP_ENVIRONMENT='TEST', backupNames=backupFilenames(PREP_ENVIRONMENT);
const app=document.querySelector('#app'),status=document.querySelector('#status');
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const fmt=n=>n===null?'—':Number(n.toFixed(4)).toLocaleString('en-US',{maximumFractionDigits:4});
const money=n=>n===undefined?'Not imported':n.toLocaleString('en-US',{style:'currency',currency:'USD'});
const dateLabel=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'});
const numInput=v=>v===''?null:Number(v);
let store,state,view='daily',weekMode='build',preview=null,busy=false,failed=false,registration=null,build={version:'1.3.1',sha:'development',revision:1,environment:PREP_ENVIRONMENT},onlineReady=false;
function tell(message,error=false){status.textContent=message;status.classList.toggle('error',error)}
const appearanceQuery=matchMedia('(prefers-color-scheme: dark)');
const systemAppearance=()=>matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
function theme(){
 const appearance=state.theme==='system'?systemAppearance():state.theme;
 document.documentElement.dataset.theme=appearance;
 const toggle=$('themeToggle'),target=appearance==='dark'?'light':'dark';
 toggle.textContent=appearance==='dark'?'☀':'☾';
 toggle.setAttribute('aria-label','Switch to '+target+' mode');toggle.title='Switch to '+target+' mode';
 document.querySelector('meta[name=theme-color]').content=appearance==='dark'?'#101216':'#f5f6f8';
}
function network(){const el=$('network');el.textContent=navigator.onLine?'Online':'Offline';el.dataset.online=String(navigator.onLine)}
function disabled(){return busy||failed?' disabled':''}
function nav(){document.querySelectorAll('nav button').forEach(b=>{b.setAttribute('aria-current',b.dataset.view===view?'page':'false');b.disabled=busy||failed});$('themeToggle').disabled=busy||failed}
let rollingStart=null,manageStart=null,followingToday=false,calendarDay=localToday();
// Calendar selections are display state only. Saved report windows and backup
// schemas retain their original invariants. The preference is shared across
// Morning and Afternoon, while the calendar anchors are independent.
const WEEK_PREF='fg-prep-test-week-view';
let weekPreference='calendar',calendarAnchors={morning:null,store:null,demo:null},lastCalendarToday=null;
const calendarContext=()=>prepMode==='morning'?'morning':afWorkspace;
const calendarToday=()=>prepMode==='morning'?localToday():afternoonBusinessDate();
const isCalendarWeek=()=>view==='weekly'&&weekPreference==='calendar';
const calendarStart=()=>calendarAnchors[calendarContext()]??mondayOfWeek(calendarToday());
const weeklyStart=()=>isCalendarWeek()?calendarStart():prepMode==='afternoon'?afStart():periodStart();
function rememberWeekPreference(value){
 weekPreference=value;
 try{localStorage.setItem(WEEK_PREF,value)}catch{}
}
function weekToggle(){
 return '<div class="controls week-view-toggle" role="group" aria-label="Week date range">'+
 ['calendar','rolling'].map(v=>'<button id="week-range-'+v+'" type="button" aria-pressed="'+(weekPreference===v)+'"'+disabled()+'>'+ (v==='calendar'?'Calendar Week':'Rolling Week')+'</button>').join('')+'</div>';
}
function changeWeekPreference(value){
 if(weekPreference===value||view!=='weekly')return;
 if(value==='calendar'){
  const date=prepMode==='morning'?currentDate()??periodStart():afDate();
  if(date)calendarAnchors[calendarContext()]=mondayOfWeek(date);
 }
 rememberWeekPreference(value);render();
}
function calendarPicker(){
 const start=calendarStart(),dates=weekDates(start),today=calendarToday(),isAf=prepMode==='afternoon';
 const selected=isAf?afDate():state.activeDate;
 const statuses=dates.map(d=>isAf?(inferredAfClosed(afState,d)?'closed':afternoonDemand(afState,d).ready?'open':'unknown'):dayStatus(state.days[d]));
 return '<div class="controls rolling-controls"><button id="calendar-prev"'+disabled()+'>‹ Earlier</button><button id="calendar-today"'+disabled()+'>Today</button><button id="calendar-next"'+disabled()+'>Later ›</button></div>'+
 '<p class="period-label" id="calendar-range">Monday – Sunday · '+dateRange(start)+' ('+start+' – '+dates[6]+')</p>'+
 '<label class="calendar-jump" for="calendar-date">Go to week <input id="calendar-date" type="date" min="2000-01-03" max="2100-12-20" value="'+start+'"'+disabled()+'></label>'+
 '<p id="calendar-coverage" class="muted">'+statuses.filter(x=>x!=='unknown').length+' of 7 '+(isAf?'complete or closed prep dates':'forecast dates covered')+' · — = unavailable</p>'+
 '<div class="day-select" aria-label="Calendar days">'+dates.map((d,i)=>'<button data-calendar-date="'+d+'" aria-pressed="'+(d===selected)+'"'+(d===today?' aria-current="date"':'')+(statuses[i]==='unknown'&&!isAf&&!state.days[d]?' disabled':disabled())+'>'+dateLabel(d).split(',')[0]+'<br>'+d.slice(5)+(statuses[i]==='closed'?'<br><span class="closed-label">CLOSED</span>':statuses[i]==='unknown'?' —':' ✓')+'</button>').join('')+'</div>';
}
function setCalendarAnchor(value){
 const start=value===null?null:mondayOfWeek(value);
 if(start!==null&&(start<'2000-01-03'||start>'2100-12-20'))throw Error('Calendar week outside supported dates');
 calendarAnchors[calendarContext()]=start;render();
}
function selectCalendarDate(date){
 if(!weekDates(calendarStart()).includes(date))return;
 if(prepMode==='afternoon')return persistAf(setAfternoonDate(afState,date,weekDates(afStart()).includes(date)?afStart():date),'Draft date saved');
 if(!state.days[date])return;
 const next=selectDay(state,date);
 if(!periodStart()||!weekDates(periodStart()).includes(date)){rollingStart=next.activeWeek;followingToday=false}
 return persist(next,'Date saved');
}
const periodStart=()=>rollingStart??state.activeWeek;
const currentDate=()=>periodStart()&&state.activeDate&&weekDates(periodStart()).includes(state.activeDate)?state.activeDate:null;
function focusPeriod(s,start,prefer=start,explicit=false){
 const dates=weekDates(start),date=(explicit&&dates.includes(prefer)&&s.days[prefer]?prefer:null)??dates.find(d=>d>=prefer&&operating(s.days[d]))??dates.find(d=>d>=prefer&&s.days[d]);
 return date?(s.weeks.includes(start)?selectReport(s,start,date):selectDay(s,date)):s;
}
function showPeriod(start,prefer=start,follow=false){
 rollingStart=start;followingToday=follow;
 const next=focusPeriod(state,start,prefer);
 if(next.activeWeek!==state.activeWeek||next.activeDate!==state.activeDate)return persist(next,'Date saved');
 render();tell(next.days[prefer]?'Date saved':'Forecast not imported for requested date');
}
function resetPeriod(s,preferToday=true){
 const today=localToday();calendarDay=today;followingToday=!!(preferToday&&s.days[today]);
 rollingStart=followingToday?today:s.activeWeek;manageStart=null;
 return followingToday?focusPeriod(s,today,today):s.activeWeek?focusPeriod(s,s.activeWeek,s.activeDate??s.activeWeek,true):s;
}
function dateRange(start){return dateLabel(start)+' – '+dateLabel(weekDates(start)[6])}
function dayPicker(){
 const start=periodStart();if(!start)return '';
 const dates=weekDates(start),today=localToday(),saved=state.weeks.includes(start);
 return '<div class="controls period-controls"><label for="week-select">Saved reports</label><select id="week-select"'+disabled()+'>'+(!saved?'<option value="" selected>Rolling period</option>':'')+state.weeks.map(w=>'<option value="'+w+'" '+(w===start?'selected':'')+'>'+dateRange(w)+'</option>').join('')+'</select></div><div class="controls rolling-controls"><button id="previous-period"'+disabled()+' aria-label="Move seven days earlier">‹ Earlier</button><button id="today-period"'+disabled()+'>Today</button><button id="next-period"'+disabled()+' aria-label="Move seven days later">Later ›</button></div><p class="period-label">'+dateRange(start)+(dates.some(d=>dayStatus(state.days[d])==='unknown')?' · Missing dates shown as —':'')+'</p><div class="day-select" aria-label="Days">'+dates.map(d=>'<button data-date="'+d+'" aria-pressed="'+(d===currentDate())+'"'+(d===today?' aria-current="date"':'')+(!state.days[d]?' disabled aria-label="'+dateLabel(d)+' — forecast not imported"':disabled())+'>'+dateLabel(d).split(',')[0]+'<br>'+d.slice(5)+(dayStatus(state.days[d])==='closed'?'<br><span class="closed-label">CLOSED</span>':dayStatus(state.days[d])==='unknown'?' —':state.days[d]?.completed?' ✓':'')+'</button>').join('')+'</div>';
}
function prepLabel(id){
 const {unit,reference}=PREP_LABELS[id];
 return '<small class="item-unit"><span class="unit-name">'+esc(unit)+'</span>'+(reference?'<span class="unit-reference">('+esc(reference)+')</span>':'')+'</small>';
}
function daily(){
 if(!currentDate())return '<section><h2>Daily prep</h2>'+dayPicker()+'<p>Import a seven-day CrunchTime Pre-Production Summary'+(periodStart()?' for this period':' to get started')+'. No prep is calculated for dates without forecasts.</p><button class="primary" data-go="import">Import forecast</button></section>';
 const date=currentDate(),d=state.days[date],rows=rowsFor(d);
 if(!operating(d))return '<section><h2>Daily prep</h2>'+dayPicker()+'<h3>'+dateLabel(date)+'</h3><p class="warning">'+(dayStatus(d)==='closed'?'CLOSED — no prep required.':'Forecast not imported — no prep calculated.')+'</p><div class="actions">'+(dayStatus(d)==='closed'?'<button id="daily-print"'+disabled()+'>Print / PDF</button>':'')+'</div></section>';
 const editable=rows.filter(r=>!r.fixed);
 return '<section><h2>Daily prep</h2>'+dayPicker()+'<h3>'+dateLabel(date)+'</h3><p class="muted">Sales forecast: '+money(state.sales[date])+' · Beef buffer: '+fmt(d.buffer)+' cases</p><p id="completion-count">'+rows.filter(r=>r.done).length+' of '+rows.length+' items complete'+(d.completed?' · Completed and locked':'')+'</p><p class="muted">Blank on hand = 0. Mark each item complete separately.</p><div class="actions"><button id="daily-print"'+disabled()+'>Print / PDF</button></div></section><form id="carry-form" autocomplete="off" aria-label="Daily prep entries"><div class="items">'+rows.map(r=>'<article class="item" data-item="'+r.id+'"><header><h3>'+r.name+'</h3>'+prepLabel(r.id)+'</header><div class="numbers"><label>Build to<strong data-build="'+r.id+'">'+fmt(r.build)+'</strong></label><label for="carry-'+r.id+'">On hand<input id="carry-'+r.id+'" aria-label="'+r.name+' on hand" type="number" min="0" max="100000000" step="any" inputmode="decimal" enterkeyhint="'+(r===editable.at(-1)?'done':'next')+'" placeholder="0" value="'+(r.onHand??'')+'"'+(d.completed||r.fixed||busy||failed?' disabled':'')+'></label><label class="prep">Prep<strong data-prep="'+r.id+'">'+fmt(r.prep)+'</strong></label></div><div class="item-actions"><label class="done"><input type="checkbox" tabindex="-1" data-done="'+r.id+'" aria-label="'+r.name+' complete" '+(r.done?'checked':'')+(d.completed||busy||failed?' disabled':'')+'>Complete'+(r.fixed?' · '+(r.id==='wraps'?'Fixed 2 heads / 1 pan':'Zero carryover'):'')+'</label>'+(!r.fixed?'<button type="button" tabindex="-1" class="no-prep" data-zero="'+r.id+'" aria-label="No prep on hand: '+r.name+'"'+(d.completed||busy||failed?' disabled':'')+'>No prep on hand</button>':'')+'</div></article>').join('')+'</div></form><div class="actions"><button id="finish" class="primary"'+(d.completed||rows.some(r=>!r.done)||busy||failed?' disabled':'')+'>Complete day</button><button id="completion-mode" aria-pressed="false"'+(d.completed||busy||failed?' disabled':'')+'>Keyboard completion controls</button>'+(d.completed?'<button id="reopen"'+disabled()+'>Reopen completed day</button>':'')+'</div>';

}
function week(){
 if(!state.activeWeek&&!isCalendarWeek())return '<section><h2>Weekly prep</h2>'+weekToggle()+'<p>No forecast imported.</p><button data-go="import">Import forecast</button></section>';
 const start=weeklyStart(),dates=weekDates(start);
 return '<section><h2>Weekly '+(weekMode==='build'?'build-to':'prep')+'</h2>'+weekToggle()+(isCalendarWeek()?calendarPicker():dayPicker())+'<div class="controls" aria-label="Weekly view"><button id="week-build" aria-pressed="'+(weekMode==='build')+'">Build to</button><button id="week-prep" aria-pressed="'+(weekMode==='prep')+'">Prep required</button></div><p>'+(weekMode==='build'?'Forecasted build-to amounts before carryover. Print / PDF always uses the weekly build-to quantities.':'Prep totals assume zero for blank on-hand amounts. Missing forecasts are not zero.')+'</p><div class="scrolltable"><table><thead><tr><th>Item</th>'+dates.map(d=>'<th>'+dateLabel(d).split(',')[0]+'<br>'+d.slice(5)+(dayStatus(state.days[d])==='closed'?'<br><span class="closed-label">CLOSED</span>':'')+'</th>').join('')+'<th>Total</th></tr></thead><tbody>'+weekly(state,weekMode,start).map(r=>'<tr><th>'+r.name+' <small>'+r.unit+'</small></th>'+r.values.map(v=>'<td>'+fmt(v)+'</td>').join('')+'<td>'+fmt(r.total)+'</td></tr>').join('')+'<tr><th>Sales (display)</th>'+dates.map(d=>'<td>'+money(state.sales[d])+'</td>').join('')+'<td>'+(dates.every(d=>state.sales[d]!==undefined)?money(dates.reduce((n,d)=>n+state.sales[d],0)):'—')+'</td></tr></tbody></table></div><div class="actions"><button id="print"'+(!dates.some(d=>dayStatus(state.days[d])!=='unknown')||busy||failed?' disabled':'')+'>Print / PDF</button><button id="csv"'+(busy||failed?' disabled':'')+'>Export weekly CSV</button></div></section>';
}
function importManagement(){
 const start=state.weeks.includes(manageStart)?manageStart:state.activeWeek??state.weeks.at(-1);
 const plan=start?deleteReportPlan(state,start):null;
 const hasData=!!(state.store||Object.keys(state.days).length||Object.keys(state.sales).length||state.forecastHistory.length||state.prepHistory.length);
 return '<section id="import-management"><h2>Import management</h2><p>Dates shared by overlapping reports are stored once and protected when a report is removed.</p>'+(plan?'<label for="manage-report">Saved report to remove</label><select id="manage-report"'+disabled()+'>'+state.weeks.map(w=>'<option value="'+w+'" '+(w===start?'selected':'')+'>'+dateRange(w)+'</option>').join('')+'</select><p id="delete-summary">'+plan.exclusive.length+' exclusive dates will be removed · '+plan.shared.length+' shared dates kept · '+plan.completed.length+' completed dates included.</p><button id="delete-report" class="danger-action"'+disabled()+'>Delete selected report</button>':'<p>No saved ingredient reports.</p>')+'<p>Clearing morning prep data removes its forecasts, entries, sales and history, but keeps appearance, the default beef buffer, and separate afternoon drafts.</p><button id="clear-prep" class="danger-action"'+(!hasData||busy||failed?' disabled':'')+'>Clear all prep data</button><p class="muted">Both actions require confirmation, download a private backup and save a recovery snapshot. Restore it in Settings if needed.</p></section>';
}
function importView(){
 let panel='<section><h2>Import forecast</h2><p>Choose a CSV or Excel Pre-Production report exported from CrunchTime. Reports are processed only on this device. Use synthetic files during TEST.</p><label for="forecast-file">7-Day Pre-Production Summary</label><input id="forecast-file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"'+disabled()+'><label for="sales-file">Optional sales forecast (display only)</label><input id="sales-file" type="file" accept=".csv,text/csv"'+disabled()+'><p><a href="./fixtures/forecast.csv" download>Download synthetic forecast</a> · <a href="./fixtures/replacement.csv" download>Replacement example</a> · <a href="./fixtures/sales.csv" download>Sales example</a> · <a href="./fixtures/next-week.csv" download>Next week example</a></p></section>';
 if(!preview)return panel+importManagement();
 const p=preview,dates=Object.keys(p.report.days).sort(),isSales=p.kind==='sales',selection=isSales?null:forecastSelection(state,p.report),canNew=selection?.mode==='new',extend=selection?.mode==='extend',conflict=state.store!==null&&state.store!==p.report.store;
 const missingSelected=!isSales&&selection.missing.some(d=>!p.selected.has(d));
 return panel+'<section id="preview"><h3>Review '+(isSales?'sales':'ingredient')+' import</h3><p>'+dateRange(dates[0])+' · '+(isSales?'7 daily sales amounts':dates.filter(d=>reportStatus(p.report,d)==='open').length+' operating dates · '+dates.filter(d=>reportStatus(p.report,d)==='open').length*PRODUCTS.length+' ingredient records')+'</p>'+(conflict?'<p class="warning">Store mismatch. Import blocked.</p>':'')+(canNew?'<p>New week: all seven dates must be added together.</p>':extend?'<p>'+selection.missing.length+' new dates will be added. Choose only the existing dates you want to replace; unselected existing dates stay untouched.</p>':'<p>Select only the dates you want to replace. Unselected dates are untouched.</p>')+dates.map(d=>{
  const old=state.days[d],same=!isSales&&old&&forecastSame(old,p.report,d),newDate=!isSales&&!old,eligible=!conflict&&(isSales||newDate||old&&!same&&reportStatus(p.report,d)!=='unknown');
  return '<div class="preview-row"><label><input type="checkbox" data-pick="'+d+'" '+(p.selected.has(d)?'checked':'')+(!eligible||busy||failed||extend&&newDate?' disabled':'')+'> '+dateLabel(d)+(!isSales&&reportStatus(p.report,d)==='closed'?' · CLOSED (no rows)':!isSales&&reportStatus(p.report,d)==='unknown'?' · Forecast not imported':'')+'</label><small>'+(isSales?money(p.report.days[d]):same?'Unchanged':old?.completed?'Completed — protected':old?'Replace existing date':extend?'New date — will add':'New date')+'</small>'+(!isSales&&old?.completed&&eligible?'<label><input type="checkbox" data-reopen="'+d+'" '+(p.reopen.has(d)?'checked':'')+'> Reopen explicitly</label>':'')+'</div>';
 }).join('')+(canNew||isSales?'<button id="select-all"'+(conflict?' disabled':'')+'>Select all seven</button>':'')+'<div class="actions"><button class="primary" id="apply-import"'+(conflict||!p.selected.size||missingSelected||busy||failed?' disabled':'')+'>Apply selected dates ('+p.selected.size+')</button><button id="cancel-import">Cancel</button></div></section>';
}
function history(){const fmtHist=(h,kind)=>'<details><summary>'+dateLabel(h.date)+' · '+(kind==='prep'?h.reason:'Forecast replaced')+'</summary><p>'+esc(h.at)+'</p><div class="scrolltable"><table><thead><tr><th>Item</th><th>Build to</th><th>On hand</th><th>Prep</th></tr></thead><tbody>'+rowsFor(kind==='prep'?h.day:h.previous).map(r=>'<tr><td>'+r.name+'</td><td>'+fmt(r.build)+'</td><td>'+(r.onHand===null?'0 (assumed)':fmt(r.onHand))+'</td><td>'+fmt(r.prep)+'</td></tr>').join('')+'</tbody></table></div></details>';
 return '<section><h2>Prep history</h2>'+(state.prepHistory.length?[...state.prepHistory].reverse().map(h=>fmtHist(h,'prep')).join(''):'<p>No completed days yet.</p>')+'</section><section><h2>Forecast history</h2>'+(state.forecastHistory.length?[...state.forecastHistory].reverse().map(h=>fmtHist(h,'forecast')).join(''):'<p>No forecast replacements yet.</p>')+'</section>'}
function settings(){return '<section><h2>Settings</h2><label for="theme">Appearance</label><select id="theme"'+disabled()+'>'+['system','light','dark'].map(t=>'<option '+(state.theme===t?'selected':'')+'>'+t+'</option>').join('')+'</select>'+ (prepMode==='afternoon'?'</section>':'<h3 style="margin-top:18px">Ground beef</h3><p>17.34 lb per case. Buffer defaults to one case. Changing the default only affects new days unless you explicitly select the current date.</p><label for="buffer">Buffer (cases)</label><input id="buffer" type="number" min="0" max="100" step="any" value="'+state.buffer+'"><label class="done"><input type="checkbox" id="buffer-current" '+(!currentDate()||!operating(state.days[currentDate()])||state.days[currentDate()].completed?'disabled':'')+'> Apply to selected unfinished date</label><button id="save-buffer" class="primary"'+disabled()+'>Save buffer</button></section><section><h2>Backup &amp; recovery</h2><p>Backups contain local data, including forecasts and history. Keep them private. Restore replaces this Prep data only after validation and saves a recovery snapshot.</p><div class="actions"><button id="backup"'+disabled()+'>Export backup</button><button id="recover"'+disabled()+'>Restore recovery snapshot</button></div><label for="restore-file">Restore Prep JSON backup</label><input id="restore-file" type="file" accept=".json,application/json"'+disabled()+'></section>')+'<section><h2>Build diagnostics</h2><p>Version '+descriptor.version+' TEST Revision 1</p><p>Commit <code id="build-sha">'+esc(build.sha)+'</code></p><p>Storage: <code>'+DB_NAME+'</code><br>Revision: <span id="storage-revision">'+store.revision+'</span><br>Module contract: '+descriptor.contract+' · Schema: '+descriptor.storageSchema+'<br>Offline: <span id="offline-ready">'+(onlineReady?'Ready':'Preparing')+'</span></p><button id="check-update">Check for update</button> <button id="verify-update">Exercise TEST update</button><p class="muted">Exercise switches the offline cache generation without changing the commit or data. Generation: <span id="cache-generation">'+(registration?.active?.scriptURL?.endsWith('/sw-verify.js')?'Verification':'Normal')+'</span>.</p><p><a href="./version.json">Build identity</a> · <a href="./asset-manifest.json">Asset manifest</a></p></section>'}
function render(){clearEntryGeometry();theme();nav();
 app.innerHTML=prepMode==='afternoon'?afternoonView():({daily,weekly:week,import:importView,history,settings}[view])();
 if(prepMode==='morning'&&(view==='daily'||view==='settings'))app.querySelector('h2')?.insertAdjacentHTML('afterend','<div class="actions"><button id="mode-afternoon" type="button">Afternoon prep (TEST)</button></div>');
 app.setAttribute('aria-busy',String(busy))
}
let reportSession=null,reportPreparing=false,reportSharing=false;
const reportPanel=$('report-panel');
function reportMessage(msg){$('report-status').textContent=msg}
async function prepareReport(kind,trigger){
 if(busy||failed||reportPreparing||reportSession)return;
 if(app.querySelector('#carry-form input[aria-invalid=true]')){tell('Correct the invalid on-hand entry before preparing a report.',true);return}
 reportPreparing=true;
 try{
  // Blur commits any current field; input events already queue valid saves.
  document.activeElement?.blur();
  const isAf=prepMode==='afternoon',date=isAf?afDate():currentDate(),start=weeklyStart(),mode=weekPreference;
  trigger.disabled=true;
  await store.flush();
  if(failed||busy||mode!==weekPreference||isAf!==(prepMode==='afternoon')||view!==(kind==='daily'?'daily':'weekly')||
    (kind==='daily'?date!==(isAf?afDate():currentDate()):start!==weeklyStart()))throw Error('Selection changed. Try Print / PDF again.');
  const snapshot=store.data;
  const report=isAf?afternoonReport(afState,kind==='daily'?date:start,kind):kind==='daily'?dailyReport(snapshot,date):weeklyReport(snapshot,start);
  const bytes=reportPDF(report);
  const file=new File([bytes],report.filename,{type:'application/pdf'});
  reportSession={report,file,trigger};
  $('report-preview').innerHTML=reportSVG(report);
  $('report-page-rule').textContent='@page { size: letter '+(kind==='daily'?'portrait':'landscape')+'; margin: 0; }';
  reportPanel.dataset.orientation=kind==='daily'?'portrait':'landscape';
  $('report-download').hidden=true;
  $('report-heading').textContent=report.title;
  $('report-filename').textContent=report.filename;
  reportMessage('Print using your device’s printer dialog, or save/share the PDF.');
  reportPanel.hidden=false;
  document.body.classList.add('report-open');
  for(const child of document.body.children)if(child!==reportPanel&&child.tagName!=='SCRIPT')child.inert=true;
  $('report-close').focus();
 }catch(e){tell('Report unavailable: '+e.message,true)}finally{
  reportPreparing=false;if(trigger.isConnected)trigger.disabled=busy||failed;
 }
}
function closeReport(){
 if(!reportSession||reportSharing)return;
 const {trigger}=reportSession;reportSession=null;reportPanel.hidden=true;
 document.body.classList.remove('report-open');
 for(const child of document.body.children)if(child!==reportPanel&&child.tagName!=='SCRIPT')child.inert=false;
 $('report-preview').replaceChildren();$('report-page-rule').textContent='';
 if(trigger.isConnected)trigger.focus({preventScroll:true});
}
function printReport(){
 if(!reportSession||reportSharing)return;
 try{window.print()}catch(e){reportMessage('Printing unavailable: '+e.message+'. Save the PDF instead.')}
}
function downloadReport(file){
 const url=URL.createObjectURL(file),a=document.createElement('a');
 a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
 reportMessage('PDF download requested. Check Files or your downloads.');
}
async function saveReport(){
 if(!reportSession||reportSharing)return;
 const {file}=reportSession;
 // The PDF is generated before this gesture; call native share directly to retain activation.
 // Share only the File: iOS can save a separate text.txt when a title is also supplied.
 try{
  if(typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&navigator.canShare({files:[file]})){
   reportSharing=true;$('report-pdf').disabled=true;
   try{await navigator.share({files:[file]});reportMessage('PDF share sheet completed.')}
   catch(e){if(e.name==='AbortError')reportMessage('Sharing canceled. You can try again.');else{reportMessage('Sharing unavailable. Use Download PDF.');$('report-download').hidden=false}}
   finally{reportSharing=false;$('report-pdf').disabled=false}
  }else downloadReport(file);
 }catch(e){reportMessage('PDF unavailable: '+e.message);$('report-download').hidden=false}
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&reportSession){e.preventDefault();closeReport()}});
$('report-download').addEventListener('click',()=>{if(reportSession&&!reportSharing)try{downloadReport(reportSession.file)}catch(e){reportMessage(e.message)}});
let editSerial=0;
function refreshDaily(){
 if(view!=='daily'||!state.activeDate||!$('completion-count'))return;
 const d=state.days[state.activeDate],rows=rowsFor(d);
 for(const r of rows){
  document.querySelector('[data-prep="'+r.id+'"]').textContent=fmt(r.prep);
  document.querySelector('[data-done="'+r.id+'"]').checked=r.done;
 }
 $('completion-count').textContent=rows.filter(r=>r.done).length+' of '+rows.length+' items complete'+(d.completed?' · Completed and locked':'');
 $('finish').disabled=d.completed||rows.some(r=>!r.done)||busy||failed;
}
function saveFailure(e){
 failed=true;nav();app.querySelectorAll('input,button,select').forEach(el=>el.disabled=true);
 tell('Save blocked: '+e.message+'. Reload to review; no changes are silently discarded.',true);
}
function persistEdit(next,message){
 if(busy||failed)return;
 const serial=++editSerial;state=next;refreshDaily();tell('Saving…');
 store.save(next).then(()=>{
  if(!busy&&!failed&&serial===editSerial)tell(message);
  if(view==='settings'&&$('storage-revision'))$('storage-revision').textContent=store.revision;
 }).catch(saveFailure);
}
function editCarry(t){
 if(busy||failed||!state?.activeDate||t.disabled)return;
 const i=t.id.slice(6),old=state.days[state.activeDate].onHand[i],value=numInput(t.value);
 if(t.validity.badInput||!t.validity.valid){t.setAttribute('aria-invalid','true');tell('Enter a valid nonnegative on-hand amount.',true);return}
 t.removeAttribute('aria-invalid');
 if(value!==old)persistEdit(changeCarry(state,state.activeDate,i,value),'Carryover saved');
}
async function persist(next,message,snapshot=false){
 if(busy||failed)return;busy=true;nav();app.setAttribute('aria-busy','true');
 // A structural save will render on completion. Keep controls unavailable
 // during that brief transaction so a new edit cannot be lost to the render.
 app.querySelectorAll('input,button,select,textarea').forEach(el=>el.disabled=true);tell('Saving…');
 try{state=await store.save(next,snapshot);tell(message)}catch(e){if(e.message==='Backup already imported')tell(e.message,true);else saveFailure(e)}finally{busy=false;if(!failed)render()}
}
function guarded(fn){try{return fn()}catch(e){tell(e.message,true)}}
function navigate(v){if(busy||failed)return;view=v;preview=null;afPreview=null;afImportError='';render()}
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
async function readFile(input,kind){if(!input.files?.length)return;const file=input.files[0];try{if(file.size>4e6||!(kind==='sales'?/\.csv$/i:/\.(csv|xlsx)$/i).test(file.name))throw Error('Choose a supported report under 4 MB');const report=kind==='sales'?parseSales(await file.text()):/\.xlsx$/i.test(file.name)?legacyFromPreProduction(await parsePreProductionFile(file.name,await file.arrayBuffer())):await morningCSV(file);const selection=kind==='forecast'?forecastSelection(state,report):null;preview={kind,report,selected:new Set(selection?.mode==='extend'?selection.missing:[]),reopen:new Set()};tell('Report validated. Review dates before applying.');render()}catch(e){preview=null;render();tell(e.message,true)}}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled||!store)return;guarded(()=>{
 if(b.dataset.view||b.dataset.go)return navigate(b.dataset.view||b.dataset.go);
 if(b.id==='mode-afternoon'||b.id==='mode-morning')return switchPrepMode(b.id==='mode-afternoon'?'afternoon':'morning');
 if(b.id==='week-range-calendar'||b.id==='week-range-rolling')return changeWeekPreference(b.id.endsWith('calendar')?'calendar':'rolling');
 if(b.id==='calendar-prev'||b.id==='calendar-next'||b.id==='calendar-today')return setCalendarAnchor(b.id==='calendar-today'?null:nextDate(calendarStart(),b.id==='calendar-prev'?-7:7));
 if(b.dataset.calendarDate)return selectCalendarDate(b.dataset.calendarDate);
 if(b.id.startsWith('af-'))return afClick(b);
 if(b.dataset.zero){
  const t=$('carry-'+b.dataset.zero);
  if(!t||t.disabled)return;
  t.value='0';t.removeAttribute('aria-invalid');
  return editCarry(t);
 }
 if(b.dataset.date){const next=focusPeriod(state,periodStart(),b.dataset.date,true);return persist(next,'Date saved')}
 switch(b.id){
 case 'themeToggle':return persist(setTheme(state,document.documentElement.dataset.theme==='dark'?'light':'dark'),'Appearance saved');
 case 'completion-mode':{
  const enabled=b.getAttribute('aria-pressed')!=='true';
  b.setAttribute('aria-pressed',String(enabled));
  document.querySelectorAll('[data-done],[data-zero]').forEach(el=>el.tabIndex=enabled?0:-1);
  document.querySelectorAll('#carry-form input[type=number]:not(:disabled)').forEach(el=>el.tabIndex=enabled?-1:0);
  if(enabled)document.querySelector('[data-done]:not(:disabled)')?.focus();
  return;
 }
 case 'finish':return persist(finishDay(state,state.activeDate),'Day completed and saved',true);
 case 'reopen':if(confirm('Reopen this completed day? A historical snapshot will be retained.'))return persist(reopenDay(state,state.activeDate),'Day reopened',true);break;
 case 'select-all':preview.selected=new Set(Object.keys(preview.report.days));return render();
 case 'cancel-import':preview=null;tell('Import canceled. No data changed.');return render();
 case 'apply-import':{const p=preview,dates=[...p.selected],selection=p.kind==='sales'?null:forecastSelection(state,p.report);let next=p.kind==='sales'?applySales(state,p.report,dates):applyForecast(state,p.report,{mode:selection.mode,dates,reopen:[...p.reopen]});if(selection&&selection.mode!=='replace')next=resetPeriod(next);else if(selection&&next.days[localToday()])next=resetPeriod(next);preview=null;view='daily';return persist(next,'Selected dates saved',true)}
 case 'today-period':return showPeriod(localToday(),localToday(),true);
 case 'previous-period':return showPeriod(nextDate(periodStart(),-7));
 case 'next-period':return showPeriod(nextDate(periodStart(),7));
 case 'delete-report':{const start=$('manage-report').value,plan=deleteReportPlan(state,start);if(!confirm('Delete the saved report '+dateRange(start)+'? This removes '+plan.exclusive.length+' exclusive dates (including '+plan.completed.length+' completed dates), their prep, sales and history. '+plan.shared.length+' shared dates remain. A private backup will download and a recovery snapshot will be saved.'))return;const next=deleteReport(state,start);download(backupNames.beforeDelete,JSON.stringify(encodeBackup(state),null,2),'application/json');return persist(resetPeriod(next),'Selected report deleted',true)}
 case 'clear-prep':{if(!confirm('Clear ALL morning forecasts, prep entries, sales and history? Afternoon drafts stay separate. Appearance and the default beef buffer stay. A private backup will download and a recovery snapshot will be saved.'))return;const next=clearPrepData(state);download(backupNames.beforeClear,JSON.stringify(encodeBackup(state),null,2),'application/json');return persist(resetPeriod(next),'All prep data cleared',true)}
 case 'save-buffer':{const next=setBuffer(state,numInput($('buffer').value),$('buffer-current').checked&&currentDate()?[currentDate()]:[]);if(JSON.stringify(next)===JSON.stringify(state)){tell('Buffer saved');return}return persist(next,'Buffer saved',true)}
 case 'backup':return store.flush().then(()=>download(backupNames.morning,JSON.stringify(store.backup(),null,2),'application/json')).catch(saveFailure);
 case 'recover':return store.flush().then(()=>store.recovery()).then(v=>{if(!v)return tell('No recovery snapshot available',true);if(confirm('Restore the previous recovery snapshot?'))return persist(resetPeriod(v.data,false),'Recovery restored',true)}).catch(e=>tell(e.message,true));
 case 'week-build':weekMode='build';return render();
 case 'week-prep':weekMode='prep';return render();
 case 'csv':return download('prep-week-'+weeklyStart()+'-'+weekMode+'.csv',exportWeek(state,weekMode,weeklyStart()),'text/csv');
 case 'daily-print':return prepareReport('daily',b);
 case 'print':return prepareReport('weekly',b);
 case 'report-print':return printReport();
 case 'report-pdf':return saveReport();
 case 'report-close':return closeReport();
 case 'check-update':return checkUpdate();
 case 'verify-update':return stageVerification();
 case 'apply-update':return applyUpdate();
 }
 })});
document.addEventListener('change',e=>{const t=e.target;if(!store||busy||failed)return;guarded(()=>{
 if(t.id.startsWith('af-'))return afChange(t);
 if(t.id==='forecast-file'||t.id==='sales-file')return readFile(t,t.id==='sales-file'?'sales':'forecast');
 if(t.id==='restore-file')return (async()=>{try{const f=t.files[0];if(!f)return;if(!/\.json$/i.test(f.name)||f.size>10e6)throw Error('Choose a Prep JSON backup under 10 MB');const v=parseBackup(await f.text());if(JSON.stringify(v)===JSON.stringify(state))throw Error('Backup already imported');if(confirm('Replace current Prep data? A recovery snapshot will be saved.'))await persist(resetPeriod(v,false),'Backup restored',true)}catch(e){tell(e.message,true)}finally{t.value=''}})();
 if(t.id==='calendar-date'&&t.value)return setCalendarAnchor(t.value);
 if(t.id==='week-select'&&t.value){rollingStart=t.value;followingToday=false;return persist(focusPeriod(state,t.value),'Week saved')}
 if(t.id==='manage-report'){manageStart=t.value;return render()}
 if(t.id==='theme')return persist(setTheme(state,t.value),'Appearance saved');
 if(t.id.startsWith('carry-'))return editCarry(t);
 if(t.dataset.done)return persistEdit(setDone(state,state.activeDate,t.dataset.done,t.checked),'Completion saved');
 if(t.dataset.pick){t.checked?preview.selected.add(t.dataset.pick):preview.selected.delete(t.dataset.pick);return render()}
 if(t.dataset.reopen){t.checked?preview.reopen.add(t.dataset.reopen):preview.reopen.delete(t.dataset.reopen);return render()}
 })});
document.addEventListener('input',e=>{if(e.target.matches('#carry-form input[type=number]'))guarded(()=>editCarry(e.target))});
document.addEventListener('submit',e=>{if(e.target.id==='carry-form')e.preventDefault()});
// Separate passive viewport tracking from one-shot focus reveal. Scrolling and
// Safari toolbar resize notifications must never create a new reveal request.
const isCarry=t=>t?.matches?.('#carry-form input[type=number]:not(:disabled)');
const editableFields=()=>[...document.querySelectorAll('#carry-form input[type=number]:not(:disabled)')];
const isTextEntry=t=>t?.matches?.('input[type=number]:not(:disabled),input[type=text]:not(:disabled),textarea:not(:disabled)');
const vv=window.visualViewport;
const viewport=()=>({width:vv?.width??innerWidth,height:vv?.height??innerHeight,top:vv?.offsetTop??0,scale:vv?.scale??1});
let restHeight=viewport().height,restWidth=innerWidth,entryFrame=0,revealTimer=0;
let keyboardOpen=false,keyboardInset=null,pendingReveal=null,resizePending=false;
const root=document.documentElement;
function cancelReveal(){
 clearTimeout(revealTimer);revealTimer=0;pendingReveal=null;
}
function clearEntryGeometry(){
 cancelAnimationFrame(entryFrame);entryFrame=0;resizePending=false;cancelReveal();
 keyboardOpen=false;keyboardInset=null;
 document.body.classList.remove('keyboard-entry');
 $('entry-context').hidden=true;
 root.style.removeProperty('--entry-top');root.style.removeProperty('--keyboard-inset');
}
function setGeometryVar(name,value){
 const px=Math.round(Math.max(0,value))+'px';
 if(root.style.getPropertyValue(name)!==px)root.style.setProperty(name,px);
}
function keyboardGeometry(v,t){
 const editing=isTextEntry(t);
 if(Math.abs(innerWidth-restWidth)>40){
  restWidth=innerWidth;restHeight=Math.max(innerHeight,v.height);
  keyboardInset=null;cancelReveal();
 }
 if(!editing&&v.scale<=1.05)restHeight=Math.max(v.height,Math.min(innerHeight,restHeight));
 const reduction=Math.max(innerHeight-v.height,restHeight-v.height);
 // Hysteresis avoids flicker from small viewport changes while Safari pans.
 const open=!!(editing&&v.scale<=1.05&&innerWidth<=850&&reduction>=(keyboardOpen?70:120));
 if(keyboardOpen!==open){
  keyboardOpen=open;keyboardInset=null;
  document.body.classList.toggle('keyboard-entry',open);
  if(!open)cancelReveal();
 }
 const context=$('entry-context'),show=open&&isCarry(t);
 if(context.hidden===show)context.hidden=!show;
 if(!open){
  root.style.removeProperty('--entry-top');root.style.removeProperty('--keyboard-inset');return;
 }
 // Reserve keyboard clearance once for the session. When the layout itself
 // does not resize (iOS), allow room for the rest of the opening animation
 // without changing document height again during manual scrolling.
 if(keyboardInset===null){
  const inset=Math.max(0,Math.round(innerHeight-v.height));
  keyboardInset=inset>=70?Math.max(inset,Math.ceil(innerHeight*.6)):0;
 }
 setGeometryVar('--keyboard-inset',keyboardInset);
 if(!show)return;
 setGeometryVar('--entry-top',v.top);
 const fields=editableFields(),index=fields.indexOf(t),next=fields[index+1];
 const currentName=t.closest('.item').querySelector('h3').textContent;
 const nextName=next?.closest('.item').querySelector('h3').textContent??'End of prep entries';
 if($('entry-current').textContent!==currentName)$('entry-current').textContent=currentName;
 if($('entry-next').textContent!==nextName)$('entry-next').textContent=nextName;
}
function revealFocused(){
 const request=pendingReveal;
 if(!request)return;
 // Consume before scrolling: subsequent native viewport/scroll events are passive.
 cancelReveal();
 const t=document.activeElement,v=viewport();
 if(t!==request.target||!keyboardOpen||v.scale>1.05||!isCarry(t))return;
 const context=$('entry-context'),top=v.top+context.getBoundingClientRect().height+8,bottom=v.top+v.height-12;
 const card=t.closest('.item'),head=card.querySelector('h3').getBoundingClientRect(),input=t.getBoundingClientRect(),cardRect=card.getBoundingClientRect();
 if(bottom<=top)return;
 const fields=editableFields(),next=fields[fields.indexOf(t)+1],nextHead=next?.closest('.item').querySelector('h3').getBoundingClientRect();
 let start=head.top,end=input.bottom;
 if(cardRect.bottom-start<=bottom-top)end=Math.max(end,cardRect.bottom);
 if(nextHead&&Math.max(end,nextHead.bottom)-start<=bottom-top)end=Math.max(end,nextHead.bottom);
 if(end-start>bottom-top){start=input.top;end=input.bottom}
 const delta=start<top?start-top:end>bottom?Math.min(end-bottom,start-top):0;
 if(Math.abs(delta)>2)window.scrollBy(0,delta);
}
function scheduleEntry(resized=false){
 resizePending ||= resized;
 if(entryFrame)return;
 entryFrame=requestAnimationFrame(()=>{
  entryFrame=0;const resize=resizePending;resizePending=false;
  const t=document.activeElement;
  keyboardGeometry(viewport(),t);
  const request=pendingReveal;
  if(!request||request.target!==t||!keyboardOpen||!isCarry(t))return;
  if(!request.opening){revealFocused();return}
  // Only initial opening gets a short, bounded debounce for the keyboard animation.
  // A touch/pointer/wheel event cancels this timer, even before opening has settled.
  const remaining=Math.max(0,request.deadline-performance.now());
  if(!revealTimer||resize){
   clearTimeout(revealTimer);
   revealTimer=setTimeout(revealFocused,Math.min(140,remaining));
  }
 });
}
function requestFocusReveal(t){
 cancelReveal();
 // Focus may follow keyboard dismissal and a full viewport resize before the
 // queued animation frame runs. Capture that larger resting geometry now;
 // never replace it with a smaller, still-opening visual viewport.
 const v=viewport();
 if(!keyboardOpen&&v.scale<=1.05&&Math.abs(innerWidth-restWidth)<=40){
  restHeight=Math.max(restHeight,v.height,innerHeight);
 }
 if(isCarry(t))pendingReveal={target:t,opening:!keyboardOpen,deadline:performance.now()+700};
 scheduleEntry();
}
// Resize and visual scrolling can observe geometry and finish an existing opening
// request, but cannot arm one. Touch scrolling is never prevented.
window.addEventListener('resize',()=>scheduleEntry(true),{passive:true});
vv?.addEventListener('resize',()=>scheduleEntry(true),{passive:true});
vv?.addEventListener('scroll',()=>scheduleEntry(),{passive:true});
for(const type of ['touchstart','touchmove','pointerdown','wheel']){
 document.addEventListener(type,cancelReveal,{capture:true,passive:true});
}
document.addEventListener('focusin',e=>{
 if(isTextEntry(e.target))requestFocusReveal(e.target);
 if(!isCarry(e.target))return;
 const b=$('completion-mode');
 if(b?.getAttribute('aria-pressed')==='true'){b.setAttribute('aria-pressed','false');document.querySelectorAll('[data-done],[data-zero]').forEach(el=>el.tabIndex=-1);editableFields().forEach(el=>el.tabIndex=0)}
});
document.addEventListener('focusout',e=>{
 if(isTextEntry(e.target)){cancelReveal();scheduleEntry()}
 const t=e.target;
 if(!t.matches('#carry-form input[type=number][aria-invalid=true]')||!state?.activeDate)return;
 t.value=state.days[state.activeDate].onHand[t.id.slice(6)]??'';t.removeAttribute('aria-invalid');
});
// Preserve mouse click focus for the zero shortcut, without blocking touch drag
// starting over that control. A mobile tap retains its normal native semantics.
document.addEventListener('mousedown',e=>{
 if(e.target.closest('[data-zero]')&&isCarry(document.activeElement))e.preventDefault();
});
document.addEventListener('keydown',e=>{
 const t=e.target;
 if(!t.matches('#carry-form input[type=number]:not(:disabled)')||e.key!=='Enter'||e.isComposing)return;
 e.preventDefault();
 const fields=[...document.querySelectorAll('#carry-form input[type=number]:not(:disabled)')],next=fields[fields.indexOf(t)+(e.shiftKey?-1:1)];
 if(next)next.focus();else if(!e.shiftKey)t.blur();
});
function showWaiting(){const ready=!!(navigator.serviceWorker.controller&&registration?.active&&registration.waiting);$('update').hidden=!ready;return ready}
async function awaitInstallation(){const worker=registration?.installing;if(!worker)return;await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{worker.removeEventListener('statechange',check);reject(Error('Update installation timed out'))},15000);function check(){if(['installed','activated','redundant'].includes(worker.state)){clearTimeout(timer);worker.removeEventListener('statechange',check);worker.state==='redundant'?reject(Error('Update installation failed')):resolve()}}worker.addEventListener('statechange',check);check()})}
async function checkUpdate(){try{if(!registration)throw Error('Offline worker is not ready');await registration.update();await awaitInstallation();if(showWaiting())tell('New TEST update ready');else tell('No pending update')}catch(e){showWaiting();tell('Update check unavailable: '+e.message,true)}}
async function applyUpdate(){try{if(busy)throw Error('Wait for the current save or import');await store.flush();if(!showWaiting())throw Error('No update waiting');if(!confirm('Install the new TEST build? Saved Prep data will be preserved.'))return;registration.waiting.postMessage({type:'ACTIVATE'});tell('Installing update…')}catch(e){tell(e.message,true)}}
async function stageVerification(){try{if(busy)throw Error('Wait for the current save or import');await store.flush();if(!registration?.active||!navigator.serviceWorker.controller)throw Error('Offline worker is not ready');if(registration.waiting||registration.installing)throw Error('An update is already pending');const current=new URL(registration.active.scriptURL).pathname,script=current.endsWith('/sw-verify.js')?'./sw.js':'./sw-verify.js';registration=await navigator.serviceWorker.register(script,{scope:'./',updateViaCache:'none'});observeRegistration();await awaitInstallation();if(showWaiting())tell('TEST verification update ready');else throw Error('Verification update did not become ready')}catch(e){tell(e.message,true)}}
function observeRegistration(){registration.addEventListener('updatefound',()=>registration.installing?.addEventListener('statechange',showWaiting));registration.installing?.addEventListener('statechange',showWaiting);showWaiting()}
async function setupWorker(){if(!('serviceWorker'in navigator))return;try{
 const existing=await navigator.serviceWorker.getRegistration('./'),script=existing?.active?.scriptURL?.endsWith('/sw-verify.js')?'./sw-verify.js':'./sw.js';
 registration=await navigator.serviceWorker.register(script,{scope:'./',updateViaCache:'none'});
 observeRegistration();
 let controlled=!!navigator.serviceWorker.controller;navigator.serviceWorker.addEventListener('controllerchange',()=>{showWaiting();if(controlled)location.reload();controlled=true});
 await navigator.serviceWorker.ready;onlineReady=true;showWaiting();
 // Update diagnostics in place; service-worker readiness is not a reason
 // to discard a user's unsaved Settings field or rebuild focused controls.
 if($('offline-ready'))$('offline-ready').textContent='Ready';
 if($('cache-generation'))$('cache-generation').textContent=registration?.active?.scriptURL?.endsWith('/sw-verify.js')?'Verification':'Normal';
 if(navigator.onLine)registration.update().catch(()=>{});
 setInterval(()=>{if(navigator.onLine)registration.update().catch(()=>{})},60000);
 }catch(e){tell('Offline setup failed: '+e.message,true)}}
window.addEventListener('online',()=>{network();registration?.update().catch(()=>{})});window.addEventListener('offline',network);
 // Retain the MediaQueryList for reliable change delivery. Some WebKit contexts
 // miss change notifications during appearance transitions or while suspended.
 // Reconcile when returning foreground, and only poll visible System-mode pages.
function reconcileSystemAppearance(){
 if(state?.theme==='system'&&document.documentElement.dataset.theme!==systemAppearance())theme();
}
appearanceQuery.addEventListener('change',reconcileSystemAppearance);
window.addEventListener('focus',reconcileSystemAppearance);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)reconcileSystemAppearance()});
function reconcileCalendar(){
 if(document.hidden||!state||busy||failed||store?.pending||isTextEntry(document.activeElement)||!['daily','weekly'].includes(view))return;
 if(isCalendarWeek()){
  const today=calendarToday();
  if(lastCalendarToday!==today&&!reportSession&&!reportPreparing){const previous=lastCalendarToday;lastCalendarToday=today;if(previous!==null&&calendarAnchors[calendarContext()]===null)render()}
  return;
 }
 if(prepMode==='afternoon')return;
 const today=localToday();if(today===calendarDay)return;calendarDay=today;
 if(followingToday)showPeriod(today,today,true);
}
setInterval(()=>{if(!document.hidden){reconcileSystemAppearance();reconcileCalendar()}},1000);
window.addEventListener('beforeunload',e=>{if(store?.pending||busy||failed){e.preventDefault();e.returnValue=''}});
// Independently persisted TEST afternoon drafts. Morning state and backup remain schema 1.
let prepMode='morning',afStore=null,afState=null,afPreview=null,afWeekMode='build',afWorkspace='store',afImportError='';
try{if(localStorage.getItem('fg-prep-test-af-workspace')==='demo')afWorkspace='demo'}catch{}
async function switchAfWorkspace(workspace){
 if(busy||failed||reportSession||prepMode!=='afternoon'||workspace===afWorkspace)return;
 busy=true;nav();try{
  const next=await openAfternoonStorage(workspace);
  afStore?.close();afStore=next;afState=next.data;afWorkspace=workspace;
  afPreview=null;afImportError='';afWeekMode='build';
  try{localStorage.setItem('fg-prep-test-af-workspace',workspace)}catch{}
  tell(workspace==='demo'?'Synthetic testing workspace opened':'Store draft workspace opened');
 }catch(e){tell(e.message,true)}finally{busy=false;render()}
}
async function morningCSV(file){const text=await file.text();try{return parseForecast(text)}catch(e){if(!text.includes('Action Daypart'))throw e;return legacyFromPreProduction(await parsePreProductionFile(file.name,new TextEncoder().encode(text)))}}
async function switchPrepMode(mode){
 if(busy||failed||reportSession||mode===prepMode)return;
 busy=true;nav();try{await store.flush();
  if(mode==='afternoon'){afStore??=await openAfternoonStorage(afWorkspace);afState=afStore.data;}
  if(mode==='morning'){afStore?.close();afStore=null;afState=null;}
  prepMode=mode;afPreview=null;afImportError='';preview=null;view='daily';
  try{localStorage.setItem('fg-prep-test-mode',mode)}catch{}
  tell(mode==='afternoon'?'Afternoon TEST draft mode - mapping not certified':'Morning prep mode');
 }catch(e){tell(e.message,true)}finally{busy=false;render()}
}
async function persistAf(next,message,recovery=false){
 if(busy||failed)return;busy=true;nav();app.querySelectorAll('input,button,select,textarea').forEach(el=>el.disabled=true);tell('Saving draft…');
 try{afState=await afStore.save(next,recovery);tell(message)}catch(e){tell(e.message,true)}finally{busy=false;render()}
}
const afDisabled=()=>busy||failed?' disabled':'';
const afDate=()=>afState.selected??afternoonBusinessDate(),afStart=()=>afState.period??afDate();
const afAutoDate=start=>weekDates(start).find(d=>!inferredAfClosed(afState,d))??start;
const afBanner=()=>'<section class="af-banner"><div class="actions"><button id="mode-morning">Switch to morning prep</button><button id="af-workspace-switch">'+(afWorkspace==='demo'?'Switch to store drafts':'Open synthetic testing workspace')+'</button></div><strong>AFTERNOON TEST DRAFT — not certified</strong><p id="af-workspace-name"><b>'+(afWorkspace==='demo'?'SYNTHETIC TESTING WORKSPACE — separate practice data':'STORE DRAFT WORKSPACE — actual store reports only')+'</b></p><p>4 PM to 4 PM candidate: current-date Lunch action + next-date Morning action. Bacon stays same-date morning. Drafts must not be used for employee prep instructions.</p></section>';
function afPicker(){const d=afDate(),start=afStart(),dates=weekDates(start);
 return '<label for="af-date">Prep date</label><input id="af-date" type="date" min="2000-01-01" max="2100-12-31" value="'+d+'"><div class="controls rolling-controls"><button id="af-prev">‹ Earlier</button><button id="af-today">Today</button><button id="af-next">Later ›</button></div><p>'+dateRange(start)+'</p><div class="day-select" aria-label="Afternoon draft dates">'+dates.map(x=>{let q=afternoonDemand(afState,x);return '<button id="af-select-'+x+'" aria-pressed="'+(x===d)+'">'+dateLabel(x).split(',')[0]+'<br>'+x.slice(5)+(q.noBusiness?'<br><span class="closed-label">CLOSED</span>':q.ready?' ✓':' —')+'</button>'}).join('')+'</div>'}
function afIssue(q){return q.issues.length?'<p class="warning">'+q.issues.map(esc).join(' · ')+'</p>':''}
function afDaily(){
 const d=afDate(),q=afternoonDemand(afState,d),rows=afternoonRows(afState,d),has=rows.some(r=>r.prep!==null);
 if(q.noBusiness)return '<section><h2>Afternoon daily draft</h2>'+afPicker()+'<h3>'+dateLabel(d)+'</h3><p class="warning">CLOSED — no prep required. No afternoon shift scheduled.</p><button id="af-daily-report">Draft Print / PDF</button></section>';
 return '<section><h2>Afternoon daily draft</h2>'+afPicker()+'<h3>'+dateLabel(d)+' 4 PM to '+dateLabel(q.tomorrow)+' 4 PM</h3><p>'+ (q.ready?'Afternoon source coverage complete (uncertified)':'Afternoon incomplete or not scheduled')+' · Bacon '+(q.baconReady?'available':'unavailable')+'</p>'+afIssue(q)+'<p>Draft buffers: beef '+fmt(afState.beefBuffer)+' cases; potatoes '+fmt(afState.potatoBuffer)+' bags. Blank draft on hand = 0.</p><div class="actions"><button id="af-daily-report"'+(!has?' disabled':'')+'>Draft Print / PDF</button><button id="af-snapshot"'+(!has?' disabled':'')+'>Save draft snapshot</button></div><details><summary>Production action quantities and source dates</summary><div class="scrolltable"><table><thead><tr><th>Product</th><th>Lunch '+d+'</th><th>Morning '+q.tomorrow+'</th><th>Combined</th><th>Source unit</th></tr></thead><tbody>'+PRODUCTS.filter(p=>p.id!=='P00001').map(p=>'<tr><th>'+esc(p.name)+'</th><td>'+esc(q.parts.dinner?.[p.id]??'—')+'</td><td>'+esc(q.parts.opening?.[p.id]??'—')+'</td><td>'+esc(q.quantities[p.id]??'—')+'</td><td>'+esc(p.unit)+'</td></tr>').join('')+'</tbody></table></div><p>Bacon '+d+': '+esc(q.quantities.P00001??'—')+' pounds (same-day total).</p>'+[d,q.tomorrow].map(x=>'<p>'+x+': '+(afState.dates[x]?.split?esc(afState.dates[x].split.stamp+' · '+afState.dates[x].split.source):'No split forecast')+(afState.dates[x]?.summary?' · Summary '+esc(afState.dates[x].summary.stamp):'')+'</p>').join('')+'</details></section><div class="items">'+rows.map(r=>'<article class="item" data-af-item="'+r.id+'"><header><h3>'+esc(r.name)+'</h3><small>'+esc(r.unit)+'</small></header><div class="numbers"><label>Build to<strong data-af-build="'+r.id+'">'+fmt(r.build)+'</strong></label><label>Draft on hand<input id="af-carry-'+r.id+'" type="number" min="0" max="100000000" step="any" inputmode="decimal" aria-label="'+esc(r.name)+' draft on hand" value="'+(r.onHand??'')+'"'+(r.fixed||r.build===null?' disabled':'')+'></label><label class="prep">Draft prep<strong data-af-prep="'+r.id+'">'+fmt(r.prep)+'</strong></label></div></article>').join('')+'</div>';
}
function afWeek(){
 const start=weeklyStart(),dates=weekDates(start),qs=dates.map(d=>afternoonDemand(afState,d)),rows=afternoonWeek(afState,start,afWeekMode);
 return '<section><h2>Afternoon weekly draft</h2>'+weekToggle()+(isCalendarWeek()?calendarPicker():afPicker())+'<p id="af-coverage">'+qs.filter(q=>q.ready).length+' of 7 complete afternoon windows · '+qs.filter(q=>q.baconReady).length+' same-date bacon totals. A full week needs eight source dates.</p><div class="controls"><button id="af-build" aria-pressed="'+(afWeekMode==='build')+'">Build to</button><button id="af-required" aria-pressed="'+(afWeekMode==='prep')+'">Draft prep</button></div><div class="scrolltable"><table><thead><tr><th>Item</th>'+dates.map(d=>'<th>'+d.slice(5)+(inferredAfClosed(afState,d)?'<br><span class="closed-label">CLOSED</span>':'')+'</th>').join('')+'<th>Total</th></tr></thead><tbody>'+rows.map(r=>'<tr><th>'+esc(r.name)+' <small>'+esc(r.unit)+'</small></th>'+r.values.map(v=>'<td>'+fmt(v)+'</td>').join('')+'<td>'+fmt(r.total)+'</td></tr>').join('')+'</tbody></table></div><p>— = missing or blocked; no assumed zero. Weekly PDF always uses build-to quantities.</p><div class="actions"><button id="af-week-report"'+(!rows.some(r=>r.values.some(v=>v!==null))?' disabled':'')+'>Draft Print / PDF</button><button id="af-csv"'+(!rows.some(r=>r.values.some(v=>v!==null))?' disabled':'')+'>Export TEST draft CSV</button></div></section>';
}
function afImport(){
 let out='<section><h2>Afternoon report import</h2><p>Use the unsummarized 7-Day Pre-Production Summary. Select one or multiple XLSX or CSV exports. Files are parsed on-device; only use synthetic/non-operational data in TEST. Summarized reports can supply same-date bacon, not a fabricated action split.</p><label for="af-files">CrunchTime reports</label><input id="af-files" type="file" multiple accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" aria-describedby="af-import-error" aria-invalid="'+(afImportError?'true':'false')+'"><p id="af-import-error" class="warning af-import-error" role="alert"'+(afImportError?'':' hidden')+'>'+esc(afImportError)+'</p>'+(afWorkspace==='demo'?'<div class="actions"><button id="af-demo-a">Download synthetic report A</button><button id="af-demo-b">Download overlapping sample B</button></div>':'<p>For reports A, B and C, open the synthetic testing workspace above.</p>')+'<p>Saved source dates: '+Object.keys(afState.dates).length+'</p></section>';
 if(afPreview){
  const {counts,issues,changes,next}=afPreview;
  out+='<section id="af-preview"><h3>Review import</h3><p id="af-counts">'+counts.added+' new · '+counts.identical+' identical · '+counts.revised+' revised · '+counts.older+' older skipped · '+counts.conflicts+' conflicts (date snapshots)</p><p>Identical quantities are never added twice. A revised complete date snapshot replaces the older one only after approval.</p>'+issues.map(x=>'<p class="warning">'+esc(x)+'</p>').join('')+'<div class="scrolltable"><table><thead><tr><th>Source date</th><th>Type</th><th>Previous generation</th><th>New generation</th></tr></thead><tbody>'+changes.map(c=>'<tr><td>'+c.date+'</td><td>'+c.kind+(c.after.values.closed?' · CLOSED':'')+'</td><td>'+esc(c.before?.stamp??'New')+'</td><td>'+esc(c.after.stamp)+'</td></tr>').join('')+'</tbody></table></div><p>Revisions affect the corresponding morning bacon date and dependent afternoon draft windows. Existing draft snapshots and manually entered on-hand values are preserved.</p><div class="actions"><button id="af-apply"'+(!next||!changes.length?' disabled':'')+'>Apply reviewed import</button><button id="af-cancel">Cancel</button></div></section>';
 }
 return out;
}
function afSettings(){
 const d=afDate(),sc=afState.schedule[d];
 return '<section><h2>Afternoon draft settings</h2><p>Mapping: '+AFTERNOON_MAPPING.version+' · NOT CERTIFIED. No settings or backup can activate operational use.</p><label for="af-beef">Beef buffer (cases)</label><input type="number" id="af-beef" min="0" max="100" step="any" value="'+afState.beefBuffer+'"><label for="af-potato">Potato buffer (50 lb bags)</label><input type="number" id="af-potato" min="0" max="100" step="any" value="'+afState.potatoBuffer+'"><button id="af-buffers">Save draft buffers</button><h3>Verified schedule for '+d+'</h3>'+afPicker()+'<label for="af-schedule">Schedule status</label><select id="af-schedule">'+[['normal','Normal or unverified'],['closed','Confirmed fully closed'],['early-before4','Confirmed close at or before 4 PM'],['shortened','Confirmed modified hours (nonempty windows)']].map(([v,n])=>'<option value="'+v+'" '+((sc?.kind??'normal')===v?'selected':'')+'>'+n+'</option>').join('')+'</select><label for="af-note">Verified schedule / source note</label><input id="af-note" type="text" maxlength="200" value="'+esc(sc?.note??'')+'"><button id="af-save-schedule">Save verified schedule</button><p>Closures never invent demand or carry production across a closed shift; conflicting forecasts are blocked. First transition requires an approved manager plan for opening coverage and usable carryover.</p></section><section><h2>Afternoon backup &amp; recovery</h2><p>Backups and recovery belong to this workspace only. Morning prep and the other afternoon workspace stay separate.</p><div class="actions"><button id="af-backup">'+(afWorkspace==='demo'?'Export synthetic draft backup':'Export afternoon draft backup')+'</button><button id="af-recover">Restore last recovery snapshot</button></div><label for="af-restore">Restore afternoon draft JSON</label><input id="af-restore" type="file" accept=".json,application/json"></section>'+settings();
}
function afHistory(){return '<section><h2>Afternoon draft history</h2><p>Snapshots are not completed production instructions.</p>'+afState.snapshots.slice().reverse().map(x=>'<details><summary>'+x.date+' · TEST draft snapshot</summary><p>'+esc(x.at)+'</p><div class="scrolltable"><table><tbody>'+x.report.rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details>').join('')+'<h3>Import audit</h3>'+afState.audit.slice().reverse().map(x=>'<details><summary>'+esc(x.at)+' · '+x.changes.length+' date revisions</summary>'+x.reports.map(r=>'<p>'+esc(r.source)+' · '+esc(r.stamp)+' · '+r.kind+'</p>').join('')+'</details>').join('')+'</section>'}
function afternoonView(){return afBanner()+({daily:afDaily,weekly:afWeek,import:afImport,history:afHistory,settings:afSettings}[view])()}
async function afReadFiles(t){
 if(!t.files?.length)return;busy=true;nav();afPreview=null;afImportError='';
 try{const files=[...t.files];if(files.length>20)throw Error('Select up to 20 reports');const reports=[];for(const f of files){if(f.size>4e6)throw Error('Report exceeds 4 MB');reports.push(await parsePreProductionFile(f.name,await f.arrayBuffer()))}
 const review=reviewAfternoonWorkspaceImport(afWorkspace,afState,reports,state.store);
 afPreview=review;tell('Review forecast snapshots before applying.');
 }catch(e){afImportError=e.message;tell(e.message,true)}finally{busy=false;render();if(afImportError)$('af-import-error')?.scrollIntoView({block:'nearest'})}
}
async function afChange(t){
 try{
 if(t.id==='af-files')return afReadFiles(t);
 if(t.id==='af-date'&&t.value)return persistAf(setAfternoonDate(afState,t.value),'Draft date saved');
 if(t.id.startsWith('af-carry-')){if(!t.validity.valid)throw Error('Enter a valid on-hand amount');return persistAf(setAfternoonCarry(afState,afDate(),t.id.slice(9),numInput(t.value)),'Draft carryover saved')}
 if(t.id==='af-restore'){const f=t.files?.[0];if(!f)return;if(f.size>10e6||!/\.json$/i.test(f.name))throw Error('Choose an afternoon JSON backup under 10 MB');const next=restoreAfternoonWorkspaceBackup(afWorkspace,JSON.parse(await f.text()),afState.store,state.store);if(confirm('Replace this afternoon workspace only? A recovery snapshot is retained.'))return persistAf(next,'Afternoon draft backup restored',true)}
 }catch(e){tell(e.message,true)}
}
async function afClick(b){
 try{
 if(prepMode!=='afternoon'||busy||failed)return;
 const id=b.id,d=afDate(),start=afStart();
 if(id==='af-workspace-switch')return switchAfWorkspace(afWorkspace==='demo'?'store':'demo');
 if(id.startsWith('af-select-'))return persistAf(setAfternoonDate(afState,id.slice(10),start),'Draft date saved');
 if(id==='af-prev'||id==='af-next'||id==='af-today'){const date=id==='af-today'?afternoonBusinessDate():nextDate(start,id==='af-prev'?-7:7);return persistAf(setAfternoonDate(afState,afAutoDate(date),date),'Draft date saved')}
 if((id==='af-demo-a'||id==='af-demo-b')&&afWorkspace==='demo')return download('SYNTHETIC-afternoon-'+id.at(-1)+'.csv',afternoonDemoCSV(id.endsWith('a')?0:1),'text/csv');
 if(id==='af-cancel'){afPreview=null;afImportError='';render();return tell('Import canceled. No data changed.')}
 if(id==='af-apply'){if(!afPreview?.next||!afPreview.changes.length)throw Error('Resolve import conflicts first');const next=afPreview.next;afPreview=null;view='daily';return persistAf(next,'Reviewed forecast imported',true)}
 if(id==='af-build'||id==='af-required'){afWeekMode=id==='af-build'?'build':'prep';return render()}
 if(id==='af-daily-report'||id==='af-week-report')return prepareReport(id==='af-daily-report'?'daily':'weekly',b);
 if(id==='af-snapshot')return persistAf(saveAfternoonSnapshot(afState,d),'TEST draft snapshot saved',true);
 if(id==='af-buffers')return persistAf(setAfternoonBuffer(afState,numInput($('af-beef').value),numInput($('af-potato').value)),'Draft buffers saved',true);
 if(id==='af-save-schedule'){if($('af-schedule').value!=='normal'&&!confirm('Confirm this schedule is verified for the selected business date. Nonzero source conflicts will be blocked.'))return;return persistAf(setAfternoonSchedule(afState,d,$('af-schedule').value,$('af-note').value),'Draft schedule saved',true)}
 if(id==='af-backup')return download(afWorkspace==='demo'?backupNames.synthetic:backupNames.afternoon,JSON.stringify(afternoonWorkspaceBackup(afWorkspace,afState)),'application/json');
 if(id==='af-recover'){const next=await afStore.recovery();if(!next)return tell('No afternoon recovery snapshot',true);assertAfternoonWorkspaceStore(afWorkspace,next.store,state.store);if(afState.store&&next.store&&afState.store!==next.store)throw Error('Recovery store mismatch');if(confirm('Restore the last afternoon recovery snapshot?'))return persistAf(next,'Afternoon recovery restored',true)}
 if(id==='af-csv'){const start=weeklyStart(),r=afternoonWeek(afState,start,afWeekMode),lines=[[afWorkspace==='demo'?'UNCERTIFIED SYNTHETIC TEST DRAFT - NOT FOR OPERATIONAL PREP':'UNCERTIFIED TEST DRAFT - NOT FOR OPERATIONAL PREP','Unit',...weekDates(start).map(d=>d+(inferredAfClosed(afState,d)?' CLOSED':'')),'Total'],...r.map(x=>[x.name,x.unit,...x.values.map(y=>y??''),x.total??''])];return download('TEST-DRAFT-afternoon-'+start+'.csv',lines.map(x=>x.map(y=>'"'+String(y).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n','text/csv')}
 }catch(e){tell(e.message,true)}
}
try{store=await openStorage();state=resetPeriod(store.data);
 let prior=null,existing=store.revision>0||state.store!==null;
 try{prior=localStorage.getItem(WEEK_PREF);existing=existing||localStorage.getItem('fg-prep-test-mode')!==null||localStorage.getItem('fg-prep-test-af-workspace')!==null}catch{}
 rememberWeekPreference(resolveWeekPreference(prior,existing));try{if(localStorage.getItem('fg-prep-test-mode')==='afternoon'){afStore=await openAfternoonStorage(afWorkspace);afState=afStore.data;prepMode='afternoon'}}catch{prepMode='morning'};try{const r=await fetch('./version.json',{cache:'no-store'});if(r.ok)build=await r.json()}catch{};network();render();tell('Saved locally');setupWorker()}catch(e){failed=true;tell('Storage unavailable: '+e.message,true);app.textContent='Your data has not been reset. Close other Prep windows, or recover from a private backup.'}

