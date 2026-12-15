export function taskUpdate(t){
 const update={id:t.id,status:Number(t.status),syncedAt:Date.now()}
 for(const field of ['cost','failCode','failDesc','shareLink']){
   if(t[field]!=null&&t[field]!=='')update[field]=t[field]
 }
 return update
}

export function taskUpdates(items,ids,records){
 const own=new Map(records.map(r=>[r.id,r]))
 return items.filter(t=>{
   const row=own.get(t.id)
   if(!row||!ids.includes(t.id)||![1,2,3,4,7].includes(Number(t.status)))return false
   return !([3,4,7].includes(Number(row.status))&&[1,2].includes(Number(t.status)))
 }).map(taskUpdate)
}


export function visibleTask(t,admin){
 if(admin)return t
 const {id,createdAt,syncedAt,cost,kind,sources,gallery,content,media,handle,scheduleAt,status,shareLink,failCode}=t
 return {id,createdAt,syncedAt,cost,kind,sources,gallery,content,media,handle,scheduleAt,status,shareLink,failCode,name:'@'+handle}
}
