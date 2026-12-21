import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { command,setup,status } from './support.mjs';
import { tick } from '../server/worker/jobs.mjs';
import { collection } from '../server/services/query.mjs';
import { client,prepare } from '../local/catalogue.mjs';

test('M09/M10/M12 SQLite faults at outbox and delivery do not split or replay commits',t=>{
  const {ctx,path,editor,version,restart}=setup(t);
  function inject(sql){
    const injector=new DatabaseSync(path);
    try {injector.exec(sql);} finally {injector.close();}
  }
  const rows=()=>ctx.db.all(collection('ops','orders'));
  const before=rows(),op=editor('change',command(version));
  inject(`CREATE TRIGGER fail_enqueue BEFORE INSERT ON documents WHEN NEW.collection='outbox'
    BEGIN SELECT raise(ABORT,'queue unavailable'); END;
    CREATE TRIGGER fail_inbox BEFORE INSERT ON documents WHEN NEW.collection='messages'
    BEGIN SELECT raise(ABORT,'inbox unavailable'); END;`);
  const faults=[];
  const run=()=>tick(ctx,(source,id)=>faults.push([source,id]));
  run();
  assert.deepEqual(rows(),before);
  assert.equal(status(editor,op).outcome,'pending');
  inject('DROP TRIGGER fail_enqueue');
  run();restart();run();
  assert.equal(status(editor,op).outcome,'committed');
  assert.equal(status(editor,op).effects,'pending');
  assert.equal(rows().length,before.length+1);
  assert.deepEqual(faults,[['provider',op.id],['effect',op.id],['effect',op.id]]);
  assert.equal(ctx.db.all('messages').length,0);
  inject('DROP TRIGGER fail_inbox');
  restart();run();run();
  assert.equal(status(editor,op).effects,'complete');
  assert.equal(ctx.db.all('messages').length,1);
  assert.equal(ctx.db.all('audit').filter(x=>x.target===op.id).length,1);
  assert.equal(rows().length,before.length+1);
});

test('M14 scheduler loses authority and cannot activate after restart',t=>{
  const {ctx,editor,version,restart,tick}=setup(t);
  const approved=prepare(ctx,'ops',{screen:'orders',value:'Blocked'});
  client(ctx,'publisher')('schedule',{...approved,due:ctx.now+10});
  client(ctx,'admin-a')('revoke',{target:'publisher',role:'publish',reason:'Shift ended'});
  ctx.now+=11;restart();tick();restart();tick();
  assert.equal(editor('query',{screen:'orders'}).version,version);
  assert.equal(ctx.db.all('audit').filter(a=>a.event==='schedule-refused').length,1);
  assert.equal(ctx.db.all('schedules').length,0);
});
