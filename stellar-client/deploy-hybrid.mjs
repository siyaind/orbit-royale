import {create,addr,send} from './network.mjs'
import {Keypair,Operation,hash} from '@stellar/stellar-sdk'
import fs from 'node:fs'
import config from './testnet.json' with {type:'json'}
const dir=process.env.ORBIT_KEYS
const sponsor=Keypair.fromSecret(fs.readFileSync(dir+'/sponsor','utf8').trim())
if(sponsor.publicKey()!==config.sponsor)throw Error('Wrong Testnet sponsor')
const wasm=fs.readFileSync(new URL('../stellar/artifacts/orbit_hybrid.wasm',import.meta.url))
const digest=Buffer.from(hash(wasm))
const path=dir+'/hybrid-'+digest.toString('hex')+'.json'
const data=fs.existsSync(path)?JSON.parse(fs.readFileSync(path)):{wasm:digest.toString('hex'),vault:config.vault.value}
for(const [name,op] of [
 ['upload',Operation.uploadContractWasm({wasm})],
 ['contract',create(sponsor,digest,hash(Buffer.concat([Buffer.from('Orbit hybrid v1'),digest])),[addr(config.vault.value),addr(config.operator)])]
]){
 if(data[name])continue
 const {hash:tx,ledger,value}=await send(sponsor,op)
 data[name]={hash:tx,ledger,value:name==='contract'?value:undefined}
 fs.writeFileSync(path,JSON.stringify(data,null,2))
}
console.log(data.contract)
fs.writeFileSync(new URL('hybrid.json',import.meta.url),JSON.stringify(data,null,2)+'\n')
