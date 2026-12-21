'use strict';
// W7 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): working across tabs and windows.
// FR-ACC-004, 006, 007, 019.

module.exports = ({ journey }) => {
  journey('W7 Working across windows', { passes: ['first', 'return'] }, async ({ open, step, ui, assert }) => {
    const page = await open('workspace', '#/ops/orders'), $ = ui(page);
    const nav = name => $.role('navigation', 'Application navigation').role('button', name).first().click();
    const tabs = $.role('tablist', 'Open screens');

    await step('four screens open as tabs, and a tab is chosen by pointer', async () => {
      await nav('Customer records');
      await nav('Inventory by product');
      await nav('Regional hierarchy');
      await tabs.role('tab').hasCount(4);
      await tabs.role('tab', 'Regional hierarchy').is('selected');
      await tabs.role('tab', 'Order register').click();
      await tabs.role('tab', 'Order register').is('selected');
      await $.role('region', 'Order register').is('visible');
    });

    await step('the tabs are worked with the keyboard: arrows move, Home and End jump, Delete closes', async () => {
      await tabs.role('tab', 'Order register').focus();
      await page.press('ArrowRight');
      await tabs.role('tab', 'Customer records').is('focused');
      await tabs.role('tab', 'Customer records').is('selected');
      await page.press('End');
      await tabs.role('tab', 'Regional hierarchy').is('focused');
      await page.press('Home');
      await tabs.role('tab', 'Order register').is('focused');
      await page.press('End');
      await page.press('Delete');
      await tabs.role('tab', 'Regional hierarchy').is('gone');
      await tabs.role('tab').hasCount(3);
    });

    await step('a screen with unsaved changes asks before its tab closes, and Cancel keeps the changes', async () => {
      await tabs.role('tab', 'Customer records').click();
      await $.role('region', 'Customer records').label('Telephone').fill('+44 20 7946 0001');
      await $.role('button', 'Close Customer records').click();
      const ask = $.role('alertdialog', 'Unsaved changes');
      await ask.shows('Customer records has unsaved changes. Save or discard them before closing this screen, or cancel to go back.');
      await ask.role('button', 'Cancel').click();
      await ask.is('gone');
      await tabs.role('tab', /^Customer records/).is('selected');
      await $.role('region', 'Customer records').label('Telephone').hasValue('+44 20 7946 0001');
    });

    await step('a modal dialog keeps the keyboard focus until it is closed', async () => {
      await $.role('toolbar', 'Global commands').role('button', 'Help').click();
      const help = $.dialog('Help');
      for (let i = 0; i < 12; i++) { await page.press(i % 3 ? 'Tab' : 'Shift+Tab'); await help.is('focus-within'); }
      await page.press('Escape');
      await help.is('gone');
      await $.role('toolbar', 'Global commands').role('button', 'Help').is('focused');
    });

    let detached;
    await step('a screen is detached into its own window and worked there', async () => {
      await tabs.role('tab', 'Inventory by product').click();
      const before = page.popups.length;
      await $.role('toolbar', 'Inventory by product commands').role('button', 'Detach').click();
      detached = await page.nextPopup(before);
      await $.text('Inventory by product is open in a separate window').is('visible');
      const w = ui(detached);
      await w.role('region', 'Inventory by product').role('table', 'Operations Core').is('visible');
      await w.role('tablist', 'Open screens').is('gone');
      await w.role('region', 'Inventory by product').role('button', 'Data Gateway Integration').click();
      await w.role('region', 'Inventory by product').role('table', 'Data Gateway').is('visible');
    });

    await step('the detached screen is reattached from its window, which closes', async () => {
      await ui(detached).role('toolbar', 'Inventory by product commands').role('button', 'Reattach').click();
      await $.text('Inventory by product is open in a separate window').is('gone');
      await $.role('region', 'Inventory by product').role('table').is('visible');
      await tabs.role('tab', 'Inventory by product').is('selected');
    });

    await step('reattaching from the main window asks first about changes made in the separate one', async () => {
      const before = page.popups.length;
      await $.role('toolbar', 'Inventory by product commands').role('button', 'Detach').click();
      const window = await page.nextPopup(before), w = ui(window);
      const table = w.role('region', 'Inventory by product').role('table', 'Operations Core');
      const original = await table.label('Available for London').readValue();
      await table.label('Available for London').fill('99');
      await tabs.role('tab', /^Inventory by product.*unsaved changes/).is('visible');
      await $.role('main').role('button', 'Reattach').click();
      await w.role('alertdialog', 'Unsaved changes').shows('before reattaching this screen');
      await w.role('alertdialog', 'Unsaved changes').role('button', 'Discard').click();
      await $.text('Inventory by product reattached').is('visible');
      await $.role('region', 'Inventory by product').role('table', 'Operations Core').label('Available for London').hasValue(original);
    });

    await step('closing the separate window brings its screen back', async () => {
      const before = page.popups.length;
      await $.role('toolbar', 'Inventory by product commands').role('button', 'Detach').click();
      const window = await page.nextPopup(before);
      await $.text('Inventory by product is open in a separate window').is('visible');
      await window.close();
      await $.text('The separate window was closed').is('visible');
      await $.role('region', 'Inventory by product').role('table', 'Operations Core').is('visible');
      await $.role('toolbar', 'Inventory by product commands').role('button', 'Detach').is('visible');
    });

    await step('a narrow window moves the navigation behind a button, and loses nothing', async () => {
      await page.resize(700, 900);
      await $.role('button', 'Open navigation').is('visible');
      await $.role('navigation', 'Application navigation').is('gone');
      await tabs.role('tab').hasCount(3);
      await $.role('button', 'Open navigation').click();
      const drawer = $.dialog('Navigation');   // a modal drawer: the rest of the page waits behind it
      await drawer.role('button', 'Close navigation').is('visible');
      await tabs.is('gone');
      assert.equal(await page.eval('document.documentElement.scrollWidth - document.documentElement.clientWidth'), 0, 'nothing scrolls sideways');
      for (let i = 0; i < 25; i++) { await page.press('Tab'); await drawer.is('focus-within'); }
      await page.press('Escape');
      await drawer.is('gone');
      await $.role('button', 'Open navigation').is('focused');
      await $.role('button', 'Open navigation').click();
      await drawer.role('button', 'Close navigation').click();
      await drawer.is('gone');
      await $.role('button', 'Open navigation').click();
      await page.mouseClick(650, 450);   // the dimmed page beside the drawer
      await drawer.is('gone');
      await $.role('button', 'Open navigation').click();
      await drawer.role('navigation', 'Application navigation').role('button', 'Order register').first().click();
      await drawer.is('gone');
      await tabs.role('tab', 'Order register').is('selected');
      await $.role('navigation', 'Application navigation').is('gone');
    });

    await step('widening the window brings the navigation back, with the work as it was', async () => {
      await page.resize(1400, 900);
      await $.role('navigation', 'Application navigation').is('visible');
      await $.role('button', 'Open navigation').is('gone');
      await tabs.role('tab', /^Customer records/).click();
      await $.role('region', 'Customer records').label('Telephone').hasValue('+44 20 7946 0001');
    });

    await step('Discard closes a screen without its changes', async () => {
      await $.role('button', 'Close Customer records').click();
      await $.role('alertdialog', 'Unsaved changes').role('button', 'Discard').click();
      await tabs.role('tab', /^Customer records/).is('gone');
      await tabs.role('tab').hasCount(2);
    });

    await step('after the main window closes, Reattach restores navigation in the surviving window', async () => {
      await tabs.role('tab', 'Inventory by product').click();
      const before = page.popups.length;
      await $.role('toolbar', 'Inventory by product commands').role('button', 'Detach').click();
      const window = await page.nextPopup(before), w = ui(window);
      const toolbar = w.role('toolbar', 'Inventory by product commands');
      await w.role('region', 'Inventory by product').role('button', 'Data Gateway Integration').click();
      await w.role('table', 'Data Gateway').is('visible');
      await page.close({ keepPopups: true });
      await toolbar.role('button', 'Reattach').click();
      await w.role('tab', 'Inventory by product').is('selected');
      await w.role('table', 'Data Gateway').is('visible');
      await toolbar.role('button', 'Detach').is('enabled');
      await w.role('navigation', 'Application navigation').role('button', 'Order register').first().click();
      await w.role('tab', 'Order register').is('selected');
    });
  });
};
