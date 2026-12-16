export const PRODUCTS=Object.freeze([
 ['P00001','Bacon','Pound'],['P00002','Cheese','Slice'],['P00005','Green peppers','Pound'],['P00003','Ground beef','Pound'],['P00004','Hot dogs','Each'],['P00006','Jalapeños','Pound'],['P00008','Lettuce','Head'],['P00009','Mushrooms','Pound'],['P00010','Onions','Pound'],['P00012','Potatoes','Pound'],['P00013','Tomatoes','Pound']
].map(([id,name,unit])=>Object.freeze({id,name,unit})));
export const ITEMS=Object.freeze([
 ['bacon','Bacon','sheets','P00001',q=>q/.45,true],
 ['cheese','Cheese','sleeves','P00002',q=>q/120],
 ['peppers','Green peppers','pans','P00005',q=>q/.82],
 ['beef','Ground beef','cases','P00003',(q,b)=>q/17.34+b],
 ['dogs','Hot dogs','each','P00004',q=>q],
 ['jalapenos','Jalapeños','pans','P00006',q=>q/.48],
 ['lettuce','Shredded lettuce','heads','P00008',q=>q+3],
 ['mushrooms','Mushrooms','80 oz bags','P00009',q=>q/5],
 ['onions','Onions','pans','P00010',q=>q/3.15],
 ['potatoAM','Potatoes AM','bags','P00012',q=>Math.min(q/50,q/100+1)],
 ['tomatoes','Tomatoes','pans','P00013',q=>q/4],
 ['potatoPM','Potatoes PM','bags','P00012',q=>Math.max(0,q/50-Math.min(q/50,q/100+1))],
 ['wraps','Lettuce wraps','heads','P00008',()=>2,true]
].map(([id,name,unit,product,formula,fixed=false])=>Object.freeze({id,name,unit,product,formula,fixed})));
export const clone=x=>structuredClone(x);
export const fail=m=>{throw Error(m)};
export const num=(n,max=1e8)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=max;
export const cleanText=(x,max=500)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(x);
export const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
export function exact(x,keys,label='record'){if(!plain(x)||Object.keys(x).sort().join('|')!==[...keys].sort().join('|'))fail('Invalid '+label);return x}
export function dateKey(x){
 if(typeof x!=='string')fail('Invalid date');
 const m=x.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)||x.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
 if(!m)fail('Invalid date: '+x);
 const a=x.includes('/')?[+m[3],+m[1],+m[2]]:[+m[1],+m[2],+m[3]],d=new Date(Date.UTC(...[a[0],a[1]-1,a[2]]));
 if(a[0]<2000||a[0]>2100||d.getUTCFullYear()!==a[0]||d.getUTCMonth()+1!==a[1]||d.getUTCDate()!==a[2])fail('Invalid calendar date');
 return d.toISOString().slice(0,10);
}
export function nextDate(d,n=1){let v=new Date(dateKey(d)+'T00:00:00Z');v.setUTCDate(v.getUTCDate()+n);return v.toISOString().slice(0,10)}
export function weekDates(d){return Array.from({length:7},(_,i)=>nextDate(d,i))}
export function ceil(n){return Math.max(0,Math.ceil(n-Number.EPSILON*Math.max(1,Math.abs(n))*8))}
export function quantities(q){exact(q,PRODUCTS.map(p=>p.id),'ingredient quantities');if(!Object.values(q).every(n=>num(n)))fail('Invalid quantity');return Object.fromEntries(PRODUCTS.map(p=>[p.id,q[p.id]]))}
export const emptyCarry=()=>Object.fromEntries(ITEMS.map(i=>[i.id,i.fixed?0:null]));
export const emptyDone=()=>Object.fromEntries(ITEMS.map(i=>[i.id,false]));
export function rowsFor(day){
 const q=quantities(day.quantities);if(!num(day.buffer,100))fail('Invalid beef buffer');
 return ITEMS.map(i=>{let on=day.onHand[i.id];if(i.fixed&&on!==0)fail('Fixed carryover must be zero');if(on!==null&&!num(on))fail('Invalid on hand');
 let build=i.formula(q[i.product],day.buffer);return {id:i.id,name:i.name,unit:i.unit,build,onHand:on,prep:on===null?null:ceil(Math.max(0,build-on)),done:!!day.done[i.id],fixed:i.fixed}});
}
export const initial=()=>({store:null,buffer:1,theme:'system',activeWeek:null,activeDate:null,days:{},weeks:[],sales:{},forecastHistory:[],prepHistory:[]});
const dayKeys=['quantities','buffer','onHand','done','completed','source'];
function validateDay(d){exact(d,dayKeys,'prep day');quantities(d.quantities);exact(d.onHand,ITEMS.map(i=>i.id),'carryover');exact(d.done,ITEMS.map(i=>i.id),'completion flags');if(!num(d.buffer,100)||typeof d.completed!=='boolean'||!cleanText(d.source,500)||!Object.values(d.done).every(v=>typeof v==='boolean'))fail('Invalid day details');const rows=rowsFor(d);if(rows.some(r=>r.done&&r.prep===null)||d.completed&&rows.some(r=>!r.done||r.prep===null))fail('Invalid completion');return d}
export function validate(v){
 exact(v,Object.keys(initial()),'Prep state');if(v.store!==null&&!cleanText(v.store,200)||!num(v.buffer,100)||!['light','dark','system'].includes(v.theme)||!plain(v.days)||!plain(v.sales)||!Array.isArray(v.weeks)||!Array.isArray(v.forecastHistory)||!Array.isArray(v.prepHistory))fail('Invalid Prep state');
 if(v.weeks.length>520||v.forecastHistory.length>10000||v.prepHistory.length>10000)fail('Backup exceeds bounds');
 for(const [d,x] of Object.entries(v.days)){if(dateKey(d)!==d)fail('Invalid day key');validateDay(x)}
 if(new Set(v.weeks).size!==v.weeks.length||v.weeks.some(w=>dateKey(w)!==w||weekDates(w).some(d=>!v.days[d])))fail('Invalid week');
 if(v.activeWeek===null?v.activeDate!==null:!v.weeks.includes(v.activeWeek)||!weekDates(v.activeWeek).includes(v.activeDate))fail('Invalid selected week');
 for(const d of Object.keys(v.days))if(!v.weeks.some(w=>weekDates(w).includes(d)))fail('Orphan day');
 for(const [d,s] of Object.entries(v.sales)){if(dateKey(d)!==d||!num(s,1e9))fail('Invalid sales metadata')}
 for(const h of v.forecastHistory){exact(h,['date','previous','replacement','at'],'forecast history');dateKey(h.date);validateDay(h.previous);quantities(h.replacement);if(!cleanText(h.at))fail('Invalid history stamp')}
 for(const h of v.prepHistory){exact(h,['date','day','at','reason'],'prep history');dateKey(h.date);validateDay(h.day);if(!h.day.completed||!cleanText(h.at)||!['completed','reopened'].includes(h.reason))fail('Invalid prep history')}
 if(v.store===null&&(Object.keys(v.days).length||Object.keys(v.sales).length))fail('Missing store identity');return clone(v);
}
export function calculate(state){const s=validate(state);return s.activeDate?rowsFor(s.days[s.activeDate]):[]}
export function newDay(q,buffer,source){return {quantities:quantities(q),buffer,onHand:emptyCarry(),done:emptyDone(),completed:false,source}}
export function applyForecast(state,report,{mode='replace',dates=[],reopen=[]}={},at=new Date().toISOString()){
 const s=validate(state);if(s.store!==null&&s.store!==report.store)fail('Report store does not match this calculator');
 const all=weekDates(report.start);if(Object.keys(report.days).length!==7||all.some(d=>!report.days[d]))fail('Report must contain seven consecutive dates');
 if(!cleanText(report.store,200)||!cleanText(report.source))fail('Invalid report metadata');
 all.forEach(d=>quantities(report.days[d]));
 if(!Array.isArray(dates)||new Set(dates).size!==dates.length||dates.some(d=>!all.includes(d)))fail('Invalid selection');
 if(mode==='new'){
  if(dates.length!==7||all.some(d=>!dates.includes(d))||all.some(d=>s.days[d]))fail('New week requires seven new dates with no overlap');
  all.forEach(d=>s.days[d]=newDay(report.days[d],s.buffer,report.source));s.weeks.push(report.start);s.weeks.sort();s.activeWeek=report.start;s.activeDate=report.start;
 }else if(mode==='replace'){
  if(!dates.length||dates.some(d=>!s.days[d]))fail('Select existing dates only');
  for(const date of dates){
   const old=s.days[date];
   if(old.completed&&!reopen.includes(date))fail('Completed date requires explicit reopening');
   if(PRODUCTS.every(p=>old.quantities[p.id]===report.days[date][p.id]))fail('Selected forecast is unchanged: '+date);
   s.forecastHistory.push({date,previous:clone(old),replacement:clone(report.days[date]),at});
   if(old.completed)s.prepHistory.push({date,day:clone(old),at,reason:'reopened'});
   s.days[date]={...old,quantities:quantities(report.days[date]),source:report.source,done:emptyDone(),completed:false};
  }
 }else fail('Unknown import mode');
 s.store=report.store;return validate(s);
}
export function selectDay(s,date){s=validate(s);if(!s.days[date])fail('Date not imported');s.activeWeek=s.weeks.find(w=>weekDates(w).includes(date));s.activeDate=date;return validate(s)}
export function changeCarry(s,date,id,value){s=validate(s);const d=s.days[date],i=ITEMS.find(x=>x.id===id);if(!d||d.completed||!i||i.fixed||value!==null&&!num(value))fail('Carryover cannot be changed');d.onHand[id]=value;d.done[id]=false;return validate(s)}
export function setDone(s,date,id,value){s=validate(s);const d=s.days[date];if(!d||d.completed||typeof value!=='boolean'||!ITEMS.some(i=>i.id===id)||value&&d.onHand[id]===null)fail('Confirm on hand first');d.done[id]=value;return validate(s)}
export function finishDay(s,date,at=new Date().toISOString()){s=validate(s);const d=s.days[date];if(!d||d.completed||rowsFor(d).some(r=>r.prep===null||!r.done))fail('Confirm all on-hand amounts and complete every item');d.completed=true;s.prepHistory.push({date,day:clone(d),at,reason:'completed'});return validate(s)}
export function reopenDay(s,date,at=new Date().toISOString()){s=validate(s);const d=s.days[date];if(!d?.completed)fail('Day is not completed');s.prepHistory.push({date,day:clone(d),at,reason:'reopened'});d.completed=false;d.done=emptyDone();return validate(s)}
export function setBuffer(s,value,dates=[]){s=validate(s);if(!num(value,100)||dates.some(d=>!s.days[d]||s.days[d].completed))fail('Invalid buffer or completed date');s.buffer=value;dates.forEach(d=>{s.days[d].buffer=value;s.days[d].done.beef=false});return validate(s)}
export function setTheme(s,value){s=validate(s);s.theme=value;return validate(s)}
export function applySales(s,r,dates){s=validate(s);if(s.store!==null&&s.store!==r.store)fail('Sales store does not match');if(!cleanText(r.store,200)||!dates.length||new Set(dates).size!==dates.length||dates.some(d=>!Object.hasOwn(r.days,d)))fail('Invalid sales selection');dates.forEach(d=>{s.sales[dateKey(d)]=r.days[d]});s.store=r.store;return validate(s)}
export function weekly(s,mode='prep'){if(!['prep','build'].includes(mode))fail('Invalid weekly view');s=validate(s);if(!s.activeWeek)return [];return ITEMS.map(i=>{const values=weekDates(s.activeWeek).map(d=>rowsFor(s.days[d]).find(r=>r.id===i.id));const amounts=values.map(v=>mode==='build'?v.build:v.prep);return {id:i.id,name:i.name,unit:i.unit,values:amounts,total:amounts.every(v=>v!==null)?amounts.reduce((n,v)=>n+v,0):null}})}
export function exportWeek(s,mode='prep'){if(!s.activeWeek)fail('Import a week first');return [['Item','Unit',...weekDates(s.activeWeek),'Total'],...weekly(s,mode).map(r=>[r.name,r.unit,...r.values.map(v=>v??''),r.total??''])].map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n'}
