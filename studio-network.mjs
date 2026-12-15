import {execFileSync} from 'node:child_process'
import {ProxyAgent} from 'undici'

let agent, address, nextCheck=0
function localProxy(){
 if(process.platform!=='win32')return
 const key='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
 const read=name=>execFileSync('reg.exe',['query',key,'/v',name],{windowsHide:true,timeout:1500,encoding:'utf8',stdio:['ignore','pipe','ignore']})
 try{
   if(!/REG_DWORD\s+0x1\s*$/i.test(read('ProxyEnable')))return
   const port=read('ProxyServer').match(/REG_SZ\s+(?:127\.0\.0\.1|localhost):(\d{1,5})\s*$/i)?.[1]
   if(port&&Number(port)>0&&Number(port)<=65535)return 'http://127.0.0.1:'+port
 }catch{return}
}

export function studioFetch(url,options){
 if(Date.now()>=nextCheck){
   const current=localProxy()
   if(current!==address){
     const previous=agent
     agent=current?new ProxyAgent(current):undefined
     address=current
     previous?.close().catch(()=>{})
   }
   nextCheck=Date.now()+15000
 }
 return fetch(url,{...options,dispatcher:agent})
}
