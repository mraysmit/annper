'use strict';
// W8 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): interruptions from outside the
// person's control, and the end of the session. FR-ACC-004, 012, 016, 018.
const { simulateNext, otherUserChangesAnOrder, deliverMessage, withPrototypeTools } = require('../support/workspace.cjs');

module.exports = ({ journey }) => {
  journey('W8 Interruptions', { passes: ['first', 'return'] }, async ({ open, step, ui, clock }) => {
    const page = await open('workspace', '#/ops/orders'), $ = ui(page);
    const register = $.role('region', 'Order register'), toolbar = $.role('toolbar', 'Order register commands');
    const grid = register.role('table', 'Order register');
    const row = id => grid.role('row', undefined, { text: new RegExp('^' + id + '(?!\\d)') });
    const messages = $.dialog('Messages');

    await step('the messages list shows what is unread, and one that needs acknowledging stays until it is', async () => {
      await $.role('toolbar', 'Global commands').role('button', 'Messages, 2 unread').click();
      await messages.shows('Scheduled maintenance');
      await messages.text('Unread').hasCount(2);
      await messages.role('button', 'Mark as read').click();
      await messages.text('Unread').hasCount(1);   // one message read; the one that needs acknowledging stays unread
      await messages.role('button', 'Mark all as read').click();
      await messages.role('button', 'Close').click();
      await messages.is('gone');
      await $.role('toolbar', 'Global commands').role('button', 'Messages, 1 unread').is('visible');
      await $.role('toolbar', 'Global commands').role('button', 'Messages, 1 unread').click();
      await messages.role('button', /^Acknowledge/).first().click();
      await messages.role('button', 'Close').click();
      await $.role('toolbar', 'Global commands').role('button', 'Messages, 0 unread').is('visible');
    });

    await step('a notification arrives and is counted as unread (event)', async () => {
      await deliverMessage($, 'notification');
      await $.role('toolbar', 'Global commands').role('button', 'Messages, 1 unread').click();
      await messages.shows('Month-end close starts at 17:00');
      await messages.role('button', /^Acknowledge/).first().click();
      await messages.role('button', 'Close').click();
      await $.role('toolbar', 'Global commands').role('button', 'Messages, 0 unread').is('visible');
    });

    await step('a notice from the administrator is shown without stopping work (event)', async () => {
      await deliverMessage($, 'dialogNotice');
      const notice = $.dialog('Notice from your administrator');   // modeless: work goes on behind it
      await notice.shows('The service desk closes early today, at 16:00.');
      await toolbar.role('button', 'Refresh').click();
      await notice.role('button', 'OK').click();
      await notice.is('gone');
    });

    await step('a dataset invalidation marks the screen\'s data as out of date (event)', async () => {
      await deliverMessage($, 'invalidateDataset', { dataset: 'orders' });
      await $.text('Newer data is available').is('visible');
      await register.role('button', 'Refresh now').click();
      await $.text('Newer data is available').is('gone');
    });

    await step('a refresh message brings in another user\'s change at once (event)', async () => {
      await otherUserChangesAnOrder($, 'ORD-1041 changed to version 2.');
      await row('ORD-1041').shows('£31,500.00');
      await deliverMessage($, 'refreshScreen', { dataset: 'orders' });
      await row('ORD-1041').shows('£34,650.00', { within: 1000 });
    });

    await step('a polling interval change is applied, and shown in About (event)', async () => {
      await deliverMessage($, 'setPollingInterval', { seconds: 45 });
      await $.role('toolbar', 'Global commands').role('button', 'About').click();
      await $.dialog('About annper Workspace').shows('Message check interval 45 seconds');
      await $.dialog('About annper Workspace').role('button', 'Close').click();
    });

    await step('a message box from the application has its default button, answers to letter keys, and Escape gives its safe answer (event)', async () => {
      // [button set, key pressed, result returned, buttons offered]
      const cases = [
        ['OK', 'Escape', 'ok', ['OK']], ['OKCancel', 'Escape', 'cancel', ['OK', 'Cancel']], ['OKCancel', 'o', 'ok', ['OK', 'Cancel']],
        ['YesNo', 'Escape', 'no', ['Yes', 'No']], ['YesNo', 'y', 'yes', ['Yes', 'No']], ['YesNo', 'n', 'no', ['Yes', 'No']],
        ['YesNoCancel', 'Escape', 'cancel', ['Yes', 'No', 'Cancel']], ['YesNoCancel', 'n', 'no', ['Yes', 'No', 'Cancel']],
        ['RetryCancel', 'r', 'retry', ['Retry', 'Cancel']], ['RetryCancel', 'Escape', 'cancel', ['Retry', 'Cancel']],
        ['AbortRetryIgnore', 'Escape', 'ignore', ['Abort', 'Retry', 'Ignore']], ['AbortRetryIgnore', 'i', 'ignore', ['Abort', 'Retry', 'Ignore']], ['AbortRetryIgnore', 'a', 'abort', ['Abort', 'Retry', 'Ignore']],
      ];
      await withPrototypeTools($, async tools => {
        await tools.label('Severity').choose('question');
        for (const [set, key, result, buttons] of cases) {
          await tools.label('Button set').choose(set);
          await tools.role('button', 'Show message dialog').click();
          const box = $.role('alertdialog', 'Sample message: ' + set);
          await box.role('button', buttons[0]).is('focused');
          for (const name of buttons) await box.role('button', name).is('visible');
          await page.press(key);
          await box.is('gone');
          await tools.text('Returned result: ' + result).is('visible');
          await tools.role('button', 'Show message dialog').is('focused');
        }
      });
    });

    await step('the connection is lost while saving an edit: the draft is kept, and Retry lets it be saved (event)', async () => {
      await simulateNext($, 'Connection lost');
      await grid.label('Select order ORD-1041').check();
      await toolbar.role('button', 'Edit').click();
      const form = $.dialog(/^Edit order/);
      await form.label('Owner').fill('Kept Through The Outage');
      await form.role('button', 'Save changes').click();
      const lost = $.role('alertdialog', 'Connection lost');
      await lost.shows('Nothing has been lost: your unsaved changes are still held in this window.');
      await $.text('Connection lost').first().is('visible');
      await lost.role('button', 'Retry').click();
      await lost.is('gone');
      await form.label('Owner').hasValue('Kept Through The Outage');
      await form.role('button', 'Save changes').click();
      await form.is('gone');
      await row('ORD-1041').shows('Kept Through The Outage');
    });

    await step('a slow response keeps the busy state on screen until it answers (event)', async () => {
      await simulateNext($, 'Slow response');
      await toolbar.role('button', 'Refresh').click();
      await register.role('status').first().shows('Refreshing…');
      await clock.advance(30000);
      await register.text('Refreshing…').is('visible');
      await register.text('Refreshing…').is('gone', { within: 60000 });
      await row('ORD-1041').shows('Kept Through The Outage');
    });

    await step('a definition withdrawn from the open screen stops new work, and says so (event)', async () => {
      await simulateNext($, 'Definition withdrawn');
      await toolbar.role('button', 'Refresh').click();
      await $.text('This screen has been withdrawn').is('visible');
      await register.shows('An administrator withdrew the version of Order register you have open.');
      await register.role('button', 'Check against the current version').click();
      await $.text('This screen has been withdrawn').is('gone');
    });

    const signInAgain = async () => {
      await $.role('button', 'Sign in again').click();
      await $.role('tab', 'Order register').is('selected');
      await $.role('toolbar', 'Global commands').role('button', 'Messages, 2 unread').is('visible');
    };
    await step('signing out asks first about unsaved changes, ends the session and says what was cleared; signing in starts afresh', async () => {
      await $.role('navigation', 'Application navigation').role('button', 'Customer records').first().click();
      await $.role('region', 'Customer records').label('Telephone').fill('+44 20 7946 0004');
      await $.role('button', 'User menu for Alex Smith').click();
      await $.role('menuitem', 'Sign out').click();
      const ask = $.role('alertdialog', 'Unsaved changes');
      await ask.shows('Save or discard them before signing out, or cancel to go back.');
      await ask.role('button', 'Cancel').click();
      await ask.is('gone');
      await $.role('region', 'Customer records').label('Telephone').hasValue('+44 20 7946 0004');
      await $.role('button', 'User menu for Alex Smith').click();
      await $.role('menuitem', 'Sign out').click();
      await ask.role('button', 'Discard').click();
      await $.role('heading', 'You have signed out').is('visible');
      await $.text('The session has ended. Everything this window was holding has been cleared, including any unsaved drafts.').is('visible');
      await $.role('tablist', 'Open screens').is('gone');
      await signInAgain();
    });

    await step('an administrator ends the session (event)', async () => {
      await $.role('toolbar', 'Global commands').role('button', 'About').click();
      await $.dialog('About annper Workspace').role('button', 'Open prototype tools').click();
      const tools = $.dialog(/Prototype tools/i);
      await tools.label('Intent').choose('terminateSession');
      await tools.role('button', 'Deliver message').click();
      await $.role('heading', 'Your session was ended by an administrator').is('visible');
      await $.dialog(/Prototype tools/i).is('gone');
      await signInAgain();
    });

    await step('an expired session gives notice and discards drafts (event)', async () => {
      await $.role('toolbar', 'Global commands').role('button', 'About').click();
      await $.dialog('About annper Workspace').role('button', 'Open prototype tools').click();
      await $.dialog(/Prototype tools/i).role('button', 'Expire the session now').click();
      await $.role('heading', 'Your session has expired').is('visible');
      await $.dialog(/Prototype tools/i).is('gone');
      await signInAgain();
    });
  });

  // W9: the service refuses a change during the session. Losing a capability for good is a configuration-change run.
  journey('W9 Refused during the session', { passes: ['first', 'return'] }, async ({ open, step, ui }) => {
    const page = await open('workspace', '#/ops/orders'), $ = ui(page);
    const grid = $.role('table', 'Order register'), toolbar = $.role('toolbar', 'Order register commands');
    const row = id => grid.role('row', undefined, { text: new RegExp('^' + id + '(?!\\d)') });
    await step('a save refused as forbidden saves nothing, and says so (event)', async () => {
      await simulateNext($, 'Forbidden');
      await grid.label('Select order ORD-1041').check();
      await toolbar.role('button', 'Edit').click();
      const form = $.dialog(/^Edit order/);
      await form.label('Owner').fill('Not Allowed');
      await form.role('button', 'Save changes').click();
      await $.text(/^Problem: You are no longer allowed to make this change, so nothing was saved\. Support reference: corr-\d+-\d+\.$/).is('visible');
      await form.label('Owner').hasValue('Not Allowed');   // the draft is still the person's to keep or drop
      await form.role('button', 'Cancel').click();
      await $.role('alertdialog', 'Unsaved changes').role('button', 'Discard').click();
      await form.is('gone');
      await row('ORD-1041').shows('Alex Smith');
    });
  });
};
