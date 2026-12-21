import type {Browser,Transport} from '../ports/index.js';
import type {FileData} from '../state/model.js';

export async function connect(){
  const session=await fetch('/session',{cache:'no-store'});
  if(!session.ok)throw Error('expired');
  const {csrf,subject}=await session.json();
  const transport:Transport={
    async call<T>(type:string,params:object,signal?:AbortSignal):Promise<T>{
      const response=await fetch('/api',{method:'POST',cache:'no-store',signal,
        headers:{'Content-Type':'application/json','X-CSRF':csrf},body:JSON.stringify({...params,type})});
      const result=await response.json();
      if(!response.ok)throw Object.assign(Error(result.code||'unavailable'),{
        reference:typeof result.reference==='string'&&/^[a-f0-9-]{36}$/.test(result.reference)?result.reference:undefined});
      return result;
    }
  };
  return {transport,subject:String(subject)};
}
export function csv(data:FileData) {
  const cell=(v:unknown)=>{
    let s=String(v??'');
    if(/^\s*[=+@-]/.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  return [data.headings,...data.cells].map(row=>row.map(cell).join(',')).join('\r\n');
}
export function browser():Browser {
  const windows=new Set<Window>(),urls=new Set<string>();
  function route(app:string,screen:string){return '/?'+new URLSearchParams({app,screen});}
  return {
    unique:()=>crypto.randomUUID(),
    route(app,screen){const target=route(app,screen);if(location.pathname+location.search!==target)history.pushState(null,'',target);},
    detach(app,screen){
      const child=window.open(route(app,screen),'_blank','popup,width=1100,height=800');
      if(child){child.opener=null;windows.add(child);}
    },
    output(data){
      if(data.format==='print'){
        const frame=document.createElement('iframe');
        frame.title='Print document';frame.className='print-frame';
        document.body.append(frame);
        try {
          const doc=frame.contentDocument!,table=doc.createElement('table');
          const styles=doc.createElement('link');
          styles.rel='stylesheet';styles.href='/print.css';
          const head=table.createTHead().insertRow();
          for(const label of data.headings){
            const th=doc.createElement('th');th.textContent=label;th.scope='col';head.append(th);
          }
          const body=table.createTBody();
          for(const cells of data.cells){
            const row=body.insertRow();
            for(const value of cells)row.insertCell().textContent=String(value??'');
          }
          doc.body.append(table);
          styles.onload=()=>{try{frame.contentWindow?.print();}finally{frame.remove();}};
          styles.onerror=()=>frame.remove();
          doc.head.append(styles);
        } catch(error) {frame.remove();throw error;}
      } else {
        const url=URL.createObjectURL(new Blob([csv(data)],{type:'text/csv;charset=utf-8'}));
        urls.add(url);
        const link=document.createElement('a');link.download='report.csv';link.href=url;link.click();
        setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url);},1000);
      }
    },
    repeat(fn,ms){const handle=setInterval(fn,ms);return ()=>clearInterval(handle);},
    dispose(){for(const u of urls)URL.revokeObjectURL(u);urls.clear();for(const w of windows)w.close();windows.clear();
      document.querySelectorAll('.print-frame').forEach(frame=>frame.remove());}
  };
}
