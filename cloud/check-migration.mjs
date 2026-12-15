import {DatabaseSync} from 'node:sqlite'
import {query} from './remote.mjs'
import {loadKey} from './key.mjs'
import {vault} from './crypto.mjs'
import {unprotect} from '../vault.mjs'
const db=new DatabaseSync('private/studio.sqlite',{readOnly:true})
const v=vault(loadKey())
for(const [table,column] of [['users','digest'],['geelark','secret'],['studio_profiles','profile']]){
 const rows=db.prepare('SELECT '+column+' FROM '+table).all()
 const saved=await query('SELECT '+column+' FROM '+table)
 const matches=rows.every(row=>saved.some(item=>table==='users'?v.digest(row.digest)===item.digest:v.unprotect(item[column])===unprotect(row[column])))
 if(!matches)throw Error(table+' mismatch')
 console.log(table,rows.length,'verified')
}
db.close()
console.log('remaining test accounts',(await query("SELECT COUNT(*) AS n FROM users WHERE name GLOB 'check_*'"))[0].n)
