'use strict';
// S5 to S7 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): annper Studio. Building
// configuration from nothing, application users and their access, and the applications and versions themselves.
// Studio keeps its drafts in the page and stores only the theme, so each journey runs once (see 80-studio.cjs).
// System design §11.4, §15.6, §15.7.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { studio, commit, london, publication, chooseMatching } = require('../support/studio.cjs');

module.exports = ({ journey }) => {
  journey('S5 Building a screen', { passes: ['first'] }, async ({ open, step, ui, assert, download }) => {
    const page = await open('studio'), $ = ui(page), s = studio($);
    const note = text => $.text(text).first();
    // A refused dialog stays open, and the refusal stays as a warning until it is dismissed.
    const refused = async (dialog, submit) => { await dialog.role('button', submit).click(); await dialog.is('visible'); await s.dismissWarnings(); };
    // Deleting asks first. An item something else uses cannot be deleted, and the dialog says what uses it.
    const deleteSelected = async () => {
      await s.main.role('button', 'Delete').first().click();
      const ask = $.role('dialog', /^Delete/);
      await ask.role('button', 'Delete').click();
      await ask.is('gone');
    };
    const cannotDelete = async () => {
      await s.main.role('button', 'Delete').first().click();
      const ask = $.role('dialog', /^Cannot delete/);
      await ask.is('visible');
      await page.press('Escape');
      await ask.is('gone');
    };

    await step('only the database owner registers a connection, and a credential written into it is refused', async () => {
      await s.go('Connections');
      await s.main.role('button', '＋ Register connection').is('disabled');
      await s.signIn('Chris Doyle');
      await s.main.role('button', '＋ Register connection').click();
      const register = $.dialog('Register logical connection');
      await register.label('Logical ID').fill('fin-db');
      await register.label('Name').fill('Finance data');
      await register.label('Secret or workload-identity reference').fill('Password=hunter2');
      await refused(register, 'Register');
      await register.label('Secret or workload-identity reference').fill('secret://annper/connections/fin-db');
      await register.role('button', 'Register').click();
      await register.is('gone');
      await s.main.role('button', 'Finance data').is('pressed');
    });

    await step('a connection is checked; one in use cannot be deleted, and an unused one can', async () => {
      await s.main.role('button', 'Operations data').click();
      await s.main.role('button', '⌁ Check selected').click();
      const result = $.dialog('Connection check: Operations data');
      await result.shows('No credential or endpoint leaves the server.');
      await result.shows(/Health\s*Healthy/);
      await result.role('button', 'Close').click();
      await result.is('gone');
      await cannotDelete();
      await s.main.role('button', 'Finance data').click();
      await deleteSelected();
      await s.main.role('button', 'Finance data').is('gone');
      await s.go('Screen designer');
      await s.inspector.label('Caption').is('disabled');   // the database owner changes no screens
      await s.signIn('Jordan Lee');
    });

    await step('a DataClass is created and its data previewed; a duplicate ID is refused, and one in use cannot be deleted', async () => {
      await s.go('DataClasses');
      await s.main.role('button', '＋ Add DataClass').click();
      const add = $.dialog('Add DataClass');
      await add.label('Stable DataClass ID').fill('orders');
      await add.label('Name').fill('Orders again');
      await refused(add, 'Create DataClass');
      await add.label('Stable DataClass ID').fill('exc');
      await add.label('Name').fill('Exceptions');
      await add.role('button', 'Create DataClass').click();
      await add.is('gone');
      await s.main.role('button', /^Exceptions query/).is('visible');
      await s.main.role('button', /^Orders query/).click();
      await cannotDelete();
      await s.main.role('button', '▷ Preview data').first().click();
      const preview = $.role('dialog', /Preview/);
      await preview.shows(/ORD-10\d\d/);
      await page.press('Escape');
      await preview.is('gone');
      await s.main.role('button', /^Exceptions query/).click();
      await deleteSelected();
      await s.main.role('button', /^Exceptions query/).is('gone');
    });

    await step('a value list is created and deleted, and one in use cannot be deleted', async () => {
      await s.go('Value lists');
      await s.main.role('button', '＋ Add value list').click();
      const add = $.dialog('Add value list');
      await add.label('Stable list ID').fill('prio');
      await add.label('Name').fill('Priority');
      await add.role('button', 'Create list').click();
      await add.is('gone');
      await s.main.role('button', '＋ Add value').click();
      await commit(s.main.label('Stored value, value 1'), 'High');
      await s.main.role('button', /^Regions static values/).click();
      await cannotDelete();
      await s.main.role('button', /^Priority static values/).click();
      await deleteSelected();
      await s.main.role('button', /^Priority static values/).is('gone');
    });

    const screens = $.role('region', 'Screens, fields and commands');
    const count = async () => (await $.role('navigation', 'Studio pages').role('button', /^Screen designer/).readText()).match(/\d+/)[0];
    await step('a screen and a field are created, a duplicate ID is refused, and a screen in use cannot be deleted', async () => {
      await s.go('Screen designer');
      assert.equal(await count(), '7');
      await s.main.role('button', '＋ Add screen').click();
      const add = $.dialog('Add screen');
      await add.label('Stable screen ID').fill('orders');
      await add.label('Caption').fill('Duplicate');
      await refused(add, 'Create screen');
      await add.label('Stable screen ID').fill('exceptions');
      await add.label('Caption').fill('Exceptions');
      await add.role('button', 'Create screen').click();
      await add.is('gone');
      assert.equal(await count(), '8');
      await s.main.role('button', '＋ Add field').click();
      const field = $.dialog('Add screen field');
      await field.label('Stable field ID').fill('id');
      await field.label('Caption').fill('Again');
      await refused(field, 'Add field');
      await field.label('Stable field ID').fill('ref');
      await field.label('Caption').fill('Reference');
      await field.label('Data binding').choose('customer');
      await field.role('button', 'Add field').click();
      await field.is('gone');
      await screens.role('button', /^Reference text/).is('visible');
      await s.main.role('button', '⧉ Duplicate screen').click();
      assert.equal(await count(), '9');
      await screens.role('button', /^Order register Grid/).click();
      await s.main.role('button', 'Delete screen').click();
      const ask = $.role('dialog', /^Cannot delete/);
      await ask.is('visible');
      await page.press('Escape');
      await ask.is('gone');
      assert.equal(await count(), '9', 'the screen in use is still there');
    });

    await step('a command\'s keyboard shortcut is checked by validation', async () => {
      await screens.role('button', / Field form · customers$/).click();
      await s.inspector.role('tab', 'Command').click();
      await s.inspector.label('Command to add').choose((await s.inspector.label('Command to add').options())[0]);
      await s.inspector.role('button', /^＋ Add/).click();
      await commit(s.inspector.label('shortcut'), 'not a shortcut!!');
      await $.role('button', 'Validate configuration').click();
      await note(/Errors block publication/).is('visible');
      await s.go('Validation');
      await s.main.shows(/shortcut/i);
      await $.role('navigation', 'Studio pages').role('button', /^Validation [1-9]\d* errors?$/).is('visible');
      await s.go('Screen designer');
    });

    await step('the preview shows the screen as the chosen role sees it', async () => {
      const preview = $.role('region', 'Screen preview');
      await s.main.label('Preview as').choose('Operations reader');
      const asReader = await preview.readText();
      await s.main.label('Preview as').choose('Operations editor');
      assert.notEqual(await preview.readText(), asReader, 'the reader and the editor see different screens');
    });

    await step('a field is moved and deleted, and the inspector is hidden and shown again', async () => {
      // The screen's data fields in order, by the first word of each; every field shows its position first.
      const order = async () => [...(await screens.readText()).matchAll(/(?:^| )\d+ (\S+)[^·]*· data ·/g)].map(m => m[1]);
      await screens.role('button', / Grid · orders$/).click();
      await screens.role('button', /^Customer lookup/).first().click();
      const before = await order();
      await s.main.role('button', '↓ Move field').click();
      const after = await order();
      assert.equal(after.indexOf('Customer'), before.indexOf('Customer') + 1, 'Customer moves down one place');
      await s.main.role('button', 'Delete field').click();
      const ask = $.role('dialog', /^Delete/);
      await ask.role('button', 'Delete').click();
      await ask.is('gone');
      assert.ok(!(await order()).includes('Customer'), 'the field is deleted');
      await s.main.role('button', 'Hide inspector').first().click();
      await s.inspector.is('gone');
      await s.main.role('button', 'Show inspector').click();
      await s.inspector.is('visible');
    });

    await step('a navigation group needs a valid, unused ID; a group and an item are added, moved, previewed and deleted', async () => {
      await s.go('Navigation');
      for (const [id, why] of [['', 'an empty ID'], ['1bad id', 'an ID that is not a stable identifier'], ['daily', 'an ID already used']]) {
        await s.main.role('button', '＋ Add group').click();
        const add = $.dialog('Add navigation group');
        if (id) await add.label('Stable group ID').fill(id);
        await add.label('Caption').fill('Admin');
        await add.role('button', 'Add group').click();
        await add.is('visible');   // refused: ${why}
        await page.press('Escape');
        await add.is('gone');
      }
      await s.main.role('button', '＋ Add group').click();
      const group = $.dialog('Add navigation group');
      await group.label('Stable group ID').fill('admin');
      await group.label('Caption').fill('Admin');
      await group.role('button', 'Add group').click();
      await group.is('gone');
      await s.main.role('button', '＋ Add item').click();
      const item = $.dialog('Add navigation item');
      await item.label('Stable item ID').fill('nav-x');
      await item.label('Group').choose('Admin');
      await item.label('Caption').fill('Orders again');
      await item.label('Target screen').choose('Order register');
      await item.role('button', 'Add item').click();
      await item.is('gone');
      await s.main.role('button', 'Move group Admin up').click();
      await s.main.role('button', 'Move group Admin down').is('enabled');
      await s.main.role('button', '▷ Preview navigation').click();
      const preview = $.role('dialog', /Navigation preview/);
      await preview.shows('Orders again');
      await page.press('Escape');
      await preview.is('gone');
      await s.main.role('button', 'Orders again').click();
      await s.main.role('button', 'Delete').click();
      await $.role('dialog', /^Delete/).role('button', 'Delete').click();
      await s.main.role('button', 'Orders again').is('gone');
    });

    await step('a navigation item is moved to another group', async () => {
      await s.main.role('button', 'Order register').click();
      await s.main.label('Group').choose('Insights');
      await s.main.label('Group').role('option', 'Insights').is('selected');
      assert.match(await s.main.readText(), /Insights[^]*Sales performance[^]*Order register|Insights[^]*Order register/, 'Order register is listed under Insights');
      assert.doesNotMatch((await s.main.readText()).split('Business tools')[0], /Daily work[^]*Order register/, 'and no longer under Daily work');
    });

    await step('a report is created and previewed; one in use cannot be deleted, and an unused one can', async () => {
      await s.go('Reports');
      await s.main.role('button', '＋ Add report').click();
      const add = $.dialog('Add report');
      await add.label('Stable report ID').fill('exc-rep');
      await add.label('Name').fill('Exceptions report');
      await add.label('Source DataClass').choose('Orders');
      await add.role('button', 'Create report').click();
      await add.is('gone');
      await s.main.role('button', '▷ Preview output').click();
      const preview = $.role('dialog', /Preview/);
      await preview.shows('Exceptions report');
      await page.press('Escape');
      await preview.is('gone');
      await s.main.role('button', /^Order register export tabular/).click();
      await cannotDelete();
      await s.main.role('button', /^Exceptions report tabular/).click();
      await deleteSelected();
      await s.main.role('button', /^Exceptions report tabular/).is('gone');
    });

    await step('the draft is shown as JSON, downloaded, edited outside Studio and imported again', async () => {
      await s.go('Screen designer');
      await screens.role('button', /^Order register Grid/).click();
      await commit(s.inspector.label('Caption'), 'Order register (exported)');
      await $.role('button', 'Configuration JSON').click();
      const json = $.dialog('Draft configuration of Operations Hub');
      await json.shows('"caption": "Order register (exported)"');
      const file = await download(() => json.role('button', '⇩ Download JSON').click());
      const draft = JSON.parse(file.text);
      draft.screens.find(x => x.id === 'orders').caption = 'Order register (imported)';
      const edited = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'annper-draft-')), 'draft.json');
      fs.writeFileSync(edited, JSON.stringify(draft));
      await json.role('button', '⇧ Import draft JSON').upload(edited);
      await note(/Draft imported/).is('visible');
      await page.press('Escape');
      await json.is('gone');
      await screens.role('button', /^Order register \(imported\) Grid/).is('visible');
    });

    await step('the audit is exported, and About and the screen preview describe the open draft', async () => {
      await s.go('Audit history');
      const audit = await download(() => s.main.role('button', 'Export audit').click());
      assert.match(audit.name, /^annper-studio-audit-ops/);
      assert.match(audit.text, /Imported draft|Draft imported|import/i);
      await $.role('button', 'About this prototype').click();
      const about = $.role('dialog', /About this prototype/);
      await about.shows('signed in as Jordan Lee');
      await page.press('Escape');
      await about.is('gone');
      await $.role('button', 'Preview selected screen').click();
      const preview = $.role('dialog', /Preview/);
      await preview.shows('Order register (imported)');
      await page.press('Escape');
      await preview.is('gone');
    });

    await step('a narrow window puts the Studio pages behind a menu button', async () => {
      await page.resize(390, 800);
      const menu = $.role('button', 'Open administration navigation');
      await menu.is('collapsed');
      await menu.click();
      await $.role('dialog', 'Studio areas').is('focus-within');
      await menu.is('gone');
      await $.role('navigation', 'Studio pages').role('button', /^Versions & publish/).is('visible');
      await page.resize(1400, 900);
    });
  });

  journey('S6 Application users and access', { passes: ['first'] }, async ({ open, step, ui, assert }) => {
    const page = await open('studio'), $ = ui(page), s = studio($);
    const note = text => $.text(text).first();
    const users = s.main.role('table', 'Application users of Operations Hub');
    const count = async () => (await $.role('navigation', 'Studio pages').role('button', /^Application users/).readText()).match(/\d+/)[0];

    await step('the configurator cannot add application users or roles', async () => {
      await s.go('Application users');
      await s.main.role('button', '＋ Add application user').is('disabled');
      await s.go('Application roles');
      await s.main.role('button', '＋ Add application role').is('disabled');
    });

    await step('an application role\'s ID must not already be used', async () => {
      await s.signIn('Alex Morgan');
      await s.main.role('button', '＋ Add application role').click();
      const add = $.dialog(/role/i);
      await add.label('Stable role ID').fill('operations-reader');
      await add.label('Application role name').fill('Readers again');
      await add.role('button', 'Create application role').click();
      await add.is('visible');
      await page.press('Escape');
      await add.is('gone');
      await s.dismissWarnings();
    });

    await step('an application user needs a valid subject that is not already used, and a valid email', async () => {
      await s.go('Application users');
      assert.equal(await count(), '6');
      for (const [subject, name, email] of [['Bad Subject', 'X', 'x@example.test'], ['alex.smith', 'X', 'x@example.test'], ['new.person', 'New Person', 'nope']]) {
        await s.main.role('button', '＋ Add application user').click();
        const add = $.dialog('Add application user to Operations Hub');
        await add.label('Subject identifier from the identity provider').fill(subject);
        await add.label('Display name').fill(name);
        await add.label('Email').fill(email);
        await add.role('button', 'Add application user').click();
        await add.is('visible');   // refused
        await page.press('Escape');
        await add.is('gone');
        await s.dismissWarnings();
      }
      await s.main.role('button', '＋ Add application user').click();
      const add = $.dialog('Add application user to Operations Hub');
      await add.label('Subject identifier from the identity provider').fill('new.person');
      await add.label('Display name').fill('New Person');
      await add.label('Email').fill('new.person@example.test');
      await add.label('First application role').choose('Operations reader');
      await add.role('button', 'Add application user').click();
      await add.is('gone');
      assert.equal(await count(), '7');
      await users.role('button', 'New Person').is('pressed');
    });

    const person = s.main.role('region', 'Application user New Person');
    await step('effective access explains what the user may do on each screen', async () => {
      await person.role('button', '◉ Effective access').click();
      const access = $.role('dialog', /access/i);
      await access.shows('Can start. Application roles held Operations reader');
      await access.shows(/Order register orders read, export, print operations-reader/i);
      await access.shows(/Repricing action repricing none — Hidden default deny/i);   // a reader may not run the repricing action
      await page.press('Escape');
      await access.is('gone');
    });

    await step('an override is saved with a reason, listed, and removed', async () => {
      await person.role('button', '＋ Add or replace an override').click();
      const override = $.role('dialog', /Override for/);
      await override.label('Screen').choose('Order register (data screen)');
      await override.label('Update').check();
      await override.label('Reason').fill('Cover for the regional lead');
      await override.role('button', 'Save override').click();
      await override.is('gone');
      await person.shows(/orders.*update/i);
      await person.role('button', 'Remove the override on orders').click();
      const confirm = $.role('dialog', /Remove application user override/);
      await confirm.role('button', 'Remove').click();
      await confirm.is('gone');
      await person.role('button', 'Remove the override on orders').is('gone');
    });

    await step('role membership is changed by its tick box', async () => {
      const held = person.role('group', 'Application roles of Operations Hub held');
      await held.label('Operations editor').check();
      await held.label('Operations editor').is('checked');
      await held.label('Operations reader').uncheck();
      await held.label('Operations reader').is('unchecked');
    });

    await step('an application user is removed', async () => {
      await person.role('button', 'Remove application user').click();
      await $.role('dialog', /^Delete|^Remove/).role('button', /^(Delete|Remove)$/).click();
      await users.role('button', 'New Person').is('gone');
      assert.equal(await count(), '6');
    });

    await step('someone who changed the candidate cannot approve it', async () => {
      await users.role('button', 'Maya Chen').click();
      await s.main.role('region', 'Application user Maya Chen').label('Region (trusted context for row scope)').choose('United Kingdom');
      await s.signIn('Jordan Lee');
      await $.role('button', 'Validate configuration').click();
      await note(/Candidate passed validation/).is('visible');
      await s.go('Versions');
      await s.main.label('Accept USER_CANNOT_START under WR-05').check();
      await s.signIn('Alex Morgan');
      await s.go('Versions');
      await commit(s.main.label('Reason for security approval'), 'Security review complete');
      await s.main.role('button', 'Record security approval').click();
      await note(/author or a contributor cannot approve/).is('visible');
      await s.signIn('Nadia Hassan');
      await s.go('Versions');
      await commit(s.main.label('Reason for security approval'), 'Security review complete');
      await s.main.role('button', 'Record security approval').click();
      await note(/Security approval recorded/).is('visible');
    });

    await step('each Studio role is offered only the controls it may use', async () => {
      const can = async (who, page, control) => { await s.signIn(who); await s.go(page); return (await control().state()).enabled; };
      const caption = () => s.inspector.label('Caption');
      assert.equal(await can('Jordan Lee', 'Screen designer', caption), true, 'a configurator edits screens');
      assert.equal(await can('Priya Raman', 'Screen designer', caption), false, 'an approver does not');
      assert.equal(await can('Chris Doyle', 'Screen designer', caption), false, 'nor does a database owner');
      assert.equal(await can('Jordan Lee', 'Connections', () => s.main.role('button', '＋ Register connection')), false);
      assert.equal(await can('Chris Doyle', 'Connections', () => s.main.role('button', '＋ Register connection')), true);
      assert.equal(await can('Alex Morgan', 'Application roles', () => s.main.role('button', '＋ Add application role')), true);
      assert.equal(await can('Alex Morgan', 'Application users', () => s.main.role('button', '＋ Add application user')), true);
      await s.signIn('Jordan Lee');
      await s.go('Studio roles');
      for (const role of ['configurator', 'approver-product', 'approver-security', 'approver-test', 'platform-administrator', 'security-administrator', 'database-owner']) await s.main.shows(role);
    });

    await step('the audit records edits and refusals against who made them, and its filter keeps only matching rows', async () => {
      await s.go('Audit history');
      await s.main.role('row', undefined, { text: /Alex Morgan.*Refused approval.*Denied|Refused approval.*Alex Morgan.*Denied/ }).first().is('visible');
      await s.main.role('row', undefined, { text: /Alex Morgan.*users/ }).first().is('visible');
      const all = await s.main.role('row').count();
      await s.main.label('Filter audit records').type('Refused');
      const shown = await s.main.role('row').count();
      assert.ok(shown > 1 && shown < all, `the filter narrows the audit (${shown} of ${all} rows)`);
      for (let i = 1; i < shown; i++) assert.match(await s.main.role('row').nth(i).readText(), /Refused/);
    });
  });

  journey('S7 Applications and versions', { passes: ['first'] }, async ({ open, step, ui, assert, clock }) => {
    const page = await open('studio'), $ = ui(page), s = studio($);
    const { note, changeCaption, approvedCandidate } = publication($, s);
    const versions = $.label('Version'), application = $.label('Application');
    const caption = () => s.inspector.label('Caption');
    const orders = () => $.role('region', 'Screens, fields and commands').role('button', / Grid · orders$/).click();

    await step('every Studio page opens from the navigation under its own heading, for both applications', async () => {
      for (const app of ['Operations Hub', 'Risk & Controls']) {
        await s.go('Overview');   // the platform pages fix the application, so it is chosen from an application page
        await application.choose(app);
        const pages = $.role('navigation', 'Studio pages').role('button');
        const n = await pages.count();
        assert.ok(n >= 18, `${app} lists every page (${n})`);
        for (let i = 0; i < n; i++) {
          const name = (await pages.nth(i).state()).name;
          await pages.nth(i).click();
          const heading = await s.main.role('heading').first().readText();
          assert.ok(name.toLowerCase().startsWith(heading.toLowerCase()), `${app}: "${name}" opens a page headed "${heading}"`);
        }
      }
      await s.go('Overview');
      await application.choose('Operations Hub');
    });

    await step('each application keeps its own draft, the overview counts its changes, and a published version opens read-only', async () => {
      await s.go('Overview');
      await s.main.shows(/Draft changes\s*0/);
      await changeCaption('Ops edit');
      await s.go('Overview');
      await s.main.shows(/Draft changes\s*1/);
      await application.choose('Risk & Controls');
      await versions.role('option', /2026\.08\.3/).first().is('visible');
      await application.choose('Operations Hub');
      await s.go('Screen designer');
      await orders();
      await caption().hasValue('Ops edit');
      await s.version(/^Published 2026\.09\.2/);
      await s.go('Screen designer');
      await orders();
      await caption().hasValue('Order register');
      await caption().is('disabled');
      await $.role('button', 'Validate configuration').is('disabled');
      await $.role('button', 'Publish configuration').is('disabled');
      await s.version(/^Draft /);
      await s.go('Screen designer');
      await orders();
      await caption().hasValue('Ops edit');
      await s.go('Versions');
      const row = s.main.role('row', undefined, { text: /^caption\s+Order register\s+Ops edit\s+changed$/ });
      await chooseMatching(s.main.label('Base'), /Published 2026\.09\.2/);
      await chooseMatching(s.main.label('Compared'), /^Draft /);
      await row.is('visible');
      await chooseMatching(s.main.label('Base'), /^Draft /);
      await row.is('gone');   // a version compared with itself differs in nothing
    });

    await step('an application is created, and its ID must not already be used', async () => {
      await s.go('All applications');
      for (const [id, short, name] of [['ops', 'X', 'Duplicate'], ['finance', 'FIN', 'Finance Hub']]) {
        await s.main.role('button', '＋ Create application').click();
        const add = $.dialog('Create application');
        await add.label('Stable application ID').fill(id);
        await add.label('Short name').fill(short);
        await add.label('Display name').fill(name);
        await add.role('button', 'Create application').click();
        if (id === 'ops') { await add.is('visible'); await page.press('Escape'); await add.is('gone'); } else await add.is('gone');
      }
      await application.role('option', 'Finance Hub').is('selected');
    });

    await step('an application with a published version is not deleted; one without needs a reason', async () => {
      await s.go('All applications');
      await s.main.role('button', 'Delete Operations Hub').click();
      const refuse = $.dialog('Delete Operations Hub');
      await refuse.role('textbox').first().fill('No longer needed');
      await refuse.role('button', 'Delete application').click();
      await note(/Operations Hub has a Published version/).is('visible');
      await refuse.is('visible');   // refused: the dialog stays for the person to close
      await page.press('Escape');
      await refuse.is('gone');
      await application.role('option', 'Operations Hub').is('visible');
      await s.main.role('button', 'Delete Finance Hub').click();
      const ask = $.dialog('Delete Finance Hub');
      await ask.role('button', 'Delete application').click();
      await ask.is('visible');   // a reason is required
      await ask.role('textbox').first().fill('Created in error');
      await ask.role('button', 'Delete application').click();
      await ask.is('gone');
      await application.role('option', 'Finance Hub').is('gone');
    });

    await step('an approver cannot create applications, and opening one from the list shows its overview', async () => {
      await s.signIn('Priya Raman');
      await s.go('All applications');
      await s.main.role('button', '＋ Create application').is('disabled');
      await s.signIn('Jordan Lee');
      await s.main.role('button', 'Open the configuration of Risk & Controls').click();
      await application.role('option', 'Risk & Controls').is('selected');
      await s.main.role('heading', 'Overview').is('visible');
      await application.choose('Operations Hub');
    });

    const scheduleAt = async (ms) => {
      const at = london(ms), when = s.main.label('Schedule publication (optional)');
      await when.type(at.date);   // the year takes up to six digits, so Tab moves on to the time
      await page.press('Tab');
      await page.type(at.time);
      await when.hasValue(at.value);
      await s.main.role('button', 'Schedule').click();
    };
    await step('a schedule in the past is refused, and editing the draft cancels a schedule', async () => {
      await approvedCandidate('Order register (scheduled)');
      await commit(s.main.label('Publication reason'), 'Night release');
      await scheduleAt(Math.floor((clock.now() - 3600000) / 60000) * 60000);
      await note(/future/).is('visible');
      await scheduleAt(Math.ceil((clock.now() + 3600000) / 60000) * 60000);
      await s.main.shows(/Scheduled for/);
      await changeCaption('Edited after scheduling');
      await s.go('Versions');
      assert.doesNotMatch(await s.main.readText(), /Scheduled for/, 'the edit cancels the schedule');
      await s.go('Audit history');
      await s.main.role('row', undefined, { text: /Cancelled scheduled publication/ }).first().is('visible');
    });

    await step('a schedule is cancelled with a reason, and the cancellation is audited', async () => {
      await approvedCandidate('Order register (cancelled)');
      await commit(s.main.label('Publication reason'), 'Release');
      await scheduleAt(Math.ceil((clock.now() + 3600000) / 60000) * 60000);
      await s.main.role('button', 'Cancel schedule').click();
      const cancel = $.role('dialog', /Cancel scheduled publication/);
      await cancel.role('textbox').first().fill('Moved to next week');
      await cancel.role('button', 'Cancel schedule').click();
      await cancel.is('gone');
      assert.doesNotMatch(await s.main.readText(), /Scheduled for/);
      await s.go('Audit history');
      await s.main.role('row', undefined, { text: /Cancelled scheduled publication/ }).first().shows('Moved to next week');
    });

    await step('only a configurator rolls back', async () => {
      await s.signIn('Priya Raman');
      await s.go('Versions');
      await s.main.role('button', 'Roll back to 2026.08.4').click();
      await note(/needs the configurator role/).is('visible');
      await $.role('dialog', /Roll ?back/i).is('gone');
    });

    await step('a version cloned into the draft replaces it, and retiring the published version leaves none active', async () => {
      await s.signIn('Jordan Lee');
      await s.go('Versions');
      await s.main.role('button', 'Clone 2026.08.4 into draft').click();
      const clone = $.role('dialog', /Clone/);
      await clone.role('button', 'Clone draft').click();
      await clone.is('gone');
      await s.go('Screen designer');
      await orders();
      await caption().hasValue('Order register');
      await s.go('Versions');
      await s.main.role('button', 'Retire 2026.09.2').click();
      const retire = $.role('dialog', /Retire/);
      await retire.role('checkbox').first().check();
      await retire.role('textbox').first().fill('Taken out of service');
      await retire.role('button', 'Retire').click();
      await retire.is('gone');
      await versions.role('option', /^Retired 2026\.09\.2/).is('visible');
      await s.go('Overview');
      assert.doesNotMatch(await s.main.readText(), /Active version\s*2026/, 'no version is active');
    });

    await step('a pending Studio role proposal is withdrawn', async () => {
      await s.signIn('Sam Okafor');
      await s.go('Studio users');
      await s.main.role('button', 'Withdraw integration-owner for Chris Doyle').click();
      const withdraw = $.role('dialog', /Withdraw/);
      await withdraw.role('button', 'Withdraw').click();
      await withdraw.is('gone');
      await s.main.role('button', 'Withdraw integration-owner for Chris Doyle').is('gone');
      await s.main.role('button', 'Approve integration-owner for Chris Doyle').is('gone');
    });
  });
};
