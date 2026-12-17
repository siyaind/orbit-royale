import {send,create,transfer,addr,native} from './network.mjs'
import {Keypair,Operation,hash} from '@stellar/stellar-sdk'
import fs from 'node:fs'
const dir=process.env.ORBIT_KEYS
const key=n=>Keypair.fromSecret(fs.readFileSync(dir+'/'+n,'utf8').trim())
const sponsor=key('sponsor'),operator=key('operator')
const file=dir+'/deployment.json'
const data=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)): {}
async function step(name,op){
 if(!data[name]){const r=await send(sponsor,op); data[name]={hash:r.hash,ledger:r.ledger,value:typeof r.value==='string'?r.value:undefined};fs.writeFileSync(file,JSON.stringify(data,null,2))}
 console.log(name,data[name])
}
const wasm=fs.readFileSync(new URL('../stellar/artifacts/bay_vault.wasm',import.meta.url))
await step('upload',Operation.uploadContractWasm({wasm}))
await step('vault',create(sponsor,hash(wasm),hash(Buffer.from('Orbit Royale v1')),[addr(operator.publicKey()),addr(native)]))
await step('fund',transfer(sponsor.publicKey(),data.vault.value,9500n*10000000n))
const account=fs.readFileSync(new URL('../stellar/artifacts/orbit_passkey.wasm',import.meta.url))
await step('walletV2',Operation.uploadContractWasm({wasm:account}))
data.account=data.walletV2
delete data.walletV2
data.account.wasm=Buffer.from(hash(account)).toString('hex')
data.sponsor=sponsor.publicKey()
data.operator=operator.publicKey()
fs.writeFileSync(new URL('testnet.json',import.meta.url),JSON.stringify(data,null,2)+'\n')
