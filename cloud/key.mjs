import {randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {protect,unprotect} from '../vault.mjs'
import {spawnSync} from 'node:child_process'
const file='private/cloud-key.dpapi'
export function loadKey(){return unprotect(readFileSync(file))}
if(process.argv[2]==='install'){
 if(!existsSync(file))writeFileSync(file,protect(randomBytes(32).toString('hex')),{flag:'wx'})
 const p=spawnSync(process.execPath,[process.argv[3],'secret','put','STUDIO_KEY','--profile','xmyctk'],{input:loadKey(),windowsHide:true,stdio:['pipe','inherit','inherit']})
 process.exitCode=p.status??1
}
