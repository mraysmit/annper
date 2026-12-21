'use strict';
// Configuration-change runs after W3 (test design, section 6). Each opens a copy of the prototypes with one change
// to workspace-sample.js, in the session W3 left: its saved filter "Cobalt orders" is stored against the original.
const path = require('node:path');

const original = path.resolve(__dirname, '..', '..', '..', 'prototype', 'annper-web-mockup.html');
const after = 'W3 Working the order register', file = 'workspace-sample.js';
const editor = config => config.applications.find(a => a.id === 'ops').roles.find(r => r.id === 'operations-editor');
const orders = config => config.screenDefinitions.orders;

module.exports = ({ change }) => {
  const register = $ => ({ grid: $.role('table', 'Order register'), toolbar: $.role('toolbar', 'Order register commands') });
  const readingStillWorks = async (step, $) => step('reading still works', async () => {
    const { grid, toolbar } = register($);
    await grid.role('rowheader', 'ORD-1041').is('visible');
    await toolbar.role('button', 'Refresh').click();
    await grid.role('rowheader', 'ORD-1036').is('visible');
  });

  // FR-ACC-008: each protected capability removed from Alex's role in turn.
  change('W3 change: insert is removed from the role', { after, file, edit: config => { editor(config).permissions.orders.insert = false; } }, async ({ open, step, ui, clock }) => {
    const $ = ui(await open('workspace', '#/ops/orders')), { toolbar } = register($);
    await step('Add is gone from the toolbar, and Alt+N adds nothing', async () => {
      await toolbar.role('button', 'Refresh').is('visible');
      await toolbar.role('button', 'Add').is('gone');
      await toolbar.role('button', 'Refresh').press('Alt+n');
      await clock.advance(1000);
      await $.dialog('Add order').is('gone');
    });
    await readingStillWorks(step, $);
  });

  change('W3 change: update is removed from the role', { after, file, edit: config => { editor(config).permissions.orders.update = false; } }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace', '#/ops/orders')), { grid, toolbar } = register($);
    await step('Edit is gone from the toolbar', async () => {
      await grid.label('Select order ORD-1041').check();
      await toolbar.role('button', 'Delete').is('enabled');
      await toolbar.role('button', 'Edit').is('gone');
    });
    await readingStillWorks(step, $);
  });

  change('W3 change: delete is removed from the role', { after, file, edit: config => { editor(config).permissions.orders.delete = false; } }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace', '#/ops/orders')), { grid, toolbar } = register($);
    await step('Delete is gone from the toolbar', async () => {
      await grid.label('Select order ORD-1041').check();
      await toolbar.role('button', 'Edit').is('enabled');
      await toolbar.role('button', 'Delete').is('gone');
    });
    await readingStillWorks(step, $);
  });

  change('W3 change: export is removed from the role', { after, file, edit: config => { editor(config).permissions.orders.export = false; } }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace', '#/ops/orders')), { toolbar } = register($);
    await step('Export is gone from the toolbar, and Export all has nothing to export', async () => {
      await toolbar.role('button', 'Print').is('visible');
      await toolbar.role('button', 'Export').is('gone');
      await $.role('toolbar', 'Global commands').role('button', 'Export all').click();
      const box = $.role('alertdialog', 'Nothing to export');
      await box.shows('Open at least one of those screens first.');
      await box.press('Escape');
      await box.is('gone');
    });
    await readingStillWorks(step, $);
  });

  change('W3 change: print is removed from the role', { after, file, edit: config => { editor(config).permissions.orders.print = false; } }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace', '#/ops/orders')), { toolbar } = register($);
    await step('Print is gone from the toolbar', async () => {
      await toolbar.role('button', 'Export').is('visible');
      await toolbar.role('button', 'Print').is('gone');
    });
    await readingStillWorks(step, $);
  });

  // Finding 1 of the test design: a saved filter's criterion on a field that is gone is ignored, and reported.
  change('W3 change: a field used by a saved filter is removed', { after, file, edit: config => {
    orders(config).criteria = orders(config).criteria.filter(c => c.id !== 'filterText');
  } }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace', '#/ops/orders')), { grid, toolbar } = register($);
    await step('the saved filter applies without that criterion, and says so', async () => {
      await toolbar.role('button', 'Filter').click();
      const filter = $.role('search', 'Filter Order register');
      await filter.label('Contains').is('gone');
      await filter.label('Saved filters').choose('Cobalt orders');
      await $.text('Part of the saved filter was not applied').is('visible');
      await $.text('1 criterion in "Cobalt orders" referred to a field this screen no longer has, so it was ignored. The rest of the filter was applied.').is('visible');
      await grid.role('rowheader', 'ORD-1041').is('visible');
      await grid.role('rowheader', 'ORD-1036').is('visible');
    });
    await step('the report is dismissed', async () => {
      await $.role('button', 'Dismiss').click();
      await $.text('Part of the saved filter was not applied').is('gone');
    });
  });

  change('W3 change: a value-list entry used by a record is removed', { after, file, edit: config => {
    config.valueLists['order-status'] = config.valueLists['order-status'].filter(v => v.value !== 'Confirmed');
  } }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace', '#/ops/orders')), { grid, toolbar } = register($);
    await step('the record keeps its value, shown as no longer listed', async () => {
      await grid.role('row', undefined, { text: /^ORD-1036(?!\d)/ }).shows(/Confirmed no longer listed/);
    });
    await step('the edit form keeps the value, marked no longer listed', async () => {
      await grid.label('Select order ORD-1036').check();
      await toolbar.role('button', 'Edit').click();
      const form = $.dialog(/^Edit order/);
      await form.label('Status').role('option', 'Confirmed (no longer listed)').is('selected');
      await form.role('button', 'Cancel').click();
      await form.is('gone');
    });
  });

  change('W3 change: a caption and a field label are changed', { after, file, edit: config => {
    orders(config).caption = 'Customer orders';
    orders(config).fields.find(f => f.id === 'owner').label = 'Account owner';
  } }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace', '#/ops/orders'));
    await step('the new caption names the tab, the heading, the table and the commands', async () => {
      await $.role('tab', 'Customer orders').is('selected');
      await $.role('region', 'Customer orders').role('heading', 'Customer orders').hasCount(2);   // the screen's heading and the table's
      await $.role('table', 'Customer orders').is('visible');
      await $.role('toolbar', 'Customer orders commands').is('visible');
    });
    await step('the new field label heads the column and labels the form field', async () => {
      await $.role('table', 'Customer orders').role('button', 'ACCOUNT OWNER').is('visible');
      await $.role('table', 'Customer orders').label('Select order ORD-1041').check();
      await $.role('toolbar', 'Customer orders commands').role('button', 'Edit').click();
      await $.dialog(/^Edit order/).label('Account owner').hasValue('Alex Smith');
    });
    await step('the copied validation script reports the changed field label', async () => {
      const form = $.dialog(/^Edit order/);
      await form.label('Account owner').fill('');
      await form.role('button', 'Save changes').click();
      await form.shows('Account owner is required');
      await form.label('Account owner').is('invalid');
      await form.label('Account owner').fill('Alex Smith');
      await form.role('button', 'Cancel').click();
      await form.is('gone');
    });
  });

  // Design section 15.6: field policies of the person's role.
  change('W3 change: a field is made unreadable, and another read-only, for the role', { after, file, edit: config => {
    editor(config).fieldPolicies = [{ screenId: 'orders', fieldId: 'owner', read: false, write: false }, { screenId: 'orders', fieldId: 'amount', read: true, write: false }];
  } }, async ({ open, step, ui, assert, download }) => {
    const page = await open('workspace', '#/ops/orders'), $ = ui(page), { grid, toolbar } = register($);
    await step('the unreadable field is gone from the grid and the view settings', async () => {
      await grid.role('button', 'AMOUNT').is('visible');
      await grid.role('button', 'OWNER').is('gone');
      assert.doesNotMatch(await grid.readText(), /Alex Smith|Jay Patel/);
      await toolbar.role('button', 'Customise view').click();
      await $.dialog('Customise view: Order register').label('Amount').is('visible');
      await $.dialog('Customise view: Order register').label('Owner').is('gone');
      await $.dialog('Customise view: Order register').role('button', 'Cancel').click();
    });
    await step('the form leaves out the unreadable field and shows the read-only one unchangeable', async () => {
      await grid.label('Select order ORD-1041').check();
      await toolbar.role('button', 'Edit').click();
      const form = $.dialog(/^Edit order/);
      await form.label('Status').is('visible');
      await form.label('Owner').is('gone');
      await form.shows('£31,500.00');
      await form.label('Amount').is('gone');
      await form.role('button', 'Cancel').click();
      await form.is('gone');
    });
    await step('export and print leave out the unreadable field', async () => {
      await toolbar.role('button', 'Export').click();
      const link = $.role('region', 'Background jobs').role('link', /^Download order-register-/);
      const exported = await download(() => link.click());
      assert.match(exported.text, /ORD-1041/);
      assert.doesNotMatch(exported.text, /Owner|Alex Smith|Jay Patel/);
      await toolbar.role('button', 'Print').click();
      const preview = $.dialog('Print document: Order register');
      await preview.shows('ORD-1041');
      const printed = await preview.readText();
      assert.match(printed, /For Alex Smith/);   // the person printing, in the heading
      assert.doesNotMatch(printed.replace('For Alex Smith', ''), /Owner|Alex Smith|Jay Patel/);
      await preview.role('button', 'Close').click();
    });
  });

  // Design section 16: saved view settings that refer to a removed field are ignored and reported; Reset restores
  // the published defaults. The layout is saved against the original first, as the person would have.
  change('W3 change: a grid field used by the saved layout is removed', { after, file, edit: config => {
    orders(config).fields = orders(config).fields.filter(f => f.id !== 'owner');
  } }, async ({ open, step, ui }) => {
    await step('a layout is saved that sorts on Owner and groups by Product', async () => {
      const $ = ui(await open(original, '#/ops/orders'));
      await $.role('toolbar', 'Order register commands').role('button', 'Customise view').click();
      const customise = $.dialog('Customise view: Order register');
      await customise.label('Sort by').choose('Owner');
      await customise.label('Group rows by').choose('Product');
      await customise.role('button', 'Apply').click();
      await customise.is('gone');
    });
    const $ = ui(await open('workspace', '#/ops/orders')), { grid, toolbar } = register($);
    await step('the screen opens, keeps the grouping, and reports the settings not applied', async () => {
      await $.text('Some saved view settings were not applied').is('visible');
      await $.text(/^\d+ saved settings? referred to something this screen no longer has, so (it was|they were) ignored\.$/).is('visible');
      await grid.shows(/Operations Core/);
      await grid.role('button', 'OWNER').is('gone');
    });
    await step('Reset to defaults restores the published layout', async () => {
      await toolbar.role('button', 'Customise view').click();
      await $.dialog('Customise view: Order register').role('button', 'Reset to defaults').click();
      await $.dialog('Customise view: Order register').is('gone');
      await grid.role('rowheader').hasCount(2);
      await grid.role('rowheader').first().shows('ORD-1041');
    });
  });
};
