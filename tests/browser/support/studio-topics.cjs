'use strict';
// Studio examples use the current draft in each newly opened Studio page.
// Reviewer, security and database-owner identities are sample menu options.
module.exports = ({ topic, chapter, click, fill, select, visible, value, button, go, switchTo }) => {
  const write = (field, input, instruction) => fill(field, input, instruction, value(field, input, 'The field now reads “' + input + '”.'));
  const selected = (field, name, text) => visible(field.role('option', name), text, 'selected');
  const verify = (target, text, check) => ({ target, text, verify:check });

  topic('design','Application and screen design','studio');
  chapter('Configure the application shell', async ($, s) => {
    const shortcuts = s.main.label('Personal shortcuts (My shortcuts)');
    await go('Application', value(s.main.label('Display name'), 'Operations Hub','Application settings belong to this draft.'));
    await click(shortcuts, 'Turn personal shortcuts off in this draft.', visible(shortcuts, 'The published application is unchanged.', 'unchecked'));
    await click(button('Undo last configuration change'), 'Undo the change.', visible(shortcuts, 'The draft permits personal shortcuts again.', 'checked'));
  });
  chapter('Create a navigation group and preview it', async ($, s) => {
    const add = s.main.role('button','＋ Add group'), group = $.dialog('Add navigation group');
    await go('Navigation', visible(add, 'Navigation groups hold screen links.'));
    await click(add, 'Add a sample group.', visible(group.label('Stable group ID'),'The ID remains stable when the caption changes.'));
    await write(group.label('Stable group ID'), 'review', 'Use review as the group ID.');
    await write(group.label('Caption'), 'Review queue', 'Give the group a readable caption.');
    await click(group.role('button','Add group'), 'Create the draft group.', visible(s.main.role('button','Review queue'),'The group is now part of the navigation tree.'));
    const item = $.dialog('Add navigation item');
    await click(s.main.role('button','＋ Add item'),'Add a link to the group.',visible(item.label('Stable item ID'),'The link has its own ID and target.'));
    await write(item.label('Stable item ID'),'nav-review','Identify the navigation item.');
    await select(item.label('Group'),/^Review queue$/, 'Put the item in Review queue.', selected(item.label('Group'),'Review queue','The new group is selected.'));
    await write(item.label('Caption'),'Review orders','Label the link Review orders.');
    await select(item.label('Target screen'),/^Order register$/, 'Link to Order register.',selected(item.label('Target screen'),'Order register','The existing screen will open from this link.'));
    await click(item.role('button','Add item'),'Add the link.',visible(s.main.role('button','Review orders'),'Review orders is in the draft menu.'));
    const preview = $.dialog('Navigation preview');
    await click(s.main.role('button','▷ Preview navigation'),'Preview the menu as a user would see it.',visible(preview.text(/Review orders/).first(),'The preview includes the new link.'));
    await click(preview.role('button','Close'),'Close the preview.',visible(s.main.role('button','Review orders'),'The draft menu remains editable.'));
  });
  chapter('Edit a field and inspect its audit trail', async ($,s) => {
    const screens = $.role('region','Screens, fields and commands');
    const owner = screens.role('button',/^Owner text/), caption = s.inspector.label('Caption');
    await go('Screen designer', visible(owner, 'The order screen has an Owner field.'));
    await click(owner,'Inspect the Owner field.',value(caption,'Owner','The field caption controls the column label.'));
    await write(caption,'Account owner','Rename this column in the draft.');
    await click(button('Undo last configuration change'),'Undo the new caption.',value(caption,'Owner','The old caption is restored.'));
    await click(button('Redo configuration change'),'Redo the field change.',value(caption,'Account owner','The draft uses the new caption again.'));
    const filter = s.main.label('Filter audit records');
    const entry = s.main.role('row',undefined,{text:/Reapplied configuration change/}).first();
    await go('Audit history',visible(entry,'Studio recorded the redo.'));
    await fill(filter,'Reapplied','Find the redo in the audit history.',verify(entry,'Only matching audit entries remain.',()=>s.main.role('row',undefined,{text:/Undid configuration change/}).is('gone')));
  });

  topic('data','Data, reports and validation','studio');
  chapter('Check the logical connection', async ($,s) => {
    const register = s.main.role('button','＋ Register connection');
    await go('Connections',visible(register,'The configurator cannot register a connection.', 'disabled'));
    await switchTo('Chris Doyle');
    const check = s.main.role('button','⌁ Check selected'), result = $.dialog('Connection check: Operations data');
    await click(s.main.role('button','Operations data'),'Choose Operations data as the sample database owner.',visible(check,'The connection can be checked.', 'enabled'));
    await click(check,'Run the local sample connection check.',verify(result.role('button','Close'),'Studio reports Healthy for this simulated check.',()=>result.shows(/Health\s*Healthy/)));
    await click(result.role('button','Close'),'Close the check result.',visible(register,'The database owner can register connections.', 'enabled'));
    await switchTo('Jordan Lee');
  });
  chapter('Change a query and its export', async ($,s) => {
    const orders = s.main.role('button',/^Orders query/), timeout = s.main.label('Timeout seconds');
    await go('DataClasses', visible(orders,'The Orders query is a reusable data source.'));
    await click(orders,'Inspect the query timeout.',value(timeout,'15','The current timeout is 15 seconds.'));
    await write(timeout,'45','Allow 45 seconds for the Orders query.');
    const report = s.main.role('button',/^Order register export tabular/);
    await go('Reports',visible(report,'Report definitions control export titles and columns.'));
    await click(report,'Inspect the tabular export.',value(s.main.label('Title'),'Order register','This title appears on the report.'));
    await write(s.main.label('Title'),'Quarterly orders','Change the export title.');
  });
  chapter('Resolve a duplicate value', async ($,s) => {
    const list = s.main.role('button',/^Order status static values/), add = s.main.role('button','＋ Add value');
    const code = s.main.label('Stored value, value 4'), label = s.main.label('Display label, value 4');
    await go('Value lists',visible(list,'Order status is a list of stored codes and display labels.'));
    await click(list,'Open the order statuses.',visible(add,'Add another entry to the list.'));
    await click(add,'Append a fourth status.',visible(code,'The new row needs a unique stored value.'));
    await write(code,'Pending','Repeat Pending to demonstrate the duplicate check.');
    await write(label,'On hold','Use On hold as the display label.');
    const issue = s.main.role('article').first(), validate = button('Validate configuration');
    await click(validate,'Validate the draft with the duplicate code.',verify(issue,'The duplicate stored value blocks publication.',()=>issue.shows(/DUPLICATE_ID.*Pending/)));
    await click(issue.role('button',/^Open/),'Follow the validation issue.',visible(code,'Studio takes you back to the value list.'));
    await write(code,'OnHold','Give On hold a unique code.');
    await click(validate,'Revalidate the corrected draft.',visible($.text(/Candidate passed validation/).first(),'The blocking error is gone.'));
  });
  chapter('Trace impact and compare versions', async ($,s) => {
    await go('Impact analysis',visible(s.main.role('button','Value list · Order status').first(),'The impact report links directly to the changed value list.'));
    const timeout = s.main.role('row',undefined,{text:/^timeoutSeconds\s+15\s+45\s+changed$/});
    await go('Versions',visible(timeout,'The draft diff shows the timeout changing from 15 to 45 seconds.'));
  });

  topic('access','Application access and platform','studio');
  chapter('Create a draft application role', async ($,s) => {
    const create = s.main.role('button','＋ Add application role'), dialog = $.dialog(/role/i);
    await go('Application roles',visible(create,'The configurator has read-only access here.', 'disabled'));
    await switchTo('Alex Morgan');
    await click(create,'Create a role as the sample security administrator.',visible(dialog.label('Stable role ID'),'Application roles are scoped to Operations Hub.'));
    await write(dialog.label('Stable role ID'),'orders-auditor','Use a stable ID for the role.');
    await write(dialog.label('Application role name'),'Orders auditor','Name the role Orders auditor.');
    await click(dialog.role('button','Create application role'),'Create the role in the draft.',visible(s.main.role('tab','Orders auditor'),'The new role is selected.', 'selected'));
    const read = s.main.label('Read on Order register'), exportOrders = s.main.label('Export on Order register');
    await click(read,'Allow reading the order register.',visible(read,'Read access is checked.', 'checked'));
    await click(exportOrders,'Allow export for this role.',visible(exportOrders,'The draft role includes export permission.', 'checked'));
  });
  chapter('Assign the role in the draft', async ($,s) => {
    const user = s.main.role('table','Application users of Operations Hub').role('button','Maya Chen');
    await go('Application users',visible(user,'Application users receive roles from this application.'));
    const role = s.main.role('region','Application user Maya Chen').role('group','Application roles of Operations Hub held').label('Orders auditor');
    await click(user,'Inspect Maya Chen’s application roles.',visible(role,'Orders auditor is available for assignment.'));
    await click(role,'Assign the role to the sample user.',visible(role,'The assignment belongs to the draft and is not live.', 'checked'));
    await go('Versions',visible(s.main.role('row',undefined,{text:/Orders auditor/}).first(),'Version comparison includes the role change.'));
  });
  chapter('Separate Studio access from application access', async ($,s) => {
    await switchTo('Sam Okafor');
    await go('Studio roles',visible(s.main.role('heading','What each Studio role may do'),'Studio roles govern administration of the platform.'));
    const user = s.main.role('table','Studio users').role('button','Nadia Hassan');
    await go('Studio users',visible(user,'These identities administer Studio.'));
    await click(user,'Inspect a Studio administrator.',visible(s.main.role('button','＋ Propose a Studio role'),'Additional grants go through a separate proposal.'));
    await go('All applications',visible(s.main.role('button','＋ Create application'),'Each application has a separate version history.'));
    const messages = s.main.role('tab','System messages');
    await go('System',visible(messages,'System settings apply across applications.'));
    await click(messages,'Inspect the platform messages.',visible(s.main.role('tabpanel','System messages'),'These notices are read-only in Studio.'));
    await click(s.main.role('tab','Extension registry'),'Review the extension boundary.',visible($.text('Extension registration is blocked.'),'Extension registration remains blocked pending a design decision.'));
  });
};
