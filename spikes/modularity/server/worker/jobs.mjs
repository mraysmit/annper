import { runDue } from '../services/studio.mjs';
import { settle, deliver } from '../services/operations.mjs';

export function tick(context, report = () => {}) {
  const {db}=context;
  db.transaction(()=>runDue(context));
  for(const queued of db.all('operations')) if(queued.outcome==='pending') {
    try { settle(context,queued); } catch { report('provider',queued.id); }
  }
  for(const event of db.all('outbox')) {
    try { deliver(context,event); } catch { report('effect',event.id); }
  }
  for(const file of db.all('files')) if(file.expires<=context.now) db.remove('files',file.id);
}
