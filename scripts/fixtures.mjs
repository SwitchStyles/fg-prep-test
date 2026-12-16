import {writeFileSync} from 'node:fs';
import {PRODUCTS,weekDates} from '../public/calculator.mjs';
const values=[4.5,240,1.64,34.68,20,.96,4,10,6.3,200,8];
const csv=rows=>rows.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');
const store='SYNTHETIC-DEMO TEST STORE';
export const forecast=(start='2030-01-07',offset=0,storeName=store)=>csv([[storeName,'7-Day Pre-Production Summary','01/01/2030 12:00'],[],['Action Date','Product Number','Product Name','Quantity','Inv. Unit','Special Instruction','Time (Hours)'],...weekDates(start).flatMap((date,i)=>PRODUCTS.map((p,j)=>[date,p.id,p.name,Number((values[j]+i+offset).toFixed(2)),p.unit,'','']))]);
export const sales=(start='2030-01-07',storeName=store)=>{let dates=weekDates(start);return csv([[storeName,'Sales Forecast for Week Ending '+dates[6],'01/01/2030 12:00'],[],['','\nWeek Ending\n'+dates[6],...dates.map(d=>'14 %\n'+d)],[],['Total Forecasted Sales','7000',...dates.map((_,i)=>1000+i*100)]])}
if(process.argv[1]?.endsWith('fixtures.mjs')){writeFileSync('public/fixtures/forecast.csv',forecast());writeFileSync('public/fixtures/replacement.csv',forecast('2030-01-07',2));writeFileSync('public/fixtures/next-week.csv',forecast('2030-01-14'));writeFileSync('public/fixtures/sales.csv',sales())}
