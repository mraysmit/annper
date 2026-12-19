// The player and the preview share this fixed script. No selectors, text or code
// are accepted over the connection between the two windows.
(() => {
  'use strict';
  const orders = 'annper-web-mockup.html#/ops/orders';
  const customer = 'annper-web-mockup.html#/ops/customers/CUS-001?';
  const conflict = customer + 'sim=conflict&when=after-load';
  const studio = 'annper-admin-mockup.html#module=';
  const designer = studio + 'screens&screen=customers';
  const draft = studio + 'overview&demo=';
  const first = '[data-row="ORD-1041"]';
  const filter = '[data-fk="tool:Filter"]';
  const phone = '#recordForm [data-field="phone"]';
  const limit = '#recordForm [data-field="creditLimit"]';
  const save = '[data-fk="tool:Save"]';
  const keep = '[data-command="ConflictKeep"]';
  const check = '[data-command="CheckStatus"]';
  const caption = '[aria-label="Inspector"] [data-path="screens.orders"][data-prop="caption"]';
  const field = (selector, value) => () => document.querySelector(selector)?.value === value;
  const has = (selector, text) => () => document.querySelector(selector)?.textContent.includes(text);
  const click = (label, target, instruction, result, highlight, verify) =>
    ({ label, target, instruction, result, highlight, verify });
  const type = (label, target, value, result, highlight = target, verify = field(target, value)) =>
    ({ label, target, value, instruction: 'Enter “' + value + '” in ' + label + '.', result, highlight, verify });
  const editPhone = type('Telephone', phone, '+44 1', 'Only the phone number has changed. The edit is still a draft.');
  const saveConflict = click('Save', save, 'Save the edit while a colleague changes the credit limit.',
    'Save stopped. The colleague raised the limit from £250,000 to £275,000.', '.banner.error h2', has('.banner.error', '275,000'));
  const scenes = [
    { title:'Inspect an order', url:orders, steps:[
      click('ORD-1041', first+' input[data-change="SelectRow"]', 'Select order ORD-1041 to see what you can do with it.',
        'Edit is now available for the selected order.', '[data-fk="tool:Edit"]:enabled'),
      click('Edit','[data-fk="tool:Edit"]','Open the selected order.',
        'The order form opens with the existing customer, Alpine Systems.', '#rowForm [data-lookup-display="customer"]', has('.modal-head','ORD-1041')),
      click('Cancel','[data-dialog-button="cancel"]','Close the form without changing the order.',
        'The register still shows the original order.', first+' th', () => !document.querySelector('#rowForm'))
    ]},
    { title:'Recover from an empty result', url:orders, reuse:true, steps:[
      click('Filter',filter,'Open the order filters.', 'Contains searches the visible columns.', '#crit-filterText'),
      type('Contains','#crit-filterText','No such buyer','No orders match. The active filter stays visible above the results.','.empty-state strong',has('.empty-state','No matching')),
      click('Filter',filter,'Close the filter panel without clearing the search.',
        'The filter is still applied. You can clear it directly from the empty result.', '.empty-state [data-command="ClearCriteria"]',()=>!document.querySelector('#criteriaForm')),
      click('Clear filters','.empty-state [data-command="ClearCriteria"]','Clear the search to restore the register.',
        'Both orders are visible again.', '#gridTitle ~ .meta', () => document.querySelectorAll('tr[data-row]').length===2)
    ]},
    { title:'Choose a customer', url:orders, reuse:true, steps:[
      click('Add','[data-fk="tool:New"]','Start a new order.', 'Customer is required. Use the picker to find an existing record.', '#rowForm [data-command="Lookup"][data-arg="customer"]'),
      click('Choose customer','#rowForm [data-command="Lookup"][data-arg="customer"]','Open the customer picker.',
        'You can search by name or reference.', '#lookupSearch'),
      type('Search','#lookupSearch','Alpine','One customer matches the search.', '[data-label="Alpine Systems"]',has('#lookupStatus','1 match')),
      click('Alpine Systems','[data-label="Alpine Systems"]','Choose Alpine Systems.',
        'The order now shows Alpine Systems. We will leave this sample order unsaved.', '#rowForm [data-lookup-display="customer"]',field('#rowForm [data-lookup-display="customer"]','Alpine Systems'))
    ]},
    { title:'Keep a phone edit', url:conflict, steps:[editPhone,saveConflict]},
    { title:'Keep both updates', url:customer+'do=conflict', reuse:true, steps:[
      click('Keep editing',keep,'Keep your phone edit and take the newer credit limit.',
        'The draft now includes the colleague’s £275,000 limit.',limit,()=>field(limit,'275000')()&&field(phone,'+44 1')()),
      click('Save',save,'Save the combined record.',
        'The phone edit and the higher limit are both saved.',phone,()=>has('#statusText','Change committed')()&&field(limit,'275000')()&&field(phone,'+44 1')())
    ]},
    { title:'Resolve a shared edit', url:conflict, steps:[
      type('Credit limit',limit,'123456','In this separate example both people edit the same field.'),
      saveConflict,
      click('Keep editing',keep,'Compare both edits before deciding which value to keep.',
        'Compare the original, latest and proposed limits. Nothing has been saved.', '[role="alertdialog"] dl'),
      click('Use latest','[data-dialog-button="latest"]','Keep the colleague’s newer limit.',
        'The limit is £275,000 and no changes remain to save.',limit,()=>field(limit,'275000')()&&!document.querySelector('[role="alertdialog"]'))
    ]},
    { title:'Check an uncertain save', url:customer+'sim=unknown&when=after-load', steps:[
      editPhone,
      click('Save',save,'Save the phone change. This time the reply will be interrupted.',
        'The outcome is unknown. Save is blocked to prevent a duplicate request.', '.banner.warning h2',()=>!!document.querySelector(check)),
      click('Check status',check,'Check the original request without sending another save.',
        'The first check is inconclusive. Wait for a definite answer.', '.banner.warning dd:last-child',has('.banner.warning','Still being confirmed'))
    ]},
    { title:'Retry after confirmation', url:customer+'do=pending', reuse:true, steps:[
      click('Check status',check,'Check the same request a second time.',
        'Nothing was committed. The draft is available for a safe retry.', '#statusText', has('#statusText','ready to retry')),
      click('Save',save,'Retry the save now that the outcome is known.',
        'The service confirms the phone change. This record is up to date.', phone,()=>has('#statusText','Change committed')()&&field(phone,'+44 1')())
    ]},
    { title:'Rename a screen', url:designer, steps:[
      click('Order register','[data-action="select"][data-kind="screen"][data-id="orders"]','In Studio, select the Order register screen.',
        'The inspector shows the caption that users see.',caption,field(caption,'Order register')),
      type('Caption',caption,'Open orders','The new caption is in the draft. The published application is unchanged.')
    ]},
    { title:'Review a warning', url:studio+'screens&screen=orders&demo=renamed', reuse:true, steps:[
      click('Validate','#validateButton','Validate the renamed screen before requesting review.',
        'Validation found a user with no active role. The warning needs a decision.', '.issue strong',has('#statusText','Validation completed')),
      click('Accept warning','[data-change="acceptWarning"][data-code="USER_CANNOT_START"]','Accept the sample warning under rule WR-05.',
        'The warning is accepted. Independent reviewers can now check this draft.', '[data-change="acceptWarning"]:checked')
    ]},
    { title:'Recheck the approved draft', url:draft+'reviews', steps:[
      click('Validate','#validateButton','Three sample reviewers have approved Open orders. Validate the same draft again.',
        'The status is still Approved. Checking an unchanged draft preserved the reviews.', '#changeChip',()=>has('#statusText','Validation completed')()&&has('#changeChip','Approved')()),
      click('Publish','#publishButton','Ask Studio to check whether the draft is ready to publish.',
        'Studio stops at the missing publication reason. Nothing has been published.', '#publishNote',has('#releaseBlocker','reason'))
    ]},
    { title:'Stop before publication', url:draft+'reason', reuse:true, steps:[
      type('Publication reason','#publishNote','Clarify the order list','The reason completes the checklist. Activation still needs confirmation.','#releaseReadiness',has('#releaseReadiness','ready to publish')),
      click('Publish now','.field-actions [data-action="publish"]','Open the final review for the sample release.',
        'Check the application, environment and reason. Activation requires a separate confirmation.', '#modalTitle',()=>!!document.querySelector('#confirmPublish:not(:checked)')),
      click('Cancel','#modalFoot button:not(.primary)','Cancel the release. This demonstration never activates a version.',
        'The approved draft remains available. The published version has not changed.', '#releaseReadiness',()=>!document.querySelector('#modalBackdrop.open')&&has('#releaseReadiness','ready to publish')())
    ]}
  ];
  if (document.getElementById('tour-player')) {
    window.annperScenes = scenes;
    return;
  }

  // Only an embedded, disposable preview runs the fixed actions. The player
  // receives geometry and readiness, never record values or a DOM handle.
  if (window.self === window.top || location.search !== '?preview=1') return;
  const {port1:port, port2} = new MessageChannel();
  const send = data => port.postMessage(data);
  const get = selector => [...document.querySelectorAll(selector)].find(el => el.getClientRects().length);
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  let current, marker, lastBox, serial = 0;
  function measure() {
    const el = marker && get(marker);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const box = [rect.left,rect.top,rect.width,rect.height].map(Math.round);
    if (String(box)!==String(lastBox)) {
      lastBox=box;
      send({kind:'box',box,serial});
    }
  }
  function pointAt(selector) {
    marker=selector;
    lastBox=null;
    const el=get(selector);
    // Only scroll the preview. scrollIntoView can also scroll the player
    // and move the controls off the top of the page.
    for(let p=el.parentElement; p; p=p.parentElement) {
      const root=p===document.scrollingElement;
      if(!root&&!/auto|scroll/.test(getComputedStyle(p).overflow))continue;
      const r=el.getBoundingClientRect();
      const b=root?{top:0,left:0,bottom:innerHeight,right:innerWidth}:p.getBoundingClientRect();
      if(r.top<b.top+10||r.bottom>b.bottom-10)p.scrollTop+=(r.top+r.bottom-b.top-b.bottom)/2;
      if(r.left<b.left||r.right>b.right)p.scrollLeft+=(r.left+r.right-b.left-b.right)/2;
    }
    measure();
  }
  async function waitFor(test) {
    const end=Date.now()+6000;
    while (!test()) {
      if(Date.now()>end)throw new Error('The expected control or result did not appear.');
      await delay(50);
    }
  }
  async function locate(step) {
    await waitFor(()=>{const item=get(step.target);return item&&!item.disabled&&!item.readOnly;});
  }
  function write(step,length) {
    const input=get(step.target);
    input.value=step.value.slice(0,length);
    input.dispatchEvent(new Event('input',{bubbles:true}));
    if(length===step.value.length)input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  async function operate(step) {
    if(step.value)write(step,step.value.length);
    else get(step.target).click();
    await waitFor(()=>get(step.highlight)&&(!step.verify||step.verify()));
  }
  port.onmessage=async ({data})=>{
    try {
      if(data.kind==='prepare'){
        serial=data.serial;
        marker=null;
        const scene=scenes[data.scene];
        if(!scene||!scene.steps[data.step])return;
        current=scene.steps[data.step];
        // Going back reconstructs only the preceding actions in a fresh sample.
        if(data.seek)for(const previous of scene.steps.slice(0,data.step)){
          await locate(previous);
          await operate(previous);
        }
        await locate(current);
        pointAt(current.target);
        send({kind:'ready',serial});
      }else if(current && serial===data.serial){
        if(data.kind==='type' && current.value) {
          write(current,Math.min(current.value.length-1,data.length));
          measure();
        }
        if(data.kind==='perform'){
          marker=null;
          await operate(current);
          pointAt(current.highlight);
          send({kind:'result',serial});
        }
      }
    } catch(error) {
      send({kind:'error',serial,reason:error.message});
    }
  };
  setInterval(measure,150);
  window.addEventListener('resize',()=>{if(marker&&get(marker))pointAt(marker);});
  window.parent.postMessage('annper-preview-ready','*',[port2]);
})();
