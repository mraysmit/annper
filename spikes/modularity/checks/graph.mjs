import ts from 'typescript';
import { readdirSync, readFileSync, lstatSync } from 'node:fs';
import { resolve, relative, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const client = {
  contracts: [], controls: ['contracts'], views: ['controls','contracts'],
  presenter: ['contracts','state'], state: ['contracts'], ports: ['state'],
  controller: ['state','ports','contracts'], adapters: ['ports','state'],
  entry: ['views','controller','presenter','adapters','contracts','ports','state']
};
const server = {
  domain: [], services: ['domain'], store: [], api: ['services','domain'],
  worker: ['services'], entry: ['api','worker','services','store','domain']
};
const builtin = { store: ['node:sqlite'], domain: ['node:crypto'], api: ['node:http','node:crypto'],
  entry: ['node:fs','node:path','node:url','node:crypto'] };
const demo = /(?:ANNPER_(?:WORKSPACE_SAMPLE|STUDIO_METADATA|STUDIO_FIXTURES)|prototype\/|\b(?:demo|fixtures?|scenario|mockup)(?:[-/.]|\b)|protoAutoplay|simulateNext)/i;
const dom = new Set('document window navigator HTMLElement Element ResizeObserver MutationObserver HTMLInputElement DOMParser location history localStorage sessionStorage indexedDB'.split(' '));
const effects = new Set(('fetch XMLHttpRequest sendBeacon WebSocket EventSource localStorage sessionStorage indexedDB caches cookie open location history navigator ' +
  'setInterval setTimeout requestAnimationFrame globalThis window self parent top postMessage Worker serviceWorker process').split(' '));

export function check(root, kind = 'client') {
  const rules = kind === 'server' ? server : client;
  const files = new Map();
  function visit(dir) {
    for (const name of readdirSync(dir)) {
      const path = resolve(dir,name), stat = lstatSync(path);
      if (stat.isSymbolicLink()) throw Error('link outside graph: ' + path);
      if (stat.isDirectory()) { visit(path); continue; }
      const id = relative(root,path).split(sep).join('/');
      const source = readFileSync(path,'utf8');
      if (demo.test(id) || demo.test(source)) throw Error('demo in artifact: ' + id);
      const layer = id.split('/')[0];
      if (!Object.hasOwn(rules,layer) || !/\.(?:ts|m?js)$/.test(name)) throw Error('unknown module: ' + id);
      files.set(path, {id, layer, source});
    }
  }
  visit(resolve(root));
  for (const [path,{id,layer,source}] of files) {
    const ast = ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true);
    const fail = reason => { throw Error(id + ': ' + reason); };
    if (ast.parseDiagnostics.length) fail('invalid syntax');
    function edge(spec) {
      if (!spec || !ts.isStringLiteralLike(spec)) fail('computed dependency');
      const name = spec.text;
      if (kind === 'server' && builtin[layer]?.includes(name)) return;
      if (!name.startsWith('.') || /[?#\\]/.test(name)) fail('external dependency ' + name);
      const dest = resolve(dirname(path),name);
      const mod = files.get(dest) ?? files.get(dest.replace(/\.js$/,'.ts'));
      if (!mod) fail('missing or outside graph ' + name);
      if (mod.layer !== layer && !rules[layer].includes(mod.layer)) fail('forbidden edge ' + layer + ' -> ' + mod.layer);
    }
    function walk(n) {
      if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) && n.moduleSpecifier) edge(n.moduleSpecifier);
      if (ts.isImportTypeNode(n)) edge(n.argument.literal);
      if (ts.isImportEqualsDeclaration(n)) fail('require');
      if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) edge(n.arguments[0]);
      if (ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression))
        checkName(n.argumentExpression.text);
      if (ts.isIdentifier(n)) {
        const property = ts.isPropertyAccessExpression(n.parent) && n.parent.name === n;
        if (!(property && ['parent','top','self','open'].includes(n.text))) checkName(n.text);
      }
      ts.forEachChild(n,walk);
    }
    function checkName(name) {
      if (['require','eval','Function'].includes(name)) fail('untracked code ' + name);
      if (!['controls','views','adapters','entry'].includes(layer) && dom.has(name)) fail('DOM ' + name);
      if (kind !== 'server' && !['adapters','entry'].includes(layer) && effects.has(name)) fail('ambient effect ' + name);
      if (['controls','views'].includes(layer) && ['innerHTML','outerHTML','insertAdjacentHTML','defaultView'].includes(name)) fail('unsafe DOM ' + name);
    }
    walk(ast);
  }
  if (!files.size) throw Error('empty graph');
  return files.size;
}

export function checkStatic(root) {
  const names=readdirSync(root);
  for(const name of names){
    const path=resolve(root,name);
    if(!['index.html','theme.css','tokens.css','controls.css','print.css'].includes(name)||!lstatSync(path).isFile())
      throw Error('unregistered asset '+name);
    const text=readFileSync(path,'utf8');
    if(demo.test(text))throw Error('demo in artifact: '+name);
    if(name==='index.html'){
      const scripts=text.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi)??[];
      if(scripts.length!==1||scripts[0]!=='<script type="module" src="/entry/main.js"></script>'||
        /\son[a-z]+\s*=|javascript:|<iframe|<object/i.test(text))throw Error('untracked script');
    }else if(/@import|url\s*\(/i.test(text))throw Error('untracked style dependency');
  }
  return names.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [dir,kind] of [['client','client'],['server','server'],['build','client']])
    console.log(dir, check(dir,kind), 'modules checked');
  console.log('static',checkStatic('static'),'assets checked');
}
