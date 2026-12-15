export const features=['image','movie','publish','history','videos','accounts']
export const normalize=value=>String(value??'').trim().replace(/^@/,'').toLowerCase()
export function permit(condition){
 if(!condition)throw Object.assign(Error('未授权此功能或账号，请联系管理员'),{status:403})
}
export function allowed(s,feature){
 return !!s&&!s.reset&&(s.role==='admin'||s.policy.features.includes(feature))
}
export function phone(s,id){return s.role==='admin'||s.policy.phones.includes(id)}
export function handle(s,name){return s.role==='admin'||s.policy.handles.includes(normalize(name))}
export function policy(data,scope){
 function list(values,valid,transform=v=>v){
   if(!Array.isArray(values)||values.length>500||values.some(v=>typeof v!=='string'||!valid(transform(v))))throw Error('权限配置无效，请核对账号与云手机 ID')
   return [...new Set(values.map(transform))]
 }
 const enabled=list(data.features,v=>features.includes(v))
 const phones=list(data.phones,v=>/^[a-zA-Z0-9_-]{1,80}$/.test(v))
 const handles=list(data.handles,v=>/^[a-z0-9._]{1,64}$/.test(v),normalize)
 if(!scope&&phones.length)throw Error('分配云端账号前请先连接 GeeLark')
 const targets=data.targets??[]
 if(!Array.isArray(targets)||targets.some(t=>!handles.includes(t?.handle)||!phones.includes(t?.id))||
     new Set(targets.map(t=>t.id)).size!==targets.length||new Set(targets.map(t=>t.handle)).size!==targets.length)
   throw Error('每个发布账号需要单独绑定一台已选云手机')
 return {features:enabled,phones,handles,scope:scope||null,targets:targets.map(({handle,id})=>({handle,id}))}
}
