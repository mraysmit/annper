// Sequence ownership covers the entire transition, including cleanup and failures.
export class Reads {
  private running=new Map<string,{owner:string;abort:AbortController}>();
  async perform<T>(owner:string,purpose:string,load:(signal:AbortSignal)=>Promise<T>,
    success:(value:T)=>void,failure:(error:unknown)=>void,finish:()=>void) {
    const key=JSON.stringify([owner,purpose]);
    const previous=this.running.get(key);
    const item={owner,abort:new AbortController()};
    this.running.set(key,item);
    previous?.abort.abort();
    const current=()=>this.running.get(key)===item;
    try {
      const value=await load(item.abort.signal);
      if(!current()) return false;
      success(value);
      return true;
    } catch(error) {
      if(current()) failure(error);
      return false;
    } finally {
      if(current()) { this.running.delete(key); finish(); }
    }
  }
  cancel(owner?:string) {
    for(const [key,item] of this.running) if(owner===undefined||item.owner===owner) {
      this.running.delete(key);
      item.abort.abort();
    }
  }
}
export class Preferences {
  private entries=new Map<string,{value:unknown;queue:Promise<void>;revision:number}>();
  save<T>(key:string,before:T,value:T,write:(v:T)=>Promise<unknown>,render:(v:T)=>void) {
    const item=this.entries.get(key)??{value:before,queue:Promise.resolve(),revision:0};
    this.entries.set(key,item);
    const revision=++item.revision;
    render(value);
    item.queue=item.queue.then(async()=>{
      if(this.entries.get(key)!==item) return;
      try { await write(value); item.value=value; }
      catch { if(item.revision===revision && this.entries.get(key)===item) render(item.value as T); }
    });
    return item.queue;
  }
  clear(){this.entries.clear();}
}
