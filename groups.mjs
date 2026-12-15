import {policy,normalize,permit} from './permissions.mjs'
import {randomUUID} from 'node:crypto'
export const schema='CREATE TABLE IF NOT EXISTS account_groups(scope TEXT PRIMARY KEY, revision INTEGER NOT NULL, catalog TEXT NOT NULL)'
export const lookup='SELECT revision,catalog FROM account_groups WHERE scope=?'
export const saveCatalog='INSERT INTO account_groups(scope,revision,catalog) VALUES(?,?,?) ON CONFLICT(scope) DO UPDATE SET revision=excluded.revision,catalog=excluded.catalog WHERE account_groups.revision=excluded.revision-1'
export const unpack=row=>({revision:row?.revision||0,groups:JSON.parse(row?.catalog||'[]')})
export function changeGroup(row,d,scope){
 const {groups,revision}=unpack(row)
 if(!scope||scope!==d.account)throw Error('请先连接 GeeLark 或刷新页面')
 if(!d.op)return {groups,revision}
 if(d.revision!==revision)throw Error('分组已变更，请重新打开')
 const id=d.id||randomUUID()
 const rest=groups.filter(g=>g.id!==id)
 if(d.id&&rest.length===groups.length)throw Error('分组不存在')
 if(d.op==='save'){
   const name=String(d.name||'').trim()
   if(!name||name.length>40||rest.some(g=>g.name.toLowerCase()===name.toLowerCase()))throw Error('分组名称为空、重复或过长')
   if(!Array.isArray(d.members)||!d.members.length)throw Error('请选择至少一台云手机')
   const members=d.members.map(m=>({id:typeof m.id==='string'?m.id:'',handle:normalize(m.handle)}))
   policy({features:[],phones:members.map(m=>m.id),handles:members.map(m=>m.handle),targets:members},scope)
   const others=rest.flatMap(g=>g.members)
   for(const m of members)if(others.some(x=>(x.id===m.id)!==(x.handle===m.handle)))throw Error('该账号或设备在其他组已有不同绑定，请先核对')
   rest.push({id,name,members})
 }else if(d.op!=='delete'||!d.id)throw Error('无效的分组操作')
 if(rest.length>100||JSON.stringify(rest).length>400000)throw Error('分组数量或内容过多')
 return {groups:rest,revision:revision+1}
}
export function expand(base,groups){
 const selected=groups.filter(g=>base.groupIds?.includes(g.id))
 const phones=new Set(base.phones),handles=new Set(base.handles),targets=[...(base.targets||[])]
 for(const {members} of selected)for(const m of members){
   phones.add(m.id);handles.add(m.handle)
   if(!targets.some(t=>t.id===m.id||t.handle===m.handle))targets.push(m)
 }
 return {...base,phones:[...phones],handles:[...handles],targets,groupIds:selected.map(g=>g.id),groupNames:selected.map(g=>g.name),directCount:Math.max(base.handles.length,base.phones.length)}
}
export function assign(d,scope,prev,row){
 if(d.groupIds===undefined)return policy(d,scope)
 const {groups,revision}=unpack(row)
 if(!d.bind&&scope){
   return {...prev,features:policy({features:d.features,phones:[],handles:[]},scope).features}
 }
 if(d.groupRevision!==revision)throw Error('分组已变更，请重新打开权限设置')
 permit(Array.isArray(d.groupIds)&&d.groupIds.every(id=>groups.some(g=>g.id===id)))
 const keep=d.keepDirect&&scope===prev.scope
 const base=policy({features:d.features,phones:keep?prev.phones:[],handles:keep?prev.handles:[],targets:keep?prev.targets:[]},scope)
 return {...base,groupIds:[...new Set(d.groupIds)]}
}

export const shareOptions="SELECT p.version,p.name,p.accountId,u.name AS adminName FROM studio_profiles p JOIN users u ON u.id=p.owner WHERE u.role='admin' AND u.enabled=1 ORDER BY p.rowid"
export function grantStudio(settings,d,prev,options){
 const ids=d.studioIds??prev.studioIds??[]
 permit(Array.isArray(ids)&&ids.length<=100&&ids.every(id=>options.some(o=>o.version===id)))
 settings.studioIds=[...new Set(ids)]
}

export const assignedSql="SELECT p.settings FROM permissions p JOIN users u ON u.id=p.owner WHERE u.enabled=1 AND u.role='user' AND json_extract(p.settings,'$.scope')=?"
export function assignedHandles(rows,row){
 const {groups}=unpack(row),handles=new Set()
 for(const {settings} of rows){
   for(const h of expand(JSON.parse(settings),groups).handles)handles.add(normalize(h))
 }
 return handles
}
