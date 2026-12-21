import {connect,browser} from '../adapters/browser.js';
import {Workspace} from '../controller/workspace.js';
import {StudioController} from '../controller/studio.js';
import {mount} from '../views/mount.js';
import {present} from '../presenter/display.js';
import type {Snapshot} from '../state/model.js';

const root=document.querySelector<HTMLElement>('#application')!;
const params=new URLSearchParams(location.search);
try {
  const {subject,transport}=await connect();
  const ports={browser:browser(),transport};
  let view:ReturnType<typeof mount>|undefined;
  let snapshot:Snapshot;
  function render(next:Snapshot){
    snapshot=next;
    const display=present(next);
    if(view)view.update(display);
    else view=mount(root,display,event=>void controller.handle(event));
  }
  const controller=params.has('studio')?new StudioController(ports,subject,render):
    new Workspace(ports,subject,render,params.get('app')??'ops');
  const events=new AbortController();
  addEventListener('pagehide',()=>{events.abort();controller.dispose();view?.dispose();},{once:true});
  addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
  addEventListener('popstate',()=>{
    if(controller instanceof Workspace){
      const url=new URLSearchParams(location.search);
      const app=url.get('app')??'ops',screen=url.get('screen');
      if(snapshot.workspace.app!==app||screen) void controller.handle({kind:'command',key:snapshot.workspace.app!==app?'chooseApp':'chooseScreen',
        target:snapshot.workspace.app!==app?app:screen!,instance:snapshot.workspace.current,revision:snapshot.revision});
    }
  },{signal:events.signal});
  await controller.start(params.get('screen')??undefined);
} catch {root.textContent='Session unavailable. Sign in again.';}
