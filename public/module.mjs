export default Object.freeze({id:'prep',name:'Prep Calculator',version:'1.3.1',contract:1,storageSchema:1,backupSchema:1,capabilities:Object.freeze(['offline','backup','calculate']),releaseNotes:'TEST Backup Identity Hotfix Revision 1: environment-specific backup and recovery filenames; unchanged backup schemas, data isolation, Calendar/Rolling, print/PDF and holiday handling. Operational mapping not certified.'});
// Presentation-only calendar helpers: never register arbitrary windows as reports.
export function mondayOfWeek(d){
 const key=dateKey(d),weekday=new Date(key+'T00:00:00Z').getUTCDay();
 return nextDate(key,-((weekday+6)%7));
}
export function calendarWeek(d){return weekDates(mondayOfWeek(d))}
export function resolveWeekPreference(value,hasExistingData=false){
 return value==='calendar'||value==='rolling'?value:hasExistingData?'rolling':'calendar';
}
// Presentation only; canonical calculator units, quantities and exports remain unchanged.
export const PREP_LABELS=Object.freeze(Object.fromEntries([
 ['bacon','Sheets',''],
 ['cheese','Sleeve','3 stacks = 1 sleeve'],
 ['peppers','1/9 Pan','2 peppers = 1 pan'],
 ['beef','Cases','1 cambro = 1 case'],
 ['dogs','Each',''],
 ['jalapenos','1/9 Pan','8 peppers = 1 pan'],
 ['lettuce','Heads','2 heads = 1 pan'],
 ['mushrooms','80 oz Bags','1 bag = 1 pan'],
 ['onions','1/3 Pan','7 onions = 1 pan'],
 ['potatoAM','Bags','3 buckets = 1 bag'],
 ['tomatoes','1/3 Pan','16 tomatoes = 1 pan'],
 ['potatoPM','Bags','3 buckets = 1 bag'],
 ['wraps','Heads','2 heads = 1 pan']
].map(([id,unit,reference])=>[id,Object.freeze({unit,reference})])));

import {rowsFor,weekly,weekDates,dateKey,dayStatus,normalizeForecast,sourceWindow} from './calculator.mjs';

// Reports are presentation-only snapshots: never recalculate or write operational state.
export const reportNumber=n=>n===null?'—':Number(n.toFixed(4)).toLocaleString('en-US',{maximumFractionDigits:4});
const displayDate=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric',year:'numeric'});
const shortDate=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'numeric',day:'numeric'});
export function dailyReport(state,date){
 if(!date||dateKey(date)!==date||!state.days[date])throw Error('No forecast imported for this date');
 return {kind:'daily',width:612,height:792,title:'DAILY PREP SHEET',subtitle:displayDate(date)+(dayStatus(state.days[date])==='closed'?' · CLOSED':dayStatus(state.days[date])==='unknown'?' · FORECAST NOT IMPORTED':''),filename:'Daily-Prep-'+date+'.pdf',date,
  headers:['Product','On hand','Prep','Unit'],
  rows:rowsFor(state.days[date]).map(r=>[r.name,dayStatus(state.days[date])==='open'?reportNumber(r.onHand??0):'—',reportNumber(r.prep),PREP_LABELS[r.id].unit]),
  notes:[dayStatus(state.days[date])==='closed'?'CLOSED — no prep required.':dayStatus(state.days[date])==='unknown'?'Forecast not imported — no prep instruction.':'Blank on hand is treated as zero.','Prepared by: ____________________________________']};
}
export function weeklyReport(state,start){
 if(!start||dateKey(start)!==start)throw Error('Select a seven-day period');
 const dates=weekDates(start),missing=dates.filter(d=>dayStatus(state.days[d])==='unknown');
 if(missing.length===7)throw Error('No forecast imported for this period');
 return {kind:'weekly',width:792,height:612,title:'7-DAY PREP PLAN',subtitle:displayDate(start)+' – '+displayDate(dates[6]),filename:'Weekly-Prep-'+start+'-to-'+dates[6]+'.pdf',dates,missing,
  headers:['Product / Unit',...dates.map(d=>shortDate(d)+(dayStatus(state.days[d])==='closed'?' CLOSED':'')),'Total'],
  rows:weekly(state,'build',start).map(r=>[r.name+' · '+PREP_LABELS[r.id].unit,...r.values.map(reportNumber),reportNumber(r.total??r.values.reduce((sum,v)=>sum+(v??0),0))+(r.total===null?'*':'')]),
  notes:['Weekly build-to quantities · Prep Calculator'+(dates.some(d=>dayStatus(state.days[d])==='closed')?' · CLOSED = no prep':'') ,...(missing.length?['— = forecast not imported. * Partial total of available dates only.']:[])]};
}

const RED='#a91c2d',INK='#181818',LINE='#b5b5b5',WHITE='#ffffff',PALE='#f6f6f6';
// A single vector layout drives the preview, native browser print and PDF file.
// Point coordinates use US Letter and 36 point (0.5 inch) margins.
export function reportLayout(r){
 const out=[],daily=r.kind==='daily',w=r.width-72;
 const rect=(x,y,width,height,fill,stroke)=>out.push({type:'rect',x,y,width,height,fill,stroke});
 const text=(x,y,value,size=12,{color=INK,bold=false,align='left',maxWidth=Infinity}={})=>out.push({type:'text',x,y,value:String(value),size,color,bold,align,maxWidth});
 rect(0,0,r.width,r.height,WHITE);
 rect(36,36,w,43,RED);
 text(48,64,r.title,23,{color:WHITE,bold:true,maxWidth:w-24});
 text(36,98,r.subtitle,13,{bold:true,maxWidth:w});
 if(!daily)text(36,116,r.notes[0],11,{maxWidth:w});
 const top=daily?117:133,header=daily?30:29,rowH=daily?41:28;
 const widths=daily?[230,100,100,110]:[168,...Array(7).fill(68),76];
 const starts=widths.map((_,i)=>36+widths.slice(0,i).reduce((a,b)=>a+b,0));
 rect(36,top,w,header,RED);
 r.headers.forEach((v,i)=>text(starts[i]+(i===0?8:widths[i]/2),top+header/2+4,v,daily?12:10,{color:WHITE,bold:true,align:i===0?'left':'center',maxWidth:widths[i]-12}));
 r.rows.forEach((row,j)=>{
  const y=top+header+j*rowH;
  rect(36,y,w,rowH,j%2?PALE:WHITE,LINE);
  row.forEach((v,i)=>{
   if(i>0)rect(starts[i],y,.5,rowH,LINE);
   const red=daily?i===2:i===row.length-1;
   text(starts[i]+(i===0?8:widths[i]/2),y+rowH/2+(daily?5:4),v,daily?15:11,{color:red?RED:INK,bold:red,align:i===0?'left':'center',maxWidth:widths[i]-12});
  });
 });
 const bottom=top+header+r.rows.length*rowH;
 if(daily){
  text(36,bottom+20,r.notes[0],10,{maxWidth:w});
  text(36,bottom+49,r.notes[1],13,{bold:true,maxWidth:w});
 } else if(r.notes[1])text(36,bottom+20,r.notes[1],10,{maxWidth:w});
 return out;
}
// Standard Helvetica glyph advances used to center and constrain text precisely.
const regularWidths={" ":278,"!":278,"\"":355,"#":556,"$":556,"%":889,"&":667,"'":191,"(":333,")":333,"*":389,"+":584,",":278,"-":333,".":278,"/":278,"0":556,"1":556,"2":556,"3":556,"4":556,"5":556,"6":556,"7":556,"8":556,"9":556,":":278,";":278,"<":584,"=":584,">":584,"?":556,"@":1015,"A":667,"B":667,"C":722,"D":722,"E":667,"F":611,"G":778,"H":722,"I":278,"J":500,"K":667,"L":556,"M":833,"N":722,"O":778,"P":667,"Q":778,"R":722,"S":667,"T":611,"U":722,"V":667,"W":944,"X":667,"Y":667,"Z":611,"[":278,"\\":278,"]":278,"^":469,"_":556,"`":333,"a":556,"b":556,"c":500,"d":556,"e":556,"f":278,"g":556,"h":556,"i":222,"j":222,"k":500,"l":222,"m":833,"n":556,"o":556,"p":556,"q":556,"r":333,"s":500,"t":278,"u":556,"v":500,"w":722,"x":500,"y":500,"z":500,"{":334,"|":260,"}":334,"~":584,"ñ":556,"Ñ":722,"—":1000,"–":556,"·":278,"’":222};
const boldWidths={" ":278,"!":333,"\"":474,"#":556,"$":556,"%":889,"&":722,"'":238,"(":333,")":333,"*":389,"+":584,",":278,"-":333,".":278,"/":278,"0":556,"1":556,"2":556,"3":556,"4":556,"5":556,"6":556,"7":556,"8":556,"9":556,":":333,";":333,"<":584,"=":584,">":584,"?":611,"@":975,"A":722,"B":722,"C":722,"D":722,"E":667,"F":611,"G":778,"H":722,"I":278,"J":556,"K":722,"L":611,"M":833,"N":722,"O":778,"P":667,"Q":778,"R":722,"S":667,"T":611,"U":722,"V":667,"W":944,"X":667,"Y":667,"Z":611,"[":333,"\\":278,"]":333,"^":584,"_":556,"`":333,"a":556,"b":611,"c":556,"d":611,"e":556,"f":333,"g":611,"h":611,"i":278,"j":278,"k":556,"l":278,"m":889,"n":611,"o":611,"p":611,"q":611,"r":389,"s":556,"t":333,"u":611,"v":556,"w":778,"x":556,"y":556,"z":500,"{":389,"|":280,"}":389,"~":584,"ñ":611,"Ñ":722,"—":1000,"–":556,"·":278,"’":278};
const measure=(s,bold)=>[...s].reduce((n,c)=>n+((bold?boldWidths:regularWidths)[c]??750),0)/1000;
const sized=o=>Math.min(o.size,o.maxWidth/Math.max(1,measure(o.value,o.bold)));
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function reportSVG(r){
 return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+xml(r.title+' '+r.subtitle)+'" viewBox="0 0 '+r.width+' '+r.height+'" width="'+r.width+'" height="'+r.height+'" class="report-page">'+reportLayout(r).map(o=>o.type==='rect'?
  '<rect x="'+o.x+'" y="'+o.y+'" width="'+o.width+'" height="'+o.height+'" fill="'+o.fill+'"'+(o.stroke?' stroke="'+o.stroke+'" stroke-width=".5"':'')+'/>':
  '<text x="'+o.x+'" y="'+o.y+'" font-family="Helvetica, Arial, sans-serif" font-size="'+sized(o)+'" font-weight="'+(o.bold?'bold':'normal')+'" text-anchor="'+(o.align==='center'?'middle':'start')+'" fill="'+o.color+'">'+xml(o.value)+'</text>').join('')+'</svg>';
}
const special={'—':151,'–':150,'·':183,'’':146};
function pdfText(s){
 return [...s].map(c=>{
  const n=special[c]??c.charCodeAt(0);
  if(n>255)throw Error('Unsupported report character');
  return n<32||n>126?'\\'+n.toString(8).padStart(3,'0'):/[()\\]/.test(c)?'\\'+c:c;
 }).join('');
}
const rgb=h=>[1,3,5].map(i=>(parseInt(h.slice(i,i+2),16)/255).toFixed(4)).join(' ');
const f=n=>Number(n.toFixed(4));
// PDF 1.4, standard fonts, no dependencies, images, network calls or operating data storage.
export function reportPDF(r){
 const commands=reportLayout(r).map(o=>{
  if(o.type==='rect')return rgb(o.fill)+' rg '+(o.stroke?rgb(o.stroke)+' RG .5 w ':'')+[o.x,r.height-o.y-o.height,o.width,o.height].map(f).join(' ')+' re '+(o.stroke?'B':'f');
  const size=sized(o),x=o.align==='center'?o.x-measure(o.value,o.bold)*size/2:o.x;
  return 'BT /'+(o.bold?'F2':'F1')+' '+f(size)+' Tf '+rgb(o.color)+' rg 1 0 0 1 '+f(x)+' '+f(r.height-o.y)+' Tm ('+pdfText(o.value)+') Tj ET';
 }).join('\n')+'\n';
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+r.width+' '+r.height+'] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  '<< /Length '+commands.length+' >>\nstream\n'+commands+'endstream'
 ];
 let doc='%PDF-1.4\n',offsets=[0];
 objects.forEach((v,i)=>{offsets.push(doc.length);doc+=(i+1)+' 0 obj\n'+v+'\nendobj\n'});
 const xref=doc.length;
 doc+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 return new TextEncoder().encode(doc);
}


// Afternoon prep: isolated TEST-only candidate. Never derive an operational
// consumption mapping from the report action labels. Certification requires a
// future reviewed code/configuration release; no settings or backup can unlock it.
import {PRODUCTS,ITEMS,ceil,emptyCarry,emptyDone,nextDate,cleanText,num,plain,quantities} from './calculator.mjs';
import {readCSV} from './import.mjs';
export const AFTERNOON_MAPPING=Object.freeze({version:'candidate-1',certified:false,dinner:'Lunch',opening:'Morning'});
const ids=PRODUCTS.map(x=>x.id),idset=new Set(ids),aid='P00001',potato='P00012';
const afFail=m=>{throw Error(m)},afClone=x=>structuredClone(x);
const afExact=(x,keys)=>plain(x)&&Object.keys(x).sort().join('|')===keys.slice().sort().join('|');
const afDate=d=>typeof d==='string'&&dateKey(d)===d;
export function afternoonBusinessDate(now=new Date()){
 const fields=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
 return dateKey(fields.year+'-'+fields.month+'-'+fields.day);
}
const afStamp=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(s)&&afDate(s.slice(0,10))&&Number(s.slice(11,13))<24&&Number(s.slice(14,16))<60&&Number(s.slice(17,19))<60;
const afDecimal=v=>{
 const s=String(v).trim();
 if(!/^(?:(?:\d{1,3}(?:,\d{3})+)|\d+)(?:\.\d{1,8})?$/.test(s))afFail('Invalid source quantity');
 const [whole,frac='']=s.replaceAll(',','').split('.');
 if(!num(Number(whole+'.'+(frac||'0'))))afFail('Quantity out of range');
 return String(BigInt(whole))+(frac.replace(/0+$/,'')?'.'+frac.replace(/0+$/,''):'');
};
const afScale=100000000n;
const afInt=s=>{const [w,f='']=afDecimal(s).split('.');return BigInt(w)*afScale+BigInt(f.padEnd(8,'0'))};
export const addSource=(a,b)=>{const n=afInt(a)+afInt(b);return afDecimal(String(n/afScale)+'.'+String(n%afScale).padStart(8,'0'))};
const sameValues=(a,b)=>ids.every(id=>a[id]===b[id]);
const zeroValues=()=>Object.fromEntries(ids.map(id=>[id,'0']));
const valuesValid=v=>afExact(v,ids)&&ids.every(id=>typeof v[id]==='string'&&afDecimal(v[id])===v[id]);
const totalSplit=s=>Object.fromEntries(ids.map(id=>[id,addSource(s.Morning[id],s.Lunch[id])]));
const keyDate=v=>{
 if(typeof v==='number'||/^\d{5}(?:\.0+)?$/.test(String(v))) {
  const n=Number(v);if(!Number.isInteger(n)||n<36526||n>73415)afFail('Invalid Excel date');
  return dateKey(new Date(Date.UTC(1899,11,30)+n*86400000).toISOString().slice(0,10));
 }
 return dateKey(String(v).trim());
};
function stampDate(v){
 if(typeof v==='number'||/^\d{5}(?:\.\d+)?$/.test(String(v))){
  const n=Number(v);if(!Number.isFinite(n)||n<36526||n>73415)afFail('Invalid report generation timestamp');
  const s=new Date(Date.UTC(1899,11,30)+Math.round(n*86400)*1000).toISOString().slice(0,19);
  if(!afStamp(s))afFail('Invalid report generation timestamp');return s;
 }
 const s=String(v).trim(),m=s.match(/^(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d\d-\d\d)[ T](\d{1,2}):(\d\d)(?::(\d\d))?(?:\s*(AM|PM))?$/i);
 if(!m)afFail('Missing or ambiguous report generation timestamp');
 let h=Number(m[2]);if(m[5]){if(h<1||h>12)afFail('Invalid report timestamp');h=h%12+(m[5].toUpperCase()==='PM'?12:0)}
 const out=dateKey(m[1])+'T'+String(h).padStart(2,'0')+':'+m[3]+':'+(m[4]??'00');
 if(!afStamp(out))afFail('Invalid report generation timestamp');return out;
}
export function parsePreProductionRows(rows,source,digest){
 if(!Array.isArray(rows)||rows.length<3||rows.length>170||!cleanText(source,200)||!/^([0-9a-f]{64})$/.test(digest))afFail('Invalid report provenance');
 const metadata=rows[0].filter(v=>String(v??'').trim()!=='');
 if(metadata.length!==3||String(metadata[1]).trim()!=='7-Day Pre-Production Summary'||!cleanText(String(metadata[0]).trim(),200))afFail('Wrong or missing report metadata');
 const store=String(metadata[0]).trim(),stamp=stampDate(metadata[2]),head=rows[1].map(v=>String(v??'').trim());
 const kind=head.includes('Action Daypart')?'split':'summary';
 const expected=['Action Date','Product Number','Product Name','Quantity','Inv. Unit','Special Instruction','Time (Hours)',...(kind==='split'?['Action Daypart']:[])];
 const actual=head.filter(Boolean);if(actual.length!==expected.length||new Set(actual).size!==actual.length||expected.some(k=>!actual.includes(k)))afFail('Invalid Pre-Production columns');
 const ix=Object.fromEntries(expected.map(k=>[k,head.indexOf(k)])),days={};
 let filterSeen=false;
 for(const row of rows.slice(2)){
  const nonempty=row.filter(v=>String(v??'').trim()!=='');
  if(!nonempty.length)continue;
  if(nonempty.length===1&&/^Summarize by Action Date:/.test(String(nonempty[0]))){
   if(filterSeen||!new RegExp('^Summarize by Action Date: '+(kind==='split'?'No':'Yes')+';\\s*Filter By: Category: Food COGS - Food;\\s*$').test(String(nonempty[0]).trim()))afFail('Inconsistent report summary/category');
   filterSeen=true;continue;
  }
  if(filterSeen||row.some((v,i)=>String(v??'').trim()!==''&&!head[i]))afFail('Unexpected report data');
  const get=k=>String(row[ix[k]]??'').trim(),d=keyDate(get('Action Date')),id=get('Product Number'),p=PRODUCTS.find(v=>v.id===id);
  if(!p||!idset.has(id))afFail('Unknown product');
  if(get('Inv. Unit')!==p.unit||!get('Product Name'))afFail('Invalid product name or unit');
  if(get('Special Instruction')&&!['7-Day Report'].includes(get('Special Instruction')))afFail('Unsupported special instruction; review report');
  if(get('Time (Hours)'))afDecimal(get('Time (Hours)'));
  const q=afDecimal(get('Quantity')),action=kind==='split'?get('Action Daypart'):'total';
  if(!['Morning','Lunch','total'].includes(action)||kind==='split'&&action==='total')afFail('Unknown production action');
  const day=days[d]??(days[d]={}),part=day[action]??(day[action]={});if(Object.hasOwn(part,id))afFail('Duplicate product/date/action');part[id]=q;
 }
 const dates=Object.keys(days).sort(),{closed}=sourceWindow(dates);
 for(const d of dates){const keys=kind==='split'?['Morning','Lunch']:['total'];if(!afExact(days[d],keys)||keys.some(k=>!valuesValid(days[d][k])))afFail('Missing product or action for '+d);}
 for(const d of closed)days[d]={...(kind==='split'?{Morning:zeroValues(),Lunch:zeroValues()}:{total:zeroValues()}),closed:true};
 return {store,stamp,kind,digest,source,days};
}
const decoder=new TextDecoder('utf-8',{fatal:true});
const crcTable=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
const crc32=bytes=>{let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0};
export async function unzipPrep(input){
 const b=input instanceof Uint8Array?input:new Uint8Array(input);
 if(b.length<22||b.length>4e6)afFail('Choose an XLSX under 4 MB');
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
 let e=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===b.length){e=i;break}
 if(e<0||u16(e+4)||u16(e+6)||u16(e+8)!==u16(e+10))afFail('Invalid or multi-disk XLSX');
 const count=u16(e+10),size=u32(e+12),start=u32(e+16);if(!count||count>128||start+size!==e)afFail('Invalid ZIP directory');
 const files=new Map();let pos=start,total=0;
 for(let i=0;i<count;i++){
  if(pos+46>e||u32(pos)!==0x02014b50)afFail('Invalid ZIP entry');
  const flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),packed=u32(pos+20),unpacked=u32(pos+24),nl=u16(pos+28),el=u16(pos+30),cl=u16(pos+32),offset=u32(pos+42);
  if(flags&1||![0,8].includes(method)||pos+46+nl+el+cl>e||offset+30>start||unpacked>4e6||(total+=unpacked)>12e6)afFail('Unsupported or oversized ZIP entry');
  const name=decoder.decode(b.subarray(pos+46,pos+46+nl));pos+=46+nl+el+cl;
  if(!/^[A-Za-z0-9_./-]+$/.test(name.replaceAll('[','').replaceAll(']',''))||name.split('/').includes('..')||name.startsWith('/')||files.has(name)||u32(offset)!==0x04034b50||u16(offset+8)!==method)afFail('Invalid ZIP path or local header');
  const begin=offset+30+u16(offset+26)+u16(offset+28);
  if(begin+packed>start)afFail('Invalid ZIP data');
  const data=b.subarray(begin,begin+packed);let out=data;
  if(method===8){
   if(typeof DecompressionStream!=='function')afFail('XLSX decompression unavailable: export CSV instead');
   const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),chunks=[];let len=0;
   try{for(;;){const r=await reader.read();if(r.done)break;if((len+=r.value.length)>unpacked)afFail('ZIP expanded beyond declared size');chunks.push(r.value)}}finally{await reader.cancel().catch(()=>{})}
   out=new Uint8Array(len);let at=0;for(const chunk of chunks){out.set(chunk,at);at+=chunk.length}
  }
  if(out.length!==unpacked||crc32(out)!==crc)afFail('Corrupt ZIP entry');
  files.set(name,out);
 }
 if(pos!==e)afFail('Invalid ZIP central directory length');return files;
}
const afXML=s=>{if(/<!DOCTYPE|<!ENTITY/i.test(s))afFail('Unsafe workbook XML');return s};
const unXML=s=>s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(_,k)=>k[0]==='#'?String.fromCodePoint(k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):Number(k.slice(1))):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[k.toLowerCase()]));
const attr=(s,n)=>unXML(s.match(new RegExp('(?:^|\\s)'+n+'="([^"]*)"'))?.[1]??'');
const xmlText=s=>[...s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>unXML(m[1])).join('');
export function workbookRows(files){
 const get=n=>{if(!files.has(n))afFail('Missing workbook member');return afXML(decoder.decode(files.get(n)))};
 const workbook=get('xl/workbook.xml'),rels=get('xl/_rels/workbook.xml.rels'),sheets=[...workbook.matchAll(/<sheet\s([^>]*?)\/?\s*>/g)];
 if(sheets.length!==1||attr(sheets[0][1],'name')!=='7-Day Pre-Production Summary'||/date1904="(?:1|true)"/i.test(workbook))afFail('Unexpected workbook sheet or date system');
 const rid=attr(sheets[0][1],'r:id'),rel=[...rels.matchAll(/<Relationship\s([^>]*?)\/?\s*>/g)].find(m=>attr(m[1],'Id')===rid);
 if(!rel||attr(rel[1],'TargetMode')||!attr(rel[1],'Type').endsWith('/worksheet'))afFail('Invalid worksheet relationship');
 const target=attr(rel[1],'Target').replace(/^\/xl\//,'').replace(/^xl\//,'');
 if(!/^worksheets\/sheet\d+\.xml$/.test(target))afFail('Unexpected worksheet path');
 const strings=files.has('xl/sharedStrings.xml')?[...get('xl/sharedStrings.xml').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m=>xmlText(m[1])):[];
 const sheet=get('xl/'+target),rows=[];
 if(/<f(?:\s|>)/.test(sheet))afFail('Formula cells are not accepted');
 for(const row of sheet.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)){
  const rn=Number(attr(row[1],'r'));if(!Number.isInteger(rn)||rn<1||rn>170||rows[rn-1])afFail('Unexpected worksheet row');
  const r=[],seen=new Set();
  for(const m of row[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
   const ref=attr(m[1],'r').match(/^([A-Z]{1,2})(\d+)$/);if(!ref||Number(ref[2])!==rn)afFail('Invalid cell address');
   let col=0;for(const ch of ref[1])col=col*26+ch.charCodeAt(0)-64;if(col>32||seen.has(col))afFail('Unexpected worksheet column');seen.add(col);
   const type=attr(m[1],'t'),body=m[2]??'',raw=unXML(body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1]??'');
   let value=raw;if(type==='inlineStr')value=xmlText(body);else if(type==='s'){if(!/^\d+$/.test(raw)||Number(raw)>=strings.length)afFail('Invalid shared string');value=strings[Number(raw)]}else if(!['','n','str'].includes(type))afFail('Unsupported workbook cell type');
   r[col-1]=value;
  }
  rows[rn-1]=Array.from({length:r.length},(_,i)=>r[i]??'');
 }
 if(!rows.length||rows.some(r=>!r))afFail('Missing worksheet rows');return rows;
}
export async function parsePreProductionFile(name,input){
 const b=input instanceof Uint8Array?input:new Uint8Array(input);if(b.length>4e6||!b.length)afFail('Report file size invalid');
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
 const rows=/\.xlsx$/i.test(name)?workbookRows(await unzipPrep(b)):/\.csv$/i.test(name)?readCSV(decoder.decode(b)):afFail('Choose an XLSX or CSV report');
 return parsePreProductionRows(rows,name,digest);
}
export function legacyFromPreProduction(r){
 return normalizeForecast({store:r.store,source:r.stamp,days:Object.fromEntries(Object.entries(r.days).filter(([,q])=>!q.closed).map(([d,q])=>[d,Object.fromEntries(Object.entries(r.kind==='split'?totalSplit(q):q.total).map(([id,v])=>[id,Number(v)]))]))});
}
const AP_KEYS=['schema','store','dates','carry','schedule','snapshots','audit','beefBuffer','potatoBuffer','selected','period'];
export const initialAfternoon=()=>({schema:1,store:null,dates:{},carry:{},schedule:{},snapshots:[],audit:[],beefBuffer:1,potatoBuffer:1,selected:null,period:null});
function entryValid(r,k){
 if(!afExact(r,['stamp','digest','source','values'])||!afStamp(r.stamp)||!(/^[0-9a-f]{64}$/).test(r.digest)||!cleanText(r.source,200)||!plain(r.values))return false;
 const v=r.values,keys=k==='split'?['Morning','Lunch']:['total'],closed=Object.hasOwn(v,'closed');
 return afExact(v,closed?[...keys,'closed']:keys)&&keys.every(key=>valuesValid(v[key]))&&(!closed||v.closed===true&&keys.every(key=>ids.every(id=>v[key][id]==='0')));
}
const validSourceDates=days=>{if(!plain(days))return false;const d=Object.keys(days).sort();return d.length>0&&d.length<=7&&d.every((x,i)=>afDate(x)&&x===nextDate(d[0],i))&&!days[d[0]]?.closed&&!days[d.at(-1)]?.closed;};

const afItems=ITEMS.filter(i=>i.id!=='potatoPM');
const afEditable=afItems.filter(i=>!i.fixed).map(i=>i.id);
export function validateAfternoon(s){
 if(!afExact(s,AP_KEYS)||s.schema!==1||s.store!==null&&!cleanText(s.store,200)||!plain(s.dates)||!plain(s.carry)||!plain(s.schedule)||!Array.isArray(s.snapshots)||!Array.isArray(s.audit)||!num(s.beefBuffer,100)||!num(s.potatoBuffer,100)||s.selected!==null&&!afDate(s.selected)||s.period!==null&&!afDate(s.period)||Object.keys(s.dates).length>3660||s.snapshots.length>1000||s.audit.length>1000)afFail('Invalid afternoon draft state');
 for(const [d,r] of Object.entries(s.dates)){
  if(!afDate(d)||!plain(r)||!Object.keys(r).length||Object.keys(r).some(k=>!['split','summary'].includes(k)||!entryValid(r[k],k)))afFail('Invalid source snapshot');
 }
 for(const [d,values] of Object.entries(s.carry))if(!afDate(d)||!plain(values)||Object.entries(values).some(([id,v])=>!afEditable.includes(id)||v!==null&&!num(v)))afFail('Invalid draft carryover');
 for(const [d,sc] of Object.entries(s.schedule))if(!afDate(d)||!afExact(sc,['kind','note'])||!['closed','early-before4','shortened'].includes(sc.kind)||!cleanText(sc.note,200)||!sc.note.trim())afFail('Invalid verified schedule override');
 for(const a of s.audit){if(!afExact(a,['at','reports','changes'])||!cleanText(a.at,60)||!Array.isArray(a.reports)||!Array.isArray(a.changes)||a.reports.length>20||a.changes.length>140)afFail('Invalid import audit');for(const r of a.reports){if(!afExact(r,['store','stamp','kind','source','digest','days'])||r.store!==s.store||!['split','summary'].includes(r.kind)||!validSourceDates(r.days)||Object.entries(r.days).some(([d,values])=>!afDate(d)||!entryValid({stamp:r.stamp,digest:r.digest,source:r.source,values},r.kind)))afFail('Invalid archived report')}for(const c of a.changes)if(!afExact(c,['date','kind','before','after'])||!afDate(c.date)||!['split','summary'].includes(c.kind)||c.before!==null&&!entryValid(c.before,c.kind)||!entryValid(c.after,c.kind))afFail('Invalid import change')}
 for(const x of s.snapshots)if(!afExact(x,['date','at','report'])||!afDate(x.date)||!cleanText(x.at,60)||!plain(x.report)||x.report.kind!=='daily'||x.report.date!==x.date||x.report.title!=='TEST DRAFT - AFTERNOON PREP'||!Array.isArray(x.report.rows)||x.report.rows.length!==afItems.length||x.report.rows.some(r=>!Array.isArray(r)||r.length!==4||r.some(v=>typeof v!=='string'||v.length>150))||!Array.isArray(x.report.notes)||!Array.isArray(x.report.headers)||x.report.width!==612||x.report.height!==792||x.report.filename!=='TEST-DRAFT-Afternoon-Prep-'+x.date+'.pdf')afFail('Invalid historical draft');
 if(Object.keys(s.dates).length&&s.store===null||s.store===null&&s.audit.length)afFail('Missing store identity');
 if(JSON.stringify(s).length>9e6)afFail('Afternoon draft storage exceeds backup size; export existing backup before continuing');
 return afClone(s);
}
const entrySame=(a,b,k)=>!!a.values.closed===!!b.values.closed&&(k==='split'?sameValues(a.values.Morning,b.values.Morning)&&sameValues(a.values.Lunch,b.values.Lunch):sameValues(a.values.total,b.values.total));
export function reviewAfternoonImport(state,reports,at=new Date().toISOString()){
 const s=validateAfternoon(state),counts={added:0,identical:0,revised:0,older:0,conflicts:0},changes=[],issues=[];
 if(!Array.isArray(reports)||!reports.length||reports.length>20)afFail('Select 1 to 20 reports');
 const ordered=[...reports].sort((a,b)=>a.stamp.localeCompare(b.stamp)||a.digest.localeCompare(b.digest));
 for(const r of ordered){
  if(!afExact(r,['store','stamp','kind','source','digest','days'])||!cleanText(r.store,200)||!['split','summary'].includes(r.kind)||!validSourceDates(r.days))afFail('Invalid import report');
  if(s.store!==null&&s.store!==r.store)afFail('Report store does not match afternoon drafts');
  s.store=r.store;
  const dates=Object.keys(r.days).sort();if(dates.some((d,i)=>!afDate(d)||d!==nextDate(dates[0],i)))afFail('Invalid import dates');
  for(const d of dates){
   const values=r.days[d],entry={stamp:r.stamp,digest:r.digest,source:r.source,values};if(!entryValid(entry,r.kind))afFail('Invalid import record');
   const day=s.dates[d]??(s.dates[d]={}),old=day[r.kind],same=old&&entrySame(old,entry,r.kind);
   if(old&&r.stamp<old.stamp){counts.older++;continue}
   if(values.closed&&Object.values(day).some(e=>!e.values.closed)){counts.conflicts++;issues.push(d+': inferred closure conflicts with saved operating forecast');continue}
   if(!values.closed&&Object.values(day).some(e=>e.values.closed&&e.stamp>=r.stamp)){counts.conflicts++;issues.push(d+': operating forecast conflicts with equal/newer inferred closure');continue}
   if(old&&r.stamp===old.stamp&&!same){counts.conflicts++;issues.push(d+' '+r.kind+': conflicting values at equal generation timestamp');continue}
   if(old&&same){counts.identical++;if(r.stamp<=old.stamp)continue}
   else if(old)counts.revised++;else counts.added++;
   day[r.kind]=afClone(entry);changes.push({date:d,kind:r.kind,before:old?afClone(old):null,after:afClone(entry)});
  }
 }
 if(changes.length){s.audit.push({at,reports:afClone(ordered),changes});if(!s.selected){s.selected=Object.keys(s.dates).sort()[0];s.period=s.selected}}
 // Do not commit a partially conflicting batch.
 const next=counts.conflicts?null:validateAfternoon(s);
 return {counts,issues,changes,next};
}
export function setAfternoonDate(s,d,period=d){s=validateAfternoon(s);if(!afDate(d)||!afDate(period)||!weekDates(period).includes(d))afFail('Invalid draft date selection');s.selected=d;s.period=period;return validateAfternoon(s)}
export function setAfternoonBuffer(s,beef,potatoB){s=validateAfternoon(s);s.beefBuffer=beef;s.potatoBuffer=potatoB;return validateAfternoon(s)}
export function setAfternoonCarry(s,d,id,v){s=validateAfternoon(s);if(inferredAfClosed(s,d)||!afEditable.includes(id)||!afDate(d)||v!==null&&!num(v))afFail('Invalid draft carryover');(s.carry[d]??={})[id]=v;return validateAfternoon(s)}
export function setAfternoonSchedule(s,d,kind,note=''){s=validateAfternoon(s);if(!afDate(d))afFail('Invalid date');if(kind==='normal')delete s.schedule[d];else s.schedule[d]={kind,note:note.trim()};return validateAfternoon(s)}
export function inferredAfClosed(s,d){const entries=Object.values(s.dates[d]??{});return entries.length>0&&entries.every(e=>e.values.closed);}
const discrepancy=day=>!!(day?.summary&&day?.split&&!day.summary.values.closed&&!day.split.values.closed&&day.summary.stamp>=day.split.stamp&&!sameValues(day.summary.values.total,totalSplit(day.split.values)));
function periodPart(s,d,action){
 const day=s.dates[d],sc=s.schedule[d]?.kind,closed=inferredAfClosed(s,d)||sc==='closed'||sc==='early-before4'&&action===AFTERNOON_MAPPING.dinner;
 const source=day?.split?.values.closed?null:day?.split?.values[action];
 if(discrepancy(day))return {values:null,reason:'Summary and split disagree for '+d};
 if(closed){if(source&&ids.some(id=>source[id]!=='0')||!source&&day?.summary&&ids.some(id=>day.summary.values.total[id]!=='0'))return {values:null,reason:'Closure conflicts with source for '+d};return {values:zeroValues(),reason:'Verified closed period'};}
 if(!source)return {values:null,reason:'Missing '+action+' action for '+d};
 return {values:source,reason:''};
}
function baconPart(s,d){
 const day=s.dates[d],closed=inferredAfClosed(s,d)||s.schedule[d]?.kind==='closed';
 if(discrepancy(day))return {value:null,reason:'Same-date summary and split disagree'};
 const split=day?.split?.values.closed?null:day?.split,summary=day?.summary?.values.closed?null:day?.summary;const total=split&&(!summary||split.stamp>=summary.stamp)?totalSplit(split.values):summary?.values.total;
 if(closed)return total&&total[aid]!=='0'?{value:null,reason:'Closure conflicts with bacon forecast'}:{value:'0',reason:'Verified closed date'};
 return total?{value:total[aid],reason:''}:{value:null,reason:'Missing same-date bacon forecast'};
}
export function afternoonDemand(state,d){
 const s=validateAfternoon(state);if(!afDate(d))afFail('Invalid draft date');
 const tomorrow=nextDate(d),a=periodPart(s,d,AFTERNOON_MAPPING.dinner),b=periodPart(s,tomorrow,AFTERNOON_MAPPING.opening),bacon=baconPart(s,d),shiftClosed=inferredAfClosed(s,d)||['closed','early-before4'].includes(s.schedule[d]?.kind);
 const ready=!!(a.values&&b.values)&&!shiftClosed;
 const quantities=Object.fromEntries(ids.map(id=>[id,id===aid?bacon.value:ready?addSource(a.values[id],b.values[id]):null]));
 const noBusiness=inferredAfClosed(s,d); // No invented shift or cross-closure bridge.
 return {date:d,tomorrow,quantities,ready,baconReady:bacon.value!==null,shiftClosed,noBusiness,issues:[a.reason,b.reason,bacon.reason,shiftClosed?'No afternoon shift scheduled; manager must plan approved alternate coverage.':''].filter(Boolean),parts:{dinner:a.values,opening:b.values}};
}
export function afternoonRows(s,d){
 const demand=afternoonDemand(s,d),q=demand.quantities;
 return afItems.map(i=>{
  const raw=q[i.product],onHand=i.fixed?0:s.carry[d]?.[i.id]??null;
  const build=demand.noBusiness?0:raw===null?null:i.id==='potatoAM'?Number(raw)/50+s.potatoBuffer:i.formula(Number(raw),s.beefBuffer);
  return {id:i.id,name:i.id==='bacon'?'Bacon - morning':i.id==='potatoAM'?'Potatoes':i.name,unit:PREP_LABELS[i.id].unit,raw,build,onHand,prep:build===null?null:ceil(Math.max(0,build-(onHand??0))),fixed:i.fixed};
 });
}
export function afternoonWeek(s,start,mode='build'){
 if(!['build','prep'].includes(mode))afFail('Invalid draft weekly view');
 const dates=weekDates(start),days=dates.map(d=>afternoonRows(s,d));
 return afItems.map((i,j)=>{const values=days.map(r=>r[j][mode]);return {id:i.id,name:days[0][j].name,unit:days[0][j].unit,values,total:values.every(v=>v!==null)?values.reduce((a,b)=>a+b,0):null}})
}
export function afternoonReport(s,d,kind='daily'){
 const dates=weekDates(d),daily=kind==='daily';if(!daily&&kind!=='weekly')afFail('Invalid draft report');
 const data=daily?afternoonRows(s,d):afternoonWeek(s,d,'build');
 if(!data.some(r=>daily?r.prep!==null:r.values.some(v=>v!==null)))afFail('No draft forecast available');
 const warning=s.store===AFTERNOON_SYNTHETIC_STORE?'UNCERTIFIED TEST ONLY - SYNTHETIC DATA - NOT FOR OPERATIONAL PREP':'UNCERTIFIED TEST ONLY - NOT FOR OPERATIONAL PREP';
 return daily?{kind:'daily',width:612,height:792,date:d,title:'TEST DRAFT - AFTERNOON PREP',subtitle:inferredAfClosed(s,d)?displayDate(d)+' · CLOSED':displayDate(d)+' 4 PM to '+displayDate(nextDate(d))+' 4 PM',filename:'TEST-DRAFT-Afternoon-Prep-'+d+'.pdf',headers:['Product','On hand','Draft prep','Unit'],rows:data.map(r=>[r.name,inferredAfClosed(s,d)?'—':reportNumber(r.onHand??0),reportNumber(r.prep),r.unit]),notes:[warning,inferredAfClosed(s,d)?'CLOSED — no prep required.':'Bacon: morning of '+d+'; dash = unavailable.']}:
 {kind:'weekly',width:792,height:612,dates,title:'TEST DRAFT - 7-DAY AFTERNOON PLAN',subtitle:displayDate(d)+' – '+displayDate(dates[6])+' · 4 PM prep dates',filename:'TEST-DRAFT-Afternoon-Prep-'+d+'-to-'+dates[6]+'.pdf',headers:['Product / Unit',...dates.map(x=>shortDate(x)+(inferredAfClosed(s,x)?' CLOSED':'')),'Total'],rows:data.map(r=>[r.name+' · '+r.unit,...r.values.map(reportNumber),reportNumber(r.total??r.values.reduce((a,b)=>a+(b??0),0))+(r.total===null?'*':'')]),notes:[warning,'Bacon: same-date morning. — = unavailable; * partial total only.']};
}
export function saveAfternoonSnapshot(s,d,at=new Date().toISOString()){s=validateAfternoon(s);if(inferredAfClosed(s,d))afFail('Closed date has no prep snapshot');s.snapshots.push({date:d,at,report:afternoonReport(s,d)});return validateAfternoon(s)}
export const afternoonBackup=s=>({format:'fg-prep-afternoon-draft',schema:1,data:validateAfternoon(s)});
export function restoreAfternoonBackup(v){if(!afExact(v,['format','schema','data'])||v.format!=='fg-prep-afternoon-draft'||v.schema!==1)afFail('Incompatible afternoon draft backup');return validateAfternoon(v.data)}
export const AFTERNOON_DB='fg-standalone-test-module-prep-afternoon';
export const AFTERNOON_SYNTHETIC_STORE='SYNTHETIC-DEMO TEST STORE';
export const AFTERNOON_DEMO_DB=AFTERNOON_DB+'-synthetic';
export const AFTERNOON_REAL_DB=AFTERNOON_DB+'-store';
const afWorkspaceValid=w=>{if(w!=='store'&&w!=='demo')afFail('Invalid afternoon workspace');return w};
// R1 synthetic records are retained in their original database, not copied or overwritten.
// A real-store namespace is only needed if R1 already used the original for synthetic data.
export function afternoonWorkspaceDB(workspace,legacyStore){
 afWorkspaceValid(workspace);
 return legacyStore===AFTERNOON_SYNTHETIC_STORE?(workspace==='demo'?AFTERNOON_DB:AFTERNOON_REAL_DB):(workspace==='demo'?AFTERNOON_DEMO_DB:AFTERNOON_DB);
}
export function assertAfternoonWorkspaceStore(workspace,identity,morningStore=null){
 afWorkspaceValid(workspace);
 if(identity===null)return;
 if(workspace==='demo'){
  if(identity!==AFTERNOON_SYNTHETIC_STORE)afFail('Synthetic workspace accepts only synthetic practice reports. Switch to store drafts for store reports.');
 }else{
  if(identity===AFTERNOON_SYNTHETIC_STORE)afFail('Synthetic report: switch to Synthetic testing workspace before importing.');
  if(morningStore&&identity!==morningStore)afFail('Report store does not match morning calculator');
 }
}
export function reviewAfternoonWorkspaceImport(workspace,state,reports,morningStore=null,at){
 assertAfternoonWorkspaceStore(workspace,state.store,morningStore);
 for(const r of reports)assertAfternoonWorkspaceStore(workspace,r.store,morningStore);
 return reviewAfternoonImport(state,reports,at);
}
export function afternoonWorkspaceBackup(workspace,state){
 assertAfternoonWorkspaceStore(workspace,state.store);
 const b=afternoonBackup(state);
 return workspace==='demo'?{...b,format:'fg-prep-afternoon-synthetic-draft'}:b;
}
export function restoreAfternoonWorkspaceBackup(workspace,backup,currentStore=null,morningStore=null){
 afWorkspaceValid(workspace);
 const syntheticFormat=backup?.format==='fg-prep-afternoon-synthetic-draft';
 if(syntheticFormat&&workspace!=='demo')afFail('Synthetic backup belongs to the synthetic testing workspace');
 const next=restoreAfternoonBackup(syntheticFormat?{...backup,format:'fg-prep-afternoon-draft'}:backup);
 if(workspace==='demo'&&!syntheticFormat&&next.store!==AFTERNOON_SYNTHETIC_STORE)afFail('Store backup cannot be restored into the synthetic workspace');
 assertAfternoonWorkspaceStore(workspace,next.store,morningStore);
 if(currentStore&&next.store&&currentStore!==next.store)afFail('Backup store mismatch');
 return workspace==='demo'&&next.store===null?{...next,store:AFTERNOON_SYNTHETIC_STORE}:next;
}
export async function openAfternoonStorage(workspace='store'){
 afWorkspaceValid(workspace);
 const legacy=await openAfternoonDB(AFTERNOON_DB);
 const name=afternoonWorkspaceDB(workspace,legacy.data.store);
 const selected=name===AFTERNOON_DB?legacy:(legacy.close(),await openAfternoonDB(name,workspace));
 try{assertAfternoonWorkspaceStore(workspace,selected.data.store)}catch(e){selected.close();throw e}
 // Always keep demo identity on writes, including restoring an R1 empty recovery.
 const normalize=next=>{const n=validateAfternoon(next);assertAfternoonWorkspaceStore(workspace,n.store);return workspace==='demo'&&n.store===null?{...n,store:AFTERNOON_SYNTHETIC_STORE}:n};
 return {get data(){return normalize(selected.data)},get revision(){return selected.revision},get workspace(){return workspace},get name(){return name},save(next,recover=false){return selected.save(normalize(next),recover)},async recovery(){const r=await selected.recovery();return r?normalize(r):null},close(){selected.close()}};
}
async function openAfternoonDB(name,workspace='store'){
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('records');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Afternoon storage blocked'))});
 db.onversionchange=()=>db.close();
 const read=k=>new Promise((resolve,reject)=>{const r=db.transaction('records').objectStore('records').get(k);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 let current=await read('state')??{rev:0,data:{...initialAfternoon(),store:workspace==='demo'?AFTERNOON_SYNTHETIC_STORE:null}};validateAfternoon(current.data);
 let pending=false;
 return {get data(){return validateAfternoon(current.data)},get revision(){return current.rev},async save(next,recover=false){
  if(pending)afFail('Afternoon save already pending');next=validateAfternoon(next);pending=true;
  try{const before=current,record={rev:current.rev+1,data:next};
   await new Promise((resolve,reject)=>{const tx=db.transaction('records','readwrite'),st=tx.objectStore('records'),r=st.get('state');let error;
    r.onsuccess=()=>{if((r.result?.rev??0)!==before.rev){error=Error('Newer afternoon draft exists; reload before saving');tx.abort();return}if(recover)st.put(before,'recovery');st.put(record,'state')};tx.oncomplete=resolve;tx.onabort=()=>reject(error??tx.error??Error('Afternoon save aborted'));tx.onerror=()=>{};});
   const fresh=await read('state');if(fresh.rev!==record.rev||JSON.stringify(fresh.data)!==JSON.stringify(next))afFail('Afternoon save verification failed');current=fresh;return validateAfternoon(current.data);
  }finally{pending=false}
 },async recovery(){const r=await read('recovery');return r?validateAfternoon(r.data):null},close(){db.close()}};
}

// Explicitly synthetic overlapping CSV demo reports, never store data.
export function afternoonDemoCSV(offset=0){
 if(![0,1].includes(offset))afFail('Invalid demo');
 const rows=[[AFTERNOON_SYNTHETIC_STORE,'7-Day Pre-Production Summary','2030-01-01T12:00:00'],['Action Date','Action Daypart','Product Number','Product Name','Quantity','Inv. Unit','Special Instruction','Time (Hours)']];
 for(let i=offset;i<offset+7;i++)for(const [a,factor] of [['Morning',2],['Lunch',3]])for(let j=0;j<PRODUCTS.length;j++){const p=PRODUCTS[j];rows.push([nextDate('2030-01-07',i),a,p.id,p.name,((i+1)*(j+1)*factor/10).toFixed(2),p.unit,'7-Day Report','0.50'])}
 return rows.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
}

// Presentation names only. Never infer the environment from imported file names or runtime metadata.
export function backupFilenames(environment){
 if(environment!=='TEST'&&environment!=='PRODUCTION')throw Error('Invalid Prep backup environment');
 const test=environment==='TEST',prefix=test?'prep-test':'prep';
 return Object.freeze({morning:prefix+'-backup.json',beforeDelete:prefix+'-before-delete.json',beforeClear:prefix+'-before-clear.json',afternoon:test?'prep-afternoon-TEST-draft.json':'prep-afternoon-field-trial.json',synthetic:'prep-afternoon-SYNTHETIC-draft.json'});
}
