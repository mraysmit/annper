import { requireThat, token, key, policy } from '../domain/rules.mjs';
import { identify, grants } from './identity.mjs';
import { studio } from './studio.mjs';
import { query, authorize } from './query.mjs';
import { admit, inspect } from './operations.mjs';

export function dispatch(context,sessionId,cmd) {
  const {db,now,catalogue}=context;
  return db.transaction(()=>{
    const {subject}=identify(db,sessionId,now);
    const app=cmd.app;
    requireThat(token(app) && Object.hasOwn(catalogue,app));
    const ctx={...context,app,subject};
    switch(cmd.type) {
      case 'logout': db.remove('sessions',sessionId); return {ok:true};
      case 'grants': case 'propose': case 'approveGrant': case 'revoke': return grants(ctx,cmd);
      case 'menu': {
        const active=db.get('active',app);
        requireThat(active,'withdrawn');
        const release=db.get('releases',active.id);
        const screens=[];
        for(const s of release.data.screens) {
          try { policy(release.data,subject,s.id); screens.push({id:s.id,title:s.title}); }
          catch(error) { if(error.code!=='refused') throw error; }
        }
        requireThat(screens.length);
        const applications=[];
        for(const id of Object.keys(catalogue)){
          const current=db.get('active',id);
          if(!current)continue;
          const data=db.get('releases',current.id).data;
          if(data.screens.some(s=>{
            try { policy(data,subject,s.id);return true; }
            catch(e){if(e.code!=='refused')throw e;return false;}
          }))applications.push({id,title:data.title});
        }
        return {name:release.data.title,version:release.id,digest:release.digest,screens,applications};
      }
      case 'query': case 'lookup': return query(ctx,cmd);
      case 'change': case 'action': case 'output': return admit(ctx,cmd);
      case 'recent': case 'status': case 'cancel': case 'file': return inspect(ctx,cmd);
      case 'preference': {
        authorize(ctx,cmd);
        requireThat(token(cmd.setting),'setting');
        const slot=key(subject,app,cmd.setting==='theme'?null:cmd.screen,cmd.setting);
        if(cmd.value!==undefined) {
          requireThat(['number','boolean','string'].includes(typeof cmd.value) && String(cmd.value).length<=200,'value');
          db.put('preferences',slot,cmd.value);
        }
        return {value:db.get('preferences',slot)};
      }
      case 'messages': case 'ack': {
        authorize(ctx,cmd);
        const inbox=db.all('messages').filter(m=>m.app===app&&m.subject===subject && m.at<=now);
        if(cmd.type==='ack') {
          const item=inbox.find(m=>m.id===cmd.id);
          requireThat(item);
          item.read=true;
          db.put('messages',item.id,item);
        }
        return inbox.map(({id,at,text,read})=>({id,at,text,read}));
      }
      default: return studio(ctx,cmd);
    }
  });
}
