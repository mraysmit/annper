'use strict';
// This journey is also the visible demo. Every input goes through the browser.
// Only the two ordinary entry points are opened. All later setup is on screen.
const { studio } = require('../support/studio.cjs');
const { Guide } = require('../support/guide.cjs');

module.exports = ({ journey }) => {
  journey('Live Workspace and Studio demo', { live: true }, walkthrough);
  journey('Live walkthrough controls', { realTime: true }, checkControls);
};

async function walkthrough({ open, step, ui, session }, options) {
  const guide = new Guide(session, options);
  const topics = [];
  const topic = (id, title, app) => topics.push({ id, title, app, chapters: [] });
  const chapter = (title, run) => topics.at(-1).chapters.push({ title, run });
  let $, s;
  async function start(which) {
    // Retire guidance before the browser hides the old tab. Hiding a
    // walkthrough normally pauses it, but this tab switch is intentional.
    const settings = guide.page && await guide.command('retire');
    const page = await open(which);
    $ = ui(page);
    const oldPage = guide.page;
    await guide.attach(page, settings);
    if (oldPage) await oldPage.close();
    if (which === 'studio') s = studio($);
    else {
      // Workspace remembers the last application, even on a new page.
      const app = $.label('Switch application');
      await app.is('visible');
      if (!(await app.role('option','Operations Hub').state()).selected)
        await select(app, /^Operations Hub$/, 'Return to Operations Hub.', visible($.role('tab','Order register'), 'The order register is open.', 'selected'));
    }
  }
  const button = name => $.role('button', name);
  const visible = (target, text, state = 'visible') => ({ target, text, verify: () => target.is(state) });
  const value = (target, expected, text) => ({ target, text, verify: () => target.hasValue(expected) });
  const click = (target, text, result) => guide.perform(target, text, result);
  const fill = (target, input, text, result) => guide.perform(target, text, result, { input });
  const select = (target, option, text, result) => guide.perform(target, text, result, { option });
  const nav = name => $.role('navigation', 'Application navigation').role('button', name).first();
  let orders, edit, customers, phone, limit, save;
  topic('orders', 'Orders and customer records', 'workspace');
  chapter('Inspect an order', async () => {
    orders = $.role('table', 'Order register');
    edit = $.dialog('Edit order ORD-1041');
    await orders.role('rowheader').hasCount(2);
    if (!await button(/^Resume auto-refresh/).count())
      await click(button(/^Pause auto-refresh/), 'Pause grid refresh while inspecting the order.',
        visible(button(/^Resume auto-refresh/), 'The register will stay still while we work.'));
    await click(orders.role('checkbox', /ORD-1041/), 'Select order ORD-1041.',
      visible(button('Edit'), 'Edit is now available for the selected order.', 'enabled'));
    await click(button('Edit'), 'Open the selected order.',
      value(edit.label('Customer'), 'Alpine Systems', 'The order belongs to Alpine Systems.'));
    await click(edit.role('button','Cancel'), 'Close the order without saving.',
      visible(orders.role('checkbox', /ORD-1041/), 'The order remains selected.', 'checked'));
  });
  chapter('Recover from an empty result', async () => {
    const contains = $.role('search','Filter Order register').label('Contains');
    await click(button('Filter'), 'Open the order filters.', visible(contains, 'Contains searches the visible columns.'));
    await fill(contains, 'No such buyer', 'Search for “No such buyer”.',
      visible($.text(/^No matching orders/i), 'No orders match this search.'));
    await click(button('Filter (1 active)'), 'Close the filter panel.',
      visible(button('Clear filters'), 'The filter still applies. Clear it here.'));
    await click(button('Clear filters'), 'Remove the search.', { target: orders.role('rowheader').first(),
      text: 'Both orders are visible again.', verify: () => orders.role('rowheader').hasCount(2) });
  });
  chapter('Choose a customer', async () => {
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

  const enter = async (name, result) => {
    const item = nav(name);
    if (!await item.count()) await click(button('Open navigation'), 'Open navigation.', visible(item, 'Choose ' + name + '.'));
    await click(item, 'Open ' + name + '.', result);
  };
  chapter('Create and remove a sample customer', async () => {
    const screen = $.role('region','Customer records'), bar = $.role('toolbar','Customer records commands');
    const customer = 'Harbour Demo', name = screen.label('Customer name');
    await enter('Customer records', visible(bar.role('button','Add'), 'Start from the current customer list.'));
    const existing = await screen.label('Go to').options();
    if (existing.includes(customer)) throw new Error('The example customer already exists.');
    await click(bar.role('button','Add'),'Create a temporary local customer.',visible(screen.role('heading',/^New customer/i),'The form is ready for a new customer.'));
    await fill(name,customer,'Enter the customer name.',value(name,customer,'The name identifies this sample record.'));
    for (const [label, choice] of [['Segment','Small business'],['Region','European Union']]) {
      const field = screen.label(label);
      await select(field,new RegExp('^'+choice+'$'),'Choose '+choice+'.',visible(field.role('option',choice),label+' is set.', 'selected'));
    }
    const email = screen.label('Email'), credit = screen.label('Credit limit');
    await fill(email,'demo@harbour.example','Enter the sample email address.',value(email,'demo@harbour.example','The address uses an example domain.'));
    await fill(credit,'1000','Set a £1,000 credit limit.',value(credit,'1000','The limit is set.'));
    const picker = $.dialog('Look up account manager');
    await click(screen.role('button','Choose account manager'),'Choose an account manager.',visible(picker.role('button',/^Jay Patel/),'Select an existing team member.'));
    await click(picker.role('button',/^Jay Patel/),'Choose Jay Patel.',value(screen.label('Account manager'),'Jay Patel','The account manager is linked.'));
    const created = screen.label('Go to').role('option',customer);
    await click(bar.role('button','Save'),'Save the new local customer.',visible(created,'The new customer is in the record picker.', 'selected'));
    const confirm = $.role('alertdialog',/^Delete 1 customer/);
    await click(bar.role('button','Delete'),'Review the name before removing the example.',{
      target:confirm.role('button','Cancel'), text:'Only Harbour Demo is listed. Cancel is the default.',
      verify:async()=>{await confirm.shows('Harbour Demo will be deleted.'); await confirm.role('button','Cancel').is('focused');}
    });
    await click(confirm.role('button','Delete'),'Remove the customer just created.',{
      target:screen.label('Go to'), text:'The original customer list is restored.', verify:async()=>{
        await created.is('gone');
        if (JSON.stringify(await screen.label('Go to').options()) !== JSON.stringify(existing)) throw new Error('The customer list changed unexpectedly.');
      }
    });
  });
  const actions = { topic, chapter, button, visible, value, click, fill, select };
  require('../support/workspace-topics.cjs')({ ...actions, enter });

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
  topic('recovery', 'Conflicts and uncertain saves', 'workspace');
  chapter('Keep a phone edit', async () => {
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
  chapter('Keep both updates', async () => {
    await click(customers.role('button','Keep editing'), 'Keep your telephone edit and take the newer limit.',
      { target: limit, text: 'The draft has both the phone edit and the £275,000 limit.', verify: async () => {
        await limit.hasValue('275000'); await phone.hasValue('+44 1');
      } });
    await click(save, 'Save both changes.', visible($.text('Change committed').first(), 'Both changes have been saved.'));
  });
  chapter('Resolve a shared edit', async () => {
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
  chapter('Check an uncertain save', async () => {
    await simulate('Unknown outcome');
    await fill(phone, '+44 2', 'Make a second telephone edit.', value(phone, '+44 2', 'The new number is ready to save.'));
    const check = customers.role('button','Check status');
    await click(save, 'Save with the simulated interruption.', visible(check, 'The reply was interrupted. Check the original request.'));
    await click(check, 'Check the request without resubmitting.', visible($.text(/Still being confirmed/).first(), 'The first check is inconclusive.'));
  });
  chapter('Retry after confirmation', async () => {
    await click(customers.role('button','Check status'), 'Check the same request again.',
      visible($.text('Not saved. Your draft is ready to retry.'), 'Nothing was committed. A retry is now safe.'));
    await click(save, 'Retry the save.', { target: phone, text: 'The phone change is saved.', verify: async () => {
      await $.text('Change committed').first().is('visible');
      await save.is('disabled'); await phone.hasValue('+44 2'); await phone.is('enabled');
    } });
  });

  const go = async (name, result) => {
    const item = $.role('navigation','Studio pages').role('button',name === 'Application' ? /^Application(?: \d+)?$/ : new RegExp('^' + name));
    if (!await item.count()) await click(button('Open administration navigation'), 'Open Studio navigation.', visible(item, 'Choose ' + name + '.'));
    await click(item, 'Open ' + name + '.', result);
  };
  const switchTo = async name => {
    const actor = $.label('Signed in as'), option = new RegExp('^' + name + ' —');
    await select(actor, option, 'Switch the sample identity to ' + name + '.',
      visible(actor.role('option', option), 'Now acting as ' + name + ' in Studio.', 'selected'));
  };
  require('../support/studio-topics.cjs')({ ...actions, go, switchTo });
  topic('release', 'Review and release', 'studio');
  chapter('Rename a screen in Studio', async () => {
    const order = $.role('region','Screens, fields and commands').role('button', / Grid · orders$/);
    const caption = s.inspector.label('Caption');
    await go('Screen designer', visible(order, 'Choose the screen to edit.'));
    await click(order, 'Select Order register.', value(caption, 'Order register', 'The inspector shows the current caption.'));
    await fill(caption, 'Open orders', 'Rename this draft screen to “Open orders”.',
      value(caption, 'Open orders', 'The caption changed in the draft.' ));
  });
  chapter('Review a warning', async () => {
    await click(button('Validate configuration'), 'Validate the draft.',
      visible($.role('heading','Validation results'), 'Studio shows the validation results.'));
    const accept = s.main.label('Accept USER_CANNOT_START under WR-05');
    await go('Versions', visible(accept, 'A user without an active role needs a warning decision.'));
    await click(accept, 'Accept the sample warning under WR-05.', visible(accept, 'The draft can now be reviewed.', 'checked'));
  });
  chapter('Collect three sample reviews', async () => {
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
  chapter('Stop before publication', async () => {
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

  guide.topics = topics.map(({ id, title, app }) => ({ id, title, app }));
  let index = session.topic ? topics.findIndex(t => t.id === session.topic) : 0;
  if (index < 0) throw new Error('Choose a topic from ' + topics.map(t => t.id).join(', '));
  while (index < topics.length) {
    const current = topics[index];
    guide.topic = index;
    guide.number = 0;
    let next;
    for (const [n, item] of current.chapters.entries()) {
      await step(current.title + ' / ' + item.title, async () => {
        guide.chapter = item.title;
        try {
          if (!n) await start(current.app);
          await item.run($, s);
        } catch (error) {
          if (guide.fast || !Number.isInteger(error.jump)) throw error;
          next = error.jump;
        }
      });
      if (next !== undefined) break;
    }
    if (session.topic && guide.fast) break;
    index = next ?? index + 1;
  }
}

// Run the actual presentation loop while a viewer uses its controls. Only the
// viewer's observations are test steps. A takeover must end the loop itself.
async function checkControls({ open, step, ui, session, assert, clock }) {
  const { until } = require('../locate.cjs');
  let page, $, stopped;
  const playback = walkthrough({ open, ui, session, step: (_, run) => run() }, { interactive: true })
    .then(() => new Error('Walkthrough ended without takeover'), error => error)
    .then(error => { stopped = error; return error; });
  const button = name => $.role('navigation', 'Live walkthrough').role('button', name);
  const nextPage = async caption => {
    const previous = page;
    const deadline = Date.now() + 10000;
    while (!(page = session.live().find(p => p !== previous))) {
      if (stopped) throw stopped;
      if (Date.now() >= deadline) throw new Error('No new page for ' + caption);
      await clock.advance(25);
    }
    $ = ui(page);
    await $.role('status', undefined, { text: caption }).is('visible');
    if (previous) assert.ok(previous.closed, 'switching topic closes the previous page');
  };
  const orders = /Inspect an order.*Step 1.*Pause grid refresh/;
  await step('pause, change speed, open Topics and dismiss it without advancing', async () => {
    await nextPage(orders);
    await page.press('Alt+p');
    await button('Play').is('visible');
    await button('1×').click();
    await button('1.5×').click();
    await button('2×').is('visible');
    await page.press('Alt+g');
    await $.role('group', 'Choose a topic').role('button').hasCount(10);
    await button('Next step').is('disabled');
    await page.press('Escape');
    await button('Play').is('visible');
    await $.role('button', /^Pause auto-refresh/).is('visible');
  });
  await step('Next step holds one result, then Play advances to the next action', async () => {
    await page.press('Alt+n');
    await $.role('button', /^Resume auto-refresh/).is('visible');
    await button('Play').is('visible');
    await clock.advance(1600);
    await $.role('status', undefined, { text: /Step 1.*Result.*stay still/ }).is('visible');
    await $.role('checkbox', /ORD-1041/).is('unchecked');
    await button('Play').click();
    await $.role('status', undefined, { text: /Step 2.*Select order ORD-1041/ }).is('visible');
  });
  await step('replay orders with refresh paused, then jump across Workspace and Studio', async () => {
    for (const [key, caption] of [['1', /Inspect an order.*Step 1.*Select order ORD-1041/],
      ['3', /Update stock by product/], ['8', /Check the logical connection/], ['0', /Rename a screen in Studio/]]) {
      await page.press('Alt+g');
      await button('Topics').is('expanded');
      if (key === '1') {
        // At double speed this action would have selected the order by now.
        await clock.advance(2000);
        await $.role('checkbox', /ORD-1041/).is('unchecked');
      }
      if (key === '3') await $.role('group', 'Choose a topic').role('button', /3\. Inventory/).click();
      else await page.press(key);
      await nextPage(caption);
      await button('2×').is('visible');
    }
  });
  await step('Take over stops automation and leaves Studio usable', async () => {
    await page.press('Alt+t');
    await until(page, 'automation stops', async () => ({ ok: !!stopped }), { within: 3000 });
    assert.match((await playback).message, /Control returned to viewer/);
    await $.role('navigation', 'Live walkthrough').is('gone');
    await $.role('navigation', 'Studio pages').role('button', /^Connections/).click();
    await $.role('heading', 'Connections').first().is('visible');
  });
}
