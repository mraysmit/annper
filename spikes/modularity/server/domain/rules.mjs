import { createHash, randomUUID } from 'node:crypto';

export const id = randomUUID;
export class Refusal extends Error {
  constructor(code, field) { super(code); this.code = code; this.field = field; }
}
export function requireThat(ok, code = 'refused', field) {
  if (!ok) throw new Refusal(code, field);
}
export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const token = value => typeof value === 'string' && /^[a-zA-Z0-9_.-]{1,100}$/.test(value)
  && !Object.hasOwn(Object.prototype,value);
export const key = (...parts) => JSON.stringify(parts);
export const canonical = value => JSON.stringify(value, (_,v) => record(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
export const digest = value => createHash('sha256').update(canonical(value)).digest('hex');
export const clone = value => JSON.parse(JSON.stringify(value));

export function decimal(raw) {
  const match = /^(-?)(0|[1-9]\d{0,29})(?:\.(\d{1,8}))?$/.exec(String(raw));
  requireThat(match && (typeof raw === 'string' || Number.isSafeInteger(raw)), 'decimal');
  const fraction = (match[3] || '').replace(/0+$/, '');
  return (match[1] && (match[2] !== '0' || fraction) ? '-' : '') + match[2] + (fraction ? '.' + fraction : '');
}
export function units(raw) {
  const text = decimal(raw), [whole,part=''] = text.replace('-','').split('.');
  return BigInt(whole + part.padEnd(8,'0')) * (text.startsWith('-') ? -1n : 1n);
}

export function parse(field, raw) {
  const check = (ok,reason) => requireThat(ok, reason, field.id);
  if (raw === undefined || raw === null || raw === '') {
    check(!field.required, 'required');
    return raw;
  }
  switch (field.type) {
    case 'flag': check(typeof raw === 'boolean','boolean'); return raw;
    case 'integer':
      check((typeof raw==='string'||typeof raw==='number') && /^\d+$/.test(String(raw)) && Number.isSafeInteger(Number(raw)), 'integer');
      if(field.min!=null)check(Number(raw)>=field.min,'minimum');
      if(field.max!=null)check(Number(raw)<=field.max,'maximum');
      return Number(raw);
    case 'decimal': {
      let value;
      try { value = decimal(raw); } catch { throw new Refusal('decimal',field.id); }
      if (field.min != null) check(units(value) >= units(field.min),'minimum');
      if (field.max != null) check(units(value) <= units(field.max),'maximum');
      return value;
    }
    case 'date':
      check(typeof raw === 'string' && /^\d{4}-\d\d-\d\d$/.test(raw) && Number.isFinite(Date.parse(raw))
        && new Date(raw).toISOString().slice(0,10) === raw,'date'); return raw;
    case 'instant':
      check(typeof raw === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(raw)
        && Number.isFinite(Date.parse(raw)) && new Date(raw).toISOString().slice(0,19) === raw.slice(0,19),'instant');
      return new Date(raw).toISOString();
    default:
      check(typeof raw === 'string' && raw.length <= (field.maxLength ?? 1000), 'length');
      if (field.required) check(raw.trim(),'required');
      if (field.email) check(/^\S+@\S+\.\S+$/.test(raw),'email');
      if (field.options) check(field.options.some(o=>o.key === raw),'option');
      return raw;
  }
}

export function policy(bundle, subject, screenId) {
  const user = bundle.users.find(u=>u.subject === subject && u.active);
  requireThat(user);
  const roles = bundle.roles.filter(r=>r.active && user.roles.includes(r.id));
  requireThat(roles.length);
  const screen = bundle.screens.find(s=>s.id === screenId);
  requireThat(screen);
  const fields = screen.fields.filter(f=>!roles.some(r=>r.hidden.includes(screen.id+'.'+f.id)));
  const allowed = command => screen.commands.includes(command) && roles.some(r=>r.permissions[screen.id]?.includes(command));
  requireThat(allowed(screen.kind === 'action' ? 'execute' : 'read'));
  requireThat(!screen.scoped || user.region);
  return { user, screen, fields, allowed, visible: row => !!row && !row.deletedAt && (!screen.scoped || row.region === user.region) };
}

export function compile(candidate, template) {
  const issues = [];
  const issue = (path,reason) => issues.push({path,reason});
  // The provider catalogue fixes all bindings and supported controls. Only
  // declared presentation strings and assignments may vary in this spike.
  function compare(value, base, path) {
    if (Array.isArray(base)) {
      if (!Array.isArray(value) || value.length !== base.length) return issue(path,'collection');
      return base.forEach((v,i)=>compare(value[i],v,path+'.'+i));
    }
    if (record(base)) {
      if (!record(value)) return issue(path,'shape');
      for (const k of Object.keys(value)) if (!Object.hasOwn(base,k)) issue(path+'.'+k,'unknown');
      for (const [k,v] of Object.entries(base)) {
        const at=path+'.'+k;
        if (['title','label'].includes(k)) {
          if (typeof value[k] !== 'string' || !value[k].trim() || value[k].length>160) issue(at,'caption');
        } else if (path.startsWith('app.users.') && k === 'roles') {
          const roles = value[k];
          if (!Array.isArray(roles) || new Set(roles).size !== roles.length ||
            !roles.every(r=>template.roles.some(role=>role.id===r))) issue(at,'role');
        } else if (path.startsWith('app.users.') && k === 'active') {
          if (typeof value[k] !== 'boolean') issue(at,'boolean');
        } else compare(value[k],v,at);
      }
    } else if (value !== base) issue(path,'unsupported or foreign binding');
  }
  compare(candidate,template,'app');
  return { issues, digest: issues.length ? null : digest(candidate) };
}
