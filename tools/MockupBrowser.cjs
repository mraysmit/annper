'use strict';
// Drives a headless Chrome or Edge over the DevTools protocol, with no dependencies (Node 22+ WebSocket and fetch).
// The browser executable comes from ANNPER_BROWSER; no machine path is built in.
//
// Every page runs with a fixed clock, a fixed time zone and locale, and seeded Math.random, so what it renders is
// repeatable. The clock only moves when a test calls page.advanceClock(ms). JavaScript coverage is collected from
// every page and merged per script URL.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FIXED_TIME = Date.parse('2026-09-07T08:00:00Z');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Runs in the page before any of its own scripts.
const pageSetup = `(() => {
  const RealDate = Date; let now = ${FIXED_TIME};
  class FixedDate extends RealDate {
    constructor(...args) { if (args.length) super(...args); else super(now); }
    static now() { return now; }
  }
  FixedDate.UTC = RealDate.UTC; FixedDate.parse = RealDate.parse;
  globalThis.Date = FixedDate;
  Object.defineProperty(globalThis, '__advanceClock', { value: ms => { now += ms; return now; } });
  let seed = 0x2f6b1d3;
  Math.random = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // Work in flight: a timeout under a second. The pages' simulated service waits 90-430 ms per request; toasts,
  // deferred messages and the "slow" simulation use a second or more and are not waited for, nor are intervals.
  const pending = new Set(), realSetTimeout = setTimeout, realClearTimeout = clearTimeout;
  globalThis.setTimeout = function (fn, ms, ...rest) {
    if ((Number(ms) || 0) >= 1000 || typeof fn !== 'function') return realSetTimeout(fn, ms, ...rest);
    const id = realSetTimeout(function (...args) { pending.delete(id); return fn.apply(this, args); }, ms, ...rest);
    pending.add(id); return id;
  };
  globalThis.clearTimeout = id => { pending.delete(id); return realClearTimeout(id); };
  Object.defineProperty(globalThis, '__pendingTimers', { get: () => pending.size });
  let mutations = 0;
  Object.defineProperty(globalThis, '__mutations', { get: () => mutations });
  new MutationObserver(() => { mutations++; }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
})();`;

const PUNCTUATION_CODES = { '.': 190, '>': 190, ',': 188, '<': 188, '-': 189, '_': 189, '=': 187, '+': 187, ';': 186, ':': 186, '/': 191, '?': 191,
  '`': 192, '~': 192, '[': 219, '{': 219, '\\': 220, '|': 220, ']': 221, '}': 221, "'": 222, '"': 222,
  '!': 49, '@': 50, '#': 51, '$': 52, '%': 53, '^': 54, '&': 55, '*': 56, '(': 57, ')': 48 };
const KEY_CODES = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Backspace: 8, Delete: 46, Home: 36, End: 35, PageUp: 33, PageDown: 34, ' ': 32, F1: 112 };

// Coverage is kept per file. Chrome reports a Windows drive letter in upper case, while a path built from the
// current directory may carry it in lower case, so both sides use this key.
const coverageKey = url => url.split(/[?#]/)[0].replace(/^file:\/\/\/([a-z]):/, (m, drive) => 'file:///' + drive.toUpperCase() + ':');

class Browser {
  // headed: true opens a visible window, to watch a test run.
  static async launch(executable, { headed = false } = {}) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'annper-browser-'));
    const proc = spawn(executable, [...(headed ? [] : ['--headless=new', '--disable-gpu']), '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1400,900', 'about:blank'], { stdio: 'ignore' });
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 150 && !fs.existsSync(portFile); i++) await sleep(100);
    if (!fs.existsSync(portFile)) { proc.kill(); throw new Error('The browser did not start: ' + executable); }
    const [port, wsPath] = fs.readFileSync(portFile, 'utf8').split('\n').map(s => s.trim());
    const browser = new Browser(proc, profile, new WebSocket(`ws://127.0.0.1:${port}${wsPath}`));
    await new Promise((resolve, reject) => { browser.ws.onopen = resolve; browser.ws.onerror = reject; });
    return browser;
  }
  constructor(proc, profile, ws) {
    Object.assign(this, { proc, profile, ws, id: 0, pending: new Map(), sessions: new Map(), coverage: new Map(), coverageTakes: 0, coverageEmptyTakes: 0, coverageErrors: [] });
    ws.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject, method } = this.pending.get(message.id); this.pending.delete(message.id);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`)); else resolve(message.result);
        return;
      }
      const page = this.sessions.get(message.sessionId);
      if (page) page.event(message.method, message.params);
    };
  }
  send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++this.id; this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  // Each page gets its own browser context, so storage saved by one test never reaches another.
  async newPage({ width = 1400, height = 900 } = {}) {
    const { browserContextId } = await this.send('Target.createBrowserContext', { disposeOnDetach: true });
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, sessionId, targetId);
    page.browserContextId = browserContextId;
    await page.prepare({ width, height });
    return page;
  }
  // Merges a protocol coverage result: a function counts as run if any take saw it run.
  mergeCoverage(result) {
    for (const script of result) {
      if (!script.url || !/\.(html|js)$/.test(script.url.split(/[?#]/)[0])) continue;
      const url = coverageKey(script.url), functions = this.coverage.get(url) || new Map();
      for (const fn of script.functions) {
        const range = fn.ranges[0], key = range.startOffset + ':' + range.endOffset;
        const known = functions.get(key);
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

class Page {
  constructor(browser, sessionId, targetId) {
    Object.assign(this, { browser, sessionId, targetId, errors: [], consoleErrors: [], dialogs: [], popups: [], listeners: [] });
    browser.sessions.set(sessionId, this);
  }
  send(method, params) { return this.browser.send(method, params, this.sessionId); }
  event(method, params) {
    if (method === 'Runtime.exceptionThrown') this.errors.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled' && (params.type === 'error' || params.type === 'assert')) this.consoleErrors.push(params.args.map(a => a.value ?? a.description).join(' '));
    if (method === 'Log.entryAdded' && params.entry.level === 'error') this.consoleErrors.push(params.entry.text);
    if (method === 'Page.javascriptDialogOpening') { this.dialogs.push(`${params.type}: ${params.message}`); this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); }
    if (method === 'Target.attachedToTarget' && params.targetInfo.type === 'page') {
      const popup = new Page(this.browser, params.sessionId, params.targetInfo.targetId);
      this.popups.push(popup);
      popup.prepare({ width: 1000, height: 800, waiting: true }).catch(error => popup.errors.push('setup: ' + error.message));
    }
    this.listeners.slice().forEach(listener => listener(method, params));
  }
  async prepare({ width, height, waiting = false }) {
    await this.send('Page.enable'); await this.send('Runtime.enable'); await this.send('Log.enable');
    await this.send('Profiler.enable'); await this.send('Profiler.startPreciseCoverage', { callCount: true, detailed: false });
    await this.send('Page.addScriptToEvaluateOnNewDocument', { source: pageSetup });
    await this.send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/London' });
    await this.send('Emulation.setLocaleOverride', { locale: 'en-GB' });
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await this.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    if (waiting) await this.send('Runtime.runIfWaitingForDebugger');
  }
  waitForEvent(name, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.listeners.splice(this.listeners.indexOf(listener), 1); reject(new Error('Timed out waiting for ' + name)); }, timeout);
      const listener = (method, params) => { if (method === name) { clearTimeout(timer); this.listeners.splice(this.listeners.indexOf(listener), 1); resolve(params); } };
      this.listeners.push(listener);
    });
  }
  // A page that has already gone has no coverage to give; any other failure is kept so the runner can report it.
  async collectCoverage() {
    try { const { result } = await this.send('Profiler.takePreciseCoverage'); this.browser.mergeCoverage(result); this.browser.coverageTakes++; if (!result.length) this.browser.coverageEmptyTakes++; }
    catch (error) { if (!/session|target|closed|not found/i.test(error.message)) this.browser.coverageErrors.push(error.message); }
  }
  // Loads a URL. Only a change of document fires a load event; a hash-only change does not.
  async goto(url) {
    await this.collectCoverage();
    const loaded = this.waitForEvent('Page.loadEventFired', 20000);
    await this.send('Page.navigate', { url });
    await loaded;
    await this.settle();
  }
  async eval(expression) {
    const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error('In page: ' + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    return result.result.value;
  }
  // Waits until the page's work is done: no short timeout pending, nothing marked busy (except under another dialog,
  // which is inert while the one above it waits), no finite animation running, and no DOM change for quietMs.
  // A closed page counts as settled.
  async settle({ quietMs = 50, timeout = 15000 } = {}) {
    const start = Date.now();
    let last = -1, since = Date.now();
    while (Date.now() - start < timeout) {
      let state;
      // A running finite CSS animation or transition is work too: an element sliding in has not reached its place.
      try { state = await this.eval(`({ m: globalThis.__mutations ?? 0, work: (globalThis.__pendingTimers ?? 0) > 0 || [...document.querySelectorAll('[aria-busy="true"]')].some(e => !e.closest('[inert]')) || document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity) })`); }
      catch (error) { if (/session|target|closed|not found/i.test(error.message)) return; state = { m: -2, work: true }; }
      if (state.m !== last || state.work) { last = state.m; since = Date.now(); }
      else if (Date.now() - since >= quietMs) return;
      await sleep(15);
    }
    throw new Error('The page did not settle within ' + timeout + ' ms');
  }
  async waitFor(expression, { timeout = 10000, message } = {}) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await this.eval(`!!(${expression})`).catch(() => false)) return;
      await sleep(50);
    }
    throw new Error(message || 'Timed out waiting for: ' + expression);
  }
  advanceClock(ms) { return this.eval(`globalThis.__advanceClock(${Number(ms)})`); }
  async box(selector) {
    return this.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e || !e.getClientRects().length) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  }
  async clickAt(x, y, { clickCount = 1 } = {}) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    for (const type of ['mousePressed', 'mouseReleased']) await this.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount });
  }
  // Real pointer click on the centre of the first visible element matching the selector.
  async click(selector, { settle = true } = {}) {
    const at = await this.box(selector);
    if (!at) throw new Error('No visible element: ' + selector);
    await this.clickAt(at.x, at.y);
    if (settle) await this.settle();
  }
  // Real pointer click on the first visible element, within scope, whose text equals (or contains) the given text.
  async clickText(text, { scope = 'button, a, [role=button], [role=tab], [role=menuitem], [role=treeitem], [role=option], li, td, summary, label', partial = false, settle = true } = {}) {
    const at = await this.eval(`(() => {
      const wanted = ${JSON.stringify(text)}, partial = ${partial};
      const hit = [...document.querySelectorAll(${JSON.stringify(scope)})].find(e => { const s = (e.innerText || e.textContent || '').replace(/\\s+/g, ' ').trim(); return (partial ? s.includes(wanted) : s === wanted) && e.getClientRects().length; });
      if (!hit) return null; hit.scrollIntoView({ block: 'center', inline: 'center' }); const r = hit.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    if (!at) throw new Error('No visible element with text: ' + text);
    await this.clickAt(at.x, at.y);
    if (settle) await this.settle();
  }
  // Presses a key as a real keyboard event; printable keys and Enter also produce their character.
  async key(key, { modifiers = 0, settle = true } = {}) {
    // Letters and digits use their own code; punctuation uses its key's code. Taking the character code of '.' would
    // send 46, which is Delete, and the character would be lost.
    const keyCode = KEY_CODES[key] ?? (/^[a-z0-9]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : PUNCTUATION_CODES[key] ?? 0);
    const text = key === 'Enter' ? '\r' : key.length === 1 && !(modifiers & 2) && !(modifiers & 1) ? key : undefined;
    await this.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, windowsVirtualKeyCode: keyCode, modifiers, text });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: keyCode, modifiers });
    if (settle) await this.settle();
  }
  // Types text one key at a time into whatever has focus.
  async typeKeys(text, { settle = true } = {}) {
    for (const ch of text) await this.key(ch, { settle: false });
    if (settle) await this.settle();
  }
  // Clicks a field, selects its content and types over it.
  async fill(selector, text) {
    await this.click(selector);
    await this.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (e.select) e.select(); })()`);
    if (text === '') await this.key('Backspace'); else await this.typeKeys(text);
  }
  // Sets a <select> the way a person choosing an option does.
  async choose(selector, value) {
    await this.eval(`(() => { const s = document.querySelector(${JSON.stringify(selector)}); s.focus(); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await this.settle();
  }
  async text(selector = 'body') { return this.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return e ? e.innerText : null; })()`); }
  async visibleText(selector = 'body') {
    const raw = await this.text(selector);
    return raw === null ? null : raw.split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  }
  async exists(selector) { return this.eval(`!!document.querySelector(${JSON.stringify(selector)})`); }
  async focused() { return this.eval(`(() => { const e = document.activeElement; return e ? (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.dataset && e.dataset.action ? '[data-action=' + e.dataset.action + ']' : '')) : null; })()`); }
  async resize(width, height) { await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 }); await this.settle(); }
  async media(type) { await this.send('Emulation.setEmulatedMedia', { media: type }); }
  async scheme(dark) { await this.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] }); }
  async screenshot(file) { const r = await this.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); return file; }
  async pdf() { return Buffer.from((await this.send('Page.printToPDF', {})).data, 'base64'); }
  async waitForPopup(timeout = 10000) {
    const start = Date.now(), seen = this.popups.length;
    while (this.popups.length === seen && Date.now() - start < timeout) await sleep(50);
    const popup = this.popups[this.popups.length - 1];
    if (!popup || this.popups.length === seen) throw new Error('No pop-up window opened');
    await sleep(300); await popup.settle();
    return popup;
  }
  async close() {
    await this.collectCoverage();
    for (const popup of this.popups) await popup.collectCoverage();
    try { await this.browser.send('Target.closeTarget', { targetId: this.targetId }); } catch { /* already closed */ }
    if (this.browserContextId) { try { await this.browser.send('Target.disposeBrowserContext', { browserContextId: this.browserContextId }); } catch { /* already disposed */ } }
    this.browser.sessions.delete(this.sessionId);
  }
}

module.exports = { Browser, FIXED_TIME, coverageKey };
