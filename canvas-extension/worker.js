let busy=false
chrome.action.onClicked.addListener(async tab=>{
 if(busy)return
 try{
   const {target}=await chrome.storage.session.get('target')
   if(target?.id===tab.id){
     await chrome.storage.session.remove('target')
     await chrome.action.setBadgeText({tabId:tab.id,text:''})
     return
   }
   const result=await chrome.tabs.sendMessage(tab.id,{type:'bind'})
   if(!result?.key)throw Error()
   if(target)await chrome.action.setBadgeText({tabId:target.id,text:''}).catch(()=>{})
   await chrome.storage.session.set({target:{id:tab.id,key:result.key}})
   await chrome.action.setBadgeText({tabId:tab.id,text:'ON'})
 }catch{await chrome.action.setBadgeText({tabId:tab.id,text:'!'})}
})
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(!['https://xmyctk.com','https://www.xmyctk.com'].includes(sender.origin)||sender.frameId!==0||!['probe','prepare','execute'].includes(m.type))return
 if(busy){reply({error:'画布正在处理上一条任务'});return}
 busy=true
 ;(async()=>{
   const {target}=await chrome.storage.session.get('target')
   if(!target)return {error:'请在专用画布选中图片节点，再点浏览器扩展图标绑定'}
   return chrome.tabs.sendMessage(target.id,{...m,key:target.key})
 })().then(reply,()=>reply({error:'画布连接中断，请先核对画布，避免重复扣费'})).finally(()=>{busy=false})
 return true
})
