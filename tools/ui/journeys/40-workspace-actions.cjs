'use strict';
// W5 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): an action and a chart.
// FR-ACC-005, 009, 014, 018. The service's failures are external events, armed through Prototype tools.
const { simulateNext, settleOutcome } = require('../support/workspace.cjs');

module.exports = ({ journey, change }) => {
  journey('W5 Actions and charts', { passes: ['first', 'return'] }, async ({ open, step, ui, assert, download }) => {
    const page = await open('workspace', '#/ops/repricing'), $ = ui(page);
    const action = $.role('region', 'Repricing action');
    const run = () => $.role('toolbar', 'Repricing action commands').role('button', 'Run action').click();
    const fillIn = async percentage => {
      await action.label('Region').choose('European Union');
      await action.label('Adjustment percentage').fill(percentage);
      await action.label('Business reason').fill("Q3 price review — agreed with O'Neil & Co (ref. 7/2026)");
    };

    await step('the action checks its inputs on the form before anything is sent', async () => {
      await action.label('Adjustment percentage').hasValue('2.5');
      await action.label('Effective date').hasValue('2026-09-07');
      await action.label('Adjustment percentage').fill('25');
      await run();
      await action.label('Region').is('invalid');
      await action.label('Adjustment percentage').is('invalid');
      await action.label('Business reason').is('invalid');
      assert.match((await action.label('Adjustment percentage').state()).description, /20/);
      await action.role('heading', 'Nothing to show yet').is('visible');
    });

    const confirmation = $.role('alertdialog', 'Repricing action: confirm');
    const confirmRun = async () => {
      await run();
      await confirmation.shows('Region European Union Adjustment percentage 3.5 Effective date 07 Sept 2026');
      await confirmation.shows('This changes data and cannot be undone from this screen.');
      await confirmation.role('button', 'Run action').click();
      await confirmation.is('gone');
    };

    await step('declining the confirmation runs nothing', async () => {
      await fillIn('3.5');
      await run();
      await confirmation.role('button', 'Do not run').click();
      await confirmation.is('gone');
      await action.role('heading', 'Nothing to show yet').is('visible');
    });

    await step('the action runs after confirmation and reports its result', async () => {
      await confirmRun();
      await action.shows('Completed ✓ Committed Adjustment scheduled Region European Union Adjustment 3.5% Effective date 07 Sept 2026 Active products affected 4 Reference');
      await action.role('heading', 'Nothing to show yet').is('gone');
    });

    await step('a rule broken on the service is reported on its field, and nothing is committed (event)', async () => {
      await simulateNext($, 'Server validation failure');
      await confirmRun();
      await action.label('Adjustment percentage').is('invalid');
      assert.match((await action.label('Adjustment percentage').state()).description, /not accepted by a business rule on the service/);
    });

    await step('an unknown outcome is reported, and a status check settles it (event)', async () => {
      await simulateNext($, 'Unknown outcome', { resolveUnknownAs: 'committed' });
      await confirmRun();
      await action.shows(/could not confirm/i);
      await action.role('button', 'Check status').click();
      await action.role('button', 'Check status').click();
      await $.text('Confirmed: your changes were saved.').is('visible');
      await action.shows(/Completed ✓ Committed Adjustment scheduled .* Reference act-\d+-\d+$/);
    });

    await step('a data error rolls the action back and gives a support reference (event)', async () => {
      await simulateNext($, 'Data error');
      await confirmRun();
      await action.shows(/Failed The action did not complete Nothing was changed\. You can run it again\. Support reference corr-\d+-\d+$/);
    });

    await step('a running action is cancelled, and nothing is changed', async () => {
      await confirmRun();
      await action.role('progressbar', 'Progress of the action').is('visible');
      await action.role('button', 'Cancel').click();
      await action.shows(/Cancelled/);
      await action.shows(/Nothing was changed/);
    });

    await step('a refused action fails, and says the person is no longer allowed (event)', async () => {
      await simulateNext($, 'Forbidden');
      await confirmRun();
      await action.shows(/Failed The action did not complete/);
      await $.role('region', 'Notifications').text(/no longer allowed/).first().is('visible');
    });

    await step('an outcome found not committed lets the action be run again (event)', async () => {
      await simulateNext($, 'Unknown outcome', { resolveUnknownAs: 'not committed' });
      await confirmRun();
      await $.role('toolbar', 'Repricing action commands').role('button', 'Run action').is('disabled');
      await settleOutcome(action);
      await $.text(/^Confirmed: nothing was saved\./).first().is('visible');
      await $.role('toolbar', 'Repricing action commands').role('button', 'Run action').is('enabled');
    });

    const sales = $.role('region', 'Sales performance');
    await step('the chart follows its criteria, with the values behind it as a table', async () => {
      await $.role('navigation', 'Application navigation').role('button', 'Sales performance').first().click();
      await sales.role('image', 'Jan, Actual sales: £318,000.00').is('visible');
      await sales.label('Period').choose('Last 3 months');
      await sales.role('image', 'Jan, Actual sales: £318,000.00').is('gone');
      await sales.role('image', 'Sep, Target: £300,000.00').is('visible');
      const table = sales.role('table', 'Actual against target: values behind the chart');
      await table.role('rowheader').hasCount(3);
      await table.shows(/Jul.*Aug.*Sep/);
    });

    await step('the chart\'s values export to a file', async () => {
      await $.role('toolbar', 'Sales performance commands').role('button', 'Export').click();
      const link = $.role('region', 'Background jobs').role('link', /^Download sales-performance-/);
      const file = await download(() => link.click());
      assert.match(file.text, /Sep/);
      assert.match(file.text, /247000|247,000/);
    });
  });

  // FR-ACC-008: execute removed from the role. Repricing grants nothing else, so the screen is no longer the person's.
  change('W5 change: execute is removed from the role', { after: 'W5 Actions and charts', file: 'workspace-sample.js', edit: config => {
    config.applications.find(a => a.id === 'ops').roles.find(r => r.id === 'operations-editor').permissions.repricing.execute = false;
  } }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace', '#/ops/repricing'));
    await step('the action is not offered, and its address opens nothing', async () => {
      await $.role('heading', 'You do not have access to this screen').is('visible');
      await $.role('navigation', 'Application navigation').role('button', 'Regional hierarchy').is('visible');
      await $.role('navigation', 'Application navigation').role('button', 'Repricing action').is('gone');
      await $.role('button', 'Run action').is('gone');
    });
  });
};
