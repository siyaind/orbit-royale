import {createHmac,timingSafeEqual} from 'node:crypto'

// Short-lived, origin-bound proof of a successful passkey login. Only the
// browser tab holds it. It never substitutes for a signature on a vault call.
export function tickets(secret,origin,vault){
 const key=createHmac('sha256',secret).update(JSON.stringify(['Orbit Royale Testnet v1',origin,vault])).digest()
 const mac=data=>createHmac('sha256',key).update(data).digest()
 function seal(kind,value,seconds){
   const data=Buffer.from(JSON.stringify({kind,value,expires:Date.now()+seconds*1000})).toString('base64url')
   return data+'.'+mac(data).toString('base64url')
 }
 function open(kind,token){
   const invalid=()=>Error(kind==='login'?'Session expired. Use your existing passkey.':'Claim approval expired. Check the balance and try again.')
   if(typeof token!=='string'||token.length>8192)throw invalid()
   const [data,sig,...extra]=token.split('.')
   if(!data||!sig||extra.length)throw invalid()
   const bytes=Buffer.from(sig,'base64url')
   if(bytes.length!==32||!timingSafeEqual(bytes,mac(data)))throw invalid()
   const t=JSON.parse(Buffer.from(data,'base64url').toString())
   if(t.kind!==kind||t.expires<=Date.now())throw invalid()
   return t.value
 }
 return {seal,open}
}
