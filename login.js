const form=document.forms[0],fields=form.elements,session=document.documentElement.dataset.session
const back=document.getElementById('back'),err=document.getElementById('err')
if(session){
 document.querySelector('h2').textContent='设置新密码'
 document.querySelector('p').textContent='请更新临时密码，修改后重新登录。'
 document.querySelector('span').textContent='临时密码'
 document.querySelector('button').textContent='修改密码'
 fields.name.disabled=true
 fields.name.parentElement.hidden=true
 back.hidden=false
 for(const input of [fields.password,fields.confirm]){
   input.parentElement.hidden=false;input.required=true
 }
}
async function submit(path,data){
 const r=await fetch('/'+path,{method:'POST',headers:{'X-Studio':'1','X-Session':session},body:JSON.stringify(data)})
 const result=await r.json()
 if(!r.ok){if(session&&r.status===401)location.replace('/');throw Error(result.error)}
 location.replace('/')
}
back.onclick=()=>submit('logout',{}).catch(e=>err.textContent=e.message)
form.onsubmit=async e=>{
 e.preventDefault()
 if(session&&fields.password.value!==fields.confirm.value){err.textContent='两次密码不一致';return}
 const button=form.querySelector('button')
 if(button.disabled)return
 const label=button.textContent
 err.textContent=''
 button.disabled=true
 button.textContent=session?'正在修改…':'正在登录…'
 form.setAttribute('aria-busy','true')
 try{
 await submit(session?'password':'login',session?{old:fields.old.value,password:fields.password.value}:{name:fields.name.value,password:fields.old.value})
 }catch(ex){err.textContent=ex.message;button.disabled=false;button.textContent=label;form.removeAttribute('aria-busy')}
}
