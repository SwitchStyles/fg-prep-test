import {PRODUCTS,dateKey,weekDates,fail,cleanText,num} from './calculator.mjs';
export function readCSV(text){
 if(typeof text!=='string'||text.length>2e6||text.includes('\0'))fail('Invalid CSV file');
 let rows=[],row=[],field='',quoted=false,closed=false;
 const end=()=>{row.push(field);field='';closed=false};
 const line=()=>{end();if(row.some(v=>v.trim()!==''))rows.push(row);row=[]};
 text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}else field+=c;continue}
 if(c===',' ){end();continue}if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;line();continue}
 if(c==='"'&&!field&&!closed){quoted=true;continue}if(closed||c==='"')fail('Malformed quoted CSV');field+=c;
 }if(quoted)fail('Unclosed CSV quote');if(row.length||field||closed)line();return rows;
}
function meta(rows,kind){const m=rows[0];if(!m||m.length!==3||!cleanText(m[0],200)||!m[1].includes(kind)||!cleanText(m[2]))fail('Wrong or missing report metadata');return {store:m[0].trim(),source:m[2].trim()}}
function number(v,{currency=false}={}){let s=v.trim();if(currency)s=s.split(/\r?\n/)[0].replace(/^\$/,'').trim();if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s))fail('Invalid numeric value');let n=Number(s.replaceAll(',',''));if(!num(n,currency?1e9:1e8))fail('Quantity out of range');return n}
export function parseForecast(text){
 const rows=readCSV(text),m=meta(rows,'7-Day Pre-Production Summary'),h=rows[1]?.map(x=>x.trim());
 if(!h||h.length!==7||new Set(h).size!==7||!['Action Date','Product Number','Product Name','Quantity','Inv. Unit','Special Instruction','Time (Hours)'].every(x=>h.includes(x)))fail('Missing or invalid report columns');
 const ix=x=>h.indexOf(x),days={};
 const records=rows.slice(2);if(records.at(-1)?.length===1&&/^Summarize by Action Date: Yes;\s*Filter By: Category: [^;]+;\s*$/.test(records.at(-1)[0]))records.pop();
 for(const r of records){if(r.length!==7)fail('Invalid report row');const date=dateKey(r[ix('Action Date')]),id=r[ix('Product Number')].trim(),p=PRODUCTS.find(x=>x.id===id);
 if(!p)fail('Unknown ingredient: '+id);if(r[ix('Inv. Unit')].trim()!==p.unit)fail('Incorrect unit for '+id);if(!r[ix('Product Name')].trim())fail('Missing ingredient name');
 const d=days[date]??(days[date]={});if(Object.hasOwn(d,id))fail('Duplicate date/product');d[id]=number(r[ix('Quantity')]);
 }const dates=Object.keys(days).sort();if(dates.length!==7||weekDates(dates[0]).some(d=>!days[d]))fail('Expected seven consecutive dates');
 if(dates.some(d=>PRODUCTS.some(p=>!Object.hasOwn(days[d],p.id))))fail('Missing ingredient for date');
 return {...m,start:dates[0],days};
}
export function parseSales(text){const rows=readCSV(text),m=meta(rows,'Sales Forecast for Week Ending'),header=rows.find(r=>r.length===9&&r[1].includes('Week Ending')),line=rows.filter(r=>r[0]==='Total Forecasted Sales');if(!header||line.length!==1||line[0].length!==9)fail('Missing sales forecast');let dates=header.slice(2).map(x=>dateKey(x.trim().split(/\r?\n/).at(-1)));if(weekDates(dates[0]).some((d,i)=>d!==dates[i]))fail('Invalid sales dates');if(dateKey(header[1].trim().split(/\r?\n/).at(-1))!==dates[6])fail('Incorrect sales week ending');return {...m,start:dates[0],days:Object.fromEntries(dates.map((d,i)=>[d,number(line[0][i+2],{currency:true})]))}}
