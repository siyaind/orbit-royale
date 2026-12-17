// Read-only verification against public Testnet. No app or sponsor login.
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {Networks} from '@stellar/stellar-sdk'
import {rpcServer} from './network.mjs'
import {rooms} from './cup-board.js'
import cup from './cup.json' with {type:'json'}
import {audit,legs} from '../engine/jockey.js'
const ids=process.argv.slice(2)
if(!ids.length)ids.push('106355240020897','112617770473582')
assert.equal((await rpcServer.getNetwork()).passphrase,Networks.TESTNET)
const wasm=await rpcServer.getContractWasmByContractId(cup.contract.value)
assert.equal(createHash('sha256').update(wasm).digest('hex'),cup.wasm)
assert.deepEqual(Buffer.from(wasm),await readFile(new URL('../stellar/artifacts/orbit_cup.wasm',import.meta.url)))
const results=await rooms(rpcServer,ids)
assert.equal(results.length,ids.length,'Missing or expired Cup')
for(const r of results){
 assert.ok(ids.includes(String(r.id)))
 assert.equal(new Set(r.riders.map(a=>a.player)).size,r.seats)
 assert.ok(audit(r),'Incomplete race or score mismatch')
 console.log('Verified',String(r.id),'with deployed Cup WASM',cup.wasm)
 for(const a of r.riders)console.log(a.player,legs(a.pace),a.points,'points',String(a.paid),'stroops')
}
