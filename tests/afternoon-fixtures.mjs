import {deflateRawSync} from 'node:zlib';
import {PRODUCTS,nextDate} from '../public/calculator.mjs';
export const baseDate='2030-01-07',syntheticStore='SYNTHETIC-DEMO TEST STORE';
export const quantity=(i,j,action,revision=0)=>((i+1)*(j+1)*(action==='Morning'?2:3)+revision)/10;
export function rows({offset=0,kind='split',stamp='2030-01-01T12:00:00',store=syntheticStore,revision=0}={}){
 const head=['Action Date',...(kind==='split'?['Action Daypart']:[]),'Product Number','Product Name','Quantity','Inv. Unit','Special Instruction','Time (Hours)'];
 const out=[[store,'7-Day Pre-Production Summary',stamp],head];
 for(let i=offset;i<offset+7;i++)for(const a of kind==='split'?['Lunch','Morning']:['total'])for(let j=0;j<PRODUCTS.length;j++){
  const p=PRODUCTS[j],q=a==='total'?quantity(i,j,'Morning',revision)+quantity(i,j,'Lunch',revision):quantity(i,j,a,revision);
  out.push([nextDate(baseDate,i),...(kind==='split'?[a]:[]),p.id,p.name,q.toFixed(2),p.unit,'7-Day Report','0.50']);
 }
 out.push(['Summarize by Action Date: '+(kind==='split'?'No':'Yes')+';\nFilter By: Category: Food COGS - Food; ']);return out;
}
export const csv=(o={})=>rows(o).map(r=>r.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const excelDate=d=>(Date.parse(d+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000;
const crc32=b=>{let n=0xffffffff;for(const v of b){n^=v;for(let j=0;j<8;j++)n=(n>>>1)^(n&1?0xedb88320:0)}return(n^0xffffffff)>>>0};
export function zip(entries,compress=true){
 const chunks=[],central=[];let offset=0;
 for(const [name,value] of Object.entries(entries)){
  const n=Buffer.from(name),u=Buffer.from(value),p=compress?deflateRawSync(u):u,c=crc32(u);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(compress?8:0,8);local.writeUInt32LE(c,14);local.writeUInt32LE(p.length,18);local.writeUInt32LE(u.length,22);local.writeUInt16LE(n.length,26);
  const cd=Buffer.alloc(46);cd.writeUInt32LE(0x02014b50);cd.writeUInt16LE(20,4);cd.writeUInt16LE(20,6);cd.writeUInt16LE(compress?8:0,10);cd.writeUInt32LE(c,16);cd.writeUInt32LE(p.length,20);cd.writeUInt32LE(u.length,24);cd.writeUInt16LE(n.length,28);cd.writeUInt32LE(offset,42);
  chunks.push(local,n,p);central.push(cd,n);offset+=local.length+n.length+p.length;
 }
 const dir=Buffer.concat(central),end=Buffer.alloc(22),count=Object.keys(entries).length;end.writeUInt32LE(0x06054b50);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...chunks,dir,end]);
}
export function workbookParts(o={}){
 const all=rows(o),split=o.kind!=='summary',cols=split?[1,2,3,6,7,8,9,11]:[1,2,3,6,7,8,10],r=all.map((row,i)=>{
  const map=i===0?[1,5,split?10:9]:row.length===1?[1]:cols;
  const cells=row.map((v,j)=>{const addr=String.fromCharCode(65+map[j])+(i+1);
   if(i===0&&j===2){const time=new Date(v+'Z').getTime();return '<c r="'+addr+'"><v>'+((time-Date.UTC(1899,11,30))/86400000)+'</v></c>'}
   if(i>1&&j===0&&row.length>1)return '<c r="'+addr+'"><v>'+excelDate(v)+'</v></c>';
   return '<c r="'+addr+'" t="inlineStr"><is><r><t xml:space="preserve">'+xml(v)+'</t></r></is></c>';
  }).join('');
  return '<row r="'+(i+1)+'">'+cells+'</row>';
 }).join('');
 return {'xl/workbook.xml':'<workbook><sheets><sheet name="7-Day Pre-Production Summary" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':'<worksheet><dimension ref="A1"/><sheetData>'+r+'</sheetData></worksheet>'};
}
export const xlsx=(o={},compress=true)=>zip(workbookParts(o),compress);
