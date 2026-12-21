'use strict';
// Studio steps that several journeys share.

// The places a person goes in Studio, and who they are signed in as.
const studio = $ => ({
  go: name => $.role('navigation', 'Studio pages').role('button', new RegExp('^' + name.replace(/[&]/g, '\\$&'))).click(),
  // By the person's name; the option also lists their Studio roles.
  signIn: name => chooseMatching($.label('Signed in as'), name instanceof RegExp ? name : new RegExp('^' + name + ' —')),
  version: pattern => chooseMatching($.label('Version'), pattern),
  inspector: $.role('region', 'Inspector'),
  // A refusal stays as a warning until the person dismisses it; this dismisses every one showing.
  dismissWarnings: async () => {
    const dismiss = $.role('button', /^Dismiss message: /);
    for (let n = await dismiss.count(); n > 0; n--) await dismiss.first().click();
    await dismiss.is('gone');
  },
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
// The native year segment can accept six digits. ArrowRight advances within the
// control in both browsers, while Tab can leave the time unfilled in Edge.
async function enterSchedule(page, main, ms) {
  const when = main.label('Schedule publication (optional)'), at = london(ms);
  await when.type(at.date);
  await page.press('ArrowRight');
  await page.type(at.time);
  await when.hasValue(at.value);
}

// Studio commits a field's change when the field is left.
const commit = async (field, text) => { await field.fill(text); await field.press('Tab'); };

// The steps of getting a draft ready to publish, which several journeys take.
const publication = ($, s) => {
  const note = text => $.text(text).first();
  const changeCaption = async caption => {
    await s.go('Screen designer');
    await $.role('region', 'Screens, fields and commands').role('button', / Grid · orders$/).click();   // by its ID: the caption is what changes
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
  // A changed draft, validated, its warning accepted, with all three approvals, open on Versions as its author.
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
  return { note, changeCaption, approve, validate, approvedCandidate };
};

module.exports = { studio, chooseMatching, enterSchedule, commit, publication };
