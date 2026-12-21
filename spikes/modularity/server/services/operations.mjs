import { id, key, digest, record, requireThat, token, parse, units, Refusal } from '../domain/rules.mjs';
import { authorize, collection, options, query } from './query.mjs';
import { audit } from './identity.mjs';

function nextKey(db,group,prefix) {
  let counter=db.get('sequences',group);
  if(!counter) counter={value:Math.max(0,...db.all(group).map(r=>Number(r.id.split('-').at(-1))||0))};
  counter.value++;
  db.put('sequences',group,counter);
  return prefix+'-'+String(counter.value).padStart(3,'0');
}
function validate(ctx,access,values,existing={}) {
  requireThat(record(values),'values');
  const result={...existing};
  for(const name of Object.keys(values))
    requireThat(access.fields.some(f=>f.editable && f.id===name),'field');
  for(const f of access.fields.filter(f=>f.editable)) {
    const submitted=Object.hasOwn(values,f.id);
    if(!submitted && existing.id) continue;
    const raw=submitted ? values[f.id] : f.default;
    const value=parse(f,raw);
    if(value!==undefined) result[f.id]=value;
    if(f.lookup && value!=null) requireThat(options(ctx,access,f).some(o=>o.key===value),'reference',f.id);
  }
  return result;
}
function change(ctx,cmd,access) {
  const {db,subject,now,app}=ctx, {group,screen,visible,allowed}=access;
  const targets=new Set(), tokens=new Set(), batch=cmd.changes;
  requireThat(Array.isArray(batch) && batch.length && batch.length<=500,'batch');
  const plans=batch.map(c=>{
    requireThat(record(c)&&['insert','update','delete'].includes(c.op)&&allowed(c.op));
    requireThat(token(c.token)&&!tokens.has(c.token),'duplicate-token');
    tokens.add(c.token);
    const insert=c.op==='insert', link=screen.kind==='junction';
    if(link) {
      requireThat(token(c.key?.customer)&&token(c.key?.product),'key');
      requireThat(c.key.customer===cmd.master,'master');
    } else requireThat(insert ? c.key==null : token(c.key),'key');
    const target=link ? key(c.key.customer,c.key.product) : c.key;
    if(target) {
      requireThat(!targets.has(target),'duplicate-target');
      targets.add(target);
    }
    return {c,target,insert,link};
  });
  const results=[];
  for(const {c,target,insert,link} of plans) {
    const rowId=target ?? nextKey(db,group,screen.prefix);
    const current=db.get(group,rowId);
    if(insert) requireThat(!current || (link && current.deletedAt),'conflict');
    else requireThat(visible(current) && Number.isSafeInteger(c.version) && current.version===c.version,'conflict');
    let row;
    if(c.op==='delete') {
      if(screen.id==='customers') {
        for(const dependent of ['orders','associations']) requireThat(!db.all(collection(app,dependent))
          .some(r=>!r.deletedAt&&r.customer===rowId),'relationship');
      }
      row={...current,deletedAt:now};
    } else if(link) {
      requireThat(insert,'link');
      row=validate(ctx,access,{customer:c.key.customer,product:c.key.product});
    } else {
      row=validate(ctx,access,c.values,insert?{}:current);
      requireThat(visible(row),'scope');
      if(screen.kind==='detail') {
        requireThat(cmd.master && current.productId===cmd.master && Object.hasOwn(c.values,'available'),'master');
        row.onHand=row.available+row.reserved;
        requireThat(Number.isSafeInteger(row.onHand),'range','available');
        delete row.available;
      }
    }
    Object.assign(row,{id:rowId,version:(current?.version??0)+1,updatedBy:subject,updatedAt:new Date(now).toISOString()});
    db.put(group,rowId,row);
    results.push({token:c.token,key:rowId,version:row.version});
  }
  return results;
}

function action(ctx,cmd,access) {
  requireThat(access.screen.kind==='action'&&access.allowed('execute')&&cmd.confirmed===true);
  const v=validate(ctx,access,cmd.values);
  if(access.screen.id==='limitCheck') {
    const limit=access.screen.limits[v.desk];
    requireThat(limit!=null,'desk');
    return units(v.position)<=units(limit)?'Pass':'Breach';
  }
  requireThat(access.screen.id==='repricing');
  // The spike records a typed request for the price procedure. It never changes a live price.
  const request={id:id(),app:ctx.app,actor:ctx.subject,...v};
  ctx.db.put('repricing',request.id,request);
  return 'Repricing request recorded';
}

function output(ctx,cmd,access,operation) {
  requireThat(['export','print'].includes(cmd.format)&&access.allowed(cmd.format));
  const data=query(ctx,cmd,true);
  requireThat(data.total<=50000,'row-limit');
  const cells=data.rows.map(r=>data.columns.map(c=>c.options?.find(o=>o.key===r.values[c.id])?.label??r.values[c.id]));
  const file={id:operation.id,version:data.version,screen:data.screen,format:cmd.format,
    headings:data.columns.map(f=>f.label),types:data.columns.map(f=>f.type),cells,expires:ctx.now+300000};
  ctx.db.put('files',operation.id,file);
  return file.cells.length;
}

const identity=(ctx,cmd)=>key(ctx.subject,ctx.app,cmd.identity);
const receipt=({id,identity,outcome,results,reason,field,screen,progress,effects,type,format})=>
  ({id,identity,outcome,results,reason,field,screen,progress,effects,type,format});
export function admit(ctx,cmd) {
  const {db,subject,app}=ctx;
  requireThat(token(cmd.identity),'identity');
  const access=authorize(ctx,cmd);
  requireThat(access.version===cmd.version,'withdrawn');
  const hash=digest(cmd), slot=identity(ctx,cmd);
  const prior=db.get('operations',slot);
  if(prior) {
    requireThat(prior.hash===hash,'key-reused');
    return receipt(prior);
  }
  const op={id:id(),identity:cmd.identity,subject,app,screen:cmd.screen,version:cmd.version,hash,cmd,outcome:'pending',
    submitted:ctx.now,progress:0,type:cmd.type,format:cmd.type==='output'?cmd.format:undefined};
  db.put('operations',slot,op);
  return receipt(op);
}
export function inspect(ctx,cmd) {
  const permitted=op=>{
    const result=receipt(op);
    try {authorize(ctx,{screen:op.screen,version:op.version});}
    catch(e){
      if(!(e instanceof Refusal))throw e;
      // Keep only the operational outcome when the corresponding definition has been withdrawn.
      delete result.results;delete result.field;
      result.restricted=true;
    }
    return result;
  };
  if(cmd.type==='recent') return ctx.db.all('operations').filter(o=>o.app===ctx.app&&o.subject===ctx.subject).slice(-50).map(permitted);
  const slot=identity(ctx,cmd), op=ctx.db.get('operations',slot);
  requireThat(op && (!cmd.id || op.id===cmd.id),'missing');
  if(cmd.type==='cancel' && op.outcome==='pending') {
    op.outcome='cancelled';
    delete op.cmd;
    ctx.db.put('operations',slot,op);
    audit(ctx,'cancel',op.id);
  }
  if(cmd.type==='file') {
    const file=ctx.db.get('files',op.id);
    requireThat(file && file.expires>ctx.now,'expired-file');
    authorize(ctx,file,file.format);
    return file;
  }
  return permitted(op);
}

// Each transition re-reads the durable record under a write lock. A provider
// error rolls back the whole batch before we record a definitive rejection.
export function settle(context,queued) {
  const {db}=context, ctx={...context,app:queued.app,subject:queued.subject};
  const slot=identity(ctx,queued);
  try {
    return db.transaction(()=>{
      const op=db.get('operations',slot);
      if(op?.outcome!=='pending') return;
      const cmd=op.cmd, access=authorize(ctx,cmd);
      if(cmd.type==='action' && !op.progress) {
        op.progress=50;
        db.put('operations',slot,op);
        return;
      }
      if(cmd.type==='change') op.results=change(ctx,cmd,access);
      else if(cmd.type==='action') op.results=action(ctx,cmd,access);
      else if(cmd.type==='output') op.results=output(ctx,cmd,access,op);
      else throw new Refusal('operation');
      op.outcome='committed';
      op.progress=100;
      op.effects='pending';
      delete op.cmd;
      db.put('operations',slot,op);
      db.put('outbox',op.id,{id:op.id,subject:op.subject,app:op.app,slot,screen:op.screen});
      audit(ctx,cmd.type,op.id);
    });
  } catch(error) {
    if(!(error instanceof Refusal)) throw error;
    db.transaction(()=>{
      const op=db.get('operations',slot);
      if(op?.outcome!=='pending') return;
      op.outcome=error.code==='conflict'?'conflict':'rejected';
      op.reason=error.code;
      op.field=error.field;
      delete op.cmd;
      db.put('operations',slot,op);
      audit(ctx,op.outcome,op.id,error.code);
    });
  }
}

export function deliver(ctx,event) {
  const {db,now}=ctx;
  db.transaction(()=>{
    if(!db.get('outbox',event.id)) return;
    const op=db.get('operations',event.slot);
    db.put('messages',event.id,{id:event.id,app:event.app,subject:event.subject,at:now,
      text:'Committed '+event.screen,read:false});
    op.effects='complete';
    db.put('operations',event.slot,op);
    db.remove('outbox',event.id);
  });
}
