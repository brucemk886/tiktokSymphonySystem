import {canvasDocument,createSingleNode,readSingleNode} from './canvas-sync.mjs'
import {listProjectAssets,resolveCanvasOutput} from './canvas.mjs'
import * as enc from 'lib0/encoding'
import * as dec from 'lib0/decoding'

export async function syncProject(api,id,inspect){
 if(!/^\d{16,21}$/.test(id))throw Error('画布编号无效')
 const response=await api.post('/CreativeOne/SymphonyCanvas/CreateCollaborationTicket',{projectID:id})
 const data=response.data??response
 const grant=data.ticket??data.collaborationTicket??data.accessTicket??data.token
 if(typeof grant!=='string'||!grant)throw Error('画布协作授权未确认')
 const room='project:'+id
 const upgrade=await fetch('https://ads.tiktok.com/creative_canvas/collaboration?project_id='+id,{headers:{Upgrade:'websocket',Origin:'https://ads.tiktok.com'},redirect:'manual',signal:AbortSignal.timeout(12000)})
 const ws=upgrade.webSocket
 if(!ws)throw Error('画布连接失败 '+upgrade.status)
 const peer=canvasDocument(room)
 let timer
 try{
   ws.binaryType='arraybuffer'
   ws.accept()
   return await new Promise((resolve,reject)=>{
     let ready=false,inspected=false
     const fail=message=>reject(Error(message))
     timer=setTimeout(()=>fail(ready?'画布同步超时':'画布授权超时'),12000)
     ws.addEventListener('close',e=>fail('画布连接关闭 '+e.code))
     ws.addEventListener('error',()=>fail('画布连接错误'))
     ws.addEventListener('message',e=>{
       try{
         const bytes=new Uint8Array(e.data),d=dec.createDecoder(bytes)
         if(dec.readVarString(d)!==room)return
         const type=dec.readVarUint(d)
         if(type===2){
           if(dec.readVarUint(d)!==2)return fail('画布授权未通过')
           ready=true
           ws.send(peer.request())
         }else if(type===0&&ready){
           const result=peer.receive(bytes)
           if(result.reply)ws.send(result.reply)
           if(result.snapshot&&!inspected){
             inspected=true
             resolve(inspect(peer.doc,update=>ws.send(peer.update(update))))
           }
         }
       }catch{fail('无法解读画布同步数据')}
     })
     const out=enc.createEncoder()
     enc.writeVarString(out,room)
     enc.writeVarUint(out,2)
     enc.writeVarUint(out,0)
     enc.writeVarString(out,grant)
     ws.send(enc.toUint8Array(out))
   })
 }finally{clearTimeout(timer);peer.doc.destroy();try{ws.close()}catch{}}
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
export async function prepareSingle(api,task,record){
 const name='XMYC '+task.id
 const result=await api.post('/CreativeOne/SymphonyCanvas/CreateProject',{name})
 const data=result.data??result
 const id=data.projectID??data.project?.projectID
 if(!/^\d{16,21}$/.test(id)||typeof id!=='string')throw Error('未获得新画布编号')
 return fillSingle(api,task,record,id)
}
async function fillSingle(api,task,record,id){
 const key=String(100000000000000000n+crypto.getRandomValues(new BigUint64Array(1))[0]%900000000000000000n)
 await record({projectID:id,nodeID:key})
 await syncProject(api,id,async(doc,send)=>{
   send(createSingleNode(doc,id,key,task.prompt,task.images))
   await wait(1200)
 })
 const node=await syncProject(api,id,doc=>readSingleNode(doc,id,key))
 if(node.prompt!==task.prompt||JSON.stringify(node.images)!==JSON.stringify(task.images??[]))throw Error('新画布提示词不匹配')
 return node
}
export async function singleOutput(api,{projectID,nodeID}){
 const {assets,pagination}=await listProjectAssets(api,projectID)
 if(pagination.hasMore)throw Error('独立项目出现额外素材')
 const rows=assets.filter(a=>a.nodeID===nodeID&&a.assetType===1&&a.nodeRunID)
 if(rows.length>1)throw Error('同一节点出现多次生成')
 if(!rows.length)return {status:'processing',urls:[]}
 return resolveCanvasOutput(api,{projectID,nodeID,nodeRunID:rows[0].nodeRunID})
}
export const runSchema='CREATE TABLE IF NOT EXISTS canvas_runs(id TEXT PRIMARY KEY,version TEXT NOT NULL,project TEXT UNIQUE,node TEXT,execution TEXT,balance INTEGER,created INTEGER)'

