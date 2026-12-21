import type {Phase, Dialog,Option,Value,EventData} from '../contracts/display.js';

export type Atom = string|boolean|number|null;
export type Values = Record<string,Atom>;
export type Column = { id:string;label:string;type:'integer'|'decimal'|'flag'|'date'|'instant'|'text'|'multiline';
  required:boolean;editable:boolean;options?:Option[];default?:string };
export type Row = { key:string;version:number;values:Values;group?:string };
export type Page = { title:string;version:string;screen:string;kind:'grid'|'record'|'action'|'chart'|'detail'|'tree'|'junction';
  commands:string[];columns:Column[];offset:number;total:number;rows:Row[];master?:string;masters:Option[];etag:string };
export type Menu = {version:string;name:string;screens:{id:string;title:string}[];applications?:{id:string;title:string}[]};
export type Receipt = { id:string;identity:string;screen:string;outcome:'pending'|'committed'|'conflict'|'rejected'|'cancelled';
  type:Pending['type'];format?:Pending['format'];effects?:'pending'|'complete';restricted?:boolean;
  reason?:string;field?:string;progress?:number;results?:string|number|{key:string;version:number;token:string}[] };
export type Draft = { original?:Row;raw:Record<string,Value>;revision:number;op:'insert'|'update'|'delete' };
export type Pending = {identity:string;revision:number;type:'change'|'action'|'output';format?:'print'|'export';id?:string;tokens?:string[]};
export type Tab = {
  id:string;app:string;screen:string;version:string;title:string;phase:Phase;page?:Page;
  offset:number;search:string;applied:string;sort?:string;desc?:boolean;master?:string;selected?:string;
  filtersOpen?:boolean;filters:Record<string,Value>;appliedFilters?:{criteria:Record<string,string>;groupBy?:string;fromDate?:string;hideCancelled:boolean};
  origin?:{id:string;revision:number;field:string};
  editing:boolean;edits:Record<string,Draft>;revision:number;pending?:Pending;message:string;
  changed:string[];errors:Record<string,string>;focus?:string;link?:string;expanded:string[];
  file?:{identity:string;format:'export'|'print'};latest?:Page;messages?:{text:string;read:boolean;id:string}[];
};
export type Prompt = Dialog & {instance:string;next:EventData};
export type Workspace = {app:string;menu?:Menu;tabs:Tab[];current:string;prompt?:Prompt};
export type StudioDraft = {id:string;revision:number;active?:string;checked:string|null;approvals:string[];
  applications:Menu['applications'];
  dependencies:{source:string;target:string}[];
  changed:string[];actions:string[];screens:{id:string;title:string;fields:Column[]}[];
  audit:{actor:string;event:string;at:number}[];scheduled?:number;users?:{subject:string;roles:string[];active:boolean}[]};
export type Grants = {current:{subject:string;role:string}[];pending:{id:string;target:string;role:string}[]};
export type Studio = {app:string;draft?:StudioDraft;screen:string;phase:Phase;message:string;
  page:string;inputs:Record<string,Value>;preview?:Column[];grants?:Grants;pane:'List'|'Preview'|'Edit';dialog?:Dialog};
export type Snapshot = {revision:number;subject:string;dark:boolean;workspace:Workspace;studio?:Studio;ended:boolean};
export type FileData = {headings:string[];types:string[];cells:Atom[][];format:'export'|'print'};
export function displayValue(value:Atom|undefined):Value {
  return typeof value==='boolean'?value:String(value??'');
}
export function selected(t:Tab) {return t.page?.rows.find(r=>r.key===t.selected);}
export function dirty(t:Tab) {return Object.keys(t.edits).length>0;}
