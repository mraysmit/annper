export type Phase = 'loading'|'empty'|'ready'|'busy'|'invalid'|'refused'|'stale'|'conflict'|'pending'|'recovery';
export type Option = Readonly<{key:string;label:string}>;
export type Value = string|boolean;
export type CommandKey = 'chooseApp'|'chooseScreen'|'selectTab'|'duplicate'|'detach'|'close'|'logout'|'theme'
  |'selectRow'|'sort'|'new'|'edit'|'save'|'discard'|'delete'|'refresh'|'previous'|'next'|'search'|'clear'
  |'run'|'status'|'cancel'|'export'|'print'|'download'|'master'|'messages'|'read'|'add'|'remove'
  |'validate'|'review'|'publish'|'schedule'|'withdraw'|'rollback'|'undo'|'redo'|'preview'|'property'|'page'
  |'propose'|'approveGrant'|'revoke'|'assign'|'import'|'recover'|'expand'|'reloadLatest'|'revise'
  |'filters'|'browse'|'pick';
export type Action = Readonly<{key:CommandKey;label:string;target?:string;disabled?:boolean;active?:boolean;hint?:string}>;
export type Field = Readonly<{id:string;label:string;control:'text'|'multiline'|'flag'|'date'|'select'|'instant';
  value:Value;command?:CommandKey;options?:readonly Option[];readOnly?:boolean;required?:boolean;problem?:string;row?:string}>;
export type Line = Readonly<{key:string;cells:readonly string[];group?:string;selected?:boolean;changed?:boolean;fields?:readonly Field[]}>;
export type Table = Readonly<{columns:readonly Option[];rows:readonly Line[];count:string;sortable:boolean}>;
export type Body =
  | {kind:'grid'|'detail'|'junction'|'tree';table:Table}
  | {kind:'record'|'action';fields:readonly Field[]}
  | {kind:'chart';table:Table;series:readonly {label:string;value:number;maximum:number}[]}
  | {kind:'studio';version:string;sections:readonly Action[];fields:readonly Field[];lines:readonly string[];
     preview?:readonly Field[];pane:'List'|'Preview'|'Edit'};
export type Choice = 'Save'|'Discard'|'Cancel'|'Confirm'|'Reload'|'Keep';
export type Dialog = Readonly<{id:string;title:string;text:string;choices:readonly Choice[]}>;
export type Display = Readonly<{
  instance:string;revision:number;title:string;area:string;subject:string;phase:Phase;
  nav:readonly Action[];tabs:readonly Action[];commands:readonly Action[];fields:readonly Field[];
  body:Body;feedback:string;dialog?:Dialog;focus?:string;dark:boolean;
}>;
export type EventData =
  | {kind:'input';field:string;value:Value;row?:string}
  | {kind:'command';key:CommandKey;target?:string}
  | {kind:'answer';prompt:string;choice:Choice};
export type Intent = EventData & {instance:string;revision:number};
export type Emit = (intent:Intent)=>void;
export function freeze<T>(data:T):T {
  if(data && typeof data==='object') {
    for(const item of Object.values(data)) freeze(item);
    Object.freeze(data);
  }
  return data;
}
