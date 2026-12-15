function submitOne(text,count=0){
 const panels=document.querySelectorAll('.canvas-generation-prompt-surface')
 if(panels.length!==1)throw Error('请只选中一个画布节点')
 const panel=panels[0],node=panel.closest('.react-flow__node')
 const footer=panel.querySelector('.canvas-generation-prompt-footer')
 if(!node?.querySelector('.canvas-image-node-body')||!footer||footer.textContent.replace(/\s/g,'')!=='NanoBanana1Image·9:161')throw Error('请确认 Nano Banana、1 Image、9:16、1 积分')
 const ports=[...node.querySelectorAll('.canvas-image-input-port-count')]
 const counts=ports.map(el=>el.textContent.trim())
 if(counts.length!==2||!counts.includes('0/10')||!counts.includes(count+'/4')||panel.querySelectorAll('.canvas-prompt-attachment').length!==count)throw Error('画布参考图数量不符')
 if(!text||panel.querySelector('.ProseMirror')?.innerText.trim()!==text)throw Error('提示词未同步')
 const buttons=footer.querySelectorAll('.KsIconButton')
 if(buttons.length!==1||buttons[0].matches('[disabled],[aria-disabled=true]'))throw Error('提交按钮不可用')
 buttons[0].click()
 return 'clicked'
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const current=()=>document.querySelector('.canvas-generation-prompt-surface')?.closest('.react-flow__node')
const output=node=>node.querySelector('img.canvas-image-node-result')
let bound,key,busy=false,prepared=null
function checkBinding(accountId){
 if(!bound||current()!==bound||!bound.isConnected)throw Error('请重新选择专用图片节点并绑定')
 const ids=[...document.querySelectorAll('div.flex.items-center.justify-between.text-neutral-highOnSurface')].map(el=>el.textContent.match(/\b\d{12,24}\b/)?.[0]).filter(Boolean)
 if(!ids.length||ids.some(id=>id!==accountId))throw Error('画布账号和后台账号 ID 不一致，请核对当前 Chrome 登录账号')
}
async function waitFor(test,timeout){
 const end=Date.now()+timeout
 while(Date.now()<end){
   if(current()!==bound||!bound.isConnected)throw Error('画布节点已切换')
   if(test())return
   await sleep(500)
 }
 throw Error('等待画布超时，请检查参考图与节点')
}
const attachments=()=>[...bound.querySelectorAll('.canvas-prompt-attachment')]
async function prepare(m){
 const {prompt:text,files}=m
 if(!text||text.length>3000||!Array.isArray(files)||files.length>4)throw Error('任务参数无效')
 const input=bound.querySelector('.canvas-generation-prompt-surface .ProseMirror[contenteditable=true]')
 if(!input)throw Error('画布输入框不可用')
 const old=output(bound)?.src
 for(let i=0;i<4&&attachments().length;i++){
   const n=attachments().length
   attachments()[0].querySelector('.canvas-prompt-attachment-remove')?.click()
   await waitFor(()=>attachments().length===n-1,5000)
 }
 if(attachments().length)throw Error('上一任务参考图未清除')
 for(const [i,file] of files.entries()){
   const match=/^data:image\/(jpeg|webp|png|avif);base64,/.exec(file)
   if(!match)throw Error('图片格式无效')
   const bytes=Uint8Array.from(atob(file.slice(match[0].length)),v=>v.charCodeAt(0))
   const dt=new DataTransfer()
   dt.items.add(new File([bytes],'product-'+crypto.randomUUID()+'.'+match[1],{type:'image/'+match[1]}))
   for(const type of ['dragenter','dragover','drop'])input.dispatchEvent(new DragEvent(type,{dataTransfer:dt,bubbles:true,cancelable:true,composed:true}))
   await waitFor(()=>attachments().length===i+1&&attachments().every(el=>el.querySelector('img')?.naturalWidth>0)&&!document.body.innerText.includes('Uploading image...'),30000)
 }
 input.focus()
 const range=document.createRange()
 range.selectNodeContents(input)
 const selection=getSelection()
 selection.removeAllRanges()
 selection.addRange(range)
 if(!document.execCommand('insertText',false,text))throw Error('无法填写提示词')
 await sleep(1600)
 checkBinding(m.accountId)
 if(output(bound)?.src!==old)throw Error('画布发生变化')
 prepared={text,old,id:m.id,account:m.accountId,refs:attachments().map(el=>el.querySelector('img').src),count:files.length}
 return {ok:true}
}
async function execute(m){
 const p=prepared
 prepared=null
 if(!p||p.id!==m.id||m.accountId!==p.account||output(bound)?.src!==p.old||p.refs.some((src,i)=>attachments()[i]?.querySelector('img')?.src!==src))throw Error('画布素材发生变化')
 submitOne(p.text,p.count)
 try{
   let result
   await waitFor(()=>{
     const img=output(bound)
     if(!img?.complete||!img.naturalWidth||!img.src.startsWith('https://'))return false
     const url=new URL(img.src)
     if(p.old&&new URL(p.old).pathname===url.pathname)return false
     if(!/[.](tiktokcdn(-us|-eu)?|ibyteimg|byteimg)[.]com$/.test(url.hostname)||url.port||url.username||url.password)return false
     if(bound.querySelector('.ProseMirror')?.innerText.trim()!==p.text)return false
     result=url.href
     return true
   },240000)
   return {url:result}
 }catch{return {error:'已点击生成，结果待核对'}}
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(sender.id!==chrome.runtime.id||location.hostname!=='ads.tiktok.com')return
 if(busy){reply({error:'画布正在处理任务'});return}
 if(m.type==='bind'){
   bound=current()
   if(!bound?.querySelector('.canvas-image-node-body'))return
   prepared=null
   key=crypto.randomUUID()
   reply({key})
   return
 }
 if(!key||key!==m.key){reply({error:'请重新绑定画布'});return}
 busy=true
 ;(async()=>{
   checkBinding(m.accountId)
   if(m.type==='probe')return {ok:true}
   if(m.type==='prepare')return prepare(m)
   if(m.type==='execute')return execute(m)
   throw Error('未知操作')
 })().then(reply,e=>reply({error:e.message,beforeClick:true})).finally(()=>{busy=false})
 return true
})
