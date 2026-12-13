'use strict';
// Workspace screens: every screen family in both sample applications, driven through the real page.
// Failure states are armed through the page's own Prototype tools, as a person reviewing it would.

// ---- helpers ------------------------------------------------------------------------------------
// The driver waits for the stand-in service's pending delays before it treats the page as settled.
const QUIET_MS = 50;
const open = (t, route) => t.workspace({ route });
const DIALOGS = '#dialogLayer [role=dialog], #dialogLayer [role=alertdialog]';
const dialogCount = page => page.eval(`document.querySelectorAll(${JSON.stringify(DIALOGS)}).length`);
const dialogText = page => page.eval(`[...document.querySelectorAll(${JSON.stringify(DIALOGS)})].map(d => d.innerText.replace(/\\s+/g, ' ').trim()).join(' || ')`);
const topDialogTitle = page => page.eval(`(() => { const d = [...document.querySelectorAll(${JSON.stringify(DIALOGS)})].pop(); return d ? (d.querySelector('h2') || {}).innerText || '' : null; })()`);
const toasts = page => page.eval(`[...document.querySelectorAll('#notices .notice-text')].map(t => t.innerText.replace(/\\s+/g, ' ').trim())`);
const lastToast = async page => (await toasts(page)).pop() || '';
const banners = page => page.eval(`(document.getElementById('screenBanners') || {}).innerText || ''`).then(s => s.replace(/\s+/g, ' ').trim());
const status = page => page.text('#statusText');
const rowIds = page => page.eval(`[...document.querySelectorAll('#screenHost tbody tr[data-row]')].map(r => r.dataset.row)`);
const rowText = (page, id) => page.eval(`(document.querySelector('#screenHost tbody tr[data-row="${id}"]') || {}).innerText`).then(s => (s || '').replace(/\s+/g, ' ').trim());
const meta = page => page.eval(`(document.querySelector('#screenHost .panel-head .meta') || {}).innerText || ''`);
const value = (page, selector) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return e ? (e.type === 'checkbox' ? e.checked : e.value) : null; })()`);
const disabled = (page, selector) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return e ? e.disabled : null; })()`);
const tabsText = page => page.text('#tabs').then(s => (s || '').replace(/\s+/g, ' '));

// Waits for the page to stop changing. Unlike page.settle, a dialog that is busy only because it is waiting on a
// prompt stacked above it does not count as busy: its button handler is waiting for the person to answer.
async function quiet(page, { quietMs = QUIET_MS, timeout = 15000 } = {}) {
  const start = Date.now();
  let last = -1, since = Date.now();
  while (Date.now() - start < timeout) {
    const state = await page.eval(`({ m: globalThis.__mutations, busy: (globalThis.__pendingTimers ?? 0) > 0 || [...document.querySelectorAll('[aria-busy="true"]')].some(e => !(e.closest('#dialogLayer') && e !== [...document.querySelectorAll(${JSON.stringify(DIALOGS)})].pop() && !e.contains([...document.querySelectorAll(${JSON.stringify(DIALOGS)})].pop()))) })`);
    if (state.m !== last || state.busy) { last = state.m; since = Date.now(); }
    else if (Date.now() - since >= quietMs) return;
    await new Promise(resolve => setTimeout(resolve, 15));
  }
  throw new Error('The page did not become quiet within ' + timeout + ' ms');
}
// Clicks a button of the topmost dialog by its dialog-button id (save, cancel, discard, ok, yes, no, apply, ...).
async function dialogButton(page, id) {
  const at = await page.eval(`(() => { const b = [...document.querySelectorAll('#dialogLayer [data-dialog-button="${id}"]')].pop(); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!at) throw new Error('No dialog button: ' + id);
  await page.clickAt(at.x, at.y); await quiet(page);
}
async function pressEscape(page) { await page.key('Escape', { settle: false }); await quiet(page); }
// Dismisses every notification, so none sits over a control the test clicks next.
async function dismissToasts(page) {
  for (let i = 0; i < 12 && await page.exists('#notices [data-command="DismissNotice"]'); i++) await page.click('#notices [data-command="DismissNotice"]');
}
// Sets a control's value the way a browser autofill or picker does, firing input and change.
async function setValue(page, selector, text) {
  await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) throw new Error('no ' + ${JSON.stringify(selector)}); e.focus(); e.value = ${JSON.stringify(text)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await page.settle();
}
// Arms the next request's simulated condition through About → Prototype tools.
async function arm(page, mode, resolveAs) {
  await page.click('#globalCommands [data-command="About"]');
  await page.click('[data-command="PrototypeTools"]');
  await page.click(`input[name="protoSim"][value="${mode}"]`);
  if (resolveAs) await page.choose('#protoResolve', resolveAs);
  for (let i = 0; i < 4 && await dialogCount(page); i++) await page.key('Escape');
}
async function otherUserChangesFirstOrder(page) {
  await page.click('#globalCommands [data-command="About"]');
  await page.click('[data-command="PrototypeTools"]');
  await page.click('#protoOther');
  const done = await page.text('#protoOtherDone');
  for (let i = 0; i < 4 && await dialogCount(page); i++) await page.key('Escape');
  return done;
}
async function selectOnly(page, id) {
  for (const other of await page.eval(`[...document.querySelectorAll('#screenHost tbody input[data-change=SelectRow]:checked')].map(e => e.dataset.arg)`)) {
    if (other !== id) await page.click(`[data-fk="row:${other}"]`);
  }
  if (!await page.eval(`!!document.querySelector('[data-fk="row:${id}"]:checked')`)) await page.click(`[data-fk="row:${id}"]`);
}
async function editOrder(page, id) {
  await selectOnly(page, id);
  await page.click('#screenToolbar [data-command="Edit"]');
  await page.waitFor(`document.querySelector('#rowForm')`);
}
// Replaces a dialog field's text by typing, as a person does.
async function retype(page, selector, text) { await page.fill(selector, text); }
async function checkStatusTwice(page) {
  await page.click('[data-command="CheckStatus"]');
  await page.click('[data-command="CheckStatus"]');
}
// Fills and submits the Add order dialog for an order in the editor's region.
async function addOrder(page, { customer = 'CUS-002', region = 'EU', product = 'PRD-100', date = '2026-09-10', amount = '1000', owner = 'Test Owner' } = {}) {
  await page.click('#screenToolbar [data-command="New"]');
  await page.waitFor(`document.querySelector('#rowForm')`);
  await setValue(page, '#rowForm [data-field=customer]', customer);
  await setValue(page, '#row-region', region);
  await setValue(page, '#row-product', product);
  await setValue(page, '#row-orderDate', date);
  await setValue(page, '#row-status', 'Pending');
  await retype(page, '#row-amount', amount);
  await retype(page, '#row-owner', owner);
  await dialogButton(page, 'save');
}

module.exports = test => {
  // ---- Order register (grid) --------------------------------------------------------------------
  test('Workspace screens: Order register shows only the orders the editor\'s row scope allows', async t => {
    const page = await open(t, '#/ops/orders');
    t.assert.deepEqual(await rowIds(page), ['ORD-1041', 'ORD-1036']);
    t.assert.equal(await meta(page), '2 rows · 0 selected');
    t.assert.match(await page.visibleText('#screenHost .stats'), /Visible orders\n2/);
  });

  test('Workspace screens: Order register sorts by a column, reverses it, and adds a second key with Shift', async t => {
    const page = await open(t, '#/ops/orders');
    await page.click('[data-fk="sort:amount"]');
    t.assert.deepEqual(await rowIds(page), ['ORD-1041', 'ORD-1036'], 'ascending amount');
    t.assert.equal(await page.eval(`document.querySelector('[data-fk="sort:amount"]').closest('th').getAttribute('aria-sort')`), 'ascending');
    await page.click('[data-fk="sort:amount"]');
    t.assert.deepEqual(await rowIds(page), ['ORD-1036', 'ORD-1041'], 'descending amount');
    t.assert.equal(await page.eval(`document.querySelector('[data-fk="sort:amount"]').closest('th').getAttribute('aria-sort')`), 'descending');
    await page.click('[data-fk="sort:status"]');
    const at = await page.box('[data-fk="sort:owner"]');
    for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1, modifiers: 8 });
    await page.settle();
    const marks = await page.eval(`Object.fromEntries([...document.querySelectorAll('#screenHost thead [data-fk^="sort:"]')].map(b => [b.dataset.arg, (b.querySelector('.sort-mark') || {}).textContent || '']).filter(([, m]) => m))`);
    t.assert.deepEqual(marks, { status: '↑1', owner: '↑2' }, 'Status is the first key and Owner the second');
    t.assert.equal(await page.eval(`document.querySelector('[data-fk="sort:owner"] .sr-only').textContent`), ', sorted ascending, priority 2');
  });

  test('Workspace screens: Order register adds orders, pages through them and changes the page size', async t => {
    const page = await open(t, '#/ops/orders');
    for (let i = 0; i < 4; i++) await addOrder(page, { amount: String(1000 + i) });
    t.assert.equal((await rowIds(page)).length, 5);
    t.assert.match(await page.visibleText('#screenHost .table-footer'), /Showing 1–5 of 6/);
    await dismissToasts(page);
    await page.click('[data-fk="page:next"]');
    t.assert.match(await page.visibleText('#screenHost .table-footer'), /Showing 6–6 of 6/);
    t.assert.equal((await rowIds(page)).length, 1);
    await page.click('[data-fk="page:prev"]');
    t.assert.match(await page.visibleText('#screenHost .table-footer'), /Showing 1–5 of 6/);
    await page.choose('[data-fk="page:size"]', '10');
    t.assert.match(await page.visibleText('#screenHost .table-footer'), /Showing 1–6 of 6/);
    t.assert.equal((await rowIds(page)).length, 6);
  });

  test('Workspace screens: Order register selection drives Edit and Delete', async t => {
    const page = await open(t, '#/ops/orders');
    t.assert.equal(await disabled(page, '#screenToolbar [data-command="Edit"]'), true);
    t.assert.equal(await disabled(page, '#screenToolbar [data-command="Delete"]'), true);
    await page.click('[data-fk="row:ORD-1041"]');
    t.assert.equal(await meta(page), '2 rows · 1 selected');
    t.assert.equal(await disabled(page, '#screenToolbar [data-command="Edit"]'), false);
    await page.click('[data-fk="row:all"]');
    t.assert.equal(await meta(page), '2 rows · 2 selected');
    t.assert.equal(await disabled(page, '#screenToolbar [data-command="Edit"]'), true, 'Edit needs exactly one row');
    t.assert.equal(await disabled(page, '#screenToolbar [data-command="Delete"]'), false);
    await page.click('#screenHost tbody tr[data-row="ORD-1036"] th');
    t.assert.equal(await meta(page), '2 rows · 1 selected', 'a row click selects only that row');
    t.assert.equal(await value(page, '[data-fk="row:ORD-1036"]'), true);
  });

  test('Workspace screens: Order register customise view hides a column, groups and sorts', async t => {
    const page = await open(t, '#/ops/orders');
    await page.click('#screenToolbar [data-command="GroupBy"]');
    await page.click('#col-owner');
    await page.choose('#custGroup', 'status');
    await page.choose('#sortField0', 'amount');
    await page.choose('#sortDir0', '-1');
    await dialogButton(page, 'apply');
    const heads = await page.eval(`[...document.querySelectorAll('#screenHost thead th')].map(th => th.innerText.trim())`);
    t.assert.ok(!heads.some(h => /^Owner/.test(h)), 'Owner is hidden: ' + heads.join('|'));
    const groups = await page.eval(`[...document.querySelectorAll('#screenHost tbody tr:not([data-row])')].map(r => r.innerText.replace(/\\s+/g, ' ').trim())`);
    t.assert.equal(groups.length, 2, 'one group row per status: ' + groups.join(' | '));
    t.assert.ok(groups.some(g => /Confirmed/.test(g)) && groups.some(g => /Pending/.test(g)));
  });

  test('Workspace screens: the order dialog validates each field type and saves a valid change', async t => {
    const page = await open(t, '#/ops/orders');
    await editOrder(page, 'ORD-1041');
    await retype(page, '#row-amount', '');
    await retype(page, '#row-owner', '');
    await dialogButton(page, 'save');
    const summary = await page.visibleText('#dialogLayer .summary');
    t.assert.match(summary, /Amount is required/);
    t.assert.match(summary, /Owner is required/);
    t.assert.equal(await page.eval('document.activeElement.id'), 'row-amount', 'focus goes to the first problem');
    await retype(page, '#row-amount', '-5');
    await retype(page, '#row-owner', 'Alex Smith');
    await dialogButton(page, 'save');
    t.assert.match(await page.visibleText('#dialogLayer .summary'), /Amount/);
    t.assert.equal(await dialogCount(page), 1, 'still open');
    await retype(page, '#row-amount', '50000');
    await dialogButton(page, 'save');
    t.assert.equal(await dialogCount(page), 0);
    t.assert.match(await lastToast(page), /Order ORD-1041 saved/);
    t.assert.match(await rowText(page, 'ORD-1041'), /£50,000\.00/);
  });

  test('Workspace screens: row scope refuses an order outside the editor\'s region on the Region field', async t => {
    const page = await open(t, '#/ops/orders');
    await addOrder(page, { region: 'UK' });
    t.assert.equal(await topDialogTitle(page), 'Add order');
    t.assert.match(await dialogText(page), /You can only add or change orders where Region is EU\./);
    t.assert.equal(await page.eval(`document.querySelector('#row-region').getAttribute('aria-invalid')`), 'true');
    t.assert.deepEqual(await rowIds(page), ['ORD-1041', 'ORD-1036']);
  });

  test('Workspace screens: cancelling an order dialog with changes asks Save, Discard or Cancel', async t => {
    const page = await open(t, '#/ops/orders');
    await editOrder(page, 'ORD-1036');
    await retype(page, '#row-owner', 'Someone Else');
    await dialogButton(page, 'cancel');
    t.assert.match(await dialogText(page), /You have changed this order/);
    await dialogButton(page, 'cancel');
    t.assert.equal(await dialogCount(page), 1, 'Cancel keeps editing');
    t.assert.equal(await value(page, '#row-owner'), 'Someone Else');
    await pressEscape(page);
    t.assert.match(await dialogText(page), /You have changed this order/);
    await dialogButton(page, 'discard');
    t.assert.equal(await dialogCount(page), 0);
    t.assert.match(await rowText(page, 'ORD-1036'), /Jay Patel/);
    t.assert.doesNotMatch(await tabsText(page), /unsaved/i);
  });

  test('Workspace screens: deleting selected orders asks for confirmation', async t => {
    const page = await open(t, '#/ops/orders');
    await selectOnly(page, 'ORD-1036');
    await page.click('#screenToolbar [data-command="Delete"]');
    t.assert.match(await dialogText(page), /ORD-1036|1 order/);
    await dialogButton(page, 'ok');
    t.assert.deepEqual(await rowIds(page), ['ORD-1041']);
    t.assert.match(await lastToast(page), /deleted/i);
  });

  test('Workspace screens: a simulated order conflict offers Keep, Reload and Discard', async t => {
    const page = await open(t, '#/ops/orders');
    await arm(page, 'conflict');
    await editOrder(page, 'ORD-1041');
    await retype(page, '#row-owner', 'Kept Owner');
    await dialogButton(page, 'save');
    t.assert.match(await dialogText(page), /changed|someone else/i);
    await page.click('#dialogLayer [data-command="ConflictKeep"]');
    t.assert.equal(await value(page, '#row-owner'), 'Kept Owner');
    await dialogButton(page, 'save');
    t.assert.equal(await dialogCount(page), 0);
    t.assert.match(await rowText(page, 'ORD-1041'), /Kept Owner/);

    await arm(page, 'conflict');
    await editOrder(page, 'ORD-1036');
    await retype(page, '#row-owner', 'Reloaded Away');
    await dialogButton(page, 'save');
    await page.click('#dialogLayer [data-command="ConflictReload"]');
    t.assert.notEqual(await value(page, '#row-owner'), 'Reloaded Away', 'Reload shows the stored values');
    await dialogButton(page, 'cancel');
    t.assert.equal(await dialogCount(page), 0);

    await arm(page, 'conflict');
    await editOrder(page, 'ORD-1036');
    await retype(page, '#row-owner', 'Discarded');
    await dialogButton(page, 'save');
    await page.click('#dialogLayer [data-command="ConflictDiscard"]');
    t.assert.equal(await dialogCount(page), 0);
    t.assert.doesNotMatch(await rowText(page, 'ORD-1036'), /Discarded/);
  });

  test('Workspace screens: another user\'s change makes a stale edit and a stale delete conflict', async t => {
    const page = await open(t, '#/ops/orders');
    await addOrder(page);
    const added = (await rowIds(page)).find(id => !['ORD-1041', 'ORD-1036'].includes(id));
    t.assert.ok(added, 'the new order is listed');
    // The new order is first in the service's data, so the colleague changes it; the grid still holds version 1.
    t.assert.match(await otherUserChangesFirstOrder(page), new RegExp(added + ' changed to version 2'));
    await editOrder(page, added);
    await retype(page, '#row-owner', 'Mine');
    await dialogButton(page, 'save');
    t.assert.match(await dialogText(page), /changed|someone else/i);
    await page.click('#dialogLayer [data-command="ConflictReload"]');
    t.assert.equal(await value(page, '#row-owner'), 'Test Owner');
    await dialogButton(page, 'cancel');

    await page.click('#screenToolbar [data-command="Refresh"]');
    await otherUserChangesFirstOrder(page);
    await selectOnly(page, added);
    await page.click('#screenToolbar [data-command="Delete"]');
    await dialogButton(page, 'ok');
    t.assert.ok((await rowIds(page)).includes(added), 'a stale delete removes nothing');
    t.assert.match((await toasts(page)).join(' '), /changed|someone else|not deleted/i);
  });

  test('Workspace screens: an unknown save outcome blocks changes until a status check resolves it as committed', async t => {
    const page = await open(t, '#/ops/orders');
    await arm(page, 'unknown', 'committed');
    await editOrder(page, 'ORD-1041');
    await retype(page, '#row-owner', 'Unknown Then Saved');
    await dialogButton(page, 'save');
    t.assert.equal(await dialogCount(page), 0);
    t.assert.match(await banners(page), /not known|unknown|confirm/i);
    t.assert.equal(await disabled(page, '#screenToolbar [data-command="New"]'), true);
    await checkStatusTwice(page);
    t.assert.match((await toasts(page)).join(' '), /Confirmed: your changes were saved/);
    t.assert.match(await rowText(page, 'ORD-1041'), /Unknown Then Saved/);
    t.assert.equal(await disabled(page, '#screenToolbar [data-command="New"]'), false);
  });

  test('Workspace screens: an unknown outcome resolved as not committed reopens the draft for another save', async t => {
    const page = await open(t, '#/ops/orders');
    await arm(page, 'unknown', 'notCommitted');
    await editOrder(page, 'ORD-1041');
    await retype(page, '#row-owner', 'Second Attempt');
    await dialogButton(page, 'save');
    await checkStatusTwice(page);
    t.assert.match((await toasts(page)).join(' '), /Confirmed: nothing was saved/);
    t.assert.equal(await dialogCount(page), 1, 'the draft reopens');
    t.assert.equal(await value(page, '#row-owner'), 'Second Attempt');
    await dialogButton(page, 'save');
    t.assert.equal(await dialogCount(page), 0);
    t.assert.match(await rowText(page, 'ORD-1041'), /Second Attempt/);
  });

  test('Workspace screens: server validation, data errors and refusals keep the order dialog and its draft', async t => {
    const page = await open(t, '#/ops/orders');
    await arm(page, 'validation');
    await editOrder(page, 'ORD-1041');
    await retype(page, '#row-owner', 'Validated');
    await dialogButton(page, 'save');
    t.assert.equal(await dialogCount(page), 1);
    t.assert.ok(await page.exists('#dialogLayer .summary'), 'the service problem is shown in the dialog');
    await dialogButton(page, 'save');
    t.assert.equal(await dialogCount(page), 0, 'saving again succeeds');

    await arm(page, 'data-error');
    await editOrder(page, 'ORD-1041');
    await retype(page, '#row-owner', 'Data Error');
    await dialogButton(page, 'save');
    t.assert.equal(await dialogCount(page), 1);
    t.assert.equal(await status(page), 'Not saved');
    t.assert.equal(await value(page, '#row-owner'), 'Data Error');
    await dialogButton(page, 'cancel');
    await dialogButton(page, 'discard');

    await arm(page, 'forbidden');
    await editOrder(page, 'ORD-1041');
    await retype(page, '#row-owner', 'Data Error');
    await dialogButton(page, 'save');
    t.assert.match((await toasts(page)).join(' '), /no longer allowed to make this change/);
    t.assert.equal(await status(page), 'Not saved');
    t.assert.doesNotMatch(await rowText(page, 'ORD-1041'), /Data Error/);
  });

  test('Workspace screens: a failed or refused load shows its state panel, and Retry loads the screen again', async t => {
    const page = await open(t, '#/ops/orders');
    await arm(page, 'data-error');
    await page.click('#screenToolbar [data-command="Refresh"]');
    t.assert.match(await page.visibleText('#screenHost'), /The data for this screen could not be loaded/);
    await page.click('#screenHost [data-command="RetryLoad"]');
    await page.waitFor(`document.querySelectorAll('#screenHost tbody tr[data-row]').length === 2`);
    t.assert.deepEqual(await rowIds(page), ['ORD-1041', 'ORD-1036']);
    await arm(page, 'forbidden');
    await page.click('#screenToolbar [data-command="Refresh"]');
    t.assert.match(await page.visibleText('#screenHost'), /You do not have access to this screen/);
    t.assert.equal(await page.exists('#screenHost tbody tr[data-row]'), false, 'nothing is kept on screen');
  });

  test('Workspace screens: a slow save keeps the dialog busy and refuses a second submission', async t => {
    const page = await open(t, '#/ops/orders');
    await arm(page, 'slow');
    await editOrder(page, 'ORD-1041');
    await retype(page, '#row-owner', 'Slow');
    const at = await page.eval(`(() => { const b = document.querySelector('#dialogLayer [data-dialog-button="save"]'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await page.clickAt(at.x, at.y);
    await page.waitFor(`/Saving/.test(document.getElementById('statusText').innerText)`);
    t.assert.equal(await status(page), 'Saving…');
    t.assert.equal(await dialogCount(page), 1);
    t.assert.doesNotMatch(await rowText(page, 'ORD-1041'), /Slow/);
  });

  test('Workspace screens: saving through a lost connection closes the dialog, keeps the draft and resumes after Retry', async t => {
    const page = await open(t, '#/ops/orders');
    await arm(page, 'connection-lost');
    await editOrder(page, 'ORD-1041');
    await retype(page, '#row-owner', 'Alex SmithZ');
    await dialogButton(page, 'save');
    t.assert.equal(await dialogCount(page), 0, 'the dialog closes');
    t.assert.equal(await page.eval('document.activeElement.id'), 'retryConnection');
    t.assert.equal(await page.eval(`!!document.getElementById('retryConnection').closest('[inert]')`), false);
    await page.click('#retryConnection');
    t.assert.equal(await topDialogTitle(page), 'Edit order ORD-1041');
    t.assert.equal(await value(page, '#row-owner'), 'Alex SmithZ', 'the draft is kept');
    await dialogButton(page, 'save');
    t.assert.equal(await dialogCount(page), 0);
    t.assert.match(await rowText(page, 'ORD-1041'), /Alex SmithZ/);
  });

  test('Workspace screens: a definition withdrawn during save reopens the draft after checking the current version', async t => {
    const page = await open(t, '#/ops/orders');
    await arm(page, 'withdrawn');
    await editOrder(page, 'ORD-1036');
    await retype(page, '#row-owner', 'Jay PatelW');
    await dialogButton(page, 'save');
    t.assert.equal(await dialogCount(page), 0);
    t.assert.match(await banners(page), /Save is unavailable/);
    t.assert.doesNotMatch(await rowText(page, 'ORD-1036'), /Jay PatelW/);
    await page.clickText('Check against the current version', { scope: 'button' });
    t.assert.equal(await topDialogTitle(page), 'Edit order ORD-1036');
    t.assert.equal(await value(page, '#row-owner'), 'Jay PatelW');
    await dialogButton(page, 'save');
    t.assert.match(await rowText(page, 'ORD-1036'), /Jay PatelW/);
    t.assert.doesNotMatch(await banners(page), /Save is unavailable/);
  });

  test('Workspace screens: order filters combine, save, apply again and delete', async t => {
    const page = await open(t, '#/ops/orders');
    await page.click('#screenToolbar [data-command="Filter"]');
    await page.choose('#crit-filterStatus', 'Confirmed');
    t.assert.deepEqual(await rowIds(page), ['ORD-1036']);
    await page.choose('#crit-filterRegion', 'EU');
    t.assert.deepEqual(await rowIds(page), ['ORD-1036']);
    await page.click('[data-command="SaveFilter"]');
    await page.fill('#filterName', 'EU confirmed');
    await dialogButton(page, 'save');
    t.assert.ok((await page.eval(`[...document.querySelectorAll('#savedFilter option')].map(o => o.text)`)).includes('EU confirmed'));
    await page.click('[data-command="ClearCriteria"]');
    t.assert.deepEqual(await rowIds(page), ['ORD-1041', 'ORD-1036']);
    const saved = await page.eval(`[...document.querySelectorAll('#savedFilter option')].find(o => o.text === 'EU confirmed').value`);
    await page.choose('#savedFilter', saved);
    t.assert.deepEqual(await rowIds(page), ['ORD-1036']);
    t.assert.equal(await value(page, '#crit-filterStatus'), 'Confirmed');
    await page.click('[data-command="DeleteSavedFilter"]');
    t.assert.ok(!(await page.eval(`[...document.querySelectorAll('#savedFilter option')].map(o => o.text)`)).includes('EU confirmed'));
    await page.click('[data-command="ClearCriteria"]');
    await page.click('#crit-openOnly');
    t.assert.deepEqual(await rowIds(page), ['ORD-1041', 'ORD-1036'], 'neither visible order is cancelled');
  });

  test('Workspace screens: typing into the text and date filters keeps every key and the focus', async t => {
    const page = await open(t, '#/ops/orders');
    await page.click('#screenToolbar [data-command="Filter"]');
    await page.click('#crit-filterText');
    await page.typeKeys('alex');
    t.assert.equal(await value(page, '#crit-filterText'), 'alex');
    t.assert.equal(await page.eval('document.activeElement.id'), 'crit-filterText');
    t.assert.deepEqual(await rowIds(page), ['ORD-1041']);
    await page.click('[data-command="ClearCriteria"]');
    await page.click('#crit-orderedFrom');
    await page.key('Home');
    await page.typeKeys('30082026');
    t.assert.equal(await value(page, '#crit-orderedFrom'), '2026-08-30');
    t.assert.equal(await page.eval('document.activeElement.id'), 'crit-orderedFrom');
    t.assert.deepEqual(await rowIds(page), ['ORD-1041']);
  });

  test('Workspace screens: the customer filter uses a lookup', async t => {
    const page = await open(t, '#/ops/orders');
    await page.click('#screenToolbar [data-command="Filter"]');
    await page.click('#criteriaForm [data-command="Lookup"][data-arg="filterCustomer"]');
    await page.clickText('Alpine Systems', { partial: true, scope: '#lookupResults button' });
    t.assert.deepEqual(await rowIds(page), ['ORD-1041']);
  });

  test('Workspace screens: grid search finds matches and steps through them', async t => {
    const page = await open(t, '#/ops/orders');
    await page.click('#screenToolbar [data-command="Search"]');
    await page.click('#gridSearch');
    await page.typeKeys('eu');
    await page.settle();
    t.assert.match(await page.text('#searchCount'), /1 of 2/);
    t.assert.equal(await page.eval(`document.querySelector('tr.match-current').dataset.row`), 'ORD-1041');
    await page.click('[data-fk="search:next"]');
    t.assert.match(await page.text('#searchCount'), /2 of 2/);
    t.assert.equal(await page.eval(`document.querySelector('tr.match-current').dataset.row`), 'ORD-1036');
    await page.click('[data-fk="search:prev"]');
    t.assert.match(await page.text('#searchCount'), /1 of 2/);
  });

  test('Workspace screens: the customer lookup searches, reports no match, and the browse selector picks a record', async t => {
    const page = await open(t, '#/ops/orders');
    await page.click('#screenToolbar [data-command="New"]');
    await page.click('#rowForm [data-command="Lookup"][data-arg="customer"]');
    await page.click('#lookupSearch');
    await page.typeKeys('zzz');
    await page.settle();
    t.assert.match(await page.text('#lookupStatus'), /No /i);
    await page.fill('#lookupSearch', 'cob');
    await page.settle();
    await page.clickText('Cobalt Energy', { partial: true, scope: '#lookupResults button' });
    t.assert.equal(await value(page, '#rowForm [data-field=customer]'), 'CUS-007');
    t.assert.match(await value(page, '#row-customer'), /Cobalt Energy/);
    await page.clickText('Browse customer records…', { scope: 'button' });
    await page.click('input[name="subscreenPick"][value="CUS-002"]');
    await dialogButton(page, 'Select');
    t.assert.equal(await value(page, '#rowForm [data-field=customer]'), 'CUS-002');
    t.assert.match(await value(page, '#row-customer'), /Alpine Systems/);
  });

  // ---- Customer records (record form) -----------------------------------------------------------
  const recordHead = page => page.eval(`document.querySelector('#screenHost .panel-head').innerText.split('\\n').filter(Boolean).slice(0, 2).join(' | ')`);

  test('Workspace screens: Customer records moves between records, wraps, jumps and keeps an address per record', async t => {
    const page = await open(t, '#/ops/customers');
    t.assert.equal(await recordHead(page), 'Northstar Retail | Record 1 of 7 · Version 3');
    t.assert.equal(await page.eval('location.hash'), '#/ops/customers/CUS-001');
    await page.click('#screenToolbar [data-command="Next"]');
    t.assert.match(await recordHead(page), /^Alpine Systems \| Record 2 of 7/);
    t.assert.equal(await page.eval('location.hash'), '#/ops/customers/CUS-002');
    await page.click('#screenToolbar [data-command="Previous"]');
    await page.click('#screenToolbar [data-command="Previous"]');
    t.assert.match(await recordHead(page), /^Cobalt Energy \| Record 7 of 7/, 'Previous wraps to the last record');
    await page.choose('[data-change="GoToRecord"]', '3');
    t.assert.match(await recordHead(page), /^Lumen Partners \| Record 4 of 7/);
    const deep = await open(t, '#/ops/customers/CUS-005');
    t.assert.match(await recordHead(deep), /^Vertex Logistics \| Record 5 of 7/);
  });

  test('Workspace screens: Customer records validates email, minimum and required values and focuses the first problem', async t => {
    const page = await open(t, '#/ops/customers');
    await page.fill('#rec-email', 'not-an-email');
    await page.fill('#rec-creditLimit', '-1');
    await page.choose('#rec-segment', '');
    await page.click('#screenToolbar [data-command="Save"]');
    const summary = await page.visibleText('#screenHost .summary');
    t.assert.match(summary, /3 problems to fix/);
    t.assert.match(summary, /Email must be a valid email address\./);
    t.assert.match(summary, /Credit limit/);
    t.assert.match(summary, /Segment is required\./);
    t.assert.ok(['rec-segment', 'rec-email'].includes(await page.eval('document.activeElement.id')), 'focus is on a field with a problem');
    t.assert.equal(await page.eval(`document.querySelector('#rec-email').getAttribute('aria-invalid')`), 'true');
  });

  test('Workspace screens: one click on Save after typing in a record field saves it', async t => {
    const page = await open(t, '#/ops/customers');
    await page.click('#rec-name');
    await page.key('End');
    await page.typeKeys('X');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.equal(await status(page), 'Change committed');
    t.assert.match(await lastToast(page), /Northstar RetailX saved/);
    t.assert.match(await recordHead(page), /Version 4/);
  });

  test('Workspace screens: moving away from an unsaved record asks first, and Cancel or Discard are honoured', async t => {
    const page = await open(t, '#/ops/customers');
    await page.fill('#rec-phone', '+44 1');
    t.assert.match(await tabsText(page), /Customer records/);
    await page.click('#screenToolbar [data-command="Next"]');
    t.assert.match(await dialogText(page), /Customer records has unsaved changes/);
    await dialogButton(page, 'cancel');
    t.assert.match(await recordHead(page), /^Northstar Retail/);
    t.assert.equal(await value(page, '#rec-phone'), '+44 1');
    await page.click('#screenToolbar [data-command="Next"]');
    await dialogButton(page, 'discard');
    t.assert.match(await recordHead(page), /^Alpine Systems/);
    await page.click('#screenToolbar [data-command="Previous"]');
    t.assert.equal(await value(page, '#rec-phone'), '+44 20 7946 0311', 'the discarded change is gone');
  });

  test('Workspace screens: a new customer gets the next key from the service, uses the employee lookup and can be deleted', async t => {
    const page = await open(t, '#/ops/customers');
    await page.click('#screenToolbar [data-command="New"]');
    t.assert.match(await recordHead(page), /^New customer/i);
    await page.fill('#rec-name', 'Zeta Corp');
    await page.choose('#rec-segment', 'Small business');
    await page.choose('#rec-region', 'EU');
    await setValue(page, '#rec-email', 'a@zeta.example');   // the driver types '.' as the Delete key code
    await page.fill('#rec-creditLimit', '1000');
    await page.click('#recordForm [data-command="Lookup"][data-arg="accountManager"]');
    await page.clickText('Jay Patel', { partial: true, scope: '#lookupResults button' });
    t.assert.ok(await value(page, '#recordForm [data-field=accountManager]'), 'an employee key is set');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.match(await lastToast(page), /Zeta Corp saved/);
    t.assert.equal(await page.eval('location.hash'), '#/ops/customers/CUS-008');
    t.assert.match(await recordHead(page), /^Zeta Corp \| Record \d of 8/);
    await page.click('#screenToolbar [data-command="Delete"]');
    t.assert.match(await dialogText(page), /Zeta Corp|delete/i);
    await dialogButton(page, 'ok');
    t.assert.match(await recordHead(page), /of 7/);
    t.assert.ok(!(await page.eval(`[...document.querySelectorAll('[data-change="GoToRecord"] option')].map(o => o.text)`)).includes('Zeta Corp'));
  });

  test('Workspace screens: a record conflict offers Keep and Reload, and an unknown outcome locks the form until resolved', async t => {
    const page = await open(t, '#/ops/customers');
    await arm(page, 'conflict');
    await page.fill('#rec-phone', '+44 1');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.match(await banners(page), /Changed by someone else/);
    await page.click('[data-command="ConflictKeep"]');
    t.assert.equal(await value(page, '#rec-phone'), '+44 1');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.match(await lastToast(page), /saved/);

    await arm(page, 'conflict');
    await page.fill('#rec-phone', '+44 2');
    await page.click('#screenToolbar [data-command="Save"]');
    await page.click('[data-command="ConflictReload"]');
    t.assert.equal(await value(page, '#rec-phone'), '+44 1', 'Reload shows the stored record');
    t.assert.doesNotMatch(await banners(page), /Changed by someone else/);

    await arm(page, 'unknown', 'committed');
    await page.fill('#rec-phone', '+44 3');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.equal(await page.eval(`document.querySelector('#recordForm fieldset').disabled`), true, 'the form is locked');
    t.assert.match(await banners(page), /CheckStatus|Check|status/i);
    await checkStatusTwice(page);
    t.assert.match((await toasts(page)).join(' '), /Confirmed: your changes were saved/);
    t.assert.equal(await page.eval(`document.querySelector('#recordForm fieldset').disabled`), false);
    t.assert.equal(await value(page, '#rec-phone'), '+44 3');

    await arm(page, 'unknown', 'notCommitted');
    await page.fill('#rec-phone', '+44 4');
    await page.click('#screenToolbar [data-command="Save"]');
    await checkStatusTwice(page);
    t.assert.match((await toasts(page)).join(' '), /Confirmed: nothing was saved/);
    t.assert.equal(await value(page, '#rec-phone'), '+44 4', 'the draft is still there');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.equal(await status(page), 'Change committed');
  });

  test('Workspace screens: a renamed customer shows on the Order register', async t => {
    const page = await open(t, '#/ops/customers/CUS-002');
    await page.fill('#rec-name', 'Alpine Systems Group');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.match(await lastToast(page), /Alpine Systems Group saved/);
    await page.clickText('Order register', { partial: true, scope: '#nav button, #nav a' });
    t.assert.match(await rowText(page, 'ORD-1041'), /Alpine Systems Group/);
  });

  // ---- Inventory by product (master-detail) -----------------------------------------------------
  const stockRows = page => page.eval(`[...document.querySelectorAll('#screenHost tbody tr')].map(r => r.innerText.replace(/\\s+/g, ' ').trim())`);

  test('Workspace screens: Inventory keeps the detail in step with the chosen product', async t => {
    const page = await open(t, '#/ops/inventory');
    t.assert.equal(await page.text('#detailTitle'), 'Operations Core');
    t.assert.equal(await page.eval('location.hash'), '#/ops/inventory/PRD-100');
    t.assert.equal((await stockRows(page)).length, 3);
    await page.click('[data-fk="master:PRD-120"]');
    await page.waitFor(`document.getElementById('detailTitle').innerText === 'Risk Monitor'`);
    t.assert.equal(await page.eval('location.hash'), '#/ops/inventory/PRD-120');
    t.assert.equal(await page.eval(`document.querySelector('[data-fk="master:PRD-120"]').getAttribute('aria-current')`), 'true');
    await page.click('#screenToolbar [data-command="Previous"]');
    await page.waitFor(`document.getElementById('detailTitle').innerText === 'Insight Analytics'`);
    t.assert.match(await page.visibleText('.master-list'), /Archive Connect\nIntegration · Inactive/);
    const deep = await open(t, '#/ops/inventory/PRD-130');
    t.assert.equal(await deep.text('#detailTitle'), 'Data Gateway');
  });

  test('Workspace screens: Inventory validates each stock row and saves the whole change set together', async t => {
    const page = await open(t, '#/ops/inventory');
    const errors = () => page.eval(`[...document.querySelectorAll('.row-error')].map(e => e.innerText.replace(/^!\\s*/, '').trim())`);
    await page.fill('[data-stock="STK-1"]', '-5');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.deepEqual(await errors(), ['Available must be at least 0.']);
    t.assert.equal(await page.eval('document.activeElement.dataset.stock'), 'STK-1');
    await setValue(page, '[data-stock="STK-1"]', '2.5');   // the driver types '.' as the Delete key code
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.deepEqual(await errors(), ['Available must be a whole number.']);
    await page.fill('[data-stock="STK-1"]', '');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.deepEqual(await errors(), ['Available is required.']);
    await page.fill('[data-stock="STK-1"]', '10');
    await page.fill('[data-stock="STK-2"]', '0');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.match(await lastToast(page), /Stock changes committed/);
    t.assert.match(await page.visibleText('#screenHost .table-footer'), /Total available\n63/);
    const rows = await stockRows(page);
    t.assert.match(rows[0], /^London 43 .*Reorder/);
    t.assert.match(rows[1], /^Frankfurt 18 .*Reorder/);
  });

  test('Workspace screens: changing product with unsaved stock asks first; Discard drops the change', async t => {
    const page = await open(t, '#/ops/inventory');
    await page.fill('[data-stock="STK-3"]', '7');
    await page.click('[data-fk="master:PRD-120"]');
    t.assert.match(await dialogText(page), /Inventory by product has unsaved changes/);
    await dialogButton(page, 'cancel');
    t.assert.equal(await page.text('#detailTitle'), 'Operations Core');
    t.assert.equal(await value(page, '[data-stock="STK-3"]'), '7');
    await page.click('[data-fk="master:PRD-120"]');
    await dialogButton(page, 'discard');
    await page.waitFor(`document.getElementById('detailTitle').innerText === 'Risk Monitor'`);
    await page.click('[data-fk="master:PRD-100"]');
    await page.waitFor(`document.getElementById('detailTitle').innerText === 'Operations Core'`);
    t.assert.equal(await value(page, '[data-stock="STK-3"]'), '53');
  });

  test('Workspace screens: an Inventory conflict can be kept or reloaded, and an unknown outcome resolves', async t => {
    const page = await open(t, '#/ops/inventory');
    await arm(page, 'conflict');
    await page.fill('[data-stock="STK-2"]', '70');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.match(await banners(page), /changed|someone else/i);
    await page.click('[data-command="ConflictReload"]');
    await page.waitFor(`document.querySelector('[data-stock="STK-2"]').value === '74'`, { message: 'Reload shows the stored figures' });
    t.assert.equal(await banners(page), '');

    await arm(page, 'conflict');
    await page.fill('[data-stock="STK-2"]', '71');
    await page.click('#screenToolbar [data-command="Save"]');
    await page.click('[data-command="ConflictKeep"]');
    t.assert.equal(await value(page, '[data-stock="STK-2"]'), '71', 'Keep leaves the draft');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.match(await lastToast(page), /Stock changes committed/);

    await arm(page, 'unknown', 'committed');
    await page.fill('[data-stock="STK-3"]', '40');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.equal(await page.eval(`document.querySelectorAll('[data-stock]:not(:disabled)').length`), 0, 'stock is locked while the outcome is unknown');
    await checkStatusTwice(page);
    t.assert.match((await toasts(page)).join(' '), /Confirmed: your changes were saved/);
    t.assert.equal(await value(page, '[data-stock="STK-3"]'), '40');
  });

  // ---- Repricing action and Run limit check (actions) -------------------------------------------
  const actionResult = page => page.eval(`document.getElementById('actionState').innerText + ' :: ' + document.getElementById('actionResult').innerText.replace(/\\s+/g, ' ')`);
  async function runConfirmed(page) {
    await page.click('#screenHost [data-command="Run"]');
    await dialogButton(page, 'yes');
    await page.waitFor(`!/Running/.test(document.getElementById('actionState').innerText)`, { timeout: 15000 });
    await page.settle();
  }

  test('Workspace screens: Repricing validates required and maximum values before it asks to run', async t => {
    const page = await open(t, '#/ops/repricing');
    t.assert.equal(await value(page, '#act-adjustment'), '2.5', 'the default is filled in');
    t.assert.equal(await value(page, '#act-effectiveDate'), '2026-09-07', 'the date defaults to today');
    await page.click('#screenHost [data-command="Run"]');
    t.assert.match(await page.visibleText('#screenHost .summary'), /2 problems[\s\S]*Region is required\.[\s\S]*Business reason is required\./);
    t.assert.equal(await dialogCount(page), 0);
    await page.choose('#act-region', 'EU');
    await page.fill('#act-reason', 'Quarterly review');
    await page.fill('#act-adjustment', '25');
    await page.click('#screenHost [data-command="Run"]');
    t.assert.match(await page.visibleText('#screenHost .summary'), /Adjustment percentage must not exceed 20\./);
  });

  test('Workspace screens: Repricing asks for confirmation, shows progress and its result, and can be cancelled', async t => {
    const page = await open(t, '#/ops/repricing');
    await page.choose('#act-region', 'EU');
    await page.fill('#act-reason', 'Quarterly review');
    await page.click('#screenHost [data-command="Run"]');
    t.assert.match(await dialogText(page), /Repricing action: confirm[\s\S]*European Union[\s\S]*This changes data/);
    await dialogButton(page, 'no');
    t.assert.match(await actionResult(page), /^Not run yet/);
    await page.click('#screenHost [data-command="Run"]');
    await page.clickAt(...Object.values(await page.eval(`(() => { const b = document.querySelector('#dialogLayer [data-dialog-button="yes"]'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`)));
    await page.waitFor(`/Running/.test(document.getElementById('actionState').innerText)`);
    t.assert.match(await actionResult(page), /% complete/);
    await page.waitFor(`/Completed/.test(document.getElementById('actionState').innerText)`, { timeout: 15000 });
    t.assert.match(await actionResult(page), /Completed :: .*Adjustment scheduled .*European Union .*2\.5%/);
    t.assert.match(await page.text('#actionResult'), /Reference act-/);

    await page.click('#screenHost [data-command="Run"]');
    const yes = await page.eval(`(() => { const b = document.querySelector('#dialogLayer [data-dialog-button="yes"]'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await page.clickAt(yes.x, yes.y);
    await page.waitFor(`document.querySelector('[data-command="CancelRun"]')`);
    await page.click('[data-command="CancelRun"]', { settle: false });
    await page.waitFor(`/Cancelled/.test(document.getElementById('actionState').innerText)`, { timeout: 15000 });
    t.assert.match(await actionResult(page), /Nothing was changed/);
  });

  test('Workspace screens: Repricing reports service validation on the field, failures, refusals and unknown outcomes', async t => {
    const page = await open(t, '#/ops/repricing');
    await page.choose('#act-region', 'EU');
    await page.fill('#act-reason', 'Quarterly review');
    await arm(page, 'validation');
    await runConfirmed(page);
    t.assert.ok(await page.exists('#screenHost .summary'), 'the service problem is listed');
    t.assert.ok(await page.exists('#actionForm [aria-invalid="true"]'), 'and marked on its field');

    await arm(page, 'data-error');
    await runConfirmed(page);
    t.assert.match(await actionResult(page), /^Failed/);

    await arm(page, 'forbidden');
    await runConfirmed(page);
    t.assert.match(await actionResult(page), /^Failed/);
    t.assert.match((await toasts(page)).join(' '), /not allowed|no longer allowed|denied/i);

    await arm(page, 'unknown', 'committed');
    await runConfirmed(page);
    t.assert.match(await banners(page), /\S/);
    t.assert.equal(await disabled(page, '#screenHost [data-command="Run"]'), true, 'Run waits for the outcome');
    await checkStatusTwice(page);
    t.assert.match(await actionResult(page), /^Completed/);

    await arm(page, 'unknown', 'notCommitted');
    await runConfirmed(page);
    await checkStatusTwice(page);
    t.assert.match((await toasts(page)).join(' '), /Confirmed: nothing was saved/);
    t.assert.equal(await disabled(page, '#screenHost [data-command="Run"]'), false);
  });

  test('Workspace screens: Run limit check runs without confirmation and reports Breach or Pass', async t => {
    const page = await open(t, '#/risk/limitCheck');
    await page.choose('#act-desk', 'EMEA-CR');
    await page.choose('#act-jurisdiction', 'european-union');
    await page.click('#screenHost [data-command="Run"]', { settle: false });
    t.assert.equal(await dialogCount(page), 0, 'no confirmation');
    await page.waitFor(`/Completed/.test(document.getElementById('actionState').innerText)`, { timeout: 15000 });
    t.assert.match(await actionResult(page), /Breach .*Limit breached .*£850,000\.00 .*£750,000\.00 .*Excess £100,000\.00/);
    await page.fill('#act-position', '750000');
    await page.click('#screenHost [data-command="Run"]', { settle: false });
    await page.waitFor(`/Pass/.test(document.getElementById('actionResult').innerText)`, { timeout: 15000 });
    t.assert.match(await actionResult(page), /Pass .*Within limit .*Headroom £0\.00/);
  });

  // ---- Regional hierarchy (tree/detail) ---------------------------------------------------------
  const treeState = page => page.eval(`[...document.querySelectorAll('[role=treeitem]')].map(t => t.dataset.tree + (t.getAttribute('aria-selected') === 'true' ? '*' : '') + (t.hasAttribute('aria-expanded') ? (t.getAttribute('aria-expanded') === 'true' ? '+' : '-') : ''))`);
  const detailHeading = page => page.eval(`document.querySelectorAll('#screenHost .panel')[1].innerText.split('\\n')[0].trim()`);

  test('Workspace screens: Regional hierarchy selects a node by pointer and shows its detail', async t => {
    const page = await open(t, '#/ops/regions');
    t.assert.deepEqual(await treeState(page), ['global*+', 'emea+', 'uk', 'eu', 'americas+', 'na', 'apac+', 'sg']);
    t.assert.equal(await detailHeading(page), 'Global Operations');
    await page.click('[data-tree="uk"]');
    t.assert.equal(await detailHeading(page), 'United Kingdom');
    t.assert.equal(await page.eval('location.hash'), '#/ops/regions/uk');
    t.assert.equal(await page.eval('document.activeElement.id'), 'tree-uk');
    t.assert.match(await page.visibleText('#screenHost'), /Owner\nMaya Chen/);
  });

  test('Workspace screens: Regional hierarchy works from the keyboard', async t => {
    const page = await open(t, '#/ops/regions');
    await page.click('[data-tree="global"]');
    await page.key('ArrowDown');
    t.assert.equal(await page.eval('document.activeElement.id'), 'tree-emea');
    await page.key('ArrowDown');
    await page.key('Enter');
    t.assert.equal(await detailHeading(page), 'United Kingdom');
    await page.key('ArrowUp');
    await page.key('ArrowLeft');
    t.assert.ok((await treeState(page)).includes('emea-'), 'Left collapses');
    await page.key('ArrowRight');
    t.assert.ok((await treeState(page)).includes('emea+'), 'Right expands');
    await page.key(' ');
    t.assert.equal(await detailHeading(page), 'EMEA');
    await page.key('End');
    t.assert.equal(await page.eval('document.activeElement.id'), 'tree-sg');
    await page.key('Home');
    t.assert.equal(await page.eval('document.activeElement.id'), 'tree-global');
    await page.key('a');
    t.assert.equal(await page.eval('document.activeElement.id'), 'tree-americas', 'type-ahead');
  });

  test('Workspace screens: Regional hierarchy expands and collapses all, keeps the selection on Refresh and opens a deep link', async t => {
    const page = await open(t, '#/ops/regions');
    await page.click('#screenToolbar [data-command="TreeCollapseAll"], [data-command="TreeCollapseAll"]');
    t.assert.deepEqual(await treeState(page), ['global*-']);
    await page.click('[data-command="TreeExpandAll"]');
    t.assert.equal((await treeState(page)).length, 8);
    await page.click('.tree-twist[data-arg="emea"]');
    t.assert.ok(!(await treeState(page)).some(s => s.startsWith('uk')), 'the twist collapses EMEA');
    await page.click('[data-tree="sg"]');
    await page.click('#screenToolbar [data-command="Refresh"]');
    t.assert.equal(await detailHeading(page), 'Singapore');
    const deep = await open(t, '#/ops/regions/na');
    t.assert.equal(await detailHeading(deep), 'North America');
    t.assert.ok((await treeState(deep)).includes('na*'), 'its ancestors are expanded and it is selected');
  });

  // ---- Customer products (junction) -------------------------------------------------------------
  const junction = page => page.eval(`({ left: [...document.querySelectorAll('[aria-labelledby="pick-left-title"] li')].map(l => l.innerText.replace(/\\s+/g, ' ').trim()), right: [...document.querySelectorAll('[aria-labelledby="pick-right-title"] li')].map(l => l.innerText.replace(/\\s+/g, ' ').trim()) })`);

  test('Workspace screens: Customer products assigns and removes pending items, refuses inactive and saved ones, and saves', async t => {
    const page = await open(t, '#/ops/associations');
    t.assert.equal(await page.eval('location.hash'), '#/ops/associations/CUS-001');
    t.assert.equal(await disabled(page, '#pick-left-PRD-140'), true, 'an inactive product cannot be assigned');
    t.assert.equal(await disabled(page, '#pick-right-PRD-100'), true, 'this role cannot remove a saved item');
    t.assert.equal(await disabled(page, '[data-command="Assign"]'), true);
    await page.click('#pick-left-PRD-120');
    t.assert.equal(await disabled(page, '[data-command="Assign"]'), false);
    await page.click('[data-command="Assign"]');
    t.assert.ok((await junction(page)).right.some(s => /Risk Monitor/.test(s)));
    await page.click('#pick-right-PRD-120');
    await page.click('[data-command="Unassign"]');
    t.assert.ok(!(await junction(page)).right.some(s => /Risk Monitor/.test(s)), 'a pending item can be removed');
    await page.click('[data-command="AssignAll"]');
    t.assert.ok((await junction(page)).right.some(s => /Risk Monitor/.test(s)));
    t.assert.ok(!(await junction(page)).right.some(s => /Archive Connect/.test(s)), 'Assign all skips the inactive product');
    await page.click('[data-command="UnassignAll"]');
    t.assert.ok(!(await junction(page)).right.some(s => /Risk Monitor/.test(s)));
    t.assert.equal((await junction(page)).right.length, 3, 'saved items stay');
    await page.click('#pick-left-PRD-120');
    await page.click('[data-command="Assign"]');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.match(await lastToast(page), /Associations saved/);
    t.assert.equal(await disabled(page, '#pick-right-PRD-120'), true, 'now saved');
  });

  test('Workspace screens: Customer products filters a list by typing and asks before changing owner with unsaved items', async t => {
    const page = await open(t, '#/ops/associations');
    await page.click('#pick-right-filter');
    await page.typeKeys('oper');
    t.assert.equal(await value(page, '#pick-right-filter'), 'oper');
    t.assert.equal(await page.eval('document.activeElement.id'), 'pick-right-filter');
    t.assert.deepEqual((await junction(page)).right.map(s => s.split(' ')[0]), ['Operations']);
    await page.click('#pick-left-PRD-120');
    await page.click('[data-command="Assign"]');
    await page.choose('#junctionOwner', 'CUS-002');
    t.assert.match(await dialogText(page), /unsaved changes/);
    await dialogButton(page, 'cancel');
    t.assert.equal(await value(page, '#junctionOwner'), 'CUS-001');
    await page.choose('#junctionOwner', 'CUS-002');
    await dialogButton(page, 'discard');
    await page.waitFor(`location.hash === '#/ops/associations/CUS-002'`);
    t.assert.equal(await value(page, '#junctionOwner'), 'CUS-002');
  });

  test('Workspace screens: Customer products reports service validation and resolves an unknown outcome', async t => {
    const page = await open(t, '#/ops/associations/CUS-004');
    await page.click('#pick-left-PRD-110');
    await page.click('[data-command="Assign"]');
    await arm(page, 'validation');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.ok((await junction(page)).right.some(s => /Insight Analytics/.test(s)), 'the draft stays after a rejection');
    t.assert.notEqual(await status(page), 'Change committed');
    await arm(page, 'unknown', 'committed');
    await page.click('#screenToolbar [data-command="Save"]');
    t.assert.equal(await disabled(page, '#screenToolbar [data-command="Save"]'), true, 'Save waits for the outcome');
    t.assert.ok(await page.eval(`[...document.querySelectorAll('[id^="pick-left-PRD"]:not([id$="-note"])')].every(i => i.disabled)`), 'nothing more can be assigned');
    t.assert.match(await banners(page), /We could not confirm whether your changes were saved/);
    await checkStatusTwice(page);
    t.assert.match((await toasts(page)).join(' '), /Confirmed: your changes were saved/);
    await page.click('#screenToolbar [data-command="Refresh"]');
    t.assert.ok((await junction(page)).right.some(s => /Insight Analytics/.test(s)), 'the association is stored');
  });

  // ---- Sales performance (chart) ----------------------------------------------------------------
  test('Workspace screens: Sales performance draws the chart, tiles and data table, and the period filter updates all three', async t => {
    const page = await open(t, '#/ops/sales');
    t.assert.equal(await page.eval(`document.querySelectorAll('svg rect.bar').length`), 18);
    t.assert.equal(await page.eval(`document.querySelectorAll('#screenHost table tbody tr').length`), 9);
    t.assert.match(await page.visibleText('#screenHost .stats'), /Actual\n£3,129,000\n9 periods[\s\S]*Attainment\n102%/);
    t.assert.equal(await page.text('#chartSummary'), 'Actual of £3,129,000 against target of £3,060,000 over 9 periods: £69,000 ahead of target.');
    await page.choose('#crit-period', '3');
    t.assert.equal(await page.eval(`document.querySelectorAll('svg rect.bar').length`), 6);
    t.assert.equal(await page.eval(`document.querySelectorAll('#screenHost table tbody tr').length`), 3);
    t.assert.match(await page.visibleText('#screenHost .stats'), /Actual\n£1,077,000\n3 periods/);
    await page.click('#screenToolbar [data-command="Refresh"]');
    t.assert.equal(await value(page, '#crit-period'), '3', 'Refresh keeps the period');
  });

  // ---- Risk register (grid, Risk & Controls) ----------------------------------------------------
  test('Workspace screens: Risk register edits with length and required checks and adds a risk with the next key', async t => {
    const page = await open(t, '#/risk/risks');
    t.assert.deepEqual(await rowIds(page), ['RSK-021', 'RSK-019', 'RSK-017', 'RSK-014']);
    t.assert.equal(await page.exists('#screenToolbar [data-command="Delete"]'), false, 'the role has no delete');
    await editOrder(page, 'RSK-021');
    await setValue(page, '#row-title', 'x'.repeat(130));
    await retype(page, '#row-nextReview', '');
    await setValue(page, '#row-nextReview', '');
    await dialogButton(page, 'save');
    const problems = await page.visibleText('#dialogLayer .summary');
    t.assert.match(problems, /Risk title must be 120 characters or fewer\./);
    t.assert.match(problems, /Next review is required\./);
    await setValue(page, '#row-title', 'Manual pricing override (edited)');
    await setValue(page, '#row-nextReview', '2026-12-20');
    await dialogButton(page, 'save');
    t.assert.match(await rowText(page, 'RSK-021'), /Manual pricing override \(edited\)/);
    await page.click('#screenToolbar [data-command="New"]');
    await setValue(page, '#row-title', 'New risk');
    await setValue(page, '#row-category', await page.eval(`[...document.querySelectorAll('#row-category option')].map(o => o.value).filter(Boolean)[0]`));
    await setValue(page, '#row-rating', 'Low');
    await retype(page, '#row-owner', 'Risk Owner');
    await setValue(page, '#row-nextReview', '2027-01-05');
    await setValue(page, '#row-status', 'active');
    await dialogButton(page, 'save');
    t.assert.ok((await rowIds(page)).includes('RSK-022'));
  });

  test('Workspace screens: Risk register filters by rating, status, review date and typed text', async t => {
    const page = await open(t, '#/risk/risks');
    await page.click('#screenToolbar [data-command="Filter"]');
    await page.click('#crit-filterText');
    await page.typeKeys('ma');
    t.assert.equal(await value(page, '#crit-filterText'), 'ma');
    t.assert.equal(await page.eval('document.activeElement.id'), 'crit-filterText');
    const typed = await rowIds(page);
    t.assert.ok(typed.length >= 1 && typed.length < 4, 'the text narrows the list');
    await page.click('[data-command="ClearCriteria"]');
    for (const [id, choice] of [['#crit-filterRating', 'High'], ['#crit-filterStatus', 'monitoring']]) {
      await page.choose(id, choice);
      const ids = await rowIds(page);
      const texts = await Promise.all(ids.map(r => rowText(page, r)));
      t.assert.ok(texts.every(s => new RegExp(choice, 'i').test(s)), `${choice}: ${texts.join(' / ')}`);
      await page.click('[data-command="ClearCriteria"]');
    }
    await setValue(page, '#crit-reviewBy', '2026-09-20');
    t.assert.ok((await rowIds(page)).length < 4, 'the review date narrows the list');
  });
};
