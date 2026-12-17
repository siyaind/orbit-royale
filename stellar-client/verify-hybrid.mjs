// Read-only. No sponsor secrets, passkeys, Vercel or casino API required.
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {Keypair,Networks} from '@stellar/stellar-sdk'
import {rpcServer} from './network.mjs'
import {createBridge} from './index.js'
import manifest from './hybrid.json' with {type:'json'}
import config from './testnet.json' with {type:'json'}
import {verify} from '../engine/fair.js'
const file=process.argv[2]
if(!file)throw Error('Supply an Orbit proof JSON file.')
const {book}=JSON.parse(await readFile(file,'utf8'))
assert.equal((await rpcServer.getNetwork()).passphrase,Networks.TESTNET)
const bridge=createBridge({vault:config.vault.value,operator:config.operator,sponsor:Keypair.fromPublicKey(config.sponsor),server:rpcServer})
for(const [contract,name] of [[manifest.contract.value,'orbit_hybrid'],[manifest.vault,'bay_vault']]){
 const wasm=await rpcServer.getContractWasmByContractId(contract)
 assert(Buffer.from(wasm).equals(await readFile(new URL('../stellar/artifacts/'+name+'.wasm',import.meta.url))),name+' bytecode mismatch')
}
const r=await bridge.read({type:'record',id:book.id})
const hex=x=>Buffer.from(x).toString('hex')
const record={id:book.id,player:r.player,stack:Number(r.stack),root:hex(r.root),client:hex(r.client),digest:r.digest?hex(r.digest):null,payout:r.payout==null?null:Number(r.payout)}
const result=verify(book,record)
for(const row of book.rounds)console.log(row.number,row.game,row.receipt.stake,'bet',row.receipt.paid,'returned',row.receipt.final,'BAY')
if(!record.digest)throw Error('Replay valid but no settlement digest yet.')
assert.equal(await bridge.read({type:'pending',id:book.id}),null)
console.log('Verified Stellar Testnet settlement',book.id,result)
