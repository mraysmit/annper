import test from 'node:test';
import assert from 'node:assert/strict';
import {checkModularity} from '../../../tests/contracts/modularity.cjs';
import {Reads,Preferences} from '../build/state/reads.js';
import {typed} from '../build/state/drafts.js';
import {prepare,client,publish} from '../local/catalogue.mjs';
import {collection} from '../server/services/query.mjs';
import {setup,command,status,transport} from './support.mjs';
import {openWorkspace} from './client.mjs';

test('strict M01 observations against the replacement', async t=>{
  const {ctx,editor,tick,version,risk}=setup(t);
  const orders=()=>ctx.db.all(collection('ops','orders'));
  await checkModularity({
    duplicateDelete(){
      const before=orders();
      const bytes=Buffer.from(JSON.stringify(before));
      const del={op:'delete',key:'ORD-1041',version:1};
      const r=editor('change',command(version,[{...del,token:'a'},{...del,token:'b'}]));
      tick();
      assert.deepEqual(orders(),before);
      assert.ok(Buffer.from(JSON.stringify(orders())).equals(bytes));
      assert.ok(orders().some(row=>row.id==='ORD-1035'));
      return {outcome:status(editor,r).outcome,removed:before.filter(row=>!orders().some(o=>o.id===row.id)).map(row=>row.id)};
    },
    async stock(){
      const stock=()=>editor('query',{screen:'inventory',master:'PRD-100'}).rows[0];
      const original=stock();
      const w=await openWorkspace(ctx,'inventory');
      const a=w.tab.id;
      await w.input('available','111',original.key);
      await w.command('save');
      await w.command('duplicate');
      const b=w.tab.id;
      await w.input('available','222',original.key);
      tick();
      await w.command('selectTab',a);
      await w.command('status');
      const draft=id=>w.state.workspace.tabs.find(t=>t.id===id).edits[original.key]?.raw.available??null;
      return {available:stock().values.available,draftA:draft(a),draftB:draft(b)};
    },
    async refresh(){
      const requests=[],wire=transport(ctx);
      const w=await openWorkspace(ctx,'orders',wire);
      const page=w.tab.page;
      wire.call=()=>new Promise(resolve=>requests.push(key=>resolve({...page,rows:[{...page.rows[0],key,version:4}]})));
      const first=w.command('refresh'),second=w.command('refresh');
      requests[1]('new');await second;requests[0]('old');await first;
      return {row:w.tab.page.rows[0].key,changed:w.tab.changed};
    },
    poll(){
      const r=editor('change',command(version));
      const counts=[orders().length];
      for(let i=0;i<3;i++){assert.equal(status(editor,r).outcome,'pending');counts.push(orders().length);}
      tick();
      assert.equal(orders().length,9);
      return counts;
    },
    action(){
      const request={app:'risk',screen:'limitCheck',version:risk,identity:'action-key',confirmed:true,
        values:{desk:'LON-RATES',position:'850000',jurisdiction:'united-kingdom',asOf:'2026-09-06'}};
      const first=editor('action',request);
      tick();tick();
      const second=editor('action',request);
      assert.equal(second.outcome,'committed');assert.equal(second.results,'Pass');
      return {sameOperation:first.id===second.id};
    },
    async preference(){
      let stored=10,rendered=10;
      const prefs=new Preferences(),writes=[];
      const save=value=>prefs.save('width',rendered,value,async v=>{
        writes.push(v);
        if(v===20)throw Error('refused');
        stored=v;
      },v=>{rendered=v;});
      await Promise.all([save(20),save(30)]);
      assert.deepEqual(writes,[20,30]);
      return {stored,rendered};
    },
    fields(){
      const value=typed({type:'flag'},false);
      return {amount:typed({type:'decimal'},'9007199254740993'),equal:value===null};
    },
    schedule(){
      publish(ctx,'ops',{screen:'orders',value:'Second version'});
      publish(ctx,'ops',{screen:'orders',value:'Third version'});
      const approved=prepare(ctx,'ops',{screen:'orders',value:'New label'});
      const publisher=client(ctx,'publisher');
      publisher('schedule',{...approved,due:ctx.now+3600000});
      ctx.now+=7200000;
      const run=()=>{
        const count=()=>ctx.db.all('releases').filter(r=>r.app==='ops').length;
        const before=count();tick();
        return [count()!==before,count(),!!ctx.db.get('schedules','ops')];
      };
      return {history:run(),draft:run()};
    }
  });
});
