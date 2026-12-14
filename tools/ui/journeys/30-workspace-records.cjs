'use strict';
// W4 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): customer and stock records, on the
// field, master-detail, junction and tree screens. FR-ACC-005, 006, 009, 011.

module.exports = ({ journey }) => {
  journey('W4 Customer and stock records', { passes: ['first', 'return'] }, async ({ open, step, ui, assert }) => {
    const page = await open('workspace', '#/ops/customers'), $ = ui(page);
    const screen = $.role('region', 'Customer records'), toolbar = $.role('toolbar', 'Customer records commands');

    await step('the record form moves between records', async () => {
      await screen.role('heading', 'Northstar Retail').is('visible');
      await toolbar.role('button', 'Next record').click();
      await screen.role('heading', 'Alpine Systems').is('visible');
      await screen.label('Customer name').hasValue('Alpine Systems');
      await screen.label('Go to').choose('Cobalt Energy');
      await screen.role('heading', 'Cobalt Energy').is('visible');
      await toolbar.role('button', 'Previous record').click();
      await screen.role('heading', 'Meridian Health').is('visible');
      await screen.label('Go to').choose('Northstar Retail');
      await screen.role('heading', 'Northstar Retail').is('visible');
    });

    await step('invalid values are reported on their fields, and nothing is saved', async () => {
      await screen.label('Customer name').fill('');
      await screen.label('Email').fill('not an address');
      await screen.label('Credit limit').fill('-5');
      await toolbar.role('button', 'Save').click();
      await screen.label('Customer name').is('invalid');
      await screen.label('Email').is('invalid');
      await screen.label('Credit limit').is('invalid');
      assert.match((await screen.label('Customer name').state()).description, /required/i);
      assert.match((await screen.label('Email').state()).description, /email/i);
      assert.match((await screen.label('Credit limit').state()).description, /0|negative|less/i);
    });

    await step('corrected values save, with a value list, a lookup and a tick box', async () => {
      await screen.label('Customer name').fill('Northstar Retail Group');
      await screen.label('Email').fill('o.neil-smith+ops@northstar.example');
      await screen.label('Credit limit').fill('260000');
      await screen.label('Segment').choose('Mid-market');
      await screen.label('Active customer').uncheck();
      await screen.label('Account manager').hasValue('Maya Chen');
      await screen.role('button', 'Look up Account manager').click();
      const lookup = $.dialog('Look up account manager');
      await lookup.label('Search by name or reference').type('Patel');
      await lookup.role('status').shows('1 match');
      await lookup.role('button', /^Jay Patel/).click();
      await lookup.is('gone');
      await screen.label('Account manager').hasValue('Jay Patel');
      await toolbar.role('button', 'Save').click();
      await screen.role('heading', 'Northstar Retail Group').is('visible');
      await toolbar.role('button', 'Save').is('disabled');
      await toolbar.role('button', 'Refresh').click();
      await screen.label('Email').hasValue('o.neil-smith+ops@northstar.example');
      await screen.label('Segment').role('option', 'Mid-market').is('selected');
      await screen.label('Active customer').is('unchecked');
      await screen.label('Account manager').hasValue('Jay Patel');
    });

    await step('the form is worked with the keyboard alone', async () => {
      await screen.label('Customer name').focus();
      await page.press('Tab');
      await screen.label('Segment').is('focused');
      await page.press('Tab');
      await screen.label('Region').is('focused');
      await page.press('Tab');
      await screen.label('Email').is('focused');
      await page.press('Tab');
      await screen.label('Telephone').is('focused');
      await page.type('+44 20 7946 0999');
      await toolbar.role('button', 'Save').is('enabled');
      await page.press('Control+s');
      await toolbar.role('button', 'Save').is('disabled');
      await screen.label('Telephone').hasValue('+44 20 7946 0999');
    });

    const nav = name => $.role('navigation', 'Application navigation').role('button', name).first().click();
    const stock = $.role('region', 'Inventory by product');
    await step('moving through the products changes the stock shown for each', async () => {
      await nav('Inventory by product');
      await $.role('tab', 'Inventory by product').is('selected');
      await stock.role('table', 'Operations Core').role('rowheader', 'London').is('visible');
      await stock.role('button', 'Insight Analytics Analytics').click();
      await stock.role('table', 'Insight Analytics').is('visible');
      await stock.role('table', 'Operations Core').is('gone');
      await $.role('toolbar', 'Inventory by product commands').role('button', 'Next record').click();
      await stock.role('table', 'Risk Monitor').is('visible');
    });

    await step('a stock row is edited and saved', async () => {
      const table = stock.role('table', 'Risk Monitor'), london = table.label('Available for London');
      const before = Number(await london.readValue());
      await london.fill(String(before + 7));
      await $.role('toolbar', 'Inventory by product commands').role('button', 'Save').click();
      await $.role('toolbar', 'Inventory by product commands').role('button', 'Save').is('disabled');
      await $.role('toolbar', 'Inventory by product commands').role('button', 'Refresh').click();
      await table.label('Available for London').hasValue(String(before + 7));
    });

    const links = $.role('region', 'Customer products'), linksBar = $.role('toolbar', 'Customer products commands');
    await step('a product is assigned to a customer, unassigned before saving, and assigned and saved', async () => {
      await nav('Customer products');
      await $.role('tab', 'Customer products').is('selected');
      await links.label('Risk Monitor Controls').check();
      await links.role('button', 'Assign the ticked products').click();
      await links.label('Risk Monitor Controls · Not yet saved').check();
      await links.role('button', 'Remove the ticked products').click();
      await links.label('Risk Monitor Controls').check();
      await links.role('button', 'Assign the ticked products').click();
      await linksBar.role('button', 'Save').click();
      await links.label('Risk Monitor Controls · Saved: your role cannot remove it.').is('disabled');
      await linksBar.role('button', 'Save').is('disabled');
    });

    const regions = $.role('region', 'Regional hierarchy'), tree = regions.role('tree', 'Organization');
    await step('the region tree collapses, expands and shows the chosen node\'s detail', async () => {
      await nav('Regional hierarchy');
      await regions.role('button', 'Collapse all').click();
      await tree.role('treeitem', 'EMEA').is('gone');
      await tree.role('treeitem', 'Global Operations').is('collapsed');
      await regions.role('button', 'Expand all').click();
      await tree.role('treeitem', 'EMEA').is('expanded');
      await tree.role('treeitem', 'European Union').click();
      await tree.role('treeitem', 'European Union').is('selected');
      await regions.role('heading', 'European Union').is('visible');
      await regions.shows(/Parent\s*EMEA/);
    });

    await step('the tree is worked with the arrow keys', async () => {
      await tree.role('treeitem', 'European Union').press('ArrowUp');
      await tree.role('treeitem', 'United Kingdom').is('focused');
      await page.press('ArrowLeft');
      await tree.role('treeitem', 'EMEA').is('focused');
      await page.press('ArrowLeft');
      await tree.role('treeitem', 'EMEA').is('collapsed');
      await tree.role('treeitem', 'United Kingdom').is('gone');
      await page.press('ArrowRight');
      await tree.role('treeitem', 'United Kingdom').is('visible');
      await page.press('Enter');
      await regions.role('heading', 'EMEA').is('visible');
    });
  });
};
