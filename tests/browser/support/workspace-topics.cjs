'use strict';
// Every topic starts at the normal application entry point. Use the visible
// menu and toolbar, including the compact toolbar's overflow menu.
module.exports = ({ topic, chapter, click, fill, select, visible, value, button, enter }) => {
  const selected = (field, name, text) => visible(field.role('option', name), text, 'selected');
  const changed = (target, text, verify) => ({ target, text, verify });

  topic('tools', 'Shortcuts, filters and messages', 'workspace');
  chapter('Pin an order shortcut', async $ => {
    const screen = $.role('region','Order register');
    const pin = screen.role('button',/^Add to My shortcuts$/);
    const pinned = screen.role('button',/^In My shortcuts$/);
    await screen.is('visible');
    if (!await pinned.count()) await click(pin, 'Pin the register to My shortcuts.', visible(pinned, 'The star marks a personal shortcut.', 'pressed'));
    await click(pinned, 'Remove the personal shortcut.', visible(pin, 'The register is still available from Daily work.'));
    const home = button(/^annper Workspace .* home$/);
    await click(home, 'Go home without closing any work.', visible($.text(/Orders, customers, inventory and operational analytics/).first(), 'Home shows the application introduction.'));
    await click($.role('tab','Order register'), 'Return through the open tab.', visible(pin, 'The order register is still open.'));
  });
  chapter('Save and reuse a filter', async $ => {
    const filter = $.role('search','Filter Order register');
    const grid = $.role('table','Order register'), status = filter.label('Status');
    const saved = filter.label('Saved filters'), name = 'Confirmed orders';
    const dialog = $.dialog('Save this filter'), field = dialog.role('textbox').first();
    const rows = count => changed(grid.role('rowheader').first(), count === 1 ? 'Only one confirmed order matches.' : 'Both orders are shown.', () => grid.role('rowheader').hasCount(count));
    if (!await filter.count()) await click(button(/^Filter/), 'Open the order filters.', visible(status, 'Filter by order status.'));
    if (!(await saved.options()).includes(name)) {
      await select(status, /^Confirmed$/, 'Select Confirmed.', rows(1));
      await click(filter.role('button','Save this filter…'), 'Save this combination for later.', visible(field, 'Give the filter a name.'));
      await fill(field, name, 'Name the filter “Confirmed orders”.', value(field, name, 'This is the name that will appear in the list.'));
      await click(dialog.role('button','Save filter'), 'Save the filter.', visible(saved.role('option',name), 'The list now includes Confirmed orders.'));
    }
    await click(filter.role('button','Clear filter'), 'Clear the active criteria.', rows(2));
    await select(saved, /^Confirmed orders$/, 'Apply the saved filter again.', rows(1));
    await click(filter.role('button','Delete saved filter'), 'Remove the sample saved filter.',
      changed(saved, 'The saved definition has been removed.', () => saved.role('option',name).is('gone')));
    await click(filter.role('button','Clear filter'), 'Clear the remaining criteria.', rows(2));
    await click(button('Filter'), 'Close the filter panel.', visible(button('Filter'), 'The register has its full working area again.'));
  });
  chapter('Search and sort the register', async $ => {
    const search = $.role('search', 'Search Order register'), find = search.role('searchbox','Find');
    const amount = $.role('table','Order register').role('button', /^AMOUNT/);
    await click(button('Search'),'Search within the visible rows.',visible(find,'Find highlights matching cells without filtering rows.'));
    await fill(find,'Alpine','Find Alpine in the register.',changed(search.role('status'),'The first matching cell is highlighted.',()=>search.role('status').shows(/1 of 1/)));
    await click(search.role('button','Close search'),'Close the search bar.',visible(amount,'Sort directly from a column header.'));
    await click(amount,'Sort the amounts in ascending order.',visible(button(/^AMOUNT ?, SORTED ASCENDING$/),'The header announces ascending order.'));
    await click(amount,'Reverse the sort.',visible(button(/^AMOUNT ?, SORTED DESCENDING$/),'The largest amount now comes first.'));
  });
  chapter('Group orders by status', async $ => {
    const panel = $.dialog('Customise view: Order register');
    const field = panel.label('Group rows by');
    const grid = $.role('table','Order register');
    async function openLayout() {
      let item = button('Customise view');
      if (!await item.count()) {
        item = $.role('menuitem','Customise view');
        await click(button('More'), 'Show the additional grid commands.', visible(item, 'Customise view controls layout and grouping.'));
      }
      await click(item, 'Open the grid layout.', visible(field, 'Choose a grouping column.'));
    }
    await openLayout();
    await select(field, /^Status$/, 'Group by order status.', selected(field, 'Status', 'The group setting is ready to apply.'));
    await click(panel.role('button','Apply'), 'Apply the grouping.',
      changed(grid.role('rowheader').first(), 'Confirmed and pending orders have separate groups.', () => grid.shows(/Confirmed.*ORD-1036.*Pending.*ORD-1041|Pending.*ORD-1041.*Confirmed.*ORD-1036/)));
    await openLayout();
    await click(panel.role('button','Reset to defaults'), 'Restore the published layout.',
      changed(grid.role('rowheader').first(), 'Your custom grouping is cleared.', () => panel.is('gone')));
  });
  chapter('Read and acknowledge messages', async $ => {
    const messages = $.dialog('Messages'), mark = messages.role('button','Mark as read');
    const acknowledge = messages.role('button',/^Acknowledge/).first();
    await click(button('Messages 2 unread'), 'Open the two unread messages.', visible(mark, 'One message can be marked as read.'));
    await click(mark, 'Mark the ordinary message as read.', changed(acknowledge, 'The other message requires acknowledgement.', () => messages.text('Unread').hasCount(1)));
    await click(acknowledge, 'Acknowledge the remaining sample notice.', changed(messages.role('button','Close'), 'No unread notices remain.', () => messages.text('Unread').hasCount(0)));
    await click(messages.role('button','Close'), 'Close Messages.', visible(button('Messages 0 unread'), 'The unread count has cleared.'));
  });

  topic('stock', 'Inventory, products and regions', 'workspace');
  chapter('Update stock by product', async $ => {
    const stock = $.role('region','Inventory by product'), bar = $.role('toolbar','Inventory by product commands');
    const location = stock.role('table','Risk Monitor').label('Available for London');
    await enter('Inventory by product', visible(stock.role('table','Operations Core').role('rowheader','London'), 'The table shows stock by location for Operations Core.'));
    await click(stock.role('button','Insight Analytics Analytics'), 'Select Insight Analytics.', visible(stock.role('table','Insight Analytics').role('rowheader','London'), 'The detail rows follow the selected product.'));
    await click(bar.role('button','Next record'), 'Move to the next product.', visible(location, 'Risk Monitor has its own availability for London.'));
    const count = String(Number(await location.readValue()) + 7);
    await fill(location, count, 'Add seven units to London stock.', value(location, count, 'The new stock count is still a draft.'));
    await click(bar.role('button','Save'), 'Save the stock change.', visible(bar.role('button','Save'), 'The stock change has been saved.', 'disabled'));
    await click(bar.role('button','Refresh'), 'Reload the saved stock.', value(location, count, 'The new count persists after refresh.'));
  });
  chapter('Assign a product to a customer', async $ => {
    const links = $.role('region','Customer products'), risk = links.label('Risk Monitor Controls');
    const assign = links.role('button','Assign the ticked products');
    await enter('Customer products', visible(risk, 'Risk Monitor is available to assign.'));
    await click(risk, 'Tick Risk Monitor.', visible(assign, 'The Assign command is available.', 'enabled'));
    await click(assign, 'Assign the ticked product.', visible(links.label('Risk Monitor Controls · Not yet saved'), 'The new link is marked as unsaved.'));
    await click($.role('toolbar','Customer products commands').role('button','Save'), 'Save the relationship.',
      visible(links.label('Risk Monitor Controls · Saved: your role cannot remove it.'), 'This role can add a link but cannot remove a saved link.', 'disabled'));
  });
  chapter('Explore the regional hierarchy', async $ => {
    const regions = $.role('region','Regional hierarchy'), tree = regions.role('tree','Organization');
    await enter('Regional hierarchy', visible(regions.role('button','Collapse all'), 'The tree groups regions under their parents.'));
    await click(regions.role('button','Collapse all'), 'Collapse all branches.', visible(tree.role('treeitem','Global Operations'), 'Only the root remains.', 'collapsed'));
    await click(regions.role('button','Expand all'), 'Expand the hierarchy.', visible(tree.role('treeitem','EMEA'), 'The EMEA branch is expanded.', 'expanded'));
    await click(tree.role('treeitem','European Union'), 'Select European Union.', changed(regions.role('heading','European Union'), 'The detail identifies EMEA as its parent.', () => regions.shows(/Parent\s*EMEA/)));
  });

  topic('analysis', 'Repricing, charts and export', 'workspace');
  chapter('Validate and run a sample action', async $ => {
    const action = $.role('region','Repricing action'), run = $.role('toolbar','Repricing action commands').role('button','Run action');
    const region = action.label('Region'), rate = action.label('Adjustment percentage'), reason = action.label('Business reason');
    const confirm = $.role('alertdialog','Repricing action: confirm');
    await enter('Repricing action', visible(rate, 'This form sends a business action for a selected region.'));
    await fill(rate,'25','Try an adjustment above the limit.',value(rate,'25','The entered rate is 25%.'));
    await click(run,'Check the proposed action.', visible(rate, 'The form rejects the rate before submitting.', 'invalid'));
    await select(region, /^European Union$/, 'Choose European Union.', selected(region,'European Union','The region is set.'));
    await fill(rate,'3.5','Correct the rate to 3.5%.',value(rate,'3.5','The rate is now within the limit.'));
    await fill(reason,'Quarterly review','Enter a business reason.',value(reason,'Quarterly review','The reason will appear in the confirmation.'));
    await click(run,'Review the proposed sample adjustment.',visible(confirm.role('button','Do not run'), 'The confirmation offers a way to back out.'));
    await click(confirm.role('button','Run action'),'Run the action against the local sample.',
      changed($.text('Adjustment scheduled').first(), 'Four active products are affected.', () => action.shows(/Adjustment scheduled.*Active products affected 4/)));
  });
  chapter('Compare actuals with targets and export', async $ => {
    const sales = $.role('region','Sales performance'), period = sales.label('Period');
    const table = sales.role('table','Actual against target: values behind the chart');
    await enter('Sales performance', visible(period, 'Actual sales and targets share the same chart.'));
    await select(period, /^Last 3 months$/, 'Limit the chart to the last three months.',
      changed(table.role('rowheader').first(), 'The supporting table now contains July, August and September.', async () => { await table.role('rowheader').hasCount(3); await table.shows(/Jul.*Aug.*Sep/); }));
    await click($.role('toolbar','Sales performance commands').role('button','Export'), 'Export the filtered chart data.',
      visible($.role('region','Background jobs').role('link',/^Download sales-performance-/), 'The export job has finished. Its download link is ready.'));
  });

  topic('risk', 'Risk register and desk limits', 'workspace');
  chapter('Update a risk rating', async $ => {
    const grid = $.role('table','Risk register'), edit = $.role('toolbar','Risk register commands').role('button','Edit');
    const form = $.dialog(/^Edit risk/), rating = form.label('Rating');
    await select($.label('Switch application'), /^Risk & Controls$/, 'Switch to Risk & Controls.', visible(grid.role('rowheader','RSK-021'), 'The risk register replaces the Operations Hub screens.'));
    await click(grid.label('Select risk RSK-019'), 'Select the market data risk.', visible(edit, 'The selected risk can be edited.', 'enabled'));
    await click(edit, 'Open the risk.', value(form.label('Risk title'),'Market data provider latency','Review the market data provider rating.'));
    await select(rating,/^High$/, 'Raise the rating to High.',selected(rating,'High','The form shows the new rating.'));
    await click(form.role('button','Save changes'), 'Save the risk assessment.', visible(grid.role('row',undefined,{text:/^RSK-019.*High/}), 'The register now shows High for RSK-019.'));
  });
  chapter('Compare a pass with a breach', async $ => {
    const check = $.role('region','Run limit check'), desk = check.label('Desk'), place = check.label('Jurisdiction');
    const position = check.label('Position value'), run = $.role('toolbar','Run limit check commands').role('button','Run action');
    await enter('Run limit check', value(position,'850000','The starting position is £850,000.'));
    await select(desk,/^London Rates$/, 'Choose the London Rates desk.',selected(desk,'London Rates','The desk determines the limit.'));
    await select(place,/^United Kingdom$/, 'Choose the United Kingdom.',selected(place,'United Kingdom','The jurisdiction is set.'));
    await click(run, 'Check the position.', changed($.text('Within limit').first(),'The position has £150,000 of headroom.', () => check.shows(/Headroom £150,000/)));
    await fill(position,'1200000','Raise the position to £1.2 million.',value(position,'1200000','This amount exceeds the £1 million limit.'));
    await click(run, 'Run the check again.', changed($.text('Limit breached').first(),'The position exceeds the limit by £200,000.', () => check.shows(/Excess £200,000/)));
    await select($.label('Switch application'), /^Operations Hub$/, 'Return to Operations Hub.', visible($.role('tab','Order register'),'The order register is active again.', 'selected'));
  });
};
