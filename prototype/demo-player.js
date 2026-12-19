(() => {
  'use strict';
  const scenes = window.annperScenes;
  const el = id => document.getElementById(id);
  const player = el('tour-player'), stage = el('stage'), picker = el('scene');
  const play = el('play'), back = el('back'), next = el('next'), speed = el('speed');
  const pointer = el('pointer'), outline = el('outline'), label = el('label'), pulse = el('pulse');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let index=0, step=0, serial=0, frame, port, watchdog, box;
  let playing=!reduced.matches&&!document.hidden, single=false;
  let phase='loading', elapsed=0, duration=0, lastTick=0, chars=0;
  let cursor, origin;
  const action = () => scenes[index].steps[step];
  const last = () => index===scenes.length-1 && step===scenes[index].steps.length-1;
  const clamp = (n,max) => Math.max(0,Math.min(max,n));
  for (const [i,scene] of scenes.entries()) {
    picker.add(new Option((i+1)+'. '+scene.title,i));
    const heading=document.createElement('h3');
    heading.textContent=(i+1)+'. '+scene.title;
    el('transcript').append(heading);
    for (const item of scene.steps) {
      const line=document.createElement('p');
      line.textContent=item.instruction+' '+item.result;
      el('transcript').append(line);
    }
  }
  function controls(){
    const done=phase==='done', failed=phase==='error';
    player.classList.toggle('playing',playing);
    play.textContent=failed?'Retry':done?'Replay':playing?'Pause':'Play';
    back.disabled=!index&&!step&&phase!=='result';
    next.setAttribute('aria-disabled',String(done||failed||phase==='waiting'||phase==='loading'));
    play.setAttribute('aria-label',play.textContent);
    const state=failed?'Preview unavailable':done?'Walkthrough complete':playing?'Playing':'Paused';
    el('status').textContent=state+' · Sample data only';
  }
  function setPlaying(on,one=false){
    playing=on;
    single=one;
    lastTick=Date.now();
    controls();
  }
  function armTimeout(){
    clearTimeout(watchdog);
    watchdog=setTimeout(fail,15000);
  }
  function fail(){
    clearTimeout(watchdog);
    phase='error';
    port?.close();
    el('kind').textContent='Stopped';
    el('detail').textContent='The expected control or result did not appear. Retry this step or choose another scene.';
    el('loading').hidden=true;
    hideMarker();
    setPlaying(false);
  }
  function hideMarker(){
    for(const node of [pointer,outline,label,pulse])node.hidden=true;
  }
  function place(node,x,y,w,h){
    node.style.left=x+'px';
    node.style.top=y+'px';
    if(w!==undefined){node.style.width=w+'px';node.style.height=h+'px';}
  }
  // All coordinates come from the preview's rendered DOM in CSS pixels.
  function draw(){
    if(!box || ['loading','error'].includes(phase))return;
    const result=phase==='result'||phase==='done';
    const [x,y,width,height]=box, W=stage.clientWidth,H=stage.clientHeight;
    const left=clamp(x-6,W),top=clamp(y-6,H);
    const right=clamp(x+width+6,W),bottom=clamp(y+height+6,H);
    if(right<=left||bottom<=top){hideMarker();return;}
    outline.hidden=false;
    place(outline,left,top,right-left,bottom-top);
    const pressed=phase==='click';
    const showPointer=!result && phase!=='waiting';
    pointer.hidden=!showPointer;
    pulse.hidden=!pressed;
    label.hidden=phase==='waiting';
    if(showPointer){
      const tx=right-Math.min(action().value?25:16,(right-left)/2);
      const ty=bottom-Math.min(13,(bottom-top)/2);
      const t=phase==='aim'&&!reduced.matches&&(playing||elapsed>0)?clamp(elapsed/950,1):1;
      const ease=t*t*(3-2*t);
      const cx=origin[0]+(tx-origin[0])*ease,cy=origin[1]+(ty-origin[1])*ease;
      cursor=[cx,cy];
      place(pointer,cx-3,cy-3);
      const scale=pressed?.8:1;
      pointer.style.transform='scale('+(cx>W-38?-scale:scale)+','+(cy>H-48?-scale:scale)+')';
      if(pressed){
        place(pulse,cx-36,cy-36);
        pulse.style.transform='scale('+(reduced.matches?1:.45+elapsed/duration*.9)+')';
      }
    }
    const tag=result?'✓ Result':(pressed?'Clicking · ':phase==='typing'?'Typing · ':action().value?'Type · ':'Click · ')+action().label;
    if(label.textContent!==tag)label.textContent=tag;
    const lw=label.offsetWidth,lh=label.offsetHeight;
    // Keep the cue away from the pointer and the field being explained.
    const above=top-lh-12,below=bottom+12;
    let lx=(left+right-lw)/2,ly=above;
    if(result&&above<4)label.hidden=true;
    else if(above>=4 && !result && bottom>H-35)ly=Math.max(4,above-30);
    else if(above<4){
      if(below+lh<H-4)ly=below;
      else if(right+lw+12<W){lx=right+12;ly=top;}
      else if(left>lw+12){lx=left-lw-12;ly=top;}
      else if(above<4)label.hidden=true;
    }
    if(!result && ly===below && height<60)lx+=lw/2+39;
    place(label,Math.max(5,clamp(lx,W-lw-5)),Math.max(4,ly));
  }
  function enter(name,ms){
    phase=name;
    elapsed=0;
    duration=ms;
    lastTick=Date.now();
    draw();
  }
  function send(kind,extra={}){
    port.postMessage({kind,serial,scene:index,step,...extra});
  }
  function readyMessage({data}){
    if(data.serial!==serial||phase==='error')return;
    if(data.kind==='box'){
      box=data.box;
      draw();
    }else if(data.kind==='ready'){
      clearTimeout(watchdog);
      el('loading').hidden=true;
      origin=cursor||[stage.clientWidth*.55,stage.clientHeight*.45];
      enter('aim',Math.max(3000,action().instruction.length*48));
      controls();
    }else if(data.kind==='result'){
      clearTimeout(watchdog);
      el('kind').textContent='Result';
      el('detail').textContent=action().result;
      player.classList.add('result');
      enter('result',Math.max(3700,action().result.length*53));
      if(last()){
        phase='done';
        el('played').style.width='100%';
        setPlaying(false);
      }else if(single)setPlaying(false);
      else controls();
    }else if(data.kind==='error')fail();
  }
  window.addEventListener('message',event=>{
    if(event.source!==frame?.contentWindow || event.data!=='annper-preview-ready'||!event.ports[0]||port||phase!=='loading')return;
    port=event.ports[0];
    port.onmessage=readyMessage;
    send('prepare',{seek:step>0});
  });
  function prepare(i,n,fresh){
    index=i;step=n;serial++;chars=0;box=null;phase='loading';
    hideMarker();armTimeout();
    const scene=scenes[i],item=action();
    const app=scene.url.includes('admin')?'Studio':'Workspace';
    player.classList.remove('result');
    el('position').textContent=app+'   ·   Scene '+(i+1)+' of '+scenes.length+'   ·   Step '+(n+1)+' of '+scene.steps.length;
    el('title').textContent=scene.title;
    el('kind').textContent=item.value?'Type':'Click';
    el('detail').textContent=item.instruction;
    el('played').style.width=100*n/scene.steps.length+'%';
    el('try').href=scene.url.replace('#','?example=1#');
    picker.value=String(i);
    if(fresh||!port){
      port?.close();port=null;
      el('loading').textContent=n?'Restoring this step…':'Opening '+app+'…';
      el('loading').hidden=false;
      const preview=document.createElement('iframe');
      preview.title=app+' preview';
      preview.tabIndex=-1;
      preview.src=scene.url.replace('#','?preview=1#');
      if(frame)frame.replaceWith(preview);else stage.prepend(preview);
      frame=preview;
    }else send('prepare');
    controls();
  }
  function advance(){
    if(step+1<scenes[index].steps.length)prepare(index,step+1,false);
    else if(!last())prepare(index+1,0,!scenes[index+1].reuse);
  }
  function perform(){
    enter('waiting',0);
    controls();
    armTimeout();
    send('perform');
  }
  function tick(){
    if(!playing||!duration||phase==='loading'||phase==='error'||phase==='done')return;
    const now=Date.now();
    elapsed+=Math.min(100,now-lastTick)*Number(speed.value);
    lastTick=now;
    const fraction=clamp(elapsed/duration,1);
    const part=phase==='result'?.5+.5*fraction:phase==='aim'?.35*fraction:.35+.14*fraction;
    el('played').style.width=100*(step+part)/scenes[index].steps.length+'%';
    if(phase==='aim'||phase==='click')draw();
    if(phase==='typing'){
      const count=Math.min(action().value.length-1,Math.floor(elapsed/115)+1);
      if(count>chars){chars=count;send('type',{length:chars});}
    }
    if(fraction<1)return;
    if(phase==='aim')enter('click',580);
    else if(phase==='click'&&action().value)enter('typing',action().value.length*115);
    else if(phase==='result')advance();
    else perform();
  }
  function jump(i,n=0,autoplay=false){
    setPlaying(autoplay);
    cursor=null;
    prepare(i,n,true);
  }
  play.onclick=()=>{
    if(phase==='error')jump(index,step,true);
    else if(phase==='done')jump(0,0,true);
    else setPlaying(!playing);
  };
  next.onclick=()=>{
    if(next.getAttribute('aria-disabled')==='true')return;
    if(phase==='result'){setPlaying(true,true);advance();}
    else if(phase==='aim'){setPlaying(true,true);elapsed=Math.max(elapsed,duration-950);}
    else setPlaying(true,true);
  };
  back.onclick=()=>{
    if(phase==='result'||phase==='done')jump(index,step);
    else if(step)jump(index,step-1);
    else if(index)jump(index-1,scenes[index-1].steps.length-1);
    if(back.disabled)play.focus();
  };
  el('restart').onclick=()=>jump(index);
  picker.onchange=()=>jump(Number(picker.value));
  el('try').onclick=()=>setPlaying(false);
  document.querySelector('details').ontoggle=()=>setPlaying(false);
  document.addEventListener('keydown',e=>{
    if(e.key==='Tab'||e.key==='Escape')setPlaying(false);
    if(e.altKey||e.metaKey||e.ctrlKey||e.target.matches('select'))return;
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();
      if(!e.repeat)(e.key==='ArrowRight'?next:back).click();
    }else if(e.code==='Space'&&!e.target.closest('button,a,summary')){
      e.preventDefault();
      if(!e.repeat)play.click();
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)setPlaying(false);});
  reduced.addEventListener('change',()=>{if(reduced.matches)setPlaying(false);draw();});
  window.addEventListener('resize',draw);
  prepare(0,0,true);
  setInterval(tick,32);
})();
