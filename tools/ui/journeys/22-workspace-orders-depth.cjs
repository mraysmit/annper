'use strict';
// W11 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): the order register in depth: paging
// and selection, the order form's checks, every outcome a save can have, failed loads, saved filters, the browse
// selector, the column layout, background jobs and the printed document. FR-ACC-005, 007, 010, 011, 014, 018.
// Orders live in the page's memory, so each pass starts from the sample data; layout changes are reset at the end.

const { simulateNext, otherUserChangesAnOrder, settleOutcome } = require('../support/workspace.cjs');

module.exports = ({ journey }) => {
  journey('W11 The order register in depth', { passes: ['first', 'return'] }, async ({ open, step, ui, assert, clock, download }) => {
    const page = await open('workspace', '#/ops/orders'), $ = ui(page);
    const register = $.role('region', 'Order register'), grid = $.role('table', 'Order register');
    const toolbar = $.role('toolbar', 'Order register commands');
    const row = id => grid.role('row', undefined, { text: new RegExp('^' + id + '(?!\\d)') });
    const box = id => grid.label('Select order ' + id);
    // Ticks one order and clears every other tick on the page.
    const only = async id => {
      for (let i = 0, n = await grid.role('checkbox').count(); i < n; i++) {
        const tick = grid.role('checkbox').nth(i), { name, checked } = await tick.state();
        if (name === 'Select order ' + id) await tick.check(); else if (checked) await tick.uncheck();
      }
    };
    const edit = async id => {
      await only(id);
      await toolbar.role('button', 'Edit').click();
      return $.dialog('Edit order ' + id);
    };
    const footer = () => register.text(/^Showing \d+–\d+ of \d+/).first().readText();

    // Automatic refresh would take the simulated responses meant for the person's own requests, so it is switched off
    // for this journey (W3 covers it) and back on at the end: the choice is stored.
    await step('automatic refresh is switched off', async () => {
      await $.role('button', 'Pause auto-refresh every 30 seconds').click();
      await $.text('Auto-refresh is off').is('visible');
    });

    await step('Edit and Delete follow the selection, and a click on a row selects only that row', async () => {
      await toolbar.role('button', 'Edit').is('disabled');
      await toolbar.role('button', 'Delete').is('disabled');
      await box('ORD-1041').check();
      await register.shows('2 rows · 1 selected');
      await toolbar.role('button', 'Edit').is('enabled');
      await grid.label('Select all rows on this page').check();
      await register.shows('2 rows · 2 selected');
      await toolbar.role('button', 'Edit').is('disabled');
      await toolbar.role('button', 'Delete').is('enabled');
      await grid.role('rowheader', 'ORD-1036').click();
      await register.shows('2 rows · 1 selected');
      await box('ORD-1036').is('checked');
      await box('ORD-1041').is('unchecked');
    });

    await step('the order form reports missing and invalid values on their fields, and saves once they are put right', async () => {
      const form = await edit('ORD-1041');
      await form.label('Amount').fill('');
      await form.label('Owner').fill('');
      await form.role('button', 'Save changes').click();
      await form.shows('Amount is required');
      await form.shows('Owner is required');
      await form.label('Amount').is('focused');
      await form.label('Amount').is('invalid');
      await form.label('Amount').fill('-5');
      await form.label('Owner').fill('Alex Smith');
      await form.role('button', 'Save changes').click();
      await form.label('Amount').is('invalid');
      await form.label('Amount').fill('50000');
      await form.role('button', 'Save changes').click();
      await form.is('gone');
      await $.text('Order ORD-1041 saved').first().is('visible');
      await row('ORD-1041').shows('£50,000.00');
    });

    await step('an order outside the person\'s region is refused, and the Region field says why', async () => {
      await toolbar.role('button', 'Add').click();
      const form = $.dialog('Add order');
      await form.role('button', 'Choose customer').click();
      const lookup = $.dialog('Look up customer');
      await lookup.label('Search by name or reference').type('Alpine');
      await lookup.role('button', /^Alpine Systems/).click();
      await form.label('Region').choose('United Kingdom');
      await form.label('Product').choose('Insight Analytics');
      await form.label('Order date').type('10092026');
      await form.label('Amount').fill('100');
      await form.label('Status').choose('Pending');
      await form.label('Owner').fill('Alex Smith');
      await form.role('button', 'Add order').click();
      await form.shows('You can only add or change orders where Region is EU.');
      await form.label('Region').is('invalid');
      await form.role('button', 'Cancel').click();
      await $.role('alertdialog', 'Unsaved changes').role('button', 'Discard').click();
      await form.is('gone');
      await grid.role('rowheader').hasCount(2);
    });

    await step('closing a changed order asks to save, discard or go back', async () => {
      const form = await edit('ORD-1036');
      await form.label('Owner').fill('Someone Else');
      await form.role('button', 'Cancel').click();
      const ask = $.role('alertdialog', 'Unsaved changes');
      await ask.shows('You have changed this order');
      await ask.role('button', 'Cancel').click();
      await ask.is('gone');
      await form.label('Owner').hasValue('Someone Else');
      await page.press('Escape');
      await ask.role('button', 'Discard').click();
      await form.is('gone');
      await row('ORD-1036').shows('Jay Patel');
    });

    const addOrder = async amount => {
      await toolbar.role('button', 'Add').click();
      const form = $.dialog('Add order');
      await form.role('button', 'Choose customer').click();
      const lookup = $.dialog('Look up customer');
      await lookup.label('Search by name or reference').type('Alpine');
      await lookup.role('button', /^Alpine Systems/).click();
      await form.label('Region').choose('European Union');
      await form.label('Product').choose('Insight Analytics');
      await form.label('Order date').type('10092026');
      await form.label('Amount').fill(String(amount));
      await form.label('Status').choose('Pending');
      await form.label('Owner').fill('Test Owner');
      await form.role('button', 'Add order').click();
      await form.is('gone');
    };
    await step('orders beyond a page are paged, and the page size is changed', async () => {
      for (let i = 0; i < 4; i++) await addOrder(1000 + i);
      await grid.role('rowheader').hasCount(5);
      assert.equal(await footer(), 'Showing 1–5 of 6');
      await register.role('button', 'Next page').click();
      await grid.role('rowheader').hasCount(1);
      assert.equal(await footer(), 'Showing 6–6 of 6');
      await register.role('button', 'Next page').is('disabled');
      await register.role('button', 'Previous page').click();
      assert.equal(await footer(), 'Showing 1–5 of 6');
      await register.label('Rows per page').choose('10');
      await grid.role('rowheader').hasCount(6);
      assert.equal(await footer(), 'Showing 1–6 of 6');
    });

    await step('deleting an order another user has just changed deletes nothing, and the problem waits behind a dialog until dismissed (event)', async () => {
      // The newest order is first in the service's data, so it is the one the other user changes.
      const newest = (await grid.role('rowheader').nth(0).readText()).match(/^ORD-\d+/)[0];
      await otherUserChangesAnOrder($, `${newest} changed to version 2.`);
      await only(newest);
      await toolbar.role('button', 'Delete').click();
      await $.role('alertdialog', 'Delete 1 order?').role('button', 'Delete').click();
      await $.role('region', 'Notifications').text(/Nothing was deleted: at least one of the selected records/).first().is('visible');
      await row(newest).is('visible');
      // A problem about the page waits while a dialog is open, rather than cover the dialog's buttons.
      const problem = $.role('region', 'Notifications').text(/Nothing was deleted: at least one of the selected records/).first();
      await $.role('toolbar', 'Global commands').role('button', 'About').click();
      await problem.is('gone');
      await $.dialog('About annper Workspace').role('button', 'Close').click();
      await problem.is('visible');
      const dismiss = $.role('region', 'Notifications').role('button', /^Dismiss message: Nothing was deleted/);
      await dismiss.click();
      await dismiss.is('gone');
    });

    await step('an unknown save outcome holds new work until a status check shows it was saved (event)', async () => {
      await simulateNext($, 'Unknown outcome', { resolveUnknownAs: 'committed' });
      const form = await edit('ORD-1041');
      await form.label('Owner').fill('Unknown Then Saved');
      await form.role('button', 'Save changes').click();
      await form.is('gone');
      await register.shows(/could not confirm whether your changes were saved/i);
      await toolbar.role('button', 'Add').is('disabled');
      await settleOutcome(register);
      await $.text('Confirmed: your changes were saved.').first().is('visible');
      await row('ORD-1041').shows('Unknown Then Saved');
      await toolbar.role('button', 'Add').is('enabled');
    });

    await step('an outcome found not saved reopens the draft for another save (event)', async () => {
      await simulateNext($, 'Unknown outcome', { resolveUnknownAs: 'not committed' });
      const form = await edit('ORD-1041');
      await form.label('Owner').fill('Second Attempt');
      await form.role('button', 'Save changes').click();
      await form.is('gone');
      await settleOutcome(register);
      await form.label('Owner').hasValue('Second Attempt');   // the reopened form holds the page, so the notice behind it is not reachable
      await form.role('button', 'Save changes').click();
      await form.is('gone');
      await row('ORD-1041').shows('Second Attempt');
    });

    await step('a rule broken on the service keeps the form open with the problem, and a second save succeeds (event)', async () => {
      await simulateNext($, 'Server validation failure');
      const form = await edit('ORD-1041');
      await form.label('Owner').fill('Validated');
      await form.role('button', 'Save changes').click();
      await form.shows(/not accepted by a business rule on the service/);
      await form.role('button', 'Save changes').click();
      await form.is('gone');
      await row('ORD-1041').shows('Validated');
    });

    await step('a data error keeps the form and its draft, and nothing is saved (event)', async () => {
      await simulateNext($, 'Data error');
      const form = await edit('ORD-1041');
      await form.label('Owner').fill('Data Error');
      await form.role('button', 'Save changes').click();
      await $.text(/The change failed and nothing was saved\. Support reference: corr-\d+-\d+\./).is('visible');
      await form.label('Owner').hasValue('Data Error');
      await form.role('button', 'Cancel').click();
      await $.role('alertdialog', 'Unsaved changes').role('button', 'Discard').click();
      await form.is('gone');
      await row('ORD-1041').shows('Validated');
    });

    await step('a slow save keeps the form busy until the service answers, and saves once (event)', async () => {
      await simulateNext($, 'Slow response');
      const form = await edit('ORD-1041');
      await form.label('Owner').fill('Slow');
      await form.role('button', 'Save changes').click();
      await form.role('button', 'Save changes').is('disabled');
      await clock.advance(20000);
      await form.is('visible');
      await form.role('button', 'Save changes').is('disabled');
      await form.is('gone', { within: 60000 });
      await row('ORD-1041').shows('Slow');
    });

    await step('a definition withdrawn while saving reopens the draft once checked against the current version (event)', async () => {
      await simulateNext($, 'Definition withdrawn');
      const form = await edit('ORD-1036');
      await form.label('Owner').fill('Jay Patel-Withdrawn');
      await form.role('button', 'Save changes').click();
      await form.is('gone');
      await register.shows('Save is unavailable');
      await row('ORD-1036').shows('Jay Patel');
      await register.role('button', 'Check against the current version').click();
      await form.label('Owner').hasValue('Jay Patel-Withdrawn');
      await form.role('button', 'Save changes').click();
      await form.is('gone');
      await row('ORD-1036').shows('Jay Patel-Withdrawn');
    });

    const filter = $.role('search', 'Filter Order register');
    await step('a saved filter is applied again and deleted', async () => {
      await toolbar.role('button', 'Filter').click();
      await filter.label('Status').choose('Confirmed');
      await filter.label('Region').choose('European Union');
      await grid.role('rowheader').hasCount(1);
      await filter.role('button', 'Save this filter…').click();
      const naming = $.dialog('Save this filter');
      await naming.role('textbox').first().fill('EU confirmed');
      await naming.role('button', 'Save filter').click();
      await naming.is('gone');
      await filter.role('button', 'Clear filter').click();
      await grid.role('rowheader').hasCount(6);
      await filter.label('Saved filters').choose('EU confirmed');
      await grid.role('rowheader').hasCount(1);
      await filter.label('Status').role('option', 'Confirmed').is('selected');
      await filter.role('button', 'Delete saved filter').click();
      assert.ok(!(await filter.label('Saved filters').options()).includes('EU confirmed'), 'the deleted filter is no longer offered');
      await filter.role('button', 'Clear filter').click();
      await filter.role('button', 'Look up Customer').click();
      const lookup = $.dialog('Look up customer');
      await lookup.label('Search by name or reference').type('Cobalt');
      await lookup.role('button', /^Cobalt Energy/).click();
      await grid.role('rowheader').hasCount(1);
      await filter.role('button', 'Clear filter').click();
      await filter.label('Hide cancelled orders').check();
      await grid.role('rowheader').hasCount(6);
      await filter.role('button', 'Clear filter').click();
      await toolbar.role('button', 'Filter').click();
      await filter.is('gone');
    });

    await step('a customer lookup that finds nothing says so, and the browse selector picks a customer', async () => {
      await toolbar.role('button', 'Add').click();
      const form = $.dialog('Add order');
      await form.role('button', 'Choose customer').click();
      const lookup = $.dialog('Look up customer');
      await lookup.label('Search by name or reference').type('zzz');
      await lookup.role('status').shows(/^No /);
      await lookup.label('Search by name or reference').fill('cob');
      await lookup.role('button', /^Cobalt Energy/).click();
      await form.label('Customer').hasValue('Cobalt Energy');
      await form.role('button', 'Browse customer records…').click();
      const browse = $.dialog('Customer records: select');
      await browse.label(/Alpine Systems/).check();
      await browse.role('button', 'Select').click();
      await browse.is('gone');
      await form.label('Customer').hasValue('Alpine Systems');
      await form.role('button', 'Cancel').click();
      await $.role('alertdialog', 'Unsaved changes').role('button', 'Discard').click();
      await form.is('gone');
    });

    await step('Shift with a click on a column heading adds a second sort key', async () => {
      await grid.role('button', /^STATUS/).click();
      await grid.role('button', /^OWNER/).click({ modifiers: 8 });
      await grid.role('button', /^STATUS ?, SORTED ASCENDING, PRIORITY 1$/).is('visible');
      await grid.role('button', /^OWNER ?, SORTED ASCENDING, PRIORITY 2$/).is('visible');
    });

    const customise = $.dialog('Customise view: Order register');
    await step('Customise view hides and moves columns, and no setting it shows starts out invalid', async () => {
      await toolbar.role('button', 'Customise view').click();
      for (const column of ['Order', 'Customer', 'Region', 'Product', 'Order date', 'Amount', 'Status', 'Owner', 'Updated'])
        assert.equal((await customise.label(`Width of ${column} in pixels`).state()).invalid, 'false', `the width of ${column} is valid as published`);
      await customise.label('Owner').uncheck();
      await customise.role('button', 'Move Amount up').click();
      await customise.role('button', 'Apply').click();
      await customise.is('gone');
      await grid.role('columnheader', /^OWNER/).is('gone');
      assert.match(await grid.role('row').first().readText(), /PRODUCT\s+AMOUNT\s+ORDER DATE/i, 'Amount now comes before Order date');
      await toolbar.role('button', 'Customise view').click();
      await customise.role('button', 'Reset to defaults').click();
      await customise.is('gone');
      await grid.role('columnheader', /^OWNER/).is('visible');
    });

    await step('an export is cancelled while it runs, and finished jobs are dismissed', async () => {
      await toolbar.role('button', 'Export').click();
      const job = $.role('region', 'Background jobs').role('region', 'Export: Order register');
      await job.role('button', 'Cancel').click();
      await job.shows('Cancelled before the file was produced.');
      await job.role('button', 'Dismiss').click();
      await job.is('gone');
    });

    await step('printing shows only the print document, and the print address opens it', async () => {
      await toolbar.role('button', 'Print').click();
      const preview = $.dialog('Print document: Order register');
      await preview.is('visible');
      await page.media('print');
      await preview.role('heading', 'Order register').is('visible');
      await preview.role('button', 'Print').is('gone');   // the print bar is not printed
      await $.role('navigation', 'Application navigation').is('gone');
      await page.media('');
      await preview.role('button', 'Close').click();
      await preview.is('gone');
      const printing = ui(await open('workspace', '#/ops/orders?view=print'));
      await printing.dialog('Print document: Order register').role('heading', 'Order register').is('visible');
    });

    await step('Export all gathers every open screen into one workbook', async () => {
      await $.role('navigation', 'Application navigation').role('button', 'Sales performance').first().click();
      await $.role('region', 'Sales performance').role('table', 'Actual against target: values behind the chart').is('visible');
      await $.role('toolbar', 'Global commands').role('button', 'Export all').click();
      const job = $.role('region', 'Background jobs').role('region', 'Export all: Operations Hub');
      await job.shows(/Ready: 2 sheets/);
      const file = await download(() => job.role('link', /^Download ops-export-all-/).click());
      assert.match(file.text, /table:name="Order register"/);
      assert.match(file.text, /table:name="Sales performance"/);
      await job.role('button', 'Dismiss').click();
      await job.is('gone');
      await $.role('tab', 'Order register').click();
    });

    await step('a refresh cut off by a lost connection pauses the screen, and Retry carries on (event)', async () => {
      await simulateNext($, 'Connection lost');
      await toolbar.role('button', 'Refresh').click();
      await $.role('banner').role('status').shows('Connection lost');
      await $.text(/cannot reach the service, so this screen is paused/).first().is('visible');
      await $.role('button', 'Retry').first().click();
      await $.role('banner').role('status').shows('Connected');
      await register.text('Refreshing…').is('gone');   // the interrupted refresh is sent again, and finishes
      await row('ORD-1041').is('visible');
    });

    await step('a load that fails says so, and Retry loads the register again (event)', async () => {
      await simulateNext($, 'Data error');
      await toolbar.role('button', 'Refresh').click();
      const failed = $.role('region', 'The data for this screen could not be loaded');
      await grid.is('gone');
      await failed.role('button', 'Retry').click();
      await failed.is('gone');
      await row('ORD-1041').is('visible');
    });

    await step('a refused load shows nothing of the register (event)', async () => {
      await simulateNext($, 'Forbidden');
      await toolbar.role('button', 'Refresh').click();
      await $.role('region', 'You do not have access to this screen').is('visible');
      await grid.is('gone');
    });

    await step('after a reload the register is back, and automatic refresh is switched on again', async () => {
      await page.reload();
      await row('ORD-1041').is('visible');
      await $.role('button', 'Resume auto-refresh every 30 seconds').click();
      await $.text('Auto-refresh in 30 s').is('visible');
    });
  });
};
