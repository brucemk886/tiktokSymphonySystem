import {assignedHandles,assignedSql,lookup,saveCatalog,changeGroup,shareOptions,grantStudio,expand,assign,unpack} from '../groups.mjs'
import {randomBytes,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {allowed,handle,permit} from '../permissions.mjs'
import {sha,fingerprint} from './crypto.mjs'
export function check(ok,message,status=400){
 if(!ok)throw Object.assign(Error(message),{status})
}
export function database(DB){
 const sql=(q,...p)=>p.length?DB.prepare(q).bind(...p):DB.prepare(q)
 return {sql,batch:statements=>DB.batch(statements),prepare:q=>({
   get:(...p)=>sql(q,...p).first(),all:async(...p)=>(await sql(q,...p).all()).results,run:(...p)=>sql(q,...p).run()
 }),first:(q,...p)=>sql(q,...p).first(),all:async(q,...p)=>(await sql(q,...p).all()).results,run:(q,...p)=>sql(q,...p).run()}
}
const blank={features:[],phones:[],handles:[],targets:[],scope:null}
export function auth(db,v,req,headers){
 const {first,all,sql,run,batch}=db
 const key=sha(req.headers.get('cookie')?.match(/(?:^|; *)__Host-tk=([a-f0-9]{64})(?:;|$)/)?.[1]||'')
 const cookie=t=>headers.set('Set-Cookie','__Host-tk='+t+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(t?43200:0))
 const valid=p=>typeof p==='string'&&/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(p)
 const digest=p=>{check(valid(p),'密码格式错误');return v.digest(p)}
 const matches=(p,h)=>valid(p)&&!!h&&timingSafeEqual(Buffer.from(v.digest(p)),Buffer.from(h))
 const invalidate=id=>sql('UPDATE users SET revision=revision+1 WHERE id=?',id)
 const session=async()=>{
   const row=await first('SELECT u.id,u.role,u.name,u.reset,p.settings,g.catalog,s.nonce,s.expires FROM sessions s JOIN users u ON u.id=s.owner AND u.revision=s.revision LEFT JOIN permissions p ON p.owner=u.id LEFT JOIN account_groups g ON g.scope=p.settings->>\'$.scope\' WHERE s.key=? AND u.enabled=1 AND s.expires>?',key,Date.now())
   if(row)row.policy=expand(JSON.parse(row.settings||'null')||blank,unpack(row).groups)
   return row
 }
 async function publicAuth(path,d){
   const name=String(d.name||'').trim().toLowerCase()
   check(name.length<=32,'账号或密码错误')
   const u=await first('SELECT id,digest,enabled,revision,reset FROM users WHERE name=?',name)
   if(path==='/salt')return {salt:u?.digest.split(':')[0]||v.mac('salt:'+name).slice(0,32)}
   const now=Date.now(),ip=sha(req.headers.get('CF-Connecting-IP')||'local')
   const limit=await first('INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET n=CASE WHEN expires<=? THEN 1 ELSE n+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING n',ip,now+300000,now,now)
   check(limit.n<=10,'尝试次数过多，5 分钟后重试',429)
   check(matches(d.password,u?.digest)&&u.enabled,'账号或密码错误，或账号已停用',401)
   const t=randomBytes(32).toString('hex')
   await batch([sql('DELETE FROM attempts WHERE key=? OR expires<=?',ip,now),sql('DELETE FROM sessions WHERE expires<=?',now),
     sql('INSERT INTO sessions VALUES(?,?,?,?,?)',sha(t),u.id,u.revision,crypto.randomUUID(),now+43200000)])
   cookie(t)
   return {reset:u.reset}
 }
 async function action(path,d,s,account){
   if(path==='/logout'){await run('DELETE FROM sessions WHERE key=?',key);cookie('');return {}}
   if(path==='/password'){
     const user=await first('SELECT digest FROM users WHERE id=?',s.id)
     check(matches(d.old,user.digest),'当前密码错误')
     check(d.old!==d.password,'请设置新密码')
     await run('UPDATE users SET digest=?,reset=0,revision=revision+1 WHERE id=? AND digest=?',digest(d.password),s.id,user.digest)
     cookie('');return {}
   }
   check(!s.reset,'请先修改初始密码',403)
   if(path==='/works'){
     permit(allowed(s,'videos'))
     const saved=JSON.parse((await first('SELECT works FROM users WHERE id=?',s.id)).works)
     const visible=w=>handle(s,w.author)
     if(d.works===undefined)return {works:saved.filter(visible)}
     check(Array.isArray(d.works)&&d.works.every(w=>visible(w)&&typeof w.link==='string'&&/^https:\/\//i.test(w.link)&&['views','likes','comments','shares'].every(k=>Number.isSafeInteger(+w[k])&&+w[k]>=0)),'作品数据无效')
     await run('UPDATE users SET works=? WHERE id=?',JSON.stringify([...saved.filter(w=>!visible(w)),...d.works]),s.id)
     return {works:d.works}
   }
   if(!path.startsWith('/admin/'))return
   permit(s.role==='admin')
   if(path==='/admin/studio-options')return {options:await all(shareOptions)}
   if(path==='/admin/groups'){
     const result=changeGroup(account?await first(lookup,account):null,d,account)
     if(d.op){
       const saved=await run(saveCatalog,account,result.revision,JSON.stringify(result.groups))
       check(saved.meta.changes,'分组已变更，请重新打开')
     }
     return result
   }
   if(path==='/admin/create'){
     const name=String(d.name||'').trim().toLowerCase()
     check(/^[a-z0-9_\u4e00-\u9fa5.-]{2,32}$/.test(name)&&['admin','user'].includes(d.role),'账号或角色无效')
     const result=await run('INSERT OR IGNORE INTO users(id,name,role,digest,reset) VALUES(?,?,?,?,0)',crypto.randomUUID(),name,d.role,digest(d.password))
     check(result.meta.changes,'账号已存在')
   }else if(path==='/admin/change'){
     const target=await first('SELECT name,role FROM users WHERE id=?',d.id)
     permit(target&&target.name!=='admin'&&s.id!==d.id)
     if(d.password!==undefined)await run('UPDATE users SET digest=?,reset=1,revision=revision+1 WHERE id=?',digest(d.password),d.id)
     else{
       check(['user','admin'].includes(d.role)&&typeof d.enabled==='boolean','参数错误')
       const changes=[sql('UPDATE users SET role=?,enabled=?,revision=revision+1 WHERE id=?',d.role,+d.enabled,d.id)]
       if(target.role!==d.role)changes.push(sql('DELETE FROM permissions WHERE owner=?',d.id))
       if(target.role==='admin'&&(!d.enabled||d.role!=='admin'))changes.push(sql('DELETE FROM geelark WHERE owner=?',d.id))
       await batch(changes)
     }
   }else if(path==='/admin/permissions'){
     permit((await first('SELECT role FROM users WHERE id=?',d.id))?.role==='user')
     const prev=JSON.parse((await first('SELECT settings FROM permissions WHERE owner=?',d.id))?.settings||'null')||blank
     check(d.scope===prev.scope&&(!d.bind||(account&&account===d.connection)),'权限或连接有变化，请刷新')
     const settings=assign(d,d.bind?account:prev.scope,prev,account?await first(lookup,account):null)
     grantStudio(settings,d,prev,await all(shareOptions))
     await batch([sql('INSERT OR REPLACE INTO permissions VALUES(?,?)',d.id,JSON.stringify(settings)),invalidate(d.id)])
   }else check(path==='/admin/list','未知操作')
   const users=await all('SELECT u.id,u.name,u.role,u.enabled,u.reset,p.settings,g.catalog FROM users u LEFT JOIN permissions p ON p.owner=u.id LEFT JOIN account_groups g ON g.scope=p.settings->>\'$.scope\' ORDER BY u.rowid')
   return {users:users.map(({settings,catalog,...user})=>({...user,policy:expand(JSON.parse(settings||'null')||blank,unpack({catalog}).groups)}))}
 }
 async function connection(s){
   const row=await first('SELECT secret,expires FROM geelark WHERE '+(s.role==='admin'?'owner':'scope')+'=? AND (expires IS NULL OR expires>?)',s.role==='admin'?s.id:s.policy.scope,Date.now())
   let token=null
   if(row){
     try{token=v.unprotect(row.secret)}
     catch{return {account:null,token:null,restoreError:true}}
   }
   return {token,account:fingerprint(token),remembered:!!row&&!row.expires}
 }
 async function remember(id,token,persist){
   if(!token)return run('DELETE FROM geelark WHERE owner=?',id)
   return run('INSERT OR REPLACE INTO geelark VALUES(?,?,?,?)',id,v.protect(token),fingerprint(token),persist?null:Date.now()+43200000)
 }
 async function jobs(s,account,entries){
   if(entries?.length)await batch(entries.map(t=>sql('INSERT INTO jobs VALUES(?,?,?,?) ON CONFLICT(owner,account,id) DO UPDATE SET entry=excluded.entry',s.id,account,t.id,JSON.stringify(t))))
   if(entries)return
   const rows=await all('SELECT entry FROM jobs WHERE owner=? AND account=? ORDER BY rowid DESC LIMIT 100',s.id,account)
   return rows.map(r=>JSON.parse(r.entry)).filter(t=>s.role==='admin'||(t.handle&&handle(s,t.handle)&&s.policy.phones.includes(t.envId)))
 }
 const assigned=async scope=>assignedHandles(await all(assignedSql,scope),await first(lookup,scope))
 return {assigned,session,publicAuth,action,connection,remember,jobs}
}
