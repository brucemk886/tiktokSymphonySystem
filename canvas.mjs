const root='/CreativeOne/SymphonyCanvas/'
const validID=id=>typeof id==='string'&&id.length>0&&id.length<=256&&!/\s/.test(id)
function requireState(ok,message){if(!ok)throw Error(message)}

// Match complete JSON strings first so digits inside prompts and URLs stay untouched.
export function parseCanvas(text){
 return JSON.parse(text.replace(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/g,
   token=>/^-?\d{16,}$/.test(token)?JSON.stringify(token):token))
}
export async function listCanvasProjects(api,page=1){
 requireState(Number.isSafeInteger(page)&&page>0,'画布页码无效')
 const result=await api.get(root+'MGetProjects',{params:{limit:5,page,sortField:2,sortOrder:2}})
 const rows=(result.data??result).projects
 requireState(Array.isArray(rows),'未获取到画布列表')
 return rows.map(({projectID,name})=>{
   requireState(validID(projectID),'无法确认画布编号')
   return {projectID,name}
 })
}
export async function listProjectAssets(api,projectID,page=1){
 requireState(validID(projectID)&&Number.isSafeInteger(page)&&page>0,'画布或页码无效')
 const result=await api.get(root+'MGetProjectAssets',{params:{projectID,limit:10,page,sortField:1,sortOrder:2,assetTypes:'1,2,3'}})
 const data=result.data??result
 requireState(Array.isArray(data.assets)&&typeof data.pagination?.hasMore==="boolean","画布素材列表异常")
 return data
}

// A saved node must be read back from the project by a trusted server-side
// adapter. Never accept caller-supplied project IDs or credit quotes from the UI.
export async function submitCanvasImage(api,task,{readSavedNode,claim}){
 const {id,prompt,images=[],imageCount=1}=task
 requireState(validID(id)&&typeof prompt==='string'&&prompt.trim()&&Array.isArray(images)&&images.length<=4,'画布任务参数无效')
 requireState(imageCount===1,'目前仅验证过画布单图模式')
 const node=await readSavedNode(task)
 requireState(node&&validID(node.projectID)&&validID(node.nodeID)&&node.saved===true,'画布节点未保存')
 requireState(node.model==='gemini'&&node.ratio==='9:16'&&node.count===1&&node.credits===1,'画布模型、比例、张数或预计积分不符')
 requireState(node.prompt===prompt&&Array.isArray(node.images)&&node.images.length===images.length&&images.every((v,i)=>v===node.images[i]),'画布内容与提交内容不符')
 // Persist the claim before the only billable action. Never retry an unknown outcome.
 requireState(await claim(id,node.projectID,node.nodeID)===true,'任务已提交或待核对')
 let result
 try{
   result=await api.post(root+'SubmitExecution',{projectID:node.projectID,selectedNodeIDs:[node.nodeID],clientRequestID:id})
 }catch{throw Error('画布提交结果未知，请核对平台记录，勿重复提交')}
 const run=result?.data??result
 requireState(run?.accepted===true&&validID(run.executionRunID),'画布未确认执行，请核对平台记录')
 return {executionRunID:run.executionRunID}
}

// Use only output IDs linked to this execution by the project synchronizer.
// executionRunID and sourceNodeRunID are different identifiers.
export async function queryCanvasImage(api,{assetID,sourceNodeRunID}){
 requireState(validID(assetID)&&validID(sourceNodeRunID),'缺少画布输出关联')
 const response=await api.post(root+'MGetCanvasAssets',{assetIDs:[assetID]})
 const asset=(response?.data??response)?.assets?.find(row=>row.asset?.assetID===assetID&&row.asset.sourceNodeRunID===sourceNodeRunID)?.asset
 const urls=[]
 for(const media of asset?.media||[]){
   const src=media.previewImageSrcSet
   for(const value of [src?.origin,src?.webp]){
     if(typeof value!=='string'||!URL.canParse(value))continue
     const u=new URL(value)
     if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/[.](tiktokcdn(-us|-eu)?|tiktok|byteimg|ibyteimg|byteoversea)[.]com$/.test(u.hostname)){
       urls.push(value)
       break
     }
   }
 }
 requireState(urls.length<=1,'画布返回多份素材，请核对实际出图数量')
 return {status:urls.length?'completed':'processing',urls}
}

// Require the node run from the execution event. The newest result may belong
// to another user, even if it was generated on the same node.
export async function resolveCanvasOutput(api,{projectID,nodeID,nodeRunID}){
 requireState(validID(nodeID)&&validID(nodeRunID),'缺少本次节点运行编号')
 for(let page=1;page<=10;page++){
   const {assets,pagination}=await listProjectAssets(api,projectID,page)
   const matches=assets.filter(a=>a.assetType===1&&a.nodeID===nodeID&&a.nodeRunID===nodeRunID)
   requireState(matches.length<=1,'本次画布运行存在多张图片，请核对')
   if(matches.length)return queryCanvasImage(api,{assetID:matches[0].assetID,sourceNodeRunID:nodeRunID})
   if(!pagination.hasMore)return {status:'processing',urls:[]}
 }
 throw Error('未在最近 100 条素材中定位到本次运行，请核对画布')
}
