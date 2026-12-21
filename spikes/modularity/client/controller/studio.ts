import {freeze} from '../contracts/display.js';
import type {Intent} from '../contracts/display.js';
import type {Dependencies} from '../ports/index.js';
import type {StudioDraft,Snapshot,Column} from '../state/model.js';
import {Reads} from '../state/reads.js';
import {Administration} from './administration.js';

export class StudioController {
  private state:Snapshot;
  private reads=new Reads();
  private get studio(){return this.state.studio!;}
  private epoch=0;
  private access:Administration;
  constructor(private ports:Dependencies,subject:string,private notify:(s:Snapshot)=>void) {
    this.access=new Administration(ports.transport);
    this.state={subject,ended:false,dark:false,revision:0,workspace:{app:'',tabs:[],current:''},
      studio:{app:'ops',screen:'',message:'',phase:'loading',page:'Screen designer',pane:'List',inputs:{}}};
  }
  private paint(){if(!this.state.ended){this.state.revision++;this.notify(freeze(structuredClone(this.state)));}}
  private failure(e:unknown) {
    const s=this.studio;
    const code=(e as Error).message;
    if(code==='expired') return this.dispose();
    if(code==='refused'){s.draft=undefined;s.inputs={};s.grants=undefined;s.preview=undefined;}
    s.phase=code==='stale'?'stale':code==='refused'?'refused':'invalid';
    s.message=code==='stale'?'The draft changed. Reload before editing.':code;
  }
  private populate() {
    const s=this.studio,d=s.draft;
    const screen=d?.screens.find(x=>x.id===s.screen)??d?.screens[0];
    s.screen=screen?.id??'';s.inputs={title:screen?.title??'',reason:'',due:'',role:'author',target:'',field:'',label:''};
    s.preview=undefined;
  }
  async start(){
    const s=this.studio;
    this.epoch++;s.phase='loading';this.paint();
    return this.reads.perform('studio','read',signal=>this.ports.transport.call<StudioDraft>('draft',{app:s.app},signal),
      d=>{s.draft=d;s.phase='ready';this.populate();},e=>this.failure(e),()=>this.paint());
  }
  async handle(intent:Intent) {
    if(this.state.ended)return;
    const s=this.studio,d=s.draft;
    if(intent.instance!==s.app||intent.revision!==this.state.revision)return;
    if(intent.kind==='command'&&intent.key==='logout') {
      this.dispose();await this.ports.transport.call('logout',{app:s.app}).catch(()=>{});return;
    }
    if(s.phase==='busy'||s.phase==='loading')return;
    if(intent.kind==='input'&&!s.dialog) {
      s.inputs[intent.field]=intent.value;
      if(intent.field==='target')s.preview=undefined;
      this.paint();return;
    }
    if(intent.kind==='answer') {
      if(intent.prompt!==s.dialog?.id)return;
      s.dialog=undefined;
      if(intent.choice!=='Confirm'){this.paint();return;}
      return this.execute(String(s.inputs.confirm));
    }
    if(intent.kind!=='command'||s.dialog)return;
    const {key,target}=intent;
    s.message='';
    const screen=d?.screens.find(x=>x.id===s.screen);
    if(screen && (s.inputs.title!==screen.title || s.inputs.field && s.inputs.label!==screen.fields.find(f=>f.id===s.inputs.field)?.label)
      && !['property','refresh','theme'].includes(key)) {
      s.message='Save the caption or reload to discard it before continuing.';this.paint();return;
    }
    if(key==='chooseApp'&&target) {
      s.app=target;s.draft=undefined;s.grants=undefined;s.inputs={};s.preview=undefined;s.screen='';
      s.page='Screen designer';await this.start();return;
    }
    if(key==='refresh') {await this.start();return;}
    if(key==='pick'&&screen){
      const field=screen.fields.find(f=>f.id===target);
      s.inputs.field=field?.id??'';s.inputs.label=field?.label??'';this.paint();return;
    }
    if(key==='theme')this.state.dark=!this.state.dark;
    else if(key==='chooseScreen'&&target) {s.screen=target;this.populate();s.page='Screen designer';s.pane='Edit';}
    else if(key==='page'&&target) {
      if(target==='List'||target==='Preview'||target==='Edit') s.pane=target;
      else {s.page=target;s.pane='List';}
      if(target==='Studio roles'||target==='Studio users') return this.execute('grants');
    } else if(key==='preview') return this.execute('preview');
    else if(key==='review')return this.execute(key,target);
    else if(['publish','schedule','rollback','withdraw','revoke'].includes(key)) {
      s.inputs.confirm=key;
      s.dialog={id:this.ports.browser.unique(),title:'Confirm '+key,text:s.app+' · '+(d?.checked??d?.active??'')+' · '+s.inputs.reason,choices:['Confirm','Cancel']};
    } else return this.execute(key==='property'?'edit':key,target);
    this.paint();
  }
  private async execute(type:string,target?:string) {
    const s=this.studio,d=s.draft,v=s.inputs;
    const epoch=++this.epoch;
    const args={app:s.app,draft:d?.id,revision:d?.revision,screen:s.screen,digest:d?.checked,active:d?.active,reason:v.reason};
    const details:Record<string,object>={
      edit:v.field?{field:v.field,value:v.label}:{value:v.title},review:{role:target},schedule:{due:Date.parse(String(v.due))},
      preview:{target:v.target},assign:{target:v.target,roles:String(v.membership||'').split(',').map(x=>x.trim()).filter(Boolean),active:!!v.enabled}
    };
    s.phase='busy';this.paint();
    try {
      if(['grants','propose','approveGrant','revoke'].includes(type)){
        const grants=await this.access.run(s.app,type,v,target);
        if(epoch!==this.epoch)return;
        s.grants=grants;s.phase='ready';s.message=type==='grants'?'':'Access updated';this.paint();return;
      }
      if(type==='import') details.import={data:JSON.parse(String(v.json))};
      const result=await this.ports.transport.call<{issues?:{path:string;reason:string}[];fields?:Column[]}>(type,{...args,...details[type]});
      if(epoch!==this.epoch)return;
      s.phase='ready';
      if(result.issues?.length) {s.phase='invalid';s.message=result.issues.map(x=>x.path+' · '+x.reason).join(', ');}
      else if(type==='preview') {s.preview=result.fields;s.pane='Preview';}
      else {s.message='Completed · '+type;await this.start();}
    } catch(e) {if(epoch===this.epoch)this.failure(e);}
    if(epoch===this.epoch)this.paint();
  }
  dispose(){
    if(this.state.ended)return;
    this.epoch++;this.reads.cancel();this.ports.browser.dispose();
    this.state={ended:true,subject:'',dark:false,revision:this.state.revision+1,workspace:{app:'',tabs:[],current:''}};
    this.notify(freeze(structuredClone(this.state)));
  }
}
