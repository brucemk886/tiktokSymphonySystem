// Workers accepts manual and follow only. Never forward credentials to redirects.
export async function cloudRequest(url,options){
 const response=await fetch(url,{...options,redirect:'manual'})
 if(response.status>=300&&response.status<400){
   await response.body?.cancel()
   throw Error('上游服务返回重定向，已停止请求')
 }
 return response
}
