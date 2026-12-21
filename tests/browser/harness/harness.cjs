'use strict';
// Tests of the harness itself, against fixture.html. Each covers a mechanism of tests/browser or a defect the earlier
// browser suite had: punctuation lost in typing, a drive-letter mismatch hiding coverage, real-time waits.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { coverageKey } = require('../browser.cjs');

const fixture = path.join(__dirname, 'fixture.html');
const clockText = ms => new Date(ms).toISOString().slice(11, 19);
const rejects = async (action, pattern) => {
  try { await action(); } catch (error) { if (pattern.test(error.message)) return; throw new Error(`failed, but not as expected: ${error.message}`); }
  throw new Error('succeeded, but should have failed');
};

module.exports = ({ journey }) => {
  journey('Harness: errors before the first step', {}, async ({ open, session, step, assert }) => {
    await open(fixture, '#startup-errors');
    // Consume only the two failures deliberately raised by this fixture.
    assert.throws(() => session.checkProblems(), error => {
      assert.match(error.message, /^console error: fixture startup message\npage exception: Error: fixture startup exception(?:\n +at [^\n]+)*$/);
      return true;
    });
    await step('startup errors are collected once and in event order', async () => session.checkProblems());
  });

  journey('Harness: input, time, windows and locators', { passes: ['first', 'return'] }, async ({ open, step, ui, clock, visit, assert, download, session }) => {
    const page = await open(fixture), $ = ui(page);

    await step('typing keeps every printable character', async () => {
      const text = ` !"#$%&'()*+,-./0123456789:;<=>?@ABCXYZ[\\]^_\`abcxyz{|}~ o'neil-smith+test@example.co.uk`;
      await $.label('Typed text').fill(text);
      await $.label('Typed text').hasValue(text);
    });

    await step('time passes only while the test waits for something', async () => {
      const before = clock.now();
      await $.role('button', 'Save later').click();
      await $.role('status').shows(/Saved at/);
      assert.equal(await $.role('status').readText(), 'Saved at ' + clockText(before + 400));
    });

    await step('intervals run on test time', async () => {
      const ticks = async () => Number((await $.text(/^Ticks: \d+$/).readText()).split(': ')[1]);
      const first = await ticks();
      await clock.advance(5000);
      assert.equal(await ticks(), first + 5);
    });

    await step('a click waits for a control that is still moving, in real time only', async () => {
      await $.role('button', 'Open the drawer').click();
      const before = clock.now();
      await $.role('button', 'Moving target').click();
      await $.text('Hit the moving target').is('visible');
      assert.ok(clock.now() - before < 1000, `test time moved ${clock.now() - before} ms while waiting for an animation`);
    });

    await step('a covered control is reported, not clicked', async () => {
      await rejects(() => $.role('button', 'Behind the overlay').is('in-view', { within: 0 }), /covered by/);
      await rejects(() => $.role('button', 'Behind the overlay').click({ within: 500 }), /covered by/);
      await $.role('button', 'Remove the overlay').click();
      await $.role('button', 'Behind the overlay').click();
      await $.text('Clicked behind').is('visible');
    });

    await step('choosing an option uses trusted keyboard events', async () => {
      await $.label('Colour').choose('Blue');
      await $.text('Chose Blue (trusted)').is('visible');
    });

    await step('a checkbox is found by its label', async () => {
      await $.label('Agree').check();
      await $.label('Agree').is('checked');
    });

    await step('a missing control is reported with what is there', async () => {
      await rejects(() => $.role('button', 'Sav').click({ within: 500 }), /button names present: .*"Save later"/);
    });

    await step('a download is read back', async () => {
      const file = await download(() => $.role('button', 'Download notes').click());
      assert.equal(file.name, 'notes.txt');
      assert.equal(file.text, 'Line one, with punctuation: a.b-c@d\n');
    });

    await step('printing is captured, not shown', async () => {
      await $.role('button', 'Print').click();
      await $.text('Print requested').is('visible');
      assert.equal(await page.eval('__printed'), 1);
    });

    await step('a pop-up opens in step with the session clock', async () => {
      const before = page.popups.length;
      await $.role('button', 'Open window').click();
      const popup = await page.nextPopup(before);
      await ui(popup).text(/^Pop-up opened at/).shows('Pop-up opened at ' + clockText(clock.now()));
      await clock.advance(2000);
      assert.equal(await popup.eval('Date.now()'), await page.eval('Date.now()'));
      await popup.close();
    });

    await step('stored data carries into the returning pass', async () => {
      if (visit === 'first') { await $.role('button', 'Remember this visit').click(); return; }
      await $.text(/^Remembered: visited at/).is('visible');
    });

    await step('a reload keeps the clock, and the reloading click counts in coverage', async () => {
      await clock.advance(60000);
      const now = clock.now();
      await $.role('button', 'Reload').click();
      await $.text(/^Opened at/).shows('Opened at ' + clockText(now));
      await page.pendingCoverage;
      await page.takeCoverage();
      const functions = [...(session.chrome.coverage.get(coverageKey(pathToFileURL(fixture).href)) || new Map()).values()];
      assert.ok(functions.some(f => f.name === 'beforeReload' && f.run), 'beforeReload is counted as run');
    });
  });

  journey('Harness: the browser, files and pointer', { passes: ['first'] }, async ({ open, step, ui, assert, session }) => {
    const page = await open(fixture), $ = ui(page), url = pathToFileURL(fixture).href;
    const ran = name => [...(session.chrome.coverage.get(coverageKey(url)) || new Map()).values()].some(f => f.name === name && f.run);

    await step('in-view checks opacity, clipping and the viewport without scrolling', async () => {
      const top = await page.eval('scrollY');
      for (const [name, reason] of [['Transparent', /transparent/], ['Clipped', /clipped/], ['Offscreen', /outside the viewport/]]) {
        await rejects(() => $.role('button', name).is('in-view', { within: 0 }), reason);
      }
      await $.role('button', 'Save later').is('in-view');
      assert.equal(await page.eval('scrollY'), top);
    });

    await step('opening a pop-up does not lose the coverage of what opened it', async () => {
      const before = page.popups.length;
      await $.role('button', 'Open window').click();
      await (await page.nextPopup(before)).close();
      await page.takeCoverage();
      assert.ok(ran('openPopup'), 'openPopup is counted as run');
    });

    await step('an address after # is gone to, and Back and Forward follow the addresses', async () => {
      await page.goto(url + '#one');
      await $.text('At #one').is('visible');
      await page.goto(url + '#two');
      await $.text('At #two').is('visible');
      await page.back();
      await $.text('At #one').is('visible');
      await page.forward();
      await $.text('At #two').is('visible');
    });

    await step('decorative text is found only when asked for, and can be clicked', async () => {
      assert.equal(await $.text('▸').count(), 0, 'hidden from assistive technology');
      await $.text('▸', { decorative: true }).click();
      await $.text('Toggled').is('visible');
    });

    await step('a file picked in the file chooser reaches the page', async () => {
      const file = path.join(require('node:fs').mkdtempSync(path.join(require('node:os').tmpdir(), 'annper-harness-')), 'notes.txt');
      require('node:fs').writeFileSync(file, 'hello, chooser');
      await $.role('button', 'Choose a file').upload(file);
      await $.text('Chose notes.txt: hello, chooser').is('visible');
    });

    await step('a drag moves a separator, and its value is read', async () => {
      const edge = $.role('separator', 'Resize');
      assert.equal((await edge.state()).value, 100);
      await edge.drag(40, 0);
      assert.equal((await edge.state()).value, 140);
    });

    await step('the system colour scheme is set, and media type with it', async () => {
      await page.prefers('dark');
      assert.equal(await page.eval("getComputedStyle(document.getElementById('scheme'), '::after').content"), '"dark"');
      await page.media('print');
      assert.equal(await page.eval("matchMedia('print').matches && matchMedia('(prefers-color-scheme: dark)').matches"), true, 'both apply at once');
      await page.media('');
      await page.prefers('light');
      assert.equal(await page.eval("getComputedStyle(document.getElementById('scheme'), '::after').content"), '"light"');
    });
  });

  journey('Harness: coverage keys', { passes: ['first'] }, async ({ step, assert }) => {
    await step('a Windows drive letter in either case gives one key', async () => {
      assert.equal(coverageKey('file:///c:/a/b.html?x=1#/y'), 'file:///C:/a/b.html');
      assert.equal(coverageKey('file:///C:/a/b.html'), 'file:///C:/a/b.html');
      assert.equal(coverageKey('file:///home/a/b.html'), 'file:///home/a/b.html');
    });
  });
};
