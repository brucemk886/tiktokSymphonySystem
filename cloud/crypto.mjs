import {randomBytes,createCipheriv,createDecipheriv,createHmac,createHash} from 'node:crypto'
import {Buffer} from 'node:buffer'
export const sha=s=>createHash('sha256').update(s).digest('hex')
export const fingerprint=s=>s?sha(s).slice(0,20):null
export function vault(secret){
 const key=Buffer.from(secret,'hex')
 if(key.length!==32)throw Error('缺少加密配置')
 const mac=v=>createHmac('sha256',key).update('login:'+v).digest('hex')
 return {
   mac,
   digest:v=>v.split(':')[0]+':'+mac(v),
   protect(value){
     const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
     const bytes=Buffer.concat([cipher.update(value,'utf8'),cipher.final()])
     return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64')
   },
   unprotect(text){
     const bytes=Buffer.from(text,'base64')
     const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
     cipher.setAuthTag(bytes.subarray(12,28))
     return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString()
   }
 }
}
