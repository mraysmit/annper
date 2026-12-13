'use strict';
// Workspace shell: start-up, navigation, shortcuts, tabs, routes, Detach, application switching, menus, dialogs,
// messages, export jobs, print, theme, responsive layout, connection loss and the session boundary.

const started = `document.getElementById('splash').classList.contains('done')`;
const fileUrl = page => page.eval(`location.href.split(/[?#]/)[0]`);
const hash = page => page.eval('location.hash');
const tabs = page => page.eval(`[...document.querySelectorAll('#tabs [role=tab]')].map(t => (t.getAttribute('aria-selected') === 'true' ? '*' : '') + t.querySelector('.tab-title, span')?.innerText.trim())`);
const tabTitles = page => page.eval(`[...document.querySelectorAll('#tabs [role=tab]')].map(t => t.innerText.replace(/\\s+/g, ' ').trim())`);
const shortcuts = page => page.eval(`[...document.querySelectorAll('#navgroup-my .nav-item')].map(e => e.innerText.replace(/^\\S+\\s*/, '').trim())`);
const focusedFk = page => page.eval(`(() => { const a = document.activeElement; return a ? (a.dataset && a.dataset.fk) || a.id || a.tagName : null; })()`);
const badge = page => page.eval(`document.querySelector('[data-command=Messages]').getAttribute('aria-label')`);
const dialogCount = page => page.eval('document.getElementById("dialogLayer").children.length');
const nav = (page, name) => page.clickText(name, { scope: '#nav .nav-item', partial: true });

// The driver takes coverage only before goto() and close(); a page that navigates itself (Sign in again, Retry at
// start-up, opening another application) would lose the previous document's coverage, so it is taken first.
const beforeSelfNavigation = page => page.collectCoverage();

// Loads another address in the same page as a new document; the query makes it a different document even when
// only the hash would differ. Used where start-up does not complete, which t.workspace() waits for.
async function load(page, route, { waitStarted = true } = {}) {
  await page.goto(`${await fileUrl(page)}?load=${Date.now()}${route}`);
  if (waitStarted) { await page.waitFor(started, { message: 'Workspace did not finish starting' }); await page.settle(); }
}
async function prototypeTools(page) {
  await page.click('[data-command="About"][data-scope="shell"]');
  await page.clickText('Open prototype tools');
}
async function deliver(page, intent, { dataset, seconds } = {}) {
  await page.eval(`(() => { document.querySelector('#protoMessage').value = ${JSON.stringify(intent)};
    ${dataset !== undefined ? `document.querySelector('#protoDataset').value = ${JSON.stringify(dataset)};` : ''}
    ${seconds !== undefined ? `document.querySelector('#protoSeconds').value = ${JSON.stringify(seconds)};` : ''} })()`);
  await page.click('#protoDeliver');
  return page.eval(`(document.querySelector('#protoDelivered') || {}).textContent`);
}
// Attaches to a window this page opened with window.open. The driver's auto-attach does not reach pop-ups, so the
// new page target is found by its opener and wrapped in the driver's own Page class; the runner then checks it for
// errors like any other page.
async function popup(page, { timeout = 10000 } = {}) {
  const start = Date.now(), known = new Set(page.popups.map(p => p.targetId));
  while (Date.now() - start < timeout) {
    const { targetInfos } = await page.browser.send('Target.getTargets');
    const target = targetInfos.find(t => t.type === 'page' && t.openerId === page.targetId && !known.has(t.targetId));
    if (target) {
      const { sessionId } = await page.browser.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
      const win = new page.constructor(page.browser, sessionId, target.targetId);
      page.popups.push(win);
      for (const method of ['Page.enable', 'Runtime.enable', 'Log.enable', 'Profiler.enable']) await win.send(method);
      await win.send('Profiler.startPreciseCoverage', { callCount: true, detailed: false });
      await win.waitFor(started, { message: 'The separate window did not finish starting' });
      await win.settle();
      return win;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('No separate window opened');
}
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = test => {
  test('Workspace shell: start-up opens the default application and screen, with the skip link working', async t => {
    const page = await t.workspace();
    t.assert.equal(await hash(page), '#/ops/orders');
    t.assert.equal(await page.eval('document.title'), 'Order register · Operations Hub · annper Workspace');
    t.assert.deepEqual(await tabTitles(page), ['Order register']);
    t.assert.equal(await page.eval('document.getElementById("appSelect").value'), 'ops');
    t.assert.match(await page.visibleText('#connState'), /Connected/);
    t.assert.match(await page.visibleText('.statusbar'), /Operations Hub 2026\.09\.2 · Alex Smith · en-GB · Europe\/London/);
    t.assert.equal(await page.eval('document.getElementById("app").inert'), false);
    await page.eval('document.activeElement.blur()');
    await page.key('Tab');
    t.assert.equal(await page.eval('document.activeElement.classList.contains("skip-link")'), true, 'Tab reaches the skip link first');
    await page.key('Enter');
    t.assert.equal(await focusedFk(page), 'screenHost', 'the skip link moves focus to the screen');
  });

  test('Workspace shell: navigation opens screens in tabs, marks the current one, and Home shows the Welcome page', async t => {
    const page = await t.workspace();
    await nav(page, 'Customer records');
    await nav(page, 'Regional hierarchy');
    await nav(page, 'Sales performance');
    t.assert.deepEqual(await tabTitles(page), ['Order register', 'Customer records', 'Regional hierarchy', 'Sales performance']);
    t.assert.equal(await page.eval('document.querySelector("#tabs [aria-selected=true]").innerText.trim()'), 'Sales performance');
    t.assert.equal(await hash(page), '#/ops/sales');
    t.assert.equal(await page.eval('document.title'), 'Sales performance · Operations Hub · annper Workspace');
    t.assert.equal(await page.eval('[...document.querySelectorAll("#nav [aria-current]")].map(e => e.dataset.fk).join()'), 'nav:insights:nav-sales');
    await nav(page, 'Regional hierarchy');
    t.assert.equal((await tabTitles(page)).length, 4, 'opening an open screen re-activates its tab');
    t.assert.equal(await page.eval('document.querySelector("#tabs [aria-selected=true]").innerText.trim()'), 'Regional hierarchy');
    await page.click('#homeButton');
    t.assert.equal(await hash(page), '#/ops');
    t.assert.match(await page.visibleText('#screenHost'), /Orders, customers, inventory and operational analytics\. Choose a screen to begin\./);
    t.assert.equal((await tabTitles(page)).length, 4, 'Home keeps the tabs open');
  });

  test('Workspace shell: the navigation works from the keyboard, with groups, type-ahead and Enter', async t => {
    const page = await t.workspace({ route: '#/ops' });
    await page.eval('document.querySelector(\'[data-fk="group:daily"]\').focus()');
    await page.key('ArrowDown');
    t.assert.equal(await focusedFk(page), 'nav:daily:nav-orders');
    await page.key('ArrowRight');
    t.assert.equal(await focusedFk(page), 'pin:daily:nav-orders', 'Right moves to the item\'s pin button');
    await page.key('ArrowLeft');
    t.assert.equal(await focusedFk(page), 'nav:daily:nav-orders');
    await page.key('ArrowLeft');
    t.assert.equal(await focusedFk(page), 'group:daily', 'Left moves out to the group');
    await page.key('ArrowLeft');
    t.assert.equal(await page.eval('document.querySelector("#navgroup-daily").hidden'), true, 'Left on an open group collapses it');
    await page.key('ArrowRight');
    t.assert.equal(await page.eval('document.querySelector("#navgroup-daily").hidden'), false, 'Right expands it again');
    await page.key('r');
    t.assert.equal(await focusedFk(page), 'nav:tools:nav-repricing', 'type-ahead finds the next item starting with r');
    await page.key('End');
    t.assert.equal(await focusedFk(page), 'nav:insights:nav-sales');
    await page.key('Home');
    t.assert.equal(await focusedFk(page), 'group:my');
    await page.key('Enter');
    t.assert.equal(await page.eval('document.querySelector("#navgroup-my").hidden'), true, 'Enter on a group toggles it');
    await page.key('Enter');
    t.assert.equal(await page.eval('document.querySelector("#navgroup-my").hidden'), false);
    await page.eval('document.querySelector(\'[data-fk="nav:daily:nav-inventory"]\').focus()');
    await page.key('Enter');
    t.assert.equal(await hash(page), '#/ops/inventory/PRD-100', 'Enter on an item opens its screen');
    t.assert.equal(await focusedFk(page), 'screenHost');
  });

  test('Workspace shell: a group collapses by mouse and the navigation rail collapses, resizes and is remembered', async t => {
    const page = await t.workspace();
    await page.click('[data-fk="group:tools"]');
    t.assert.equal(await page.eval('document.querySelector("#navgroup-tools").hidden'), true);
    await page.click('#collapseNav');
    t.assert.match(await page.eval('document.getElementById("sidebar").className'), /collapsed/);
    t.assert.equal(await page.eval('document.getElementById("collapseNav").getAttribute("aria-label")'), 'Expand navigation');
    await load(page, '#/ops/orders');
    t.assert.match(await page.eval('document.getElementById("sidebar").className'), /collapsed/, 'the collapsed rail is remembered');
    t.assert.equal(await page.eval('document.querySelector("#navgroup-tools").hidden'), true, 'the collapsed group is remembered');
    await page.click('#collapseNav');
    t.assert.doesNotMatch(await page.eval('document.getElementById("sidebar").className'), /collapsed/);
    await page.eval('document.getElementById("splitter").focus()');
    const before = Number(await page.eval('document.getElementById("splitter").getAttribute("aria-valuenow")'));
    await page.key('ArrowRight'); await page.key('ArrowRight');
    t.assert.ok(Number(await page.eval('document.getElementById("splitter").getAttribute("aria-valuenow")')) > before, 'Right widens the navigation');
    await page.key('Home');
    t.assert.equal(await page.eval('document.getElementById("splitter").getAttribute("aria-valuenow")'), await page.eval('document.getElementById("splitter").getAttribute("aria-valuemin")'));
    const at = await page.box('#splitter'), min = Number(await page.eval('document.getElementById("splitter").getAttribute("aria-valuenow")'));
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    for (const dx of [20, 40, 60]) await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x + dx, y: at.y, button: 'left', buttons: 1 });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x + 60, y: at.y, button: 'left', clickCount: 1 });
    await page.settle();
    t.assert.ok(Number(await page.eval('document.getElementById("splitter").getAttribute("aria-valuenow")')) > min, 'dragging the splitter widens the navigation');
  });

  test('Workspace shell: shortcuts pin, unpin, reorder, open and persist', async t => {
    const page = await t.workspace();
    t.assert.match(await page.visibleText('#navgroup-my'), /Nothing pinned yet/);
    for (const id of ['nav-sales', 'nav-customers', 'nav-regions']) await page.click(`[data-command="PinShortcut"][data-arg="${id}"]`);
    t.assert.deepEqual(await shortcuts(page), ['Sales performance', 'Customer records', 'Regional hierarchy']);
    t.assert.equal(await page.visibleText('.heading-actions'), '☆ Add to My shortcuts');
    await page.click('.heading-actions button');
    t.assert.deepEqual(await shortcuts(page), ['Sales performance', 'Customer records', 'Regional hierarchy', 'Order register'], 'the screen heading pins the open screen');
    t.assert.equal(await page.visibleText('.heading-actions'), '★ In My shortcuts');
    await page.click('[data-command="MoveShortcut"][data-arg="nav-customers:up"]');
    t.assert.deepEqual(await shortcuts(page), ['Customer records', 'Sales performance', 'Regional hierarchy', 'Order register']);
    await page.eval('document.querySelector(\'[data-fk="nav:my:nav-sales"]\').focus()');
    await page.key('ArrowDown', { modifiers: 1 });
    t.assert.deepEqual(await shortcuts(page), ['Customer records', 'Regional hierarchy', 'Sales performance', 'Order register'], 'Alt+ArrowDown moves a shortcut down');
    await page.click('[data-command="PinShortcut"][data-arg="nav-regions"]');
    t.assert.deepEqual(await shortcuts(page), ['Customer records', 'Sales performance', 'Order register'], 'the pin button unpins');
    await page.clickText('Sales performance', { scope: '#navgroup-my .nav-item', partial: true });
    t.assert.equal(await hash(page), '#/ops/sales');
    await load(page, '#/ops/orders');
    t.assert.deepEqual(await shortcuts(page), ['Customer records', 'Sales performance', 'Order register'], 'shortcuts are remembered');
  });

  test('Workspace shell: tabs move and close from the keyboard and the close button', async t => {
    const page = await t.workspace();
    for (const name of ['Customer records', 'Regional hierarchy', 'Sales performance']) await nav(page, name);
    await page.eval('document.querySelector("#tabs [aria-selected=true]").focus()');
    await page.key('ArrowLeft');
    t.assert.equal(await page.eval('document.activeElement.innerText.trim()'), 'Regional hierarchy');
    t.assert.equal(await page.eval('document.querySelector("#tabs [aria-selected=true]").innerText.trim()'), 'Regional hierarchy', 'arrow keys activate the tab');
    await page.key('Home');
    t.assert.equal(await page.eval('document.querySelector("#tabs [aria-selected=true]").innerText.trim()'), 'Order register');
    await page.key('End');
    t.assert.equal(await page.eval('document.querySelector("#tabs [aria-selected=true]").innerText.trim()'), 'Sales performance');
    await page.key('Delete');
    t.assert.deepEqual(await tabTitles(page), ['Order register', 'Customer records', 'Regional hierarchy'], 'Delete closes the focused tab');
    t.assert.equal(await page.eval('document.activeElement.innerText.trim()'), 'Regional hierarchy', 'focus moves to the neighbouring tab');
    t.assert.equal(await hash(page), '#/ops/regions/global');
    await page.click('#tabs .tab-close');
    t.assert.deepEqual(await tabTitles(page), ['Customer records', 'Regional hierarchy'], 'the × closes its tab');
  });

  test('Workspace shell: a tab shows unsaved changes, and closing it asks to save or discard', async t => {
    const page = await t.workspace({ route: '#/ops/customers/CUS-002' });
    await page.fill('#recordForm input[type=text]:not([readonly])', 'Alpine Z');
    t.assert.match((await tabTitles(page))[0], /unsaved changes/);
    await page.eval('document.querySelector("#tabs [aria-selected=true]").focus()');
    await page.key('Delete');
    t.assert.match(await page.visibleText('#dialogLayer'), /Unsaved changes[\s\S]*has unsaved changes/);
    await page.clickText('Cancel', { scope: '#dialogLayer button' });
    t.assert.equal((await tabTitles(page)).length, 1, 'Cancel keeps the tab');
    await page.eval('document.querySelector("#tabs [aria-selected=true]").focus()');
    await page.key('Delete');
    await page.clickText('Discard', { scope: '#dialogLayer button' });
    t.assert.deepEqual(await tabTitles(page), [], 'Discard closes it');
  });

  test('Workspace shell: addresses open screens and records, and Back and Forward follow them', async t => {
    const page = await t.workspace({ route: '#/ops/customers/CUS-002' });
    t.assert.deepEqual(await tabTitles(page), ['Customer records']);
    t.assert.equal(await page.eval('document.querySelector("#recordForm input[type=text]").value'), 'Alpine Systems');
    await page.eval('location.hash = "#/ops/inventory"'); await page.settle();
    t.assert.equal(await hash(page), '#/ops/inventory/PRD-100', 'the address is completed with the selected record');
    t.assert.equal(await page.eval('document.title'), 'Inventory by product · Operations Hub · annper Workspace');
    await page.eval('location.hash = "#/risk/risks"'); await page.settle();
    t.assert.equal(await page.eval('document.getElementById("appSelect").value'), 'risk', 'an address in another application switches to it');
    await page.eval('history.back()'); await page.settle();
    t.assert.equal(await hash(page), '#/ops/inventory/PRD-100');
    t.assert.equal(await page.eval('document.getElementById("appSelect").value'), 'ops');
    await page.eval('history.forward()'); await page.settle();
    t.assert.equal(await hash(page), '#/risk/risks');
    await load(page, '#/ops/regions/emea');
    t.assert.equal(await hash(page), '#/ops/regions/emea');
    t.assert.equal(await page.eval('document.querySelector("#tabs [aria-selected=true]").innerText.trim()'), 'Regional hierarchy');
  });

  test('Workspace shell: switching application with unsaved changes asks first, and Cancel keeps everything', async t => {
    const page = await t.workspace({ route: '#/ops/customers/CUS-002' });
    await page.fill('#recordForm input[type=text]:not([readonly])', 'Alpine Z');
    await page.choose('#appSelect', 'risk');
    t.assert.match(await page.visibleText('#dialogLayer'), /Save or discard them before switching application, or cancel to go back\./);
    await page.key('Escape');
    t.assert.equal(await page.eval('document.getElementById("appSelect").value'), 'ops', 'Cancel restores the picker');
    t.assert.equal(await focusedFk(page), 'appSelect');
    t.assert.match((await tabTitles(page))[0], /unsaved changes/);
    await page.choose('#appSelect', 'risk');
    await page.clickText('Discard', { scope: '#dialogLayer button' });
    t.assert.equal(await hash(page), '#/risk/risks');
    t.assert.deepEqual(await tabTitles(page), ['Risk register']);
    t.assert.match(await page.visibleText('#nav'), /Risk register[\s\S]*Run limit check/);
    t.assert.match(await page.visibleText('.statusbar'), /Risk & Controls 2026\.08\.3/);
  });

  test('Workspace shell: Detach opens the screen in a separate window and Reattach brings it back', async t => {
    const page = await t.workspace();
    await nav(page, 'Customer records');
    await page.click('[data-fk="tool:Detach"]', { settle: false });
    const win = await popup(page);
    await page.settle();
    t.assert.match(await win.eval('location.hash'), /^#\/ops\/customers\/CUS-001\?view=detached$/);
    t.assert.equal(await win.eval('document.body.classList.contains("view-detached")'), true);
    t.assert.equal(await win.eval('document.getElementById("homeButton").disabled'), true, 'a separate window has no Home');
    t.assert.match((await tabTitles(page))[1], /open in a separate window/);
    t.assert.match(await page.visibleText('#screenHost'), /Customer records is open in a separate window/);
    await win.fill('#recordForm input[type=text]:not([readonly])', 'Northstar Z');
    await page.waitFor(`document.querySelector('#tabs [aria-selected=true]').innerText.includes('unsaved changes')`, { message: 'the workspace tab does not show the separate window\'s unsaved changes' });
    await page.click('[data-fk="state:dock"]', { settle: false });
    await win.waitFor(`document.getElementById('dialogLayer').innerText.includes('before reattaching this screen')`);
    await win.clickText('Discard', { scope: '#dialogLayer button', settle: false });
    await page.waitFor(`document.getElementById('statusText').innerText === 'Customer records reattached'`);
    await page.settle();
    t.assert.match(await page.visibleText('#screenHost'), /^Customer records\nMaintain customer master data/);
    t.assert.equal(await page.eval('document.querySelector("#recordForm input[type=text]").value'), 'Northstar Retail', 'the discarded change is gone');
  });

  test('Workspace shell: a separate window reattaches from its own toolbar, by closing it, and reports a blocked pop-up', async t => {
    const page = await t.workspace();
    await nav(page, 'Customer records');
    await page.click('[data-fk="tool:Detach"]', { settle: false });
    const first = await popup(page);
    await first.click('[data-fk="tool:Dock"]', { settle: false });
    await page.waitFor(`document.getElementById('statusText').innerText === 'Customer records reattached'`);
    await page.waitFor(`document.querySelector('[data-fk="tool:Detach"]')`, { message: 'the reattached screen has no Detach' });
    await page.settle();
    await page.click('[data-fk="tool:Detach"]', { settle: false });
    const second = await popup(page);
    await second.eval('window.close()').catch(() => { /* the window is going */ });
    await page.waitFor(`document.getElementById('statusText').innerText === 'The separate window was closed'`);
    await page.settle();
    t.assert.match(await page.visibleText('#screenHost'), /^Customer records\n/, 'closing the window reattaches the screen');
    await page.eval('window.open = () => null');
    await page.click('[data-fk="tool:Detach"]');
    t.assert.match(await page.visibleText('#dialogLayer'), /The separate window was blocked[\s\S]*#\/ops\/customers\/CUS-001\?view=detached/);
    await page.key('Escape');
    t.assert.equal(await focusedFk(page), 'tool:Detach', 'focus returns to Detach');
  });

  test('Workspace shell: the user menu opens, moves and closes by mouse and keyboard', async t => {
    const page = await t.workspace();
    const items = () => page.eval(`[...document.querySelectorAll('.menu [role=menuitem]')].map(b => b.innerText.replace(/\\s+/g, ' ').trim())`);
    const menus = () => page.eval('document.querySelectorAll(".menu").length');
    await page.click('#userButton');
    t.assert.deepEqual(await items(), ['ⓘ About', '? Help', '✉ Messages (2 unread)', '⇊ Export all', '◐ Use dark theme', '⏻ Sign out']);
    t.assert.equal(await page.eval('document.getElementById("userButton").getAttribute("aria-expanded")'), 'true');
    t.assert.equal(await page.eval('document.activeElement.innerText.trim()'), 'ⓘ\nAbout'.replace('\n', '\n'), 'focus moves to the first item');
    await page.key('End');
    t.assert.match(await page.eval('document.activeElement.innerText'), /Sign out/);
    await page.key('ArrowDown');
    t.assert.match(await page.eval('document.activeElement.innerText'), /About/, 'Down wraps to the first item');
    await page.key('Escape');
    t.assert.equal(await menus(), 0);
    t.assert.equal(await focusedFk(page), 'userButton', 'Escape returns focus to the button');
    await page.key('Enter');
    t.assert.equal(await menus(), 1, 'Enter opens it');
    await page.key('Tab');
    t.assert.equal(await menus(), 0, 'Tab closes it');
    await page.click('#userButton');
    await page.clickAt(700, 500); await page.settle();
    t.assert.equal(await menus(), 0, 'a click elsewhere closes it');
    await page.click('#userButton'); await page.click('#userButton');
    t.assert.equal(await menus(), 0, 'a second click on the button closes it');
  });

  test('Workspace shell: Help opens from the menu and F1, About shows the session, and dialogs return focus', async t => {
    const page = await t.workspace();
    await page.click('#userButton');
    await page.key('ArrowDown');
    await page.key('Enter');
    t.assert.match(await page.visibleText('#dialogLayer'), /^Help\n[\s\S]*Finding your way/);
    t.assert.equal(await page.eval('document.activeElement.innerText.trim()'), 'Close');
    await page.key('Escape');
    t.assert.equal(await dialogCount(page), 0);
    t.assert.equal(await focusedFk(page), 'userButton');
    await page.eval('document.getElementById("screenHost").focus()');
    await page.key('F1');
    t.assert.match(await page.visibleText('#dialogLayer'), /^Help/);
    await page.click('[data-dialog-close]');
    t.assert.equal(await dialogCount(page), 0);
    t.assert.equal(await focusedFk(page), 'screenHost', 'the × returns focus to where it was');
    await page.click('[data-command="About"][data-scope="shell"]');
    const about = await page.visibleText('#dialogLayer');
    for (const line of ['Operations Hub (ops)', 'Client build\n1.4.0+build.218', 'Metadata version\n2026.09.2', 'Signed in as\nAlex Smith (alex.smith)', 'Roles in this application\nOperations editor', 'Locale\nen-GB', 'Time zone\nEurope/London', 'Message check interval\n10 seconds']) t.assert.ok(about.includes(line), 'About shows ' + line);
    t.assert.match(about, /Correlation ID\ncorr-[0-9a-f]{4}-0001/);
    for (let i = 0; i < 6; i++) await page.key('Tab', { settle: false });
    t.assert.equal(await page.eval('!!document.activeElement.closest("#dialogLayer")'), true, 'Tab stays inside the dialog');
    await page.key('Escape');
    t.assert.equal(await focusedFk(page), 'shell:About');
  });

  test('Workspace shell: support diagnostics list the requests, search them, and are refused without support', async t => {
    const page = await t.workspace({ route: '#/ops/orders?support=1' });
    await page.click('#userButton');
    t.assert.match(await page.visibleText('#menuLayer'), /Diagnostics \(support\)/);
    await page.clickText('Diagnostics (support)', { scope: '.menu button', partial: true });
    const diag = await page.visibleText('#dialogLayer');
    t.assert.match(diag, /^Diagnostics \(support\)/);
    t.assert.match(diag, /3 requests shown\. Values, secrets and row contents are never shown here\./);
    t.assert.match(diag, /load: the query ok allowed corr-[0-9a-f]{4}-0003 2026\.09\.2/);
    t.assert.equal(await focusedFk(page), 'diagSearch');
    await page.fill('#diagSearch', 'nomatch');
    t.assert.match(await page.visibleText('#diagBody'), /^0 requests shown/);
    await page.key('Escape');
    t.assert.equal(await focusedFk(page), 'userButton');
    await page.click('[data-command="About"][data-scope="shell"]');
    await page.clickText('Diagnostics', { scope: '#dialogLayer .modal-foot button' });
    t.assert.match(await page.eval('[...document.querySelectorAll("#dialogLayer h2")].map(h => h.innerText).join(" / ")'), /Diagnostics \(support\)/);
    await load(page, '#/ops/orders?do=diagnostics');
    t.assert.match(await page.visibleText('#notices'), /Diagnostics are available to support staff only\./);
  });

  test('Workspace shell: the Messages drawer reads, acknowledges and marks all as read', async t => {
    const page = await t.workspace();
    t.assert.equal(await badge(page), 'Messages, 2 unread');
    await page.click('[data-command="Messages"]');
    const drawer = await page.visibleText('#dialogLayer');
    t.assert.match(drawer, /Scheduled maintenance Unread[\s\S]*Application updated Unread[\s\S]*Customer record updated/);
    await page.click('#dialogLayer [data-command=MessageRead]');
    t.assert.equal(await badge(page), 'Messages, 1 unread');
    await page.click('#dialogLayer [data-command=MessageAck]');
    t.assert.equal(await badge(page), 'Messages, 0 unread');
    t.assert.match(await page.visibleText('#dialogLayer'), /Scheduled maintenance[\s\S]*Acknowledged/);
    await page.key('Escape');
    t.assert.equal(await focusedFk(page), 'shell:Messages');
    await page.choose('#appSelect', 'risk');
    t.assert.match(await badge(page), /^Messages, \d+ unread$/, 'each application has its own messages');
  });

  test('Workspace shell: all six message types are delivered and handled', async t => {
    const page = await t.workspace();
    await prototypeTools(page);
    t.assert.deepEqual(await page.eval('[...document.querySelectorAll("#protoMessage option")].map(o => o.value)'), ['notification', 'dialogNotice', 'terminateSession', 'invalidateDataset', 'refreshScreen', 'setPollingInterval']);
    t.assert.equal(await deliver(page, 'notification'), 'notification: delivered');
    t.assert.equal(await badge(page), 'Messages, 3 unread');
    t.assert.equal(await deliver(page, 'dialogNotice'), 'dialogNotice: delivered');
    t.assert.match(await page.visibleText('#modelessLayer'), /Notice from your administrator[\s\S]*The service desk closes early today, at 16:00\./);
    t.assert.equal(await deliver(page, 'setPollingInterval', { seconds: '30' }), 'setPollingInterval: delivered');
    t.assert.equal(await deliver(page, 'setPollingInterval', { seconds: '-1' }), 'setPollingInterval: rejected');
    t.assert.equal(await deliver(page, 'invalidateDataset', { dataset: 'orders' }), 'invalidateDataset: delivered');
    t.assert.equal(await deliver(page, 'refreshScreen', { dataset: 'orders' }), 'refreshScreen: delivered');
    await page.key('Escape'); await page.key('Escape');
    t.assert.equal(await dialogCount(page), 0);
    await page.click('#modelessLayer [data-dialog-button]');
    t.assert.equal(await page.eval('document.getElementById("modelessLayer").children.length'), 0, 'OK closes the notice');
    await page.click('[data-command="About"][data-scope="shell"]');
    t.assert.match(await page.visibleText('#dialogLayer'), /Message check interval\n30 seconds/, 'the accepted interval applies');
    await page.key('Escape');
    await prototypeTools(page);
    await deliver(page, 'terminateSession');
    await page.waitFor(`document.getElementById('signedOutTitle')`);
    t.assert.equal(await page.visibleText('#signedOutTitle'), 'Your session was ended by an administrator');
    t.assert.equal(await page.eval('document.title'), 'Signed out · annper Workspace');
    t.assert.equal(await focusedFk(page), 'signedOutTitle');
  });

  test('Workspace shell: modal message dialogs give each button set its default, letter keys and Escape answer', async t => {
    const page = await t.workspace();
    await prototypeTools(page);
    const cases = [
      ['OK', 'Escape', 'ok', 'OK*'], ['OKCancel', 'Escape', 'cancel', 'OK*,Cancel'], ['OKCancel', 'o', 'ok', 'OK*,Cancel'],
      ['YesNo', 'Escape', 'no', 'Yes*,No'], ['YesNo', 'y', 'yes', 'Yes*,No'], ['YesNo', 'n', 'no', 'Yes*,No'],
      ['YesNoCancel', 'Escape', 'cancel', 'Yes*,No,Cancel'], ['YesNoCancel', 'n', 'no', 'Yes*,No,Cancel'],
      ['RetryCancel', 'r', 'retry', 'Retry*,Cancel'], ['RetryCancel', 'Escape', 'cancel', 'Retry*,Cancel'],
      ['AbortRetryIgnore', 'Escape', 'ignore', 'Abort*,Retry,Ignore'], ['AbortRetryIgnore', 'i', 'ignore', 'Abort*,Retry,Ignore'], ['AbortRetryIgnore', 'a', 'abort', 'Abort*,Retry,Ignore'],
    ];
    for (const [set, key, result, buttons] of cases) {
      await page.eval(`document.querySelector('#protoButtons').value = '${set}'; document.querySelector('#protoSeverity').value = 'question'; document.querySelector('#protoModeless').checked = false`);
      await page.click('#protoShowBox');
      const shown = await page.eval(`(() => { const s = [...document.querySelectorAll('#dialogLayer .modal')].pop(); return s.getAttribute('role') + '|' + [...s.querySelectorAll('.modal-foot button')].map(b => b.innerText + (b.classList.contains('is-default') ? '*' : '')).join(','); })()`);
      t.assert.equal(shown, 'alertdialog|' + buttons, set);
      t.assert.equal(await page.eval('document.activeElement.innerText.trim()'), buttons.split(',')[0].replace('*', ''), set + ': focus starts on the default button');
      await page.key(key);
      t.assert.equal(await page.eval('document.querySelector("#protoBoxResult").textContent'), 'Returned result: ' + result, `${set} + ${key}`);
      t.assert.equal(await focusedFk(page), 'protoShowBox', 'focus returns to the opener');
    }
    for (const severity of ['information', 'warning', 'error', 'success']) {
      await page.eval(`document.querySelector('#protoButtons').value = 'OK'; document.querySelector('#protoSeverity').value = '${severity}'`);
      await page.click('#protoShowBox');
      t.assert.equal(await page.eval('[...document.querySelectorAll("#dialogLayer .modal")].length'), 3, severity + ' box opens over the tools');
      await page.key('Escape');
    }
  });

  test('Workspace shell: Export all and single exports run as jobs that can be downloaded, cancelled and dismissed', async t => {
    const page = await t.workspace();
    await nav(page, 'Sales performance');
    // The job runs on timers, so its running state is recorded as it appears rather than read afterwards.
    await page.eval(`window.__running = ''; new MutationObserver(() => { const tray = document.getElementById('jobTray').innerText; if (/Gathering the rows/.test(tray)) window.__running = tray.replace(/\\s+/g, ' ').trim(); }).observe(document.getElementById('jobTray'), { subtree: true, childList: true, characterData: true })`);
    await page.click('[data-command="XLExportAll"]', { settle: false });
    await page.waitFor(`document.querySelector('#jobTray a')`, { timeout: 15000, message: 'the export never became ready' });
    await page.settle();
    t.assert.equal(await page.eval('window.__running'), 'Export all: Operations Hub Gathering the rows you are allowed to export Cancel', 'the job shows its progress and can be cancelled while it runs');
    t.assert.match(await page.visibleText('#jobTray'), /Ready: 2 sheets, 11 rows\. Available until 09:30 BST\.\nDownload ops-export-all-2026-09-07\.fods/);
    const sheets = await page.eval(`(async () => { const text = await (await fetch(document.querySelector('#jobTray a').href)).text(); return (text.match(/table:name="[^"]+"/g) || []); })()`);
    t.assert.deepEqual(sheets, ['table:name="Order register"', 'table:name="Sales performance"'], 'the workbook has a sheet for each open screen');
    await page.clickText('Order register', { scope: '#tabs [role=tab]', partial: true });
    await page.click('[data-fk="tool:Excel"]', { settle: false });
    await page.waitFor(`document.querySelector('#jobTray [data-command=JobCancel]')`);
    t.assert.match(await page.visibleText('#jobTray'), /^Export: Order register\n/);
    await page.click('#jobTray [data-command=JobCancel]');
    t.assert.match(await page.visibleText('#jobTray'), /Export: Order register\nCancelled before the file was produced\./);
    while (await page.exists('#jobTray [data-command=JobDismiss]')) await page.click('#jobTray [data-command=JobDismiss]');
    t.assert.equal(await page.visibleText('#jobTray'), '', 'Dismiss clears the tray');
    await load(page, '#/risk/limitCheck');
    await page.click('[data-command="XLExportAll"]');
    t.assert.match(await page.visibleText('#dialogLayer'), /^i\nNothing to export\n/, 'with nothing exportable open, Export all explains instead');
  });

  test('Workspace shell: the print view shows the document, prints it, and survives print media', async t => {
    const page = await t.workspace();
    await page.eval('window.__printed = 0; window.print = () => { window.__printed++; }');
    await page.click('[data-fk="tool:Printer"]');
    const view = await page.visibleText('#printLayer');
    t.assert.match(view, /^Print document: Order register\nPrint\nClose\nOrder register\nOperations Hub\nGenerated 07 Sept 2026, 09:00 BST\nFor Alex Smith/);
    t.assert.match(view, /ORD-1041 Alpine Systems European Union/);
    t.assert.equal(await focusedFk(page), 'printNow');
    t.assert.equal(await page.eval('document.getElementById("app").inert'), true, 'the workspace behind is inert');
    await page.click('#printNow');
    t.assert.equal(await page.eval('window.__printed'), 1, 'Print calls the browser print');
    await page.media('print');
    const printed = await page.eval(`JSON.stringify({ view: getComputedStyle(document.querySelector('.print-view')).display, layer: getComputedStyle(document.getElementById('printLayer')).display, app: getComputedStyle(document.getElementById('app')).display, bar: getComputedStyle(document.querySelector('.print-bar')).display, height: document.querySelector('.print-view').getBoundingClientRect().height > 100 })`);
    t.assert.deepEqual(JSON.parse(printed), { view: 'block', layer: 'block', app: 'none', bar: 'none', height: true }, 'under print media only the document shows (13 December fix)');
    await page.media('');
    await page.key('Escape');
    t.assert.equal(await page.visibleText('#printLayer'), '');
    t.assert.equal(await focusedFk(page), 'tool:Printer', 'focus returns to Print');
    await load(page, '#/ops/orders?view=print');
    t.assert.match(await page.visibleText('#printLayer'), /^Print document: Order register/, 'the print address opens the print view');
  });

  test('Workspace shell: the theme switches, is announced, persists, and follows the system preference', async t => {
    const page = await t.workspace();
    t.assert.equal(await page.eval('document.documentElement.dataset.theme'), 'light');
    await page.click('[data-command="Theme"]');
    t.assert.equal(await page.eval('document.documentElement.dataset.theme'), 'dark');
    t.assert.equal(await page.eval('document.querySelector("[data-command=Theme]").getAttribute("aria-label")'), 'Theme: switch to light');
    t.assert.equal(await page.visibleText('#announcer'), 'Dark theme');
    t.assert.equal(await page.eval('getComputedStyle(document.body).backgroundColor'), 'rgb(16, 20, 29)');
    await load(page, '#/ops/orders');
    t.assert.equal(await page.eval('document.documentElement.dataset.theme'), 'dark', 'the choice is remembered');
    const fresh = await t.workspace();
    await fresh.scheme(true);
    await load(fresh, '#/ops/orders');
    t.assert.equal(await fresh.eval('document.documentElement.dataset.theme'), 'dark', 'with no choice saved, the system preference applies');
    await fresh.click('#userButton');
    t.assert.match(await fresh.visibleText('#menuLayer'), /Use light theme/);
  });

  test('Workspace shell: narrow layouts use a navigation drawer that traps focus and closes three ways', async t => {
    const page = await t.workspace({ width: 1024, height: 768 });
    t.assert.equal(await page.eval('document.getElementById("navToggle").classList.contains("hidden")'), true, 'at 1024 px the navigation stays beside the screen');
    t.assert.equal(await page.eval('document.documentElement.scrollWidth - innerWidth'), 0);
    await page.resize(390, 844);
    t.assert.equal(await page.eval('document.getElementById("navToggle").classList.contains("hidden")'), false);
    t.assert.equal(await page.eval('document.getElementById("sidebar").inert'), true, 'the closed drawer is inert');
    t.assert.equal(await page.eval('document.documentElement.scrollWidth - innerWidth'), 0, 'no sideways scrolling at 390 px');
    await page.click('#navToggle');
    t.assert.match(await page.eval('document.getElementById("sidebar").className'), /mobile-open/);
    t.assert.equal(await page.eval('document.getElementById("sidebar").getAttribute("role")'), 'dialog');
    t.assert.equal(await page.eval('document.getElementById("navToggle").getAttribute("aria-expanded")'), 'true');
    for (let i = 0; i < 25; i++) {
      await page.key('Tab', { settle: false });
      t.assert.equal(await page.eval('!!document.activeElement.closest("#sidebar")'), true, 'Tab stays in the drawer');
    }
    await page.key('Escape');
    t.assert.doesNotMatch(await page.eval('document.getElementById("sidebar").className'), /mobile-open/);
    t.assert.equal(await focusedFk(page), 'navToggle', 'Escape closes it and returns focus');
    await page.click('#navToggle');
    await nav(page, 'Customer records');
    t.assert.doesNotMatch(await page.eval('document.getElementById("sidebar").className'), /mobile-open/, 'opening a screen closes it');
    t.assert.equal(await hash(page), '#/ops/customers/CUS-001');
    await page.click('#navToggle');
    await page.clickAt(370, 400); await page.settle();
    t.assert.doesNotMatch(await page.eval('document.getElementById("sidebar").className'), /mobile-open/, 'the backdrop closes it');
    await page.click('#navToggle');
    await page.click('#collapseNav');
    t.assert.doesNotMatch(await page.eval('document.getElementById("sidebar").className'), /mobile-open/, 'its close button closes it');
    await page.resize(1400, 900);
    t.assert.equal(await page.eval('document.getElementById("sidebar").inert'), false);
    t.assert.equal(await page.eval('document.getElementById("main").inert'), false);
  });

  test('Workspace shell: a lost connection pauses the screen until Retry reconnects', async t => {
    const page = await t.workspace({ route: '#/ops/orders?sim=connection-lost&when=after-load' });
    t.assert.equal(await page.visibleText('#protoFlag'), 'PROTOTYPE TOOLS: next request simulates "connection-lost"');
    await page.click('[data-fk="tool:Refresh"]');
    t.assert.match(await page.visibleText('#connState'), /Connection lost/);
    t.assert.match(await page.visibleText('#unreachable'), /annper Workspace cannot reach the service, so this screen is paused\./);
    t.assert.equal(await focusedFk(page), 'retryConnection');
    await page.click('#retryConnection');
    t.assert.match(await page.visibleText('#connState'), /Connected/);
    t.assert.equal(await page.eval('document.getElementById("unreachable").classList.contains("hidden")'), true);
    t.assert.match(await page.visibleText('#notices'), /Connected again\. Your unsaved changes are still here\./);
  });

  test('Workspace shell: signing out asks about unsaved changes, clears the session, and can sign in again', async t => {
    const page = await t.workspace({ route: '#/ops/customers' });
    await page.fill('#recordForm input[type=text]:not([readonly])', 'Z');
    await page.click('#userButton');
    await page.clickText('Sign out', { scope: '.menu button', partial: true });
    t.assert.match(await page.visibleText('#dialogLayer'), /Save or discard them before signing out, or cancel to go back\./);
    await page.clickText('Cancel', { scope: '#dialogLayer button' });
    t.assert.equal(await page.eval('document.title'), 'Customer records · Operations Hub · annper Workspace', 'Cancel keeps the session');
    await page.click('#userButton');
    await page.clickText('Sign out', { scope: '.menu button', partial: true });
    await page.clickText('Discard', { scope: '#dialogLayer button' });
    t.assert.equal(await page.visibleText('#signedOutTitle'), 'You have signed out');
    t.assert.match(await page.visibleText('body'), /Everything this window was holding has been cleared, including any unsaved drafts\./);
    t.assert.equal(await page.eval('document.title'), 'Signed out · annper Workspace');
    t.assert.equal(await focusedFk(page), 'signedOutTitle');
    await beforeSelfNavigation(page);
    await page.clickText('Sign in again');
    await page.waitFor(started); await page.settle();
    t.assert.equal(await page.eval('document.title'), 'Order register · Operations Hub · annper Workspace');
  });

  test('Workspace shell: an expired session ends the same way', async t => {
    const page = await t.workspace({ route: '#/ops/orders?do=tools' });
    await page.click('#protoExpire');
    await page.waitFor(`document.getElementById('signedOutTitle')`);
    t.assert.equal(await page.visibleText('#signedOutTitle'), 'Your session has expired');
  });

  test('Workspace shell: start-up reports an unreachable service with Retry, and refused access with the alternatives', async t => {
    const page = await t.workspace();
    await load(page, '#/ops?sim=connection-lost&at=startup', { waitStarted: false });
    await page.waitFor(`document.getElementById('splashText').innerText.includes('could not start')`);
    t.assert.match(await page.visibleText('#splash'), /annper Workspace could not start because the service could not be reached\. Nothing has been loaded\. Support reference: corr-[0-9a-f]{4}-0001\.\nRetry/);
    t.assert.equal(await page.eval('document.activeElement.innerText.trim()'), 'Retry');
    await beforeSelfNavigation(page);
    await page.clickText('Retry');
    await page.waitFor(started); await page.settle();
    t.assert.deepEqual(await tabTitles(page), [], 'a successful Retry starts the session');
    for (const [how, reason] of [['inactive', 'Inactive. Your entry on its list of users is inactive.'], ['not-a-user', 'Not a user of this application. You are not on its list of users.'], ['no-role', 'No role. Your entry on its list of users holds no active role.']]) {
      await load(page, `#/risk?access=${how}`, { waitStarted: false });
      await page.waitFor(`document.getElementById('splashText').innerText.includes('You cannot start')`);
      t.assert.ok((await page.visibleText('#splash')).includes('You cannot start Risk & Controls: ' + reason), how);
    }
    t.assert.equal(await page.eval('document.title'), 'Cannot start Risk & Controls · annper Workspace');
    await beforeSelfNavigation(page);
    await page.clickText('Open Operations Hub', { partial: true });
    await page.waitFor(started); await page.settle();
    t.assert.equal(await hash(page), '#/ops', 'the alternative application opens');
  });

  test('Workspace shell: keyboard shortcuts refresh the screen', async t => {
    const page = await t.workspace();
    await page.eval(`window.__refreshing = false; new MutationObserver(() => { if (/Refreshing/.test((document.querySelector('.busy-note') || {}).innerText || '')) window.__refreshing = true; }).observe(document.body, { subtree: true, childList: true, characterData: true })`);
    await page.eval('document.getElementById("screenHost").focus()');
    await page.key('r', { modifiers: 1 });
    t.assert.equal(await page.eval('window.__refreshing'), true, 'Alt+R refreshes the screen');
    t.assert.match(await page.visibleText('#screenHost'), /^Order register/);
  });
};
