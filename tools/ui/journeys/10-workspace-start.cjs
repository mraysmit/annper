'use strict';
// W1 and W2 of the test design (TEST-DESIGN-2026-12-13-browser-tests.md, section 4): starting the Workspace, and
// being refused at the start. FR-ACC-001, 002, 003.

module.exports = ({ journey, change }) => {
  journey('W1 Starting the day', { passes: ['first', 'return'] }, async ({ open, step, ui, visit }) => {
    const page = await open('workspace'), $ = ui(page), first = visit === 'first';
    const application = name => $.label('Switch application').role('option', name);
    const toRisk = async () => {
      await $.label('Switch application').choose('Risk & Controls');
      await $.role('tab', 'Risk register').is('selected');
      await application('Risk & Controls').is('selected');
      await $.role('button', 'Run limit check').is('visible');
    };
    const toOperations = async () => {
      await $.label('Switch application').choose('Operations Hub');
      await $.role('tab', 'Order register').is('selected');
      await $.role('tab', 'Risk register').is('gone');
      await $.role('button', 'Order register').first().is('visible');
    };

    if (first) {
      await step('a first start opens the default application at its default screen', async () => {
        await application('Operations Hub').is('selected');
        await $.role('tab', 'Order register').is('selected');
        await $.text('Nothing pinned yet. Use ☆ beside a screen to add it here.').is('visible');
      });
    } else {
      await step('a returning start opens the application used last, at its default screen', async () => {
        await application('Risk & Controls').is('selected');
        await $.role('tab', 'Risk register').is('selected');
      });
    }

    await step('switching application opens the other application at its default screen', async () => {
      if (!first) await toOperations();
      await toRisk();
      await toOperations();
    });

    await step('a screen opens from the navigation in a tab of its own', async () => {
      await $.role('navigation', 'Application navigation').role('button', 'Customer records').click();
      await $.role('tab', 'Customer records').is('selected');
      await $.role('region', 'Customer records').role('heading', 'Customer records').is('visible');
      await $.role('tab', 'Order register').is('visible');
    });

    await step(first ? 'a screen is added to My shortcuts' : 'My shortcuts kept the screen added last time', async () => {
      if (first) await $.role('button', 'Add Sales performance to My shortcuts').click();
      await $.role('button', 'Move Sales performance up').is('disabled');
      await $.role('button', 'Move Sales performance down').is('disabled');
      await $.text('Nothing pinned yet. Use ☆ beside a screen to add it here.').is('gone');
    });

    await step('shortcuts are reordered and removed', async () => {
      await $.role('button', 'Add Customer records to My shortcuts').click();
      await $.role('button', 'Move Customer records down').is('disabled');
      await $.role('button', 'Move Customer records up').click();
      await $.role('button', 'Move Customer records up').is('disabled');
      await $.role('button', 'Move Sales performance down').is('disabled');
      await $.role('button', 'Remove Customer records from My shortcuts').first().click();
      await $.role('button', 'Move Customer records up').is('gone');
      await $.role('button', 'Add Customer records to My shortcuts').is('visible');
      await $.role('button', 'Move Sales performance up').is('disabled');
    });

    await step('a shortcut opens its screen', async () => {
      await $.role('button', 'Sales performance').first().click();
      await $.role('tab', 'Sales performance').is('selected');
    });

    await step('Help opens as a dialog and closes with Esc, returning focus', async () => {
      await $.role('button', 'Help').click();
      await $.dialog('Help').shows('Keyboard shortcuts');
      await $.dialog('Help').press('Escape');
      await $.dialog('Help').is('gone');
      await $.role('toolbar', 'Global commands').role('button', 'Help').is('focused');
    });

    await step('About names the application, the person and their roles', async () => {
      await $.role('button', 'About').click();
      const about = $.dialog('About annper Workspace');
      await about.shows('Operations Hub (ops)');
      await about.shows('Signed in as Alex Smith (alex.smith)');
      await about.shows('Operations editor');
      await about.shows('Locale en-GB');
      await about.role('button', 'Close').click();
      await about.is('gone');
    });

    await step(first ? 'the theme changes' : 'the theme chosen last time is kept', async () => {
      if (first) {
        await $.role('button', 'Theme: switch to dark').click();
        await $.text('Dark theme').is('visible');   // announced to a screen reader
      }
      await $.role('button', 'Theme: switch to light').is('visible');
      await $.role('button', /^User menu for .*Alex Smith/).click();
      await $.role('menuitem', 'Use light theme').is('visible');
      await page.press('Escape');
      await $.role('menuitem', 'Use light theme').is('gone');
    });

    await step('a reload keeps the screen in the address, the shortcuts and the theme', async () => {
      await page.reload();
      await $.role('tab', 'Sales performance').is('selected');
      await application('Operations Hub').is('selected');
      await $.role('button', 'Move Sales performance up').is('disabled');
      await $.role('button', 'Theme: switch to light').is('visible');
    });

    await step('the application in use at the end is the one the next start opens', async () => {
      await toRisk();
    });
  });

  // Decision 2 of the test design: W1 ended in Risk & Controls, which this configuration no longer has.
  change('W1 change: the application used last is removed', { after: 'W1 Starting the day', file: 'workspace-sample.js', edit: config => {
    config.applications = config.applications.filter(a => a.id !== 'risk');
    for (const [id, def] of Object.entries(config.screenDefinitions)) if (def.app === 'risk') delete config.screenDefinitions[id];
  } }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace'));
    await step('the default application opens, with a notice that the last one is no longer available', async () => {
      await $.role('tab', 'Order register').is('selected');
      await $.text('Risk & Controls is no longer available to you, so your default application, Operations Hub, was opened.').is('visible');
      await $.label('Switch application').role('option', 'Risk & Controls').is('gone');
    });
  });

  // Decision 1 of the test design: W1 left Sales performance in My shortcuts; this configuration removes the screen.
  change('W1 change: a screen with a personal shortcut is removed', { after: 'W1 Starting the day', file: 'workspace-sample.js', edit: config => {
    const ops = config.applications.find(a => a.id === 'ops');
    ops.nav = ops.nav.map(g => ({ ...g, items: g.items.filter(i => i.screenId !== 'sales') })).filter(g => g.items.length);
    delete config.screenDefinitions.sales;
  } }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace', '#/ops/orders'));
    await step('the shortcut stays, marked no longer available', async () => {
      await $.role('tab', 'Order register').is('selected');
      await $.role('button', 'Sales performance no longer available').is('visible');
      await $.role('button', 'Add Sales performance to My shortcuts').is('gone');
    });
    await step('it cannot be opened', async () => {
      await $.role('button', 'Sales performance no longer available').is('disabled');
    });
    await step('Remove takes it out of My shortcuts', async () => {
      await $.role('button', 'Remove Sales performance from My shortcuts').click();
      await $.role('button', 'Sales performance no longer available').is('gone');
      await $.text('Nothing pinned yet. Use ☆ beside a screen to add it here.').is('visible');
    });
  });

  journey('W2 Refused access', { passes: ['first', 'return'] }, async ({ open, step, ui }) => {
    // Each start is its own tab of the session, as a person opening the address again.
    const refused = async (access, reason) => {
      const $ = ui(await open('workspace', '#/ops?access=' + access));
      await $.text(new RegExp(`^You cannot start Operations Hub: ${reason}`)).is('visible');
      await $.role('navigation', 'Application navigation').is('gone');
      await $.role('tablist', 'Open screens').is('gone');
      return $;
    };

    let notAUser;
    await step('a person who is not a user is told so, and offered only the application they can use', async () => {
      notAUser = await refused('not-a-user', 'Not a user of this application. You are not on its list of users.');
      await notAUser.role('button', 'Open Risk & Controls').is('visible');
      await notAUser.role('button', 'Open Operations Hub').is('gone');
    });

    await step('the offered application starts at its home', async () => {
      await notAUser.role('button', 'Open Risk & Controls').click();
      await notAUser.role('heading', 'Risk & Controls').is('visible');
      await notAUser.role('button', 'Risk register').first().is('visible');
      await notAUser.label('Switch application').role('option', 'Risk & Controls').is('selected');
    });

    await step('an inactive user is told their entry is inactive', async () => {
      await refused('inactive', 'Inactive. Your entry on its list of users is inactive.');
    });

    await step('a user with no role is told they hold no active role', async () => {
      await refused('no-role', 'No role. Your entry on its list of users holds no active role.');
    });

    await step('a start that cannot reach the service says so, and Retry starts it', async () => {
      const $ = ui(await open('workspace', '#/ops/orders?sim=connection-lost&at=startup'));
      await $.text(/^annper Workspace could not start because the service could not be reached\. Nothing has been loaded\./).is('visible');
      await $.role('button', 'Retry').click();
      await $.role('tab', 'Order register').is('selected');
    });

    await step('a start refused by the service says so, and offers no retry', async () => {
      const $ = ui(await open('workspace', '#/ops/orders?sim=forbidden&at=startup'));
      await $.text(/^You cannot start annper Workspace because access was refused, so nothing has been loaded\./).is('visible');
      await $.role('button', 'Retry').is('gone');
      await $.role('tablist', 'Open screens').is('gone');
    });
  });

  change('W2 change: the configuration file is missing', { after: 'W2 Refused access', file: 'workspace-sample.js', remove: true }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace'));
    await step('the splash says which file did not load, and nothing starts', async () => {
      await $.text('annper Workspace could not load its configuration: config/workspace-sample.js did not load. Keep the config folder beside this page, then reload.').is('visible');
      await $.role('tablist', 'Open screens').is('gone');
    });
  });

  change('W2 change: the person is made inactive', { after: 'W2 Refused access', file: 'workspace-sample.js', edit: config => {
    config.applications.find(a => a.id === 'ops').users.find(u => u.subject === 'alex.smith').active = false;
  } }, async ({ open, step, ui }) => {
    const $ = ui(await open('workspace', '#/ops/orders'));
    await step('the start is refused as for an inactive user, and the other application is offered', async () => {
      await $.text(/^You cannot start Operations Hub: Inactive\. Your entry on its list of users is inactive\./).is('visible');
      await $.role('button', 'Open Risk & Controls').is('visible');
      await $.role('tablist', 'Open screens').is('gone');
    });
  });
};
