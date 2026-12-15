document.documentElement.dataset.xmycCanvas='2'
let active=false
window.addEventListener('message',async e=>{
 if(e.origin!==location.origin||e.source!==window||document.documentElement.dataset.role!=='admin')return
 const m=e.data
 if(m?.type!=='xmyc-station'||!['enable','disable','probe','prepare','execute'].includes(m.op))return
 let result
 if(m.op==='enable'){
   active=navigator.userActivation.isActive&&confirm('将绑定的画布用于处理已授权用户的图片任务，每条预计 1 积分。请使用专用画布，保持两个标签页打开。是否开始接单？')
   result=active?{ok:true}:{error:'未启动接单'}
 }else if(m.op==='disable'){active=false;result={ok:true}}
 else if(active){
   try{result=await chrome.runtime.sendMessage({type:m.op,accountId:m.accountId,id:m.id,prompt:m.prompt,files:m.files})}catch{}
 }
 window.postMessage({type:'xmyc-station-reply',rid:m.rid,result:result||{error:'连接中断，请核对画布'}},location.origin)
})
