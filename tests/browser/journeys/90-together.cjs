'use strict';
// Task C4 of the task list (test design, section 5): the Workspace and Studio open together, as tabs of one window
// in one session. They share the browser's storage for file pages, so each must keep to its own stored state.

module.exports = ({ journey }) => {
  journey('Workspace and Studio together', { passes: ['first', 'return'] }, async ({ open, step, ui, visit }) => {
    const workspace = await open('workspace', '#/ops/orders'), $w = ui(workspace);
    const studio = await open('studio'), $s = ui(studio);
    const first = visit === 'first';

    await step('both open, as tabs of one window', async () => {
      await $w.role('tab', 'Order register').is('selected');
      await $s.role('navigation', 'Studio pages').role('button', 'Overview').is('visible');
    });

    await step(first ? 'each keeps its own theme' : 'each kept its own theme', async () => {
      if (first) {
        await $w.role('button', 'Theme: switch to dark').click();
        await $s.role('button', 'Dark theme').is('unpressed');
        await $s.role('button', 'Dark theme').click();
      }
      await $s.role('button', 'Dark theme').is('pressed');
      await $w.role('button', 'Theme: switch to light').is('visible');
    });

    await step('work in one leaves the other as it was', async () => {
      await $w.role('button', 'Add Customer records to My shortcuts').click();
      await $s.role('navigation', 'Studio pages').role('button', /^Screen designer/).click();
      await $s.role('region', 'Screens, fields and commands').role('button', /^Order register Grid/).click();
      await $s.role('region', 'Inspector').label('Caption').fill('Orders (draft only)');
      await $s.role('region', 'Inspector').label('Caption').press('Tab');
      await $w.role('tab', 'Order register').is('selected');
      await $w.role('button', 'Move Customer records up').is('disabled');
    });

    await step('reloading each keeps its stored state and drops the other\'s page state', async () => {
      await studio.reload();
      await $s.role('button', 'Dark theme').is('pressed');
      await $s.role('navigation', 'Studio pages').role('button', /^Screen designer/).click();
      await $s.role('region', 'Screens, fields and commands').role('button', /^Order register Grid/).is('visible');
      await workspace.reload();
      await $w.role('button', 'Move Customer records up').is('disabled');
      await $w.role('button', 'Theme: switch to light').is('visible');
      await $w.role('button', 'Remove Customer records from My shortcuts').first().click();
      await $w.role('button', 'Add Customer records to My shortcuts').is('visible');
    });
  });
};
