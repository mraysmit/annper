import { randomUUID } from 'node:crypto';
import { issueSession } from '../server/services/identity.mjs';

// A single-use local sign-in link is issued by the test process, never by the public API.
export function signIn(context) {
  const tickets=new Map();
  return {
    issue(subject,destination='/') {
      const path='/start/'+randomUUID();
      tickets.set(path,{subject,destination});
      return path;
    },
    entry(url,res) {
      const ticket=tickets.get(url.pathname);
      if(!ticket) return false;
      tickets.delete(url.pathname);
      const {db,now}=context();
      const session=issueSession(db,ticket.subject,now);
      res.writeHead(303,{Location:ticket.destination,'Set-Cookie':'annper='+session.id+'; HttpOnly; SameSite=Strict; Path=/'});
      res.end();
      return true;
    }
  };
}
