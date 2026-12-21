import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, command, insert, order, status } from './support.mjs';
import { client, prepare, publish } from '../local/catalogue.mjs';
import { collection } from '../server/services/query.mjs';
import { connect } from '../server/store/sqlite.mjs';
import { tick as worker } from '../server/worker/jobs.mjs';
import { settle } from '../server/services/operations.mjs';
import { compile,parse,policy } from '../server/domain/rules.mjs';
import { csv } from '../build/adapters/browser.js';

test('M05, M08 scope precedes search, totals, sort, paging and conditional reuse',t=>{
  const {ctx,editor,reader}=setup(t);
  for(const name of ['inactive','unassigned','absent','author']){
    assert.throws(()=>client(ctx,name)('query',{screen:'customers'}),/refused/);
  }
  const query=(params={})=>editor('query',{screen:'orders',...params});
  assert.deepEqual(query().rows.map(r=>r.key),['ORD-1041','ORD-1036']);
  assert.equal(query({criteria:{status:'Confirmed'}}).rows[0].key,'ORD-1036');
  assert.equal(query({search:'xyz'}).total,0);
  const first=query({sort:'amount',count:1}),second=query({sort:'amount',count:1,offset:1});
  assert.notEqual(first.rows[0].key,second.rows[0].key);
  assert.equal(first.total,2);
  assert.equal(query({etag:query().etag}).unchanged,true);
  assert.throws(()=>reader('lookup',{screen:'customers',field:'creditLimit'}),/refused/);
  const full=editor('query',{screen:'customers'});
  const restricted=reader('query',{screen:'customers',etag:full.etag});
  assert.equal(restricted.unchanged,undefined);
  assert.doesNotMatch(JSON.stringify(restricted),/creditLimit|250000/);
  assert.throws(()=>reader('query',{screen:'customers',sort:'creditLimit'}),/criterion/);
  assert.throws(()=>reader('query',{app:'risk',screen:'orders'}),/refused/);
  const settings={screen:'orders',setting:'width'};
  editor('preference',{...settings,value:42});
  assert.equal(reader('preference',settings).value,undefined);
  const changed=structuredClone(ctx.catalogue.ops);
  changed.users[0].roles=[];
  assert.throws(()=>policy(changed,'alex.smith','orders'),/refused/);
});

test('M05 administrator separation, revocation and minimum',t=>{
  const {ctx,author}=setup(t);
  const a=client(ctx,'admin-a'),b=client(ctx,'admin-b');
  const request={target:'third',role:'admin',reason:'Shift cover'};
  assert.throws(()=>a('propose',{...request,target:'admin-a'}),/refused/);
  assert.throws(()=>a('revoke',{...request,target:'admin-b'}),/minimum/);
  const p=a('propose',request),third=client(ctx,'third');
  assert.throws(()=>third('grants'),/refused/);
  assert.throws(()=>a('approveGrant',{id:p.id,reason:'mine'}),/refused/);
  b('approveGrant',{id:p.id,reason:'checked'});
  assert.ok(third('grants').current.some(g=>g.subject==='third'));
  a('revoke',request);
  assert.throws(()=>third('grants'),/refused/);
  assert.equal(author('draft').revision,0);
});

test('M09 duplicate tokens, mixed targets, stale versions and scoped rollback',t=>{
  const {ctx,version,editor,tick,reader}=setup(t);
  const snapshot=()=>JSON.stringify(ctx.db.all(collection('ops','orders')));
  const before=snapshot();
  const a={op:'update',key:'ORD-1041',version:1,values:{owner:'New'},token:'a'};
  const b={...a,key:'ORD-1036',token:'b'};
  for(const [changes,reason] of [
    [[a,{...b,token:'a'}],'duplicate-token'],[[a,{...a,op:'delete',token:'b'}],'duplicate-target'],
    [[a,b],'conflict'],[[a,{...b,key:'ORD-1042',version:3}],'conflict'],[[{...a,values:{region:'UK'}}],'scope'],
    [[{...a,values:{customer:'bad'}}],'reference'],[[{...a,values:{amount:'-1'}}],'minimum'],
    [[{...a,values:{version:10}}],'field']
  ]){
    const op=editor('change',command(version,changes));
    tick();
    assert.equal(status(editor,op).reason,reason);
    assert.equal(snapshot(),before);
  }
  const denied=reader('change',command(version));
  tick();assert.equal(status(reader,denied).reason,'refused');
  assert.equal(snapshot(),before);
  const created=editor('change',command(version,[{...insert,values:{...order,amount:'9007199254740993.01'}}]));
  tick();
  const [result]=status(editor,created).results;
  assert.equal(result.key,'ORD-1043');
  const get=()=>ctx.db.get(collection('ops','orders'),result.key);
  assert.equal(get().amount,'9007199254740993.01');
  assert.equal(get().updatedBy,'alex.smith');
  const removed=editor('change',command(version,[{...result,op:'delete'}]));
  tick();
  assert.equal(status(editor,removed).outcome,'committed');
  assert.equal(get().deletedAt,ctx.now);
  assert.equal(editor('query',{screen:'orders'}).total,2);
});

test('M09 exact values, date-only, instant and empty distinctions',()=>{
  for(const raw of [false,true,null,undefined,''])assert.equal(parse({type:'flag'},raw),raw);
  assert.equal(parse({type:'decimal'},'0.0000'),'0');
  assert.equal(parse({type:'decimal'},'100000000000000000.12345678'),'100000000000000000.12345678');
  assert.equal(parse({type:'date'},'2024-02-29'),'2024-02-29');
  assert.equal(parse({type:'instant'},'2026-09-07T00:00:00Z'),'2026-09-07T00:00:00.000Z');
  assert.throws(()=>parse({type:'date'},'2026-02-29'),/date/);
  assert.throws(()=>parse({type:'instant'},'2026-09-07T25:00:00Z'),/instant/);
});

test('M10 independent acceptance, restart after commit, durable effects, no replay',t=>{
  const {ctx,version,editor,reader,restart,tick}=setup(t);
  const request=command(version);
  const op=editor('change',request);
  assert.equal(editor('change',request).id,op.id);
  assert.throws(()=>editor('change',{...request,changes:[]}),/key-reused/);
  assert.throws(()=>reader('status',{identity:op.identity}),/missing/);
  restart();
  assert.equal(status(editor,op).outcome,'pending');
  settle(ctx,ctx.db.all('operations')[0]);
  restart();
  const fresh=client(ctx,'alex.smith');
  assert.equal(status(fresh,op).effects,'pending');
  assert.equal(fresh('recent')[0].id,op.id);
  tick();tick();restart();tick();
  assert.equal(status(fresh,op).effects,'complete');
  assert.equal(ctx.db.all('audit').filter(a=>a.target===op.id).length,1);
  assert.equal(ctx.db.all(collection('ops','orders')).length,9);
  const messages=fresh('messages',{screen:'orders'});
  assert.equal(messages.length,1);
  assert.equal(fresh('ack',{screen:'orders',id:messages[0].id})[0].read,true);
  assert.equal(fresh('cancel',{identity:op.identity}).outcome,'committed');
});

test('M11 inventory rollback, composite duplicate, independent link permissions, cancellation',t=>{
  const {ctx,version,risk,editor,tick}=setup(t);
  const before=ctx.db.all(collection('ops','inventory'));
  const changes=before.slice(0,2).map((r,i)=>({key:r.id,version:r.version+i,op:'update',token:'x'+i,values:{available:10}}));
  const stock=editor('change',{...command(version,changes,'inventory'),master:before[0].productId});
  tick();assert.equal(status(editor,stock).outcome,'conflict');
  assert.deepEqual(ctx.db.all(collection('ops','inventory')),before);
  const link={op:'insert',token:'a',key:{customer:'CUS-001',product:'PRD-130'}};
  const submit=items=>editor('change',{...command(version,items,'associations'),master:'CUS-001'});
  const dupe=submit([link,{...link,token:'b',key:{product:'PRD-130',customer:'CUS-001'}}]);
  tick();assert.equal(status(editor,dupe).reason,'duplicate-target');
  const denied=submit([{...link,op:'delete',version:1}]);tick();
  assert.equal(status(editor,denied).reason,'refused');
  const op=editor('action',{app:'risk',version:risk,screen:'limitCheck',confirmed:true,identity:'cancel',values:{}});
  tick();assert.equal(status(editor,op,'risk').progress,50);
  editor('cancel',{app:'risk',identity:'cancel'});tick();
  assert.equal(status(editor,op,'risk').outcome,'cancelled');
});

test('M12 export requeries all authorized rows, retains types and checks expiry',t=>{
  const {ctx,version,editor,reader,tick}=setup(t);
  const op=editor('output',{version,screen:'orders',identity:'csv',format:'export',offset:1,count:1});
  tick();
  const data=editor('file',{identity:op.identity});
  assert.equal(data.cells.length,2);
  assert.ok(data.types.includes('decimal'));
  assert.doesNotMatch(csv(data),/ORD-1042/);
  assert.throws(()=>reader('file',{identity:op.identity}),/missing/);
  const print=reader('output',{version,screen:'customers',identity:'print',format:'print'});
  tick();
  assert.doesNotMatch(JSON.stringify(reader('file',{identity:print.identity})),/creditLimit|Credit limit|250000/);
  ctx.now+=300001;
  assert.throws(()=>editor('file',{identity:op.identity}),/expired-file/);
  tick();assert.equal(ctx.db.all('files').length,0);
});

test('M13 draft revision, history, staged invalid imports, simulation and app isolation',t=>{
  const {ctx,author,reader}=setup(t);
  const risk=author('draft',{app:'risk'});
  const draft=author('draft'),target={draft:draft.id,revision:0,screen:'orders'};
  const input={...target,value:'Updated title'};
  author('edit',input);
  assert.throws(()=>author('edit',input),/stale/);
  assert.throws(()=>reader('edit',input),/refused/);
  author('undo',{...target,revision:1});
  assert.equal(author('draft').screens[0].title,'Order register');
  author('redo',{...target,revision:2});
  assert.equal(author('draft').screens[0].title,'Updated title');
  const bad=structuredClone(ctx.catalogue.ops);
  bad.screens[0].expression='unknown()';
  assert.ok(author('import',{...target,revision:3,data:bad}).issues.some(i=>i.path.endsWith('expression')));
  assert.ok(author('import',{...target,revision:3,data:ctx.catalogue.risk}).issues.length);
  assert.equal(author('draft').revision,3);
  const preview=author('preview',{...target,revision:3,screen:'customers',target:'reader'});
  assert.doesNotMatch(JSON.stringify(preview),/creditLimit/);
  assert.deepEqual(preview.rows,[]);
  assert.deepEqual(author('draft',{app:'risk'}),risk);
  assert.equal(compile(ctx.catalogue.ops,ctx.catalogue.ops).digest,compile(structuredClone(ctx.catalogue.ops),ctx.catalogue.ops).digest);
});

test('M14 competing workers, digest-bound reviews and withdrawal',t=>{
  const {ctx,editor,version,path,author}=setup(t);
  const publisher=client(ctx,'publisher');
  const approved=prepare(ctx,'ops',{screen:'orders',value:'New orders'});
  author('validate',approved);
  assert.equal(author('draft').approvals.length,3);
  assert.throws(()=>publisher('publish',{...approved,digest:'wrong'}),/stale/);
  publisher('schedule',{...approved,due:ctx.now+10});
  ctx.now+=11;
  const db=connect(path);
  try { worker({...ctx,db});worker(ctx); } finally {db.close();}
  assert.equal(ctx.db.all('releases').filter(r=>r.digest===approved.digest).length,1);
  assert.equal(editor('query',{screen:'orders'}).title,'New orders');
  assert.throws(()=>editor('query',{screen:'orders',version}),/withdrawn/);
  const d=author('draft');
  publisher('rollback',{draft:d.id,revision:d.revision,active:d.active,reason:'Restore'});
  assert.equal(editor('query',{screen:'orders'}).version,version);
  const after=author('draft');
  publisher('withdraw',{draft:after.id,revision:after.revision,active:after.active,reason:'Remove'});
  assert.throws(()=>editor('query',{screen:'orders'}),/withdrawn/);
});

test('M14 a revoked grant or an edit invalidates a due release',t=>{
  const {ctx,author,version,editor,tick,restart}=setup(t);
  const publisher=client(ctx,'publisher');
  let approved=prepare(ctx,'ops',{screen:'orders',value:'Deferred'});
  publisher('schedule',{...approved,due:ctx.now+10});
  author('edit',{...approved,screen:'orders',value:'Change'});
  ctx.now+=11;restart();tick();
  assert.equal(editor('query',{screen:'orders'}).version,version);
  assert.equal(ctx.db.all('schedules').length,0);
  approved=prepare(ctx);
  publisher('schedule',{...approved,due:ctx.now+10});
  client(ctx,'admin-a')('revoke',{target:'tester',role:'Test',reason:'Reassigned'});
  ctx.now+=11;restart();tick();restart();tick();
  assert.equal(editor('query',{screen:'orders'}).version,version);
  assert.equal(ctx.db.all('audit').at(-1).event,'schedule-refused');
});
