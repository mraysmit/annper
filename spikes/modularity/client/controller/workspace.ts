import {freeze} from '../contracts/display.js';
import type {EventData,Intent,CommandKey} from '../contracts/display.js';
import type {Dependencies} from '../ports/index.js';
import type {Snapshot,Tab,Page,Menu,Receipt,Pending,FileData} from '../state/model.js';
import {dirty,selected} from '../state/model.js';
import {draft,submission,update} from '../state/drafts.js';
import {Reads,Preferences} from '../state/reads.js';

function valid(r:Receipt,p:Pending,screen:string) {
  if(!r||r.identity!==p.identity||r.screen!==screen||r.type!==p.type||typeof r.id!=='string'||!r.id||
    (p.id&&r.id!==p.id)) return false;
  if(r.outcome!=='committed')return ['pending','conflict','rejected','cancelled'].includes(r.outcome);
  if(r.restricted===true&&r.results===undefined)return true;
  if(p.type==='action')return typeof r.results==='string';
  if(p.type==='output')return typeof r.results==='number'&&Number.isSafeInteger(r.results)&&r.results>=0;
  const rows=r.results;
  return Array.isArray(rows)&&rows.length>0&&rows.every(row=>row&&typeof row.key==='string'&&row.key&&
    Number.isSafeInteger(row.version)&&row.version>0&&typeof row.token==='string'&&row.token)&&
    new Set(rows.map(row=>row.token)).size===rows.length&&new Set(rows.map(row=>row.key)).size===rows.length&&
    (!p.tokens||p.tokens.length===rows.length&&p.tokens.every(token=>rows.some(row=>row.token===token)));
}
export class Workspace {
  private reads=new Reads();
  private preferences=new Preferences();
  private stop:()=>void;
  private sequence=0;
  private themeRevision=0;
  private state:Snapshot;
  private deferred=new Map<string,EventData>();
  private get shell(){return this.state.workspace;}
  private get current(){return this.shell.tabs.find(t=>t.id===this.shell.current);}
  constructor(private ports:Dependencies,subject:string,private notify:(state:Snapshot)=>void, app='ops') {
    this.state={subject,dark:false,revision:0,ended:false,workspace:{app,current:'',tabs:[]}};
    this.stop=ports.browser.repeat(()=>{
      const t=this.current;
      if(!t || this.shell.prompt) return;
      if(t.pending) void this.check(t);
      else if(t.phase==='ready'&&!dirty(t)&&!t.editing) void this.load(t);
    },30000);
  }
  private paint() {
    if(this.state.ended) return;
    this.state.revision++;
    this.notify(freeze(structuredClone(this.state)));
    if(this.current) this.current.focus=undefined;
  }
  private active(t:Tab){return !this.state.ended && this.shell.tabs.includes(t);}
  private error(t:Tab,error:unknown){
    const code=(error as Error).message;
    if(code==='expired') return this.dispose();
    if(code==='refused'||code==='withdrawn') {
      this.reads.cancel(t.id);this.deferred.delete(t.id);
      t.page=undefined;t.latest=undefined;t.messages=undefined;t.edits={};t.selected=undefined;t.file=undefined;
      t.search='';t.applied='';t.filters={};t.appliedFilters=undefined;t.master=undefined;t.link=undefined;t.changed=[];t.expanded=[];t.errors={};t.editing=false;
      t.phase='refused'; t.message='Access or version unavailable';
      this.paint();
    } else {
      const reference=(error as {reference?:string}).reference;
      t.phase='recovery';t.message='Request failed. Retry when connected.'+(reference?' Reference '+reference:'');
    }
  }
  async start(screen?:string) {
    const app=this.shell.app;
    const seq=++this.sequence;
    this.reads.cancel();
    this.shell.menu=undefined;
    this.shell.tabs=[];this.shell.current='';
    this.paint();
    try {
      const menu=await this.ports.transport.call<Menu>('menu',{app});
      if(this.state.ended || seq!==this.sequence) return;
      this.shell.menu=menu;
      await this.create(menu.screens.find(s=>s.id===screen)?.id??menu.screens[0].id);
    } catch(e) {
      if(seq!==this.sequence || this.state.ended) return;
      if((e as Error).message==='expired') this.dispose();
      else {this.shell.menu={version:'',name:'Access unavailable',screens:[]};this.paint();}
    }
  }
  private async create(screen:string,origin?:Tab['origin']) {
    const item=this.shell.menu?.screens.find(s=>s.id===screen);
    if(!item) return;
    const t:Tab={id:this.ports.browser.unique(),app:this.shell.app,screen,version:this.shell.menu!.version,
      title:item.title,phase:'loading',offset:0,search:'',applied:'',editing:false,edits:{},revision:0,
      message:'',changed:[],errors:{},expanded:[],filters:{},origin};
    this.shell.tabs.push(t); this.activate(t);
    await this.load(t);
    if(!this.active(t)||!t.page) return;
    const themeRevision=this.themeRevision;
    await this.reads.perform(t.id,'theme',signal=>this.ports.transport.call<{value?:boolean}>('preference',
      {app:t.app,screen:t.screen,setting:'theme'},signal),
      r=>{if(themeRevision===this.themeRevision&&t===this.current && typeof r.value==='boolean')this.state.dark=r.value;},
      e=>this.error(t,e),()=>this.paint());
  }
  private activate(t:Tab){
    this.shell.current=t.id;
    this.ports.browser.route(t.app,t.screen);
  }
  async load(t:Tab,force=false) {
    if(!this.active(t)||dirty(t)||t.pending) return;
    const query={app:t.app,screen:t.screen,version:t.version,offset:t.offset,count:50,search:t.applied,
      sort:t.sort,desc:t.desc,master:t.master,...t.appliedFilters,etag:force?undefined:t.page?.etag};
    t.phase='loading';this.paint();
    return this.reads.perform(t.id,'page',
      signal=>this.ports.transport.call<Page & {unchanged?:boolean}>('query',query,signal),result=>{
        if(!result.unchanged) {
          const before=new Map(t.page?.rows.map(r=>[r.key,r.version]));
          t.changed=t.page?result.rows.filter(r=>before.get(r.key)!==r.version).map(r=>r.key):[];
          t.page=result; t.master=result.master;
          if(!selected(t)) t.selected=result.rows[0]?.key;
          if(result.kind==='tree'&&!before.size) t.expanded=result.rows.map(r=>r.key);
        }
        t.phase=t.page?.total||t.page?.kind==='action'?'ready':'empty';
      },e=>this.error(t,e),()=>this.paint());
  }
  private ask(t:Tab,next:EventData,confirm=false) {
    this.shell.prompt={id:this.ports.browser.unique(),instance:t.id,next,
      title:confirm?'Confirm command':'Unsaved changes',
      text:confirm?'Continue with this command?':'Save changes before continuing?',
      choices:confirm?['Confirm','Cancel']:t.phase==='conflict'?['Discard','Cancel']:['Save','Discard','Cancel']};
    this.paint();
  }
  private reset(t:Tab) {
    t.edits={};t.latest=undefined;t.editing=false;t.errors={};t.message='';t.phase='ready';t.revision++;
    if(!selected(t)) t.selected=t.page?.rows[0]?.key;
    this.deferred.delete(t.id);
  }
  async handle(intent:Intent) {
    if(this.state.ended || intent.instance!==this.shell.current || intent.revision!==this.state.revision) return;
    const t=this.current, prompt=this.shell.prompt;
    if(prompt) {
      if(!t || intent.kind!=='answer'||prompt.id!==intent.prompt||prompt.instance!==t.id||!prompt.choices.includes(intent.choice)) return;
      this.shell.prompt=undefined;
      if(intent.choice==='Cancel') {this.paint();return;}
      if(intent.choice==='Save') {this.deferred.set(t.id,prompt.next);return this.send(t,'save');}
      if(intent.choice==='Discard') this.reset(t);
      return this.event(prompt.next,intent.choice==='Confirm');
    }
    return this.event(intent);
  }
  private async event(event:EventData,confirmed=false):Promise<void> {
    const t=this.current;
    if(event.kind==='input' && t) {
      if(t.pending||t.phase==='loading'||t.phase==='conflict')return;
      if(event.field==='search') t.search=String(event.value);
      else if(event.field.startsWith('filter.'))t.filters[event.field.slice(7)]=event.value;
      else if(event.field==='link') t.link=String(event.value);
      else update(t,event.field,event.value,event.row);
      this.paint();return;
    }
    if(event.kind!=='command') return;
    const {key,target}=event;
    if(t?.pending && ['chooseApp','logout','close'].includes(key)) {
      // The operation survives this tab. Reopening uses the authorized receipt.
      this.deferred.delete(t.id);
    }
    if(t?.pending&&!['chooseApp','logout','close','duplicate','chooseScreen','selectTab','status','cancel'].includes(key))return;
    if(t?.phase==='conflict'&&key==='reloadLatest') {this.reset(t);await this.load(t,true);return;}
    if(t?.phase==='conflict'&&key==='revise'&&t.latest){
      const current=t.latest;
      for(const [id,edit] of Object.entries(t.edits)){
        const row=current.rows.find(r=>r.key===id);
        if(!row||edit.op!=='update')return;
      }
      t.page=current;t.latest=undefined;
      for(const [id,edit] of Object.entries(t.edits)) {
        edit.original=current.rows.find(r=>r.key===id);
        edit.revision=++t.revision;
      }
      t.phase='ready';t.message='Review your changes against the current version before saving.';
      this.paint();return;
    }
    if(t?.phase==='conflict'&&key==='save')return;
    if(t && !t.pending && dirty(t) && ['chooseApp','logout','close','refresh','previous','next','selectRow','master','search','clear','sort','new','delete'].includes(key))
      return this.ask(t,event);
    if(key==='logout'||key==='chooseApp') {
      const unsaved=this.shell.tabs.find(x=>!x.pending&&dirty(x));
      if(unsaved){this.activate(unsaved);return this.ask(unsaved,event);}
      if(key==='logout') {
        const app=this.shell.app;
        this.dispose();
        await this.ports.transport.call('logout',{app}).catch(()=>{});
      } else if(target) {
        this.shell.app=target;this.preferences.clear();this.state.dark=false;
        await this.start();
      }
      return;
    }
    if(key==='chooseScreen' && target) return this.create(target);
    if(key==='selectTab') {
      const tab=this.shell.tabs.find(x=>x.id===target);
      if(tab)this.activate(tab);
      this.paint();return;
    }
    if(!t) {if(key==='refresh')await this.start();return;}
    if(key==='duplicate') return this.create(t.screen);
    if(key==='browse'&&t.editing&&t.screen==='orders'&&!t.pending)
      return this.create('customers',{id:t.id,revision:t.revision,field:'customer'});
    if(key==='pick'&&t.origin&&!dirty(t)) {
      const origin=t.origin,owner=this.shell.tabs.find(x=>x.id===origin.id),row=selected(t);
      if(!row||!owner||!owner.editing||owner.pending||owner.revision!==origin.revision||
        !owner.page?.columns.find(f=>f.id===origin.field)?.options?.some(o=>o.key===row.key)){
        t.phase='stale';t.message='Selection no longer available. Reopen the picker.';this.paint();return;
      }
      update(owner,origin.field,row.key);
      this.reads.cancel(t.id);this.shell.tabs=this.shell.tabs.filter(x=>x!==t);
      owner.focus=origin.field;this.activate(owner);this.paint();return;
    }
    if(key==='detach') {this.ports.browser.detach(t.app,t.screen);return;}
    if(key==='close') {
      this.reads.cancel(t.id);this.deferred.delete(t.id);
      this.shell.tabs=this.shell.tabs.filter(x=>x!==t);
      const last=this.shell.tabs.at(-1);
      if(last) this.activate(last); else this.shell.current='';
      this.paint();return;
    }
    if(key==='status'||key==='cancel') return this.check(t,key==='cancel');
    if(t.pending || t.phase==='loading' && !['refresh','master'].includes(key)) return;
    if(key==='recover') {
      if(dirty(t))return;
      const revision=t.revision;
      return void await this.reads.perform(t.id,'recent',
        signal=>this.ports.transport.call<Receipt[]>('recent',{app:t.app},signal),items=>{
          if(t.revision!==revision||t.pending||dirty(t))return;
          const result=items.reverse().find(x=>x.screen===t.screen);
          t.message=result?'Last operation '+result.id+' · '+result.outcome:'No recent operations';
          if(result?.outcome==='pending') {
            t.pending={identity:result.identity,id:result.id,revision:t.revision,type:result.type,format:result.format};
            t.phase='pending';
          } else if(result?.outcome==='committed'&&result.format&&!result.restricted){
            t.file={identity:result.identity,format:result.format};
          }
        },e=>this.error(t,e),()=>this.paint());
    }
    if(key==='theme') {
      const app=t.app,screen=t.screen;
      this.themeRevision++;
      return this.preferences.save(JSON.stringify([this.state.subject,app,'theme']),this.state.dark,!this.state.dark,
        value=>this.ports.transport.call('preference',{app,screen,setting:'theme',value}),
        v=>{if(!this.state.ended&&app===this.shell.app){this.state.dark=v;this.paint();}});
    }
    if(key==='messages'||key==='read') {
      return void await this.reads.perform(t.id,'messages',
        signal=>this.ports.transport.call<{id:string;text:string;read:boolean}[]>(key==='read'?'ack':'messages',
          {app:t.app,screen:t.screen,id:target},signal),
        list=>{t.messages=list;t.message=list.filter(x=>!x.read).map(x=>x.text).join(' · ')||'No unread messages';},
        e=>this.error(t,e),()=>this.paint());
    }
    if(key==='download' && t.file) {
      return void await this.reads.perform(t.id,'file',
        signal=>this.ports.transport.call<FileData>('file',{app:t.app,identity:t.file!.identity},signal),
        file=>this.ports.browser.output(file),e=>this.error(t,e),()=>this.paint());
    }
    if(key==='refresh'&&t.phase==='refused'&&!t.page){
      const app=this.shell.app;
      return this.event({kind:'command',key:'chooseApp',target:app});
    }
    if(key==='discard') this.reset(t);
    if(key==='filters')t.filtersOpen=!t.filtersOpen;
    if(key==='edit') t.editing=true;
    if(key==='new') {t.selected=undefined;t.editing=true;t.edits={new:draft(undefined,++t.revision)};}
    if(key==='expand' && target) t.expanded=t.expanded.includes(target)?t.expanded.filter(x=>x!==target):[...t.expanded,target];
    if(key==='selectRow' && t.page?.rows.some(r=>r.key===target)) {t.selected=target;t.editing=false;}
    if(['previous','next'].includes(key) && t.page) {
      const step=key==='next'?1:-1;
      if(t.page.kind==='record') {
        const index=t.page.rows.findIndex(r=>r.key===t.selected);
        t.selected=t.page.rows[(index+step+t.page.rows.length)%t.page.rows.length]?.key;
        t.editing=false;
      } else {t.offset=Math.max(0,t.offset+step*50);await this.load(t);return;}
    }
    if(['refresh','search','clear','sort','master'].includes(key)) {
      if(key==='sort') {t.desc=t.sort===target?!t.desc:false;t.sort=target;}
      if(key==='master') {t.master=target;t.link=undefined;}
      if(key==='clear') {t.search='';t.focus='search';t.filters={};t.appliedFilters=undefined;}
      if(key==='search'&&t.screen==='orders') {
        const f=t.filters,criteria:Record<string,string>={};
        for(const name of ['status','customer','region'])if(f[name])criteria[name]=String(f[name]);
        t.appliedFilters={criteria,fromDate:String(f.fromDate||''),hideCancelled:f.hideCancelled===true,groupBy:String(f.groupBy||'')};
      }
      if(key!=='refresh') {t.offset=0;t.applied=t.search;}
      t.message='';await this.load(t,true);return;
    }
    if(['delete','run','remove'].includes(key)&&!confirmed) return this.ask(t,event,true);
    if(['save','delete','run','add','remove','print','export'].includes(key)) return this.send(t,key);
    this.paint();
  }
  private async send(t:Tab,key:CommandKey) {
    if(t.pending||!t.page) return;
    const row=selected(t);
    const type=key==='run'?'action':key==='print'||key==='export'?'output':'change';
    if(key==='delete' && row) t.edits={[row.key]:{...draft(row,++t.revision),op:'delete'}};
    if(key==='run'&&!dirty(t)) t.edits.new=draft(undefined,++t.revision);
    const changes=submission(t);
    if(!changes){t.phase='invalid';this.deferred.delete(t.id);this.paint();return;}
    if(key==='add'||key==='remove') {
      const product=key==='add'?t.link:row?.values.product;
      if(!product) return;
      changes.push({token:'link',op:key==='add'?'insert':'delete',key:JSON.stringify([t.master,product]),
        version:row?.version,values:{}});
    }
    if(type==='change'&&!changes.length) {this.reset(t);this.paint();return;}
    const pending:Pending={identity:this.ports.browser.unique(),revision:t.revision,type,
      tokens:type==='change'?changes.map(c=>c.token):undefined,
      format:key==='export'||key==='print'?key:undefined};
    const payload=freeze({app:t.app,screen:t.screen,version:t.version,master:t.master,identity:pending.identity,
      ...(type==='action'?{values:changes[0].values,confirmed:true}:type==='output'?
        {format:key,search:t.applied,sort:t.sort,desc:t.desc,...t.appliedFilters}:
        {changes:changes.map(c=>t.page!.kind==='junction'?{...c,key:{customer:t.master,product:key==='add'?t.link:row?.values.product}}:c)})});
    t.pending=pending;t.phase='busy';t.message='Submitting';this.paint();
    await this.receive(t,pending,this.ports.transport.call<Receipt>(type,payload));
  }
  private async check(t:Tab,cancel=false) {
    if(!t.pending||t.phase==='busy') return;
    t.phase='busy';this.paint();
    await this.receive(t,t.pending,this.ports.transport.call<Receipt>(cancel?'cancel':'status',
      {app:t.app,identity:t.pending.identity,id:t.pending.id}));
  }
  private async receive(t:Tab,p:Pending,request:Promise<Receipt>) {
    let r:Receipt;
    try {
      r=await request;
      if(!valid(r,p,t.screen)) throw Error('unknown');
    } catch(e) {
      if(!this.active(t)||t.pending!==p) return;
      if(['expired','withdrawn','refused'].includes((e as Error).message)) this.error(t,e);
      else {t.phase='pending';t.message='Outcome unknown. Check status before retrying. Reference '+p.identity;}
      this.paint();return;
    }
    if(!this.active(t)||t.pending!==p) return;
    p.id=r.id;
    if(r.restricted) {
      if(r.outcome!=='pending')t.pending=undefined;
      this.error(t,Error('withdrawn'));
      t.message='Version unavailable · '+r.id+' · '+r.outcome;this.paint();return;
    }
    if(r.outcome==='pending') {
      t.phase='pending';t.message='In progress · '+(r.progress??0)+'%';this.paint();return;
    }
    t.pending=undefined;
    const next=this.deferred.get(t.id);
    this.deferred.delete(t.id);
    if(r.outcome!=='committed') {
      if(Object.values(t.edits).some(e=>e.op==='delete'))this.reset(t);
      t.phase=r.outcome==='conflict'?'conflict':'invalid';t.message=r.reason??r.outcome;
      if(r.field){t.errors[r.field]=t.message;t.focus=r.field;}
      if(r.outcome==='conflict') {
        this.paint();
        return void await this.reads.perform(t.id,'page',
          signal=>this.ports.transport.call<Page>('query',{app:t.app,screen:t.screen,version:t.version,master:t.master,
            search:t.applied,sort:t.sort,desc:t.desc,offset:t.offset,...t.appliedFilters},signal),
          page=>{
            if(t.phase!=='conflict')return;
            const details=[];
            for(const [id,edit] of Object.entries(t.edits)) {
              const row=page.rows.find(x=>x.key===id);
              if(!row||edit.op!=='update'){t.message='Record unavailable. Reload to continue.';return;}
              for(const [field,value] of Object.entries(edit.raw))details.push(id+' · '+field+' · original '+edit.original?.values[field]+
                ' · current '+row.values[field]+' · proposed '+value);
            }
            if(details.length){t.latest=page;t.message=details.join(' | ');}
          },e=>this.error(t,e),()=>this.paint());
      }
      this.paint();return;
    }
    if(p.type==='output' && p.format) {
      t.file={identity:p.identity,format:p.format};t.phase='ready';t.message='Output ready · '+r.results+' rows';
    } else if(t.revision===p.revision) {
      this.reset(t);
      t.message=typeof r.results==='string'?r.results:'Change committed';
      if(r.effects==='pending')t.message+=' · delivery pending';
      if(Array.isArray(r.results)&&r.results.length===1)t.selected=r.results[0].key;
      if(next && this.current===t) return this.event(next);
      await this.load(t,true);
    }
    this.paint();
  }
  dispose() {
    if(this.state.ended)return;
    this.sequence++;this.stop();this.reads.cancel();this.preferences.clear();this.deferred.clear();this.ports.browser.dispose();
    this.state={revision:this.state.revision+1,subject:'',dark:false,ended:true,workspace:{app:'',tabs:[],current:''}};
    this.notify(freeze(structuredClone(this.state)));
  }
}
