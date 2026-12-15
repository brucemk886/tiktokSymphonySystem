import {cloudRequest} from './request.mjs'
import {isIP} from 'node:net'
function check(ok,msg){if(!ok) throw Error(msg)}
export function phoneSummary({id,serialName,serialNo,remark,group,status,equipmentInfo,proxy}){
 const host=String(proxy?.server||'').trim()
 const server=isIP(host)||/^[a-z0-9._-]+$/i.test(host)?host:''
 const type=String(proxy?.type||'').toLowerCase()
 const port=Number(proxy?.port)
 return {
   id,name:[serialNo,serialName].filter(Boolean).join(' · ')||id,
   serialName:serialName||'',serialNo:serialNo??'',remark:remark||'',group:group?.name||'',
   status:status??null,network:equipmentInfo?.netType??null,
   proxyType:['http','https','socks5'].includes(type)?type.toUpperCase():'',
   proxyHost:server,proxyPort:server&&Number.isInteger(port)&&port>0&&port<=65535?port:null
 }
}
 export async function scopedList(s,path,query,key,filter){
   const results=[]
   for(let page=1;page<=100;page++){
     const {items,total}=await call(path,{...query,page,pageSize:100},key)
     results.push(...items.filter(filter))
     if(!items.length||page*100>=total)return {items:results.slice((query.page-1)*query.pageSize,query.page*query.pageSize),total:results.length}
   }
   throw Error('数据过多，请缩小查询范围')
 }
 const base='https://openapi.geelark.cn/open/v1/'
 export async function call(path,body,key){
   check(key,'请先连接 GeeLark')
   let r
   try{r=await cloudRequest(base+path,{method:'POST',signal:AbortSignal.timeout(30000),
     headers:{Authorization:'Bearer '+key,traceId:crypto.randomUUID(),'Content-Type':'application/json'},body:JSON.stringify(body)})}catch(e){throw Error('GeeLark 网络连接失败 · '+(e.name==='TimeoutError'?'超时':'云端网络异常'))}
   check(r.ok,'GeeLark HTTP '+r.status)
   const result=await r.json().catch(()=>null)
   check(result,'GeeLark 返回格式异常，未获得 API 数据')
   check(Number(result.code)!==40003,'GeeLark 40003 · 鉴权失败，请确认使用 GeeHub → API 中的 Token。')
   check([0,'0'].includes(result.code),'GeeLark 请求失败，错误码 '+String(result.code).slice(0,10))
   if(['phone/list','analytics/data','analytics/accounts/list','task/query'].includes(path)){
     const items=result.data?.items??[]
     check(Array.isArray(items),'GeeLark 返回的列表格式异常')
     return {items,total:result.data?.total??items.length}
   }
   return result.data
 }
