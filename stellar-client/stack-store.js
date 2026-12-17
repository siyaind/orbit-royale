import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {get,put} from '@vercel/blob'
import manifest from './hybrid.json' with {type:'json'}

// Testnet uses one private, encrypted object per player. A conditional write
// must succeed before any new card, roll or payout is shown to the client.
export function memoryStore(){
 const map=new Map()
 return {async read(key){return structuredClone(map.get(key))},
   async write(key,data,version){
     if(map.get(key)?.version!==version)throw Error('Session changed. Reopen your table.')
     const next=(version||0)+1
     map.set(key,{data:structuredClone(data),version:next})
     return next
   }}
}
const local=memoryStore()
// Vercel's delivery layer prefixes compressed responses with W/. The
// conditional PUT API expects the original quoted Blob object ID.
export function objectVersion(tag){
 return tag.replace(/^W\/(?="[a-f0-9]{32}"$)/,'')
}
async function readObject(path){
 for(let n=0;;n++){
   try{
     const file=await get(path,{access:'private',useCache:false})
     if(!file)return
     if(file.statusCode!==200||!file.blob.etag)throw Error('Unavailable session')
     return {raw:Buffer.from(await new Response(file.stream).arrayBuffer()),version:objectVersion(file.blob.etag)}
   }catch{
     if(n===2)throw Error('Session storage unavailable. Reconnect to resume.')
     await wait(350*(n+1))
   }
 }
}

// Retry only the exact ciphertext against the same version. A lost PUT
// response is successful only when the stored bytes prove it was our write.
export async function persist(payload,version,write,read,pause=wait){
 for(let attempt=0;attempt<4;attempt++){
   try{
     const file=await write()
     if(file.etag)return objectVersion(file.etag)
   }catch(e){
     if(process.env.VERCEL)console.warn('Stack write retry',attempt,e.constructor.name)
   }
   await pause(400*(attempt+1))
   const actual=await read()
   if(actual?.raw.equals(payload))return actual.version
   if(actual?.version!==version)throw Error('Session changed in another tab. Refresh balances.')
 }
 throw Error('Session storage is busy. Reopen the cashier to resume.')
}

export function stackStore(){
 if(!process.env.VERCEL&&!process.env.BLOB_READ_WRITE_TOKEN)return local
 const key=createHmac('sha256',process.env.ORBIT_SPONSOR.trim()).update('Orbit private session v1').digest()
 const path=player=>'orbit/'+createHmac('sha256',key).update(manifest.contract.value+player).digest('hex')+'.bin'
 return {
   async read(player){
     const file=await readObject(path(player))
     if(!file)return
     const {raw}=file
     const d=createDecipheriv('aes-256-gcm',key,raw.subarray(0,12))
     d.setAuthTag(raw.subarray(12,28))
     d.setAAD(Buffer.from(path(player)))
     return {data:JSON.parse(Buffer.concat([d.update(raw.subarray(28)),d.final()]).toString()),version:file.version}
   },
   async write(player,data,version){
     const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv)
     c.setAAD(Buffer.from(path(player)))
     const body=Buffer.concat([c.update(JSON.stringify(data)),c.final()])
     const payload=Buffer.concat([iv,c.getAuthTag(),body])
     return persist(payload,version,()=>put(path(player),payload,{
       access:'private',addRandomSuffix:false,allowOverwrite:!!version,ifMatch:version,contentType:'application/octet-stream'
     }),()=>readObject(path(player)))
   }
 }
}
