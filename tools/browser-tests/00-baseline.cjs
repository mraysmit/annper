'use strict';
// The baseline that proves a change moved nothing: the configuration each page loads, and what every Workspace
// screen and every Studio section renders, with the clock fixed.

// Each configuration block, read the way the page reads it: from its embedded JSON element, or, once the
// configuration lives in its own file, from the global that file sets.
const blocks = [
  ['workspace', 'mock-datasources', 'ANNPER_WORKSPACE_SAMPLE'],
  ['studio', 'admin-metadata', 'ANNPER_STUDIO_METADATA'],
  ['studio', 'admin-fixtures', 'ANNPER_STUDIO_FIXTURES'],
];
const loaded = (id, global) => `(() => { const e = document.getElementById(${JSON.stringify(id)}); return e && e.type === 'application/json' ? JSON.parse(e.textContent) : globalThis[${JSON.stringify(global)}]; })()`;

const workspaceScreens = [
  ['ops', 'orders'], ['ops', 'customers'], ['ops', 'inventory'], ['ops', 'repricing'], ['ops', 'regions'],
  ['ops', 'associations'], ['ops', 'sales'], ['risk', 'risks'], ['risk', 'limitCheck'],
];
// The auto-refresh countdown ticks on a real one-second interval, so its number depends on when the text is read.
const steady = text => text && text.replace(/Auto-refresh in \d+ s/g, 'Auto-refresh in N s');
const toolbar = `[...document.querySelectorAll('#screenToolbar button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim() + (b.disabled ? ' (disabled)' : ''))`;
const studioSections = `[...document.querySelectorAll('#sideNav button[data-action="go"]')].map(b => b.dataset.id)`;

module.exports = test => {
  test('Baseline: each configuration block loads unchanged', async t => {
    for (const which of ['workspace', 'studio']) {
      const page = await t[which]();
      for (const [owner, id, global] of blocks.filter(b => b[0] === which)) {
        const value = await page.eval(loaded(id, global));
        t.assert.ok(value && typeof value === 'object', id + ' is loaded');
        t.configuration(id, value);
      }
    }
  });

  test('Baseline: the Workspace shell and Welcome page render as recorded', async t => {
    const page = await t.workspace({ route: '#/ops' });
    t.snapshot('workspace/shell', { title: await page.eval('document.title'), header: await page.visibleText('header'), nav: await page.visibleText('nav'), host: await page.visibleText('#screenHost') });
  });

  for (const [app, screen] of workspaceScreens) {
    test(`Baseline: Workspace ${app}/${screen} renders as recorded`, async t => {
      const page = await t.workspace({ route: `#/${app}/${screen}` });
      t.snapshot(`workspace/${app}/${screen}`, { title: await page.eval('document.title'), toolbar: await page.eval(toolbar), host: steady(await page.visibleText('#screenHost')) });
    });
  }

  for (const app of ['ops', 'risk']) {
    test(`Baseline: every Studio section renders as recorded (${app})`, async t => {
      const page = await t.studio();
      if (app !== 'ops') await page.choose('#applicationSelect', app);
      const sections = await page.eval(studioSections);
      t.assert.ok(sections.length >= 14, 'the side navigation lists the sections');
      const seen = {};
      for (const id of sections) {
        await page.click(`#sideNav button[data-action="go"][data-id="${id}"]`);
        seen[id] = { title: await page.visibleText('#pageTitle'), body: await page.visibleText('#moduleHost') };
      }
      t.snapshot(`studio/${app}/sections`, seen);
      t.snapshot(`studio/${app}/header`, await page.visibleText('header'));
    });
  }
};
