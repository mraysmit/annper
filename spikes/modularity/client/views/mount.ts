import {node,controls} from '../controls/index.js';
import type {Display,Emit,Action} from '../contracts/display.js';

export function mount(host:HTMLElement,initial:Display,emit:Emit) {
  let listeners=new AbortController(),disposed=false,restore:string|undefined;
  function update(model:Display) {
    if(disposed)return;
    const last=document.activeElement;
    const cursor=(last instanceof HTMLInputElement || last instanceof HTMLTextAreaElement)
      && last.selectionStart!==null?[last.selectionStart,last.selectionEnd!]:undefined;
    const focus=last instanceof HTMLElement&&host.contains(last)?last.dataset.focus:undefined;
    const scroll=host.querySelector('.scroll')?.scrollLeft??0;
    const navScroll=host.querySelector('nav')?.scrollTop??0;
    listeners.abort();listeners=new AbortController();
    const signal=listeners.signal;
    const ui=controls(e=>emit({...e,instance:model.instance,revision:model.revision}),signal);
    const shell=node('div',undefined,'shell'+(model.dark?' dark':''));
    const header=node('header');
    const toggle=node('button','☰');toggle.setAttribute('aria-label','Navigation');toggle.dataset.focus='navigation';
    const nav=node('nav');nav.setAttribute('aria-label','Navigation');
    const closeNav=node('button','Close navigation', 'close-nav');
    nav.append(closeNav,...model.nav.map(ui.button));
    const drawer=node('dialog',undefined,'drawer');drawer.setAttribute('aria-label','Navigation');
    const hideNav=()=>{drawer.close();shell.insertBefore(nav,main);toggle.focus();};
    toggle.addEventListener('click',()=>{drawer.append(nav);drawer.showModal();closeNav.focus();},{signal});
    closeNav.addEventListener('click',hideNav,{signal});
    drawer.addEventListener('cancel',e=>{e.preventDefault();hideNav();},{signal});
    header.append(toggle,node('strong','annper'),node('span',model.area));
    if(model.body.kind==='studio')header.append(node('span',model.body.version,'version'));
    header.append(node('span',model.subject,'subject'));
    const main=node('main');
    const tabs=node('div',undefined,'tabs');
    tabs.append(...model.tabs.map(ui.button));
    const heading=node('h1',model.title);heading.tabIndex=-1;
    const toolbar=node('div',undefined,'toolbar');toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label',model.title+' commands');
    const details=node('details');const more=node('summary','More');details.append(more);
    const primary=model.commands.slice(0,5),overflow=model.commands.slice(5);
    toolbar.append(...primary.map(ui.button));
    if(overflow.length) {
      const menu=node('div',undefined,'menu');menu.append(...overflow.map(ui.button));
      details.append(menu);toolbar.append(details);
      details.addEventListener('keydown',e=>{if(e.key==='Escape'){details.removeAttribute('open');more.focus();}},{signal});
    }
    const status=node('div',undefined,'status '+model.phase);
    status.setAttribute('role',model.phase==='invalid'||model.phase==='refused'?'alert':'status');
    const body=model.body;
    const text=[model.phase,model.feedback,'table'in body?body.table.count:''].filter(Boolean).join(' · ');
    status.textContent=text;
    const filters=node('div',undefined,'filters');
    filters.append(...model.fields.map(ui.field));
    main.append(tabs,heading,toolbar,filters,status);
    if(body.kind==='chart') {
      const plot=node('section',undefined,'plot');
      for(const s of body.series) {
        const label=node('label',s.label);
        const meter=node('meter'); meter.max=s.maximum;meter.value=s.value;
        label.append(meter,String(s.value));plot.append(label);
      }
      main.append(plot);
    }
    if('table'in body)main.append(ui.table(body.table,model.title,body.kind==='tree'));
    if('fields'in body){
      const form=node('div',undefined,'fields');form.append(...body.fields.map(ui.field));
      if(body.fields.length)main.append(form);
    }
    if(body.kind==='studio') {
      const list=node('div',undefined,'list');
      list.append(...body.sections.map(ui.button),...body.lines.map(line=>node('p',line)));
      main.append(list);
      if(body.preview) {
        const preview=node('section',undefined,'fields');preview.setAttribute('aria-label','Read-only preview');
        const inert=controls(()=>{},signal);
        preview.append(...body.preview.map(inert.field));main.append(preview);
      }
    }
    const invoke=(action:Action)=>emit({instance:model.instance,revision:model.revision,kind:'command',key:action.key,target:action.target});
    shell.addEventListener('keydown',e=>{
      if(model.dialog || drawer.hasAttribute('open'))return;
      const key=e.ctrlKey && e.key==='s'?'save':e.altKey && e.key==='r'?'refresh':e.altKey&&e.key==='n'?'new':
        e.key==='Enter'&&(e.target as HTMLElement).dataset.field==='search'?'search':undefined;
      if(!key)return;
      const action=model.commands.find(a=>a.key===key&&!a.disabled);
      if(action){e.preventDefault();invoke(action);}
    },{signal});
    shell.append(header,nav,main,drawer);
    host.replaceChildren(shell);
    const scroller=shell.querySelector('.scroll');if(scroller)scroller.scrollLeft=scroll;
    nav.scrollTop=navScroll;
    if(model.dialog){
      restore??=focus;
      const modal=ui.dialog(model.dialog);
      shell.append(modal);modal.showModal();return;
    }
    const match=restore??focus;restore=undefined;
    const elements=Array.from(shell.querySelectorAll<HTMLElement>('[data-focus]'));
    const dest=model.focus?elements.find(el=>el.dataset.field===model.focus):match?elements.find(el=>el.dataset.focus===match):undefined;
    if(dest && !dest.closest('details')) {
      dest.focus({preventScroll:!model.focus});
      if(cursor&&(dest instanceof HTMLInputElement||dest instanceof HTMLTextAreaElement)&&dest.selectionStart!==null)
        dest.setSelectionRange(cursor[0],cursor[1]);
    } else if(dest)more.focus();
    else if(focus)heading.focus();
  }
  update(initial);
  return {update,dispose(){if(disposed)return;disposed=true;listeners.abort();host.replaceChildren();}};
}
