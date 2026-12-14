'use strict';
// S1 to S4 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): annper Studio. Studio keeps its
// drafts in the page, so each pass starts from the sample configuration; only the theme is stored.
// System design §11.2, §11.4, §15.6, §15.7.

const studio = $ => ({
  go: name => $.role('navigation', 'Studio pages').role('button', new RegExp('^' + name.replace(/[&]/g, '\\$&'))).click(),
  // By the person's name; the option also lists their Studio roles.
  signIn: name => chooseMatching($.label('Signed in as'), name instanceof RegExp ? name : new RegExp('^' + name + ' —')),
  version: pattern => chooseMatching($.label('Version'), pattern),
  inspector: $.role('region', 'Inspector'),
  main: $.role('main'),
});
// Chooses the first option of a select whose text matches the pattern.
async function chooseMatching(select, pattern) {
  const text = (await select.options()).find(t => pattern.test(t));
  if (text === undefined) throw new Error(`${select}: no option matches ${pattern}`);
  return select.choose(text);
}
// A time as a person in London types it into a date-time field, and as the field then holds it.
function london(ms) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const p = type => parts.find(x => x.type === type).value;
  return { date: p('day') + p('month') + p('year'), time: p('hour') + p('minute'), value: `${p('year')}-${p('month')}-${p('day')}T${p('hour')}:${p('minute')}` };
}
// Studio commits a field's change when the field is left.
const commit = async (field, text) => { await field.fill(text); await field.press('Tab'); };

module.exports = ({ journey, change }) => {
  journey('S1 Configuring a change', { passes: ['first', 'return'] }, async ({ open, step, ui }) => {
    const page = await open('studio'), $ = ui(page), s = studio($);

    await step('the configurator opens the Operations Hub draft', async () => {
      await $.label('Application').role('option', 'Operations Hub').is('selected');
      await $.label('Signed in as').role('option', /^Jordan Lee/).is('selected');
      await $.label('Version').role('option', /^Draft 2026\.09\.2/).is('selected');
    });

    await step('a screen\'s caption and one of its fields are changed', async () => {
      await s.go('Screen designer');
      await $.role('region', 'Screens, fields and commands').role('button', /^Order register Grid/).click();
      await commit(s.inspector.label('Caption'), 'Order register (Q3)');
      await $.role('region', 'Screens, fields and commands').role('button', /^Order register \(Q3\) Grid/).is('visible');
      await $.role('region', 'Screens, fields and commands').role('button', /^Owner text/).click();
      await s.inspector.role('tab', 'Field').is('selected');
      await commit(s.inspector.label('Caption'), "Account owner (O'Neil team)");
      await $.role('region', 'Screens, fields and commands').role('button', /^Account owner \(O'Neil team\) text/).is('visible');
      await $.role('region', 'Screen preview').role('columnheader', "Account owner (O'Neil team)").is('visible');
    });

    await step('undo and redo step through the changes', async () => {
      await $.role('button', 'Undo last configuration change').click();
      await $.role('region', 'Screens, fields and commands').role('button', /^Owner text/).is('visible');
      await $.role('button', 'Redo configuration change').click();
      await $.role('region', 'Screens, fields and commands').role('button', /^Account owner \(O'Neil team\) text/).is('visible');
    });

    await step('a command is added to the screen', async () => {
      await $.role('region', 'Screens, fields and commands').role('button', /^Order register \(Q3\) Grid/).click();
      await s.inspector.role('tab', 'Command').click();
      await s.inspector.label('Command to add').choose('Close — Close');
      await s.inspector.role('button', /^＋ Add/).click();
      await $.role('region', 'Screens, fields and commands').role('button', /^Close Close · orders/).is('visible');
      await $.role('region', 'Screen preview').role('toolbar', 'Commands shown').shows('Close');
    });

    await step('a DataClass, a value list and a report are changed', async () => {
      await s.go('DataClasses');
      await s.main.role('button', /^Orders query/).click();
      await commit(s.main.label('Timeout seconds'), '45');
      await s.go('Value lists');
      await s.main.role('button', /^Order status static values/).click();
      await s.main.role('button', '＋ Add value').click();
      await commit(s.main.label('Stored value, value 4'), 'Pending');
      await commit(s.main.label('Display label, value 4'), 'On hold');
      await s.go('Reports');
      await s.main.role('button', /^Order register export tabular/).click();
      await commit(s.main.label('Title'), 'Orders export — Q3');
    });

    await step('validation lists the error, leads to its object, and passes once it is fixed', async () => {
      await $.role('button', 'Validate configuration').click();
      await $.text(/Errors block publication/).first().is('visible');
      await s.go('Validation');
      const result = s.main.role('article').first();
      await result.shows('error DUPLICATE_ID Duplicate stored value "Pending".');
      await result.role('button', /^Open/).click();
      await s.main.role('heading', 'Order status').is('visible');
      await commit(s.main.label('Stored value, value 4'), 'OnHold');
      await $.role('button', 'Validate configuration').click();
      await $.text(/Candidate passed validation/).first().is('visible');
      await $.role('navigation', 'Studio pages').role('button', 'Validation 0 errors').is('visible');
    });

    await step('impact analysis lists what the change affects', async () => {
      await s.go('Impact analysis');
      await s.main.shows('Impact of Draft 2026.09.2 on Published 2026.09.1');
      await s.main.shows('CHANGED DIRECTLY DataClass · Orders Report · Order register export Screen · Order register (Q3) Application user · Sara Evans Value list · Order status');
      await s.main.shows('AT-ORD-001 Order register: grid, edit and export');
      await s.main.role('button', 'Value list · Order status').first().click();
      await s.main.role('heading', 'Order status').is('visible');
    });

    await step('the comparison shows the draft against the published version', async () => {
      await s.go('Versions');
      const row = text => s.main.role('row', undefined, { text });
      await row(/^timeoutSeconds\s+15\s+45\s+changed$/).is('visible');
      await row(/^title\s+Order register\s+Orders export — Q3\s+changed$/).is('visible');
      await row(/^caption\s+Order register\s+Order register \(Q3\)\s+changed$/).is('visible');
      await row(/^fields\.owner\.caption\s+Owner\s+Account owner \(O'Neil team\)\s+changed$/).is('visible');
      await row(/^values\.OnHold\.label\s+absent\s+On hold\s+added$/).is('visible');
      await row(/^overrides\.#0\.screenId\s+absent\s+customers\s+added$/).is('visible');
      await row(/^overrides\s/).is('gone');   // an empty list that gained an entry is not reported as removed (fixed 14 December)
    });
  });

  journey('S2 Review and publication', { passes: ['first', 'return'] }, async ({ open, step, ui, clock }) => {
    const page = await open('studio'), $ = ui(page), s = studio($);
    const note = text => $.text(text).first();
    const versions = $.label('Version');
    const changeCaption = async caption => {
      await s.go('Screen designer');
      await $.role('region', 'Screens, fields and commands').role('button', /^Order register/).first().click();
      await commit(s.inspector.label('Caption'), caption);
    };
    const approve = async (who, kind, reason = kind + ' review complete') => {
      await s.signIn(who);
      await s.go('Versions');
      await commit(s.main.label(`Reason for ${kind.toLowerCase()} approval`), reason);
      await s.main.role('button', `Record ${kind.toLowerCase()} approval`).click();
    };
    const validate = async () => {
      await $.role('button', 'Validate configuration').click();
      await note(/Candidate passed validation/).is('visible');
    };

    await step('two platform administrators give Priya Raman the security review role as well', async () => {
      await s.signIn(/^Sam Okafor/);
      await s.go('Studio users');
      await s.main.role('table', 'Studio users').role('button', 'Priya Raman').click();
      await s.main.role('button', '＋ Propose a Studio role').click();
      const propose = $.dialog(/Propose/);
      await propose.label(/Studio role/).choose('approver-security: Records the Security publication approval.');
      await propose.label(/Reason/).fill('Second review role for the release');
      await propose.role('button', 'Propose grant').click();
      await propose.is('gone');
      await s.signIn(/^Elena Ruiz/);
      await s.go('Studio users');
      await s.main.role('button', 'Approve approver-security for Priya Raman').click();
      const decide = $.dialog(/Approve/);
      await decide.label(/Reason/).fill('Approved');
      await decide.role('button', 'Approve grant').click();
      await decide.is('gone');
      await $.label('Signed in as').role('option', 'Priya Raman — approver-product, approver-security').is('visible');
    });

    await step('publishing a draft that has not been validated goes to validation first', async () => {
      await s.signIn('Jordan Lee');
      await changeCaption('Order register — release');
      await $.role('button', 'Publish configuration').click();
      await s.main.role('heading', 'Validation').is('visible');
      await validate();
    });

    await step('the author cannot approve, and an approval needs the warning accepted and a reason', async () => {
      await s.go('Versions');
      await s.main.role('button', 'Record product approval').is('disabled');
      await approve('Priya Raman', 'Product');
      await note(/Accept or resolve every warning/).is('visible');
      await s.signIn('Jordan Lee');
      await s.go('Versions');
      await s.main.label('Accept USER_CANNOT_START under WR-05').check();
      await approve('Priya Raman', 'Product', '');
      await note(/approval reason is required/).is('visible');
      await approve('Priya Raman', 'Product');
      await note(/Product approval recorded/).is('visible');
    });

    await step('the person who gave one approval cannot give a second, even holding both review roles', async () => {
      await s.main.role('button', 'Record security approval').is('disabled');
      await s.main.shows('Priya Raman has already given the Product approval and cannot give a second.');
      await s.main.role('button', 'Publish now').is('disabled');
    });

    await step('three different people give the three approvals', async () => {
      await approve('Alex Morgan', 'Security');
      await note(/Security approval recorded/).is('visible');
      await approve('Dana Whitlock', 'Test');
      await note(/Test approval recorded/).is('visible');
      await s.signIn('Jordan Lee');
      await s.go('Versions');
      await s.main.shows('Independent approvals 3 of 3');
    });

    await step('publication needs a reason and a confirmation, and records who published', async () => {
      await s.main.role('button', 'Publish now').click();
      await note(/publication reason is required/).is('visible');
      await commit(s.main.label('Publication reason'), 'Caption change for the release');
      await s.main.role('button', 'Publish now').click();
      const confirm = $.dialog(/Publish/);
      await confirm.role('button', 'Publish').click();
      await confirm.is('visible');
      await confirm.role('checkbox').first().check();
      await confirm.role('button', 'Publish').click();
      await confirm.is('gone');
      await versions.role('option', /^Published 2026\.09\.2/).is('visible');
      await versions.role('option', /^Superseded 2026\.09\.1/).is('visible');
      await versions.role('option', /^Draft 2026\.09\.3/).is('visible');
      await s.go('Audit history');
      await s.main.role('row', undefined, { text: /Published version.*Jordan Lee|Jordan Lee.*Published version/ }).first().shows('Caption change for the release');
    });

    const approvedCandidate = async caption => {
      await s.signIn('Jordan Lee');
      await s.version(/^Draft /);
      await changeCaption(caption);
      await validate();
      await s.go('Versions');
      await s.main.label('Accept USER_CANNOT_START under WR-05').check();
      for (const [who, kind] of [['Priya Raman', 'Product'], ['Alex Morgan', 'Security'], ['Dana Whitlock', 'Test']]) {
        await approve(who, kind);
        await note(new RegExp(kind + ' approval recorded')).is('visible');
      }
      await s.signIn('Jordan Lee');
      await s.go('Versions');
    };

    await step('a scheduled publication runs when it falls due, as the person who scheduled it', async () => {
      await approvedCandidate('Order register — night release');
      await commit(s.main.label('Publication reason'), 'Night release');
      const due = Math.ceil((clock.now() + 3600000) / 60000) * 60000, at = london(due);
      const when = s.main.label('Schedule publication (optional)');
      await when.type(at.date);   // the year takes up to six digits, so Tab moves on to the time
      await page.press('Tab');
      await page.type(at.time);
      await when.hasValue(at.value);
      await s.main.role('button', 'Schedule').click();
      await s.main.shows(/Scheduled for/);
      await s.signIn('Priya Raman');
      await clock.advance(30 * 60000);
      await s.go('Versions');
      await s.main.shows(/Scheduled for/);
      await clock.advance(due - clock.now() + 1500);
      await note('Scheduled publication activated.').is('visible');
      await $.label('Version').role('option', /^Published 2026\.09\.3/).is('visible');
      await s.go('Audit history');
      await s.main.role('row', undefined, { text: /Published version/ }).first().shows('Jordan Lee');
    });

    await step('a rollback needs a reason, withdraws the active version, and keeps the draft', async () => {
      await s.signIn('Jordan Lee');
      await s.go('Versions');
      await s.main.role('button', 'Roll back to 2026.09.2').click();
      const rollback = $.dialog(/Roll ?back/i);
      await rollback.role('checkbox').first().check();
      await rollback.role('button', 'Rollback').click();
      await rollback.is('visible');
      await rollback.role('textbox').first().fill('Night release caption was wrong');
      await rollback.role('button', 'Rollback').click();
      await rollback.is('gone');
      await versions.role('option', /^Withdrawn 2026\.09\.3/).is('visible');
      await versions.role('option', /^Published 2026\.09\.2/).is('visible');
      await s.version(/^Draft /);
      await s.go('Screen designer');
      await $.role('region', 'Screens, fields and commands').role('button', /^Order register — night release Grid/).is('visible');
    });

    await step('a superseded version is retired, with a reason', async () => {
      await s.go('Versions');
      await s.main.role('button', 'Retire 2026.09.1').click();
      const retire = $.dialog(/Retire/i);
      await retire.role('checkbox').first().check();
      await retire.role('textbox').first().fill('Nothing left to reconcile');
      await retire.role('button', 'Retire').click();
      await retire.is('gone');
      await versions.role('option', /^Retired 2026\.09\.1/).is('visible');
    });

    await step('a scheduled publication is cancelled when it falls due if its scheduler has lost the role', async () => {
      await approvedCandidate('Order register — weekend release');
      await commit(s.main.label('Publication reason'), 'Weekend release');
      const due = Math.ceil((clock.now() + 3600000) / 60000) * 60000, at = london(due);
      await s.main.label('Schedule publication (optional)').type(at.date);
      await page.press('Tab');
      await page.type(at.time);
      await s.main.role('button', 'Schedule').click();
      await s.main.shows(/Scheduled for/);
      await s.signIn('Sam Okafor');
      await s.go('Studio users');
      await s.main.role('table', 'Studio users').role('button', 'Jordan Lee').click();
      await s.main.role('button', 'Revoke configurator from Jordan Lee').click();
      const revoke = $.dialog(/Revoke/i);
      await revoke.role('textbox').first().fill('Moved to another team');
      await revoke.role('button', 'Revoke Studio role').click();
      await revoke.is('gone');
      await clock.advance(due - clock.now() + 1500);
      await note('A scheduled publication was cancelled: the person who scheduled it no longer holds the configurator role.').is('visible');
      await versions.role('option', /^Published 2026\.09\.2/).is('visible');
    });
  });

  journey('S3 Application roles and users', { passes: ['first', 'return'] }, async ({ open, step, ui }) => {
    const page = await open('studio'), $ = ui(page), s = studio($);
    const sections = $.role('tablist', 'Application role sections');

    await step('the security administrator adds an application role with screen permissions', async () => {
      await s.signIn('Alex Morgan');
      await s.go('Application roles');
      await s.main.role('button', '＋ Add application role').click();
      const add = $.dialog(/role/i);
      await add.label('Stable role ID').fill('orders-auditor');
      await add.label('Application role name').fill('Orders auditor');
      await add.role('button', 'Create application role').click();
      await add.is('gone');
      await s.main.role('tab', 'Orders auditor').is('selected');
      await s.main.label('Read on Order register').check();
      await s.main.label('Export on Order register').check();
      await s.main.label('Read on Order register').is('checked');
    });

    await step('the role gets a field policy and a row scope', async () => {
      await sections.role('tab', 'Field policies').click();
      const policies = s.main.role('tabpanel', 'Field policies');
      await policies.role('button', '＋ Add field policy').click();
      await policies.label('Screen, field policy 1').choose('Order register');
      await policies.label('Field, field policy 1').choose('Owner');
      await policies.label('Read, field policy 1').uncheck();
      await policies.label('Write, field policy 1').uncheck();
      await policies.label('Read, field policy 1').is('unchecked');
      await sections.role('tab', 'Row scope').click();
      const scopes = s.main.role('tabpanel', 'Row scope');
      await scopes.role('button', '＋ Add row scope').click();
      await scopes.label('DataClass, row scope 1').choose('Orders');
      await scopes.label('Result field, row scope 1').choose('region');
      await scopes.label('Operator, row scope 1').choose('equals');
      await scopes.label('Trusted context, row scope 1').choose('session.region');
    });

    await step('the role is given to an application user', async () => {
      await s.go('Application users');
      await s.main.role('table', 'Application users of Operations Hub').role('button', 'Maya Chen').click();
      const maya = s.main.role('region', 'Application user Maya Chen');
      await maya.role('group', 'Application roles of Operations Hub held').label('Orders auditor').check();
      await maya.role('group', 'Application roles of Operations Hub held').label('Orders auditor').is('checked');
    });

    await step('the configurator cannot change application roles', async () => {
      await s.signIn('Jordan Lee');
      await s.go('Application roles');
      await s.main.role('tab', 'Orders auditor').click();
      await s.main.shows('Read-only. Only a security administrator (Alex Morgan) can change application roles and application users.');
      await sections.role('tab', 'Screen permissions').click();
      await s.main.label('Read on Order register').is('disabled');
    });

    await step('the role and its assignment travel with the draft, and are published with it', async () => {
      await s.go('Versions');
      const row = text => s.main.role('row', undefined, { text });
      await row(/Orders auditor/).first().is('visible');
      await $.role('button', 'Validate configuration').click();
      await $.text(/Candidate passed validation/).first().is('visible');
      await s.go('Versions');
      const accept = s.main.role('checkbox', /^Accept /);
      for (let i = 0, n = await accept.count(); i < n; i++) await accept.nth(i).check();
      for (const [who, kind] of [['Priya Raman', 'Product'], ['Nadia Hassan', 'Security'], ['Dana Whitlock', 'Test']]) {
        await s.signIn(who);
        await s.go('Versions');
        await commit(s.main.label(`Reason for ${kind.toLowerCase()} approval`), kind + ' review complete');
        await s.main.role('button', `Record ${kind.toLowerCase()} approval`).click();
        await $.text(new RegExp(kind + ' approval recorded')).first().is('visible');
      }
      await s.signIn('Jordan Lee');
      await s.go('Versions');
      await commit(s.main.label('Publication reason'), 'Orders auditor role');
      await s.main.role('button', 'Publish now').click();
      const confirm = $.dialog(/Publish/);
      await confirm.role('checkbox').first().check();
      await confirm.role('button', 'Publish').click();
      await confirm.is('gone');
      await s.version(/^Published 2026\.09\.2/);
      await s.go('Application roles');
      await s.main.role('tab', 'Orders auditor').is('visible');
      await s.go('Application users');
      await s.main.role('table', 'Application users of Operations Hub').shows(/Maya Chen.*Orders auditor/);
    });
  });

  journey('S4 Studio access', { passes: ['first', 'return'] }, async ({ open, step, ui }) => {
    const page = await open('studio'), $ = ui(page), s = studio($);
    const people = s.main.role('table', 'Studio users'), pending = s.main.role('region', 'Pending approvals');
    const note = text => $.text(text).first();
    const choose = async name => { await people.role('button', name).click(); await s.main.role('region', 'Studio user ' + name).is('visible'); };

    await step('a Studio role proposed by one administrator waits for a second', async () => {
      await s.signIn('Sam Okafor');
      await s.go('Studio users');
      await choose('Nadia Hassan');
      await s.main.role('button', '＋ Propose a Studio role').click();
      const propose = $.dialog(/Propose/);
      await propose.label(/Studio role/).choose('approver-test: Records the Test publication approval.');
      await propose.label(/Reason/).fill('Cover for the test approver');
      await propose.role('button', 'Propose grant').click();
      await propose.is('gone');
      await pending.role('button', 'Approve approver-test for Nadia Hassan').is('visible');
      await $.label('Signed in as').role('option', 'Nadia Hassan — approver-security').is('visible');
    });

    await step('the person who proposed a grant cannot decide it', async () => {
      await pending.role('button', 'Approve approver-test for Nadia Hassan').click();
      const decide = $.dialog(/Approve/);
      await decide.label(/Reason/).fill('My own proposal');
      await decide.role('button', 'Approve grant').click();
      await note(/proposed a grant cannot decide it/).is('visible');
      await decide.is('visible');   // refused, and left open for the person to close
      await decide.press('Escape');
      await decide.is('gone');
      await $.label('Signed in as').role('option', 'Nadia Hassan — approver-security').is('visible');
    });

    await step('a second administrator approves, and the role is held', async () => {
      await s.signIn('Elena Ruiz');
      await s.go('Studio users');
      await pending.role('button', 'Approve approver-test for Nadia Hassan').click();
      const decide = $.dialog(/Approve/);
      await decide.label(/Reason/).fill('Approved for the release');
      await decide.role('button', 'Approve grant').click();
      await decide.is('gone');
      await $.label('Signed in as').role('option', 'Nadia Hassan — approver-security, approver-test').is('visible');
      await pending.role('button', 'Approve approver-test for Nadia Hassan').is('gone');
    });

    await step('nobody changes their own Studio roles', async () => {
      await choose('Elena Ruiz');
      await s.main.role('button', '＋ Propose a Studio role').click();
      const propose = $.dialog(/Propose/);
      await propose.label(/Studio role/).choose('configurator: Changes an application draft except its connections, application roles and application users; validates, publishes an approved candidate, rolls back and retires; creates and deletes applications.');
      await propose.label(/Reason/).fill('Myself');
      await propose.role('button', 'Propose grant').click();
      await note('Nobody can change their own Studio roles. Another platform administrator must do it.').is('visible');
      await propose.press('Escape');
      await propose.is('gone');
      await $.label('Signed in as').role('option', 'Elena Ruiz — platform-administrator, support-operator').is('visible');
    });

    await step('a person who holds a Studio role cannot be removed', async () => {
      await choose('Nadia Hassan');
      await s.main.role('button', 'Remove Studio user').click();
      const remove = $.dialog('Remove Nadia Hassan');
      await remove.shows('Only a person who holds no Studio role and has no pending grant can be removed.');
      await remove.label('Reason').fill('Leaving');
      await remove.role('button', 'Remove Studio user').click();
      await note('Nadia Hassan still holds a Studio role. Revoke every Studio role first.').is('visible');
      await remove.press('Escape');
      await remove.is('gone');
      await people.role('button', 'Nadia Hassan').is('visible');
    });

    await step('a Studio role is revoked with a reason', async () => {
      await choose('Nadia Hassan');
      await s.main.role('button', 'Revoke approver-test from Nadia Hassan').click();
      const revoke = $.dialog(/Revoke/i);
      await revoke.role('textbox').first().fill('Cover ended');
      await revoke.role('button', 'Revoke Studio role').click();
      await revoke.is('gone');
      await $.label('Signed in as').role('option', 'Nadia Hassan — approver-security').is('visible');
    });

    await step('a newly registered Studio user with no role can change nothing', async () => {
      await s.main.role('button', '＋ Register Studio user').click();
      const register = $.dialog(/Register/i);
      await register.role('textbox').nth(0).fill('zoe.kowalski');
      await register.role('textbox').nth(1).fill('Zoë Kowalski-Brown');
      await register.role('textbox').nth(2).fill('zoe.kowalski-brown@example.test');
      await register.role('button', 'Register Studio user').click();
      await register.is('gone');
      await people.role('button', 'Zoë Kowalski-Brown').is('visible');
      await s.signIn('Zoë Kowalski-Brown');
      await s.go('Screen designer');
      await s.inspector.label('Caption').is('disabled');
    });

    await step('Studio\'s own access audit records each step', async () => {
      await s.signIn('Sam Okafor');
      await s.go('Studio users');
      const audited = async pattern => s.main.role('row', undefined, { text: pattern }).is('visible');
      await audited(/Sam Okafor — Proposed Studio role administrators\.adm-08 Succeeded Cover for the test approver/);
      await audited(/Sam Okafor — Refused Studio access change administrators\.adm-08 Denied The person who proposed a grant cannot decide it\./);
      await audited(/Elena Ruiz — Approved Studio role administrators\.adm-08 Succeeded Approved for the release/);
      await audited(/Elena Ruiz — Refused Studio access change administrators\.adm-06 Denied Nobody can change their own Studio roles\./);
      await audited(/Elena Ruiz — Refused Studio access change administrators\.adm-08 Denied Nadia Hassan still holds a Studio role\./);
      await audited(/Elena Ruiz — Revoked Studio role administrators\.adm-08 Succeeded Cover ended/);
      await audited(/Elena Ruiz — Registered Studio user administrators\.adm-09 Succeeded — Subject zoe\.kowalski/);
    });
  });

  for (const missing of ['studio-metadata.js', 'studio-fixtures.js']) {
    change(`S1 change: ${missing} is missing`, { after: 'S1 Configuring a change', file: missing, remove: true }, async ({ open, step, ui }) => {
      const $ = ui(await open('studio'));
      await step('Studio says which file did not load, and shows nothing else', async () => {
        await $.role('alert').role('heading', 'annper Studio could not load its configuration').is('visible');
        await $.role('alert').shows(`config/${missing} did not load. Keep the config folder beside this page, then reload.`);
        await $.role('navigation', 'Studio pages').is('gone');
      });
    });
  }
};
