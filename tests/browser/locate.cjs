'use strict';
// Finding things as a person does, and waiting for what they wait for.
//
//   ui(page).role('button', 'Save')          a control by its role and accessible name, from the accessibility tree
//   ui(page).label('Email')                  a form control by its label
//   ui(page).text('Order register')          the smallest visible element showing that text
//   ui(page).role('dialog', 'Edit order').role('button', 'Save')     within another match
//   ui(page).role('row', undefined, { text: /^ORD-1043 / })           an unnamed element by the text it shows
//
// A name or text given as a string must match exactly (spaces collapsed); a RegExp is tested. Actions need exactly
// one match. Every action and check waits: it lets test time pass, timer by timer, up to `within` ms of test time
// (default 10 s), and up to 1.5 s of real time for page loads and pop-ups. Nothing reads classes, IDs or storage.
const { sleep } = require('./browser.cjs');

const FORM_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton', 'checkbox', 'radio', 'switch', 'slider', 'listbox', 'Date', 'DateTime', 'InputTime']);   // Chrome's own roles for date and time inputs
const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const matches = (want, got) => want instanceof RegExp ? want.test(norm(got)) : norm(want) === norm(got);
const show = want => want instanceof RegExp ? String(want) : JSON.stringify(want);
const prop = (node, name) => { const p = (node.properties || []).find(x => x.name === name); return p ? p.value.value : undefined; };

// Waits until check() reports ok, letting test time pass only while waiting.
async function until(page, what, check, { within = 10000, real = 1500 } = {}) {
  if (page.session.realTime) real = within;
  await page.front();
  const clock = page.session.clock, deadline = clock.now() + within, realEnd = Date.now() + real;
  let last;
  for (;;) {
    await clock.advance(0);
    last = await check();
    if (last.ok) return last;
    // Waiting on something real, such as an animation: real time passes, test time does not.
    if (last.real && Date.now() <= realEnd) { await sleep(15); continue; }
    const next = await clock.next();
    if (next !== null && next <= deadline) { await clock.advance(Math.max(0, next - clock.now())); continue; }
    if (Date.now() > realEnd) {
      if (clock.now() < deadline) await clock.advance(deadline - clock.now());
      last = await check();
      if (last.ok) return last;
      throw new Error(`${what}: ${last.detail || 'not so'} after ${within / 1000} s of test time`);
    }
    await sleep(15);
  }
}

class Locator {
  constructor(page, steps = []) { Object.assign(this, { page, steps }); }
  get index() { const last = this.steps[this.steps.length - 1]; return last && last.index !== undefined ? last.index : null; }
  role(role, name, options = {}) { return new Locator(this.page, [...this.steps, { kind: 'role', role, name, ...options }]); }
  label(label) { return new Locator(this.page, [...this.steps, { kind: 'label', name: label }]); }
  // `decorative` also finds text hidden from assistive technology, such as a ▸ a sighted person clicks.
  text(text, { decorative = false } = {}) { return new Locator(this.page, [...this.steps, { kind: 'text', text, decorative }]); }
  dialog(name) { return this.role('dialog', name); }
  // The index-th match (from 0) of the last step; later steps search within it.
  nth(index) { return new Locator(this.page, [...this.steps.slice(0, -1), { ...this.steps[this.steps.length - 1], index }]); }
  first() { return this.nth(0); }
  toString() {
    const one = s => (s.kind === 'role' ? `${s.role}${s.name !== undefined ? ' ' + show(s.name) : ''}${s.text !== undefined ? ' showing ' + show(s.text) : ''}` : s.kind === 'label' ? `field labelled ${show(s.name)}` : `text ${show(s.text)}`) + (s.index !== undefined ? ` [${s.index}]` : '');
    return this.steps.map(one).join(' › ');
  }

  // ---- resolution -------------------------------------------------------------------------------------------
  async root() { const { root } = await this.page.send('DOM.getDocument', { depth: 0 }); return root.backendNodeId; }
  async find(step, scope) {
    if (step.kind === 'text') return this.findText(step.text, scope, step.decorative);
    const query = { backendNodeId: scope };
    if (step.kind === 'role') query.role = step.role;
    if (typeof step.name === 'string') query.accessibleName = norm(step.name);
    const { nodes } = await this.page.send('Accessibility.queryAXTree', query);
    const found = nodes.filter(n => !n.ignored && n.backendDOMNodeId && (step.kind !== 'label' || FORM_ROLES.has(n.role.value)) &&
      (step.name === undefined || matches(step.name, n.name?.value)) && (step.hidden || !prop(n, 'hidden')))
      .map(n => ({ id: n.backendDOMNodeId, node: n }));
    if (step.text === undefined) return found;
    const kept = [];
    for (const f of found) if (matches(step.text, await this.call(f.id, 'function () { return this.innerText ?? this.textContent; }'))) kept.push(f);
    return kept;
  }
  async findText(text, scope, decorative = false) {
    const { object } = await this.page.send('DOM.resolveNode', { backendNodeId: scope });
    const { result } = await this.page.send('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: false, arguments: [{ value: text instanceof RegExp ? { source: text.source, flags: text.flags, decorative } : { exact: norm(text), decorative } }],
      functionDeclaration: `function (want) {
        const norm = s => s.replace(/\\s+/g, ' ').trim(), re = want.source !== undefined ? new RegExp(want.source, want.flags) : null;
        const hit = el => { const t = norm(el.innerText || ''); return re ? re.test(t) : t === want.exact; };
        const seen = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.closest(want.decorative ? '[inert]' : '[inert],[aria-hidden="true"]');
        const all = [...(this.nodeType === 9 ? this.body : this).querySelectorAll('*')].filter(el => seen(el) && hit(el));
        return all.filter(el => ![...el.children].some(child => all.includes(child)));
      }` });
    const { result: list } = await this.page.send('Runtime.getProperties', { objectId: result.objectId, ownProperties: true });
    const found = [];
    for (const p of list) if (/^\d+$/.test(p.name) && p.value?.objectId) found.push({ id: (await this.page.send('DOM.describeNode', { objectId: p.value.objectId })).node.backendNodeId });
    return found;
  }
  // All current matches of the whole chain. Each step before the last must match exactly once, or have an index.
  async all() {
    let scope = await this.root();
    for (const [i, step] of this.steps.entries()) {
      const found = await this.find(step, scope);
      if (i === this.steps.length - 1) return found;
      const chosen = step.index !== undefined ? found[step.index] : found.length === 1 ? found[0] : null;
      if (!chosen) return { scopeProblem: `${new Locator(this.page, this.steps.slice(0, i + 1))} matched ${found.length}` };
      scope = chosen.id;
    }
    return [{ id: scope }];
  }
  // What else is there, for a useful failure message.
  async nearby() {
    const step = this.steps[this.steps.length - 1];
    if (!step || step.kind !== 'role') return '';
    try {
      const scope = this.steps.length > 1 ? (await new Locator(this.page, this.steps.slice(0, -1)).one()).id : await this.root();
      const { nodes } = await this.page.send('Accessibility.queryAXTree', { backendNodeId: scope, role: step.role });
      const present = nodes.filter(n => !n.ignored), names = [...new Set(present.map(n => norm(n.name?.value)).filter(Boolean))].slice(0, 20);
      return names.length ? `; ${step.role} names present: ${names.map(n => JSON.stringify(n)).join(', ')}` : present.length ? `; ${present.length} ${step.role} present, none named` : `; no ${step.role} present`;
    } catch { return ''; }
  }
  async one() {
    const found = await this.all();
    if (found.scopeProblem) return { problem: found.scopeProblem };
    if (this.index !== null) return found[this.index] ? { id: found[this.index].id, node: found[this.index].node } : { problem: `${found.length} matched, no [${this.index}]` };
    if (found.length === 1) return found[0];
    return { problem: found.length ? `${found.length} matched` : 'nothing matched' };
  }
  async node(id) {
    const { nodes } = await this.page.send('Accessibility.getPartialAXTree', { backendNodeId: id, fetchRelatives: false });
    return nodes.find(n => n.backendDOMNodeId === id) || nodes[0];
  }
  async call(id, functionDeclaration, args = []) {
    const { object } = await this.page.send('DOM.resolveNode', { backendNodeId: id });
    const { result, exceptionDetails } = await this.page.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration, arguments: args.map(value => ({ value })), returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
  // Waits for exactly one match that a pointer can reach: on screen, not covered, not moving, and enabled.
  async reachable(within) {
    return until(this.page, `${this}`, async () => {
      const found = await this.one();
      if (!found.id) return { ok: false, detail: found.problem + await this.nearby() };
      const node = found.node || await this.node(found.id);
      if (node && prop(node, 'disabled')) return { ok: false, detail: 'it is disabled' };
      const at = await this.call(found.id, `function () {
        const moving = document.getAnimations().some(an => an.playState === 'running' && an.effect && an.effect.target && an.effect.target.contains(this) && an.effect.getComputedTiming().iterations !== Infinity);
        if (moving) return { problem: 'it is still moving', real: true };
        this.scrollIntoView({ block: 'center', inline: 'center' });
        const r = this.getBoundingClientRect();
        if (!r.width || !r.height) return { problem: 'it has no size on screen' };
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const root = this.getRootNode(), outer = document.elementFromPoint(x, y);
        const hit = root.host && outer === root.host ? root.elementFromPoint(x, y) : outer;
        const label = hit && hit.closest('label');
        if (!hit || !(hit === this || this.contains(hit) || (label && label.control === this)))
          return { problem: 'it is covered by ' + (hit ? (hit.getAttribute('aria-label') || hit.innerText || hit.tagName).toString().replace(/\\s+/g, ' ').slice(0, 60) : 'nothing') };
        return { x, y, key: [r.left, r.top, r.width, r.height].join() };
      }`);
      if (at.problem) return { ok: false, detail: at.problem, real: !!at.real };
      await sleep(16);
      const again = await this.call(found.id, 'function () { const r = this.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].join(); }');
      if (again !== at.key) return { ok: false, detail: 'it is still moving', real: true };
      return { ok: true, id: found.id, node, x: at.x, y: at.y };
    }, { within });
  }

  // ---- actions ----------------------------------------------------------------------------------------------
  async after() { await this.page.session.clock.advance(0); }
  async click({ within, clickCount = 1, modifiers = 0 } = {}) {
    const at = await this.reachable(within);
    await this.page.mouseClick(at.x, at.y, { clickCount, modifiers });
    await this.after();
  }
  dblclick(options) { return this.click({ ...options, clickCount: 2 }); }
  async focus(options) {
    const at = await this.reachable(options?.within);
    await this.call(at.id, 'function () { this.focus(); }');
    return at;
  }
  async press(chord, options) { await this.focus(options); await this.page.press(chord); await this.after(); }
  async type(text, options) { await this.focus(options); await this.page.type(text); await this.after(); }
  // Replaces a field's text, as a person selects all and types over it.
  async fill(text, options) {
    const at = await this.reachable(options?.within);
    await this.page.mouseClick(at.x, at.y);
    const segmented = await this.call(at.id, 'function () { return ["date", "datetime-local", "time", "month", "week"].includes(this.type); }');
    if (!segmented) { await this.page.press('Control+a'); await this.page.press('Backspace'); }
    if (text) await this.page.type(String(text));
    await this.after();
  }
  // Picks an option of a select by its text, with the keyboard, as a person does without opening the list.
  async choose(option, options) {
    const at = await this.focus(options);
    const want = await this.call(at.id, `function (want) {
      const opts = [...this.options].map(o => o.text.replace(/\\s+/g, ' ').trim());
      return { index: opts.findIndex(t => t === want), current: this.selectedIndex, opts };
    }`, [norm(option)]);
    if (want.index < 0) throw new Error(`${this}: no option ${show(option)}; options are ${want.opts.map(o => JSON.stringify(o)).join(', ')}`);
    const key = want.index > want.current ? 'ArrowDown' : 'ArrowUp';
    for (let i = 0; i < Math.abs(want.index - want.current); i++) await this.page.press(key);
    await this.after();
  }
  // Drags the element by (dx, dy) with the pointer.
  async drag(dx, dy, options) {
    const at = await this.reachable(options?.within);
    await this.page.mouseDrag(at.x, at.y, dx, dy);
    await this.after();
  }
  // Presses the control, and picks the files in the file chooser it opens.
  async upload(files, options) {
    await this.page.send('Page.setInterceptFileChooserDialog', { enabled: true });
    try {
      const opened = this.page.waitForEvent('Page.fileChooserOpened');
      await this.click(options);
      const { backendNodeId } = await opened;
      await this.page.send('DOM.setFileInputFiles', { files: [].concat(files), backendNodeId });
    } finally { await this.page.send('Page.setInterceptFileChooserDialog', { enabled: false }); }
    await this.after();
  }
  async check(options) { if (!(await this.state()).checked) await this.click(options); }
  async uncheck(options) { if ((await this.state()).checked) await this.click(options); }

  // ---- reading ----------------------------------------------------------------------------------------------
  async resolved(within) {
    return until(this.page, `${this}`, async () => { const f = await this.one(); return f.id ? { ok: true, ...f } : { ok: false, detail: f.problem + await this.nearby() }; }, { within });
  }
  async readText(within) { const f = await this.resolved(within); return norm(await this.call(f.id, 'function () { return this.innerText ?? this.textContent; }')); }
  async readValue(within) { const f = await this.resolved(within); return this.call(f.id, 'function () { return "value" in this ? this.value : this.textContent; }'); }
  async state(within) {
    const f = await this.resolved(within), n = f.node || await this.node(f.id), checked = prop(n, 'checked');
    return { name: norm(n.name?.value), role: n.role?.value, enabled: !prop(n, 'disabled'), checked: checked === true || checked === 'true', mixed: checked === 'mixed',
      expanded: prop(n, 'expanded'), selected: prop(n, 'selected'), focused: !!prop(n, 'focused'), invalid: prop(n, 'invalid'), required: !!prop(n, 'required'), readonly: !!prop(n, 'readonly'),
      description: norm(n.description?.value), value: n.value?.value };
  }
  // The texts of a select's options, as the person sees them listed.
  async options(within) { const f = await this.resolved(within); return this.call(f.id, 'function () { return [...this.options].map(o => o.text.replace(/\\s+/g, " ").trim()); }'); }
  async count() { const f = await this.all(); return f.scopeProblem ? 0 : f.length; }

  // ---- checks that wait -------------------------------------------------------------------------------------
  // Waits for the element to show text: a string is contained, a RegExp is tested.
  async shows(text, { within } = {}) {
    await until(this.page, `${this} shows ${show(text)}`, async () => {
      const f = await this.one();
      if (!f.id) return { ok: false, detail: f.problem + await this.nearby() };
      const got = norm(await this.call(f.id, 'function () { return this.innerText ?? this.textContent; }'));
      return { ok: text instanceof RegExp ? text.test(got) : got.includes(norm(text)), detail: `it shows ${JSON.stringify(got.slice(0, 300))}` };
    }, { within });
  }
  async hasValue(value, { within } = {}) {
    await until(this.page, `${this} has value ${show(value)}`, async () => {
      const f = await this.one();
      if (!f.id) return { ok: false, detail: f.problem };
      const got = await this.call(f.id, 'function () { return "value" in this ? this.value : this.textContent; }');
      return { ok: matches(value, got), detail: `its value is ${JSON.stringify(got)}` };
    }, { within });
  }
  // Waits for a state: visible, gone, enabled, disabled, checked, unchecked, pressed, unpressed, expanded, collapsed,
  // focused, selected, invalid, in-view (rendered and unobstructed without scrolling),
  // or focus-within (the keyboard focus is on the element or anything inside it).
  async is(stateName, { within } = {}) {
    await until(this.page, `${this} is ${stateName}`, async () => {
      if (stateName === 'gone') { const n = await this.count(); return { ok: n === 0, detail: `${n} still present` }; }
      const f = await this.one();
      if (!f.id) return { ok: false, detail: f.problem + await this.nearby() };
      if (stateName === 'visible') return { ok: true };
      if (stateName === 'in-view') return this.call(f.id, `function () {
        if (!this.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
          return { ok: false, detail: 'hidden or transparent' };
        const r = this.getBoundingClientRect();
        if (!r.width || !r.height || r.left < 0 || r.top < 0 ||
            r.right > document.documentElement.clientWidth || r.bottom > document.documentElement.clientHeight)
          return { ok: false, detail: 'empty or outside the viewport: ' + JSON.stringify(r) };
        // Sample the middle and each edge, avoiding rounded corners.
        for (const [u,v] of [[.5,.5],[.05,.5],[.95,.5],[.5,.05],[.5,.95]]) {
          const hit = document.elementFromPoint(r.left + r.width*u, r.top + r.height*v);
          if (!this.contains(hit)) return { ok: false, detail: 'clipped or covered by ' + (hit?.tagName || 'viewport') };
        }
        return { ok: true };
      }`);
      if (stateName === 'focus-within') return { ok: await this.call(f.id, 'function () { return this.contains(document.activeElement) && document.hasFocus(); }'), detail: 'the focus is outside it' };
      const n = await this.node(f.id), checked = prop(n, 'checked');
      const value = { enabled: !prop(n, 'disabled'), disabled: !!prop(n, 'disabled'), checked: checked === true || checked === 'true', unchecked: !(checked === true || checked === 'true'),
        pressed: prop(n, 'pressed') === true || prop(n, 'pressed') === 'true', unpressed: prop(n, 'pressed') === false || prop(n, 'pressed') === 'false',
        expanded: prop(n, 'expanded') === true, collapsed: prop(n, 'expanded') === false, focused: !!prop(n, 'focused'), selected: !!prop(n, 'selected'),
        invalid: !!prop(n, 'invalid') && prop(n, 'invalid') !== 'false' }[stateName];
      if (value === undefined) throw new Error('Unknown state ' + stateName);
      return { ok: value, detail: `it is not ${stateName}` };
    }, { within });
  }
  async hasCount(expected, { within } = {}) {
    await until(this.page, `${this} count is ${expected}`, async () => { const n = await this.count(); return { ok: n === expected, detail: `there are ${n}` }; }, { within });
  }
}

const ui = page => new Locator(page);
module.exports = { ui, until, Locator };
