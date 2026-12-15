let pendingSalt
function getSalt(name){
 if(pendingSalt?.name===name&&Date.now()-pendingSalt.time<30000)return pendingSalt.request
 const request=fetch('/salt',{method:'POST',headers:{'X-Studio':'1'},body:JSON.stringify({name})})
   .then(r=>r.ok?r.json():null).catch(()=>null)
 pendingSalt={name,time:Date.now(),request}
 return request
}
const loginName=document.querySelector('input[autocomplete="username"]')
if(location.pathname==='/'&&document.querySelector('#accountLabel')&&loginName){
 loginName.addEventListener('blur',()=>{if(loginName.value.trim())getSalt(loginName.value)})
}
function derive(password,salt){
 return new Promise((resolve,reject)=>{
   const worker=new Worker('/password-worker.js')
   worker.onmessage=e=>{worker.terminate();resolve(e.data)}
   worker.onerror=()=>{worker.terminate();reject(Error('密码验证组件加载失败，请刷新页面'))}
   worker.postMessage({password,salt})
 })
}
async function credentials(path,data){
 const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')
 const encode=async(password,salt)=>{
   const hash=await derive(password,salt)
   return salt+':'+hex(hash)
 }
 const out={...data}
 if(path==='login'||path==='password'){
   const info=await getSalt(path==='login'?data.name:document.documentElement.dataset.name)
   pendingSalt=null
   if(!info?.salt)throw Error('暂时无法验证身份，请稍后再试')
   const {salt}=info
   if(path==='login'){out.password=await encode(data.password,salt);return out}
   if(data.old===data.password)throw Error('请设置不同的新密码')
   out.old=await encode(data.old,salt)
 }
 if(data.password!==undefined){
   if(data.password.trim().length<10||data.password.length>128)throw Error('密码长度须为 10 至 128 字符')
   out.password=await encode(data.password,hex(crypto.getRandomValues(new Uint8Array(16))))
 }
 return out
}
