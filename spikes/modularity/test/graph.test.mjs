import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,dirname } from 'node:path';
import { check,checkStatic } from '../checks/graph.mjs';

test('HTML and style assets cannot smuggle a second entry point',()=>{
  const dir=mkdtempSync(join(tmpdir(),'annper-static-'));
  try {
    writeFileSync(join(dir,'index.html'),'<script type="module" src="/entry/main.js"></script><script>start()</script>');
    assert.throws(()=>checkStatic(dir),/untracked script/);
    writeFileSync(join(dir,'index.html'),'<script type="module" src="/entry/main.js"></script>');
    writeFileSync(join(dir,'theme.css'),'@import "alternate.css";');
    assert.throws(()=>checkStatic(dir),/untracked style/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

for (const [label,files,reason] of [
  ['store via barrel',{'views/page.js':"import '../controls/b.js'",'controls/b.js':"export * from '../state/store.js'",'state/store.js':'export const x=1'},/controls -> state/],
  ['dynamic edge',{'views/page.js':"import('../controller/save.js')",'controller/save.js':''},/views -> controller/],
  ['computed import',{'views/page.js':'import(path)'},/computed dependency/],
  ['fixture',{'views/page.js':'ANNPER_STUDIO_METADATA'},/demo in artifact/],
  ['transport',{'controls/button.js':'fetch(url)'},/ambient effect fetch/],
  ['storage',{'views/view.js':'localStorage.clear()'},/ambient effect localStorage/],
  ['DOM',{'controller/query.js':'document.title = "x"'},/DOM document/],
  ['output contamination',{'entry/app.js':'import "./demo.js"','entry/demo.js':''},/demo in artifact/],
  ['orphan asset',{'entry/app.js':'','entry/demo-actions.js':''},/demo in artifact/],
]) test(label, () => {
  const dir=mkdtempSync(join(tmpdir(),'annper-graph-'));
  try {
    for (const [file,source] of Object.entries(files)) {
      const path=join(dir,file);
      mkdirSync(dirname(path),{recursive:true});
      writeFileSync(path,source);
    }
    assert.throws(()=>check(dir),reason);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
