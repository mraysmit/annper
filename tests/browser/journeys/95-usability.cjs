'use strict';
// Usability review of 19 December. Measure rendered content and real keyboard focus.
const { studio, commit } = require('../support/studio.cjs');

module.exports = ({ journey }) => {
  journey('W13 Compact usability and recovery', {}, async ({ open, step, ui, assert }) => {
    const page = await open('workspace', '#/ops/orders'), $ = ui(page);
    const button = name => $.role('button', name);
    const grid = $.role('table', 'Order register');
    await step('the first complete order fits on short displays before any scroll', async () => {
      await grid.role('rowheader').hasCount(2);
      for (const [width, height] of [[911,512],[960,540],[683,384]]) {
        await page.resize(width, height);
        await button(/Show summary/).is('visible');
        await grid.role('rowheader', 'ORD-1041').is('in-view');
        await grid.role('checkbox', /ORD-1041/).is('in-view');
        const row = await page.eval('document.querySelector("tbody tr").getBoundingClientRect().toJSON()');
        assert.ok(row.top >= 0 && row.bottom <= height, 'First order must fit vertically at ' + width + ' x ' + height);
      }
      await grid.role('button', /^Owner/i).focus();
      await grid.role('rowheader', 'ORD-1041').is('in-view');
      assert.ok(await page.eval(`(() => {
        const key = document.querySelector('tbody th'), scroller = key.closest('.table-wrap');
        return scroller.scrollLeft > 0 && key.getBoundingClientRect().left >= scroller.getBoundingClientRect().left - 1;
      })()`), 'The order key remains visible after scrolling to Owner');
      await button(/Show summary/).click();
      await button(/Hide summary/).click();
      await button('More').click();
      await page.press('Escape');
    });
    await step('skip to rows places focus on the first selectable order', async () => {
      await button(/Show summary/).focus();
      await page.press('Tab');
      await button('Skip to rows').is('focused');
      await page.press('Enter');
      await grid.role('checkbox', /ORD-1041/).is('focused');
    });
    await step('a collapsed filter can be cleared from zero results or removed by name', async () => {
      const filter = $.role('search', 'Filter Order register');
      for (const value of ['missing-customer','Cobalt']) {
        await button('Filter').click();
        await filter.label('Contains').fill(value);
        await filter.label('Contains').press('Enter');
        await button('Filter (1 active)').click();
        await filter.is('gone');
        const chip = button(new RegExp('Remove filter: Contains ' + value));
        await chip.is('visible');
        if (value === 'Cobalt') await chip.click();
        else await button('Clear filters').click();
        await chip.is('gone');
        await $.role('heading', 'Order register').nth(1).is('focused');
        await grid.role('rowheader').hasCount(2);
      }
    });
    await step('the named customer picker is also available from the field', async () => {
      await button('Add').click();
      const form = $.dialog('Add order');
      await form.role('button','Choose customer').is('visible');
      await form.label('Customer').press('Enter');
      await $.dialog('Look up customer').is('visible');
      await page.press('Escape');
      await form.is('focus-within');
    });
  });

  journey('S8 Compact usability and authoring', {}, async ({ open, step, ui, assert }) => {
    const page = await open('studio'), $ = ui(page), s = studio($);
    const menu = $.role('button','Open administration navigation'), drawer = $.dialog('Studio areas');
    await step('the drawer wraps both directions, returns focus and takes focus to the chosen page', async () => {
      await page.resize(683,384);
      await menu.click();
      await drawer.role('button','Overview').is('focused');
      await drawer.role('button','Close navigation').press('Shift+Tab');
      await drawer.role('button','System').is('focused');
      await page.press('Tab');
      await drawer.role('button','Close navigation').is('focused');
      await page.press('Escape');
      await menu.is('focused');
      await menu.click();
      await drawer.role('button',/^Screen designer/).click();
      await s.main.role('heading','Screen designer').is('focused');
    });
    await step('version and the Publish label remain visible on narrow displays', async () => {
      for (const width of [390,683,960]) {
        await page.resize(width,540);
        await $.label('Application').is('in-view');
        await $.label('Version').is('in-view');
        const publish = $.role('button','Publish configuration');
        await publish.is('in-view');
        await publish.text('Publish').is('in-view');
        assert.equal(await page.eval('document.documentElement.scrollWidth - document.documentElement.clientWidth'),0);
      }
    });
    await step('selecting a screen goes to its caption and List restores the selection', async () => {
      const customer = s.main.role('button',/^Customer records/);
      await customer.click();
      await s.main.label('Caption').is('focused');
      await s.main.label('Caption').hasValue('Customer records');
      await commit(s.main.label('Caption'),'Customer records revised');
      await $.role('button','Undo last configuration change').click();
      await s.main.label('Caption').hasValue('Customer records');
      await $.role('button','Redo configuration change').click();
      await s.main.label('Caption').hasValue('Customer records revised');
      const switcher = s.main.role('group','Designer view');
      await switcher.role('button','Preview').click();
      await s.main.role('region','Screen preview').is('focus-within');
      await switcher.role('button','List').click();
      await customer.is('focused');
    });
  });
};
