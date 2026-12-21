import { digest, policy, requireThat, units, key, parse } from '../domain/rules.mjs';

export const collection = (app,screen) => key('business',app,screen);
export function authorize(ctx,cmd,permission) {
  const {db,app,subject}=ctx;
  const active=db.get('active',app);
  requireThat(active,'withdrawn');
  const release=db.get('releases',active.id);
  requireThat(release && !release.withdrawn && release.app===app,'withdrawn');
  const access=policy(release.data,subject,cmd.screen);
  if(permission) requireThat(access.allowed(permission));
  if(cmd.version) requireThat(cmd.version===active.id,'withdrawn');
  return {...access,version:release.id,group:collection(app,cmd.screen)};
}
export function options(ctx,access,field) {
  if(!field.lookup) return field.options;
  if(field.lookup==='customers') {
    const permission=authorize(ctx,{screen:'customers'},'read');
    requireThat(permission.fields.some(f=>f.id==='name'));
    return ctx.db.all(permission.group).filter(row=>permission.visible(row)&&row.active!==false)
      .map(row=>({key:row.id,label:row.name}));
  }
  return ctx.db.all(collection(ctx.app,field.lookup)).filter(r=>!r.deletedAt && r.active!==false)
    .map(r=>({key:r.id,label:r.name}));
}
export function query(ctx,cmd,output=false) {
  const access=authorize(ctx,cmd);
  const {db}=ctx, {fields,screen,allowed,visible,group,version}=access;
  const fieldMap=new Map(fields.map(f=>[f.id,f]));
  if(cmd.type==='lookup') {
    const field=fieldMap.get(cmd.field);
    requireThat(field);
    return {options:options(ctx,access,field)??[]};
  }
  const criteria=Object.entries(cmd.criteria??{});
  if(cmd.fromDate) {
    requireThat(fieldMap.get('orderDate')?.type==='date','criterion');
    parse(fieldMap.get('orderDate'),cmd.fromDate);
  }
  if(cmd.hideCancelled)requireThat(fieldMap.has('status')&&cmd.hideCancelled===true,'criterion');
  for(const [k,v] of criteria) requireThat(fieldMap.has(k) && typeof v==='string','criterion');
  const sort=cmd.sort && fieldMap.get(cmd.sort);
  const groupBy=cmd.groupBy && fieldMap.get(cmd.groupBy);
  requireThat((!cmd.sort || sort) && (!cmd.groupBy || groupBy),'criterion');
  const offset=cmd.offset??0, count=cmd.count??50;
  requireThat(Number.isSafeInteger(offset)&&offset>=0&&Number.isInteger(count)&&count>0&&count<=200,'page');
  const columns=fields.map(f=>({...f,editable:f.editable&&['update','insert','execute'].some(allowed),
    options:options(ctx,access,f)}));
  const masters=screen.master ? options(ctx,access,{lookup:screen.master}) : [];
  const master=cmd.master || masters[0]?.key;
  if(screen.master && master) requireThat(masters.some(m=>m.key===master));
  const text=String(cmd.search??'').toLowerCase();
  const label=(f,val)=>f.options?.find(o=>o.key===val)?.label ?? val;
  const rows=db.all(group).filter(visible)
    .filter(r=>!screen.master || r[screen.parent]===master)
    .map(row=>{
      if(screen.kind==='detail') {
        row.available=row.onHand-row.reserved;
        row.status=row.available<=row.reorderAt?'Reorder':'Healthy';
      }
      return {key:row.id,version:row.version,values:Object.fromEntries(fields.map(f=>[f.id,row[f.id]??null]))};
    }).filter(r=>criteria.every(([k,v])=>String(r.values[k])===v)
      &&(!cmd.fromDate||r.values.orderDate>=cmd.fromDate)
      &&(!cmd.hideCancelled||r.values.status!=='Cancelled')
      && (!text || columns.some(f=>String(label(f,r.values[f.id])??'').toLowerCase().includes(text))));
  function compare(a,b,f) {
    if(!f) return 0;
    const x=a.values[f.id],y=b.values[f.id];
    if(f.type==='decimal' && x!=null && y!=null) return Number(units(x)-units(y));
    return String(x??'').localeCompare(String(y??''),'en',{numeric:true});
  }
  if(groupBy || sort) rows.sort((a,b)=>compare(a,b,groupBy)||compare(a,b,sort)*(cmd.desc?-1:1)||a.key.localeCompare(b.key));
  if(groupBy){
    const column=columns.find(f=>f.id===groupBy.id);
    for(const row of rows)row.group=String(label(column,row.values[column.id])??'');
  }
  const result={version,screen:screen.id,title:screen.title,kind:screen.kind,columns,master,masters,
    commands:screen.commands.filter(allowed),total:rows.length,offset,
    rows:output?rows:rows.slice(offset,offset+count)};
  const etag=digest([ctx.subject,ctx.app,result,cmd.criteria??{},text,count,cmd.sort,cmd.desc,cmd.groupBy,cmd.fromDate,cmd.hideCancelled]);
  return !output && cmd.etag===etag ? {unchanged:true,etag} : {...result,etag};
}
