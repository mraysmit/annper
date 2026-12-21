import type { Action,Dialog,EventData,Field,Table } from '../contracts/display.js';

export function node<K extends keyof HTMLElementTagNameMap>(name:K,text?:string,style?:string) {
  const el=document.createElement(name);
  if(text!==undefined)el.textContent=text;
  if(style)el.className=style;
  return el;
}
export function controls(emit:(event:EventData)=>void,signal:AbortSignal) {
  function button(action:Action) {
    const b=node('button',action.label);
    b.type='button'; b.disabled=!!action.disabled;
    b.dataset.focus=JSON.stringify(['command',action.key,action.target]);
    if(action.active!==undefined)b.setAttribute('aria-pressed',String(action.active));
    if(action.hint)b.title=action.hint;
    b.addEventListener('click',()=>emit({kind:'command',key:action.key,target:action.target}),{signal});
    return b;
  }
  function field(f:Field) {
    const label=node('label',undefined,'field');
    label.append(node('span',f.label));
    let input:HTMLSelectElement|HTMLInputElement|HTMLTextAreaElement;
    if(f.control==='select'){
      input=node('select');
      const blank=node('option','Choose…');blank.value='';input.append(blank);
      for(const o of f.options??[]) {
        const option=node('option',o.label);option.value=o.key;input.append(option);
      }
    } else if(f.control==='multiline')input=node('textarea');
    else {
      input=node('input');
      input.type=f.control==='flag'?'checkbox':f.control==='date'?'date':'text';
    }
    if(input instanceof HTMLInputElement&&input.type==='checkbox')input.checked=f.value===true;
    else input.value=String(f.value);
    input.dataset.focus=JSON.stringify(['field',f.id,f.row]);input.dataset.field=f.id;
    input.disabled=!!f.readOnly;input.required=!!f.required;
    if(f.problem) {
      const issue=node('small',f.problem);
      issue.id='issue-'+encodeURIComponent(input.dataset.focus);
      input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',issue.id);
      label.append(issue);
    }
    let composing=false;
    const send=()=>{
      if(composing)return;
      const value=input instanceof HTMLInputElement&&input.type==='checkbox'?input.checked:input.value;
      if(f.command)emit({kind:'command',key:f.command,target:String(value)});
      else emit({kind:'input',field:f.id,row:f.row,value});
    };
    input.addEventListener('compositionstart',()=>{composing=true;},{signal});
    input.addEventListener('compositionend',()=>{composing=false;send();},{signal});
    input.addEventListener(f.control==='select'||f.control==='flag'?'change':'input',send,{signal});
    label.append(input);
    return label;
  }
  function table(model:Table,title:string,tree=false) {
    const region=node('div',undefined,'scroll'), table=node('table');
    table.setAttribute('aria-label',title);
    const head=table.createTHead().insertRow();
    for(const c of model.columns) {
      const th=node('th'); th.scope='col';
      th.append(model.sortable?button({key:'sort',label:c.label,target:c.key}):c.label);
      head.append(th);
    }
    if(model.rows.some(r=>r.fields?.length))head.append(node('th','Edit'));
    const body=table.createTBody();
    let previous:string|undefined;
    for(const r of model.rows) {
      if(r.group!==undefined && r.group!==previous){
        const th=node('th',r.group);th.colSpan=model.columns.length;th.scope='rowgroup';
        body.insertRow().append(th);previous=r.group;
      }
      const tr=body.insertRow();
      if(r.selected)tr.classList.add('selected');
      if(r.changed)tr.classList.add('changed');
      r.cells.forEach((value,i)=>{
        if(i===0){
          const th=node('th');th.scope='row';
          th.append(button({key:tree?'expand':'selectRow',label:value,target:r.key,active:r.selected}));
          tr.append(th);
        } else tr.insertCell().textContent=value;
      });
      if(r.fields?.length)tr.insertCell().append(...r.fields.map(field));
    }
    region.append(table);
    if(!model.rows.length)region.append(node('p','No matching rows','empty'));
    return region;
  }
  function dialog(data:Dialog) {
    const box=node('dialog');
    const h=node('h2',data.title);h.id='prompt-title';box.setAttribute('aria-labelledby',h.id);
    box.append(h,node('p',data.text));
    for(const choice of data.choices) {
      const answer=node('button',choice);
      answer.addEventListener('click',()=>emit({kind:'answer',prompt:data.id,choice}),{signal});
      box.append(answer);
    }
    box.addEventListener('cancel',e=>{e.preventDefault();emit({kind:'answer',prompt:data.id,choice:'Cancel'});},{signal});
    return box;
  }
  return {button,field,table,dialog};
}
