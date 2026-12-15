import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
const source=readFileSync('canvas-extension/node.js','utf8')
test('single image browser bridge checks the quote and only returns fresh output',async()=>{
 let clicks=0,listener,old='https://a.tiktokcdn.com/old',src=old
 const button={matches:()=>false,click(){clicks++;src='https://a.tiktokcdn.com/new'}}
 const footer={textContent:'Nano Banana 1 Image · 9:16 1',querySelectorAll:()=>[button]}
 const input={focus(){},innerText:''}
 const panel={querySelectorAll:()=>[],closest:()=>node,querySelector:q=>q.includes('footer')?footer:input}
 const img={complete:true,naturalWidth:1024,get src(){return src}}
 const node={isConnected:true,querySelector:q=>q.startsWith('img')?img:input,querySelectorAll:q=>q.includes('port-count')?[{textContent:'0/10'},{textContent:'0/4'}]:[]}
 const document={querySelectorAll:q=>q.startsWith('div.')?[{textContent:'ID: 1234567890123456789'}]:[panel],querySelector:()=>panel,createRange:()=>({selectNodeContents(){}}),execCommand(a,b,c){input.innerText=c;return true}}
 vm.runInNewContext(source,{chrome:{runtime:{id:'test',onMessage:{addListener:f=>listener=f}}},crypto,document,URL,
   location:{hostname:'ads.tiktok.com'},getSelection:()=>({removeAllRanges(){},addRange(){}}),setTimeout:fn=>fn()})
 const send=m=>new Promise(resolve=>listener(m,{id:'test'},resolve))
 const {key}=await send({type:'bind'})
 const task={type:'execute',id:'task',key,accountId:'1234567890123456789',prompt:'a cup',files:[]}
 assert.ok((await send({...task,type:'probe',accountId:'other'})).error)
 const prepare=async()=>{
   await new Promise(setImmediate)
   assert.ok((await send({...task,type:'prepare'})).ok)
   await new Promise(setImmediate)
 }
 const quote=footer.textContent
 for(const invalid of ['Nano Banana 1 Image · 9:16 4','Seedream 1 Image · 9:16 1','Nano Banana 4 Images · 9:16 1']){
   footer.textContent=invalid;await prepare()
   assert.ok((await send(task)).error)
   await new Promise(setImmediate)
 }
 assert.equal(clicks,0)
 footer.textContent=quote;await prepare()
 assert.equal((await send(task)).url,'https://a.tiktokcdn.com/new')
 assert.equal(clicks,1)
})
