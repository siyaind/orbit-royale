import {test} from 'node:test'
import assert from 'node:assert/strict'
import {nativeToScVal} from '@stellar/stellar-sdk'
import {derbyHistory} from './history.js'

test('Derby history pairs successful vault events by account and ID across pages, including zero returns',async()=>{
 const event=(topic,value,txHash)=>({topic:topic.map(x=>nativeToScVal(x)),value:nativeToScVal(value),txHash})
 const bet=(id,player='A',game=0)=>event(['wager',id],{player,game:nativeToScVal(game,{type:"u32"}),stake:500n},'bet'+id)
 const close=(id,player,value)=>event(['closed',id,player],value,'close'+id)
 const first=[bet(1),bet(2,'B'),bet(3,'A',4),bet(4),bet(5),bet(6)]
 while(first.length<250)first.push(bet(7,'C'))
 const second=[close(1,'A',0n),close(2,'B',160n),close(3,'A',33n),close(4,'B',100n),
    close(5,'A',1600n),{...close(6,'A',0n),inSuccessfulContractCall:false}]
 const server={getLatestLedger:async()=>({sequence:8000}),getEvents:async q=>{
   assert.deepEqual(q.filters[0].contractIds,['vault'])
   if(q.cursor){assert.equal(q.cursor,'next');return {events:second}}
   assert.equal(q.startLedger,3000)
   return {events:first,cursor:'next'}
 }}
 assert.deepEqual(await derbyHistory(server,'vault','A'),[
   {id:'6',stake:500,wager:'bet6'},
   {id:'5',stake:500,wager:'bet5',paid:1600,settlement:'close5'},
   {id:'4',stake:500,wager:'bet4'},
   {id:'1',stake:500,wager:'bet1',paid:0,settlement:'close1'}
 ])
})
