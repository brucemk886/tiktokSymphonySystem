import {query} from './remote.mjs'
import {loadKey} from './key.mjs'
import {vault} from './crypto.mjs'
import {randomBytes,scryptSync} from 'node:crypto'
import {studioFetch} from '../studio-network.mjs'
import assert from 'node:assert/strict'
const origin=process.argv[2]
assert(['https://xmyctk.youxiangai886.workers.dev','https://xmyctk.com'].includes(origin))
const name='check_'+randomBytes(9).toString('hex'),id=crypto.randomUUID()
const salt=randomBytes(16).toString('hex'),password=randomBytes(24).toString('hex')
const verifier=salt+':'+scryptSync(password,salt,32,{N:65536,r:8,p:2,maxmem:96*1024*1024}).toString('hex')
const digest=vault(loadKey()).digest(verifier)
const headers={Origin:origin,'X-Studio':'1','Content-Type':'application/json'}
const post=async(path,data={},expected=200)=>{
 const r=await studioFetch(origin+'/'+path,{method:'POST',headers,body:JSON.stringify(data),redirect:'error'})
 console.log(path,r.status)
 assert.equal(r.status,expected)
 if(path==='login')headers.Cookie=r.headers.get('set-cookie').split(';')[0]
 return r.json()
}
try{
 await query("INSERT INTO users (id,name,role,digest,reset) VALUES(?,?,'user',?,0)",id,name,digest)
 await query('INSERT INTO permissions VALUES(?,?)',id,JSON.stringify({features:['image','movie'],phones:[],handles:[],targets:[],scope:null}))
 if(process.env.UI_TEST){
   const {createRequire}=await import('node:module')
   const puppeteer=createRequire(import.meta.url)(process.env.UI_TEST)
   const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
   try{
     const page=await browser.newPage()
     page.on('pageerror',e=>console.log('UI error',e.name))
     page.on('response',r=>{if(r.status()>=400)console.log(new URL(r.url()).pathname,r.status())})
     await page.goto(origin)
     await page.type('input[name=name]',name)
     await page.type('input[name=old]',password)
     const start=Date.now()
     await page.click('form button')
     await page.waitForSelector('#menu',{timeout:20000})
     await page.waitForFunction(()=>document.querySelector('#menu').innerText.includes('图片生成'),{timeout:10000})
     assert(!await page.$eval('#menu',el=>/用户管理|云手机|生成账号管理/.test(el.innerText)))
     await page.waitForFunction(()=>['image','movie'].every(k=>document.getElementById(k).shadowRoot?.querySelector('select')))
     await page.click('#menu a[href="#image"]')
     await page.waitForFunction(()=>!document.getElementById('image').hidden)
     assert(await page.evaluate(()=>['image','movie'].every(k=>{
       const root=document.getElementById(k).shadowRoot
       return root.querySelector('.creditSummary').style.display==='none'&&root.querySelector('select').closest('.form-group').style.display==='none'
     })))
     await page.evaluate(()=>{location.hash='topics'})
     await page.waitForSelector('.coreTabs button[data-dimension="0"]',{visible:true})
     await page.click('.coreTabs button[data-dimension="0"]')
     await page.waitForFunction(()=>document.querySelectorAll('#topics .topicItem').length===25,{timeout:15000})
     await page.evaluate(()=>{location.hash='queue'})
     await page.waitForSelector('#queue .queueItems .empty',{timeout:15000})
     console.log('Topic library and private batch queue OK')
     await page.evaluate(()=>{location.hash='profiles'})
     await page.waitForFunction(()=>!document.getElementById('home').hidden)
     assert(await page.evaluate(()=>document.getElementById('profiles').hidden&&['image','movie'].every(k=>!document.getElementById(k).shadowRoot.querySelector('a[href="#profiles"]'))))
     console.log('Browser login and menu OK',Date.now()-start,'ms')
   }finally{await browser.close()}
 }
 await post('state',{},401)
 const info=await post('salt',{name})
 assert(info.salt===salt)
 await post('login',{name,password:verifier})
 const html=await (await studioFetch(origin+'/',{headers})).text()
 headers['X-Session']=html.match(/data-session="([^"]+)"/)?.[1]
 assert(headers['X-Session']&&html.includes('panel.js'))
 await post('state')
 assert((await post('studio/results')).total===0)
 assert(!(await post('studio/list',{kind:'image'})).connected)
 for(const op of ['connect','configure','remove','credits'])await post('studio/'+op,{kind:'image'},403)
 await post('studio/products',{search:'__smoke_test__'})
 await post('studio/product-save',{},400)
 await post('studio/product-delete',{id:crypto.randomUUID(),edited:1},400)
 await post('admin/list',{},403)
 await post('admin/groups',{},403)
 await post('admin/studio-options',{},403)
 await post('phones',{},403)
 await post('logout')
 await post('state',{},401)
}finally{
 await query('DELETE FROM users WHERE id=? AND name=?',id,name)
 await query('DELETE FROM permissions WHERE owner=?',id)
 await query('DELETE FROM sessions WHERE owner=?',id)
}
