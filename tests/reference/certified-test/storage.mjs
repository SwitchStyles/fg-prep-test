import {initial,validate,clone,fail} from './calculator.mjs';
import {encodeBackup,decodeBackup} from './backup.mjs';
export const DB_NAME='fg-standalone-test-module-prep';
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
export async function openStorage(){
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>r.result.createObjectStore('records');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Storage blocked'))});
 db.onversionchange=()=>db.close();
 const read=k=>req(db.transaction('records').objectStore('records').get(k));
 let current=await read('state')??{rev:0,data:initial()},tail=Promise.resolve(),pending=0,failure=null;
 validate(current.data);
 const writer=crypto.randomUUID(),key=DB_NAME+':pending';
 async function commit(data,snapshot=false){
  data=validate(data);pending++;
  const op=tail.then(async()=>{
   if(failure)throw failure;
   if(snapshot&&JSON.stringify(data)===JSON.stringify(current.data))fail('Backup already imported');
   const base=current.rev,next={rev:base+1,data,writer};
   sessionStorage.setItem(key,JSON.stringify({base,next,snapshot}));
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('records','readwrite'),store=tx.objectStore('records'),r=store.get('state');let reason;
    r.onsuccess=()=>{if((r.result?.rev??0)!==base){reason=Error('Newer data exists in another window; save blocked');tx.abort();return}if(snapshot)store.put(current,'recovery');store.put(next,'state')};
    tx.oncomplete=resolve;tx.onabort=()=>reject(reason??tx.error??Error('Save aborted'));tx.onerror=()=>{};
   });
   const check=await read('state');if(check.rev!==next.rev||check.writer!==writer||JSON.stringify(check.data)!==JSON.stringify(data))fail('Save verification failed');
   current=check;sessionStorage.removeItem(key);return clone(current.data);
  });tail=op.catch(e=>{if(e.message!=='Backup already imported')failure=e}).finally(()=>pending--);return op;
 }
 const saved=sessionStorage.getItem(key);
 if(saved){const j=JSON.parse(saved);if(current.rev===j.next.rev&&current.writer===j.next.writer&&JSON.stringify(current.data)===JSON.stringify(j.next.data))sessionStorage.removeItem(key);else{if(current.rev!==j.base)fail('Pending save conflicts with newer data; no data overwritten');await commit(j.next.data,j.snapshot)}}
 return {get data(){return clone(current.data)},get pending(){return pending},get revision(){return current.rev},save:commit,backup:()=>encodeBackup(current.data),restore:v=>commit(decodeBackup(v),true),recovery:async()=>{const r=await read('recovery');return r?encodeBackup(r.data):null},flush:async()=>{await tail;if(failure)throw failure},close:()=>db.close()};
}
