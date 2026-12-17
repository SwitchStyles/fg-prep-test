export default Object.freeze({id:'prep',name:'Prep Calculator',version:'1.1.0',contract:1,storageSchema:1,backupSchema:1,capabilities:Object.freeze(['offline','backup','calculate']),releaseNotes:'TEST Revision 1: daily and weekly Print / PDF, offline exports and native sharing; unchanged calculation and storage contracts.'});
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

import {rowsFor,weekly,weekDates,dateKey} from './calculator.mjs';

// Reports are presentation-only snapshots: never recalculate or write operational state.
export const reportNumber=n=>n===null?'—':Number(n.toFixed(4)).toLocaleString('en-US',{maximumFractionDigits:4});
const displayDate=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric',year:'numeric'});
const shortDate=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'numeric',day:'numeric'});
export function dailyReport(state,date){
 if(!date||dateKey(date)!==date||!state.days[date])throw Error('No forecast imported for this date');
 return {kind:'daily',width:612,height:792,title:'DAILY PREP SHEET',subtitle:displayDate(date),filename:'Daily-Prep-'+date+'.pdf',date,
  headers:['Product','On hand','Prep','Unit'],
  rows:rowsFor(state.days[date]).map(r=>[r.name,reportNumber(r.onHand??0),reportNumber(r.prep),PREP_LABELS[r.id].unit]),
  notes:['Blank on hand is treated as zero.','Prepared by: ____________________________________']};
}
export function weeklyReport(state,start){
 if(!start||dateKey(start)!==start)throw Error('Select a seven-day period');
 const dates=weekDates(start),missing=dates.filter(d=>!state.days[d]);
 if(missing.length===7)throw Error('No forecast imported for this period');
 return {kind:'weekly',width:792,height:612,title:'7-DAY PREP PLAN',subtitle:displayDate(start)+' – '+displayDate(dates[6]),filename:'Weekly-Prep-'+start+'-to-'+dates[6]+'.pdf',dates,missing,
  headers:['Product / Unit',...dates.map(shortDate),'Total'],
  rows:weekly(state,'build',start).map(r=>[r.name+' · '+PREP_LABELS[r.id].unit,...r.values.map(reportNumber),reportNumber(r.total??r.values.reduce((sum,v)=>sum+(v??0),0))+(r.total===null?'*':'')]),
  notes:['Weekly build-to quantities · Prep Calculator',...(missing.length?['— = forecast not imported. * Partial total of available dates only.']:[])]};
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
