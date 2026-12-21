import { mkdirSync,readFileSync,mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Chrome } from '../../../tests/browser/browser.cjs';
import { ui } from '../../../tests/browser/locate.cjs';
import { application,assets } from '../server/entry/app.mjs';
import { catalogue, initialize, publish, client } from '../local/catalogue.mjs';
import { signIn } from '../local/session.mjs';

if(!process.env.ANNPER_BROWSER)throw Error('Set ANNPER_BROWSER');
const dir=mkdtempSync(join(tmpdir(),'annper-ui-'));
const file=join(dir,'store.sqlite');
let app=application({file,catalogue});
initialize(app.db);
publish(app.context());
publish(app.context(),'risk');
let tickets=signIn(app.context);
const files=assets();
files.set('/components',{type:'text/html',data:files.get('/').data.toString().replace('/entry/main.js','/components.js')});
files.set('/components.js',{type:'text/javascript',data:readFileSync(new URL('./components.mjs',import.meta.url))});
let server,origin;
async function listen(){
  server=app.serve({entry:tickets.entry,assets:files});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  origin='http://127.0.0.1:'+server.address().port;
}
await listen();
const sessions=[];
let chrome;
async function visit(name,route='/') {
  const session=await chrome.session({live:true});
  sessions.push(session);
  const page=await session.open(origin+tickets.issue(name,route));
  const $=ui(page);
  const click=async name=>$.role('button',name).click();
  return {page,$,click,session};
}
mkdirSync('evidence',{recursive:true});
try {
  chrome=await Chrome.launch(process.env.ANNPER_BROWSER);
  const isolated=await chrome.session({live:true});
  sessions.push(isolated);
  const p=await isolated.open(origin+'/components'),component=ui(p);
  await component.label('Draft').hasValue('0012');
  await p.send('Emulation.setEmulatedMedia',{features:[
    {name:'forced-colors',value:'active'},{name:'prefers-reduced-motion',value:'reduce'}]});
  await p.send('Emulation.setDeviceMetricsOverride',{width:480,height:400,deviceScaleFactor:2,mobile:false});
  assert.equal(await p.eval("matchMedia('(forced-colors:active) and (prefers-reduced-motion:reduce)').matches"),true);
  assert.equal(await p.eval('probe.states()'),'second');
  assert.equal(await p.eval('probe.events.length'),0);
  const save=component.role('button','Save');
  await save.click();await p.press('Enter');
  const events=await p.eval('probe.events');
  assert.equal(events.length,2);
  assert.deepEqual(events[0],events[1]);
  assert.equal(events[0].key,'save');
  await p.eval('probe.prompt()');
  await component.dialog('Leave?').is('visible');
  await p.press('Escape');
  assert.equal(await p.eval('probe.events.at(-1).choice'),'Cancel');
  await p.eval('probe.restore()');
  await save.is('focused');
  await p.eval('probe.remount();probe.remount()');
  await component.label('Draft').hasValue('0012');
  assert.equal(await p.eval('probe.events.length'),3);
  console.log('PASS isolated controls, frozen updates, keyboard, dialog, focus, forced colors and disposal');
  const author=await visit('author','/?studio');
  await author.$.role('heading','Screen designer').is('visible');
  await author.$.role('main').role('button','Order register').click();
  await author.$.label('Caption').fill('Orders for review');
  await author.$.label('Caption').hasValue('Orders for review');
  await author.click('Save caption');
  await author.$.text(/Completed · edit/).is('visible');
  await author.click('Preview');
  await author.$.label('Preview subject').fill('reader');
  await author.click('Inspect preview');
  await author.$.role('region','Read-only preview').is('visible');
  assert.equal(await author.page.eval(`document.querySelectorAll('section input:enabled,section textarea:enabled,section button').length`),0);
  await author.click('Validation');
  await author.click('Validate');
  await author.$.text(/Completed · validate/).is('visible');
  const d=client(app.context(),'author')('draft');
  assert.equal(d.screens[0].title,'Orders for review');
  for(const [subject,role] of [['product','Product'],['security','Security'],['tester','Test'],['publisher','Publish']]) {
    const user=await visit(subject,'/?studio');
    await user.click('Versions & publish');
    await user.$.label('Reason').fill('Checked');
    if(role==='Publish'){
      await user.click('Publish');
      await user.$.dialog('Confirm publish').role('button','Confirm').click();
      await user.$.text(/Completed · publish/).is('visible');
    } else {
      await user.click('Approve '+role);
      await user.$.text(/Completed · review/).is('visible');
    }
  }
  console.log('PASS Studio edit, validation, three independent reviews and publication');
  await author.click('Screen designer');
  for(const [width,height] of [[1101,750],[1100,750],[960,540],[683,540],[390,844]]){
    await author.page.resize(width,height);
    for(const pane of ['List','Edit','Preview','List'])await author.click(pane);
    if(width<=760) {
      await author.click('Navigation');
      await author.$.dialog('Navigation').is('visible');
      await author.page.press('Escape');
      await author.$.role('button','Navigation').is('focused');
    }
    await author.$.text(/^Version ·/).is('in-view');
    assert.equal(await author.page.eval('document.documentElement.scrollWidth - innerWidth'),0);
    if(width===390)await author.page.screenshot('evidence/studio.png');
  }
  const {page,$,click,session}=await visit('alex.smith');
  await $.role('heading','Orders for review').is('visible');
  await $.role('rowheader','ORD-1041').is('visible');
  await page.screenshot('evidence/orders.png');
  for(const [width,height] of [[761,651],[760,651],[761,650],[911,512],[960,540],[683,384]]){
    await page.resize(width,height);
    await $.role('rowheader','ORD-1041').is('in-view');
    await $.text('More').is('in-view');
    await $.text(/2 rows/).is('visible');
    await $.role('button','Clear criteria').is('in-view');
    assert.equal(await page.eval("getComputedStyle(document.querySelector('header button')).display!=='none'"),width<=760||height<=650);
    assert.equal(await page.eval(`(()=>{const region=document.querySelector('.scroll'),id=region.querySelector('tbody th');
      const left=id.getBoundingClientRect().left;region.scrollLeft=400;
      const fixed=Math.abs(left-id.getBoundingClientRect().left)<1;region.scrollLeft=0;return fixed;})()`),true);
    assert.equal(await page.eval('document.documentElement.scrollWidth - innerWidth'),0);
    if(width===683)await page.screenshot('evidence/compact.png');
  }
  await page.resize(1400,900);
  await $.label('Search').fill('xyz missing');
  await $.label('Search').hasValue('xyz missing',{within:1000});
  await page.press('Enter');
  await $.text('No matching rows').is('visible');
  await click('Clear criteria');
  await $.role('rowheader','ORD-1041').is('visible');
  await $.label('Search').is('focused');
  await click('Edit');
  await $.label('Owner').fill('New owner');
  await page.press('Control+s');
  await $.text(/In progress/).is('visible');
  app.work();
  await click('Check status');
  await $.text(/Change committed/).is('visible');
  await $.text('New owner').is('visible');
  const more=async name=>{await $.text('More').click();await click(name);};
  await more('Theme');
  assert.equal(await page.eval("!!document.querySelector('.shell.dark')"),true);
  await more('Export all');
  await $.text(/In progress/).is('visible');
  app.work();await click('Check status');
  await $.text(/Output ready · 2 rows/).is('visible');
  await more('Download CSV');
  const csv=await session.nextDownload([]);
  assert.equal(csv.name,'report.csv');assert.equal(csv.text.split('\r\n').length,3);
  assert.match(csv.text,/New owner/);assert.doesNotMatch(csv.text,/ORD-1042/);
  const before=page.popups.length;
  await more('Detach');
  const detached=await page.nextPopup(before),popup=ui(detached);
  await popup.role('heading','Orders for review').is('visible');
  await popup.role('button','Edit').click();
  await popup.label('Owner').fill('Detached draft');
  await page.front();
  await $.text('New owner').is('visible');
  await click('Edit');
  await $.label('Owner').fill('Independent');
  await detached.front();
  await popup.label('Owner').hasValue('Detached draft');
  await popup.role('button','Discard').click();
  await detached.close();await page.front();
  await $.label('Owner').hasValue('Independent');
  await click('Discard');
  await more('Prepare print');
  await $.text(/In progress/).is('visible');
  app.work();await click('Check status');
  await $.text(/Output ready · 2 rows/).is('visible');
  await page.eval(`window.observedPrint=new Promise(resolve=>{
    const observer=new MutationObserver(records=>{
      for(const event of records)for(const frame of event.addedNodes)if(frame.nodeName==='IFRAME'){
        const doc=frame.contentDocument;
        frame.contentWindow.addEventListener('beforeprint',()=>{
          const table=doc.querySelector('table');
          resolve({rows:table.tBodies[0].rows.length,headings:table.tHead.rows[0].cells.length,
            styles:doc.styleSheets.length,text:table.innerText});
        },{once:true});
        observer.disconnect();
      }
    });
    observer.observe(document.body,{childList:true});
    setTimeout(()=>resolve(null),4000);
  });true`);
  await more('Print');
  const printed=await page.eval('window.observedPrint');
  assert.equal(printed?.rows,2);assert.ok(printed.headings>1);assert.equal(printed.styles,1);
  assert.match(printed.text,/ORD-1041/);assert.doesNotMatch(printed.text,/ORD-1042/);
  assert.equal(await page.eval("document.querySelectorAll('iframe').length"),0);
  console.log('PASS preview controls, independent detached drafts, print scope and frame cleanup');
  await click('Customer records');
  await $.label('Customer name').hasValue('Northstar Retail');
  await click('Edit');
  await $.label('Customer name').fill('Recovered customer');
  await page.press('Control+s');
  await $.text(/In progress/).is('visible');
  const op=app.db.all('operations').find(x=>x.screen==='customers');
  assert.equal(op.outcome,'pending');
  for(const s of sessions.splice(0)){s.checkProblems();await s.close();}
  await new Promise(resolve=>server.close(resolve));
  app.db.close();
  app=application({file,catalogue});tickets=signIn(app.context);
  await listen();app.work();app.work();
  const reopened=await visit('alex.smith','/?app=ops&screen=customers');
  await reopened.$.label('Customer name').hasValue('Recovered customer');
  await reopened.$.text('More').click();await reopened.click('Recent operation');
  await reopened.$.text(new RegExp(op.id+' · committed')).is('visible');
  assert.equal(app.db.all('audit').filter(x=>x.target===op.id).length,1);
  assert.equal(app.db.all('messages').filter(x=>x.id===op.id).length,1);
  await reopened.click('Risk & Controls');
  await reopened.$.role('heading',catalogue.risk.screens[0].title).is('visible');
  assert.doesNotMatch(await reopened.page.eval('document.body.innerText'),/Recovered customer|ORD-1041/);
  const reader=await visit('reader','/?app=ops&screen=customers');
  await reader.$.label('Customer name').hasValue('Recovered customer');
  await reader.$.label('Credit limit').is('gone');
  for(const session of sessions)session.checkProblems();
  console.log('PASS Workspace publication, breakpoints, clear, keyboard edit, status and reader projection');
  console.log('PASS downloaded file, closed sessions, restarted server, recovered customer once, Risk isolation');
} catch(error) {
  for(const s of sessions) {
    console.error(s.problems);
    const page=s.live()[0];
    if(page && s===sessions.at(-1))console.error((await page.eval('document.body.innerText')).slice(-600));
  }
  throw error;
} finally {
  for(const session of sessions)await session.close();
  await chrome?.close();
  server.close();app.db.close();rmSync(dir,{recursive:true,force:true});
}
