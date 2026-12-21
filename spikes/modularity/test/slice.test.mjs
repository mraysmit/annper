import test from 'node:test';
import assert from 'node:assert/strict';
import { application } from '../server/entry/app.mjs';
import { catalogue,firstSlice,initialize,publish,client } from '../local/catalogue.mjs';
import { openWorkspace } from './client.mjs';
import { setup,transport,command,status } from './support.mjs';

test('M11 an explicit removal grant permits an atomic link swap. A failed reference restores the original',t=>{
  const definitions=structuredClone(catalogue);
  definitions.ops.roles.find(r=>r.id==='operations-editor').permissions.associations.push('delete');
  const app=application({file:':memory:',catalogue:definitions});
  t.after(()=>app.db.close());initialize(app.db);
  const ctx=app.context(),version=publish(ctx).id,editor=client(ctx,'alex.smith');
  const query=()=>editor('query',{screen:'associations',master:'CUS-001'});
  const before=query(),first=before.rows[0];
  const remove={key:{customer:before.master,product:first.values.product},op:'delete',token:'a',version:first.version};
  const swap=product=>{
    const add={key:{customer:before.master,product},op:'insert',token:'b'};
    const op=editor('change',{...command(version,[remove,add],'associations'),master:before.master});
    app.work();return status(editor,op);
  };
  assert.equal(swap('missing').reason,'reference');
  assert.deepEqual(query(),before);
  const product=before.columns.find(c=>c.id==='product').options.find(o=>!before.rows.some(r=>r.values.product===o.key));
  assert.equal(swap(product.key).outcome,'committed');
  assert.equal(query().rows.some(r=>r.key===first.key),false);
  assert.equal(query().rows.some(r=>r.values.product===product.key),true);
});

test('M07 a late recent-operation read cannot attach to a newer edit',async t=>{
  const {ctx,version,editor}=setup(t),wire=transport(ctx);
  editor('change',command(version));
  const w=await openWorkspace(ctx,'orders',wire);
  const call=wire.call;
  let done;
  wire.call=(type,args)=>new Promise(resolve=>{done=()=>resolve(call(type,args));});
  const recent=w.command('recover');
  await w.command('edit');await w.input('owner','Keep');
  done();await recent;
  assert.equal(w.tab.pending,undefined);
  assert.equal(w.tab.edits['ORD-1041'].raw.owner,'Keep');
});

test('M08 two-screen candidate, filters applied to output, scoped customer selection and return',async t=>{
  const app=application({file:':memory:',catalogue:firstSlice()});
  t.after(()=>app.db.close());
  initialize(app.db);
  const ctx=app.context();
  publish(ctx);
  const editor=client(ctx,'alex.smith');
  const w=await openWorkspace(ctx);
  assert.deepEqual(w.state.workspace.menu.screens.map(s=>s.id),['orders','customers']);
  assert.deepEqual(w.state.workspace.menu.applications.map(a=>a.id),['ops']);
  assert.throws(()=>editor('query',{screen:'inventory'}),/refused/);
  assert.throws(()=>editor('menu',{app:'risk'}),/refused/);
  await w.command('filters');
  await w.input('filter.status','Confirmed');await w.input('filter.groupBy','status');
  await w.input('filter.fromDate','2025-09-01');await w.input('filter.hideCancelled',true);
  await w.command('search');
  assert.equal(w.display.body.table.rows.length,1);
  assert.equal(w.display.body.table.rows[0].group,'Confirmed');
  await w.command('export');app.work();await w.command('status');
  assert.equal(editor('file',{identity:w.tab.file.identity}).cells.length,1);
  await w.command('clear');
  assert.equal(w.tab.page.total,2);
  const owner=w.tab.id;
  await w.command('edit');await w.command('browse');
  assert.equal(w.tab.screen,'customers');
  await w.command('next');
  const picked=w.tab.selected;
  await w.command('pick');
  assert.equal(w.tab.id,owner);
  assert.equal(w.display.body.fields.find(f=>f.id==='customer').value,picked);
  await w.command('browse');
  const picker=w.tab.id;
  await w.command('selectTab',owner);await w.input('owner','Change base');
  await w.command('selectTab',picker);await w.command('pick');
  assert.equal(w.tab.phase,'stale');
});

test('M07 parent identity survives overlapping details even with ignored cancellation',async t=>{
  const {ctx}=setup(t),wire=transport(ctx);
  const w=await openWorkspace(ctx,'inventory',wire),call=wire.call;
  const a=w.tab.page.masters[1].key,b=w.tab.page.masters[2].key;
  const completions=[];
  wire.call=(type,params)=>new Promise(resolve=>completions.push(()=>resolve(call(type,params))));
  const one=w.command('master',a),two=w.command('master',b);
  completions[1]();await two;
  const newest=w.state;
  completions[0]();await one;
  assert.equal(w.state,newest);
  assert.equal(w.tab.page.master,b);
});
