import {create,addr,send,native,transfer} from './network.mjs'
import {Keypair,Operation,hash} from '@stellar/stellar-sdk'
import fs from 'node:fs'
import config from './testnet.json' with {type:'json'}
const dir=process.env.ORBIT_KEYS
const sponsor=Keypair.fromSecret(fs.readFileSync(dir+'/sponsor','utf8').trim())
if(sponsor.publicKey()!==config.sponsor)throw Error('Wrong Testnet sponsor')
const wasm=fs.readFileSync(new URL('../stellar/artifacts/orbit_cup.wasm',import.meta.url))
const digest=Buffer.from(hash(wasm))
const path=dir+'/cup-'+digest.toString('hex')+'.json'
const data=fs.existsSync(path)?JSON.parse(fs.readFileSync(path)):{wasm:digest.toString('hex'),vault:config.vault.value}
for(const [name,op] of [
 ['upload',Operation.uploadContractWasm({wasm})],
 ['contract',create(sponsor,digest,hash(Buffer.concat([Buffer.from('Orbit cup v1'),digest])),[addr(config.vault.value),addr(native)])]
]){
 if(data[name])continue
 const {hash:tx,ledger,value}=await send(sponsor,op)
 data[name]={hash:tx,ledger,value:name==='contract'?value:undefined}
 fs.writeFileSync(path,JSON.stringify(data,null,2))
}
if(!data.fund){
 const tx=await send(sponsor,transfer(sponsor.publicKey(),data.contract.value,100000000n))
 data.fund={hash:tx.hash,ledger:tx.ledger,stroops:'100000000'}
 fs.writeFileSync(path,JSON.stringify(data,null,2))
}
console.log(data.contract,data.fund)
fs.writeFileSync(new URL('cup.json',import.meta.url),JSON.stringify(data,null,2)+'\n')
