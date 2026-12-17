import {test} from 'node:test'
import assert from 'node:assert/strict'
import {nativeToScVal,scValToNative} from '@stellar/stellar-sdk'
import {week} from './cup-board.js'

test('the weekly board ranks verified public results and excludes cancelled, old, wrong and unlisted races',async()=>{
 const monday=Date.UTC(2026,11,14)/1000
 const race={stage:2,id:1n,seats:2,listed:true,end:monday,riders:[
  {player:'start',pace:63+25*128+20*16384,points:2,paid:0n},
  {player:'finish',pace:20+35*128+53*16384,points:4,paid:1000000n}
 ]}
 const rows=[race,{...race,id:2n,listed:false},{...race,id:3n,end:monday-1},
    {...race,id:4n,stage:3},{...race,id:5n,riders:race.riders.map(r=>({...r,paid:1n}))}]
 const server={
   async getHealth(){return {latestLedger:6600000,oldestLedger:6500000}},
   async getEvents(){return {events:rows.map(r=>({topic:[null,nativeToScVal(r.id)]}))}},
   async getLedgerEntries(...keys){
     return {entries:keys.map(k=>{
       const [,id]=scValToNative(k.contractData.key)
       const row=rows.find(r=>r.id===id)
       const u32=n=>nativeToScVal(n,{type:'u32'})
       const val=nativeToScVal({...row,stage:u32(row.stage),seats:u32(row.seats),
         riders:row.riders.map(r=>({...r,pace:u32(r.pace),points:u32(r.points)}))})
       return {val:{contractData:{val}}}
     })}
   }
 }
 const board=await week(server,(monday+86400)*1000)
 assert.deepEqual(board.recent,[{id:'1',end:monday}])
 assert.deepEqual(board.leaders,[{player:'finish',wins:1,points:4},{player:'start',wins:0,points:2}])
})
