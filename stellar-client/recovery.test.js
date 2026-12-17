import test from 'node:test'
import assert from 'node:assert/strict'
import {recoveries} from './recovery.js'

test('closed, duplicated, foreign and early local recovery IDs never offer refunds',async()=>{
 const bets={
   2:{player:'other',deadline:100n,stake:200n},
   3:{player:'me',deadline:550n,stake:250n},
   4:{player:'me',deadline:499n,stake:10n},
   5:{player:'me',deadline:494n,stake:500n}
 }
 const bridge={read:async({id,type})=>{
   assert.equal(type,'pending')
   return bets[id]??null
 }}
 assert.deepEqual(await recoveries(bridge,'me',['1','2','3','3','4','5'],500),[
   {id:'3',stake:250,seconds:56},{id:'4',stake:10,seconds:5},{id:'5',stake:500,seconds:0}
 ])
 await assert.rejects(recoveries(bridge,'me',['0']))
 await assert.rejects(recoveries(bridge,'me',Array(9).fill('3')))
 await assert.rejects(recoveries({read:async()=>{throw Error('offline')}},'me',['5']),/offline/)
})
