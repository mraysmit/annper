'use strict';
// Executed in an isolated browser world. No application model, commands or markup
// are accessed here. A shadow tree keeps the annotations out of application CSS.
module.exports = function annotations(previous) {
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  const root = host.attachShadow({mode:'closed'});
  root.innerHTML = `
    <style>
      *{box-sizing:border-box}
      aside{position:fixed;bottom:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:18px;
        width:min(1100px,96vw);padding:13px 18px;color:white;background:#0d2c40;border-radius:12px;
        box-shadow:0 3px 18px #0005;font:600 17px/1.35 system-ui;border:1px solid #7c94a6}
      aside[hidden]{display:none}
      aside.top{top:12px;bottom:auto}
      section{flex:1}strong{display:block;font-size:13px;color:#ffcf58;margin-bottom:3px}
      .result strong{color:#7af4d6}
      nav{display:flex;flex-wrap:wrap;gap:6px;pointer-events:auto}
      button{font:600 14px system-ui;cursor:pointer;border:1px solid #75929f;background:#143d54;color:white;border-radius:6px;padding:9px 11px}
      #list{pointer-events:auto;position:absolute;right:0;bottom:calc(100% + 6px);width:min(630px,95vw);
        background:#0d2c40;border-radius:12px;padding:12px;box-shadow:0 4px 24px #0007;max-height:61vh;overflow:auto}
      .top #list{bottom:auto;top:calc(100% + 6px)}
      #list:not([hidden]){display:grid;grid-template-columns:repeat(auto-fit,minmax(min(255px,100%),1fr));gap:6px}
      #list button{text-align:left;color:white;background:#143d54}
      #list button small{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.08em;opacity:.88}
      button:disabled{opacity:.68;cursor:default}
      #list button[aria-current],#list button:hover{background:#fbd66d;color:#102d42}
      #list p{grid-column:1/-1;margin:2px;font-size:14px}
      button:focus-visible{outline:3px solid gold}button:first-child{background:white;color:#103248;min-width:70px}
      #mark{position:fixed;box-shadow:0 0 0 2px #392f00,0 0 0 4px white,0 0 0 2400px #041c3029;border:3px solid #ffbf23;border-radius:8px}
      #mark.result{border-color:#08d8b2;box-shadow:0 0 0 2px #005949,0 0 0 4px white}
      #mouse{position:fixed;transform-origin:3px 3px;filter:drop-shadow(1px 2px 2px #0007)}
      #mouse:before{content:"";position:absolute;left:-19px;top:-19px;border:2px solid #513800;background:#ffcb4455;width:40px;height:40px;border-radius:50%}
      svg{position:relative;display:block}
      #mouse.down:before{border:5px solid #ea4400;outline:2px solid white;left:-32px;top:-32px;width:60px;height:60px}
      @media(max-width:780px){aside{font-size:14px;gap:6px;padding:9px;flex-wrap:wrap}button{padding:6px}section{flex-basis:100%}}
      @media(forced-colors:active){#mouse,#mark{forced-color-adjust:none}}
    </style>
    <div id="mark" hidden></div>
    <div id="mouse" hidden><svg width="35" height="46" viewBox="0 0 35 46"><path d="M3 3 L3 36 L12 28 L20 43 L27 39 L19 25 L32 25 Z" fill="#0b2032" stroke="white" stroke-width="4" stroke-linejoin="round"/></svg></div>
    <aside hidden><section role="status" aria-atomic="true"><strong></strong><span></span></section>
      <nav aria-label="Live walkthrough"><button id="play"></button><button id="next">Next step</button><button id="speed" title="Playback speed"></button><button id="topics" aria-controls="list" aria-expanded="false">Topics</button><button id="stop">Take over</button></nav>
      <div id="list" hidden role="group" aria-label="Choose a topic"><p>A new topic closes this example. Choose 1–9 or 0 for 10. Esc goes back.</p></div>
    </aside>`;
  document.documentElement.append(host);
  const get = q => root.querySelector(q);
  const bar = get('aside'), mouse = get('#mouse'), mark = get('#mark');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = previous.paused ?? reduced.matches, speed = previous.speed || 1, stopped = false, single = false;
  let armed, received, done = false, jump;
  const list = get('#list'), topics = get('#topics');
  const state = () => ({paused:paused || !list.hidden, speed, stopped, jump});
  const update = () => {
    get('#play').textContent = paused ? 'Play' : 'Pause';
    for (const id of ['play','next','speed']) get('#'+id).disabled = !list.hidden;
    get('#speed').textContent = speed + '×';
  };
  const abort = new AbortController(), opts = {capture:true,signal:abort.signal};
  function retire() { abort.abort(); host.remove(); return state(); }
  function stop() { stopped=true; retire(); }
  function toggle() { if (list.hidden) {paused=!paused; single=false; update();} }
  function next() { if (list.hidden) {paused=false; single=true; update();} }
  function menu() {
    list.hidden = !list.hidden;
    topics.setAttribute('aria-expanded', String(!list.hidden));
    if (!list.hidden) {
      const current = list.querySelector('[aria-current]');
      list.scrollTop = current.offsetTop - list.clientHeight / 2 + current.offsetHeight / 2;
    }
    update();
  }
  function chooseTopic(index) {
    jump=index; paused=false; single=false; menu();
  }
  previous.topics.forEach(({title, app}, index) => {
    const entry = document.createElement('button');
    const group = document.createElement('small');
    group.textContent = app === 'studio' ? 'Studio' : 'Workspace';
    entry.append(group, (index+1) + '. ' + title);
    if (index === previous.topic) entry.setAttribute('aria-current','true');
    entry.onclick = () => chooseTopic(index);
    list.append(entry);
  });
  topics.onclick = menu;
  get('#play').onclick = toggle;
  get('#next').onclick = next;
  get('#speed').onclick = () => {speed = ({1:1.5,1.5:2,2:0.5,0.5:1})[speed];update();};
  get('#stop').onclick = stop;
  root.addEventListener('mousedown', event => event.preventDefault());
  window.addEventListener('keydown', event => {
    if (done || event.repeat) return;
    if (!list.hidden && (event.key==='Escape' || /^[0-9]$/.test(event.key))) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (event.key==='Escape') menu();
      else chooseTopic((Number(event.key)||10)-1);
      return;
    }
    if (!event.altKey) return;
    const action = {KeyP:toggle,KeyN:next,KeyT:stop,KeyG:menu}[event.code];
    if (action) {event.preventDefault(); event.stopImmediatePropagation(); action();}
  },opts);
  document.addEventListener('visibilitychange', () => { if (document.hidden && !done) {paused=true;update();} },opts);
  window.addEventListener('mousemove', e => {
    if (e.target===host || done || bar.classList.contains('result')) return;
    mouse.hidden=false;
    mouse.style.left=(e.clientX-3)+'px';mouse.style.top=(e.clientY-3)+'px';
    mouse.style.transform='scale('+(e.clientX>innerWidth-36?-1:1)+','+(e.clientY>innerHeight-48?-1:1)+')';
  },opts);
  window.addEventListener('mousedown', e => {
    if (e.target===host || done || !e.isTrusted) return;
    if (!armed || Math.abs(e.clientX-armed.x)>1 || Math.abs(e.clientY-armed.y)>1) {stop();return;}
    mouse.className='down';
    armed=null;
  },opts);
  window.addEventListener('click', e => {
    if (e.target!==host && e.isTrusted && mouse.className==='down') received=true;
  },opts);
  function position([,y,,h]) {
    bar.classList.toggle('top', y+h+25 > innerHeight-bar.offsetHeight);
  }
  function show({header, action, instruction, box}, result=false) {
    bar.hidden=false;
    bar.classList.toggle('result',result);
    mouse.hidden=true; mouse.className='';
    get('strong').textContent=header+'   /   '+(result?'Result':action);
    get('span').textContent=instruction;
    const [x,y,w,h] = box;
    mark.hidden=false; mark.className=result?'result':'';
    Object.assign(mark.style,{left:(x-5)+'px',top:(y-5)+'px',width:(w+10)+'px',height:(h+10)+'px'});
    position(box);
    update();
    return reduced.matches;
  }
  return { state, show, retire, position, play:()=>{paused=false;update();},
    arm:point=>{armed=point;received=false;},
    received:()=>received,
    typing:()=>{mouse.hidden=true;},
    result:data=>{if(single){paused=true;single=false;}show(data,true);},
    finish:error=>{
      done=true;
      mark.hidden=mouse.hidden=true;
      bar.hidden=false;
      for (const id of ['play','next','speed','topics','list']) get('#'+id).remove();
      get('strong').textContent=error?'Walkthrough stopped':'Walkthrough complete';
      get('span').textContent=error?error.slice(0,160):'The release was cancelled. You can explore Studio.';
    }
  };
};
