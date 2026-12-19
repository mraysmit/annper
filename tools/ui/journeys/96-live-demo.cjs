'use strict';
// This journey is also the visible demo. Every input goes through the browser.
// Only the two ordinary entry points are opened. All later setup is on screen.
const { studio } = require('../support/studio.cjs');
const { Guide } = require('../support/guide.cjs');

module.exports = ({ journey }) => journey('Live Workspace and Studio demo', { live: true }, async ({ open, step, ui, session }) => {
  const guide = new Guide(session);
  const chapter = (title, run) => step(title, async () => {
    guide.chapter = title;
    await run();
  });
  let $;
  async function start(which) {
    // Retire guidance before the browser hides the old tab. Hiding a
    // walkthrough normally pauses it, but this tab switch is intentional.
    const settings = guide.page && await guide.command('retire');
    const page = await open(which);
    $ = ui(page);
    await guide.attach(page, settings);
  }
  const button = name => $.role('button', name);
  const visible = (target, text, state = 'visible') => ({ target, text, verify: () => target.is(state) });
  const value = (target, expected, text) => ({ target, text, verify: () => target.hasValue(expected) });
  const click = (target, text, result) => guide.perform(target, text, result);
  const fill = (target, input, text, result) => guide.perform(target, text, result, { input });
  const select = (target, option, text, result) => guide.perform(target, text, result, { option });
  const nav = name => $.role('navigation', 'Application navigation').role('button', name).first();
  let orders, edit, customers, phone, limit, save;
  await chapter('Inspect an order', async () => {
    await start('workspace');
    orders = $.role('table', 'Order register');
    edit = $.dialog('Edit order ORD-1041');
    await orders.role('rowheader').hasCount(2);
    await click(button(/^Pause auto-refresh/), 'Pause grid refresh while inspecting the order.',
      visible(button(/^Resume auto-refresh/), 'The register will stay still while we work.'));
    await click(orders.role('checkbox', /ORD-1041/), 'Select order ORD-1041.',
      visible(button('Edit'), 'Edit is now available for the selected order.', 'enabled'));
    await click(button('Edit'), 'Open the selected order.',
      value(edit.label('Customer'), 'Alpine Systems', 'The order belongs to Alpine Systems.'));
    await click(edit.role('button','Cancel'), 'Close the order without saving.',
      visible(orders.role('checkbox', /ORD-1041/), 'The order remains selected.', 'checked'));
  });
  await chapter('Recover from an empty result', async () => {
    const contains = $.role('search','Filter Order register').label('Contains');
    await click(button('Filter'), 'Open the order filters.', visible(contains, 'Contains searches the visible columns.'));
    await fill(contains, 'No such buyer', 'Search for “No such buyer”.',
      visible($.text(/^No matching orders/i), 'No orders match this search.'));
    await click(button('Filter (1 active)'), 'Close the filter panel.',
      visible(button('Clear filters'), 'The filter still applies. Clear it here.'));
    await click(button('Clear filters'), 'Remove the search.', { target: orders.role('rowheader').first(),
      text: 'Both orders are visible again.', verify: () => orders.role('rowheader').hasCount(2) });
  });
  await chapter('Choose a customer', async () => {
    const form = $.dialog('Add order'), lookup = $.dialog('Look up customer');
    const choose = form.role('button', 'Choose customer'), search = lookup.label('Search by name or reference');
    const alpine = lookup.role('button', /^Alpine Systems/);
    const discard = $.role('alertdialog', 'Unsaved changes').role('button', 'Discard');
    await click(button('Add'), 'Start an order.', visible(choose, 'Choose an existing customer for the order.'));
    await click(choose, 'Open the customer picker.', visible(search, 'Search by name or reference.'));
    await fill(search, 'Alpine', 'Search for Alpine.', { target: alpine, text: 'One customer matches.',
      verify: () => lookup.role('status').shows('1 match') });
    await click(alpine, 'Choose Alpine Systems.', value(form.label('Customer'), 'Alpine Systems', 'The customer is on the order.'));
    await click(form.role('button', 'Cancel'), 'Leave this example unsaved.', visible(discard, 'Workspace asks what to do with the draft.'));
    await click(discard, 'Discard the sample draft.', visible(button('Add'), 'Back in the register. No order was added.'));
    await click(button(/^Resume auto-refresh/), 'Resume grid refresh.', visible(button(/^Pause auto-refresh/), 'Automatic refresh is back on.'));
  });

  // Use the same visible prototype tools as the contention journeys. No URL flags.
  async function simulate(mode) {
    const about = $.dialog('About annper Workspace'), tools = $.dialog(/Prototype tools/i);
    const openTools = about.role('button', 'Open prototype tools');
    const radio = tools.role('radio', new RegExp('^' + mode));
    const close = about.role('button', 'Close');
    let aboutButton = $.role('toolbar','Global commands').role('button','About');
    if (!await aboutButton.count()) {
      aboutButton = $.role('menuitem','About');
      await click(button(/^User menu for/), 'Open the account menu.', visible(aboutButton, 'About is in this menu.'));
    }
    await click(aboutButton, 'Set up a sample service response through About.',
      visible(openTools, 'Prototype tools let us reproduce a service event.'));
    await click(openTools, 'Open Prototype tools.', visible(radio, 'Choose the response for the next request.'));
    await click(radio, 'Simulate “' + mode + '” on the next save.', visible(radio, 'The response is armed for one request.', 'checked'));
    if (mode === 'Unknown outcome') {
      const resolution = tools.role('combobox', /^An unknown outcome resolves/);
      await select(resolution, /^not committed$/, 'Set the second check to “not committed”.',
        visible(resolution.role('option', 'not committed'), 'The second check will allow a retry.', 'selected'));
    }
    await click(tools.role('button','Close'), 'Close Prototype tools.', visible(close, 'Return to the customer record through About.'));
    await click(close, 'Close About.', visible(phone, 'The customer form is ready.'));
  }
  await chapter('Keep a phone edit', async () => {
    customers = $.role('region','Customer records');
    phone = customers.label('Telephone');
    limit = customers.label('Credit limit');
    save = $.role('toolbar','Customer records commands').role('button','Save');
    const link = nav('Customer records');
    if (!await link.count()) await click(button('Open navigation'), 'Open navigation.', visible(link, 'Customer records is available.'));
    await click(link, 'Open Customer records.', visible(customers.role('heading','Northstar Retail'), 'Northstar Retail is the first customer.'));
    await simulate('Conflict');
    await fill(phone, '+44 1', 'Replace Telephone with +44 1.', value(phone, '+44 1', 'The phone edit is still a draft.'));
    await click(save, 'Save while a colleague changes the credit limit.',
      visible(customers.role('heading','Someone else changed this record'), 'Workspace detects the competing change.'));
  });
  await chapter('Keep both updates', async () => {
    await click(customers.role('button','Keep editing'), 'Keep your telephone edit and take the newer limit.',
      { target: limit, text: 'The draft has both the phone edit and the £275,000 limit.', verify: async () => {
        await limit.hasValue('275000'); await phone.hasValue('+44 1');
      } });
    await click(save, 'Save both changes.', visible($.text('Change committed').first(), 'Both changes have been saved.'));
  });
  await chapter('Resolve a shared edit', async () => {
    await simulate('Conflict');
    await fill(limit, '123456', 'This time change the credit limit yourself.', value(limit, '123456', 'Your proposed limit is £123,456.'));
    const keep = customers.role('button','Keep editing'), review = $.role('alertdialog','Review Credit limit');
    await click(save, 'Save while the colleague edits the same field.', visible(keep, 'This time the changes overlap.'));
    await click(keep, 'Compare the two changes.', visible(review.role('button','Use latest'), 'Review the original, latest and proposed limits.'));
    await click(review.role('button','Use latest'), 'Keep the colleague’s version.',
      { target: limit, text: 'The latest limit is retained. Nothing remains to save.', verify: async () => {
        await review.is('gone'); await save.is('disabled'); await limit.hasValue('302500');
      } });
  });
  await chapter('Check an uncertain save', async () => {
    await simulate('Unknown outcome');
    await fill(phone, '+44 2', 'Make a second telephone edit.', value(phone, '+44 2', 'The new number is ready to save.'));
    const check = customers.role('button','Check status');
    await click(save, 'Save with the simulated interruption.', visible(check, 'The reply was interrupted. Check the original request.'));
    await click(check, 'Check the request without resubmitting.', visible($.text(/Still being confirmed/).first(), 'The first check is inconclusive.'));
  });
  await chapter('Retry after confirmation', async () => {
    await click(customers.role('button','Check status'), 'Check the same request again.',
      visible($.text('Not saved. Your draft is ready to retry.'), 'Nothing was committed. A retry is now safe.'));
    await click(save, 'Retry the save.', { target: phone, text: 'The phone change is saved.', verify: async () => {
      await $.text('Change committed').first().is('visible');
      await save.is('disabled'); await phone.hasValue('+44 2'); await phone.is('enabled');
    } });
  });

  let s;
  const go = async (name, result) => {
    const item = $.role('navigation','Studio pages').role('button',new RegExp('^' + name));
    if (!await item.count()) await click(button('Open administration navigation'), 'Open Studio navigation.', visible(item, 'Choose ' + name + '.'));
    await click(item, 'Open ' + name + '.', result);
  };
  await chapter('Rename a screen in Studio', async () => {
    await start('studio');
    s = studio($);
    const order = $.role('region','Screens, fields and commands').role('button', / Grid · orders$/);
    const caption = s.inspector.label('Caption');
    await go('Screen designer', visible(order, 'Choose the screen to edit.'));
    await click(order, 'Select Order register.', value(caption, 'Order register', 'The inspector shows the current caption.'));
    await fill(caption, 'Open orders', 'Rename this draft screen to “Open orders”.',
      value(caption, 'Open orders', 'The caption changed in the draft.' ));
  });
  await chapter('Review a warning', async () => {
    await click(button('Validate configuration'), 'Validate the draft.',
      visible($.role('heading','Validation results'), 'Studio shows the validation results.'));
    const accept = s.main.label('Accept USER_CANNOT_START under WR-05');
    await go('Versions', visible(accept, 'A user without an active role needs a warning decision.'));
    await click(accept, 'Accept the sample warning under WR-05.', visible(accept, 'The draft can now be reviewed.', 'checked'));
  });
  const switchTo = async name => {
    const actor = $.label('Signed in as'), option = new RegExp('^' + name + ' —');
    await select(actor, option, 'Switch the sample identity to ' + name + '.',
      visible(actor.role('option', option), 'Now acting as ' + name + ' in Studio.', 'selected'));
  };
  await chapter('Collect three sample reviews', async () => {
    for (const [name, role] of [['Priya Raman','Product'],['Alex Morgan','Security'],['Dana Whitlock','Test']]) {
      await switchTo(name);
      const field = s.main.label('Reason for ' + role.toLowerCase() + ' approval');
      const record = s.main.role('button','Record ' + role.toLowerCase() + ' approval');
      if (!await field.count()) await go('Versions', visible(field, 'Enter the review reason.'));
      await fill(field, role + ' review complete', 'Enter the sample ' + role.toLowerCase() + ' review reason.',
        visible(record, 'The reviewer can now record the decision.', 'enabled'));
      await click(record, 'Record the ' + role.toLowerCase() + ' approval.',
        visible($.text(new RegExp(role + ' approval recorded')).first(), 'Studio recorded this sample review.'));
    }
    await switchTo('Jordan Lee');
    await click(button('Validate configuration'), 'Recheck the unchanged draft.', visible($.role('heading','Validation results'), 'Validation completed again.'));
    await go('Overview', visible($.text(/Independent approvals 3 of 3/).first(), 'Revalidation preserved all three reviews.'));
  });
  await chapter('Stop before publication', async () => {
    const reason = s.main.label('Publication reason'), confirm = $.dialog(/Publish/);
    await click(button('Publish configuration'), 'Check whether the draft is ready.', visible(reason, 'Studio asks for a publication reason.', 'focused'));
    await fill(reason, 'Clarify the order list', 'Enter the reason for this draft.',
      { target: s.main.role('button','Publish now'), text: 'The checklist is complete. Confirmation is still required.', verify: () => s.main.shows('ready to publish') });
    const versions = $.label('Version');
    const before = await versions.options();
    await versions.role('option', /^Approved /).is('selected');
    await click(s.main.role('button','Publish now'), 'Open the final review.',
      { target: confirm.role('button','Cancel'), text: 'Check the environment and reason. We will cancel here.', verify: async () => {
        await confirm.shows('Environment UAT'); await confirm.shows('Clarify the order list'); await confirm.role('checkbox').first().is('unchecked');
      } });
    await click(confirm.role('button','Cancel'), 'Cancel without activating a release.',
      { target: $.label('Version'), text: 'The draft remains selected. No release was published.', verify: async () => {
        await confirm.is('gone');
        await versions.role('option', /^Approved /).is('selected');
        if (JSON.stringify(before) !== JSON.stringify(await versions.options())) throw new Error('The version list changed during cancellation.');
      } });
  });
});
