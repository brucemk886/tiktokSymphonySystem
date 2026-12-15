import test from 'node:test'
import assert from 'node:assert/strict'
import {canvasDocument,verifyCanvasEdit} from './canvas-sync.mjs'
import * as Y from 'yjs'

test('a new snapshot must confirm the edit including reference before submission',()=>{
 const room='test',server=canvasDocument(room),writer=canvasDocument(room)
 const data={nodeID:'node',projectID:'project',prompt:'new',images:['main'],count:1,ratio:'9:16',credits:1,model:'gemini'}
 const read=doc=>doc.getMap('test').get('node')
 const snapshot=()=>server.receive(canvasDocument(room).request()).reply
 server.doc.getMap('test').set('node',{...data,prompt:'old'})
 writer.receive(snapshot())
 const sv=Y.encodeStateVector(writer.doc)
 writer.doc.getMap('test').set('node',data)
 const update=writer.update(Y.encodeStateAsUpdate(writer.doc,sv))
 assert.throws(()=>verifyCanvasEdit(room,snapshot(),read,data))
 assert.throws(()=>verifyCanvasEdit(room,update,read,data))
 server.receive(update)
 server.receive(update)
 assert.equal(verifyCanvasEdit(room,snapshot(),read,data).saved,true)
 assert.throws(()=>verifyCanvasEdit(room,snapshot(),read,{...data,images:['wrong']}))
 assert.throws(()=>canvasDocument('other').receive(update))
 assert.throws(()=>server.receive(update.slice(0,-1)))
})

import {editTestPrompt,readImageSettings} from './canvas-sync.mjs'
test('edit targets the expected single image node and never infers a quote',()=>{
 for(const prompt of ['old',new Y.Text('old')]){
   const a=canvasDocument('room'),b=canvasDocument('room')
   const node=a.doc.getMap('sample')
   const config={model:'gemini',generationCount:1,aspectRatio:'9:16',capabilityType:1,generationMode:1}
   node.set('configJSON',JSON.stringify(config))
   node.set('nodeID','test')
   node.set('prompt',prompt)
   b.receive(a.receive(b.request()).reply)
   assert.deepEqual(readImageSettings(node),{model:'gemini',ratio:'9:16',count:1})
   assert.throws(()=>editTestPrompt(node,'other','old','new'))
   assert.throws(()=>editTestPrompt(node,'test','stale','new'))
   b.receive(a.update(editTestPrompt(node,'test','old','花瓶')))
   assert.equal(b.doc.getMap('sample').get('prompt').toString(),'花瓶')
   for(const change of [{generationCount:4},{aspectRatio:'1:1'},{model:'other'}]){
     node.set('configJSON',JSON.stringify({...config,...change}))
     assert.throws(()=>editTestPrompt(node,'test','花瓶','new'))
   }
   assert.equal(node.get('prompt').toString(),'花瓶')
   a.doc.destroy()
   b.doc.destroy()
 }
})
import {createSingleNode,readSingleNode} from './canvas-sync.mjs'
test('fresh project only, nested prompt survives independent readback',()=>{
 const id='1234567890123456789',key='123456789012345678',a=canvasDocument('project:'+id),b=canvasDocument('project:'+id)
 b.receive(a.update(createSingleNode(a.doc,id,key,'豆浆机')))
 assert.equal(readSingleNode(b.doc,id,key).prompt,'豆浆机')
 assert.throws(()=>createSingleNode(b.doc,id,key,'another'))
 assert.throws(()=>readSingleNode(b.doc,'other',key))
 a.doc.destroy()
 b.doc.destroy()
})
test('single reference image remains linked in independent snapshot',()=>{
 const id='1234567890123456789',key='123456789012345678',a=canvasDocument('project:'+id),b=canvasDocument('project:'+id)
 const refs=['https://image.tiktokcdn.com/image.jpg']
 b.receive(a.update(createSingleNode(a.doc,id,key,'product',refs)))
 assert.deepEqual(readSingleNode(b.doc,id,key).images,refs)
 b.doc.getMap('canvas').get('edges').clear()
 assert.throws(()=>readSingleNode(b.doc,id,key))
 a.doc.destroy()
 b.doc.destroy()
})
