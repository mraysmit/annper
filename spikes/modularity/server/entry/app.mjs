import { readFileSync, readdirSync } from 'node:fs';
import { connect } from '../store/sqlite.mjs';
import { host } from '../api/http.mjs';
import { tick } from '../worker/jobs.mjs';

export function assets() {
  const files=new Map();
  function add(path,url,type) { files.set(path,{data:readFileSync(url),type:type+'; charset=utf-8'}); }
  const base=new URL('../../',import.meta.url);
  for(const path of readdirSync(new URL('build/',base),{recursive:true})) {
    const name=path.replaceAll('\\','/');
    if(name.endsWith('.js')) add('/'+name,new URL('build/'+name,base),'text/javascript');
  }
  add('/',new URL('static/index.html',base),'text/html');
  for(const name of ['tokens','controls','theme','print']) add('/'+name+'.css',new URL('static/'+name+'.css',base),'text/css');
  return files;
}
export function application({file,catalogue,clock=Date.now}) {
  const db=connect(file);
  const context=()=>({db,catalogue,now:clock()});
  return {db,context,serve:options=>host({context,assets:assets(),...options}),work:()=>tick(context())};
}
