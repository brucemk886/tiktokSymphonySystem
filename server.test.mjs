import test from 'node:test'
import assert from 'node:assert/strict'
import {app} from './server.mjs'
import {once} from 'node:events'

test('local workflow',async t=>{
 const calls=[]
 const server=app(async(url,opts)=>{
  if(opts.method==='PUT'){
   assert.equal(opts.headers.Authorization,undefined)
   assert.equal(await new Response(opts.body).text(),'mp4')
   return new Response()
  }
  const path=url.split('/v1/')[1]
  calls.push([path,JSON.parse(opts.body)])
  if(opts.headers.Authorization!=='Bearer valid')return Response.json({code:401,msg:'invalid'})
  return Response.json({code:0,data:{
   'phone/list':{items:[{id:'123',serialName:'A',remark:'运营一组',group:{name:'北区'},status:0,equipmentInfo:{netType:0,imei:'private-id'},proxy:{type:'socks5',server:'192.0.2.1',port:1080,username:'private-user',password:'private-password'}},{id:'789',serialName:'B'}],total:2},
   'upload/getUrl':{uploadUrl:'http://cdn.example/video',resourceUrl:'https://cdn.example/video'},
   'analytics/accounts/list':{total:2,items:[{account:'A',created_time:100},{account:'C',created_time:200}]},
   'analytics/data':JSON.parse(opts.body).dataDate?{total:0,items:null}:{total:2,items:[{account:'B'},{account:'A',followerCount:100,playCount:-1}]}, 'task/add':{taskIds:['456']},
   'task/query':{items:[{id:'456',status:4,failDesc:'offline'}]}
  }[path]})
 },'',{memory:true,password:'first-password'}).listen(0,'127.0.0.1')
 await once(server,'listening')
 t.after(()=>server.close())
 const origin='http://127.0.0.1:'+server.address().port
 let cookie='',nonce=''
 const post=async(path,d={},source=origin)=>(await fetch(origin+'/'+path,{method:'POST',headers:{cookie,'X-Session':nonce,origin:source,'X-Studio':'1'},body:typeof d==='string'?d:JSON.stringify(d)})).json()

 const login=async(name,password)=>{
   const r=await fetch(origin+'/login',{method:'POST',headers:{origin,'X-Studio':'1'},body:JSON.stringify({name,password})})
   assert.equal(r.status,200)
   cookie=r.headers.get('set-cookie').split(';')[0]
   const html=await (await fetch(origin,{headers:{cookie}})).text()
   nonce=html.match(/data-session="([^"]+)"/)[1]
 }
 assert.ok((await post('state')).error)
 assert.ok((await post('register',{name:'other',password:'other-password'})).error)
 assert.ok((await post('admin/create',{})).error)
 await login('admin','first-password')
 assert.ok((await post('admin/list')).error)
 assert.deepEqual(await post('password',{old:'first-password',password:'updated-password'}),{})
 assert.ok((await post('state')).error)
 await login('admin','updated-password')
 const user=(await post('admin/create',{name:'staff',password:'staff-first',role:'user'})).users[1]
 assert.ok(user.id)
 assert.equal(user.reset,0)
 assert.equal(user.digest,undefined)
 assert.ok((await post('phones',{token:'bad'})).error)
 assert.ok((await post('phones',{token:'valid'},'https://invalid.example')).error)
 const list=await post('phones',{token:'valid'})
 assert.deepEqual(list.phones[0],{name:'A',serialName:'A',serialNo:'',id:'123',remark:'运营一组',group:'北区',status:0,network:0,proxyType:'SOCKS5',proxyHost:'192.0.2.1',proxyPort:1080})
 assert.equal(list.phones[1].network,null)
 assert.equal(list.phones[1].proxyHost,'')
 assert.doesNotMatch(JSON.stringify(list),/private-/)
 const {account}=await post('state')
 assert.deepEqual((await post('directory',{account,page:1})).items,[['A',100],['C',200]])
 assert.deepEqual((await post('analytics',{account,page:1,dataDate:123})).items,[])
 assert.deepEqual(await post('analytics',{account,page:1}),{total:0,items:[]})
 for(const path of ['/ui.js','/panel.js','/panel.css']){const result=await fetch(origin+path);assert.equal(result.status,200);assert.match(await result.text(),path==='/panel.js'?/const routes/:path==='/panel.css'?/:root/:/const .*getElementById/)}
 const {video}=await post('upload','mp4')
 assert.equal(video,'https://cdn.example/video')
 const task={account,envId:'123',video,videoDesc:'测试',markAI:true}
 assert.ok((await post('publish',{...task,scheduleAt:1})).error)
 const scheduleAt=Math.floor(Date.now()/1000)+3600
 assert.equal((await post('publish',{...task,scheduleAt})).id,'456')
 assert.deepEqual(calls.at(-1),['task/add',{taskType:1,list:[{envId:'123',video,videoDesc:'测试',markAI:true,scheduleAt,maxTryTimes:0,needShareLink:true}]}])
 assert.ok((await post('publish',task)).scheduleAt)
 const productId='1729382256910270465'
 assert.equal((await post('publish',{...task,productId})).id,'456')
 assert.equal(calls.at(-1)[1].list[0].productId,productId)
 await post('publish',{...task,productId:'厨房收纳盒',productTitle:'新品收纳盒'})
 assert.equal(calls.at(-1)[1].list[0].productId,'厨房收纳盒')
 assert.equal(calls.at(-1)[1].list[0].productTitle,'新品收纳盒')
 assert.ok((await post('publish',{...task,productId:123})).error)
 await post('publish',{...task,productId:''})
 assert.equal('productId' in calls.at(-1)[1].list[0],false)
 assert.equal((await post('tasks',{account,ids:['456']}))[0].failDesc,'offline')
 const savedTask=(await post('state')).records[0]
 assert.equal(savedTask.content.videoDesc,'测试')
 assert.equal(savedTask.status,4)
 assert.ok(savedTask.syncedAt)
 const admin=[cookie,nonce]
 await login('staff','staff-first')
 assert.ok(!(await post('state')).error)
 await post('password',{old:'staff-first',password:'staff-second'})
 await login('staff','staff-second')
 assert.ok((await post('admin/list')).error)
 assert.ok((await post('admin/create',{name:'other',role:'admin',password:'other-first'})).error)
 assert.equal((await post('state')).account,null)
 assert.ok((await post('phones',{token:'valid'})).error)
 assert.ok((await post('works')).error)
 assert.deepEqual((await post('state')).records,[])
 const grant={id:user.id,scope:null,connection:account,bind:true,features:['publish','accounts','videos','image'],phones:['123'],handles:['@A','offline'],targets:[{handle:'a',id:'123'}]}
 ;[cookie,nonce]=admin
 assert.equal((await post('admin/permissions',grant)).users[1].policy.handles[0],'a')
 const stats=await post('analytics',{account,page:1});assert.equal(stats.total,1);assert.equal(stats.items[0][2],100);assert.equal(calls.at(-1)[1].channel,0)
 await login('staff','staff-second')
 assert.equal((await post('state')).account,account)
 assert.ok((await post('phones')).error)
 assert.deepEqual((await post('state')).publishHandles,['a'])
 assert.ok((await post('phones',{token:'valid'})).error)
 assert.ok((await post('publish',{...task,envId:'789'})).error)
 assert.deepEqual((await post('directory',{account,page:1})).items,[['a',null],['offline',null]])
 assert.deepEqual((await post('directory',{account,page:1,search:'b'})).items,[])
 assert.deepEqual((await post('analytics',{account,page:1,dataDate:123})).items,[])
 assert.deepEqual((await post('analytics',{account,page:1})).items.map(r=>r[0]),['A'])
 assert.ok((await post('analytics',{account,page:1,search:'B'})).error)
 const work={author:'a',link:'https://example.org/video',views:1,likes:1,comments:0,shares:0}
 assert.ok((await post('works',{works:[{...work,author:'B'}]})).error)
 assert.deepEqual((await post('works',{works:[work]})).works,[work])
 assert.equal((await fetch(origin+'/movie.js',{headers:{cookie}})).status,403)
 assert.equal((await fetch(origin+'/image.js',{headers:{cookie}})).status,200)
 assert.ok((await post('publish',task)).error)
 const byHandle={...task,envId:undefined,handle:'a'}
 assert.ok((await post('publish',{...byHandle,handle:'offline'})).error)
 assert.ok((await post('publish',{...byHandle,handle:'b'})).error)
 const created=await post('publish',byHandle)
 assert.equal(created.id,'456')
 assert.equal(created.envId,undefined)
 assert.equal(calls.at(-1)[1].list[0].envId,'123')
 assert.deepEqual((await post('state')).records,[])
 assert.ok((await post('tasks',{account,ids:['456']})).error)
 const old=[cookie,nonce]
 ;[cookie,nonce]=admin
 const g={account,op:'save',name:'shop',revision:0,members:[{id:'789',handle:'@B'}]}
 const catalog=await post('admin/groups',g)
 assert.equal(catalog.revision,1)
 const id=catalog.groups[0].id
 assert.ok((await post('admin/groups',g)).error)
 const selection={...grant,scope:account,groupIds:[id],groupRevision:1}
 assert.deepEqual((await post('admin/permissions',selection)).users[1].policy.handles,['b'])
 assert.deepEqual((await post('analytics',{account,page:1})).items.map(r=>r[0]),['B'])
 await login('staff','staff-second')
 assert.ok((await post('admin/groups',{account})).error)
 assert.deepEqual((await post('state')).publishHandles,['b'])
 assert.ok((await post('publish',byHandle)).error)
 ;[cookie,nonce]=admin
 assert.equal((await post('admin/groups',{...g,id,revision:1,members:[{id:'123',handle:'a'}]})).revision,2)
 assert.deepEqual((await post('admin/list')).users[1].policy.handles,['a'])
 await post('admin/groups',{account,id,op:'delete',revision:2})
 assert.deepEqual((await post('admin/list')).users[1].policy.handles,[])
 const changed=await post('admin/permissions',{...grant,scope:account,features:['history'],targets:[]})
 assert.equal(changed.users[1].policy.features[0],'history')
 ;[cookie,nonce]=old
 assert.ok((await post('state')).error)
 await login('staff','staff-second')
 assert.equal((await post('state')).records.length,1)
 assert.ok((await post('publish',task)).error)
 assert.ok((await post('tasks',{account,ids:['other']})).error)
 assert.equal((await post('tasks',{account,ids:['456']}))[0].failDesc,undefined)
 assert.equal((await post('state')).records[0].envId,undefined)
 const staff=[cookie,nonce]
 ;[cookie,nonce]=admin
 assert.equal((await post('state')).records.length,1)
 await post('admin/change',{id:user.id,enabled:false,role:'user'})
 ;[cookie,nonce]=staff
 assert.ok((await post('state')).error)
 assert.ok((await post('login',{name:'staff',password:'staff-second'})).error)
 ;[cookie,nonce]=admin
 await post('logout')
 assert.ok((await post('state')).error)
})

import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,sep} from 'node:path'
import {pathToFileURL} from 'node:url'

test('encrypted per-admin connection survives restart and can be removed',{skip:process.platform!=='win32'},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'tk-studio-'))
 const folder=pathToFileURL(dir+sep)
 let server,origin,cookie,nonce
 const token='test-'+crypto.randomUUID()
 const start=async()=>{
   server=app(async(url,options)=>Response.json(options.headers.Authorization==='Bearer '+token?
     {code:0,data:{items:[],total:0}}:{code:40003}),'',{folder}).listen(0,'127.0.0.1')
   await once(server,'listening')
   origin='http://127.0.0.1:'+server.address().port
 }
 const stop=async()=>{server.close();await once(server,'close')}
 t.after(async()=>{if(server?.listening)await stop();rmSync(dir,{recursive:true,force:true})})
 const post=async(path,data={})=>(await fetch(origin+'/'+path,{method:'POST',headers:{origin,cookie,'X-Session':nonce,'X-Studio':'1'},body:JSON.stringify(data)})).json()
 const login=async(password,name='admin')=>{
   const r=await fetch(origin+'/login',{method:'POST',headers:{origin,'X-Studio':'1'},body:JSON.stringify({name,password})})
   assert.equal(r.status,200)
   cookie=r.headers.get('set-cookie').split(';')[0]
   const html=await (await fetch(origin,{headers:{cookie}})).text()
   nonce=html.match(/data-session="([^"]+)"/)[1]
 }
 await start()
 const old=readFileSync(join(dir,'first-login.txt'),'utf8').split('\n')[3].split(' ')[1]
 await login(old)
 await post('password',{old,password:'new-test-password'})
 await login('new-test-password')
 assert.equal((await post('phones',{token,remember:true})).total,0)
 const state=await post('state')
 assert.ok(state.account&&state.remembered)
 assert.ok(!JSON.stringify(state).includes(token))
 assert.ok((await post('phones',{token:'bad',remember:true})).error)
 await post('logout')
 await login('new-test-password')
 assert.equal((await post('state')).account,state.account)
 await stop()
 assert.equal(readFileSync(join(dir,'studio.sqlite')).includes(token),false)
 await start()
 await login('new-test-password')
 assert.deepEqual(await post('state'),state)
 assert.equal((await post('phones')).total,0)
 await post('admin/create',{role:'admin',name:'second',password:'second-temp'})
 await login('second-temp','second')
 await post('password',{old:'second-temp',password:'second-new'})
 await login('second-new','second')
 assert.equal((await post('state')).account,null)
 await login('new-test-password')
 assert.deepEqual(await post('disconnect',{account:state.account}),{})
 await stop()
 await start()
 await login('new-test-password')
 assert.equal((await post('state')).account,null)
})
