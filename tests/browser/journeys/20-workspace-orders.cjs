'use strict';
// W3 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): working the order register.
// FR-ACC-005, 007, 010, 011, 012, 014. Orders live in the page's memory, so each pass starts from the sample data;
// what the person saved (filters, layout) is stored and carries into the returning pass.

const { otherUserChangesAnOrder } = require('../support/workspace.cjs');

module.exports = ({ journey }) => {
  journey('W3 Working the order register', { passes: ['first', 'return'] }, async ({ open, step, ui, visit, assert, download }) => {
    const page = await open('workspace', '#/ops/orders'), $ = ui(page), first = visit === 'first';
    const grid = $.role('table', 'Order register');
    const orders = async () => {
      const names = [];
      for (let i = 0, n = await grid.role('rowheader').count(); i < n; i++) names.push((await grid.role('rowheader').nth(i).readText()).match(/^ORD-\d+/)[0]);   // a row header can also carry a state chip
      return names;
    };
    const shows = async (...wanted) => {
      await grid.role('rowheader').hasCount(wanted.length);
      assert.deepEqual(await orders(), wanted);
    };
    const filter = $.role('search', 'Filter Order register');
    let added;

    await step('the register lists the orders in the person\'s region only', async () => {
      await shows('ORD-1041', 'ORD-1036');
      await grid.shows(/European Union.*European Union/);
      assert.doesNotMatch(await grid.readText(), /United Kingdom|North America|Asia Pacific/);
    });

    await step('an order is added, and the service gives its key and audit stamp', async () => {
      await $.role('toolbar', 'Order register commands').role('button', 'Add').click();
      const form = $.dialog('Add order');
      await form.shows('Order Assigned when saved');
      await form.role('button', 'Choose customer').click();
      const lookup = $.dialog('Look up customer');
      await lookup.label('Search by name or reference').type('Alpine');
      await lookup.role('status').shows('1 match');
      await lookup.role('button', /^Alpine Systems/).click();
      await form.label('Customer').hasValue('Alpine Systems');
      await form.label('Region').choose('European Union');
      await form.label('Product').choose('Insight Analytics');
      await form.label('Order date').type('10092026');
      await form.label('Amount').fill('1234.5');
      await form.label('Status').choose('Pending');
      await form.label('Owner').fill("Test O'Owner");
      await form.role('button', 'Add order').click();
      await form.is('gone');
      await grid.role('rowheader').hasCount(3);
      added = (await orders()).find(id => !['ORD-1041', 'ORD-1036'].includes(id));
      assert.match(added, /^ORD-\d+$/);
      const row = grid.role('row', undefined, { text: new RegExp('^' + added + '(?!\\d)') });
      await row.shows(/Alpine Systems European Union Insight Analytics 10 Sept 2026 £1,234\.50 .*Pending Test O'Owner 07 Sept 2026, 09:0\d BST/);
    });

    await step('a text filter keeps the matching orders', async () => {
      await $.role('button', 'Filter').click();
      await filter.label('Contains').fill('Cobalt');
      await filter.label('Contains').press('Enter');
      await shows('ORD-1036');
    });

    await step('status and date criteria combine', async () => {
      await filter.role('button', 'Clear filter').click();
      await shows(added, 'ORD-1041', 'ORD-1036');
      await filter.label('Status').choose('Pending');
      await shows(added, 'ORD-1041');
      await filter.label('Ordered on or after').type('01092026');
      await shows(added);
      await filter.role('button', 'Clear filter').click();
      await shows(added, 'ORD-1041', 'ORD-1036');
    });

    await step(first ? 'a filter is saved under a name' : 'the filter saved last time is offered', async () => {
      if (first) {
        await filter.label('Contains').fill('Cobalt');
        await filter.label('Contains').press('Enter');
        await shows('ORD-1036');
        await filter.role('button', 'Save this filter…').click();
        const naming = $.dialog('Save this filter');
        await naming.role('textbox').first().fill('Cobalt orders');
        await naming.role('button', 'Save filter').click();
        await naming.is('gone');
        await $.text('Filter "Cobalt orders" saved').is('visible');
        await filter.role('button', 'Clear filter').click();
        await shows(added, 'ORD-1041', 'ORD-1036');
      }
      await filter.label('Saved filters').choose('Cobalt orders');
      await shows('ORD-1036');
      await filter.label('Contains').hasValue('Cobalt');
      await filter.role('button', 'Clear filter').click();
      await shows(added, 'ORD-1041', 'ORD-1036');
      await $.role('toolbar', 'Order register commands').role('button', 'Filter').click();
      await filter.is('gone');
    });

    await step('search finds the matches and moves between them', async () => {
      await $.role('toolbar', 'Order register commands').role('button', 'Search').click();
      const search = $.role('search', 'Search Order register');
      await search.role('searchbox', 'Find').type('Alpine');
      await search.role('status').shows(/1 of 2/);
      await search.role('button', 'Next ›').click();
      await search.role('status').shows(/2 of 2/);
      await search.role('button', 'Close search').click();
      await search.is('gone');
    });

    await step('a column heading sorts, and a second click reverses it', async () => {
      await grid.role('button', 'AMOUNT').click();
      await grid.role('button', /^AMOUNT ?, SORTED ASCENDING$/).is('visible');
      await shows(added, 'ORD-1041', 'ORD-1036');
      await grid.role('button', /^AMOUNT/).click();
      await grid.role('button', /^AMOUNT ?, SORTED DESCENDING$/).is('visible');
      await shows('ORD-1036', 'ORD-1041', added);
    });

    const customise = $.dialog('Customise view: Order register');
    await step('the view sorts on two columns and groups rows', async () => {
      await $.role('toolbar', 'Order register commands').role('button', 'Customise view').click();
      await customise.label('Sort by').choose('Status');
      await customise.label('Direction 1').choose('Ascending');
      await customise.label('Then by').first().choose('Amount');
      await customise.label('Direction 2').choose('Descending');
      await customise.role('button', 'Apply').click();
      await customise.is('gone');
      await shows('ORD-1036', 'ORD-1041', added);
      await $.role('toolbar', 'Order register commands').role('button', 'Customise view').click();
      await customise.label('Group rows by').choose('Status');
      await customise.role('button', 'Apply').click();
      await customise.is('gone');
      await grid.shows(/Confirmed.*ORD-1036.*Pending.*ORD-1041/);
    });

    await step('the layout is kept across a reload', async () => {
      await page.reload();
      await shows('ORD-1036', 'ORD-1041');
      await grid.shows(/Confirmed.*ORD-1036.*Pending.*ORD-1041/);
    });

    await step('Reset to defaults restores the published layout', async () => {
      await $.role('toolbar', 'Order register commands').role('button', 'Customise view').click();
      await customise.role('button', 'Reset to defaults').click();
      await customise.is('gone');
      await shows('ORD-1041', 'ORD-1036');
      assert.doesNotMatch(await grid.readText(), /Confirmed.*ORD-1036.*Pending/);
    });

    const toolbar = $.role('toolbar', 'Order register commands');
    const row = id => grid.role('row', undefined, { text: new RegExp('^' + id + '(?!\\d)') });
    const select = async id => { await grid.label('Select order ' + id).check(); await toolbar.role('button', 'Edit').is('enabled'); };
    await step('an order in the person\'s region is edited and saved', async () => {
      await select('ORD-1041');
      await toolbar.role('button', 'Edit').click();
      const form = $.dialog(/^Edit order/);
      await form.label('Owner').hasValue('Alex Smith');
      await form.label('Owner').fill('Sam Okafor-Smith');
      await form.role('button', 'Save changes').click();
      await form.is('gone');
      await row('ORD-1041').shows('Sam Okafor-Smith');
    });

    await step('another user\'s change shows at the next automatic refresh, marked Updated (event)', async () => {
      await otherUserChangesAnOrder($, 'ORD-1041 changed to version 3.');
      await row('ORD-1041').shows('£31,500.00');
      await $.text(/^Auto-refresh in \d+ s$/).is('visible');
      await row('ORD-1041').shows('£34,650.00', { within: 31000 });
      await row('ORD-1041').shows('Updated');
    });

    await step('automatic refresh is switched off', async () => {
      await $.role('button', 'Pause auto-refresh every 30 seconds').click();
      await $.text('Auto-refresh is off').is('visible');
    });

    await step('saving over another user\'s change reports the conflict and offers the choices (event)', async () => {
      await otherUserChangesAnOrder($, 'ORD-1041 changed to version 4.');
      await select('ORD-1041');
      await toolbar.role('button', 'Edit').click();
      const form = $.dialog(/^Edit order/);
      await form.label('Owner').fill('Mine');
      await form.role('button', 'Save changes').click();
      const conflict = form.role('alert');
      await conflict.shows('Someone else changed this record');
      await conflict.shows('Your changes have not been saved and nothing has been overwritten.');
      await conflict.shows('Amount is now £38,115.00');
      await conflict.role('button', 'Keep editing').is('visible');
      await conflict.role('button', 'Discard my changes and reload').click();
      await $.role('alertdialog', 'Discard your changes?').role('button', 'Discard changes').click();
      await conflict.is('gone');
      await form.label('Owner').hasValue('Sam Okafor-Smith');
      await form.label('Amount').hasValue('38115');
      await form.role('button', 'Cancel').click();
      await form.is('gone');
    });

    await step('an order is deleted after confirmation', async () => {
      await grid.label('Select order ORD-1041').uncheck();
      await select('ORD-1036');
      await toolbar.role('button', 'Delete').click();
      const confirm = $.role('alertdialog', 'Delete 1 order?');
      await confirm.shows('ORD-1036');
      await confirm.role('button', 'Delete').click();
      await confirm.is('gone');
      await shows('ORD-1041');
    });

    await step('Refresh reloads the register, and automatic refresh is switched back on', async () => {
      await toolbar.role('button', 'Refresh').click();
      await shows('ORD-1041');
      await row('ORD-1041').shows('£38,115.00');
      await $.role('button', 'Resume auto-refresh every 30 seconds').click();
      await $.text('Auto-refresh in 30 s').is('visible');
    });

    await step('Export runs as a background job and gives a file of the rows the person sees', async () => {
      await toolbar.role('button', 'Export').click();
      const job = $.role('region', 'Background jobs').role('region', 'Export: Order register');
      await job.role('progressbar', 'Export progress').is('visible');
      const link = job.role('link', 'Download order-register-2026-09-07.fods');
      await link.is('visible');
      const file = await download(() => link.click());
      assert.equal(file.name, 'order-register-2026-09-07.fods');
      assert.match(file.text, /ORD-1041/);
      assert.match(file.text, /Sam Okafor-Smith/);
      assert.doesNotMatch(file.text, /ORD-1036|ORD-1042|United Kingdom/);
    });

    await step('Print shows a print document of the register, and prints it', async () => {
      await toolbar.role('button', 'Print').click();
      const preview = $.dialog('Print document: Order register');
      await preview.role('heading', 'Order register').is('visible');
      await preview.shows('Operations Hub');
      await preview.shows('ORD-1041');
      await preview.shows('1 row');
      await preview.role('button', 'Print').click();
      assert.equal(await page.eval('__printed'), 1);
      await preview.role('button', 'Close').click();
      await preview.is('gone');
      await toolbar.role('button', 'Print').is('focused');
    });
  });
};
