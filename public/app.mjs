import descriptor from './module.mjs';
import {PRODUCTS,ITEMS,weekDates,rowsFor,selectDay,changeCarry,setDone,finishDay,reopenDay,setBuffer,setTheme,applyForecast,applySales,weekly,exportWeek} from './calculator.mjs';
import {parseForecast,parseSales} from './import.mjs';
import {parseBackup,encodeBackup} from './backup.mjs';
import {openStorage,DB_NAME} from './storage.mjs';
const app=document.querySelector('#app'),status=document.querySelector('#status');
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const fmt=n=>n===null?'—':Number(n.toFixed(4)).toLocaleString('en-US',{maximumFractionDigits:4});
const money=n=>n===undefined?'Not imported':n.toLocaleString('en-US',{style:'currency',currency:'USD'});
const dateLabel=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'});
const numInput=v=>v===''?null:Number(v);
let store,state,view='daily',preview=null,busy=false,failed=false,registration=null,build={version:'1.0.0',sha:'development',revision:2},onlineReady=false;
function tell(message,error=false){status.textContent=message;status.classList.toggle('error',error)}
function theme(){document.documentElement.dataset.theme=state.theme==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):state.theme}
function network(){$('network').textContent=navigator.onLine?'Online':'Offline'}
function disabled(){return busy||failed?' disabled':''}
function nav(){document.querySelectorAll('nav button').forEach(b=>{b.setAttribute('aria-current',b.dataset.view===view?'page':'false');b.disabled=busy||failed})}
function dayPicker(){return state.activeWeek?'<div class="controls"><label for="week-select">Week</label><select id="week-select"'+disabled()+'>'+state.weeks.map(w=>'<option value="'+w+'" '+(w===state.activeWeek?'selected':'')+'>'+dateLabel(w)+' – '+dateLabel(weekDates(w)[6])+'</option>').join('')+'</select></div><div class="day-select" aria-label="Days">'+weekDates(state.activeWeek).map(d=>'<button data-date="'+d+'" aria-pressed="'+(d===state.activeDate)+'"'+disabled()+'>'+dateLabel(d).split(',')[0]+'<br>'+d.slice(5)+(state.days[d].completed?' ✓':'')+'</button>').join('')+'</div>':''}
function daily(){
 if(!state.activeDate)return '<section><h2>Daily prep</h2><p>Import a seven-day CrunchTime Pre-Production Summary to get started.</p><button class="primary" data-go="import">Import forecast</button></section>';
 const date=state.activeDate,d=state.days[date],rows=rowsFor(d);
 return '<section><h2>Daily prep</h2>'+dayPicker()+'<h3>'+dateLabel(date)+'</h3><p class="muted">Sales forecast: '+money(state.sales[date])+' · Beef buffer: '+fmt(d.buffer)+' cases</p><p>'+rows.filter(r=>r.done).length+' of '+rows.length+' items complete'+(d.completed?' · Completed and locked':'')+'</p></section><div class="items">'+rows.map(r=>'<article class="item" data-item="'+r.id+'"><header><h3>'+r.name+'</h3><small>'+r.unit+'</small></header><div class="numbers"><label>Build to<strong data-build="'+r.id+'">'+fmt(r.build)+'</strong></label><label for="carry-'+r.id+'">On hand<input id="carry-'+r.id+'" aria-label="'+r.name+' on hand" type="number" min="0" max="100000000" step="any" inputmode="decimal" placeholder="Confirm" value="'+(r.onHand??'')+'"'+(d.completed||r.fixed||busy||failed?' disabled':'')+'></label><label class="prep">Prep<strong data-prep="'+r.id+'">'+fmt(r.prep)+'</strong></label></div><label class="done"><input type="checkbox" data-done="'+r.id+'" aria-label="'+r.name+' complete" '+(r.done?'checked':'')+(d.completed||r.prep===null||busy||failed?' disabled':'')+'>Complete'+(r.fixed?' · '+(r.id==='wraps'?'Fixed 2 heads / 1 pan':'Zero carryover'):'')+'</label></article>').join('')+'</div><div class="actions"><button id="finish" class="primary"'+(d.completed||rows.some(r=>!r.done||r.prep===null)||busy||failed?' disabled':'')+'>Complete day</button>'+(d.completed?'<button id="reopen"'+disabled()+'>Reopen completed day</button>':'')+'</div>';
}
function week(){
 if(!state.activeWeek)return '<section><h2>Weekly prep</h2><p>No forecast imported.</p><button data-go="import">Import forecast</button></section>';
 const dates=weekDates(state.activeWeek);
 return '<section><h2>Weekly prep</h2>'+dayPicker()+'<p>Prep totals reflect confirmed carryover only. A dash means an amount is not yet confirmed.</p><div class="scrolltable"><table><thead><tr><th>Item</th>'+dates.map(d=>'<th>'+dateLabel(d).split(',')[0]+'<br>'+d.slice(5)+'</th>').join('')+'<th>Total</th></tr></thead><tbody>'+weekly(state).map(r=>'<tr><th>'+r.name+' <small>'+r.unit+'</small></th>'+r.values.map(v=>'<td>'+fmt(v)+'</td>').join('')+'<td>'+fmt(r.total)+'</td></tr>').join('')+'<tr><th>Sales (display)</th>'+dates.map(d=>'<td>'+money(state.sales[d])+'</td>').join('')+'<td>'+(dates.every(d=>state.sales[d]!==undefined)?money(dates.reduce((n,d)=>n+state.sales[d],0)):'—')+'</td></tr></tbody></table></div><div class="actions"><button id="print">Print week</button><button id="csv">Export weekly CSV</button></div></section>';
}
function importView(){
 let panel='<section><h2>Import forecast</h2><p>Choose a CSV exported from CrunchTime. Reports are processed only on this device. Use synthetic files during TEST.</p><label for="forecast-file">7-Day Pre-Production Summary</label><input id="forecast-file" type="file" accept=".csv,text/csv"'+disabled()+'><label for="sales-file">Optional sales forecast (display only)</label><input id="sales-file" type="file" accept=".csv,text/csv"'+disabled()+'><p><a href="./fixtures/forecast.csv" download>Download synthetic forecast</a> · <a href="./fixtures/replacement.csv" download>Replacement example</a> · <a href="./fixtures/sales.csv" download>Sales example</a> · <a href="./fixtures/next-week.csv" download>Next week example</a></p></section>';
 if(!preview)return panel;const p=preview,dates=Object.keys(p.report.days).sort(),isSales=p.kind==='sales',canNew=!isSales&&dates.every(d=>!state.days[d]),conflict=state.store!==null&&state.store!==p.report.store;
 return panel+'<section id="preview"><h3>Review '+(isSales?'sales':'ingredient')+' import</h3><p>'+dateLabel(dates[0])+' – '+dateLabel(dates[6])+' · '+(isSales?'7 daily sales amounts':'7 dates · 77 ingredient records')+'</p>'+(conflict?'<p class="warning">Store mismatch. Import blocked.</p>':'')+(canNew?'<p>New week: all seven dates must be added together.</p>':'<p>Select only the dates you want to replace. Unselected dates are untouched.</p>')+dates.map(d=>{const old=state.days[d],same=!isSales&&old&&PRODUCTS.every(product=>old.quantities[product.id]===p.report.days[d][product.id]),eligible=!conflict&&(isSales||canNew||old&&!same);return '<div class="preview-row"><label><input type="checkbox" data-pick="'+d+'" '+(p.selected.has(d)?'checked':'')+(!eligible||busy||failed?' disabled':'')+'> '+dateLabel(d)+'</label><small>'+(isSales?money(p.report.days[d]):same?'Unchanged':old?.completed?'Completed — protected':old?'Replace existing date':'New date')+'</small>'+(!isSales&&old?.completed&&eligible?'<label><input type="checkbox" data-reopen="'+d+'" '+(p.reopen.has(d)?'checked':'')+'> Reopen explicitly</label>':'')+'</div>'}).join('')+(canNew||isSales?'<button id="select-all"'+(conflict?' disabled':'')+'>Select all seven</button>':'')+'<div class="actions"><button class="primary" id="apply-import"'+(conflict||!p.selected.size||canNew&&p.selected.size!==7||busy||failed?' disabled':'')+'>Apply selected dates ('+p.selected.size+')</button><button id="cancel-import">Cancel</button></div></section>';
}
function history(){const fmtHist=(h,kind)=>'<details><summary>'+dateLabel(h.date)+' · '+(kind==='prep'?h.reason:'Forecast replaced')+'</summary><p>'+esc(h.at)+'</p><div class="scrolltable"><table><thead><tr><th>Item</th><th>Build to</th><th>On hand</th><th>Prep</th></tr></thead><tbody>'+rowsFor(kind==='prep'?h.day:h.previous).map(r=>'<tr><td>'+r.name+'</td><td>'+fmt(r.build)+'</td><td>'+fmt(r.onHand)+'</td><td>'+fmt(r.prep)+'</td></tr>').join('')+'</tbody></table></div></details>';
 return '<section><h2>Prep history</h2>'+(state.prepHistory.length?[...state.prepHistory].reverse().map(h=>fmtHist(h,'prep')).join(''):'<p>No completed days yet.</p>')+'</section><section><h2>Forecast history</h2>'+(state.forecastHistory.length?[...state.forecastHistory].reverse().map(h=>fmtHist(h,'forecast')).join(''):'<p>No forecast replacements yet.</p>')+'</section>'}
function settings(){return '<section><h2>Settings</h2><label for="theme">Appearance</label><select id="theme"'+disabled()+'>'+['system','light','dark'].map(t=>'<option '+(state.theme===t?'selected':'')+'>'+t+'</option>').join('')+'</select><h3 style="margin-top:18px">Ground beef</h3><p>17.34 lb per case. Buffer defaults to one case. Changing the default only affects new days unless you explicitly select the current date.</p><label for="buffer">Buffer (cases)</label><input id="buffer" type="number" min="0" max="100" step="any" value="'+state.buffer+'"><label class="done"><input type="checkbox" id="buffer-current" '+(!state.activeDate||state.days[state.activeDate].completed?'disabled':'')+'> Apply to selected unfinished date</label><button id="save-buffer" class="primary"'+disabled()+'>Save buffer</button></section><section><h2>Backup &amp; recovery</h2><p>Backups contain local data, including forecasts and history. Keep them private. Restore replaces this Prep data only after validation and saves a recovery snapshot.</p><div class="actions"><button id="backup"'+disabled()+'>Export backup</button><button id="recover"'+disabled()+'>Restore recovery snapshot</button></div><label for="restore-file">Restore Prep JSON backup</label><input id="restore-file" type="file" accept=".json,application/json"'+disabled()+'></section><section><h2>Build diagnostics</h2><p>Version '+descriptor.version+' TEST Revision 2</p><p>Commit <code id="build-sha">'+esc(build.sha)+'</code></p><p>Storage: <code>'+DB_NAME+'</code><br>Revision: <span id="storage-revision">'+store.revision+'</span><br>Module contract: '+descriptor.contract+' · Schema: '+descriptor.storageSchema+'<br>Offline: <span id="offline-ready">'+(onlineReady?'Ready':'Preparing')+'</span></p><button id="check-update">Check for update</button><p><a href="./version.json">Build identity</a> · <a href="./asset-manifest.json">Asset manifest</a></p></section>'}
function render(){theme();nav();app.innerHTML=({daily,weekly:week,import:importView,history,settings}[view])();app.setAttribute('aria-busy',String(busy))}
async function persist(next,message,snapshot=false,{keepFocus=false}={}){
 if(busy||failed)return;busy=true;nav();app.setAttribute('aria-busy','true');tell('Saving…');const id=document.activeElement?.id;
 try{state=await store.save(next,snapshot);tell(message)}catch(e){failed=true;tell('Save blocked: '+e.message+'. Reload to review; no changes are silently discarded.',true)}finally{busy=false;render();if(keepFocus&&id)$(id)?.focus({preventScroll:true})}
}
function guarded(fn){try{return fn()}catch(e){tell(e.message,true)}}
function navigate(v){if(busy||failed)return;view=v;preview=null;render()}
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
async function readFile(input,kind){if(!input.files?.length)return;const file=input.files[0];try{if(!/\.csv$/i.test(file.name)||file.size>2e6)throw Error('Choose a CSV file under 2 MB');const report=(kind==='sales'?parseSales:parseForecast)(await file.text());preview={kind,report,selected:new Set(),reopen:new Set()};tell('Report validated. Review dates before applying.');render()}catch(e){preview=null;render();tell(e.message,true)}}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled||!store)return;guarded(()=>{
 if(b.dataset.view||b.dataset.go)return navigate(b.dataset.view||b.dataset.go);
 if(b.dataset.date)return persist(selectDay(state,b.dataset.date),'Date saved');
 switch(b.id){
 case 'finish':return persist(finishDay(state,state.activeDate),'Day completed and saved',true);
 case 'reopen':if(confirm('Reopen this completed day? A historical snapshot will be retained.'))return persist(reopenDay(state,state.activeDate),'Day reopened',true);break;
 case 'select-all':preview.selected=new Set(Object.keys(preview.report.days));return render();
 case 'cancel-import':preview=null;tell('Import canceled. No data changed.');return render();
 case 'apply-import':{const p=preview,dates=[...p.selected];const next=p.kind==='sales'?applySales(state,p.report,dates):applyForecast(state,p.report,{mode:Object.keys(p.report.days).every(d=>!state.days[d])?'new':'replace',dates,reopen:[...p.reopen]});preview=null;view='daily';return persist(next,'Selected dates saved',true)}
 case 'save-buffer':return persist(setBuffer(state,numInput($('buffer').value),$('buffer-current').checked?[state.activeDate]:[]),'Buffer saved',true);
 case 'backup':return download('prep-test-backup.json',JSON.stringify(store.backup(),null,2),'application/json');
 case 'recover':return store.recovery().then(v=>{if(!v)return tell('No recovery snapshot available',true);if(confirm('Restore the previous recovery snapshot?'))return persist(v.data,'Recovery restored',true)}).catch(e=>tell(e.message,true));
 case 'csv':return download('prep-week-'+state.activeWeek+'.csv',exportWeek(state),'text/csv');
 case 'print':return window.print();
 case 'check-update':return checkUpdate();
 case 'apply-update':return applyUpdate();
 }
 })});
document.addEventListener('change',e=>{const t=e.target;if(!store||busy||failed)return;guarded(()=>{
 if(t.id==='forecast-file'||t.id==='sales-file')return readFile(t,t.id==='sales-file'?'sales':'forecast');
 if(t.id==='restore-file')return (async()=>{try{const f=t.files[0];if(!f)return;if(!/\.json$/i.test(f.name)||f.size>10e6)throw Error('Choose a Prep JSON backup under 10 MB');const v=parseBackup(await f.text());if(JSON.stringify(v)===JSON.stringify(state))throw Error('Backup already imported');if(confirm('Replace current Prep data? A recovery snapshot will be saved.'))await persist(v,'Backup restored',true)}catch(e){tell(e.message,true)}finally{t.value=''}})();
 if(t.id==='week-select')return persist(selectDay(state,t.value),'Week saved');
 if(t.id==='theme')return persist(setTheme(state,t.value),'Appearance saved');
 if(t.id.startsWith('carry-'))return persist(changeCarry(state,state.activeDate,t.id.slice(6),numInput(t.value)),'Carryover saved',false,{keepFocus:true});
 if(t.dataset.done)return persist(setDone(state,state.activeDate,t.dataset.done,t.checked),'Completion saved');
 if(t.dataset.pick){t.checked?preview.selected.add(t.dataset.pick):preview.selected.delete(t.dataset.pick);return render()}
 if(t.dataset.reopen){t.checked?preview.reopen.add(t.dataset.reopen):preview.reopen.delete(t.dataset.reopen);return render()}
 })});
async function checkUpdate(){try{if(!registration)throw Error('Offline worker is not ready');await registration.update();if(registration.waiting)$('update').hidden=false;else tell('No pending update')}catch(e){tell('Update check unavailable: '+e.message,true)}}
async function applyUpdate(){try{await store.flush();if(!registration?.waiting)throw Error('No update waiting');if(!confirm('Install the new TEST build? Saved Prep data will be preserved.'))return;registration.waiting.postMessage({type:'ACTIVATE'});tell('Installing update…')}catch(e){tell(e.message,true)}}
async function setupWorker(){if(!('serviceWorker'in navigator))return;try{
 registration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
 const observe=()=>{if(registration.waiting)$('update').hidden=false};
 registration.addEventListener('updatefound',()=>registration.installing?.addEventListener('statechange',observe));observe();
 let controlled=!!navigator.serviceWorker.controller;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(controlled)location.reload();controlled=true});
 await navigator.serviceWorker.ready;onlineReady=true;if(view==='settings')render();if(navigator.onLine)registration.update().catch(()=>{});
 setInterval(()=>{if(navigator.onLine)registration.update().catch(()=>{})},60000);
 }catch(e){tell('Offline setup failed: '+e.message,true)}}
window.addEventListener('online',()=>{network();registration?.update().catch(()=>{})});window.addEventListener('offline',network);matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>state&&theme());
window.addEventListener('beforeunload',e=>{if(store?.pending||failed){e.preventDefault();e.returnValue=''}});
try{store=await openStorage();state=store.data;try{const r=await fetch('./version.json',{cache:'no-store'});if(r.ok)build=await r.json()}catch{};network();render();tell('Saved locally');setupWorker()}catch(e){failed=true;tell('Storage unavailable: '+e.message,true);app.textContent='Your data has not been reset. Close other Prep windows, or recover from a private backup.'}
