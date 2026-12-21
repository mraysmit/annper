import { readFileSync } from 'node:fs';
import { collection } from '../server/services/query.mjs';
import { key, clone } from '../server/domain/rules.mjs';
import { bootstrap } from '../server/services/identity.mjs';
import { dispatch } from '../server/services/dispatch.mjs';
import { issueSession } from '../server/services/identity.mjs';

const script=readFileSync(new URL('../../../prototype/config/workspace-sample.js',import.meta.url),'utf8');
const sample=JSON.parse(script.match(/^window\.ANNPER_WORKSPACE_SAMPLE = ([\s\S]*);\s*$/)[1]);
const kinds={grid:'grid',field:'record',masterDetail:'detail',treeDetail:'tree',junction:'junction',chart:'chart',action:'action'};
const types={currency:'decimal',number:'decimal',boolean:'flag',date:'date',datetime:'instant',textarea:'multiline'};
function field(f) {
  const options=sample.valueLists[f.valueList]?.filter(o=>o.active).map(o=>({key:o.value,label:o.label}));
  return {id:f.id,label:f.label,type:f.integer||['reserved','onHand','reorderAt','childCount'].includes(f.id)?'integer':types[f.type]??'text',
    required:!!f.required || f.id==='available',editable:f.writable!==false && (!f.computed||f.id==='available'),
    min:f.min,max:f.max,maxLength:f.maxLength,email:f.format==='email',lookup:f.lookup,
    options,default:f.default===undefined?undefined:String(f.default)};
}
function definition(app) {
  const screens=Object.values(sample.screenDefinitions).filter(s=>s.app===app.id).map(s=>{
    const kind=kinds[s.type];
    const commands=new Set();
    for (const role of app.roles) for(const [k,v] of Object.entries(role.permissions[s.id]??{})) if(v) commands.add(k);
    if(kind==='junction') { commands.delete('update'); commands.add('delete'); }
    return {id:s.id,title:s.caption,kind,fields:(s.detailFields??s.fields).map(field),commands:[...commands],
      scoped:s.id==='orders',master:kind==='detail'?'products':kind==='junction'?'customers':undefined,
      parent:kind==='detail'?'productId':kind==='junction'?'customer':undefined,
      prefix:{orders:'ORD',customers:'CUS',risks:'RSK'}[s.id],
      limits:s.id==='limitCheck'?sample.serverStandIn.actions['run-limit-check'].limits:undefined};
  });
  const roles=app.roles.map(r=>({id:r.id,active:r.active,
    hidden:r.fieldPolicies.filter(p=>p.read===false).map(p=>p.screenId+'.'+p.fieldId),
    permissions:Object.fromEntries(screens.map(s=>[s.id,s.commands.filter(k=>r.permissions[s.id]?.[k])]))}));
  const users=app.users.map(({subject,active,region,roles})=>({subject,active,region,roles}));
  users.push({subject:'reader',active:true,region:'UK',roles:[roles[0].id]},
    {subject:'inactive',active:false,region:'EU',roles:[roles[0].id]},
    {subject:'unassigned',active:true,region:'EU',roles:[]});
  return clone({app:app.id,title:app.name,screens,roles,users});
}
export const catalogue=Object.fromEntries(sample.applications.map(app=>[app.id,definition(app)]));
// Exercise the first two screens without making the expansion catalogue executable.
export function firstSlice(){
  const ops=clone(catalogue.ops);
  ops.screens=ops.screens.filter(s=>['orders','customers'].includes(s.id));
  for(const role of ops.roles)role.permissions=Object.fromEntries(ops.screens.map(s=>[s.id,role.permissions[s.id]]));
  return {ops};
}
export const people=['admin-a','admin-b','author','publisher','product','security','access-editor','tester','alex.smith','reader'];

function flatten(nodes,parent='') {
  return nodes.flatMap(({children=[],...r})=>[{...r,parent,childCount:children.length},...flatten(children,r.name)]);
}
export function initialize(db) {
  if(db.get('settings','initialized')) return;
  bootstrap(db,['admin-a','admin-b']);
  const a=issueSession(db,'admin-a',0), b=issueSession(db,'admin-b',0);
  for(const [target,role] of [['author','author'],['publisher','publish'],['product','Product'],
    ['security','Security'],['access-editor','security'],['tester','Test']]) {
    const ctx={db,catalogue,now:1};
    const p=dispatch(ctx,a.id,{type:'propose',app:'ops',target,role,reason:'Local setup'});
    dispatch(ctx,b.id,{type:'approveGrant',app:'ops',id:p.id,reason:'Local setup'});
  }
  db.transaction(()=>{
    db.remove('sessions',a.id); db.remove('sessions',b.id);
    for(const [source,records] of Object.entries(sample.dataSources)) {
      const app=source==='risks'?'risk':'ops';
      const screen=({stock:'inventory','customer-products':'associations','sales-summary':'sales'})[source]??source;
      const rows=screen==='regions'?flatten(records):records;
      for(const raw of rows) {
        const row={version:1,...raw};
        row.id??=screen==='sales'?row.month:key(row.customer,row.product);
        for(const f of catalogue[app].screens.find(s=>s.id===screen)?.fields??[]) {
          if(f.type==='decimal' && row[f.id]!=null) row[f.id]=String(row[f.id]);
        }
        db.put(collection(app,screen),row.id,row);
      }
    }
    db.put('settings','initialized',true);
  });
}
export function client(context,subject) {
  const session=issueSession(context.db,subject,context.now);
  return (type,params={})=>dispatch(context,session.id,{app:'ops',type,...params});
}
export function prepare(context,app='ops',edit) {
  const author=client(context,'author');
  if(!context.db.get('drafts',app)) author('create',{app});
  let d=author('draft',{app});
  if(edit) {
    author('edit',{app,draft:d.id,revision:d.revision,...edit});
    d=author('draft',{app});
  }
  const target={app,draft:d.id,revision:d.revision};
  const {digest}=author('validate',target);
  for (const [actor,role] of [['product','Product'],['security','Security'],['tester','Test']])
    client(context,actor)('review',{...target,digest,role,reason:'Reviewed candidate'});
  return {...target,digest,reason:'Release reviewed candidate'};
}
export function publish(context,app='ops',edit) {
  return client(context,'publisher')('publish',prepare(context,app,edit));
}
