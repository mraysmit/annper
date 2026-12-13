'use strict';
// annper Studio, driven through its user interface: every section, authoring each kind of item with its validation,
// undo and redo, validation, impact and comparison, audit, the publication lifecycle with separation of duties,
// Studio users and roles, and creating and deleting applications.

// ---- helpers ----------------------------------------------------------------------------------------------
const go = (page, id) => page.click(`#sideNav button[data-action="go"][data-id="${id}"]`);
const signIn = (page, name) => page.choose('#actorSelect', name);
const toasts = page => page.eval(`[...document.querySelectorAll('#toasts .toast')].map(t => (t.querySelector('span') || t).innerText.trim())`);
const lastToast = async page => (await toasts(page)).at(-1) || '';
// Feedback toasts can sit over a dialog's buttons; they are cleared before acting so a click reaches its target.
const clearToasts = page => page.eval(`document.querySelectorAll('#toasts .toast').forEach(t => t.remove())`);
const modalOpen = page => page.eval(`document.getElementById('modalBackdrop').classList.contains('open')`);
const modalText = async page => (await page.visibleText('#modalBackdrop')) || '';
const host = page => page.visibleText('#moduleHost');
const pageTitle = page => page.visibleText('#pageTitle');
const chip = page => page.visibleText('#changeChip');
const modalButton = async (page, label) => { await clearToasts(page); await page.clickText(label, { scope: '#modalBackdrop button' }); };
const escape = page => page.key('Escape');
// Replaces a field's text as typed input. The driver's per-key typing sends punctuation with the virtual key code
// of an editing key (a dot arrives as Delete), so text is inserted the way an input method inserts it.
async function type(page, selector, text) {
  await page.click(selector);
  await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (e.select) e.select(); })()`);
  if (text === '') await page.key('Backspace'); else await page.send('Input.insertText', { text });
  await page.settle();
}
// Types into a field and leaves it, which commits the change.
async function commit(page, selector, text) { await type(page, selector, text); await page.key('Tab'); }
async function setField(page, id, value) {
  const tag = await page.eval(`document.getElementById(${JSON.stringify(id)})?.tagName`);
  if (!tag) throw new Error('No field #' + id);
  if (tag === 'SELECT') await page.choose('#' + id, value); else if (value === '') await page.eval(`document.getElementById(${JSON.stringify(id)}).value = ''`); else await type(page, '#' + id, value);
}
// Opens a dialog, fills it and presses its submit button; reports the last toast and whether the dialog stayed open.
async function dialog(page, opener, values, submit) {
  await clearToasts(page); await page.click(opener);
  for (const [id, value] of Object.entries(values)) await setField(page, id, value);
  await modalButton(page, submit);
  return { toast: await lastToast(page), open: await modalOpen(page) };
}
async function closeDialog(page) { if (await modalOpen(page)) await escape(page); }
async function validate(page) {
  await clearToasts(page); await page.click('#validateButton', { settle: false });
  await page.waitFor(`[...document.querySelectorAll('#toasts .toast')].some(t => /Candidate passed validation|Errors block publication/.test(t.innerText))`, { message: 'validation did not finish' });
  await page.settle();
}
const captionField = '[data-path="screens.orders"][data-prop="caption"]';
async function editCaption(page, text) { await go(page, 'screens'); await commit(page, captionField, text); }
async function approve(page, who, role, reason = role + ' review complete') {
  await signIn(page, who); await go(page, 'versions');
  await type(page, `#approvalReason-${role}`, reason);
  await clearToasts(page); await page.click(`[data-action=approve][data-role=${role}]`);
  return lastToast(page);
}
// Validates an edited draft, accepts its warning and records all three approvals.
async function approvedCandidate(page, caption = 'Order register (approved)') {
  await editCaption(page, caption);
  await validate(page);
  await go(page, 'versions');
  await page.click('[data-change=acceptWarning]');
  for (const [who, role] of [['Priya Raman', 'Product'], ['Alex Morgan', 'Security'], ['Dana Whitlock', 'Test']]) await approve(page, who, role);
  await signIn(page, 'Jordan Lee'); await go(page, 'versions');
}
async function publishNow(page, reason) {
  await type(page, '#publishNote', reason);
  await clearToasts(page); await page.click('[data-action=publish]');
  await page.click('#confirmPublish');
  await modalButton(page, 'Publish');
}
const timeline = page => page.visibleText('.timeline');
const versionOptions = page => page.eval(`[...document.querySelectorAll('#versionSelect option')].map(o => o.text)`);
const auditRows = page => page.eval(`[...document.querySelectorAll('#moduleHost tbody tr')].filter(r => !r.classList.contains('hidden')).map(r => [...r.cells].map(c => c.innerText.trim()))`);
const disabled = (page, selector) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return e ? e.disabled : null; })()`);
const deleteButton = path => `[data-action=deleteEntity][data-path="${path}"]`;
// Presses an item's Delete and reports whether Studio blocked it, deleted it, or offered nothing.
async function deleteItem(page, path) {
  await clearToasts(page);
  if (await disabled(page, deleteButton(path)) !== false) return 'unavailable';
  await page.click(deleteButton(path));
  const text = await modalText(page);
  if (/Cannot delete/.test(text)) { await escape(page); return 'blocked'; }
  await modalButton(page, 'Delete');
  return 'deleted';
}
// Grants a Studio role through the two-person process: one platform administrator proposes, another approves.
async function grantStudioRole(page, adminId, role, proposer = 'Sam Okafor', approver = 'Elena Ruiz') {
  await signIn(page, proposer); await go(page, 'studiousers');
  await page.click(`[data-action=select][data-kind=admin][data-id="${adminId}"]`);
  await page.click(`[data-action=adminPropose][data-admin-id="${adminId}"]`);
  await page.choose('#grantRole', role); await type(page, '#grantReason', 'Second review role');
  await modalButton(page, 'Propose grant');
  await signIn(page, approver); await go(page, 'studiousers');
  await page.click(`[data-action=adminDecide][data-admin-id="${adminId}"][data-approve="1"]`);
  await type(page, '#decisionReason', 'Approved'); await modalButton(page, 'Approve grant');
}
// A datetime-local value in the page's time zone, the given minutes after the fixed clock.
const localTime = page => minutes => page.eval(`(() => { const d = new Date(Date.now() + ${minutes} * 60000), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); })()`);
async function schedule(page, minutes) {
  const when = await localTime(page)(minutes);
  await page.eval(`(() => { const e = document.getElementById('scheduleAt'); e.value = ${JSON.stringify(when)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await clearToasts(page); await page.click('[data-action=schedule]');
  return lastToast(page);
}

module.exports = test => {
  // ---- structure -----------------------------------------------------------------------------------------
  test('Studio: every section opens from the side navigation, for both applications', async t => {
    const page = await t.studio();
    for (const app of ['ops', 'risk']) {
      if (app === 'risk') await page.choose('#applicationSelect', 'risk');
      const sections = await page.eval(`[...document.querySelectorAll('#sideNav button[data-action="go"]')].map(b => [b.dataset.id, b.innerText.split('\\n').map(s => s.trim()).filter(Boolean).find(s => s.length > 1)])`);
      t.assert.equal(sections.length, 18);
      for (const [id, label] of sections) {
        await go(page, id);
        t.assert.equal(await pageTitle(page), label, `${app}/${id} title`);
        t.assert.equal(await page.eval(`document.querySelector('#sideNav button[data-id="${id}"]').getAttribute('aria-current')`), 'page');
        t.assert.ok((await host(page)).length > 40, `${app}/${id} has content`);
      }
    }
  });

  test('Studio: each application keeps its own draft; the version selector opens read-only published versions', async t => {
    const page = await t.studio();
    await editCaption(page, 'Ops edit');
    t.assert.match(await chip(page), /1 change/);
    await page.choose('#applicationSelect', 'risk');
    t.assert.match(await chip(page), /0 changes/);
    t.assert.ok((await versionOptions(page)).some(v => /2026\.08\.3/.test(v)), 'Risk & Controls lists its own versions');
    await page.choose('#applicationSelect', 'ops');
    await go(page, 'screens');
    t.assert.equal(await page.eval(`document.querySelector('${captionField}').value`), 'Ops edit');
    const options = await versionOptions(page);
    t.assert.ok(options.some(v => /Draft 2026\.09\.2/.test(v)) && options.some(v => /Published 2026\.09\.1/.test(v)) && options.some(v => /Superseded 2026\.08\.4/.test(v)));
    await page.choose('#versionSelect', 'ver-2026-09-1');
    await go(page, 'screens');
    t.assert.equal(await disabled(page, captionField), true, 'a published version cannot be edited');
    t.assert.equal(await page.eval(`document.querySelector('${captionField}').value`), 'Order register');
    t.assert.equal(await disabled(page, '#validateButton'), true);
    t.assert.equal(await disabled(page, '#publishButton'), true);
    await page.choose('#versionSelect', 'draft');
    await go(page, 'screens');
    t.assert.equal(await page.eval(`document.querySelector('${captionField}').value`), 'Ops edit', 'the draft is kept while another version is viewed');
  });

  // ---- authoring -----------------------------------------------------------------------------------------
  test('Studio: navigation groups and items are added, validated, moved, previewed and deleted', async t => {
    const page = await t.studio();
    await go(page, 'navigation');
    for (const [values, why] of [[{ newId: '', newLabel: 'X' }, 'an empty ID'], [{ newId: '1bad id', newLabel: 'X' }, 'an invalid ID'], [{ newId: 'daily', newLabel: 'X' }, 'a duplicate ID']]) {
      const result = await dialog(page, '[data-action=addNavGroup]', values, 'Add group');
      t.assert.equal(result.open, true, `a group with ${why} is refused`);
      await closeDialog(page);
    }
    t.assert.equal((await dialog(page, '[data-action=addNavGroup]', { newId: 'admin', newLabel: 'Admin' }, 'Add group')).open, false);
    t.assert.equal((await dialog(page, '[data-action=addNavItem]', { newId: 'nav-x', newGroup: 'admin', newLabel: 'Orders again', newScreen: 'orders' }, 'Add item')).open, false);
    t.assert.match(await host(page), /Orders again/);
    t.assert.match(await chip(page), /2 changes/);
    const order = () => page.eval(`[...document.querySelectorAll('#moduleHost [data-action=select][data-kind=nav]')].map(b => b.innerText.trim())`);
    const before = await order();
    await page.click('[data-action=moveNav][data-delta="1"]');
    const after = await order();
    t.assert.notDeepEqual(after, before, 'moving an item changes the order');
    t.assert.deepEqual([...after].sort(), [...before].sort());
    await clearToasts(page); await page.click('[data-action=previewNav]');
    t.assert.match(await modalText(page), /Orders again/);
    await closeDialog(page);
    await page.clickText('Orders again', { scope: '#moduleHost [data-action=select]' });
    await clearToasts(page); await page.click('[data-action=deleteNav]');
    await modalButton(page, 'Delete');
    t.assert.doesNotMatch(await host(page), /Orders again/);
  });

  test('Studio: screens and fields are created, duplicated and validated; a referenced screen cannot be deleted', async t => {
    const page = await t.studio();
    await go(page, 'screens');
    const count = () => page.eval(`document.querySelector('#sideNav button[data-id="screens"]').innerText.match(/\\d+/)?.[0]`);
    t.assert.equal(await count(), '7');
    t.assert.equal((await dialog(page, '[data-action=addScreen]', { newId: 'orders', newCaption: 'Dup' }, 'Create screen')).open, true, 'a duplicate screen ID is refused');
    await closeDialog(page);
    t.assert.equal((await dialog(page, '[data-action=addScreen]', { newId: 'exceptions', newCaption: 'Exceptions', newType: 'grid', newSource: 'orders' }, 'Create screen')).open, false);
    t.assert.equal(await count(), '8');
    t.assert.equal((await dialog(page, '[data-action=addField]', { newId: 'id', newCaption: 'X' }, 'Add field')).open, true, 'a duplicate field ID is refused');
    await closeDialog(page);
    t.assert.equal((await dialog(page, '[data-action=addField]', { newId: 'ref', newCaption: 'Reference', newBinding: 'customer', newType: 'text' }, 'Add field')).open, false);
    t.assert.match(await host(page), /Reference/);
    await clearToasts(page); await page.click('[data-action=duplicateScreen]');
    t.assert.equal(await count(), '9');
    await page.click('[data-action=select][data-kind=screen][data-id=orders]');
    await clearToasts(page); await page.clickText('Delete screen', { partial: true, scope: '#moduleHost button' });
    t.assert.match(await modalText(page), /Cannot delete/);
    await closeDialog(page);
    t.assert.equal(await count(), '9', 'the referenced screen is still there');
    await page.choose('[data-change=previewRole]', 'operations-reader');
    const asReader = await host(page);
    await page.choose('[data-change=previewRole]', 'operations-editor');
    t.assert.notEqual(asReader, await host(page), 'the preview follows the chosen role');
  });

  test('Studio: a command is added to a screen and an invalid shortcut is reported by validation', async t => {
    const page = await t.studio();
    await go(page, 'screens');
    await page.click('[data-action=select][data-kind=screen][data-id=customers]');
    await page.clickText('Command', { scope: '[role=tab]', partial: true });
    const options = await page.eval(`[...document.getElementById('newCommandKey').options].map(o => o.value)`);
    t.assert.ok(options.length > 0, 'commands not yet on the screen are offered');
    await page.choose('#newCommandKey', options[0]);
    await clearToasts(page); await page.click('[data-action=addCommand]');
    t.assert.ok(!(await page.eval(`[...document.getElementById('newCommandKey')?.options || []].map(o => o.value)`)).includes(options[0]), 'an added command is no longer offered');
    await commit(page, '#moduleHost input[data-path*="commands"][data-prop=shortcut]', 'not a shortcut!!');
    await validate(page);
    t.assert.equal(await lastToast(page), 'Errors block publication');
    t.assert.match(await host(page), /shortcut/i);
  });

  test('Studio: DataClasses are created and previewed; duplicate IDs and referenced deletes are refused', async t => {
    const page = await t.studio();
    await go(page, 'dataclasses');
    t.assert.equal((await dialog(page, '[data-action=addDataClass]', { newId: 'orders', newName: 'x' }, 'Create DataClass')).open, true);
    await closeDialog(page);
    t.assert.equal((await dialog(page, '[data-action=addDataClass]', { newId: 'exc', newName: 'Exceptions', newKind: 'query', newConnection: 'ops-db' }, 'Create DataClass')).open, false);
    t.assert.match(await host(page), /Exceptions/);
    await page.click('[data-action=select][data-kind=dataClass][data-id=orders]');
    t.assert.equal(await deleteItem(page, 'dataClasses.orders'), 'blocked');
    await clearToasts(page); await page.click('[data-action=previewData]');
    t.assert.match(await modalText(page), /ORD-10/);
    await closeDialog(page);
    await page.click('[data-action=select][data-kind=dataClass][data-id=exc]');
    t.assert.equal(await deleteItem(page, 'dataClasses.exc'), 'deleted');
    t.assert.doesNotMatch(await host(page), /Exceptions/);
  });

  test('Studio: only a database owner registers connections; a credential-like secret is refused', async t => {
    const page = await t.studio();
    await go(page, 'connections');
    t.assert.equal(await disabled(page, '[data-action=addConnection]'), true, 'a configurator cannot register a connection');
    await signIn(page, 'Chris Doyle'); await go(page, 'connections');
    t.assert.equal((await dialog(page, '[data-action=addConnection]', { newId: 'fin-db', newName: 'Finance', newSecret: 'Password=hunter2' }, 'Register')).open, true, 'an inline credential is refused');
    await closeDialog(page);
    t.assert.equal((await dialog(page, '[data-action=addConnection]', { newId: 'fin-db', newName: 'Finance', newSecret: 'secret://annper/connections/fin-db' }, 'Register')).open, false);
    t.assert.match(await host(page), /Finance/);
    await page.click('[data-action=select][data-kind=connection][data-id=ops-db]');
    t.assert.equal(await deleteItem(page, 'connections.ops-db'), 'blocked');
    await page.click('[data-action=select][data-kind=connection][data-id=fin-db]');
    t.assert.equal(await deleteItem(page, 'connections.fin-db'), 'deleted');
    await go(page, 'screens');
    t.assert.equal(await disabled(page, captionField), true, 'a database owner cannot edit screens');
  });

  test('Studio: value lists and their values are authored; a duplicate stored value fails validation', async t => {
    const page = await t.studio();
    await go(page, 'values');
    t.assert.equal((await dialog(page, '[data-action=addList]', { newId: 'prio', newName: 'Priority', newMode: 'static' }, 'Create list')).open, false);
    await page.click('[data-action=rowAdd]');
    await page.click('[data-action=rowAdd]');
    const values = () => page.eval(`[...document.querySelectorAll('#moduleHost input[data-path^="valueLists.prio.values"][data-prop=value]')].map(i => i.value)`);
    const added = await values();
    t.assert.equal(added.length, 2);
    await commit(page, '#moduleHost input[data-path="valueLists.prio.values.#1"][data-prop=value]', added[0]);
    await validate(page);
    t.assert.equal(await lastToast(page), 'Errors block publication');
    t.assert.match(await host(page), /prio/);
    await go(page, 'values');
    await page.click('[data-action=select][data-kind=list][data-id=regions]');
    t.assert.equal(await deleteItem(page, 'valueLists.regions'), 'blocked');
    await page.click('[data-action=select][data-kind=list][data-id=prio]');
    t.assert.equal(await deleteItem(page, 'valueLists.prio'), 'deleted');
  });

  test('Studio: reports are created, previewed and deleted; a referenced report cannot be deleted', async t => {
    const page = await t.studio();
    await go(page, 'reports');
    t.assert.equal((await dialog(page, '[data-action=addReport]', { newId: 'exc-rep', newName: 'Exceptions report', newSource: 'orders', newType: 'tabular' }, 'Create report')).open, false);
    await clearToasts(page); await page.click('[data-action=previewReport]');
    t.assert.ok((await modalText(page)).length > 20);
    await closeDialog(page);
    await page.click('[data-action=select][data-kind=report][data-id=order-export]');
    t.assert.equal(await deleteItem(page, 'reports.order-export'), 'blocked');
    await page.click('[data-action=select][data-kind=report][data-id=exc-rep]');
    t.assert.equal(await deleteItem(page, 'reports.exc-rep'), 'deleted');
    t.assert.doesNotMatch(await host(page), /Exceptions report/);
  });

  test('Studio: a security administrator authors application roles and their permissions', async t => {
    const page = await t.studio();
    await go(page, 'approles');
    t.assert.equal(await disabled(page, '[data-action=addRole]'), true, 'a configurator cannot add roles');
    await signIn(page, 'Alex Morgan'); await go(page, 'approles');
    t.assert.equal((await dialog(page, '[data-action=addRole]', { newId: 'operations-reader', newName: 'x' }, 'Create application role')).open, true, 'a duplicate role ID is refused');
    await closeDialog(page);
    t.assert.equal((await dialog(page, '[data-action=addRole]', { newId: 'auditor', newName: 'Auditor' }, 'Create application role')).open, false);
    t.assert.match(await host(page), /Auditor/);
    const box = '#moduleHost input[type=checkbox][data-change=flag]';
    const was = await page.eval(`document.querySelector('${box}').checked`);
    await page.click(box);
    t.assert.equal(await page.eval(`document.querySelector('${box}').checked`), !was);
    t.assert.match(await chip(page), /2 changes/);
  });

  test('Studio: application users are validated, added, overridden, explained and removed', async t => {
    const page = await t.studio();
    await signIn(page, 'Alex Morgan'); await go(page, 'appusers');
    const count = () => page.eval(`document.querySelector('#sideNav button[data-id="appusers"]').innerText.match(/\\d+/)?.[0]`);
    t.assert.equal(await count(), '6');
    for (const values of [{ newSubject: 'Bad Subject', newName: 'X', newEmail: 'x@example.test' }, { newSubject: 'alex.smith', newName: 'X', newEmail: 'x@example.test' }, { newSubject: 'new.person', newName: 'New Person', newEmail: 'nope' }]) {
      t.assert.equal((await dialog(page, '[data-action=addUser]', values, 'Add application user')).open, true, 'refused: ' + JSON.stringify(values));
      await closeDialog(page);
    }
    t.assert.equal((await dialog(page, '[data-action=addUser]', { newSubject: 'new.person', newName: 'New Person', newEmail: 'new.person@example.test' }, 'Add application user')).open, false);
    t.assert.equal(await count(), '7');
    t.assert.match(await host(page), /New Person/);
    await clearToasts(page); await page.click('[data-action=userAccess]');
    t.assert.match(await modalText(page), /screen|Screen/);
    await closeDialog(page);
    await clearToasts(page); await page.click('[data-action=userOverride]');
    t.assert.match(await modalText(page), /Override for/);
    await closeDialog(page);
    t.assert.equal(await deleteItem(page, 'users.new%2Eperson'), 'deleted');
    t.assert.equal(await count(), '6');
  });

  // ---- working with the draft ----------------------------------------------------------------------------
  test('Studio: undo and redo step through draft changes', async t => {
    const page = await t.studio();
    t.assert.equal(await disabled(page, '#undoButton'), true, 'nothing to undo yet');
    await editCaption(page, 'Order register X');
    t.assert.match(await chip(page), /1 change/);
    await clearToasts(page); await page.click('#undoButton');
    t.assert.match(await chip(page), /0 changes/);
    await go(page, 'screens');
    t.assert.equal(await page.eval(`document.querySelector('${captionField}').value`), 'Order register');
    await clearToasts(page); await page.click('#redoButton');
    await go(page, 'screens');
    t.assert.equal(await page.eval(`document.querySelector('${captionField}').value`), 'Order register X');
    t.assert.match(await chip(page), /1 change/);
    await go(page, 'audit');
    const actions = (await auditRows(page)).map(r => r.join(' '));
    t.assert.ok(actions.some(r => r.includes('Undid configuration change')) && actions.some(r => r.includes('Reapplied configuration change')), 'undo and redo are audited');
  });

  test('Studio: the JSON view, Preview and About reflect the open draft', async t => {
    const page = await t.studio();
    await editCaption(page, 'Order register JSON');
    await clearToasts(page); await page.click('#jsonButton');
    t.assert.match(await modalText(page), /Order register JSON/);
    await closeDialog(page);
    t.assert.equal(await modalOpen(page), false, 'Escape closes the dialog');
    await clearToasts(page); await page.click('#previewButton');
    t.assert.ok(await modalOpen(page));
    t.assert.match(await modalText(page), /Order register JSON|Operations Hub/);
    await closeDialog(page);
    await clearToasts(page); await page.click('#aboutButton');
    t.assert.match(await modalText(page), /About this prototype[^]*signed in as Jordan Lee/);
    await closeDialog(page);
  });

  test('Studio: validation results drive the navigation count and open the item they concern', async t => {
    const page = await t.studio();
    await editCaption(page, 'Order register V');
    await validate(page);
    t.assert.equal(await pageTitle(page), 'Validation');
    t.assert.equal(await lastToast(page), 'Candidate passed validation');
    t.assert.match(await host(page), /USER_CANNOT_START/);
    await clearToasts(page); await page.clickText('Open', { scope: '#moduleHost button' });
    t.assert.notEqual(await pageTitle(page), 'Validation', 'Open goes to the item');
    await go(page, 'values');
    await dialog(page, '[data-action=addList]', { newId: 'prio', newName: 'Priority', newMode: 'static' }, 'Create list');
    await page.click('[data-action=rowAdd]'); await page.click('[data-action=rowAdd]');
    const first = await page.eval(`document.querySelector('#moduleHost input[data-path="valueLists.prio.values.#0"][data-prop=value]').value`);
    await commit(page, '#moduleHost input[data-path="valueLists.prio.values.#1"][data-prop=value]', first);
    await validate(page);
    t.assert.equal(await lastToast(page), 'Errors block publication');
    t.assert.notEqual(await page.eval(`document.querySelector('#sideNav button[data-id="validation"]').innerText.match(/\\d+/)?.[0] || '0'`), '0', 'the side navigation counts the errors');
  });

  test('Studio: impact analysis, the overview and version comparison reflect an edit', async t => {
    const page = await t.studio();
    await go(page, 'overview');
    t.assert.match(await host(page), /Draft changes\s*0/);
    await editCaption(page, 'Order register compared');
    await go(page, 'overview');
    t.assert.match(await host(page), /Draft changes\s*1/);
    await go(page, 'impact');
    t.assert.match(await host(page), /orders|Order register/);
    await go(page, 'versions');
    await page.choose('#compareBase', 'ver-2026-09-1');
    await page.choose('#compareOther', 'draft');
    t.assert.match(await host(page), /Order register compared/);
    await page.choose('#compareBase', 'draft');
    t.assert.doesNotMatch(await host(page), /property differences[^]*Order register compared/, 'a version compared with itself has no caption difference');
  });

  test('Studio: the audit history records edits and refusals and can be filtered', async t => {
    const page = await t.studio();
    await editCaption(page, 'Order register audited');
    await validate(page);
    t.assert.match(await approve(page, 'Priya Raman', 'Product', ''), /Accept or resolve every warning|approval reason is required/);
    await go(page, 'audit');
    const rows = (await auditRows(page)).map(r => r.join(' | '));
    t.assert.ok(rows.some(r => /Jordan Lee/.test(r) && /screens\.orders/.test(r)), 'the edit is recorded against its author');
    t.assert.ok(rows.some(r => /Priya Raman/.test(r) && /Refused approval/.test(r) && /Denied/.test(r)), 'the refusal is recorded');
    const all = rows.length;
    await type(page, '#moduleHost [data-filter]', 'Refused');
    const shown = (await auditRows(page)).map(r => r.join(' | '));
    t.assert.ok(shown.length >= 1 && shown.length < all && shown.every(r => /Refused/.test(r)), 'the filter keeps only matching rows');
  });

  // ---- publication lifecycle -----------------------------------------------------------------------------
  test('Studio: every publication gate holds, then the approved candidate is published', async t => {
    const page = await t.studio();
    await editCaption(page, 'Order register published');
    await clearToasts(page); await page.click('#publishButton');
    t.assert.equal(await pageTitle(page), 'Validation', 'publishing an unvalidated draft goes to validation');
    await validate(page);
    await go(page, 'versions');
    t.assert.equal(await disabled(page, '[data-action=approve][data-role=Product]'), true, 'the author cannot approve');
    t.assert.match(await approve(page, 'Priya Raman', 'Product'), /Accept or resolve every warning/);
    await signIn(page, 'Jordan Lee'); await go(page, 'versions');
    await page.click('[data-change=acceptWarning]');
    t.assert.equal(await page.eval(`document.querySelector('[data-change=acceptWarning]').checked`), true);
    t.assert.match(await approve(page, 'Priya Raman', 'Product', ''), /approval reason is required/);
    t.assert.match(await approve(page, 'Priya Raman', 'Product'), /Product approval recorded/);
    t.assert.equal(await disabled(page, '[data-action=approve][data-role=Security]'), true, 'a review role she does not hold is not offered');
    t.assert.equal(await disabled(page, '[data-action=publish]'), true, 'an approver cannot publish');
    t.assert.equal(await disabled(page, '#publishButton'), true);
    await approve(page, 'Alex Morgan', 'Security'); await approve(page, 'Dana Whitlock', 'Test');
    await signIn(page, 'Jordan Lee'); await go(page, 'versions');
    t.assert.match(await host(page), /Independent approvals 3 of 3/);
    await clearToasts(page); await page.click('[data-action=publish]');
    t.assert.match(await lastToast(page), /publication reason is required/);
    await type(page, '#publishNote', 'Caption change');
    await clearToasts(page); await page.click('[data-action=publish]');
    t.assert.ok(await modalOpen(page), 'publishing asks for confirmation');
    await modalButton(page, 'Publish');
    t.assert.ok(await modalOpen(page), 'not without ticking the confirmation');
    await page.click('#confirmPublish'); await modalButton(page, 'Publish');
    t.assert.equal(await modalOpen(page), false);
    const options = await versionOptions(page);
    t.assert.ok(options.some(v => /Published 2026\.09\.2/.test(v)) && options.some(v => /Superseded 2026\.09\.1/.test(v)) && options.some(v => /Draft 2026\.09\.3/.test(v)), options.join(', '));
    t.assert.match(await timeline(page), /2026\.09\.2/);
    await go(page, 'audit');
    t.assert.ok((await auditRows(page)).some(r => r.join(' ').includes('Published version') && r.join(' ').includes('Caption change')));
  });

  test('Studio: the author and a contributor cannot approve their own candidate', async t => {
    const page = await t.studio();
    await signIn(page, 'Alex Morgan'); await go(page, 'appusers');
    await page.choose('#moduleHost [data-path^="users"][data-prop="region"]', 'UK');
    await signIn(page, 'Jordan Lee');
    await validate(page);
    await go(page, 'versions');
    await page.click('[data-change=acceptWarning]');
    t.assert.match(await approve(page, 'Alex Morgan', 'Security'), /author or a contributor cannot approve/);
    t.assert.match(await approve(page, 'Nadia Hassan', 'Security'), /Security approval recorded/);
  });

  test('Studio: one person cannot give a second approval, even holding both review roles (13 December fix)', async t => {
    const page = await t.studio();
    await grantStudioRole(page, 'adm-02', 'approver-security');
    t.assert.match(await page.eval(`[...document.querySelectorAll('#actorSelect option')].find(o => o.value === 'Priya Raman').text`), /approver-security/);
    await signIn(page, 'Jordan Lee');
    await editCaption(page, 'Order register two approvers');
    await validate(page);
    await go(page, 'versions');
    await page.click('[data-change=acceptWarning]');
    t.assert.match(await approve(page, 'Priya Raman', 'Product'), /Product approval recorded/);
    t.assert.equal(await disabled(page, '[data-action=approve][data-role=Security]'), true, 'her second approval button is disabled');
    t.assert.match(await host(page), /Priya Raman has already given the Product approval and cannot give a second\./);
    await approve(page, 'Dana Whitlock', 'Test');
    await signIn(page, 'Jordan Lee'); await go(page, 'versions');
    await type(page, '#publishNote', 'Two approvals only');
    await clearToasts(page); await page.click('[data-action=publish]');
    t.assert.equal(await modalOpen(page), false, 'publication stays blocked');
    t.assert.match(await lastToast(page), /all three digest-bound checker approvals are required/);
    t.assert.match(await approve(page, 'Alex Morgan', 'Security'), /Security approval recorded/);
    await signIn(page, 'Jordan Lee'); await go(page, 'versions');
    t.assert.match(await host(page), /Independent approvals 3 of 3/);
  });

  test('Studio: a scheduled publication activates when it falls due; a past time is refused and an edit cancels it', async t => {
    const page = await t.studio();
    await approvedCandidate(page, 'Order register scheduled');
    await type(page, '#publishNote', 'Night release');
    t.assert.match(await schedule(page, -60), /future/);
    await schedule(page, 60);
    t.assert.match(await host(page), /Scheduled for/);
    await page.advanceClock(30 * 60000);
    await page.settle({ quietMs: 1500 });
    t.assert.match(await host(page), /Scheduled for/, 'nothing happens before it is due');
    await page.advanceClock(60 * 60000);
    await page.waitFor(`document.getElementById('toasts').innerText.includes('Scheduled publication activated')`, { message: 'the scheduled publication did not activate' });
    await page.settle();
    t.assert.ok((await versionOptions(page)).some(v => /Published 2026\.09\.2/.test(v)));
    await page.choose('#versionSelect', 'draft');
    await approvedCandidate(page, 'Order register rescheduled');
    await type(page, '#publishNote', 'Second release');
    await schedule(page, 60);
    await editCaption(page, 'Edited after scheduling');
    await go(page, 'versions');
    t.assert.doesNotMatch(await host(page), /Scheduled for/, 'an edit cancels the schedule');
    await go(page, 'audit');
    t.assert.ok((await auditRows(page)).some(r => r.join(' ').includes('Cancelled scheduled publication')));
  });

  test('Studio: a scheduled publication is published as its scheduler, whoever is signed in when it falls due (13 December fix)', async t => {
    const page = await t.studio();
    await approvedCandidate(page, 'Order register by schedule');
    await type(page, '#publishNote', 'Scheduled by Jordan');
    await schedule(page, 60);
    await signIn(page, 'Priya Raman');
    await page.advanceClock(2 * 3600000);
    await page.waitFor(`document.getElementById('toasts').innerText.includes('Scheduled publication activated')`, { message: 'the scheduled publication did not activate' });
    await page.settle();
    await go(page, 'audit');
    const published = (await auditRows(page)).find(r => r.join(' ').includes('Published version'));
    t.assert.ok(published, 'the publication is audited');
    t.assert.ok(published.includes('Jordan Lee') && !published.includes('Priya Raman'), 'the audit names the scheduler: ' + published.join(' | '));
    await go(page, 'versions');
    t.assert.match(await host(page), /Draft 2026\.09\.3[^\n]*\nAuthor Jordan Lee/, 'the next draft belongs to the scheduler');
    await page.choose('#versionSelect', 'ver-2026-09-2');
    t.assert.match(await host(page), /Published by\s*Jordan Lee/);
  });

  test('Studio: rollback, retirement and cloning follow their rules and keep the draft', async t => {
    const page = await t.studio();
    await editCaption(page, 'Draft edit kept');
    await signIn(page, 'Priya Raman'); await go(page, 'versions');
    await clearToasts(page); await page.click('[data-action=rollback][data-id="ver-2026-08-4"]');
    t.assert.equal(await modalOpen(page), false, 'an approver cannot roll back');
    t.assert.match(await lastToast(page), /needs the configurator role/);
    await signIn(page, 'Jordan Lee'); await go(page, 'versions');
    await clearToasts(page); await page.click('[data-action=rollback][data-id="ver-2026-08-4"]');
    t.assert.match(await modalText(page), /Rollback/);
    await page.click('#rollbackConfirm'); await modalButton(page, 'Rollback');
    t.assert.ok(await modalOpen(page), 'a rollback needs a reason');
    await type(page, '#rollbackReason', 'Caption bug'); await modalButton(page, 'Rollback');
    t.assert.equal(await modalOpen(page), false);
    const options = await versionOptions(page);
    t.assert.ok(options.some(v => /Withdrawn 2026\.09\.1/.test(v)) && options.some(v => /Published 2026\.08\.4/.test(v)), options.join(', '));
    await page.choose('#versionSelect', 'draft');
    await go(page, 'screens');
    t.assert.equal(await page.eval(`document.querySelector('${captionField}').value`), 'Draft edit kept', 'the draft survives a rollback');
    await go(page, 'versions');
    await clearToasts(page); await page.click('[data-action=retire][data-id="ver-2026-09-1"]');
    await page.click('#retireConfirm'); await type(page, '#retireReason', 'Nothing left to reconcile'); await modalButton(page, 'Retire');
    t.assert.ok((await versionOptions(page)).some(v => /Retired 2026\.09\.1/.test(v)));
    await clearToasts(page); await page.click('[data-action=cloneVersion][data-id="ver-2026-08-4"]');
    await modalButton(page, 'Clone draft');
    await go(page, 'screens');
    t.assert.equal(await page.eval(`document.querySelector('${captionField}').value`), 'Order register', 'the clone replaces the draft with the chosen version');
    await go(page, 'versions');
    await clearToasts(page); await page.click('[data-action=retire][data-id="ver-2026-08-4"]');
    await page.click('#retireConfirm'); await type(page, '#retireReason', 'Take out of service'); await modalButton(page, 'Retire');
    await go(page, 'overview');
    t.assert.doesNotMatch(await host(page), /Active version\s*2026/, 'no version is active once the published one is retired');
    await go(page, 'audit');
    const rows = (await auditRows(page)).map(r => r.join(' '));
    for (const action of ['Rolled back', 'Retired version']) t.assert.ok(rows.some(r => r.includes(action)), action + ' is audited');
  });

  // ---- Studio access -------------------------------------------------------------------------------------
  test('Studio: Studio roles are granted by two people; nobody administers themselves; a role holder cannot be removed', async t => {
    const page = await t.studio();
    await signIn(page, 'Sam Okafor'); await go(page, 'studiousers');
    await page.click('[data-action=select][data-kind=admin][data-id="adm-07"]');
    await page.click('[data-action=adminPropose][data-admin-id="adm-07"]');
    await page.choose('#grantRole', 'configurator'); await type(page, '#grantReason', 'Cover');
    await modalButton(page, 'Propose grant');
    // Chris Doyle already has a seeded pending proposal; the one just made is the newest.
    const grant = await page.eval(`[...document.querySelectorAll('[data-action=adminDecide][data-admin-id="adm-07"][data-approve="1"]')].map(b => b.dataset.grant).sort().at(-1)`);
    const own = `[data-action=adminDecide][data-admin-id="adm-07"][data-approve="1"][data-grant="${grant}"]`;
    await clearToasts(page); await page.click(own);
    if (await modalOpen(page)) { await type(page, '#decisionReason', 'mine'); await modalButton(page, 'Approve grant'); }
    t.assert.match(await lastToast(page), /proposed a grant cannot decide it/, 'the proposer cannot approve their own proposal');
    await closeDialog(page);
    await signIn(page, 'Elena Ruiz'); await go(page, 'studiousers');
    await page.click(own); await type(page, '#decisionReason', 'Approved'); await modalButton(page, 'Approve grant');
    t.assert.match(await page.eval(`[...document.querySelectorAll('#actorSelect option')].find(o => o.value === 'Chris Doyle').text`), /configurator/);
    await signIn(page, 'Sam Okafor'); await go(page, 'studiousers');
    await page.click('[data-action=select][data-kind=admin][data-id="adm-05"]');
    await clearToasts(page); await page.click('[data-action=adminPropose][data-admin-id="adm-05"]');
    if (await modalOpen(page)) { await page.choose('#grantRole', 'configurator'); await type(page, '#grantReason', 'me'); await modalButton(page, 'Propose grant'); }
    t.assert.match(await lastToast(page), /own/i, 'nobody changes their own Studio roles');
    await closeDialog(page);
    await page.click('[data-action=select][data-kind=admin][data-id="adm-07"]');
    await clearToasts(page); await page.click('[data-action=adminRemove][data-admin-id="adm-07"]');
    if (await modalOpen(page)) { await type(page, '#removeReason', 'Leaving'); await modalButton(page, 'Remove Studio user'); }
    t.assert.ok((await page.eval(`[...document.querySelectorAll('#actorSelect option')].map(o => o.value)`)).includes('Chris Doyle'), 'a user who holds a role is not removed');
    await closeDialog(page);
    await page.click('[data-action=adminRevoke][data-admin-id="adm-07"][data-role="configurator"]');
    await type(page, '#revokeReason', 'Cover ended'); await modalButton(page, 'Revoke Studio role');
    t.assert.doesNotMatch(await page.eval(`[...document.querySelectorAll('#actorSelect option')].find(o => o.value === 'Chris Doyle').text`), /configurator/);
    t.assert.equal((await dialog(page, '[data-action=adminRegister]', { newSubject: 'zoe.k', newName: 'Zoe K', newEmail: 'zoe@example.test' }, 'Register Studio user')).open, false);
    t.assert.ok((await page.eval(`[...document.querySelectorAll('#actorSelect option')].map(o => o.value)`)).includes('Zoe K'));
    await signIn(page, 'Zoe K'); await go(page, 'screens');
    t.assert.equal(await disabled(page, captionField), true, 'a Studio user with no role can change nothing');
  });

  test('Studio: each Studio role sees only the controls it may use', async t => {
    const page = await t.studio();
    const can = async (who, section, selector) => { await signIn(page, who); await go(page, section); return (await disabled(page, selector)) === false; };
    t.assert.equal(await can('Jordan Lee', 'screens', captionField), true);
    t.assert.equal(await can('Priya Raman', 'screens', captionField), false);
    t.assert.equal(await can('Chris Doyle', 'screens', captionField), false);
    t.assert.equal(await can('Jordan Lee', 'connections', '[data-action=addConnection]'), false);
    t.assert.equal(await can('Chris Doyle', 'connections', '[data-action=addConnection]'), true);
    t.assert.equal(await can('Jordan Lee', 'approles', '[data-action=addRole]'), false);
    t.assert.equal(await can('Alex Morgan', 'approles', '[data-action=addRole]'), true);
    t.assert.equal(await can('Jordan Lee', 'appusers', '[data-action=addUser]'), false);
    t.assert.equal(await can('Alex Morgan', 'appusers', '[data-action=addUser]'), true);
    t.assert.equal(await can('Priya Raman', 'versions', '[data-action=publish]'), false);
    await signIn(page, 'Jordan Lee'); await go(page, 'studioroles');
    const matrix = await host(page);
    for (const role of ['configurator', 'approver-product', 'approver-security', 'approver-test', 'platform-administrator', 'security-administrator', 'database-owner']) t.assert.match(matrix, new RegExp(role));
  });

  // ---- secondary controls --------------------------------------------------------------------------------
  test('Studio: rows, inspector and navigation parents are rearranged through their controls', async t => {
    const page = await t.studio();
    await go(page, 'screens');
    const pressed = () => page.eval(`document.querySelector('[data-action=toggleInspector]').getAttribute('aria-pressed')`);
    const before = await pressed();
    await page.click('[data-action=toggleInspector]');
    t.assert.notEqual(await pressed(), before, 'the inspector toggles');
    await page.click('[data-action=toggleInspector]');
    // The selected field carries the row controls; moving it changes its position, deleting it removes it.
    const selected = () => page.eval(`(() => { const b = document.querySelector('#moduleHost [data-action=rowDelete]'); return b ? b.dataset.label + '@' + b.dataset.index : null; })()`);
    t.assert.equal(await selected(), 'field customer@1');
    await page.click('#moduleHost [data-action=rowMove][data-delta="1"]');
    t.assert.equal(await selected(), 'field customer@2', 'the field moves down one place');
    await clearToasts(page); await page.click('#moduleHost [data-action=rowDelete]');
    if (await modalOpen(page)) await modalButton(page, 'Delete');
    t.assert.doesNotMatch(await selected() || '', /field customer/, 'the field is deleted');
    await go(page, 'navigation');
    await page.clickText('Order register', { scope: '#moduleHost [data-action=select]' });
    const groups = await page.eval(`[...document.getElementById('navParent').options].map(o => o.value)`);
    const current = await page.eval(`document.getElementById('navParent').value`);
    const target = groups.find(g => g !== current);
    await page.choose('#navParent', target);
    t.assert.equal(await page.eval(`document.getElementById('navParent').value`), target, 'the item moves to another group');
    t.assert.match(await chip(page), /3 changes/);
  });

  test('Studio: an application user override is saved and removed, and role membership is toggled', async t => {
    const page = await t.studio();
    await signIn(page, 'Alex Morgan'); await go(page, 'appusers');
    await clearToasts(page); await page.click('[data-action=userOverride]');
    await page.choose('#overrideScreen', 'orders');
    await page.click('#modalBackdrop input[type=checkbox]');
    await type(page, '#overrideReason', 'Cover for the regional lead');
    await modalButton(page, 'Save override');
    t.assert.equal(await modalOpen(page), false);
    t.assert.ok(await page.eval(`!!document.querySelector('[data-action=userDropOverride][data-screen=orders]')`), 'the override is listed');
    await clearToasts(page); await page.click('[data-action=userDropOverride][data-screen=orders]');
    await modalButton(page, 'Remove');
    t.assert.equal(await page.eval(`!!document.querySelector('[data-action=userDropOverride][data-screen=orders]')`), false, 'the override is removed');
    const member = '#moduleHost input[data-change=member]';
    const was = await page.eval(`document.querySelector('${member}').checked`);
    await page.click(member);
    t.assert.equal(await page.eval(`document.querySelector('${member}').checked`), !was, 'role membership toggles');
    await go(page, 'approles');
    await clearToasts(page); await page.click('#moduleHost [data-action=open]');
    t.assert.ok(await modalOpen(page) || (await host(page)).length > 0);
    await closeDialog(page);
  });

  test('Studio: connection checks, opening an application, withdrawing a grant and cancelling a schedule', async t => {
    const page = await t.studio();
    await signIn(page, 'Chris Doyle'); await go(page, 'connections');
    await clearToasts(page); await page.click('[data-action=checkConnection]');
    t.assert.ok((await toasts(page)).length || await modalOpen(page), 'the check reports a result');
    await closeDialog(page);
    await signIn(page, 'Jordan Lee'); await go(page, 'allapplications');
    await page.click('[data-action=openApplication][data-id=risk]');
    t.assert.equal(await page.eval(`document.getElementById('applicationSelect').value`), 'risk');
    t.assert.equal(await pageTitle(page), 'Overview');
    await page.choose('#applicationSelect', 'ops');
    await signIn(page, 'Sam Okafor'); await go(page, 'studiousers');
    await clearToasts(page); await page.click('[data-action=adminWithdraw][data-grant=grant-09]');
    await modalButton(page, 'Withdraw');
    t.assert.equal(await page.eval(`!!document.querySelector('[data-action=adminWithdraw][data-grant=grant-09]')`), false, 'the pending grant is withdrawn');
    await signIn(page, 'Jordan Lee');
    await approvedCandidate(page, 'Order register cancelled schedule');
    await type(page, '#publishNote', 'Release');
    await schedule(page, 60);
    await clearToasts(page); await page.click('[data-action=cancelSchedule]');
    await type(page, '#cancelReason', 'Moved to next week'); await modalButton(page, 'Cancel schedule');
    t.assert.doesNotMatch(await host(page), /Scheduled for/);
    await go(page, 'audit');
    t.assert.ok((await auditRows(page)).some(r => r.join(' ').includes('Cancelled scheduled publication') && r.join(' ').includes('Moved to next week')));
  });

  test('Studio: the audit and the draft are exported, a draft is imported, and the narrow layout has a menu', async t => {
    const page = await t.studio();
    await go(page, 'audit');
    await clearToasts(page); await page.click('[data-action=exportAudit]');
    await page.click('#jsonButton');
    const json = await page.eval(`(() => { const e = [...document.querySelectorAll('#modalBackdrop code, #modalBackdrop pre, #modalBody')].find(x => x.innerText.trim().startsWith('{')); return e ? e.innerText : null; })()`);
    t.assert.ok(json, 'the JSON view shows the configuration');
    const configuration = JSON.parse(json);
    if (await page.exists('[data-action=downloadJson]')) { await clearToasts(page); await page.click('[data-action=downloadJson]'); }
    await closeDialog(page);
    configuration.screens.find(s => s.id === 'orders').caption = 'Imported caption';
    const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'annper-import-')), 'draft.json');
    fs.writeFileSync(file, JSON.stringify(configuration));
    await page.click('#jsonButton');
    const { root } = await page.send('DOM.getDocument', { depth: 0 });
    const { nodeId } = await page.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#importJson' });
    await page.send('DOM.setFileInputFiles', { nodeId, files: [file] });
    await page.waitFor(`[...document.querySelectorAll('#toasts .toast')].some(t => /Draft imported|Import rejected/.test(t.innerText))`);
    t.assert.match(await lastToast(page), /Draft imported/);
    await closeDialog(page);
    await go(page, 'screens');
    t.assert.equal(await page.eval(`document.querySelector('${captionField}').value`), 'Imported caption');
    await go(page, 'navigation');
    await clearToasts(page); await page.click('[data-action=addNavGroup]'); await page.clickText('Add group', { scope: '#modalBackdrop button' });
    t.assert.equal(await lastToast(page), 'A stable group ID is required.');
    await closeDialog(page);
    await page.click('#toasts .toast .toast-close');
    t.assert.equal(await page.exists('#toasts .toast'), false, 'Dismiss removes a warning');
    await page.resize(390, 800);
    await page.click('#mobileMenu');
    t.assert.equal(await page.eval(`document.getElementById('mobileMenu').getAttribute('aria-expanded')`), 'true');
  });

  // ---- applications --------------------------------------------------------------------------------------
  test('Studio: applications are created and deleted under their rules', async t => {
    const page = await t.studio();
    await go(page, 'allapplications');
    t.assert.equal((await dialog(page, '[data-action=addApplication]', { newId: 'ops', newShort: 'X', newName: 'Dup' }, 'Create application')).open, true, 'a duplicate application ID is refused');
    await closeDialog(page);
    t.assert.equal((await dialog(page, '[data-action=addApplication]', { newId: 'finance', newShort: 'FIN', newName: 'Finance Hub' }, 'Create application')).open, false);
    t.assert.equal(await page.eval(`document.getElementById('applicationSelect').value`), 'finance');
    await go(page, 'allapplications');
    await clearToasts(page); await page.click('[data-action=deleteApplication][data-id=ops]');
    if (await modalOpen(page)) { await type(page, '#deleteReason', 'x'); await modalButton(page, 'Delete application'); }
    t.assert.ok((await page.eval(`[...document.querySelectorAll('#applicationSelect option')].map(o => o.value)`)).includes('ops'), 'an application with a published version is not deleted');
    await closeDialog(page);
    await clearToasts(page); await page.click('[data-action=deleteApplication][data-id=finance]');
    await modalButton(page, 'Delete application');
    t.assert.ok(await modalOpen(page), 'deleting needs a reason');
    await type(page, '#deleteReason', 'Created in error'); await modalButton(page, 'Delete application');
    t.assert.ok(!(await page.eval(`[...document.querySelectorAll('#applicationSelect option')].map(o => o.value)`)).includes('finance'));
    await signIn(page, 'Priya Raman'); await go(page, 'allapplications');
    t.assert.equal(await disabled(page, '[data-action=addApplication]'), true, 'an approver cannot create applications');
  });
};
