'use strict';
// Chrome over the DevTools protocol, with no packages (Node 22+ WebSocket). The executable comes from ANNPER_BROWSER.
//
// A Session is one person's browser: one browser context and one window. Its first page opens the window; later
// pages open as tabs in it, and pop-ups the page opens (Detach) are attached as they open. Storage lasts for the
// whole session, so a journey carries its state forward as a real session does.
//
// Time belongs to the test. Every page runs on a test clock that replaces Date, setTimeout and setInterval: nothing
// waits on real time, and time passes only when a test advances it or waits for something (see locate.cjs). The
// clock survives a reload, and a pop-up starts at its opener's time.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const START_TIME = Date.parse('2026-09-07T08:00:00Z');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Coverage is kept per file. Chrome reports a Windows drive letter in upper case; a path built from the current
// directory may carry it in lower case. Both sides use this key.
const coverageKey = url => url.split(/[?#]/)[0].replace(/^file:\/\/\/([a-z]):/, (m, drive) => 'file:///' + drive.toUpperCase() + ':');

// Runs in every document before its own scripts.
const pageSetup = start => `(() => {
  // The demo embeds independent, noninteractive previews. Their own timers must run
  // while the test controls only the outer player. Test the scenes directly as pages too.
  if (window !== window.top || globalThis.__clock) return;
  const RealDate = Date, KEY = 'annper-test-clock';
  let now = ${start}, seq = 0, ran = 0;
  try { now = Math.max(now, Number(sessionStorage.getItem(KEY)) || 0); } catch (error) { /* no session storage */ }
  const remember = () => { try { sessionStorage.setItem(KEY, String(now)); } catch (error) { /* no session storage */ } };
  class TestDate extends RealDate {
    constructor(...args) { if (args.length) super(...args); else super(now); }
    static now() { return now; }
  }
  TestDate.UTC = RealDate.UTC; TestDate.parse = RealDate.parse;
  globalThis.Date = TestDate;
  const timers = new Map();
  const schedule = (fn, ms, args, repeat) => {
    const delay = Math.max(0, Number(ms) || 0), id = ++seq;
    timers.set(id, { id, fn, args, at: now + delay, every: repeat ? Math.max(1, delay) : 0, order: id });
    return id;
  };
  globalThis.setTimeout = (fn, ms, ...args) => schedule(fn, ms, args, false);
  globalThis.setInterval = (fn, ms, ...args) => schedule(fn, ms, args, true);
  globalThis.clearTimeout = globalThis.clearInterval = id => { timers.delete(id); };
  const earliest = limit => {
    let next = null;
    for (const t of timers.values()) if (t.at <= limit && (!next || t.at < next.at || (t.at === next.at && t.order < next.order))) next = t;
    return next;
  };
  // A task boundary between timers, so promise callbacks and rendering run as they would between real timers.
  const nextTask = () => new Promise(resolve => { const channel = new MessageChannel(); channel.port1.onmessage = () => resolve(); channel.port2.postMessage(0); });
  async function runUntil(limit) {
    let count = 0;
    for (let t = earliest(limit); t; t = earliest(limit)) {
      if (++count > 10000) throw new Error('Timers kept rescheduling themselves at ' + new RealDate(now).toISOString());
      now = Math.max(now, t.at);
      if (t.every) { t.at += t.every; t.order = ++seq; } else timers.delete(t.id);
      try { if (typeof t.fn === 'function') t.fn(...t.args); else (0, eval)(String(t.fn)); } catch (error) { reportError(error); }
      ran++;
      await nextTask();
    }
    now = Math.max(now, limit);
    remember();
    return now;
  }
  Object.defineProperty(globalThis, '__clock', { value: Object.freeze({
    now: () => now,
    advance: ms => runUntil(now + Math.max(0, Number(ms) || 0)),
    next: () => { let at = null; for (const t of timers.values()) if (at === null || t.at < at) at = t.at; return at; },
    ran: () => ran,
  }) });
  let seed = 0x2f6b1d3;
  Math.random = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  addEventListener('beforeunload', () => {});   // gives the driver its pause point before the document goes
  // The print dialog belongs to the operating system; a test reads the print view instead (Page.printView).
  let printed = 0;
  window.print = () => { printed++; };
  Object.defineProperty(globalThis, '__printed', { get: () => printed });
})();`;

class Chrome {
  static async launch(executable, { headed = false } = {}) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'annper-ui-'));
    const args = ['--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'];
    if (!headed) args.unshift('--headless=new');
    const proc = spawn(executable, args, { stdio: 'ignore' });
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 150 && !fs.existsSync(portFile); i++) await sleep(100);
    if (!fs.existsSync(portFile)) { proc.kill(); throw new Error('The browser did not start: ' + executable); }
    const [port, wsPath] = fs.readFileSync(portFile, 'utf8').split('\n').map(s => s.trim());
    const chrome = new Chrome(proc, profile, new WebSocket(`ws://127.0.0.1:${port}${wsPath}`), headed);
    await new Promise((resolve, reject) => { chrome.ws.onopen = resolve; chrome.ws.onerror = reject; });
    // The window Chrome opens at start belongs to no session; sessions open their own.
    const blank = (await chrome.send('Target.getTargets')).targetInfos.filter(t => t.type === 'page');
    chrome.startupTargets = blank.map(t => t.targetId);
    // Every new window is attached, held before its first script runs, so it can be given the test clock.
    await chrome.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    return chrome;
  }
  constructor(proc, profile, ws, headed) {
    Object.assign(this, { proc, profile, ws, headed, id: 0, pending: new Map(), pages: new Map(), byTarget: new Map(), coverage: new Map(), attached: new Map(), claims: new Map() });
    ws.onclose = () => {
      this.disconnected = true;
      for (const page of this.pages.values()) page.closed = true;
      for (const request of this.pending.values()) request.reject(new Error('Browser closed'));
      this.pending.clear();
    };
    ws.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const waiting = this.pending.get(message.id);
        if (!waiting) return;
        this.pending.delete(message.id);
        if (message.error) waiting.reject(new Error(`${waiting.method}: ${message.error.message}`)); else waiting.resolve(message.result);
        return;
      }
      if (message.method === 'Target.attachedToTarget' && !message.sessionId) { this.onAttached(message.params); return; }
      if (message.method === 'Target.detachedFromTarget' && !message.sessionId) { const page = this.pages.get(message.params.sessionId); if (page) page.closed = true; return; }
      if (message.sessionId) { const page = this.pages.get(message.sessionId); if (page) page.event(message.method, message.params); return; }
      if (message.method === 'Browser.downloadWillBegin' || message.method === 'Browser.downloadProgress') {
        for (const page of this.pages.values()) page.session.download(message.method, message.params);
      }
    };
  }
  // A new window: a pop-up of a page we hold, one a session opened (claimed), or anything else, which is let run.
  onAttached({ sessionId, targetInfo }) {
    if (targetInfo.type !== 'page') { this.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {}); return; }
    const opener = targetInfo.openerId && this.byTarget.get(targetInfo.openerId);
    if (opener) { opener.attachPopup({ sessionId, targetInfo }).catch(error => opener.session.problems.push('pop-up setup: ' + error.message)); return; }
    const claim = this.claims.get(targetInfo.targetId);
    if (claim) { this.claims.delete(targetInfo.targetId); claim(sessionId); return; }
    this.attached.set(targetInfo.targetId, sessionId);
    setTimeout(() => { if (this.attached.get(targetInfo.targetId) === sessionId) { this.attached.delete(targetInfo.targetId); this.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {}); } }, 2000);
  }
  // The attachment of a window a session has just created, which may arrive before or after createTarget returns.
  attachment(targetId) {
    if (this.attached.has(targetId)) { const id = this.attached.get(targetId); this.attached.delete(targetId); return Promise.resolve(id); }
    return new Promise((resolve, reject) => { this.claims.set(targetId, resolve); setTimeout(() => { if (this.claims.delete(targetId)) reject(new Error('The new window was not attached')); }, 5000); });
  }
  send(method, params = {}, sessionId) {
    if (this.disconnected) return Promise.reject(new Error('Browser closed'));
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  async session({ width = 1400, height = 900, live = false } = {}) {
    const { browserContextId } = await this.send('Target.createBrowserContext', {});
    const downloads = fs.mkdtempSync(path.join(this.profile, 'downloads-'));
    await this.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', browserContextId, downloadPath: downloads, eventsEnabled: true });
    return new Session(this, browserContextId, downloads, { width, height }, live);
  }
  mergeCoverage(result) {
    for (const script of result) {
      if (!script.url || !/\.(html|js)$/.test(script.url.split(/[?#]/)[0])) continue;
      const url = coverageKey(script.url), functions = this.coverage.get(url) || new Map();
      for (const fn of script.functions) {
        const range = fn.ranges[0], key = range.startOffset + ':' + range.endOffset, known = functions.get(key);
        functions.set(key, { name: fn.functionName, start: range.startOffset, run: (known && known.run) || range.count > 0 });
      }
      this.coverage.set(url, functions);
    }
  }
  async close() {
    try { await this.send('Browser.close'); } catch { /* already gone */ }
    try { this.ws.close(); } catch { /* already closed */ }
    this.proc.kill();
    await sleep(200);
    try { fs.rmSync(this.profile, { recursive: true, force: true }); } catch { /* the browser may still hold a lock */ }
  }
}

class Session {
  constructor(chrome, contextId, downloadDir, size, live) {
    this.realTime = live;
    // One ordered stream for every tab, including navigation before the first step.
    this.problems = [];
    Object.assign(this, { chrome, contextId, downloadDir, size, pages: [], active: null, downloads: new Map(), time: START_TIME });
  }
  // Opens a page as a tab of the session's one window. The window is opened with the session's first page and held
  // open by a first tab that names the session, so it stays one window between passes: a headed window would
  // otherwise close with its last page, and Chrome opens no tab where it has no window.
  async open(url, { width = this.size.width, height = this.size.height } = {}) {
    if (!this.realTime && !this.holder) {
      const title = 'annper UI journeys: this window is one session';
      const { targetId } = await this.chrome.send('Target.createTarget', { url: 'data:text/html,' + encodeURIComponent(`<!DOCTYPE html><title>${title}</title><p style="font:14px sans-serif">${title}. Its other tabs are the pages under test.`), browserContextId: this.contextId, newWindow: true });
      const held = await this.chrome.attachment(targetId);
      await this.chrome.send('Runtime.runIfWaitingForDebugger', {}, held).catch(() => {});
      this.holder = targetId;
      // Chrome's own start-up window is closed once a session has a window, so the browser never has none.
      for (const id of this.chrome.startupTargets.splice(0)) await this.chrome.send('Target.closeTarget', { targetId: id }).catch(() => {});
    }
    const { targetId } = await this.chrome.send('Target.createTarget', { url: 'about:blank', browserContextId: this.contextId, newWindow: this.realTime && !this.pages.length });
    const sessionId = await this.chrome.attachment(targetId);
    const page = new Page(this, sessionId, targetId, { popup: false });
    await page.prepare({ width, height, start: await this.now(), waiting: true });
    if (this.realTime && this.pages.length === 1) {
      if (this.chrome.headed) {
        const { windowId } = await this.chrome.send('Browser.getWindowForTarget', { targetId });
        await this.chrome.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'maximized' } });
      }
      for (const id of this.chrome.startupTargets.splice(0)) await this.chrome.send('Target.closeTarget', { targetId: id });
    }
    await page.goto(url);
    return page;
  }
  live() { return this.pages.filter(p => p.ready && !p.closed); }
  checkProblems() {
    if (this.problems.length) throw new Error(this.problems.splice(0).join('\n'));
  }
  async now() { return this.time; }
  // The session's clock: time passes for every open page together, as it does for a person's windows.
  get clock() {
    if (this.realTime) return { now: Date.now, next: async () => null, advance: ms => ms ? sleep(ms) : Promise.resolve() };
    const each = async (expression, use) => { for (const page of this.live()) { try { use(await page.eval(expression)); } catch (error) { if (!/context|navigat|closed|session|target/i.test(error.message)) throw error; } } };
    return {
      now: () => this.time,
      // The time the next timer on any page falls due, or null.
      next: async () => { let at = null; await each('globalThis.__clock ? __clock.next() : null', n => { if (n !== null && (at === null || n < at)) at = n; }); return at; },
      // Runs every timer due within ms, on every page, in time order per page.
      advance: async ms => { const target = this.time + Math.max(0, Number(ms) || 0); await each(`globalThis.__clock ? __clock.advance(${target} - __clock.now()) : 0`, () => {}); this.time = target; return target; },
    };
  }
  download(method, params) {
    if (method === 'Browser.downloadWillBegin') { if (this.pages.some(p => p.targetId === params.frameId)) this.downloads.set(params.guid, { name: params.suggestedFilename, state: 'inProgress' }); }
    else if (this.downloads.has(params.guid)) this.downloads.get(params.guid).state = params.state;
  }
  // Waits for the next download that finishes, and returns its name and contents.
  async nextDownload(after, timeout = 10000) {
    const seen = new Set(after);
    for (const end = Date.now() + timeout; Date.now() < end; await sleep(20)) {
      for (const [guid, d] of this.downloads) if (!seen.has(guid) && d.state === 'completed') return { name: d.name, text: fs.readFileSync(path.join(this.downloadDir, guid), 'utf8') };
    }
    throw new Error('No download finished within ' + timeout + ' ms');
  }
  async close() {
    for (const page of this.pages.slice().reverse()) await page.close();
    await this.chrome.send('Target.disposeBrowserContext', { browserContextId: this.contextId }).catch(() => {});
  }
}

const KEY_CODES = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Backspace: 8, Delete: 46,
  Home: 36, End: 35, PageUp: 33, PageDown: 34, Space: 32, F1: 112, F2: 113, F5: 116 };
const PUNCTUATION_CODES = { '.': 190, '>': 190, ',': 188, '<': 188, '-': 189, '_': 189, '=': 187, '+': 187, ';': 186, ':': 186, '/': 191, '?': 191,
  '`': 192, '~': 192, '[': 219, '{': 219, '\\': 220, '|': 220, ']': 221, '}': 221, "'": 222, '"': 222,
  '!': 49, '@': 50, '#': 51, '$': 52, '%': 53, '^': 54, '&': 55, '*': 56, '(': 57, ')': 48, ' ': 32 };
const MODIFIERS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
const keyCodeOf = key => KEY_CODES[key] ?? PUNCTUATION_CODES[key] ?? (/^[a-z0-9]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : 0);

class Page {
  constructor(session, sessionId, targetId, { popup, opener = null }) {
    Object.assign(this, { session, chrome: session.chrome, sessionId, targetId, popup, opener, closed: false, ready: false,
      dialogs: [], popups: [], listeners: [] });
    this.chrome.pages.set(sessionId, this);
    this.chrome.byTarget.set(targetId, this);
    session.pages.push(this);
  }
  send(method, params) { return this.chrome.send(method, params, this.sessionId); }
  event(method, params) {
    const problems = this.session.problems;
    if (method === 'Runtime.exceptionThrown') problems.push('page exception: ' + (params.exceptionDetails.exception?.description || params.exceptionDetails.text));
    if (method === 'Runtime.consoleAPICalled' && (params.type === 'error' || params.type === 'assert')) problems.push('console error: ' + params.args.map(a => a.value ?? a.description).join(' '));
    if (method === 'Log.entryAdded' && params.entry.level === 'error') {
      const { source, text, url } = params.entry;
      if (!(source === 'network' && url && coverageKey(url) === this.session.expectedMissing && text.includes('net::ERR_FILE_NOT_FOUND')))
        problems.push('browser error: ' + text + (url ? ' (' + url + ')' : ''));
    }
    if (method === 'Page.javascriptDialogOpening') { this.dialogs.push(`${params.type}: ${params.message}`); this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); }
    if (method === 'Inspector.detached') this.closed = true;
    // The document is about to go (a reload, Sign in again, a window closing itself). It is paused at beforeunload, so
    // its coverage is taken while it still exists, then it carries on.
    if (method === 'Debugger.paused') this.pendingCoverage = (params.reason === 'EventListener' ? this.takeCoverage().catch(() => {}) : Promise.resolve()).then(() => this.send('Debugger.resume').catch(() => {}));
    this.listeners.slice().forEach(listener => listener(method, params));
  }
  // A pop-up is held before its first script runs, so it gets the test clock at its opener's time. It shares its
  // opener's renderer, where starting coverage resets the counts, so the opener's counts are taken first: otherwise
  // what ran to open the window (Detach) would never be counted.
  async attachPopup({ sessionId, targetInfo }) {
    const popup = new Page(this.session, sessionId, targetInfo.targetId, { popup: true, opener: this });
    this.popups.push(popup);
    await this.takeCoverage();
    await popup.prepare({ width: 1100, height: 800, start: await this.session.now(), waiting: true });
  }
  async prepare({ width, height, start, waiting = false }) {
    await this.send('Page.enable'); await this.send('Runtime.enable'); await this.send('Log.enable'); await this.send('DOM.enable');
    await this.send('Accessibility.enable');
    if (!this.session.present) {
      await this.send('Profiler.enable');
      await this.send('Profiler.startPreciseCoverage', { callCount: true, detailed: false });
    }
    // A live walkthrough uses the browser's own time, locale, viewport and storage.
    if (this.session.realTime) {
      if (!this.chrome.headed) await this.resize(width, height);
      if (waiting) await this.send('Runtime.runIfWaitingForDebugger');
      this.ready = true;
      return;
    }
    await this.send('Debugger.enable'); await this.send('DOMDebugger.setEventListenerBreakpoint', { eventName: 'beforeunload' });
    await this.send('Page.addScriptToEvaluateOnNewDocument', { source: pageSetup(start) });
    await this.send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/London' });
    // The locale is set per renderer process. A pop-up shares its opener's process and so its locale; setting it again
    // there never returns.
    if (!this.popup) await this.send('Emulation.setLocaleOverride', { locale: 'en-GB' });
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    if (waiting) await this.send('Runtime.runIfWaitingForDebugger');
    this.ready = true;
  }
  waitForEvent(name, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { remove(); reject(new Error('Timed out waiting for ' + name)); }, timeout);
      const listener = (method, params) => { if (method === name) { remove(); resolve(params); } };
      const remove = () => { clearTimeout(timer); this.listeners = this.listeners.filter(l => l !== listener); };
      this.listeners.push(listener);
    });
  }
  // Coverage counts are taken and reset, then merged. Taking them before every action means a document that replaces
  // itself (reload, sign in again) has already given its counts.
  async takeCoverage() {
    if (this.closed || this.session.present) return;
    try { this.chrome.mergeCoverage((await this.send('Profiler.takePreciseCoverage')).result); }
    catch (error) { if (!/session|target|closed|not found/i.test(error.message)) throw error; }
  }
  // An address typed into the browser. One that differs only after the # stays in the same document, which has no
  // load event: either way, it waits until the browser has gone there.
  async goto(url) {
    await this.takeCoverage();
    const arrived = this.arrival();
    await this.send('Page.navigate', { url });
    await arrived;
  }
  arrival() {
    const loaded = this.waitForEvent('Page.loadEventFired'), within = this.waitForEvent('Page.navigatedWithinDocument');
    loaded.catch(() => {}); within.catch(() => {});
    return Promise.race([loaded, within]);
  }
  // The browser's Back and Forward buttons.
  async back() { await this.history(-1); }
  async forward() { await this.history(1); }
  async history(delta) {
    await this.takeCoverage();
    const { currentIndex, entries } = await this.send('Page.getNavigationHistory');
    const entry = entries[currentIndex + delta];
    if (!entry) throw new Error(`There is no ${delta < 0 ? 'previous' : 'next'} page in this tab's history`);
    const arrived = this.arrival();
    await this.send('Page.navigateToHistoryEntry', { entryId: entry.id });
    await arrived;
  }
  // The browser's Reload, as a person presses it. The page's beforeunload pause gives its coverage first.
  async reload() {
    await this.takeCoverage();
    const loaded = this.waitForEvent('Page.loadEventFired');
    await this.send('Page.reload');
    await loaded;
  }
  async front() {
    if (this.session.active === this) return;
    await this.send('Page.bringToFront');
    this.session.active = this;
  }
  async eval(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
  // The page's pop-ups as they open, each ready and loaded.
  async nextPopup(after = this.popups.length, timeout = 5000) {
    for (const end = Date.now() + timeout; Date.now() < end; await sleep(15)) {
      const popup = this.popups[after];
      if (popup && popup.ready) { try { if (await popup.eval('document.readyState') === 'complete') return popup; } catch { /* still loading */ } }
    }
    throw new Error('No pop-up window opened within ' + timeout + ' ms');
  }
  async mouseClick(x, y, { clickCount = 1, button = 'left', modifiers = 0 } = {}) {
    await this.takeCoverage();
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount, modifiers });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount, modifiers });
  }
  // One key or chord, such as 'Enter', 'Alt+ArrowLeft' or 'Control+a'.
  async press(chord) { await this.takeCoverage(); await this.key(chord); }
  async key(chord) {
    const parts = chord.split('+'), key = parts.pop() || '+';
    const modifiers = parts.reduce((m, p) => m | (MODIFIERS[p] || 0), 0);
    const named = key in KEY_CODES, code = keyCodeOf(key === 'Space' ? ' ' : key);
    const text = named ? (key === 'Enter' ? '\r' : key === 'Space' ? ' ' : '') : (modifiers & ~MODIFIERS.Shift ? '' : key);
    const base = { modifiers, key: key === 'Space' ? ' ' : key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
    if (/^[a-z]$/i.test(key)) base.code = 'Key' + key.toUpperCase();
    await this.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...base, ...(text ? { text, unmodifiedText: text } : {}) });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  }
  // Text typed key by key, as a person types it.
  async type(text) { await this.takeCoverage(); for (const ch of text) await this.key(ch === ' ' ? 'Space' : ch); }
  // Presses at (x, y), moves by (dx, dy) in steps, and releases, as a person drags with the pointer.
  async mouseDrag(x, y, dx, dy, steps = 4) {
    await this.takeCoverage();
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + dx * i / steps, y: y + dy * i / steps, button: 'left', buttons: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + dx, y: y + dy, button: 'left', buttons: 0, clickCount: 1 });
  }
  async resize(width, height) { await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); }
  // The media type (print or screen) and the system's colour scheme (light, dark, or '' for no preference).
  async media(type) { this.mediaType = type || ''; await this.emulateMedia(); }
  async prefers(scheme) { this.scheme = scheme || ''; await this.emulateMedia(); }
  emulateMedia() { return this.send('Emulation.setEmulatedMedia', { media: this.mediaType || '', features: [{ name: 'prefers-color-scheme', value: this.scheme || '' }] }); }
  async screenshot(file) { const { data } = await this.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(data, 'base64')); }
  async close({ keepPopups = false } = {}) {
    if (this.closed) return;
    await this.takeCoverage().catch(() => {});
    if (!keepPopups) for (const popup of this.popups) await popup.close();
    this.closed = true;
    await this.chrome.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {});
  }
}

module.exports = { Chrome, Session, Page, START_TIME, coverageKey, sleep };
