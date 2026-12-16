import descriptor from './module.mjs';
import {validate,exact,fail} from './calculator.mjs';
export function encodeBackup(data){return {format:'fg-calculator-backup',module:descriptor.id,schema:descriptor.backupSchema,data:validate(data)}}
export function decodeBackup(v){exact(v,['format','module','schema','data'],'backup');if(v.format!=='fg-calculator-backup'||v.module!==descriptor.id||v.schema!==1)fail('Incompatible Prep backup');return validate(v.data)}
export function parseBackup(text){if(typeof text!=='string'||text.length>10e6)fail('Invalid backup size');return decodeBackup(JSON.parse(text))}
