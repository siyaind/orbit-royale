// Only timed tables can resume an open wager. No card hands or player
// decisions can be rolled back. The browser holds an opaque, authenticated
// snapshot and never gets the random seed or the private outcome.
import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto'
import {serialize,deserialize} from 'node:v8'

export function roundCodec(secret,origin,vault){
 const key=createHmac('sha256',secret).update(JSON.stringify(['Orbit timed round v1',origin,vault])).digest()
 function binding(player,game){
   if(!player||!['derby','roulette'].includes(game))throw Error('Unsupported table')
   return Buffer.from(JSON.stringify([player,game]))
 }
 return {
   save(player,game,data){
     const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
     cipher.setAAD(binding(player,game))
     const ciphertext=Buffer.concat([cipher.update(serialize({data,expires:Date.now()+840000})),cipher.final()])
     return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString('base64url')
   },
   load(player,game,token){
     if(typeof token!=='string'||token.length>12000)throw Error('Invalid table snapshot')
     const raw=Buffer.from(token,'base64url')
     const decipher=createDecipheriv('aes-256-gcm',key,raw.subarray(0,12))
     decipher.setAAD(binding(player,game))
     decipher.setAuthTag(raw.subarray(12,28))
     const {data,expires}=deserialize(Buffer.concat([decipher.update(raw.subarray(28)),decipher.final()]))
     if(expires<=Date.now())throw Error('Round expired. Check your wager in the cashier.')
     return data
   }
 }
}

// Replaying a confirmed ticket consumes exactly the same random sequence.
// Rejection sampling avoids modulo bias for the different wheel/track sizes.
export function draw(stream,limit){
 const bound=2**32-(2**32%limit)
 let n
 do{
   n=createHmac('sha256',stream.seed).update(String(stream.index++)).digest().readUInt32BE()
 }while(n>=bound)
 return n%limit
}
