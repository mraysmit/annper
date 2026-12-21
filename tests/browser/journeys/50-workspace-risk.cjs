'use strict';
// W6 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): the risk manager's work in Risk &
// Controls, reached by switching application in the session. FR-ACC-005.

module.exports = ({ journey }) => {
  journey('W6 Risk manager', { passes: ['first', 'return'] }, async ({ open, step, ui, assert }) => {
    const page = await open('workspace', '#/ops/orders'), $ = ui(page);
    const register = $.role('region', 'Risk register'), toolbar = $.role('toolbar', 'Risk register commands');
    const grid = register.role('table', 'Risk register');
    const row = id => grid.role('row', undefined, { text: new RegExp('^' + id + '(?!\\d)') });

    await step('switching to Risk & Controls opens the risk register, with the commands the role allows', async () => {
      await $.label('Switch application').choose('Risk & Controls');
      await $.role('tab', 'Risk register').is('selected');
      await grid.role('rowheader', 'RSK-021').is('visible');
      await toolbar.role('button', 'Add').is('visible');
      await toolbar.role('button', 'Delete').is('gone');
    });

    await step('a risk is edited and saved', async () => {
      await grid.label('Select risk RSK-019').check();
      await toolbar.role('button', 'Edit').click();
      const form = $.dialog(/^Edit risk/);
      await form.label('Risk title').hasValue('Market data provider latency');
      await form.label('Rating').choose('High');
      await form.label('Status').choose('Active');
      await form.label('Next review').type('01102026');
      await form.role('button', 'Save changes').click();
      await form.is('gone');
      await row('RSK-019').shows(/Market data provider latency .*High .*01 Oct 2026 .*Active/);
    });

    await step('a risk\'s title takes no more than 120 characters, and its next review is required', async () => {
      await grid.label('Select risk RSK-019').uncheck();
      await grid.label('Select risk RSK-021').check();
      await toolbar.role('button', 'Edit').click();
      const form = $.dialog(/^Edit risk/);
      await form.label('Risk title').fill('x'.repeat(130));
      assert.equal((await form.label('Risk title').readValue()).length, 120, 'the field stops at 120 characters');
      await form.label('Next review').focus();   // a date is cleared a part at a time: day, month, year
      for (let i = 0; i < 3; i++) { await page.press('Backspace'); await page.press('Tab'); }
      await form.label('Next review').hasValue('');
      await form.role('button', 'Save changes').click();
      await form.shows('Next review is required.');
      await form.label('Next review').is('invalid');
      await form.label('Risk title').fill('Manual pricing override (edited)');
      await form.label('Next review').type('20122026');
      await form.role('button', 'Save changes').click();
      await form.is('gone');
      await row('RSK-021').shows('Manual pricing override (edited)');
    });

    await step('a new risk is added with the next key', async () => {
      await toolbar.role('button', 'Add').click();
      const form = $.dialog('Add risk');
      await form.label('Risk title').fill('New supplier concentration');
      await form.label('Category').choose((await form.label('Category').options()).find(o => o && !/^Select/.test(o)));
      await form.label('Rating').choose('Low');
      await form.label('Owner').fill('Risk Owner');
      await form.label('Next review').type('05012027');
      await form.label('Status').choose('Active');
      await form.role('button', 'Add risk').click();
      await form.is('gone');
      await row('RSK-022').shows('New supplier concentration');
    });

    const filter = $.role('search', 'Filter Risk register');
    await step('the register filters by typed text, rating, status and review date', async () => {
      await toolbar.role('button', 'Filter').click();
      await filter.label('Contains').type('ma');
      await filter.label('Contains').hasValue('ma');
      await filter.label('Contains').is('focused');
      const narrowed = await grid.role('rowheader').count();
      assert.ok(narrowed >= 1 && narrowed < 5, `typing narrows the list (${narrowed} shown)`);
      await filter.role('button', 'Clear filter').click();
      for (const [label, choice] of [['Rating', 'High'], ['Status', 'Monitoring']]) {
        await filter.label(label).choose(choice);
        for (let i = 0, n = await grid.role('row').count(); i < n; i++) {
          const text = await grid.role('row').nth(i).readText();
          if (/^RSK-/.test(text)) assert.match(text, new RegExp(choice, 'i'), `${label} ${choice}: ${text}`);
        }
        await filter.role('button', 'Clear filter').click();
      }
      await filter.label('Review due on or before').type('20092026');
      const due = await grid.role('rowheader').count();
      assert.ok(due < 5, `the review date narrows the list (${due} shown)`);
      await filter.role('button', 'Clear filter').click();
      await toolbar.role('button', 'Filter').click();
      await filter.is('gone');
    });

    const check = $.role('region', 'Run limit check');
    const runCheck = async () => {   // a check changes nothing, so it asks for no confirmation
      await $.role('toolbar', 'Run limit check commands').role('button', 'Run action').click();
      await check.shows(/Running/);
      await $.role('alertdialog').is('gone');
    };
    await step('a position within its desk limit passes the check', async () => {
      await $.role('navigation', 'Application navigation').role('button', 'Run limit check').first().click();
      await check.label('Position value').hasValue('850000');
      await check.label('Desk').choose('London Rates');
      await check.label('Jurisdiction').choose('United Kingdom');
      await runCheck();
      await check.shows('Completed ✓ Pass Within limit Desk London Rates Position value £850,000.00 Limit £1,000,000.00 Headroom £150,000.00 Jurisdiction United Kingdom As-of date 06 Sept 2026 Reference');
    });

    await step('a position over its desk limit is reported as a breach', async () => {
      await check.label('Position value').fill('1200000');
      await runCheck();
      await check.shows('Completed ▲ Breach Limit breached Desk London Rates Position value £1,200,000.00 Limit £1,000,000.00 Excess £200,000.00');
    });
  });
};
