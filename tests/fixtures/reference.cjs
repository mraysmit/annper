// Compatibility layer for the remaining inline reference implementations.
// Each factory returns fresh application data and callable functions. Only old
// assertions use run() to evaluate expressions against the original bindings.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..', '..');
const runtime = fs.readFileSync(path.join(root, 'prototype/annper-web-mockup.html'), 'utf8');
const admin = fs.readFileSync(path.join(root, 'prototype/annper-admin-mockup.html'), 'utf8');
// Each prototype loads its configuration from prototype/config/<file>.js: one assignment of a pure JSON value to a
// global, so the file stays plain configuration and can later be fetched as JSON unchanged.
const configFiles = {
  'mock-datasources': ['workspace-sample.js', 'ANNPER_WORKSPACE_SAMPLE'],
  'admin-metadata': ['studio-metadata.js', 'ANNPER_STUDIO_METADATA'],
  'admin-fixtures': ['studio-fixtures.js', 'ANNPER_STUDIO_FIXTURES'],
};
function json(html, id) {
  const [file, global] = configFiles[id];
  assert.ok(html.includes('<script src="config/' + file + '"></script>'), 'the page loads config/' + file);
  const text = fs.readFileSync(path.join(root, 'prototype/config', file), 'utf8');
  const match = text.match(new RegExp('^window\\.' + global + ' = ([\\s\\S]*);\\r?\\n?$'));
  assert.ok(match, 'config/' + file + ' is one assignment to window.' + global);
  return JSON.parse(match[1]);
}
function implementation(html, name) {
  const lines = html.split('\n');
  const start = lines.findIndex(line => new RegExp('^    (?:async )?function ' + name + '\\(').test(line));
  assert.ok(start >= 0, name + ' implementation exists');
  // Functions use a four-space declaration and either a one-line body or a
  // four-space closing brace; nested function bodies are further indented.
  if (lines[start].trimEnd().endsWith('}')) return lines[start];
  let end = start + 1;
  while (end < lines.length && !/^    }\s*$/.test(lines[end])) end++;
  assert.ok(end < lines.length, name + ' closes');
  return lines.slice(start, end + 1).join('\n');
}
const fixtures = json(admin, 'admin-fixtures');
const initial = json(admin, 'admin-metadata');
const { validate } = require('../../prototype/workspace-validation.js');
const rt = json(runtime, 'mock-datasources');

function between(html, first, last) {
  const start = html.indexOf(first), end = html.indexOf(last, start);
  assert.ok(start >= 0 && end > start, 'Missing reference boundary ' + first + ' … ' + last);
  return html.slice(start, end);
}

const bootstrapSource = between(admin, '    const configKeys=', '    const titles=');
let studioScript;
function compileStudio() {
  // Every top-level Studio function is extracted, except the six the fixture replaces with protocol stubs.
  const stubbed = ['toast','status','render','updateChrome','closeModal','showModal'];
  const names = admin.split('\n').map(line => /^    (?:async )?function (\w+)\(/.exec(line)?.[1]).filter(name => name && !stubbed.includes(name));
  return new vm.Script(`const initial=${JSON.stringify(initial)},model={},fixtures=${JSON.stringify(fixtures)};
    const state={module:'overview',appId:'ops',selectedScreen:'orders',selectedField:'amount',selectedCommand:'New',selectedDataClass:'orders',
      selectedConnection:'ops-db',selectedList:'order-status',selectedReport:'order-export',selectedRole:'operations-editor',navSelection:null,
      inspectorTab:'properties',detailTab:'definition',securityTab:'permissions',systemTab:'settings',actor:'Jordan Lee',viewVersion:null,
      validated:false,validation:null,compiling:false,approvals:{},acceptedWarnings:{},schedule:null,history:[],future:[],dirty:0,
      publicationNote:'',previewRole:'',compareBase:'',compareOther:'',inspectorVisible:true,publicationRevision:7,focusPath:''};
    ${admin.split('\n').find(line=>line.startsWith('    const esc='))}
    const host={innerHTML:''};
    const app=()=>model.applications.find(a=>a.id===state.appId);
    const dc=()=>model.dataClasses.find(d=>d.id===state.selectedDataClass);
    const list=()=>model.valueLists.find(v=>v.id===state.selectedList);
    const dcFor=s=>model.dataClasses.find(d=>d.id===s.dataClassId);
    const screen=()=>model.screens.find(s=>s.id===state.selectedScreen);
    ${names.map(name => implementation(admin, name)).join('\n')}
    ${bootstrapSource}
    ;({state, model, releaseCount: () => releases.length, ${names.join(', ')}})`, { filename: 'studio-reference.js' });
}

function studio() {
  const controls = { confirmPublish: { checked: true }, rollbackConfirm: { checked: true }, rollbackReason: { value: 'Export regression in the failed version' },
    retireConfirm: { checked: true }, retireReason: { value: 'Retention period expired' }, sideNav: { innerHTML: '' } };
  const messages = [], dialogs = [];
  const context = vm.createContext({
    structuredClone, Intl, Date, Object, Number, Set, JSON,
    document: { getElementById: id => controls[id] },
    toast: (...args) => messages.push(args), status: () => {},
    render: () => {}, updateChrome: () => {}, closeModal: () => {},
    showModal: (title, body, buttons) => dialogs.push({ title, body, buttons }),
  });
  // Compile once, execute separately so no application or grant state leaks.
  studioScript ??= compileStudio();
  const actions = studioScript.runInContext(context);
  return { ...actions, messages, dialogs, run: code => vm.runInContext(code, context) };
}

function validCandidate(s) {
  s.state.validated = true;
  s.state.validation = { serialized: s.canonical(s.configuration()), digest: s.digest() };
  s.state.acceptedWarnings = Object.fromEntries(s.validationIssues()
    .filter(issue => issue.severity === 'warning' && s.warningRule(issue.code))
    .map(issue => [issue.code, true]));
}

function workspace(names, { setup = '', globals = {}, expose = [] } = {}) {
  const context = vm.createContext({ structuredClone, Date, Error, setTimeout, URLSearchParams, ...globals });
  const run = code => vm.runInContext(code, context, { filename: 'workspace-reference.js' });
  const api = run(`const source = ${JSON.stringify(rt)}, session = source.session;
    const metadata = source.screenDefinitions, db = structuredClone(source.dataSources);
    ${setup}
    ${names.map(name => implementation(runtime, name)).join('\n')}
    ;({ source, metadata, db, ${[...names, ...expose].join(', ')} })`);
  return { ...api, run };
}

function access() {
  return workspace(['applicationAccess', 'permissionsFor', 'canOpen', 'may', 'currentRecord', 'commandState'], {
    globals: { state: { view: 'workspace', detached: {}, connection: 'online', support: false } },
  });
}

function navigation() {
  const tabs = ['orders:ops', 'orders:ops:2'].map(key => ({ key, screenId: 'orders' }));
  return workspace(['parseRoute', 'routeHash', 'parseRouteKey', 'screenState'], {
    globals: { state: { tabs, activeTab: tabs[1].key, screens: {} } },
  });
}

function form() {
  return workspace(['collectForm', 'isEmpty', 'sameValue']);
}

function workbook() {
  return workspace(['safeCellText', 'xmlText', 'workbookXml']);
}

function messages() {
  const calls = [];
  const fixture = workspace(['deliverMessage'], {
    setup: `const state={signedOut:false,seenMessages:new Set(),messages:[],tabs:[{key:'orders:ops',screenId:'orders'},{key:'customers:ops',screenId:'customers'}],screens:{'orders:ops':{dirty:false},'customers:ops':{dirty:true}},pollingSeconds:10};
      const telemetry=[];const nextId=p=>p+'-1';const paintMessages=()=>{},announce=()=>{},refreshChrome=()=>{};
      const messageBox=o=>calls.push('box:'+o.modeless),endSession=r=>calls.push('end:'+r),refreshScreen=(k,o)=>calls.push('refresh:'+k+':'+o.auto);`,
    expose: ['state'], globals: { calls },
  });
  return { ...fixture, calls };
}

const noop = () => {};
function inventory(change) {
  const messages = [];
  const fixture = workspace(['screenState', 'clearRetryStatus', 'discardDraft', 'saveStock',
    'tabByKey', 'editableDetailField', 'captureStock', 'saveDetail', 'applyOutcome'], {
    setup: `const state={screens:{},tabs:[{key:'inventory:ops',screenId:'inventory'}],activeTab:'inventory:ops'};`,
    expose: ['state'],
    globals: {
      validate, renderAll: noop, renderTabs: noop, toast: (...args) => messages.push(args),
      api: { change }, hostEl: { querySelectorAll: () => [] }, renderScreen: noop, setStatus: noop,
    },
  });
  return { ...fixture, messages };
}

function grid(query) {
  const gridType = between(runtime, '    const gridType = {', '\n    };') + '\n    };';
  const fixture = workspace(['tabByKey', 'screenState', 'loadScreen'], {
    setup: `${gridType}
      const screenTypes = { [metadata.orders.type]: gridType };
      const state = { activeTab:'orders:1', tabs:[{key:'orders:1',screenId:'orders'}], screens:{} };`,
    globals: {
      api: { query }, tabsEl: {}, keepFocus: (el, render) => render(), refreshChrome: noop,
      renderTabs: noop, renderScreen: noop, pruneSelection: noop, syncRoute: noop,
    },
    expose: ['state'],
  });
  const screen = fixture.screenState(fixture.state.activeTab);
  screen.life = 'ready';
  screen.viewReady = true;
  return { screen, refresh: () => fixture.loadScreen(fixture.state.activeTab, { refresh: true }) };
}

function preferences(prefs, savePreference) {
  return workspace(['savePreference'], { globals: { prefs, api: { savePreference }, toast: noop } });
}

function service(wait = () => Promise.resolve()) {
  const api = between(runtime, '    const api = {', '    const iconMap =');
  return workspace(['permissionsFor', 'rowScopeFor'], {
    setup: `const state={sessionEpoch:0,signedOut:false};\n${api}\napi.wait = wait;`,
    globals: { wait, validate },
    expose: ['api', 'state', 'sim'],
  });
}

module.exports = {
  studio, validCandidate, access, navigation, form, workbook, messages, inventory, grid, preferences, service,
  // Only the original structural and configuration assertions need these inputs.
  legacy: { runtime, admin, configFiles, json, fixtures, initial, rt, bootstrapSource },
};
