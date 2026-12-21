'use strict';
// W10 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): finding the way round the Workspace
// with the keyboard, the pointer and the browser's own address, Back and Forward. FR-ACC-003, 004, 007, 019.
// Every layout change a step makes is undone by the end, so the returning pass starts as the first did.

module.exports = ({ journey }) => {
  journey('W10 Finding the way', { passes: ['first', 'return'] }, async ({ open, step, ui, assert }) => {
    const page = await open('workspace', '#/ops/orders'), $ = ui(page);
    const nav = $.role('navigation', 'Application navigation'), tabs = $.role('tablist', 'Open screens');
    const address = () => page.eval('location.hash');   // the address the person sees
    const base = (await page.eval('location.href')).split('#')[0];
    const userMenu = $.role('button', /^User menu for .*Alex Smith/);

    await step('Tab first reaches the skip link, which takes the keyboard to the screen', async () => {
      await tabs.role('tab', 'Order register').is('selected');
      await page.press('Tab');
      await $.role('link', 'Skip to main content').is('focused');
      await page.press('Enter');
      await $.role('tabpanel', 'Order register').is('focused');
    });

    await step('the status bar names the version, the person, the locale and the time zone, and shows the connection', async () => {
      await $.role('contentinfo').shows('Operations Hub 2026.09.2 · Alex Smith · en-GB · Europe/London');
      await $.role('banner').role('status').shows('Connected');
    });

    await step('opening a screen that is already open brings its tab forward, without a second tab', async () => {
      await nav.role('button', 'Customer records').click();
      await nav.role('button', 'Regional hierarchy').click();
      await tabs.role('tab').hasCount(3);
      await nav.role('button', 'Customer records').click();
      await tabs.role('tab', 'Customer records').is('selected');
      await tabs.role('tab').hasCount(3);
      assert.equal(await address(), '#/ops/customers/CUS-001');
      assert.equal(await page.eval('document.title'), 'Customer records · Operations Hub · annper Workspace');
    });

    await step('Home shows the application\'s welcome page and keeps the tabs open', async () => {
      await $.role('button', /^annper Workspace .* home$/).click();
      await $.text('Orders, customers, inventory and operational analytics. Choose a screen to begin.').is('visible');
      assert.equal(await address(), '#/ops');
      await tabs.role('tab').hasCount(3);
      await tabs.role('tab', 'Regional hierarchy').click();
      await $.role('region', 'Regional hierarchy').is('visible');
    });

    await step('the navigation is worked with the keyboard: arrows, groups, type-ahead, Home, End and Enter', async () => {
      const group = name => nav.role('button', name);
      await group(/^Daily work$/i).focus();
      await page.press('ArrowDown');
      await nav.role('button', 'Order register').is('focused');
      await page.press('ArrowRight');
      await nav.role('button', 'Add Order register to My shortcuts').is('focused');
      await page.press('ArrowLeft');
      await nav.role('button', 'Order register').is('focused');
      await page.press('ArrowLeft');
      await group(/^Daily work$/i).is('focused');
      await page.press('ArrowLeft');
      await group(/^Daily work$/i).is('collapsed');
      await nav.role('button', 'Order register').is('gone');
      await page.press('ArrowRight');
      await group(/^Daily work$/i).is('expanded');
      await page.press('r');
      await nav.role('button', 'Repricing action').is('focused');
      await page.press('End');
      await nav.role('button', 'Sales performance').is('focused');
      await page.press('Home');
      await group(/^My shortcuts$/i).is('focused');
      await page.press('Enter');
      await group(/^My shortcuts$/i).is('collapsed');
      await page.press('Enter');
      await group(/^My shortcuts$/i).is('expanded');
      await nav.role('button', 'Inventory by product').focus();
      await page.press('Enter');
      await tabs.role('tab', 'Inventory by product').is('selected');
      await $.role('tabpanel', 'Inventory by product').is('focused');
      assert.equal(await address(), '#/ops/inventory/PRD-100');
    });

    await step('a group and the navigation rail collapse by pointer, and stay so after a reload', async () => {
      await nav.role('button', /^Business tools$/i).click();
      await nav.role('button', /^Business tools$/i).is('collapsed');
      await nav.role('button', 'Repricing action').is('gone');
      await $.role('button', 'Collapse navigation to icons').click();
      await $.role('button', 'Expand navigation').is('pressed');
      await page.reload();
      await $.role('button', 'Expand navigation').is('pressed');
      await nav.role('button', /^Business tools$/i).is('collapsed');
      await $.role('button', 'Expand navigation').click();
      await $.role('button', 'Collapse navigation to icons').is('unpressed');
      await nav.role('button', /^Business tools$/i).click();
      await nav.role('button', 'Repricing action').is('visible');
    });

    await step('the navigation is resized with the keyboard and by dragging its edge', async () => {
      const edge = $.role('separator', 'Resize navigation'), width = async () => (await edge.state()).value;
      await edge.focus();
      const before = await width();
      await page.press('ArrowRight');
      await page.press('ArrowRight');
      assert.ok(await width() > before, 'the Right arrow widens the navigation');
      await page.press('Home');
      assert.equal(await width(), 210, 'Home narrows it to its least width');
      await edge.drag(60, 0);
      assert.ok(await width() > 210, 'dragging the edge widens it');
      await page.reload();
      assert.ok(await width() > 210, 'the width is kept');
      await edge.focus();
      await page.press('Home');
    });

    await step('a screen\'s heading pins it, and Alt+Arrow moves a shortcut', async () => {
      await nav.role('button', 'Add Sales performance to My shortcuts').click();
      await nav.role('button', 'Order register').click();   // a reload left only the addressed screen open
      await $.role('region', 'Order register').role('button', /^Add to My shortcuts$/).click();
      await $.role('region', 'Order register').role('button', /^In My shortcuts$/).is('pressed');
      await nav.role('button', 'Remove Order register from My shortcuts').first().is('visible');
      await nav.role('button', 'Sales performance').first().press('Alt+ArrowDown');
      await nav.role('button', 'Move Sales performance down').is('disabled');
      await nav.role('button', 'Remove Sales performance from My shortcuts').first().click();
      await nav.role('button', 'Remove Order register from My shortcuts').first().click();
      await $.text('Nothing pinned yet. Use ☆ beside a screen to add it here.').is('visible');
    });

    await step('an address opens its screen and record, and Back and Forward follow the addresses', async () => {
      await page.goto(base + '#/ops/customers/CUS-002');
      await tabs.role('tab', 'Customer records').is('selected');
      await $.role('region', 'Customer records').label('Customer name').hasValue('Alpine Systems');
      await page.goto(base + '#/ops/inventory');
      await $.role('region', 'Inventory by product').role('table', 'Operations Core').is('visible');
      assert.equal(await address(), '#/ops/inventory/PRD-100', 'the address is completed with the record shown');
      await page.goto(base + '#/risk/risks');
      await $.label('Switch application').role('option', 'Risk & Controls').is('selected');
      await tabs.role('tab', 'Risk register').is('selected');
      await page.back();
      await $.label('Switch application').role('option', 'Operations Hub').is('selected');
      await tabs.role('tab', 'Inventory by product').is('selected');
      await page.forward();
      await tabs.role('tab', 'Risk register').is('selected');
      await $.label('Switch application').choose('Operations Hub');
      await tabs.role('tab', 'Order register').is('selected');
    });

    await step('switching application with unsaved changes asks first, and Cancel keeps everything', async () => {
      await nav.role('button', 'Customer records').click();
      await $.role('region', 'Customer records').label('Telephone').fill('+44 20 7946 0002');
      await $.label('Switch application').choose('Risk & Controls');
      const ask = $.role('alertdialog', 'Unsaved changes');
      await ask.shows('Save or discard them before switching application, or cancel to go back.');
      await page.press('Escape');
      await ask.is('gone');
      await $.label('Switch application').role('option', 'Operations Hub').is('selected');
      await $.label('Switch application').is('focused');
      await $.role('region', 'Customer records').label('Telephone').hasValue('+44 20 7946 0002');
      await $.label('Switch application').choose('Risk & Controls');
      await ask.role('button', 'Discard').click();
      await tabs.role('tab', 'Risk register').is('selected');
      await $.role('contentinfo').shows('Risk & Controls 2026.08.3');
      await $.label('Switch application').choose('Operations Hub');
      await $.role('region', 'Order register').is('visible');
    });

    await step('the user menu opens, moves and closes by pointer and keyboard', async () => {
      const menu = $.role('menu', 'User menu');
      await userMenu.click();
      await userMenu.is('expanded');
      await menu.role('menuitem', 'About').is('focused');
      await menu.role('menuitem').hasCount(6);
      await page.press('End');
      await menu.role('menuitem', 'Sign out').is('focused');
      await page.press('ArrowDown');
      await menu.role('menuitem', 'About').is('focused');
      await page.press('Escape');
      await menu.is('gone');
      await userMenu.is('focused');
      await page.press('Enter');
      await menu.is('visible');
      await page.press('Tab');
      await menu.is('gone');
      await userMenu.click();
      await $.role('region', 'Order register').role('heading', 'Order register').first().click();
      await menu.is('gone');
      await userMenu.click();
      await userMenu.click();
      await menu.is('gone');
    });

    await step('F1 opens Help from anywhere, and closing it returns the keyboard to where it was', async () => {
      await $.role('tabpanel', 'Order register').focus();
      await page.press('F1');
      const help = $.dialog('Help');
      await help.shows('Finding your way');
      await help.role('button', 'Close: Help').click();
      await help.is('gone');
      await $.role('tabpanel', 'Order register').is('focused');
    });

    await step('Alt+R refreshes the screen', async () => {
      await $.role('tabpanel', 'Order register').focus();
      await page.press('Alt+r');
      await $.text(/Refreshing/).first().is('visible');
      await $.text(/Refreshing/).is('gone');
      await $.role('region', 'Order register').role('table', 'Order register').is('visible');
    });

    await step('with no theme chosen, the Workspace follows the system\'s dark or light setting', async () => {
      await page.prefers('dark');
      await page.reload();
      await $.role('button', 'Theme: switch to light').is('visible');
      await userMenu.click();
      await $.role('menuitem', 'Use light theme').is('visible');
      await page.press('Escape');
      await page.prefers('light');
      await page.reload();
      await $.role('button', 'Theme: switch to dark').is('visible');
    });

    await step('reloading with unsaved changes asks the browser to confirm leaving the page', async () => {
      await nav.role('button', 'Customer records').click();
      await $.role('region', 'Customer records').label('Telephone').fill('+44 20 7946 0003');
      const asked = page.dialogs.length;
      await page.reload();   // the person confirms leaving
      assert.deepEqual(page.dialogs.slice(asked).map(d => d.split(':')[0]), ['beforeunload'], 'the browser asked before leaving');
      await $.role('region', 'Customer records').label('Telephone').hasValue('+44 20 7946 0311');
    });

    await step('support staff list the requests behind the screen and search them', async () => {
      const supportPage = await open('workspace', '#/ops/orders?support=1'), support = ui(supportPage);
      await support.role('button', /^User menu for .*Alex Smith/).click();
      await support.role('menuitem', 'Diagnostics (support)').click();
      const diagnostics = support.dialog('Diagnostics (support)');
      await diagnostics.shows('3 requests shown. Values, secrets and row contents are never shown here.');
      await diagnostics.role('table', 'Request lineage').shows(/load: the query ok allowed corr-[0-9a-f]{4}-0003 2026\.09\.2/);
      await diagnostics.role('searchbox', 'Find by correlation ID or operation ID').is('focused');
      await supportPage.type('nomatch');
      await diagnostics.shows('0 requests shown');
      await supportPage.press('Escape');
      await diagnostics.is('gone');
      await support.role('button', /^User menu for .*Alex Smith/).is('focused');
      await support.role('toolbar', 'Global commands').role('button', 'About').click();
      await support.dialog('About annper Workspace').role('button', 'Diagnostics').click();
      await diagnostics.is('visible');
    });

    await step('anyone else asking for the diagnostics is told they are for support staff only', async () => {
      const other = ui(await open('workspace', '#/ops/orders?do=diagnostics'));
      await other.role('region', 'Notifications').shows('Diagnostics are available to support staff only.');
      await other.role('dialog', 'Diagnostics (support)').is('gone');
    });
  });
};
