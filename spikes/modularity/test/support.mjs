import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { connect } from '../server/store/sqlite.mjs';
import { tick } from '../server/worker/jobs.mjs';
import { catalogue,initialize,publish,client } from '../local/catalogue.mjs';
import { dispatch } from '../server/services/dispatch.mjs';
import { issueSession } from '../server/services/identity.mjs';
import { randomUUID } from 'node:crypto';

export function setup(t) {
  const dir=mkdtempSync(join(tmpdir(),'annper-sql-'));
  const path=join(dir,'store.sqlite');
  const ctx={db:connect(path),catalogue,now:1800000000000};
  t.after(()=>{ctx.db.close();rmSync(dir,{recursive:true,force:true});});
  initialize(ctx.db);
  const version=publish(ctx).id, risk=publish(ctx,'risk').id;
  const editor=client(ctx,'alex.smith');
  return {ctx,path,version,risk,editor,reader:client(ctx,'reader'),author:client(ctx,'author'),
    tick:()=>tick(ctx),restart:()=>{ctx.db.close();ctx.db=connect(path);}};
}
export const order={customer:'CUS-001',region:'EU',product:'PRD-100',orderDate:'2026-10-01',amount:'10',status:'Pending',owner:'Maya Chen'};
export const insert={op:'insert',token:'a',values:order};
export const command=(version,changes=[insert],screen='orders')=>({identity:randomUUID(),version,screen,changes});
export const status=(editor,r,app='ops')=>editor('status',{app,identity:r.identity});
export function transport(ctx,subject='alex.smith'){
  const session=issueSession(ctx.db,subject,ctx.now);
  return {call:async(type,params)=>dispatch(ctx,session.id,{type,...params})};
}
export const browser={unique:randomUUID,repeat:()=>()=>{},route:()=>{},detach:()=>{},output:()=>{},dispose:()=>{}};
