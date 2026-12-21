'use strict';
// W12 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): records under contention. Unsaved
// changes when moving on, another user's change, outcomes the service cannot confirm, and the rules of each editing
// screen: a field form, a master-detail screen, a junction screen and a tree. FR-ACC-005, 006, 011, 018.
// Records live in the page's memory, so each pass starts from the sample data.

const { simulateNext, settleOutcome } = require('../support/workspace.cjs');
const { until } = require('../locate.cjs');

module.exports = ({ journey }) => {
  journey('W12 Records under contention', { passes: ['first', 'return'] }, async ({ open, step, ui, assert, clock }) => {
    const page = await open('workspace', '#/ops/customers'), $ = ui(page);
    const nav = name => $.role('navigation', 'Application navigation').role('button', name).first().click();
    // The address the person sees, which follows the record shown.
    const addressIs = want => until(page, 'the address is ' + want, async () => { const got = await page.eval('location.hash'); return { ok: got === want, detail: 'it is ' + got }; });
    const customer = $.role('region', 'Customer records'), customerBar = $.role('toolbar', 'Customer records commands');
    const unsaved = $.role('alertdialog', 'Unsaved changes');

    await step('Previous from the first customer wraps to the last, and each record has its own address', async () => {
      await customer.role('heading', 'Northstar Retail').is('visible');
      await addressIs('#/ops/customers/CUS-001');
      await customerBar.role('button', 'Previous record').click();
      await customer.role('heading', 'Cobalt Energy').is('visible');
      await customer.shows('Record 7 of 7');
      await addressIs('#/ops/customers/CUS-007');
      const deep = ui(await open('workspace', '#/ops/customers/CUS-005'));
      await deep.role('region', 'Customer records').role('heading', 'Vertex Logistics').is('visible');
      await deep.role('region', 'Customer records').shows('Record 5 of 7');
      await page.front();
      await customerBar.role('button', 'Next record').click();
      await customer.role('heading', 'Northstar Retail').is('visible');
    });

    await step('moving to another customer with unsaved changes asks first; Cancel stays and Discard moves on', async () => {
      await customer.label('Telephone').fill('+44 1');
      await customerBar.role('button', 'Next record').click();
      await unsaved.shows('Customer records has unsaved changes');
      await unsaved.role('button', 'Cancel').click();
      await customer.role('heading', 'Northstar Retail').is('visible');
      await customer.label('Telephone').hasValue('+44 1');
      await customerBar.role('button', 'Next record').click();
      await unsaved.role('button', 'Discard').click();
      await customer.role('heading', 'Alpine Systems').is('visible');
      await customerBar.role('button', 'Previous record').click();
      await customer.label('Telephone').hasValue('+44 20 7946 0311');
    });

    await step('a new customer gets the next key from the service, and is deleted after confirmation', async () => {
      await customerBar.role('button', 'Add').click();
      await customer.role('heading', /^New customer/i).is('visible');
      await customer.label('Customer name').fill('Zeta Corp');
      await customer.label('Segment').choose('Small business');
      await customer.label('Region').choose('European Union');
      await customer.label('Email').fill('accounts@zeta.example');
      await customer.label('Credit limit').fill('1000');
      await customer.role('button', 'Choose account manager').click();
      const lookup = $.dialog('Look up account manager');
      await lookup.label('Search by name or reference').type('Patel');
      await lookup.role('button', /^Jay Patel/).click();
      await customerBar.role('button', 'Save').click();
      await customer.role('heading', 'Zeta Corp').is('visible');
      await addressIs('#/ops/customers/CUS-008');
      await customer.shows(/Record \d of 8/);
      await customerBar.role('button', 'Delete').click();
      await $.role('alertdialog', /^Delete/).role('button', 'Delete').click();
      await customer.shows(/Record \d of 7/);
      assert.ok(!(await customer.label('Go to').options()).includes('Zeta Corp'), 'the deleted customer is no longer offered');
    });

    await step('saving over another user\'s change offers Keep and Reload (event)', async () => {
      await customer.label('Go to').choose('Northstar Retail');
      await simulateNext($, 'Conflict');
      await customer.label('Telephone').fill('+44 1');
      await customerBar.role('button', 'Save').click();
      const conflict = customer.role('alert');
      await conflict.shows('Someone else changed this record');
      await conflict.role('heading', 'Someone else changed this record').is('focused');
      await page.press('Enter');
      await customer.label('Telephone').hasValue('+44 1');
      await customerBar.role('button', 'Save').is('disabled');
      await conflict.role('button', 'Keep editing').click();
      await customer.label('Telephone').hasValue('+44 1');
      await customer.label('Credit limit').hasValue('275000');
      await customerBar.role('button', 'Save').click();
      await customerBar.role('button', 'Save').is('disabled');
      await simulateNext($, 'Conflict');
      await customer.label('Telephone').fill('+44 2');
      await customerBar.role('button', 'Save').click();
      await conflict.role('button', 'Discard my changes and reload').click();
      const confirm = $.role('alertdialog', 'Discard your changes?');
      await confirm.role('button', 'Cancel').is('focused');
      await page.press('Enter');
      await customer.label('Telephone').hasValue('+44 2');
      await conflict.role('button', 'Discard my changes and reload').click();
      await confirm.role('button', 'Discard changes').click();
      await conflict.is('gone');
      await customer.label('Telephone').hasValue('+44 1');
    });

    await step('an overlapping change requires a field choice, including after a cancelled review', async () => {
      await simulateNext($, 'Conflict');
      await customer.label('Credit limit').fill('123456');
      await customerBar.role('button', 'Save').click();
      const keep = customer.role('button', 'Keep editing');
      await keep.click();
      const review = $.role('alertdialog', 'Review Credit limit');
      await review.shows(/Original\s*£302,500\.00\s*Latest\s*£332,750\.00\s*Yours\s*£123,456\.00/);
      await review.role('button', 'Cancel').is('focused');
      await review.role('button', 'Cancel').click();
      await customer.label('Credit limit').hasValue('123456');
      await keep.click();
      await review.role('button', 'Use latest').click();
      await customer.label('Credit limit').hasValue('332750');
      await customerBar.role('button', 'Save').is('disabled');
    });

    await step('Use mine keeps the proposed limit as a draft until Save and it survives Refresh', async () => {
      const limit = customer.label('Credit limit'), save = customerBar.role('button', 'Save');
      await simulateNext($, 'Conflict');
      await limit.fill('123456');
      await save.click();
      await customer.role('button', 'Keep editing').click();
      const review = $.role('alertdialog', 'Review Credit limit');
      await review.shows(/Original\s*£332,750\.00\s*Latest\s*£366,025\.00\s*Yours\s*£123,456\.00/);
      await review.role('button', 'Use mine').click();
      await review.is('gone');
      await limit.hasValue('123456');
      await save.is('enabled');
      await save.click();
      await $.role('tab', 'Customer records').is('selected');
      await save.is('disabled');
      await customerBar.role('button', 'Refresh').click();
      await $.text('Data refreshed').first().is('visible');
      await customer.role('heading', 'Northstar Retail').is('visible');
      await limit.hasValue('123456');
      await customer.label('Telephone').hasValue('+44 1');
    });

    await step('an unknown outcome locks the form until a status check settles it (event)', async () => {
      await simulateNext($, 'Unknown outcome', { resolveUnknownAs: 'committed' });
      await customer.label('Telephone').fill('+44 3');
      await customerBar.role('button', 'Save').click();
      await customer.label('Telephone').is('disabled');
      await settleOutcome(customer);
      await $.text('Confirmed: your changes were saved.').first().is('visible');
      await customer.label('Telephone').is('enabled');
      await customer.label('Telephone').hasValue('+44 3');
      await simulateNext($, 'Unknown outcome', { resolveUnknownAs: 'not committed' });
      await customer.label('Telephone').fill('+44 4');
      await customerBar.role('button', 'Save').click();
      await settleOutcome(customer);
      await $.text(/^Confirmed: nothing was saved\./).first().is('visible');
      await $.text('Not saved. Your draft is ready to retry.').is('visible');
      await clock.advance(10000);
      await nav('Inventory by product');
      await $.text('Not saved. Your draft is ready to retry.').is('gone');
      await $.role('tab', 'Customer records unsaved changes').click();
      await $.text('Not saved. Your draft is ready to retry.').is('visible');
      await customer.label('Telephone').hasValue('+44 4');
      await customerBar.role('button', 'Save').click();
      await customerBar.role('button', 'Save').is('disabled');
    });

    await step('a renamed customer is shown by that name on the order register', async () => {
      await customer.label('Go to').choose('Alpine Systems');
      await customer.label('Customer name').fill('Alpine Systems Group');
      await customerBar.role('button', 'Save').click();
      await customer.role('heading', 'Alpine Systems Group').is('visible');
      await nav('Order register');
      await $.role('table', 'Order register').role('row', undefined, { text: /^ORD-1041(?!\d)/ }).shows('Alpine Systems Group');
    });

    const stock = $.role('region', 'Inventory by product'), stockBar = $.role('toolbar', 'Inventory by product commands');
    const core = stock.role('table', 'Operations Core');
    await step('each stock figure is checked, and the whole change is saved together', async () => {
      await nav('Inventory by product');
      await core.label('Available for London').fill('-5');
      await stockBar.role('button', 'Save').click();
      await core.label('Available for London').is('invalid');
      await core.label('Available for London').is('focused');
      await stock.shows('Available must be at least 0.');
      await core.label('Available for London').fill('');
      await stockBar.role('button', 'Save').click();
      await stock.shows('Available is required.');
      await core.label('Available for London').fill('10');
      await core.label('Available for Frankfurt').fill('0');
      await stockBar.role('button', 'Save').click();
      await $.text('Stock changes committed').first().is('visible');
      await stockBar.role('button', 'Save').is('disabled');
      await stock.shows(/Total available\s*63/);
    });

    await step('choosing another product with unsaved stock asks first; Discard drops the change', async () => {
      await core.label('Available for Singapore').fill('7');
      await stock.role('button', 'Risk Monitor Controls').click();
      await unsaved.shows('Inventory by product has unsaved changes');
      await unsaved.role('button', 'Cancel').click();
      await core.label('Available for Singapore').hasValue('7');
      await stock.role('button', 'Risk Monitor Controls').click();
      await unsaved.role('button', 'Discard').click();
      await stock.role('table', 'Risk Monitor').is('visible');
      await stock.role('button', 'Operations Core Platform').click();
      await core.label('Available for Singapore').hasValue('53');
    });

    await step('stock changed by another user can be reloaded or kept, and an unknown outcome is settled (event)', async () => {
      await simulateNext($, 'Conflict');
      await core.label('Available for Frankfurt').fill('70');
      await stockBar.role('button', 'Save').click();
      const conflict = stock.role('alert');
      await conflict.shows('Someone else changed this record');
      await conflict.role('heading', 'Someone else changed this record').is('focused');
      await page.press('Enter');
      await core.label('Available for Frankfurt').hasValue('70');
      await conflict.role('button', 'Reload').click();
      await $.role('alertdialog', 'Discard your changes?').role('button', 'Discard changes').click();
      await core.label('Available for Frankfurt').hasValue('0');
      await simulateNext($, 'Conflict');
      await core.label('Available for Frankfurt').fill('71');
      await stockBar.role('button', 'Save').click();
      await conflict.role('button', 'Keep editing').click();
      await core.label('Available for Frankfurt').hasValue('71');
      await stockBar.role('button', 'Save').click();
      await stockBar.role('button', 'Save').is('disabled');   // saved: an earlier notice may still be showing
      await simulateNext($, 'Unknown outcome', { resolveUnknownAs: 'committed' });
      await core.label('Available for Singapore').fill('40');
      await stockBar.role('button', 'Save').click();
      await core.label('Available for Singapore').is('disabled');
      await settleOutcome(stock);
      await core.label('Available for Singapore').hasValue('40');
      await core.label('Available for Singapore').is('enabled');
    });

    await step('a product\'s own address opens it, and inactive products are marked', async () => {
      const deep = ui(await open('workspace', '#/ops/inventory/PRD-130'));
      await deep.role('region', 'Inventory by product').role('table', 'Data Gateway').is('visible');
      await deep.role('region', 'Inventory by product').role('button', /^Archive Connect Integration · Inactive/).is('visible');
      await page.front();
    });

    const links = $.role('region', 'Customer products'), linksBar = $.role('toolbar', 'Customer products commands');
    await step('inactive products cannot be assigned, saved ones cannot be removed, and Assign all and Remove all keep to that', async () => {
      await nav('Customer products');
      await links.label('Archive Connect Integration · Inactive: cannot be assigned.').is('disabled');
      await links.label('Operations Core Platform · Saved: your role cannot remove it.').is('disabled');
      await links.role('button', 'Assign the ticked products').is('disabled');
      await links.role('button', 'Assign all available products').click();
      await links.label('Risk Monitor Controls · Not yet saved').is('visible');
      await links.label(/^Archive Connect/).is('disabled');
      await links.role('button', 'Remove all assigned products').click();
      await links.label('Risk Monitor Controls').is('visible');
      await links.label('Operations Core Platform · Saved: your role cannot remove it.').is('visible');
      await linksBar.role('button', 'Save').is('disabled');
    });

    await step('typing in a list\'s filter keeps every key, and changing customer with unsaved items asks first', async () => {
      await links.role('searchbox', 'Filter assigned products').type('oper');
      await links.role('searchbox', 'Filter assigned products').hasValue('oper');
      await links.role('searchbox', 'Filter assigned products').is('focused');
      await links.label(/^Insight Analytics/).is('gone');
      await links.label(/^Operations Core/).is('visible');
      await links.role('searchbox', 'Filter assigned products').fill('');
      await links.label('Risk Monitor Controls').check();
      await links.role('button', 'Assign the ticked products').click();
      await links.label('Customer').choose('Alpine Systems Group');   // renamed earlier in the journey
      await unsaved.role('button', 'Cancel').click();
      await links.label('Customer').role('option', 'Northstar Retail').is('selected');
      await links.label('Customer').choose('Alpine Systems Group');   // renamed earlier in the journey
      await unsaved.role('button', 'Discard').click();
      await links.label('Customer').role('option', 'Alpine Systems Group').is('selected');
      await addressIs('#/ops/associations/CUS-002');
    });

    await step('a rejected assignment keeps the draft, and an unknown outcome holds the screen until it is settled (event)', async () => {
      await links.label('Customer').choose('Lumen Partners');
      await links.label(/^Insight Analytics/).check();
      await links.role('button', 'Assign the ticked products').click();
      await simulateNext($, 'Server validation failure');
      await linksBar.role('button', 'Save').click();
      await $.role('region', 'Notifications').text(/Nothing was saved\./).first().is('visible');
      await links.label(/^Insight Analytics Analytics · Not yet saved/).is('visible');
      await simulateNext($, 'Unknown outcome', { resolveUnknownAs: 'committed' });
      await linksBar.role('button', 'Save').click();
      await links.shows('We could not confirm whether your changes were saved');
      await linksBar.role('button', 'Save').is('disabled');
      await links.label(/^Data Gateway/).is('disabled');   // nothing more can be assigned
      await settleOutcome(links);
      await $.text('Confirmed: your changes were saved.').first().is('visible');
      await linksBar.role('button', 'Refresh').click();
      await links.label(/^Insight Analytics Analytics · Saved/).is('visible');
    });

    const regions = $.role('region', 'Regional hierarchy'), tree = regions.role('tree', 'Organization');
    await step('the tree selects with Space, jumps with Home and End, and finds by typing', async () => {
      await nav('Regional hierarchy');
      await tree.role('treeitem', 'Global Operations').focus();
      await page.press('ArrowDown');
      await tree.role('treeitem', 'EMEA').is('focused');
      await page.press('Space');
      await regions.role('heading', 'EMEA').is('visible');
      await page.press('End');
      await tree.role('treeitem', 'Singapore').is('focused');
      await page.press('Home');
      await tree.role('treeitem', 'Global Operations').is('focused');
      await page.press('a');
      await tree.role('treeitem', 'Americas').is('focused');
    });

    await step('a branch folds by its toggle, Refresh keeps the chosen region, and a region\'s address opens it', async () => {
      await tree.role('treeitem', 'EMEA').text('▾', { decorative: true }).click();
      await tree.role('treeitem', 'EMEA').is('collapsed');
      await tree.role('treeitem', 'United Kingdom').is('gone');
      await tree.role('treeitem', 'EMEA').text('▸', { decorative: true }).click();
      await tree.role('treeitem', 'United Kingdom').is('visible');
      await tree.role('treeitem', 'Singapore').click();
      await regions.role('button', 'Refresh').click();
      await regions.role('heading', 'Singapore').is('visible');
      await tree.role('treeitem', 'Singapore').is('selected');
      const deep = ui(await open('workspace', '#/ops/regions/na'));
      const deepTree = deep.role('region', 'Regional hierarchy').role('tree', 'Organization');
      await deepTree.role('treeitem', 'North America').is('selected');
      await deepTree.role('treeitem', 'Americas').is('expanded');
      await deep.role('region', 'Regional hierarchy').role('heading', 'North America').is('visible');
    });
  });
};
