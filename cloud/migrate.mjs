import {DatabaseSync} from 'node:sqlite'
import {query} from './remote.mjs'
import {loadKey} from './key.mjs'
import {vault,fingerprint} from './crypto.mjs'
import {unprotect} from '../vault.mjs'
const db=new DatabaseSync('private/studio.sqlite',{readOnly:true})
const v=vault(loadKey())
const tables=['users','permissions','geelark','studio_profiles','studio_jobs','jobs']
db.exec('BEGIN')
for(const table of tables){
 const rows=db.prepare('SELECT * FROM '+table).all()
 for(const row of rows){
   if(table==='users')row.digest=v.digest(row.digest)
   if(table==='geelark'){
     const original=unprotect(row.secret)
     row.scope=fingerprint(original)
     row.secret=v.protect(original)
   }
   if(table==='studio_profiles')row.profile=v.protect(unprotect(row.profile))
   const columns=Object.keys(row)
   if(!columns.every(k=>/^\w+$/.test(k)))throw Error('Invalid column')
   await query('INSERT OR IGNORE INTO '+table+' ('+columns.join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')',...Object.values(row))
 }
 const [{n}]=await query('SELECT COUNT(*) n FROM '+table)
 console.log(table,rows.length,'local',n,'cloud')
 if(n!==rows.length)throw Error('Cloud and local row counts differ')
}
db.close()
