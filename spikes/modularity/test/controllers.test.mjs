import test from 'node:test';
import assert from 'node:assert/strict';
import { setup,transport,browser,command,status } from './support.mjs';
import { openWorkspace } from './client.mjs';
import { Reads } from '../build/state/reads.js';
import { StudioController } from '../build/controller/studio.js';
import { present } from '../build/presenter/display.js';
import { client,prepare } from '../local/catalogue.mjs';

test('M06 frozen snapshots, duplicate tabs, prompt identity, Cancel, guarded navigation',async t=>{
  const {ctx,tick}=setup(t),w=await openWorkspace(ctx);
  assert.ok(Object.isFrozen(w.tab.page.rows[0].values));
  assert.ok(Object.isFrozen(w.display.body.table.rows[0]));
  const first=w.tab.id;
  await w.command('edit');await w.input('owner','unsaved');
  await w.command('duplicate');
  assert.notEqual(w.tab.id,first);assert.deepEqual(w.tab.edits,{});
  await w.command('edit');await w.input('owner','second');
  await w.command('chooseApp','risk');
  const obsolete=w.state.workspace.prompt.id;
  await w.answer('Cancel');await w.command('chooseApp','risk');
  await w.controller.handle({instance:w.tab.id,revision:w.state.revision,kind:'answer',prompt:obsolete,choice:'Discard'});
  assert.equal(w.tab.edits['ORD-1041'].raw.owner,'second');
  await w.answer('Save');tick();await w.command('status');
  assert.equal(w.tab.id,first);
  assert.equal(w.state.workspace.prompt.instance,first);
  await w.answer('Discard');
  assert.equal(w.tab.app,'risk');assert.equal(w.tab.screen,'risks');
  assert.doesNotMatch(JSON.stringify(w.state),/ORD-1041|unsaved/);
});

test('M07 stale errors, ignored aborts, tab disposal, session end and independent field reads',async t=>{
  const {ctx}=setup(t),wire=transport(ctx);
  const w=await openWorkspace(ctx,'orders',wire);
  const real=wire.call,delays=[];
  wire.call=(kind,args)=>kind!=='query'?real(kind,args):new Promise((resolve,reject)=>delays.push({resolve,reject}));
  const a=w.command('refresh'),b=w.command('refresh');
  delays[0].reject(Error('expired'));await a;
  assert.equal(w.tab.phase,'loading');
  delays[1].resolve(w.tab.page);await b;
  assert.equal(w.tab.phase,'ready');
  const c=w.command('refresh'),snapshot=w.tab.page;
  await w.command('close');delays[2].resolve(snapshot);await c;
  assert.equal(w.tab,undefined);
  const d=w.command('chooseScreen','orders');
  await w.command('logout');const revision=w.state.revision;
  delays[3].resolve(snapshot);await d;
  assert.equal(w.state.revision,revision);
  assert.equal(w.state.ended,true);assert.doesNotMatch(JSON.stringify(w.display),/alex.smith|ORD-/);
  const reads=new Reads(),events=[],tasks=[];
  const read=(key,value)=>reads.perform('tab',key,()=>new Promise(done=>tasks.push(()=>done(value))),
    v=>events.push(v),assert.fail,()=>events.push('finish '+key));
  const work=[read('customer','old'),read('product','P'),read('customer','new')];
  for(const i of [2,1,0])tasks[i]();
  await Promise.all(work);
  assert.deepEqual(events,['new','finish customer','P','finish product']);
});

test('M09 concurrent update shows base, permitted current and proposal. Revise requires another save',async t=>{
  const {ctx,tick,editor,version}=setup(t);
  const w=await openWorkspace(ctx),row=w.tab.page.rows[0];
  await w.command('edit');await w.input('amount','bad');await w.command('save');
  assert.equal(w.tab.focus,'amount');
  assert.equal(w.tab.edits[row.key].raw.amount,'bad');
  await w.input('amount','246.99');
  const other=editor('change',command(version,[{key:row.key,op:'update',token:'another',version:row.version,values:{amount:'15'}}]));
  tick();assert.equal(status(editor,other).outcome,'committed');
  await w.command('save');tick();await w.command('status');
  assert.equal(w.tab.phase,'conflict');assert.match(w.display.feedback,/original .*current 15 .*proposed 246.99/);
  await w.command('revise');
  assert.equal(w.tab.edits[row.key].original.version,row.version+1);
  assert.equal(editor('query',{screen:'orders'}).rows[0].values.amount,'15');
  await w.command('save');tick();await w.command('status');
  assert.equal(w.tab.page.rows[0].values.amount,'246.99');
  assert.equal(w.tab.page.rows[0].version,row.version+2);
});

test('M10 malformed committed receipt stays unresolved, no blind replay, recovery and message read',async t=>{
  const {ctx,tick}=setup(t),wire=transport(ctx),call=wire.call;
  let submits=0;
  wire.call=async(type,args)=>{
    const result=await call(type,args);
    if(type!=='change')return result;
    submits++;assert.ok(Object.isFrozen(args.changes[0].values));
    return {...result,outcome:'committed',results:[{key:'invented',token:'wrong',version:2}]};
  };
  const w=await openWorkspace(ctx,'orders',wire);
  await w.command('edit');await w.input('owner','Retained');await w.command('save');
  assert.match(w.display.feedback,/unknown/);assert.equal(w.tab.edits['ORD-1041'].raw.owner,'Retained');
  await w.command('save');assert.equal(submits,1);
  const id=w.tab.pending.identity;
  await w.command('close');await w.command('chooseScreen','orders');await w.command('recover');
  assert.equal(w.tab.pending.identity,id);
  tick();await w.command('status');
  assert.equal(w.tab.page.rows[0].values.owner,'Retained');
  await w.command('messages');assert.equal(w.tab.messages.length,1);
  await w.command('read',w.tab.messages[0].id);
  assert.equal(w.tab.messages[0].read,true);
});

test('M11 distinct masters, hierarchy expansion, sales, junction and typed action exercise one renderer',async t=>{
  const {ctx,tick,editor}=setup(t);
  const w=await openWorkspace(ctx,'inventory');
  const a=w.tab,stock=a.page.rows[0];
  await w.input('available','111',stock.key);await w.command('save');await w.command('duplicate');
  const other=w.tab.page.masters.find(x=>x.key!==a.master).key;
  await w.command('master',other);
  const b=w.tab,detail=b.page.rows[0];
  await w.input('available','222',detail.key);
  tick();await w.command('selectTab',a.id);await w.command('status');
  assert.equal(w.tab.page.rows[0].values.available,111);
  await w.command('selectTab',b.id);
  assert.equal(w.tab.edits[detail.key].raw.available,'222');
  assert.notEqual(editor('query',{screen:'inventory',master:other}).rows[0].values.available,222);
  await w.command('chooseScreen','regions');
  const first=w.display.body.table.rows[0],length=w.display.body.table.rows.length;
  await w.command('expand',first.key);await w.command('refresh');
  assert.ok(w.display.body.table.rows.length<length);
  await w.command('chooseScreen','sales');
  assert.deepEqual(w.display.body.series.map(s=>s.value),w.display.body.table.rows.map(r=>Number(r.cells[1])));
  await w.command('chooseScreen','associations');
  const product=w.display.fields.find(f=>f.id==='link').options[0].key;
  await w.input('link',product);await w.command('add');tick();await w.command('status');
  assert.ok(w.tab.page.rows.some(r=>r.values.product===product));
  await w.command('chooseScreen','repricing');
  await w.input('region','EU');await w.input('reason','Seasonal');
  await w.command('run');await w.answer('Cancel');assert.equal(w.tab.pending,undefined);
  await w.command('run');await w.answer('Confirm');tick();await w.command('status');
  assert.match(w.display.feedback,/50%/);
  tick();await w.command('status');
  assert.match(w.display.feedback,/Repricing request recorded/);
  assert.equal(ctx.db.all('repricing').length,1);
});

test('M13 late validation cannot enable release after another authorized load or logout',async t=>{
  const {ctx,author}=setup(t);
  const wire=transport(ctx,'author'),call=wire.call;
  let finish,state;
  wire.call=async(type,args)=>{
    const result=await call(type,args);
    if(type==='validate')return new Promise(resolve=>{finish=()=>resolve(result);});
    return result;
  };
  const c=new StudioController({transport:wire,browser},'author',s=>state=s);
  const send=(key,target)=>c.handle({kind:'command',key,target,revision:state.revision,instance:'ops'});
  await c.start();
  await send('page','Validation');
  const delayed=send('validate');await new Promise(done=>setImmediate(done));
  const draft=author('draft');
  author('edit',{draft:draft.id,revision:draft.revision,screen:'orders',value:'Changed meanwhile'});
  await c.start();const latest=state;
  finish();await delayed;
  assert.equal(state,latest);assert.equal(state.studio.draft.checked,null);
  assert.equal(present(state).commands.some(x=>x.key==='publish'),false);
  await send('logout');await send('refresh');assert.equal(state.ended,true);
});

test('M05 policy publication invalidates cache and jobs. Withdrawal preserves own receipt',t=>{
  const {ctx,editor,version,tick,author}=setup(t);
  const query={screen:'customers'};
  const original=editor('query',query);
  const job=editor('output',{screen:'orders',format:'export',identity:'old',version});
  tick();
  const d=author('draft'),security=client(ctx,'access-editor'),publisher=client(ctx,'publisher');
  security('assign',{draft:d.id,revision:d.revision,target:'alex.smith',roles:['operations-reader'],active:true});
  const target=prepare(ctx);
  publisher('publish',target);
  const changed=editor('query',{...query,etag:original.etag});
  assert.doesNotMatch(JSON.stringify(changed),/creditLimit|250000/);
  assert.equal(changed.unchanged,undefined);
  assert.throws(()=>editor('file',{identity:job.identity}),/withdrawn|refused/);
  const next=author('draft');
  publisher('withdraw',{draft:next.id,revision:next.revision,active:next.active,reason:'Retire'});
  assert.equal(status(editor,job).outcome,'committed');
  assert.throws(()=>editor('query',query),/withdrawn/);
});
