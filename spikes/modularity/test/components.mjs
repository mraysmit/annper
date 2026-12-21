import { mount } from '/views/mount.js';
import { freeze } from '/contracts/display.js';

const host=document.querySelector('#application');
const model=freeze({
  instance:'one',revision:7,title:'<img src=x onerror=alert(1)>',area:'Workspace',subject:'User',
  nav:[],tabs:[],fields:[],feedback:'Translation '.repeat(32),phase:'ready',dark:false,
  commands:[{key:'save',label:'Save'},{key:'delete',label:'Delete',disabled:true}],
  body:{kind:'record',fields:[
    {id:'draft',control:'text',label:'Draft',value:'0012',required:true},
    {id:'fixed',control:'text',label:'Fixed',value:'read only',readOnly:true},
    {id:'lookup',control:'select',label:'Choice',value:'second',options:[{key:'first',label:'Same'},{key:'second',label:'Same'}]}
  ]}
});
const events=[];
const show=()=>mount(host,model,intent=>events.push(intent));
let view=show();
window.probe={events,
  states(){
    const phases=['loading','empty','busy','disabled','invalid','refused','stale','conflict','pending','recovery','ready'];
    for(const phase of phases) {
      const state=freeze({...model,phase:phase==='disabled'?'ready':phase,dark:phase==='busy',
        body:{kind:'record',fields:phase==='refused'?[]:model.body.fields.map(f=>({...f,problem:phase==='invalid'?'Please correct':undefined}))}});
      view.update(state);view.update(state);
      if(phase==='refused'&&host.querySelector('input'))throw Error('obsolete input');
      if(phase==='invalid'&&!host.querySelector('[aria-invalid=true]'))throw Error('missing issue');
      if(phase==='busy'&&!host.querySelector('.dark'))throw Error('theme');
      if(host.querySelector('img')||!host.querySelector('input[disabled]')&&phase!=='refused')throw Error('unsafe field');
      host.querySelector('button[disabled]').click();
    }
    return host.querySelector('select').value;
  },
  prompt(){view.update(freeze({...model,dialog:{id:'prompt',title:'Leave?',text:'Discard edits?',choices:['Discard','Cancel']}}));},
  restore(){view.update(model);},
  remount(){
    const stale=host.querySelector('.toolbar button');
    view.dispose();view.dispose();view.update(model);stale.click();
    if(host.childNodes.length)throw Error('host retained');
    view=show();
  }
};
