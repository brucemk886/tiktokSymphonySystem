import test from 'node:test'
import assert from 'node:assert/strict'
import {taskUpdates,visibleTask} from './task-detail.mjs'

test('sync stores successful status and ignores late running states and foreign tasks',()=>{
 const row={id:'1',status:2,handle:'demo',envId:'private',content:{videoDesc:'saved'}}
 const changes=taskUpdates([{id:'1',status:'3',shareLink:'https://example.org/post',cost:28},{id:'2',status:3}],['1'],[row])
 assert.equal(changes.length,1)
 Object.assign(row,changes[0])
 assert.equal(row.status,3)
 assert.ok(row.syncedAt)
 assert.equal(row.cost,28)
 assert.equal(visibleTask(row,false).content.videoDesc,'saved')
 assert.equal(visibleTask(row,false).envId,undefined)
 assert.deepEqual(taskUpdates([{id:'1',status:2}],['1'],[row]),[])
 assert.deepEqual(taskUpdates([],['1'],[row]),[])
})
