import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Address,Networks,scValToNative,TransactionBuilder} from '@stellar/stellar-sdk'
import {rpcServer as rpc} from './network.mjs'
import {games} from './index.js'
import record from './receipts.json' with {type:'json'}
import config from './testnet.json' with {type:'json'}
assert.equal((await rpc.getNetwork()).passphrase, Networks.TESTNET)
for(const [id,name] of [[config.vault.value,'bay_vault'],[record.player,'orbit_passkey']]){
 const deployed=await rpc.getContractWasmByContractId(id)
 const expected=await readFile(new URL('../stellar/artifacts/'+name+'.wasm',import.meta.url))
 assert(Buffer.from(deployed).equals(expected),name+' contract differs from checked-in build')
 console.log('Verified deployed code',name)
}
const seen=new Set(),bets=new Map()
let chips=0
for(const r of [config.vault,config.fund,config.account,...record.transactions]){
 const tx=await rpc.getTransaction(r.hash)
 assert.equal(tx.status,'SUCCESS',r.hash+' (public RPC has limited history)')
 assert.equal(tx.ledger,r.ledger)
 if(r.action && !['account','session key'].includes(r.action)){
   const fn=TransactionBuilder.fromXDR(tx.envelopeXdr.toXDR('base64'),Networks.TESTNET).operations[0].func.invokeContract
   assert.equal(Address.fromScAddress(fn.contractAddress).toString(),config.vault.value)
   assert.equal(Buffer.from(fn.functionName.bytes).toString(),r.action)
   const args=fn.args.map(x=>scValToNative(x))
   if(r.action!=='settle')assert.equal(args[0],record.player)
   switch(r.action){
    case 'claim':chips+=10000;break
    case 'buy':case 'redeem':chips+=Number(args[1])*(r.action==='buy'?1:-1);break
    case 'wager':
     assert.equal(games[args[1]],r.game)
     assert.equal(Number(args[2]),r.stake)
     assert.equal(String(scValToNative(tx.returnValue)),r.id)
     assert(!bets.has(r.id))
     bets.set(r.id,r.game);chips-=r.stake;break
    case 'settle':
     assert.equal(String(args[0]),r.id)
     assert.equal(bets.get(r.id),r.game)
     assert.equal(Number(args[1]),r.payout)
     bets.delete(r.id);seen.add(r.game);chips+=r.payout;break
   }
 }
 console.log(tx.ledger,r.action||'deployment',r.game||'',chips)
}
assert.equal(bets.size,0)
assert.equal(seen.size,7)
assert.equal(chips,10047)
console.log('Verified all seven games.')
