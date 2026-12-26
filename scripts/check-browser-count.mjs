import {readFileSync} from 'node:fs';
const {stats}=JSON.parse(readFileSync('test-results/browser.json','utf8'));
if(stats.expected!==181||stats.unexpected!==0||stats.flaky!==0||stats.skipped!==0)throw Error(JSON.stringify(stats));
console.log('181/181 passed; zero skipped, failed, or flaky');

