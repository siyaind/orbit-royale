import {randomBytes} from 'node:crypto'
import {existsSync, readFileSync,writeFileSync,renameSync} from 'node:fs'
import {generateAuthenticationOptions,generateRegistrationOptions,verifyAuthenticationResponse,verifyRegistrationResponse} from '@simplewebauthn/server'
import {Address,Networks,StrKey,hash,xdr} from '@stellar/stellar-sdk/base'
const id=()=>randomBytes(32).toString('base64url')
const check=(ok,msg='Passkey approval required')=>{if(!ok)throw Error(msg)}
// Match Smart Account Kit 0.11.1 deterministic default deployer. This does not deploy or fund the account.
export function predict(credential){
 const deployer=Address.fromString('GAAH4OT36RRCCAGKARGPN2HLHT2NOBVFHO4GUHA6CF7UKQ4MMV24WQ4N')
 const pre=xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({
 networkId:hash(Buffer.from(Networks.TESTNET)),contractIdPreimage:xdr.ContractIdPreimage.contractIdPreimageFromAddress(
 new xdr.ContractIdPreimageFromAddress({address:deployer.toScAddress(),salt:hash(Buffer.from(credential,'base64url'))}))}))
 return StrKey.encodeContract(hash(pre.toXDR()))
}
const canonical=a=>JSON.stringify(a,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
export function createWallet({file='.bay-passkeys.json',origin}={}){
 const sessions=new Map(),pending=new Map(),approvals=new Map()
 const users=new Map(file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[])
 function save(){
   if(!file)return
   writeFileSync(file+'.tmp',JSON.stringify([...users]),{mode:0o600})
   renameSync(file+'.tmp',file)
 }
 function session(t){
   const s=sessions.get(t)
   if(!s||s.expires<=Date.now()){
     sessions.delete(t)
     throw Object.assign(Error('Sign in again with your passkey'),{expired:true})
   }
   return s
 }
 function verify(token,approval,action){
   const s=session(token)
   if(arguments.length>1){
     const a=approvals.get(approval)
     approvals.delete(approval)
     check(a&&a.expires>Date.now()&&a.token===token&&a.payload===canonical(action))
   }
   return s.address
 }
 function play(t){
   const s=session(t)
   check(s.playUntil>Date.now()&&s.left>0,'Enable gameplay again. Session expired or 20 actions used.')
   s.left--
   return s.address
 }
 async function processRequest(route,b,expectedOrigin){
   const rpID=new URL(expectedOrigin).hostname
   const {token,kind,action}=b
   if(route==='logout'){sessions.delete(token);return {}}
   if(route==='status'){const s=session(token);return {left:s.left,playUntil:s.playUntil,address:s.address}}
   if(route==='start'){
     for(const map of [sessions,pending,approvals])for(const [k,v] of map)if(v.expires<=Date.now())map.delete(k)
     check(pending.size<256,'Too many pending requests')
     check(['register','login','approve','play'].includes(kind))
     const bound=kind==='approve'||kind==='play'
     if(kind==='approve')check(action&&typeof action==='object'&&!Array.isArray(action)&&typeof action.type==='string')
     const payload=canonical(action)
     const nonce=id()
     const challenge=hash(Buffer.from(JSON.stringify([nonce,kind,payload])))
     const optionsJSON=kind==='register'?await generateRegistrationOptions({
      rpName:'Orbit Royale · Local',rpID,userName:'Player '+nonce.slice(0,8),supportedAlgorithmIDs:[-7],
      authenticatorSelection:{residentKey:'required',userVerification:'required'},challenge
     }):await generateAuthenticationOptions({rpID,challenge,userVerification:'required',
      allowCredentials:bound?[{id:session(token).credential}]:undefined})
     pending.set(nonce,{kind,payload,challenge:optionsJSON.challenge,origin:expectedOrigin,token:bound?token:null,expires:Date.now()+90000})
     return {id:nonce,optionsJSON}
   }
   check(route==='finish')
   const p=pending.get(b.id)
   pending.delete(b.id)
   check(p?.expires>Date.now()&&p.origin===expectedOrigin&&(!p.token||token===p.token),'This passkey request expired')
   const response=b.credential
   const opts={response,expectedOrigin,expectedChallenge:p.challenge,expectedRPID:rpID,requireUserVerification:true}
   if(p.kind==='register'){
     const r=await verifyRegistrationResponse({...opts,supportedAlgorithmIDs:[-7]})
     check(r.verified)
     const c=r.registrationInfo.credential
     check(!users.has(c.id)&&c.id===response.id)
     users.set(c.id,{id:c.id,publicKey:Buffer.from(c.publicKey).toString('base64url'),counter:c.counter,rpID})
   }else{
     const c=users.get(response.id)
     check(c&&c.rpID===rpID,'No matching local passkey')
     if(p.token)check(session(token).credential===c.id)
     const r=await verifyAuthenticationResponse({...opts,credential:{...c,publicKey:Buffer.from(c.publicKey,'base64url')}})
     check(r.verified)
     c.counter=r.authenticationInfo.newCounter
   }
   save()
   if(p.kind==='approve'){
     session(token)
     const approval=id()
     approvals.set(approval,{token,payload:p.payload,expires:Date.now()+60000})
     return {approval}
   }
   if(p.kind==='play'){
     const s=session(token)
     s.left=20
     s.playUntil=Date.now()+1800000
     return {playUntil:s.playUntil}
   }
   if(token)sessions.delete(token)
   const t=id(),address=predict(response.id),expires=Date.now()+43200000
   sessions.set(t,{credential:response.id,address,expires,left:0,playUntil:0})
   return {token:t,address,expires}
 }
 async function handle(req,res){
   if(!req.url.startsWith('/api/wallet/'))return false
   res.setHeader('Content-Type','application/json')
   res.setHeader('Cache-Control','no-store')
   try{
     const expected=origin||'http://'+req.headers.host
     const u=new URL(expected)
     check((origin||['localhost','127.0.0.1','[::1]'].includes(u.hostname))&&req.headers.origin===u.origin&&req.method==='POST'&&req.headers['content-type']==='application/json','Open the game on localhost')
     let data=''
     for await(const chunk of req){data+=chunk;check(data.length<64000)}
     res.end(JSON.stringify(await processRequest(req.url.slice(12),JSON.parse(data),u.origin)))
   }catch(e){res.statusCode=e.expired?401:403;res.end(JSON.stringify({error:e.message}))}
   return true
 }
 return {verify,play,handle}
}
