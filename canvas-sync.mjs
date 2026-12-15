import * as Y from 'yjs'
import * as sync from 'y-protocols/sync'
import * as enc from 'lib0/encoding'
import * as dec from 'lib0/decoding'

// Only handles document sync on an already authorized connection. Ignore awareness
// and other control messages. Never use a local edit as proof of remote persistence.
export function canvasDocument(room){
 if(typeof room!=='string'||!room||room.length>256)throw Error('无效画布文档')
 const doc=new Y.Doc()
 function frame(write,payload){
   const e=enc.createEncoder()
   enc.writeVarString(e,room)
   enc.writeVarUint(e,0)
   write(e,payload)
   return enc.toUint8Array(e)
 }
 function receive(bytes){
   if(!(bytes instanceof Uint8Array)||bytes.length>8*1024*1024)throw Error('画布消息无效')
   const d=dec.createDecoder(bytes)
   if(dec.readVarString(d)!==room)throw Error('画布文档不匹配')
   if(dec.readVarUint(d)!==0)return {ignored:true}
   const kind=dec.readVarUint(d)
   const data=dec.readVarUint8Array(d)
   if(dec.hasContent(d))throw Error('画布消息长度异常')
   if(kind===sync.messageYjsSyncStep1)return {reply:frame((e,sv)=>sync.writeSyncStep2(e,doc,sv),data)}
   if(kind!==sync.messageYjsSyncStep2&&kind!==sync.messageYjsUpdate)throw Error('未知画布同步消息')
   Y.applyUpdate(doc,data,'remote')
   return {snapshot:kind===sync.messageYjsSyncStep2}
 }
 return {doc,receive,request:()=>frame(sync.writeSyncStep1,doc),update:bytes=>frame(sync.writeUpdate,bytes)}
}

// Read back from a separate snapshot before allowing a billable request.
export function verifyCanvasEdit(room,snapshot,readNode,expected){
 const reader=canvasDocument(room)
 try{
   if(!reader.receive(snapshot).snapshot)throw Error('未收到远端画布快照')
   const actual=readNode(reader.doc)
   if(!actual||!expected.nodeID||!expected.projectID||!expected.prompt||
     ['nodeID','projectID','prompt','model','count','ratio','credits'].some(k=>actual[k]!==expected[k])||
     !Array.isArray(actual.images)||!Array.isArray(expected.images)||actual.images.length!==expected.images.length||
     actual.images.some((v,i)=>typeof v!=='string'||!v||v!==expected.images[i]))throw Error('画布尚未同步本次任务')
   return {...actual,saved:true}
 }finally{reader.doc.destroy()}
}

// Keep the quote independent of generationCount. A single output alone is not
// proof of the price. Only consume a quote bound to this project and node.
export function readImageSettings(node){
 const config=JSON.parse(node.get('configJSON'))
 const {aspectRatio:ratio,generationCount:count,model}=config
 if(model!=='gemini'||ratio!=='9:16'||count!==1)throw Error('画布单图设置不符')
 return {model,ratio,count}
}

export function editTestPrompt(node,nodeID,previous,next){
 if(!(node instanceof Y.Map)||!node.doc||!nodeID||node.get('nodeID')!==nodeID)throw Error('画布节点不匹配')
 readImageSettings(node)
 if(typeof next!=='string'||!next.trim()||next.length>3000||typeof previous!=='string')throw Error('提示词无效')
 const current=node.get('prompt')
 if(!(typeof current==='string'||current instanceof Y.Text)||current.toString()!==previous)throw Error('画布提示词已变化')
 if(next===previous)throw Error('画布提示词未变化')
 const doc=node.doc
 const sv=Y.encodeStateVector(doc)
 doc.transact(()=>{
   if(typeof current==='string')node.set('prompt',next)
   else{
     current.delete(0,current.length)
     current.insert(0,next)
   }
 },'canvas-edit')
 return Y.encodeStateAsUpdate(doc,sv)
}

export function createSingleNode(doc,projectID,nodeID,prompt,images=[]){
 if(!/^\d{16,21}$/.test(projectID)||!/^\d{16,19}$/.test(nodeID)||typeof prompt!=='string'||!prompt.trim()||prompt.length>3000)throw Error('新画布参数无效')
 const canvas=doc.getMap('canvas')
 if((canvas.has('projectID')&&canvas.get('projectID')!==projectID)||['nodes','edges'].some(k=>canvas.has(k)&&(!(canvas.get(k) instanceof Y.Map)||canvas.get(k).size)))throw Error('只允许向空白新画布添加节点')
 if(!Array.isArray(images)||images.length>4||images.some(url=>typeof url!=='string'||!url.startsWith('https://')))throw Error('参考图片无效')
 const node=new Y.Map(),nodes=canvas.get('nodes')??new Y.Map(),input=new Y.Map()
 doc.transact(()=>{
   if(!canvas.has('nodes'))canvas.set('nodes',nodes)
   if(!canvas.has('edges'))canvas.set('edges',new Y.Map())
   nodes.set(nodeID,node)
   node.set('nodeID',nodeID)
   node.set('nodeType',2)
   node.set('nodeRole',1)
   node.set('position',{x:0,y:0})
   node.set('prompt',input)
   input.set('prompt',new Y.Text(prompt))
   node.set('configJSON',JSON.stringify({aspectRatio:'9:16',capabilityType:1,generationMode:1,generationCount:1,model:'gemini'}))
   node.set('title','Image 1')
   images.forEach((url,i)=>{
     const sourceNodeID=String(BigInt(nodeID)+BigInt(i+1)),edgeID=String(BigInt(nodeID)+BigInt(i+10))
     const source=new Y.Map(),promptMap=new Y.Map(),edge=new Y.Map()
     nodes.set(sourceNodeID,source)
     source.set('nodeID',sourceNodeID)
     source.set('nodeType',2)
     source.set('nodeRole',2)
     source.set('position',{x:-480,y:i*360})
     source.set('title','Image '+(i+2))
     source.set('prompt',promptMap)
     promptMap.set('prompt',new Y.Text())
     source.set('configJSON',JSON.stringify({aspectRatio:'9:16',capabilityType:1,generationMode:1,generationCount:1,model:'genai_seedream4.5',url}))
     canvas.get('edges').set(edgeID,edge)
     for(const [k,v] of Object.entries({edgeID,order:i,sourceNodeID,targetNodeID:nodeID}))edge.set(k,v)
   })
   canvas.set('projectID',projectID)
 })
 return Y.encodeStateAsUpdate(doc)
}
export function readSingleNode(doc,id,nodeID){
 const canvas=doc.getMap('canvas'),nodes=canvas.get('nodes'),edges=canvas.get('edges')
 if(canvas.get('projectID')!==id||!nodes||!edges||nodes.size!==edges.size+1||edges.size>4)throw Error('画布内容已更改')
 const node=nodes.get(nodeID)
 if(node?.get('nodeID')!==nodeID||node.get('nodeType')!==2||node.get('nodeRole')!==1)throw Error('画布节点异常')
 const text=node.get('prompt')?.get('prompt')
 if(!(text instanceof Y.Text))throw Error('未找到节点提示词')
 const images=[...edges.values()].sort((a,b)=>a.get('order')-b.get('order')).map((edge,i)=>{
   const src=nodes.get(edge.get('sourceNodeID'))
   if(edge.get('targetNodeID')!==nodeID||edge.get('order')!==i||src?.get('nodeRole')!==2)throw Error('参考图未关联到生成节点')
   return JSON.parse(src.get('configJSON')).url
 })
 return {projectID:id,nodeID,prompt:text.toString(),images,...readImageSettings(node)}
}
