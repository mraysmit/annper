import { application } from '../server/entry/app.mjs';
import { catalogue, firstSlice, initialize, people, publish } from './catalogue.mjs';
import { signIn } from './session.mjs';

const expanded=process.argv.includes('--expanded');
const definitions=expanded?catalogue:firstSlice();
const app=application({file:expanded?'expanded.sqlite':'local.sqlite',catalogue:definitions});
initialize(app.db);
for(const key of Object.keys(definitions)) if(!app.db.get('drafts',key)) publish(app.context(),key);
const tickets=signIn(app.context);
const server=app.serve({entry:tickets.entry});
server.listen(0,'127.0.0.1',()=>{
  console.log('Local test identities only. Open each link once in a separate browser profile.');
  for(const name of people) console.log(name,'http://127.0.0.1:'+server.address().port+
    tickets.issue(name,['alex.smith','reader'].includes(name)?'/':'/?studio'));
});
const timer=setInterval(()=>app.work(),500);
process.once('SIGINT',()=>{clearInterval(timer);server.close(()=>app.db.close());});
