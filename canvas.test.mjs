import test from 'node:test'
import assert from 'node:assert/strict'
import {submitCanvasImage,queryCanvasImage} from './canvas.mjs'
const task={id:'task',images:['a','b'],prompt:'test'}
const node={...task,saved:true,projectID:'project',nodeID:'node',model:'gemini',ratio:'9:16',credits:1,count:1}
test('canvas refuses stale nodes, wrong costs, mismatched input and duplicate submissions',async()=>{
 const calls=[]
 const api={post:async(path,body)=>{calls.push({path,body});return {accepted:true,executionRunID:'execution'}}}
 const options={readSavedNode:async()=>node,claim:async()=>true}
 for(const change of [{saved:false},{credits:4},{count:4},{model:'other'},{prompt:'old'},{images:['b','a']}]){
   await assert.rejects(submitCanvasImage(api,task,{...options,readSavedNode:async()=>({...node,...change})}))
 }
 await assert.rejects(submitCanvasImage(api,task,{...options,claim:async()=>false}))
 await assert.rejects(submitCanvasImage(api,{...task,imageCount:2},options))
 assert.deepEqual(await submitCanvasImage(api,task,options),{executionRunID:'execution'})
 assert.deepEqual(calls,[{path:'/CreativeOne/SymphonyCanvas/SubmitExecution',body:{projectID:'project',selectedNodeIDs:['node'],clientRequestID:'task'}}])
})
test('canvas timeout never retries or falls back',async()=>{
 let calls=0
 await assert.rejects(submitCanvasImage({post:async()=>{calls++;throw Error()}},task,{readSavedNode:async()=>node,claim:async()=>true}),/未知/)
 assert.equal(calls,1)
})
test('only return the requested output and source node run',async()=>{
 const ids={assetID:'a',sourceNodeRunID:'n'}
 const url='https://test.tiktokcdn.com/a'
 const media=[{previewImageSrcSet:{origin:url,webp:url+'.webp'}}]
 const api={post:async()=>({assets:[{asset:{...ids,media}}]})}
 assert.deepEqual(await queryCanvasImage(api,ids),{status:'completed',urls:[url]})
 assert.equal((await queryCanvasImage(api,{...ids,sourceNodeRunID:'old'})).status,'processing')
 media.push(media[0])
 await assert.rejects(queryCanvasImage(api,ids),/多份/)
})
import {parseCanvas,listCanvasProjects,listProjectAssets} from './canvas.mjs'
test('canvas project IDs stay exact across list and asset lookup',async()=>{
 const data=parseCanvas('{"projects":[{"projectID":9876543210123456789,"name":"id 9876543210123456789"}],"count":1}')
 assert.equal(data.count,1)
 const api={get:async(path,{params})=>{
   if(path.endsWith('/MGetProjects'))return {data}
   assert.ok(path.endsWith('/MGetProjectAssets'))
   assert.equal(params.projectID,'9876543210123456789')
   return {data:{assets:[],pagination:{hasMore:false}}}
 }}
 const [p]=await listCanvasProjects(api)
 assert.equal(p.name,'id 9876543210123456789')
 assert.deepEqual(await listProjectAssets(api,p.projectID),{assets:[],pagination:{hasMore:false}})
 await assert.rejects(listProjectAssets(api,Number(p.projectID)))
})

import {resolveCanvasOutput} from './canvas.mjs'
test('project assets require exact node run and matching asset detail, never newest image',async()=>{
 const target={projectID:'project',nodeID:'node',nodeRunID:'wanted'}
 const url='https://image.tiktokcdn.com/result.jpg'
 const item={assetID:'image',assetType:1,nodeID:'node',nodeRunID:'wanted'}
 const api={
   get:async(path,{params:{page}})=>({assets:page===1?[{...item,nodeRunID:'old'},{...item,nodeID:'other'}]:[item],pagination:{hasMore:page===1}}),
   post:async(path,body)=>{
     assert.deepEqual(body.assetIDs,['image'])
     return {data:{assets:[{asset:{assetID:'image',sourceNodeRunID:'wanted',media:[{previewImageSrcSet:{origin:url}}]}}]}}
   }
 }
 assert.deepEqual(await resolveCanvasOutput(api,target),{status:'completed',urls:[url]})
 assert.deepEqual(await resolveCanvasOutput(api,{...target,nodeRunID:'another'}),{status:'processing',urls:[]})
 await assert.rejects(resolveCanvasOutput(api,{...target,nodeRunID:undefined}))
})
