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
let store,state,view='daily',weekMode='build',preview=null,busy=false,failed=false,registration=null,build={version:'1.0.0',sha:'development',revision:5},onlineReady=false;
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
function network(){$('network').textContent=navigator.onLine?'Online':'Offline'}
function disabled(){return busy||failed?' disabled':''}
function nav(){document.querySelectorAll('nav button').forEach(b=>{b.setAttribute('aria-current',b.dataset.view===view?'page':'false');b.disabled=busy||failed});$('themeToggle').disabled=busy||failed}
function dayPicker(){return state.activeWeek?'<div class="controls"><label for="week-select">Week</label><select id="week-select"'+disabled()+'>'+state.weeks.map(w=>'<option value="'+w+'" '+(w===state.activeWeek?'selected':'')+'>'+dateLabel(w)+' – '+dateLabel(weekDates(w)[6])+'</option>').join('')+'</select></div><div class="day-select" aria-label="Days">'+weekDates(state.activeWeek).map(d=>'<button data-date="'+d+'" aria-pressed="'+(d===state.activeDate)+'"'+disabled()+'>'+dateLabel(d).split(',')[0]+'<br>'+d.slice(5)+(state.days[d].completed?' ✓':'')+'</button>').join('')+'</div>':''}
function daily(){
 if(!state.activeDate)return '<section><h2>Daily prep</h2><p>Import a seven-day CrunchTime Pre-Production Summary to get started.</p><button class="primary" data-go="import">Import forecast</button></section>';
 const date=state.activeDate,d=state.days[date],rows=rowsFor(d);
 const editable=rows.filter(r=>!r.fixed);
 return '<section><h2>Daily prep</h2>'+dayPicker()+'<h3>'+dateLabel(date)+'</h3><p class="muted">Sales forecast: '+money(state.sales[date])+' · Beef buffer: '+fmt(d.buffer)+' cases</p><p id="completion-count">'+rows.filter(r=>r.done).length+' of '+rows.length+' items complete'+(d.completed?' · Completed and locked':'')+'</p><p class="muted">Blank on hand = 0. Mark each item complete separately.</p></section><form id="carry-form" autocomplete="off" aria-label="Daily prep entries"><div class="items">'+rows.map(r=>'<article class="item" data-item="'+r.id+'"><header><h3>'+r.name+'</h3><small>'+r.unit+'</small></header><div class="numbers"><label>Build to<strong data-build="'+r.id+'">'+fmt(r.build)+'</strong></label><label for="carry-'+r.id+'">On hand<input id="carry-'+r.id+'" aria-label="'+r.name+' on hand" type="number" min="0" max="100000000" step="any" inputmode="decimal" enterkeyhint="'+(r===editable.at(-1)?'done':'next')+'" placeholder="0" value="'+(r.onHand??'')+'"'+(d.completed||r.fixed||busy||failed?' disabled':'')+'></label><label class="prep">Prep<strong data-prep="'+r.id+'">'+fmt(r.prep)+'</strong></label></div><div class="item-actions"><label class="done"><input type="checkbox" tabindex="-1" data-done="'+r.id+'" aria-label="'+r.name+' complete" '+(r.done?'checked':'')+(d.completed||busy||failed?' disabled':'')+'>Complete'+(r.fixed?' · '+(r.id==='wraps'?'Fixed 2 heads / 1 pan':'Zero carryover'):'')+'</label>'+(!r.fixed?'<button type="button" tabindex="-1" class="no-prep" data-zero="'+r.id+'" aria-label="No prep on hand: '+r.name+'"'+(d.completed||busy||failed?' disabled':'')+'>No prep on hand</button>':'')+'</div></article>').join('')+'</div></form><div class="actions"><button id="finish" class="primary"'+(d.completed||rows.some(r=>!r.done)||busy||failed?' disabled':'')+'>Complete day</button><button id="completion-mode" aria-pressed="false"'+(d.completed||busy||failed?' disabled':'')+'>Keyboard completion controls</button>'+(d.completed?'<button id="reopen"'+disabled()+'>Reopen completed day</button>':'')+'</div>';

}
function week(){
 if(!state.activeWeek)return '<section><h2>Weekly prep</h2><p>No forecast imported.</p><button data-go="import">Import forecast</button></section>';
 const dates=weekDates(state.activeWeek);
 return '<section><h2>Weekly '+(weekMode==='build'?'build-to':'prep')+'</h2>'+dayPicker()+'<div class="controls" aria-label="Weekly view"><button id="week-build" aria-pressed="'+(weekMode==='build')+'">Build to</button><button id="week-prep" aria-pressed="'+(weekMode==='prep')+'">Prep required</button></div><p>'+(weekMode==='build'?'Forecasted build-to amounts before carryover. Print this view for the team.':'Prep totals assume zero for blank on-hand amounts.')+'</p><div class="scrolltable"><table><thead><tr><th>Item</th>'+dates.map(d=>'<th>'+dateLabel(d).split(',')[0]+'<br>'+d.slice(5)+'</th>').join('')+'<th>Total</th></tr></thead><tbody>'+weekly(state,weekMode).map(r=>'<tr><th>'+r.name+' <small>'+r.unit+'</small></th>'+r.values.map(v=>'<td>'+fmt(v)+'</td>').join('')+'<td>'+fmt(r.total)+'</td></tr>').join('')+'<tr><th>Sales (display)</th>'+dates.map(d=>'<td>'+money(state.sales[d])+'</td>').join('')+'<td>'+(dates.every(d=>state.sales[d]!==undefined)?money(dates.reduce((n,d)=>n+state.sales[d],0)):'—')+'</td></tr></tbody></table></div><div class="actions"><button id="print">Print week</button><button id="csv">Export weekly CSV</button></div></section>';
}
function importView(){
 let panel='<section><h2>Import forecast</h2><p>Choose a CSV exported from CrunchTime. Reports are processed only on this device. Use synthetic files during TEST.</p><label for="forecast-file">7-Day Pre-Production Summary</label><input id="forecast-file" type="file" accept=".csv,text/csv"'+disabled()+'><label for="sales-file">Optional sales forecast (display only)</label><input id="sales-file" type="file" accept=".csv,text/csv"'+disabled()+'><p><a href="./fixtures/forecast.csv" download>Download synthetic forecast</a> · <a href="./fixtures/replacement.csv" download>Replacement example</a> · <a href="./fixtures/sales.csv" download>Sales example</a> · <a href="./fixtures/next-week.csv" download>Next week example</a></p></section>';
 if(!preview)return panel;const p=preview,dates=Object.keys(p.report.days).sort(),isSales=p.kind==='sales',canNew=!isSales&&dates.every(d=>!state.days[d]),conflict=state.store!==null&&state.store!==p.report.store;
 return panel+'<section id="preview"><h3>Review '+(isSales?'sales':'ingredient')+' import</h3><p>'+dateLabel(dates[0])+' – '+dateLabel(dates[6])+' · '+(isSales?'7 daily sales amounts':'7 dates · 77 ingredient records')+'</p>'+(conflict?'<p class="warning">Store mismatch. Import blocked.</p>':'')+(canNew?'<p>New week: all seven dates must be added together.</p>':'<p>Select only the dates you want to replace. Unselected dates are untouched.</p>')+dates.map(d=>{const old=state.days[d],same=!isSales&&old&&PRODUCTS.every(product=>old.quantities[product.id]===p.report.days[d][product.id]),eligible=!conflict&&(isSales||canNew||old&&!same);return '<div class="preview-row"><label><input type="checkbox" data-pick="'+d+'" '+(p.selected.has(d)?'checked':'')+(!eligible||busy||failed?' disabled':'')+'> '+dateLabel(d)+'</label><small>'+(isSales?money(p.report.days[d]):same?'Unchanged':old?.completed?'Completed — protected':old?'Replace existing date':'New date')+'</small>'+(!isSales&&old?.completed&&eligible?'<label><input type="checkbox" data-reopen="'+d+'" '+(p.reopen.has(d)?'checked':'')+'> Reopen explicitly</label>':'')+'</div>'}).join('')+(canNew||isSales?'<button id="select-all"'+(conflict?' disabled':'')+'>Select all seven</button>':'')+'<div class="actions"><button class="primary" id="apply-import"'+(conflict||!p.selected.size||canNew&&p.selected.size!==7||busy||failed?' disabled':'')+'>Apply selected dates ('+p.selected.size+')</button><button id="cancel-import">Cancel</button></div></section>';
}
function history(){const fmtHist=(h,kind)=>'<details><summary>'+dateLabel(h.date)+' · '+(kind==='prep'?h.reason:'Forecast replaced')+'</summary><p>'+esc(h.at)+'</p><div class="scrolltable"><table><thead><tr><th>Item</th><th>Build to</th><th>On hand</th><th>Prep</th></tr></thead><tbody>'+rowsFor(kind==='prep'?h.day:h.previous).map(r=>'<tr><td>'+r.name+'</td><td>'+fmt(r.build)+'</td><td>'+(r.onHand===null?'0 (assumed)':fmt(r.onHand))+'</td><td>'+fmt(r.prep)+'</td></tr>').join('')+'</tbody></table></div></details>';
 return '<section><h2>Prep history</h2>'+(state.prepHistory.length?[...state.prepHistory].reverse().map(h=>fmtHist(h,'prep')).join(''):'<p>No completed days yet.</p>')+'</section><section><h2>Forecast history</h2>'+(state.forecastHistory.length?[...state.forecastHistory].reverse().map(h=>fmtHist(h,'forecast')).join(''):'<p>No forecast replacements yet.</p>')+'</section>'}
function settings(){return '<section><h2>Settings</h2><label for="theme">Appearance</label><select id="theme"'+disabled()+'>'+['system','light','dark'].map(t=>'<option '+(state.theme===t?'selected':'')+'>'+t+'</option>').join('')+'</select><h3 style="margin-top:18px">Ground beef</h3><p>17.34 lb per case. Buffer defaults to one case. Changing the default only affects new days unless you explicitly select the current date.</p><label for="buffer">Buffer (cases)</label><input id="buffer" type="number" min="0" max="100" step="any" value="'+state.buffer+'"><label class="done"><input type="checkbox" id="buffer-current" '+(!state.activeDate||state.days[state.activeDate].completed?'disabled':'')+'> Apply to selected unfinished date</label><button id="save-buffer" class="primary"'+disabled()+'>Save buffer</button></section><section><h2>Backup &amp; recovery</h2><p>Backups contain local data, including forecasts and history. Keep them private. Restore replaces this Prep data only after validation and saves a recovery snapshot.</p><div class="actions"><button id="backup"'+disabled()+'>Export backup</button><button id="recover"'+disabled()+'>Restore recovery snapshot</button></div><label for="restore-file">Restore Prep JSON backup</label><input id="restore-file" type="file" accept=".json,application/json"'+disabled()+'></section><section><h2>Build diagnostics</h2><p>Version '+descriptor.version+' TEST Revision 5</p><p>Commit <code id="build-sha">'+esc(build.sha)+'</code></p><p>Storage: <code>'+DB_NAME+'</code><br>Revision: <span id="storage-revision">'+store.revision+'</span><br>Module contract: '+descriptor.contract+' · Schema: '+descriptor.storageSchema+'<br>Offline: <span id="offline-ready">'+(onlineReady?'Ready':'Preparing')+'</span></p><button id="check-update">Check for update</button> <button id="verify-update">Exercise TEST update</button><p class="muted">Exercise switches the offline cache generation without changing the commit or data. Generation: <span id="cache-generation">'+(registration?.active?.scriptURL?.endsWith('/sw-verify.js')?'Verification':'Normal')+'</span>.</p><p><a href="./version.json">Build identity</a> · <a href="./asset-manifest.json">Asset manifest</a></p></section>'}
function render(){clearEntryGeometry();theme();nav();app.innerHTML=({daily,weekly:week,import:importView,history,settings}[view])();app.setAttribute('aria-busy',String(busy))}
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
 if(busy||failed)return;busy=true;nav();app.setAttribute('aria-busy','true');tell('Saving…');
 try{state=await store.save(next,snapshot);tell(message)}catch(e){saveFailure(e)}finally{busy=false;if(!failed)render()}
}
function guarded(fn){try{return fn()}catch(e){tell(e.message,true)}}
function navigate(v){if(busy||failed)return;view=v;preview=null;render()}
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
async function readFile(input,kind){if(!input.files?.length)return;const file=input.files[0];try{if(!/\.csv$/i.test(file.name)||file.size>2e6)throw Error('Choose a CSV file under 2 MB');const report=(kind==='sales'?parseSales:parseForecast)(await file.text());preview={kind,report,selected:new Set(),reopen:new Set()};tell('Report validated. Review dates before applying.');render()}catch(e){preview=null;render();tell(e.message,true)}}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled||!store)return;guarded(()=>{
 if(b.dataset.view||b.dataset.go)return navigate(b.dataset.view||b.dataset.go);
 if(b.dataset.zero){
  const t=$('carry-'+b.dataset.zero);
  if(!t||t.disabled)return;
  t.value='0';t.removeAttribute('aria-invalid');
  return editCarry(t);
 }
 if(b.dataset.date)return persist(selectDay(state,b.dataset.date),'Date saved');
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
 case 'apply-import':{const p=preview,dates=[...p.selected];const next=p.kind==='sales'?applySales(state,p.report,dates):applyForecast(state,p.report,{mode:Object.keys(p.report.days).every(d=>!state.days[d])?'new':'replace',dates,reopen:[...p.reopen]});preview=null;view='daily';return persist(next,'Selected dates saved',true)}
 case 'save-buffer':return persist(setBuffer(state,numInput($('buffer').value),$('buffer-current').checked?[state.activeDate]:[]),'Buffer saved',true);
 case 'backup':return store.flush().then(()=>download('prep-test-backup.json',JSON.stringify(store.backup(),null,2),'application/json')).catch(saveFailure);
 case 'recover':return store.flush().then(()=>store.recovery()).then(v=>{if(!v)return tell('No recovery snapshot available',true);if(confirm('Restore the previous recovery snapshot?'))return persist(v.data,'Recovery restored',true)}).catch(e=>tell(e.message,true));
 case 'week-build':weekMode='build';return render();
 case 'week-prep':weekMode='prep';return render();
 case 'csv':return download('prep-week-'+state.activeWeek+'-'+weekMode+'.csv',exportWeek(state,weekMode),'text/csv');
 case 'print':return window.print();
 case 'check-update':return checkUpdate();
 case 'verify-update':return stageVerification();
 case 'apply-update':return applyUpdate();
 }
 })});
document.addEventListener('change',e=>{const t=e.target;if(!store||busy||failed)return;guarded(()=>{
 if(t.id==='forecast-file'||t.id==='sales-file')return readFile(t,t.id==='sales-file'?'sales':'forecast');
 if(t.id==='restore-file')return (async()=>{try{const f=t.files[0];if(!f)return;if(!/\.json$/i.test(f.name)||f.size>10e6)throw Error('Choose a Prep JSON backup under 10 MB');const v=parseBackup(await f.text());if(JSON.stringify(v)===JSON.stringify(state))throw Error('Backup already imported');if(confirm('Replace current Prep data? A recovery snapshot will be saved.'))await persist(v,'Backup restored',true)}catch(e){tell(e.message,true)}finally{t.value=''}})();
 if(t.id==='week-select')return persist(selectDay(state,t.value),'Week saved');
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
async function applyUpdate(){try{await store.flush();if(!showWaiting())throw Error('No update waiting');if(!confirm('Install the new TEST build? Saved Prep data will be preserved.'))return;registration.waiting.postMessage({type:'ACTIVATE'});tell('Installing update…')}catch(e){tell(e.message,true)}}
async function stageVerification(){try{await store.flush();if(!registration?.active||!navigator.serviceWorker.controller)throw Error('Offline worker is not ready');if(registration.waiting||registration.installing)throw Error('An update is already pending');const current=new URL(registration.active.scriptURL).pathname,script=current.endsWith('/sw-verify.js')?'./sw.js':'./sw-verify.js';registration=await navigator.serviceWorker.register(script,{scope:'./',updateViaCache:'none'});observeRegistration();await awaitInstallation();if(showWaiting())tell('TEST verification update ready');else throw Error('Verification update did not become ready')}catch(e){tell(e.message,true)}}
function observeRegistration(){registration.addEventListener('updatefound',()=>registration.installing?.addEventListener('statechange',showWaiting));registration.installing?.addEventListener('statechange',showWaiting);showWaiting()}
async function setupWorker(){if(!('serviceWorker'in navigator))return;try{
 const existing=await navigator.serviceWorker.getRegistration('./'),script=existing?.active?.scriptURL?.endsWith('/sw-verify.js')?'./sw-verify.js':'./sw.js';
 registration=await navigator.serviceWorker.register(script,{scope:'./',updateViaCache:'none'});
 observeRegistration();
 let controlled=!!navigator.serviceWorker.controller;navigator.serviceWorker.addEventListener('controllerchange',()=>{showWaiting();if(controlled)location.reload();controlled=true});
 await navigator.serviceWorker.ready;onlineReady=true;showWaiting();if(view==='settings')render();if(navigator.onLine)registration.update().catch(()=>{});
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
setInterval(()=>{if(!document.hidden)reconcileSystemAppearance()},1000);
window.addEventListener('beforeunload',e=>{if(store?.pending||failed){e.preventDefault();e.returnValue=''}});
try{store=await openStorage();state=store.data;try{const r=await fetch('./version.json',{cache:'no-store'});if(r.ok)build=await r.json()}catch{};network();render();tell('Saved locally');setupWorker()}catch(e){failed=true;tell('Storage unavailable: '+e.message,true);app.textContent='Your data has not been reset. Close other Prep windows, or recover from a private backup.'}
