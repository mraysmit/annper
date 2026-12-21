import { id, key, token, requireThat } from '../domain/rules.mjs';

export const roles = ['admin','author','security','publish','Product','Security','Test'];
export const has = (db,subject,role) => db.get('grants',key(subject,role))?.id;
export function audit(ctx, event, target, reason='') {
  const entry = { id:id(), app:ctx.app, actor:ctx.subject, at:ctx.now, event, target, reason };
  ctx.db.put('audit',entry.id,entry);
}
export function issueSession(db,subject,now,ttl=3600000) {
  requireThat(token(subject) && ttl>0);
  const session = { id:id(), subject, expires:now+ttl, csrf:id() };
  db.put('sessions',session.id,session);
  return session;
}
export function identify(db,sessionId,now) {
  const session = db.get('sessions',sessionId);
  requireThat(session && session.expires>now,'expired');
  return session;
}
export function bootstrap(db,admins) {
  requireThat(new Set(admins).size>=2 && admins.every(token),'minimum');
  db.transaction(()=>{
    requireThat(db.all('grants').length===0);
    for (const subject of admins) db.put('grants',key(subject,'admin'),{id:id(),subject,role:'admin'});
  });
}
export function grants(ctx,cmd) {
  const {db,subject} = ctx;
  requireThat(has(db,subject,'admin'));
  if (cmd.type === 'grants') return { current:db.all('grants'), pending:db.all('proposals') };
  const reason=typeof cmd.reason==='string'&&cmd.reason.trim();
  requireThat(reason && reason.length<=240,'reason');
  if (cmd.type==='propose') {
    requireThat(token(cmd.target) && cmd.target!==subject && roles.includes(cmd.role));
    requireThat(!has(db,cmd.target,cmd.role),'duplicate');
    const proposal={id:id(), proposer:subject, authority:has(db,subject,'admin'), target:cmd.target, role:cmd.role};
    db.put('proposals',proposal.id,proposal);
    audit(ctx,'propose',proposal,reason);
    return proposal;
  }
  if (cmd.type==='approveGrant') {
    const p=db.get('proposals',cmd.id);
    requireThat(p && p.target!==subject && p.proposer!==subject && p.authority===has(db,p.proposer,'admin'));
    requireThat(!has(db,p.target,p.role),'duplicate');
    db.put('grants',key(p.target,p.role),{subject:p.target,role:p.role,id:id()});
    db.remove('proposals',p.id);
    audit(ctx,'grant',p,reason);
    return {ok:true};
  }
  requireThat(cmd.type==='revoke' && cmd.target!==subject && has(db,cmd.target,cmd.role));
  requireThat(cmd.role!=='admin' || db.all('grants').filter(g=>g.role==='admin').length>2,'minimum');
  db.remove('grants',key(cmd.target,cmd.role));
  audit(ctx,'revoke',{target:cmd.target,role:cmd.role},reason);
  return {ok:true};
}
