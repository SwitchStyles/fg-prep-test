import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync('public/'+p);
test('Icon isolation R1: scoped versioned browser icons, artwork integrity, fallbacks, unchanged PWA identity and offline coverage',()=>{
 const html=read('index.html').toString();
 assert.ok(html.includes('<link rel="icon" type="image/x-icon" href="./favicon.ico"><link rel="icon" type="image/png" sizes="192x192" href="./prep-test-favicon-r1.png"><link rel="apple-touch-icon" sizes="180x180" href="./prep-test-touch-r1.png">'));
 assert.deepEqual(read('prep-test-favicon-r1.png'),read('icon-192.png'));
 const touch=read('prep-test-touch-r1.png');assert.equal(touch.readUInt32BE(16),180);assert.equal(touch.readUInt32BE(20),180);assert.deepEqual(touch,read('apple-touch-icon.png'));
 assert.deepEqual(touch,read('icon-180.png'));
 const ico=read('favicon.ico');assert.equal(ico.readUInt16LE(0),0);assert.equal(ico.readUInt16LE(2),1);assert.ok(ico.readUInt16LE(4)>=2);
 assert.deepEqual(JSON.parse(read('manifest.webmanifest')),{"id":"./","name":"Prep Calculator TEST","short_name":"Prep TEST","description":"Seven-day ingredient-specific prep calculator","start_url":"./","scope":"./","display":"standalone","background_color":"#f5f4f2","theme_color":"#c41425","icons":[{"src":"icon-192.png","sizes":"192x192","type":"image/png","purpose":"any"},{"src":"icon-512.png","sizes":"512x512","type":"image/png","purpose":"any"},{"src":"icon-maskable-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]});
 const stamp=fs.readFileSync('scripts/stamp.mjs','utf8');assert.ok(stamp.includes("cpSync('public','_site',{recursive:true})"));for(const f of ["prep-test-favicon-r1.png","prep-test-touch-r1.png","apple-touch-icon.png","favicon.ico"])assert.ok(fs.existsSync('public/'+f));
});
