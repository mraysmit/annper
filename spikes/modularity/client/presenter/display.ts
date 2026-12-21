import {freeze} from '../contracts/display.js';
import type {Display,Body,Field,Action,CommandKey,Line,Table,Value} from '../contracts/display.js';
import type {Snapshot,Column,Tab,Row,Studio} from '../state/model.js';
import {dirty,selected,displayValue} from '../state/model.js';

const button=(key:CommandKey,label:string,target?:string,disabled=false,active=false):Action=>({key,label,target,disabled,active});
const input=(id:string,label:string,value:Value='',control:Field['control']='text'):Field=>({id,label,value,control});
function field(c:Column,value:Value,readOnly:boolean,problem?:string,row?:string):Field {
  return {id:c.id,label:c.label,value,options:c.options,required:c.required,readOnly,problem,row,
    control:c.options?'select':c.type==='decimal'||c.type==='integer'?'text':c.type};
}
function values(t:Tab,row?:Row):Field[] {
  const draft=t.edits[row?.key??'new'];
  return t.page!.columns.map(c=>field(c,draft?.raw[c.id]??displayValue(row?row.values[c.id]:c.default),
    !c.editable||!!t.pending||t.phase==='conflict'||t.phase==='loading'||(!t.editing&&t.page!.kind!=='action'),t.errors[c.id]));
}
function cell(r:Row,c:Column) {
  const value=r.values[c.id];
  return c.options?.find(x=>x.key===value)?.label??String(value??'');
}
function pageBody(t:Tab,commands:Action[],fields:Field[]):Body {
  const p=t.page!;
  const row=selected(t),locked=!!t.pending||t.phase==='loading'||t.phase==='busy'||t.phase==='conflict';
  const supports=(k:string)=>p.commands.includes(k);
  if(p.kind!=='action') {
    commands.push(button('refresh','Refresh',undefined,locked));
    if(p.kind!=='record'&&!t.editing) {
      fields.push(input('search','Search',t.search));
      commands.push(button('search','Search rows',undefined,locked),button('clear','Clear criteria',undefined,locked));
      if(t.screen==='orders'){
        commands.push(button('filters',t.filtersOpen?'Hide filters':'Filters',undefined,locked));
        if(t.filtersOpen) {
          const parts=p.columns.filter(c=>['status','region','customer'].includes(c.id)&&c.options);
          for(const c of parts)fields.push({...input('filter.'+c.id,c.label,t.filters[c.id],'select'),options:c.options});
          fields.push(input('filter.fromDate','Ordered since',t.filters.fromDate,'date'),
            input('filter.hideCancelled','Hide cancelled',t.filters.hideCancelled??false,'flag'),
            {...input('filter.groupBy','Group by',t.filters.groupBy,'select'),options:parts.map(c=>({key:c.id,label:c.label}))});
        }
      }
    }
    if(p.kind==='record'||p.total>50) {
      commands.push(button('previous','Previous',undefined,locked||!p.total||p.kind!=='record'&&!p.offset),
        button('next','Next',undefined,locked||!p.total||p.kind!=='record'&&p.offset+50>=p.total));
    }
    if(p.masters.length) fields.push({...input('master','Master',p.master??'','select'),command:'master',options:p.masters,readOnly:locked});
    if(supports('update')&&p.kind!=='detail'&&!t.editing)commands.push(button('edit','Edit',undefined,locked||!row));
    if(supports('insert')&&p.kind!=='junction'&&!t.editing)commands.push(button('new','New',undefined,locked));
    if(supports('delete')&&p.kind!=='junction'&&!t.editing)commands.push(button('delete','Delete',undefined,locked||!row));
    if(t.editing||p.kind==='detail')commands.push(button('save','Save',undefined,locked||!dirty(t)),button('discard','Discard',undefined,locked));
    if(t.screen==='orders'&&t.editing)commands.push(button('browse','Browse customers',undefined,locked));
    if(t.origin)commands.unshift(button('pick','Use this customer',undefined,locked||!row||dirty(t)));
    if(p.kind==='junction') {
      const products=p.columns.find(c=>c.id==='product')?.options??[];
      if(supports('insert')) {
        fields.push({...input('link','Available product',t.link??'','select'),options:products.filter(o=>!p.rows.some(r=>r.values.product===o.key)),readOnly:locked});
        commands.push(button('add','Assign',undefined,locked||!t.link));
      }
      if(supports('delete')) commands.push(button('remove','Remove',undefined,locked||!row));
    }
    if(supports('export'))commands.push(button('export','Export all',undefined,locked));
    if(supports('print'))commands.push(button('print','Prepare print',undefined,locked));
  } else commands.push(button('run','Run',undefined,locked));
  if(t.pending)commands.unshift(button('status','Check status',undefined,t.phase==='busy'),button('cancel','Cancel request',undefined,t.phase==='busy'));
  if(t.phase==='conflict')commands.unshift(button('reloadLatest','Reload latest'),button('revise','Revise changes',undefined,!t.latest));
  for(const item of t.messages??[])if(!item.read)commands.unshift(button('read','Mark read · '+item.text,item.id));
  if(t.file)commands.push(button('download',t.file.format==='print'?'Print':'Download CSV'));
  if(p.kind==='action'||p.kind==='record'||t.editing) return {kind:p.kind==='action'?'action':'record',
    fields:row||t.editing||p.kind==='action'?values(t,row):[]};
  const edited=p.kind==='detail'&&supports('update');
  const columns=p.columns.filter(c=>!edited||!c.editable);
  const rows:Line[]=p.rows.filter(r=>{
    if(p.kind!=='tree')return true;
    let ancestor=r.values.parent;
    for(let level=0;ancestor&&level<p.rows.length;level++){
      const node=p.rows.find(x=>x.values.name===ancestor);
      if(!node || !t.expanded.includes(node.key))return false;
      ancestor=node.values.parent;
    }
    return true;
  }).map(r=>({
    key:r.key,group:r.group,cells:columns.map(c=>cell(r,c)),selected:r.key===t.selected,changed:t.changed.includes(r.key),
    fields:edited?p.columns.filter(c=>c.editable).map(c=>field({...c,label:c.label+' for '+r.values.warehouse},
      t.edits[r.key]?.raw[c.id]??displayValue(r.values[c.id]),locked,t.errors[c.id],r.key)):undefined
  }));
  const table:Table={columns:columns.map(c=>({key:c.id,label:c.label})),rows,count:p.total+(p.total===1?' row':' rows'),sortable:p.kind!=='tree'};
  if(p.kind==='chart') {
    const maximum=Math.max(1,...p.rows.map(r=>Number(r.values.actual)));
    return {kind:'chart',table,series:p.rows.map(r=>({label:String(r.values.month),value:Number(r.values.actual),maximum}))};
  }
  return {kind:p.kind,table};
}
const areas=['All applications','Overview','Application','Navigation','Screen designer','DataClasses','Connections',
  'Value lists','Application roles','Application users','Validation','Impact analysis','Versions & publish','Audit history',
  'Studio users','Studio roles','Reports & export','System'];
function author(s:Studio,commands:Action[]):Extract<Body,{kind:'studio'}> {
  const d=s.draft,v=s.inputs,fields:Field[]=[],lines:string[]=[],sections:Action[]=[];
  const area=s.page;
  const add=(key:CommandKey,label:string)=>commands.push(button(key,label));
  if(d) {
    if(area==='Screen designer') {
      for(const p of ['List','Preview','Edit'])commands.push(button('page',p,p,false,s.pane===p));
      if(s.pane==='List')sections.push(...d.screens.map(x=>button('chooseScreen',x.title,x.id,false,s.screen===x.id)));
      if(s.pane==='Edit') {
        fields.push({...input('title','Caption',v.title),readOnly:!d.actions.includes('edit')||!!v.field});
        if(d.actions.includes('edit')){
          const options=d.screens.find(x=>x.id===s.screen)?.fields.map(c=>({key:c.id,label:c.label}));
          fields.push({...input('field','Field to rename',v.field,'select'),options,command:'pick'});
          if(v.field)fields.push(input('label','Field label',v.label));
          add('property',v.field?'Save field label':'Save caption');
        }
        for(const k of ['undo','redo'] as const) if(d.actions.includes(k))add(k,k==='undo'?'Undo':'Redo');
        lines.push(...(d.screens.find(x=>x.id===s.screen)?.fields.map(c=>c.label+' · '+c.type)??[]));
      }
      if(s.pane==='Preview'){fields.push(input('target','Preview subject',v.target));add('preview','Inspect preview');}
    } else if(area==='Versions & publish'||area==='Validation'){
      lines.push('Checks · '+(d.checked??'Pending'),'Approvals · '+d.approvals.join(', '));
      if(d.scheduled)lines.push('Scheduled · '+new Date(d.scheduled).toISOString());
      fields.push(input('reason','Reason',v.reason));
      for(const k of d.actions) {
        if(['Product','Security','Test'].includes(k))commands.push(button('review','Approve '+k,k));
        if(k==='validate')add(k,'Validate');
        if(k==='publish')add(k,'Publish');
        if(k==='schedule'){fields.push(input('due','Schedule time (ISO with zone)',v.due));add(k,'Schedule');}
        if(k==='rollback'||k==='withdraw')add(k,k==='rollback'?'Roll back':'Withdraw');
      }
    } else if(area==='Audit history')lines.push(...d.audit.map(a=>new Date(a.at).toISOString()+' · '+a.actor+' · '+a.event));
    else if(area==='Impact analysis'){
      if(!d.changed.length)lines.push('No changes since activation');
      for(const k of d.changed)lines.push('Changed · '+k);
      for(const dep of d.dependencies)lines.push(dep.source+' uses '+dep.target);
    }
    else if(area==='Application users'||area==='Application roles'){
      lines.push(...(d.users??[]).map(x=>x.subject+' · '+x.roles.join(', ')));
      if(d.actions.includes('assign')){
        fields.push(input('target','Subject',v.target),input('membership','Application roles',v.membership),input('enabled','Active',v.enabled??false,'flag'));
        add('assign','Set roles');
      }
    } else if(area==='Application'&&d.actions.includes('import')) {
      fields.push(input('json','Candidate JSON',v.json,'multiline'));add('import','Stage import');
    } else if(area==='Reports & export')lines.push(...d.screens.filter(x=>x.fields.length).map(x=>x.title+' · '+x.fields.length+' fields'));
    else if(area==='DataClasses'||area==='Value lists') {
      for(const x of d.screens) for(const c of x.fields) {
        if(area==='DataClasses')lines.push(x.id+' · '+c.id+' · '+c.type);
        else if(c.options)lines.push(c.label+' · '+c.options.map(o=>o.label).join(', '));
      }
    } else if(area==='Connections')lines.push('Provider registration requires a qualified database adapter.');
    else if(area==='System')lines.push('Live platform access is administered separately.');
    else if(area==='All applications')sections.push(...(d.applications??[]).map(x=>button('chooseApp',x.title,x.id,false,x.id===s.app)));
    else if(area==='Navigation')sections.push(...d.screens.map(x=>button('chooseScreen',x.title,x.id,false,x.id===s.screen)));
    else lines.push(...d.screens.map(x=>x.title+' · '+x.id));
  }
  if(s.grants && ['Studio users','Studio roles'].includes(area)){
    lines.push(...s.grants.current.map(g=>g.subject+' · '+g.role));
    fields.push(input('target','Subject',v.target),input('role','Studio role',v.role),input('reason','Reason',v.reason));
    add('propose','Propose grant');add('revoke','Revoke');
    sections.push(...s.grants.pending.map(g=>button('approveGrant','Approve '+g.target+' · '+g.role,g.id)));
  }
  return {kind:'studio',version:'Version · '+(d?.active??'Unpublished')+' · Revision '+(d?.revision??0),
    sections,fields,lines,pane:s.pane,preview:area==='Screen designer'&&s.pane==='Preview'?s.preview?.map(c=>field(c,'',true)):undefined};
}

export function present(state:Snapshot):Display {
  const w=state.workspace,s=state.studio,t=w.tabs.find(x=>x.id===w.current);
  const commands:Action[]=[],fields:Field[]=[];
  const app=s?.app??w.app;
  const nav:Action[]=(s?.draft?.applications??w.menu?.applications??[]).map(x=>button('chooseApp',x.title,x.id,false,x.id===app));
  let body:Body={kind:'record',fields:[]};
  if(s) {
    nav.push(...areas.map(a=>button('page',a,a,false,s.page===a)));
    body=author(s,commands);
    commands.push(button('refresh','Reload'));
  } else if(!state.ended) {
    nav.push(...(w.menu?.screens??[]).map(x=>button('chooseScreen',x.title,x.id,false,t?.screen===x.id)));
    if(t?.page)body=pageBody(t,commands,fields);
    else if(t?.pending)commands.push(button('status','Check status',undefined,t.phase==='busy'));
    else commands.push(button('refresh','Reload'));
    if(t)commands.push(button('duplicate','Duplicate'),button('detach','Detach'),button('recover','Recent operation'),
      button('messages','Messages'),button('close','Close tab'));
  }
  if(!state.ended)commands.push(button('theme','Theme'),button('logout','Sign out'));
  const prompt=w.prompt;
  return freeze({revision:state.revision,instance:s?.app??w.current,subject:state.subject,dark:state.dark,
    area:s?'Studio':'Workspace',title:state.ended?'Signed out':s?.page??t?.title??w.menu?.name??'Loading',
    phase:s?.phase??t?.phase??(state.ended?'empty':w.menu?'ready':'loading'),
    feedback:s?.message??t?.message??'',commands,nav,fields,body,focus:t?.focus,
    tabs:w.tabs.map(x=>button('selectTab',x.title+(dirty(x)?' *':''),x.id,false,x.id===w.current)),
    dialog:s?.dialog??(prompt?{id:prompt.id,title:prompt.title,text:prompt.text,choices:prompt.choices}:undefined)});
}
