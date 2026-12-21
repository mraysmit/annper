import { Workspace } from '../build/controller/workspace.js';
import { browser,transport } from './support.mjs';
import { present } from '../build/presenter/display.js';
export async function openWorkspace(ctx,screen='orders',wire=transport(ctx)){
  let state;
  const controller=new Workspace({transport:wire,browser},'alex.smith',next=>state=next);
  await controller.start(screen);
  const event=data=>controller.handle({instance:state.workspace.current,revision:state.revision,...data});
  return {
    get state(){return state;},get tab(){return state.workspace.tabs.find(t=>t.id===state.workspace.current);},
    get display(){return present(state);},controller,
    input:(field,value,row)=>event({kind:'input',field,value,row}),
    command:(key,target)=>event({kind:'command',key,target}),
    answer:choice=>event({kind:'answer',choice,prompt:state.workspace.prompt.id})
  };
}
