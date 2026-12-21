import { createServer } from 'node:http';
import { id, Refusal, requireThat } from '../domain/rules.mjs';
import { dispatch } from '../services/dispatch.mjs';
import { identify } from '../services/identity.mjs';

export function host({context,assets,entry,diagnostic=()=>{}}) {
  return createServer(async (req,res)=>{
    const origin='http://127.0.0.1:'+req.socket.localPort;
    const reply=(status,data)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    try {
      requireThat(req.headers.host===origin.slice(7));
      const url=new URL(req.url,origin);
      if(req.method==='GET' && entry?.(url,res)) return;
      if(req.method==='GET' && assets.has(url.pathname)) {
        const {data,type}=assets.get(url.pathname);
        res.writeHead(200,{'Content-Type':type});
        res.end(data);
        return;
      }
      const sessionId=req.headers.cookie?.match(/(?:^|; *)annper=([a-f0-9-]+)/)?.[1]??'';
      if(req.method==='GET' && url.pathname==='/session') {
        const ctx=context(), session=identify(ctx.db,sessionId,ctx.now);
        return reply(200,{csrf:session.csrf,subject:session.subject});
      }
      requireThat(req.method==='POST' && url.pathname==='/api' && req.headers.origin===origin
        && req.headers['content-type']==='application/json');
      const chunks=[];
      let size=0;
      for await(const chunk of req) {
        size+=chunk.length;
        requireThat(size<=1000000,'too-large');
        chunks.push(chunk);
      }
      const ctx=context(), session=identify(ctx.db,sessionId,ctx.now);
      requireThat(req.headers['x-csrf']===session.csrf);
      const command=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const result=dispatch(ctx,sessionId,command);
      if(command.type==='logout') res.setHeader('Set-Cookie','annper=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return reply(200,result);
    } catch(error) {
      const reference=id();
      const code=error instanceof Refusal?error.code:error instanceof SyntaxError?'invalid':'unavailable';
      try { diagnostic({reference,code}); } catch { /* diagnostics cannot change a receipt */ }
      return reply(code==='expired'?401:code==='refused'?403:code==='unavailable'?503:400,{code,reference});
    }
  });
}
