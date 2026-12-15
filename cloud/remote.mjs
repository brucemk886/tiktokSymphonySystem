import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {studioFetch} from '../studio-network.mjs'
const target=JSON.parse(readFileSync('private/cloud-target.json','utf8').replace(/^\uFEFF/,''))
const {token}=JSON.parse(execFileSync(process.execPath,[process.env.WRANGLER_BIN,'auth','token','--profile','xmyctk','--json'],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']}))
async function cf(path,data){
 const r=await studioFetch('https://api.cloudflare.com/client/v4/'+path,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},method:data?'POST':'GET',redirect:'error',body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(30000)})
 const result=await r.json()
 if(!r.ok||!result.success)throw Error('Cloudflare API failed '+r.status+' '+result.errors?.[0]?.code)
 return result.result
}
const zone=await cf('zones/'+target.zone)
if(zone.name!=='xmyctk.com'||zone.account.id!==target.account||zone.status!=='active')throw Error('Cloudflare account mismatch')
const prefix='accounts/'+target.account+'/d1/database/'+target.db
if((await cf(prefix)).name!=='xmyctk-production')throw Error('D1 mismatch')
export async function query(sql,...params){
 const [response]=await cf(prefix+'/query',{sql,params})
 if(!response.success)throw Error('D1 failed')
 return response.results
}
