import { compile, clone, digest, id, key, policy, requireThat, Refusal } from '../domain/rules.mjs';
import { audit, has, roles } from './identity.mjs';

const reviewers = ['Product','Security','Test'];
function reviewable(ctx,draft) {
  const checked=compile(draft.data,ctx.catalogue[ctx.app]);
  requireThat(checked.digest && draft.checked===checked.digest,'validation');
  return checked.digest;
}
function eligible(ctx,draft) {
  const hash=reviewable(ctx,draft);
  const people=new Set();
  for(const role of reviewers) {
    const review=draft.reviews[role];
    requireThat(review && review.digest===hash && !draft.contributors.includes(review.by)
      && review.grant===has(ctx.db,review.by,role) && !people.has(review.by),'reviews');
    people.add(review.by);
  }
  return hash;
}
function activate(ctx,draft,reason) {
  const {db,app,subject}=ctx;
  requireThat(has(db,subject,'publish'));
  const hash=eligible(ctx,draft);
  requireThat(db.get('active',app)?.id===draft.base,'stale');
  const release={id:id(), app, digest:hash, data:draft.data, at:ctx.now, previous:draft.base};
  db.put('releases',release.id,release);
  db.put('active',app,{id:release.id});
  db.remove('schedules',app);
  db.put('drafts',app,newDraft(draft.data,release.id));
  audit(ctx,'activate',release.id,reason);
  return {id:release.id,digest:hash};
}
function newDraft(data,base) {
  return {id:id(),base,revision:0,data,undo:[],redo:[],reviews:{},contributors:[],checked:null};
}
function mutate(ctx,draft,cmd) {
  const {subject,app,db}=ctx;
  const author=has(db,subject,'author'), security=has(db,subject,'security');
  const previous=clone(draft.data);
  let role='author';
  if (cmd.type==='undo' || cmd.type==='redo') {
    const stack=draft[cmd.type], last=stack.at(-1);
    requireThat(last && has(db,subject,last.role));
    draft[cmd.type==='undo'?'redo':'undo'].push({role:last.role,data:previous});
    draft.data=stack.pop().data;
  } else {
    if (cmd.type==='assign') {
      requireThat(security && cmd.target!==subject);
      const member=draft.data.users.find(u=>u.subject===cmd.target);
      requireThat(member,'target');
      member.roles=cmd.roles;
      member.active=cmd.active;
      role='security';
    } else {
      requireThat(author);
      if(cmd.type==='import') {
        const result=compile(cmd.data,ctx.catalogue[app]);
        if(result.issues.length) return result;
        requireThat(digest(cmd.data.users)===digest(previous.users));
        draft.data=clone(cmd.data);
      } else {
        const screen=draft.data.screens.find(s=>s.id===cmd.screen);
        requireThat(screen,'screen');
        if(cmd.field) {
          const field=screen.fields.find(f=>f.id===cmd.field);
          requireThat(field,'field');
          field.label=cmd.value;
        } else screen.title=cmd.value;
      }
    }
    const result=compile(draft.data,ctx.catalogue[app]);
    if(result.issues.length) return result;
    draft.undo.push({role,data:previous});
    draft.undo=draft.undo.slice(-50);
    draft.redo=[];
  }
  if(!draft.contributors.includes(subject)) draft.contributors.push(subject);
  draft.revision++;
  draft.reviews={};
  draft.checked=null;
  if(db.remove('schedules',app)) audit(ctx,'cancel-schedule',draft.id,'candidate changed');
  audit(ctx,cmd.type,draft.id);
  db.put('drafts',app,draft);
  return {revision:draft.revision};
}
export function studio(ctx,cmd) {
  const {db,subject,app,catalogue}=ctx;
  const grants=roles.filter(r=>has(db,subject,r));
  requireThat(grants.length && Object.hasOwn(catalogue,app));
  let draft=db.get('drafts',app);
  if(cmd.type==='create') {
    requireThat(grants.includes('author') && !draft);
    draft=newDraft(clone(catalogue[app]));
    draft.contributors.push(subject);
    db.put('drafts',app,draft);
    audit(ctx,'create',draft.id);
    return {id:draft.id};
  }
  requireThat(draft,'missing');
  const active=db.get('active',app)?.id;
  if(cmd.type==='draft') {
    const current=active && db.get('releases',active);
    const changed=draft.data.screens.filter(s=>digest(s)!==digest(current?.data.screens.find(x=>x.id===s.id)??null)).map(s=>s.id);
    if(current&&digest(current.data.users)!==digest(draft.data.users))changed.push('application access');
    const dependencies=draft.data.screens.flatMap(s=>s.fields.filter(f=>f.lookup)
      .map(f=>({source:s.id+'.'+f.id,target:f.lookup})));
    const approvals=reviewers.filter(r=>draft.reviews[r] && draft.reviews[r].grant===has(db,draft.reviews[r].by,r));
    const actions=[];
    if(grants.includes('author')) actions.push('edit','import','validate');
    if(grants.includes('security')) actions.push('assign');
    for(const k of ['undo','redo']) if(grants.includes(draft[k].at(-1)?.role)) actions.push(k);
    if(draft.checked) {
      if(!draft.contributors.includes(subject) && !approvals.some(role=>draft.reviews[role].by===subject))
        actions.push(...reviewers.filter(r=>grants.includes(r)&&!approvals.includes(r)));
      if(grants.includes('publish') && approvals.length===reviewers.length) actions.push('publish','schedule');
    }
    if(active && grants.includes('publish')) actions.push('withdraw',...(current.previous?['rollback']:[]));
    return {id:draft.id,revision:draft.revision,active,checked:draft.checked,approvals,changed,actions,
      applications:Object.keys(catalogue).map(id=>({id,title:catalogue[id].title})),
      screens:draft.data.screens,dependencies, scheduled:db.get('schedules',app)?.due,
      users:grants.includes('security')?draft.data.users:undefined,
      audit:db.all('audit').filter(a=>a.app===app).slice(-20).map(({event,at,actor})=>({event,at,actor}))};
  }
  requireThat(draft.id===cmd.draft && draft.revision===cmd.revision,'stale');
  if(['edit','import','assign','undo','redo'].includes(cmd.type)) return mutate(ctx,draft,cmd);
  if(cmd.type==='preview') {
    const {screen,fields}=policy(draft.data,cmd.target,cmd.screen);
    return {title:screen.title,fields:fields.map(f=>({id:f.id,label:f.label,type:f.type})),rows:[]};
  }
  if(cmd.type==='validate') {
    requireThat(grants.includes('author'));
    const result=compile(draft.data,catalogue[app]);
    if(draft.checked!==result.digest) draft.reviews={};
    draft.checked=result.digest;
    db.put('drafts',app,draft);
    audit(ctx,'validate',draft.id);
    return result;
  }
  const reason=typeof cmd.reason==='string'&&cmd.reason.trim();
  requireThat(reason && reason.length<=240,'reason');
  if(['withdraw','rollback'].includes(cmd.type)) {
    requireThat(grants.includes('publish') && active && cmd.active===active);
    const release=db.get('releases',active);
    if(cmd.type==='rollback') {
      const prior=release.previous && db.get('releases',release.previous);
      requireThat(prior && !prior.withdrawn && prior.app===app,'unavailable');
      db.put('active',app,{id:prior.id});
      draft.base=prior.id;
    } else { db.remove('active',app); delete draft.base; }
    release.withdrawn=true;
    db.put('releases',active,release);
    draft.revision++;
    draft.reviews={};
    draft.checked=null;
    db.put('drafts',app,draft);
    db.remove('schedules',app);
    audit(ctx,cmd.type,active,reason);
    return {ok:true};
  }
  requireThat(reviewable(ctx,draft)===cmd.digest,'stale');
  if(cmd.type==='review') {
    requireThat(reviewers.includes(cmd.role) && grants.includes(cmd.role) && !draft.contributors.includes(subject));
    const reviews=Object.entries(draft.reviews).filter(([r,v])=>has(db,v.by,r)===v.grant);
    requireThat(!reviews.some(([r,v])=>r===cmd.role || v.by===subject),'duplicate');
    draft.reviews=Object.fromEntries(reviews);
    draft.reviews[cmd.role]={by:subject,digest:draft.checked,grant:has(db,subject,cmd.role)};
    db.put('drafts',app,draft);
    audit(ctx,'review',{digest:draft.checked,role:cmd.role},reason);
    return {ok:true};
  }
  requireThat(grants.includes('publish'));
  if(cmd.type==='publish') return activate(ctx,draft,reason);
  requireThat(cmd.type==='schedule' && Number.isSafeInteger(cmd.due) && cmd.due>ctx.now,'schedule');
  requireThat(!db.get('schedules',app),'duplicate');
  db.put('schedules',app,{app,subject,due:cmd.due,reason,grant:has(db,subject,'publish'),
    draft:draft.id,revision:draft.revision,digest:eligible(ctx,draft)});
  audit(ctx,'schedule',draft.id,reason);
  return {ok:true};
}

export function runDue(context) {
  const {db,now}=context;
  for(const item of db.all('schedules')) {
    if(item.due>now) continue;
    const ctx={...context,app:item.app,subject:item.subject};
    const draft=db.get('drafts',item.app);
    try {
      requireThat(item.grant===has(db,item.subject,'publish') && item.draft===draft.id
        && item.revision===draft.revision && item.digest===draft.checked,'stale');
      activate(ctx,draft,item.reason);
    } catch(error) {
      if(!(error instanceof Refusal)) throw error;
      db.remove('schedules',item.app);
      audit(ctx,'schedule-refused',item.draft,error.code);
    }
  }
}
