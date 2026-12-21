import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { Worker } from 'node:worker_threads';
import { host } from '../server/api/http.mjs';
import { issueSession } from '../server/services/identity.mjs';
import { client,prepare } from '../local/catalogue.mjs';
import { setup,command } from './support.mjs';

async function listen(t,server) {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  return 'http://127.0.0.1:'+server.address().port;
}

test('M10/M15 lost customer acknowledgement, repeated reads, restart, fresh authorized session',async t=>{
  const {ctx,version,tick,restart,editor}=setup(t);
  const incidents=[];
  const origin=await listen(t,host({context:()=>ctx,assets:new Map(),diagnostic:item=>{
    incidents.push(item);throw Error('sink offline');
  }}));
  const signIn=async subject=>{
    const cookie='annper='+issueSession(ctx.db,subject,ctx.now).id;
    const session=await fetch(origin+'/session',{headers:{cookie}});
    assert.equal(session.headers.get('cache-control'),'no-store');
    const {csrf}=await session.json();
    return async (body,expected=200,extra={},url=origin)=>{
      const r=await fetch(url+'/api',{method:'POST',headers:{origin,cookie,'x-csrf':csrf,
        'content-type':'application/json',...extra},body:typeof body==='string'?body:JSON.stringify({app:'ops',...body})});
      assert.equal(r.status,expected);
      return r.json();
    };
  };
  const call=await signIn('alex.smith');
  const get={type:'query',screen:'customers'};
  await call(get,403,{'x-csrf':'wrong'});
  await call(get,403,{origin:'https://elsewhere.invalid'});
  await call('{"creditLimit":250000',400);
  assert.doesNotMatch(JSON.stringify(incidents),/creditLimit|250000/);
  const {key,version:base}= (await call(get)).rows[0];
  const req={type:'change',...command(version,[{key,version:base,op:'update',token:'record',values:{name:'Restored'}}],'customers')};
  // Receive the entire upstream acknowledgement, then drop the downstream socket.
  let accepted;
  const proxy=await listen(t,createServer(async (request,response)=>{
    const body=[];
    for await(const chunk of request)body.push(chunk);
    accepted=await call(Buffer.concat(body).toString());
    response.destroy();
  }));
  await assert.rejects(call(req,200,{},proxy),/fetch failed/);
  assert.equal(accepted.outcome,'pending');
  const status={type:'status',identity:req.identity};
  for(let i=0;i<4;i++)assert.equal((await call(status)).outcome,'pending');
  assert.equal((await call(get)).rows[0].version,base);
  assert.equal(ctx.db.all('messages').length,0);
  await call({type:'logout'});await call(get,401);
  restart();tick();restart();tick();
  const fresh=await signIn('alex.smith');
  const result=await fresh(status);
  assert.equal(result.id,accepted.id);
  assert.equal(result.outcome,'committed');
  assert.equal(result.effects,'complete');
  assert.equal((await fresh(get)).rows[0].version,base+1);
  assert.equal((await fresh(get)).rows[0].values.name,'Restored');
  assert.equal(ctx.db.all('audit').filter(a=>a.target===result.id).length,1);
  assert.equal(ctx.db.all('messages').length,1);
  const limited=await signIn('reader');
  assert.doesNotMatch(JSON.stringify(await limited(get)),/creditLimit|250000/);
  await limited(status,400);
  assert.deepEqual(editor('recent',{app:'risk'}),[]);
});

test('M14 two separate worker threads race one due schedule after restart',async t=>{
  const {ctx,path,editor,restart}=setup(t);
  const approved=prepare(ctx,'ops',{screen:'orders',value:'Once'});
  client(ctx,'publisher')('schedule',{...approved,due:ctx.now+5});
  ctx.now+=6;restart();
  const gate=new Int32Array(new SharedArrayBuffer(4));
  const workers=[1,2].map(()=>new Worker(new URL('./contender.mjs',import.meta.url),{workerData:{gate,path,now:ctx.now}}));
  const done=workers.map(w=>once(w,'exit'));
  await Promise.all(workers.map(w=>once(w,'message')));
  Atomics.store(gate,0,1);
  Atomics.notify(gate,0);
  assert.deepEqual(await Promise.all(done),[[0],[0]]);
  restart();
  const releases=ctx.db.all('releases').filter(r=>r.digest===approved.digest);
  assert.equal(releases.length,1);
  assert.equal(editor('query',{screen:'orders'}).version,releases[0].id);
  assert.equal(ctx.db.all('audit').filter(a=>a.target===releases[0].id).length,1);
  assert.deepEqual(ctx.db.all('schedules'),[]);
});
