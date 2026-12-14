'use strict';
// Workspace steps that several journeys share. Prototype tools are used only for events outside the person's
// control (test design, rule 8): a simulated service response, another user's change, a delivered message.

// Opens Prototype tools from About, runs `use` in it, and closes both dialogs.
async function withPrototypeTools($, use) {
  await $.role('toolbar', 'Global commands').role('button', 'About').click();
  await $.dialog('About annper Workspace').role('button', 'Open prototype tools').click();
  const tools = $.dialog(/Prototype tools/i);
  await use(tools);
  await tools.press('Escape');
  await tools.is('gone');
  await $.dialog('About annper Workspace').role('button', 'Close').click();
  await $.dialog('About annper Workspace').is('gone');
}

// Arms a simulated response for the service's next request of the matching kind, by the start of its label.
const simulateNext = ($, label, { resolveUnknownAs } = {}) => withPrototypeTools($, async tools => {
  await tools.role('radio', new RegExp('^' + label)).click();
  await tools.role('radio', new RegExp('^' + label)).is('checked');
  if (resolveUnknownAs) await tools.role('combobox', /^An unknown outcome resolves/).choose(resolveUnknownAs);
});

// Another user changes the first order this person can see; the tool must report `expected`.
const otherUserChangesAnOrder = ($, expected) => withPrototypeTools($, async tools => {
  await tools.role('button', 'Change the first order you can see, as another user').click();
  await tools.shows(expected);
});

// Delivers one system message of the given intent, as the message service would; the tool reports the outcome.
const deliverMessage = ($, intent, { dataset, seconds, outcome = 'delivered' } = {}) => withPrototypeTools($, async tools => {
  await tools.label('Intent').choose(intent);
  if (dataset !== undefined) await tools.label('Dataset for invalidateDataset and refreshScreen').fill(dataset);
  if (seconds !== undefined) await tools.label('Seconds for setPollingInterval').fill(String(seconds));
  await tools.role('button', 'Deliver message').click();
  await tools.text(intent + ': ' + outcome).is('visible');
});

// Settles an outcome the service could not confirm, as a person does: Check status, and when the first answer is
// 'still being confirmed', check again. The stand-in service confirms on the second check.
async function settleOutcome(scope) {
  await scope.role('button', 'Check status').click();
  await scope.shows(/Still being confirmed/);
  await scope.role('button', 'Check status').click();
  await scope.text(/Still being confirmed/).is('gone');   // the button is replaced while a check runs, so the note marks the answer
  await scope.role('button', 'Check status').is('gone');
}

module.exports = { withPrototypeTools, simulateNext, otherUserChangesAnOrder, deliverMessage, settleOutcome };
