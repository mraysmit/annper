'use strict';
// The player is a visual preview with a keyboard-controlled transcript. Exercise
// the actual screens separately through their public example addresses.
const { until } = require('../locate.cjs');
module.exports = ({ journey }) => {
  journey('Automatic demo and assistive controls', {}, async ({ open, step, ui, clock, assert }) => {
    const page = await open('demo'), $ = ui(page);
    const button = name => $.role('button', name);
    const picker = $.label('Choose a scene');
    const scene = name => $.role('heading', name).is('visible');
    // The pointer and callout are intentionally hidden from the accessibility
    // tree. Measure the visible cues without accessing player or frame state.
    const cue = async pattern => until(page, String(pattern), async () => {
      const text = await page.eval("document.querySelector('main > [inert]').innerText");
      return { ok: pattern.test(text), real: true, detail: text };
    }, { real: 8000 });
    const arrow = () => page.eval("document.querySelector('svg').getBoundingClientRect().toJSON()");
    const result = () => until(page, 'the visible result caption', async () => ({
      ok: await page.eval("document.querySelector('section').innerText.includes('Result')"), real: true
    }), { real: 8000 });
    await step('Tab pauses the tour and the pointer shows the target, press and result', async () => {
      await scene('Inspect an order');
      await button('Pause').is('visible');
      await page.press('Tab');
      await picker.is('focused');
      await page.press('Tab');
      await button('Play').is('focused');
      await cue(/Click · ORD-1041/);
      await clock.advance(11000);
      await cue(/Click · ORD-1041/);
      await page.press('Enter');
      await clock.advance(150);
      const start = await arrow();
      await clock.advance(1100);
      const end = await arrow();
      assert.ok(end.width >= 30 && Math.abs(start.x-end.x)>100, 'large moving pointer');
      await clock.advance(1950);
      await cue(/Clicking · ORD-1041/);
      await clock.advance(600);
      await result();
      await $.text('Edit is now available for the selected order.').is('visible');
      await page.press('Escape');
      await button('Play').is('focused');
    });
    await step('manual steps hold the result, Back repeats the action and the transcript is keyboard accessible', async () => {
      await button('Next step').click();
      await cue(/Click · Edit/);
      await clock.advance(4400);
      await result();
      await button('Play').is('visible');
      await button('Next step').is('focused');
      await button('Back').click();
      await cue(/Click · Edit/);
      await picker.choose('6. Resolve a shared edit');
      await scene('Resolve a shared edit');
      await cue(/Type · Credit limit/);
      await $.role('link','Try this scene in a new tab').focus();
      await page.press('Tab');
      await page.press('Enter');
      await scene('12. Stop before publication');
      await page.press('Enter');
    });
    await step('the walkthrough shows all 33 actions, stops after Cancel and can replay', async () => {
      await picker.choose('1. Inspect an order');
      await $.label('Playback speed').choose('2×');
      await button('Play').click();
      const counts = [3,4,4,2,2,4,3,2,2,2,2,3];
      for (const [i,count] of counts.entries()) for (let j=1; j<=count; j++) {
        await cue(/(Type|Click) · /);
        assert.match(await page.eval("document.querySelector('section').innerText.replace(/\\s+/g,' ')"),new RegExp('Scene '+(i+1)+' of 12 · Step '+j+' of '+count,'i'));
        await clock.advance(1700);
        const message = await page.eval("document.querySelector('section').innerText");
        if (message.includes('Type')) {
          await clock.advance(190);
          await cue(/Typing · /);
        }
        await clock.advance(1500);
        await result();
        assert.equal(await page.eval('scrollY'),0,'playback keeps the controls in view');
        for(let t=0;t<25 && await page.eval("document.querySelector('section').innerText.includes('Result')");t++) {
          await clock.advance(120);
        }
      }
      await scene('Stop before publication');
      await button('Replay').click();
      await scene('Inspect an order');
      await button('Pause').click();
    });
    await step('reduced motion starts paused and controls fit a narrow window', async () => {
      await page.resize(390,844);
      await page.send('Emulation.setEmulatedMedia', { features: [
        { name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'forced-colors', value: 'active' }
      ] });
      await page.reload();
      await button('Play').is('visible');
      await cue(/Click · ORD-1041/);
      await clock.advance(20000);
      await scene('Inspect an order');
      await cue(/Click · ORD-1041/);
      assert.equal(await page.eval('document.documentElement.scrollWidth - document.documentElement.clientWidth'),0);
    });
    await step('Workspace examples show the conflict, the saved result and the protected review', async () => {
      const example = async action => ui(await open('workspace','#/ops/customers/CUS-001?do='+action));
      const conflict = await example('conflict');
      await conflict.role('heading','Someone else changed this record').is('focused');
      const merged = await example('merged');
      await merged.label('Credit limit').hasValue('275000');
      await merged.label('Telephone').hasValue('+44 1');
      const review = await example('compare');
      await review.role('alertdialog','Review Credit limit').role('button','Cancel').is('focused');
    });
    await step('the status scenes distinguish pending from safe to retry', async () => {
      const pending = ui(await open('workspace','#/ops/customers/CUS-001?do=pending'));
      await pending.role('alert').shows('Still being confirmed');
      const retry = ui(await open('workspace','#/ops/customers/CUS-001?do=retry'));
      await retry.text('Not saved. Your draft is ready to retry.').is('visible');
      await retry.role('button','Save').is('enabled');
    });
    await step('Studio examples use real draft checks and stop at the reason', async () => {
      const example = async action => ui(await open('studio','#module=overview&demo='+action));
      const validated = await example('validation');
      await validated.role('heading','Validation results').is('visible');
      const preview = await open('studio');
      await preview.resize(1186,510);
      await preview.goto((await preview.eval('location.href')).split('#')[0]+'?preview=1#module=overview&demo=reviews');
      await ui(preview).role('main').shows('Independent approvals 3 of 3');
      assert.ok(await preview.eval("document.querySelector('.check-list').getBoundingClientRect().bottom <= document.querySelector('.content').getBoundingClientRect().bottom"), 'The approval count and missing reason fit in the preview');
      const reason = await example('reason');
      await reason.label('Publication reason').is('focused');
      await reason.role('dialog').is('gone');
    });
  });
};
