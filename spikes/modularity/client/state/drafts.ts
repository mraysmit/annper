import {displayValue,selected} from './model.js';
import type {Column,Tab,Row,Draft,Values} from './model.js';
import type {Value} from '../contracts/display.js';

export function typed(field:Column,value:Value) {
  if(value==='') {
    if(field.required) throw Error('Required');
    return '';
  }
  if(field.type==='decimal' || field.type==='integer') {
    const text=String(value);
    if(!(field.type==='decimal'?/^-?(?:0|[1-9]\d{0,29})(?:\.\d{1,8})?$/:/^\d+$/).test(text)) throw Error('Invalid number');
    if(field.type==='integer') {
      if(!Number.isSafeInteger(Number(text))) throw Error('Out of range');
      return Number(text);
    }
    const normalized=text.includes('.')?text.replace(/0+$/,'').replace(/\.$/,''):text;
    return normalized==='-0'?'0':normalized;
  }
  if(field.type==='flag' && typeof value!=='boolean') throw Error('Invalid flag');
  if(field.type==='date' || field.type==='instant') {
    const date=new Date(String(value));
    if(!Number.isFinite(date.valueOf()) || (field.type==='date'?date.toISOString().slice(0,10)!==value:
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(String(value))||date.toISOString().slice(0,19)!==String(value).slice(0,19)))
      throw Error('Invalid date');
    if(field.type==='instant')return date.toISOString();
  }
  return value;
}

export function draft(row:Row|undefined,revision:number):Draft {
  return {original:row,raw:{},revision,op:row?'update':'insert'};
}
export function update(t:Tab,field:string,value:Value,rowKey?:string) {
  const f=t.page?.columns.find(c=>c.id===field&&c.editable);
  if(!f || t.pending) return;
  const row=rowKey?t.page?.rows.find(r=>r.key===rowKey):selected(t);
  if(rowKey&&!row) return;
  const key=row?.key??'new';
  const edit=t.edits[key]??draft(row,0);
  edit.revision=++t.revision;
  edit.raw[field]=value;
  if(row) {
    const original=row.values[field];
    try {
      if(original===typed(f,value) || (original!=null && displayValue(original)===value)) delete edit.raw[field];
    } catch { /* keep the text for correction */ }
  }
  if(row&&!Object.keys(edit.raw).length) delete t.edits[key];
  else t.edits[key]=edit;
  delete t.errors[field];
}

export function submission(t:Tab) {
  t.errors={};
  const changes=Object.entries(t.edits).map(([key,edit],i)=>{
    const values:Values={};
    if(edit.op!=='delete') for(const f of t.page!.columns.filter(c=>c.editable)) {
      const raw=edit.raw[f.id]??(edit.op==='insert'?f.default:undefined);
      if(raw===undefined && (edit.op!=='insert'||!f.required)) continue;
      try { values[f.id]=typed(f,raw??''); }
      catch(e) { t.errors[f.id]=(e as Error).message; }
    }
    return {op:edit.op,token:'row-'+i,key:edit.original?.key,version:edit.original?.version,values};
  });
  t.focus=Object.keys(t.errors)[0];
  if(t.focus) return;
  return changes;
}
